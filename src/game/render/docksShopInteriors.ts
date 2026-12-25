import * as THREE from 'three';
import { DONUT_TABLE_Z, PIER_BOOTH_Z, PIER_STOOL_Z } from '../data/docksShops';
import type { BuildingDef } from '../data/types';
import type { Draw } from './interiorKit';
import { boards, bottles, clear, tiles } from './oldTownShopInteriors';
import { CEIL, covers, neonText, pick, poster, rand, shopKit } from './shopInteriorKit';

/** Hand-dressed Neon Pier Docks shops: Hook & Line Bait, Night Shift Donuts, Pier Nine Diner and Tide Line Liquor (shared parts: shopInteriorKit.ts). */
const STOCK_Z = -1.8;
const COUNTER_Z = 1;
const COUNTER_D = 3.2;
const BACK = STOCK_Z + 0.21; // the stockroom wall's face on the shop side
const FRONT = 4.05; // where signs hang on the front wall
const REACH = 3.6; // these shops are shallow: with more, the ceiling lights would shine through the front wall onto the awning
const IN = Math.PI / 2; // the way things on the left wall face; on the right wall it is -IN

export type Kit = ReturnType<typeof shopKit>;

/** A round wall clock */
export function clock(k: Kit, rim: THREE.Material, x: number, y: number, back = BACK) {
  const hand = k.std(0x1d1c1f, 0.55);
  k.cyl(rim, 0.32, 0.07, x, y, back + 0.03, 'z', 28);
  k.cyl(k.glow(0xf2ead6, 0xf2e2bc, 0.1, 0.45), 0.27, 0.08, x, y, back + 0.03, 'z', 28);
  k.box(hand, 0.03, 0.19, 0.02, x, y + 0.085, back + 0.08);
  k.box(hand, 0.13, 0.03, 0.02, x + 0.065, y, back + 0.08);
}

/** A neon sign on the stockroom wall, with the light it throws */
export function neon(k: Kit, x: number, y: number, w: number, h: number, draw: Draw, color: number, back = BACK) {
  k.box(k.std(0x1d1c1f, 0.55), w + 0.1, h + 0.1, 0.08, x, y, back + 0.03);
  k.mural(draw, 768, w, h, x, y, back + 0.075, 0, true);
  k.light(color, 0.9, 4, x, y - 0.2, back + 1.39);
}

/** A life ring hung flat on a wall */
function lifeRing(group: THREE.Group, k: Kit, x: number, y: number, z: number, yaw: number, r = 0.36) {
  if (k.put('lm_lifering', x, y - r * 1.27, z, yaw, (r * 2.54) / 0.92)) return;
  const ring = new THREE.Group();
  const white = k.std(0xeeeae0, 0.75);
  const red = k.std(0xc2362e, 0.7);
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.24, 10, 6, Math.PI / 4), i % 2 ? red : white);
    m.rotation.z = (i * Math.PI) / 4;
    ring.add(m);
  }
  ring.position.set(x, y, z);
  ring.rotation.y = yaw;
  group.add(ring);
}

export function mug(k: Kit, x: number, y: number, z: number, mat: THREE.Material) {
  k.cyl(mat, 0.05, 0.1, x, y + 0.05, z, 'y', 12);
  k.cyl(k.std(0x3a2418, 0.5), 0.042, 0.004, x, y + 0.102, z, 'y', 12);
  k.box(mat, 0.02, 0.05, 0.05, x, y + 0.05, z + 0.065);
}

function stool(k: Kit, x: number, z: number, h: number, metal: THREE.Material, seat: THREE.Material) {
  if (k.stool(x, z, h, seat)) return;
  k.cyl(metal, 0.18, 0.03, x, 0.085, z, 'y', 16);
  k.cyl(metal, 0.04, h - 0.14, x, h / 2, z, 'y', 10);
  k.cyl(seat, 0.18, 0.08, x, h - 0.04, z, 'y', 18);
}

/* ------------------------------------------------------------------ Hook & Line Bait */

const FISH: [number, number][] = [[-1, 0], [-0.62, 0.05], [-0.36, 0.16], [-0.12, 0.42], [-0.04, 0.2], [0.35, 0.13], [0.68, 0.05], [0.95, 0.34], [0.84, 0], [0.95, -0.32], [0.68, -0.05], [0.3, -0.14], [-0.1, -0.2], [-0.36, -0.13], [-0.62, -0.03]];

