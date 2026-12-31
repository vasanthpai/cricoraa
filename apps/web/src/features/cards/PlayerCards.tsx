import { useCallback, useMemo, useState } from 'react';
import { ImageShareSheet } from '../../components/ImageShareSheet';
import type { Appearance } from '../players/career';
import { playerBadges, type Badge } from './badges';
import { milestoneCards, seasonCards } from './cards';
import type { CardFormat, CardPlayer, PlayerCardData } from './player-card';

/** Milestone cards listed before "Show all". */
const FIRST = 4;

const FORMATS = [
  { id: 'story', label: 'Story 9:16' },
  { id: 'square', label: 'Square 1:1' },
];

/**
 * A player's badges and the cards they can share: a card for each big moment (a fifty, five
 * wickets, a hat-trick, player of the match) and one for each season. Both are worked out from
 * the matches on the page, so a corrected ball changes them too.
 */
export function PlayerCards({
  player,
  appearances,
}: {
  player: CardPlayer;
  appearances: readonly Appearance[];
}) {
  const badges = useMemo(() => playerBadges(appearances), [appearances]);
  const moments = useMemo(() => milestoneCards(appearances), [appearances]);
  const seasons = useMemo(() => seasonCards(appearances, badges), [appearances, badges]);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<PlayerCardData | null>(null);
  const earned = badges.filter((b) => b.earned).length;

  const rows: { data: PlayerCardData; key: string; title: string; line: string; mark: string }[] = [
    ...(all ? moments : moments.slice(0, FIRST)).map((card) => ({
      data: { type: 'milestone' as const, card },
      key: card.key,
      title: card.title,
      line: card.summary,
      mark: card.score,
    })),
    ...seasons.map((card) => ({
      data: { type: 'season' as const, card },
      key: card.key,
      title: card.title,
      line: card.summary,
      mark: card.title.slice(-4),
    })),
  ];

  return (
    <>
      <section aria-label="Badges" className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-semibold">Badges</h2>
          <span className="text-ink-muted text-sm">
            {earned} of {badges.length} earned
          </span>
        </div>
        <ul className="bg-surface border-line rounded-card grid grid-cols-3 gap-x-2 gap-y-4 border p-4 sm:grid-cols-5 lg:grid-cols-3">
          {badges.map((b) => (
            <li key={b.kind} className="flex flex-col items-center gap-1 text-center">
              <BadgeMark badge={b} />
              <span className="text-sm leading-tight font-semibold">{b.name}</span>
              <span className="text-ink-muted text-xs">{b.status}</span>
            </li>
          ))}
        </ul>
      </section>

      {rows.length > 0 && (
        <section aria-label="Cards to share" className="flex flex-col gap-2">
          <h2 className="font-semibold">Cards to share</h2>
          <ul className="bg-surface border-line rounded-card divide-line divide-y border">
            {rows.map((row) => (
              <li key={row.key}>
                <button
                  type="button"
                  onClick={() => setOpen(row.data)}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left"
                >
                  <span
                    aria-hidden="true"
                    className={`font-display flex h-12 w-10 shrink-0 items-center justify-center rounded text-xs font-extrabold ${
                      row.data.type === 'season'
                        ? 'bg-chart-home text-bg'
                        : 'bg-panel text-panel-brand'
                    }`}
                  >
                    {row.mark}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{row.title}</span>
                    <span className="text-ink-muted truncate text-sm">{row.line}</span>
                  </span>
                  <span className="text-brand text-sm font-semibold">Share</span>
                </button>
              </li>
            ))}
          </ul>
          {!all && moments.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="text-brand self-start text-sm font-semibold"
            >
              Show all {moments.length} moments
            </button>
          )}
        </section>
      )}

      {open && <CardSheet data={open} player={player} onClose={() => setOpen(null)} />}
    </>
  );
}

function CardSheet({
  data,
  player,
  onClose,
}: {
  data: PlayerCardData;
  player: CardPlayer;
  onClose: () => void;
}) {
  // The drawing code loads only when a card is opened.
  const makePng = useCallback(
    (format: string | null) =>
      import('./player-card').then((m) =>
        m.playerCardPng(data, player, (format ?? 'story') as CardFormat),
      ),
    [data, player],
  );
  const what = `${player.name}: ${data.card.title}, ${data.card.summary}`;
  return (
    <ImageShareSheet
      title={data.card.title}
      alt={what}
      fileName={
        `${player.name}-${data.card.title}`.replace(/[^\w]+/g, '-').toLowerCase() + '-cricoraa.png'
      }
      shareText={`${what}. Scored live on Cricoraa: ${window.location.href}`}
      what="playerCard"
      formats={FORMATS}
      makePng={makePng}
      onClose={onClose}
    />
  );
}

/** A badge as a hexagon with its mark: in colour once earned, grey and dashed until then. */
function BadgeMark({ badge }: { badge: Badge }) {
  const shape = !badge.earned
    ? 'fill-surface-muted stroke-ink-muted'
    : badge.group === 'batting'
      ? 'fill-accent stroke-accent'
      : badge.group === 'bowling'
        ? 'fill-chart-home stroke-chart-home'
        : 'fill-panel stroke-panel-brand';
  const mark = !badge.earned
    ? 'fill-ink-muted'
    : badge.group === 'batting'
      ? 'fill-accent-ink'
      : badge.group === 'bowling'
        ? 'fill-bg'
        : 'fill-panel-brand';
  return (
    <svg width="52" height="58" viewBox="0 0 104 116" aria-hidden="true">
      <polygon
        points="52,4 100,30 100,86 52,112 4,86 4,30"
        className={shape}
        strokeWidth="4"
        strokeDasharray={badge.earned ? undefined : '8 6'}
        strokeOpacity={badge.earned ? 1 : 0.55}
      />
      <text
        x="52"
        y={badge.glyph.length > 2 ? 70 : 73}
        textAnchor="middle"
        className={`font-display ${mark}`}
        fontWeight="800"
        fontSize={badge.glyph.length > 2 ? 32 : 40}
      >
        {badge.glyph}
      </text>
    </svg>
  );
}
