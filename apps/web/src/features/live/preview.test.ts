import { describe, expect, it } from 'vitest';
import { preview, previewTags, type PreviewSource } from './preview';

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

  it('escapes what goes into the tags', () => {
    const tags = previewTags({ title: 'A "&" <B>', description: 'x', url: 'https://c/m/1' });
    expect(tags).toContain('content="A &quot;&amp;&quot; &lt;B&gt;"');
    expect(tags).toContain('<meta property="og:url" content="https://c/m/1">');
  });
});
