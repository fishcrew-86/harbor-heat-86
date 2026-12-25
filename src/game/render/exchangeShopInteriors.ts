import * as THREE from 'three';
import { DINER_BOOTH_Z, DINER_STOOL_Z, DINER_TABLES } from '../data/exchangeShops';
import type { BuildingDef } from '../data/types';
import type { Draw } from './interiorKit';
import { CEIL, covers, goods, neonText, pick, poster, rand, shopKit } from './shopInteriorKit';

/** Hand-dressed North Exchange shops: Flip Side Records, Rewind Video, Night Owl Mart and Sunrise Diner (shared parts: shopInteriorKit.ts). */
const STOCK_Z = -2.8;

export function dressRecords(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, 4.2);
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
  k.fitOut();
}

export function dressVideo(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, 4.2);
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
  k.fitOut();
}

export function dressDiner(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, 4.2);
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
    if (k.stool(3.15, z, 0.79, red)) continue;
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
    if (!k.booth(-9.5, z, 2.2, red)) {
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
    if (!k.table(x, z, 0.8, white)) {
      cyl(white, 0.52, 0.05, x, 0.775, z, 'y', 24);
      cyl(chrome, 0.53, 0.03, x, 0.76, z, 'y', 24);
      cyl(chrome, 0.05, 0.66, x, 0.4, z, 'y', 10);
      cyl(chrome, 0.26, 0.04, x, 0.09, z, 'y', 16);
    }
    condiments(x - 0.1, 0.8, z + 0.05);
    mug(x + 0.25, 0.8, z - 0.15 + i * 0.3);
    for (const s of [-1, 1]) {
      const cx = x + s * 0.95;
      if (k.chair(cx, z, (-s * Math.PI) / 2, teal)) continue;
      box(teal, 0.42, 0.07, 0.42, cx, 0.5, z);
      box(teal, 0.05, 0.34, 0.42, cx + s * 0.2, 0.8, z);
      for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) box(chrome, 0.03, 0.42, 0.03, cx + a, 0.27, z + b);
      for (const b of [-0.18, 0.18]) box(chrome, 0.03, 0.4, 0.03, cx + s * 0.2, 0.62, z + b);
    }
  });

  // the jukebox in the corner by the door
  const juke = fixture('jukebox');
  const jz = juke.z - juke.d / 2;
  if (!k.put('leisure_jukebox', juke.x, 0.065, juke.z + 0.04, Math.PI, [juke.w / 0.98, 1.04, juke.d / 0.84])) {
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
  }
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
  k.fitOut();
}

