import { useState } from 'react';
import { useNavigate } from 'react-router';
import { sync, useSyncState } from '../../lib/sync-client';
import { useOnline } from '../../lib/use-online';
import { syncStatus } from './sync-status';

/**
 * Whether the balls have reached the server, under the scoring screen's top bar. Tapping it
 * explains, and offers what can be done: try again, hand over (then leave the scoring screen),
 * or use the server's scoring.
 */
export function SyncStatusLine({
  matchId,
  onAdoptServer,
}: {
  matchId: string;
  onAdoptServer: () => Promise<string | null>;
}) {
  const state = useSyncState(matchId);
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmHandOver, setConfirmHandOver] = useState(false);
  const navigate = useNavigate();
  const status = syncStatus(state, online);

  const act = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setProblem(await action());
    setBusy(false);
  };
  const tone =
    status.tone === 'problem'
      ? 'text-wicket font-semibold'
      : status.tone === 'ok'
        ? 'text-ink-muted'
        : 'text-extra';
  const handOver = async () => {
    const failed = await sync.handOver(matchId);
    if (!failed) navigate(`/matches/${matchId}`, { replace: true });
    return failed;
  };

  return (
    <div className="px-4">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`Sync: ${status.text}`}
        className={`w-full py-1 text-left text-xs ${tone}`}
      >
        {status.text}
      </button>
      {open && (
        <section
          aria-label="Sync details"
          className="bg-surface border-line rounded-card mb-2 flex flex-col gap-2 border p-3 text-sm"
        >
          <p>{status.detail}</p>
          {problem && (
            <p role="alert" className="text-wicket font-semibold">
              {problem}
            </p>
          )}
          {state?.kind === 'conflict' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(onAdoptServer)}
              className="border-wicket text-wicket rounded-button min-h-11 border-2 font-semibold"
            >
              Use the server’s scoring (balls only on this phone are dropped)
            </button>
          )}
          {(state?.kind === 'synced' || state?.kind === 'syncing') && !confirmHandOver && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmHandOver(true)}
              className="border-line rounded-button min-h-11 border font-semibold"
            >
              Hand over scoring to my other phone
            </button>
          )}
          {confirmHandOver && (
            <section
              role="alertdialog"
              aria-label="Hand over scoring?"
              className="border-brand rounded-card flex flex-col gap-2 border-2 p-3"
            >
              <p className="font-semibold">Hand scoring to your other phone?</p>
              <p>
                Every ball is sent first. Then this phone leaves scoring and can’t score this match
                until it is handed back.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmHandOver(false)}
                  className="border-line rounded-button min-h-11 border font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act(handOver)}
                  className="bg-brand text-brand-ink rounded-button min-h-11 font-semibold"
                >
                  Hand over
                </button>
              </div>
            </section>
          )}
          {state && ['offline', 'error', 'signedOut'].includes(state.kind) && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await sync.sync(matchId);
                  return null;
                })
              }
              className="bg-brand text-brand-ink rounded-button min-h-11 font-semibold"
            >
              Try again
            </button>
          )}
        </section>
      )}
    </div>
  );
}
