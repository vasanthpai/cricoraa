import { useState } from 'react';
import { sync, useSyncState } from '../../lib/sync-client';
import { useOnline } from '../../lib/use-online';
import { syncStatus } from './sync-status';

/**
 * Whether the balls have reached the server, under the scoring screen's top bar. Tapping it
 * explains, and offers what can be done: try again, hand over, or use the server's scoring.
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
  const lockFree = state?.kind === 'lockHeld' && state.until && new Date(state.until) <= new Date();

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
          {(state?.kind === 'synced' || state?.kind === 'syncing') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act(() => sync.handOver(matchId))}
              className="border-line rounded-button min-h-11 border font-semibold"
            >
              Hand over scoring to my other phone
            </button>
          )}
          {state && !['synced', 'syncing', 'conflict'].includes(state.kind) && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await sync.open(matchId);
                  return null;
                })
              }
              className="bg-brand text-brand-ink rounded-button min-h-11 font-semibold"
            >
              {lockFree ? 'Take over scoring' : 'Try again'}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
