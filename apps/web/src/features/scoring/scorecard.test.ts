import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEvent,
  type MatchEventInput,
} from '@cricoraa/schema';
import { extrasText, scorecard } from './scorecard';
import type { Roster } from './session';

// T5, 3 a side, up to 2 overs a bowler.
const conditions = parsePlayingConditions({
  ...getPreset('t5'),
  playersPerSide: 3,
  maxOversPerBowler: 2,
});
const roster: Roster = {
  home: {
    name: 'Lions',
    players: [
      { id: 'h1', name: 'Lalit' },
      { id: 'h2', name: 'Lokesh' },
      { id: 'h3', name: 'Liyakat' },
    ],
  },
  away: {
    name: 'Tigers',
    players: [
      { id: 'a1', name: 'Tarun' },
      { id: 'a2', name: 'Tejas' },
      { id: 'a3', name: 'Tanmay' },
    ],
  },
};

const events = (inputs: MatchEventInput[]): MatchEvent[] => inputs.map(parseMatchEvent);
const card = (inputs: MatchEventInput[]) => scorecard(conditions, events(inputs), roster);

const open: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns = 0, extra: Partial<MatchEventInput> = {}): MatchEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as MatchEventInput;
const maiden = Array.from({ length: 6 }, () => ball());

describe('scorecard', () => {
  it('has nothing before the first innings starts', () => {
    expect(card([])).toEqual([]);
  });

  it('lists batters in order with runs, balls, boundaries and strike rate', () => {
    const [inn] = card([open, ball(4, { boundary: true }), ball(1), ball(6, { boundary: true })]);
    expect(inn!.title).toBe('Lions innings');
    expect(inn!.batting).toEqual([
      {
        playerId: 'h1',
        name: 'Lalit',
        howOut: 'not out',
        howOutParts: [{ text: 'not out', role: null }],
        runs: 5,
        balls: 2,
        fours: 1,
        sixes: 0,
        strikeRate: '250.0',
        notOut: true,
      },
      {
        playerId: 'h2',
        name: 'Lokesh',
        howOut: 'not out',
        howOutParts: [{ text: 'not out', role: null }],
        runs: 6,
        balls: 1,
        fours: 0,
        sixes: 1,
        strikeRate: '600.0',
        notOut: true,
      },
    ]);
    expect(inn!.didNotBat).toEqual(['Liyakat']);
    expect(inn!.overs).toBe('0.3');
  });

  it('writes how each batter got out and records the fall of wickets', () => {
    const [inn] = card([
      open,
      ball(1),
      ball(0, { wicket: { kind: 'caught', playerOutId: 'h2', fielderId: 'a2' } }),
      { type: 'batterIn', playerId: 'h3' },
      ball(0, { wicket: { kind: 'runOut', playerOutId: 'h1', fielderId: 'a3' } }),
    ]);
    expect(inn!.batting.map((b) => [b.name, b.howOut])).toEqual([
      ['Lalit', 'run out (Tanmay)'],
      ['Lokesh', 'c Tejas b Tarun'],
      ['Liyakat', 'not out'],
    ]);
    expect(inn!.fallOfWickets).toEqual([
      { wicket: 1, runs: 1, name: 'Lokesh', overs: '0.2' },
      { wicket: 2, runs: 1, name: 'Lalit', overs: '0.3' },
    ]);
    expect(inn!.bowling[0]).toMatchObject({ name: 'Tarun', wickets: 1 });
  });

  it('shows retirements', () => {
    const [inn] = card([
      open,
      ball(1),
      { type: 'retire', playerId: 'h1', kind: 'hurt' },
      { type: 'batterIn', playerId: 'h3' },
      { type: 'retire', playerId: 'h2', kind: 'out' },
    ]);
    expect(inn!.batting.map((b) => b.howOut)).toEqual(['retired hurt', 'retired out', 'not out']);
    expect(inn!.fallOfWickets).toEqual([{ wicket: 1, runs: 1, name: 'Lokesh', overs: '0.1' }]);
  });

  it('splits the extras', () => {
    const [inn] = card([
      open,
      ball(0, { extra: 'wide' }),
      ball(2, { extra: 'noBall' }),
      ball(0, { extra: 'bye', extraRuns: 1 }),
      ball(0, { extra: 'legBye', extraRuns: 2 }),
      { type: 'penalty', side: 'home', runs: 5 },
    ]);
    expect(inn!.extras).toEqual({ wides: 1, noBalls: 1, byes: 1, legByes: 2, penalties: 5 });
    expect(extrasText(inn!)).toBe('10 (wd 1, nb 1, b 1, lb 2, pen 5)');
    expect(inn!.runs).toBe(12);
    expect(inn!.bowling[0]).toMatchObject({ runs: 4, wides: 1, noBalls: 1 });
  });

  it('counts a maiden only for a whole over with no runs against the bowler', () => {
    const byesOver = [ball(0, { extra: 'bye', extraRuns: 1 }), ...maiden.slice(1)];
    const [inn] = card([
      open,
      ...maiden,
      { type: 'bowlerChange', playerId: 'a2' },
      ...byesOver,
      { type: 'bowlerChange', playerId: 'a3' },
      ball(0, { extra: 'wide' }),
      ...maiden,
      { type: 'bowlerChange', playerId: 'a1' },
      ball(),
    ]);
    expect(inn!.bowling.map((b) => [b.name, b.overs, b.maidens, b.runs, b.economy])).toEqual([
      ['Tarun', '1.1', 1, 0, '0.00'],
      ['Tejas', '1', 1, 0, '0.00'],
      ['Tanmay', '1', 0, 1, '1.00'],
    ]);
  });

  it('lists every over with its balls, runs and the score at its end', () => {
    const [inn] = card([
      open,
      ball(1),
      ball(4, { boundary: true }),
      ball(0, { extra: 'wide' }),
      ball(4, { extra: 'noBall', boundary: true }),
      ball(),
      ball(0, { wicket: { kind: 'bowled', playerOutId: 'h2' } }),
      { type: 'batterIn', playerId: 'h3' },
      ball(),
      ball(2),
      { type: 'bowlerChange', playerId: 'a2' },
      ball(1),
    ]);
    expect(inn!.overList).toMatchObject([
      {
        number: 1,
        bowler: 'Tarun',
        balls: ['1', '4', 'wd', 'nb4', '•', 'W', '•', '2'],
        runs: 13,
        score: '13/1',
      },
      { number: 2, bowler: 'Tejas', balls: ['1'], runs: 1, score: '14/1' },
    ]);
  });

  it('starts a card for each innings, including a super over', () => {
    const tied = parsePlayingConditions({
      ...getPreset('t5'),
      oversPerInnings: 1,
      playersPerSide: 3,
      maxOversPerBowler: 1,
      superOverOnTie: true,
    });
    const sideOver = (side: 'home' | 'away', bat: string, bowl: string): MatchEventInput[] => [
      {
        type: 'inningsStart',
        battingSide: side,
        strikerId: `${bat}1`,
        nonStrikerId: `${bat}2`,
        bowlerId: `${bowl}1`,
      },
      ...maiden,
    ];
    const cards = scorecard(
      tied,
      events([
        ...sideOver('home', 'h', 'a'),
        ...sideOver('away', 'a', 'h'),
        ...sideOver('away', 'a', 'h'),
      ]),
      roster,
    );
    expect(cards.map((c) => c.title)).toEqual([
      'Lions innings',
      'Tigers innings',
      'Tigers super over',
    ]);
  });
});

