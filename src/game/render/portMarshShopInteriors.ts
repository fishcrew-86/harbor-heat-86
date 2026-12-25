import * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { clock, mug, neon, tackleWall, type Kit } from './docksShopInteriors';
import type { Draw } from './interiorKit';
import { boards, bottles, clear, tiles } from './oldTownShopInteriors';
import type { StockKind } from './shopArt';
import { CEIL, covers, goods, neonText, poster, rand, shopKit } from './shopInteriorKit';

/** Hand-dressed port and marsh shops: Dockgate Mini Mart, Longshore Lunch, Marsh Road Gas and Reedline Bait & Tackle (shared parts: shopInteriorKit.ts). */
const COUNTER_Z = 1;
const COUNTER_D = 3.2;
const IN = Math.PI / 2; // the way things on the left wall face; on the right wall it is -IN

/** Ceiling lights in two rows and one over the clerk. Far enough from the walls that none flares, and too short to reach the awning. */
function ceiling(k: Kit, xs: number[], zs: number[], clerk: number, color: number, power: number, reach: number) {
  for (const x of xs) for (const z of zs) k.panel(x, z, color, power, 1.15, 0.55, reach);
  k.panel(clerk, COUNTER_Z, color, power * 0.8, 1.15, 0.55, reach);
}

/** A tall shelf behind the counter: painted stock, real ledges, and a poster on the end that faces the window */
function backShelf(k: Kit, body: THREE.Material, seed: number, kinds: readonly StockKind[], end: Draw) {
  const p = k.fixture('back_shelf');
  const face = p.x - p.w / 2;
  const rows = kinds.length;
  const stock = goods(seed, 26, rows, [...kinds]);
  if (k.display({ x: p.x, z: p.z, len: p.d, deep: p.w, h: 2.14, yaw: -IN, kinds, color: k.hex(body), trim: 0xb8332a, seed })) {
    k.mural(end, 256, p.w - 0.16, 1.7, p.x, 1.2, p.z + p.d / 2 + 0.03, 0);
    return;
  }
  k.box(body, p.w - 0.04, 2.14, p.d, p.x + 0.02, 1.13, p.z);
  k.mural(stock, 1536, p.d - 0.1, 2, face + 0.03, 1.16, p.z, -IN);
  for (let j = 0; j <= rows; j++) k.box(body, 0.1, 0.035, p.d, face + 0.03, 0.16 + (j * 2) / rows, p.z);
  k.mural(end, 256, p.w - 0.1, 1.9, p.x + 0.02, 1.15, p.z + p.d / 2 + 0.006, 0);
}

