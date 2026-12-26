import { describe, expect, it } from 'vitest';
import { scoreText, teamName, toRow } from './list-api';

const raw = {
  id: 'm1',
  status: 'completed',
  played_at: '2026-12-21T10:00:00+00:00',
  tournament_id: null,
  tournament_name: null,
  tournament_slug: null,
  home: { id: 'h', name: 'Lions', short_name: 'LIO', logo_path: null, colour: null },
  away: { id: 'a', name: 'Tigers', short_name: null, logo_path: null, colour: null },
  overs: 10,
  balls_per_over: 6,
  innings: [
    { battingSide: 'home', runs: 88, wickets: 3, legalBalls: 60 },
    { battingSide: 'away', runs: 70, wickets: 9, legalBalls: 58 },
  ],
  result: { kind: 'win', winner: 'home', margin: { type: 'runs', runs: 18 } },
};

describe('match list rows', () => {
  it('shows each side’s score with its overs', () => {
    const row = toRow(raw);
    expect(scoreText(row, 'home')).toBe('88/3 (10)');
    expect(scoreText(row, 'away')).toBe('70/9 (9.4)');
  });

  it('has no score for a side that hasn’t batted', () => {
    expect(scoreText(toRow({ ...raw, innings: [] }), 'home')).toBeNull();
  });

  it('uses the short name when there is one', () => {
    const row = toRow(raw);
    expect(teamName(row.home)).toBe('LIO');
    expect(teamName(row.away)).toBe('Tigers');
  });

  it('keeps the tournament only when it has a name and link', () => {
    expect(toRow(raw).tournament).toBeNull();
    expect(
      toRow({ ...raw, tournament_id: 't', tournament_name: 'Cup', tournament_slug: 'cup' })
        .tournament,
    ).toEqual({ id: 't', name: 'Cup', slug: 'cup' });
  });
});
