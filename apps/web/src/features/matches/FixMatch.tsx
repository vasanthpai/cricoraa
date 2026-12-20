import type { MatchState } from '@cricoraa/engine';
import type { MatchEvent } from '@cricoraa/schema';
import { useState, type FormEvent } from 'react';
import { useOnline } from '../../lib/use-online';
import { FormError, OfflineNotice, PrimaryButton, SelectField } from '../teams/fields';
import {
  fixErrorMessage,
  useChangeToss,
  useMovePlayer,
  useSwapChoices,
  useSwapPlayer,
  type MatchDetails,
} from './api';
import { helpOpenUntil, tookPart, tossProblem } from './fix-match';
import { HelpForm, HelpOpen, SupportNotice } from './GetHelp';
import type { Toss } from './setup';
import { TossStep } from './setup-steps';

type Props = { match: MatchDetails; state: MatchState | null; events: MatchEvent[] };

/**
 * A wrong toss or a wrong name in the XI, put right by the organizer, the scorer or, when they
 * asked for help, support.
 */
export function FixMatch({
  asSupport,
  onMoved,
  ...props
}: Props & { asSupport: boolean; onMoved: () => void }) {
  const [open, setOpen] = useState<'toss' | 'player' | 'help' | null>(null);
  const helping = helpOpenUntil(props.match) !== null;
  const [done, setDone] = useState<string | null>(null);
  const finish = (message: string) => {
    setOpen(null);
    setDone(message);
  };
  const toggle = (which: 'toss' | 'player' | 'help', label: string) => (
    <button
      type="button"
      aria-expanded={open === which}
      onClick={() => {
        setDone(null);
        setOpen(open === which ? null : which);
      }}
      className="text-brand min-h-11 text-sm font-semibold"
    >
      {label}
    </button>
  );

  return (
    <section aria-label="Fix a mistake" className="flex flex-col gap-3">
      {asSupport ? <SupportNotice match={props.match} /> : <HelpOpen match={props.match} />}
      <div className="flex flex-wrap items-center gap-x-5">
        <span className="text-ink-muted text-sm">Something wrong?</span>
        {toggle('toss', 'Change the toss')}
        {toggle('player', 'Swap a player')}
        {!asSupport && !helping && toggle('help', 'Get help')}
      </div>
      {done && (
        <p role="status" className="bg-surface-muted rounded-card px-4 py-3 text-sm">
          {done}
        </p>
      )}
      {open === 'toss' && <TossForm {...props} onDone={finish} />}
      {open === 'player' && (
        <PlayerForm {...props} asSupport={asSupport} onMoved={onMoved} onDone={finish} />
      )}
      {open === 'help' && <HelpForm match={props.match} onDone={finish} />}
    </section>
  );
}

const CARD = 'bg-surface border-line rounded-card flex flex-col gap-4 border p-4 md:max-w-xl';

function TossForm({ match, state, onDone }: Props & { onDone: (message: string) => void }) {
  const online = useOnline();
  const change = useChangeToss(match.id);
  const [toss, setToss] = useState<Partial<Toss>>(match.toss ?? {});
  const [error, setError] = useState<string | null>(null);
  const names = { home: match.home.name, away: match.away.name };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = tossProblem(toss, state, names);
    setError(problem);
    if (problem) return;
    change.mutate(toss as Toss, {
      onSuccess: () => onDone('Toss changed.'),
      onError: (cause) => setError(fixErrorMessage(cause)),
    });
  };

  return (
    <form onSubmit={submit} aria-label="Change the toss" className={CARD} noValidate>
      <OfflineNotice />
      <TossStep names={names} toss={toss} onToss={setToss} />
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || change.isPending}>
        {change.isPending ? 'Saving…' : 'Save the toss'}
      </PrimaryButton>
    </form>
  );
}

