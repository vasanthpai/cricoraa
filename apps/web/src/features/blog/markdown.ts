/**
 * The Markdown that blog posts are written in (docs/plans/blog.md): a small, safe subset, read
 * by our own code so a post can never carry HTML or scripts. The same blocks are shown by React
 * in the app and written as HTML by the link-preview Pages Function for search engines.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] };

export type StatsQuery = {
  kind: 'leaderboard' | 'records' | 'stat';
  what: string;
  title?: string;
  tournament?: string;
  format?: number;
  period?: string;
  limit?: number;
};

export type Block =
  | { type: 'heading'; level: 2 | 3; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'quote'; children: Inline[] }
  | { type: 'image'; src: string; alt: string }
  | { type: 'code'; text: string }
  | { type: 'stats'; query: StatsQuery }
  /** A stats block that can't be read: shown to the writer, never to readers. */
  | { type: 'statsError'; message: string };

export const STATS_WHAT: Record<StatsQuery['kind'], readonly string[]> = {
  leaderboard: ['runs', 'wickets', 'sixes', 'fours'],
  records: ['highestScores', 'bestBowling', 'highestTotals', 'biggestChases'],
  stat: ['matches', 'runs', 'wickets', 'sixes', 'fours', 'balls'],
};

/** Our own pages, the web and email. Never `javascript:` or protocol-relative tricks. */
export function safeHref(href: string): string | null {
  const url = href.trim();
  if (/^https?:\/\/[^\s]+$/i.test(url) || /^mailto:[^\s]+$/i.test(url)) return url;
  if (/^\/(?![/\\])[^\s]*$/.test(url)) return url;
  return null;
}

/** Pictures only from the web over https. */
export const safeImage = (src: string): string | null =>
  /^https:\/\/[^\s"'<>]+$/i.test(src.trim()) ? src.trim() : null;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let plain = '';
  const flush = () => {
    if (plain) out.push({ type: 'text', text: plain });
    plain = '';
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const ch = text[i]!;
    if (ch === '\\' && i + 1 < text.length && /[\\`*_[\]()!#>-]/.test(text[i + 1]!)) {
      plain += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (rest.startsWith('**')) {
      const end = text.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: 'strong', children: parseInline(text.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      const end = text.indexOf(ch, i + 1);
      // `_` inside a word (snake_case) stays a letter.
      const wordInside = ch === '_' && i > 0 && /\w/.test(text[i - 1]!);
      if (end > i + 1 && !wordInside && text[i + 1] !== ' ') {
        flush();
        out.push({ type: 'em', children: parseInline(text.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    if (ch === '[') {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
      if (link) {
        flush();
        const href = safeHref(link[2]!);
        const children = parseInline(link[1]!);
        if (href) out.push({ type: 'link', href, children });
        else out.push(...children);
        i += link[0].length;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

/** `key: value` lines inside a ```stats fence. */
export function parseStats(lines: string[]): Block {
  const fields = new Map<string, string>();
  for (const line of lines) {
    if (!line.trim()) continue;
    const match = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line);
    if (!match) return { type: 'statsError', message: `Not "name: value": ${line.trim()}` };
    fields.set(match[1]!.toLowerCase(), match[2]!);
  }
  const kinds = (['leaderboard', 'records', 'stat'] as const).filter((k) => fields.has(k));
  if (kinds.length !== 1) {
    return { type: 'statsError', message: 'Start with one of leaderboard:, records: or stat:' };
  }
  const kind = kinds[0]!;
  // "most runs" and "highest scores" read as well as `runs` and `highestScores`.
  const said = fields
    .get(kind)!
    .toLowerCase()
    .replace(/^most\s+/, '')
    .replace(/\s+/g, '');
  const what = STATS_WHAT[kind].find((name) => name.toLowerCase() === said);
  if (!what) {
    return { type: 'statsError', message: `${kind}: one of ${STATS_WHAT[kind].join(', ')}` };
  }
  const query: StatsQuery = { kind, what };
  const title = fields.get('title');
  if (title) query.title = title;
  const tournament = fields.get('tournament');
  if (tournament) query.tournament = tournament;
  const period = fields.get('period');
  if (period) {
    if (!/^(\d{4}(-\d{2})?|all)$/.test(period)) {
      return { type: 'statsError', message: 'period: a month (2026-12), a year (2026) or all' };
    }
    query.period = period;
  }
  for (const [key, min, max] of [
    ['format', 1, 100],
    ['limit', 1, 20],
  ] as const) {
    const value = fields.get(key);
    if (value === undefined) continue;
    // T10 is how people name a 10-over format.
    const number = Number(key === 'format' ? value.replace(/^t/i, '') : value);
    if (!Number.isInteger(number) || number < min || number > max) {
      return {
        type: 'statsError',
        message:
          key === 'format'
            ? 'format: overs per innings, such as 10'
            : 'limit: how many rows, 1 to 20',
      };
    }
    query[key] = number;
  }
  const known = new Set([kind, 'title', 'tournament', 'period', 'format', 'limit']);
  const unknown = [...fields.keys()].find((key) => !known.has(key));
  if (unknown) return { type: 'statsError', message: `Unknown: ${unknown}` };
  return { type: 'stats', query };
}

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', children: parseInline(paragraph.join(' ')) });
    }
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    const fence = /^```\s*([a-z]*)\s*$/i.exec(trimmed);
    if (fence) {
      endParagraph();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && lines[i]!.trim() !== '```') body.push(lines[i++]!);
      blocks.push(
        fence[1]!.toLowerCase() === 'stats'
          ? parseStats(body)
          : { type: 'code', text: body.join('\n') },
      );
      continue;
    }
    if (!trimmed) {
      endParagraph();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      endParagraph();
      // The post's title is the only first-level heading.
      const level = heading[1]!.length === 3 ? 3 : 2;
      blocks.push({ type: 'heading', level, children: parseInline(heading[2]!) });
      continue;
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (image) {
      endParagraph();
      const src = safeImage(image[2]!);
      if (src) blocks.push({ type: 'image', src, alt: image[1]! });
      continue;
    }
    const item = /^(?:([-*])|(\d+)[.)])\s+(.*)$/.exec(trimmed);
    if (item) {
      endParagraph();
      const ordered = item[2] !== undefined;
      const items: Inline[][] = [parseInline(item[3]!)];
      while (i + 1 < lines.length) {
        const next = /^(?:([-*])|(\d+)[.)])\s+(.*)$/.exec(lines[i + 1]!.trim());
        if (!next || (next[2] !== undefined) !== ordered) break;
        items.push(parseInline(next[3]!));
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    if (trimmed.startsWith('>')) {
      endParagraph();
      const quoted = [trimmed.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && lines[i + 1]!.trim().startsWith('>')) {
        quoted.push(lines[++i]!.trim().replace(/^>\s?/, ''));
      }
      blocks.push({ type: 'quote', children: parseInline(quoted.join(' ')) });
      continue;
    }
    paragraph.push(trimmed);
  }
  endParagraph();
  return blocks;
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function inlineText(nodes: Inline[]): string {
  return nodes
    .map((n) => (n.type === 'text' || n.type === 'code' ? n.text : inlineText(n.children)))
    .join('');
}

function inlineHtml(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text':
          return escapeHtml(n.text);
        case 'code':
          return `<code>${escapeHtml(n.text)}</code>`;
        case 'strong':
          return `<strong>${inlineHtml(n.children)}</strong>`;
        case 'em':
          return `<em>${inlineHtml(n.children)}</em>`;
        case 'link':
          return `<a href="${escapeHtml(n.href)}">${inlineHtml(n.children)}</a>`;
      }
    })
    .join('');
}

