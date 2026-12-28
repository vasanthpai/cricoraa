import { describe, expect, it } from 'vitest';
import { replay } from '@cricoraa/engine';
import {
  getPreset,
  parseMatchEvent,
  parsePlayingConditions,
  type MatchEventInput,
  type PlayingConditions,
} from '@cricoraa/schema';
import { resultText, type Roster } from '../scoring/session';
import { COMMENTARY_PAGE, commentary, newestFirst, type CommentaryLine } from './commentary';

const squad = (prefix: string, names: string[]) =>
  names.map((name, i) => ({ id: `${prefix}${i + 1}`, name }));
const roster: Roster = {
  home: {
    name: 'Lions',
    players: squad('h', ['Lalit', 'Lokesh', 'Liyakat', 'Lakshman', 'Laxmi', 'Leela']),
  },
  away: {
    name: 'Tigers',
    players: squad('a', ['Tarun', 'Tejas', 'Tanmay', 'Tilak', 'Tushar', 'Teja']),
  },
};
const t5 = (playersPerSide: number) =>
  parsePlayingConditions({ ...getPreset('t5'), playersPerSide, maxOversPerBowler: 2 });
const t20 = (playersPerSide: number) =>
  parsePlayingConditions({ ...getPreset('t20'), playersPerSide });

const open: MatchEventInput = {
  type: 'inningsStart',
  battingSide: 'home',
  strikerId: 'h1',
  nonStrikerId: 'h2',
  bowlerId: 'a1',
};
const ball = (batRuns = 0, extra: Partial<MatchEventInput> = {}): MatchEventInput =>
  ({ type: 'ball', batRuns, ...extra }) as MatchEventInput;
const four = ball(4, { boundary: true });
const six = ball(6, { boundary: true });
const bowlerOn = (id: string): MatchEventInput => ({ type: 'bowlerChange', playerId: id });
const batterIn = (id: string): MatchEventInput => ({ type: 'batterIn', playerId: id });

const lines = (conditions: PlayingConditions, inputs: MatchEventInput[]) =>
  commentary(conditions, inputs.map(parseMatchEvent), roster);

/** The striker bowled: works out who is on strike from the match so far. */
function bowled(conditions: PlayingConditions, inputs: MatchEventInput[]): MatchEventInput {
  const r = replay(conditions, inputs.map(parseMatchEvent));
  if (!r.ok) throw new Error(r.error.message);
  const striker = r.value.innings.at(-1)!.strikerId!;
  return ball(0, { wicket: { kind: 'bowled', playerOutId: striker } });
}

describe('commentary', () => {
  it('writes a line per ball with the over, bowler, batter, outcome and score', () => {
    const c = lines(t5(3), [open, four, ball(1), ball(0), ball(0, { extra: 'wide' })]);
    expect(c.map((l) => [l.over, l.text, l.score, l.kind])).toEqual([
      [null, 'Lions innings begins: Lalit and Lokesh open, Tarun to bowl.', null, 'info'],
      ['0.1', 'Tarun to Lalit, FOUR!', 'Lions 4/0', 'four'],
      ['0.2', 'Tarun to Lalit, 1 run', 'Lions 5/0', 'runs'],
      ['0.3', 'Tarun to Lokesh, no run', 'Lions 5/0', 'dot'],
      ['0.4', 'Tarun to Lokesh, wide', 'Lions 6/0', 'extra'],
    ]);
  });

  it('describes extras and the runs off them', () => {
    const c = lines(t5(3), [
      open,
      ball(0, { extra: 'noBall', batRuns: 4, boundary: true }),
      ball(0, { extra: 'legBye', extraRuns: 2 }),
      ball(0, { extra: 'bye', extraRuns: 1 }),
      ball(0, { extra: 'wide', extraRuns: 4 }),
      six,
    ]);
    expect(c.slice(1).map((l) => l.text)).toEqual([
      'Tarun to Lalit, no-ball, FOUR!',
      'Free hit: Tarun to Lalit, 2 leg byes',
      'Tarun to Lalit, 1 bye',
      'Tarun to Lokesh, wide, 4 more runs',
      'Tarun to Lokesh, SIX!',
    ]);
  });

  it('says who is out and who comes in', () => {
    const c = lines(t5(3), [
      open,
      ball(0, { wicket: { kind: 'caught', playerOutId: 'h1', fielderId: 'a2' } }),
      batterIn('h3'),
    ]);
    expect(c.slice(1).map((l) => [l.text, l.kind, l.score])).toEqual([
      ['Tarun to Lalit, OUT! Lalit c Tejas b Tarun', 'wicket', 'Lions 0/1'],
      ['Liyakat comes in to bat.', 'info', null],
    ]);
  });

  it('sums up each over and announces the next bowler', () => {
    const c = lines(t5(3), [open, ...Array.from({ length: 6 }, () => ball(1)), bowlerOn('a2')]);
    expect(c.slice(-2).map((l) => [l.text, l.kind])).toEqual([
      ['End of over 1: 6 runs. Lions 6/0', 'overEnd'],
      ['Tejas comes on to bowl.', 'info'],
    ]);
  });

  it('leaves out balls that were undone', () => {
    const c = lines(t5(3), [open, four, { type: 'undo' }]);
    expect(c.map((l) => l.text)).toEqual([
      'Lions innings begins: Lalit and Lokesh open, Tarun to bowl.',
    ]);
  });

  it('ends the innings, sets the target and announces the result', () => {
    const c5 = t5(3);
    const inputs: MatchEventInput[] = [open];
    inputs.push(bowled(c5, inputs), batterIn('h3'));
    inputs.push(bowled(c5, inputs));
    inputs.push(
      {
        type: 'inningsStart',
        battingSide: 'away',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'h1',
      },
      ball(1),
    );
    const c = lines(c5, inputs);
    const state = replay(c5, inputs.map(parseMatchEvent));
    expect(state.ok && state.value.result).toBeTruthy();
    const texts = c.map((l) => l.text);
    expect(texts).toContain('Lions innings ends: 0/2 (0.2 ov), all out.');
    expect(texts).toContain(
      'Tigers innings begins: Tarun and Tejas open, Lalit to bowl. Tigers need 1 to win.',
    );
    const last = c.at(-1)!;
    expect(last.kind).toBe('result');
    expect(last.text).toBe(resultText(state.ok ? state.value.result : null, roster));
    expect(last.milestones).toEqual([{ kind: 'result', text: last.text }]);
  });
});

