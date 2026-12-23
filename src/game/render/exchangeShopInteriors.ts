import * as THREE from 'three';
import { DINER_BOOTH_Z, DINER_STOOL_Z, DINER_TABLES, EXCHANGE_SHOP_FIXTURES } from '../data/exchangeShops';
import { shopWindows } from '../sim/shopGlass';
import type { BuildingDef } from '../data/types';
import { createInteriorKit, type Draw } from './interiorKit';

/**
 * Hand-dressed North Exchange shops: Flip Side Records, Rewind Video and Sunrise Diner. Local frame: the building's
 * centre, front door towards +z, stockroom behind the wall at z = -2.8. Solid pieces sit on the boxes in data/exchangeShops.ts.
 */
const CEIL = 3.9; // hung below the building's glowing accent band
const HD = 7.5; // half the shop's depth
const WALL = 0.36;
const STOCK_Z = -2.8;

/**
 * How much of its own colour a wall, floor or painted panel gives off. The point lights are kept short so they don't
 * shine through the walls onto the awning and the street; this fills the room in their place, and cannot leak.
 */
const FILL = 0.24;

const rand = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length) % list.length];

type Rect = [x0: number, x1: number, y0: number, y1: number];

/** The shop's front windows as openings in the front wall. The side windows stay as panels: shelves stand against them. */
export const frontWindowHoles = (b: BuildingDef): Rect[] => shopWindows(b).filter((w) => w.yaw === 0)
  .map((w) => [w.x - w.width / 2, w.x + w.width / 2, w.y - w.height / 2, w.y + w.height / 2]);

/** A stretch of wall with the openings left out, as the rectangles that remain */
export function wallAround(wall: Rect, holes: Rect[]): Rect[] {
  let left = [wall];
  for (const [a0, a1, b0, b1] of holes) left = left.flatMap(([x0, x1, y0, y1]): Rect[] => {
    if (a1 <= x0 || a0 >= x1 || b1 <= y0 || b0 >= y1) return [[x0, x1, y0, y1]];
    const m0 = Math.max(x0, a0);
    const m1 = Math.min(x1, a1);
    return ([[x0, m0, y0, y1], [m1, x1, y0, y1], [m0, m1, y0, b0], [m0, m1, b1, y1]] as Rect[]).filter(([p, q, r, s]) => q - p > 0.001 && s - r > 0.001);
  });
  return left;
}

function shopKit(group: THREE.Group, b: BuildingDef) {
  const id = b.id;
  const holes = frontWindowHoles(b);
  const kit = createInteriorKit(group);
  const { std, glow, box, cyl, light, paint } = kit;
  const fixture = (name: string) => EXCHANGE_SHOP_FIXTURES[id].find((p) => p.id === name)!;
  /** A painted wall panel with its own pixel width, for rows of small things (covers, menus) that need to stay sharp. */
  const mural = (draw: Draw, px: number, w: number, h: number, x: number, y: number, z: number, yaw: number, lit = false) => {
    const map = paint(draw, px, Math.round(px * (h / w)));
    if (!map) return;
    map.anisotropy = 4;
    const mat = lit ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshStandardMaterial({ map, roughness: 0.85, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: FILL });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    group.add(m);
  };
  /** A repeating floor or ceiling finish */
  const finish = (draw: Draw, tile: number, w: number, d: number, x: number, y: number, z: number, up: boolean) => {
    const map = paint(draw, 256, 256);
    if (!map) return;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(w / tile, d / tile);
    map.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: up ? FILL : FILL / 4 }));
    m.position.set(x, y, z);
    m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
    m.receiveShadow = up;
    group.add(m);
  };
  /** Floor, hung ceiling, wall finishes (bands of [material, from, to]) and the stockroom wall. */
  const shell = (hw: number, floor: Draw, tile: number, bands: [THREE.Material, number, number][], stock: THREE.Material) => {
    const ix = hw - WALL;
    const iz = HD - WALL;
    finish(floor, tile, ix * 2, iz * 2, 0, 0.068, 0, true);
    box(std(0xe9e4d6, 0.95), ix * 2, 0.08, iz * 2, 0, CEIL + 0.04, 0);
    finish((ctx, w, h) => {
      ctx.fillStyle = '#efeadc';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#c4bdab';
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, w, h);
      ctx.fillStyle = '#d9d3c3';
      for (let i = 0; i < 60; i++) ctx.fillRect((i * 67) % 244 + 6, (i * 113) % 244 + 6, 4, 4);
    }, 1.2, ix * 2, iz * 2, 0, CEIL - 0.005, 0, false);
    for (const mat of new Set([stock, ...bands.map(([m]) => m)])) if (mat instanceof THREE.MeshStandardMaterial) {
      mat.emissive.copy(mat.color);
      mat.emissiveIntensity = FILL;
    }
    bands.forEach(([mat, y0, y1], i) => {
      const h = y1 - y0;
      const y = (y0 + y1) / 2;
      const t = 0.05 + (i % 2) * 0.03;
      for (const s of [-1, 1]) {
        box(mat, t, h, iz * 2, s * (ix - t / 2), y, 0);
        // the front and back walls stop either side of the doors
        box(mat, ix - 1.95, h, t, s * (1.95 + (ix - 1.95) / 2), y, -(iz - t / 2));
        const run: Rect = s < 0 ? [-ix, -1.95, y0, y1] : [1.95, ix, y0, y1];
        for (const [a, c, d, e] of wallAround(run, holes)) box(mat, c - a, e - d, t, (a + c) / 2, (d + e) / 2, iz - t / 2);
        box(mat, ix - 2, h, 0.29 + t, s * (2 + (ix - 2) / 2), y, STOCK_Z);
      }
    });
    box(stock, 4, CEIL - 2.6, 0.3, 0, (CEIL + 2.6) / 2, STOCK_Z); // over the stockroom doorway
    for (const e of [-1, 1]) box(stock, 3.9, CEIL - 3.32, 0.05, 0, (CEIL + 3.32) / 2, e * (iz - 0.025));
    // skirting
    const skirt = std(0x2c2623, 0.7);
    for (const s of [-1, 1]) {
      box(skirt, 0.11, 0.14, iz * 2, s * (ix - 0.055), 0.13, 0);
      box(skirt, ix - 2, 0.14, 0.44, s * (2 + (ix - 2) / 2), 0.13, STOCK_Z);
    }
  };
  /** Strips across the stockroom doorway: they hide the back door from the street */
  const curtain = (mats: THREE.Material[], n: number) => {
    const w = 4 / n;
    for (let i = 0; i < n; i++) box(mats[i % mats.length], w + 0.01, 2.6, 0.03, -2 + w * (i + 0.5), 1.33, STOCK_Z + (i % 2) * 0.035);
  };
  /** Steel shelving of cartons, a trolley and a mop bucket, behind the curtain */
  const stockroom = (hw: number) => {
    const steel = std(0x7e868a, 0.5, 0.4);
    const cartons = [std(0xb98f5e, 0.95), std(0xa67c4d, 0.95), std(0xc9a676, 0.95)];
    const r = rand(hw * 97 + 5);
    const x = hw - 1.25;
    for (const y of [0.16, 0.85, 1.62]) box(steel, 1, 0.05, 2.8, x, y, -5);
    for (const sx of [-0.47, 0.47]) for (const sz of [-1.37, 1.37]) box(steel, 0.05, 1.64, 0.05, x + sx, 0.88, -5 + sz);
    for (const y of [0.19, 0.88]) for (let i = 0; i < 4; i++) {
      const h = 0.34 + r() * 0.24;
      box(cartons[i % 3], 0.72, h, 0.56, x + (r() - 0.5) * 0.12, y + h / 2, -6 + i * 0.67);
    }
    box(std(0xfff3d6, 0.5), 1.2, 0.05, 0.16, 0, CEIL - 0.04, -5.2);
    light(0xffe2b0, 5, 6, 0, 2.8, -4.9);
  };
  const tube = glow(0xfdf6e6, 0xfff0d0, 0.75, 0.45);
  /** A ceiling light panel, and the light it gives. Kept low: at night the camera's exposure opens up and pale walls
   *  flare. Short-ranged: these lights cast no shadows, so a longer reach would light the street and the building next door. */
  const panel = (x: number, z: number, color: number, power: number, w = 1.15, d = 0.55) => {
    box(std(0x8d8a82, 0.6), w + 0.1, 0.06, d + 0.1, x, CEIL - 0.03, z);
    box(tube, w, 0.05, d, x, CEIL - 0.055, z);
    light(color, power, 5.6, x, 2.8, z);
  };
  /** Small lights along the front wall, too short to reach the awning on its other side */
  const frontWall = (xs: number[], color: number) => {
    for (const x of xs) light(color, 1.6, 2.3, x, 2.1, 5.5);
  };
  /** A cash register on a counter; the clerk stands on +x */
  const register = (x: number, y: number, z: number) => {
    const cream = std(0xcfc6ae, 0.7);
    const dark = std(0x35322e, 0.6);
    box(dark, 0.5, 0.12, 0.46, x, y + 0.06, z);
    box(cream, 0.42, 0.18, 0.42, x - 0.03, y + 0.21, z);
    box(cream, 0.14, 0.2, 0.36, x - 0.14, y + 0.38, z);
    box(glow(0x3fae7a, 0x2fd08a, 0.7, 1), 0.02, 0.08, 0.24, x - 0.215, y + 0.4, z);
    for (let i = 0; i < 9; i++) box(dark, 0.05, 0.03, 0.06, x + 0.02 + (i % 3) * 0.07, y + 0.31, z - 0.1 + Math.floor(i / 3) * 0.1);
  };
  /** The standard 1.4 m deep shop counter: a panelled front, an overhanging top and a kick plate */
  const counter = (z: number, d: number, body: THREE.Material, top: THREE.Material, trim: THREE.Material) => {
    box(body, 1.3, 0.98, d - 0.04, 4.2, 0.55, z);
    box(std(0x24211f, 0.8), 1.2, 0.12, d - 0.1, 4.2, 0.12, z);
    box(top, 1.44, 0.07, d + 0.04, 4.2, 1.075, z);
    box(trim, 1.33, 0.06, d, 4.2, 0.94, z);
  };
  return { ...kit, fixture, mural, shell, curtain, stockroom, panel, frontWall, register, counter };
}

