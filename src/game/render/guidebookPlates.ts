import type { Site } from '../sim/wirePanel';

/** The Guidebook's drawings of its three buildings (#888), printed in one ink: the front on the left, one side on the right, seen from above */
export const INK = '#22304f', PAPER = '#ebe1c8', RED = '#b3392b';
const TINT = { light: '#f3ebd6', front: '#d3ccbb', side: '#a9a8a5', dark: '#5d6679' };

type Pt = [number, number];
/** Metres along the front, back from it and up, to the page */
const ALONG: Pt = [0.8, 0.34], BACK: Pt = [0.72, -0.36];

class Plate {
  private out = '';
  constructor(private w: number, private d: number, private s: number, private x: number, private y: number) {}

  at(a: number, b: number, h: number): Pt {
    return [this.x + (a * ALONG[0] + b * BACK[0]) * this.s, this.y + (a * ALONG[1] + b * BACK[1] - h) * this.s];
  }
  shape(pts: Pt[], fill: string, line = 1.3): this {
    this.out += `<path d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z" fill="${fill}" stroke="${INK}" stroke-width="${line}"/>`;
    return this;
  }
  line(a: [number, number, number], b: [number, number, number], width = 1.3): this {
    const [p, q] = [this.at(...a), this.at(...b)];
    this.out += `<path d="M${p.map((n) => n.toFixed(1)).join(' ')}L${q.map((n) => n.toFixed(1)).join(' ')}" fill="none" stroke="${INK}" stroke-width="${width}"/>`;
    return this;
  }
  flat(a: number, b: number, w: number, d: number, h: number, fill: string, line?: number): this {
    return this.shape([this.at(a, b, h), this.at(a + w, b, h), this.at(a + w, b + d, h), this.at(a, b + d, h)], fill, line);
  }
  front(a: number, h: number, w: number, tall: number, fill: string, b = 0, line?: number): this {
    return this.shape([this.at(a, b, h), this.at(a + w, b, h), this.at(a + w, b, h + tall), this.at(a, b, h + tall)], fill, line);
  }
  side(b: number, h: number, d: number, tall: number, fill: string, a = this.w, line?: number): this {
    return this.shape([this.at(a, b, h), this.at(a, b + d, h), this.at(a, b + d, h + tall), this.at(a, b, h + tall)], fill, line);
  }
  box(a: number, b: number, h: number, w: number, d: number, tall: number, top = TINT.light, front = TINT.front, side = TINT.side): this {
    return this.front(a, h, w, tall, front, b).side(b, h, d, tall, side, a + w).flat(a, b, w, d, h + tall, top);
  }
  /** Lettering that lies on the front, or on the side */
  sign(text: string, a: number, h: number, size: number, width: number, on: 'front' | 'side' = 'front', out = 0): this {
    const [x, y] = on === 'front' ? this.at(a, -out, h) : this.at(this.w + out, a, h), [dx, dy] = on === 'front' ? ALONG : BACK, s = this.s;
    this.out += `<text transform="matrix(${dx * s} ${dy * s} 0 ${s} ${x} ${y})" font-size="${size}" textLength="${width}" lengthAdjust="spacingAndGlyphs" text-anchor="middle" fill="${TINT.light}">${text}</text>`;
    return this;
  }
  /** Walls, a plinth, and a parapet round a sunken roof */
  shell(h: number): this {
    const { w, d } = this, lip = 0.5;
    return this.flat(-2.6, -3.4, w + 5.4, d + 4, 0, '#dfd5bb', 0.8)
      .front(0, 0, w, h, TINT.front).side(0, 0, d, h, TINT.side)
      .front(0, 0, w, 0.9, TINT.dark).side(0, 0, d, 0.9, INK)
      .box(-lip, -lip, h, w + lip * 2, d + lip * 2, 0.9, TINT.light, TINT.light, TINT.front)
      .flat(0.4, 0.4, w - 0.8, d - 0.8, h + 0.9, TINT.dark, 1)
      .shape([this.at(1, 0.4, h + 0.9), this.at(w - 0.4, 0.4, h + 0.9), this.at(w - 0.4, d - 1.4, h + 0.9), this.at(1, d - 1.4, h + 0.9)], TINT.front, 0.8);
  }
  window(a: number, h: number, w: number, tall: number, on: 'front' | 'side' = 'front'): this {
    if (on === 'side') return this.side(a - 0.25, h - 0.25, w + 0.5, tall + 0.5, TINT.light, this.w, 0.9).side(a, h, w, tall, INK, this.w, 0.6);
    this.front(a - 0.25, h - 0.25, w + 0.5, tall + 0.5, TINT.light, 0, 0.9).front(a, h, w, tall, INK, 0, 0.6);
    const [p, q] = [this.at(a + w / 2, 0, h), this.at(a + w / 2, 0, h + tall)], [l, r] = [this.at(a, 0, h + tall / 2), this.at(a + w, 0, h + tall / 2)];
    this.out += `<path d="M${p}L${q}M${l}L${r}" stroke="${TINT.light}" stroke-width="1.4"/>`;
    return this;
  }
  /** Air handling, with its louvres */
  vent(a: number, b: number, h: number): this {
    this.box(a, b, h, 3.4, 2.6, 1.7);
    for (const up of [0.45, 0.85, 1.25]) this.line([a + 0.4, b, h + up], [a + 3, b, h + up], 1);
    return this;
  }
  /** A roof that slopes out over the pavement */
  awning(a: number, w: number, h: number, out: number, fill: string): this {
    return this.shape([this.at(a + w, 0, h), this.at(a + w, 0, h + 1), this.at(a + w, -out, h)], TINT.side)
      .shape([this.at(a, 0, h + 1), this.at(a + w, 0, h + 1), this.at(a + w, -out, h), this.at(a, -out, h)], fill)
      .front(a, h - 0.45, w, 0.45, TINT.light, -out);
  }
  svg(): string { return this.out; }
}

