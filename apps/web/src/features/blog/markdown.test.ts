import { describe, expect, it } from 'vitest';
import { mentionedPages, parseInline, parseMarkdown, safeHref, toHtml } from './markdown';

describe('blog Markdown', () => {
  it('reads headings, paragraphs, lists, quotes and pictures', () => {
    const blocks = parseMarkdown(
      [
        '# Final day',
        'Lions won',
        'by **5 runs**.',
        '',
        '- Asha 45',
        '- Kiran 4/40',
        '',
        '1. First',
        '2. Second',
        '> What a catch',
        '![The winners](https://example.com/w.jpg)',
        '### Next',
      ].join('\n'),
    );
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'quote',
      'image',
      'heading',
    ]);
    expect(blocks[0]).toMatchObject({ level: 2 });
    expect(blocks[1]).toEqual({
      type: 'paragraph',
      children: [
        { type: 'text', text: 'Lions won by ' },
        { type: 'strong', children: [{ type: 'text', text: '5 runs' }] },
        { type: 'text', text: '.' },
      ],
    });
    expect(blocks[3]).toMatchObject({ ordered: true });
    expect(blocks[6]).toMatchObject({ level: 3 });
  });

  it('keeps links only to the web, our own pages and email', () => {
    expect(safeHref('https://cricoraa.app/m/1')).toBe('https://cricoraa.app/m/1');
    expect(safeHref('/t/cup')).toBe('/t/cup');
    expect(safeHref('mailto:a@b.c')).toBe('mailto:a@b.c');
    for (const bad of ['javascript:alert(1)', '//evil.example', '/\\evil', 'data:text/html,x']) {
      expect(safeHref(bad)).toBeNull();
    }
    expect(parseInline('[click](javascript:void)')).toEqual([{ type: 'text', text: 'click' }]);
  });

  it('never lets HTML through', () => {
    const html = toHtml(parseMarkdown('<script>alert(1)</script>\n\n**<b>x</b>**'));
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;');
    expect(toHtml(parseMarkdown('![x" onerror="y](http://example.com/a.jpg)'))).toBe('');
  });

  it('reads emphasis without breaking snake_case or stray stars', () => {
    expect(parseInline('a *b* c_d_e 2 * 3')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'em', children: [{ type: 'text', text: 'b' }] },
      { type: 'text', text: ' c_d_e 2 * 3' },
    ]);
    expect(parseInline('\\*not\\*')).toEqual([{ type: 'text', text: '*not*' }]);
  });

  it('reads a stats block', () => {
    const [block] = parseMarkdown(
      '```stats\nleaderboard: runs\ntitle: Most runs in December\nformat: 10\nperiod: 2026-12\nlimit: 5\n```',
    );
    expect(block).toEqual({
      type: 'stats',
      query: {
        kind: 'leaderboard',
        what: 'runs',
        title: 'Most runs in December',
        format: 10,
        period: '2026-12',
        limit: 5,
      },
    });
  });

  it('reads the friendly names in the plan', () => {
    const [block] = parseMarkdown('```stats\nleaderboard: most runs\nformat: T10\n```');
    expect(block).toEqual({
      type: 'stats',
      query: { kind: 'leaderboard', what: 'runs', format: 10 },
    });
    const [records] = parseMarkdown('```stats\nrecords: Highest Scores\n```');
    expect(records).toMatchObject({ query: { what: 'highestScores' } });
  });

  it.each([
    ['leaderboard: catches', /leaderboard: one of/],
    ['stat: runs\nrecords: bestBowling', /Start with one of/],
    ['stat: runs\nperiod: last week', /period/],
    ['stat: runs\nlimit: 50', /limit/],
    ['stat: runs\ncity: Bengaluru', /Unknown: city/],
    ['just words', /Not "name: value"/],
  ])('explains a stats block it can’t read: %s', (body, message) => {
    const [block] = parseMarkdown('```stats\n' + body + '\n```');
    expect(block).toMatchObject({ type: 'statsError', message: expect.stringMatching(message) });
  });

  it('writes the figures of stats blocks into the HTML', () => {
    const html = toHtml(
      parseMarkdown('Intro\n\n```stats\nstat: sixes\n```'),
      (q) => `<p>${q.what}</p>`,
    );
    expect(html).toBe('<p>Intro</p>\n<p>sixes</p>');
  });

  it('lists the matches, tournaments and players a post links to, once each', () => {
    const blocks = parseMarkdown(
      [
        'The [final](/m/abc) of the [Open Cup](/t/open-cup) and [the web](https://example.com).',
        '- **[Asha](/p/p1)** made 45',
        '- see the [final](/m/abc) again, or [all tournaments](/tournaments)',
      ].join('\n'),
    );
    expect(mentionedPages(blocks)).toEqual([
      { href: '/m/abc', text: 'final' },
      { href: '/t/open-cup', text: 'Open Cup' },
      { href: '/p/p1', text: 'Asha' },
    ]);
  });
});
