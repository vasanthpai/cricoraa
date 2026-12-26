import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { FORM_PAGE } from '../../components/page';
import { useOnline } from '../../lib/use-online';
import { useLastXi } from '../matches/api';
import { xiProblem, xisClash, type Side, type Toss, type XiSelection } from '../matches/setup';
import { TossStep, XiPicker } from '../matches/setup-steps';
import { FormError, OfflineNotice, PrimaryButton } from '../teams/fields';
import { tournamentErrorMessage, useFixtures, useStartFixture, useTournament } from './api';

const STEPS = ['Home XI', 'Away XI', 'Toss'] as const;
const emptyXi = (): XiSelection => ({ playerIds: [], captainId: null, keeperId: null });

/** A fixture's toss and playing XIs, picked from the tournament squads. */
export function StartFixture() {
  const { tournamentId = '', matchId = '' } = useParams();
  const navigate = useNavigate();
  const online = useOnline();
  const tournament = useTournament(tournamentId);
  const fixtures = useFixtures(tournamentId);
  const start = useStartFixture();

  const [step, setStep] = useState(0);
  const [homeXi, setHomeXi] = useState(emptyXi);
  const [awayXi, setAwayXi] = useState(emptyXi);
  const [toss, setToss] = useState<Partial<Toss>>({});
  const [error, setError] = useState<string | null>(null);

  const fixture = fixtures.data?.find((f) => f.id === matchId);
  const homeLast = useLastXi(fixture?.home_team_id);
  const awayLast = useLastXi(fixture?.away_team_id);
  if (tournament.isPending || fixtures.isPending) {
    return <main className="text-ink-muted mx-auto max-w-md p-6">Loading match…</main>;
  }
  if (!tournament.data || !fixture) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-2xl font-bold">Match not found</h1>
        <Link to={`/tournaments/${tournamentId}`} className="text-brand font-semibold">
          Back to the tournament
        </Link>
      </main>
    );
  }

  const t = tournament.data;
  const team = (side: Side) =>
    t.teams.find((x) => x.id === (side === 'home' ? fixture.home_team_id : fixture.away_team_id));
  const names = { home: team('home')?.name ?? 'Home', away: team('away')?.name ?? 'Away' };
  const stage = t.stages.find((s) => s.id === fixture.stage_id);
  const size = (stage?.conditions ?? t.playing_conditions).playersPerSide;

  const stepProblem = (): string | null => {
    if (step === 0) return xiProblem(homeXi, size);
    if (step === 1) {
      if (xisClash(homeXi.playerIds, awayXi.playerIds)) {
        return `A player picked for ${names.home} can’t play for ${names.away} too.`;
      }
      return xiProblem(awayXi, size);
    }
    return toss.winner && toss.choice ? null : 'Enter the toss.';
  };

  const next = (event: FormEvent) => {
    event.preventDefault();
    const problem = stepProblem();
    if (problem) return setError(problem);
    setError(null);
    if (step < STEPS.length - 1) return setStep(step + 1);
    if (!toss.winner || !toss.choice) return;
    start.mutate(
      { matchId, toss: { winner: toss.winner, choice: toss.choice }, homeXi, awayXi },
      {
        onSuccess: () => void navigate(`/matches/${matchId}`, { replace: true }),
        onError: (cause) => setError(tournamentErrorMessage(cause, 'start the match')),
      },
    );
  };

  return (
    <main className={FORM_PAGE}>
      <header className="flex flex-col gap-1">
        <p className="text-ink-muted text-sm">
          {t.name} · Match {fixture.match_number} · step {step + 1} of {STEPS.length}
        </p>
        <h1 className="text-2xl font-bold">
          {step === 0 ? `${names.home} XI` : step === 1 ? `${names.away} XI` : 'Toss'}
        </h1>
      </header>
      <OfflineNotice />
      <form onSubmit={next} aria-label={STEPS[step]} className="flex flex-col gap-6" noValidate>
        {step === 0 && (
          <XiPicker
            players={team('home')?.squad ?? []}
            captainId={team('home')?.captainId}
            lastXi={homeLast.data}
            xi={homeXi}
            onChange={setHomeXi}
            size={size}
          />
        )}
        {step === 1 && (
          <XiPicker
            players={team('away')?.squad ?? []}
            captainId={team('away')?.captainId}
            lastXi={awayLast.data}
            xi={awayXi}
            onChange={setAwayXi}
            size={size}
            unavailable={homeXi.playerIds}
          />
        )}
        {step === 2 && <TossStep names={names} toss={toss} onToss={setToss} />}
        {step < 2 && (
          <p className="text-ink-muted text-sm">
            Players come from the tournament squad. Change it on the tournament’s Teams tab.
          </p>
        )}
        <FormError message={error} />
        <div className="flex gap-3">
          {step > 0 && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep(step - 1);
              }}
              className="border-line rounded-button border px-4 py-3 font-semibold"
            >
              Back
            </button>
          )}
          <div className="flex flex-1 flex-col">
            {step < STEPS.length - 1 ? (
              <PrimaryButton type="submit">Next</PrimaryButton>
            ) : (
              <PrimaryButton type="submit" disabled={!online || start.isPending}>
                {start.isPending ? 'Starting…' : 'Start match'}
              </PrimaryButton>
            )}
          </div>
        </div>
      </form>
    </main>
  );
}