/** A price board: a heading and rows of [name, price] in one or two columns */
const priceBoard = (bg: string, head: string, ink: string, title: string, rows: readonly (readonly [string, string])[], cols = 1): Draw => (ctx, w, h) => {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = head;
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.round(h * 0.16)}px Georgia`;
  ctx.fillText(title, w / 2, h * 0.2, w * 0.9);
  const per = Math.ceil(rows.length / cols);
  ctx.fillStyle = ink;
  ctx.font = `bold ${Math.round((h * 0.46) / per)}px Arial`;
  rows.forEach(([name, price], i) => {
    const x = Math.floor(i / per) / cols;
    const y = h * (0.28 + ((i % per) + 0.72) * (0.68 / per));
    ctx.textAlign = 'left';
    ctx.fillText(name, w * (x + 0.05), y, (w / cols) * 0.62);
    ctx.textAlign = 'right';
    ctx.fillText(price, w * (x + 1 / cols - 0.05), y);
  });
};

/** A hard hat, brim and all */
function hardHat(group: THREE.Group, k: Kit, mat: THREE.Material, x: number, y: number, z: number) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  dome.position.set(x, y, z);
  dome.scale.set(1, 0.95, 1.15);
  group.add(dome);
  k.cyl(mat, 0.165, 0.018, x, y + 0.008, z, 'y', 18);
  k.box(mat, 0.035, 0.03, 0.26, x, y + 0.125, z);
}

/* ------------------------------------------------------------------ Dockgate Mini Mart */

export function dressDockgate(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const back = -1.79;
  const k = shopKit(group, b, -2, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const amber = std(0xd9962e, 0.8);
  const teal = std(0x2f5f66, 0.82);
  const cream = std(0xd3cab0, 0.92);
  const white = std(0xe9e6dc, 0.8);
  const steel = std(0x9ea4a4, 0.55, 0.35);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const black = std(0x232225, 0.6);
  const red = std(0xb8332a, 0.7);
  const yellow = std(0xe8bd2e, 0.6);
  const crust = std(0xc98a4a, 0.85);
  k.shell(7, tiles('#cbbf9f', '#a9a289', '#8b8470'), 1, [[teal, 0, 1.05], [amber, 1.05, 1.25], [cream, 1.25, CEIL]], cream);

  // glass-door coolers down the left wall
  const cool = fixture('cooler');
  const face = cool.x + cool.w / 2;
  if (!k.display({ x: cool.x - 0.02, z: cool.z, len: cool.d, deep: cool.w, h: 2.1, yaw: IN, kinds: ['bottle', 'tin', 'bottle', 'tin', 'bottle'], color: 0xe4e6e2, trim: 0xa4a9aa, doors: 5, ends: 'steel' })) {
    box(white, cool.w - 0.08, 2.1, cool.d, cool.x - 0.04, 1.11, cool.z);
    mural(goods(57, 30, 5, ['bottle', 'tin', 'bottle', 'tin', 'bottle']), 1536, cool.d - 0.16, 1.6, face - 0.07, 1.06, cool.z, IN);
    for (let i = 0; i <= 5; i++) box(steel, 0.08, 1.68, 0.06, face - 0.04, 1.06, cool.z - cool.d / 2 + 0.04 + i * ((cool.d - 0.08) / 5));
    for (const y of [0.22, 1.9]) box(steel, 0.08, 0.07, cool.d, face - 0.04, y, cool.z);
    for (let i = 0; i < 5; i++) box(black, 0.05, 0.4, 0.03, face + 0.01, 1.1, cool.z - cool.d / 2 + 0.18 + i * ((cool.d - 0.08) / 5));
  }
  light(0xcfeaf0, 1.2, 2.4, -5, 1.4, cool.z);
  sign('COLD POP · COLD MILK', '', 3, 0.42, -6.55, 2.62, cool.z, IN, { bg: '#2f5f66', fg: '#f4ecd4', trim: '#e0a030' }, steel);

  // one aisle of tins and boxes, thermos flasks along the top
  const isle = fixture('aisle_shelf');
  box(amber, isle.w, 0.05, isle.d + 0.04, isle.x, 1.45, isle.z);
  const stocked = k.display({ x: isle.x, z: isle.z, len: isle.d, deep: isle.w, h: 1.37, yaw: IN, kinds: ['tin', 'box', 'tin'], color: 0xe4ddc8, trim: k.hex(amber), both: true });
  if (!stocked) box(white, isle.w - 0.1, 1.38, isle.d, isle.x, 0.76, isle.z);
  if (!stocked) for (const s of [-1, 1]) {
    mural(goods(91 + s, 18, 3, ['tin', 'box', 'tin']), 1280, isle.d - 0.08, 1.22, isle.x + s * (isle.w / 2 - 0.02), 0.8, isle.z, s * IN);
    for (let j = 0; j <= 3; j++) box(white, 0.12, 0.03, isle.d, isle.x + s * (isle.w / 2 - 0.02), 0.19 + j * 0.407, isle.z);
  }
  mural(poster('#d9962e', '#26343a', 'SHIFT SNACKS', 'EAT STANDING UP', 'bolt'), 256, 0.84, 1.3, isle.x, 0.78, isle.z + isle.d / 2 + 0.03, 0);
  for (let i = 0; i < 7; i++) {
    const z = isle.z - 1.2 + i * 0.4;
    cyl([red, teal, yellow][i % 3], 0.07, 0.24, isle.x + (i % 2 ? 0.2 : -0.2), 1.6, z, 'y', 14);
    cyl(chrome, 0.055, 0.08, isle.x + (i % 2 ? 0.2 : -0.2), 1.76, z, 'y', 14);
  }

  // the left window: hard hats, gloves and boots for whoever forgot theirs
  const gear = fixture('work_gear');
  box(teal, gear.w, 0.74, gear.d, gear.x, 0.43, gear.z);
  box(amber, gear.w + 0.04, 0.05, gear.d + 0.02, gear.x, 0.825, gear.z);
  sign('FORGOT YOUR HARD HAT?', 'YOUR HEAD, YOUR MONEY', 2.6, 0.46, gear.x, 0.46, gear.z - gear.d / 2 - 0.01, Math.PI, { bg: '#e0a030', fg: '#26343a', trim: '#26343a' }, black);
  [yellow, white, red, yellow, amber].forEach((m, i) => hardHat(group, k, m, gear.x - 1.3 + i * 0.4, 0.85, gear.z + (i % 2 ? 0.05 : -0.04)));
  for (let i = 0; i < 2; i++) for (const s of [-1, 1]) { // boots
    const x = gear.x + 0.78 + i * 0.44 + s * 0.09;
    box([black, crust][i], 0.12, 0.26, 0.14, x, 0.98, gear.z + 0.06);
    box([black, crust][i], 0.12, 0.1, 0.28, x, 0.9, gear.z);
  }

  // the counter: till, scratch tickets, lighters
  k.counter(COUNTER_Z, COUNTER_D, teal, cream, amber);
  if (!k.counterRack(COUNTER_Z + 0.2, 2.3, 0.7, ['box', 'box'], teal, cream)) mural(goods(12, 22, 2, ['box', 'box']), 1024, 2.2, 0.5, cx - 0.67, 0.58, COUNTER_Z + 0.3, -IN);
  k.register(cx + 0.15, 1.11, 0);
  box(black, 0.6, 0.06, 0.9, cx - 0.2, 1.14, 1.2);
  for (let i = 0; i < 4; i++) box([red, yellow, teal, white][i], 0.5, 0.02, 0.18, cx - 0.2, 1.18, 0.87 + i * 0.22);
  for (let i = 0; i < 8; i++) cyl([red, yellow, teal, amber][i % 4], 0.022, 0.09, cx - 0.45 + (i % 2) * 0.09, 1.155, 1.85 + Math.floor(i / 2) * 0.08, 'y', 8);
  cyl(clear(), 0.11, 0.28, cx, 1.25, 2.25, 'y', 16);
  cyl(red, 0.095, 0.18, cx, 1.21, 2.25, 'y', 16);
  cyl(chrome, 0.11, 0.03, cx, 1.4, 2.25, 'y', 16);
  backShelf(k, white, 29, ['box', 'tin', 'box', 'bottle', 'box'], poster('#2f5f66', '#f0dfb0', 'SMOKES', 'BATTERIES · FILM', 'city'));
  sign('TOBACCO · FILM · FUSES', '', 2.8, 0.4, 6.55, 2.62, 1, -IN, { bg: '#b8332a', fg: '#f4ecd4', trim: '#e0a030' }, steel);

  // hot dogs, frozen slush and coffee under the right window
  const bar = fixture('hot_bar');
  box(teal, bar.w, 0.84, bar.d, bar.x, 0.49, bar.z);
  box(chrome, bar.w + 0.04, 0.05, bar.d + 0.02, bar.x, 0.93, bar.z);
  box(steel, 0.8, 0.1, 0.44, bar.x + 0.66, 1.0, bar.z);
  for (let i = 0; i < 6; i++) cyl(i % 2 ? std(0xa84a34, 0.6) : chrome, i % 2 ? 0.03 : 0.024, i % 2 ? 0.6 : 0.74, bar.x + 0.66, 1.075, bar.z - 0.17 + i * 0.068, 'x', 10);
  box(clear(), 0.82, 0.3, 0.46, bar.x + 0.66, 1.2, bar.z);
  ([[0x2f8fd0, -0.92], [0xd8342e, -0.54]] as const).forEach(([c, x]) => {
    box(black, 0.32, 0.14, 0.4, bar.x + x, 1.02, bar.z);
    box(glow(c, c, 0.35, 0.4), 0.26, 0.34, 0.32, bar.x + x, 1.26, bar.z);
    box(black, 0.32, 0.08, 0.4, bar.x + x, 1.47, bar.z);
    cyl(chrome, 0.02, 0.07, bar.x + x, 1.08, bar.z - 0.22, 'y', 8);
  });
  cyl(chrome, 0.13, 0.36, bar.x - 0.08, 1.14, bar.z, 'y', 18);
  cyl(black, 0.14, 0.04, bar.x - 0.08, 1.33, bar.z, 'y', 18);

  neon(k, -4.5, 2.45, 2.9, 1.05, neonText([['Dockgate', '#ffc23c', 0.42, 0.5], ['LAST STOP BEFORE THE SHIPS', '#4ae0d0', 0.15, 0.8]]), 0xffc870, back);
  mural(poster('#b8332a', '#f4ecd4', 'LOAD NIGHT', 'BRING A FRIEND WHO LIFTS', 'city'), 384, 0.9, 1.05, -5.6, 1.3, back + 0.005, 0);
  mural(poster('#2f5f66', '#f0c04a', 'PORT PICNIC', 'SUNDAY · BRING BUNS', 'sun'), 384, 0.9, 1.05, -3.5, 1.3, back + 0.005, 0);
  clock(k, amber, 3.1, 2.7, back);
  sign('TRUCKERS WELCOME', 'TRUCKS STAY OUTSIDE', 2.2, 0.6, 5.1, 2.6, back + 0.03, 0, { bg: '#26343a', fg: '#ffc23c', trim: '#e0a030' }, steel);
  mural((ctx, w, h) => { // which ship is on which berth
    priceBoard('#1f2b30', '#ffc23c', '#d8e2d8', 'BERTHS TODAY', [['1  Coral Anne', 'IN'], ['2  Big Rosalie', 'LATE'], ['3  Star of Tampa', 'OUT'], ['4  Don’t ask', '—']])(ctx, w, h);
  }, 512, 1.5, 0.95, 5.1, 1.62, back + 0.005, 0);
  sign('GATE PASS READY?', '', 2, 0.36, -4.6, 2.98, 4.55, Math.PI, { bg: '#e0a030', fg: '#26343a', trim: '#26343a' }, steel);
  sign('WIPE YOUR BOOTS', '', 1.9, 0.36, 5, 2.98, 4.55, Math.PI, { bg: '#2f5f66', fg: '#f4ecd4', trim: '#e0a030' }, steel);
  k.openSign(-5.6, 1.05);
  k.curtain([amber, std(0xc48526, 0.85)], 16);
  ceiling(k, [-4.6, 0.4], [1.8, 0], 5, 0xffeccc, 4.6, 3.6);
  k.frontWall([-4.8, -2.8, 3, 5], 0xffeccc);
  k.stockroom(7, 5.75, -3.7, 1.8);
  k.fitOut();
}

/* ------------------------------------------------------------------ Longshore Lunch */

export function dressLongshore(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const back = -1.79;
  const k = shopKit(group, b, -2, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const green = std(0x3f7f58, 0.8);
  const deep = std(0x274a38, 0.8);
  const cream = std(0xd6ceae, 0.92);
  const white = std(0xece8da, 0.78);
  const wood = std(0xa5784a, 0.78);
  const steel = std(0xa4a9aa, 0.5, 0.4);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const black = std(0x222225, 0.6);
  const red = std(0xb8332a, 0.7);
  const yellow = std(0xe3b13a, 0.7);
  const blue = std(0x35577c, 0.8);
  const crust = std(0xc98f50, 0.85);
  k.shell(7, tiles('#a8b69a', '#ddd6bd', '#8c927c'), 1.1, [[green, 0, 1.2], [deep, 1.2, 1.29], [cream, 1.29, CEIL]], cream);

  // one long table, a bench either side, and lunch half eaten on it
  const table = fixture('long_table');
  box(wood, table.w, 0.06, table.d, table.x, 0.77, table.z);
  for (const s of [-1, 1]) {
    box(deep, 0.7, 0.7, 0.08, table.x, 0.4, table.z + s * (table.d / 2 - 0.4));
    const bench = fixture(s < 0 ? 'bench_a' : 'bench_b');
    box(wood, bench.w, 0.06, bench.d, bench.x, 0.47, bench.z);
    for (const e of [-1, 1]) box(deep, 0.3, 0.4, 0.07, bench.x, 0.25, bench.z + e * (bench.d / 2 - 0.35));
  }
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1;
    const z = table.z - 1.3 + i * 0.5;
    const x = table.x + s * 0.22;
    box([green, red, blue][i % 3], 0.3, 0.02, 0.4, x, 0.81, z); // a canteen tray
    cyl(white, 0.12, 0.015, x, 0.828, z - 0.05, 'y', 16);
    if (i % 3 === 0) for (const o of [-0.045, 0.045]) box(crust, 0.08, 0.07, 0.15, x + o, 0.87, z - 0.05);
    else if (i % 3 === 1) {
      cyl(white, 0.08, 0.06, x, 0.865, z - 0.05, 'y', 16);
      cyl(std(0xa8442c, 0.6), 0.068, 0.006, x, 0.896, z - 0.05, 'y', 16);
    } else {
      box(std(0x7a4a30, 0.8), 0.13, 0.04, 0.09, x - 0.03, 0.855, z - 0.07);
      cyl(yellow, 0.05, 0.03, x + 0.05, 0.85, z, 'y', 10);
    }
    mug(k, x + 0.07, 0.82, z + 0.13, white);
  }
  for (const z of [-0.4, 1.35]) {
    cyl(red, 0.03, 0.18, table.x, 0.89, table.z + z, 'y', 10);
    cyl(yellow, 0.03, 0.18, table.x, 0.89, table.z + z + 0.09, 'y', 10);
  }

  // pegs on the left wall: work jackets under hard hats
  box(wood, 0.05, 0.12, 4.2, -6.54, 1.95, 0.9);
  [red, yellow, blue, green, yellow].forEach((m, i) => {
    const z = -0.9 + i * 0.9;
    cyl(chrome, 0.015, 0.16, -6.45, 1.95, z, 'x', 8);
    if (i !== 2) {
      const coat = [blue, std(0x6a5a3c, 0.9), red, std(0x4a4f52, 0.9), blue][i];
      box(coat, 0.13, 0.92, 0.36, -6.45, 1.42, z);
      for (const s of [-1, 1]) box(coat, 0.11, 0.78, 0.1, -6.45, 1.46, z + s * 0.25).rotation.x = s * -0.16;
      box(yellow, 0.135, 0.05, 0.365, -6.45, 1.2, z);
      box(black, 0.135, 0.88, 0.012, -6.449, 1.42, z); // the zip
    }
    hardHat(group, k, m, -6.4, 2.03, z);
  });
  sign('YOUR MOTHER DOESN’T WORK HERE', 'SHE WORKS CRANE FOUR', 3.2, 0.6, -6.55, 2.75, 0.9, IN, { bg: '#274a38', fg: '#f0e6c4', trim: '#e3b13a' }, wood);

  // trays, forks and water under the left window
  const trays = fixture('tray_stand');
  box(green, trays.w, 0.8, trays.d, trays.x, 0.47, trays.z);
  box(chrome, trays.w + 0.04, 0.04, trays.d + 0.02, trays.x, 0.885, trays.z);
  for (let i = 0; i < 9; i++) box([green, red, blue][i % 3], 0.5, 0.018, 0.38, trays.x - 0.9, 0.915 + i * 0.022, trays.z);
  for (let i = 0; i < 3; i++) {
    cyl(steel, 0.07, 0.16, trays.x - 0.4 + i * 0.2, 0.985, trays.z, 'y', 12);
    for (let j = 0; j < 4; j++) cyl(chrome, 0.008, 0.2, trays.x - 0.43 + i * 0.2 + (j % 2) * 0.05, 1.08, trays.z - 0.02 + Math.floor(j / 2) * 0.04, 'y', 5);
  }
  cyl(yellow, 0.17, 0.42, trays.x + 0.45, 1.115, trays.z, 'y', 20);
  cyl(red, 0.18, 0.07, trays.x + 0.45, 1.36, trays.z, 'y', 20);
  for (let i = 0; i < 6; i++) cyl(white, 0.045, 0.1, trays.x + 0.82 + (i % 3) * 0.12, 0.955, trays.z - 0.07 + Math.floor(i / 3) * 0.14, 'y', 10);

  // the counter is a steam table: pans under a sneeze guard, a rail to slide a tray on
  k.counter(COUNTER_Z, COUNTER_D, green, steel, deep);
  for (const y of [0.86, 0.9]) cyl(chrome, 0.02, 3, cx - 0.72 - (y - 0.86), y, COUNTER_Z, 'z', 8);
  k.register(cx + 0.15, 1.11, -0.25);
  ([0x9a4a2a, 0xe0c890, 0x5f8a3c, 0xc98a3a] as const).forEach((c, i) => {
    const z = 0.55 + i * 0.5;
    box(chrome, 0.62, 0.05, 0.46, cx + 0.05, 1.125, z);
    box(std(c, 0.65), 0.54, 0.05, 0.38, cx + 0.05, 1.14, z);
    const r = rand(70 + i);
    for (let j = 0; j < 9; j++) box(std(c, 0.7), 0.09, 0.05, 0.08, cx - 0.14 + r() * 0.38, 1.18, z - 0.14 + r() * 0.28).rotation.y = r() * 3;
    cyl(steel, 0.012, 0.34, cx + 0.24, 1.28, z + 0.1, 'y', 6).rotation.z = -0.5;
  });
  for (const z of [0.3, 2.3]) box(chrome, 0.03, 0.42, 0.03, cx - 0.42, 1.32, z);
  box(clear(), 0.02, 0.32, 2.02, cx - 0.42, 1.4, 1.3);
  box(chrome, 0.3, 0.03, 2.06, cx - 0.3, 1.54, 1.3);

  // the galley: pots on the range under a hood
  const range = fixture('galley');
  box(steel, range.w, 0.9, range.d, range.x, 0.51, range.z);
  box(chrome, range.w + 0.02, 0.05, range.d + 0.02, range.x, 0.98, range.z);
  for (let i = 0; i < 3; i++) {
    box(black, 0.03, 0.5, 0.95, range.x - range.w / 2, 0.52, range.z - 1.2 + i * 1.2);
    box(chrome, 0.05, 0.03, 0.8, range.x - range.w / 2 - 0.02, 0.8, range.z - 1.2 + i * 1.2);
  }
  ([[0.24, 0.42, -0.3], [0.2, 0.3, 0.35], [0.24, 0.36, 1.05]] as const).forEach(([r, h, z], i) => {
    cyl(black, r + 0.03, 0.03, range.x, 1.02, z, 'y', 18);
    cyl(i === 1 ? red : steel, r, h, range.x, 1.035 + h / 2, z, 'y', 20);
    cyl(chrome, r + 0.01, 0.025, range.x, 1.045 + h, z, 'y', 20);
    cyl(black, 0.03, 0.04, range.x, 1.08 + h, z, 'y', 8);
  });
  for (let i = 0; i < 10; i++) cyl(white, 0.13, 0.016, range.x, 1.015 + i * 0.018, 1.75, 'y', 16);
  for (let i = 0; i < 6; i++) box(crust, 0.26, 0.11, 0.12, range.x - 0.1 + Math.floor(i / 3) * 0.02, 1.065 + Math.floor(i / 3) * 0.11, 2.2 + (i % 3) * 0.14);
  box(steel, 0.8, 0.4, 2, range.x + 0.05, 2.72, 0.35);
  box(chrome, 0.84, 0.06, 2.04, range.x + 0.05, 2.52, 0.35);
  box(steel, 0.45, CEIL - 2.9, 0.6, range.x + 0.15, (CEIL + 2.9) / 2, 0.35);
  box(black, 0.06, 1, 1.5, 6.55, 2.3, 2.3);
  mural(priceBoard('#23382d', '#ffc23c', '#efe8d0', 'TODAY’S PLATE', [['Meatloaf', '2.60'], ['Crane stew', '2.10'], ['Ham on rye', '1.75'], ['Seconds', 'no'], ['Coffee', '.35']]), 768, 1.42, 0.92, 6.51, 2.3, 2.3, -IN, true);

  // lost lunch pails in the right window
  const pails = fixture('pail_shelf');
  box(wood, pails.w, 0.05, pails.d, pails.x, 0.97, pails.z);
  box(wood, pails.w, 0.05, pails.d, pails.x, 0.5, pails.z);
  for (const s of [-1, 1]) box(wood, 0.06, 0.94, pails.d, pails.x + s * (pails.w / 2 - 0.03), 0.52, pails.z);
  box(deep, pails.w, 0.94, 0.03, pails.x, 0.52, pails.z + pails.d / 2 - 0.02);
  for (const y of [0.53, 1.0]) for (let i = 0; i < 5; i++) {
    const m = [red, black, blue, green, yellow][(i + (y > 0.8 ? 2 : 0)) % 5];
    const x = pails.x - 0.92 + i * 0.46;
    box(m, 0.36, 0.18, 0.2, x, y + 0.09, pails.z);
    cyl(m, 0.1, 0.36, x, y + 0.18, pails.z, 'x', 16);
    for (const s of [-1, 1]) box(chrome, 0.03, 0.05, 0.02, x + s * 0.1, y + 0.17, pails.z - 0.105);
    box(black, 0.14, 0.02, 0.03, x, y + 0.305, pails.z);
  }

  neon(k, -4.6, 2.5, 2.9, 1.05, neonText([['Longshore', '#6fe0a0', 0.42, 0.5], ['HOT PLATE · COLD HARBOR', '#ffc23c', 0.17, 0.8]]), 0x90e8b0, back);
  mural(poster('#274a38', '#f0dfb0', 'LOCAL 86', 'DUES ARE DUE. AGAIN.', 'bolt'), 384, 0.95, 1.1, -5.6, 1.3, back + 0.005, 0);
  mural(poster('#b8332a', '#f4ecd4', 'SAFETY FIRST', 'LUNCH SECOND', 'city'), 384, 0.95, 1.1, -3.5, 1.3, back + 0.005, 0);
  clock(k, green, 3.1, 2.7, back);
  sign('30 MINUTES. WE COUNT.', '', 2.4, 0.5, 5.1, 2.6, back + 0.03, 0, { bg: '#274a38', fg: '#f0e6c4', trim: '#e3b13a' }, wood);
  mural(priceBoard('#e0d6b4', '#b8332a', '#2c3a32', 'SHIFT BOARD', [['Day', 'SAL'], ['Swing', 'DOLORES'], ['Night', 'NOBODY'], ['Soup', 'STILL SAL']]), 512, 1.5, 0.95, 5.1, 1.65, back + 0.005, 0);
  sign('BACK TO WORK', '', 1.8, 0.36, -4.6, 2.98, 4.55, Math.PI, { bg: '#b8332a', fg: '#f4ecd4', trim: '#f4ecd4' }, wood);
  sign('TIPS FIX THE STOVE', '', 2.1, 0.36, 5, 2.98, 4.55, Math.PI, { bg: '#274a38', fg: '#f0e6c4', trim: '#e3b13a' }, wood);
  k.openSign(-5.6, 1.05);
  k.curtain([green, std(0x376f4d, 0.85)], 16);
  ceiling(k, [-4.4, 0.4], [1.8, 0], 5, 0xfff0d0, 4.6, 3.6);
  k.frontWall([-4.8, -2.8, 3, 5], 0xfff0d0);
  k.stockroom(7, 5.75, -3.7, 1.8);
  k.fitOut();
}

/* ------------------------------------------------------------------ Marsh Road Gas */

export function dressMarshGas(group: THREE.Group, b: BuildingDef): void {
  const cx = 4.4;
  const back = -2.19;
  const k = shopKit(group, b, -2.4, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const red = std(0xc0362a, 0.7);
  const cream = std(0xd8d0b8, 0.92);
  const white = std(0xece8de, 0.75);
  const blue = std(0x2f5278, 0.8);
  const steel = std(0xa4a9aa, 0.5, 0.4);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const black = std(0x232326, 0.85);
  const rubber = std(0x2f2f33, 0.95);
  const yellow = std(0xe3b13a, 0.7);
  const wood = std(0x8a6444, 0.8);
  k.shell(8, tiles('#c9c4b4', '#8f3a32', '#9a9486'), 1.3, [[white, 0, 1.1], [red, 1.1, 1.32], [cream, 1.32, CEIL]], cream);

  // parts on the left wall: oil, filters, bulbs, fan belts over the top
  const parts = fixture('parts_wall');
  const face = parts.x + parts.w / 2;
  const stocked = k.display({ x: parts.x, z: parts.z, len: parts.d, deep: parts.w, h: 2.16, yaw: IN, kinds: ['tin', 'box', 'tin', 'box', 'tin'], color: k.hex(blue), trim: k.hex(steel), seed: 1 });
  if (!stocked) box(blue, parts.w - 0.06, 2.16, parts.d, parts.x - 0.03, 1.14, parts.z);
  if (!stocked) mural(goods(17, 34, 5, ['tin', 'box', 'tin', 'box', 'tin']), 2048, parts.d - 0.1, 2, face - 0.05, 1.16, parts.z, IN);
  if (!stocked) for (let j = 0; j <= 5; j++) box(steel, 0.12, 0.035, parts.d, face - 0.02, 0.16 + j * 0.4, parts.z);
  mural(poster('#c0362a', '#f4ecd4', 'OIL', 'CHECK IT. PLEASE.', 'bolt'), 256, 0.6, 1.9, parts.x - 0.02, 1.15, parts.z + parts.d / 2 + 0.03, 0);
  for (let i = 0; i < 9; i++) {
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17 + (i % 3) * 0.03, 0.016, 6, 22), rubber);
    belt.position.set(-7.54, 2.75, parts.z - 2 + i * 0.5);
    belt.scale.y = 1.35;
    belt.rotation.y = IN;
    group.add(belt);
    cyl(chrome, 0.012, 0.1, -7.52, 3.0, parts.z - 2 + i * 0.5, 'x', 6);
  }

  // tires on the floor and a pyramid of oil
  const tire = new THREE.TorusGeometry(0.29, 0.105, 10, 22);
  for (const [id, n] of [['tires_a', 5], ['tires_b', 4]] as const) {
    const p = fixture(id);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(tire, rubber);
      m.rotation.x = Math.PI / 2;
      m.position.set(p.x, 0.17 + i * 0.2, p.z);
      group.add(m);
      cyl(white, 0.335, 0.012, p.x, 0.17 + i * 0.2, p.z, 'y', 22);
    }
    cyl(black, 0.2, 0.02, p.x, 0.17 + (n - 1) * 0.2 + 0.01, p.z, 'y', 18);
  }
  const oil = fixture('oil_stack');
  box(wood, oil.w, 0.12, oil.d, oil.x, 0.13, oil.z);
  for (let row = 0; row < 5; row++) {
    const n = 5 - row;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i && j && i < n - 1 && j < n - 1) continue; // nobody sees the middle
      const x = oil.x + (i - (n - 1) / 2) * 0.19;
      const z = oil.z + (j - (n - 1) / 2) * 0.19;
      cyl(row % 2 ? yellow : red, 0.088, 0.225, x, 0.305 + row * 0.235, z, 'y', 12);
      cyl(steel, 0.09, 0.012, x, 0.42 + row * 0.235, z, 'y', 12);
    }
  }

  // a pump from before the war, by the stockroom
  const pump = fixture('old_pump');
  box(red, 0.5, 1.2, 0.42, pump.x, 0.68, pump.z);
  box(chrome, 0.54, 0.06, 0.46, pump.x, 1.3, pump.z);
  cyl(red, 0.23, 0.3, pump.x, 1.32, pump.z, 'z', 24);
  cyl(white, 0.19, 0.32, pump.x, 1.36, pump.z, 'z', 24);
  box(black, 0.02, 0.14, 0.01, pump.x + 0.03, 1.41, pump.z + 0.165).rotation.z = -0.5;
  cyl(chrome, 0.06, 0.1, pump.x, 1.6, pump.z, 'y', 12);
  cyl(glow(0xf6e6c0, 0xffdc98, 0.55, 0.5), 0.17, 0.1, pump.x, 1.79, pump.z, 'z', 24);
  cyl(rubber, 0.025, 0.8, pump.x + 0.28, 0.8, pump.z + 0.05, 'y', 8);

  // the soda chest and the maps by the left window
  const chest = fixture('soda_chest');
  box(red, chest.w, 0.76, chest.d, chest.x, 0.45, chest.z);
  box(white, chest.w + 0.02, 0.08, chest.d + 0.02, chest.x, 0.85, chest.z);
  for (const s of [-1, 1]) box(steel, chest.w / 2 - 0.06, 0.04, chest.d - 0.08, chest.x + (s * chest.w) / 4, 0.91, chest.z);
  sign('ICE COLD', 'LID STICKS. SO DO WE.', 1.7, 0.46, chest.x, 0.46, chest.z - chest.d / 2 - 0.01, Math.PI, { bg: '#ece8de', fg: '#c0362a', trim: '#c0362a' }, chrome);
  for (let i = 0; i < 6; i++) { // empties in a wooden crate
    if (!i) box(wood, 0.5, 0.14, 0.34, chest.x - 0.7, 1.0, chest.z);
    const m = std([0x4f7a5a, 0x8a4a1c][i % 2], 0.35);
    cyl(m, 0.05, 0.2, chest.x - 0.86 + (i % 3) * 0.16, 1.1, chest.z - 0.08 + Math.floor(i / 3) * 0.16, 'y', 10);
    cyl(m, 0.018, 0.09, chest.x - 0.86 + (i % 3) * 0.16, 1.24, chest.z - 0.08 + Math.floor(i / 3) * 0.16, 'y', 8);
  }
  const maps = fixture('map_rack');
  cyl(steel, 0.26, 0.04, maps.x, 0.09, maps.z, 'y', 18);
  cyl(steel, 0.025, 1.4, maps.x, 0.78, maps.z, 'y', 8);
  for (let q = 0; q < 4; q++) {
    const a = q * IN;
    mural(covers(80 + q, 3, 4, 'lp', '#d8d0b8', 0.09), 256, 0.44, 1.1, maps.x + Math.sin(a) * 0.22, 0.9, maps.z + Math.cos(a) * 0.22, a);
  }
  box(steel, 0.42, 1.12, 0.42, maps.x, 0.9, maps.z);
  box(red, 0.5, 0.08, 0.5, maps.x, 1.48, maps.z);

  // the counter: till, jerky, the key nobody wants to borrow
  k.counter(COUNTER_Z, COUNTER_D, red, white, chrome);
  if (!k.counterRack(COUNTER_Z + 0.2, 2.3, 0.7, ['box', 'tin'], white, red)) mural(goods(61, 22, 2, ['box', 'box']), 1024, 2.2, 0.5, cx - 0.67, 0.58, COUNTER_Z + 0.3, -IN);
  k.register(cx + 0.15, 1.11, 0);
  cyl(clear(), 0.12, 0.3, cx - 0.25, 1.26, 0.8, 'y', 16);
  for (let i = 0; i < 6; i++) cyl(std(0x6a3424, 0.8), 0.014, 0.26, cx - 0.25 + Math.cos(i) * 0.06, 1.25, 0.8 + Math.sin(i) * 0.06, 'y', 6);
  cyl(red, 0.125, 0.03, cx - 0.25, 1.42, 0.8, 'y', 16);
  box(wood, 0.12, 0.03, 0.5, cx - 0.3, 1.125, 1.5); // washroom key, on a plank
  cyl(yellow, 0.05, 0.012, cx - 0.3, 1.15, 1.7, 'y', 12);
  box(wood, 0.5, 0.26, 0.24, cx + 0.05, 1.24, 2.15); // a radio
  cyl(black, 0.08, 0.02, cx - 0.21, 1.24, 2.15, 'x', 16);
  cyl(chrome, 0.006, 0.4, cx + 0.2, 1.56, 2.22, 'y', 5);
  backShelf(k, white, 47, ['box', 'box', 'tin', 'box', 'bottle'], poster('#2f5278', '#f4ecd4', 'MARSH RD', 'NEXT GAS: 40 MILES', 'sun'));
  sign('JERKY · FUSES · MAPS', '', 2.8, 0.4, 7.55, 2.62, 1, -IN, { bg: '#2f5278', fg: '#f4ecd4', trim: '#e3b13a' }, steel);

  // the cola machine on the right wall
  const cola = fixture('cola_machine');
  box(red, cola.w, 1.84, cola.d, cola.x, 0.99, cola.z);
  k.machineTrim(cola.x, cola.z, cola.w, cola.d, 1.92, k.hex(red));
  mural((ctx, w, h) => {
    ctx.fillStyle = '#b52f26';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2ead6';
    ctx.fillRect(w * 0.08, h * 0.05, w * 0.84, h * 0.4);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.25);
    ctx.rotate(-0.16);
    ctx.fillStyle = '#b52f26';
    ctx.textAlign = 'center';
    ctx.font = `italic bold ${Math.round(h * 0.15)}px Georgia`;
    ctx.fillText('Fizz', 0, h * 0.05);
    ctx.restore();
    ctx.fillStyle = '#26262a';
    ctx.fillRect(w * 0.14, h * 0.76, w * 0.72, h * 0.14);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#e3b13a', '#5f9a58', '#f2ead6', '#d9742c'][i];
      ctx.fillRect(w * 0.12, h * (0.5 + i * 0.055), w * 0.5, h * 0.04);
    }
    ctx.fillStyle = '#c9ccc8';
    ctx.fillRect(w * 0.7, h * 0.5, w * 0.18, h * 0.2);
  }, 384, cola.d - 0.06, 1.74, cola.x - cola.w / 2 - 0.006, 0.99, cola.z, -IN);

  // coffee under the right window
  const bar = fixture('coffee_bar');
  box(wood, bar.w, 0.84, bar.d, bar.x, 0.49, bar.z);
  box(white, bar.w + 0.04, 0.05, bar.d + 0.02, bar.x, 0.93, bar.z);
  for (const x of [-1.05, -0.65]) {
    cyl(chrome, 0.15, 0.4, bar.x + x, 1.155, bar.z, 'y', 20);
    cyl(black, 0.16, 0.04, bar.x + x, 1.37, bar.z, 'y', 20);
    box(black, 0.05, 0.05, 0.1, bar.x + x, 1.04, bar.z - 0.18);
  }
  for (let i = 0; i < 9; i++) cyl(i % 3 ? white : red, 0.045, 0.12, bar.x - 0.3 + (i % 3) * 0.12, 1.015 + Math.floor(i / 3) * 0.05, bar.z, 'y', 12);
  for (let i = 0; i < 8; i++) box([red, yellow, blue, wood][i % 4], 0.2, 0.26, 0.09, bar.x + 0.3 + Math.floor(i / 2) * 0.27, 1.085, bar.z - 0.08 + (i % 2) * 0.16).rotation.x = -0.12;

  neon(k, -5.6, 2.6, 3, 1.1, neonText([['Marsh Road', '#ff5a48', 0.4, 0.5], ['LAST GAS BEFORE THE WATER', '#ffc23c', 0.15, 0.8]]), 0xff9070, back);
  mural((ctx, w, h) => { // the county, more or less
    ctx.fillStyle = '#c4cfa0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8fbcc4';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    ctx.bezierCurveTo(w * 0.3, h * 0.5, w * 0.5, h * 0.86, w, h * 0.6);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.lineWidth = h * 0.02;
    for (const [c, a, e] of [['#b8332a', 0.2, 0.5], ['#f4ecd4', 0.45, 0.14], ['#f4ecd4', 0.05, 0.4]] as const) {
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, h * a);
      ctx.bezierCurveTo(w * 0.4, h * (a + 0.12), w * 0.6, h * (e - 0.12), w, h * e);
      ctx.stroke();
    }
    ctx.fillStyle = '#26333a';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.08)}px Georgia`;
    ctx.fillText('YOU ARE LOST HERE', w * 0.55, h * 0.3, w * 0.7);
    ctx.fillStyle = '#b8332a';
    ctx.beginPath();
    ctx.arc(w * 0.55, h * 0.38, h * 0.03, 0, Math.PI * 2);
    ctx.fill();
  }, 512, 1.9, 1.15, -5.6, 1.35, back + 0.005, 0);
  clock(k, red, 3.2, 2.7, back);
  sign('WASHROOM KEY', 'BRING BACK THE PLANK', 2.1, 0.6, 5.6, 2.65, back + 0.03, 0, { bg: '#2f5278', fg: '#f4ecd4', trim: '#e3b13a' }, wood);
  mural(priceBoard('#ddd5bc', '#b8332a', '#26333a', 'SERVICE', [['Oil change', '11.95'], ['Flat fixed', '4.00'], ['Directions', '.50'], ['Good ones', '1.00']]), 512, 1.6, 1, 5.6, 1.65, back + 0.005, 0);
  sign('PAY BEFORE YOU PUMP', '', 2.4, 0.38, -5, 2.98, 5.55, Math.PI, { bg: '#b8332a', fg: '#f4ecd4', trim: '#f4ecd4' }, steel);
  sign('WATCH FOR GATORS', '', 2.2, 0.38, 5.4, 2.98, 5.55, Math.PI, { bg: '#2f5278', fg: '#f4ecd4', trim: '#e3b13a' }, steel);
  k.openSign(-6, 1.05);
  k.curtain([red, std(0xa92e24, 0.85)], 16);
  ceiling(k, [-5.4, 0], [2.4, 0], 5.9, 0xfff0d8, 4.2, 4);
  k.frontWall([-5.6, -3, 3, 5.6], 0xfff0d8);
  k.stockroom(8, 6.75, -4.7, 1.8);
  k.fitOut();
}

