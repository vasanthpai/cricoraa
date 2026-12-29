import { useState } from 'react';
import { Link } from 'react-router';
import { Choice } from '../overlay/OverlaySetup';
import { screenLink, type ScreenLayout } from './screen';

/**
 * The big screen at the ground: pick the layout, open the link on the TV's browser or laptop,
 * full screen. Also the printed table card with the match's QR code.
 */
export function ScreenSetup({ matchId }: { matchId: string }) {
  const [layout, setLayout] = useState<ScreenLayout>('board');
  const [moments, setMoments] = useState(true);
  const [copied, setCopied] = useState(false);
  const link = screenLink(window.location.origin, matchId, { layout, moments });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard: the link is on screen to copy by hand.
    }
  };

  return (
    <details className="bg-surface border-line rounded-card border p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        Big screen and QR card for the ground
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-ink-muted">
          Open this link on the browser of a TV, or a laptop joined to a projector, and press F11
          for full screen. It follows the match live.
        </p>
        <Choice
          legend="Layout"
          name="screen-layout"
          value={layout}
          onChange={setLayout}
          options={[
            ['board', 'Full scoreboard'],
            ['feed', 'Score with ball by ball'],
          ]}
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
          <input type="checkbox" checked={moments} onChange={(e) => setMoments(e.target.checked)} />
          Fours, sixes and wickets fill the screen for a moment
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <code className="bg-surface-muted rounded-button min-w-0 flex-1 px-3 py-2 break-all">
            {link}
          </code>
          <button
            type="button"
            onClick={() => void copy()}
            className="bg-brand text-brand-ink rounded-button cut min-h-11 px-4 font-semibold"
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <a href={link} target="_blank" rel="noreferrer" className="text-brand font-semibold">
            Open the big screen ›
          </a>
          <Link to={`/m/${matchId}/card`} className="text-brand font-semibold">
            Print a QR card for the scorer’s table ›
          </Link>
        </div>
      </div>
    </details>
  );
}
