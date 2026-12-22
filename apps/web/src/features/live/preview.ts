import { formatOvers, type MatchResult } from '@cricoraa/engine';
import { resultText, type Roster } from '../scoring/session';

/** What the preview function reads from Supabase (a public match and its snapshot). */
export type PreviewSource = {
  home: string;
  away: string;
  state: {
    conditions?: { ballsPerOver?: number };
    innings?: {
      battingSide: 'home' | 'away';
      runs: number;
      wickets: number;
      legalBalls: number;
      target: number | null;
      ballsLimit: number | null;
      superOver?: number | null;
    }[];
    result?: MatchResult | null;
  } | null;
};

/** Team names are all `resultText` needs. */
export const rosterOf = (names: { home: string; away: string }): Roster => ({
  home: { name: names.home, players: [] },
  away: { name: names.away, players: [] },
});

/** Each team's latest score, batting order: "Lions 85/3 (8.2 ov)". Super overs are left out. */
export function teamScores({ home, away, state }: PreviewSource): string[] {
  const names = { home, away };
  const innings = (state?.innings ?? []).filter((inn) => !inn.superOver);
  const bpo = state?.conditions?.ballsPerOver ?? 6;
  return innings.map(
    (inn) =>
      `${names[inn.battingSide]} ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls, bpo)} ov)`,
  );
}

/**
 * The link preview WhatsApp shows: "Lions 85/3 (8.2 ov) v Tigers" and "Live · Tigers need 40
 * off 22", or the result.
 */
export function preview({ home, away, state }: PreviewSource): {
  title: string;
  description: string;
} {
  const names = { home, away };
  const innings = (state?.innings ?? []).filter((inn) => !inn.superOver);
  if (innings.length === 0) {
    if (state?.result) {
      return { title: `${home} v ${away}`, description: resultText(state.result, rosterOf(names)) };
    }
    return { title: `${home} v ${away}`, description: 'Follow the live score on Cricoraa.' };
  }
  const bpo = state?.conditions?.ballsPerOver ?? 6;
  const score = (side: 'home' | 'away') => {
    const inn = innings.filter((i) => i.battingSide === side).at(-1);
    return inn ? ` ${inn.runs}/${inn.wickets} (${formatOvers(inn.legalBalls, bpo)} ov)` : '';
  };
  const first = innings[0]!.battingSide;
  const second = first === 'home' ? 'away' : 'home';
  const title = `${names[first]}${score(first)} v ${names[second]}${score(second)}`;

  if (state?.result) {
    return { title, description: resultText(state.result, rosterOf(names)) };
  }
  const current = innings.at(-1)!;
  if (current.target !== null) {
    const need = Math.max(0, current.target - current.runs);
    const left =
      current.ballsLimit === null ? '' : ` off ${current.ballsLimit - current.legalBalls}`;
    return { title, description: `Live · ${names[current.battingSide]} need ${need}${left}` };
  }
  return { title, description: `Live · ${names[current.battingSide]} batting` };
}

/** Meta tags for the page head, with every value escaped. */
export function previewTags(p: {
  title: string;
  description: string;
  url: string;
  image?: string;
  /** The image is a banner, not a logo. */
  wide?: boolean;
  /** Blog posts are articles; everything else is a page of the site. */
  type?: 'website' | 'article';
}): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return [
    `<meta property="og:type" content="${p.type ?? 'website'}">`,
    `<meta property="og:site_name" content="Cricoraa">`,
    `<meta property="og:title" content="${esc(p.title)}">`,
    `<meta property="og:description" content="${esc(p.description)}">`,
    `<meta property="og:url" content="${esc(p.url)}">`,
    ...(p.image ? [`<meta property="og:image" content="${esc(p.image)}">`] : []),
    `<meta name="description" content="${esc(p.description)}">`,
    `<meta name="twitter:card" content="${p.wide ? 'summary_large_image' : 'summary'}">`,
  ].join('\n');
}
