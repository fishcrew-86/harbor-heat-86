import * as THREE from 'three';
import { CAFE_STOOL_Z, CAFE_WINDOW_STOOL_X, counterX } from '../data/oldTownShops';
import type { BuildingDef } from '../data/types';
import type { Draw } from './interiorKit';
import { CEIL, goods, LABELS, neonText, pick, poster, rand, shopKit } from './shopInteriorKit';

/** Hand-dressed Old Town shops: Foundry Pawn, Shift Change Cafe, Iron Gate Market and Last Call Liquors (shared parts: shopInteriorKit.ts). */
const STOCK_Z = -2.6;
const COUNTER_X = 3.6;
const COUNTER_Z = 1.2;
const BACK = STOCK_Z + 0.21; // the stockroom wall's face on the shop side
const FRONT = 5.55; // where signs hang on the front wall

export const clear = () => new THREE.MeshStandardMaterial({ color: 0xbfdce4, roughness: 0.4, transparent: true, opacity: 0.16, depthWrite: false });

/** Boards running along z */
export const boards = (base: string, tones: string[], gap: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect((w / 4) * i, 0, w / 4, h);
    ctx.fillStyle = gap;
    ctx.fillRect((w / 4) * i, 0, 3, h);
    ctx.fillRect((w / 4) * i, (h / 4) * ((i * 3) % 4) + 20, w / 4, 3);
  }
};

export const tiles = (a: string, b: string, grout: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, w / 2, h / 2);
  ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
  ctx.strokeStyle = grout;
  ctx.lineWidth = 4;
  for (const [x, y] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) ctx.strokeRect(x * w, y * h, w / 2, h / 2);
};

