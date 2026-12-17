import { describe, expect, it } from 'vitest';
import { canEditTournamentSquad } from '../tournaments/api';
import { managesTeam, type TeamWithSquad } from './api';

const team = (ownerId: string, captain: { id: string; profileId: string | null } | null) =>
  ({
    owner_id: ownerId,
    captainId: captain?.id ?? null,
    squad: captain ? [{ id: captain.id, profile_id: captain.profileId }] : [],
  }) as unknown as TeamWithSquad;

describe('who manages a team', () => {
  it('is the owner, and the account linked to the captain', () => {
    const eagles = team('owner', { id: 'kiran-record', profileId: 'kiran' });
    expect(managesTeam(eagles, 'owner')).toBe(true);
    expect(managesTeam(eagles, 'kiran')).toBe(true);
    expect(managesTeam(eagles, 'bilal')).toBe(false);
    expect(managesTeam(eagles, null)).toBe(false);
  });

  it('a captain who hasn’t joined gives nobody rights', () => {
    expect(managesTeam(team('owner', { id: 'kiran-record', profileId: null }), 'kiran')).toBe(
      false,
    );
  });
});

describe('who edits a tournament squad', () => {
  const eagles = { owner_id: 'owner', captainAccountId: 'kiran' };
  const open = { owner_id: 'organizer', status: 'live', squads_final_at: null };
  const final = { ...open, squads_final_at: '2026-12-17T10:00:00Z' };

  it('the team’s managers until the organizer marks squads final', () => {
    expect(canEditTournamentSquad(open, eagles, 'owner')).toBe(true);
    expect(canEditTournamentSquad(open, eagles, 'kiran')).toBe(true);
    expect(canEditTournamentSquad(final, eagles, 'kiran')).toBe(false);
    expect(canEditTournamentSquad(open, eagles, 'bilal')).toBe(false);
  });

  it('the organizer always, until the tournament is finished', () => {
    expect(canEditTournamentSquad(final, eagles, 'organizer')).toBe(true);
    expect(canEditTournamentSquad({ ...open, status: 'completed' }, eagles, 'organizer')).toBe(
      false,
    );
  });
});
