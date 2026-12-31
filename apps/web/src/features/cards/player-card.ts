import { fitText, palette, type Theme } from '../summary/summary-card';
import type { Badge } from './badges';
import type { BallMark } from './balls';
import type { MilestoneCard, SeasonCard, Stat } from './cards';

/**
 * Player cards as images, made on the phone like the match summary card. Story fills a phone
 * screen (WhatsApp status, Instagram stories); square suits a post. Both are drawn in the
 * Broadcast colours whatever theme the player has on, so every card looks like Cricoraa.
 */
export type CardFormat = 'story' | 'square';

export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
};

export type CardPlayer = {
  name: string;
  /** "KS": shown in the round spot until players can add a photo. */
  initials: string;
  /** "Batting all-rounder · Right-hand bat"; null when nothing is known. */
  details: string | null;
};

export type PlayerCardData =
  { type: 'milestone'; card: MilestoneCard } | { type: 'season'; card: SeasonCard };

type Colours = Theme & { panelWicket: string; panelExtra: string };

/** The Broadcast light tokens, read from an element that carries that theme. */
function cardColours(): Colours {
  const el = document.createElement('div');
  el.dataset.theme = 'broadcast';
  el.dataset.mode = 'light';
  el.hidden = true;
  document.body.append(el);
  try {
    const css = getComputedStyle(el);
    return {
      ...palette(el),
      panelWicket: css.getPropertyValue('--cr-panel-wicket').trim(),
      panelExtra: css.getPropertyValue('--cr-panel-extra').trim(),
    };
  } finally {
    el.remove();
  }
}

