import { resolveEvents, type MatchResult } from '@cricoraa/engine';
import { parsePlayingConditions, type MatchEvent } from '@cricoraa/schema';
import { useCallback, useMemo, useState } from 'react';
import { ImageShareSheet } from '../../components/ImageShareSheet';
import type { MatchDetails } from '../matches/api';
import { scorecard } from '../scoring/scorecard';
import { useAuth } from '../auth/auth-context';
import { rosterOf } from '../scoring/roster';
import { useMatchCardUpload } from './match-card';
import { matchSummary, type MatchSummary } from './summary';
import { summaryCardPng } from './summary-card';

/**
 * "Share summary card": makes the match card as an image on this phone (works offline), shows
 * it, then shares the file to WhatsApp and the like, or downloads it where sharing files isn't
 * supported. On the scorer's phone, a finished public match's card is also uploaded for the live
 * link's preview.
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
    // The latest pick in effect: undo has already taken back any that were undone.
    const resolved = resolveEvents(events);
    const award = resolved.ok
      ? resolved.value.findLast((e) => e.type === 'playerOfMatch')
      : undefined;
    return matchSummary({
      playerOfMatchId: award?.type === 'playerOfMatch' ? award.playerId : null,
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
  const auth = useAuth();
  useMatchCardUpload(match, summary, auth.status === 'signedIn' ? auth.user.id : null);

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
  const makePng = useCallback(() => summaryCardPng(summary), [summary]);
  return (
    <ImageShareSheet
      title="Match summary card"
      alt={`${summary.heading}. ${summary.status}.`}
      fileName={`${summary.heading.replace(/[^\w]+/g, '-').toLowerCase()}-cricoraa.png`}
      shareText={`${summary.heading}: ${summary.status}`}
      what="summaryCard"
      makePng={makePng}
      onClose={onClose}
    />
  );
}
