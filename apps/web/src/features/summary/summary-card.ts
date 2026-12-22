import type { MatchSummary, Performer, SideSummary } from './summary';

/** A portrait card: fills a phone screen in WhatsApp and fits Instagram's 4:5 posts. */
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PAD = 64;

type Palette = Record<
  'bg' | 'surface' | 'line' | 'ink' | 'inkMuted' | 'brand' | 'brandInk' | 'score',
  string
>;

/**
 * The card uses the theme the viewer has on, read from the design tokens; or the one of `from`,
 * an element with its own `data-theme`.
 */
export function palette(
  from: Element = document.documentElement,
): Palette & { font: string; scoreFont: string } {
  const css = getComputedStyle(from);
  const token = (name: string) => css.getPropertyValue(`--cr-${name}`).trim();
  return {
    bg: token('bg'),
    surface: token('surface'),
    line: token('line'),
    ink: token('ink'),
    inkMuted: token('ink-muted'),
    brand: token('brand'),
    brandInk: token('brand-ink'),
    score: token('score'),
    font: token('font-sans') || 'sans-serif',
    scoreFont: token('font-score') || token('font-sans') || 'sans-serif',
  };
}

type FitOptions = { size: number; minSize?: number; weight?: number; family: string };

/** Shortens text with "…" until it fits the width in the current font. */
function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  let shown = text;
  while (shown.length > 1 && ctx.measureText(shown).width > maxWidth) {
    shown = `${shown.slice(0, -2).trimEnd()}…`;
  }
  return shown;
}

/**
 * Writes text no wider than maxWidth: long team names shrink down to minSize, then end in "…".
 */
export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  { size, minSize = Math.round(size * 0.6), weight = 400, family }: FitOptions,
): void {
  let fontSize = size;
  const setFont = () => (ctx.font = `${weight} ${fontSize}px ${family}`);
  setFont();
  while (ctx.measureText(text).width > maxWidth && fontSize > minSize) {
    fontSize -= 2;
    setFont();
  }
  ctx.fillText(ellipsize(ctx, text, maxWidth), x, y);
}

/**
 * Writes text over up to maxLines lines (shrinking first, wrapping at spaces, "…" only as a
 * last resort) and returns the y below the last line. For headings and the result, which
 * must be read in full.
 */
export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  { size, minSize = Math.round(size * 0.75), weight = 400, family }: FitOptions,
  maxLines = 2,
): number {
  let fontSize = size;
  const setFont = () => (ctx.font = `${weight} ${fontSize}px ${family}`);
  setFont();
  while (ctx.measureText(text).width > maxWidth && fontSize > minSize) {
    fontSize -= 2;
    setFont();
  }
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  lines.push(line);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines)
    shown[maxLines - 1] = `${shown[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`;
  const lineHeight = Math.round(fontSize * 1.2);
  shown.forEach((text, i) => ctx.fillText(ellipsize(ctx, text, maxWidth), x, y + i * lineHeight));
  return y + (shown.length - 1) * lineHeight;
}

/** Shortens text with "…" until it fits (exported for the preview card). */
export const fitWidth = ellipsize;

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 28);
}

/** Draws the summary onto a canvas of CARD_WIDTH × CARD_HEIGHT. */
export function drawSummaryCard(canvas: HTMLCanvasElement, summary: MatchSummary): void {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const p = palette();
  const inner = CARD_WIDTH - PAD * 2;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Header band: the teams (two lines if the names are long), then ground and date. It is
  // measured first by drawing off-band, then drawn over its own background.
  const header = () => {
    let y = wrapText(
      ctx,
      summary.heading,
      PAD,
      110,
      inner,
      { size: 64, weight: 800, family: p.font },
      3,
    );
    if (summary.details) {
      y += 58;
      fitText(ctx, summary.details, PAD, y, inner, { size: 34, family: p.font });
    }
    return y;
  };
  ctx.fillStyle = p.brand;
  const headerBottom = header() + 52;
  ctx.fillRect(0, 0, CARD_WIDTH, headerBottom);
  ctx.fillStyle = p.brandInk;
  header();

  // The result (or "In progress") is the line people read first: never cut short.
  ctx.fillStyle = summary.finished ? p.score : p.brand;
  let y = wrapText(ctx, summary.status, PAD, headerBottom + 90, inner, {
    size: 56,
    weight: 800,
    family: p.font,
  });
  if (summary.superOver) {
    ctx.fillStyle = p.inkMuted;
    y = wrapText(ctx, summary.superOver, PAD, y + 56, inner, { size: 32, family: p.font });
  }
  y += 40;

  const footer = 120;
  const panelHeight = (CARD_HEIGHT - footer - y) / 2;
  for (const side of summary.sides) {
    drawSide(ctx, p, side, y, panelHeight - 24);
    y += panelHeight;
  }

  // The watermark: small, at the foot, never over the numbers.
  ctx.fillStyle = p.inkMuted;
  ctx.textAlign = 'center';
  ctx.font = `500 30px ${p.font}`;
  ctx.fillText('Scored on Cricoraa', CARD_WIDTH / 2, CARD_HEIGHT - 60);
}

function drawSide(
  ctx: CanvasRenderingContext2D,
  p: ReturnType<typeof palette>,
  side: SideSummary,
  top: number,
  height: number,
): void {
  const inner = CARD_WIDTH - PAD * 2;
  roundRect(ctx, PAD, top, inner, height);
  ctx.fillStyle = p.surface;
  ctx.fill();
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 3;
  ctx.stroke();

  const x = PAD + 40;
  const width = inner - 80;
  const scoreText = side.overs === null ? side.score : `${side.score} (${side.overs} ov)`;
  ctx.font = `800 56px ${p.scoreFont}`;
  const scoreWidth = Math.min(ctx.measureText(scoreText).width, width * 0.55);

  ctx.textAlign = 'left';
  ctx.fillStyle = p.ink;
  fitText(ctx, side.team, x, top + 80, width - scoreWidth - 30, {
    size: 48,
    weight: 700,
    family: p.font,
  });
  ctx.textAlign = 'right';
  ctx.fillStyle = p.score;
  fitText(ctx, scoreText, x + width, top + 80, scoreWidth, {
    size: 56,
    weight: 800,
    family: p.scoreFont,
  });

  ctx.textAlign = 'left';
  const columnWidth = width / 2 - 30;
  const column = (title: string, people: Performer[], left: number) => {
    ctx.fillStyle = p.inkMuted;
    ctx.font = `600 28px ${p.font}`;
    ctx.fillText(title.toUpperCase(), left, top + 150);
    ctx.fillStyle = p.ink;
    people.forEach((person, i) => {
      const lineY = top + 205 + i * 54;
      // The figures are always shown in full; only a long name is shortened.
      ctx.font = `400 36px ${p.font}`;
      const figures = ` ${person.figures}`;
      const figuresWidth = ctx.measureText(figures).width;
      const name = ellipsize(ctx, person.name, columnWidth - figuresWidth);
      ctx.fillText(name, left, lineY);
      ctx.fillText(figures, left + ctx.measureText(name).width, lineY);
    });
    if (people.length === 0) {
      ctx.fillStyle = p.inkMuted;
      ctx.font = `400 36px ${p.font}`;
      ctx.fillText('—', left, top + 205);
    }
  };
  column('Batting', side.batters, x);
  column('Bowling', side.bowlers, x + width / 2 + 10);
}

/** The card as a PNG, after the app's fonts have loaded (else the canvas falls back). */
export async function summaryCardPng(summary: MatchSummary): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  drawSummaryCard(canvas, summary);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png'),
  );
}
