import { chasingNeed, formatOvers, type MatchState } from '@cricoraa/engine';
import type { TeamSide } from '@cricoraa/schema';
import { useCallback, useMemo, useState } from 'react';
import { SelectField, TextField } from '../teams/fields';
import { useFixtures, useTournament } from './api';
import {
  aimChoices,
  aimFromKey,
  aimKey,
  aimText,
  battingFirstText,
  chaseQuestion,
  chasingText,
  defaultAim,
  fixtureContext,
  needQuestion,
  sideNeeds,
  type Assumed,
  type FixtureContext,
} from './calculator';

const SIDES: TeamSide[] = ['home', 'away'];

/** "What they need" on an upcoming league fixture: worked out only when opened. */
export function WhatTheyNeed({
  ctx,
  teamName,
}: {
  ctx: FixtureContext;
  teamName: (id: string) => string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="text-brand cursor-pointer font-semibold">What they need</summary>
      {open && <NeedsPanel ctx={ctx} teamName={teamName} />}
    </details>
  );
}

function NeedsPanel({ ctx, teamName }: { ctx: FixtureContext; teamName: (id: string) => string }) {
  const f = ctx.fixture;
  const ids = { home: f.home_team_id, away: f.away_team_id };
  const [scoreText, setScoreText] = useState(String(ctx.score));
  const [aims, setAims] = useState(() => ({
    home: defaultAim(ctx, ids.home),
    away: defaultAim(ctx, ids.away),
  }));
  const [assumed, setAssumed] = useState<Assumed>({});
  const typed = Number.parseInt(scoreText, 10);
  const score = Number.isFinite(typed) && typed >= 1 && typed <= 999 ? typed : null;

  const needs = useMemo(
    () =>
      score === null
        ? null
        : {
            home: sideNeeds(needQuestion(ctx, 'home', aims.home, assumed, score), score),
            away: sideNeeds(needQuestion(ctx, 'away', aims.away, assumed, score), score),
          },
    [ctx, aims, assumed, score],
  );
  const overs = ctx.quotaBalls / ctx.ballsPerOver;

  return (
    <div className="mt-3 flex flex-col gap-4">
      <TextField
        label="First-innings score to assume"
        type="number"
        inputMode="numeric"
        min={1}
        max={999}
        value={scoreText}
        onChange={(event) => setScoreText(event.target.value)}
      />
      {SIDES.map((side) => {
        const team = teamName(ids[side]);
        const other = teamName(ids[side === 'home' ? 'away' : 'home']);
        const need = needs?.[side];
        return (
          <section key={side} aria-label={`What ${team} need`} className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {team} want to
              <select
                value={aimKey(aims[side])}
                onChange={(event) =>
                  setAims((held) => ({ ...held, [side]: aimFromKey(event.target.value) }))
                }
                className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
              >
                {aimChoices(ctx, ids[side]).map((aim) => (
                  <option key={aimKey(aim)} value={aimKey(aim)}>
                    {aimText(aim, teamName)}
                  </option>
                ))}
              </select>
            </label>
            {need && score !== null && (
              <ul className="flex flex-col gap-1 text-sm">
                <li>
                  <span className="font-semibold">Batting first</span>, scoring {score}:{' '}
                  {lower(battingFirstText(need.battingFirst))}.
                </li>
                <li>
                  <span className="font-semibold">Chasing</span>, if {other} score {score}:{' '}
                  {lower(chasingText(need.chasing, ctx.ballsPerOver))}.
                </li>
              </ul>
            )}
          </section>
        );
      })}
      {ctx.remaining.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">The group’s other matches</legend>
          {ctx.remaining.map((x) => {
            const home = teamName(x.home_team_id);
            const away = teamName(x.away_team_id);
            return (
              <SelectField
                key={x.id}
                label={`${home} v ${away}`}
                empty="Leave out"
                value={assumed[x.id] ?? ''}
                onChange={(event) => {
                  const winner = event.target.value as TeamSide | '';
                  setAssumed(({ [x.id]: _, ...rest }) =>
                    winner ? { ...rest, [x.id]: winner } : rest,
                  );
                }}
                options={{ home: `${home} win`, away: `${away} win` }}
              />
            );
          })}
        </fieldset>
      )}
      <p className="text-ink-muted text-xs">
        Worked out from the table as it stands, with both innings lasting the full {overs}{' '}
        {overs === 1 ? 'over' : 'overs'} and nobody bowled out.
        {ctx.remaining.length > 0 &&
          ' Other matches count only if you pick a result; a picked result is a one-run win.'}
      </p>
    </div>
  );
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * At the innings break of a league match (and through the chase): what the chasing side needs to
 * reach its default aim, for the scoring screen and the live page.
 */
export function ChaseNeed({
  ctx,
  state,
  teamName,
}: {
  ctx: FixtureContext;
  state: MatchState;
  teamName: (id: string) => string;
}) {
  const text = useMemo(() => {
    const chasingSide: TeamSide = state.innings[0]?.battingSide === 'home' ? 'away' : 'home';
    const chasingId = chasingSide === 'home' ? ctx.fixture.home_team_id : ctx.fixture.away_team_id;
    const aim = defaultAim(ctx, chasingId);
    const chase = chaseQuestion(ctx, state, aim);
    if (!chase) return null;
    const need = chasingNeed(chase.question, chase.first);
    const team = teamName(chasingId);
    const goal = aimText(aim, teamName);
    if (need.kind === 'impossible') return `Even a win won’t let ${team} ${goal}.`;
    if (need.kind === 'anyWin') return `A win is enough for ${team} to ${goal}.`;
    return `To ${goal}, ${team} need ${need.target} in ${formatOvers(need.balls, ctx.ballsPerOver)} overs or fewer.`;
  }, [ctx, state, teamName]);
  if (!text) return null;
  return (
    <p className="bg-surface-muted rounded-card mx-4 px-4 py-3 text-sm" role="status">
      {text}
    </p>
  );
}

/**
 * The chase line for a tournament match, loading the tournament's table. Shown from the innings
 * break until the result; nothing when offline or outside a league stage.
 */
export function TournamentChaseNeed({
  tournamentId,
  matchId,
  state,
}: {
  tournamentId: string | null;
  matchId: string;
  state: MatchState;
}) {
  const first = state.innings[0];
  const chasing =
    !!first && first.closed !== null && first.superOver === null && state.result === null;
  if (!tournamentId || !chasing) return null;
  return <LoadedChaseNeed tournamentId={tournamentId} matchId={matchId} state={state} />;
}

function LoadedChaseNeed({
  tournamentId,
  matchId,
  state,
}: {
  tournamentId: string;
  matchId: string;
  state: MatchState;
}) {
  const tournament = useTournament(tournamentId);
  const fixtures = useFixtures(tournamentId);
  const t = tournament.data;
  const ctx = useMemo(() => {
    if (!t || !fixtures.data) return null;
    // This phone's state is newer than the stored snapshot.
    const list = fixtures.data.map((f) => (f.id === matchId ? { ...f, state } : f));
    const fixture = list.find((f) => f.id === matchId);
    return fixture ? fixtureContext(t, list, fixture) : null;
  }, [t, fixtures.data, matchId, state]);
  const teamName = useCallback(
    (id: string) => t?.teams.find((team) => team.id === id)?.name ?? 'Team',
    [t],
  );
  return ctx ? <ChaseNeed ctx={ctx} state={state} teamName={teamName} /> : null;
}
