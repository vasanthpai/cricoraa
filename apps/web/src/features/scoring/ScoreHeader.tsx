import type { MatchState } from '@cricoraa/engine';
import { panelBallStyle } from './describe-ball';
import { reducedText } from './interruptions';
import {
  resultText,
  scoreboard,
  thisOver,
  type LoggedBall,
  type Names,
  type Roster,
} from './session';

/**
 * The score box: score, run rate and chase, who is in, the bowler and this over. Its own file
 * because the live page shows it too, and visitors shouldn't download the scorer.
 */
export function Header({
  state,
  names,
  roster,
  log,
  wide = false,
  showScore = true,
  flush = false,
}: {
  state: MatchState;
  names: Names;
  roster: Roster;
  log: LoggedBall[];
  /** The live page on a computer: the score on the left, who is in on the right. */
  wide?: boolean;
  /** The live page shows the score in its band, so the box starts with the run rate. */
  showScore?: boolean;
  /** In a side column (always, or from computer width up): no page padding or rule of its own. */
  flush?: boolean | 'wide';
}) {
  const board = scoreboard(state);
  const inn = state.innings.at(-1);
  const reduced = reducedText(state);
  if (!board || !inn) {
    return (
      <p className="text-ink-muted px-4 py-6">
        The first innings hasn’t started yet.{reduced && <strong> {reduced}.</strong>}
      </p>
    );
  }
  const over = thisOver(state, log);
  const batter = (id: string | null, striker: boolean) => {
    if (!id) return null;
    const b = inn.batters[id];
    return (
      <p
        className={`bg-panel-row font-score flex justify-between px-3 py-1.5 text-lg ${
          striker ? 'border-accent border-l-4 font-semibold' : 'pl-4'
        }`}
        aria-label={striker ? 'Striker' : 'Non-striker'}
      >
        <span>
          {names[id] ?? id}
          {striker && <span aria-hidden="true">*</span>}
        </span>
        <span>
          {b?.runs ?? 0} <span className="text-panel-muted">({b?.balls ?? 0})</span>
        </span>
      </p>
    );
  };
  const bowler = inn.bowlerId ? inn.bowlers[inn.bowlerId] : null;

  return (
    <section
      aria-label="Score"
      className={
        flush === true
          ? ''
          : `border-line border-b px-4 pt-2 pb-3 ${wide ? 'lg:pb-6' : ''} ${flush === 'wide' ? 'lg:border-0 lg:p-0' : ''}`
      }
    >
      {/* A TV score box in Broadcast: the score, who is in and this over on one panel. In the
          other themes the panel is the page, with no padding and no stripe. */}
      <div
        className={`bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-3 overflow-hidden ${
          wide ? 'lg:grid lg:grid-cols-2 lg:items-center lg:gap-12' : ''
        }`}
      >
        <span
          aria-hidden="true"
          className="bg-brand pointer-events-none absolute inset-y-0 -right-16 w-40 -skew-x-[18deg] opacity-(--cr-panel-stripe)"
        />
        <div className="relative flex flex-col gap-1">
          {showScore && (
            <div
              className={`flex items-baseline justify-between ${wide ? 'lg:justify-start lg:gap-5' : ''}`}
            >
              <p
                className={`font-display text-4xl font-bold tabular-nums ${wide ? 'lg:text-panel-score lg:text-6xl' : ''}`}
              >
                {roster[board.battingSide].name} {board.runs}/{board.wickets}
              </p>
              <p className="font-score text-panel-muted text-xl">{board.overs} ov</p>
            </div>
          )}
          <p className="text-panel-muted text-sm">
            {board.superOver && <strong className="text-panel-ink">Super over · </strong>}
            RR {board.runRate}
            {state.result && ` · Match over: ${resultText(state.result, roster)}`}
            {board.chase && (
              <>
                {' · '}
                <strong className="text-panel-brand font-display">
                  Need {board.chase.need}
                  {board.chase.ballsLeft !== null ? ` off ${board.chase.ballsLeft}` : ''}
                </strong>
                {` · RRR ${board.chase.requiredRate}`}
              </>
            )}
            {reduced && !state.result && ` · ${reduced}`}
            {board.freeHit && <strong className="text-panel-extra"> · FREE HIT</strong>}
          </p>
        </div>
        <div className="relative flex flex-col gap-2">
          <div className="flex flex-col gap-1 text-base">
            {batter(inn.strikerId, true)}
            {batter(inn.nonStrikerId, false)}
          </div>
          {bowler && inn.bowlerId && (
            <p className="text-panel-muted text-sm">
              ● {names[inn.bowlerId] ?? inn.bowlerId}{' '}
              {Math.floor(bowler.legalBalls / state.conditions.ballsPerOver)}.
              {bowler.legalBalls % state.conditions.ballsPerOver}-{bowler.runs}-{bowler.wickets}
            </p>
          )}
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="font-display text-panel-muted text-sm font-bold">
              This over
            </span>
            <ol aria-label="This over" className="flex flex-wrap gap-2">
              {over.map((ball, i) => (
                <li
                  key={i}
                  className={`rounded-button font-score flex size-9 items-center justify-center border-2 text-base font-bold ${panelBallStyle(ball.label)}`}
                >
                  {ball.label}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
