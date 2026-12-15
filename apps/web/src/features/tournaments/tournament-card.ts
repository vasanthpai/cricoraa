import {
  CARD_HEIGHT,
  CARD_WIDTH,
  fitText,
  palette,
  roundRect,
  wrapText,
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

/** Draws the card onto a canvas of CARD_WIDTH × CARD_HEIGHT, in the viewer's theme. */
export function drawTournamentCard(canvas: HTMLCanvasElement, card: TournamentCardData): void {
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

  // Header band, measured by drawing once, then drawn over its own background.
  const header = () => {
    let y = wrapText(ctx, card.name, PAD, 110, inner, { size: 64, weight: 800, family: p.font }, 3);
    if (card.details) {
      y += 58;
      fitText(ctx, card.details, PAD, y, inner, { size: 34, family: p.font });
    }
    return y;
  };
  ctx.fillStyle = p.brand;
  const headerBottom = header() + 52;
  ctx.fillRect(0, 0, CARD_WIDTH, headerBottom);
  ctx.fillStyle = p.brandInk;
  header();

  let y = headerBottom + 80;
  if (card.champion) {
    ctx.fillStyle = p.inkMuted;
    ctx.font = `600 32px ${p.font}`;
    ctx.fillText('CHAMPIONS', PAD, y);
    ctx.fillStyle = p.score;
    y = wrapText(ctx, card.champion, PAD, y + 80, inner, { size: 72, weight: 800, family: p.font });
    y += 60;
  }

  const rows = [...card.awards, ...card.leaders].slice(0, 5);
  if (rows.length > 0) {
    const footer = 120;
    const rowHeight = 112;
    const height = Math.min(rows.length * rowHeight + 40, CARD_HEIGHT - footer - y);
    roundRect(ctx, PAD, y, inner, height);
    ctx.fillStyle = p.surface;
    ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 3;
    ctx.stroke();
    rows.forEach((row, i) => {
      const top = y + 64 + i * rowHeight;
      if (top + 40 > y + height) return;
      ctx.fillStyle = p.inkMuted;
      fitText(ctx, row.title.toUpperCase(), PAD + 40, top, inner - 80, {
        size: 28,
        weight: 600,
        family: p.font,
      });
      ctx.fillStyle = p.ink;
      fitText(ctx, row.winner, PAD + 40, top + 46, inner - 80, {
        size: 40,
        weight: 700,
        family: p.font,
      });
    });
  }

  ctx.fillStyle = p.inkMuted;
  ctx.textAlign = 'center';
  ctx.font = `500 30px ${p.font}`;
  ctx.fillText('Run on Cricoraa', CARD_WIDTH / 2, CARD_HEIGHT - 60);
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