export function dressBait(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const k = shopKit(group, b, STOCK_Z, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const plank = std(0x8f6b47, 0.85);
  const dark = std(0x4b3829, 0.8);
  const sea = std(0x4f8f98, 0.85);
  const cream = std(0xc9c3a8, 0.92);
  const white = std(0xeeeae0, 0.75);
  const steel = std(0xa4a9aa, 0.5, 0.4);
  const black = std(0x222225, 0.6);
  const orange = std(0xe0702c, 0.7);
  const red = std(0xb8332a, 0.7);
  const yellow = std(0xe3b13a, 0.7);
  const green = std(0x4f7a4c, 0.8);
  const cork = std(0xb98a55, 0.9);
  k.shell(7, boards('#8c7355', ['#8c7355', '#836a4d', '#94795a', '#7d6549'], '#54422f'), 1.6, [[sea, 0, 1.2], [dark, 1.2, 1.28], [cream, 1.28, CEIL]], cream);
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) box(std(0x437c85, 0.85), 0.02, 1.06, 0.03, s * 6.555, 0.66, -1.3 + i * 0.47); // tongue-and-groove

  // three live tanks down the left wall
  const tank = fixture('bait_tank');
  const face = tank.x + tank.w / 2;
  box(plank, tank.w - 0.06, 0.62, tank.d, tank.x - 0.02, 0.37, tank.z);
  box(dark, tank.w, 0.05, tank.d + 0.02, tank.x, 0.69, tank.z);
  ([['SHINERS', 41], ['SHRIMP', 87], ['EELS', 19]] as const).forEach(([name, seed], i) => {
    const z = tank.z + (i - 1) * 1.44;
    box(glow(0x3f98a0, 0x3fb8c0, 0.32, 0.55), 0.84, 0.36, 1.3, tank.x - 0.02, 0.91, z);
    mural((ctx, w, h) => {
      const r = rand(seed);
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#9fe0dc');
      g.addColorStop(1, '#2d7c88');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#c9b184';
      ctx.fillRect(0, h * 0.88, w, h * 0.12);
      for (let j = 0; j < 26; j++) {
        const x = w * (0.05 + r() * 0.9);
        const y = h * (0.15 + r() * 0.62);
        const a = w * (0.022 + r() * 0.016);
        const s = r() < 0.5 ? 1 : -1;
        ctx.fillStyle = name === 'SHRIMP' ? '#f0a184' : name === 'EELS' ? '#26333a' : pick(['#eef4f0', '#dfe6d8', '#f2d98a'], r());
        if (name === 'EELS') {
          if (j > 8) continue;
          ctx.lineWidth = h * 0.04;
          ctx.strokeStyle = ctx.fillStyle;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.bezierCurveTo(x + w * 0.05, y - h * 0.16, x + w * 0.08, y + h * 0.16, x + w * 0.13, y);
          ctx.stroke();
          continue;
        }
        ctx.beginPath();
        ctx.ellipse(x, y, a, a * 0.36, 0, 0, Math.PI * 2);
        ctx.moveTo(x + s * a * 0.8, y);
        ctx.lineTo(x + s * a * 1.5, y - a * 0.42);
        ctx.lineTo(x + s * a * 1.5, y + a * 0.42);
        ctx.fill();
      }
    }, 512, 1.26, 0.34, face - 0.095, 0.91, z, IN, true);
    for (const s of [-1, 1]) for (const t of [-1, 1]) box(steel, 0.04, 0.46, 0.04, tank.x - 0.02 + s * 0.42, 0.94, z + t * 0.66);
    for (const s of [-1, 1]) box(steel, 0.04, 0.04, 1.34, tank.x - 0.02 + s * 0.42, 1.17, z);
    cyl(black, 0.02, 0.5, tank.x - 0.36, 1.3, z + 0.4, 'y', 8); // air line
    sign(name, '', 0.78, 0.24, face - 0.03, 0.42, z, IN, { bg: '#eeeae0', fg: '#24507e', trim: '#b8332a' }, dark);
  });
  light(0x7fe0e0, 1.1, 2.6, -5, 1.5, 0.9);
  sign('LIVE BAIT', 'IT WAS WHEN WE SOLD IT', 2.2, 0.56, -6.55, 2.7, 0.9, IN, { bg: '#24507e', fg: '#f4ecd4', trim: '#e3b13a' }, dark);
  lifeRing(group, k, -6.5, 2.5, 3.2, IN);

  // rods standing in a double-sided rack
  const rods = fixture('rod_rack');
  box(plank, rods.w, 0.1, rods.d, rods.x, 0.13, rods.z);
  box(plank, 0.6, 0.07, rods.d, rods.x, 1.02, rods.z);
  for (const s of [-1, 1]) box(plank, 0.1, 1, 0.1, rods.x, 0.56, rods.z + s * (rods.d / 2 - 0.08));
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const z = rods.z - 0.96 + i * 0.32;
    const x = rods.x + s * 0.32;
    const rod = [red, black, green, orange][(i + (s > 0 ? 2 : 0)) % 4];
    cyl(cork, 0.024, 0.34, x, 0.37, z, 'y', 8);
    cyl(rod, 0.012, 1.35, x, 1.2, z, 'y', 6);
    cyl(steel, 0.055, 0.05, x + s * 0.06, 0.6, z, 'z', 12);
    for (const y of [0.95, 1.3, 1.62]) cyl(steel, 0.022, 0.01, x + s * 0.02, y, z, 'y', 8);
  }

  // the left window: buoys, a coil of rope, lantern and buckets
  const table = fixture('window_table');
  box(plank, table.w, 0.06, table.d, table.x, 0.77, table.z);
  box(plank, table.w - 0.2, 0.04, table.d - 0.14, table.x, 0.28, table.z);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(dark, 0.08, 0.72, 0.08, table.x + s * (table.w / 2 - 0.08), 0.42, table.z + t * (table.d / 2 - 0.08));
  [orange, white, yellow].forEach((m, i) => {
    const x = table.x - 1.4 + i * 0.36;
    cyl(m, 0.13, 0.26, x, 0.94, table.z, 'y', 16);
    cyl(i === 1 ? red : white, 0.133, 0.08, x, 0.94, table.z, 'y', 16);
    cyl(dark, 0.02, 0.44, x, 1.0, table.z, 'y', 8);
  });
  for (let i = 0; i < 4; i++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.2 - (i % 2) * 0.02, 0.035, 8, 20), cork);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(table.x - 0.1, 0.835 + i * 0.062, table.z);
    group.add(coil);
  }
  for (const [x, m] of [[0.55, steel], [0.95, red]] as const) {
    cyl(m, 0.15, 0.28, table.x + x, 0.94, table.z, 'y', 18);
    cyl(black, 0.135, 0.01, table.x + x, 1.082, table.z, 'y', 18);
  }
  cyl(red, 0.1, 0.05, table.x + 1.4, 0.825, table.z, 'y', 14);
  cyl(glow(0xffe0a0, 0xffc860, 0.4, 0.9), 0.075, 0.18, table.x + 1.4, 0.94, table.z, 'y', 14);
  cyl(red, 0.09, 0.06, table.x + 1.4, 1.06, table.z, 'y', 14);
  for (let i = 0; i < 4; i++) { // tackle boxes on the shelf below
    box([green, red, sea, orange][i], 0.58, 0.24, 0.34, table.x - 1.15 + i * 0.77, 0.42, table.z);
    box(black, 0.2, 0.03, 0.05, table.x - 1.15 + i * 0.77, 0.555, table.z);
  }

  // the counter: a lure case, the scales, a tub of worms
  k.counter(COUNTER_Z, COUNTER_D, plank, dark, sea);
  k.register(cx + 0.15, 1.11, 0);
  box(black, 0.62, 0.1, 1, cx - 0.2, 1.16, 1.15);
  mural(covers(63, 8, 3, 'lp', '#e9e2cc', 0.2), 512, 0.94, 0.5, cx - 0.2, 1.215, 1.15, 0);
  group.children[group.children.length - 1].rotation.set(-Math.PI / 2, 0, IN);
  box(clear(), 0.64, 0.14, 1.02, cx - 0.2, 1.24, 1.15);
  box(steel, 0.34, 0.12, 0.34, cx + 0.05, 1.17, 2.15);
  cyl(steel, 0.17, 0.03, cx + 0.05, 1.26, 2.15, 'y', 18);
  cyl(white, 0.13, 0.05, cx - 0.14, 1.36, 2.15, 'x', 18);
  for (let i = 0; i < 6; i++) cyl(white, 0.07, 0.09, cx - 0.42 + (i % 2) * 0.16, 1.155 + Math.floor(i / 4) * 0.09, 1.95 + Math.floor((i % 4) / 2) * 0.16, 'y', 12);

  // boxed tackle behind the counter
  const shelf = fixture('back_shelf');
  const sx = shelf.x - shelf.w / 2;
  if (!tackleWall(k, plank, dark)) {
    box(plank, shelf.w - 0.04, 2.14, shelf.d, shelf.x + 0.02, 1.13, shelf.z);
    mural(tackle(7, 14, 5), 1536, shelf.d - 0.1, 2, sx + 0.035, 1.16, shelf.z, -IN);
    for (let j = 0; j <= 5; j++) box(dark, 0.1, 0.035, shelf.d, sx + 0.03, 0.16 + j * 0.4, shelf.z);
  }
  sign('LURES · LINE · SINKERS', '', 2.8, 0.38, 6.55, 2.62, 1, -IN, { bg: '#4f7a4c', fg: '#f4ecd4', trim: '#e3b13a' }, dark);

  // the bait freezer under the right window
  const ice = fixture('bait_freezer');
  box(white, ice.w, 0.74, ice.d, ice.x, 0.44, ice.z);
  box(steel, ice.w + 0.02, 0.05, ice.d + 0.02, ice.x, 0.83, ice.z);
  for (const s of [-1, 1]) box(std(0xc9dbe0, 0.4), ice.w / 2 - 0.05, 0.03, ice.d - 0.06, ice.x + s * ice.w / 4, 0.87, ice.z);
  sign('FROZEN BAIT', 'NOT LUNCH', 1.5, 0.42, ice.x, 0.46, ice.z - ice.d / 2 - 0.01, Math.PI, { bg: '#3f8fa8', fg: '#ffffff', trim: '#f4ecd4' }, steel);

  // the one that didn't get away, over the neon
  neon(k, -4.4, 2.05, 2.8, 0.84, neonText([['Hook & Line', '#4ae0d0', 0.44, 0.56], ['OPEN BEFORE THE GULLS', '#ffc23c', 0.17, 0.84]]), 0x60d8d0);
  const shape = new THREE.Shape(FISH.map(([x, y]) => new THREE.Vector2(x * 1.15, y * 0.9)));
  box(dark, 2.3, 0.6, 0.06, -4.4, 3.15, BACK + 0.02);
  const marlin = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }), std(0x2f6f96, 0.5));
  marlin.position.set(-4.4, 3.15, BACK + 0.09);
  group.add(marlin);
  cyl(white, 0.03, 0.02, -5.0, 3.18, BACK + 0.25, 'z', 10);
  cyl(black, 0.016, 0.03, -5.0, 3.18, BACK + 0.25, 'z', 10);
  clock(k, sea, 3.1, 2.7);
  sign('FISH STORIES', '25¢ · TRUE ONES FREE', 2, 0.6, 5.1, 2.65, BACK + 0.03, 0, { bg: '#e3b13a', fg: '#26333a', trim: '#26333a' }, dark);
  mural((ctx, w, h) => { // a chart of the harbour
    ctx.fillStyle = '#b9d6d4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e4d3a0';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.62, 0);
    ctx.bezierCurveTo(w * 0.4, h * 0.3, w * 0.66, h * 0.5, w * 0.3, h * 0.62);
    ctx.bezierCurveTo(w * 0.2, h * 0.7, w * 0.2, h * 0.9, 0, h);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.76, h * 0.62, w * 0.1, h * 0.12, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a8f96';
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(w * 0.76, h * 0.62, w * (0.1 + i * 0.045), h * (0.12 + i * 0.05), 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#b8332a';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.16)}px Arial`;
    ctx.fillText('×', w * 0.56, h * 0.82);
    ctx.fillStyle = '#26333a';
    ctx.font = `bold ${Math.round(h * 0.075)}px Georgia`;
    ctx.fillText('HARBOR SOUNDINGS', w * 0.5, h * 0.1, w * 0.9);
  }, 384, 1.5, 1.15, 5.1, 1.6, BACK + 0.005, 0);
  sign('TIDE’S OUT AT SIX', '', 1.9, 0.36, -4.6, 2.98, FRONT, Math.PI, { bg: '#24507e', fg: '#f4ecd4', trim: '#e3b13a' }, dark);
  sign('SHUT THE LID', '', 1.6, 0.36, 5, 2.98, FRONT, Math.PI, { bg: '#eeeae0', fg: '#b8332a', trim: '#b8332a' }, dark);
  k.openSign(-5.6, 1.05);
  k.curtain([std(0x3f8fa8, 0.85), std(0x357b91, 0.85)], 16);
  for (const [x, z] of [[-4.6, 1.3], [-4.6, -0.6], [0.4, 1.3], [0.4, -0.6], [5, 1]] as const) k.panel(x, z, 0xfff0d2, 4.2, 1.15, 0.55, REACH);
  k.frontWall([-4.8, -2.8, 3, 5], 0xfff0d2);
  k.stockroom(7, 5.75, -3.2, 1.8);
  k.fitOut();
}

