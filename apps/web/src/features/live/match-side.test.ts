import { describe, expect, it } from 'vitest';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type ScoringEventInput,
} from '@cricoraa/schema';
import { commentary } from '../commentary/commentary';
import { scorecard } from '../scoring/scorecard';
import type { Roster } from '../scoring/session';
import { latestBalls, topPerformers } from './match-side';

const squad = (prefix: string, names: string[]) =>
  names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));
const roster: Roster = {
  home: { name: 'Lions', players: squad('h', ['Lalit', 'Lokesh', 'Liyakat', 'Lakshman']) },
  away: { name: 'Tigers', players: squad('a', ['Tarun', 'Tejas', 'Tanmay', 'Tilak']) },
};
const t5 = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 4 });
const ball = (batRuns = 0, extra: Partial<ScoringEventInput> = {}): ScoringEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as ScoringEventInput;
const events = [
  {
    type: 'inningsStart',
    battingSide: 'home',
    strikerId: 'h1',
    nonStrikerId: 'h2',
    bowlerId: 'a1',
  },
  ball(4, { boundary: true }),
  ball(1),
  ball(6, { boundary: true }),
  ball(0, { wicket: { kind: 'bowled', playerOutId: 'h2' } }),
  { type: 'batterIn', playerId: 'h3' },
  ball(2),
] as ScoringEventInput[];
const parsed = events.map(parseMatchEvent);

describe('the side column on a computer', () => {
  it('names the best batters and bowlers with their team and figures', () => {
    expect(topPerformers(scorecard(t5, parsed, roster), roster)).toEqual([
      { id: 'h2', name: 'Lokesh', team: 'Lions', figure: '6 (2)' },
      { id: 'h1', name: 'Lalit', team: 'Lions', figure: '5* (2)' },
      { id: 'a1', name: 'Tarun', team: 'Tigers', figure: '1/13' },
    ]);
  });

  it('shows the latest three deliveries, newest first', () => {
    const latest = latestBalls(commentary(t5, parsed, roster));
    expect(latest.map((l) => l.over)).toEqual(['0.5', '0.4', '0.3']);
  });
});
