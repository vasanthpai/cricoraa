import { useEffect, useState } from 'react';
import { track } from '../lib/telemetry';

/**
 * A card image made on this phone (works offline), shown, then shared as a file to WhatsApp and
 * the like, or downloaded where sharing files isn't supported.
 */
export function ImageShareSheet({
  title,
  alt,
  fileName,
  shareText,
  what,
  makePng,
  onClose,
}: {
  title: string;
  alt: string;
  fileName: string;
  shareText: string;
  what: 'summaryCard' | 'tournamentCard';
  makePng: () => Promise<Blob>;
  onClose: () => void;
}) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    makePng()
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
  }, [makePng]);

  const file = image && new File([image.blob], fileName, { type: 'image/png' });
  const canShareFile = !!file && !!navigator.canShare?.({ files: [file] });

  const share = async () => {
    if (!file) return;
    track('share_clicked', { what });
    try {
      await navigator.share({ files: [file], text: shareText });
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
        aria-label={title}
        className="bg-bg rounded-card flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto p-4"
      >
        <h2 className="font-semibold">{title}</h2>
        {image ? (
          <img src={image.url} alt={alt} className="border-line rounded-card w-full border" />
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
              onClick={() => track('share_clicked', { what })}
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
