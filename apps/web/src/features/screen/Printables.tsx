import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { QrCode } from '../../components/QrCode';
import { matchContext } from '../live/match-band';
import { tournamentUrl } from '../live/ShareLiveLink';
import { useLiveMatch } from '../live/use-live-match';
import { usePublicTournament } from '../tournaments/api';

/**
 * Printed for the ground: a QR poster for the whole tournament and a table card for one match.
 * The codes are made on the device; printing keeps the colours (`print-color-adjust`).
 */
function Sheet({ back, children }: { back: { to: string; label: string }; children: ReactNode }) {
  return (
    <div
      data-theme="broadcast"
      data-mode="light"
      className="bg-bg flex min-h-dvh flex-col items-center gap-4 py-6 font-sans [print-color-adjust:exact] print:block print:bg-transparent print:py-0"
    >
      <div className="flex w-[210mm] max-w-full items-center justify-between gap-4 px-2 print:hidden">
        <Link to={back.to} className="text-brand font-semibold">
          ← {back.label}
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="bg-brand text-brand-ink rounded-button min-h-11 px-4 font-semibold"
        >
          Print or save as PDF
        </button>
      </div>
      <div className="max-w-full overflow-x-auto print:overflow-visible">{children}</div>
    </div>
  );
}

function Mark({ className = '' }: { className?: string }) {
  return (
    <span className={`font-display font-extrabold tracking-wide uppercase ${className}`}>
      Scored on <span className="text-accent">Cricoraa</span>
    </span>
  );
}

/** One A4 poster for the ground: the tournament's live page, points table and leaders. */
export function TournamentPoster() {
  const { slug = '' } = useParams();
  const tournament = usePublicTournament(slug);
  const t = tournament.data;
  if (tournament.isPending) return null;
  if (!t || t.visibility !== 'public' || t.hidden_pages) {
    return (
      <p className="p-6 text-center">
        This tournament isn’t public, so it has no poster. Make it public first.
      </p>
    );
  }
  const url = tournamentUrl(t.slug);
  return (
    <Sheet back={{ to: `/t/${t.slug}`, label: t.name }}>
      <article className="bg-surface text-ink flex h-[297mm] w-[210mm] flex-col shadow-lg print:shadow-none">
        <header className="bg-brand text-brand-ink flex flex-col gap-1.5 px-14 pt-11 pb-9">
          <span className="font-display text-[1.6rem] font-bold uppercase opacity-90">
            {t.name}
          </span>
          <h1 className="font-display m-0 text-[6.5rem] leading-[0.9] font-extrabold uppercase">
            Live scores
          </h1>
          <span className="text-[1.6rem] font-semibold">
            Every ball of every match, on your phone
          </span>
        </header>
        <div className="bg-accent h-3.5" />
        <div className="flex flex-1 flex-col items-center justify-center gap-7 px-14 py-10">
          <div className="border-ink border-[6px] p-5">
            <QrCode value={url} label={`QR code for ${t.name}`} className="size-[23rem]" />
          </div>
          <p className="font-display m-0 text-center text-[2.75rem] leading-none font-extrabold uppercase">
            Point your phone camera here
          </p>
          <ol className="m-0 grid w-full list-none grid-cols-3 gap-5 p-0 text-center">
            {[
              'Live score, ball by ball',
              'Points table and fixtures',
              'Top run-scorers and wicket-takers',
            ].map((text, i) => (
              <li key={text} className="flex flex-col items-center gap-1">
                <span className="font-display text-brand text-[2.5rem] font-extrabold">
                  {i + 1}
                </span>
                <span className="text-[1.2rem] font-semibold">{text}</span>
              </li>
            ))}
          </ol>
          <p className="text-ink-muted m-0 text-[1.1rem]">No app to install · Free</p>
        </div>
        <footer className="bg-panel text-panel-ink flex items-center justify-between gap-6 px-14 py-5">
          <span className="min-w-0 text-[1.1rem] leading-snug">
            {t.ground && (
              <>
                {t.ground}
                <br />
              </>
            )}
            <span className="text-panel-muted break-all">{url.replace(/^https?:\/\//, '')}</span>
          </span>
          <Mark className="shrink-0 text-[1.4rem]" />
        </footer>
      </article>
    </Sheet>
  );
}

/** Two copies of a card for the scorer's table, one sheet, cut along the line. */
export function MatchCard() {
  const { matchId = '' } = useParams();
  const live = useLiveMatch(matchId);
  if (live.status === 'unavailable') {
    return (
      <p className="p-6 text-center">
        This match isn’t public, so it has no table card. Make it public first.
      </p>
    );
  }
  if (live.status !== 'ready') return null;
  const match = live.match;
  const url = `${window.location.origin}/m/${match.id}`;
  const label = match.tournament_id
    ? matchContext({
        tournamentId: match.tournament_id,
        tournament: match.tournaments,
        userId: null,
      }).label
    : 'Quick match';
  const card = (
    <div className="border-ink grid h-[128mm] w-[190mm] grid-cols-[minmax(0,1fr)_74mm] border-2">
      <div className="flex flex-col justify-between px-8 py-9">
        <div className="flex flex-col gap-2.5">
          <span className="font-display text-brand text-[1.25rem] font-bold uppercase">
            {label}
          </span>
          <span className="font-display text-[3rem] leading-[0.95] font-extrabold uppercase">
            {match.home.name}
            <br />
            <span className="text-ink-muted text-[1.9rem]">v</span> {match.away.name}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="bg-accent text-accent-ink font-display self-start px-3 py-1 text-[1.6rem] font-extrabold uppercase">
            This match, live
          </span>
          <span className="text-ink-muted text-[1.1rem]">
            Scan for the score, scorecard and commentary
          </span>
        </div>
        <Mark className="text-[1.1rem] [&>span]:text-brand" />
      </div>
      <div className="bg-brand flex items-center justify-center">
        <QrCode
          value={url}
          label={`QR code for ${match.home.name} v ${match.away.name}`}
          className="size-[56mm] p-2"
        />
      </div>
    </div>
  );
  return (
    <Sheet back={{ to: `/matches/${match.id}`, label: 'Match' }}>
      <div className="bg-surface text-ink flex h-[297mm] w-[210mm] flex-col items-center justify-evenly shadow-lg print:shadow-none">
        {card}
        <p className="text-ink-muted m-0 w-[190mm] border-t-2 border-dashed pt-1 text-center text-xs print:border-ink">
          Cut here
        </p>
        {card}
      </div>
    </Sheet>
  );
}
