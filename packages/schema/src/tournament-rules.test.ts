import { describe, expect, it } from 'vitest';
import {
  TOURNAMENT_RULES_PRESETS,
  TournamentRulesSchema,
  getTournamentRulesPreset,
  parseTournamentRules,
} from './index';

describe('tournament rules', () => {
  it('fills the standard defaults', () => {
    const rules = parseTournamentRules({ schemaVersion: 1, name: 'Sunday League' });
    expect(rules.points).toEqual({
      win: 2,
      tie: 1,
      noResult: 1,
      loss: 0,
      awardedWin: 2,
      awardedLoss: 0,
    });
    expect(rules.tieBreakers).toEqual(['nrr', 'headToHead', 'drawOfLots']);
    expect(rules.oneTeamPerPlayer).toBe(true);
  });

  it('every preset is valid', () => {
    for (const preset of Object.values(TOURNAMENT_RULES_PRESETS)) {
      expect(() => TournamentRulesSchema.parse(preset)).not.toThrow();
    }
  });

  it('presets differ where they say they do', () => {
    expect(getTournamentRulesPreset('icc').tieBreakers).toEqual([
      'wins',
      'nrr',
      'headToHead',
      'drawOfLots',
    ]);
    expect(getTournamentRulesPreset('noShowPenalty').points.awardedLoss).toBe(-1);
  });

  it('getTournamentRulesPreset returns a copy', () => {
    const copy = getTournamentRulesPreset('standard');
    copy.points.win = 4;
    expect(getTournamentRulesPreset('standard').points.win).toBe(2);
  });

  it('rejects a tie-breaker listed twice', () => {
    const r = TournamentRulesSchema.safeParse({
      schemaVersion: 1,
      name: 'x',
      tieBreakers: ['nrr', 'nrr'],
    });
    expect(r.success).toBe(false);
  });

  it('only allows the draw of lots last', () => {
    const r = TournamentRulesSchema.safeParse({
      schemaVersion: 1,
      name: 'x',
      tieBreakers: ['drawOfLots', 'nrr'],
    });
    expect(r.success).toBe(false);
  });

  it('rejects a win worth fewer points than a loss', () => {
    const r = TournamentRulesSchema.safeParse({
      schemaVersion: 1,
      name: 'x',
      points: { win: 0, loss: 1 },
    });
    expect(r.success).toBe(false);
  });
});
