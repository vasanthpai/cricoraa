/** Finding and hiding public pages (docs/plans/admin-panel.md, ADR 0021). */
export type PageKey = { kind: 'match' | 'tournament'; key: string };

/** What `admin_page` returns. `name` and `path` are null while the page is private. */
export type AdminPageInfo = {
  kind: PageKey['kind'];
  id: string;
  public: boolean;
  name: string | null;
  path: string | null;
  hidden: { reason: string; at: string } | null;
  /** A match whose tournament is hidden. */
  tournamentHidden: boolean;
  actions: { action: 'hidePage' | 'showPage'; reason: string | null; at: string; mine: boolean }[];
};

export type HiddenPageRow = {
  kind: PageKey['kind'];
  id: string;
  name: string | null;
  reason: string;
  at: string;
};

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const PATHS: [RegExp, PageKey['kind']][] = [
  [new RegExp(`/(?:m|matches)/(${UUID})`, 'i'), 'match'],
  [new RegExp(`/tournaments/(${UUID})`, 'i'), 'tournament'],
  [/\/t\/([a-z0-9-]+)/i, 'tournament'],
];

/** The page a pasted link leads to, also inside a message; null when it isn't one. */
export function pageIn(text: string): PageKey | null {
  for (const [path, kind] of PATHS) {
    const key = path.exec(text)?.[1];
    if (key) return { kind, key: key.toLowerCase() };
  }
  return null;
}
