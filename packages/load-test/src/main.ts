// The load test: many fake scorers and viewers against staging at once (docs/testing.md).
//
//   pnpm load-test small|full [--matches n] [--viewers n] [--minutes n] [--pace seconds]
//
// Needs SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY for STAGING. The GitHub
// workflow "Load test" sets them; it never runs against production.
/* eslint-disable no-console -- command-line tool: printing is its output */
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { replay } from '@cricoraa/engine';
import {
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type TeamSide,
} from '@cricoraa/schema';
import {
  GOLDEN_MATCH,
  MATCHES_PER_SCORER,
  PASS,
  byStage,
  parseArgs,
  scorersFor,
  sidesOf,
  summary,
  withIds,
  type Size,
  type Summary,
  type Timing,
} from './plan';

const EMAIL_PREFIX = 'load-test+';
const EMAIL_DOMAIN = '@example.com';
const VIEWER_JOIN_GAP_MS = 100;
const VIEWER_POLL_MS = 30_000;
const CATCH_UP_MS = 15_000;

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}.`);
  return value;
};
const url = env('SUPABASE_URL');
const anonKey = env('SUPABASE_ANON_KEY');
const service = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const anonClient = () =>
  createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const ok = (r: { error: { message: string } | null }, what: string): void => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
};
const must = <T>(
  r: { data: T; error: { message: string } | null },
  what: string,
): NonNullable<T> => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  if (r.data === null || r.data === undefined) throw new Error(`${what}: no answer`);
  return r.data;
};

const conditions = parsePlayingConditions(GOLDEN_MATCH.conditions);
const goldenEvents = GOLDEN_MATCH.events as MatchEventInput[];
const names = sidesOf(goldenEvents);

type Scorer = { id: string; client: SupabaseClient; token: string };
type Match = {
  id: string;
  scorer: Scorer;
  deviceId: string;
  events: MatchEventInput[];
  sent: number;
};

// ---- Leftovers --------------------------------------------------------------------------------

/** Accounts an earlier run left behind (cut short): erased the way "Delete my account" does. */
async function sweep(): Promise<number> {
  const { data, error } = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  const old = data.users.filter(
    (u) => u.email?.startsWith(EMAIL_PREFIX) && u.email.endsWith(EMAIL_DOMAIN),
  );
  for (const user of old) await eraseByService(user.id);
  return old.length;
}

async function eraseByService(userId: string) {
  // Private quick matches nobody else is in are deleted with the account (ADR 0023).
  ok(
    await service.from('matches').update({ visibility: 'private' }).eq('created_by', userId),
    'make matches private',
  );
  const erased = await service.rpc('erase_account', { p_user_id: userId, p_keep_name: false });
  if (erased.error) throw new Error(`erase: ${erased.error.message}`);
  const { error } = await service.auth.admin.deleteUser(userId, true);
  if (error) throw error;
  const cleared = await service.rpc('clear_erased_sign_ins');
  if (cleared.error) throw new Error(`clear sign-ins: ${cleared.error.message}`);
}

// ---- Setup ------------------------------------------------------------------------------------

async function newScorer(runId: string, n: number): Promise<Scorer> {
  const email = `${EMAIL_PREFIX}${runId}-${n}${EMAIL_DOMAIN}`;
  const created = await service.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw created.error;
  const link = await service.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw link.error;
  const client = anonClient();
  const { data, error } = await client.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'magiclink',
  });
  if (error || !data.session) throw error ?? new Error('No session');
  return { id: data.session.user.id, client, token: data.session.access_token };
}

/** Two teams of 11 for one scorer, and the golden names mapped to their players. */
async function teamsFor(scorer: Scorer) {
  const ids: Record<string, string> = {};
  const teams = {} as Record<TeamSide, { id: string; players: string[] }>;
  for (const side of ['home', 'away'] as const) {
    const team = must(
      await scorer.client
        .from('teams')
        .insert({ name: `Load test ${side}`, short_name: side === 'home' ? 'LTH' : 'LTA' })
        .select('id')
        .single(),
      'create team',
    );
    const players = must(
      await scorer.client
        .from('players')
        .insert(
          Array.from({ length: conditions.playersPerSide }, (_, i) => ({
            name: `${side === 'home' ? 'Home' : 'Away'} ${i + 1}`,
          })),
        )
        .select('id'),
      'create players',
    );
    ok(
      await scorer.client
        .from('team_players')
        .insert(players.map((p) => ({ team_id: team.id, player_id: p.id }))),
      'add players to squad',
    );
    teams[side] = { id: team.id, players: players.map((p) => p.id) };
    names[side].forEach((name, i) => (ids[name] = players[i]!.id));
  }
  return { teams, events: withIds(goldenEvents, ids) };
}

async function newMatch(scorer: Scorer, setup: Awaited<ReturnType<typeof teamsFor>>) {
  const xi = (side: TeamSide) => ({
    players: setup.teams[side].players,
    captain: setup.teams[side].players[0],
    keeper: null,
  });
  const id = must(
    await scorer.client.rpc('create_match', {
      p_home_team_id: setup.teams.home.id,
      p_away_team_id: setup.teams.away.id,
      p_playing_conditions: conditions,
      p_toss: { winner: 'home', choice: 'bat' },
      p_home_xi: xi('home'),
      p_away_xi: xi('away'),
      p_visibility: 'public',
      p_ground: 'Load test',
    }),
    'create match',
  ) as string;
  const deviceId = randomUUID();
  const lock = must(
    await scorer.client.rpc('take_scorer_lock', { p_match_id: id, p_device_id: deviceId }),
    'take the scorer lock',
  ) as { granted?: boolean };
  if (!lock.granted) throw new Error('Scorer lock not granted');
  return { id, scorer, deviceId, events: setup.events, sent: 0 } satisfies Match;
}

// ---- Scoring ----------------------------------------------------------------------------------

/**
 * Supabase runs a function near whoever calls it. A phone in India gets one next to the database
 * (ap-south-1); a GitHub machine in the US would get one there, a world away from every database
 * query it makes. Asking for the database's region measures what scorers get.
 */
const region = process.env.SUPABASE_REGION;
const functionHeaders = (token: string) => ({
  Authorization: `Bearer ${token}`,
  apikey: anonKey,
  'Content-Type': 'application/json',
  ...(region ? { 'x-region': region } : {}),
});

/** The round trip alone: the function answers OPTIONS without touching the database. */
async function roundTrip(): Promise<number[]> {
  const times: number[] = [];
  for (let i = 0; i < 10; i++) {
    const started = performance.now();
    await fetch(`${url}/functions/v1/submit-events`, {
      method: 'OPTIONS',
      headers: region ? { 'x-region': region } : {},
    }).then((r) => r.text());
    times.push(performance.now() - started);
  }
  return times;
}

const saveMs: number[] = [];
const saveTimings: Timing[] = [];
const failures = new Map<string, number>();
/** When each ball was saved, to time how long it takes to reach a viewer. */
const savedAt = new Map<string, number>();
const fail = (code: string) => failures.set(code, (failures.get(code) ?? 0) + 1);

async function submit(match: Match, seq: number): Promise<boolean> {
  const started = performance.now();
  try {
    const response = await fetch(`${url}/functions/v1/submit-events`, {
      method: 'POST',
      headers: functionHeaders(match.scorer.token),
      body: JSON.stringify({
        matchId: match.id,
        deviceId: match.deviceId,
        events: [{ clientId: randomUUID(), seq, event: parseMatchEvent(match.events[seq]) }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json().catch(() => null)) as { ok?: boolean; code?: string };
    saveMs.push(performance.now() - started);
    saveTimings.push({ seq, ms: performance.now() - started });
    if (body?.ok === true) {
      savedAt.set(`${match.id}:${seq}`, Date.now());
      return true;
    }
    fail(body?.code ?? `http ${response.status}`);
  } catch (error) {
    fail(error instanceof Error ? error.name : 'network');
  }
  return false;
}

/** One scorer's phone: a ball every `pace` seconds, a failed ball tried again like the outbox. */
async function score(match: Match, size: Size, until: number) {
  await sleep(Math.random() * size.paceSeconds * 1000);
  while (Date.now() < until && match.sent < match.events.length) {
    const next = Date.now() + size.paceSeconds * 1000;
    if (await submit(match, match.sent)) match.sent++;
    await sleep(Math.max(0, next - Date.now()));
  }
}

// ---- Viewers ----------------------------------------------------------------------------------

const viewerMs: number[] = [];
const viewerStatus = { joined: 0, failed: 0 };

/** One live page: listens for new balls and fetches them, as use-live-match does. */
function watch(matchId: string) {
  const client = anonClient();
  let lastSeq = -1;
  let fetching = false;
  const fetchNew = async () => {
    if (fetching) return;
    fetching = true;
    try {
      const { data } = await client
        .from('match_events')
        .select('seq, payload')
        .eq('match_id', matchId)
        .gt('seq', lastSeq)
        .order('seq');
      for (const row of data ?? []) {
        const saved = savedAt.get(`${matchId}:${row.seq}`);
        if (saved !== undefined) viewerMs.push(Date.now() - saved);
        lastSeq = Math.max(lastSeq, row.seq as number);
      }
    } finally {
      fetching = false;
    }
  };
  let counted = false;
  const channel = client
    .channel(`live:${matchId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'match_snapshots', filter: `match_id=eq.${matchId}` },
      () => void fetchNew(),
    )
    .subscribe((status) => {
      if (counted) return;
      if (status === 'SUBSCRIBED') viewerStatus.joined++;
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') viewerStatus.failed++;
      else return;
      counted = true;
      void fetchNew();
    });
  const timer = setInterval(() => void fetchNew(), VIEWER_POLL_MS);
  return async () => {
    clearInterval(timer);
    await client.removeChannel(channel);
  };
}

