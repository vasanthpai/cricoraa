import type { NewErrors, Refusal, ScoreCheck } from '@cricoraa/sync';
import { count, matchesText } from './overview';

export type RefusalReason = Refusal['reason'];

export type HelpRequest = { matchId: string; note: string; askedAt: string; until: string };

/** What `admin_health` returns: match ids and times, never who or what score. */
export type AdminHealth = {
  checkedAt: string;
  /** How many there are; the lists below hold the newest 10. `stuck`: refused, no ball since. */
  counts: { help: number; quiet: number; behind: number; stuck: number };
  /** Open requests for help, longest waiting first. */
  help: HelpRequest[];
  /** Live, but no ball for 30 minutes (and less than a day). */
  quiet: { matchId: string; lastBallAt: string }[];
  /** Live, but no ball for a day: nobody finished them. */
  unfinished: number;
  refused: {
    matchId: string;
    reason: RefusalReason;
    seq: number;
    times: number;
    lastAt: string;
    /** Balls have arrived since. */
    continued: boolean;
  }[];
  behind: { matchId: string; lastBallAt: string }[];
  databaseBytes: number;
  migration: string | null;
};

/** What `admin_match` returns. `teams` is null for a private match nobody asked help for. */
export type AdminMatch = {
  matchId: string;
  status: 'scheduled' | 'live' | 'completed' | 'abandoned';
  visibility: 'public' | 'private';
  createdAt: string;
  teams: [string, string] | null;
  events: number;
  lastBallAt: string | null;
  inTournament: boolean;
  /** The open request for help; null when support may not change the match. */
  help: Omit<HelpRequest, 'matchId'> | null;
  /** The reason this admin gave, while they may change the match. */
  fixing: string | null;
  lock: { until: string | null } | null;
  refused: { reason: RefusalReason; seq: number; times: number; lastAt: string }[];
  /** Newest first. */
  actions: {
    action: 'rebuildScore' | 'freeLock' | 'startFix' | 'hidePage' | 'showPage';
    at: string;
    mine: boolean;
  }[];
};

export const REASONS: Record<RefusalReason, string> = {
  rejected: 'The scoring rules refused a ball',
  outOfOrder: 'The phone and the server hold different balls',
  lockHeld: 'Another phone is the scoring phone',
  badRequest: 'The app sent something the server can’t read',
  serverError: 'The server failed',
};

export const ACTIONS: Record<AdminMatch['actions'][number]['action'], string> = {
  rebuildScore: 'Score rebuilt',
  freeLock: 'Scoring phone freed',
  startFix: 'Fix started',
  hidePage: 'Hidden from the public',
  showPage: 'Shown again',
};

/** `off`: not checked, which is never the same as fine. */
export type Level = 'good' | 'watch' | 'bad' | 'off';
export type HealthLine = {
  title: string;
  level: Level;
  summary: string;
  /** What to do about it. */
  advice?: string;
  matches?: { matchId: string; text: string }[];
};

/** Supabase's free plan. Change it when production moves to a paid plan. */
export const DATABASE_LIMIT_MB = 500;