export function dressPawn(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, COUNTER_X);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const wood = std(0x7a5236, 0.75);
  const dark = std(0x4a3226, 0.75);
  const green = std(0x3f6650, 0.85);
  const sage = std(0x6f9a7c, 0.9);
  const cream = std(0xe0d2ac, 0.92);
  const brass = std(0xc79a3c, 0.45, 0.45);
  const gold = std(0xe6b838, 0.4, 0.4);
  const black = std(0x1d1c1f, 0.55);
  const steel = std(0xa4a8a9, 0.5, 0.45);
  const red = std(0xb03a2e, 0.65);
  const white = std(0xe8e2d2, 0.8);
  const velvet = std(0x7a2436, 0.95);
  const glass = clear();
  k.shell(8, boards('#7b5a3e', ['#7b5a3e', '#84624a', '#735238', '#80603f'], '#4c3626'), 1.2,
    [[dark, 0, 1.1], [brass, 1.1, 1.16], [sage, 1.16, 2.95], [dark, 2.95, 3.05], [cream, 3.05, CEIL]], sage);
  const ring = (r: number, tube: number, mat: THREE.Material, x: number, y: number, z: number, axis: 'x' | 'z' = 'z') => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 24), mat);
    t.position.set(x, y, z);
    if (axis === 'x') t.rotation.y = Math.PI / 2;
    group.add(t);
  };
  /** A price tag on a string, facing `yaw` */
  const tag = (x: number, y: number, z: number, yaw: number, price: string) => mural((ctx, w, h) => {
    ctx.fillStyle = '#f2e6bf';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#a32b22';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.7)}px Arial`;
    ctx.fillText(price, w / 2, h * 0.76, w * 0.9);
  }, 96, 0.22, 0.11, x, y, z, yaw);

  /** A glass-topped case with two velvet trays of rings, watches and medals */
  const trays = (x: number, y: number, z: number, w: number, d: number, seed: number) => {
    const r = rand(seed);
    box(velvet, w, 0.03, d, x, y, z);
    const n = Math.floor(d / 0.24);
    const m = Math.floor(w / 0.24);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const px = x - w / 2 + (j + 0.5) * (w / m);
      const pz = z - d / 2 + (i + 0.5) * (d / n);
      const kind = Math.floor(r() * 3);
      if (kind === 0) cyl(r() < 0.6 ? gold : steel, 0.05, 0.03, px, y + 0.03, pz, 'y', 12);
      else if (kind === 1) {
        box(r() < 0.5 ? black : wood, 0.035, 0.012, 0.18, px, y + 0.022, pz);
        cyl(r() < 0.5 ? gold : white, 0.04, 0.025, px, y + 0.034, pz, 'y', 12);
      } else box(pick([gold, steel, red], r()), 0.08, 0.05, 0.08, px, y + 0.04, pz);
    }
  };
  const caseTop = (x: number, z: number, w: number, d: number, y0: number, y1: number) => {
    box(glass, w - 0.04, y1 - y0, d - 0.04, x, (y0 + y1) / 2, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(brass, 0.035, y1 - y0, 0.035, x + sx * (w / 2 - 0.02), (y0 + y1) / 2, z + sz * (d / 2 - 0.02));
    for (const y of [y0, y1]) {
      for (const s of [-1, 1]) {
        box(brass, 0.04, 0.03, d, x + s * (w / 2 - 0.02), y, z);
        box(brass, w, 0.03, 0.04, x, y, z + s * (d / 2 - 0.02));
      }
    }
  };

  // the counter: a jewellery case on wood panels, and a brass teller's grille at the far end
  box(wood, 1.3, 0.6, 3.36, COUNTER_X, 0.36, COUNTER_Z);
  for (let i = 0; i < 4; i++) box(dark, 0.03, 0.42, 0.7, COUNTER_X - 0.66, 0.38, COUNTER_Z - 1.23 + i * 0.82);
  box(std(0x24211f, 0.8), 1.2, 0.12, 3.3, COUNTER_X, 0.12, COUNTER_Z);
  trays(COUNTER_X, 0.7, COUNTER_Z, 1.2, 3.2, 5);
  caseTop(COUNTER_X, COUNTER_Z, 1.3, 3.4, 0.68, 1.08);
  box(wood, 1.34, 0.05, 1.1, COUNTER_X, 1.1, COUNTER_Z - 1.18);
  k.register(COUNTER_X + 0.15, 1.12, COUNTER_Z - 1);
  for (let i = 0; i < 9; i++) cyl(brass, 0.014, 0.95, COUNTER_X - 0.52, 1.58, COUNTER_Z - 1.66 + i * 0.12, 'y', 8);
  for (const y of [1.13, 2.06]) box(brass, 0.05, 0.05, 1.08, COUNTER_X - 0.52, y, COUNTER_Z - 1.18);
  // a set of scales
  cyl(brass, 0.12, 0.03, COUNTER_X + 0.1, 1.12, COUNTER_Z + 1.1, 'y', 16);
  cyl(brass, 0.018, 0.42, COUNTER_X + 0.1, 1.33, COUNTER_Z + 1.1, 'y', 8);
  box(brass, 0.03, 0.025, 0.5, COUNTER_X + 0.1, 1.53, COUNTER_Z + 1.1);
  for (const s of [-1, 1]) {
    cyl(brass, 0.004, 0.22, COUNTER_X + 0.1, 1.41, COUNTER_Z + 1.1 + s * 0.23, 'y', 5);
    cyl(brass, 0.09, 0.02, COUNTER_X + 0.1, 1.3, COUNTER_Z + 1.1 + s * 0.23, 'y', 16);
  }

  // behind it: shelves of radios, televisions, cameras and typewriters
  const back = fixture('back_shelf');
  const bx = back.x;
  box(dark, 0.06, 2.24, back.d, bx + 0.4, 1.18, back.z);
  for (let i = 0; i < 4; i++) box(wood, back.w, 0.05, back.d, bx, 0.2 + i * 0.58, back.z);
  for (const s of [-1, 0, 1]) box(wood, back.w, 2.24, 0.05, bx, 1.18, back.z + s * (back.d / 2 - 0.025));
  const lit = [glow(0x7fb7c8, 0x3c7f98, 0.35, 0.8), glow(0xe8b060, 0xd08020, 0.35, 0.8)];
  const face = bx - 0.24;
  const television = (y: number, z: number, i: number) => {
    box(i % 2 ? wood : black, 0.44, 0.42, 0.56, bx, y + 0.21, z);
    box(lit[i % 2], 0.02, 0.3, 0.36, face + 0.01, y + 0.22, z + 0.06);
    for (const o of [0.12, 0]) cyl(steel, 0.025, 0.03, face, y + 0.2 + o, z - 0.2, 'x', 10);
  };
  const radio = (y: number, z: number, i: number) => {
    box(i % 2 ? black : steel, 0.2, 0.3, 0.66, bx - 0.1, y + 0.15, z);
    for (const s of [-1, 1]) {
      cyl(black, 0.105, 0.02, bx - 0.205, y + 0.13, z + s * 0.2, 'x', 18);
      cyl(steel, 0.05, 0.03, bx - 0.205, y + 0.13, z + s * 0.2, 'x', 12);
    }
    box(i % 2 ? red : white, 0.02, 0.05, 0.4, bx - 0.205, y + 0.265, z);
    box(steel, 0.03, 0.02, 0.5, bx - 0.1, y + 0.37, z);
  };
  const camera = (y: number, z: number) => {
    box(black, 0.12, 0.14, 0.22, bx - 0.15, y + 0.07, z);
    box(steel, 0.1, 0.04, 0.2, bx - 0.15, y + 0.16, z);
    cyl(black, 0.055, 0.1, bx - 0.25, y + 0.07, z, 'x', 14);
    cyl(lit[0], 0.035, 0.012, bx - 0.303, y + 0.07, z, 'x', 12);
  };
  const typewriter = (y: number, z: number) => {
    box(green, 0.36, 0.14, 0.42, bx - 0.08, y + 0.07, z);
    cyl(black, 0.04, 0.5, bx, y + 0.18, z, 'z', 10);
    for (let i = 0; i < 3; i++) box(white, 0.03, 0.02, 0.32, bx - 0.2 + i * 0.05, y + 0.145 + i * 0.012, z);
  };
  [-1.75, -1, 1].forEach((o, i) => television(0.225, back.z + o, i));
  radio(0.225, back.z + 1.85, 1);
  [-1.7, -0.7, 1.7].forEach((o, i) => radio(0.805, back.z + o, i));
  typewriter(0.805, back.z + 0.7);
  for (const o of [-1.9, -1.5, -1.1, -0.6]) camera(1.385, back.z + o);
  typewriter(1.385, back.z + 0.55);
  television(1.385, back.z + 1.5, 1);
  [-1.6, -0.6, 0.7].forEach((o, i) => radio(1.965, back.z + o, i + 1));
  for (let i = 0; i < 3; i++) { // trophies
    const z = back.z + 1.45 + i * 0.32;
    box(black, 0.12, 0.08, 0.12, bx - 0.1, 2.005, z);
    cyl(gold, 0.018, 0.12, bx - 0.1, 2.1, z, 'y', 8);
    cyl(gold, 0.065, 0.13 + i * 0.03, bx - 0.1, 2.22, z, 'y', 14);
  }

  // left wall: guitars on pegs over a row of amplifiers
  const amps = fixture('amp_rack');
  box(wood, amps.w, 0.1, amps.d, amps.x, 0.1, amps.z);
  [0.95, 0.75, 0.9, 0.62, 0.85].forEach((h, i) => {
    const z = amps.z - 2.15 + i * 1.07;
    box(i % 2 ? std(0x5b4636, 0.9) : black, 0.6, h - 0.1, 0.92, amps.x + 0.1, 0.15 + (h - 0.1) / 2, z);
    box(std(i % 2 ? 0xb59a6a : 0x6d6a66, 0.95), 0.02, h * 0.62, 0.8, amps.x + 0.41, 0.12 + h * 0.36, z);
    box(steel, 0.02, 0.09, 0.8, amps.x + 0.41, h - 0.05, z);
    for (let j = 0; j < 4; j++) cyl(black, 0.022, 0.03, amps.x + 0.425, h - 0.05, z - 0.25 + j * 0.16, 'x', 8);
  });
  const guitar = (z: number, body: THREE.Material, electric: boolean) => {
    const x = -7.44;
    const y = 1.72;
    const t = electric ? 0.06 : 0.12;
    cyl(body, 0.2, t, x, y, z, 'x', 22);
    cyl(body, 0.155, t, x, y + 0.27, z, 'x', 22);
    box(body, t, 0.24, 0.24, x, y + 0.14, z);
    if (electric) {
      box(white, t + 0.012, 0.2, 0.14, x, y + 0.08, z + 0.06);
      for (const o of [0.02, 0.16]) box(black, t + 0.03, 0.03, 0.12, x, y + o, z);
    } else {
      cyl(black, 0.06, t + 0.01, x, y + 0.2, z, 'x', 16);
      box(dark, t + 0.02, 0.03, 0.16, x, y - 0.03, z);
    }
    box(dark, 0.05, 0.62, 0.055, x + t / 2, y + 0.68, z);
    box(body, 0.045, 0.17, 0.09, x + t / 2, y + 1.06, z);
    box(steel, t + 0.03, 0.74, 0.006, x + 0.03, y + 0.4, z);
  };
  [red, wood, gold, black, std(0xc98f4e, 0.7), std(0x2f6f86, 0.6)].forEach((m, i) => guitar(-0.95 + i * 0.86, m, i % 2 === 0));
  [['$85', 0], ['$40', 1], ['$120', 2], ['$95', 3], ['$35', 4]].forEach(([p, i]) => tag(-7.37, 1.45, -0.95 + (i as number) * 0.86, Math.PI / 2, p as string));

  // the showcase on the floor: watches below, horns and a clock on top
  const show = fixture('showcase');
  box(wood, show.w, 0.5, show.d, show.x, 0.31, show.z);
  trays(show.x, 0.6, show.z, 0.98, 3, 12);
  caseTop(show.x, show.z, show.w, show.d, 0.58, 1.03);
  const horn = (x: number, z: number) => {
    cyl(brass, 0.025, 0.5, x, 1.12, z, 'z', 10);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.025, 0.2, 18), brass);
    bell.rotation.x = Math.PI / 2;
    bell.position.set(x, 1.12, z + 0.34);
    group.add(bell);
    ring(0.075, 0.016, brass, x, 1.13, z + 0.02, 'x');
    for (let i = 0; i < 3; i++) cyl(steel, 0.014, 0.13, x, 1.18, z - 0.03 + i * 0.045, 'y', 8);
  };
  horn(show.x - 0.15, show.z - 0.9);
  horn(show.x + 0.2, show.z - 0.7);
  box(wood, 0.26, 0.36, 0.42, show.x, 1.23, show.z + 0.35);
  for (const s of [-1, 1]) cyl(white, 0.13, 0.02, show.x + s * 0.135, 1.27, show.z + 0.35, 'x', 20);
  for (const s of [-1, 1]) box(black, 0.012, 0.09, 0.014, show.x + s * 0.15, 1.31, show.z + 0.35);
  box(red, 0.34, 0.12, 0.7, show.x, 1.11, show.z + 1.15);
  box(white, 0.12, 0.03, 0.6, show.x + 0.13, 1.18, show.z + 1.15); // a toy piano
  for (let i = 0; i < 7; i++) box(black, 0.07, 0.035, 0.03, show.x + 0.11, 1.187, show.z + 0.9 + i * 0.085);

  // a racing bicycle in the left window
  const bike = fixture('bicycle');
  const spokes = std(0x8d9294, 0.6, 0.3);
  const wheel = (x: number) => {
    ring(0.32, 0.022, black, x, 0.42, bike.z);
    ring(0.295, 0.01, steel, x, 0.42, bike.z);
    for (let i = 0; i < 6; i++) box(spokes, 0.006, 0.58, 0.006, x, 0.42, bike.z).rotation.z = (i * Math.PI) / 6;
    cyl(steel, 0.03, 0.1, x, 0.42, bike.z, 'z', 10);
  };
  const rod = (x0: number, y0: number, x1: number, y1: number, mat: THREE.Material, r = 0.019) => {
    const m = cyl(mat, r, Math.hypot(x1 - x0, y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, bike.z, 'y', 8);
    m.rotation.z = Math.atan2(-(x1 - x0), y1 - y0);
  };
  const [rx, fx] = [bike.x - 0.52, bike.x + 0.52];
  wheel(rx);
  wheel(fx);
  const [cx, cy] = [bike.x - 0.08, 0.4]; // the crank
  const [sx, sy] = [bike.x - 0.22, 0.9]; // the seat post
  const [hx, hy] = [bike.x + 0.38, 0.92]; // the head tube
  rod(rx, 0.42, cx, cy, red);
  rod(rx, 0.42, sx, sy, red);
  rod(cx, cy, sx, sy + 0.1, red);
  rod(sx, sy, hx, hy, red);
  rod(cx, cy, hx, hy - 0.08, red);
  rod(fx, 0.42, hx, hy + 0.08, steel);
  box(black, 0.26, 0.05, 0.12, sx - 0.02, sy + 0.13, bike.z);
  cyl(steel, 0.015, 0.4, hx + 0.03, hy + 0.12, bike.z, 'z', 8);
  for (const s of [-1, 1]) box(black, 0.13, 0.03, 0.03, hx + 0.09, hy + 0.1, bike.z + s * 0.19);
  cyl(steel, 0.09, 0.02, cx, cy, bike.z + 0.05, 'z', 18);
  tag(bike.x + 0.05, 0.72, bike.z - 0.03, Math.PI, '$60');
  tag(bike.x + 0.05, 0.72, bike.z + 0.03, 0, '$60');

  // the old safe by the right window, a globe on top
  const safe = fixture('safe');
  box(green, safe.w, 1.28, safe.d, safe.x, 0.72, safe.z);
  for (const s of [-1, 1]) {
    box(brass, safe.w - 0.16, 0.02, 0.012, safe.x, 0.72 + s * 0.54, safe.z + safe.d / 2 + 0.004);
    box(brass, 0.02, 1.08, 0.012, safe.x + s * (safe.w / 2 - 0.08), 0.72, safe.z + safe.d / 2 + 0.004);
  }
  // its door faces the shop
  const door = safe.z - safe.d / 2;
  box(std(0x365845, 0.8), safe.w - 0.14, 1.12, 0.05, safe.x, 0.72, door - 0.02);
  cyl(brass, 0.09, 0.05, safe.x + 0.12, 0.86, door - 0.06, 'z', 20);
  cyl(black, 0.05, 0.07, safe.x + 0.12, 0.86, door - 0.06, 'z', 16);
  ring(0.13, 0.016, brass, safe.x - 0.2, 0.7, door - 0.09);
  for (let i = 0; i < 3; i++) box(brass, 0.014, 0.26, 0.014, safe.x - 0.2, 0.7, door - 0.09).rotation.z = (i * Math.PI) / 3;
  cyl(wood, 0.13, 0.04, safe.x, 1.38, safe.z, 'y', 18);
  cyl(brass, 0.016, 0.1, safe.x, 1.44, safe.z, 'y', 8);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 12), std(0x4f8fa0, 0.7));
  globe.position.set(safe.x, 1.68, safe.z);
  group.add(globe);
  ring(0.225, 0.012, brass, safe.x, 1.68, safe.z);

  k.openSign(-3.9, 1.2);
  // the pawnbroker's three gold balls, hung in the right window
  for (const [x, y] of [[4.35, 2.12], [4.95, 2.12], [4.65, 1.72]] as const) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), glow(0xf0bc34, 0xe0a010, 0.3, 0.55));
    ball.position.set(x, y, 5.3);
    group.add(ball);
    cyl(brass, 0.01, 2.62 - y - 0.16, x, (2.62 + y + 0.16) / 2, 5.3, 'y', 6);
  }
  box(brass, 0.8, 0.04, 0.04, 4.65, 2.62, 5.3);
  for (const s of [-1, 1]) cyl(brass, 0.008, CEIL - 2.62, 4.65 + s * 0.3, (CEIL + 2.62) / 2, 5.3, 'y', 6);

  // walls: neon, what the shop buys, a clock and a mounted fish
  box(black, 3.5, 1.05, 0.08, -4.7, 2.3, BACK + 0.03);
  mural(neonText([['Foundry Pawn', '#ffc23c', 0.4, 0.5], ['CASH IN HAND', '#ff5a48', 0.2, 0.82]]), 768, 3.4, 0.95, -4.7, 2.3, BACK + 0.075, 0, true);
  light(0xffb050, 1.5, 5, -4.7, 2.2, STOCK_Z + 1.6);
  sign('WE BUY GOLD', 'WATCHES · CAMERAS · RADIOS', 2.6, 0.62, 5, 2.55, BACK + 0.03, 0, { bg: '#8e2a22', fg: '#ffe9b0', trim: '#e6b838' }, wood);
  sign('NO TICKET', 'NO RETURN', 1.2, 0.5, 6.75, 1.75, BACK + 0.03, 0, { bg: '#e8dcb8', fg: '#2c2a24', trim: '#a32b22' }, wood);
  const pike = std(0x6f8a72, 0.7);
  box(wood, 1.5, 0.45, 0.06, 4.6, 1.75, BACK + 0.03);
  cyl(pike, 0.1, 0.8, 4.55, 1.75, BACK + 0.12, 'x', 12);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 12), pike);
  nose.rotation.z = Math.PI / 2;
  nose.position.set(4.01, 1.75, BACK + 0.12);
  group.add(nose);
  for (const s of [-1, 1]) box(pike, 0.2, 0.08, 0.02, 5.03, 1.75 + s * 0.06, BACK + 0.12).rotation.z = s * 0.7;
  sign('LOANS · 30 DAYS', 'ASK ABOUT TERMS', 2.4, 0.5, -5.9, 3.0, FRONT, Math.PI, { bg: '#2f5742', fg: '#ffe9b0', trim: '#e6b838' }, wood);
  sign('SMILE', 'YOU ARE ON CAMERA', 1.7, 0.5, 6.35, 3.0, FRONT, Math.PI, { bg: '#e8dcb8', fg: '#2c2a24', trim: '#a32b22' }, wood);
  k.curtain([std(0x7a2436, 0.9), std(0x8c3044, 0.9)], 18);

  for (const [x, z] of [[-4.9, 1.7], [-4.9, -0.9], [0.4, 1.7], [0.6, -0.8], [5.4, 1.5]] as const) k.panel(x, z, 0xffdfa8, 4.8);
  k.frontWall([-6, -3.6, 3.4, 5.6], 0xffdfa8);
  k.stockroom(8, -6.8, -3.7, 2.4);
  k.fitOut();
}