type Ctx = CanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** The Cricoraa mark: a ball with its seam, and the name beside it. */
function logo(
  ctx: Ctx,
  x: number,
  y: number,
  size: number,
  c: Colours,
  ball: string,
  seam: string,
  ink: string,
) {
  const r = size / 2;
  ctx.beginPath();
  ctx.arc(x + r, y + r, r, 0, Math.PI * 2);
  ctx.fillStyle = ball;
  ctx.fill();
  ctx.strokeStyle = seam;
  ctx.lineWidth = Math.max(2, size / 14);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + r + side * r * 0.36, y + r * 0.24);
    ctx.bezierCurveTo(
      x + r + side * r * 0.08,
      y + r * 0.8,
      x + r + side * r * 0.08,
      y + r * 1.2,
      x + r + side * r * 0.36,
      y + r * 1.76,
    );
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(size * 0.82)}px ${c.font}`;
  ctx.fillText('Cricoraa', x + size + size * 0.36, y + size * 0.8);
}

/** A faint ball drawn large behind the score. */
function seamBall(ctx: Ctx, cx: number, cy: number, r: number, colour: string) {
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = colour;
  ctx.lineWidth = r / 50;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([r / 20, r / 20]);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * r * 0.45, cy - r * 0.86);
    ctx.bezierCurveTo(
      cx + side * r * 0.05,
      cy - r * 0.3,
      cx + side * r * 0.05,
      cy + r * 0.3,
      cx + side * r * 0.45,
      cy + r * 0.86,
    );
    ctx.stroke();
  }
  ctx.restore();
}

/** The round spot with the player's initials (their photo, once players can add one). */
function avatar(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ring: string,
  ink: string,
  initials: string,
  font: string,
) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(4, r / 10);
  ctx.strokeStyle = ring;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = `700 ${Math.round(r * 0.8)}px ${font}`;
  ctx.textAlign = 'center';
  ctx.fillText(initials, cx, cy + r * 0.28);
  ctx.textAlign = 'left';
}

/** A rounded tag with text; returns its width. */
function pill(
  ctx: Ctx,
  x: number,
  y: number,
  text: string,
  size: number,
  font: string,
  bg: string | null,
  ink: string,
  outline?: string,
): number {
  ctx.font = `700 ${size}px ${font}`;
  const w = ctx.measureText(text).width + size * 1.1;
  const h = size * 1.75;
  if (bg) roundRect(ctx, x, y, w, h, h / 2, bg);
  if (outline) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.fillText(text, x + size * 0.55, y + h * 0.68);
  return w;
}

/** A row of figures: big values over small labels, with rules above and below. */
function statRow(
  ctx: Ctx,
  stats: Stat[],
  x: number,
  y: number,
  width: number,
  size: number,
  c: Colours,
  ink: string,
  muted: string,
  rule: string,
): number {
  const pad = size * 0.4;
  ctx.fillStyle = rule;
  ctx.fillRect(x, y, width, 2);
  const col = width / stats.length;
  stats.forEach((s, i) => {
    ctx.fillStyle = ink;
    fitText(ctx, s.value, x + i * col, y + pad + size * 0.9, col - 12, {
      size,
      weight: 700,
      family: c.scoreFont,
    });
    ctx.fillStyle = muted;
    fitText(ctx, s.label, x + i * col, y + pad + size * 0.9 + size * 0.5, col - 12, {
      size: Math.round(size * 0.4),
      weight: 500,
      family: c.font,
    });
  });
  const bottom = y + pad * 2 + size * 1.5;
  ctx.fillStyle = rule;
  ctx.fillRect(x, bottom, width, 2);
  return bottom;
}

/** Every ball as a dot, as large as fits the space left; returns nothing drawn when no balls. */
function ballDots(
  ctx: Ctx,
  title: string,
  balls: BallMark[],
  x: number,
  y: number,
  width: number,
  height: number,
  max: number,
  c: Colours,
) {
  if (balls.length === 0) return;
  const titleSize = Math.round(max * 0.55);
  ctx.fillStyle = c.panelInk;
  ctx.font = `600 ${titleSize}px ${c.font}`;
  ctx.fillText(title, x, y + titleSize);
  const top = y + titleSize * 1.7;
  const room = height - (top - y);
  let d = max;
  const fits = (size: number) => {
    const gap = Math.round(size * 0.27);
    const perRow = Math.max(1, Math.floor((width + gap) / (size + gap)));
    const rows = Math.ceil(balls.length / perRow);
    return { gap, perRow, ok: rows * (size + gap) - gap <= room };
  };
  while (d > 22 && !fits(d).ok) d -= 2;
  const { gap, perRow } = fits(d);
  balls.forEach((b, i) => {
    const cx = x + (i % perRow) * (d + gap) + d / 2;
    const cy = top + Math.floor(i / perRow) * (d + gap) + d / 2;
    const fill = {
      dot: null,
      run: c.panelInk,
      four: c.brand,
      six: c.panelBrand,
      wicket: c.panelWicket,
      extra: c.panelRow,
    }[b.kind];
    const ink = {
      dot: c.panelMuted,
      run: c.panel,
      four: c.brandInk,
      six: c.panel,
      wicket: c.panel,
      extra: c.panelExtra,
    }[b.kind];
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2 - (fill ? 0 : 2), 0, Math.PI * 2);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    } else {
      ctx.lineWidth = 3;
      ctx.strokeStyle = c.panelRow;
      ctx.stroke();
    }
    if (b.label) {
      ctx.fillStyle = ink;
      ctx.font = `700 ${Math.round(d * (b.label.length > 1 ? 0.4 : 0.5))}px ${c.scoreFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(b.label, cx, cy + d * 0.17);
      ctx.textAlign = 'left';
    }
  });
}

