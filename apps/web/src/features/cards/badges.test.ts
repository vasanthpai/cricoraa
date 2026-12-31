import { describe, expect, it } from 'vitest';
import { playerBadges, type BadgeKind } from './badges';
import { appearance, innings, spell } from './test-appearance';

// Newest first, as the player page has them.
const page = [
  appearance('m4', '2026-12-14T10:00:00Z', { batting: innings(61, 40) }, { playerOfMatch: true }),
  appearance('m3', '2026-11-30T10:00:00Z', { batting: innings(52, 34, true) }),
  appearance(
    'm2',
    '2026-11-02T10:00:00Z',
    {
      batting: innings(12, 9),
      bowling: spell(3, 21),
      fielding: { catches: 3 },
    },
    { playerOfMatch: true },
  ),
  appearance('m1', '2026-10-20T10:00:00Z', { batting: innings(0, 1) }),
];
const badge = (kind: BadgeKind, list = page) => playerBadges(list).find((b) => b.kind === kind)!;

describe('playerBadges', () => {
  it('lists every badge in a fixed order, earned or not', () => {
    expect(playerBadges(page).map((b) => b.kind)).toEqual([
      'fifty',
      'hundred',
      'runs1000',
      'fiveWickets',
      'hatTrick',
      'safeHands',
      'playerOfMatch',
      'matches50',
      'matches100',
    ]);
  });

  it('dates a badge by the match that first earned it', () => {
    expect(badge('fifty')).toMatchObject({
      earned: true,
      earnedAt: '2026-11-30T10:00:00Z',
      status: 'Earned 30 Nov 2026',
    });
    expect(badge('safeHands')).toMatchObject({ earned: true, status: 'Earned 2 Nov 2026' });
  });

  it('counts player of the match awards instead of dating them', () => {
    expect(badge('playerOfMatch')).toMatchObject({ earned: true, status: 'Earned twice' });
    expect(badge('playerOfMatch', page.slice(0, 1)).status).toBe('Earned 14 Dec 2026');
  });

  it('shows how close a player is to the badges still to earn', () => {
    expect(badge('hundred')).toMatchObject({
      earned: false,
      earnedAt: null,
      status: 'Best so far 61',
    });
    expect(badge('runs1000').status).toBe('125 of 1,000');
    expect(badge('fiveWickets').status).toBe('Best so far 3/21');
    expect(badge('hatTrick').status).toBe('Not yet');
    expect(badge('matches50').status).toBe('4 of 50');
  });

  it('earns the running totals on the match that crosses them', () => {
    const many = Array.from({ length: 50 }, (_, i) =>
      appearance(`m${i}`, new Date(Date.UTC(2026, 0, 50 - i)).toISOString(), {
        batting: innings(25, 20),
      }),
    );
    // Oldest is the last; the 40th match takes the runs to 1,000 and the 50th is the newest.
    expect(badge('runs1000', many).earnedAt).toBe(many[10]!.playedAt);
    expect(badge('matches50', many).earnedAt).toBe(many[0]!.playedAt);
    expect(badge('matches100', many).status).toBe('50 of 100');
  });

  it('has nothing earned before a first match', () => {
    const none = playerBadges([]);
    expect(none.every((b) => !b.earned)).toBe(true);
    expect(none.find((b) => b.kind === 'fifty')!.status).toBe('Not yet');
    expect(none.find((b) => b.kind === 'safeHands')!.status).toBe('Not yet');
  });

  it('earns the bowling badges from five wickets and a hat-trick', () => {
    const bowled = [
      appearance('b1', '2026-12-01T10:00:00Z', {
        bowling: { ...spell(5, 18), hatTricks: 1 },
      }),
    ];
    expect(badge('fiveWickets', bowled).earned).toBe(true);
    expect(badge('hatTrick', bowled).earned).toBe(true);
  });
});
