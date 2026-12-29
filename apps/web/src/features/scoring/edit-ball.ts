import {
  applyEvent,
  awaitingTieDecision,
  createMatch,
  replay,
  resolveEvents,
  type MatchState,
} from '@cricoraa/engine';
import type {
  BallEvent,
  MatchEvent,
  PlayingConditions,
  ScoringEvent,
  TeamSide,
} from '@cricoraa/schema';
import { describeBall } from './describe-ball';
import { scorecard, type InningsCard } from './scorecard';
import {
  batterChoices,
  bowlerChangeEvent,
  bowlerChoices,
  nextStep,
  resultText,
  swapStrikeEvent,
  type Choice,
  type Roster,
} from './session';

/**
 * Editing an earlier ball (ADR 0009). The engine only checks a correction; the app repairs the
 * balls after the edited one so they still fit, and asks the scorer what it can't work out:
 * who faced next when the strike changed, who came in after a new wicket, who bowled an over
 * that didn't exist before. Later balls keep their runs and extras; only who faced and who
 * bowled them can move.
 */
export type EditAnswers = {
  /** The batters ended up at the other ends: later balls follow the change, or stay as scored. */
  strike?: 'follow' | 'asScored';
  /** The batter who came in after a wicket the edit added. */
  newBatterId?: string;
  /** Who bowled an over that the edit created, keyed by `editOverKey`. */
  bowlers?: Record<string, string>;
};

export type EditQuestion =
  | { kind: 'strike'; ball: string; followId: string; asScoredId: string }
  | { kind: 'newBatter'; ball: string; choices: Choice[] }
  | { kind: 'bowler'; key: string; over: number; choices: Choice[] };

export type EditPlan =
  | { kind: 'question'; question: EditQuestion }
  | { kind: 'ready'; correction: MatchEvent; preview: string[] }
  | { kind: 'blocked'; reason: string };

export type EditRequest = {
  conditions: PlayingConditions;
  events: readonly MatchEvent[];
  roster: Roster;
  /** Position of the ball in the effective event list (as the over list gives it). */
  index: number;
  /** The ball as it should have been, built from `stateBefore`; `null` removes the ball. */
  replacement: BallEvent | null;
  answers: EditAnswers;
};

const UNDO_HINT = 'Undo back to that ball and score it again.';

/** The match as it stood just before the ball at `index`: the edit pad scores from here. */
export function stateBefore(
  conditions: PlayingConditions,
  events: readonly MatchEvent[],
  index: number,
): MatchState | null {
  const resolved = resolveEvents(events);
  if (!resolved.ok) return null;
  let state = createMatch(conditions);
  for (const event of resolved.value.slice(0, index)) {
    const r = applyEvent(state, event);
    if (!r.ok) return null;
    state = r.value;
  }
  return state;
}

/** "2.3": the over and ball the next delivery will be, as a scorer counts. */
export function ballNumber(state: MatchState): string {
  const legal = state.innings.at(-1)?.legalBalls ?? 0;
  const bpo = state.conditions.ballsPerOver;
  return `${Math.floor(legal / bpo)}.${(legal % bpo) + 1}`;
}

export const editOverKey = (state: MatchState) =>
  `${state.innings.length - 1}:${Math.floor((state.innings.at(-1)?.legalBalls ?? 0) / state.conditions.ballsPerOver)}`;

const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

