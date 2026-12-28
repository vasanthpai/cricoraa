import { useId, useState } from 'react';
import { MAX_DELAY_SECONDS, overlayLink, type OverlayLayout } from './overlay';

/**
 * The link for OBS: pick the layout and the stream's delay, copy, and add it as a Browser Source.
 * Only for public matches, since the overlay reads the same public feed as viewers.
 */
export function OverlaySetup({ matchId }: { matchId: string }) {
  const [layout, setLayout] = useState<OverlayLayout>('bar');
  const [delay, setDelay] = useState(0);
  const [copied, setCopied] = useState(false);
  const delayId = useId();
  const link = overlayLink(window.location.origin, matchId, { layout, delaySeconds: delay });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (an old browser): the link is on screen to copy by hand.
    }
  };

  return (
    <details className="bg-surface border-line rounded-card border p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Streaming overlay for OBS</summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-ink-muted">
          Add this link in OBS as a Browser Source, 1920 × 1080. The score shows over your camera
          picture with a see-through background.
        </p>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 font-semibold">Layout</legend>
          {(
            [
              ['bar', 'Bar along the bottom'],
              ['corner', 'Box in the corner'],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={`rounded-button flex min-h-11 cursor-pointer items-center gap-2 border px-3 ${
                layout === value ? 'border-brand' : 'border-line'
              }`}
            >
              <input
                type="radio"
                name="overlay-layout"
                value={value}
                checked={layout === value}
                onChange={() => setLayout(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <label htmlFor={delayId} className="flex flex-col gap-1">
          <span className="font-semibold">Delay, in seconds</span>
          <span className="text-ink-muted">
            How far behind your stream runs, so “SIX!” doesn’t show before the ball is hit. 0 if
            you’re not sure; 15–30 is usual for YouTube and Facebook.
          </span>
          <input
            id={delayId}
            type="number"
            min={0}
            max={MAX_DELAY_SECONDS}
            value={delay}
            onChange={(e) =>
              setDelay(Math.min(Math.max(Number(e.target.value) || 0, 0), MAX_DELAY_SECONDS))
            }
            className="border-line rounded-button bg-surface min-h-11 w-28 border px-3"
          />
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
        <a href={link} target="_blank" rel="noreferrer" className="text-brand font-semibold">
          Open the overlay in a new tab ›
        </a>
      </div>
    </details>
  );
}
