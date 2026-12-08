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

describe('bowlers allowed more overs', () => {
  const parse = (overrides: object) =>
    PlayingConditionsSchema.safeParse({ ...PRESETS.t5, maxOversPerBowler: 1, ...overrides });
  const messages = (overrides: object) => {
    const result = parse(overrides);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it('defaults to none, so existing matches are unchanged', () => {
    expect(getPreset('t20').bowlersAllowedMore).toEqual([]);
  });

  it('accepts allowances above the normal limit and within the innings', () => {
    expect(parse({ bowlersAllowedMore: [{ bowlers: 1, maxOvers: 2 }] }).success).toBe(true);
  });

  it('needs a normal limit to be more than', () => {
    expect(
      messages({ maxOversPerBowler: null, bowlersAllowedMore: [{ bowlers: 1, maxOvers: 2 }] }),
    ).toEqual(['Set the overs per bowler before allowing some bowlers more.']);
  });

  it('must be more than the normal limit and fit the innings', () => {
    expect(messages({ bowlersAllowedMore: [{ bowlers: 1, maxOvers: 1 }] })).toEqual([
      'Must be more than the overs every bowler may bowl.',
    ]);
    expect(messages({ bowlersAllowedMore: [{ bowlers: 1, maxOvers: 6 }] })).toEqual([
      'A bowler cannot be allowed more overs than the innings has.',
    ]);
  });
});
