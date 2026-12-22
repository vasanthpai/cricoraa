import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './markdown';
import { periodText, rowText, statsRequest, statsSource, statsTitle } from './stats';

describe('stats blocks', () => {
  it('have a heading from what they show', () => {
    expect(statsTitle({ kind: 'leaderboard', what: 'runs', format: 10, period: '2026-12' })).toBe(
      'Most runs in 10-over matches · December 2026',
    );
    expect(statsTitle({ kind: 'stat', what: 'sixes', period: '2026' })).toBe('Sixes hit · 2026');
    expect(statsTitle({ kind: 'records', what: 'bestBowling', title: 'Wicket kings' })).toBe(
      'Wicket kings',
    );
    expect(periodText('all')).toBeNull();
  });

  it('name players with an account, and others by their team', () => {
    const query = { kind: 'leaderboard', what: 'runs' } as const;
    expect(rowText(query, { player: 'Asha', team: 'Lions', value: 75, matches: 2 })).toEqual({
      who: 'Asha',
      figure: '75 runs',
      detail: 'Lions, 2 matches',
    });
    expect(rowText(query, { player: null, team: 'Tigers', value: 1, matches: 1 }).who).toBe(
      'A Tigers player',
    );
  });

  it('write records the way cricket people read them', () => {
    expect(
      rowText(
        { kind: 'records', what: 'highestScores' },
        { player: 'Asha', team: 'Lions', against: 'Tigers', runs: 45, balls: 30, notOut: true },
      ),
    ).toEqual({ who: 'Asha', figure: '45* (30)', detail: 'Lions v Tigers' });
    expect(
      rowText(
        { kind: 'records', what: 'biggestChases' },
        { team: 'Tigers', against: 'Lions', target: 81, runs: 81, wickets: 4, balls: 58 },
      ).detail,
    ).toBe('v Lions: 81/4 in 58 balls');
  });

  it('are written back as the post’s text, and read again the same', () => {
    const query = {
      kind: 'records',
      what: 'highestTotals',
      title: 'Big totals',
      tournament: 'open-cup',
      format: 10,
      period: '2026-12',
      limit: 5,
    } as const;
    expect(parseMarkdown(statsSource(query))).toEqual([{ type: 'stats', query }]);
    expect(statsRequest(query)).not.toHaveProperty('title');
  });
});
