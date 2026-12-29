import { describe, expect, it } from 'vitest';
import { getTournamentRulesPreset, parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import { replay, suggestPlayerOfMatch, type StatsMatch } from '../src';
import { batterIn, bowler, conditions, dot, play, repeat, run, runs, start } from './helpers';

/**
 * Player of the match (ADR 0032): the scorer names one after the result, as a match event, so
 * it works offline and syncs like a ball. The app suggests the highest impact score, with a
 * bonus for the winning side.
 */
const weights = getTournamentRulesPreset('standard').awards.impact;
const twoOvers = conditions('t5', {
  oversPerInnings: 2,
  playersPerSide: 3,
  maxOversPerBowler: null,
});
const pick = (playerId: string): MatchEventInput => ({ type: 'playerOfMatch', playerId });

/*
 * Lions (h1–h3) 11/0 in 2 overs: h1 4, 6, 1 off a1, then dots, a2 bowling the second. Tigers (a1–a3) chase 12:
 * a1 6, 4, 2 off h1 with the first three balls. Tigers win by 2 wickets.
 */
const finished: MatchEventInput[] = [
  start('home', 'h1', 'h2', 'a1'),
  runs(4, true),
  runs(6, true),
  runs(1),
  ...repeat(3, dot),
  bowler('a2'),
  ...repeat(6, dot),
  start('away', 'a1', 'a2', 'h1'),
  runs(6, true),
  runs(4, true),
  runs(2),
];

describe('player of the match', () => {
  it('the scorer names one once the match has a result', () => {
    const s = play(twoOvers, [...finished, pick('a1')]);
    expect(s.result).toMatchObject({ kind: 'win', winner: 'away' });
    expect(s.playerOfMatch).toBe('a1');
  });

  it('is refused before the result', () => {
    const r = run(twoOvers, [start('home', 'h1', 'h2', 'a1'), runs(4, true), pick('h1')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('noResultYet');
  });

  it('a second pick replaces the first', () => {
    expect(play(twoOvers, [...finished, pick('a1'), pick('h1')]).playerOfMatch).toBe('h1');
  });

  it('undo takes the pick back first, then the last ball', () => {
    const events = [...finished, pick('a1')].map(parseMatchEvent);
    const once = replay(twoOvers, [...events, parseMatchEvent({ type: 'undo' })]);
    expect(once.ok && once.value.playerOfMatch).toBeFalsy();
    expect(once.ok && once.value.result).not.toBeNull();
    const twice = replay(twoOvers, [
      ...events,
      parseMatchEvent({ type: 'undo' }),
      parseMatchEvent({ type: 'undo' }),
    ]);
    expect(twice.ok && twice.value.result).toBeNull();
  });

  it('nothing else is accepted after the result', () => {
    const r = run(twoOvers, [...finished, pick('a1'), batterIn('a3')]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('matchComplete');
  });
});

describe('the suggestion', () => {
  const match = (events: MatchEventInput[]): StatsMatch => ({
    id: 'm1',
    teams: { home: 'Lions', away: 'Tigers' },
    conditions: twoOvers,
    events: events.map(parseMatchEvent),
  });

  it('is the highest impact, with the bonus for the winning side', () => {
    const r = suggestPlayerOfMatch(match(finished), weights);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const [top, ...rest] = r.value;
    // a2's maiden, for the side that won, tops a1's 12 off 3 and h1's 11 off 3.
    expect(top).toMatchObject({ playerId: 'a2', teamId: 'Tigers', winner: true });
    expect(top!.score).toBe(top!.impact + weights.win);
    expect(rest.find((p) => p.playerId === 'h1')).toMatchObject({ winner: false });
    expect(r.value.map((p) => p.score)).toEqual(
      [...r.value.map((p) => p.score)].sort((a, b) => b - a),
    );
  });

  it('a tie or no result gives no bonus', () => {
    const tied: MatchEventInput[] = [
      start('home', 'h1', 'h2', 'a1'),
      runs(4, true),
      ...repeat(5, dot),
      bowler('a2'),
      ...repeat(6, dot),
      start('away', 'a1', 'a2', 'h1'),
      runs(4, true),
      ...repeat(5, dot),
      bowler('h2'),
      ...repeat(6, dot),
    ];
    const r = suggestPlayerOfMatch(match(tied), weights);
    expect(r.ok && r.value.every((p) => !p.winner && p.score === p.impact)).toBe(true);
  });

  it('a bonus of 0 leaves the impact order', () => {
    const r = suggestPlayerOfMatch(match(finished), { ...weights, win: 0 });
    expect(r.ok && r.value.every((p) => p.score === p.impact)).toBe(true);
  });
});