function gem(): Plate {
  const p = new Plate(22, 27, 8.5, 33, 226).shell(9);
  p.box(13, 20, 9.9, 3.6, 3, 2.6).vent(4, 17, 9.9).vent(15, 9, 9.9);
  p.flat(4, 5, 7, 4, 10.1, INK).line([7.5, 5, 10.1], [7.5, 9, 10.1], 1);
  for (const a of [1.8, 5.2, 14.4, 18]) p.window(a, 5.4, 2.1, 2.6);
  // the shop windows, with a necklace bust in each
  for (const a of [1.2, 13.2]) {
    p.front(a, 1.2, 7.6, 2.6, INK);
    for (const i of [1.4, 3.8, 6.2]) p.front(a + i - 0.5, 1.2, 1, 1.3, TINT.light, 0, 0.6);
  }
  p.front(9.4, 0, 3.2, 3.7, TINT.light).front(9.9, 0.3, 1, 2.9, INK).front(11.1, 0.3, 1, 2.9, INK);
  p.awning(0.8, 8.2, 3.9, 1.8, RED).awning(9, 4, 4.2, 2.2, TINT.light).awning(13, 8.2, 3.9, 1.8, RED);
  p.front(5.6, 6, 10.8, 2.4, INK, -0.3).sign('GEM EXCHANGE', 11, 6.7, 1.5, 9.6, 'front', 0.3);
  p.side(14, 0, 3, 3.6, TINT.light).side(14.5, 0.2, 2, 2.9, INK).side(9.4, 5.6, 11, 2.2, INK).sign('GEM EXCHANGE', 14.9, 6.2, 1.4, 9.6, 'side');
  return p;
}

