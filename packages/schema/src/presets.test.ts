import { describe, expect, it } from 'vitest';
import { PRESETS, PlayingConditionsSchema, getPreset } from './index';

describe('presets', () => {
  it('every preset is valid Playing Conditions', () => {
    for (const preset of Object.values(PRESETS)) {
      expect(() => PlayingConditionsSchema.parse(preset)).not.toThrow();
    }
  });

  it('fills defaults', () => {
    const t20 = getPreset('t20');
    expect(t20.ballsPerOver).toBe(6);
    expect(t20.extras.wideRuns).toBe(1);
    expect(t20.retirement.retireAtRuns).toBeNull();
  });

  it('getPreset returns a copy that cannot mutate the catalogue', () => {
    const copy = getPreset('t10');
    copy.oversPerInnings = 3;
    expect(PRESETS.t10.oversPerInnings).toBe(10);
  });

  it('rejects a bowler limit larger than the innings', () => {
    const result = PlayingConditionsSchema.safeParse({
      ...PRESETS.t5,
      maxOversPerBowler: 6,
    });
    expect(result.success).toBe(false);
  });
});
