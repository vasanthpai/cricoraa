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

export type Theme = ReturnType<typeof palette>;

/** Letter spacing where the browser's canvas has it (all current ones); ignored elsewhere. */
export function tracking(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** The Broadcast slant: a parallelogram leaning right, as on the app's buttons and headings. */
export function slant(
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

/** Sizes for a band; the share cards and the smaller link preview use their own. */
export type BandSize = {
  pad: number;
  chipTop: number;
  chipHeight: number;
  chipText: number;
  /** From the chip's foot to the first title baseline. */
  titleGap: number;
  title: number;
  minTitle: number;
  titleLines: number;
  details: number;
  detailsGap: number;
  bottom: number;
};

/**
 * The dark band at the top of every share image (A + F): a yellow chip saying what it is, the
 * title in condensed capitals, a details line, and the faint slanted stripe. Returns its foot.
 */
export function drawBand(
  ctx: CanvasRenderingContext2D,
  p: Theme,
  width: number,
  { chip, title, details }: { chip: string; title: string; details: string | null },
  size: BandSize,
): number {
  const inner = width - size.pad * 2;
  const cased = (text: string) => (p.upper ? text.toUpperCase() : text);
  // Measured first by drawing unseen, then drawn over its own background.
  const text = () => {
    ctx.textAlign = 'left';
    ctx.fillStyle = p.panelInk;
    let y = wrapText(
      ctx,
      cased(title),
      size.pad,
      size.chipTop + size.chipHeight + size.titleGap,
      inner,
      { size: size.title, minSize: size.minTitle, weight: 800, family: p.scoreFont },
      size.titleLines,
    );
    if (details) {
      y += size.detailsGap;
      ctx.fillStyle = p.panelMuted;
      fitText(ctx, details, size.pad, y, inner, {
        size: size.details,
        weight: 600,
        family: p.font,
      });
    }
    return y;
  };
  ctx.globalAlpha = 0;
  const bottom = text() + size.bottom;
  ctx.globalAlpha = 1;
  ctx.fillStyle = p.panel;
  ctx.fillRect(0, 0, width, bottom);
  if (p.stripe > 0) {
    ctx.globalAlpha = p.stripe;
    ctx.fillStyle = p.brand;
    const w = width * 0.38;
    slant(ctx, width - w * 0.84, 0, w, bottom, w * 0.3);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.font = `700 ${size.chipText}px ${p.scoreFont}`;
  tracking(ctx, size.chipText / 10);
  const chipWidth = ctx.measureText(chip).width + size.chipText * 1.2;
  ctx.fillStyle = p.accent;
  ctx.fillRect(size.pad, size.chipTop, chipWidth, size.chipHeight);
  ctx.fillStyle = p.accentInk;
  ctx.textAlign = 'left';
  ctx.fillText(
    chip,
    size.pad + size.chipText * 0.6,
    size.chipTop + size.chipHeight / 2 + size.chipText * 0.36,
  );
  tracking(ctx, 0);

  text();
  return bottom;
}

/** The band of the portrait share cards (1080 × 1350). */
export const CARD_BAND: BandSize = {
  pad: PAD,
  chipTop: 64,
  chipHeight: 52,
  chipText: 30,
  titleGap: 92,
  title: 88,
  minTitle: 60,
  titleLines: 3,
  details: 34,
  detailsGap: 60,
  bottom: 56,
};

/** A heading under the band: a slanted brand mark, then the text. Returns the last baseline. */
export function markedHeading(
  ctx: CanvasRenderingContext2D,
  p: Theme,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  { size, minSize, colour }: { size: number; minSize: number; colour: string },
): number {
  ctx.fillStyle = p.brand;
  slant(ctx, x, y - size * 0.8, size / 4, size * 0.94, size / 10);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.textAlign = 'left';
  const indent = size * 0.56;
  return wrapText(ctx, p.upper ? text.toUpperCase() : text, x + indent, y, maxWidth - indent, {
    size,
    minSize,
    weight: 800,
    family: p.scoreFont,
  });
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

  // The chip says what the card is: a result, or a match still going on.
  const bandBottom = drawBand(
    ctx,
    p,
    CARD_WIDTH,
    {
      chip: summary.finished ? 'RESULT' : 'LIVE',
      title: summary.heading,
      details: summary.details || null,
    },
    CARD_BAND,
  );

  // The result (or "In progress") is the line people read first: never cut short.
  let y = markedHeading(ctx, p, summary.status, PAD, bandBottom + 96, inner, {
    size: 64,
    minSize: 44,
    colour: summary.finished ? p.score : p.brand,
  });
  for (const line of [summary.superOver, summary.playerOfMatch]) {
    if (!line) continue;
    ctx.fillStyle = p.inkMuted;
    y = wrapText(ctx, line, PAD + 36, y + 54, inner - 36, { size: 32, family: p.font });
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