function casino(): Plate {
  const p = new Plate(24, 26, 8.4, 30, 224).shell(9.4);
  p.vent(4, 14, 10.3).vent(13, 14, 10.3);
  // the sign on the roof, on its legs
  for (const a of [5.5, 11, 16.5]) p.line([a, 3, 10.3], [a, 3, 12], 2.4);
  p.box(3.6, 3, 11.8, 15.4, 0.7, 3.2, TINT.light, INK, TINT.side).sign('PIERLIGHT', 11.3, 12.6, 2.2, 13, 'front', -3);
  for (const a of [1.4, 5.2, 14.6, 18.2]) p.window(a, 5.6, 2.3, 2.4);
  for (const b of [2, 6, 10, 14, 18, 22]) p.window(b, 5.8, 1.8, 2.2, 'side');
  p.front(1.4, 1.3, 5.6, 2.6, INK).front(17, 1.3, 4.4, 2.6, INK);
  p.front(9, 0, 6, 4, TINT.light);
  for (const a of [9.5, 12.2]) p.front(a, 0.3, 2.3, 3.2, INK);
  // carpet and canopy, with its bulbs
  p.flat(9.4, -3.4, 5.2, 3.4, 0, RED);
  for (const a of [8.6, 15.4]) p.line([a, -2.8, 0], [a, -2.8, 4.4], 2.6);
  p.box(8, -3, 4.3, 8, 3, 1, RED, TINT.light, TINT.side);
  for (let a = 8.7; a < 16; a += 0.94) p.front(a - 0.18, 4.6, 0.36, 0.36, INK, -3, 0.4);
  // HOTEL, down the corner
  p.box(22.4, -1.6, 3.4, 1.7, 1.3, 6.2, TINT.light, INK, TINT.side);
  'HOTEL'.split('').forEach((c, i) => p.sign(c, 23.25, 8.4 - i * 1.13, 1.15, 0.8, 'front', 1.6));
  p.side(12, 0, 3, 3.6, TINT.light).side(12.5, 0.2, 2, 2.9, INK);
  return p;
}

function lockup(): Plate {
  const p = new Plate(29, 21, 8.4, 30, 214).shell(9);
  p.vent(5, 12, 9.9).vent(13, 12, 9.9);
  // the radio mast
  const [m, n, top] = [22, 13, 22.5];
  for (const a of [0, 1.3]) p.line([m + a, n, 9.9], [m + 0.65, n, top], 1.8);
  for (let i = 0; i < 6; i++) {
    const at = (k: number, right: boolean): [number, number, number] => [m + (right ? 1.3 - k * 0.108 : k * 0.108), n, 9.9 + k * 2.1];
    p.line(at(i, i % 2 === 0), at(i + 1, i % 2 === 1), 1);
  }
  for (const h of [17, 19, 21]) p.line([m - 0.9, n, h], [m + 2.2, n, h], 1.6);
  for (const a of [1.6, 5.2, 21, 25]) p.window(a, 5.3, 2.4, 2.7);
  for (const a of [0, 8.4, 19, 28.2]) p.front(a, 0, 0.8, 9, TINT.light, 0, 0.8);
  p.front(0, 4, 29, 0.5, TINT.light, 0, 0.8).side(0, 4, 21, 0.5, TINT.front, 29, 0.8);
  for (const a of [1.6, 5.2]) p.window(a, 1.4, 2.4, 1.9);
  // the cells
  for (const a of [21.2, 25.2]) {
    p.front(a, 2, 2.2, 1, INK);
    for (const i of [0.55, 1.1, 1.65]) p.front(a + i - 0.09, 2, 0.18, 1, TINT.light, 0, 0);
  }
  p.front(9.6, 5.6, 9, 2.3, INK, -0.3).sign('PRECINCT', 14.1, 6.2, 1.7, 7.4, 'front', 0.3);
  p.front(11.8, 0, 4.6, 3.6, TINT.light);
  for (const a of [12.2, 14.2]) p.front(a, 0.3, 1.8, 2.9, INK);
  for (const a of [10.4, 17]) p.box(a, -2.6, 0, 0.8, 0.8, 3.8);
  p.box(9.8, -3, 3.8, 8.6, 3, 0.9);
  // the garage
  p.side(11.6, 0, 5.8, 3.6, TINT.light).side(12, 0, 5, 3.2, INK);
  for (const b of [2.4, 6.8, 11.2, 15.6]) p.window(b, 5.4, 2.2, 2.4, 'side');
  return p;
}

const PLATES: Record<Site, () => Plate> = { gem, casino, lockup };
export const buildingPlate = (site: Site): string => PLATES[site]().svg();