export function dressMart(group: THREE.Group, b: BuildingDef): void {
  const k = shopKit(group, b, STOCK_Z, 4.2);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const back = STOCK_Z + 0.24;
  const front = 6.55;
  const navy = std(0x2a3c66, 0.8);
  const orange = std(0xe07a2c, 0.8);
  const cream = std(0xe2dac2, 0.92);
  const white = std(0xece9e0, 0.75);
  const steel = std(0xa4a8a9, 0.5, 0.4);
  const black = std(0x1f1e22, 0.55);
  const red = std(0xbf352b, 0.65);
  const yellow = std(0xe8b83a, 0.7);
  const green = std(0x3f9a62, 0.8);
  const coffee = std(0x4a2f20, 0.6);
  const clear = new THREE.MeshStandardMaterial({ color: 0xcfe6ec, roughness: 0.4, transparent: true, opacity: 0.2, depthWrite: false });
  k.shell(8, (ctx, w, h) => { // speckled white tiles with a dark one now and then
    ctx.fillStyle = '#d9d5c8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3a4a72';
    ctx.fillRect(0, 0, w / 4, h / 4);
    ctx.fillRect(w / 2, h / 2, w / 4, h / 4);
    ctx.strokeStyle = '#a9a496';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) ctx.strokeRect((w / 4) * i, (h / 4) * j, w / 4, h / 4);
  }, 2, [[navy, 0, 1.05], [orange, 1.05, 1.2], [yellow, 1.2, 1.3], [cream, 1.3, CEIL]], cream);

  // glass-door coolers down the left wall
  const cool = fixture('cooler');
  const face = cool.x + cool.w / 2;
  if (!k.display({ x: cool.x - 0.02, z: cool.z, len: cool.d, deep: cool.w, h: 2.1, yaw: Math.PI / 2, kinds: ['bottle', 'tin', 'bottle', 'tin', 'bottle'], color: 0xe4e6e2, trim: 0xa4a8a9, doors: 6, ends: 'steel' })) {
    box(white, cool.w - 0.08, 2.1, cool.d, cool.x - 0.04, 1.11, cool.z);
    mural(goods(52, 39, 5, ['bottle', 'tin', 'bottle', 'tin', 'bottle']), 2048, cool.d - 0.16, 1.6, face - 0.07, 1.06, cool.z, Math.PI / 2, true);
    const door = (cool.d - 0.08) / 6;
    for (let i = 0; i <= 6; i++) box(steel, 0.08, 1.68, 0.06, face - 0.04, 1.06, cool.z - cool.d / 2 + 0.04 + i * door);
    for (const y of [0.22, 1.9]) box(steel, 0.08, 0.07, cool.d, face - 0.04, y, cool.z);
    for (let i = 0; i < 6; i++) box(black, 0.05, 0.4, 0.03, face + 0.01, 1.1, cool.z - cool.d / 2 + 0.18 + i * door);
  }
  box(white, 0.08, 0.46, 5.6, face - 0.08, 2.4, cool.z);
  k.lightBox(cool.x - 0.06, cool.z, cool.w - 0.16, 5.62, 0.5, 2.15, 0xbf352b);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#bf352b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4ecd4';
    ctx.textAlign = 'center';
    ctx.font = `italic bold ${Math.round(h * 0.66)}px Arial`;
    ctx.fillText('ICE COLD ALL NIGHT', w / 2, h * 0.73, w * 0.9);
  }, 1536, 5.5, 0.38, face - 0.035, 2.4, cool.z, Math.PI / 2, true);
  light(0xcfeaf0, 1.4, 2.6, -5.9, 1.4, cool.z);

  // the aisle: crisps and tins either side, cereal along the top
  const isl = fixture('aisle_shelf');
  if (!k.display({ x: isl.x, z: isl.z, len: isl.d, deep: isl.w, h: 1.32, yaw: Math.PI / 2, kinds: ['box', 'box', 'tin'], color: 0xe2dac2, trim: 0xece9e0, both: true, ends: 'pegs' })) {
    box(cream, isl.w - 0.1, 1.3, isl.d, isl.x, 0.72, isl.z);
      for (const s of [-1, 1]) {
      mural(goods(60 + s, 30, 3, ['box', 'box', 'tin']), 2048, isl.d - 0.08, 1.14, isl.x + s * (isl.w / 2 - 0.02), 0.76, isl.z, (s * Math.PI) / 2);
      for (let j = 0; j <= 3; j++) box(white, 0.12, 0.03, isl.d, isl.x + s * (isl.w / 2 - 0.02), 0.19 + j * 0.38, isl.z);
    }
    for (const s of [-1, 1]) mural(goods(66 + s, 7, 3, ['box', 'tin', 'box']), 512, isl.w - 0.14, 1.14, isl.x, 0.76, isl.z + s * (isl.d / 2 + 0.01), s > 0 ? 0 : Math.PI);
  }
  box(orange, isl.w, 0.05, isl.d + 0.04, isl.x, 1.4, isl.z);
  box(cream, 0.5, 0.28, isl.d - 0.3, isl.x, 1.55, isl.z);
  for (const s of [-1, 1]) {
    if (k.row('shop_boxes', isl.x, 1.425, isl.z, (s * Math.PI) / 2, isl.d - 0.3, { out: 0.33 })) continue;
    mural(goods(23 + s, 24, 1, ['box']), 1536, isl.d - 0.3, 0.34, isl.x + s * 0.256, 1.57, isl.z, (s * Math.PI) / 2);
    mural(goods(27 + s, 3, 1, ['box']), 256, 0.5, 0.34, isl.x, 1.57, isl.z + s * (isl.d / 2 - 0.144), s > 0 ? 0 : Math.PI);
  }

  // the counter: chocolate under the till, matches and lighters on top, cigarettes behind
  k.counter(1, 3.2, navy, white, orange);
  if (!k.counterRack(1, 2.4, 0.72, ['box', 'box'], navy, white)) mural(goods(9, 26, 3, ['box', 'box', 'box']), 1024, 2.3, 0.66, 3.52, 0.52, 1, -Math.PI / 2);
  k.register(4.35, 1.11, 0);
  box(black, 0.3, 0.3, 0.3, 4.05, 1.26, 1);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) box([red, yellow, green, orange][(i + j) % 4], 0.02, 0.06, 0.045, 3.89, 1.18 + j * 0.085, 0.9 + i * 0.066);
  cyl(clear, 0.11, 0.3, 3.95, 1.26, 1.6, 'y', 14);
  cyl(red, 0.09, 0.2, 3.95, 1.21, 1.6, 'y', 14);
  cyl(red, 0.115, 0.03, 3.95, 1.425, 1.6, 'y', 14);
  box(white, 0.3, 0.34, 0.34, 4.1, 1.28, 2.2);
  box(glow(0x3fae7a, 0x2fd08a, 0.7, 1), 0.02, 0.1, 0.22, 3.94, 1.36, 2.2); // the lottery machine
  const shelf = fixture('back_shelf');
  if (!k.display({ x: shelf.x, z: shelf.z, len: shelf.d, deep: shelf.w, h: 2.24, yaw: -Math.PI / 2, kinds: ['box', 'box', 'box', 'box', 'tin', 'box'], color: 0x2a3c66, trim: 0xece9e0, seed: 1 })) {
    box(navy, shelf.w, 2.24, shelf.d, shelf.x, 1.18, shelf.z);
    mural(goods(77, 34, 6, ['box', 'box', 'box', 'box', 'tin', 'box']), 2048, shelf.d - 0.1, 2.05, shelf.x - shelf.w / 2 - 0.005, 1.2, shelf.z, -Math.PI / 2);
    for (let j = 0; j <= 6; j++) box(white, 0.08, 0.025, shelf.d, shelf.x - shelf.w / 2 - 0.02, 0.18 + j * 0.342, shelf.z);
  }
  sign('CIGARETTES · FILM · ASPIRIN', 'EVERYTHING BUT SLEEP', 3.2, 0.52, 7.55, 2.8, shelf.z, -Math.PI / 2, { bg: '#2a3c66', fg: '#f4ecd4', trim: '#e8b83a' }, black);

  // slush, coffee and hot dogs along the right window
  const bar = fixture('drink_bar');
  const top = bar.h + 0.04;
  box(navy, bar.w, bar.h - 0.08, bar.d, bar.x, bar.h / 2, bar.z);
  box(white, bar.w + 0.04, 0.06, bar.d + 0.02, bar.x, bar.h, bar.z);
  box(orange, bar.w + 0.01, 0.07, bar.d + 0.01, bar.x, 0.8, bar.z);
  const slush: [THREE.Material, number][] = [[glow(0xd8382f, 0xd8382f, 0.35, 0.5), -1.45], [glow(0x2f8fd0, 0x2f8fd0, 0.35, 0.5), -1.05]];
  for (const [mat, dx] of slush) { // two tanks, turning
    const x = bar.x + dx;
    box(steel, 0.36, 0.2, 0.5, x, top + 0.1, bar.z);
    cyl(mat, 0.13, 0.4, x, top + 0.37, bar.z, 'z', 16);
    cyl(clear, 0.16, 0.46, x, top + 0.37, bar.z, 'z', 16);
    box(black, 0.34, 0.07, 0.48, x, top + 0.57, bar.z);
    box(black, 0.05, 0.12, 0.06, x, top + 0.22, bar.z - 0.28);
  }
  for (const dx of [-0.35, 0.05]) { // coffee pots
    const x = bar.x + dx;
    box(black, 0.34, 0.07, 0.42, x, top + 0.035, bar.z);
    box(black, 0.34, 0.42, 0.12, x, top + 0.25, bar.z + 0.16);
    box(steel, 0.34, 0.12, 0.42, x, top + 0.46, bar.z);
    cyl(coffee, 0.1, 0.16, x, top + 0.16, bar.z - 0.04, 'y', 14);
    cyl(dx < 0 ? orange : black, 0.075, 0.03, x, top + 0.26, bar.z - 0.04, 'y', 14);
  }
  for (let i = 0; i < 3; i++) cyl(white, 0.05, 0.3, bar.x + 0.42 + i * 0.13, top + 0.15, bar.z - 0.1, 'y', 12);
  box(steel, 0.72, 0.1, 0.5, bar.x + 1.25, top + 0.05, bar.z); // hot dogs on their rollers
  for (let i = 0; i < 6; i++) cyl(i % 2 ? std(0xa8482c, 0.6) : steel, i % 2 ? 0.032 : 0.022, 0.62, bar.x + 1.25, top + 0.13, bar.z - 0.19 + i * 0.075, 'x', 10);
  box(clear, 0.74, 0.3, 0.02, bar.x + 1.25, top + 0.26, bar.z - 0.25);
  box(red, 0.76, 0.08, 0.52, bar.x + 1.25, top + 0.44, bar.z);
  for (const s of [-1, 1]) box(steel, 0.03, 0.32, 0.4, bar.x + 1.25 + s * 0.36, top + 0.26, bar.z);

  // magazines and comics under the left window
  const mags = fixture('magazine_rack');
  box(navy, mags.w, 0.3, mags.d, mags.x, 0.21, mags.z);
  box(navy, mags.w, 0.8, 0.06, mags.x, 0.46, mags.z + mags.d / 2 - 0.04);
  for (let j = 0; j < 2; j++) {
    box(white, mags.w, 0.03, 0.2, mags.x, 0.37 + j * 0.24, mags.z - 0.12 + j * 0.2);
    mural(covers(81 + j, 11, 1, 'tape', '#2a3c66'), 1536, mags.w - 0.1, 0.4, mags.x, 0.58 + j * 0.26, mags.z - 0.04 + j * 0.2, Math.PI);
    box(navy, mags.w - 0.06, 0.42, 0.02, mags.x, 0.58 + j * 0.26, mags.z - 0.02 + j * 0.2);
  }

  // an arcade cabinet for the small hours
  const cab = fixture('arcade');
  const cx = cab.x - cab.w / 2;
  if (!k.put('leisure_cabinet_chase', cab.x, 0.065, cab.z, -Math.PI / 2, [cab.d / 0.81, 1, cab.w / 0.84])) {
    box(black, cab.w - 0.06, 0.9, cab.d - 0.08, cab.x, 0.5, cab.z);
    box(black, 0.5, 0.95, cab.d - 0.08, cab.x + 0.17, 1.4, cab.z);
    for (const s of [-1, 1]) box(orange, cab.w - 0.1, 0.94, 0.04, cab.x, 0.52, cab.z + s * (cab.d / 2 - 0.02));
    for (const s of [-1, 1]) box(orange, 0.56, 1, 0.04, cab.x + 0.16, 1.42, cab.z + s * (cab.d / 2 - 0.02));
    box(steel, 0.3, 0.05, cab.d - 0.1, cx + 0.18, 0.97, cab.z);
    cyl(red, 0.035, 0.05, cx + 0.16, 1.09, cab.z - 0.18, 'y', 10);
    cyl(steel, 0.01, 0.1, cx + 0.16, 1.03, cab.z - 0.18, 'y', 6);
    for (let i = 0; i < 2; i++) cyl(i ? yellow : red, 0.03, 0.03, cx + 0.16, 1, cab.z + 0.08 + i * 0.12, 'y', 10);
    mural((ctx, w, h) => { // a boat dodging buoys
      ctx.fillStyle = '#0b1030';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2f8fd0';
      ctx.fillRect(0, h * 0.62, w, h * 0.38);
      ctx.fillStyle = '#ffd75c';
      ctx.fillRect(w * 0.2, h * 0.52, w * 0.26, h * 0.1);
      ctx.fillRect(w * 0.28, h * 0.4, w * 0.1, h * 0.12);
      ctx.fillStyle = '#ff5a48';
      for (const [x, y] of [[0.62, 0.7], [0.8, 0.8], [0.5, 0.88]]) ctx.fillRect(w * x, h * y, w * 0.07, h * 0.07);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.round(h * 0.13)}px monospace`;
      ctx.fillText('HI 086400', w / 2, h * 0.17);
    }, 192, 0.6, 0.5, cab.x - 0.095, 1.36, cab.z, -Math.PI / 2, true);
    mural(neonText([['HARBOR RUN', '#ffc23c', 0.6, 0.7]]), 256, 0.64, 0.17, cab.x - 0.095, 1.75, cab.z, -Math.PI / 2, true);
  }

  // walls: the owl on its branch, the clock, what is on offer
  box(black, 4, 1.24, 0.08, -4.9, 2.42, back);
  mural((ctx, w, h) => {
    neonText([], '#e8b83a')(ctx, w, h);
    ctx.textAlign = 'center';
    ctx.shadowBlur = h * 0.08;
    ctx.shadowColor = ctx.fillStyle = '#ffc23c';
    ctx.font = `italic bold ${Math.round(h * 0.4)}px Georgia`;
    ctx.fillText('Night Owl', w * 0.63, h * 0.52, w * 0.6);
    ctx.shadowColor = ctx.fillStyle = '#4ae0d0';
    ctx.font = `bold ${Math.round(h * 0.17)}px Arial`;
    ctx.fillText('OPEN ALL NIGHT', w * 0.63, h * 0.78, w * 0.56);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#f4ecd4'; // the moon
    ctx.beginPath();
    ctx.arc(w * 0.17, h * 0.5, h * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4a2a'; // body, ears
    ctx.beginPath();
    ctx.ellipse(w * 0.17, h * 0.54, h * 0.2, h * 0.27, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w * 0.17 + s * h * 0.18, h * 0.21);
      ctx.lineTo(w * 0.17 + s * h * 0.17, h * 0.42);
      ctx.lineTo(w * 0.17 + s * h * 0.03, h * 0.3);
      ctx.fill();
    }
    ctx.fillStyle = '#d9b27c';
    ctx.beginPath();
    ctx.ellipse(w * 0.17, h * 0.64, h * 0.12, h * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffc23c';
      ctx.beginPath();
      ctx.arc(w * 0.17 + s * h * 0.085, h * 0.42, h * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#17131c';
      ctx.beginPath();
      ctx.arc(w * 0.17 + s * h * 0.085, h * 0.42, h * 0.036, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e07a2c';
    ctx.beginPath();
    ctx.moveTo(w * 0.17 - h * 0.03, h * 0.47);
    ctx.lineTo(w * 0.17 + h * 0.03, h * 0.47);
    ctx.lineTo(w * 0.17, h * 0.54);
    ctx.fill();
    ctx.fillStyle = '#4a2f20';
    ctx.fillRect(w * 0.06, h * 0.79, w * 0.22, h * 0.045);
  }, 1024, 3.9, 1.14, -4.9, 2.42, back + 0.045, 0, true);
  light(0xffc070, 1.4, 5.5, -4.9, 2.2, STOCK_Z + 1.7);
  if (!k.display({ x: -4.6, z: STOCK_Z + 0.31, len: 3.9, deep: 0.28, h: 1.24, y: 0.16, yaw: 0, kinds: ['box', 'tin', 'box'], color: 0xece9e0, trim: 0xe07a2c })) {
    mural(goods(91, 24, 3, ['box', 'tin', 'box']), 1536, 3.9, 1.15, -4.6, 0.78, back + 0.06, 0);
    box(white, 4, 1.24, 0.1, -4.6, 0.78, back);
  }
  cyl(black, 0.33, 0.06, 2.9, 2.7, back, 'z', 28);
  cyl(glow(0xf4f0e2, 0xf4e8c8, 0.1, 0.5), 0.29, 0.07, 2.9, 2.7, back, 'z', 28);
  box(black, 0.03, 0.22, 0.02, 2.9, 2.8, back + 0.045);
  box(black, 0.15, 0.035, 0.02, 2.97, 2.7, back + 0.045);
  sign('2 HOT DOGS 99c', 'NO REFUNDS', 2.5, 0.66, 5.1, 2.6, back, 0, { bg: '#7a1f1a', fg: '#f4ecd4', trim: '#e8b83a' }, black);
  mural(poster('#e07a2c', '#1f1e22', 'SLUSH', 'TWO COLORS', 'bolt'), 384, 0.9, 1.2, 7.05, 2.1, back + 0.03, 0);
  sign('READ IT, BUY IT', '', 2, 0.36, -6, 2.98, front, Math.PI, { bg: '#2a3c66', fg: '#f4ecd4', trim: '#e8b83a' }, black);
  sign('HOT COFFEE', '', 1.8, 0.36, 5.6, 2.98, front, Math.PI, { bg: '#bf352b', fg: '#f4ecd4', trim: '#e8b83a' }, black);
  k.openSign(-3.6, 1.2);
  k.curtain([std(0xe07a2c, 0.85), std(0xe2dac2, 0.85)], 14);

  for (const [x, z] of [[-5.4, 2.4], [-5.4, -0.6], [0.4, 2.6], [0.4, -0.2], [5.6, 2.6], [5.6, -0.6]] as const) k.panel(x, z, 0xf6f0dc, 4.2);
  k.frontWall([-6, -3.6, 3.6, 6], 0xf6f0dc);
  k.stockroom(8);
  k.fitOut();
}
