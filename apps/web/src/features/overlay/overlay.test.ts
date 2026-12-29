import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type ScoringEventInput,
} from '@cricoraa/schema';
import { describe, expect, it } from 'vitest';
import type { Roster } from '../scoring/session';
import {
  MAX_DELAY_SECONDS,
  newMoments,
  overlayLink,
  overlayOptions,
  partnership,
  playingXi,
  screenOf,
  shownCount,
  tableFor,
} from './overlay';
import type { GroupTable } from '../tournaments/table';

const squad = (prefix: string, names: string[]) =>
  names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));
const roster: Roster = {
  home: { name: 'Lions', players: squad('h', ['Lalit', 'Lokesh', 'Liyakat', 'Lakshman']) },
  away: { name: 'Tigers', players: squad('a', ['Tarun', 'Tejas', 'Tanmay', 'Tilak']) },
};
const t5 = parsePlayingConditions({ ...getPreset('t5'), playersPerSide: 4 });
const ball = (batRuns = 0, extra: Partial<ScoringEventInput> = {}): ScoringEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as ScoringEventInput;
const four = ball(4, { boundary: true });
const six = ball(6, { boundary: true });
const open: ScoringEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const parse = (inputs: MatchEventInput[]) => inputs.map(parseMatchEvent);

/** The moments the newest events bring, after the ones already shown. */
const momentsAfter = (shown: MatchEventInput[], more: MatchEventInput[]) => {
  const before = newMoments(t5, parse(shown), roster, 0).resolvedLength;
  return newMoments(t5, parse([...shown, ...more]), roster, before);
};

describe('the overlay link', () => {
  it('reads the layout and delay, with safe defaults', () => {
    expect(overlayOptions('')).toEqual({ layout: 'bar', delaySeconds: 0, show: 'score' });
    expect(overlayOptions('?layout=corner&delay=20')).toEqual({
      layout: 'corner',
      delaySeconds: 20,
      show: 'score',
    });
    expect(overlayOptions('?layout=sideways&delay=-5')).toEqual({
      layout: 'bar',
      delaySeconds: 0,
      show: 'score',
    });
    expect(overlayOptions('?show=table').show).toBe('table');
    expect(overlayOptions('?show=other').show).toBe('score');
    expect(overlayOptions('?delay=900').delaySeconds).toBe(MAX_DELAY_SECONDS);
    expect(overlayOptions('?delay=abc').delaySeconds).toBe(0);
  });

  it('builds the link the organizer copies into OBS', () => {
    const link = (options: Parameters<typeof overlayLink>[2]) =>
      overlayLink('https://app.example', 'm1', options);
    expect(link({ layout: 'bar', delaySeconds: 0, show: 'score' })).toBe(
      'https://app.example/overlay/m1',
    );
    expect(link({ layout: 'corner', delaySeconds: 15, show: 'score' })).toBe(
      'https://app.example/overlay/m1?layout=corner&delay=15',
    );
    // The table has no layout of its own; it keeps the delay so it changes with the stream.
    expect(link({ layout: 'corner', delaySeconds: 15, show: 'table' })).toBe(
      'https://app.example/overlay/m1?show=table&delay=15',
    );
  });
});

describe('the delay', () => {
  it('shows only the events that arrived at least the delay ago', () => {
    expect(shownCount([0, 1000, 5000], 6000, 2000)).toBe(2);
    expect(shownCount([0, 1000, 5000], 6000, 0)).toBe(3);
    expect(shownCount([0, 1000, 5000], 500, 2000)).toBe(0);
  });
});