function PlayerForm({
  match,
  state,
  events,
  asSupport,
  onMoved,
  onDone,
}: Props & { asSupport: boolean; onMoved: () => void; onDone: (message: string) => void }) {
  const online = useOnline();
  const swap = useSwapPlayer(match.id);
  const move = useMovePlayer(match.id);
  const squads = useSwapChoices(match);
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const teams = [match.home, match.away];
  const out = match.match_players.find((entry) => entry.players.id === outId);
  const playing = new Set(match.match_players.map((entry) => entry.players.id));
  const bench = out
    ? (squads.data ?? []).filter((p) => p.teamId === out.team_id && !playing.has(p.id))
    : [];
  // Only support can choose someone who has played: their part in the match moves too.
  const moving = !!out && tookPart(outId, state, events);
  const saving = swap.isPending || move.isPending;
  const incomingName = bench.find((p) => p.id === inId)?.name;
  const role = out?.is_captain ? 'captain' : out?.is_keeper ? 'keeper' : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const incoming = bench.find((p) => p.id === inId);
    if (!out || !incoming) return setError('Choose who goes out and who comes in.');
    setError(null);
    (moving ? move : swap).mutate(
      { outId, inId },
      {
        onSuccess: () => {
          if (moving) onMoved();
          onDone(
            `${incoming.name} is in the XI instead of ${out.players.name}${
              moving ? ', with everything scored under that name' : ''
            }.`,
          );
        },
        onError: (cause) => setError(fixErrorMessage(cause)),
      },
    );
  };

  return (
    <form onSubmit={submit} aria-label="Swap a player" className={CARD} noValidate>
      <OfflineNotice />
      <p className="text-ink-muted text-sm">
        {asSupport
          ? 'For a wrong name in the XI. If that player has played, everything scored under the name moves to the right player.'
          : 'For a wrong name in the XI. Players who have batted, bowled or taken a catch can’t be swapped. If one of them is wrong, tap Get help.'}
      </p>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Player out
        <select
          value={outId}
          onChange={(event) => {
            setOutId(event.target.value);
            setInId('');
          }}
          className="bg-surface border-line rounded-button border px-3 py-3 text-base font-normal"
        >
          <option value="">Choose a player</option>
          {teams.map((team) => (
            <optgroup key={team.id} label={team.name}>
              {match.match_players
                .filter((entry) => entry.team_id === team.id)
                .sort((a, b) => a.players.name.localeCompare(b.players.name))
                .map(({ players: p }) => {
                  const played = tookPart(p.id, state, events);
                  return (
                    <option key={p.id} value={p.id} disabled={played && !asSupport}>
                      {p.name}
                      {played && ' (has played)'}
                    </option>
                  );
                })}
            </optgroup>
          ))}
        </select>
      </label>
      {out && squads.isSuccess && bench.length === 0 ? (
        <p className="text-ink-muted text-sm">
          Nobody else is in this {match.tournament_id ? 'tournament squad' : 'squad'}. Add the right
          player {match.tournament_id ? 'on the tournament’s Teams tab' : 'on the team’s page'}{' '}
          first.
        </p>
      ) : (
        <SelectField
          label="Player in"
          empty={out ? 'Choose a player' : 'First choose who goes out'}
          options={Object.fromEntries(bench.map((p) => [p.id, p.name]))}
          value={inId}
          disabled={!out}
          onChange={(event) => setInId(event.target.value)}
        />
      )}
      {role && (
        <p className="text-ink-muted text-sm">
          {out!.players.name} is the {role}, so the new player becomes {role}.
        </p>
      )}
      {moving && (
        <p className="text-extra text-sm">
          {out.players.name} has played. Every ball, wicket and catch under that name becomes{' '}
          {incomingName ?? 'the new player'}’s. The score doesn’t change.
        </p>
      )}
      {squads.isError && <FormError message="Couldn’t load the squads. Check your connection." />}
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={!online || saving}>
        {saving ? 'Saving…' : moving ? 'Move everything to the new player' : 'Swap the player'}
      </PrimaryButton>
    </form>
  );
}