export function dressCafe(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, COUNTER_X);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const brick = std(0xa8573f, 0.85);
  const mint = std(0xc3d2b4, 0.92);
  const olive = std(0x55694a, 0.85);
  const yellow = std(0xe3b13a, 0.75);
  const steel = std(0xa7acac, 0.5, 0.4);
  const chrome = std(0xc0c5c6, 0.45, 0.45);
  const white = std(0xeeeae0, 0.75);
  const black = std(0x232225, 0.6);
  const wood = std(0xa87a4c, 0.75);
  const coffee = std(0x3a2418, 0.5);
  const orange = std(0xd9742c, 0.75);
  k.shell(8.5, tiles('#94503c', '#a15c45', '#6d3a2c'), 1, [[olive, 0, 1.15], [yellow, 1.15, 1.25], [mint, 1.25, CEIL]], mint);

  const mug = (x: number, y: number, z: number, mat: THREE.Material = white) => {
    cyl(mat, 0.05, 0.1, x, y + 0.05, z, 'y', 12);
    cyl(coffee, 0.042, 0.004, x, y + 0.102, z, 'y', 12);
    box(mat, 0.02, 0.05, 0.05, x, y + 0.05, z + 0.065);
  };
  const tray = (x: number, y: number, z: number, turn = 0) => { // a works lunch: sandwich, soup, an apple
    box(orange, 0.32, 0.02, 0.44, x, y + 0.01, z).rotation.y = turn;
    cyl(white, 0.09, 0.05, x - 0.04, y + 0.045, z - 0.1, 'y', 16);
    cyl(brick, 0.078, 0.006, x - 0.04, y + 0.07, z - 0.1, 'y', 16);
    for (const [o, m] of [[0, wood], [0.025, olive], [0.045, wood]] as const) box(m, 0.13, 0.022, 0.13, x - 0.02, y + 0.035 + o, z + 0.1);
    cyl(std(0xb8332a, 0.6), 0.035, 0.06, x + 0.1, y + 0.05, z + 0.02, 'y', 10);
  };
  const sauces = (x: number, y: number, z: number) => {
    cyl(std(0xb8332a, 0.6), 0.03, 0.18, x, y + 0.09, z, 'y', 10);
    cyl(yellow, 0.03, 0.18, x, y + 0.09, z + 0.09, 'y', 10);
    box(chrome, 0.11, 0.15, 0.08, x, y + 0.075, z - 0.12);
  };
  const stool = (x: number, z: number) => {
    if (k.stool(x, z, 0.78, brick)) return;
    cyl(steel, 0.18, 0.03, x, 0.085, z, 'y', 16);
    cyl(steel, 0.035, 0.62, x, 0.39, z, 'y', 10);
    cyl(steel, 0.13, 0.02, x, 0.3, z, 'y', 14);
    cyl(brick, 0.18, 0.08, x, 0.74, z, 'y', 18);
  };

  // the counter: pies and rolls under glass, the till, stools
  k.counter(COUNTER_Z, 3.4, brick, steel, yellow);
  for (let i = 0; i < 6; i++) box(std(0x944a36, 0.85), 0.02, 0.8, 0.04, COUNTER_X - 0.655, 0.53, COUNTER_Z - 1.4 + i * 0.56);
  for (const z of CAFE_STOOL_Z) stool(2.62, z);
  k.register(COUNTER_X + 0.2, 1.11, COUNTER_Z - 0.55);
  const pie = (y: number, z: number, top: number) => {
    cyl(std(0xc98f4e, 0.85), 0.16, 0.05, COUNTER_X + 0.1, y + 0.025, z, 'y', 18);
    cyl(std(top, 0.75), 0.135, 0.03, COUNTER_X + 0.1, y + 0.05, z, 'y', 18);
  };
  const caseZ = COUNTER_Z + 1.05;
  for (const y of [1.13, 1.38, 1.64]) box(chrome, 0.6, 0.03, 1.1, COUNTER_X + 0.1, y, caseZ);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(chrome, 0.03, 0.52, 0.03, COUNTER_X + 0.1 + s * 0.28, 1.38, caseZ + t * 0.53);
  box(clear(), 0.58, 0.5, 1.06, COUNTER_X + 0.1, 1.38, caseZ);
  pie(1.15, caseZ - 0.3, 0xa8342c);
  pie(1.15, caseZ + 0.25, 0xe0b45a);
  for (let i = 0; i < 8; i++) cyl(std(0xcf9a55, 0.85), 0.06, 0.07, COUNTER_X + (i % 2) * 0.17, 1.43, caseZ - 0.38 + Math.floor(i / 2) * 0.25, 'y', 12);
  mug(COUNTER_X - 0.4, 1.11, 0.05);
  tray(COUNTER_X - 0.4, 1.11, -0.25);
  sauces(COUNTER_X - 0.35, 1.11, 0.55);

  // the back bar: griddle under a hood, coffee urns, stacked cups
  const bar = fixture('back_bar');
  const bx = bar.x;
  box(steel, bar.w, 0.9, bar.d, bx, 0.51, bar.z);
  box(chrome, bar.w + 0.04, 0.05, bar.d + 0.04, bx, 0.98, bar.z);
  for (let i = 0; i < 5; i++) {
    box(std(0x8f9595, 0.6, 0.3), 0.02, 0.72, 0.98, bx - 0.46, 0.5, bar.z - 2.14 + i * 1.07);
    box(black, 0.03, 0.03, 0.4, bx - 0.48, 0.78, bar.z - 2.14 + i * 1.07);
  }
  const gz = bar.z + 1.5;
  box(black, 0.72, 0.1, 1.7, bx, 1.05, gz);
  for (let i = 0; i < 6; i++) cyl(coffee, 0.075, 0.03, bx - 0.15 + (i % 2) * 0.26, 1.115, gz - 0.55 + Math.floor(i / 2) * 0.27, 'y', 12);
  for (const o of [0.35, 0.6]) {
    cyl(white, 0.09, 0.012, bx - 0.05, 1.106, gz + o, 'y', 14);
    cyl(yellow, 0.035, 0.025, bx - 0.05, 1.115, gz + o, 'y', 10);
  }
  box(steel, 0.9, 0.5, 2, bx - 0.02, 2.75, gz);
  box(chrome, 0.94, 0.08, 2.04, bx - 0.02, 2.5, gz);
  box(steel, 0.5, CEIL - 3, 0.6, bx + 0.12, (CEIL + 3) / 2, gz);
  for (let i = 0; i < 5; i++) { // pans on a rail under the hood
    cyl(steel, 0.008, 0.16, bx - 0.4, 2.38, gz - 0.8 + i * 0.4, 'y', 6);
    cyl(i % 2 ? black : chrome, 0.1 + (i % 3) * 0.02, 0.05, bx - 0.4, 2.2 - (i % 3) * 0.02, gz - 0.8 + i * 0.4, 'x', 18);
  }
  for (const z of [-1.4, -0.75]) {
    cyl(chrome, 0.19, 0.56, bx, 1.3, z, 'y', 20);
    cyl(black, 0.2, 0.05, bx, 1.6, z, 'y', 20);
    cyl(black, 0.03, 0.05, bx, 1.65, z, 'y', 10);
    box(black, 0.1, 0.05, 0.04, bx - 0.22, 1.14, z);
    box(glow(0xff6a4a, 0xff3a20, 0.9, 1.2), 0.02, 0.04, 0.04, bx - 0.19, 1.26, z);
  }
  for (let i = 0; i < 18; i++) cyl(i % 7 === 3 ? orange : white, 0.055, 0.1, bx - 0.15 + Math.floor((i % 6) / 3) * 0.16, 1.06 + Math.floor(i / 6) * 0.105, -0.2 + (i % 3) * 0.16, 'y', 10);
  // the menu above
  box(black, 0.08, 1.1, 2.7, 8.02, 2.4, -0.75);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#26352c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f0c550';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.15)}px Georgia`;
    ctx.fillText('ALL SHIFTS SERVED', w / 2, h * 0.19, w * 0.9);
    ctx.font = `${Math.round(h * 0.12)}px Georgia`;
    ctx.fillStyle = '#f2ead2';
    [['Foundry fry-up', '2.40'], ['Soup & a roll', '1.20'], ['Meatloaf plate', '2.85'], ['Rhubarb pie', '.95'], ['Coffee, refills free', '.45']].forEach(([n, p], i) => {
      ctx.textAlign = 'left';
      ctx.fillText(n, w * 0.06, h * (0.36 + i * 0.145), w * 0.66);
      ctx.textAlign = 'right';
      ctx.fillText(p, w * 0.94, h * (0.36 + i * 0.145));
    });
  }, 1024, 2.6, 1, 7.97, 2.4, -0.75, -Math.PI / 2, true);
  light(0xffd9a0, 2, 4.5, 6, 2.2, 1.4);

  // one long table for a whole crew, benches either side
  const long = fixture('long_table');
  box(wood, long.w, 0.06, long.d, long.x, 0.75, long.z);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) box(steel, 0.06, 0.7, 0.06, long.x + s * 0.42, 0.38, long.z + t * 1.95);
    box(steel, 0.84, 0.05, 0.05, long.x, 0.2, long.z + s * 1.95);
    const bench = fixture(s < 0 ? 'bench_a' : 'bench_b');
    box(brick, bench.w, 0.06, bench.d, bench.x, 0.45, bench.z);
    for (const t of [-1, 1]) box(steel, 0.3, 0.38, 0.05, bench.x, 0.23, bench.z + t * 1.8);
  }
  tray(long.x - 0.27, 0.78, long.z - 1.5);
  tray(long.x + 0.27, 0.78, long.z - 0.6, 0.1);
  tray(long.x - 0.27, 0.78, long.z + 1.2, -0.1);
  mug(long.x + 0.3, 0.78, long.z + 0.35, orange);
  mug(long.x - 0.32, 0.78, long.z - 0.95);
  mug(long.x + 0.32, 0.78, long.z + 1.5);
  sauces(long.x, 0.78, long.z - 1);
  sauces(long.x, 0.78, long.z + 0.8);
  mural((ctx, w, h) => { // a paper left on the table
    ctx.fillStyle = '#e4dfd0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2c2a28';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.13)}px Georgia`;
    ctx.fillText('HARBOR LEDGER', w / 2, h * 0.16, w * 0.9);
    ctx.fillRect(w * 0.08, h * 0.24, w * 0.4, h * 0.3);
    for (let i = 0; i < 9; i++) ctx.fillRect(w * 0.54, h * (0.25 + i * 0.075), w * 0.38, 3);
    for (let i = 0; i < 4; i++) ctx.fillRect(w * 0.08, h * (0.62 + i * 0.08), w * 0.4, 3);
  }, 256, 0.3, 0.4, long.x + 0.25, 0.785, long.z + 0.9, 0);
  group.children[group.children.length - 1].rotation.set(-Math.PI / 2, 0, 0.3);

  // left wall: hard hats on pegs, and the time clock with its rack of cards
  box(wood, 0.06, 0.12, 3.2, -8.06, 1.95, 2.4);
  [yellow, white, yellow, orange, yellow].forEach((m, i) => {
    const z = 1.1 + i * 0.65;
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m);
    hat.rotation.z = -Math.PI / 2;
    hat.position.set(-8.0, 1.95, z);
    group.add(hat);
    cyl(m, 0.19, 0.02, -8.0, 1.95, z, 'x', 18);
    box(m, 0.18, 0.03, 0.03, -7.93, 1.95, z);
  });
  box(steel, 0.18, 0.5, 0.42, -8.0, 1.95, 0.1);
  cyl(white, 0.15, 0.02, -7.9, 2.02, 0.1, 'x', 22);
  box(black, 0.012, 0.1, 0.014, -7.885, 2.06, 0.1);
  box(black, 0.012, 0.014, 0.075, -7.885, 2.02, 0.135);
  box(olive, 0.06, 0.86, 0.6, -8.05, 1.95, -0.62);
  for (let i = 0; i < 18; i++) box(i % 5 === 1 ? yellow : white, 0.03, 0.09, 0.15, -8.01, 1.6 + Math.floor(i / 3) * 0.135, -0.8 + (i % 3) * 0.18);
  sign('CLOCK OUT FIRST', 'THEN COFFEE', 1.7, 0.46, -8.07, 2.9, 0, Math.PI / 2, { bg: '#e3b13a', fg: '#26352c', trim: '#26352c' }, olive);

  // the cola machine by the stockroom
  const cola = fixture('cola_machine');
  const front = cola.x + cola.w / 2;
  box(std(0x9c2f2a, 0.6), cola.w - 0.04, 1.84, cola.d, cola.x, 0.98, cola.z);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#c4362e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6ecd6';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.34);
    ctx.bezierCurveTo(w * 0.4, h * 0.2, w * 0.6, h * 0.52, w, h * 0.36);
    ctx.lineTo(w, h * 0.45);
    ctx.bezierCurveTo(w * 0.6, h * 0.62, w * 0.4, h * 0.3, 0, h * 0.44);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `italic bold ${Math.round(h * 0.13)}px Georgia`;
    ctx.fillText('Gull Cola', w / 2, h * 0.19, w * 0.86);
    ctx.fillStyle = '#2a2422';
    ctx.fillRect(w * 0.18, h * 0.76, w * 0.64, h * 0.13);
    ctx.fillStyle = '#d8d4c8';
    for (let i = 0; i < 4; i++) ctx.fillRect(w * 0.68, h * (0.56 + i * 0.045), w * 0.2, h * 0.032);
  }, 256, 0.86, 1.7, front + 0.005, 0.98, cola.z, Math.PI / 2, true);

  // a bar along the left window, and a table by the right one
  const win = fixture('window_bar');
  box(wood, win.w, 0.05, win.d, win.x, 0.975, win.z);
  for (const s of [-1, 0, 1]) box(steel, 0.05, 0.92, 0.3, win.x + s * (win.w / 2 - 0.1), 0.5, win.z);
  for (const x of CAFE_WINDOW_STOOL_X) stool(x, 4.75);
  mug(-6.2, 1, 5.3);
  sauces(-4.5, 1, 5.35);
  mug(-3.6, 1, 5.32, orange);
  const table = fixture('table');
  if (!k.table(table.x, table.z, 0.78, white)) {
    cyl(white, 0.48, 0.05, table.x, 0.755, table.z, 'y', 24);
    cyl(chrome, 0.49, 0.03, table.x, 0.74, table.z, 'y', 24);
    cyl(steel, 0.045, 0.66, table.x, 0.4, table.z, 'y', 10);
    cyl(steel, 0.25, 0.04, table.x, 0.09, table.z, 'y', 16);
  }
  tray(table.x - 0.18, 0.78, table.z);
  mug(table.x + 0.22, 0.78, table.z + 0.1);
  for (const s of [-1, 1]) {
    const cx = table.x + s * 0.95;
    if (k.chair(cx, table.z, (-s * Math.PI) / 2, brick)) continue;
    for (const p of [-0.18, 0.18]) for (const q of [-0.18, 0.18]) box(steel, 0.03, 0.4, 0.03, cx + p, 0.26, table.z + q);
    box(brick, 0.42, 0.06, 0.42, cx, 0.48, table.z);
    box(brick, 0.05, 0.3, 0.42, cx + s * 0.2, 0.8, table.z);
    for (const q of [-0.18, 0.18]) box(steel, 0.03, 0.46, 0.03, cx + s * 0.2, 0.7, table.z + q);
  }

  k.openSign(-4, 1.2);
  // walls
  box(black, 3.6, 1.05, 0.08, -4.6, 2.55, BACK + 0.03);
  mural(neonText([['Shift Change', '#ff8a3c', 0.42, 0.52], ['HOT FOOD · DAY & NIGHT', '#7be0a0', 0.18, 0.82]]), 768, 3.5, 0.95, -4.6, 2.55, BACK + 0.075, 0, true);
  light(0xff9a50, 1.4, 5, -4.6, 2.3, STOCK_Z + 1.6);
  cyl(black, 0.36, 0.07, 3.2, 2.6, BACK + 0.03, 'z', 28);
  cyl(glow(0xeeeae0, 0xeeeae0, 0.15, 0.4), 0.31, 0.08, 3.2, 2.6, BACK + 0.03, 'z', 28);
  box(black, 0.03, 0.2, 0.02, 3.2, 2.69, BACK + 0.08);
  box(black, 0.14, 0.03, 0.02, 3.27, 2.6, BACK + 0.08);
  sign('SOUP TODAY', 'YESTERDAY’S, IMPROVED', 1.9, 0.6, 5.1, 2.6, BACK + 0.03, 0, { bg: '#26352c', fg: '#f2ead2', trim: '#e3b13a' }, wood);
  mural(poster('#a8573f', '#f2ead2', 'FOUNDRY NINE', 'BOWLING NIGHT · EVERY THURSDAY', 'bolt'), 384, 0.95, 1.3, -7.6, 2.4, BACK, 0);
  sign('TAKE A SEAT', '', 1.7, 0.36, -5.9, 2.98, FRONT, Math.PI, { bg: '#55694a', fg: '#f2ead2', trim: '#e3b13a' }, wood);
  sign('BOOTS WIPED, PLEASE', '', 2.3, 0.36, 5.1, 2.98, FRONT, Math.PI, { bg: '#e3b13a', fg: '#26352c', trim: '#26352c' }, wood);
  k.curtain([std(0xd8c9a0, 0.8), olive], 16);

  for (const [x, z] of [[-5.2, 1.7], [-5.2, -0.9], [0.4, 1.7], [0.6, -0.8], [5, 1.6]] as const) k.panel(x, z, 0xffe4b8, 4.6);
  k.frontWall([-6.2, -3.7, 3.5, 6.2], 0xffe4b8);
  k.stockroom(8.5, -7.3, -3.7, 2.4);
  k.fitOut();
}

export function dressMarket(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, COUNTER_X);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const blue = std(0x2f6f78, 0.8);
  const cream = std(0xdcd2b2, 0.92);
  const white = std(0xe9e6dc, 0.8);
  const wood = std(0xa87a4c, 0.8);
  const crate = std(0xc79c66, 0.9);
  const steel = std(0x9ea4a4, 0.55, 0.35);
  const black = std(0x232225, 0.6);
  const red = std(0xb8332a, 0.7);
  const green = std(0x4f8a48, 0.85);
  const yellow = std(0xe3b13a, 0.75);
  k.shell(7, tiles('#c9bfa2', '#7f9a92', '#8d866f'), 1, [[blue, 0, 1.05], [white, 1.05, 1.15], [cream, 1.15, 3], [red, 3, 3.1], [cream, 3.1, CEIL]], cream);

  // the counter: sweets under the till, scales, a jar or two
  k.counter(COUNTER_Z, 3.4, blue, wood, white);
  if (!k.counterRack(COUNTER_Z + 0.2, 2.5, 0.72, ['box', 'tin'], wood, white)) mural(goods(8, 24, 3, ['box', 'tin', 'box']), 1024, 2.2, 0.66, COUNTER_X - 0.67, 0.52, COUNTER_Z + 0.4, -Math.PI / 2);
  k.register(COUNTER_X + 0.2, 1.11, COUNTER_Z - 1);
  box(white, 0.36, 0.14, 0.34, COUNTER_X, 1.18, COUNTER_Z + 0.2);
  box(steel, 0.32, 0.02, 0.38, COUNTER_X, 1.29, COUNTER_Z + 0.2);
  cyl(white, 0.13, 0.05, COUNTER_X + 0.05, 1.48, COUNTER_Z + 0.2, 'x', 20);
  box(red, 0.06, 0.09, 0.012, COUNTER_X - 0.0, 1.5, COUNTER_Z + 0.2);
  [red, yellow, green].forEach((m, i) => {
    const z = COUNTER_Z + 0.75 + i * 0.27;
    cyl(m, 0.085, 0.16, COUNTER_X - 0.3, 1.2, z, 'y', 14);
    cyl(clear(), 0.1, 0.26, COUNTER_X - 0.3, 1.24, z, 'y', 14);
    cyl(steel, 0.1, 0.03, COUNTER_X - 0.3, 1.385, z, 'y', 14);
  });
  const back = fixture('back_shelf');
  if (!k.display({ x: back.x, z: back.z, len: back.d, deep: back.w, h: 2.24, yaw: -Math.PI / 2, kinds: ['bottle', 'box', 'tin', 'bottle', 'box'], color: 0xa87a4c, trim: 0xe9e6dc })) {
    box(wood, back.w, 2.24, back.d, back.x, 1.18, back.z);
    mural(goods(21, 30, 5, ['bottle', 'box', 'tin', 'bottle', 'box']), 1536, back.d - 0.1, 2.05, back.x - back.w / 2 - 0.005, 1.2, back.z, -Math.PI / 2);
    for (let j = 0; j <= 5; j++) box(wood, 0.1, 0.03, back.d, back.x - back.w / 2 - 0.03, 0.18 + j * 0.41, back.z);
  }
  sign('TOBACCO · STAMPS', 'NO CREDIT. DON’T ASK.', 2.6, 0.5, 6.55, 2.75, back.z, -Math.PI / 2, { bg: '#b8332a', fg: '#f4ecd4', trim: '#e3b13a' }, wood);

  // glass-door coolers down the left wall
  const cool = fixture('cooler');
  const face = cool.x + cool.w / 2;
  if (!k.display({ x: cool.x - 0.02, z: cool.z, len: cool.d, deep: cool.w, h: 2.1, yaw: Math.PI / 2, kinds: ['bottle', 'bottle', 'tin', 'bottle', 'tin'], color: 0xe4e6e2, trim: 0x9ea4a4, doors: 5, ends: 'steel', seed: 1 })) {
    box(white, cool.w - 0.08, 2.1, cool.d, cool.x - 0.04, 1.11, cool.z);
    mural(goods(33, 33, 5, ['bottle', 'bottle', 'tin', 'bottle', 'tin']), 1536, cool.d - 0.16, 1.6, face - 0.07, 1.06, cool.z, Math.PI / 2, true);
    for (let i = 0; i <= 5; i++) box(steel, 0.08, 1.68, 0.06, face - 0.04, 1.06, cool.z - cool.d / 2 + 0.04 + i * ((cool.d - 0.08) / 5));
    for (const y of [0.22, 1.9]) box(steel, 0.08, 0.07, cool.d, face - 0.04, y, cool.z);
    for (let i = 0; i < 5; i++) box(black, 0.05, 0.4, 0.03, face + 0.01, 1.1, cool.z - cool.d / 2 + 0.18 + i * ((cool.d - 0.08) / 5));
  }
  box(white, 0.08, 0.42, 4.6, face - 0.08, 2.36, cool.z);
  k.lightBox(cool.x - 0.06, cool.z, cool.w - 0.16, 4.62, 0.46, 2.13, 0x2f6f78);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#2f6f78';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4ecd4';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.62)}px Arial`;
    ctx.fillText('COLD MILK  ·  SODA  ·  ICE', w / 2, h * 0.72, w * 0.9);
  }, 1536, 4.5, 0.34, face - 0.035, 2.36, cool.z, Math.PI / 2, true);
  light(0xcfeaf0, 1.4, 2.6, -5, 1.4, cool.z);

  // the aisle: groceries both sides, bread at the end
  const isl = fixture('aisle_shelf');
  box(red, isl.w, 0.05, isl.d + 0.04, isl.x, 1.49, isl.z);
  if (!k.display({ x: isl.x, z: isl.z, len: isl.d, deep: isl.w, h: 1.41, yaw: Math.PI / 2, kinds: ['tin', 'box', 'tin'], color: 0xdcd2b2, trim: 0xe9e6dc, both: true, ends: 'pegs', seed: 1 })) {
    box(cream, isl.w - 0.1, 1.42, isl.d, isl.x, 0.78, isl.z);
    for (const s of [-1, 1]) {
      mural(goods(44 + s, 24, 3, ['box', 'tin', 'tin']), 1536, isl.d - 0.08, 1.24, isl.x + s * (isl.w / 2 - 0.02), 0.82, isl.z, (s * Math.PI) / 2);
      for (let j = 0; j <= 3; j++) box(white, 0.12, 0.03, isl.d, isl.x + s * (isl.w / 2 - 0.02), 0.2 + j * 0.413, isl.z);
    }
  }
  const loaf = std(0xc48a48, 0.9);
  for (let i = 0; i < 9; i++) box(i % 4 === 2 ? wood : loaf, 0.22, 0.16, 0.36, isl.x - 0.28 + (i % 3) * 0.28, 1.6, isl.z - 1.2 + Math.floor(i / 3) * 0.45);
  for (let i = 0; i < 10; i++) { // a pyramid of tins at the front end
    const row = i < 4 ? 0 : i < 7 ? 1 : i < 9 ? 2 : 3;
    const n = 4 - row;
    const o = i - [0, 4, 7, 9][row];
    cyl(i % 2 ? red : yellow, 0.055, 0.13, isl.x + (o - (n - 1) / 2) * 0.13, 1.58 + row * 0.13, isl.z + 1.45, 'y', 12);
  }

  // fruit and vegetables in the left window, heaped in tilted crates
  const veg = fixture('produce');
  box(wood, veg.w, 0.5, veg.d, veg.x, 0.31, veg.z);
  box(green, veg.w + 0.02, 0.1, veg.d + 0.02, veg.x, 0.54, veg.z);
  const kinds: [color: number, r: number, price: string][] = [[0xe08a2c, 0.075, '5/$1'], [0xb8332a, 0.07, '49c'], [0x6fa03c, 0.11, '39c'], [0xe6c838, 0.06, '4/$1'], [0x8a5a34, 0.07, '19c']];
  const cw = veg.w / kinds.length;
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const r = rand(15);
  kinds.forEach(([color, size, price], i) => {
    const x = veg.x - veg.w / 2 + (i + 0.5) * cw;
    const mat = std(color, 0.75);
    for (const s of [-1, 1]) {
      box(crate, 0.03, 0.2, veg.d - 0.06, x + s * (cw / 2 - 0.03), 0.68, veg.z);
      box(crate, cw - 0.06, 0.2, 0.03, x, 0.68, veg.z + s * (veg.d / 2 - 0.04));
    }
    box(std(color, 0.9), cw - 0.1, 0.12, veg.d - 0.1, x, 0.66, veg.z);
    const nx = Math.floor((cw - 0.12) / (size * 1.9));
    const nz = Math.floor((veg.d - 0.12) / (size * 1.9));
    for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) {
      const m = new THREE.Mesh(ball, mat);
      const heap = 0.1 * (1 - ((c - (nz - 1) / 2) / (nz / 2)) ** 2);
      m.scale.setScalar(size * (0.92 + r() * 0.16));
      m.position.set(x + (a - (nx - 1) / 2) * size * 1.95, 0.73 + heap, veg.z + (c - (nz - 1) / 2) * size * 1.95);
      m.receiveShadow = true;
      group.add(m);
    }
    for (const s of [0, 1]) mural((ctx, w, h) => {
      ctx.fillStyle = '#f4ecd4';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#a32b22';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.7)}px Arial`;
      ctx.fillText(price, w / 2, h * 0.76, w * 0.9);
    }, 128, 0.36, 0.17, x, 0.62, veg.z + (s ? 1 : -1) * (veg.d / 2 + 0.02), s ? 0 : Math.PI);
  });

  // papers and magazines by the right window
  const news = fixture('news_rack');
  box(wood, news.w, 0.5, news.d, news.x, 0.31, news.z);
  box(wood, news.w, 0.84, 0.06, news.x, 0.5, news.z + news.d / 2 - 0.05);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) {
    const c = pick(LABELS, r());
    mural((ctx, w, h) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = c === '#e9e2cc' || c === '#e3b13a' ? '#2f2a25' : '#f4ecd4';
      ctx.fillRect(w * 0.08, h * 0.06, w * 0.84, h * 0.14);
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.56, w * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(w * 0.12, h * 0.86, w * 0.5, h * 0.05);
    }, 96, 0.28, 0.36, news.x - 0.88 + i * 0.35, 0.78 + j * 0.16, news.z + 0.1 + j * 0.1, Math.PI);
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) box(j % 2 ? white : cream, 0.42, 0.03, 0.3, news.x - 0.78 + i * 0.52, 0.575 + j * 0.03, news.z - 0.12);
  k.openSign(3.05);

  // walls: the shop's iron gate, prices of the week
  box(black, 3.1, 1.2, 0.08, -4.3, 2.35, BACK + 0.03);
  mural((ctx, w, h) => {
    neonText([['Iron Gate', '#ffc23c', 0.4, 0.5], ['MARKET', '#4ae0d0', 0.22, 0.8]])(ctx, w, h);
    ctx.strokeStyle = '#8fa0a4';
    ctx.lineWidth = 5;
    for (const x0 of [0.03, 0.87]) for (let i = 0; i < 4; i++) { // gate bars either side
      const x = w * (x0 + i * 0.033);
      ctx.beginPath();
      ctx.moveTo(x, h * 0.9);
      ctx.lineTo(x, h * 0.24);
      ctx.lineTo(x + 4, h * 0.12);
      ctx.stroke();
    }
  }, 768, 3, 1.1, -4.3, 2.35, BACK + 0.075, 0, true);
  light(0xffc070, 1.3, 5, -4.3, 2.2, STOCK_Z + 1.6);
  sign('THIS WEEK', 'BREAD .69 · EGGS .84 · MILK 1.09', 2.6, 0.62, 4.4, 2.55, BACK + 0.03, 0, { bg: '#e3b13a', fg: '#2f2a25', trim: '#a32b22' }, wood);
  if (!k.display({ x: -4.3, z: STOCK_Z + 0.31, len: 2.9, deep: 0.28, h: 1.2, y: 0.12, yaw: 0, kinds: ['tin', 'box', 'tin'], color: 0xa87a4c, trim: 0xe9e6dc })) mural(goods(71, 18, 3, ['tin', 'box', 'tin']), 1024, 2.9, 1.1, -4.3, 0.75, BACK + 0.04, 0);
  sign('FRESH TODAY', '', 1.8, 0.36, -4.4, 2.98, FRONT, Math.PI, { bg: '#4f8a48', fg: '#f4ecd4', trim: '#e3b13a' }, wood);
  sign('THANK YOU, NEIGHBOR', '', 2.4, 0.36, 5.1, 2.98, FRONT, Math.PI, { bg: '#2f6f78', fg: '#f4ecd4', trim: '#e3b13a' }, wood);
  k.curtain([std(0x8fb0a8, 0.7), std(0x7a9c95, 0.7)], 14);

  for (const [x, z] of [[-4.3, 1.7], [-4.3, -0.9], [0.4, 1.7], [0.5, -0.8], [4.6, 1.5]] as const) k.panel(x, z, 0xfff0d2, 4.4);
  k.frontWall([-5.2, -3.3, 3.3, 5.2], 0xfff0d2);
  k.stockroom(7, -5.8, -3.7, 2.4);
  k.fitOut();
}

