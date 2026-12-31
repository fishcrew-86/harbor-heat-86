import { registerIn } from '../data/shopRegisters';
import * as THREE from 'three';
import { SHOP_FIXTURES } from '../data/exchangeShops';
import { shopWindows } from '../sim/shopGlass';
import type { BuildingDef } from '../data/types';
import type { Draw } from './interiorKit';
import { face, type Face } from './roomArt';
import { mapToMetres, shadeMap, SHADES, type Shade } from './roomPatterns';
import { createShopArt, darker, hangAll, type StockKind } from './shopArt';

/**
 * What the hand-dressed Quick Stops share. Local frame: the building's centre, front door towards +z, stockroom behind
 * the wall at z = stockZ. Solid pieces sit on the boxes in data/exchangeShops.ts, data/oldTownShops.ts,
 * data/docksShops.ts and data/portMarshShops.ts.
 */
export const CEIL = 3.9; // hung below the building's glowing accent band
export const WALL = 0.36;

/**
 * How much of its own colour a wall, floor or painted panel gives off. The point lights are kept short so they don't
 * shine through the walls onto the awning and the street; this fills the room in their place, and cannot leak.
 */
export const FILL = 0.24;

export const rand = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
export const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length) % list.length];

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

/** A stretch of wall in one piece with the openings cut out, so no joins show. Null when no opening falls in it. */
export function wallWithOpenings([x0, x1, y0, y1]: Rect, holes: Rect[], depth: number): THREE.BufferGeometry | null {
  const cut = holes.filter(([a0, a1, b0, b1]) => a0 > x0 && a1 < x1 && b0 > y0 && b1 < y1);
  if (!cut.length) return null;
  const corners = ([p, q, r, s]: Rect) => [[p, r], [q, r], [q, s], [p, s]].map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(corners([x0, x1, y0, y1]));
  shape.holes = cut.map((h) => new THREE.Path(corners(h)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
}

/** What each shop's walls are covered in, below and above the rail, and what hangs where there is room */
interface Dressing { dado: Shade; over: Shade; hang: string[] }
const DRESSING: Record<string, Dressing> = {
  exchange_records: { dado: 'planks', over: 'arches', hang: ['print:laser', 'print:festival', 'speaker', 'print:face'] },
  exchange_video: { dado: 'padded', over: 'stripes', hang: ['print:invader', 'print:laser', 'speaker', 'print:tide'] },
  exchange_diner: { dado: 'tiles', over: 'plaster', hang: ['print:pie', 'payphone', 'print:menu', 'print:yacht', 'mirror'] },
  exchange_mart: { dado: 'tiles', over: 'plaster', hang: ['print:sale', 'noticeboard', 'print:days', 'print:hours'] },
  old_town_pawn: { dado: 'planks', over: 'stripes', hang: ['print:certificate', 'print:portrait', 'shelf', 'print:hills'] },
  old_town_lunch_counter: { dado: 'beadboard', over: 'plaster', hang: ['print:pie', 'noticeboard', 'print:rowers', 'print:hours'] },
  old_town_corner_market: { dado: 'beadboard', over: 'plaster', hang: ['print:fruit', 'print:sale', 'noticeboard', 'print:days'] },
  old_town_liquor: { dado: 'planks', over: 'bricks', hang: ['print:yacht', 'mirror', 'print:hours', 'print:festival'] },
  docks_bait: { dado: 'beadboard', over: 'planks', hang: ['print:lighthouse', 'print:tide', 'noticeboard', 'hooks'] },
  docks_donuts: { dado: 'tiles', over: 'sprigs', hang: ['print:pie', 'print:days', 'noticeboard', 'print:hours'] },
  docks_diner: { dado: 'beadboard', over: 'plaster', hang: ['print:yacht', 'print:menu', 'payphone', 'print:lighthouse'] },
  docks_liquor: { dado: 'planks', over: 'plaster', hang: ['print:yacht', 'print:sunset', 'print:hours', 'mirror'] },
  port_mart: { dado: 'blocks', over: 'blocks', hang: ['print:hours', 'timeclock', 'print:safety', 'print:days'] },
  port_lunch: { dado: 'tiles', over: 'plaster', hang: ['print:rota', 'hooks', 'print:pie', 'print:menu'] },
  marsh_gas: { dado: 'blocks', over: 'blocks', hang: ['print:tyres', 'print:engine', 'payphone', 'print:routes'] },
  marsh_bait: { dado: 'planks', over: 'planks', hang: ['print:lighthouse', 'hooks', 'print:tide', 'print:hills'] },
};
const PLAIN: Dressing = { dado: 'beadboard', over: 'plaster', hang: ['print:hours', 'print:sale'] };

/** Finishes, lights and furniture every hand-dressed shop shares. The counter's centre is at `counterX`. */
export function shopKit(group: THREE.Group, b: BuildingDef, stockZ: number, counterX: number) {
  const id = b.id;
  const side = b.interior?.doorSide;
  const hd = (side === 'west' || side === 'east' ? b.width : b.depth) / 2; // centre to the front wall
  const holes = frontWindowHoles(b);
  const kit = createShopArt(group, FILL);
  const look = DRESSING[id] ?? PLAIN;
  /** What `finish` needs to know about the walls once they stand */
  const room = { hw: 0, rail: 1.1, trim: 0xe6ddc8, stockX: 0 };
  const { std, glow, box, cyl, light, paint } = kit;
  const fixture = (name: string) => SHOP_FIXTURES[id].find((p) => p.id === name)!;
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
    kit.shell.add(m);
  };
  /** Floor, hung ceiling, wall finishes (bands of [material, from, to]) and the stockroom wall. */
  const shell = (hw: number, floor: Draw, tile: number, bands: [THREE.Material, number, number][], stock: THREE.Material) => {
    const before = new Set(group.children);
    const ix = hw - WALL;
    const iz = hd - WALL;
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
    // the walls have copies of their own: the same colours are on the furniture, which has no pattern
    const lined = new Map<THREE.Material, Shade>();
    const lining = (mat: THREE.Material, shade: Shade) => {
      const own = (mat as THREE.MeshStandardMaterial).clone();
      const map = kit.ready ? shadeMap(shade) : null;
      Object.assign(own, { map, emissiveMap: map, emissive: own.color.clone(), emissiveIntensity: FILL });
      lined.set(own, shade);
      return own;
    };
    stock = lining(stock, look.over);
    bands.forEach(([colour, y0, y1], i) => {
      const h = y1 - y0;
      const y = (y0 + y1) / 2;
      const narrow = h < 0.5; // rails and stripes stand proud of the wall between them
      const t = narrow ? 0.08 : 0.05;
      const mat = lining(colour, narrow ? 'plaster' : i ? look.over : look.dado);
      for (const s of [-1, 1]) {
        box(mat, t, h, iz * 2, s * (ix - t / 2), y, 0);
        // the front and back walls stop either side of the doors
        box(mat, ix - 1.95, h, t, s * (1.95 + (ix - 1.95) / 2), y, -(iz - t / 2));
        const run: Rect = s < 0 ? [-ix, -1.95, y0, y1] : [1.95, ix, y0, y1];
        for (const [a, c, d, e] of wallAround(run, holes)) box(mat, c - a, e - d, t, (a + c) / 2, (d + e) / 2, iz - t / 2);
        box(mat, ix - 2, h, 0.29 + t, s * (2 + (ix - 2) / 2), y, stockZ);
      }
    });
    box(stock, 4, CEIL - 2.6, 0.34, 0, (CEIL + 2.6) / 2, stockZ); // over the stockroom doorway
    for (const e of [-1, 1]) box(stock, 3.9, CEIL - 3.32, 0.05, 0, (CEIL + 3.32) / 2, e * (iz - 0.025));
    // skirting
    const skirt = std(0x2c2623, 0.7);
    if (!kit.ready) for (const s of [-1, 1]) {
      box(skirt, 0.11, 0.14, iz * 2, s * (ix - 0.055), 0.13, 0);
      box(skirt, ix - 2, 0.14, 0.44, s * (2 + (ix - 2) / 2), 0.13, stockZ);
    }
    const walls = group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && !before.has(o));
    for (const m of walls) kit.shell.add(m);
    for (const [mat, shade] of lined) mapToMetres(walls.filter((m) => m.material === mat), SHADES[shade].size as [number, number]);
    Object.assign(room, { hw, rail: bands[0][2], trim: bands[1] ? kit.hex(bands[1][0]) : room.trim });
  };
  /** Strips across the stockroom doorway: they hide the back door from the street */
  const curtain = (mats: THREE.Material[], n: number) => {
    for (const s of [-1, 1]) box(mats[0], 4.02, 0.32, 0.05, 0, 2.6, stockZ + s * 0.195); // a pelmet each side covers the rail and the gap over it
    const [a, b] = [kit.hex(mats[0]), kit.hex(mats[1 % mats.length])];
    if (kit.row('shop_curtain', 0, 0.03, stockZ, 0, 3.98, { tint: { cloth_a: a, cloth_a_lo: darker(a, 0.93), cloth_b: b, cloth_b_lo: darker(b, 0.93) } })) return;
    const w = 4 / n;
    for (let i = 0; i < n; i++) box(mats[i % mats.length], w + 0.01, 2.6, 0.03, -2 + w * (i + 0.5), 1.33, stockZ + (i % 2) * 0.035);
  };
  /** Steel shelving of cartons, a trolley and a mop bucket, behind the curtain */
  const stockroom = (hw: number, x = hw - 1.25, z = -5, len = 2.8) => {
    const steel = std(0x7e868a, 0.5, 0.4);
    const cartons = [std(0xb98f5e, 0.95), std(0xa67c4d, 0.95), std(0xc9a676, 0.95)];
    const r = rand(hw * 97 + 5);
    const mid = (stockZ - hd + WALL) / 2;
    box(std(0xfff3d6, 0.5), 1.2, 0.05, 0.16, 0, CEIL - 0.04, mid);
    // by the shelving, whose cartons were near-black out at the edge of its reach
    light(0xffe2b0, 5, 6, kit.ready ? x - Math.sign(x) * 1.6 : 0, 3.3, mid);
    Object.assign(room, { stockX: x });
    if (kit.row('shop_rack', x, 0.06, z, Math.PI / 2, len - 0.02, { bay: 1.39, scaled: true })) return;
    for (const y of [0.16, 0.85, 1.62]) box(steel, 1, 0.05, len, x, y, z);
    for (const sx of [-0.47, 0.47]) for (const s of [-1, 1]) box(steel, 0.05, 1.64, 0.05, x + sx, 0.88, z + s * (len / 2 - 0.03));
    for (const y of [0.19, 0.88]) for (let i = 0; i < 4; i++) {
      const h = 0.34 + r() * 0.24;
      box(cartons[i % 3], 0.72, h, Math.min(0.56, len / 4.4), x + (r() - 0.5) * 0.12, y + h / 2, z + (i - 1.5) * (len / 4.18));
    }
  };
  const tube = glow(0xfdf6e6, 0xfff0d0, 0.75, 0.45);
  /** A ceiling light panel, and the light it gives. Kept low: at night the camera's exposure opens up and pale walls
   *  flare. Short-ranged: these lights cast no shadows, so a longer reach would light the street and the building next door. */
  const panel = (x: number, z: number, color: number, power: number, w = 1.15, d = 0.55, reach = 5.6) => {
    if (!kit.put('room_lamp_panel', x, CEIL - 0.005, z, 0, [(w + 0.1) / 1.32, 1, (d + 0.1) / 0.68])) {
      box(std(0x8d8a82, 0.6), w + 0.1, 0.06, d + 0.1, x, CEIL - 0.03, z);
      box(tube, w, 0.05, d, x, CEIL - 0.055, z);
    }
    light(color, power, reach, x, 2.8, z);
  };
  /** Small lights along the front wall, too short to reach the awning on its other side */
  const frontWall = (xs: number[], color: number) => {
    for (const x of xs) light(color, 1.6, 2.3, x, 2.1, hd - 2);
  };
  /** The shop's cash register, on its counter; the clerk stands on +x */
  const register = (shopId: string) => {
    const [x, y, z] = registerIn(shopId);
    if (kit.put('counter_till', x, y - 1.135, z, -Math.PI / 2)) return;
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
    const paint = kit.hex(body);
    const tint = { paint, paint_dark: darker(paint), top: kit.hex(top), trim: kit.hex(trim) };
    if (kit.row('shop_counter', counterX, 0, z, -Math.PI / 2, d - 0.02, { tint })) {
      for (const s of [-1, 1]) kit.put('shop_counter_end', counterX, 0, z + s * (d / 2 - 0.02), s > 0 ? -Math.PI / 2 : Math.PI / 2, 1, tint);
      return;
    }
    box(body, 1.3, 0.98, d - 0.04, counterX, 0.55, z);
    box(std(0x24211f, 0.8), 1.2, 0.12, d - 0.1, counterX, 0.12, z);
    box(top, 1.44, 0.07, d + 0.04, counterX, 1.075, z);
    box(trim, 1.33, 0.06, d, counterX, 0.94, z);
  };
  /** A neon OPEN sign hung in a front window, lettered on both sides */
  const openSign = (x: number, w = 1.05) => {
    const y = 1.68; // under the window's top bar
    const z = hd - 0.6;
    const h = w * 0.4;
    for (const s of [-1, 1]) {
      mural(neonText([['OPEN', '#ff5a48', 0.66, 0.73]], '#4ae0d0'), 384, w, h, x, y, z + s * 0.035, s > 0 ? 0 : Math.PI, true);
      cyl(std(0x9ea4a4, 0.55, 0.35), 0.008, CEIL - y - h / 2, x + s * w * 0.38, (CEIL + y + h / 2) / 2, z, 'y', 6);
    }
    box(std(0x232225, 0.6), w + 0.04, h + 0.04, 0.06, x, y, z);
  };
  /** Seats and tables from the art library, in the shop's colours. Each says false when the plain shapes are needed */
  const seat = (m: THREE.Material) => { const color = kit.hex(m); return { seat: color, seat_lo: darker(color), seat_hi: color }; };
  const stool = (x: number, z: number, h: number, cover: THREE.Material) => kit.put('stool_chrome', x, 0.065, z, 0, [0.92, (h - 0.065) / 0.77, 0.92], seat(cover));
  const chair = (x: number, z: number, yaw: number, cover: THREE.Material) => kit.put('chair_chrome', x, 0.065, z, yaw, [0.95, 0.94, 0.9], seat(cover));
  const table = (x: number, z: number, h: number, top: THREE.Material) => kit.put('cafe_table', x, 0.065, z, 0, [1.04, (h - 0.065) / 0.78, 1.04], { top: kit.hex(top) });
  /** A booth for four, the table's length along x: two benches and what they face */
  const booth = (x: number, z: number, len: number, cover: THREE.Material) => {
    const paint = kit.hex(cover);
    const tint = { paint, paint_dark: darker(paint, 0.84) };
    return kit.put('shop_booth_table', x, 0.065, z, 0, [(len - 0.2) / 1.9, 0.735 / 0.8, 1])
      && [-1, 1].every((s) => kit.put('shop_booth', x, 0.065, z + s * 0.98, s > 0 ? Math.PI : 0, [len / 2.1, 0.96, 1], tint));
  };
  /** Shelves hung on the front of the counter, full of small things; `at` is their middle along it */
  const counterRack = (at: number, len: number, h: number, kinds: readonly StockKind[], body: THREE.Material, trim: THREE.Material) =>
    kit.display({ x: counterX - 0.72, z: at, len, deep: 0.18, h, y: 0.16, yaw: -Math.PI / 2, kinds, color: kit.hex(body), trim: kit.hex(trim) });
  /** The housing behind a lit sign on top of a cooler, `len` along z: a coloured case with vents and a lid */
  const lightBox = (x: number, z: number, deep: number, len: number, h: number, y: number, color: number) => {
    if (!kit.ready) return;
    box(std(color, 0.6), deep, h, len, x, y + h / 2, z);
    box(std(0xa4a8a9, 0.5, 0.3), deep + 0.04, 0.04, len + 0.04, x, y + h, z);
    for (const s of [-1, 1]) kit.put('shop_steel_side', x, y, z + s * (len / 2 - 0.004), s > 0 ? 0 : Math.PI, [deep, h, 0.8], { paint: color, paint_dark: darker(color, 0.6), trim: 0xa4a8a9 });
  };
  /** What a drinks machine has over and round its plain body: a steel cap, a grille on top and corner strips */
  const machineTrim = (x: number, z: number, w: number, d: number, top: number, color: number) => {
    if (!kit.ready) return;
    const [steel, slot, body] = [std(0xb4b8b8, 0.45, 0.4), std(0x2c2c30, 0.8), std(darker(color, 0.88), 0.6)];
    box(steel, w + 0.03, 0.05, d + 0.03, x, top, z);
    box(body, w - 0.1, 0.05, d - 0.1, x, top + 0.04, z);
    for (let i = 0; i < 6; i++) box(slot, w * 0.5, 0.012, 0.03, x, top + 0.068, z - 0.15 + i * 0.06);
    for (const s of [-1, 1]) for (const e of [-1, 1]) box(steel, 0.03, top - 0.1, 0.03, x + s * (w / 2 - 0.005), top / 2 + 0.05, z + e * (d / 2 - 0.005));
  };
  /** The last step of every shop: fittings on the walls and ceiling, front and back. See ShopArt.finish */
  const fitOut = () => {
    const [ix, iz] = [room.hw - WALL - 0.05, hd - WALL - 0.05];
    const [shopSide, backSide] = [stockZ + 0.17, stockZ - 0.17];
    const glass = (f: Face) => { for (const [a, z, sill, head] of holes) f.used.push([a - 0.1, z + 0.1, sill - 0.1, head + 0.1]); return f; };
    const shop = [face(0, 1, shopSide, -ix, -2.02), face(1, 0, -ix, shopSide, iz), face(0, 1, shopSide, 2.02, ix), face(-1, 0, ix, shopSide, iz), glass(face(0, -1, iz, -ix, -1.95)), glass(face(0, -1, iz, 1.95, ix))];
    const rear = [face(0, 1, -iz, -ix, -1.95), face(0, 1, -iz, 1.95, ix), face(1, 0, -ix, -iz, backSide), face(-1, 0, ix, -iz, backSide), face(0, -1, backSide, -ix, -2.02), face(0, -1, backSide, 2.02, ix)];
    const wood = darker(room.trim, 0.55);
    kit.finish([...shop, ...rear], { casing: room.trim, casing_dark: darker(room.trim), wood, wood_dark: darker(wood), trim: 0xc9a45c, paint: 0x4c6068, paint_dark: 0x33434a }, (art) => {
      for (const f of [...shop, ...rear]) {
        art.run(f, 'skirting', 0.06, 0, { casing: 0x4a3d34, casing_dark: 0x352b25 });
        const open = f === shop[4] || f === shop[5] ? holes.filter(([a, z, sill, head]) => z > f.q0 && a < f.q1 && sill < room.rail + 0.05 && head > room.rail - 0.05) : [];
        art.run({ ...f, doors: [...f.doors, ...open.map(([a, z, , head]): Face['doors'][number] => [a, z, head])] }, 'rail', room.rail - 0.05, 0); // not across the windows
        art.run(f, 'trim', CEIL - 0.005, 0);
      }
      for (const f of [face(0, 1, shopSide, -2.02, 2.02), face(0, -1, backSide, -2.02, 2.02), face(0, -1, iz, -1.95, 1.95)]) art.run(f, 'trim', CEIL - 0.005, 0);
      art.hang(shop[4], 'switch', -2.2, 0.2);
      art.hang(shop[5], 'extinguisher', 2.35, 0.5);
      for (const f of [shop[1], shop[3]]) art.hang(f, 'grille', (f.q0 + f.q1) / 2 + 1, 2.5, 0, 3.32);
      hangAll(art, [shop[0], shop[2], shop[1], shop[3], shop[4], shop[5]], look.hang);
      for (const f of shop) for (let q = f.q0 + 0.8; q < f.q1 - 0.3; q += 3.4) art.hang(f, 'socket', q, 0.7);
      hangAll(art, rear, ['fusebox', 'print:rota', 'hooks', 'print:planner', 'timeclock', 'firstaid', 'print:safety', 'extinguisher', 'noticeboard', 'print:staff', 'thermostat', 'print:hands']);
      art.add('exit', 0, 3.42, iz, Math.PI);
      art.add('mat_rubber', 0, 0.07, hd - 1.35, 0, [1.2, 1, 0.7]);
      for (const [name, x, z] of [['vent', -2.3, 1.2], ['sprinkler', 2.4, 2.2], ['smoke', 2.4, 0.4], ['sprinkler', -2.4, 2.8]] as const) art.add(name, x, CEIL - 0.005, Math.min(z, hd - 1.2));
      art.add('smoke', room.stockX ? -Math.sign(room.stockX) * 2 : 2, CEIL - 0.005, (stockZ - hd) / 2);
    });
  };
  return { ...kit, stool, chair, table, booth, counterRack, lightBox, machineTrim, fitOut, fixture, openSign, mural, shell, curtain, stockroom, panel, frontWall, register, counter };
}

