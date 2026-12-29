import { describe, expect, it } from 'vitest';
import { cardKey, matchCardUrl, shouldUploadCard } from './match-card';
import type { MatchSummary } from './summary';

const side = (team: string, score: string) => ({
  team,
  score,
  overs: '5',
  batters: [],
  bowlers: [],
});
const summary: MatchSummary = {
  heading: 'Lions v Tigers',
  status: 'Lions won by 5 runs',
  finished: true,
  details: 'Maidan · 22 Dec 2026',
  sides: [side('Lions', '60/3'), side('Tigers', '55/7')],
  superOver: null,
  playerOfMatch: null,
};
const match = { visibility: 'public', created_by: 'me', assigned_scorer_id: null };

describe('the match card for link previews', () => {
  it('is made for a finished public match, by whoever scores it', () => {
    expect(shouldUploadCard(match, summary, 'me')).toBe(true);
    expect(
      shouldUploadCard({ ...match, created_by: 'them', assigned_scorer_id: 'me' }, summary, 'me'),
    ).toBe(true);
  });

  it('never for a private match, an unfinished one, or a viewer', () => {
    expect(shouldUploadCard({ ...match, visibility: 'private' }, summary, 'me')).toBe(false);
    expect(shouldUploadCard(match, { ...summary, finished: false }, 'me')).toBe(false);
    expect(shouldUploadCard(match, summary, 'someone')).toBe(false);
    expect(shouldUploadCard(match, summary, null)).toBe(false);
  });

  it('is made again only when what it shows changes', () => {
    expect(cardKey({ ...summary, details: 'Another ground' })).toBe(cardKey(summary));
    expect(cardKey({ ...summary, status: 'Tigers won by 1 wicket' })).not.toBe(cardKey(summary));
    expect(cardKey({ ...summary, sides: [side('Lions', '61/3'), summary.sides[1]] })).not.toBe(
      cardKey(summary),
    );
  });

  it('lives at a fixed address per match', () => {
    expect(matchCardUrl('https://db.example', 'abc')).toBe(
      'https://db.example/storage/v1/object/public/images/matches/abc.jpg',
    );
  });
});
