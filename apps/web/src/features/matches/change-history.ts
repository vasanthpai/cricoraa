import { replay, resolveEvents, type MatchState } from '@cricoraa/engine';
import type { BallEvent, MatchEvent, PlayingConditions, ScoringEvent } from '@cricoraa/schema';
import { dismissalText, type Names, type Roster } from '../scoring/session';

export type ScoringChange = { key: string; text: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A ball in plain words: "four", "2 runs", "wide", "Lalit out, c Tejas b Tarun". */
function ballWords(e: BallEvent, bowlerId: string | null, names: Names): string {
  if (e.wicket) {
    const out = names[e.wicket.playerOutId] ?? 'A batter';
    return `${out} out, ${dismissalText(e.wicket, bowlerId ?? undefined, names)}`;
  }
  if (e.extra === 'wide') return e.extraRuns > 0 ? `wide + ${plural(e.extraRuns, 'run')}` : 'wide';
  if (e.extra === 'noBall') {
    const runs = e.batRuns || e.extraRuns;
    return runs > 0 ? `no-ball + ${plural(runs, 'run')}` : 'no-ball';
  }
  if (e.extra === 'bye') return plural(e.extraRuns, 'bye');
  if (e.extra === 'legBye') return plural(e.extraRuns, 'leg bye');
  if (e.boundary && e.batRuns === 4) return 'four';
  if (e.boundary && e.batRuns === 6) return 'six';
  return e.batRuns === 0 ? 'no run' : plural(e.batRuns, 'run');
}

/** Any scoring step in plain words, for one that was taken back. */
function stepWords(e: ScoringEvent, state: MatchState | null, names: Names): string {
  const name = (id: string | null | undefined) => (id ? (names[id] ?? 'a player') : 'a player');
  switch (e.type) {
    case 'ball':
      return ballWords(e, state?.innings.at(-1)?.bowlerId ?? e.bowlerId ?? null, names);
    case 'batterIn':
      return `${name(e.playerId)} coming in`;
    case 'bowlerChange':
      return `${name(e.playerId)} to bowl`;
    case 'inningsStart':
      return 'the start of the innings';
    case 'inningsEnd':
      return 'the end of the innings';
    case 'retire':
      return `${name(e.playerId)} retired`;
    case 'penalty':
      return plural(e.runs, 'penalty run');
    case 'reviseInnings':
      return 'a rain revision';
    case 'swapStrike':
      return 'a change of strike';
    case 'matchAwarded':
      return 'the awarded result';
    case 'tieDecision':
      return 'how the tie was settled';
    case 'playerOfMatch':
      return `${name(e.playerId)} as player of the match`;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Where a step sits: "Lions innings, ball 3.4" for a ball, "Lions innings, after ball 3.4" for
 * anything between balls. Read from the match as it stood just before.
 */
function place(
  conditions: PlayingConditions,
  before: ScoringEvent[],
  isBall: boolean,
  roster: Roster,
): string {
  const r = replay(conditions, before);
  const inn = r.ok ? r.value.innings.at(-1) : undefined;
  if (!inn) return 'Before the first ball';
  const bpo = conditions.ballsPerOver;
  const team = `${roster[inn.battingSide].name} innings`;
  const at = (legal: number) => `${Math.floor(legal / bpo)}.${(legal % bpo) + 1}`;
  if (isBall) return `${team}, ball ${at(inn.legalBalls)}`;
  return inn.legalBalls === 0
    ? `${team}, before the first ball`
    : `${team}, after ball ${at(inn.legalBalls - 1)}`;
}

/**
 * What the scorer changed while scoring, in order: balls edited afterwards (a `correction`) and
 * steps taken back (`undo`). The engine's own resolution says what each one replaced, so the
 * list is right even after edits of edits.
 */
export function scoringChanges(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  roster: Roster,
): ScoringChange[] {
  const names: Names = Object.fromEntries(
    [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
  );
  const changes: ScoringChange[] = [];
  events.forEach((event, k) => {
    if (event.type !== 'correction' && event.type !== 'undo') return;
    const was = resolveEvents(events.slice(0, k));
    const now = resolveEvents(events.slice(0, k + 1));
    if (!was.ok || !now.ok) return;
    const before = was.value;
    const after = now.value;
    let common = 0;
    while (common < before.length && common < after.length && same(before[common], after[common]))
      common++;
    if (common === before.length && common === after.length) return;

    if (event.type === 'correction') {
      const old = before[event.from];
      const fixed = after[event.from];
      const where = place(conditions, before.slice(0, event.from), old?.type === 'ball', roster);
      const state = replay(conditions, before.slice(0, event.from));
      const words = (e: ScoringEvent | undefined) =>
        e ? stepWords(e, state.ok ? state.value : null, names) : 'nothing';
      const rest = same(before.slice(event.from + 1), after.slice(event.from + 1))
        ? ''
        : ', and the balls after it updated';
      const text = same(old, fixed)
        ? `${where}: the balls after it updated`
        : `${where}: ${words(old)} changed to ${words(fixed)}${rest}`;
      changes.push({ key: `correction-${k}`, text });
      return;
    }

    // An undo: either an edit undone (events come back), or a step taken back.
    const removed = before.slice(common);
    const restored = after.slice(common);
    const first = removed[0] ?? restored[0];
    const where = place(conditions, before.slice(0, common), first?.type === 'ball', roster);
    if (restored.length > 0) {
      changes.push({ key: `undo-${k}`, text: `${where}: the change was undone` });
      return;
    }
    const state = replay(conditions, before.slice(0, common));
    changes.push({
      key: `undo-${k}`,
      text: `${where} taken back: ${stepWords(removed[0]!, state.ok ? state.value : null, names)}`,
    });
  });
  return changes;
}