/** Rows of liquor bottles seen face-on: tall, squat and long-necked, in glass colours */
export const bottles = (seed: number, cols: number, rows: number, back: string): Draw => (ctx, w, h) => {
  const r = rand(seed);
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, w, h);
  const rh = h / rows;
  const cw = w / cols;
  for (let j = 0; j < rows; j++) {
    const base = (j + 1) * rh - rh * 0.09;
    let glassy = '';
    let label = '';
    let kind = 0;
    for (let i = 0; i < cols; i++) {
      if (i % 3 === 0) { // each brand comes in a run of three
        glassy = pick(['#8a4a1c', '#2f5a34', '#c98a2e', '#dbe6e2', '#5a2430', '#b5642a', '#3c6f86'], r());
        label = pick(['#f4ecd4', '#1f1d22', '#b8332a', '#e3b13a'], r());
        kind = Math.floor(r() * 3);
      }
      const t = rh * [0.76, 0.6, 0.7][kind];
      const a = cw * [0.62, 0.84, 0.7][kind];
      const x = i * cw + (cw - a) / 2;
      const neck = [0.34, 0.26, 0.48][kind];
      ctx.fillStyle = glassy;
      ctx.fillRect(x, base - t * (1 - neck), a, t * (1 - neck));
      ctx.beginPath(); // shoulders
      ctx.moveTo(x, base - t * (1 - neck) + 1);
      ctx.lineTo(x + a * 0.34, base - t * (1 - neck * 0.55));
      ctx.lineTo(x + a * 0.66, base - t * (1 - neck * 0.55));
      ctx.lineTo(x + a, base - t * (1 - neck) + 1);
      ctx.fill();
      ctx.fillRect(x + a * 0.34, base - t, a * 0.32, t * neck);
      ctx.fillStyle = label === '#1f1d22' ? '#c79a3c' : '#2a2320';
      ctx.fillRect(x + a * 0.3, base - t, a * 0.4, t * 0.07);
      ctx.fillStyle = label;
      ctx.fillRect(x, base - t * 0.46, a, t * 0.3);
      ctx.fillStyle = label === '#f4ecd4' || label === '#e3b13a' ? '#7a2436' : '#f4ecd4';
      ctx.fillRect(x + a * 0.16, base - t * 0.36, a * 0.68, t * 0.06);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + a * 0.1, base - t * (0.96 - neck), a * 0.1, t * (0.94 - neck));
    }
    ctx.fillStyle = '#5a3c28';
    ctx.fillRect(0, base, w, rh * 0.09);
    ctx.fillStyle = '#f4ecd4';
    for (let i = 1; i < cols; i += 3) ctx.fillRect(i * cw + cw * 0.1, base + rh * 0.015, cw * 0.8, rh * 0.06);
  }
};

