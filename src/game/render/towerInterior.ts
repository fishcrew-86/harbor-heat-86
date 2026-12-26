import * as THREE from 'three';
import { CAB_D, CROWN_H, LOBBY_H, TERRACE, TOP_H, towerFrame, towerPieces, type TowerSpec } from '../data/towers';
import type { BuildingDef } from '../data/types';
import type { Piece } from '../data/furniture';
import { dataFace, drawPieces, makePalette, type Palette } from './furnitureMeshes';
import { createNeonSign } from './atmosphere';
import { createInteriorKit, type Draw, mergeStatic } from './interiorKit';
import type { FloorPattern, Shade } from './roomPatterns';
import type { PrintName } from './roomPrints';
import { fitOutTower, patternedCeiling, towerTiles } from './towerArt';
import { towerBody, towerCrown, towerFront, towerHelipad, towerRoofHouse, towerTerrace } from './towerShell';

/** The look of each tower in data/towers.ts: its colours, floors, light and wall pieces. Furniture is furnitureMeshes.ts. */
interface Theme {
  wood: number; trim: number; seat: number; top: number; carpet: number; wall: number; core: number;
  floor: [string, string]; light: number; sign: { bg: string; fg: string; trim: string };
}
const THEMES: Record<TowerSpec['theme'], Theme> = {
  auto: { wood: 0x5c6066, trim: 0xd3d8da, seat: 0x9c3a36, top: 0xe9e9e4, carpet: 0x7d3a38, wall: 0xb9b4ac, core: 0xcfd2d2, floor: ['#dcdcd6', '#34373b'], light: 0xfff0dc, sign: { bg: '#7e1f22', fg: '#ffffff', trim: '#d7dcde' } },
  neon: { wood: 0x3d5563, trim: 0x8fb4c0, seat: 0x31707f, top: 0xd5e2e6, carpet: 0x2f4d63, wall: 0x7f96a3, core: 0x9fb0ba, floor: ['#8fa3ad', '#7c919c'], light: 0xd6f2ff, sign: { bg: '#0c2430', fg: '#7df3ff', trim: '#ff6ec7' } },
  reserve: { wood: 0x6b4630, trim: 0xd9b364, seat: 0x35563f, top: 0xe6dfcf, carpet: 0x35563f, wall: 0xc9bfa8, core: 0xd8d0bf, floor: ['#e4dccb', '#8f9c8c'], light: 0xffe9c8, sign: { bg: '#1d3327', fg: '#f3e2b4', trim: '#c79a4c' } },
  exchange: { wood: 0x7a4f34, trim: 0xb98a4a, seat: 0x3f5f66, top: 0xcfc3aa, carpet: 0x41626a, wall: 0xa89c84, core: 0xb9ae98, floor: ['#c9bb9e', '#a8987a'], light: 0xffe4bc, sign: { bg: '#15282d', fg: '#ffc45a', trim: '#7cc4ce' } },
  apex: { wood: 0x4b3a5e, trim: 0xd8a0c0, seat: 0x7b4a78, top: 0xefe6ee, carpet: 0x5b4478, wall: 0xb9a9bd, core: 0xd5cad2, floor: ['#e8dfe6', '#c3aec4'], light: 0xffdcd2, sign: { bg: '#2a1838', fg: '#ffd6ee', trim: '#4fe0ea' } },
};
const N = Math.PI;
/** Finished floors over each storey's base: the lobby's tiles, sceneBuilder's slab, tiles on that, and the paving outside */
const LOBBY_FLOOR = 0.07;
const SLAB = 0.06;
const TOP_TILES = 0.066;
const DECK = 0.03;

/** Stands the pieces on the finished floor. A rail stays put: it is a sleeve over the bars sceneBuilder draws. */
function furnish(group: THREE.Group, pieces: Piece[], m: Palette, floor: number): void {
  drawPieces(group, pieces.filter((p) => p.kind !== 'rail'), m, floor);
  drawPieces(group, pieces.filter((p) => p.kind === 'rail'), m);
}

/** Each lobby's floor pattern, its ceiling and the pictures round it */
const FINISH: Record<TowerSpec['theme'], { floor: FloorPattern; ceiling: Shade; prints: PrintName[] }> = {
  auto: { floor: 'checker', ceiling: 'hung', prints: ['engine', 'tyres', 'sales', 'bold'] },
  neon: { floor: 'checker', ceiling: 'hung', prints: ['bold', 'laser', 'planner', 'city'] },
  reserve: { floor: 'cabochon', ceiling: 'plaster', prints: ['portrait', 'city', 'certificate', 'yacht'] },
  exchange: { floor: 'terrazzo', ceiling: 'hung', prints: ['sales', 'routes', 'city', 'planner'] },
  apex: { floor: 'cabochon', ceiling: 'plaster', prints: ['sunset', 'festival', 'bold', 'yacht'] },
};

