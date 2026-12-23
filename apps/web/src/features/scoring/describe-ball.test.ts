import { describe, expect, it } from 'vitest';
import { parseMatchEvent, type BallEvent } from '@cricoraa/schema';
import { ballStyle, describeBall, panelBallStyle } from './describe-ball';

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

describe('ball colours', () => {
  it('gives fours and sixes their own colours', () => {
    expect(ballStyle('4')).toContain('text-boundary');
    expect(ballStyle('6')).toContain('text-six');
    expect(ballStyle('W')).toContain('text-wicket');
    expect(ballStyle('wd')).toContain('text-extra');
    expect(ballStyle('2')).toContain('text-ink');
  });

  it('fills wickets, fours and sixes on the score panel and outlines extras', () => {
    expect(panelBallStyle('4')).toContain('bg-panel-four');
    expect(panelBallStyle('6')).toContain('bg-panel-six');
    expect(panelBallStyle('1W')).toContain('bg-panel-wicket');
    expect(panelBallStyle('2nb')).not.toContain('bg-');
    expect(panelBallStyle('2nb')).toContain('text-panel-extra');
    expect(panelBallStyle('•')).toContain('text-panel-ink');
  });
});
