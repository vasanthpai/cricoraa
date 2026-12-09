import type { MatchResult } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useEffect, useMemo, useState } from 'react';
import type { MatchDetails } from '../matches/api';
import { scorecard } from '../scoring/scorecard';
import { rosterOf } from '../scoring/use-scoring';
import { matchSummary, type MatchSummary } from './summary';
import { summaryCardPng } from './summary-card';
import { track } from '../../lib/telemetry';

/**
 * "Share summary card": makes the match card as an image on this phone (works offline), shows
 * it, then shares the file to WhatsApp and the like, or downloads it where sharing files isn't
 * supported.
 */
export function ShareSummary({
  match,
  events,
  result,
  className = 'border-line rounded-button text-ink border px-4 py-2 text-sm font-semibold',
}: {
  match: MatchDetails;
  events: readonly MatchEvent[];
  result: MatchResult | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const summary = useMemo(() => {
    const roster = rosterOf(match);
    return matchSummary({
      cards: scorecard(parsePlayingConditions(match.playing_conditions), events, roster),
      result,
      roster,
      ground: match.ground,
      date: new Date(match.created_at).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    });
  }, [match, events, result]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Share summary card
      </button>
      {open && <SummarySheet summary={summary} onClose={() => setOpen(false)} />}
    </>
  );
}

function SummarySheet({ summary, onClose }: { summary: MatchSummary; onClose: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    summaryCardPng(summary)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      })
      .catch(() => {
        if (!cancelled) setProblem('Couldn’t make the image on this phone.');
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [summary]);

  const fileName = `${summary.heading.replace(/[^\w]+/g, '-').toLowerCase()}-cricoraa.png`;
  const file = image && new File([image.blob], fileName, { type: 'image/png' });
  const canShareFile = !!file && !!navigator.canShare?.({ files: [file] });

  const share = async () => {
    if (!file) return;
    track('share_clicked', { what: 'summaryCard' });
    try {
      await navigator.share({ files: [file], text: `${summary.heading}: ${summary.status}` });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setProblem('Sharing didn’t work. Download the image instead.');
      }
    }
  };

  return (
    <div className="bg-ink/60 fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Match summary card"
        className="bg-bg rounded-card flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto p-4"
      >
        <h2 className="font-semibold">Match summary card</h2>
        {image ? (
          <img
            src={image.url}
            alt={`${summary.heading}. ${summary.status}.`}
            className="border-line rounded-card w-full border"
          />
        ) : (
          !problem && <p className="text-ink-muted">Making the card…</p>
        )}
        {problem && (
          <p role="alert" className="text-wicket text-sm">
            {problem}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="border-line rounded-button text-ink border px-4 py-3 font-semibold"
          >
            Close
          </button>
          {canShareFile ? (
            <button
              type="button"
              onClick={() => void share()}
              className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold"
            >
              Share image
            </button>
          ) : (
            <a
              href={image?.url}
              download={fileName}
              aria-disabled={!image}
              onClick={() => track('share_clicked', { what: 'summaryCard' })}
              className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold aria-disabled:opacity-40"
            >
              Download image
            </a>
          )}
        </div>
        {canShareFile && image && (
          <a href={image.url} download={fileName} className="text-brand text-center text-sm">
            Download instead
          </a>
        )}
      </section>
    </div>
  );
}