/** Direction A: navy like the live page, the big figure in yellow, every ball as a dot. */
export function drawMilestoneCard(
  canvas: HTMLCanvasElement,
  card: MilestoneCard,
  player: CardPlayer,
  format: CardFormat,
  c: Colours = cardColours(),
) {
  const { width: W, height: H } = CARD_SIZES[format];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const story = format === 'story';
  const pad = story ? 80 : 64;
  const inner = W - pad * 2;
  ctx.fillStyle = c.panel;
  ctx.fillRect(0, 0, W, H);
  seamBall(ctx, W - 40, story ? 620 : 380, story ? 420 : 300, c.panelBrand);

  // Header: the mark, and the tournament.
  logo(ctx, pad, pad - 4, story ? 44 : 38, c, c.panelBrand, c.panel, c.panelInk);
  if (card.tournament) {
    ctx.fillStyle = c.panelMuted;
    ctx.textAlign = 'right';
    fitText(ctx, card.tournament, W - pad, pad + (story ? 32 : 28), inner * 0.55, {
      size: story ? 30 : 26,
      family: c.font,
      weight: 500,
    });
    ctx.textAlign = 'left';
  }

  // The tags, then the big figure.
  let y = pad + (story ? 150 : 96);
  const tag = story ? 36 : 30;
  const w = pill(ctx, pad, y, card.title, tag, c.font, c.panelBrand, c.panel);
  if (card.playerOfMatch)
    pill(ctx, pad + w + 16, y, 'Player of the match', tag, c.font, null, c.panelInk, c.panelBrand);
  y += tag * 1.75;

  let size = story ? 500 : 300;
  const measure = () => {
    ctx.font = `800 ${size}px ${c.scoreFont}`;
    const main = ctx.measureText(card.score).width;
    ctx.font = `600 ${Math.round(size * 0.16)}px ${c.scoreFont}`;
    return main + ctx.measureText(`${card.notOut ? '* ' : ' '}${card.aside}`).width + size * 0.12;
  };
  while (size > 160 && measure() > inner) size -= 10;
  const base = y + size * 0.86;
  ctx.fillStyle = c.panelBrand;
  ctx.font = `800 ${size}px ${c.scoreFont}`;
  ctx.fillText(card.score, pad - size * 0.02, base);
  let x = pad + ctx.measureText(card.score).width + size * 0.03;
  if (card.notOut) {
    ctx.font = `700 ${Math.round(size * 0.22)}px ${c.scoreFont}`;
    ctx.fillText('*', x, base - size * 0.03);
    x += ctx.measureText('*').width + size * 0.03;
  }
  ctx.fillStyle = c.panelMuted;
  ctx.font = `600 ${Math.round(size * 0.16)}px ${c.scoreFont}`;
  ctx.fillText(card.aside, x, base - size * 0.04);
  y = base;

  // Who and where.
  const nameSize = story ? 92 : 68;
  ctx.fillStyle = c.panelInk;
  fitText(ctx, player.name, pad, y + 30 + nameSize * 0.85, inner, {
    size: nameSize,
    weight: 700,
    family: c.scoreFont,
  });
  y += 30 + nameSize;
  const lineSize = story ? 38 : 30;
  ctx.fillStyle = c.panelMuted;
  fitText(ctx, card.match, pad, y + 14 + lineSize, inner, { size: lineSize, family: c.font });
  y += 14 + lineSize + (story ? 50 : 32);

  y = statRow(
    ctx,
    card.stats,
    pad,
    y,
    inner,
    story ? 76 : 58,
    c,
    c.panelInk,
    c.panelMuted,
    c.panelRow,
  );

  // Footer: the round spot, the note and the result.
  const r = story ? 60 : 46;
  const footTop = H - pad - r * 2;
  ballDots(
    ctx,
    card.ballsTitle,
    card.balls,
    pad,
    y + (story ? 44 : 30),
    inner,
    footTop - y - (story ? 84 : 56),
    story ? 60 : 44,
    c,
  );
  avatar(
    ctx,
    pad + r,
    footTop + r,
    r,
    c.brand,
    c.panelBrand,
    c.brandInk,
    player.initials,
    c.scoreFont,
  );
  const tx = pad + r * 2 + 28;
  const textW = inner - r * 2 - 28 - (story ? 220 : 180);
  const noteSize = story ? 34 : 28;
  ctx.fillStyle = c.panelInk;
  fitText(ctx, card.note || card.title, tx, footTop + r - 6, textW, {
    size: noteSize,
    weight: 600,
    family: c.font,
  });
  if (card.note && card.note !== card.summary) {
    ctx.fillStyle = c.panelMuted;
    fitText(ctx, card.summary, tx, footTop + r + noteSize + 2, textW, {
      size: Math.round(noteSize * 0.88),
      family: c.font,
    });
  }
  ctx.fillStyle = c.panelMuted;
  ctx.textAlign = 'right';
  ctx.font = `500 ${story ? 28 : 24}px ${c.font}`;
  ctx.fillText('Scored live', W - pad, footTop + r - 6);
  ctx.fillText('on Cricoraa', W - pad, footTop + r + (story ? 32 : 28));
  ctx.textAlign = 'left';
}

/** A badge's colours on a light card: yellow batting, blue bowling, navy for the rest. */
function badgeColours(b: Badge, c: Colours) {
  if (b.group === 'batting') return { fill: c.accent, ink: c.accentInk };
  if (b.group === 'bowling') return { fill: c.brand, ink: c.brandInk };
  return { fill: c.panel, ink: c.panelBrand };
}

