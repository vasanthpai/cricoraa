import { describe, expect, it } from 'vitest';
import { replay, type MatchState } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type BallEvent,
  type MatchEvent,
  type MatchEventInput,
} from '@cricoraa/schema';
import {
  ballEvent,
  ballLog,
  batterChoices,
  bowlerChangeEvent,
  bowlerChoices,
  extraBallEvent,
  extraFeedback,
  lastEventLabel,
  nextStep,
  openersProblem,
  penaltyEvent,
  resultText,
  scoreboard,
  thisOver,
  type Roster,
} from './session';

// T5, 3 a side, no bowling limit except "not two overs in a row".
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
const names = Object.fromEntries(
  [...roster.home.players, ...roster.away.players].map((p) => [p.id, p.name]),
);

const events = (inputs: MatchEventInput[]): MatchEvent[] => inputs.map(parseMatchEvent);
function stateOf(inputs: MatchEventInput[]): MatchState {
  const r = replay(conditions, events(inputs));
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
}
const open: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns = 0): MatchEventInput => ({ type: 'ball', batRuns });
const over = (bowler: string, runs = 0): MatchEventInput[] => [
  { type: 'bowlerChange', playerId: bowler },
  ...Array.from({ length: 6 }, () => ball(runs)),
];
const firstOver = [open, ...Array.from({ length: 6 }, () => ball())];

describe('nextStep', () => {
  it('starts with the openers of the side that bats first after the toss', () => {
    expect(nextStep(stateOf([]), 'away')).toEqual({ kind: 'openers', battingSide: 'away' });
  });

  it('asks for a ball once the openers and bowler are in', () => {
    expect(nextStep(stateOf([open]), 'home')).toEqual({ kind: 'ball' });
  });

  it('asks for the bowler at the end of an over', () => {
    expect(nextStep(stateOf(firstOver), 'home')).toEqual({ kind: 'bowler' });
  });

  it('asks for the chasing side’s openers after the first innings', () => {
    const inputs = [...firstOver, ...over('a2'), ...over('a3'), ...over('a2'), ...over('a3')];
    expect(nextStep(stateOf(inputs), 'home')).toEqual({ kind: 'openers', battingSide: 'away' });
  });

  it('reports the result when the match is over', () => {
    const chaseOpen: MatchEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    const inputs = [
      ...firstOver,
      ...over('a2'),
      ...over('a3'),
      ...over('a2'),
      ...over('a3'),
      chaseOpen,
      ball(1),
    ];
    const step = nextStep(stateOf(inputs), 'home');
    expect(step.kind).toBe('finished');
    if (step.kind === 'finished') {
      expect(resultText(step.result, roster)).toBe('Tigers won by 2 wickets with 29 balls left');
    }
  });
});

describe('openersProblem', () => {
  it('accepts two batters and a bowler', () => {
    expect(openersProblem(stateOf([]), 'home', 'h1', 'h2', 'a1')).toBeNull();
  });

  it('explains a missing or repeated choice', () => {
    expect(openersProblem(stateOf([]), 'home', 'h1', null, 'a1')).toBe('Choose the non-striker.');
    expect(openersProblem(stateOf([]), 'home', 'h1', 'h1', 'a1')).toBe(
      'Striker and non-striker must be different players.',
    );
  });
});

describe('bowlerChoices', () => {
  it('blocks the bowler of the last over, with the reason', () => {
    const choices = bowlerChoices(stateOf(firstOver), roster.away.players);
    expect(choices.map((c) => [c.player.name, c.reason])).toEqual([
      ['Tejas', null],
      ['Tanmay', null],
      ['Tarun', 'A bowler cannot bowl two overs in a row.'],
    ]);
    expect(choices.at(-1)!.figures).toBe('1 ov · 0 runs · 0 wkt');
  });

  it('blocks a bowler at their limit', () => {
    const inputs = [...firstOver, ...over('a2'), ...over('a1'), ...over('a3')];
    const tarun = bowlerChoices(stateOf(inputs), roster.away.players).find(
      (c) => c.player.id === 'a1',
    );
    expect(tarun?.reason).toBe('This bowler has bowled the maximum 2 overs.');
  });
});