describe('milestones', () => {
  it('celebrates the team fifty, a batter fifty and a fifty partnership', () => {
    const c = lines(t20(3), [
      open,
      ...Array.from({ length: 6 }, () => six),
      bowlerOn('a2'),
      ball(1),
      six,
      six,
      six,
    ]);
    const ball55 = c.at(-1)!;
    expect(ball55.score).toBe('Lions 55/0');
    expect(ball55.milestones).toEqual([
      { kind: 'teamRuns', text: 'Lions 50 up' },
      { kind: 'fifty', text: 'Fifty for Lalit! 54 off 9 balls' },
      { kind: 'partnership', text: '50 partnership: Lalit and Lokesh' },
    ]);
    expect(c.filter((l) => l.milestones.length > 0)).toHaveLength(1);
  });

  it('calls the hat-trick ball, then the hat-trick', () => {
    const c20 = t20(4);
    const inputs: MatchEventInput[] = [open];
    inputs.push(bowled(c20, inputs), batterIn('h3'));
    inputs.push(bowled(c20, inputs), batterIn('h4'));
    inputs.push(bowled(c20, inputs));
    const wickets = lines(c20, inputs).filter((l) => l.kind === 'wicket');
    expect(wickets.map((l) => l.note)).toEqual([null, 'Tarun is on a hat-trick', null]);
    expect(wickets[2]!.milestones).toEqual([{ kind: 'hatTrick', text: 'Hat-trick for Tarun!' }]);
  });

  it("a run out isn't the bowler's wicket and breaks his hat-trick run", () => {
    const c20 = t20(4);
    const inputs: MatchEventInput[] = [open];
    inputs.push(bowled(c20, inputs), batterIn('h3'));
    inputs.push(ball(0, { wicket: { kind: 'runOut', playerOutId: 'h3', fielderId: 'a2' } }));
    inputs.push(batterIn('h4'));
    inputs.push(bowled(c20, inputs));
    const wickets = lines(c20, inputs).filter((l) => l.kind === 'wicket');
    expect(wickets.map((l) => l.note)).toEqual([null, null, null]);
    expect(wickets.flatMap((l) => l.milestones)).toEqual([]);
  });

  it('celebrates five wickets for a bowler', () => {
    const c20 = t20(6);
    const inputs: MatchEventInput[] = [open];
    const wicketThenDot = (next: string) => {
      inputs.push(bowled(c20, inputs), batterIn(next), ball(0));
    };
    wicketThenDot('h3');
    wicketThenDot('h4');
    wicketThenDot('h5');
    inputs.push(bowlerOn('a2'), ...Array.from({ length: 6 }, () => ball(0)), bowlerOn('a1'));
    wicketThenDot('h6');
    inputs.push(bowled(c20, inputs));
    const fifth = lines(c20, inputs)
      .filter((l) => l.kind === 'wicket')
      .at(-1)!;
    expect(fifth.milestones).toEqual([{ kind: 'fiveFor', text: 'Five wickets for Tarun!' }]);
  });
});

describe('results decided off the field', () => {
  it('a walkover before a ball is bowled still gets a result line', () => {
    const feed = lines(t5(6), [{ type: 'matchAwarded', winner: 'away', reason: 'walkover' }]);
    expect(feed.map((l) => l.text)).toEqual(['Tigers won: walkover (Lions did not play)']);
    expect(feed[0]!.kind).toBe('result');
  });

  it('names forfeits and awarded matches', () => {
    const forfeit = resultText(
      { kind: 'win', winner: 'home', margin: { type: 'awarded', reason: 'forfeit' } },
      roster,
    );
    expect(forfeit).toBe('Lions won: Tigers forfeited');
    const awarded = resultText(
      { kind: 'win', winner: 'home', margin: { type: 'awarded', reason: 'awarded' } },
      roster,
    );
    expect(awarded).toBe('Lions were awarded the match');
  });

  it('an abandonment before the toss is no result', () => {
    const feed = lines(t5(6), [{ type: 'inningsEnd', reason: 'abandoned' }]);
    expect(feed.map((l) => l.text)).toEqual(['No result']);
  });
});

describe('newestFirst', () => {
  // A long match has hundreds of lines: the feed shows them a page at a time as you scroll.
  const lines = Array.from({ length: 70 }, (_, i) => ({ id: `l${i}` }) as CommentaryLine);

  it('shows the newest page first, then older ones', () => {
    const first = newestFirst(lines, 1);
    expect(first.shown.map((l) => l.id).slice(0, 2)).toEqual(['l69', 'l68']);
    expect(first.shown).toHaveLength(COMMENTARY_PAGE);
    expect(first.older).toBe(70 - COMMENTARY_PAGE);
    expect(newestFirst(lines, 3)).toMatchObject({ older: 0 });
    expect(newestFirst(lines, 3).shown.at(-1)?.id).toBe('l0');
  });
});