/** The long pictures on the lobby's side walls */
const MURALS: Partial<Record<TowerSpec['theme'], Draw>> = {
  auto: (ctx, w, h) => {
    ['#e8b04c', '#e07a3e', '#c8443a', '#7e1f22'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, (h * i) / 4, w, h / 4 + 1);
    });
    ctx.fillStyle = '#1b1c20';
    ctx.fillRect(0, h * 0.8, w, h * 0.2);
    // a long low coupe in profile
    ctx.fillStyle = '#f2efe6';
    ctx.beginPath();
    const at: [number, number][] = [[0.12, 0.74], [0.13, 0.58], [0.34, 0.52], [0.45, 0.34], [0.62, 0.33], [0.74, 0.5], [0.88, 0.55], [0.9, 0.74]];
    at.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
    ctx.fill();
    ctx.fillStyle = '#29414f';
    ctx.beginPath();
    for (const [i, [x, y]] of ([[0.38, 0.51], [0.465, 0.385], [0.61, 0.375], [0.69, 0.5]] as [number, number][]).entries()) (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h));
    ctx.fill();
    for (const x of [0.25, 0.77]) for (const [r, c] of [[0.13, '#1b1c20'], [0.07, '#cfd4d6']] as [number, string][]) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(x * w, h * 0.74, r * h, 0, 7);
      ctx.fill();
    }
  },
  reserve: (ctx, w, h) => {
    // a banknote, the size of a wall
    ctx.fillStyle = '#b9c6a6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#35563f';
    for (let i = 0; i < 4; i++) {
      ctx.lineWidth = i ? 2 : 10;
      ctx.strokeRect(8 + i * 9, 8 + i * 9, w - 16 - i * 18, h - 16 - i * 18);
    }
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, h * (0.36 + i * 0.012), h * (0.4 - i * 0.006), 0, 0, 7);
      ctx.stroke();
    }
    ctx.fillStyle = '#35563f';
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.round(h * 0.5)}px Georgia`;
    ctx.fillText('86', w / 2, h * 0.67);
    ctx.font = `bold ${Math.round(h * 0.2)}px Georgia`;
    for (const x of [0.13, 0.87]) for (const y of [0.34, 0.82]) ctx.fillText('86', w * x, h * y);
  },
  apex: (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#2a1838');
    sky.addColorStop(0.6, '#c14b8a');
    sky.addColorStop(1, '#ffb26b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(w * 0.55, h * 0.62, h * 0.3, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#c14b8a';
    for (let i = 0; i < 4; i++) ctx.fillRect(w * 0.3, h * (0.6 + i * 0.075), w * 0.5, h * 0.022);
    ctx.fillStyle = '#1d3f57';
    ctx.fillRect(0, h * 0.84, w, h * 0.16);
    ctx.fillStyle = '#1b1026';
    [0.05, 0.12, 0.2, 0.27, 0.78, 0.86, 0.93].forEach((x, i) => ctx.fillRect(w * x, h * (0.5 + ((i * 3) % 5) * 0.07), w * 0.055, h));
  },
};

function setUp(outer: THREE.Group, b: BuildingDef, spec: TowerSpec) {
  const group = new THREE.Group();
  group.rotation.y = (spec.turn * N) / 2;
  outer.add(group);
  const plain = createInteriorKit(group);
  // a few shared finishes, so the static batcher can join pieces of different colours
  const kit = { ...plain, std: (color: number, roughness: number, metalness = 0) =>
    plain.std(color, roughness < 0.65 ? 0.55 : 0.85, metalness < 0.15 ? 0 : 0.3) };
  const t = THEMES[spec.theme];
  const m = makePalette(kit, t, spec.sign, spec.theme === 'neon' ? 'code' : 'stocks',
    [['R', spec.roofLabel], [String(spec.floors), spec.topLabel], [String(spec.floors), 'TERRACE'], [`2-${spec.floors - 1}`, 'STAFF ONLY'], ['1', 'LOBBY']]);
  return { group, kit, t, m, accent: b.accentColor ?? 0xe6b43c };
}

export function dressTower(outer: THREE.Group, b: BuildingDef, spec: TowerSpec): void {
  const { group, kit, t, m, accent } = setUp(outer, b, spec);
  const { std, box, light, sign, face } = kit;
  const { W, D, cabZ } = towerFrame(spec, b);
  const front = cabZ - CAB_D / 2;
  towerBody(kit, group, m, W, D, spec.topY, b.color, accent);
  towerFront(kit, m, m.dark, W, D, spec.theme === 'exchange' ? 1.2 : 2.6, b.color, t.trim);
  sign(spec.sign, '', 11, 1.3, 0, 6.1, -D / 2 - 0.12, N, t.sign, m.trim);
  // the city's big neon name signs, on the east wall and, where the doors and the billboard leave it free, the south
  const named = (width: number, x: number, z: number, yaw: number) => {
    const neon = createNeonSign(b.name, accent, Math.min(width - 2, 14));
    neon.position.set(x, 10.5, z);
    neon.rotation.y = yaw;
    outer.add(neon);
  };
  named(b.depth, b.width / 2 + 0.15, 0, N / 2);
  if (spec.theme === 'exchange') named(b.width, 0, b.depth / 2 + 0.15, 0);

  towerTiles(group, FINISH[spec.theme].floor, t.floor, W - 0.8, D - 0.8, LOBBY_FLOOR);
  const aisle = cabZ - 1.4 + D / 2;
  const carpet = std(t.carpet, 0.98);
  box(carpet, 3, 0.02, aisle - 0.6, 0, 0.085, -D / 2 + 0.5 + aisle / 2);
  for (const s of [-1, 1]) box(m.trim, 0.06, 0.025, aisle - 0.6, s * 1.5, 0.086, -D / 2 + 0.5 + aisle / 2);
  // ceiling: beams over lit panels
  patternedCeiling(kit, FINISH[spec.theme].ceiling, 0xece4d0, W - 0.8, D - 0.8, 0.06, LOBBY_H - 0.05);
  const bay = W / 4.2;
  for (const x of [-1.5, -0.5, 0.5, 1.5]) box(m.wood, 0.36, 0.28, D - 0.8, x * bay, LOBBY_H - 0.19, 0);
  const lampZ = [-D / 2 + 4.2, -D / 2 + 4.2 + (cabZ + D / 2 - 6) * 0.62];
  for (const z of [-D / 2 + 1.6, (lampZ[0] + lampZ[1]) / 2, front - 1.2]) box(m.wood, W - 0.8, 0.28, 0.36, 0, LOBBY_H - 0.19, z);
  for (const x of [-1, 0, 1]) for (const z of lampZ) { // the outer rows clear of the columns
    const [lx, w] = [x * (bay + 0.95), bay * 0.42];
    box(m.lamp, w, 0.05, 2, lx, LOBBY_H - 0.1, z);
    for (const s of [-1, 1]) {
      box(m.trim, 0.09, 0.1, 2.18, lx + s * (w / 2 + 0.045), LOBBY_H - 0.12, z);
      box(m.trim, w, 0.1, 0.09, lx, LOBBY_H - 0.12, z + s * 1.045);
    }
    for (const s of [-1, 0, 1]) box(m.trim, w, 0.05, 0.03, lx, LOBBY_H - 0.125, z + s * 0.5);
  }
  for (const x of [-1, 1]) {
    for (const z of lampZ) light(t.light, spec.theme === 'neon' ? 9 : 14, 19, x * (bay + 1.6), 3.1, z); // clear of the columns, which would glare
    light(t.light, 11, 14, x * W * 0.24, 3.4, D / 2 - 2.6);
  }
  light(t.light, 12, 16, 0, 3.1, lampZ[1]);
  // panelling along the sides and the back, stopping at the windows
  const wall = std(t.wall, 0.85);
  for (const s of [-1, 1]) {
    box(m.wood, 0.06, 1.2, D / 2 - 0.4, s * (W / 2 - 0.44), 0.6, D / 4 + 0.2);
    box(wall, 0.05, LOBBY_H - 1.2, D / 2 - 0.4, s * (W / 2 - 0.435), 1.2 + (LOBBY_H - 1.2) / 2, D / 4 + 0.2);
    box(m.trim, 0.09, 0.07, D / 2 - 0.4, s * (W / 2 - 0.45), 1.22, D / 4 + 0.2);
  }
  box(m.wood, W - 0.9, 1.2, 0.06, 0, 0.6, D / 2 - 0.44);
  box(wall, W - 0.9, LOBBY_H - 1.2, 0.05, 0, 1.2 + (LOBBY_H - 1.2) / 2, D / 2 - 0.435);
  box(m.trim, W - 0.9, 0.07, 0.09, 0, 1.22, D / 2 - 0.45);

  // the elevator bank: ours in the middle, two that only serve the staff floors
  box(std(t.core, 0.82, 0.12), 3.3, LOBBY_H - 2.6, 0.24, 0, (LOBBY_H + 2.6) / 2, front);
  for (const s of [-1, 1]) {
    const x = s * 4.3;
    box(m.trim, 2.1, 2.9, 0.08, x, 1.45, cabZ - 1.42);
    for (const l of [-1, 1]) box(m.steel, 0.86, 2.56, 0.06, x + l * 0.44, 1.3, cabZ - 1.47);
    sign(`2 - ${spec.floors - 1}  STAFF`, '', 1.6, 0.32, x, 3.12, cabZ - 1.44, N, t.sign, m.trim);
  }
  box(spec.theme === 'neon' ? m.dark : m.trim, 6.4, 0.9, 0.12, 0, 4.2, front - 0.15);
  sign(spec.sign, '', 6, 0.62, 0, 4.2, front - 0.2, N, t.sign, m.trim);
  box(m.wood, 14, 0.24, 0.12, 0, LOBBY_H - 0.17, cabZ - 1.47); // moulding where the elevator bank meets the ceiling
  // figures over the elevators: share prices for the money towers, listings for the computer people
  if (spec.theme === 'exchange' || spec.theme === 'neon') {
    for (const s of [-1, 1]) {
      box(m.black, 0.1, 2.7, 6.2, s * (W / 2 - 0.5), 3.1, 1.8 - (D - 24) / 4 + 2.4);
      face(dataFace(m.screens, 9, s + 3), 6, 2.5, s * (W / 2 - 0.56), 3.1, 1.8 - (D - 24) / 4 + 2.4, -s * N / 2, true);
    }
  }
  const mural = MURALS[spec.theme];
  if (mural) for (const s of [-1, 1]) {
    box(m.trim, 0.08, 2.5, D / 2 - 2.6, s * (W / 2 - 0.47), 2.8, D / 4 + 0.2);
    face(mural, D / 2 - 2.8, 2.3, s * (W / 2 - 0.52), 2.8, D / 4 + 0.2, -s * N / 2);
  }
  // brass-collared columns, matching the map's own
  for (const s of [-1, 1]) for (const [y, h, w] of [[0.18, 0.2, 0.9], [3.9, 0.1, 0.88], [LOBBY_H - 0.17, 0.22, 0.94]]) box(m.trim, w, h, w, s * 5.9, y, cabZ - 5.4 - (D - 22) / 4);
  const lobby = towerPieces(spec, b).f1;
  const board = 1.8 - (D - 24) / 4 + 2.4;
  const half = (D / 2 - 2.6) / 2;
  fitOutTower(group, {
    tones: t, W, D, ceiling: LOBBY_H, cabZ, core: { half: 7, front: 1.4, back: 1.7 }, lobby: true, pieces: lobby, prints: FINISH[spec.theme].prints,
    columns: [-1, 1].map((s): [number, number, number] => [s * 5.9, cabZ - 5.4 - (D - 22) / 4, 0.4]),
    covered: (['left', 'right'] as const).flatMap((side): ['left' | 'right', number, number, number, number][] => [
      ...(spec.theme === 'exchange' || spec.theme === 'neon' ? [[side, board - 3.15, board + 3.15, 1.7, 4.5]] as ['left' | 'right', number, number, number, number][] : []),
      ...(mural ? [[side, D / 4 + 0.2 - half, D / 4 + 0.2 + half, 1.5, 4.1]] as ['left' | 'right', number, number, number, number][] : [])]),
    lamps: [-1, 0, 1].flatMap((x) => lampZ.map((z): [number, number] => [x * (bay + 0.95), z])),
  });
  furnish(group, lobby, m, LOBBY_FLOOR);
  mergeStatic(group, m.glass);
}

export function dressTowerTop(outer: THREE.Group, crown: BuildingDef, body: BuildingDef, spec: TowerSpec): void {
  const { group, kit, t, m, accent } = setUp(outer, body, spec);
  const { std, glow, box, cyl, light, sign, face } = kit;
  const { W, D, cabZ } = towerFrame(spec, body);
  const cw = W - TERRACE * 2;
  const cd = D - TERRACE * 2;
  const front = cabZ - CAB_D / 2;
  towerCrown(kit, m, cw, cd, crown.color, accent);
  towerTerrace(kit, m, W, D);

  /* ---------------- the top floor ---------------- */
  const carpet = std(t.carpet, 0.98);
  const room = cw / 2 - 2.4;
  const tiled = spec.theme === 'neon' || spec.theme === 'auto';
  if (tiled) towerTiles(group, FINISH[spec.theme].floor, t.floor, cw - 0.6, cd - 0.6, TOP_TILES);
  for (const s of [-1, 1]) {
    box(m.trim, room, 0.02, front + cd / 2 - 1.2, s * (room / 2 + 1.9), 0.074, (front - cd / 2) / 2);
    box(carpet, room - 0.16, 0.022, front + cd / 2 - 1.36, s * (room / 2 + 1.9), 0.075, (front - cd / 2) / 2);
  }
  const run = front + cd / 2 - 0.5;
  box(m.wood, 2.6, 0.02, run, 0, 0.076, -cd / 2 + 0.35 + run / 2);
  // lit from below after dark, so the floor shows from the street
  box(glow(0xece4d0, t.light, 0, 0.3), cw - 0.6, 0.08, cd - 0.6, 0, TOP_H, 0);
  for (const s of [-1, 0, 1]) {
    box(m.wood, 0.22, 0.2, cd - 0.6, s * cw * 0.3, TOP_H - 0.13, 0);
    box(m.wood, cw - 0.6, 0.2, 0.22, 0, TOP_H - 0.13, s * cd * 0.3);
    if (s) for (const z of [-cd * 0.15, cd * 0.15]) {
      box(m.lamp, 1.7, 0.04, 0.5, s * cw * 0.15, TOP_H - 0.05, z);
      light(t.light, 11, 14, s * cw * 0.26, 2.7, z * 1.6);
    }
  }
  box(std(t.core, 0.82, 0.12), 1.6, TOP_H - 2.6, 0.22, 0, (TOP_H + 2.6) / 2, front);
  sign(spec.topLabel, '', 2.8, 0.36, 0, 3.5, front - 0.16, N, t.sign, m.trim);
  if (spec.theme === 'exchange') for (const s of [-1, 1]) {
    // the big board hangs over each trading pit
    box(m.black, 5, 1.1, 0.16, s * 6.2, 3.5, 1.4);
    for (const [z, yaw] of [[1.31, N], [1.49, 0]]) face(dataFace('stocks', 4, s + 6), 4.8, 0.96, s * 6.2, 3.5, z, yaw, true);
    for (const x of [-2, 2]) box(m.steel, 0.04, 0.4, 0.04, s * 6.2 + x, 4.2, 1.4);
  }

  /* ---------------- the roof ---------------- */
  const H = CROWN_H;
  box(std(spec.theme === 'apex' ? 0x9a7152 : spec.theme === 'reserve' ? 0xa79d8b : 0x4b4f52, 0.95), cw - 0.6, 0.03, cd - 0.6, 0, H + 0.015, 0);
  if (spec.roofStyle === 'helipad') towerHelipad(kit, group, accent, m.amber, -2.6, 5.5);
  if (spec.theme === 'neon') {
    // the spire itself: a lattice mast behind the elevator house
    for (const x of [-1, 1]) for (const z of [-1, 1]) cyl(m.steel, 0.06, 9, -4.4 + x * 0.45, H + 4.5, 6 + z * 0.45, 'y', 6);
    for (let i = 0; i < 9; i++) box(i % 2 ? m.steel : m.red, 1, 0.08, 1, -4.4, H + 0.6 + i, 6);
  }
  towerRoofHouse(kit, m, std(crown.color, 0.84, 0.06), front);

  const { top, roof } = towerPieces(spec, body);
  fitOutTower(group, {
    tones: t, W: cw, D: cd, ceiling: TOP_H - 0.04, cabZ, core: { half: 1.6, front: 1.3, back: 1.4 }, lobby: false, pieces: top, prints: FINISH[spec.theme].prints,
    lamps: [-1, 1].flatMap((s) => [-cd * 0.15, cd * 0.15].map((z): [number, number] => [s * cw * 0.15, z])),
  });
  const outside = (p: Piece) => Math.abs(p.x) > cw / 2 || Math.abs(p.z) > cd / 2;
  furnish(group, top.filter((p) => !outside(p)), m, tiled ? TOP_TILES : SLAB);
  furnish(group, top.filter(outside), m, DECK);
  furnish(group, roof, m, H + DECK);
  mergeStatic(group, m.glass);
}
