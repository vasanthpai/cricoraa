import { describe, expect, it } from 'vitest';
import { formatNrr, netRunRate, nrrBalls } from '../src/nrr';
import { formatOvers } from '../src/format';

describe('net run rate', () => {
  it('uses balls, not decimal overs', () => {
    // 150 off 19.4 overs (118 balls) vs 140 off 20 overs (120 balls)
    const nrr = netRunRate([
      {
        ballsPerOver: 6,
        batting: { runs: 150, legalBalls: 118, allOut: false, quotaBalls: 120 },
        bowling: { runs: 140, legalBalls: 120, allOut: false, quotaBalls: 120 },
      },
    ]);
    expect(nrr).toBeCloseTo(150 / (118 / 6) - 140 / 20, 10);
    expect(formatNrr(nrr)).toBe('+0.627');
  });

  it('counts an all-out innings as the full quota of overs', () => {
    expect(nrrBalls({ runs: 90, legalBalls: 70, allOut: true, quotaBalls: 120 })).toBe(120);
    expect(nrrBalls({ runs: 90, legalBalls: 70, allOut: false, quotaBalls: 120 })).toBe(70);
  });

  it('aggregates across matches before dividing', () => {
    const nrr = netRunRate([
      {
        ballsPerOver: 6,
        batting: { runs: 60, legalBalls: 60, allOut: false, quotaBalls: 60 },
        bowling: { runs: 50, legalBalls: 60, allOut: false, quotaBalls: 60 },
      },
      {
        ballsPerOver: 6,
        batting: { runs: 40, legalBalls: 30, allOut: false, quotaBalls: 60 },
        bowling: { runs: 39, legalBalls: 60, allOut: false, quotaBalls: 60 },
      },
    ]);
    expect(nrr).toBeCloseTo(100 / 15 - 89 / 20, 10);
  });

  it('formats negative values and overs', () => {
    expect(formatNrr(-0.5)).toBe('-0.500');
    expect(formatOvers(22, 6)).toBe('3.4');
    expect(formatOvers(16, 8)).toBe('2.0');
  });
});