/** The badge's hexagon with its mark. */
export function hexagon(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ink: string,
  glyph: string,
  font: string,
) {
  ctx.beginPath();
  // Point up, like the badges on the page.
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `800 ${Math.round(r * (glyph.length > 2 ? 0.62 : 0.8))}px ${font}`;
  ctx.textAlign = 'center';
  ctx.fillText(glyph, cx, cy + r * 0.28);
  ctx.textAlign = 'left';
}

/** Direction C: a collectible card with the season's figures, form and badges. */
export function drawSeasonCard(
  canvas: HTMLCanvasElement,
  card: SeasonCard,
  player: CardPlayer,
  format: CardFormat,
  c: Colours = cardColours(),
) {
  const { width: W, height: H } = CARD_SIZES[format];
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const story = format === 'story';
  const s = story ? 1 : 0.78;
  const margin = story ? 56 : 40;
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  // The card itself, with a blue edge.
  const x0 = margin;
  const y0 = margin;
  const cw = W - margin * 2;
  const ch = H - margin * 2;
  const radius = 44 * s;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0, y0, cw, ch, radius);
  ctx.clip();
  ctx.fillStyle = c.surface;
  ctx.fillRect(x0, y0, cw, ch);

  // Top band: season, tournament, the round spot and the name.
  const pad = 48 * s;
  const bandH = story ? 460 : 330;
  ctx.fillStyle = c.brand;
  ctx.fillRect(x0, y0, cw, bandH);
  seamBall(ctx, x0 + cw - 40, y0 + 40, 300 * s, c.brandInk);
  ctx.fillStyle = c.brandInk;
  ctx.font = `700 ${Math.round(32 * s)}px ${c.font}`;
  ctx.fillText(card.title, x0 + pad, y0 + pad + 30 * s);
  const tagText = card.tournament ?? 'All matches';
  ctx.font = `700 ${Math.round(28 * s)}px ${c.font}`;
  const tagW = Math.min(ctx.measureText(tagText).width + 30 * s, cw * 0.55);
  roundRect(ctx, x0 + cw - pad - tagW, y0 + pad, tagW, 48 * s, 24 * s, c.accent);
  ctx.fillStyle = c.accentInk;
  fitText(ctx, tagText, x0 + cw - pad - tagW + 15 * s, y0 + pad + 34 * s, tagW - 30 * s, {
    size: Math.round(28 * s),
    weight: 700,
    family: c.font,
  });

  const r = 128 * s;
  const cy = y0 + pad + 60 * s + r + 20 * s;
  avatar(ctx, x0 + pad + r, cy, r, c.panel, c.accent, c.panelInk, player.initials, c.scoreFont);
  const tx = x0 + pad + r * 2 + 36 * s;
  const tw = cw - (tx - x0) - pad;
  ctx.fillStyle = c.brandInk;
  fitText(ctx, player.name, tx, cy - 10 * s, tw, {
    size: Math.round(96 * s),
    weight: 800,
    family: c.scoreFont,
  });
  ctx.globalAlpha = 0.88;
  fitText(ctx, card.team, tx, cy + 42 * s, tw, {
    size: Math.round(34 * s),
    weight: 600,
    family: c.font,
  });
  if (player.details)
    fitText(ctx, player.details, tx, cy + 84 * s, tw, { size: Math.round(28 * s), family: c.font });
  ctx.globalAlpha = 1;

  // Figures: three across, two down.
  let y = y0 + bandH + 18 * s;
  const col = (cw - pad * 2) / 3;
  const cell = 150 * s;
  card.stats.forEach((st, i) => {
    const cx = x0 + pad + (i % 3) * col;
    const top = y + Math.floor(i / 3) * cell;
    ctx.fillStyle = i === 1 || i === 4 ? c.brand : c.ink;
    fitText(ctx, st.value, cx, top + 88 * s, col - 16, {
      size: Math.round(88 * s),
      weight: 800,
      family: c.scoreFont,
    });
    ctx.fillStyle = c.inkMuted;
    fitText(ctx, st.label, cx, top + 126 * s, col - 16, {
      size: Math.round(30 * s),
      family: c.font,
    });
  });
  ctx.fillStyle = c.line;
  ctx.fillRect(x0 + pad, y + cell - 4 * s, cw - pad * 2, 2);
  y += cell * 2 + 8 * s;

  // Form: the last five innings.
  if (card.form.length > 0) {
    ctx.fillStyle = c.ink;
    ctx.fillRect(x0 + pad, y, cw - pad * 2, 4);
    ctx.font = `700 ${Math.round(34 * s)}px ${c.font}`;
    ctx.fillText('Last five innings', x0 + pad, y + 54 * s);
    ctx.fillStyle = c.inkMuted;
    ctx.textAlign = 'right';
    ctx.font = `500 ${Math.round(28 * s)}px ${c.font}`;
    ctx.fillText('oldest to latest', x0 + cw - pad, y + 54 * s);
    ctx.textAlign = 'left';
    const chartTop = y + 80 * s;
    const chartH = story ? 260 : 104;
    const gap = 28 * s;
    const bw = (cw - pad * 2 - gap * 4) / 5;
    card.form.forEach((f, i) => {
      const bx = x0 + pad + i * (bw + gap);
      const bh = Math.max(10, f.height * (chartH - 50 * s));
      roundRect(ctx, bx, chartTop + chartH - bh, bw, bh, 10 * s, f.fifty ? c.accent : c.brand);
      ctx.fillStyle = c.ink;
      ctx.textAlign = 'center';
      ctx.font = `700 ${Math.round(36 * s)}px ${c.scoreFont}`;
      ctx.fillText(f.label, bx + bw / 2, chartTop + chartH - bh - 12 * s);
      ctx.textAlign = 'left';
    });
    y = chartTop + chartH + (story ? 36 : 22) * s;
  }

  // Badges earned that season.
  const footH = 96 * s;
  const footTop = y0 + ch - footH;
  if (card.badges.length > 0 && y + 120 * s < footTop) {
    ctx.fillStyle = c.ink;
    ctx.font = `700 ${Math.round(34 * s)}px ${c.font}`;
    ctx.fillText('Badges this season', x0 + pad, y + 34 * s);
    let bx = x0 + pad;
    let by = y + 64 * s;
    const hr = 30 * s;
    for (const b of card.badges) {
      ctx.font = `600 ${Math.round(30 * s)}px ${c.font}`;
      const w = hr * 2 + 16 * s + ctx.measureText(b.name).width + 24 * s;
      if (bx + w > x0 + cw - pad) {
        bx = x0 + pad;
        by += hr * 2 + 18 * s;
      }
      if (by + hr * 2 > footTop - 16 * s) break;
      const { fill, ink } = badgeColours(b, c);
      hexagon(ctx, bx + hr, by + hr, hr, fill, ink, b.glyph, c.scoreFont);
      ctx.fillStyle = c.ink;
      ctx.font = `600 ${Math.round(30 * s)}px ${c.font}`;
      ctx.fillText(b.name, bx + hr * 2 + 14 * s, by + hr + 10 * s);
      bx += w;
    }
  }

  // Footer.
  ctx.fillStyle = c.panel;
  ctx.fillRect(x0, footTop, cw, footH);
  logo(ctx, x0 + pad, footTop + (footH - 36 * s) / 2, 36 * s, c, c.panelBrand, c.panel, c.panelInk);
  ctx.fillStyle = c.panelMuted;
  ctx.textAlign = 'right';
  ctx.font = `500 ${Math.round(28 * s)}px ${c.font}`;
  ctx.fillText('Figures from every ball scored', x0 + cw - pad, footTop + footH / 2 + 10 * s);
  ctx.textAlign = 'left';
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(x0, y0, cw, ch, radius);
  ctx.lineWidth = 6;
  ctx.strokeStyle = c.brand;
  ctx.stroke();
}

/** The card as a PNG, once the Broadcast fonts have loaded (else the canvas falls back). */
export async function playerCardPng(
  data: PlayerCardData,
  player: CardPlayer,
  format: CardFormat,
): Promise<Blob> {
  const c = cardColours();
  await Promise.all(
    [
      `800 100px ${c.scoreFont}`,
      `700 100px ${c.scoreFont}`,
      `600 40px ${c.font}`,
      `700 40px ${c.font}`,
      `500 40px ${c.font}`,
    ].map((f) => document.fonts.load(f).catch(() => [])),
  );
  const canvas = document.createElement('canvas');
  if (data.type === 'milestone') drawMilestoneCard(canvas, data.card, player, format, c);
  else drawSeasonCard(canvas, data.card, player, format, c);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png'),
  );
}