export const HUES = ['#d8432f', '#f0a32c', '#2a8f8a', '#24507e', '#f2e3bd', '#7b3f73', '#1f1d22', '#e77a9a', '#5b8f4c', '#efc93f'] as const;

/** A grid of made-up covers: record sleeves (square) or video boxes (tall, with a title bar) */
export function covers(seed: number, cols: number, rows: number, style: 'lp' | 'tape', bg: string, gap = 0.05): Draw {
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

export const LABELS = ['#b8332a', '#e3b13a', '#2f6f78', '#4f8a48', '#d9742c', '#e9e2cc', '#7b3f73', '#24507e'] as const;
/** Shelves of tins, boxes and bottles seen face-on: the painted front of a shelf unit */
export const goods = (seed: number, cols: number, rows: number, kinds: ('tin' | 'box' | 'bottle')[]): Draw => (ctx, w, h) => {
  const r = rand(seed);
  ctx.fillStyle = '#2f2a25';
  ctx.fillRect(0, 0, w, h);
  const rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const kind = kinds[j % kinds.length];
    const base = (j + 1) * rh - rh * 0.1;
    const cw = w / cols;
    let c = '';
    let ink = '';
    for (let i = 0; i < cols; i++) {
      if (i % 3 === 0) { // products come in runs of three
        c = pick(LABELS, r());
        ink = c === '#e9e2cc' || c === '#e3b13a' ? '#2f2a25' : '#f4ecd4';
      }
      const x = i * cw + cw * 0.07;
      const a = cw * 0.86;
      const t = rh * (kind === 'box' ? 0.78 : kind === 'tin' ? 0.56 : 0.76);
      const y = base - t;
      ctx.fillStyle = c;
      if (kind === 'bottle') {
        ctx.fillRect(x + a * 0.08, y + t * 0.36, a * 0.84, t * 0.64);
        ctx.fillRect(x + a * 0.34, y, a * 0.32, t * 0.4);
        ctx.fillStyle = '#f4ecd4';
        ctx.fillRect(x + a * 0.08, y + t * 0.52, a * 0.84, t * 0.26);
      } else {
        ctx.fillRect(x, y, a, t);
        ctx.fillStyle = ink;
        ctx.fillRect(x, y + t * 0.2, a, t * 0.16);
        ctx.beginPath();
        ctx.arc(x + a / 2, y + t * 0.65, a * 0.22, 0, Math.PI * 2);
        ctx.fill();
        if (kind === 'tin') {
          ctx.fillStyle = '#b9bcb6';
          ctx.fillRect(x, y, a, t * 0.07);
          ctx.fillRect(x, base - t * 0.07, a, t * 0.07);
        }
      }
    }
    ctx.fillStyle = '#d8d0b8';
    ctx.fillRect(0, base, w, rh * 0.1);
    ctx.fillStyle = '#b8332a';
    for (let i = 1; i < cols; i += 3) ctx.fillRect(i * cw + cw * 0.15, base + rh * 0.02, cw * 0.7, rh * 0.06);
  }
};

/** A neon wall sign: tube-lettering on a dark board */
export const neonText = (lines: [text: string, color: string, size: number, y: number][], rule?: string): Draw => (ctx, w, h) => {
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

export const poster = (bg: string, ink: string, title: string, sub: string, art: 'sun' | 'bolt' | 'city'): Draw => (ctx, w, h) => {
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
