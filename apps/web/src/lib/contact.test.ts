import { expect, it } from 'vitest';
import { pageEmail } from './contact';

it('fills in the page, without what follows its address', () => {
  const link = new URL(
    pageEmail(
      'us@example.com',
      'Report & help',
      'https://x.test/t/cup?theme=a#b',
      'What is wrong?',
    ),
  );
  expect(link.pathname).toBe('us@example.com');
  expect(link.searchParams.get('subject')).toBe('Report & help');
  expect(link.searchParams.get('body')).toBe('Page: https://x.test/t/cup\n\nWhat is wrong?\n');
});