// ---- Checks -----------------------------------------------------------------------------------

/** Every ball the server said it saved is there, and its score is what the engine gets. */
async function verify(matches: Match[]): Promise<string[]> {
  const problems: string[] = [];
  for (const match of matches) {
    const { count } = await service
      .from('match_events')
      .select('seq', { count: 'exact', head: true })
      .eq('match_id', match.id);
    if (count !== match.sent)
      problems.push(`${match.id}: ${count} balls stored, ${match.sent} sent`);
    if (match.sent === 0) continue;
    const snapshot = must(
      await service
        .from('match_snapshots')
        .select('last_seq, state')
        .eq('match_id', match.id)
        .single(),
      'read snapshot',
    ) as {
      last_seq: number;
      state: { innings: { runs: number; wickets: number; legalBalls: number }[] };
    };
    const r = replay(conditions, match.events.slice(0, match.sent).map(parseMatchEvent));
    if (!r.ok) throw new Error(r.error.message);
    const totals = (innings: { runs: number; wickets: number; legalBalls: number }[]) =>
      JSON.stringify(innings.map((i) => [i.runs, i.wickets, i.legalBalls]));
    if (
      snapshot.last_seq !== match.sent - 1 ||
      totals(snapshot.state.innings) !== totals(r.value.innings)
    ) {
      problems.push(`${match.id}: the stored score differs from the engine's`);
    }
  }
  return problems;
}

