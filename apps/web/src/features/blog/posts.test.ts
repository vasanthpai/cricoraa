import { describe, expect, it } from 'vitest';
import {
  bettingWords,
  draftProblem,
  postState,
  readingMinutes,
  slugFor,
  toLocalInput,
} from './posts';

const now = new Date('2026-12-22T10:00:00Z');

describe('blog posts', () => {
  it('are drafts, scheduled or published', () => {
    expect(postState({ status: 'draft', publish_at: null }, now)).toBe('draft');
    expect(postState({ status: 'draft', publish_at: '2026-12-01T00:00:00Z' }, now)).toBe('draft');
    expect(postState({ status: 'published', publish_at: '2026-12-23T00:00:00Z' }, now)).toBe(
      'scheduled',
    );
    expect(postState({ status: 'published', publish_at: '2026-12-22T10:00:00Z' }, now)).toBe(
      'published',
    );
  });

  it('get a link from the title that the database accepts', () => {
    expect(slugFor('  Highest chase of 2026 — Lions’ big night! ')).toBe(
      'highest-chase-of-2026-lions-big-night',
    );
    expect(slugFor('Café Cup')).toBe('cafe-cup');
    expect(slugFor('x'.repeat(79) + ' y')).toBe('x'.repeat(79));
  });

  it('explain what stops a save', () => {
    const ok = { title: 'December round-up', slug: 'december-round-up', summary: '', body: '' };
    expect(draftProblem(ok)).toBeNull();
    expect(draftProblem({ ...ok, title: ' ' })).toMatch(/title/);
    expect(draftProblem({ ...ok, slug: '-bad' })).toMatch(/link/);
    expect(draftProblem({ ...ok, slug: 'ab' })).toMatch(/link/);
    expect(draftProblem({ ...ok, summary: 'x'.repeat(301) })).toMatch(/summary/);
  });

  it('point out words that sound like betting or fantasy tips', () => {
    expect(bettingWords('Fantasy picks and ODDS for the final. Our prediction: Lions')).toEqual([
      'fantasy',
      'odds',
      'prediction',
    ]);
    expect(bettingWords('Asha hit the better shot, and a Tipu sultan reference')).toEqual([]);
  });

  it('show times in the phone’s own clock', () => {
    const local = toLocalInput('2026-12-22T10:05:00Z');
    expect(new Date(local).toISOString()).toBe('2026-12-22T10:05:00.000Z');
  });
});

describe('readingMinutes', () => {
  it('counts about 200 words a minute', () => {
    expect(readingMinutes('word '.repeat(800))).toBe(4);
  });
  it('is never under a minute', () => {
    expect(readingMinutes('')).toBe(1);
    expect(readingMinutes('A short note.')).toBe(1);
  });
});