/** The shelf behind a bait shop's counter: boxes and tins below, cards of lures on a pegboard above. False without the models */
export function tackleWall(k: Kit, body: THREE.Material, trim: THREE.Material): boolean {
  const p = k.fixture('back_shelf');
  const [color, edge] = [k.hex(body), k.hex(trim)];
  if (!k.display({ x: p.x, z: p.z, len: p.d, deep: p.w, h: 1.05, yaw: -IN, kinds: ['box', 'tin'], color, trim: edge, seed: 1 })) return false;
  k.box(body, p.w - 0.3, 1.1, p.d - 0.04, p.x + 0.15, 1.65, p.z);
  return k.row('shop_pegs', p.x - p.w / 2 + 0.3, 1.11, p.z, -IN, p.d - 0.04, { h: 1.1, tint: { paint: color, paint_dark: edge, trim: edge } });
}

/** Hanging cards and small boxes of tackle, a shelf at a time */
export const tackle = (seed: number, cols: number, rows: number): Draw => (ctx, w, h) => {
  const r = rand(seed);
  ctx.fillStyle = '#3a2c20';
  ctx.fillRect(0, 0, w, h);
  const cw = w / cols;
  const rh = h / rows;
  for (let j = 0; j < rows; j++) {
    let c = '';
    for (let i = 0; i < cols; i++) {
      if (i % 2 === 0) c = pick(['#e3b13a', '#b8332a', '#4f8a8f', '#eeeae0', '#4f7a4c', '#e0702c', '#24507e'], r());
      const x = i * cw + cw * 0.08;
      const y = j * rh + rh * 0.14;
      const a = cw * 0.84;
      const t = rh * 0.76;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, a, t);
      ctx.fillStyle = 'rgba(30,30,34,0.78)';
      ctx.fillRect(x + a * 0.1, y + t * 0.3, a * 0.8, t * 0.58);
      ctx.fillStyle = c === '#eeeae0' || c === '#e3b13a' ? '#26333a' : '#f4ecd4';
      ctx.fillRect(x + a * 0.12, y + t * 0.1, a * 0.76, t * 0.1);
      const mx = x + a / 2;
      const my = y + t * 0.58;
      if (j % 3 === 0) { // a lure: body, eye and hook
        ctx.fillStyle = pick(['#ffd23c', '#ff6a3c', '#7be0a0', '#f4ecd4'], r());
        ctx.beginPath();
        ctx.ellipse(mx, my, a * 0.28, t * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#d8d8d4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(mx + a * 0.14, my + t * 0.13, t * 0.06, 0, Math.PI);
        ctx.stroke();
      } else if (j % 3 === 1) { // a spool of line
        ctx.fillStyle = pick(['#7be0a0', '#c9d6da', '#ffb04a'], r());
        ctx.beginPath();
        ctx.arc(mx, my, a * 0.27, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#26333a';
        ctx.beginPath();
        ctx.arc(mx, my, a * 0.1, 0, Math.PI * 2);
        ctx.fill();
      } else { // sinkers and floats
        for (let n = 0; n < 6; n++) {
          ctx.fillStyle = n % 2 ? '#c9d6da' : '#e0503c';
          ctx.beginPath();
          ctx.arc(mx + ((n % 3) - 1) * a * 0.22, my + (n < 3 ? -1 : 1) * t * 0.1, a * 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
};

/* ------------------------------------------------------------------ Night Shift Donuts */

const ICING = ['#e77aa8', '#5a3222', '#f3e2bc', '#e7a03c', '#f6f0e4', '#c25a86'] as const;

/** Slanted trays of donuts seen face-on */
const donutTrays = (seed: number, cols: number, rows: number): Draw => (ctx, w, h) => {
  const r = rand(seed);
  ctx.fillStyle = '#b8966a';
  ctx.fillRect(0, 0, w, h);
  const rh = h / rows;
  const cw = w / cols;
  for (let j = 0; j < rows; j++) {
    let ice = '';
    for (let i = 0; i < cols; i++) {
      if (i % 4 === 0) ice = pick(ICING, r());
      const x = (i + 0.5) * cw;
      const y = (j + 0.5) * rh;
      const a = Math.min(cw * 0.44, rh * 0.34);
      ctx.fillStyle = '#c98842';
      ctx.beginPath();
      ctx.arc(x, y, a, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ice;
      ctx.beginPath();
      ctx.arc(x, y - a * 0.06, a * 0.84, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a5a2c';
      ctx.beginPath();
      ctx.arc(x, y, a * 0.27, 0, Math.PI * 2);
      ctx.fill();
      for (let n = 0; n < 8; n++) {
        const t = r() * Math.PI * 2;
        ctx.fillStyle = pick(['#4ae0d0', '#ffd23c', '#ffffff', '#ff6a55'], r());
        if (i % 8 < 4) ctx.fillRect(x + Math.cos(t) * a * 0.58, y + Math.sin(t) * a * 0.58, a * 0.13, a * 0.07);
      }
    }
    ctx.fillStyle = '#a8aeb0';
    ctx.fillRect(0, (j + 1) * rh - rh * 0.09, w, rh * 0.09);
    ctx.fillStyle = '#ffffff';
    for (let i = 1; i < cols; i += 4) ctx.fillRect(i * cw, (j + 1) * rh - rh * 0.085, cw * 1.4, rh * 0.07);
  }
};

export function dressDonuts(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const k = shopKit(group, b, STOCK_Z, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const pink = std(0xe08aac, 0.8);
  const cream = std(0xd8c8a6, 0.92);
  const choc = std(0x5a3626, 0.75);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const white = std(0xf2ede2, 0.75);
  const black = std(0x242125, 0.6);
  const teal = std(0x3a9a94, 0.75);
  const dough = std(0xc98842, 0.85);
  const icing = [std(0xe77aa8, 0.6), choc, std(0xf3e2bc, 0.7), std(0xe7a03c, 0.65)];
  k.shell(7, tiles('#e7bccb', '#f1e6d2', '#c79aa9'), 1.1, [[pink, 0, 1.15], [choc, 1.15, 1.24], [cream, 1.24, CEIL]], cream);
  const ring = new THREE.TorusGeometry(0.075, 0.04, 8, 14);
  const donut = (x: number, y: number, z: number, n: number) => {
    for (const [m, dy, s] of [[dough, 0.04, 1], [icing[n % 4], 0.056, 0.93]] as const) {
      const d = new THREE.Mesh(ring, m);
      d.rotation.x = Math.PI / 2;
      d.scale.setScalar(s);
      d.position.set(x, y + dy, z);
      group.add(d);
    }
  };

  // a padded bench down the left wall, tables and stools
  const bench = fixture('wall_bench');
  box(choc, bench.w, 0.3, bench.d, bench.x, 0.21, bench.z);
  box(pink, bench.w, 0.14, bench.d, bench.x, 0.43, bench.z);
  box(pink, 0.16, 0.46, bench.d, bench.x - 0.22, 0.72, bench.z);
  for (let i = 1; i < 6; i++) box(std(0xc26f90, 0.8), 0.17, 0.44, 0.02, bench.x - 0.215, 0.72, bench.z - bench.d / 2 + (i * bench.d) / 6);
  DONUT_TABLE_Z.forEach((z, i) => {
    cyl(white, 0.4, 0.05, -5.35, 0.755, z, 'y', 24);
    cyl(chrome, 0.41, 0.03, -5.35, 0.74, z, 'y', 24);
    cyl(chrome, 0.045, 0.66, -5.35, 0.4, z, 'y', 10);
    cyl(chrome, 0.22, 0.04, -5.35, 0.09, z, 'y', 16);
    stool(k, -4.5, z, 0.5, chrome, i % 2 ? teal : choc);
    cyl(white, 0.13, 0.015, -5.42, 0.79, z - 0.1, 'y', 16);
    donut(-5.42, 0.795, z - 0.1, i);
    mug(k, -5.2, 0.78, z + 0.15, i === 1 ? pink : white);
  });

  // the window case: three trays under glass, facing the street and the shop
  const kase = fixture('donut_case');
  box(pink, kase.w, 0.5, kase.d, kase.x, 0.31, kase.z);
  box(choc, kase.w + 0.02, 0.06, kase.d + 0.02, kase.x, 0.12, kase.z);
  for (const y of [0.57, 0.84, 1.13]) box(chrome, kase.w, 0.03, kase.d, kase.x, y, kase.z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(chrome, 0.03, 0.56, 0.03, kase.x + sx * (kase.w / 2 - 0.015), 0.85, kase.z + sz * (kase.d / 2 - 0.015));
  for (const s of [-1, 1]) box(clear(), kase.w - 0.06, 0.54, 0.01, kase.x, 0.85, kase.z + s * (kase.d / 2 - 0.02));
  for (const y of [0.585, 0.855]) for (let i = 0; i < 13; i++) for (const s of [-1, 1]) donut(kase.x - 1.44 + i * 0.24, y, kase.z + s * 0.14, Math.floor(i / 3) + (y > 0.7 ? 1 : 0) + (s > 0 ? 2 : 0));
  box(glow(0xfff2d0, 0xffe0a0, 0.6, 0.6), kase.w - 0.1, 0.02, 0.06, kase.x, 1.105, kase.z);
  for (let i = 0; i < 3; i++) { // boxes to go on top
    box(i % 2 ? white : pink, 0.42, 0.1, 0.34, kase.x + 1.1, 1.195 + i * 0.1, kase.z);
    box(choc, 0.425, 0.02, 0.08, kase.x + 1.1, 1.195 + i * 0.1, kase.z);
  }

  // the counter: till, a cake stand, napkins
  k.counter(COUNTER_Z, COUNTER_D, pink, white, choc);
  for (let i = 0; i < 5; i++) { // painted rings along the front
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.06, 8, 18), i % 2 ? choc : cream);
    m.rotation.y = IN;
    m.scale.x = 1;
    m.position.set(cx - 0.62, 0.55, COUNTER_Z - 1.2 + i * 0.6);
    group.add(m);
  }
  k.register(cx + 0.15, 1.11, 0);
  cyl(white, 0.05, 0.14, cx - 0.2, 1.18, 1.1, 'y', 12);
  cyl(white, 0.24, 0.02, cx - 0.2, 1.26, 1.1, 'y', 22);
  for (let i = 0; i < 6; i++) donut(cx - 0.2 + Math.cos(i * 1.047) * 0.14, 1.27, 1.1 + Math.sin(i * 1.047) * 0.14, i);
  donut(cx - 0.2, 1.36, 1.1, 0);
  box(chrome, 0.14, 0.16, 0.12, cx - 0.4, 1.19, 1.75);
  mug(k, cx - 0.3, 1.11, 2.1, white);
  box(pink, 0.34, 0.1, 0.42, cx + 0.2, 1.16, 2.2);

  // lit trays behind the counter
  const rack = fixture('back_rack');
  const rx = rack.x - rack.w / 2;
  box(chrome, rack.w - 0.04, 2.14, rack.d, rack.x + 0.02, 1.13, rack.z);
  mural(donutTrays(23, 20, 5), 1536, rack.d - 0.12, 1.98, rx + 0.03, 1.17, rack.z, -IN, true);
  for (let j = 0; j <= 5; j++) box(chrome, 0.12, 0.03, rack.d, rx + 0.03, 0.18 + j * 0.396, rack.z);
  light(0xffd8a0, 1.6, 2.6, 5.1, 2.1, 1);
  box(black, 0.08, 0.88, 3.5, 6.55, 2.85, 1);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#5a3626';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb4cf';
    ctx.textAlign = 'left';
    ctx.font = `bold ${Math.round(h * 0.17)}px Georgia`;
    ctx.fillText('BY THE DOZEN', w * 0.04, h * 0.24, w * 0.5);
    ctx.textAlign = 'right';
    ctx.fillText('3.20', w * 0.96, h * 0.24);
    ctx.fillStyle = '#f6ecd6';
    ctx.font = `bold ${Math.round(h * 0.14)}px Arial`;
    ([['Glazed', '.30'], ['Pink sprinkle', '.35'], ['Double shift', '.55'], ['Coffee, black', '.40'], ['Coffee, blacker', '.40'], ['Mystery filled', '.25']] as const).forEach(([n, p], i) => {
      const x = i < 3 ? 0.04 : 0.53;
      const y = h * (0.47 + (i % 3) * 0.2);
      ctx.textAlign = 'left';
      ctx.fillText(n, w * x, y, w * 0.32);
      ctx.textAlign = 'right';
      ctx.fillText(p, w * (x + 0.43), y);
    });
  }, 1024, 3.4, 0.8, 6.5, 2.85, 1, -IN, true);

  // coffee under the right window
  const bar = fixture('coffee_bar');
  box(choc, bar.w, 0.84, bar.d, bar.x, 0.49, bar.z);
  box(white, bar.w + 0.04, 0.05, bar.d + 0.02, bar.x, 0.93, bar.z);
  for (const x of [-0.85, -0.4]) {
    cyl(chrome, 0.16, 0.42, bar.x + x, 1.17, bar.z, 'y', 20);
    cyl(black, 0.17, 0.04, bar.x + x, 1.39, bar.z, 'y', 20);
    box(black, 0.05, 0.05, 0.1, bar.x + x, 1.04, bar.z - 0.19);
  }
  for (let i = 0; i < 9; i++) cyl(i % 3 ? white : pink, 0.045, 0.12, bar.x + 0.1 + (i % 3) * 0.12, 1.015 + Math.floor(i / 3) * 0.05, bar.z, 'y', 12);
  box(teal, 0.4, 0.14, 0.3, bar.x + 0.8, 1.025, bar.z);
  for (let i = 0; i < 4; i++) box(i % 2 ? white : pink, 0.07, 0.05, 0.22, bar.x + 0.66 + i * 0.093, 1.115, bar.z);

  // walls: a donut the size of a tyre, the neon, a clock stuck on nights
  neon(k, -4.9, 2.55, 2.7, 1.05, neonText([['Night Shift', '#ff7ab8', 0.42, 0.5], ['HOT AT MIDNIGHT', '#ffc23c', 0.18, 0.8]]), 0xff8ab0);
  for (const [m, r, t, z] of [[dough, 0.36, 0.17, 0.12], [icing[0], 0.36, 0.145, 0.17]] as const) {
    const big = new THREE.Mesh(new THREE.TorusGeometry(r, t, 12, 26), m);
    big.position.set(-2.75, 2.55, BACK + z);
    group.add(big);
  }
  for (let i = 0; i < 12; i++) {
    const s = box([teal, white, icing[3]][i % 3], 0.1, 0.035, 0.03, -2.75 + Math.cos(i * 0.524) * (0.3 + (i % 3) * 0.06), 2.55 + Math.sin(i * 0.524) * (0.3 + (i % 3) * 0.06), BACK + 0.315);
    s.rotation.z = i * 1.3;
  }
  mural(poster('#5a3626', '#f3c9d8', 'STAY UP', 'SLEEP IS FOR DAY SHIFT', 'city'), 384, 0.9, 1.05, -5.4, 1.35, BACK + 0.005, 0);
  clock(k, choc, 3.1, 2.7);
  sign('POLICE DISCOUNT', 'BOTH HANDS ON THE COUNTER', 2.1, 0.6, 5.1, 2.6, BACK + 0.03, 0, { bg: '#24507e', fg: '#f6ecd6', trim: '#ffb4cf' }, choc);
  mural(poster('#e77aa8', '#f6ecd6', 'SUNRISE GLAZE', 'GONE BY SIX', 'sun'), 384, 0.95, 1.3, -6.555, 2.3, 0.75, IN);
  sign('NO SLEEPING', 'WE CHECK', 1.7, 0.5, -6.55, 2.4, 2.45, IN, { bg: '#5a3626', fg: '#f0e2c4', trim: '#e08aac' }, choc);
  sign('ONE MORE FOR THE ROAD', '', 2.4, 0.36, -4.4, 2.98, FRONT, Math.PI, { bg: '#e08aac', fg: '#5a3626', trim: '#5a3626' }, choc);
  sign('REFILLS: ASK NICELY', '', 2.2, 0.36, 4.9, 2.98, FRONT, Math.PI, { bg: '#5a3626', fg: '#f6ecd6', trim: '#ffb4cf' }, choc);
  k.openSign(-5.6, 1.05);
  k.curtain([pink, cream], 16);
  for (const [x, z] of [[-4.6, 1.3], [-4.6, -0.6], [0.4, 1.3], [0.4, -0.6], [5, 1]] as const) k.panel(x, z, 0xffe6cc, 4.2, 1.15, 0.55, REACH);
  k.frontWall([-4.8, -2.8, 3, 5], 0xffe6cc);
  k.stockroom(7, 5.75, -3.2, 1.8);
  k.fitOut();
}

/* ------------------------------------------------------------------ Pier Nine Diner */

export function dressPier(group: THREE.Group, b: BuildingDef): void {
  const cx = 4.4;
  const k = shopKit(group, b, STOCK_Z, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const navy = std(0x2f4f74, 0.8);
  const white = std(0xefece2, 0.8);
  const cream = std(0xcbc7b4, 0.92);
  const red = std(0xc2362e, 0.65);
  const chrome = std(0xbfc4c6, 0.5, 0.45);
  const steel = std(0xa4a9aa, 0.5, 0.4);
  const brass = std(0xc79a3c, 0.45, 0.45);
  const black = std(0x222225, 0.6);
  const wood = std(0x8d5f3c, 0.75);
  const yellow = std(0xe3b13a, 0.7);
  const crust = std(0xd09a58, 0.85);
  k.shell(8, tiles('#38506b', '#d9d6c8', '#8e9498'), 1.2, [[navy, 0, 1.15], [red, 1.15, 1.24], [cream, 1.24, CEIL]], cream);

  const sauces = (x: number, y: number, z: number) => {
    cyl(red, 0.03, 0.18, x, y + 0.09, z, 'y', 10);
    cyl(yellow, 0.03, 0.18, x, y + 0.09, z + 0.09, 'y', 10);
    box(chrome, 0.11, 0.15, 0.08, x, y + 0.075, z - 0.12);
  };
  const plate = (x: number, y: number, z: number, food: 'fish' | 'chowder') => {
    cyl(white, 0.16, 0.02, x, y + 0.01, z, 'y', 18);
    if (food === 'fish') {
      for (const o of [-0.03, 0.03]) box(crust, 0.2, 0.035, 0.05, x - 0.02, y + 0.037, z + o).rotation.y = 0.3 + o * 3;
      for (let i = 0; i < 5; i++) box(yellow, 0.09, 0.016, 0.016, x + 0.02 + (i % 2) * 0.03, y + 0.03 + i * 0.006, z + 0.075).rotation.y = i * 0.8;
    } else {
      cyl(white, 0.095, 0.06, x, y + 0.05, z, 'y', 18);
      cyl(std(0xeadfbe, 0.6), 0.08, 0.006, x, y + 0.08, z, 'y', 18);
    }
  };

  // two booths down the left wall
  PIER_BOOTH_Z.forEach((z, i) => {
    if (!k.booth(-6.5, z, 2.1, red)) {
      box(white, 1.86, 0.06, 0.8, -6.5, 0.77, z);
      box(chrome, 1.88, 0.035, 0.82, -6.5, 0.765, z);
      cyl(chrome, 0.05, 0.66, -6.4, 0.4, z, 'y', 10);
      cyl(chrome, 0.24, 0.04, -6.4, 0.09, z, 'y', 16);
      for (const s of [-1, 1]) {
        const sz = z + s * 0.98;
        box(red, 2.1, 0.4, 0.5, -6.5, 0.28, sz - s * 0.03);
        box(red, 2.1, 0.62, 0.18, -6.5, 0.82, sz + s * 0.19);
        box(white, 2.11, 0.1, 0.19, -6.5, 1.09, sz + s * 0.19);
      }
    }
    sauces(-7.25, 0.8, z);
    plate(-6.15, 0.8, z - 0.2, i ? 'chowder' : 'fish');
    plate(-6.6, 0.8, z + 0.2, i ? 'fish' : 'chowder');
    mug(k, -5.8, 0.8, z + 0.18, white);
    // a brass porthole over each
    cyl(brass, 0.42, 0.08, -7.55, 2.15, z, 'x', 28);
    cyl(glow(0x8fc4d6, 0x4a86a8, 0.45, 0.25), 0.33, 0.1, -7.55, 2.15, z, 'x', 28);
    for (let j = 0; j < 8; j++) cyl(steel, 0.022, 0.1, -7.545, 2.15 + Math.sin(j * 0.785) * 0.375, z + Math.cos(j * 0.785) * 0.375, 'x', 8);
    box(black, 0.015, 1, 0.015, -6.4, CEIL - 0.5, z);
    cyl(navy, 0.2, 0.12, -6.4, 2.88, z, 'y', 18);
    cyl(glow(0xfff0c8, 0xffdc98, 0.9, 0.6), 0.17, 0.02, -6.4, 2.815, z, 'y', 18);
    light(0xffdba0, 1.2, 2.6, -5.9, 2, z);
  });
  lifeRing(group, k, -7.5, 2.7, 1.38, IN, 0.3);

  // one table in the middle
  const table = fixture('table');
  if (!k.table(table.x, table.z, 0.8, white)) {
    cyl(white, 0.48, 0.05, table.x, 0.775, table.z, 'y', 24);
    cyl(chrome, 0.49, 0.03, table.x, 0.76, table.z, 'y', 24);
    cyl(chrome, 0.045, 0.66, table.x, 0.4, table.z, 'y', 10);
    cyl(chrome, 0.25, 0.04, table.x, 0.09, table.z, 'y', 16);
  }
  sauces(table.x - 0.2, 0.8, table.z + 0.02);
  mug(k, table.x + 0.2, 0.8, table.z - 0.15, white);
  for (const s of [-1, 1]) {
    const cz = table.z + s * 0.95;
    if (k.chair(table.x, cz, s > 0 ? Math.PI : 0, navy)) continue;
    for (const p of [-0.18, 0.18]) for (const q of [-0.18, 0.18]) box(chrome, 0.03, 0.42, 0.03, table.x + p, 0.27, cz + q);
    box(navy, 0.42, 0.06, 0.42, table.x, 0.48, cz);
    box(navy, 0.42, 0.3, 0.05, table.x, 0.8, cz + s * 0.2);
    for (const p of [-0.18, 0.18]) box(chrome, 0.03, 0.46, 0.03, table.x + p, 0.7, cz + s * 0.2);
  }

  // the counter and its stools
  k.counter(COUNTER_Z, COUNTER_D, navy, white, red);
  for (let i = 0; i < 9; i++) box(white, 0.02, 0.76, 0.03, cx - 0.655, 0.53, COUNTER_Z - 1.4 + i * 0.35);
  for (const z of PIER_STOOL_Z) stool(k, 3.32, z, 0.78, chrome, red);
  k.register(cx + 0.2, 1.11, -0.2);
  plate(cx - 0.38, 1.11, 0.45, 'fish');
  mug(k, cx - 0.4, 1.11, 0.75, white);
  sauces(cx - 0.35, 1.11, 1.2);
  plate(cx - 0.38, 1.11, 1.95, 'chowder');
  cyl(clear(), 0.13, 0.26, cx + 0.1, 1.24, 2.2, 'y', 18); // oyster crackers
  cyl(crust, 0.12, 0.17, cx + 0.1, 1.2, 2.2, 'y', 18);
  cyl(red, 0.135, 0.04, cx + 0.1, 1.39, 2.2, 'y', 18);

  // the galley: fryers under a hood, coffee, stacked plates
  const bar = fixture('back_bar');
  box(steel, bar.w, 0.9, bar.d, bar.x, 0.51, bar.z);
  box(chrome, bar.w + 0.04, 0.05, bar.d + 0.04, bar.x, 0.98, bar.z);
  for (let i = 0; i < 4; i++) {
    box(std(0x8f9595, 0.6, 0.3), 0.02, 0.72, 0.9, bar.x - 0.46, 0.5, bar.z - 1.5 + i);
    box(black, 0.03, 0.03, 0.4, bar.x - 0.48, 0.78, bar.z - 1.5 + i);
  }
  for (const z of [1.75, 2.4]) {
    box(black, 0.6, 0.12, 0.54, bar.x, 1.06, z);
    box(std(0xb8802c, 0.35), 0.5, 0.01, 0.44, bar.x, 1.125, z);
    box(steel, 0.34, 0.12, 0.3, bar.x + 0.02, 1.17, z);
    for (let i = 0; i < 5; i++) box(yellow, 0.24, 0.02, 0.02, bar.x + 0.02, 1.24, z - 0.1 + i * 0.05);
    box(black, 0.34, 0.03, 0.03, bar.x - 0.3, 1.24, z);
  }
  box(steel, 0.86, 0.46, 1.7, bar.x, 2.6, 2.05);
  box(chrome, 0.9, 0.07, 1.74, bar.x, 2.37, 2.05);
  box(steel, 0.5, CEIL - 2.8, 0.6, bar.x + 0.12, (CEIL + 2.8) / 2, 2.05);
  for (const z of [-0.65, -0.1]) {
    cyl(chrome, 0.19, 0.54, bar.x, 1.28, z, 'y', 20);
    cyl(black, 0.2, 0.05, bar.x, 1.57, z, 'y', 20);
    box(black, 0.1, 0.05, 0.04, bar.x - 0.22, 1.12, z);
    box(glow(0xff6a4a, 0xff3a20, 0.9, 1.2), 0.02, 0.04, 0.04, bar.x - 0.19, 1.26, z);
  }
  for (let i = 0; i < 12; i++) cyl(white, 0.055, 0.1, bar.x - 0.15 + Math.floor((i % 6) / 3) * 0.16, 1.06 + Math.floor(i / 6) * 0.105, 0.4 + (i % 3) * 0.16, 'y', 10);
  for (let i = 0; i < 8; i++) cyl(white, 0.15, 0.018, bar.x - 0.05, 1.02 + i * 0.02, 1.15, 'y', 16);
  box(black, 0.08, 1.1, 2.3, 7.55, 2.35, -0.05);
  mural((ctx, w, h) => {
    ctx.fillStyle = '#22344c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c2362e';
    ctx.fillRect(0, 0, w, h * 0.24);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.15)}px Georgia`;
    ctx.fillText('OFF THE BOAT', w / 2, h * 0.175, w * 0.9);
    ctx.fillStyle = '#e8dfc6';
    ctx.font = `bold ${Math.round(h * 0.11)}px Arial`;
    ([['Fish & chips', '3.10'], ['Clam chowder', '1.90'], ['Crab roll', '3.45'], ['Pier Nine stack', '2.70'], ['Coffee', '.45']] as const).forEach(([n, p], i) => {
      ctx.textAlign = 'left';
      ctx.fillText(n, w * 0.06, h * (0.38 + i * 0.137), w * 0.62);
      ctx.textAlign = 'right';
      ctx.fillText(p, w * 0.94, h * (0.38 + i * 0.137));
    });
  }, 1024, 2.2, 1, 7.5, 2.35, -0.05, -IN, true);
  light(0xffd9a0, 1.8, 3.4, 6.1, 2.2, 1);

  // pies in the right window
  const pies = fixture('pie_case');
  box(wood, pies.w, 0.62, pies.d, pies.x, 0.37, pies.z);
  for (const y of [0.69, 0.93, 1.18]) box(chrome, pies.w, 0.03, pies.d, pies.x, y, pies.z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(chrome, 0.03, 0.48, 0.03, pies.x + sx * (pies.w / 2 - 0.015), 0.93, pies.z + sz * (pies.d / 2 - 0.015));
  for (const y of [0.705, 0.945]) for (let i = 0; i < 6; i++) {
    cyl(crust, 0.18, 0.05, pies.x - 1.05 + i * 0.42, y + 0.025, pies.z, 'y', 18);
    cyl(std([0xa8342c, 0xe0b45a, 0x5a2f4a, 0xf0e2b0][(i + (y > 0.8 ? 2 : 0)) % 4], 0.7), 0.15, 0.03, pies.x - 1.05 + i * 0.42, y + 0.045, pies.z, 'y', 18);
  }
  sign('PIE', 'BECAUSE FISH ISN’T DESSERT', 1.7, 0.4, pies.x, 0.38, pies.z - pies.d / 2 - 0.01, Math.PI, { bg: '#c2362e', fg: '#ffffff', trim: '#f2d98a' }, wood);

  // walls: neon, a ship's wheel, the clock
  neon(k, -5.4, 2.5, 3, 1.1, neonText([['Pier Nine', '#ff5a48', 0.44, 0.52], ['CHOWDER · CHIPS · GOSSIP', '#4ae0d0', 0.16, 0.82]]), 0xff8a60);
  if (!k.put('shop_wheel', -2.95, 2.5, BACK - 0.01)) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 28), wood);
    wheel.position.set(-2.95, 2.5, BACK + 0.09);
    group.add(wheel);
    cyl(brass, 0.1, 0.12, -2.95, 2.5, BACK + 0.09, 'z', 16);
    for (let i = 0; i < 4; i++) cyl(wood, 0.026, 1.16, -2.95, 2.5, BACK + 0.09, 'y', 8).rotation.z = (i * Math.PI) / 4;
  }
  clock(k, red, 3.2, 2.7);
  sign('CATCH OF THE DAY', 'ASK. DON’T ASK WHERE.', 2.3, 0.62, 5.6, 2.6, BACK + 0.03, 0, { bg: '#2f4f74', fg: '#efece2', trim: '#e3b13a' }, wood);
  mural(poster('#2f4f74', '#efe8d4', 'HARBOR DAYS', 'BOAT RACES · BRASS BAND', 'sun'), 384, 0.9, 1.15, -5.4, 1.3, BACK + 0.005, 0);
  sign('SEAT YOURSELF', '', 1.9, 0.36, -5, 2.98, FRONT, Math.PI, { bg: '#c2362e', fg: '#ffffff', trim: '#ffffff' }, chrome);
  sign('NO GULLS INSIDE', '', 2, 0.36, 5.4, 2.98, FRONT, Math.PI, { bg: '#2f4f74', fg: '#efece2', trim: '#e3b13a' }, chrome);
  k.openSign(-6, 1.05);
  k.curtain([navy, white], 16);
  for (const [x, z] of [[-4.6, 1.3], [-4.6, -0.6], [0.4, 1.3], [0.4, -0.6], [5.8, 1]] as const) k.panel(x, z, 0xffe8c4, 4.2, 1.15, 0.55, REACH);
  k.frontWall([-5.6, -3, 3, 5.6], 0xffe8c4);
  k.stockroom(8, 6.75, -3.2, 1.8);
  k.fitOut();
}

/* ------------------------------------------------------------------ Tide Line Liquor */

export function dressTide(group: THREE.Group, b: BuildingDef): void {
  const cx = 3.4;
  const k = shopKit(group, b, STOCK_Z, cx);
  const { std, glow, box, cyl, light, mural, sign, fixture } = k;
  const wood = std(0x8a6240, 0.75);
  const dark = std(0x3f3029, 0.78);
  const navy = std(0x33507e, 0.8);
  const sand = std(0xd6c69f, 0.92);
  const brass = std(0xc79a3c, 0.45, 0.45);
  const steel = std(0xa4a9aa, 0.5, 0.45);
  const black = std(0x1f1e22, 0.55);
  const red = std(0xb8332a, 0.7);
  const white = std(0xece6d6, 0.8);
  const rope = std(0xc2a068, 0.9);
  const green = std(0x2f4a34, 0.35);
  const wine = std(0x5a2430, 0.35);
  const amber = std(0xb5742a, 0.35);
  k.shell(7, boards('#7a5a40', ['#7a5a40', '#705138', '#83634a', '#694b33'], '#46321f'), 1.6, [[navy, 0, 1.15], [brass, 1.15, 1.22], [sand, 1.22, CEIL]], sand);
  const bottle = (x: number, y: number, z: number, m: THREE.Material, label: THREE.Material) => {
    cyl(m, 0.05, 0.22, x, y + 0.11, z, 'y', 12);
    cyl(m, 0.018, 0.12, x, y + 0.27, z, 'y', 8);
    cyl(label, 0.052, 0.09, x, y + 0.1, z, 'y', 12);
  };

  // the long shelf on the left wall
  const shelf = fixture('wall_shelf');
  const face = shelf.x + shelf.w / 2;
  if (!k.display({ x: shelf.x, z: shelf.z, len: shelf.d, deep: shelf.w, h: 2.16, yaw: IN, kinds: ['bottle', 'bottle', 'bottle', 'bottle', 'bottle'], color: k.hex(wood), trim: k.hex(brass) })) {
    box(wood, shelf.w - 0.06, 2.16, shelf.d, shelf.x - 0.03, 1.14, shelf.z);
    mural(bottles(71, 33, 5, '#2c2320'), 2048, shelf.d - 0.12, 2, face - 0.05, 1.16, shelf.z, IN);
    for (let j = 0; j <= 5; j++) box(wood, 0.12, 0.035, shelf.d, face - 0.02, 0.16 + j * 0.4, shelf.z);
    for (let i = 0; i <= 3; i++) box(dark, 0.13, 2.16, 0.06, face - 0.02, 1.14, shelf.z - shelf.d / 2 + 0.03 + (i * (shelf.d - 0.06)) / 3);
  }
  sign('RUM · MORE RUM · GIN', '', 3, 0.42, -6.55, 2.72, shelf.z, IN, { bg: '#33507e', fg: '#f4e6c0', trim: '#c79a3c' }, dark);

  // three rum barrels on the floor with bottles stood on them
  const barrels = fixture('barrels');
  for (let i = 0; i < 3; i++) {
    const z = barrels.z + (i - 1) * 0.94;
    cyl(wood, 0.38, 0.86, barrels.x, 0.49, z, 'y', 20);
    cyl(wood, 0.43, 0.46, barrels.x, 0.49, z, 'y', 20);
    for (const y of [0.16, 0.33, 0.65, 0.82]) cyl(steel, y === 0.16 || y === 0.82 ? 0.395 : 0.44, 0.045, barrels.x, y, z, 'y', 20);
    cyl(dark, 0.37, 0.02, barrels.x, 0.925, z, 'y', 20);
    for (let j = 0; j < 5; j++) bottle(barrels.x + Math.cos(j * 1.257 + i) * 0.22, 0.935, z + Math.sin(j * 1.257 + i) * 0.22, [amber, green, wine][(i + (j % 2)) % 3], j % 2 ? white : red);
  }

  // wine under the left window
  const bin = fixture('wine_bin');
  box(dark, bin.w, 0.1, bin.d, bin.x, 0.12, bin.z);
  for (const s of [-1, 0, 1]) box(wood, 0.06, 0.8, bin.d, bin.x + s * (bin.w / 2 - 0.03), 0.47, bin.z);
  box(wood, bin.w, 0.05, bin.d, bin.x, 0.84, bin.z);
  for (let j = 0; j < 3; j++) {
    if (j) box(wood, bin.w - 0.1, 0.025, bin.d - 0.08, bin.x, 0.16 + j * 0.23, bin.z);
    for (let i = 0; i < 14; i++) {
      const x = bin.x + (i < 7 ? -1.35 : 0.15) + (i % 7) * 0.2;
      const y = 0.24 + j * 0.23;
      cyl((i + j) % 3 ? green : wine, 0.062, 0.46, x, y, bin.z, 'z', 10);
      for (const s of [-1, 1]) cyl((i + j) % 2 ? red : brass, 0.03, 0.07, x, y, bin.z + s * 0.26, 'z', 8);
    }
  }
  for (let i = 0; i < 5; i++) bottle(bin.x - 1.25 + i * 0.27, 0.865, bin.z, i % 2 ? wine : green, white);
  // a ship in a bottle, on its stand
  for (const s of [-0.18, 0.18]) box(dark, 0.05, 0.1, 0.18, bin.x + 0.85 + s, 0.91, bin.z);
  cyl(clear(), 0.13, 0.6, bin.x + 0.85, 1.07, bin.z, 'x', 18);
  cyl(rope, 0.04, 0.14, bin.x + 1.22, 1.07, bin.z, 'x', 10);
  box(dark, 0.3, 0.05, 0.08, bin.x + 0.85, 1.02, bin.z);
  for (const [o, h] of [[-0.09, 0.11], [0, 0.14], [0.09, 0.1]] as const) box(white, 0.07, h, 0.015, bin.x + 0.85 + o, 1.05 + h / 2, bin.z);

  // the counter
  k.counter(COUNTER_Z, COUNTER_D, wood, dark, brass);
  for (const z of [-0.3, 0.55, 1.4, 2.25]) box(navy, 0.03, 0.6, 0.66, cx - 0.66, 0.52, z);
  k.register(cx + 0.15, 1.11, 0);
  for (let i = 0; i < 10; i++) {
    const m = [red, navy, brass, white][i % 4];
    cyl(m, 0.035, 0.12, cx - 0.42 + Math.floor(i / 5) * 0.13, 1.17, 0.75 + (i % 5) * 0.12, 'y', 8);
    cyl(m, 0.014, 0.06, cx - 0.42 + Math.floor(i / 5) * 0.13, 1.26, 0.75 + (i % 5) * 0.12, 'y', 6);
  }
  cyl(brass, 0.09, 0.05, cx - 0.3, 1.135, 1.9, 'y', 16); // a ship's bell for service
  cyl(brass, 0.07, 0.12, cx - 0.3, 1.21, 1.9, 'y', 16);
  for (let i = 0; i < 3; i++) box(rope, 0.3, 0.04, 0.2, cx + 0.1, 1.13 + i * 0.04, 2.15); // paper bags

  // a lit beer fridge behind it
  const fridge = fixture('beer_fridge');
  const fx = fridge.x - fridge.w / 2;
  if (!k.display({ x: fridge.x, z: fridge.z, len: fridge.d, deep: fridge.w, h: 1.96, yaw: -IN, kinds: ['bottle', 'tin', 'bottle', 'tin', 'bottle'], color: 0x8f999c, trim: 0xb9c0c2, doors: 3, ends: 'steel', seed: 1 })) {
    box(steel, fridge.w - 0.04, 2.16, fridge.d, fridge.x + 0.02, 1.14, fridge.z);
    mural(bottles(113, 27, 5, '#6f939e'), 1536, fridge.d - 0.16, 1.86, fx + 0.03, 1.12, fridge.z, -IN, true);
    box(navy, 0.1, 0.2, fridge.d, fx + 0.03, 2.13, fridge.z);
    for (let i = 0; i <= 3; i++) box(steel, 0.08, 1.96, 0.07, fx + 0.02, 1.12, fridge.z - fridge.d / 2 + 0.035 + (i * (fridge.d - 0.07)) / 3);
    for (let i = 0; i < 3; i++) box(black, 0.05, 0.5, 0.03, fx - 0.02, 1.15, fridge.z - 0.72 + i * 1.18);
  }
  light(0xd8f0ff, 1.3, 2.4, 5.1, 1.9, 1);
  sign('COLD AS THE HARBOR', '', 2.8, 0.42, 6.55, 2.68, 1, -IN, { bg: '#33507e', fg: '#e6f2f4', trim: '#8fc4d6' }, steel);

  // beer in the right window
  const beer = fixture('beer_stack');
  const cases: [THREE.Material, string, string, string][] = [[navy, '#33507e', '#f4e6c0', 'PIER 9'], [red, '#b8332a', '#f4ecd4', 'GULL'], [brass, '#c79a3c', '#3f2a20', 'BUOY']];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) {
    if (j === 3 && i !== 1 && i !== 2) continue;
    const [mat, bg, ink, name] = cases[(i + j * 2) % 3];
    const x = beer.x - 0.92 + i * 0.46;
    const y = 0.21 + j * 0.275;
    box(mat, 0.44, 0.265, beer.d - 0.06, x, y, beer.z);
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
    for (const s of [-1, 1]) mural(label, 160, 0.43, 0.255, x, y, beer.z + s * (beer.d / 2 - 0.025), s > 0 ? 0 : Math.PI);
    if (i === (j === 3 ? 1 : 0)) mural(label, 160, beer.d - 0.08, 0.255, x - 0.225, y, beer.z, -IN);
  }

  // walls: neon over painted waves, crossed oars, the clock
  neon(k, -4.6, 2.45, 2.7, 1.15, (ctx, w, h) => {
    neonText([['Tide Line', '#7fb4ff', 0.4, 0.5]])(ctx, w, h);
    ctx.lineWidth = h * 0.03;
    ctx.lineCap = 'round';
    for (const [y, c] of [[0.68, '#4ae0d0'], [0.82, '#7fb4ff']] as const) {
      ctx.strokeStyle = c;
      ctx.shadowColor = c;
      ctx.shadowBlur = h * 0.06;
      ctx.beginPath();
      for (let x = 0; x <= 60; x++) ctx.lineTo(w * (0.14 + (x / 60) * 0.72), h * (y + Math.sin(x * 0.63) * 0.035));
      ctx.stroke();
    }
  }, 0x80b0ff);
  if (!k.put('shop_oars', -2.64, 1.62, STOCK_Z + 0.17, 0, [1, 1, 1], { paint: k.hex(red) })) {
    for (const s of [-1, 1]) {
      const oar = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.2, 8), wood);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.42, 0.03), s > 0 ? red : navy);
      blade.position.y = -0.72;
      oar.add(shaft, blade);
      oar.position.set(-2.62, 2.6, BACK + 0.05 + (s > 0 ? 0.05 : 0));
      oar.rotation.z = s * 0.42;
      group.add(oar);
    }
  }
  if (!k.display({ x: -4.6, z: STOCK_Z + 0.31, len: 2.7, deep: 0.28, h: 0.94, y: 0.73, yaw: 0, kinds: ['bottle', 'bottle'], color: k.hex(wood), trim: k.hex(brass), seed: 1 })) {
    mural(bottles(37, 18, 2, '#2c2320'), 1024, 2.6, 0.84, -4.6, 1.2, BACK + 0.09, 0);
    box(wood, 2.7, 0.94, 0.1, -4.6, 1.2, BACK + 0.03);
  }
  clock(k, brass, 3.1, 2.7);
  sign('LAST ORDERS', 'BEFORE HIGH TIDE', 1.9, 0.6, 5.1, 2.65, BACK + 0.03, 0, { bg: '#1f1e22', fg: '#ffc23c', trim: '#7fb4ff' }, brass);
  sign('NO TABS', 'YES, EVEN YOU, CAPTAIN', 1.7, 0.5, 5.1, 1.75, BACK + 0.03, 0, { bg: '#7a2430', fg: '#e8dfc6', trim: '#c79a3c' }, dark);
  lifeRing(group, k, -6.5, 2.4, 3.65, IN, 0.28);
  sign('MIND THE GANGWAY', '', 2, 0.36, -4.6, 2.98, FRONT, Math.PI, { bg: '#33507e', fg: '#f4e6c0', trim: '#c79a3c' }, dark);
  sign('BAG IT, SAILOR', '', 1.8, 0.36, 5, 2.98, FRONT, Math.PI, { bg: '#b8332a', fg: '#f4ecd4', trim: '#f4ecd4' }, dark);
  k.openSign(-5.6, 1.05);
  k.curtain([navy, std(0x2b446b, 0.85)], 16);
  for (const [x, z] of [[-4.7, 1.3], [-4.7, -0.6], [0.4, 1.3], [0.4, -0.6], [5, 1]] as const) k.panel(x, z, 0xffe4b8, 4.2, 1.15, 0.55, REACH);
  k.frontWall([-4.8, -2.8, 3, 5], 0xffe4b8);
  k.stockroom(7, 5.75, -3.2, 1.8);
  k.fitOut();
}