// ---- Cleanup ----------------------------------------------------------------------------------

/** Deletes the test accounts through "Delete my account", which takes their matches with them. */
async function cleanup(scorers: Scorer[], matchIds: string[]): Promise<string[]> {
  const problems: string[] = [];
  if (matchIds.length > 0) {
    ok(
      await service.from('matches').update({ visibility: 'private' }).in('id', matchIds),
      'make matches private',
    );
  }
  for (const scorer of scorers) {
    const response = await fetch(`${url}/functions/v1/delete-account`, {
      method: 'POST',
      headers: functionHeaders(scorer.token),
      body: JSON.stringify({ confirm: 'DELETE', keepName: false }),
    });
    const body = (await response.json().catch(() => null)) as { ok?: boolean } | null;
    if (body?.ok !== true) {
      problems.push(`delete-account answered ${response.status}; erased directly instead`);
      await eraseByService(scorer.id);
    }
  }
  if (matchIds.length > 0) {
    const { count } = await service
      .from('matches')
      .select('id', { count: 'exact', head: true })
      .in('id', matchIds);
    if (count) problems.push(`${count} test matches are still there`);
  }
  return problems;
}

// ---- Report -----------------------------------------------------------------------------------

const ms = (s: Summary) =>
  s.count === 0 ? 'none' : `${Math.round(s.p50!)} / ${Math.round(s.p95!)} / ${Math.round(s.max!)}`;

