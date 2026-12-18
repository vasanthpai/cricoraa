import { formatOvers } from '@cricoraa/engine';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { supabase } from '../../lib/supabase';
import { sync } from '../../lib/sync-client';
import type { Claim } from '../../lib/sync';
import { clock, HOLDER } from './sync-status';

/** How often a waiting phone checks whether scoring was handed to it. */
const RECHECK_MS = 15_000;

/**
 * Only one phone scores a match (ADR 0012). Before the scoring pad opens, this phone asks to be
 * the scoring phone. If another phone is scoring, it waits here until that phone hands over,
 * or until the scorer takes over on purpose because that phone is off or lost.
 */
export function ScoringGate({
  matchId,
  children,
}: {
  matchId: string;
  children: (continuing: boolean) => ReactNode;
}) {
  const [claim, setClaim] = useState<Claim | null>(null);
  const [confirming, setConfirming] = useState(false);

  const check = useCallback(
    async (force = false) => setClaim(await sync.claim(matchId, force)),
    [matchId],
  );
  useEffect(() => {
    let cancelled = false;
    void sync.claim(matchId).then((result) => {
      if (!cancelled) setClaim(result);
    });
    return () => {
      cancelled = true;
    };
  }, [matchId]);
  const waiting = claim?.kind === 'held' || claim?.kind === 'unknown';
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void check(), RECHECK_MS);
    return () => clearInterval(timer);
  }, [waiting, check]);

  if (!claim) return <p className="text-ink-muted p-6">Checking who is scoring…</p>;
  if (claim.kind === 'granted') return <>{children(claim.continuing)}</>;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-6">
      {claim.kind === 'notAllowed' && (
        <p role="alert" className="text-wicket font-semibold">
          Only the person who created this match, or the scorer they sent a link to, can score it.
        </p>
      )}
      {claim.kind === 'unknown' && (
        <>
          <h1 className="text-xl font-bold">No connection</h1>
          <p>Connect to the internet to check whether another phone is scoring this match.</p>
          <button
            type="button"
            onClick={() => void check()}
            className="bg-brand text-brand-ink rounded-button min-h-12 font-semibold"
          >
            Try again
          </button>
        </>
      )}
      {claim.kind === 'held' && (
        <section aria-label="Another phone is scoring" className="flex flex-col gap-4">
          <h1 className="text-xl font-bold">
            {claim.holder === 'support'
              ? 'Cricoraa support is correcting this match'
              : claim.holder === 'scorer'
                ? 'Another scorer’s phone is scoring this match'
                : 'Your other phone is scoring this match'}
          </h1>
          {claim.holder === 'support' ? (
            <p>You asked for help. This screen opens scoring by itself when they have finished.</p>
          ) : (
            <p>
              To score here, hand over on that phone: tap the sync line under its score, then{' '}
              <strong>Hand over scoring</strong>. This screen opens scoring by itself when it does.
            </p>
          )}
          <ServerScore matchId={matchId} />
          {claim.lastSeenAt && (
            <p className="text-ink-muted text-sm">
              {claim.holder === 'support'
                ? 'Support was last active'
                : 'That phone last sent balls'}{' '}
              at {clock(claim.lastSeenAt)} ({ago(claim.lastSeenAt)}).
            </p>
          )}
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="border-wicket text-wicket rounded-button min-h-12 border-2 font-semibold"
            >
              {claim.holder === 'support'
                ? 'Can’t wait? Take scoring back'
                : 'Other phone off or lost? Take over scoring'}
            </button>
          ) : (
            <section
              role="alertdialog"
              aria-label="Take over scoring?"
              className="bg-surface border-wicket rounded-card flex flex-col gap-3 border-2 p-4"
            >
              <h2 className="text-lg font-bold">Take over scoring from {HOLDER[claim.holder]}?</h2>
              {claim.lastSeenAt && claim.holder !== 'support' && (
                <p>
                  That phone last sent balls at <strong>{clock(claim.lastSeenAt)}</strong> (
                  {ago(claim.lastSeenAt)}).
                </p>
              )}
              {claim.holder === 'support' ? (
                <p>What they have saved stays. Anything they were still changing is lost.</p>
              ) : (
                <>
                  <p>Only do this if that phone is switched off, lost or broken.</p>
                  <p>
                    Balls it scored after that weren’t sent and will be lost. That phone won’t be
                    able to score this match any more.
                  </p>
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="border-line rounded-button min-h-12 border font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void check(true)}
                  className="bg-wicket text-surface rounded-button min-h-12 font-semibold"
                >
                  Take over
                </button>
              </div>
            </section>
          )}
        </section>
      )}
      <Link to={`/matches/${matchId}`} className="text-brand font-semibold">
        ← Back to the match
      </Link>
    </main>
  );
}

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes === 0) return 'just now';
  return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
}

/** The live score as the server has it, refreshed while waiting. */
function ServerScore({ matchId }: { matchId: string }) {
  const [score, setScore] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!supabase) return;
      const { data } = await supabase
        .from('match_snapshots')
        .select('state')
        .eq('match_id', matchId)
        .maybeSingle();
      const state = data?.state as {
        conditions?: { ballsPerOver?: number };
        innings?: { runs: number; wickets: number; legalBalls: number }[];
      } | null;
      const inn = state?.innings?.at(-1);
      if (!cancelled && inn) {
        const overs = formatOvers(inn.legalBalls, state?.conditions?.ballsPerOver ?? 6);
        setScore(`${inn.runs}/${inn.wickets} (${overs} ov)`);
      }
    };
    void load();
    const timer = setInterval(() => void load(), RECHECK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [matchId]);
  if (!score) return null;
  return (
    <p className="bg-surface border-line rounded-card border p-3">
      Score now: <strong className="font-score text-score">{score}</strong>
    </p>
  );
}
