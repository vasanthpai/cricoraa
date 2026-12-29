import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  planMatch,
  type GoldenCase,
  type RobotPlan,
  type Tap,
} from '../../apps/web/src/test-support/robot-plan';
import { diffGolden } from '../../packages/engine/test/golden/cricsheet';
import { localSupabase, signInWithCode, uniqueEmail } from '../support/local-auth';
import { memoryMeter, summaryLine } from '../support/memory';

/**
 * The robot scorer: real matches (golden cases from Cricsheet) tapped ball by ball into the real
 * scoring screen, with the network dropping in and out, then checked against the official
 * scorecard: on the server (every ball arrived, every total right) and on the screen.
 *
 * Slow, so it runs only when asked, with its own config: `pnpm test:robot`. ROBOT_MATCHES picks
 * the matches: `all`, a number for the shortest N (default 3), or sources such as cricsheet:1514528.
 */
test.skip(!localSupabase, 'the robot scorer needs a local Supabase (pnpm db:start)');

const dir = new URL('../../packages/engine/test/golden/', import.meta.url);
const plans = readdirSync(dir)
  .filter((file) => file.endsWith('.json'))
  .map((file) => planMatch(JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as GoldenCase))
  .flatMap((result) => (result.ok ? [result.plan] : []))
  .sort((a, b) => a.taps.length - b.taps.length);

function chosen(): RobotPlan[] {
  const want = process.env.ROBOT_MATCHES ?? '3';
  if (want === 'all') return plans;
  if (/^\d+$/.test(want)) return plans.slice(0, Number(want));
  const sources = want.split(',').map((s) => s.trim());
  return plans.filter((plan) => sources.includes(plan.source));
}