const HUES = ['#d8432f', '#f0a32c', '#2a8f8a', '#24507e', '#f2e3bd', '#7b3f73', '#1f1d22', '#e77a9a', '#5b8f4c', '#efc93f'] as const;

/** A grid of made-up covers: record sleeves (square) or video boxes (tall, with a title bar) */
function covers(seed: number, cols: number, rows: number, style: 'lp' | 'tape', bg: string, gap = 0.05): Draw {
  return (ctx, w, h) => {
    const r = rand(seed);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const cw = w / cols;
    const ch = h / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = i * cw + cw * gap;
      const y = j * ch + ch * gap;
      const a = cw * (1 - gap * 2);
      const b = ch * (1 - gap * 2);
      const base = pick(HUES, r());
      let ink = pick(HUES, r());
      if (ink === base) ink = base === '#f2e3bd' ? '#1f1d22' : '#f2e3bd';
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, a, b);
      ctx.clip();
      ctx.fillStyle = base;
      ctx.fillRect(x, y, a, b);
      ctx.fillStyle = ink;
      const kind = Math.floor(r() * 6);
      const cx = x + a / 2;
      const cy = y + b * 0.52;
      if (kind === 0) { // a sun over water
        ctx.beginPath();
        ctx.arc(cx, cy, a * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = base;
        for (let k = 0; k < 4; k++) ctx.fillRect(x, cy + a * (0.04 + k * 0.07), a, a * 0.025);
      } else if (kind === 1) { // stripes
        for (let k = 0; k < 4; k++) ctx.fillRect(x, y + b * (0.3 + k * 0.15), a, b * 0.07);
      } else if (kind === 2) { // a skyline
        for (let k = 0; k < 6; k++) {
          const t = b * (0.2 + r() * 0.4);
          ctx.fillRect(x + (a / 6) * k, y + b - t, a / 6 - 1, t);
        }
      } else if (kind === 3) { // a head and shoulders
        ctx.beginPath();
        ctx.arc(cx, y + b * 0.45, a * 0.17, 0, Math.PI * 2);
        ctx.ellipse(cx, y + b, a * 0.36, b * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 4) { // a diagonal
        ctx.beginPath();
        ctx.moveTo(x, y + b);
        ctx.lineTo(x + a, y + b * 0.25);
        ctx.lineTo(x + a, y + b);
        ctx.fill();
      } else { // rings
        ctx.strokeStyle = ink;
        ctx.lineWidth = a * 0.05;
        for (let k = 1; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(cx, cy, a * 0.11 * k, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.fillStyle = style === 'tape' ? '#17151a' : ink;
      if (style === 'tape') ctx.fillRect(x, y, a, b * 0.17);
      ctx.fillStyle = style === 'tape' ? pick(['#f5d64a', '#ffffff', '#ff6a55'], r()) : ink;
      ctx.fillRect(x + a * 0.1, y + b * 0.055, a * (0.45 + r() * 0.35), b * 0.06);
      ctx.restore();
    }
  };
}

/** A neon wall sign: tube-lettering on a dark board */
const neonText = (lines: [text: string, color: string, size: number, y: number][], rule?: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = '#17131c';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  if (rule) {
    ctx.strokeStyle = rule;
    ctx.lineWidth = h * 0.025;
    ctx.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86);
  }
  for (const [text, color, size, y] of lines) {
    ctx.font = `italic bold ${Math.round(h * size)}px Georgia`;
    ctx.shadowColor = color;
    ctx.shadowBlur = h * 0.09;
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h * y, w * 0.86);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText(text, w / 2, h * y, w * 0.86);
  }
};

const poster = (bg: string, ink: string, title: string, sub: string, art: 'sun' | 'bolt' | 'city'): Draw => (ctx, w, h) => {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ink;
  if (art === 'sun') {
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.4, w * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bg;
    for (let i = 0; i < 5; i++) ctx.fillRect(0, h * (0.4 + i * 0.045), w, h * 0.014);
  } else if (art === 'bolt') {
    ctx.beginPath();
    ([[0.6, 0.1], [0.28, 0.42], [0.47, 0.42], [0.36, 0.68], [0.74, 0.32], [0.53, 0.32]] as const).forEach(([x, y], i) => (i ? ctx.lineTo(w * x, h * y) : ctx.moveTo(w * x, h * y)));
    ctx.fill();
  } else for (let i = 0; i < 8; i++) {
    const t = h * (0.18 + ((i * 37) % 11) * 0.03);
    ctx.fillRect((w / 8) * i + 2, h * 0.66 - t, w / 8 - 4, t);
  }
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.round(h * 0.11)}px Arial`;
  ctx.fillText(title, w / 2, h * 0.82, w * 0.88);
  ctx.font = `bold ${Math.round(h * 0.05)}px Arial`;
  ctx.fillText(sub, w / 2, h * 0.91, w * 0.86);
};

function dressRecords(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const wood = std(0x9a6a40, 0.75);
  const walnut = std(0x5e3d28, 0.7);
  const cream = std(0xd8c8a6, 0.92);
  const orange = std(0xd9742c, 0.8);
  const mustard = std(0xe0ad3a, 0.8);
  const teal = std(0x2a8480, 0.8);
  const black = std(0x191719, 0.45);
  const steel = std(0xa9adad, 0.45, 0.5);
  const sleeves = [0xd8432f, 0xf0a32c, 0x2a8f8a, 0x24507e, 0xf2e3bd, 0x7b3f73, 0xe77a9a, 0x5b8f4c].map((c) => std(c, 0.85));
  k.shell(8, (ctx, w, h) => { // orange-brown carpet with a ring pattern
    ctx.fillStyle = '#6d4331';
    ctx.fillRect(0, 0, w, h);
    for (const [r, c] of [[0.45, '#85502f'], [0.35, '#6d4331'], [0.25, '#a06a38'], [0.13, '#5c3a2c']] as const) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 0.8, [[walnut, 0, 1.05], [orange, 1.05, 1.2], [mustard, 1.2, 1.35], [teal, 1.35, 1.5], [cream, 1.5, CEIL]], cream);

  const front = -6.3; // the wall bin's edge on the aisle
  /** A run of record bins facing `dir` along x: sleeves leaning in rows, the front row showing its covers */
  const bins = (x: number, z: number, len: number, dir: 1 | -1, rows: number, seed: number) => {
    const n = Math.round(len / 0.6);
    const r = rand(seed);
    for (let i = 0; i < n; i++) for (let j = 1; j < rows; j++) {
      const s = box(sleeves[Math.floor(r() * 8)], 0.03, 0.46, 0.5, x - dir * j * 0.13, 0.85 + j * 0.012, z - len / 2 + (i + 0.5) * (len / n));
      s.rotation.z = dir * 0.16;
    }
    mural(covers(seed, n, 1, 'lp', '#3a271c', 0.04), 1536, len, 0.42, x, 0.87, z, (dir * Math.PI) / 2);
    for (let i = 0; i <= n; i += 2) box(walnut, rows * 0.13 + 0.05, 0.3, 0.03, x - dir * rows * 0.065, 0.8, z - len / 2 + i * (len / n));
  };
  const wall = fixture('wall_bin');
  box(wood, wall.w, 0.66, wall.d, wall.x, 0.37, wall.z);
  box(walnut, 0.05, 0.12, wall.d, front, 0.66, wall.z);
  bins(front - 0.05, wall.z, wall.d - 0.1, 1, 8, 11);
  const isl = fixture('island_bin');
  box(wood, isl.w, 0.66, isl.d, isl.x, 0.37, isl.z);
  box(walnut, 0.06, 0.5, isl.d, isl.x, 0.88, isl.z);
  for (const s of [-1, 1] as const) {
    box(walnut, 0.05, 0.12, isl.d, isl.x + s * 0.9, 0.66, isl.z);
    bins(isl.x + s * 0.86, isl.z, isl.d - 0.1, s, 6, 23 + s);
  }
  // genre cards standing up out of the bins
  ['ROCK', 'SOUL', 'DISCO', 'JAZZ', 'SYNTH'].forEach((g, i) => {
    const z = -1.1 + i * 1.3;
    sign(g, '', 0.62, 0.2, -7.42, 1.27, z, Math.PI / 2, { bg: '#f2e3bd', fg: '#3a271c', trim: '#d9742c' }, walnut);
  });
  // the wall of sleeves above, on ledges
  mural(covers(7, 10, 2, 'lp', '#d9ccad', 0.06), 1536, 7, 1.4, -7.52, 2.55, 1.5, Math.PI / 2);
  for (const y of [1.84, 2.54]) box(walnut, 0.1, 0.04, 7.1, -7.52, y, 1.5);

  // big records on the stockroom wall, either side of the shop's neon
  const disc = (x: number, y: number, r: number, label: THREE.Material) => {
    cyl(black, r, 0.05, x, y, STOCK_Z + 0.24, 'z', 32);
    cyl(std(0x2b282b, 0.35), r * 0.72, 0.056, x, y, STOCK_Z + 0.24, 'z', 32);
    cyl(black, r * 0.68, 0.06, x, y, STOCK_Z + 0.24, 'z', 32);
    cyl(label, r * 0.34, 0.066, x, y, STOCK_Z + 0.24, 'z', 24);
    cyl(cream, r * 0.05, 0.07, x, y, STOCK_Z + 0.24, 'z', 8);
  };
  box(black, 3, 1.1, 0.08, -4.7, 2.85, STOCK_Z + 0.24);
  mural(neonText([['Flip Side', '#ff5fa2', 0.46, 0.55], ['RECORDS', '#38e0d0', 0.22, 0.83]]), 768, 2.9, 1, -4.7, 2.85, STOCK_Z + 0.285, 0, true);
  light(0xff6aa8, 1.6, 6, -4.7, 2.5, STOCK_Z + 1.7);
  disc(-6.8, 2.2, 0.42, orange);
  disc(-2.7, 2.1, 0.4, teal);
  disc(3, 2.75, 0.5, mustard);
  disc(6.9, 2.75, 0.5, sleeves[0]);
  mural(poster('#24507e', '#f0a32c', 'MIDNIGHT FERRY', 'LIVE AT PIER NINE · SATURDAY', 'sun'), 384, 0.95, 1.4, 4.3, 2.5, STOCK_Z + 0.21, 0);
  mural(poster('#d8432f', '#f2e3bd', 'NEON GULLS', 'THE COLD HARBOR TOUR', 'bolt'), 384, 0.95, 1.4, 5.5, 2.5, STOCK_Z + 0.21, 0);
  k.curtain([orange, mustard, teal, cream], 32);

  // the counter: a glass front of singles, a turntable for customers' requests, the register
  k.counter(1, 3.2, walnut, wood, orange);
  mural(covers(41, 8, 2, 'lp', '#2a1c14', 0.08), 1024, 2.9, 0.72, 3.53, 0.52, 1, -Math.PI / 2);
  k.register(4.4, 1.11, 0.1);
  const deck = (x: number, y: number, z: number, label: THREE.Material) => {
    box(walnut, 0.52, 0.1, 0.44, x, y + 0.05, z);
    cyl(steel, 0.18, 0.03, x - 0.05, y + 0.115, z, 'y', 24);
    cyl(black, 0.17, 0.015, x - 0.05, y + 0.137, z, 'y', 24);
    cyl(label, 0.055, 0.017, x - 0.05, y + 0.138, z, 'y', 16);
    box(steel, 0.02, 0.02, 0.24, x + 0.17, y + 0.16, z + 0.03).rotation.y = -0.4;
    cyl(steel, 0.03, 0.08, x + 0.2, y + 0.14, z - 0.12, 'y', 10);
  };
  deck(4.2, 1.11, 1.3, orange);
  box(cream, 0.3, 0.02, 0.22, 3.8, 1.12, 2);
  for (let i = 0; i < 5; i++) box(sleeves[i], 0.32, 0.022, 0.32, 4.3, 1.125 + i * 0.022, 2.2 + (i % 2) * 0.02);
  // behind it: the shop's hi-fi, with speakers either side
  const hifi = fixture('hifi_shelf');
  box(walnut, hifi.w, 1.04, hifi.d, hifi.x, 0.58, hifi.z);
  for (const s of [-1, 1]) {
    box(wood, 0.5, 1, 0.6, 7.3, 1.6, hifi.z + s * 1.4);
    box(black, 0.02, 0.92, 0.52, 7.04, 1.6, hifi.z + s * 1.4);
    for (const [y, r] of [[1.38, 0.19], [1.82, 0.1]] as const) cyl(steel, r, 0.03, 7.03, y, hifi.z + s * 1.4, 'x', 20);
    for (const [y, r] of [[1.38, 0.16], [1.82, 0.075]] as const) cyl(black, r, 0.04, 7.03, y, hifi.z + s * 1.4, 'x', 20);
  }
  box(steel, 0.5, 0.18, 1, 7.25, 1.2, hifi.z);
  box(glow(0xffc070, 0xffa030, 0.8, 1), 0.02, 0.06, 0.6, 6.99, 1.22, hifi.z);
  box(black, 0.5, 0.16, 1, 7.25, 1.38, hifi.z);
  box(glow(0x60e0a0, 0x30d080, 0.8, 1), 0.02, 0.05, 0.4, 6.99, 1.38, hifi.z - 0.2);
  sign('BUY · SELL · TRADE', 'ASK ABOUT IMPORTS', 2.4, 0.6, 7.5, 2.75, hifi.z, -Math.PI / 2, { bg: '#d9742c', fg: '#fff4dc', trim: '#f2e3bd' }, walnut);

  // listening bar by the front window: two decks, headphones on stands, stools, a neon record in the glass
  const bar = fixture('listening_bar');
  box(wood, bar.w, 0.07, bar.d, bar.x, 0.93, bar.z);
  box(walnut, bar.w - 0.1, 0.86, 0.1, bar.x, 0.48, bar.z + 0.25);
  for (const s of [-1, 1]) {
    box(walnut, 0.08, 0.86, bar.d - 0.1, bar.x + s * 1.72, 0.48, bar.z);
    deck(bar.x + s * 0.9, 0.965, bar.z, s < 0 ? teal : mustard);
    const cup = bar.x + s * 0.3; // headphones on a stand
    cyl(steel, 0.012, 0.32, cup, 1.12, 6.95, 'y', 8);
    cyl(steel, 0.07, 0.02, cup, 0.975, 6.95, 'y', 14);
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.022, 6, 16, Math.PI), std(0xf2e3bd, 0.7));
    arc.position.set(cup, 1.17, 6.95);
    group.add(arc);
    for (const e of [-1, 1]) cyl(orange, 0.055, 0.05, cup + e * 0.12, 1.15, 6.95, 'x', 14);
  }
  for (const [r, m] of [[0.46, glow(0xff5aa0, 0xff3a88, 0.8, 1.1)], [0.3, glow(0x4ad8c8, 0x20c8b4, 0.8, 1.1)], [0.13, glow(0xffd75c, 0xffc030, 0.8, 1.1)]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 8, 32), m);
    ring.position.set(bar.x, 1.93, 6.98);
    group.add(ring);
  }
  for (const s of [-1, 1]) cyl(steel, 0.008, 0.3, bar.x + s * 0.25, 2.45, 6.98, 'y', 6);
  sign('LISTEN BEFORE YOU BUY', 'TWO SONGS EACH, PLEASE', 2.6, 0.55, bar.x, 3.15, 7.05, Math.PI, { bg: '#2a8480', fg: '#fff4dc', trim: '#f0a32c' }, walnut);
  // a corner to sit in, by the window
  const sofa = fixture('sofa');
  const plush = std(0xb5562c, 0.95);
  box(plush, sofa.w, 0.34, sofa.d, sofa.x, 0.27, sofa.z);
  box(plush, sofa.w, 0.5, 0.24, sofa.x, 0.62, sofa.z + 0.33);
  for (const s of [-1, 1]) {
    box(plush, 0.24, 0.52, sofa.d, sofa.x + s * (sofa.w / 2 - 0.12), 0.38, sofa.z);
    box(orange, 0.9, 0.14, 0.62, sofa.x + s * 0.47, 0.5, sofa.z - 0.12);
  }
  mural(poster('#2a8480', '#f2e3bd', 'VELVET TUGBOAT', 'NEW ALBUM · IN STORE NOW', 'city'), 384, 1.1, 1.5, 7.52, 2.5, 4.2, -Math.PI / 2);
  mural(poster('#1f1d22', '#efc93f', 'SODIUM LIGHTS', 'ONE NIGHT AT THE MARQUEE', 'sun'), 384, 1.1, 1.5, 7.52, 2.5, 5.7, -Math.PI / 2);

  for (const [x, z] of [[-4.6, 2.6], [-4.6, -0.6], [0.6, 2.6], [1.2, 0], [4.7, 2.4]] as const) k.panel(x, z, 0xffe2b4, 5);
  k.frontWall([-5.4, 3.4, 5.6], 0xffe2b4);
  k.stockroom(8);
}

function dressVideo(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const navy = std(0x2c3f78, 0.85);
  const yellow = std(0xf0be2e, 0.75);
  const white = std(0xe8e6df, 0.85);
  const pale = std(0x9fadc8, 0.92);
  const black = std(0x1c1c22, 0.6);
  const grey = std(0x74777f, 0.6);
  const red = std(0xc93a34, 0.65);
  const steel = std(0xa9adad, 0.45, 0.5);
  k.shell(8, (ctx, w, h) => { // dark blue carpet scattered with bright shapes
    ctx.fillStyle = '#263260';
    ctx.fillRect(0, 0, w, h);
    const r = rand(77);
    for (let i = 0; i < 16; i++) {
      ctx.save();
      ctx.translate(24 + r() * (w - 48), 24 + r() * (h - 48));
      ctx.rotate(r() * 6);
      ctx.fillStyle = ctx.strokeStyle = pick(['#e2548c', '#38c0b4', '#f0be2e', '#7a6ad0'], r());
      ctx.lineWidth = 5;
      if (i % 3 === 0) ctx.fillRect(-14, -3, 28, 6);
      else if (i % 3 === 1) {
        ctx.beginPath();
        ctx.moveTo(-10, 8);
        ctx.lineTo(10, 8);
        ctx.lineTo(0, -10);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, 4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, 1.6, [[navy, 0, 2.62], [yellow, 2.62, 2.8], [pale, 2.8, CEIL]], pale);

  /** A rack of tapes facing out on ledges. `yaw` is the way it faces. */
  const rack = (seed: number, cols: number, rows: number, len: number, h: number, x: number, y0: number, z: number, yaw: number) => {
    mural(covers(seed, cols, rows, 'tape', '#141a30', 0.07), 1536, len, h, x, y0 + h / 2, z, yaw);
    const nx = Math.sin(yaw);
    const nz = Math.cos(yaw);
    for (let j = 0; j <= rows; j++) {
      const y = y0 + (h / rows) * j;
      box(white, Math.abs(nz) * len + Math.abs(nx) * 0.1, 0.03, Math.abs(nx) * len + Math.abs(nz) * 0.1, x + nx * 0.03, y, z + nz * 0.03);
    }
  };
  const wall = fixture('wall_shelf');
  box(navy, wall.w, 2.24, wall.d, wall.x, 1.18, wall.z);
  rack(3, 22, 5, 7.4, 2, -6.97, 0.26, wall.z, Math.PI / 2);
  ['ACTION', 'HORROR', 'COMEDY', 'SCI-FI'].forEach((g, i) => {
    sign(g, '', 1.5, 0.34, -7.42, 3.1, 4.4 - i * 1.93, Math.PI / 2,
      { bg: ['#c93a34', '#2a1c3a', '#f0be2e', '#1f7f86'][i], fg: i === 2 ? '#2c2a20' : '#ffffff', trim: '#ffffff' }, white);
  });
  const isl = fixture('aisle_shelf');
  box(navy, isl.w, 1.5, isl.d, isl.x, 0.81, isl.z);
  box(yellow, isl.w + 0.06, 0.05, isl.d + 0.06, isl.x, 1.55, isl.z);
  for (const s of [-1, 1]) rack(17 + s, 15, 3, 5, 1.16, isl.x + s * 0.565, 0.3, isl.z, (s * Math.PI) / 2);
  rack(29, 3, 3, 1, 1.16, isl.x, 0.3, isl.z + isl.d / 2 + 0.015, 0);
  for (const s of [0, 1]) {
    sign('NEW RELEASES', '2 NIGHTS · $2.50', 1.9, 0.46, isl.x, 2.75, isl.z + 2.2 - s * 0.08, s * Math.PI, { bg: '#c93a34', fg: '#ffffff', trim: '#f0be2e' }, white);
  }
  for (const s of [-0.8, 0.8]) box(steel, 0.02, CEIL - 3, 0.02, isl.x + s, (CEIL + 3) / 2, isl.z + 2.16);

  // the counter: returns slot, register, a till-side stack of tapes; the rental library behind
  k.counter(1, 3.2, navy, white, yellow);
  sign('RETURNS', 'BE KIND, REWIND', 1.3, 0.42, 3.54, 0.62, 1.6, -Math.PI / 2, { bg: '#f0be2e', fg: '#23305c', trim: '#c93a34' }, black);
  box(black, 0.02, 0.07, 0.6, 3.52, 0.32, 1.6);
  k.register(4.4, 1.11, 0.1);
  for (let i = 0; i < 6; i++) box(i % 3 ? black : red, 0.2, 0.03, 0.12, 4.1 + (i % 2) * 0.01, 1.125 + i * 0.031, 2.2);
  for (let i = 0; i < 4; i++) box(i % 2 ? black : grey, 0.2, 0.03, 0.12, 4.45, 1.125 + i * 0.031, 2.1);
  const back = fixture('back_shelf');
  box(navy, back.w, 2.24, back.d, back.x, 1.18, back.z);
  mural((ctx, w, h) => { // tapes on file, spine out
    ctx.fillStyle = '#141a30';
    ctx.fillRect(0, 0, w, h);
    const r = rand(61);
    for (let j = 0; j < 7; j++) for (let x = 6; x < w - 14; x += 15) {
      if (r() < 0.07) continue;
      ctx.fillStyle = pick(['#23232a', '#23232a', '#33333c', '#c93a34', '#24507e'], r());
      ctx.fillRect(x, (h / 7) * j + 8, 12, h / 7 - 12);
      ctx.fillStyle = '#eee6cc';
      ctx.fillRect(x + 2, (h / 7) * j + 16, 8, (h / 7) * 0.45);
    }
  }, 1024, 3.4, 2, 6.29, 1.28, back.z, -Math.PI / 2);
  for (let j = 0; j <= 7; j++) box(white, 0.06, 0.025, 3.45, 6.28, 0.28 + (2 / 7) * j, back.z);
  box(black, 0.08, 0.7, 2.9, 7.48, 3.2, back.z);
  mural(neonText([['REWIND', '#ffd23c', 0.62, 0.7]], '#38d0ff'), 768, 2.8, 0.62, 7.43, 3.2, back.z, -Math.PI / 2, true);
  light(0xffd070, 1.2, 4, 5.6, 2.8, back.z);

  // a stack of sets playing by the window
  const tv = fixture('tv_stack');
  box(black, tv.w, 0.3, tv.d, tv.x, 0.21, tv.z);
  const bars: Draw = (ctx, w, h) => {
    ['#d8d8d8', '#d8d02c', '#2cc8c8', '#2cc040', '#c83cc0', '#d03030', '#3038c8'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect((w / 7) * i, 0, w / 7 + 1, h);
    });
  };
  const film: Draw = (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3a2a78');
    g.addColorStop(0.6, '#e8628a');
    g.addColorStop(1, '#f6b04c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe48a';
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.6, h * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1630';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.fillRect(w * 0.16, h * 0.42, w * 0.1, h * 0.4);
    ctx.fillRect(w * 0.29, h * 0.52, w * 0.13, h * 0.3);
  };
  const set = (y: number, z: number, h: number, w: number, draw: Draw) => {
    box(grey, 0.85, h, w, tv.x + 0.05, y + h / 2, z);
    box(black, 0.03, h - 0.08, w - 0.08, tv.x - 0.38, y + h / 2, z);
    mural(draw, 256, w - 0.3, h - 0.16, tv.x - 0.4, y + h / 2, z + 0.07, -Math.PI / 2, true);
    for (const o of [0.12, -0.04]) cyl(steel, 0.025, 0.03, tv.x - 0.4, y + h / 2 + o, z - w / 2 + 0.09, 'x', 10);
  };
  set(0.36, tv.z - 0.42, 0.62, 0.8, bars);
  set(0.36, tv.z + 0.42, 0.62, 0.8, film);
  set(0.98, tv.z, 0.76, 1, film);
  light(0xc090ff, 1.6, 2.6, 5, 1.1, tv.z - 0.9);

  // snacks, a gumball machine, film posters
  const snacks = fixture('snack_rack');
  box(red, snacks.w, 1.26, 0.3, snacks.x, 0.69, snacks.z + 0.14);
  const r = rand(9);
  for (let j = 0; j < 3; j++) {
    box(white, snacks.w, 0.03, 0.46, snacks.x, 0.34 + j * 0.36, snacks.z - 0.05);
    for (let i = 0; i < 11; i++) {
      const h = 0.15 + r() * 0.1;
      box(std(pick([0xf0be2e, 0xc93a34, 0x38a0a8, 0xe77a9a, 0xe8e6df], r()), 0.7), 0.17, h, 0.14, snacks.x - 1.13 + i * 0.226, 0.355 + j * 0.36 + h / 2, snacks.z - 0.14);
    }
  }
  const gum = fixture('gumball');
  cyl(red, 0.2, 0.06, gum.x, 0.1, gum.z);
  cyl(red, 0.05, 0.56, gum.x, 0.4, gum.z);
  cyl(red, 0.15, 0.2, gum.x, 0.76, gum.z);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: 0xdfeaf0, roughness: 0.6, transparent: true, opacity: 0.3, depthWrite: false }));
  ball.position.set(gum.x, 1.02, gum.z);
  group.add(ball);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const d = 0.13 * Math.sqrt(((i % 9) + 1) / 9);
    box(std([0xf0be2e, 0xc93a34, 0x38a0a8, 0xe8e6df][i % 4], 0.5), 0.05, 0.05, 0.05, gum.x + Math.cos(a) * d, 0.9 + Math.floor(i / 9) * 0.06, gum.z + Math.sin(a) * d);
  }
  cyl(red, 0.11, 0.06, gum.x, 1.21, gum.z);
  const film3 = [
    poster('#1a1430', '#ff5a4a', 'NIGHT CARGO', 'THEY CAME WITH THE TIDE', 'city'),
    poster('#f0be2e', '#23305c', 'TURBO DOCKS', 'NO BRAKES. NO REFUNDS.', 'bolt'),
    poster('#1f7f86', '#ffe9b0', 'LAST SUNSET', 'A LOVE STORY WITH A BOAT', 'sun'),
  ];
  film3.forEach((p, i) => {
    box(yellow, 1.1, 1.6, 0.06, 3.1 + i * 1.75, 1.75, STOCK_Z + 0.24);
    mural(p, 384, 1, 1.5, 3.1 + i * 1.75, 1.75, STOCK_Z + 0.275, 0);
  });
  mural(poster('#c93a34', '#ffe9b0', 'PIER PRESSURE', 'THE FUNNIEST FILM AT SEA', 'sun'), 384, 1, 1.5, 7.5, 1.75, 4, -Math.PI / 2);
  sign('LATE FEE $1 A DAY', 'NO, REALLY', 1.9, 0.5, 4.9, 3.15, 7.05, Math.PI, { bg: '#e8e6df', fg: '#23305c', trim: '#c93a34' }, black);
  sign('SNACKS', '', 1.5, 0.36, -3.1, 3.15, 7.05, Math.PI, { bg: '#c93a34', fg: '#ffffff', trim: '#f0be2e' }, white);
  rack(53, 14, 4, 4.9, 1.7, -4.85, 0.5, STOCK_Z + 0.25, 0);
  sign('STAFF PICKS', '', 1.8, 0.34, -4.85, 3.1, STOCK_Z + 0.24, 0, { bg: '#f0be2e', fg: '#23305c', trim: '#23305c' }, white);
  sign('STAFF ONLY', '', 1.5, 0.32, 0, 3.05, STOCK_Z + 0.2, 0, { bg: '#e8e6df', fg: '#c93a34', trim: '#c93a34' }, white);
  k.curtain([std(0x9fb2d8, 0.6), std(0x8398c4, 0.6)], 14);

  for (const [x, z] of [[-4.6, 2.6], [-4.6, -0.6], [0.6, 2.6], [1, 0], [4.7, 2.4]] as const) k.panel(x, z, 0xf4f3ff, 4.2);
  k.frontWall([-5.4, 3, 5], 0xf4f3ff);
  k.stockroom(8);
}

function dressDiner(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const teal = std(0x3a9a94, 0.75);
  const cream = std(0xdccda8, 0.92);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const red = std(0xc2362e, 0.6);
  const white = std(0xf2efe6, 0.75);
  const black = std(0x232124, 0.6);
  const steel = std(0xa2a7a8, 0.55, 0.35);
  const wood = std(0x8d5f3c, 0.75);
  const coffee = std(0x3a2418, 0.5);
  k.shell(11, (ctx, w, h) => { // black and white tiles
    ctx.fillStyle = '#d3ccbb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#38343a';
    ctx.fillRect(0, 0, w / 2, h / 2);
    ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
  }, 1.4, [[teal, 0, 1.2], [chrome, 1.2, 1.28], [cream, 1.28, 3.1], [red, 3.1, 3.22], [cream, 3.22, CEIL]], cream);

  // the counter, its stools, and a row of settings
  const ribs = (x: number, z0: number, z1: number) => {
    for (const y of [0.3, 0.45, 0.6, 0.75]) box(chrome, 0.03, 0.05, z1 - z0, x, y, (z0 + z1) / 2);
  };
  k.counter(2, 5.2, red, white, chrome);
  ribs(3.54, -0.55, 4.55);
  box(chrome, 0.16, 0.05, 5, 3.45, 0.24, 2);
  for (const z of DINER_STOOL_Z) {
    cyl(chrome, 0.19, 0.04, 3.15, 0.09, z, 'y', 18);
    cyl(chrome, 0.045, 0.6, 3.15, 0.38, z, 'y', 10);
    cyl(chrome, 0.2, 0.05, 3.15, 0.68, z, 'y', 18);
    cyl(red, 0.19, 0.09, 3.15, 0.75, z, 'y', 18);
  }
  const mug = (x: number, y: number, z: number) => {
    cyl(white, 0.05, 0.1, x, y + 0.05, z, 'y', 12);
    cyl(coffee, 0.042, 0.004, x, y + 0.102, z, 'y', 12);
    box(white, 0.02, 0.05, 0.05, x, y + 0.05, z + 0.065);
  };
  const plate = (x: number, y: number, z: number, food: 'eggs' | 'burger') => {
    cyl(white, 0.15, 0.02, x, y + 0.01, z, 'y', 18);
    if (food === 'eggs') {
      cyl(std(0xffffff, 0.7), 0.06, 0.015, x - 0.04, y + 0.027, z, 'y', 12);
      cyl(std(0xf5b52c, 0.6), 0.026, 0.025, x - 0.04, y + 0.035, z, 'y', 10);
      for (const o of [0, 0.04]) box(std(0x9c3f2c, 0.8), 0.03, 0.012, 0.15, x + 0.05 + o, y + 0.026, z);
    } else {
      cyl(std(0xc9863e, 0.8), 0.07, 0.035, x, y + 0.037, z, 'y', 12);
      cyl(std(0x5a3322, 0.9), 0.075, 0.025, x, y + 0.067, z, 'y', 12);
      cyl(std(0x6fa03c, 0.9), 0.082, 0.01, x, y + 0.084, z, 'y', 12);
      cyl(std(0xd6954a, 0.8), 0.07, 0.05, x, y + 0.113, z, 'y', 12);
    }
  };
  const condiments = (x: number, y: number, z: number) => {
    box(chrome, 0.12, 0.16, 0.09, x, y + 0.08, z);
    box(white, 0.06, 0.1, 0.095, x, y + 0.08, z);
    cyl(red, 0.028, 0.17, x + 0.13, y + 0.085, z, 'y', 10);
    cyl(std(0xe6b52c, 0.6), 0.028, 0.17, x + 0.2, y + 0.085, z, 'y', 10);
  };
  for (const [z, food] of [[-0.35, 'eggs'], [2.35, 'burger'], [3.25, 'eggs']] as const) {
    plate(3.85, 1.11, z, food);
    mug(3.8, 1.11, z + 0.27);
  }
  condiments(3.85, 1.11, 1.45);
  condiments(3.85, 1.11, 4.1);
  k.register(4.5, 1.11, 0.4);
  // a pie case at the end of the counter
  for (const y of [1.13, 1.37]) box(chrome, 0.62, 0.03, 0.9, 4.45, y, 4.0);
  box(chrome, 0.64, 0.05, 0.92, 4.45, 1.63, 4.0);
  for (const sx of [-0.3, 0.3]) for (const sz of [-0.44, 0.44]) box(chrome, 0.03, 0.5, 0.03, 4.45 + sx, 1.37, 4 + sz);
  for (const [y, z, c] of [[1.15, 3.78, 0xb03a34], [1.15, 4.22, 0xe0b45a], [1.39, 3.78, 0x7a4a2c], [1.39, 4.22, 0xf0e2b0]] as const) {
    cyl(std(0xd09a58, 0.85), 0.17, 0.05, 4.45, y + 0.025, z, 'y', 18);
    cyl(std(c, 0.7), 0.145, 0.03, 4.45, y + 0.05, z, 'y', 18);
  }
  // the back bar under the pass: coffee, toaster, milkshake mixer, stacked mugs
  const bar = fixture('back_bar');
  box(steel, bar.w, 0.92, bar.d, bar.x, 0.52, bar.z);
  box(chrome, bar.w + 0.04, 0.05, bar.d + 0.04, bar.x, 0.99, bar.z);
  for (let i = 0; i < 6; i++) {
    box(std(0x8b9091, 0.6, 0.3), 0.02, 0.74, 0.9, bar.x - 0.46, 0.5, -0.9 + i);
    box(black, 0.03, 0.03, 0.4, bar.x - 0.48, 0.8, -0.9 + i);
  }
  for (const z of [-0.7, 0.1]) {
    box(chrome, 0.42, 0.62, 0.5, 7.25, 1.33, z);
    box(black, 0.3, 0.05, 0.4, 7, 1.07, z);
    cyl(coffee, 0.1, 0.17, 6.95, 1.18, z, 'y', 14);
    box(glow(0xff6a4a, 0xff3a20, 0.9, 1.2), 0.02, 0.04, 0.04, 7.03, 1.56, z + 0.15);
  }
  box(chrome, 0.26, 0.24, 0.42, 7.15, 1.14, 1.2);
  for (const o of [-0.08, 0.08]) box(black, 0.2, 0.01, 0.05, 7.15, 1.265, 1.2 + o);
  cyl(teal, 0.1, 0.05, 7.1, 1.05, 2, 'y', 14);
  box(teal, 0.1, 0.46, 0.12, 7.2, 1.26, 2);
  box(teal, 0.26, 0.12, 0.14, 7.12, 1.5, 2);
  cyl(chrome, 0.055, 0.2, 7.04, 1.2, 2, 'y', 12);
  for (let i = 0; i < 15; i++) cyl(i % 5 === 2 ? red : white, 0.055, 0.1, 6.95 + Math.floor((i % 6) / 3) * 0.16, 1.07 + Math.floor(i / 6) * 0.105, 2.9 + (i % 3) * 0.16, 'y', 10);
  for (let i = 0; i < 9; i++) cyl(white, 0.14, 0.018, 7.1, 1.03 + i * 0.02, 3.8, 'y', 16);

  // the kitchen wall behind: a lit pass with orders up, and the menu above
  const kit2 = fixture('kitchen');
  const face = kit2.x - kit2.w / 2;
  box(cream, kit2.w, CEIL - 0.06, kit2.d, kit2.x, CEIL / 2, kit2.z);
  box(white, 0.03, 1.1, kit2.d, face - 0.01, 1.6, kit2.z);
  for (let i = 1; i < 26; i++) box(std(0xd8d2c4, 0.8), 0.034, 1.1, 0.012, face - 0.01, 1.6, STOCK_Z + i * 0.3);
  box(steel, 0.12, 0.92, 2.5, face - 0.03, 1.86, 1.6);
  mural((ctx, w, h) => { // through the pass: hood, hanging pans, tiles
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffd48a');
    g.addColorStop(1, '#b8753a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120,70,30,0.35)';
    ctx.lineWidth = 2;
    for (let x = 0; x < w; x += 26) ctx.strokeRect(x, -2, 26, h + 4);
    for (let y = 0; y < h; y += 26) ctx.strokeRect(-2, y, w + 4, 26);
    ctx.fillStyle = '#6a4a34';
    ctx.fillRect(0, 0, w, h * 0.16);
    for (let i = 0; i < 6; i++) {
      const x = w * (0.1 + i * 0.16);
      const r = h * (0.09 + (i % 3) * 0.03);
      ctx.fillRect(x - 3, h * 0.16, 6, h * 0.2);
      ctx.beginPath();
      ctx.arc(x, h * 0.36 + r, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#54402f';
    ctx.fillRect(0, h * 0.82, w, h * 0.18);
  }, 768, 2.3, 0.74, face - 0.1, 1.88, 1.6, -Math.PI / 2, true);
  box(steel, 0.34, 0.04, 2.5, face - 0.2, 1.44, 1.6);
  plate(face - 0.22, 1.46, 1, 'burger');
  plate(face - 0.22, 1.46, 1.5, 'eggs');
  plate(face - 0.22, 1.46, 2.2, 'burger');
  box(black, 0.08, 1.02, 5.6, face - 0.04, 3, 1.6);
  mural((ctx, w, h) => { // the menu board
    ctx.fillStyle = '#2b2622';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f0e4c8';
    for (let i = 0; i < 3; i++) ctx.fillRect(w * (0.012 + i * 0.33), h * 0.06, w * 0.316, h * 0.88);
    const cols: [string, [string, string][]][] = [
      ['BREAKFAST', [['Two eggs & toast', '1.95'], ['Harbor hash', '2.75'], ['Short stack', '2.25']]],
      ['LUNCH', [['Sunrise burger', '2.95'], ['Tuna melt', '2.60'], ['Chili bowl', '1.85']]],
      ['SWEET', [['Cherry pie', '1.25'], ['Milkshake', '1.40'], ['Bottomless cup', '.60']]],
    ];
    cols.forEach(([title, rows], i) => {
      const x = w * (0.03 + i * 0.33);
      const right = x + w * 0.28;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#c2362e';
      ctx.font = `bold ${Math.round(h * 0.17)}px Arial`;
      ctx.fillText(title, x, h * 0.27, w * 0.28);
      ctx.fillStyle = '#2b2622';
      ctx.font = `bold ${Math.round(h * 0.13)}px Arial`;
      rows.forEach(([n, p], j) => {
        ctx.textAlign = 'left';
        ctx.fillText(n, x, h * (0.47 + j * 0.18), w * 0.21);
        ctx.textAlign = 'right';
        ctx.fillText(p, right, h * (0.47 + j * 0.18));
      });
    });
  }, 1536, 5.5, 0.94, face - 0.09, 3, 1.6, -Math.PI / 2, true);
  light(0xffcf8e, 2.6, 8, 5.7, 2.2, 1.6);

  // booths along the left wall, each under its own lamp and window
  const blind = glow(0xf6e8c4, 0xffe2a8, 0.55, 0.03);
  DINER_BOOTH_Z.forEach((z, i) => {
    box(white, 1.96, 0.06, 0.8, -9.5, 0.77, z);
    box(chrome, 1.98, 0.035, 0.82, -9.5, 0.765, z);
    cyl(chrome, 0.05, 0.66, -9.4, 0.4, z, 'y', 10);
    cyl(chrome, 0.24, 0.04, -9.4, 0.09, z, 'y', 16);
    for (const s of [-1, 1]) {
      const sz = z + s * 0.98;
      box(red, 2.2, 0.4, 0.5, -9.5, 0.28, sz - s * 0.03);
      box(red, 2.2, 0.62, 0.18, -9.5, 0.82, sz + s * 0.19);
      box(white, 2.21, 0.1, 0.19, -9.5, 1.09, sz + s * 0.19);
      for (let j = 0; j < 5; j++) box(std(0xa52c26, 0.7), 0.02, 0.5, 0.012, -10.4 + j * 0.44, 0.78, sz + s * 0.095);
    }
    condiments(-10.35, 0.8, z);
    if (i !== 1) {
      plate(-9.2, 0.8, z - 0.2, i ? 'burger' : 'eggs');
      mug(-8.85, 0.8, z + 0.15);
    }
    box(chrome, 0.06, 1.2, 1.9, -10.6, 2.2, z);
    box(blind, 0.05, 1.08, 1.78, -10.585, 2.2, z);
    for (let j = 0; j < 9; j++) box(cream, 0.07, 0.03, 1.78, -10.56, 1.74 + j * 0.115, z);
    box(black, 0.015, 1.1, 0.015, -9.4, CEIL - 0.55, z);
    cyl(red, 0.2, 0.12, -9.4, 2.78, z, 'y', 18);
    cyl(red, 0.09, 0.1, -9.4, 2.88, z, 'y', 14);
    cyl(glow(0xfff0c8, 0xffdc98, 0.9, 0.6), 0.17, 0.02, -9.4, 2.715, z, 'y', 18);
    light(0xffdba0, 2, 2.7, -8.8, 2, z - (i ? 0 : 0.3));
  });
  DINER_TABLES.forEach(([x, z], i) => {
    cyl(white, 0.52, 0.05, x, 0.775, z, 'y', 24);
    cyl(chrome, 0.53, 0.03, x, 0.76, z, 'y', 24);
    cyl(chrome, 0.05, 0.66, x, 0.4, z, 'y', 10);
    cyl(chrome, 0.26, 0.04, x, 0.09, z, 'y', 16);
    condiments(x - 0.1, 0.8, z + 0.05);
    mug(x + 0.25, 0.8, z - 0.15 + i * 0.3);
    for (const s of [-1, 1]) {
      const cx = x + s * 0.95;
      box(teal, 0.42, 0.07, 0.42, cx, 0.5, z);
      box(teal, 0.05, 0.34, 0.42, cx + s * 0.2, 0.8, z);
      for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) box(chrome, 0.03, 0.42, 0.03, cx + a, 0.27, z + b);
      for (const b of [-0.18, 0.18]) box(chrome, 0.03, 0.4, 0.03, cx + s * 0.2, 0.62, z + b);
    }
  });

  // the jukebox in the corner by the door
  const juke = fixture('jukebox');
  const jz = juke.z - juke.d / 2;
  box(wood, juke.w, 1.24, juke.d - 0.06, juke.x, 0.68, juke.z + 0.02);
  cyl(wood, juke.w / 2, juke.d - 0.06, juke.x, 1.24, juke.z + 0.02, 'z', 28);
  const arcs: [number, THREE.Material][] = [[0.52, glow(0xff8a3c, 0xff6a1c, 0.8, 1.1)], [0.42, glow(0xffd75c, 0xffc030, 0.8, 1.1)], [0.32, glow(0x4ad8c8, 0x20c8b4, 0.8, 1.1)]];
  arcs.forEach(([r, m]) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.032, 8, 24, Math.PI), m);
    t.position.set(juke.x, 1.22, jz + 0.03);
    group.add(t);
    for (const s of [-1, 1]) box(m, 0.06, 0.9, 0.04, juke.x + s * r, 0.77, jz + 0.03);
  });
  box(cream, 0.5, 0.26, 0.05, juke.x, 1.2, jz + 0.03);
  for (let i = 0; i < 6; i++) box(i % 2 ? red : black, 0.2, 0.025, 0.02, juke.x + (i < 3 ? -0.11 : 0.11), 1.13 + (i % 3) * 0.065, jz);
  for (let i = 0; i < 5; i++) box(chrome, 0.5, 0.025, 0.03, juke.x, 0.35 + i * 0.12, jz + 0.03);
  light(0xffa860, 0.5, 2.6, juke.x - 0.8, 1.4, 5.3);

  // walls: neon, a clock, framed specials
  box(black, 3.7, 1.1, 0.08, -6.4, 2.35, STOCK_Z + 0.24);
  mural(neonText([['Sunrise Diner', '#ff8a3c', 0.4, 0.5], ['OPEN 24 HOURS', '#4ae0d0', 0.18, 0.8]]), 768, 3.6, 1, -6.4, 2.35, STOCK_Z + 0.285, 0, true);
  light(0xff9a50, 1.5, 6, -6.4, 2.2, STOCK_Z + 1.7);
  cyl(red, 0.36, 0.07, -3.3, 2.4, STOCK_Z + 0.23, 'z', 28);
  cyl(white, 0.31, 0.08, -3.3, 2.4, STOCK_Z + 0.23, 'z', 28);
  box(black, 0.03, 0.2, 0.02, -3.3, 2.49, STOCK_Z + 0.28);
  box(black, 0.14, 0.03, 0.02, -3.23, 2.4, STOCK_Z + 0.28);
  sign('PIE OF THE DAY', 'CHERRY, AGAIN', 1.8, 0.6, 3.6, 2.3, STOCK_Z + 0.24, 0, { bg: '#3a9a94', fg: '#fff4dc', trim: '#f5d27a' }, chrome);
  sign('PLEASE SEAT YOURSELF', '', 2.2, 0.36, 5.4, 2.8, 7.05, Math.PI, { bg: '#c2362e', fg: '#fff4dc', trim: '#fff4dc' }, chrome);
  mural(poster('#24507e', '#f5b04c', 'HARBOR CITY', 'WISH YOU WERE HERE', 'sun'), 384, 0.95, 1.3, -9.5, 2.35, STOCK_Z + 0.21, 0);
  k.curtain([red, white], 16);

  for (const [x, z] of [[-5.4, 2.6], [-5.4, -0.4], [0.4, 2.6], [0.4, 0], [5.6, 2.6], [5.6, -0.6]] as const) k.panel(x, z, 0xffe6bc, 4.6);
  k.frontWall([-6.2, -3.6, 3.6, 6.2], 0xffe6bc);
  k.stockroom(11);
}

/** Shops with a hand-dressed interior, by building id; other Quick Stops keep the plain one. */
export const SHOP_INTERIORS: Record<string, ((group: THREE.Group, b: BuildingDef) => void) | undefined> = {
  exchange_records: dressRecords,
  exchange_video: dressVideo,
  exchange_diner: dressDiner,
};
