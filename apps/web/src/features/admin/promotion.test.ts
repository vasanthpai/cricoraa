import { expect, it } from 'vitest';
import { parseMarkdown } from '../blog/markdown';
import { highlights, postMarkdown, postText, type AdminHighlights } from './promotion';

const fixture = { matchId: 'm1', team: 'Lions', against: 'Tigers' };
const december: AdminHighlights = {
  from: '2026-12-01',
  matches: 1200,
  balls: 71_000,
  runs: 1,
  wickets: 4000,
  sixes: 900,
  highestTotal: { ...fixture, runs: 112, wickets: 4 },
  highestScore: { ...fixture, player: 'Lalit', runs: 54, balls: 22, notOut: true },
  bestBowling: {
    ...fixture,
    team: 'Tigers',
    against: 'Lions',
    player: 'Tarun',
    wickets: 4,
    runs: 9,
  },
  busiest: [{ name: 'Ward Cup', slug: 'ward-cup', matches: 14 }],
};

it('writes a post without anyone’s name', () => {
  const text = postText(december, 'https://x.test', false);
  expect(text).toBe(
    `Cricket on Cricoraa in December 2026

1,200 matches · 71,000 balls · 1 run · 900 sixes · 4,000 wickets
Highest total: 112/4
Highest score: 54* off 22 balls
Best bowling: 4/9
Busiest tournament: 14 matches

https://x.test`,
  );
});

it('adds the names when asked', () => {
  const text = postText({ ...december, from: null }, 'https://x.test', true);
  expect(text).toContain('Cricket on Cricoraa so far');
  expect(text).toContain('Highest score: 54* off 22 balls (Lalit, Lions against Tigers)');
  expect(text).toContain('Best bowling: 4/9 (Tarun, Tigers against Lions)');
  expect(text).toContain('Busiest tournament: 14 matches (Ward Cup)');
});

it('leaves out what hasn’t happened yet', () => {
  const none = { highestTotal: null, highestScore: null, bestBowling: null, busiest: [] };
  expect(highlights({ ...december, ...none })).toEqual([]);
});

it('starts a blog post from the same figures, with links and a live leaderboard', () => {
  const markdown = postMarkdown(december, false);
  expect(markdown).toContain('## Cricket on Cricoraa in December 2026');
  expect(markdown).toContain('- **Highest score:** 54* off 22 balls, [see the page](/m/m1)');
  expect(markdown).not.toContain('Lalit');
  expect(postMarkdown(december, true)).toContain('(Lalit, Lions against Tigers)');
  const blocks = parseMarkdown(markdown);
  expect(blocks.at(-1)).toEqual({
    type: 'stats',
    query: { kind: 'leaderboard', what: 'runs', period: '2026-12', limit: 5 },
  });
  expect(postMarkdown({ ...december, from: null }, false)).toContain('period: all');
  // The leading star of "54*" must not turn into italics.
  expect(blocks.some((b) => b.type === 'list')).toBe(true);
});