describe('scorecard against real matches', () => {
  type Golden = {
    conditions: unknown;
    events: MatchEventInput[];
  };
  const dir = new URL('../../../../../packages/engine/test/golden/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));

  it.each(files)('%s: every figure equals the engine and adds up', (file) => {
    const golden = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Golden;
    const c = parsePlayingConditions(golden.conditions);
    const evs = events(golden.events);
    const state = replay(c, evs);
    if (!state.ok) throw new Error(state.error.message);
    // Golden matches use player names as ids.
    const ids = new Set(
      state.value.innings.flatMap((i) => [...Object.keys(i.batters), ...Object.keys(i.bowlers)]),
    );
    const players = [...ids].map((id) => ({ id, name: id }));
    const cards = scorecard(c, evs, {
      home: { name: 'Home', players },
      away: { name: 'Away', players },
    });

    expect(cards).toHaveLength(state.value.innings.length);
    cards.forEach((inn, i) => {
      const engine = state.value.innings[i]!;
      expect([inn.runs, inn.wickets]).toEqual([engine.runs, engine.wickets]);
      const batRuns = inn.batting.reduce((sum, b) => sum + b.runs, 0);
      expect(batRuns + inn.extrasTotal).toBe(inn.runs);
      for (const b of inn.batting) {
        expect([b.runs, b.balls]).toEqual([
          engine.batters[b.playerId]!.runs,
          engine.batters[b.playerId]!.balls,
        ]);
      }
      const bowlerRuns = inn.bowling.reduce((sum, b) => sum + b.runs, 0);
      expect(bowlerRuns).toBe(
        inn.runs - inn.extras.byes - inn.extras.legByes - inn.extras.penalties,
      );
      expect(inn.bowling.reduce((sum, b) => sum + b.wickets, 0)).toBeLessThanOrEqual(inn.wickets);
      expect(inn.fallOfWickets.map((f) => f.wicket)).toEqual(
        Array.from({ length: engine.wickets }, (_, w) => w + 1),
      );
      expect(inn.overList.reduce((sum, o) => sum + o.runs, 0)).toBe(
        inn.runs - inn.extras.penalties,
      );
      const last = inn.overList.at(-1);
      if (last && !inn.extras.penalties) expect(last.score).toBe(`${inn.runs}/${inn.wickets}`);
    });
  });
});
