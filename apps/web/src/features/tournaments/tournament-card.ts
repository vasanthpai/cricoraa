import {
  CARD_BAND,
  CARD_HEIGHT,
  CARD_WIDTH,
  drawBand,
  fitText,
  palette,
  tracking,
} from '../summary/summary-card';

/** What the tournament card shows (built by `cardData`). */
export type TournamentCardData = {
  name: string;
  /** Dates and ground, when known. */
  details: string | null;
  champion: string | null;
  /** Confirmed awards, most important first. */
  awards: { title: string; winner: string }[];
  /** Most runs and most wickets, after the awards while there is room. */
  leaders: { title: string; winner: string }[];
};

const PAD = 64;

/**
 * Draws the card onto a canvas of CARD_WIDTH × CARD_HEIGHT, in the viewer's theme and the app's
 * look (A + F): the band, the champions in a score panel, then the awards and leaders as stat
 * rows with a brand edge.
 */
export function drawTournamentCard(canvas: HTMLCanvasElement, card: TournamentCardData): void {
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

  let y =
    drawBand(
      ctx,
      p,
      CARD_WIDTH,
      { chip: 'TOURNAMENT', title: card.name, details: card.details },
      CARD_BAND,
    ) + 48;

  if (card.champion) {
    // The champions in a score panel: the yellow edge and label, the name large.
    ctx.font = `800 80px ${p.scoreFont}`;
    const height = 200;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, y, inner, height, p.radius);
    ctx.clip();
    ctx.fillStyle = p.panel;
    ctx.fillRect(PAD, y, inner, height);
    ctx.fillStyle = p.panelBrand;
    ctx.fillRect(PAD, y, 12, height);
    ctx.restore();
    ctx.fillStyle = p.panelBrand;
    ctx.font = `700 30px ${p.scoreFont}`;
    tracking(ctx, 3);
    ctx.fillText('CHAMPIONS', PAD + 48, y + 62);
    tracking(ctx, 0);
    ctx.fillStyle = p.panelScore;
    fitText(ctx, cased(card.champion), PAD + 48, y + 154, inner - 96, {
      size: 80,
      minSize: 48,
      weight: 800,
      family: p.scoreFont,
    });
    y += height + 40;
  }

  const rows = [...card.awards, ...card.leaders].slice(0, 5);
  const footer = 110;
  const rowHeight = 108;
  const gap = 14;
  rows.forEach((row) => {
    if (y + rowHeight > CARD_HEIGHT - footer) return;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, y, inner, rowHeight, p.radius);
    ctx.clip();
    ctx.fillStyle = p.surface;
    ctx.fillRect(PAD, y, inner, rowHeight);
    ctx.fillStyle = p.brand;
    ctx.fillRect(PAD, y, 8, rowHeight);
    ctx.restore();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(PAD, y, inner, rowHeight, p.radius);
    ctx.stroke();

    ctx.fillStyle = p.inkMuted;
    ctx.font = `700 28px ${p.scoreFont}`;
    tracking(ctx, 2);
    fitText(ctx, row.title.toUpperCase(), PAD + 40, y + 42, inner - 80, {
      size: 28,
      weight: 700,
      family: p.scoreFont,
    });
    tracking(ctx, 0);
    ctx.fillStyle = p.ink;
    fitText(ctx, row.winner, PAD + 40, y + 88, inner - 80, {
      size: 42,
      minSize: 30,
      weight: 800,
      family: p.scoreFont,
    });
    y += rowHeight + gap;
  });

  ctx.fillStyle = p.inkMuted;
  ctx.textAlign = 'center';
  ctx.font = `700 32px ${p.scoreFont}`;
  tracking(ctx, 2);
  ctx.fillText(cased('Run on Cricoraa'), CARD_WIDTH / 2, CARD_HEIGHT - 50);
  tracking(ctx, 0);
}

/** The card as a PNG, after the app's fonts have loaded. */
export async function tournamentCardPng(card: TournamentCardData): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  drawTournamentCard(canvas, card);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png'),
  );
}