function report(
  size: Size,
  matches: Match[],
  problems: string[],
  cleanupProblems: string[],
  left: number,
  network: number[],
) {
  const sent = matches.reduce((n, m) => n + m.sent, 0);
  const failed = [...failures.values()].reduce((n, c) => n + c, 0);
  const tries = sent + failed;
  const saves = summary(saveMs);
  const views = summary(viewerMs);
  const checks = [
    {
      name: 'Balls not saved on the first try',
      ok: tries > 0 && failed / tries <= PASS.maxFailedShare,
      value: `${failed} of ${tries}`,
    },
    {
      name: 'Time to save a ball, 95 in 100 (ms)',
      ok: saves.p95 !== null && saves.p95 <= PASS.maxSaveP95,
      value: `${Math.round(saves.p95 ?? 0)} (limit ${PASS.maxSaveP95})`,
    },
    {
      name: 'Time for a ball to reach a viewer, 95 in 100 (ms)',
      ok: size.viewers === 0 || (views.p95 !== null && views.p95 <= PASS.maxViewerP95),
      value:
        size.viewers === 0
          ? 'no viewers'
          : `${Math.round(views.p95 ?? 0)} (limit ${PASS.maxViewerP95})`,
    },
    {
      name: 'Viewers connected',
      ok: viewerStatus.failed === 0,
      value: `${viewerStatus.joined} of ${size.viewers}`,
    },
    {
      name: 'Stored balls and scores match the engine',
      ok: problems.length === 0,
      value: problems.length === 0 ? 'all' : `${problems.length} problems`,
    },
    {
      name: 'Test data deleted',
      ok: cleanupProblems.length === 0,
      value: cleanupProblems.length === 0 ? 'yes' : cleanupProblems.join('; '),
    },
  ];
  const passed = checks.every((c) => c.ok);
  const lines = [
    `## Load test: ${passed ? 'passed' : 'failed'}`,
    '',
    `${size.matches} matches for ${size.minutes} minutes, a ball every ${size.paceSeconds} s in each, ${size.viewers} viewers. ${sent} balls saved.${left > 0 ? ` ${left} accounts from an earlier run were removed first.` : ''}`,
    '',
    '| Check | Result | |',
    '| --- | --- | --- |',
    ...checks.map((c) => `| ${c.name} | ${c.value} | ${c.ok ? '✅' : '❌'} |`),
    '',
    `Save a ball (ms, middle / 95 in 100 / slowest): ${ms(saves)}`,
    ...byStage(saveTimings).map((stage) => `- ${stage.label}: ${ms(stage.summary)}`),
    `Round trip with no database work (ms): ${ms(summary(network))}${region ? `, functions run in ${region}` : ''}`,
    `Reach a viewer (ms, middle / 95 in 100 / slowest): ${ms(views)}`,
    failures.size > 0
      ? `Failures: ${[...failures].map(([code, n]) => `${code} ×${n}`).join(', ')}`
      : '',
    ...problems.slice(0, 10).map((p) => `- ${p}`),
  ];
  const text = lines.join('\n');
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  return passed;
}

// ---- Run --------------------------------------------------------------------------------------

async function main() {
  const size = parseArgs(process.argv.slice(2));
  const runId = Date.now().toString(36);
  const left = await sweep();
  const network = await roundTrip();
  const scorers: Scorer[] = [];
  const matches: Match[] = [];
  let problems: string[];
  let cleanupProblems: string[];
  try {
    console.log(`Setting up ${size.matches} matches…`);
    for (let n = 0; n < scorersFor(size.matches); n++) {
      const scorer = await newScorer(runId, n);
      scorers.push(scorer);
      const setup = await teamsFor(scorer);
      const count = Math.min(MATCHES_PER_SCORER, size.matches - matches.length);
      for (let i = 0; i < count; i++) matches.push(await newMatch(scorer, setup));
    }

    console.log(`Scoring for ${size.minutes} minutes with ${size.viewers} viewers…`);
    const stops: (() => Promise<void>)[] = [];
    for (let v = 0; v < size.viewers; v++) {
      stops.push(watch(matches[v % matches.length]!.id));
      await sleep(VIEWER_JOIN_GAP_MS);
    }
    const until = Date.now() + size.minutes * 60_000;
    await Promise.all(matches.map((match) => score(match, size, until)));
    await sleep(CATCH_UP_MS);
    await Promise.all(stops.map((stop) => stop()));

    problems = await verify(matches);
  } finally {
    cleanupProblems = await cleanup(
      scorers,
      matches.map((m) => m.id),
    ).catch((error: unknown) => [String(error)]);
  }
  if (!report(size, matches, problems, cleanupProblems, left, network)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
