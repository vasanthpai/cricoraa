import { DEFAULT_THEME, THEME_INFO } from '@cricoraa/themes';
import { fitText, palette, wrapText } from './summary-card';
import type { MatchSummary } from './summary';

/** The shape link previews show best (WhatsApp, Facebook, X). */
export const PREVIEW_WIDTH = 1200;
export const PREVIEW_HEIGHT = 630;
/** WhatsApp drops preview images that are too big; reports put the line near 300 KB. */
export const PREVIEW_MAX_BYTES = 250_000;
const PAD = 56;

/**
 * The result at a glance for a link preview: the result, then each team's score. Always in the
 * default theme, so the preview doesn't depend on the scorer's phone (sunlight mode, say).
 */
export function drawPreviewCard(canvas: HTMLCanvasElement, summary: MatchSummary): void {
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const themed = document.createElement('div');
  themed.setAttribute('data-theme', DEFAULT_THEME);
  themed.setAttribute('data-mode', THEME_INFO[DEFAULT_THEME].mode);
  document.body.append(themed);
  const p = palette(themed);
  themed.remove();
  const inner = PREVIEW_WIDTH - PAD * 2;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  ctx.fillStyle = p.brand;
  ctx.fillRect(0, 0, PREVIEW_WIDTH, 14);

  // The result is what people look for; it may take two lines. The result and the scores sit
  // together in the middle: measured first by drawing unseen, then drawn.
  const rowHeight = 132;
  const status = (top: number) =>
    wrapText(ctx, summary.status, PAD, top, inner, { size: 60, weight: 800, family: p.font });
  ctx.globalAlpha = 0;
  const statusDepth = status(0);
  ctx.globalAlpha = 1;
  const blockHeight = 60 + statusDepth + 40 + rowHeight * 2 - 20;
  const statusTop = 14 + (PREVIEW_HEIGHT - 14 - 72 - blockHeight) / 2 + 60;
  ctx.fillStyle = summary.finished ? p.score : p.brand;
  const top = status(statusTop) + 40;

  summary.sides.forEach((side, i) => {
    const rowTop = top + i * rowHeight;
    ctx.beginPath();
    ctx.roundRect(PAD, rowTop, inner, rowHeight - 20, 24);
    ctx.fillStyle = p.surface;
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 3;
    ctx.stroke();

    const baseline = rowTop + 76;
    const score = side.overs === null ? side.score : `${side.score} (${side.overs} ov)`;
    ctx.font = `800 58px ${p.scoreFont}`;
    const scoreWidth = Math.min(ctx.measureText(score).width, inner * 0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = side.overs === null ? p.inkMuted : p.score;
    fitText(ctx, score, PAD + inner - 36, baseline, scoreWidth, {
      size: 58,
      weight: 800,
      family: p.scoreFont,
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = p.ink;
    fitText(ctx, side.team, PAD + 36, baseline, inner - scoreWidth - 108, {
      size: 50,
      weight: 700,
      family: p.font,
    });
  });

  ctx.fillStyle = p.inkMuted;
  ctx.font = `500 28px ${p.font}`;
  fitText(ctx, summary.details, PAD, PREVIEW_HEIGHT - 30, inner - 300, {
    size: 28,
    family: p.font,
  });
  ctx.textAlign = 'right';
  ctx.font = `600 28px ${p.font}`;
  ctx.fillText('Scored on Cricoraa', PAD + inner, PREVIEW_HEIGHT - 30);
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