export function planEdit(request: EditRequest): EditPlan {
  const { conditions, events, roster, index, replacement, answers } = request;
  const resolved = resolveEvents(events);
  if (!resolved.ok) return { kind: 'blocked', reason: resolved.error.message };
  const list = resolved.value;
  const original = list[index];
  if (original?.type !== 'ball') return { kind: 'blocked', reason: 'Only balls can be edited.' };
  const before = stateBefore(conditions, events, index);
  if (!before) return { kind: 'blocked', reason: 'This match can’t be replayed.' };
  const editedBall = ballNumber(before);

  let state = before;
  const out: ScoringEvent[] = [];
  const apply = (event: ScoringEvent) => {
    const r = applyEvent(state, event);
    if (r.ok) {
      state = r.value;
      out.push(event);
    }
    return r;
  };

  if (replacement) {
    const r = apply(replacement);
    if (!r.ok) return { kind: 'blocked', reason: r.error.message };
  }

  // Later balls name the batters as scored; these follow a wicket the edit added or removed.
  const rename = new Map<string, string>();
  const renamed = (id: string | null | undefined) => (id ? (rename.get(id) ?? id) : id);
  const oldOut = original.wicket?.playerOutId;
  const newOut = replacement?.wicket?.playerOutId;
  let stillIn = oldOut && oldOut !== newOut ? oldOut : null;
  const newlyOut = newOut && newOut !== oldOut ? newOut : null;

  const tail = list.slice(index + 1);
  const used = new Set<number>();
  let deferredBowler: ScoringEvent | null = null;
  let strikeSettled = false;
  let removed = 0;

  for (let i = 0; i < tail.length; i++) {
    if (used.has(i)) continue;
    const event = tail[i]!;
    const inn = state.innings.at(-1)!;

    if (event.type === 'playerOfMatch') {
      // The award stands while the match still has a result; it goes if the edit reopens it.
      if (state.result !== null) {
        const r = apply(event);
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
      }
      continue;
    }

    // The edit ended the match or this innings sooner: what followed is no longer needed.
    // Match-level events don't need an open innings.
    const innEvent =
      event.type !== 'inningsStart' &&
      event.type !== 'reviseInnings' &&
      event.type !== 'matchAwarded' &&
      event.type !== 'tieDecision' &&
      !(event.type === 'inningsEnd' && event.reason === 'abandoned' && inn.closed !== null);
    if (state.result !== null || (innEvent && inn.closed !== null)) {
      if (event.type === 'ball') removed += 1;
      continue;
    }

    switch (event.type) {
      case 'ball': {
        // Fill in what the ball now needs first: a batter after a new wicket, a bowler for an
        // over that now starts here.
        let step = nextStep(state, inn.battingSide);
        if (step.kind === 'batter') {
          if (!answers.newBatterId) {
            return {
              kind: 'question',
              question: {
                kind: 'newBatter',
                ball: ballNumber(state),
                choices: batterChoices(state, roster[inn.battingSide].players),
              },
            };
          }
          const r = apply({ type: 'batterIn', playerId: answers.newBatterId });
          if (!r.ok) return { kind: 'blocked', reason: r.error.message };
          if (newlyOut) rename.set(newlyOut, answers.newBatterId);
          step = nextStep(state, inn.battingSide);
        }
        if (step.kind === 'bowler') {
          const ahead = tail.findIndex(
            (e, j) => j > i && !used.has(j) && e.type === 'bowlerChange',
          );
          const nextInnings = tail.findIndex((e, j) => j > i && e.type === 'inningsStart');
          let change: ScoringEvent | null = deferredBowler;
          if (!change && ahead !== -1 && (nextInnings === -1 || ahead < nextInnings)) {
            change = tail[ahead]!;
            used.add(ahead);
          }
          deferredBowler = null;
          if (change?.type === 'bowlerChange') {
            const r = apply({ ...change, overStart: true });
            if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
          } else {
            const key = editOverKey(state);
            const bowlerId = answers.bowlers?.[key];
            if (!bowlerId) {
              const over = Math.floor(inn.legalBalls / conditions.ballsPerOver) + 1;
              return {
                kind: 'question',
                question: {
                  kind: 'bowler',
                  key,
                  over,
                  choices: bowlerChoices(state, roster[other(inn.battingSide)].players),
                },
              };
            }
            const r = apply(bowlerChangeEvent(state, bowlerId));
            if (!r.ok) return { kind: 'blocked', reason: r.error.message };
          }
        }

        const now = state.innings.at(-1)!;
        const striker = renamed(event.strikerId);
        const nonStriker = renamed(event.nonStrikerId);
        const swapped =
          !!striker && !!nonStriker && striker === now.nonStrikerId && nonStriker === now.strikerId;
        if (swapped && !strikeSettled) {
          if (!answers.strike) {
            return {
              kind: 'question',
              question: {
                kind: 'strike',
                ball: ballNumber(state),
                followId: now.strikerId!,
                asScoredId: striker,
              },
            };
          }
          strikeSettled = true;
          if (answers.strike === 'asScored') apply(swapStrikeEvent());
        }

        const at = state.innings.at(-1)!;
        // The batter out keeps their end: whoever now stands where the scored one stood.
        let wicket = event.wicket;
        if (wicket) {
          const outId = renamed(wicket.playerOutId)!;
          const playerOutId =
            outId === striker ? at.strikerId : outId === nonStriker ? at.nonStrikerId : outId;
          wicket = { ...wicket, playerOutId: playerOutId ?? outId };
        }
        const ball: BallEvent = {
          ...event,
          strikerId: at.strikerId!,
          nonStrikerId: at.nonStrikerId,
          bowlerId: at.bowlerId!,
          ...(wicket ? { wicket } : {}),
        };
        const r = apply(ball);
        if (!r.ok) {
          return {
            kind: 'blocked',
            reason: `Ball ${ballNumber(state)} no longer fits: ${r.error.message} ${UNDO_HINT}`,
          };
        }
        break;
      }
      case 'bowlerChange': {
        // The over now ends later: keep this change until it does.
        if (inn.bowlerId !== null && event.overStart !== false) {
          deferredBowler = event;
          break;
        }
        const r = apply(inn.bowlerId === null ? { ...event, overStart: true } : event);
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
        break;
      }
      case 'batterIn': {
        // The wicket was taken back: this batter never came in, and the other stayed.
        if (nextStep(state, inn.battingSide).kind !== 'batter') {
          if (stillIn) rename.set(event.playerId, stillIn);
          stillIn = null;
          break;
        }
        const r = apply(event);
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
        break;
      }
      case 'retire': {
        const r = apply({ ...event, playerId: renamed(event.playerId)! });
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
        break;
      }
      case 'tieDecision': {
        // The edit settled the match another way: the scorer's tie choice is no longer needed.
        if (!awaitingTieDecision(state)) break;
        const r = apply(event);
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
        break;
      }
      case 'inningsStart': {
        const r = apply(event);
        if (!r.ok) {
          return {
            kind: 'blocked',
            reason: `The innings no longer ends where it did. ${UNDO_HINT}`,
          };
        }
        break;
      }
      default: {
        const r = apply(event);
        if (!r.ok) return { kind: 'blocked', reason: `${r.error.message} ${UNDO_HINT}` };
      }
    }
  }

  const correction: MatchEvent = { type: 'correction', from: index, events: out };
  if (JSON.stringify(out) === JSON.stringify(list.slice(index))) {
    return { kind: 'blocked', reason: 'That is the same as before.' };
  }
  const after = [...events, correction];
  const check = replay(conditions, after);
  if (!check.ok) return { kind: 'blocked', reason: `${check.error.message} ${UNDO_HINT}` };

  const beforeState = replay(conditions, events);
  const preview = [
    `Ball ${editedBall}: ${describeBall(original)} → ${replacement ? describeBall(replacement) : 'removed'}`,
    ...cardChanges(scorecard(conditions, events, roster), scorecard(conditions, after, roster)),
  ];
  if (removed > 0) {
    preview.push(`${removed} later ball${removed === 1 ? ' is' : 's are'} no longer needed`);
  }
  const resultBefore = beforeState.ok ? beforeState.value.result : null;
  if (JSON.stringify(resultBefore) !== JSON.stringify(check.value.result)) {
    const text = (r: typeof resultBefore) => (r ? resultText(r, roster) : 'in progress');
    preview.push(`Result: ${text(resultBefore)} → ${text(check.value.result)}`);
  }
  return { kind: 'ready', correction, preview };
}

