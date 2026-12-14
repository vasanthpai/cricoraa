import { describe, expect, it } from 'vitest';
import { preview, previewTags, teamScores, type PreviewSource } from './preview';

const inn = (
  battingSide: 'home' | 'away',
  runs: number,
  wickets: number,
  legalBalls: number,
  target: number | null = null,
) => ({ battingSide, runs, wickets, legalBalls, target, ballsLimit: 60 });
const source = (state: PreviewSource['state']): PreviewSource => ({
  home: 'Lions',
  away: 'Tigers',
  state,
});

describe('preview', () => {
  it('names the teams before the first ball', () => {
    expect(preview(source(null))).toEqual({
      title: 'Lions v Tigers',
      description: 'Follow the live score on Cricoraa.',
    });
  });

  it('shows the batting side’s score in the first innings', () => {
    expect(preview(source({ innings: [inn('home', 85, 3, 50)] }))).toEqual({
      title: 'Lions 85/3 (8.2 ov) v Tigers',
      description: 'Live · Lions batting',
    });
  });

  it('shows the chase', () => {
    const state = { innings: [inn('away', 120, 6, 60), inn('home', 81, 2, 38, 121)] };
    expect(preview(source(state))).toEqual({
      title: 'Tigers 120/6 (10.0 ov) v Lions 81/2 (6.2 ov)',
      description: 'Live · Lions need 40 off 22',
    });
  });

  it('gives the result when the match is over', () => {
    const state = {
      innings: [inn('home', 85, 3, 60), inn('away', 86, 4, 55, 86)],
      result: {
        kind: 'win' as const,
        winner: 'away' as const,
        margin: { type: 'wickets' as const, wickets: 6, ballsRemaining: 5 },
      },
    };
    expect(preview(source(state)).description).toBe('Tigers won by 6 wickets with 5 balls left');
  });

  it('shows a result recorded without a ball', () => {
    const result = {
      kind: 'win' as const,
      winner: 'home' as const,
      margin: { type: 'awarded' as const, reason: 'walkover' as const },
    };
    expect(preview(source({ innings: [], result }))).toEqual({
      title: 'Lions v Tigers',
      description: 'Lions won: walkover (Tigers did not play)',
    });
  });

  it('lists each innings for a fixture card, without super overs', () => {
    const innings = [
      inn('away', 60, 10, 41),
      inn('home', 61, 2, 30, 61),
      { ...inn('home', 9, 0, 6), superOver: 1 },
    ];
    expect(teamScores(source({ innings }))).toEqual([
      'Tigers 60/10 (6.5 ov)',
      'Lions 61/2 (5.0 ov)',
    ]);
    expect(teamScores(source(null))).toEqual([]);
  });

  it('escapes what goes into the tags', () => {
    const tags = previewTags({ title: 'A "&" <B>', description: 'x', url: 'https://c/m/1' });
    expect(tags).toContain('content="A &quot;&amp;&quot; &lt;B&gt;"');
    expect(tags).toContain('<meta property="og:url" content="https://c/m/1">');
  });
});