const supabaseUrl = process.env.VITE_SUPABASE_URL ?? '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY ?? '';
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The signed-in user's REST access, for setting up teams and reading back what the server has. */
async function api(page: Page, request: APIRequestContext) {
  const token = await page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem('cricoraa.auth') ?? '{}') as { access_token?: string })
        .access_token,
  );
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${token}`,
    Prefer: 'return=representation',
  };
  return {
    async post<T>(path: string, data: unknown): Promise<T> {
      const response = await request.post(`${supabaseUrl}/rest/v1/${path}`, { headers, data });
      expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
      return (await response.json()) as T;
    },
    async get<T>(path: string): Promise<T> {
      const response = await request.get(`${supabaseUrl}/rest/v1/${path}`, { headers });
      expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
      return (await response.json()) as T;
    },
  };
}

/** Teams, squads and the match, straight through the API: the robot tests scoring, not setup. */
async function createMatch(rest: Awaited<ReturnType<typeof api>>, plan: RobotPlan) {
  const ids: Record<string, string> = {};
  const xi = {} as Record<'home' | 'away', unknown>;
  const teamIds = {} as Record<'home' | 'away', string>;
  for (const side of ['home', 'away'] as const) {
    const team = plan.teams[side];
    const [row] = await rest.post<{ id: string }[]>('teams', { name: team.name });
    teamIds[side] = row!.id;
    const players = await rest.post<{ id: string; name: string }[]>(
      'players',
      team.players.map((name) => ({ name })),
    );
    for (const player of players) ids[player.name] = player.id;
    await rest.post(
      'team_players',
      players.map((p) => ({ team_id: row!.id, player_id: p.id })),
    );
    xi[side] = {
      players: team.players.map((name) => ids[name]),
      captain: ids[team.players[0]!],
      keeper: team.keeper ? ids[team.keeper] : null,
    };
  }
  const matchId = await rest.post<string>('rpc/create_match', {
    p_home_team_id: teamIds.home,
    p_away_team_id: teamIds.away,
    p_playing_conditions: plan.conditions,
    p_toss: { winner: plan.battingFirst, choice: 'bat' },
    p_home_xi: xi.home,
    p_away_xi: xi.away,
    p_visibility: 'private',
  });
  return { matchId, ids };
}

const pickPlayer = (page: Page, title: string, name: string) =>
  page
    .getByRole('region', { name: title, exact: true })
    .getByRole('button')
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();

async function makeTap(page: Page, tap: Tap) {
  switch (tap.kind) {
    case 'openers':
      await pickPlayer(page, 'Striker', tap.striker);
      if (tap.nonStriker) await pickPlayer(page, 'Non-striker', tap.nonStriker);
      await pickPlayer(page, 'Opening bowler', tap.bowler);
      await page.getByRole('button', { name: 'Start innings' }).click();
      return;
    case 'batter':
      return pickPlayer(page, 'Who comes in to bat?', tap.name);
    case 'bowler':
      return pickPlayer(page, 'Who bowls the next over?', tap.name);
    case 'runs':
      if (tap.more) await openMore(page);
      return page.getByRole('button', { name: tap.button, exact: true }).click();
    case 'extra': {
      await page.getByRole('button', { name: tap.button, exact: true }).click();
      const sheet = page.getByRole('region', { name: tap.sheet, exact: true });
      if (tap.from) await sheet.getByRole('radio', { name: tap.from, exact: true }).click();
      return sheet.getByRole('button', { name: tap.option, exact: true }).click();
    }
    case 'wicket': {
      await page.getByRole('button', { name: 'WICKET', exact: true }).click();
      const sheet = page.getByRole('region', { name: 'Wicket' });
      const group = (name: string) => sheet.getByRole('radiogroup', { name, exact: true });
      await group('The delivery').getByRole('radio', { name: tap.delivery, exact: true }).click();
      await group('How out?')
        .getByRole('radio', { name: new RegExp(`^${escape(tap.how)}`) })
        .click();
      if (tap.out) {
        await group('Who is out?')
          .getByRole('radio', { name: new RegExp(`^${escape(tap.out)}( \\(striker\\))?$`) })
          .click();
      }
      if (tap.runs) {
        await group('Runs completed')
          .getByRole('radio', { name: String(tap.runs), exact: true })
          .click();
      }
      if (tap.runsFrom) {
        await group('Runs from').getByRole('radio', { name: tap.runsFrom, exact: true }).click();
      }
      if (tap.crossed) await group('Had they crossed?').getByRole('radio', { name: 'Yes' }).click();
      if (tap.fielder) {
        const fielder = group('Fielder').getByRole('radio', {
          name: new RegExp(`^${escape(tap.fielder)}( \\(bowler\\))?( †)?$`),
        });
        // A stumping starts with the keeper picked; tapping them again would unpick them.
        if ((await fielder.getAttribute('aria-checked')) !== 'true') await fielder.click();
      }
      return sheet.getByRole('button', { name: /^OUT/ }).click();
    }
    case 'changeBowler':
      await page.getByRole('button', { name: 'Change bowler', exact: true }).click();
      return pickPlayer(page, tap.title, tap.name);
    case 'retire':
      if (!tap.offPad) await openMore(page);
      await page.getByRole('button', { name: 'Retire batter' }).click();
      return page
        .getByRole('button', { name: `${tap.name} retired ${tap.how}`, exact: true })
        .click();
    case 'penalty':
      if (!tap.offPad) await openMore(page);
      await page.getByRole('button', { name: 'Penalty runs' }).click();
      return page.getByRole('button', { name: new RegExp(`^5 to ${escape(tap.team)}`) }).click();
    case 'revise': {
      await page.getByRole('button', { name: 'Rain or end the match' }).click();
      const form = page.getByRole('form', { name: 'Change overs' });
      await form.getByLabel('Overs per innings').fill(String(tap.overs));
      if (tap.target !== null) await form.getByLabel('Target').fill(String(tap.target));
      return form.getByRole('button', { name: 'Save change' }).click();
    }
    case 'allOut':
      return page.getByRole('button', { name: 'Nobody can come in: all out' }).click();
  }
}

async function openMore(page: Page) {
  const toggle = page.getByRole('button', { name: /^(More runs|Less)$/ });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

/** The same value with object keys in alphabetical order, at every level. */
function sortKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sortKeys) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, sortKeys(v)]),
    ) as T;
  }
  return value;
}

/**
 * How much the scoring screen's memory may grow from the first over to the last ball. A first,
 * generous limit (2026-12-26): tighten it once the nightly numbers show what is normal.
 */
const MEMORY_GROWTH_MB = 50;
/** Taps before the first measure, once the app has loaded everything it keeps. */
const WARM_UP_TAPS = 30;

/** Offline for a stretch of taps now and then, as at a ground with patchy signal. */
const offlineAt = (index: number) => index % 150 >= 100 && index % 150 < 130;

for (const plan of chosen()) {
  test(`robot scores ${plan.description} (${plan.source})`, async ({ page, request }, testInfo) => {
    test.setTimeout(60 * 60_000);
    await signInWithCode(page, request, uniqueEmail('robot'));
    const rest = await api(page, request);
    const { matchId, ids } = await createMatch(rest, plan);

    await page.goto(`/matches/${matchId}`);
    await page.getByRole('link', { name: 'Start scoring' }).click();
    const screen = page.locator('main[data-event-count]');
    await expect(screen).toHaveAttribute('data-event-count', '0');

    // Memory through the match: a scorer keeps one screen open for hours on a cheap phone.
    const memory = await memoryMeter(page);
    const samples: { tap: number; mb: number }[] = [];
    const measure = async (tap: number) => samples.push({ tap, mb: await memory() });

    for (const [index, tap] of plan.taps.entries()) {
      if (
        index === Math.min(WARM_UP_TAPS, plan.taps.length - 1) ||
        (index > 0 && index % 100 === 0)
      ) {
        await measure(index);
      }
      await page.context().setOffline(offlineAt(index));
      try {
        await makeTap(page, tap);
        // Wait for the ball to be saved before the next tap, as a scorer watches it land.
        await expect(screen).toHaveAttribute('data-event-count', String(index + 1));
      } catch (error) {
        throw new Error(
          `Tap ${index + 1} of ${plan.taps.length} (${JSON.stringify(tap)}): ${String(error)}`,
          { cause: error },
        );
      }
    }
    await page.context().setOffline(false);
    await measure(plan.taps.length);
    const first = samples[0]!;
    const last = samples.at(-1)!;
    const growth = Math.round((last.mb - first.mb) * 10) / 10;
    const peak = Math.max(...samples.map((s) => s.mb));
    const line = `${plan.source}: ${plan.taps.length} taps, ${first.mb} MB after ${first.tap} taps, ${last.mb} MB at the end (${growth >= 0 ? '+' : ''}${growth} MB), peak ${peak} MB`;
    testInfo.annotations.push({ type: 'memory', description: line });
    summaryLine(`- ${line}`);
    expect(
      growth,
      `Memory grew by ${growth} MB over the match: ${samples.map((s) => `${s.tap}:${s.mb}`).join(' ')}`,
    ).toBeLessThanOrEqual(MEMORY_GROWTH_MB);

    // No lost balls: the server has every one, and its score matches the official scorecard.
    // The status line can still say "Synced" for a moment before the last ball is sent, so ask
    // the server until every ball is there; a ball that never arrives fails after 2 minutes.
    const savedSeqs = async () =>
      (
        await rest.get<{ seq: number }[]>(
          `match_events?match_id=eq.${matchId}&select=seq&order=seq&limit=5000`,
        )
      ).map((row) => row.seq);
    await expect
      .poll(savedSeqs, { timeout: 120_000, intervals: [1_000, 2_000, 5_000] })
      .toEqual(plan.taps.map((_, i) => i));
    await expect(page.getByText('✓ Synced')).toBeVisible();
    const [snapshot] = await rest.get<{ state: Parameters<typeof diffGolden>[0] }[]>(
      `match_snapshots?match_id=eq.${matchId}&select=state`,
    );
    const names = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name]));
    const byName = <T>(record: Record<string, T>) =>
      Object.fromEntries(Object.entries(record).map(([id, value]) => [names[id] ?? id, value]));
    const state = snapshot!.state;
    for (const innings of state.innings) {
      innings.batters = byName(innings.batters);
      innings.bowlers = byName(innings.bowlers);
    }
    // Postgres stores the result as jsonb, which reorders its keys: compare in one order.
    state.result = sortKeys(state.result);
    expect(
      diffGolden(state, { ...plan.expected, result: sortKeys(plan.expected.result) }),
    ).toBeNull();

    // No wrong totals on the screen either.
    await page.getByRole('button', { name: 'Scorecard', exact: true }).click();
    for (const [i, innings] of plan.expected.innings.entries()) {
      // Titled as the scorecard titles it: "Namibia innings", "Namibia super over 2".
      const { battingSide, superOver } = state.innings[i]!;
      const team = plan.teams[battingSide].name;
      const title =
        superOver === null
          ? `${team} innings`
          : `${team} super over${superOver > 1 ? ` ${superOver}` : ''}`;
      await expect(page.getByRole('region', { name: title, exact: true })).toContainText(
        `${innings.runs}/${innings.wickets}`,
      );
    }
  });
}