/** Plain before → after lines for every total and figure that changed. */
function cardChanges(before: InningsCard[], after: InningsCard[]): string[] {
  const lines: string[] = [];
  const count = Math.max(before.length, after.length);
  for (let i = 0; i < count; i++) {
    const b = before[i];
    const a = after[i];
    const total = (c?: InningsCard) => (c ? `${c.runs}/${c.wickets} (${c.overs} ov)` : '—');
    const title = (a ?? b)!.title;
    if (total(b) !== total(a)) lines.push(`${title}: ${total(b)} → ${total(a)}`);

    const batting = (c?: InningsCard) =>
      new Map(
        (c?.batting ?? []).map((x) => [
          x.playerId,
          {
            name: x.name,
            text: `${x.runs}${x.notOut ? '*' : ''} (${x.balls})${x.notOut ? '' : `, ${x.howOut}`}`,
          },
        ]),
      );
    lines.push(...diff(batting(b), batting(a)));

    const bowling = (c?: InningsCard) =>
      new Map(
        (c?.bowling ?? []).map((x) => [
          x.playerId,
          { name: x.name, text: `${x.overs}-${x.maidens}-${x.runs}-${x.wickets}` },
        ]),
      );
    lines.push(...diff(bowling(b), bowling(a)));
  }
  return lines;
}

function diff(
  before: Map<string, { name: string; text: string }>,
  after: Map<string, { name: string; text: string }>,
): string[] {
  const ids = [...new Set([...before.keys(), ...after.keys()])];
  return ids.flatMap((id) => {
    const b = before.get(id);
    const a = after.get(id);
    if (b?.text === a?.text) return [];
    return [`${(a ?? b)!.name} ${b?.text ?? '—'} → ${a?.text ?? '—'}`];
  });
}