export function agoText(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  const [n, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 48 * 60
        ? [Math.round(minutes / 60), 'hour']
        : [Math.round(minutes / 1440), 'day'];
  return n === 0 ? 'just now' : `${count(n)} ${unit}${n === 1 ? '' : 's'} ago`;
}

export const refusalText = (
  r: { reason: RefusalReason; seq: number; times: number; lastAt: string },
  now: number,
) =>
  `${REASONS[r.reason]} (entry ${r.seq + 1}, ${
    r.times === 1 ? 'once' : `${count(r.times)} times`
  }), ${agoText(r.lastAt, now)}`;

function refusedLine({ refused, counts: { stuck } }: AdminHealth, now: number): HealthLine {
  const title = 'Refused balls';
  if (refused.length === 0) {
    return { title, level: 'good', summary: 'No ball refused in the last 24 hours.' };
  }
  return {
    title,
    level: stuck > 0 ? 'bad' : 'watch',
    summary:
      stuck > 0
        ? `${count(stuck)} ${stuck === 1 ? 'problem' : 'problems'} with no ball since. A scorer may be stuck.`
        : 'Some phones were refused in the last 24 hours, but nobody looks stuck.',
    advice:
      'Open the match and check its score. Refused balls are still on the scorer’s phone: ask them not to clear the browser.',
    matches: refused.map((r) => ({
      matchId: r.matchId,
      text: `${refusalText(r, now)}${r.continued ? '. Balls have arrived since.' : ''}`,
    })),
  };
}

/** The Sentry line. `null`: our own server didn't answer. */
export function errorsLine(errors: NewErrors | null): HealthLine {
  const title = 'New errors';
  if (errors?.kind === 'notConnected') {
    return {
      title,
      level: 'off',
      summary: 'Sentry isn’t connected here.',
      advice: 'Errors are still collected: look in Sentry. To connect it, see getting-started.md.',
    };
  }
  if (errors?.kind !== 'counted') {
    const refused = errors?.status === 401 || errors?.status === 403;
    return {
      title,
      level: 'off',
      summary: refused ? 'Sentry refused our token.' : 'Couldn’t ask Sentry.',
      advice: refused ? 'Make a new token and save it in Supabase.' : 'Look in Sentry itself.',
    };
  }
  const { count: open, more } = errors;
  return {
    title,
    level: open > 0 ? 'watch' : 'good',
    summary:
      open === 0
        ? 'No open error in the last 24 hours.'
        : `${count(open)}${more ? ' or more' : ''} open ${open === 1 ? 'error' : 'errors'} in the last 24 hours.`,
    advice:
      open === 0 ? undefined : 'Open Sentry (below) to see them. Resolve one there to clear it.',
  };
}

/** One line per check, for the System health tab. */
export function healthLines(health: AdminHealth, now: number): HealthLine[] {
  const { help, quiet, unfinished, behind, counts } = health;
  const lastBalls = (matches: { matchId: string; lastBallAt: string }[]) =>
    matches.map((m) => ({ matchId: m.matchId, text: `Last ball ${agoText(m.lastBallAt, now)}` }));
  const megabytes = health.databaseBytes / 1_000_000;
  const full = Math.round((megabytes / DATABASE_LIMIT_MB) * 100);
  const left =
    unfinished === 0
      ? ''
      : ` ${matchesText(unfinished)} had no ball for a day and ${unfinished === 1 ? 'was' : 'were'} never finished.`;

  return [
    {
      title: 'Asked for help',
      level: help.length > 0 ? 'watch' : 'good',
      summary:
        help.length === 0
          ? 'Nobody is waiting for help.'
          : `${matchesText(counts.help)} ${counts.help === 1 ? 'is' : 'are'} waiting for help.`,
      advice:
        help.length === 0 ? undefined : 'Each request closes by itself 24 hours after it was made.',
      matches: help.map((h) => ({
        matchId: h.matchId,
        text: `“${h.note}”, ${agoText(h.askedAt, now)}`,
      })),
    },
    refusedLine(health, now),
    {
      title: 'Scores behind',
      level: behind.length > 0 ? 'bad' : 'good',
      summary:
        behind.length === 0
          ? 'Every score includes the last ball received.'
          : `${matchesText(counts.behind)} ${counts.behind === 1 ? 'shows' : 'show'} an older score than the balls we hold.`,
      advice: behind.length === 0 ? undefined : 'Open the match and rebuild its score.',
      matches: lastBalls(behind),
    },
    {
      title: 'Quiet live matches',
      level: quiet.length > 0 ? 'watch' : 'good',
      summary:
        (quiet.length === 0
          ? 'No live match has gone quiet.'
          : `${matchesText(counts.quiet)} had no ball for 30 minutes.`) + left,
      advice:
        quiet.length === 0
          ? undefined
          : 'Often this is rain, a break or a phone without signal. If a scorer called, open the match.',
      matches: lastBalls(quiet),
    },
    {
      title: 'Database size',
      level: full >= 90 ? 'bad' : full >= 70 ? 'watch' : 'good',
      summary: `${count(Math.round(megabytes))} MB of ${count(DATABASE_LIMIT_MB)} MB used (${full}%).`,
      advice:
        full >= 70 ? 'Move this Supabase project to a bigger plan before it fills up.' : undefined,
    },
  ];
}

/** The match id in a pasted link (live page, match page) or the id itself. */
export const matchIdIn = (text: string): string | null =>
  /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(text)?.[0].toLowerCase() ?? null;

/** What a check found, and whether rebuilding helps. */
export function checkText(check: ScoreCheck): { level: Level; text: string; rebuild: boolean } {
  switch (check.kind) {
    case 'noBalls':
      return { level: 'good', text: 'Nothing scored yet, so nothing to check.', rebuild: false };
    case 'matches':
      return { level: 'good', text: 'The score agrees with every ball.', rebuild: false };
    case 'behind':
      return {
        level: 'bad',
        text: `The score misses the last ${check.missing === 1 ? 'entry' : `${count(check.missing)} entries`}.`,
        rebuild: true,
      };
    case 'differs':
      return check.score
        ? { level: 'bad', text: 'The score is wrong: the balls add up differently.', rebuild: true }
        : {
            level: 'watch',
            text: 'The score is right, but some stored details differ. An older version of the app may have saved them.',
            rebuild: true,
          };
    case 'broken':
      return {
        level: 'bad',
        text: `Entry ${check.seq + 1} can’t be replayed, so the score can’t be rebuilt. This is a bug: report it with the match ID.`,
        rebuild: false,
      };
  }
}