describe('batterChoices', () => {
  it('leaves out the batters already in', () => {
    // Batters at the crease are left out; the rest show why they can't come in yet.
    const choices = batterChoices(stateOf([open]), roster.home.players);
    expect(choices.map((c) => [c.player.name, c.reason])).toEqual([
      ['Liyakat', 'Both batting positions are filled.'],
    ]);
  });
});

describe('recorded names on every event (ADR 0009)', () => {
  it('a ball scored on screen replays to the right total', () => {
    // Regression: the screen built balls without the schema defaults and the total became NaN.
    let state = stateOf([open]);
    const scored: MatchEvent[] = [parseMatchEvent(open)];
    for (const [runs, boundary] of [
      [1, false],
      [4, true],
    ] as const) {
      const event = ballEvent(state, runs, boundary);
      scored.push(event);
      const r = replay(conditions, scored);
      if (!r.ok) throw new Error(r.error.message);
      state = r.value;
    }
    expect(state.innings[0]).toMatchObject({ runs: 5, strikerId: 'h2' });
  });

  it('a ball records striker, non-striker and bowler', () => {
    expect(ballEvent(stateOf([open]), 4, true)).toMatchObject({
      type: 'ball',
      batRuns: 4,
      boundary: true,
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    });
  });

  it('a bowler change records whether it starts an over', () => {
    expect(bowlerChangeEvent(stateOf(firstOver), 'a2')).toEqual({
      type: 'bowlerChange',
      playerId: 'a2',
      overStart: true,
    });
  });
});

describe('scoreboard', () => {
  it('shows score, overs and run rate', () => {
    const s = stateOf([open, ball(4), ball(1), ball(0)]);
    expect(scoreboard(s)).toMatchObject({
      battingSide: 'home',
      runs: 5,
      wickets: 0,
      overs: '0.3',
      runRate: '10.00',
      chase: null,
    });
  });

  it('shows what the chase needs', () => {
    const chaseOpen: MatchEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    const inputs = [
      open,
      ball(6),
      ball(6),
      ...Array.from({ length: 4 }, () => ball()),
      ...over('a2'),
      ...over('a3'),
      ...over('a2'),
      ...over('a3'),
      chaseOpen,
      ball(2),
    ];
    expect(scoreboard(stateOf(inputs))?.chase).toEqual({
      target: 13,
      need: 11,
      ballsLeft: 29,
      requiredRate: '2.28',
    });
  });
});

describe('ballLog and thisOver', () => {
  it('labels the balls of the current over', () => {
    const inputs = [...firstOver, { type: 'bowlerChange', playerId: 'a2' } as const, ball(4)];
    const e = events(inputs);
    expect(thisOver(stateOf(inputs), ballLog(conditions, e)).map((b) => b.label)).toEqual(['4']);
  });

  it('keeps showing the finished over until the next bowler is chosen', () => {
    const inputs = [open, ball(1), ball(4), ...Array.from({ length: 4 }, () => ball())];
    const labels = thisOver(stateOf(inputs), ballLog(conditions, events(inputs))).map(
      (b) => b.label,
    );
    expect(labels).toEqual(['1', '4', '•', '•', '•', '•']);
  });

  it('ignores undone balls', () => {
    const inputs: MatchEventInput[] = [open, ball(6), { type: 'undo' }, ball(1)];
    const labels = thisOver(stateOf(inputs), ballLog(conditions, events(inputs))).map(
      (b) => b.label,
    );
    expect(labels).toEqual(['1']);
  });
});

describe('lastEventLabel', () => {
  it('says what Undo will remove', () => {
    const four: MatchEventInput = {
      type: 'ball',
      batRuns: 4,
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    };
    expect(lastEventLabel(events([open, four]), names)).toBe('4 by Lalit');
    expect(lastEventLabel(events([open, ball(0)]), names)).toBe('dot ball');
    expect(lastEventLabel(events([...firstOver, ...over('a2').slice(0, 1)]), names)).toBe(
      'Tejas to bowl',
    );
    expect(lastEventLabel(events([open]), names)).toBe('start of innings');
    expect(lastEventLabel(events([]), names)).toBeNull();
  });
});

