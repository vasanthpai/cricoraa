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

  it('fills the stats and impact defaults, and reads rules saved before they existed', () => {
    const rules = parseTournamentRules({ schemaVersion: 1, name: 'Saved in v0.2' });
    // null: worked out from the format (see `rateMinimums` in the engine).
    expect(rules.stats).toEqual({ minBallsFaced: null, minBallsBowled: null });
    expect(rules.awards.impact).toEqual({
      run: 1,
      four: 1,
      six: 2,
      fifty: 8,
      hundred: 16,
      fastScoring: 0.5,
      wicket: 25,
      dotBall: 1,
      maiden: 12,
      threeWickets: 8,
      fiveWickets: 16,
      runsSaved: 1,
      catch: 8,
      runOut: 8,
      stumping: 12,
      win: 10,
    });
  });

  it('an organizer can change one impact weight and keep the rest', () => {
    const rules = parseTournamentRules({
      schemaVersion: 1,
      name: 'x',
      awards: { impact: { wicket: 20 } },
      stats: { minBallsFaced: 30 },
    });
    expect(rules.awards.impact.wicket).toBe(20);
    expect(rules.awards.impact.run).toBe(1);
    expect(rules.stats).toEqual({ minBallsFaced: 30, minBallsBowled: null });
  });

  it('rejects impact weights out of range', () => {
    const r = TournamentRulesSchema.safeParse({
      schemaVersion: 1,
      name: 'x',
      awards: { impact: { wicket: 1000 } },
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
