import type { MatchSummary, Performer, SideSummary } from './summary';

/** A portrait card: fills a phone screen in WhatsApp and fits Instagram's 4:5 posts. */
export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const PAD = 64;

type Palette = Record<
  | 'bg'
  | 'surface'
  | 'line'
  | 'ink'
  | 'inkMuted'
  | 'brand'
  | 'brandInk'
  | 'score'
  | 'accent'
  | 'accentInk'
  | 'panel'
  | 'panelInk'
  | 'panelMuted'
  | 'panelScore'
  | 'panelBrand'
  | 'panelRow',
  string
>;

/**
 * The card uses the theme the viewer has on, read from the design tokens; or the one of `from`,
 * an element with its own `data-theme`.
 */
export function palette(from: Element = document.documentElement): Palette & {
  font: string;
  scoreFont: string;
  /** Corner radius on the card, in its pixels: small in Broadcast, round in the older looks. */
  radius: number;
  /** The faint slanted stripe on dark bands (0 = none). */
  stripe: number;
  /** Headings and labels in capitals, as the theme writes them. */
  upper: boolean;
} {
  const css = getComputedStyle(from);
  const token = (name: string) => css.getPropertyValue(`--cr-${name}`).trim();
  const rem = Number.parseFloat(token('radius-card'));
  return {
    bg: token('bg'),
    surface: token('surface'),
    line: token('line'),
    ink: token('ink'),
    inkMuted: token('ink-muted'),
    brand: token('brand'),
    brandInk: token('brand-ink'),
    score: token('score'),
    accent: token('accent') || token('brand'),
    accentInk: token('accent-ink') || token('brand-ink'),
    panel: token('panel') || token('hero'),
    panelInk: token('panel-ink') || token('hero-ink'),
    panelMuted: token('panel-muted') || token('hero-muted'),
    panelScore: token('panel-score') || token('hero-score'),
    panelBrand: token('panel-brand') || token('accent'),
    panelRow: token('panel-row') || token('panel'),
    font: token('font-sans') || 'sans-serif',
    scoreFont: token('font-score') || token('font-sans') || 'sans-serif',
    // A 1080-pixel card is about twice a phone screen's width.
    radius: Number.isFinite(rem) ? Math.min(28, Math.round(rem * 16 * 2)) : 28,
    stripe: Number.parseFloat(token('panel-stripe')) || 0,
    upper: token('heading-case') === 'uppercase',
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

type Theme = ReturnType<typeof palette>;

/** Letter spacing where the browser's canvas has it (all current ones); ignored elsewhere. */
function tracking(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** The Broadcast slant: a parallelogram leaning right, as on the app's buttons and headings. */
function slant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cut: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

/**
 * Draws the summary onto a canvas of CARD_WIDTH × CARD_HEIGHT, in the look of the app (A + F in
 * Broadcast): a dark band with a slanted stripe and a yellow chip, the result under a slanted
 * mark, and a score panel for each side.
 */
export function drawSummaryCard(canvas: HTMLCanvasElement, summary: MatchSummary): void {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const p = palette();
  const cased = (text: string) => (p.upper ? text.toUpperCase() : text);
  const inner = CARD_WIDTH - PAD * 2;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // The band: chip, the teams (up to three lines), then ground and date. Measured first by
  // drawing unseen, then drawn over its own background.
  const chipTop = 64;
  const chipHeight = 52;
  const band = () => {
    ctx.fillStyle = p.panelInk;
    let y = wrapText(
      ctx,
      cased(summary.heading),
      PAD,
      chipTop + chipHeight + 92,
      inner,
      { size: 88, minSize: 60, weight: 800, family: p.scoreFont },
      3,
    );
    if (summary.details) {
      y += 60;
      ctx.fillStyle = p.panelMuted;
      fitText(ctx, summary.details, PAD, y, inner, { size: 34, weight: 600, family: p.font });
    }
    return y;
  };
  ctx.globalAlpha = 0;
  const bandBottom = band() + 56;
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.panel;
  ctx.fillRect(0, 0, CARD_WIDTH, bandBottom);
  if (p.stripe > 0) {
    ctx.globalAlpha = p.stripe;
    ctx.fillStyle = p.brand;
    const w = CARD_WIDTH * 0.38;
    slant(ctx, CARD_WIDTH - w * 0.84, 0, w, bandBottom, w * 0.3);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // The chip says what the card is: a result, or a match still going on.
  const chip = summary.finished ? 'RESULT' : 'LIVE';
  ctx.font = `700 30px ${p.scoreFont}`;
  tracking(ctx, 3);
  const chipWidth = ctx.measureText(chip).width + 36;
  ctx.fillStyle = p.accent;
  ctx.fillRect(PAD, chipTop, chipWidth, chipHeight);
  ctx.fillStyle = p.accentInk;
  ctx.fillText(chip, PAD + 18, chipTop + 37);
  tracking(ctx, 0);

  band();

  // The result (or "In progress") is the line people read first: never cut short.
  const statusTop = bandBottom + 96;
  ctx.fillStyle = p.brand;
  slant(ctx, PAD, statusTop - 52, 16, 60, 6);
  ctx.fill();
  ctx.fillStyle = summary.finished ? p.score : p.brand;
  let y = wrapText(ctx, cased(summary.status), PAD + 36, statusTop, inner - 36, {
    size: 64,
    minSize: 44,
    weight: 800,
    family: p.scoreFont,
  });
  if (summary.superOver) {
    ctx.fillStyle = p.inkMuted;
    y = wrapText(ctx, summary.superOver, PAD + 36, y + 54, inner - 36, {
      size: 32,
      family: p.font,
    });
  }
  y += 44;

  const footer = 110;
  const gap = 24;
  const panelHeight = (CARD_HEIGHT - footer - y - gap) / 2;
  for (const side of summary.sides) {
    drawSide(ctx, p, side, y, panelHeight, cased);
    y += panelHeight + gap;
  }

  // The watermark: small, at the foot, never over the numbers.
  ctx.fillStyle = p.inkMuted;
  ctx.textAlign = 'center';
  ctx.font = `700 32px ${p.scoreFont}`;
  tracking(ctx, 2);
  ctx.fillText(cased('Scored on Cricoraa'), CARD_WIDTH / 2, CARD_HEIGHT - 50);
  tracking(ctx, 0);
}

function drawSide(
  ctx: CanvasRenderingContext2D,
  p: Theme,
  side: SideSummary,
  top: number,
  height: number,
  cased: (text: string) => string,
): void {
  const inner = CARD_WIDTH - PAD * 2;
  const head = 146;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(PAD, top, inner, height, p.radius);
  ctx.clip();
  ctx.fillStyle = p.panel;
  ctx.fillRect(PAD, top, inner, height);
  ctx.fillStyle = p.panelRow;
  ctx.fillRect(PAD, top + head, inner, height - head);
  // The score bug's coloured edge.
  ctx.fillStyle = p.panelBrand;
  ctx.fillRect(PAD, top, 12, height);
  ctx.restore();

  const x = PAD + 48;
  const width = inner - 88;
  ctx.font = `800 80px ${p.scoreFont}`;
  const scoreWidth = Math.min(ctx.measureText(side.score).width, width * 0.5);

  ctx.textAlign = 'left';
  ctx.fillStyle = p.panelInk;
  fitText(ctx, cased(side.team), x, top + 92, width - scoreWidth - 30, {
    size: 54,
    weight: 700,
    family: p.scoreFont,
  });
  ctx.textAlign = 'right';
  ctx.fillStyle = p.panelScore;
  fitText(ctx, side.score, x + width, top + 92, scoreWidth, {
    size: 80,
    weight: 800,
    family: p.scoreFont,
  });
  if (side.overs !== null) {
    ctx.fillStyle = p.panelMuted;
    ctx.font = `600 32px ${p.scoreFont}`;
    ctx.fillText(cased(`${side.overs} overs`), x + width, top + 132);
  }

  ctx.textAlign = 'left';
  const columnWidth = width / 2 - 30;
  // Rows sit closer when the panel is short; one that would still not fit is left off, never
  // drawn over another (long team names and a super over leave little room).
  const firstRow = top + head + 104;
  const room = top + height - 30 - firstRow;
  const fits = Math.max(1, Math.floor(room / 46) + 1);
  const rows = Math.min(Math.max(side.batters.length, side.bowlers.length, 1), fits);
  const spacing = rows === 1 ? 0 : Math.min(54, room / (rows - 1));
  const column = (title: string, people: Performer[], left: number) => {
    ctx.fillStyle = p.panelBrand;
    ctx.font = `700 30px ${p.scoreFont}`;
    tracking(ctx, 3);
    ctx.fillText(title.toUpperCase(), left, top + head + 54);
    tracking(ctx, 0);
    people.slice(0, rows).forEach((person, i) => {
      const lineY = firstRow + i * spacing;
      // The figures are always shown in full; only a long name is shortened.
      ctx.font = `700 38px ${p.scoreFont}`;
      const figures = ` ${person.figures}`;
      const figuresWidth = ctx.measureText(figures).width;
      ctx.font = `500 36px ${p.font}`;
      const name = ellipsize(ctx, person.name, columnWidth - figuresWidth);
      ctx.fillStyle = p.panelInk;
      ctx.fillText(name, left, lineY);
      const nameWidth = ctx.measureText(name).width;
      ctx.font = `700 38px ${p.scoreFont}`;
      ctx.fillStyle = p.panelScore;
      ctx.fillText(figures, left + nameWidth, lineY);
    });
    if (people.length === 0) {
      ctx.fillStyle = p.panelMuted;
      ctx.font = `500 36px ${p.font}`;
      ctx.fillText('—', left, firstRow);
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
