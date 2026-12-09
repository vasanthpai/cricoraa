import { describe, expect, it } from 'vitest';
import { getPreset, parseMatchEvent, type MatchEventInput } from '@cricoraa/schema';
import type { MatchDetails } from './api';
import { inProgress } from './in-progress';

const match = {
  playing_conditions: { ...getPreset('t5'), playersPerSide: 3, oversPerInnings: 1 },
  home: { id: 'h', name: 'Lions', short_name: null },
  away: { id: 'a', name: 'Tigers', short_name: null },
} as unknown as MatchDetails;

const events = (inputs: MatchEventInput[]) => inputs.map(parseMatchEvent);
const open = (side: 'home' | 'away'): MatchEventInput => ({
  type: 'inningsStart',
  battingSide: side,
  strikerId: `${side}1`,
  nonStrikerId: `${side}2`,
  bowlerId: side === 'home' ? 'away1' : 'home1',
});

describe('inProgress', () => {
  it('lists a match being scored with its score', () => {
    expect(inProgress('m1', match, events([open('home'), { type: 'ball', batRuns: 4 }]))).toEqual({
      matchId: 'm1',
      title: 'Lions v Tigers',
      score: 'Lions 4/0 (0.1 ov)',
    });
  });

  it('leaves out matches with no balls or a result', () => {
    expect(inProgress('m1', match, [])).toBeNull();
    const sixBalls = Array.from({ length: 6 }, (): MatchEventInput => ({
      type: 'ball',
      batRuns: 0,
    }));
    const finished = events([
      open('home'),
      ...sixBalls,
      open('away'),
      { type: 'ball', batRuns: 1 },
    ]);
    expect(inProgress('m1', match, finished)).toBeNull();
  });
});
