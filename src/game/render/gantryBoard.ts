import type { GantryLine } from '../data/gantrySigns';

/** Canvas pixels to a metre of board, the same both ways, so the letters are never stretched */
const PX = 96;
const GREEN = '#0d6b45', WHITE = '#f4f7f2';
const FONT = '"Arial", "Helvetica Neue", sans-serif';

/** A green and white highway board: the street along the top, the places under it with their arrows */
export function drawGantryBoard(title: string, lines: readonly GantryLine[], width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.round(width * PX)), h = (canvas.height = Math.round(height * PX));
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = GREEN;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = WHITE;
  g.lineWidth = 6;
  g.beginPath(); g.roundRect(9, 9, w - 18, h - 18, 20); g.stroke();
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.font = `bold ${Math.round(h * (lines.length ? 0.28 : 0.4))}px ${FONT}`;
  g.fillText(title, w / 2, h * (lines.length ? 0.27 : 0.52), w - 60);
  if (!lines.length) return canvas;
  g.fillRect(40, h * 0.48, w - 80, 4);
  const cell = (w - 60) / lines.length, size = Math.round(h * 0.22);
  lines.forEach(({ arrow, name }, i) => {
    const mid = 30 + cell * (i + 0.5), y = h * 0.74;
    g.font = `bold ${size}px ${FONT}`;
    const text = Math.min(g.measureText(name).width, cell - size * 2.2);
    // the arrow stands on the side it points to; straight on goes first
    const right = arrow === '→', a = mid + (right ? 1 : -1) * (text / 2 + size * 0.5);
    g.fillText(name, mid + (right ? -1 : 1) * size * 0.5, y, cell - size * 2.2);
    g.save();
    g.translate(a + (right ? -1 : 1) * size * 0.5, y);
    g.rotate(arrow === '←' ? -Math.PI / 2 : right ? Math.PI / 2 : 0);
    const s = size * 0.52;
    g.beginPath();
    g.moveTo(0, -s); g.lineTo(s * 0.8, -s * 0.15); g.lineTo(s * 0.27, -s * 0.15); g.lineTo(s * 0.27, s);
    g.lineTo(-s * 0.27, s); g.lineTo(-s * 0.27, -s * 0.15); g.lineTo(-s * 0.8, -s * 0.15);
    g.fill();
    g.restore();
  });
  return canvas;
}
