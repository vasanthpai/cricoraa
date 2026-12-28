import { DEFAULT_THEME, themeMode } from '@cricoraa/themes';
import { drawBand, fitText, markedHeading, palette, tracking, type BandSize } from './summary-card';
import type { MatchSummary } from './summary';

/** The shape link previews show best (WhatsApp, Facebook, X). */
export const PREVIEW_WIDTH = 1200;
export const PREVIEW_HEIGHT = 630;
/** WhatsApp drops preview images that are too big; reports put the line near 300 KB. */
export const PREVIEW_MAX_BYTES = 250_000;
const PAD = 56;

/** The preview's band: one line of teams, at a size that reads in a chat bubble. */
const PREVIEW_BAND: BandSize = {
  pad: PAD,
  chipTop: 40,
  chipHeight: 42,
  chipText: 26,
  titleGap: 70,
  title: 64,
  minTitle: 44,
  titleLines: 1,
  details: 28,
  detailsGap: 44,
  bottom: 34,
};

/**
 * The result at a glance for a link preview, in the app's look (A + F): the band, the result,
 * then a score panel per team. Always in the default theme, so the preview doesn't depend on the
 * scorer's phone (sunlight mode, say).
 */
export function drawPreviewCard(canvas: HTMLCanvasElement, summary: MatchSummary): void {
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const themed = document.createElement('div');
  themed.setAttribute('data-theme', DEFAULT_THEME);
  themed.setAttribute('data-mode', themeMode(DEFAULT_THEME));
  document.body.append(themed);
  const p = palette(themed);
  themed.remove();
  const inner = PREVIEW_WIDTH - PAD * 2;
  const cased = (text: string) => (p.upper ? text.toUpperCase() : text);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  const bandBottom = drawBand(
    ctx,
    p,
    PREVIEW_WIDTH,
    {
      chip: summary.finished ? 'RESULT' : 'LIVE',
      title: summary.heading,
      details: summary.details || null,
    },
    PREVIEW_BAND,
  );

  // The result is what people look for; it may take two lines.
  const statusBottom = markedHeading(ctx, p, summary.status, PAD, bandBottom + 62, inner, {
    size: 46,
    minSize: 34,
    colour: summary.finished ? p.score : p.brand,
  });

  const footer = 52;
  const gap = 14;
  const top = statusBottom + 26;
  const rowHeight = Math.min(92, (PREVIEW_HEIGHT - footer - top - gap) / 2);
  summary.sides.forEach((side, i) => {
    const rowTop = top + i * (rowHeight + gap);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, rowTop, inner, rowHeight, p.radius);
    ctx.clip();
    ctx.fillStyle = p.panel;
    ctx.fillRect(PAD, rowTop, inner, rowHeight);
    ctx.fillStyle = p.panelBrand;
    ctx.fillRect(PAD, rowTop, 10, rowHeight);
    ctx.restore();

    const baseline = rowTop + rowHeight / 2 + 18;
    const score = side.overs === null ? side.score : `${side.score} (${side.overs} ov)`;
    ctx.font = `800 54px ${p.scoreFont}`;
    const scoreWidth = Math.min(ctx.measureText(score).width, inner * 0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = side.overs === null ? p.panelMuted : p.panelScore;
    fitText(ctx, score, PAD + inner - 32, baseline, scoreWidth, {
      size: 54,
      weight: 800,
      family: p.scoreFont,
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = p.panelInk;
    fitText(ctx, cased(side.team), PAD + 40, baseline, inner - scoreWidth - 100, {
      size: 46,
      weight: 700,
      family: p.scoreFont,
    });
  });

  ctx.fillStyle = p.inkMuted;
  ctx.textAlign = 'right';
  ctx.font = `700 26px ${p.scoreFont}`;
  tracking(ctx, 2);
  ctx.fillText(cased('Scored on Cricoraa'), PAD + inner, PREVIEW_HEIGHT - 20);
  tracking(ctx, 0);
}

/** As a JPEG small enough for WhatsApp: lower quality until it fits. */
export async function previewCardJpeg(summary: MatchSummary): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  drawPreviewCard(canvas, summary);
  for (const quality of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, 'image/jpeg', quality),
    );
    if (!blob) break;
    if (blob.size <= PREVIEW_MAX_BYTES) return blob;
  }
  throw new Error('The preview card is too big');
}
