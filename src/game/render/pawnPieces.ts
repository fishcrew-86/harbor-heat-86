import * as THREE from 'three';
import type { PieceKind } from '../data/furniture';
import { hasArt, placeArt } from './artModels';
import { put } from './furnitureArt';
import type { Pen } from './furnitureMeshes';
import { rand } from './shopInteriorKit';

/** What Apex Pawn sells and the till it sells it over (#661), in the piece's own frame: middle at the floor, front to +z. */
const HUES = [0xb8332a, 0xe3b13a, 0x2f6f78, 0xd9742c, 0x24507e, 0x7b3f73] as const;
const WOODS = [0xb8332a, 0xc98f4e, 0x23262a, 0xe0b040, 0x2f6f86, 0x7a4226] as const;

/** A price tag that hangs on its string, in front of what it belongs to */
const tag = ({ face }: Pen, price: string, x: number, y: number, z: number, w = 0.2) => face((ctx, cw, ch) => {
  ctx.fillStyle = '#f4e8c2';
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = '#a32b22';
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.round(ch * 0.78)}px Arial`;
  ctx.fillText(price, cw / 2, ch * 0.78, cw * 0.9);
}, w, w / 2, x, y, z, 0);

const television = (o: Pen, x: number, y: number, z: number, w: number, on: number) => {
  const { box, cyl, m } = o;
  const h = w * 0.76;
  box(on % 2 ? m.tint(0x6e4a30) : m.black, w, h, 0.4, x, y + h / 2, z);
  box([m.screen, m.tint(0x6b5a34), m.tint(0x46606a)][on % 3], w * 0.66, h * 0.74, 0.02, x - w * 0.11, y + h / 2, z + 0.205);
  for (const dy of [0.62, 0.38]) cyl(m.steel, w * 0.045, 0.03, x + w * 0.36, y + h * dy, z + 0.21, 'z', 10);
};
const boombox = ({ box, cyl, m }: Pen, x: number, y: number, z: number, body: number) => {
  box(m.tint(body), 0.66, 0.3, 0.2, x, y + 0.15, z);
  for (const s of [-1, 1]) {
    cyl(m.black, 0.105, 0.02, x + s * 0.2, y + 0.13, z + 0.105, 'z', 16);
    cyl(m.steel, 0.045, 0.03, x + s * 0.2, y + 0.13, z + 0.108, 'z', 10);
    box(m.steel, 0.02, 0.1, 0.02, x + s * 0.27, y + 0.34, z);
  }
  box(m.cream, 0.36, 0.05, 0.02, x, y + 0.262, z + 0.105);
  box(m.steel, 0.56, 0.02, 0.03, x, y + 0.39, z);
};
const hifi = ({ box, m }: Pen, x: number, y: number, z: number) => {
  for (let i = 0; i < 3; i++) {
    box(i === 1 ? m.steel : m.black, 0.5, 0.13, 0.36, x, y + 0.07 + i * 0.14, z);
    box(i === 2 ? m.amber : m.screen, 0.2, 0.03, 0.01, x - 0.1, y + 0.09 + i * 0.14, z + 0.185);
    for (const dx of [0.1, 0.17]) box(m.cream, 0.035, 0.035, 0.02, x + dx, y + 0.07 + i * 0.14, z + 0.185);
  }
};
const camera = ({ box, cyl, m }: Pen, x: number, y: number, z: number) => {
  box(m.black, 0.2, 0.13, 0.1, x, y + 0.065, z);
  box(m.steel, 0.18, 0.035, 0.09, x, y + 0.147, z);
  cyl(m.black, 0.052, 0.1, x, y + 0.065, z + 0.09, 'z', 12);
  cyl(m.screen, 0.034, 0.012, x, y + 0.065, z + 0.142, 'z', 10);
};

/** A guitar hung by its neck on the wall over the amplifiers, `y` its lower end */
const guitar = ({ box, cyl, m }: Pen, x: number, y: number, z: number, color: number, electric: boolean) => {
  const body = m.tint(color);
  const t = electric ? 0.06 : 0.11;
  cyl(body, 0.2, t, x, y + 0.2, z, 'z', 18);
  cyl(body, 0.155, t, x, y + 0.45, z, 'z', 18);
  box(body, 0.24, 0.2, t, x, y + 0.33, z);
  if (electric) {
    box(m.cream, 0.16, 0.24, t + 0.012, x + 0.05, y + 0.27, z);
    for (const dy of [0.2, 0.36]) box(m.black, 0.13, 0.035, t + 0.03, x, y + dy, z);
  } else {
    cyl(m.black, 0.06, t + 0.012, x, y + 0.38, z, 'z', 14);
    box(m.dark, 0.17, 0.03, t + 0.02, x, y + 0.16, z);
  }
  box(m.dark, 0.055, 0.62, 0.05, x, y + 0.87, z + t / 2);
  box(body, 0.1, 0.18, 0.045, x, y + 1.25, z + t / 2);
  box(m.steel, 0.012, 0.95, 0.008, x, y + 0.68, z + t / 2 + 0.03);
};

export const PAWN_PIECES: Pick<Record<PieceKind, (o: Pen) => void>, 'showcase' | 'pawn_till' | 'electronics' | 'amps' | 'keyboard' | 'bicycle'> = {
  /** A lit glass case: velvet trays of rings and watches over a shelf of cameras */
  showcase: (o) => {
    const { box, cyl, m, w, d, h, p } = o;
    const r = rand(Math.round((p.x + 20) * 31 + (p.z + 20) * 17) + 3);
    const velvet = m.tint(0x5a2430);
    box(m.black, w - 0.08, 0.1, d - 0.08, 0, 0.05, 0);
    box(m.wood, w, 0.36, d, 0, 0.27, 0);
    const n = Math.max(2, Math.round(w / 0.75));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) box(m.trim, w / n - 0.14, 0.015, 0.012, ((i + 0.5) / n - 0.5) * w, 0.27 + s * 0.12, d / 2 + 0.004);
    box(velvet, w - 0.06, 0.02, d - 0.06, 0, 0.46, 0);
    box(m.glass, w - 0.03, h - 0.5, d - 0.03, 0, (h + 0.45) / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m.trim, 0.03, h - 0.45, 0.03, sx * (w / 2 - 0.015), (h + 0.45) / 2, sz * (d / 2 - 0.015));
    for (const y of [0.465, h - 0.015]) {
      for (const s of [-1, 1]) {
        box(m.trim, 0.035, 0.03, d, s * (w / 2 - 0.017), y, 0);
        box(m.trim, w, 0.03, 0.035, 0, y, s * (d / 2 - 0.017));
      }
    }
    box(m.lamp, w - 0.12, 0.025, 0.04, 0, h - 0.05, d / 2 - 0.05);
    // the top shelf stands back, so the cameras under it show
    box(velvet, w - 0.1, 0.02, d * 0.52, 0, 0.78, -d * 0.16);
    const across = Math.floor((w - 0.16) / 0.2);
    for (let i = 0; i < across; i++) {
      const x = (i + 0.5 - across / 2) * 0.2;
      const kind = Math.floor(r() * 3);
      const metal = r() < 0.65 ? m.trim : m.steel;
      if (kind === 0) {
        cyl(m.cream, 0.035, 0.05, x, 0.815, -0.06, 'y', 8);
        cyl(metal, 0.045, 0.02, x, 0.85, -0.06, 'y', 12);
      } else if (kind === 1) {
        box(r() < 0.5 ? m.black : m.wood, 0.035, 0.015, 0.2, x, 0.8, -0.08);
        cyl(metal, 0.042, 0.03, x, 0.81, -0.08, 'y', 12);
      } else box(metal, 0.07, 0.06, 0.07, x, 0.82, -0.08);
      if (i % 2 === 0) camera(o, x, 0.47, 0.1);
      else if (i % 4 === 1) box(m.tint(HUES[i % HUES.length]), 0.16, 0.05, 0.12, x, 0.495, 0.1);
    }
    tag(o, `$${20 + Math.floor(r() * 9) * 15}`, -w / 2 + 0.24, 0.6, d / 2 + 0.004);
    tag(o, `$${40 + Math.floor(r() * 9) * 20}`, w / 2 - 0.3, 0.6, d / 2 + 0.004);
  },
  /** The counter you deal over: a till, scales, a bell, and a brass grille at one end */
  pawn_till: (o) => {
    const { box, cyl, m, w, d, h, group } = o;
    box(m.black, w - 0.1, 0.12, d - 0.12, 0, 0.06, 0);
    box(m.wood, w, 0.96, d - 0.06, 0, 0.58, 0);
    const n = Math.round(w / 0.65);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w;
      box(m.dark, w / n - 0.1, 0.66, 0.02, x, 0.6, d / 2 - 0.025);
      box(m.tint(0x2d5a50), w / n - 0.18, 0.56, 0.02, x, 0.6, d / 2 - 0.015);
    }
    box(m.top, w + 0.06, 0.06, d + 0.04, 0, h - 0.03, 0);
    box(m.trim, w, 0.03, 0.02, 0, h - 0.09, d / 2 - 0.02);
    // the till faces whoever is buying, so its lit window is the first thing you see
    const x = 0.05;
    box(m.dark, 0.56, 0.12, 0.5, x, h + 0.06, -0.1);
    box(m.cream, 0.5, 0.24, 0.4, x, h + 0.24, -0.12);
    box(m.black, 0.54, 0.22, 0.14, x, h + 0.47, -0.14);
    box(m.screen, 0.44, 0.13, 0.02, x, h + 0.47, -0.062);
    box(m.trim, 0.2, 0.03, 0.02, x, h + 0.06, 0.155);
    for (let i = 0; i < 12; i++) box(i % 4 === 3 ? m.red : m.dark, 0.07, 0.045, 0.02, x + ((i % 4) - 1.5) * 0.1, h + 0.18 + Math.floor(i / 4) * 0.065, 0.085);
    // scales for gold
    const s = -w / 2 + 0.42;
    cyl(m.trim, 0.12, 0.03, s, h + 0.015, 0, 'y', 16);
    cyl(m.trim, 0.018, 0.42, s, h + 0.23, 0, 'y', 8);
    box(m.trim, 0.5, 0.025, 0.03, s, h + 0.43, 0);
    for (const e of [-1, 1]) {
      cyl(m.trim, 0.005, 0.2, s + e * 0.23, h + 0.32, 0, 'y', 5);
      cyl(m.trim, 0.085, 0.02, s + e * 0.23, h + 0.22, 0, 'y', 14);
    }
    // the teller's grille
    const g = w / 2 - 0.42;
    for (let i = 0; i < 7; i++) cyl(m.trim, 0.012, 0.8, g - 0.36 + i * 0.12, h + 0.44, d / 2 - 0.12, 'y', 6);
    for (const y of [0.04, 0.84]) box(m.trim, 0.8, 0.045, 0.045, g, h + y, d / 2 - 0.12);
    if (hasArt('counter_bell')) {
      const bell = new THREE.Group();
      group.add(bell);
      placeArt(bell, [put('counter_bell', {}, -0.42, 0, 0.12)]);
    }
  },
  /** Shelves of televisions, stereos and cameras, some of them on */
  electronics: (o) => {
    const { box, m, w, d, h, p } = o;
    const r = rand(Math.round((p.x + 20) * 13 + (p.z + 20) * 29) + 5);
    const bays = Math.max(1, Math.round(w / 1.6));
    const wide = w / bays;
    box(m.dark, w, h, 0.04, 0, h / 2, 0.02 - d / 2);
    for (let i = 0; i <= bays; i++) box(m.wood, 0.05, h, d, -w / 2 + 0.025 + (i * (w - 0.05)) / bays, h / 2, 0);
    const levels = [0.14, 0.78, 1.32, 1.78];
    for (const y of [...levels, h]) box(m.wood, w, 0.04, d, 0, y - 0.02, 0);
    for (const y of levels) box(m.trim, w - 0.04, 0.03, 0.012, 0, y - 0.02, d / 2 + 0.004);
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + (i + 0.5) * wide;
      const first = Math.floor(r() * 6);
      for (const s of [-1, 1]) television(o, x + s * wide * 0.24, levels[0], 0, 0.66, first + s + 1);
      if (first % 2) {
        television(o, x - wide * 0.24, levels[1], 0, 0.52, first + 1);
        hifi(o, x + wide * 0.22, levels[1], 0.02);
      } else for (const s of [-1, 1]) boombox(o, x + s * wide * 0.23, levels[1], 0.05, s > 0 ? 0x23262a : HUES[(first + i) % HUES.length]);
      for (let j = 0; j < 4; j++) camera(o, x + (j - 1.5) * wide * 0.21, levels[2], 0.08);
      for (const s of [-1, 1]) box(m.tint(HUES[(first + i * 2 + s + 1) % HUES.length]), 0.5, 0.2, 0.3, x + s * wide * 0.22, levels[3] + 0.1, 0);
      tag(o, `$${35 + Math.floor(r() * 12) * 10}`, x - wide * 0.24, levels[1] - 0.09, d / 2 + 0.014);
      tag(o, `$${35 + Math.floor(r() * 12) * 10}`, x + wide * 0.22, levels[2] - 0.09, d / 2 + 0.014);
    }
  },
  /** Amplifiers on the floor, and a row of guitars on the wall over them */
  amps: (o) => {
    const { box, cyl, m, w, d } = o;
    const n = Math.max(2, Math.round(w / 0.86));
    const each = w / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5 - n / 2) * each;
      const h = [0.95, 0.7, 0.86, 0.6][i % 4];
      box(i % 2 ? m.tint(0x5b4636) : m.black, each - 0.08, h, d - 0.06, x, h / 2, 0);
      box(m.tint(i % 2 ? 0xb59a6a : 0x6d6a66), each - 0.18, h - 0.24, 0.02, x, h / 2 - 0.05, d / 2 - 0.025);
      box(m.steel, each - 0.18, 0.09, 0.02, x, h - 0.09, d / 2 - 0.025);
      for (let j = 0; j < 4; j++) cyl(m.black, 0.02, 0.03, x + (j - 1.5) * 0.13, h - 0.09, d / 2 - 0.01, 'z', 8);
      box(m.amber, 0.03, 0.03, 0.02, x + each / 2 - 0.14, h - 0.09, d / 2 - 0.01);
    }
    box(m.wood, w - 0.1, 0.1, 0.05, 0, 2.62, 0.05 - d / 2);
    const g = Math.floor(w / 0.56);
    for (let i = 0; i < g; i++) {
      const x = (i + 0.5 - g / 2) * (w / g);
      guitar(o, x, 1.26, 0.12 - d / 2, WOODS[i % WOODS.length], i % 2 === 0);
      tag(o, ['$85', '$40', '$120', '$95', '$60'][i % 5], x + 0.17, 1.22, 0.2 - d / 2, 0.17);
    }
  },
  /** A synthesizer on a crossed stand */
  keyboard: (o) => {
    const { box, m, w, d, h } = o;
    for (const s of [-1, 1]) for (const e of [-1, 1]) box(m.steel, 0.04, 1, 0.04, s * w * 0.3, 0.44, 0).rotation.x = e * 0.42;
    box(m.black, w, 0.12, d - 0.16, 0, h - 0.12, 0);
    box(m.tint(0x7b3f73), w, 0.05, 0.12, 0, h - 0.035, -0.12);
    box(m.cream, w - 0.12, 0.03, 0.2, 0, h - 0.05, 0.1);
    for (let i = 0; i < 18; i++) if (i % 7 !== 2 && i % 7 !== 6) box(m.black, 0.03, 0.03, 0.11, (i - 8.5) * ((w - 0.2) / 18), h - 0.03, 0.06);
    box(m.screen, 0.24, 0.015, 0.05, -w * 0.28, h - 0.005, -0.12);
    tag(o, '$140', w / 2 - 0.2, h - 0.16, d / 2 - 0.07);
  },
  /** A racing bicycle on its stand */
  bicycle: (o) => {
    const { box, cyl, m, w, group } = o;
    const red = m.red;
    const wheel = (x: number) => {
      const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 6, 24), m.black);
      tyre.position.set(x, 0.36, 0);
      group.add(tyre);
      for (let i = 0; i < 4; i++) box(m.steel, 0.008, 0.62, 0.008, x, 0.36, 0).rotation.z = (i * Math.PI) / 4;
      cyl(m.steel, 0.03, 0.1, x, 0.36, 0, 'z', 10);
    };
    const rod = (x0: number, y0: number, x1: number, y1: number, mat: THREE.Material, r = 0.02) => {
      cyl(mat, r, Math.hypot(x1 - x0, y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, 0, 'y', 8).rotation.z = Math.atan2(-(x1 - x0), y1 - y0);
    };
    const [rx, fx] = [0.36 - w / 2, w / 2 - 0.36];
    wheel(rx);
    wheel(fx);
    const [cx, sx, hx] = [-0.06, -0.2, fx - 0.14];
    rod(rx, 0.36, cx, 0.34, red);
    rod(rx, 0.36, sx, 0.84, red);
    rod(cx, 0.34, sx, 0.94, red);
    rod(sx, 0.84, hx, 0.86, red);
    rod(cx, 0.34, hx, 0.78, red);
    rod(fx, 0.36, hx, 0.98, m.steel);
    box(m.black, 0.26, 0.05, 0.12, sx - 0.02, 0.97, 0);
    cyl(m.steel, 0.015, 0.42, hx + 0.03, 1.02, 0, 'z', 8);
    cyl(m.steel, 0.09, 0.02, cx, 0.34, 0.05, 'z', 16);
    box(m.dark, 0.3, 0.02, 0.4, cx, 0.02, 0);
    tag(o, '$60', 0.05, 0.66, 0.03, 0.22);
  },
};
