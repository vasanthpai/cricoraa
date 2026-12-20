import { expect, it } from 'vitest';
import { pageIn } from './pages';

const ID = '30000000-0000-0000-0000-00000000000a';

it.each([
  [`https://cricoraa.pages.dev/m/${ID}`, 'match', ID],
  [`Look at https://cricoraa.pages.dev/m/${ID.toUpperCase()}. It shows my number`, 'match', ID],
  [`/matches/${ID}/score`, 'match', ID],
  [`/tournaments/${ID}/details`, 'tournament', ID],
  ['https://cricoraa.pages.dev/t/ward-cup-x1y2/summary?theme=a', 'tournament', 'ward-cup-x1y2'],
])('finds the page in %s', (text, kind, key) => {
  expect(pageIn(text)).toEqual({ kind, key });
});

it('finds nothing in other text', () => {
  expect(pageIn('')).toBeNull();
  expect(pageIn(ID)).toBeNull();
  expect(pageIn(`https://cricoraa.pages.dev/p/${ID}`)).toBeNull();
});
