import { describe, expect, it } from 'vitest';
import { playerBadges } from './badges';
import { milestoneCards, seasonCards } from './cards';
import { appearance, innings, spell } from './test-appearance';

const dots = { batting: [{ kind: 'four' as const, label: '4' }], bowling: [] };

// Newest first, as the player page has them.
const page = [
  appearance(
    'm5',
    '2026-12-22T10:00:00Z',
    { batting: innings(4, 6), bowling: { ...spell(5, 18), maidens: 1, dotBalls: 13 } },
    { opponent: 'Riverside Royals', playerOfMatch: true },
  ),
  appearance(
    'm4',
    '2026-12-14T10:00:00Z',
    { batting: { ...innings(52, 34, true), fours: 5, sixes: 2, fastestFifty: 32 } },
    { balls: dots, tournament: 'Sample Premier League' },
  ),
  appearance('m3', '2026-11-30T10:00:00Z', { batting: innings(7, 9), bowling: spell(1, 30) }),
  appearance(
    'm2',
    '2026-11-02T10:00:00Z',
    { batting: innings(61, 40), bowling: spell(2, 14, 18) },
    { playerOfMatch: true },
  ),
  appearance('m1', '2025-10-20T10:00:00Z', { batting: innings(12, 10) }),
];

describe('milestoneCards', () => {
  it('makes a card for each fifty, five-for and player of the match, newest first', () => {
    expect(milestoneCards(page).map((c) => [c.key, c.title])).toEqual([
      ['m5:bowl', 'Five wickets'],
      ['m4:bat', 'Fifty'],
      ['m2:bat', 'First fifty'],
    ]);
  });

  it('puts the innings on a batting card', () => {
    const card = milestoneCards(page).find((c) => c.key === 'm4:bat')!;
    expect(card).toMatchObject({
      kind: 'fifty',
      score: '52',
      notOut: true,
      aside: '(34)',
      balls: dots.batting,
      ballsTitle: 'Every ball of the innings',
      match: 'Lakeside XI v Hillview CC · 14 Dec 2026',
      tournament: 'Sample Premier League',
      note: 'Fifty up off 32 balls',
      summary: '52* off 34 v Hillview CC',
      playerOfMatch: false,
    });
    expect(card.stats).toEqual([
      { label: 'Balls', value: '34' },
      { label: 'Fours', value: '5' },
      { label: 'Sixes', value: '2' },
      { label: 'Strike rate', value: '152.9' },
    ]);
  });

  it('puts the spell on a bowling card, and tags player of the match', () => {
    const card = milestoneCards(page)[0]!;
    expect(card).toMatchObject({
      score: '5/18',
      aside: '(4.0)',
      playerOfMatch: true,
      note: 'Lakeside XI won by 18 runs',
      summary: '5/18 v Riverside Royals',
      balls: [],
    });
    expect(card.stats.map((s) => s.value)).toEqual(['4.0', '1', '13', '4.50']);
  });

  it('calls a hat-trick a hat-trick, and gives a hundred its own title', () => {
    const cards = milestoneCards([
      appearance('h2', '2026-12-02T10:00:00Z', { batting: innings(104, 60) }),
      appearance('h1', '2026-12-01T10:00:00Z', { bowling: { ...spell(3, 20), hatTricks: 1 } }),
    ]);
    expect(cards.map((c) => [c.kind, c.title])).toEqual([
      ['hundred', 'First hundred'],
      ['hatTrick', 'Hat-trick'],
    ]);
  });

  it('gives player of the match its own card when nothing else stood out', () => {
    const [card] = milestoneCards([
      appearance(
        'p1',
        '2026-12-01T10:00:00Z',
        { batting: innings(45, 25), bowling: spell(2, 14, 18), fielding: { catches: 1 } },
        { playerOfMatch: true },
      ),
    ]);
    expect(card).toMatchObject({
      kind: 'playerOfMatch',
      title: 'Player of the match',
      score: '45',
      aside: '(25)',
      playerOfMatch: false,
      summary: '45 (25) · 2/14 (3.0) · 1 catch v Hillview CC',
    });
    expect(card!.stats.map((s) => s.value)).toEqual(['45', '180.0', '2', '1']);
  });

  it('leads with the wickets when they were the bigger part of the day', () => {
    const [card] = milestoneCards([
      appearance(
        'p2',
        '2026-12-01T10:00:00Z',
        { batting: innings(6, 8), bowling: spell(4, 12) },
        { playerOfMatch: true },
      ),
    ]);
    expect(card).toMatchObject({
      score: '4/12',
      aside: '(4.0)',
      ballsTitle: 'Every ball of the spell',
    });
  });
});

describe('seasonCards', () => {
  it('makes one card per calendar year, newest first, with the year’s figures', () => {
    const cards = seasonCards(page, playerBadges(page));
    expect(cards.map((c) => c.title)).toEqual(['Season 2026', 'Season 2025']);
    const [season] = cards;
    expect(season!.stats).toEqual([
      { label: 'Matches', value: '4' },
      { label: 'Runs', value: '124' },
      { label: 'Average', value: '41.33' },
      { label: 'Strike rate', value: '139.3' },
      { label: 'Wickets', value: '8' },
      { label: 'Best bowling', value: '5/18' },
    ]);
    expect(season!.summary).toBe('124 runs, 8 wickets in 4 matches');
    expect(season!.team).toBe('Lakeside XI');
  });

  it('shows the last five innings oldest first, and marks the fifties', () => {
    const [season] = seasonCards(page, playerBadges(page));
    expect(season!.form.map((f) => [f.label, f.fifty])).toEqual([
      ['61', true],
      ['7', false],
      ['52*', true],
      ['4', false],
    ]);
    expect(season!.form[0]!.height).toBe(1);
  });

  it('names the tournament only when the whole year was one, and keeps that year’s badges', () => {
    const [season, last] = seasonCards(page, playerBadges(page));
    expect(season!.tournament).toBe(null);
    expect(last!.tournament).toBe(null);
    expect(season!.badges.map((b) => b.kind)).toEqual(['fifty', 'fiveWickets', 'playerOfMatch']);
    expect(last!.badges).toEqual([]);
    expect(last!.summary).toBe('12 runs in 1 match');
    const one = seasonCards(page.slice(1, 2), []);
    expect(one[0]!.tournament).toBe('Sample Premier League');
  });
});
