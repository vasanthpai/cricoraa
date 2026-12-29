import { applyEvent, type MatchState } from '@cricoraa/engine';
import type { MatchEvent, ScoringEvent, TeamSide } from '@cricoraa/schema';
import { resultText, type Roster } from './session';

/**
 * Rain, and innings or matches that end early. The engine decides what is allowed and what it
 * leads to; this puts the choices and their effects into words before the scorer saves them.
 */
const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

const openInnings = (state: MatchState) => {
  const inn = state.innings.at(-1);
  return inn && inn.closed === null ? inn : null;
};

/** Overs an innings can have now: after a revision, or as the match was set up. */
const currentOvers = (state: MatchState): number | null =>
  state.revisedOvers ?? state.conditions.oversPerInnings;

/** The target of the innings being chased or about to be, or `null` when there is none yet. */
export function currentTarget(state: MatchState): number | null {
  const open = openInnings(state);
  if (open) return open.target;
  if (state.pendingTarget !== null) return state.pendingTarget;
  // Before the last main innings: one more than the first.
  return state.innings.length === 2 * state.conditions.inningsPerSide - 1
    ? state.innings.at(-1)!.runs + 1
    : null;
}

/** Rain can still change the overs: the main innings aren't over, and it isn't a super over. */
export function canRevise(state: MatchState): boolean {
  const played = state.innings.length === 2 * state.conditions.inningsPerSide;
  return (
    !state.result &&
    state.innings.every((inn) => inn.superOver === null) &&
    !(played && openInnings(state) === null)
  );
}

export type RevisionForm = { overs: string; target: string };

export const revisionForm = (state: MatchState): RevisionForm => ({
  overs: currentOvers(state)?.toString() ?? '',
  target: currentTarget(state)?.toString() ?? '',
});

export type Revision =
  { ok: true; event: ScoringEvent; effect: string } | { ok: false; error: string };

const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null);

/** The revision as typed, with what it means for the match, or why it can't be saved. */
export function revision(state: MatchState, form: RevisionForm, roster: Roster): Revision {
  const overs = whole(form.overs);
  if (overs === null || overs < 1 || overs > 50) {
    return { ok: false, error: 'Overs: a whole number from 1 to 50.' };
  }
  const before = currentTarget(state);
  const target = before === null ? null : whole(form.target);
  if (before !== null && (target === null || target < 1)) {
    return { ok: false, error: 'Target: a whole number, 1 or more.' };
  }
  const unchanged = overs === currentOvers(state) && target === before;
  // The same number can still be a rain target (a match cut before it began, then set by DLS at
  // the break): saving it once marks the target as revised, which the result and net run rate use.
  const rainTarget = state.pendingTarget !== null || openInnings(state)?.targetRevised === true;
  if (unchanged && (target === null || rainTarget)) {
    return { ok: false, error: 'Change the overs or the target first.' };
  }
  const event: ScoringEvent = {
    type: 'reviseInnings',
    overs,
    // Always with the chase, even when the number stays the same: net run rate then counts the
    // side batting first over the chase's overs (ICC playing regulations).
    ...(target !== null && { target }),
  };
  const r = applyEvent(state, event);
  if (!r.ok) return { ok: false, error: r.error.message };
  const effect = unchanged
    ? `Keeps ${target} in ${count(overs, 'over')} as the rain target.`
    : revisionEffect(state, r.value, roster);
  return { ok: true, event, effect };
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function revisionEffect(before: MatchState, after: MatchState, roster: Roster): string {
  if (after.result) return `This ends the match. ${resultText(after.result, roster)}.`;
  const overs = count(after.revisedOvers!, 'over');
  const last = after.innings.at(-1);
  if (!last) return `Each side bats ${overs}.`;
  if (openInnings(before) === null) {
    return `${roster[other(last.battingSide)].name} need ${currentTarget(after)} in ${overs}.`;
  }
  const team = roster[last.battingSide].name;
  if (last.closed !== null) return `This ends the ${team} innings.`;
  const left = count(last.ballsLimit! - last.legalBalls, 'ball');
  return last.target === null
    ? `${team} have ${left} left. ${roster[other(last.battingSide)].name} will also get ${overs}.`
    : `${team} need ${count(last.target - last.runs, 'more run')} from ${left}.`;
}

/** "Reduced to 8 overs", while a revision is in force. */
export function reducedText(state: MatchState): string | null {
  const inSuperOver = state.innings.some((inn) => inn.superOver !== null);
  if (state.revisedOvers === null || inSuperOver) return null;
  if (state.revisedOvers === state.conditions.oversPerInnings) return null;
  return `Reduced to ${count(state.revisedOvers, 'over')}`;
}

/** Only retired-hurt batters are left, so the innings ends if they can't come back. */
export const canEndAllOut = (state: MatchState): boolean =>
  applyEvent(state, { type: 'inningsEnd', reason: 'allOut' }).ok;

export type Ending = { key: string; label: string; effect: string; event: MatchEvent };

/** Every way to stop early from here, each with what it leads to. */
export function endings(state: MatchState, roster: Roster): Ending[] {
  const open = openInnings(state);
  const options: Omit<Ending, 'effect'>[] = [];
  const score = open && `${open.runs}/${open.wickets}`;
  // Declaring only makes sense for the side setting a target.
  if (open && state.innings.length === 1) {
    options.push({
      key: 'declared',
      label: `${roster[open.battingSide].name} declare`,
      event: { type: 'inningsEnd', reason: 'declared' },
    });
  }
  options.push({
    key: 'abandoned',
    label: 'No result (rain or bad light)',
    event: { type: 'inningsEnd', reason: 'abandoned' },
  });
  for (const side of ['home', 'away'] as const) {
    options.push({
      key: `gaveUp-${side}`,
      label: `${roster[side].name} give up the match`,
      event:
        open?.battingSide === side
          ? { type: 'inningsEnd', reason: 'conceded' }
          : { type: 'matchAwarded', winner: other(side), reason: 'forfeit' },
    });
  }
  // The umpires or the organizer decide (Law 16.3): a side refuses to play on, a dispute.
  for (const side of ['home', 'away'] as const) {
    options.push({
      key: `awarded-${side}`,
      label: `Award the match to ${roster[side].name}`,
      event: { type: 'matchAwarded', winner: side, reason: 'awarded' },
    });
  }
  return options.flatMap((option): Ending[] => {
    const r = applyEvent(state, option.event as ScoringEvent);
    if (!r.ok) return [];
    const { result } = r.value;
    return [
      {
        ...option,
        effect: result
          ? `The match ends: ${resultText(result, roster)}.`
          : `The innings ends at ${score}. ${roster[other(open!.battingSide)].name} need ${currentTarget(r.value)}.`,
      },
    ];
  });
}