/* ------------------------------------------------------------------ Reedline Bait & Tackle */

const GATOR: [number, number][] = [[-1.5, 0.02], [-1.1, 0.12], [-0.7, 0.2], [-0.3, 0.27], [0.15, 0.28], [0.5, 0.22], [0.66, 0.27], [0.76, 0.2], [1.1, 0.13], [1.42, 0.12], [1.48, 0.05], [1.05, 0.02],
  [1.4, -0.1], [1.36, -0.15], [0.85, -0.08], [0.55, -0.04], [0.5, -0.24], [0.62, -0.28], [0.34, -0.28], [0.32, -0.05], [-0.4, -0.05], [-0.42, -0.24], [-0.3, -0.28], [-0.58, -0.28], [-0.6, -0.03], [-1, -0.02]];

export function dressReedline(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const back = -1.79;
  const k = shopKit(group, b, -2, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const moss = std(0x5f7a42, 0.85);
  const olive = std(0x4a5636, 0.88);
  const pine = std(0xb08d5a, 0.85);
  const plank = std(0x8a6a44, 0.85);
  const dark = std(0x4a3a28, 0.82);
  const cream = std(0xcfc59f, 0.92);
  const tin = std(0x9aa2a2, 0.5, 0.4);
  const black = std(0x222422, 0.65);
  const red = std(0xb8332a, 0.7);
  const orange = std(0xe0702c, 0.7);
  const yellow = std(0xe3b13a, 0.7);
  const white = std(0xe9e4d2, 0.8);
  k.shell(7, boards('#86683f', ['#86683f', '#7a5e38', '#917248', '#6f5532'], '#453420'), 1.6, [[pine, 0, 1.3], [dark, 1.3, 1.38], [cream, 1.38, CEIL]], cream);
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) box(plank, 0.02, 1.14, 0.04, s * 6.555, 0.71, -1.5 + i * 0.52);

  // three tin tubs of minnows on a plank stand, waders hanging above
  const tubs = fixture('minnow_tubs');
  for (const e of [-1, 0, 1]) box(dark, tubs.w - 0.1, 0.38, 0.1, tubs.x, 0.25, tubs.z + e * (tubs.d / 2 - 0.1));
  box(plank, tubs.w, 0.06, tubs.d, tubs.x, 0.47, tubs.z);
  for (let i = 0; i < 3; i++) {
    const z = tubs.z + (i - 1) * 1.38;
    cyl(tin, 0.42, 0.34, tubs.x, 0.67, z, 'y', 24);
    cyl(tin, 0.44, 0.03, tubs.x, 0.845, z, 'y', 24);
    cyl(glow(0x4f8f8a, 0x4fb0a8, 0.3, 0.3), 0.39, 0.012, tubs.x, 0.858, z, 'y', 24);
    const r = rand(31 + i);
    for (let j = 0; j < 12; j++) {
      const a = r() * 6.28;
      const d = r() * 0.29;
      box([white, black, orange][i], 0.09, 0.008, 0.025, tubs.x + Math.cos(a) * d, 0.868, z + Math.sin(a) * d).rotation.y = r() * 6;
    }
    sign(['MINNOWS', 'LEECHES', 'CRAWFISH'][i], '', 0.7, 0.2, tubs.x + tubs.w / 2 - 0.01, 0.62, z, IN, { bg: '#4a5636', fg: '#f0e6c4', trim: '#e3b13a' }, dark);
  }
  light(0xffe2b0, 0.9, 2.4, -5, 1.6, 0.9);
  box(dark, 0.06, 0.12, 4.2, -6.54, 2.62, 0.9);
  [olive, moss, dark].forEach((m, i) => {
    const z = -0.5 + i * 1.4;
    box(m, 0.14, 0.42, 0.4, -6.45, 2.12, z);
    for (const s of [-1, 1]) {
      box(m, 0.13, 0.62, 0.17, -6.45, 1.62, z + s * 0.11);
      box(black, 0.24, 0.12, 0.17, -6.4, 1.28, z + s * 0.11);
      box(red, 0.03, 0.32, 0.03, -6.46, 2.47, z + s * 0.12);
    }
  });
  for (let i = 0; i < 2; i++) { // landing nets between them
    const z = 0.2 + i * 1.4;
    const net = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 6, 20), plank);
    net.position.set(-6.5, 2.3, z);
    net.rotation.y = IN;
    group.add(net);
    cyl(plank, 0.018, 0.6, -6.5, 1.8, z, 'y', 8);
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18), new THREE.MeshStandardMaterial({ color: 0xd8d2b8, transparent: true, opacity: 0.35, roughness: 0.9 }));
    mesh.position.set(-6.49, 2.3, z);
    mesh.rotation.y = IN;
    group.add(mesh);
  }

  // a marsh skiff on trestles, full of decoys
  const skiff = fixture('skiff');
  const outline = (s: number) => {
    const w = (skiff.w / 2) * s;
    const d = (skiff.d / 2) * (s === 1 ? 1 : 0.93);
    return [[-w * 0.72, -d], [w * 0.72, -d], [w, -d * 0.3], [w * 0.92, d * 0.35], [w * 0.5, d * 0.8], [0, d], [-w * 0.5, d * 0.8], [-w * 0.92, d * 0.35], [-w, -d * 0.3]].map(([x, y]) => new THREE.Vector2(x, -y));
  };
  const rim = new THREE.Shape(outline(1));
  rim.holes.push(new THREE.Path(outline(0.88)));
  for (const [shape, y, h, m] of [[rim, 0.5, 0.36, moss], [new THREE.Shape(outline(0.95)), 0.46, 0.06, plank], [rim, 0.86, 0.04, dark]] as const) {
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }), m);
    hull.rotation.x = -Math.PI / 2;
    hull.position.set(skiff.x, y, skiff.z);
    hull.castShadow = hull.receiveShadow = true;
    group.add(hull);
  }
  for (const e of [-0.95, 0.85]) {
    box(dark, 0.9, 0.07, 0.1, skiff.x, 0.43, skiff.z + e);
    for (const s of [-1, 1]) box(dark, 0.07, 0.36, 0.09, skiff.x + s * 0.36, 0.23, skiff.z + e);
  }
  for (const z of [-0.9, 0.3]) box(plank, 0.98, 0.04, 0.24, skiff.x, 0.76, skiff.z + z);
  const duck = (x: number, y: number, z: number, yaw: number, head: THREE.Material) => {
    const d = new THREE.Group();
    const add = (m: THREE.Material, r: number, sx: number, sy: number, sz: number, py: number, pz: number) => {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), m);
      p.scale.set(sx, sy, sz);
      p.position.set(0, py, pz);
      d.add(p);
    };
    add(plank, 0.12, 0.85, 0.65, 1.35, 0.075, 0);
    add(white, 0.075, 0.8, 0.9, 0.7, 0.13, 0.1);
    add(head, 0.062, 1, 1, 1.1, 0.215, 0.12);
    add(yellow, 0.035, 0.9, 0.35, 1.4, 0.205, 0.2);
    d.position.set(x, y, z);
    d.rotation.y = yaw;
    group.add(d);
  };
  const mallard = std(0x2f6a48, 0.5);
  for (let i = 0; i < 5; i++) duck(skiff.x + (i % 2 ? 0.2 : -0.2), 0.53, skiff.z - 0.45 + i * 0.27, i * 0.9, i % 2 ? dark : mallard);
  cyl(pine, 0.022, 2.4, skiff.x + 0.3, 0.91, skiff.z, 'z', 8); // an oar along the gunwales
  box(red, 0.15, 0.03, 0.45, skiff.x + 0.3, 0.92, skiff.z + 1.3);
  sign('FLOATS (MOSTLY)', '', 0.95, 0.22, skiff.x, 0.67, skiff.z - skiff.d / 2 - 0.015, Math.PI, { bg: '#e3b13a', fg: '#26333a', trim: '#26333a' }, dark);

  // the left window: decoys, a lantern, rope and buckets
  const table = fixture('decoy_table');
  box(plank, table.w, 0.06, table.d, table.x, 0.77, table.z);
  box(plank, table.w - 0.2, 0.04, table.d - 0.12, table.x, 0.3, table.z);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(dark, 0.08, 0.72, 0.08, table.x + s * (table.w / 2 - 0.08), 0.42, table.z + t * (table.d / 2 - 0.08));
  for (let i = 0; i < 4; i++) duck(table.x - 1.35 + i * 0.42, 0.8, table.z, i % 2 ? 0.5 : -0.4, i % 2 ? mallard : dark);
  cyl(red, 0.1, 0.05, table.x + 0.45, 0.825, table.z, 'y', 14);
  cyl(glow(0xffe0a0, 0xffc860, 0.4, 0.9), 0.075, 0.18, table.x + 0.45, 0.94, table.z, 'y', 14);
  cyl(red, 0.09, 0.06, table.x + 0.45, 1.06, table.z, 'y', 14);
  for (const [x, m] of [[0.85, tin], [1.25, moss]] as const) {
    cyl(m, 0.15, 0.28, table.x + x, 0.94, table.z, 'y', 18);
    cyl(black, 0.135, 0.01, table.x + x, 1.082, table.z, 'y', 18);
  }
  for (let i = 0; i < 4; i++) {
    box([moss, red, tin, orange][i], 0.56, 0.24, 0.32, table.x - 1.12 + i * 0.75, 0.44, table.z);
    box(black, 0.2, 0.03, 0.05, table.x - 1.12 + i * 0.75, 0.575, table.z);
  }

  // the counter: till, a tray of flies, the honesty jar
  k.counter(COUNTER_Z, COUNTER_D, plank, dark, moss);
  for (let i = 0; i < 9; i++) box(dark, 0.02, 0.76, 0.03, cx - 0.655, 0.53, COUNTER_Z - 1.4 + i * 0.35);
  k.register(cx + 0.15, 1.11, 0);
  box(dark, 0.56, 0.05, 0.8, cx - 0.2, 1.135, 1.15);
  const r = rand(5);
  for (let i = 0; i < 20; i++) {
    box([red, yellow, orange, white, moss][i % 5], 0.05, 0.03, 0.05, cx - 0.4 + (i % 4) * 0.13, 1.175, 0.83 + Math.floor(i / 4) * 0.16).rotation.y = r() * 3;
  }
  cyl(clear(), 0.1, 0.26, cx - 0.2, 1.24, 1.95, 'y', 16);
  cyl(yellow, 0.085, 0.1, cx - 0.2, 1.17, 1.95, 'y', 16);
  cyl(tin, 0.17, 0.03, cx + 0.05, 1.13, 2.3, 'y', 18);
  if (!tackleWall(k, plank, moss)) backShelf(k, plank, 43, ['box', 'tin', 'box', 'box', 'tin'], poster('#4a5636', '#f0dfb0', 'REEDLINE', 'EST. BEFORE THE ROAD', 'sun'));
  sign('FLIES · LINE · LIES', '', 2.6, 0.4, 6.55, 2.62, 1, -IN, { bg: '#4a5636', fg: '#f0e6c4', trim: '#e3b13a' }, dark);

  // crickets and jars under the right window
  const bar = fixture('cricket_bar');
  box(plank, bar.w, 0.8, bar.d, bar.x, 0.47, bar.z);
  box(dark, bar.w + 0.04, 0.05, bar.d + 0.02, bar.x, 0.895, bar.z);
  for (let i = 0; i < 3; i++) { // wire cages
    const x = bar.x - 0.85 + i * 0.5;
    box(pine, 0.4, 0.04, 0.36, x, 0.94, bar.z);
    box(pine, 0.4, 0.04, 0.36, x, 1.27, bar.z);
    for (let j = 0; j < 6; j++) for (const s of [-1, 1]) cyl(tin, 0.007, 0.3, x - 0.17 + j * 0.068, 1.105, bar.z + s * 0.165, 'y', 5);
    for (let j = 0; j < 7; j++) box(black, 0.05, 0.02, 0.02, x - 0.13 + r() * 0.26, 0.97, bar.z - 0.1 + r() * 0.2).rotation.y = r() * 3;
  }
  for (let i = 0; i < 3; i++) {
    const x = bar.x + 0.62 + i * 0.22;
    cyl(std([0xb5642a, 0x6a7a3a, 0x8a3a3a][i], 0.5), 0.08, 0.2, x, 1.025, bar.z, 'y', 14);
    cyl(tin, 0.085, 0.03, x, 1.14, bar.z, 'y', 14);
  }
  sign('LIVE CRICKETS', 'YOU GET USED TO IT', 1.8, 0.44, bar.x, 0.48, bar.z - bar.d / 2 - 0.01, Math.PI, { bg: '#5f7a42', fg: '#f4ecd4', trim: '#e3b13a' }, dark);

  // Old Greg over the neon
  neon(k, -4.5, 2.05, 2.8, 0.84, neonText([['Reedline', '#a8e05a', 0.46, 0.56], ['BAIT · TACKLE · ADVICE', '#ffc23c', 0.17, 0.84]]), 0xb0e080, back);
  box(dark, 3.1, 0.66, 0.06, -4.5, 3.15, back + 0.02);
  const gator = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(GATOR.map(([x, y]) => new THREE.Vector2(x * 0.95, y))), { depth: 0.14, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.03, bevelSegments: 1 }), std(0x55703a, 0.75));
  gator.position.set(-4.5, 3.15, back + 0.09);
  group.add(gator);
  for (let i = 0; i < 9; i++) box(olive, 0.07, 0.05, 0.1, -5.6 + i * 0.17, 3.23 + Math.sin((i + 1) * 0.3) * 0.2, back + 0.16).rotation.z = 0.78;
  cyl(yellow, 0.022, 0.02, -3.86, 3.36, back + 0.27, 'z', 10);
  sign('OLD GREG · 11 FT', '', 1.4, 0.24, -4.5, 1.42, back + 0.03, 0, { bg: '#e3b13a', fg: '#26333a', trim: '#26333a' }, dark);
  clock(k, moss, 3.1, 2.7, back);
  sign('NO WAKE. NO CREDIT.', '', 2.1, 0.5, 5.1, 2.62, back + 0.03, 0, { bg: '#26333a', fg: '#e3d6a0', trim: '#5f7a42' }, dark);
  mural(priceBoard('#ddd3ac', '#4a5636', '#2c3324', 'WHAT’S BITING', [['Bass', 'YES'], ['Catfish', 'AT NIGHT'], ['Gators', 'ANYONE'], ['Mosquitoes', 'ALWAYS']]), 512, 1.5, 1, 5.1, 1.7, back + 0.005, 0);
  sign('MIND THE REEDS', '', 1.9, 0.36, -4.6, 2.98, 4.55, Math.PI, { bg: '#4a5636', fg: '#f0e6c4', trim: '#e3b13a' }, dark);
  sign('BOOTS ON, PLEASE', '', 1.9, 0.36, 5, 2.98, 4.55, Math.PI, { bg: '#b8332a', fg: '#f4ecd4', trim: '#f4ecd4' }, dark);
  k.openSign(-5.6, 1.05);
  k.curtain([moss, std(0x546d39, 0.85)], 16);
  ceiling(k, [-4.6, 0.4], [1.8, 0], 5, 0xffeac0, 4.6, 3.6);
  k.frontWall([-4.8, -2.8, 3, 5], 0xffeac0);
  k.stockroom(7, 5.75, -3.7, 1.8);
  k.fitOut();
}
