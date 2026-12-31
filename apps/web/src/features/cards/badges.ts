import type { Appearance } from '../players/career';

export type BadgeKind =
  | 'fifty'
  | 'hundred'
  | 'runs1000'
  | 'fiveWickets'
  | 'hatTrick'
  | 'safeHands'
  | 'playerOfMatch'
  | 'matches50'
  | 'matches100';

/** The colour family: yellow for batting, blue for bowling, navy for the rest. */
export type BadgeGroup = 'batting' | 'bowling' | 'other';

export type Badge = {
  kind: BadgeKind;
  name: string;
  /** How it is earned, in a few words. */
  rule: string;
  group: BadgeGroup;
  /** The short mark inside the badge: "50", "5W". */
  glyph: string;
  earned: boolean;
  /** When it was first earned (the match's date), else null. */
  earnedAt: string | null;
  /** "Earned 14 Dec 2026", "Earned twice", "312 of 1,000", "Best so far 61". */
  status: string;
};

type Rule = {
  kind: BadgeKind;
  name: string;
  rule: string;
  group: BadgeGroup;
  glyph: string;
  /** Whether this match earns it, given the totals of the matches before and including it. */
  earns: (a: Appearance, sofar: Totals) => boolean;
  /** What a player still on the way sees. */
  progress: (t: Totals) => string;
  /** Shows how many times instead of the first date. */
  counted?: boolean;
};

/** Running totals over the matches so far, oldest first. */
type Totals = {
  matches: number;
  runs: number;
  bestScore: number | null;
  bestFigures: { wickets: number; runs: number } | null;
  mostCatches: number;
};

const thousands = (n: number) => n.toLocaleString('en-IN');
const NOT_YET = 'Not yet';

const RULES: Rule[] = [
  {
    kind: 'fifty',
    name: 'First fifty',
    rule: '50 runs in an innings',
    group: 'batting',
    glyph: '50',
    earns: (a) => a.figures.batting.fifties + a.figures.batting.hundreds > 0,
    progress: (t) => (t.bestScore === null ? NOT_YET : `Best so far ${t.bestScore}`),
  },
  {
    kind: 'hundred',
    name: 'First hundred',
    rule: '100 runs in an innings',
    group: 'batting',
    glyph: '100',
    earns: (a) => a.figures.batting.hundreds > 0,
    progress: (t) => (t.bestScore === null ? NOT_YET : `Best so far ${t.bestScore}`),
  },
  {
    kind: 'runs1000',
    name: '1,000 runs',
    rule: 'Runs in all matches on Cricoraa',
    group: 'batting',
    glyph: '1K',
    earns: (_, t) => t.runs >= 1000,
    progress: (t) => `${thousands(t.runs)} of 1,000`,
  },
  {
    kind: 'fiveWickets',
    name: 'Five wickets',
    rule: '5 wickets in an innings',
    group: 'bowling',
    glyph: '5W',
    earns: (a) => a.figures.bowling.fiveWickets > 0,
    progress: (t) =>
      t.bestFigures ? `Best so far ${t.bestFigures.wickets}/${t.bestFigures.runs}` : NOT_YET,
  },
  {
    kind: 'hatTrick',
    name: 'Hat-trick',
    rule: 'Wickets with 3 balls in a row',
    group: 'bowling',
    glyph: '3/3',
    earns: (a) => a.figures.bowling.hatTricks > 0,
    progress: () => NOT_YET,
  },
  {
    kind: 'safeHands',
    name: 'Safe hands',
    rule: '3 catches in a match',
    group: 'other',
    glyph: 'C3',
    earns: (a) => a.figures.fielding.catches >= 3,
    progress: (t) =>
      t.mostCatches === 0
        ? NOT_YET
        : `Best so far ${t.mostCatches} ${t.mostCatches === 1 ? 'catch' : 'catches'}`,
  },
  {
    kind: 'playerOfMatch',
    name: 'Player of the match',
    rule: 'Named by the scorer',
    group: 'other',
    glyph: '★',
    earns: (a) => a.playerOfMatch,
    progress: () => NOT_YET,
    counted: true,
  },
  {
    kind: 'matches50',
    name: '50 matches',
    rule: 'Matches played on Cricoraa',
    group: 'other',
    glyph: '50',
    earns: (_, t) => t.matches >= 50,
    progress: (t) => `${t.matches} of 50`,
  },
  {
    kind: 'matches100',
    name: '100 matches',
    rule: 'Matches played on Cricoraa',
    group: 'other',
    glyph: '100',
    earns: (_, t) => t.matches >= 100,
    progress: (t) => `${t.matches} of 100`,
  },
];

/** "14 Dec 2026". */
export const cardDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

const times = (n: number) => (n === 2 ? 'twice' : `${n} times`);

/**
 * Every badge, earned or not, from the matches on the player's page (newest first, as the page
 * has them). Worked out from the figures each time, never stored: a ball corrected later
 * changes the badges with it.
 */
export function playerBadges(appearances: readonly Appearance[]): Badge[] {
  const totals: Totals = {
    matches: 0,
    runs: 0,
    bestScore: null,
    bestFigures: null,
    mostCatches: 0,
  };
  const first = new Map<BadgeKind, string>();
  const count = new Map<BadgeKind, number>();
  for (const a of [...appearances].reverse()) {
    const f = a.figures;
    totals.matches += 1;
    totals.runs += f.batting.runs;
    if (f.batting.innings > 0) totals.bestScore = Math.max(totals.bestScore ?? 0, f.batting.runs);
    const best = f.bowling.best;
    if (
      best &&
      (!totals.bestFigures ||
        best.wickets > totals.bestFigures.wickets ||
        (best.wickets === totals.bestFigures.wickets && best.runs < totals.bestFigures.runs))
    ) {
      totals.bestFigures = best;
    }
    totals.mostCatches = Math.max(totals.mostCatches, f.fielding.catches);
    for (const rule of RULES) {
      if (!rule.earns(a, totals)) continue;
      if (!first.has(rule.kind)) first.set(rule.kind, a.playedAt);
      count.set(rule.kind, (count.get(rule.kind) ?? 0) + 1);
    }
  }
  return RULES.map((rule) => {
    const earnedAt = first.get(rule.kind) ?? null;
    const n = count.get(rule.kind) ?? 0;
    return {
      kind: rule.kind,
      name: rule.name,
      rule: rule.rule,
      group: rule.group,
      glyph: rule.glyph,
      earned: earnedAt !== null,
      earnedAt,
      status:
        earnedAt === null
          ? rule.progress(totals)
          : rule.counted && n > 1
            ? `Earned ${times(n)}`
            : `Earned ${cardDate(earnedAt)}`,
    };
  });
}