export function dressLiquor(group: THREE.Group, b: BuildingDef): void {
  const counter = counterX(b.id);
  const k = shopKit(group, b, STOCK_Z, counter);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const wood = std(0x7a5236, 0.75);
  const dark = std(0x4a3226, 0.75);
  const tan = std(0xd6b684, 0.9);
  const brass = std(0xc79a3c, 0.45, 0.45);
  const black = std(0x1d1c1f, 0.55);
  const steel = std(0xa4a8a9, 0.5, 0.45);
  const red = std(0xa8322a, 0.7);
  const white = std(0xe8e2d2, 0.8);
  const blue = std(0x2f5f86, 0.75);
  const yellow = std(0xe3b13a, 0.75);
  k.shell(5, tiles('#8a4a3c', '#c3a277', '#5c3428'), 1.1, [[dark, 0, 1.1], [brass, 1.1, 1.18], [tan, 1.18, CEIL]], tan);

  // the wall of whisky down the left side
  const shelf = fixture('wall_shelf');
  const face = shelf.x + shelf.w / 2;
  if (!k.display({ x: shelf.x, z: shelf.z, len: shelf.d, deep: shelf.w, h: 2.16, yaw: Math.PI / 2, kinds: ['bottle', 'bottle', 'bottle', 'bottle', 'bottle'], color: k.hex(wood), trim: k.hex(brass) })) {
    box(wood, shelf.w - 0.06, 2.16, shelf.d, shelf.x - 0.03, 1.14, shelf.z);
    mural(bottles(5, 36, 5, '#3a251a'), 2048, shelf.d - 0.12, 2, face - 0.05, 1.16, shelf.z, Math.PI / 2);
    for (let j = 0; j <= 5; j++) box(wood, 0.12, 0.035, shelf.d, face - 0.02, 0.16 + j * 0.4, shelf.z);
    for (let i = 0; i <= 3; i++) box(dark, 0.13, 2.16, 0.06, face - 0.02, 1.14, shelf.z - shelf.d / 2 + 0.03 + (i * (shelf.d - 0.06)) / 3);
  }
  box(dark, shelf.w, 0.1, shelf.d + 0.06, shelf.x, 2.27, shelf.z);
  sign('WHISKEY · RUM · GIN', '', 3.2, 0.4, -4.56, 2.72, shelf.z, Math.PI / 2, { bg: '#7a2436', fg: '#f4e2b4', trim: '#c79a3c' }, dark);

  // the counter, with the good stuff lit on the wall behind it
  k.counter(COUNTER_Z, 3.4, wood, dark, brass);
  for (const z of [-0.2, 0.7, 1.6, 2.5]) box(dark, 0.03, 0.6, 0.6, counter - 0.66, 0.52, z);
  k.register(counter + 0.15, 1.11, COUNTER_Z + 0.9);
  if (!k.display({ x: 4.47, z: COUNTER_Z, len: 3.2, deep: 0.3, h: 1.7, y: 1.3, yaw: -Math.PI / 2, kinds: ['bottle', 'bottle', 'bottle', 'bottle'], color: k.hex(wood), trim: k.hex(brass), seed: 1 })) {
    box(wood, 0.24, 1.7, 3.2, 4.5, 2.15, COUNTER_Z);
    mural(bottles(17, 24, 4, '#c98f3c'), 1536, 3.08, 1.58, 4.37, 2.15, COUNTER_Z, -Math.PI / 2, true);
    for (let j = 0; j <= 4; j++) box(dark, 0.14, 0.035, 3.2, 4.33, 1.36 + j * 0.395, COUNTER_Z);
  }
  light(0xffc070, 1.6, 2.6, 3.4, 2.2, COUNTER_Z);
  sign('ID, PLEASE', 'YES, YOU', 1.3, 0.42, 4.54, 3.3, COUNTER_Z, -Math.PI / 2, { bg: '#e8e2d2', fg: '#a8322a', trim: '#a8322a' }, dark);
  // miniatures, a tip jar, a bell
  for (let i = 0; i < 8; i++) {
    const z = COUNTER_Z - 1.45 + (i % 4) * 0.12;
    const x = counter - 0.35 + Math.floor(i / 4) * 0.13;
    cyl([red, blue, yellow, brass][i % 4], 0.035, 0.12, x, 1.17, z, 'y', 8);
    cyl([red, blue, yellow, brass][i % 4], 0.014, 0.06, x, 1.26, z, 'y', 6);
  }
  cyl(clear(), 0.08, 0.2, counter - 0.3, 1.21, COUNTER_Z - 0.3, 'y', 14);
  cyl(brass, 0.07, 0.05, counter - 0.3, 1.14, COUNTER_Z - 0.3, 'y', 14);
  cyl(steel, 0.07, 0.05, counter - 0.38, 1.13, COUNTER_Z + 0.25, 'y', 14);
  cyl(brass, 0.02, 0.03, counter - 0.38, 1.17, COUNTER_Z + 0.25, 'y', 8);

  // wine in tilted racks under the left window
  const wine = fixture('wine_bin');
  box(dark, wine.w, 0.1, wine.d, wine.x, 0.12, wine.z);
  for (const s of [-1, 1]) box(wood, 0.06, 0.8, wine.d, wine.x + s * (wine.w / 2 - 0.03), 0.47, wine.z);
  box(wood, wine.w, 0.05, wine.d, wine.x, 0.84, wine.z);
  const glassGreen = std(0x2f4a34, 0.35);
  const glassRed = std(0x5a2430, 0.35);
  for (let j = 0; j < 3; j++) {
    if (j) box(wood, wine.w - 0.1, 0.025, wine.d - 0.08, wine.x, 0.16 + j * 0.23, wine.z);
    for (let i = 0; i < 10; i++) {
      const x = wine.x - 0.84 + i * 0.187;
      const y = 0.24 + j * 0.23;
      const m = (i + j) % 3 ? glassGreen : glassRed;
      cyl(m, 0.062, 0.5, x, y, wine.z, 'z', 10);
      for (const s of [-1, 1]) cyl((i + j) % 2 ? red : brass, 0.03, 0.08, x, y, wine.z + s * 0.29, 'z', 8);
    }
  }
  for (let i = 0; i < 6; i++) { // a few stood on top, facing both ways
    const x = wine.x - 0.75 + i * 0.3;
    cyl(i % 2 ? glassRed : glassGreen, 0.05, 0.22, x, 0.98, wine.z, 'y', 12);
    cyl(i % 2 ? glassRed : glassGreen, 0.018, 0.12, x, 1.14, wine.z, 'y', 8);
    cyl(white, 0.052, 0.09, x, 0.97, wine.z, 'y', 12);
  }

  // cases of beer stacked in the right window
  const beer = fixture('beer_stack');
  const cases: [THREE.Material, string, string, string][] = [[red, '#a8322a', '#f4ecd4', 'GULL'], [blue, '#2f5f86', '#e3b13a', 'PIER 9'], [yellow, '#e3b13a', '#7a2436', 'BUOY']];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    if (j === 3 && (i === 0 || i === 3)) continue;
    const [mat, bg, ink, name] = cases[(i + j * 2) % 3];
    const x = beer.x - 0.705 + i * 0.47;
    const y = 0.07 + 0.14 + j * 0.275;
    box(mat, 0.45, 0.265, beer.d - 0.1, x, y, beer.z);
    const label: Draw = (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ink;
      ctx.fillRect(0, h * 0.12, w, h * 0.08);
      ctx.fillRect(0, h * 0.8, w, h * 0.08);
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.42)}px Arial`;
      ctx.fillText(name, w / 2, h * 0.65, w * 0.86);
    };
    for (const s of [-1, 1]) mural(label, 160, 0.44, 0.255, x, y, beer.z + s * (beer.d / 2 - 0.045), s > 0 ? 0 : Math.PI);
    if (i === (j === 3 ? 1 : 0)) mural(label, 192, beer.d - 0.12, 0.255, x - 0.23, y, beer.z, -Math.PI / 2); // the end the door sees
  }

  // walls: the shop's neon with a martini glass, a beer sign, a clock that says it is nearly time
  box(black, 2.5, 1.24, 0.08, -3.3, 2.5, BACK + 0.03);
  mural((ctx, w, h) => {
    neonText([['Last Call', '#ff6fb0', 0.34, 0.46]], '#ffc23c')(ctx, w, h);
    ctx.lineWidth = h * 0.028;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#4ae0d0';
    ctx.shadowColor = '#4ae0d0';
    ctx.shadowBlur = h * 0.06;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.74);
    ctx.lineTo(w * 0.42, h * 0.57);
    ctx.lineTo(w * 0.58, h * 0.57);
    ctx.lineTo(w * 0.5, h * 0.74);
    ctx.lineTo(w * 0.5, h * 0.87);
    ctx.moveTo(w * 0.45, h * 0.87);
    ctx.lineTo(w * 0.55, h * 0.87);
    ctx.stroke();
  }, 768, 2.4, 1.14, -3.3, 2.5, BACK + 0.075, 0, true);
  light(0xff8a70, 1.3, 4.5, -3.2, 2.3, STOCK_Z + 1.6);
  if (!k.display({ x: -3.35, z: STOCK_Z + 0.31, len: 2.4, deep: 0.28, h: 1.3, y: 0.13, yaw: 0, kinds: ['bottle', 'bottle', 'bottle'], color: k.hex(wood), trim: k.hex(brass), seed: 1 })) {
    mural(bottles(29, 15, 3, '#3a251a'), 1024, 2.3, 1.2, -3.35, 0.78, BACK + 0.09, 0);
    box(wood, 2.4, 1.3, 0.1, -3.35, 0.78, BACK + 0.03);
  }
  cyl(brass, 0.3, 0.06, 3.1, 2.75, BACK + 0.03, 'z', 28);
  cyl(glow(0xf2ead6, 0xf2e2bc, 0.1, 0.5), 0.26, 0.07, 3.1, 2.75, BACK + 0.03, 'z', 28);
  box(black, 0.03, 0.2, 0.02, 3.06, 2.83, BACK + 0.08).rotation.z = 0.35; // five to two
  box(black, 0.035, 0.14, 0.02, 3.15, 2.79, BACK + 0.08).rotation.z = -0.95;
  sign('WE CLOSE AT 2', 'WE MEAN IT', 1.7, 0.5, 3.3, 2, BACK + 0.03, 0, { bg: '#1d1c1f', fg: '#ffc23c', trim: '#c79a3c' }, brass);
  sign('COLD BEER', '', 1.5, 0.36, 3.4, 2.98, FRONT, Math.PI, { bg: '#2f5f86', fg: '#f4ecd4', trim: '#e3b13a' }, dark);
  k.openSign(-3.85, 0.95);
  k.curtain([std(0x7a2436, 0.9), std(0x64202f, 0.9)], 16);

  for (const [x, z] of [[-2.4, 1.8], [-2.4, -0.7], [1.2, 2.6], [1.2, -0.4]] as const) k.panel(x, z, 0xffdca4, 4.6);
  k.frontWall([-3.3, 3.3], 0xffdca4);
  k.stockroom(5, -3.8, -3.7, 2.4);
  k.fitOut();
}