describe('extras', () => {
  // T5 defaults: wide and no-ball are worth 1, re-bowled, free hit after a no-ball.
  function score(events: MatchEvent[]) {
    const r = replay(conditions, events);
    if (!r.ok) throw new Error(r.error.message);
    return r.value;
  }
  const opened = (): MatchEvent[] => [parseMatchEvent(open)];
  const after = (
    scored: MatchEvent[],
    build: (s: MatchState) => BallEvent,
  ): { events: MatchEvent[]; event: BallEvent } => {
    const event = build(score(scored));
    return { events: [...scored, event], event };
  };

  it('a wide with runs run: penalty plus the runs, not a legal ball', () => {
    const { events, event } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 2 }));
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 3, legalBalls: 0, strikerId: 'h1' });
    expect(extraFeedback(event, conditions, names)).toBe('Wide · 3 runs');
  });

  it('a wide that runs to the boundary counts four extras', () => {
    const { events } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 4 }));
    expect(score(events).innings[0]!.runs).toBe(5);
  });

  it('a no-ball hit for four: batter gets 4, free hit next', () => {
    const { events, event } = after(opened(), (s) =>
      extraBallEvent(s, { kind: 'noBall', runs: 4, from: 'bat' }),
    );
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 5, legalBalls: 0, freeHit: true });
    expect(inn.batters.h1!.runs).toBe(4);
    expect(extraFeedback(event, conditions, names)).toBe('No-ball · +4 to Lalit · Free hit next');
  });

  it('leg byes off a no-ball are recorded as leg byes', () => {
    const { events, event } = after(opened(), (s) =>
      extraBallEvent(s, { kind: 'noBall', runs: 1, from: 'legBye' }),
    );
    const inn = score(events).innings[0]!;
    expect(inn).toMatchObject({ runs: 2, strikerId: 'h2' });
    expect(inn.batters.h1!.runs).toBe(0);
    expect(extraFeedback(event, conditions, names)).toBe('No-ball · 1 leg bye · Free hit next');
  });

  it('byes and leg byes are legal balls and rotate the strike on odd runs', () => {
    const byes = after(opened(), (s) => extraBallEvent(s, { kind: 'bye', runs: 1 }));
    expect(score(byes.events).innings[0]).toMatchObject({
      runs: 1,
      legalBalls: 1,
      strikerId: 'h2',
    });
    expect(extraFeedback(byes.event, conditions, names)).toBe('1 bye');
    const legByes = after(opened(), (s) => extraBallEvent(s, { kind: 'legBye', runs: 4 }));
    expect(score(legByes.events).innings[0]).toMatchObject({ runs: 4, strikerId: 'h1' });
    expect(extraFeedback(legByes.event, conditions, names)).toBe('4 leg byes');
  });

  it('every extra records the striker, non-striker and bowler', () => {
    expect(extraBallEvent(stateOf([open]), { kind: 'bye', runs: 2 })).toMatchObject({
      strikerId: 'h1',
      nonStrikerId: 'h2',
      bowlerId: 'a1',
    });
  });

  it('penalty runs go to the side chosen', () => {
    const events = [...opened(), penaltyEvent('home', 5)];
    expect(score(events).innings[0]!.runs).toBe(5);
    expect(lastEventLabel(events, names)).toBe('5 penalty runs');
  });

  it('labels extras for Undo without crediting the batter', () => {
    const { events } = after(opened(), (s) => extraBallEvent(s, { kind: 'wide', runs: 0 }));
    expect(lastEventLabel(events, names)).toBe('wd');
    const nb = after(opened(), (s) => extraBallEvent(s, { kind: 'noBall', runs: 2, from: 'bat' }));
    expect(lastEventLabel(nb.events, names)).toBe('nb2 by Lalit');
  });
});