describe('moments on air', () => {
  it('has a banner for a four and a six, with the batter’s score', () => {
    expect(momentsAfter([open], [four]).moments).toEqual([
      expect.objectContaining({ kind: 'banner', title: 'Four', detail: 'Lalit 4* (1)' }),
    ]);
    expect(momentsAfter([open, four], [six]).moments).toEqual([
      expect.objectContaining({ kind: 'banner', title: 'Six', detail: 'Lalit 10* (2)' }),
    ]);
  });

  it('puts a fifty ahead of the six that brought it', () => {
    const over1 = [open, six, six, six, six, six, six];
    const over2 = [{ type: 'bowlerChange', playerId: 'a2' } as const, ball(1), six, six];
    const { moments } = momentsAfter([...over1, ...over2], [six]);
    expect(moments).toHaveLength(1);
    expect(moments[0]).toMatchObject({
      kind: 'banner',
      title: 'Fifty for Lalit!',
      detail: '54 off 9 balls',
    });
  });

  it('has a wicket card with the batter’s innings and the fall', () => {
    const out = ball(0, { wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' } });
    expect(momentsAfter([open, four, ball(1), ball(1)], [out]).moments).toEqual([
      {
        kind: 'wicket',
        key: expect.any(String),
        name: 'Lalit',
        howOut: 'c Tejas b Tarun',
        runs: 5,
        balls: 3,
        fours: 1,
        sixes: 0,
        strikeRate: '166.7',
        fall: '6/1 (0.4)',
      },
    ]);
  });

  it('has a card for the new batter and the new bowler', () => {
    const out = ball(0, { wicket: { kind: 'bowled', playerOutId: 'h1' } });
    expect(momentsAfter([open, out], [{ type: 'batterIn', playerId: 'h3' }]).moments).toEqual([
      { kind: 'batter', key: expect.any(String), playerId: 'h3', side: 'home', name: 'Liyakat' },
    ]);
    const over = [open, ball(), ball(), ball(), ball(), ball(), ball()];
    expect(momentsAfter(over, [{ type: 'bowlerChange', playerId: 'a3' }]).moments).toEqual([
      {
        kind: 'bowler',
        key: expect.any(String),
        playerId: 'a3',
        side: 'away',
        name: 'Tanmay',
        today: null,
      },
    ]);
  });

  it('says nothing for a ball taken back, and counts from where the list now ends', () => {
    const shown = [open, four];
    const before = newMoments(t5, parse(shown), roster, 0).resolvedLength;
    const after = newMoments(t5, parse([...shown, { type: 'undo' }]), roster, before);
    expect(after.moments).toEqual([]);
    expect(after.resolvedLength).toBe(before - 1);
  });
});

describe('what fills the screen', () => {
  it('waits, then shows the score, the innings break and the result', () => {
    const state = (inputs: MatchEventInput[]) => {
      const r = replay(t5, parse(inputs));
      if (!r.ok) throw new Error(r.error.message);
      return r.value;
    };
    expect(screenOf(null)).toBe('waiting');
    expect(screenOf(state([]))).toBe('waiting');
    expect(screenOf(state([open, four]))).toBe('live');
    expect(screenOf(state([open, four, { type: 'inningsEnd', reason: 'declared' }]))).toBe('break');
  });
});

describe('the partnership strip', () => {
  const stand = (inputs: MatchEventInput[]) => partnership(t5, parse(inputs), roster);

  it('counts the runs and legal balls of the two batters in', () => {
    expect(stand([])).toBeNull();
    expect(stand([open])).toEqual({ runs: 0, balls: 0, names: ['Lalit', 'Lokesh'] });
    expect(stand([open, four, ball(1), ball(0, { extra: 'wide' })])).toEqual({
      runs: 6,
      balls: 2,
      names: ['Lalit', 'Lokesh'],
    });
  });

  it('starts again after a wicket, with the new batter', () => {
    const out = ball(0, { wicket: { kind: 'bowled', playerOutId: 'h1' } });
    expect(stand([open, four, out, { type: 'batterIn', playerId: 'h3' }, ball(2)])).toEqual({
      runs: 2,
      balls: 1,
      names: ['Liyakat', 'Lokesh'],
    });
  });

  it('starts again in the second innings', () => {
    const chase: ScoringEventInput = {
      type: 'inningsStart',
      battingSide: 'away',
      strikerId: 'a1',
      nonStrikerId: 'a2',
      bowlerId: 'h1',
    };
    expect(stand([open, six, { type: 'inningsEnd', reason: 'declared' }, chase, ball(1)])).toEqual({
      runs: 1,
      balls: 1,
      names: ['Tarun', 'Tejas'],
    });
  });
});

describe('before the match', () => {
  it('lists each playing XI with the captain and keeper marked', () => {
    const entry = (id: string, name: string, team: string, captain = false, keeper = false) => ({
      team_id: team,
      is_captain: captain,
      is_keeper: keeper,
      players: { id, name },
    });
    const players = [
      entry('h2', 'Lokesh', 'lions', false, true),
      entry('h1', 'Lalit', 'lions', true),
      entry('a1', 'Tarun', 'tigers', true, true),
    ];
    expect(playingXi(players, 'lions')).toEqual(['Lalit (c)', 'Lokesh (wk)']);
    expect(playingXi(players, 'tigers')).toEqual(['Tarun (c, wk)']);
  });
});

describe('the points table source', () => {
  const table = (groupId: string, teams: string[]) =>
    ({ groupId, rows: teams.map((teamId) => ({ teamId })) }) as unknown as GroupTable;
  const tables = [table('g1', ['a', 'b']), table('g2', ['c', 'd']), table('g3', ['a', 'c'])];

  it('shows the match’s own group', () => {
    expect(tableFor(tables, { group_id: 'g2', home_team_id: 'c', away_team_id: 'd' })).toBe(
      tables[1],
    );
  });

  it('for a knockout, shows the latest table with both teams in it', () => {
    expect(tableFor(tables, { group_id: null, home_team_id: 'a', away_team_id: 'c' })).toBe(
      tables[2],
    );
    expect(tableFor(tables, { group_id: null, home_team_id: 'b', away_team_id: 'd' })).toBeNull();
  });
});