/**
 * The post as plain HTML, for search engines. Every piece of text is escaped. Stats blocks get
 * `statsHtml`, so the page can show their figures too.
 */
export function toHtml(
  blocks: Block[],
  statsHtml: (query: StatsQuery) => string = () => '',
): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
          return `<h${b.level}>${inlineHtml(b.children)}</h${b.level}>`;
        case 'paragraph':
          return `<p>${inlineHtml(b.children)}</p>`;
        case 'quote':
          return `<blockquote>${inlineHtml(b.children)}</blockquote>`;
        case 'list': {
          const tag = b.ordered ? 'ol' : 'ul';
          return `<${tag}>${b.items.map((item) => `<li>${inlineHtml(item)}</li>`).join('')}</${tag}>`;
        }
        case 'image':
          return `<img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.alt)}">`;
        case 'code':
          return `<pre><code>${escapeHtml(b.text)}</code></pre>`;
        case 'stats':
          return statsHtml(b.query);
        case 'statsError':
          return '';
      }
    })
    .join('\n');
}

/** Our own pages that a post links to, in order and once each: matches, tournaments, players. */
export function mentionedPages(blocks: Block[]): { href: string; text: string }[] {
  const found = new Map<string, string>();
  const visit = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (node.type === 'link') {
        if (/^\/(m|t|p)\/[^/?#]+$/.test(node.href) && !found.has(node.href)) {
          found.set(node.href, inlineText(node.children));
        }
        visit(node.children);
      } else if (node.type === 'strong' || node.type === 'em') visit(node.children);
    }
  };
  for (const block of blocks) {
    if (block.type === 'list') block.items.forEach(visit);
    else if ('children' in block) visit(block.children);
  }
  return [...found].map(([href, text]) => ({ href, text }));
}
