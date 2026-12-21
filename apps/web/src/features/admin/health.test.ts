import { describe, expect, it } from 'vitest';
import { agoText, checkText, errorsLine, healthLines, matchIdIn, type AdminHealth } from './health';

const NOW = Date.parse('2026-12-18T10:00:00Z');
const ID = '30000000-0000-0000-0000-000000000001';
const fine: AdminHealth = {
  checkedAt: '2026-12-18T10:00:00Z',
  counts: { help: 0, quiet: 0, behind: 0, stuck: 0 },
  help: [],
  quiet: [],
  unfinished: 0,
  refused: [],
  behind: [],
  databaseBytes: 40_000_000,
  migration: '20261224000000',
};
const line = (health: Partial<AdminHealth>, title: string) =>
  healthLines({ ...fine, ...health }, NOW).find((l) => l.title === title)!;
const refusal = {
  matchId: ID,
  reason: 'rejected' as const,
  seq: 42,
  times: 3,
  lastAt: '2026-12-18T09:50:00Z',
  continued: false,
};

describe('new errors', () => {
  it('asks for a look only when there are some', () => {
    expect(errorsLine({ kind: 'counted', count: 0, more: false })).toMatchObject({ level: 'good' });
    expect(errorsLine({ kind: 'counted', count: 1, more: false })).toMatchObject({
      level: 'watch',
      summary: '1 open error in the last 24 hours.',
    });
    expect(errorsLine({ kind: 'counted', count: 100, more: true }).summary).toBe(
      '100 or more open errors in the last 24 hours.',
    );
  });

  it('never says fine when nobody looked', () => {
    expect(errorsLine({ kind: 'notConnected' }).level).toBe('off');
    expect(errorsLine(null).level).toBe('off');
    expect(errorsLine({ kind: 'unreachable', status: 401 })).toMatchObject({
      level: 'off',
      summary: 'Sentry refused our token.',
    });
  });
});

describe('system health', () => {
  it('is all fine when nothing is wrong', () => {
    const lines = healthLines(fine, NOW);
    expect(lines.map((l) => l.level)).toEqual(['good', 'good', 'good', 'good', 'good']);
    expect(lines.every((l) => l.advice === undefined)).toBe(true);
  });

  it('lists who asked for help, in their own words', () => {
    const help = [
      {
        matchId: ID,
        note: 'Ball 2 was a six',
        askedAt: '2026-12-18T09:00:00Z',
        until: '2026-12-19T09:00:00Z',
      },
    ];
    const asked = line(
      { help, counts: { help: 1, quiet: 0, behind: 0, stuck: 0 } },
      'Asked for help',
    );
    expect(asked).toMatchObject({
      level: 'watch',
      summary: '1 match is waiting for help.',
      matches: [{ matchId: ID, text: '“Ball 2 was a six”, 1 hour ago' }],
    });
  });

  it('a refused ball is a problem until balls arrive again', () => {
    expect(
      line(
        { refused: [refusal], counts: { help: 0, quiet: 0, behind: 0, stuck: 1 } },
        'Refused balls',
      ),
    ).toMatchObject({
      level: 'bad',
      matches: [
        {
          matchId: ID,
          text: 'The scoring rules refused a ball (entry 43, 3 times), 10 minutes ago',
        },
      ],
    });
    const continued = line({ refused: [{ ...refusal, continued: true }] }, 'Refused balls');
    expect(continued.level).toBe('watch');
  });

  it('a second phone told to wait is no emergency', () => {
    const waiting = line({ refused: [{ ...refusal, reason: 'lockHeld' }] }, 'Refused balls');
    expect(waiting.level).toBe('watch');
  });

  it('a quiet match is worth a look; an old unfinished one only a mention', () => {
    const quiet = [{ matchId: ID, lastBallAt: '2026-12-18T09:20:00Z' }];
    expect(
      line({ quiet, counts: { help: 0, quiet: 12, behind: 0, stuck: 0 } }, 'Quiet live matches'),
    ).toMatchObject({
      level: 'watch',
      summary: '12 matches had no ball for 30 minutes.',
    });
    expect(line({ unfinished: 2 }, 'Quiet live matches')).toMatchObject({
      level: 'good',
      summary:
        'No live match has gone quiet. 2 matches had no ball for a day and were never finished.',
    });
  });

  it('a score behind its balls is a problem', () => {
    const behind = [{ matchId: ID, lastBallAt: '2026-12-18T09:59:00Z' }];
    expect(line({ behind }, 'Scores behind').level).toBe('bad');
  });

  it.each([
    [340, 'good'],
    [350, 'watch'],
    [450, 'bad'],
  ])('a database of %i MB is %s', (mb, level) => {
    expect(line({ databaseBytes: mb * 1_000_000 }, 'Database size').level).toBe(level);
  });
});

describe('finding a match', () => {
  it.each([
    ID,
    `https://staging.cricoraa.pages.dev/m/${ID}`,
    `  https://cricoraa.pages.dev/matches/${ID}/score?x=1 `,
    'ABCDEF00-0000-0000-0000-000000000001',
  ])('reads %s', (text) => {
    expect(text.toLowerCase()).toContain(matchIdIn(text));
  });

  it('says no to anything else', () => {
    expect(matchIdIn('Lions v Tigers')).toBeNull();
    expect(matchIdIn('')).toBeNull();
  });
});

it('offers a rebuild only when it helps', () => {
  expect(checkText({ kind: 'matches' })).toMatchObject({ level: 'good', rebuild: false });
  expect(checkText({ kind: 'noBalls' }).rebuild).toBe(false);
  expect(checkText({ kind: 'behind', missing: 1 })).toMatchObject({
    text: 'The score misses the last entry.',
    rebuild: true,
  });
  expect(checkText({ kind: 'differs', score: true })).toMatchObject({
    level: 'bad',
    rebuild: true,
  });
  expect(checkText({ kind: 'differs', score: false })).toMatchObject({
    level: 'watch',
    rebuild: true,
  });
  expect(checkText({ kind: 'broken', seq: 4 })).toMatchObject({ level: 'bad', rebuild: false });
});

it('says how long ago', () => {
  const ago = (minutes: number) => agoText(new Date(NOW - minutes * 60_000).toISOString(), NOW);
  expect([0, 1, 59, 90, 60 * 24, 60 * 72].map(ago)).toEqual([
    'just now',
    '1 minute ago',
    '59 minutes ago',
    '2 hours ago',
    '24 hours ago',
    '3 days ago',
  ]);
});
