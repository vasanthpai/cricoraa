import { useState } from 'react';
import { HandOverPanel } from '../teams/HandOver';
import {
  tournamentHandOverText,
  useCreateTournamentOwnerInvite,
  useRevokeTournamentOwnerInvite,
  useTournamentOwnerInvite,
} from '../teams/invites';
import type { TournamentDetails } from './api';

/** The organizer gives the tournament to someone else, with the teams they own in it if they say so. */
export function HandOverTournament({ tournament: t }: { tournament: TournamentDetails }) {
  const [open, setOpen] = useState(false);
  const [withTeams, setWithTeams] = useState(false);
  const invite = useTournamentOwnerInvite(t.id, open);
  const create = useCreateTournamentOwnerInvite(t.id);
  const revoke = useRevokeTournamentOwnerInvite(t.id);
  const mine = t.teams.filter((team) => team.owner_id === t.owner_id).map((team) => team.name);
  const names = mine.join(', ');
  // A waiting link keeps what was chosen for it: stop it to choose again.
  const include = invite.data?.include_teams ?? withTeams;

  return (
    <HandOverPanel
      what="tournament"
      open={open}
      onOpen={() => setOpen(true)}
      shareText={tournamentHandOverText(t.name)}
      waitingUntil={invite.data?.expires_at}
      busy={create.isPending || revoke.isPending || invite.isPending}
      onMake={() => create.mutateAsync(include)}
      onStop={() => revoke.mutateAsync()}
    >
      <p className="text-ink-muted text-sm">
        Send this link to the person who should run {t.name}. When they accept, the fixtures,
        results and table are theirs to manage, and you can’t change them any more. If you’re
        scoring a match at that moment, you can finish it.
      </p>
      {mine.length > 0 &&
        (invite.data ? (
          <p className="text-sm">
            {include ? `Your teams go with it: ${names}.` : `Your teams stay with you: ${names}.`}
          </p>
        ) : (
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={withTeams}
              onChange={(event) => setWithTeams(event.target.checked)}
              className="mt-1"
            />
            <span>
              Hand over my teams too
              <span className="text-ink-muted block text-sm">
                {names}. If you keep them, only you and their captains can change those teams.
              </span>
            </span>
          </label>
        ))}
    </HandOverPanel>
  );
}
