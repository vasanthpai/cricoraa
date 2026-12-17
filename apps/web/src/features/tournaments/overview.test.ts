import { describe, expect, it } from 'vitest';
import type { MatchState } from '@cricoraa/engine';
import { overview, type OverviewFixture } from './overview';

const now = new Date(2026, 11, 20, 9, 0);
const names: Record<string, string> = { l: 'Lions', t: 'Tigers', e: 'Eagles', p: 'Panthers' };
const teamName = (id: string) => names[id] ?? 'Team';

const fixture = (over: Partial<OverviewFixture>): OverviewFixture => ({
  id: 'f',
  status: 'scheduled',
  home_team_id: 'l',
  away_team_id: 't',
  assigned_scorer_id: null,
  scheduled_at: null,
  state: null,
  ...over,
});
const batting = {
  conditions: { ballsPerOver: 6 },
  innings: [{ battingSide: 'home', runs: 64, wickets: 2, legalBalls: 39, superOver: false }],
} as unknown as MatchState;

describe('overview', () => {
  it('counts played matches and shows the live score', () => {
    const o = overview(
      [
        fixture({ id: '1', status: 'completed' }),
        fixture({ id: '2', status: 'live', state: batting }),
        fixture({ id: '3' }),
      ],
      teamName,
      now,
    );
    expect(o).toMatchObject({ played: 1, total: 3 });
    expect(o.live).toEqual({
      fixtureId: '2',
      title: 'Lions v Tigers',
      score: 'Lions 64/2 (6.3 ov)',
    });
  });

  it('counts only today’s unstarted matches that have no scorer', () => {
    const today = new Date(2026, 11, 20, 15, 0).toISOString();
    const tomorrow = new Date(2026, 11, 21, 10, 0).toISOString();
    const o = overview(
      [
        fixture({ id: '1', scheduled_at: today }),
        fixture({ id: '2', scheduled_at: today, assigned_scorer_id: 'u1' }),
        fixture({ id: '3', scheduled_at: tomorrow }),
        fixture({ id: '4', scheduled_at: today, status: 'live' }),
        fixture({ id: '5' }),
      ],
      teamName,
      now,
    );
    expect(o.scorersToSet).toBe(1);
    expect(o.live).toMatchObject({ fixtureId: '4', score: null });
  });
});
