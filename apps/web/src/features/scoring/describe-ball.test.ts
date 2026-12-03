import { describe, expect, it } from 'vitest';
import { parseMatchEvent, type BallEvent } from '@cricoraa/schema';
import { describeBall } from './describe-ball';

const ball = (input: object) => parseMatchEvent({ type: 'ball', ...input }) as BallEvent;

describe('describeBall', () => {
  it.each([
    [{}, '•'],
    [{ batRuns: 4, boundary: true }, '4'],
    [{ extra: 'wide' }, 'wd'],
    [{ extra: 'wide', extraRuns: 2 }, '3wd'],
    [{ extra: 'noBall', batRuns: 4 }, 'nb4'],
    [{ extra: 'noBall', extraRuns: 2, noBallRunsKind: 'bye' }, 'nb+2b'],
    [{ extra: 'noBall', extraRuns: 1, noBallRunsKind: 'legBye' }, 'nb+1lb'],
    [{ extra: 'noBall', extraRuns: 1 }, 'nb+1b'],
    [{ extra: 'bye', extraRuns: 2 }, '2b'],
    [{ wicket: { kind: 'bowled', playerOutId: 'h1' } }, 'W'],
  ])('%j → %s', (input, label) => {
    expect(describeBall(ball(input))).toBe(label);
  });
});
