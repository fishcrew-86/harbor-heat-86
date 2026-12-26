import * as THREE from 'three';
import { CAB, CROWN_D, CROWN_W, LOBBY_CEILING, TOP_CEILING, TOP_Y } from '../data/creditTower';
import type { Piece } from '../data/furniture';
import { type ArtPlacement, placeArt } from './artModels';
import { drawPieces, makePalette } from './furnitureMeshes';
import { createInteriorKit, type Draw, mergeStatic } from './interiorKit';
import { nearOnly } from './nearDetail';
import { hasRoomArt, placed } from './roomArt';
import { fitOutTower, patternedCeiling } from './towerArt';
import { towerBody, towerCrown, towerFront, towerHelipad, towerRoofHouse, towerTerrace } from './towerShell';

/**
 * Harbor Credit Tower's look (#241), in each building's local metres. Solid shapes are data/creditTower.ts; the doors
 * and cabs are elevatorMeshes.ts. The storeys the elevator skips are one windowed box, exactly as before.
 */
const W = 30;
const D = 26;
const N = Math.PI;
const E = Math.PI / 2;
const TONES = { wood: 0x86573a, trim: 0xd9b364, seat: 0x96493f, wall: 0xcfc6b4, core: 0xcfc6b4 };
const BRONZE = { bg: '#2a1c14', fg: '#f3e2b4', trim: '#c79a4c' };

function materials(kit: ReturnType<typeof createInteriorKit>) {
  const { std, glow } = kit;
  const trim = std(0xd9b364, 0.4, 0.25);
  return {
    trim, stone: std(0xcfc6b4, 0.55), pale: std(0xe6dfcf, 0.85), walnut: std(0x86573a, 0.5), dark: std(0x3a2c25, 0.6),
    brass: trim, leather: std(0x96493f, 0.6), green: std(0x4f6d46, 0.95), soil: std(0x3a2c22, 1),
    black: std(0x17191b, 0.5), cream: std(0xece4d0, 0.8), steel: std(0x8f989a, 0.4, 0.5), carpet: std(0x8d4144, 0.98),
    lamp: glow(0xfff1d2, 0xffdfae, 0.6, 0.32), amber: glow(0xffc45a, 0xffa020, 0.7, 1.6),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd8dd, roughness: 1, transparent: true, opacity: 0.14, depthWrite: false }),
  };
}

type Kit = ReturnType<typeof createInteriorKit>;
type Materials = ReturnType<typeof materials>;

/** Pieces both floors use, sitting on a floor at height `y` */
function furniture(kit: Kit, m: Materials) {
  const { box, cyl } = kit;
  /** A sofa `len` long facing local yaw (0 = +z) */
  const sofa = (len: number, x: number, z: number, yaw: number, y = 0) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const put = (mat: THREE.Material, w: number, h: number, d: number, lx: number, ly: number, lz: number) => {
      box(mat, w, h, d, x + lx * c + lz * s, y + ly, z + lz * c - lx * s).rotation.y = yaw;
    };
    put(m.leather, len, 0.3, 1.05, 0, 0.27, 0);
    put(m.leather, len, 0.5, 0.26, 0, 0.6, -0.4);
    for (const e of [-1, 1]) put(m.leather, 0.24, 0.46, 1.05, e * (len / 2 - 0.12), 0.45, 0);
    const n = Math.max(1, Math.round((len - 0.5) / 1));
    const w = (len - 0.5) / n;
    for (let i = 0; i < n; i++) put(m.leather, w - 0.05, 0.13, 0.72, -len / 2 + 0.25 + w * (i + 0.5), 0.48, 0.13);
    put(m.brass, len - 0.2, 0.08, 0.9, 0, 0.07, 0);
  };
  const plant = (x: number, z: number, r: number, y = 0) => {
    cyl(m.stone, r, 0.7, x, y + 0.35, z, 'y', 14);
    cyl(m.soil, r * 0.86, 0.02, x, y + 0.71, z, 'y', 14);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const leaf = box(m.green, 0.1, 0.95 + (i % 3) * 0.22, 0.3, x + Math.sin(a) * 0.2, y + 1.15, z + Math.cos(a) * 0.2);
      leaf.rotation.set(Math.cos(a) * 0.4, a, -Math.sin(a) * 0.4);
    }
  };
  const table = (w: number, d: number, h: number, x: number, z: number, y = 0) => {
    box(m.walnut, w, 0.07, d, x, y + h - 0.035, z);
    box(m.brass, w - 0.14, 0.03, d - 0.14, x, y + h - 0.085, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m.brass, 0.07, h - 0.1, 0.07, x + sx * (w / 2 - 0.14), y + (h - 0.1) / 2, z + sz * (d / 2 - 0.14));
  };
  const scope = (x: number, z: number, yaw: number, y: number) => {
    cyl(m.black, 0.2, 0.05, x, y + 0.025, z);
    cyl(m.brass, 0.05, 1.1, x, y + 0.57, z);
    const tube = cyl(m.brass, 0.09, 0.75, x, y + 1.24, z, 'x', 14);
    tube.rotation.set(0, yaw + E, N / 2 + 0.1, 'YXZ');
    box(m.black, 0.18, 0.16, 0.18, x, y + 1.12, z).rotation.y = yaw;
  };
  return { sofa, plant, table, scope };
}

/** The floors' real heights: marble and its carpets, the top storey's slab and its carpets, the terrace and the roof */
const MARBLE = 0.07;
const LOBBY_CARPET = 0.095;
const SLAB = 0.06;
const TOP_CARPET = 0.086;
const DECK = 0.03;
const WOODS = { wood: TONES.wood, wood_dark: 0x58392a, trim: TONES.trim, fabric: TONES.seat, fabric_dark: 0x66322b };
const DIRECTORY: [string, string][] = [['R', 'HELIPAD'], ['10', 'EXECUTIVE FLOOR & TERRACE'], ['2-9', 'HARBOR CREDIT  STAFF ONLY'], ['1', 'LOBBY  MAIL  TELEPHONES']];

/** The library's furniture, each piece where its solid box is in data/creditTower.ts */
function libraryFurniture(kit: Kit, group: THREE.Group) {
  const palette = makePalette(kit, { wood: TONES.wood, trim: TONES.trim, seat: TONES.seat, top: 0xcfc6b4, light: 0xffdfae }, '', 'stocks', DIRECTORY);
  const special = (list: ArtPlacement[]) => {
    const near = nearOnly(new THREE.Group(), 70);
    group.add(near);
    placeArt(near, list);
  };
  return { pieces: (y: number, list: Piece[]) => drawPieces(group, list, palette, y), special };
}

function lobbyFurniture(kit: Kit, group: THREE.Group): void {
  const { pieces, special } = libraryFurniture(kit, group);
  pieces(MARBLE, [
    // a counter gets a till or not from where it stands; this last centimetre keeps one off the reception desk
    { kind: 'counter', x: 10, z: -5.01, turn: 3, len: 5.6, dep: 1.1 }, { kind: 'bookcase', x: 13.9, z: -5, turn: 3, len: 4.4 },
    ...[-3, -1, 1, 3].map((x): Piece => ({ kind: 'turnstile', x, z: 1.6 })),
    { kind: 'directory', x: -4.6, z: -3.2 }, { kind: 'plant', x: -13.5, z: -11.4 }, { kind: 'plant', x: 13.5, z: -11.4 },
  ]);
  pieces(LOBBY_CARPET, [
    { kind: 'sofa', x: -13.2, z: -6, turn: 1, len: 3.4 }, { kind: 'sofa', x: -10.2, z: -2.7, turn: 2, len: 3.2 }, { kind: 'table', x: -10.2, z: -6, len: 1.5, dep: 1.5 },
  ]);
  // sleeves over the map's own rails, which start at the ground
  pieces(0, [-8.9, 8.9].map((x): Piece => ({ kind: 'rail', x, z: 1.6, len: 11.4 })));
  const wall = 12.54;
  special([
    placed('room_guestbook', 9.72, MARBLE + 1.12, -5, -E, [1, 1, 1], WOODS),
    ...[-9.25, -7.75, -6.25, -4.75].map((x) => placed('room_mail_bay', x, MARBLE, wall, N, [1, 1, 1], WOODS)),
    ...[-1, 0, 1].flatMap((i) => [
      placed('room_phone_stall', 7 + i * 1.066, MARBLE, wall, N, [1, 1, 1], WOODS), placed('room_payphone', 7 + i * 1.066, MARBLE + 0.96, wall - 0.03, N, [1, 1, 1], { paint: 0x5a3b2a, paint_dark: 0x3c261b }),
    ]),
  ]);
}

function topFurniture(kit: Kit, group: THREE.Group, roof: number): void {
  const { pieces, special } = libraryFurniture(kit, group);
  pieces(TOP_CARPET, [
    ...[0, 1, 2, 3, 4].flatMap((i) => [-1, 1].map((s): Piece => ({ kind: 'chair', x: -6.9 + s * 1.27, z: -5.4 + i * 1.1, turn: s > 0 ? 3 : 1 }))),
    { kind: 'sofa', x: 5.4, z: -5.9, len: 3.4 }, { kind: 'table', x: 5.4, z: -3.6, len: 1.6, dep: 0.9 },
    { kind: 'desk', x: 7.2, z: 3.6, turn: 2, len: 3, dep: 1.2 }, { kind: 'armchair', x: 5.6, z: 1.95 }, { kind: 'armchair', x: 8.8, z: 1.95 },
  ]);
  pieces(SLAB, [
    { kind: 'coffee', x: -5.7, z: 7.75, turn: 2, len: 1.8 }, { kind: 'bar', x: -3.5, z: 7.7, turn: 2, len: 2.6, dep: 1 },
    { kind: 'bookcase', x: 5.2, z: 8.2, turn: 2, len: 5 }, { kind: 'globe', x: 9.6, z: 7.6 }, { kind: 'floor_lamp', x: 3.4, z: 5.9 },
    { kind: 'plant', x: -9.9, z: -7.9 }, { kind: 'plant', x: 9.9, z: -7.9 },
  ]);
  pieces(DECK, [{ kind: 'ac', x: -5, z: 10.9 }, { kind: 'ac', x: 5, z: 10.9 }, { kind: 'scope', x: 13.2, z: -11.2, turn: 1 }]);
  pieces(roof + DECK, [{ kind: 'ac', x: 6.5, z: 7.2 }, { kind: 'scope', x: -9.8, z: -7.8, turn: 3 }]);
  special([
    placed('room_board_table', -6.9, TOP_CARPET, -3.2, E, [1, 1, 1], WOODS), placed('room_chair_high', 7.2, TOP_CARPET, 5.5, N, [1, 1, 1], WOODS),
    placed('room_credenza', 10.1, TOP_CARPET, 5.2, -E, [1, 1, 1], WOODS),
  ]);
}

const checker = (a: string, b: string, line: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w, h / 2);
  ctx.lineTo(w / 2, h);
  ctx.lineTo(0, h / 2);
  ctx.fill();
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, w, h);
};

/** The plain furniture that stands in while the models aren't loaded */
function lobbyBoxes(kit: Kit, m: Materials): void {
  const { box, cyl, face } = kit;
  const { sofa, plant, table } = furniture(kit, m);
  // reception: a fluted walnut desk, a stone top, a lamp, phone and guest book
  box(m.walnut, 1.0, 1.04, 5.5, 10, 0.55, -5);
  for (let i = 0; i < 19; i++) box(m.brass, 0.03, 0.86, 0.04, 9.49, 0.55, -7.6 + i * 0.29);
  box(m.stone, 1.2, 0.07, 5.7, 10, 1.1, -5);
  box(m.cream, 0.34, 0.05, 0.5, 9.75, 1.16, -5);
  box(m.black, 0.24, 0.1, 0.28, 10.1, 1.19, -3.6);
  cyl(m.brass, 0.03, 0.34, 10.1, 1.3, -6.6);
  cyl(m.amber, 0.14, 0.16, 10.1, 1.5, -6.6);
  box(m.walnut, 0.5, 2.1, 4.3, 13.95, 1.05, -5);

  // turnstiles
  for (const x of [-3, -1, 1, 3]) {
    box(m.steel, 0.3, 0.92, 1.45, x, 0.5, 1.6);
    box(m.brass, 0.34, 0.07, 1.5, x, 1.0, 1.6);
    box(m.amber, 0.12, 0.02, 0.2, x, 1.045, 1.1);
  }
  for (const x of [-3, -1, 1]) for (const a of [0.25, -0.5]) box(m.steel, 0.4, 0.045, 0.045, x + 0.34, 0.86 + a * 0.3, 1.6).rotation.z = a;

  // the directory
  box(m.walnut, 2.1, 0.14, 0.42, -4.6, 0.12, -3.2);
  for (const s of [-1, 1]) box(m.brass, 0.08, 2.1, 0.1, -4.6 + s * 1.04, 1.1, -3.2);
  box(m.walnut, 2.04, 1.62, 0.12, -4.6, 1.36, -3.2);
  const directory: Draw = (ctx, w, h) => {
    ctx.fillStyle = '#14100d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f3e2b4';
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px Georgia';
    ctx.fillText('DIRECTORY', w / 2, 58);
    ctx.font = 'bold 27px Arial';
    DIRECTORY.forEach(([no, name], i) => {
      ctx.textAlign = 'left';
      ctx.fillText(no, 34, 130 + i * 62);
      ctx.fillText(name, 108, 130 + i * 62, w - 130);
    });
  };
  face(directory, 1.9, 1.48, -4.6, 1.36, -3.265, N, true);
  face(directory, 1.9, 1.48, -4.6, 1.36, -3.135, 0, true);

  sofa(3.4, -13.2, -6, E);
  sofa(3.2, -10.2, -2.7, N);
  table(1.5, 1.5, 0.46, -10.2, -6);
  for (const [x, z, a] of [[-10.4, -6.1, 0.3], [-9.9, -5.8, -0.5]]) box(m.cream, 0.3, 0.02, 0.4, x, 0.475, z).rotation.y = a;
  plant(-13.5, -11.4, 0.46);
  plant(13.5, -11.4, 0.46);
  // mail boxes and pay phones behind the elevators
  box(m.brass, 6, 1.9, 0.44, -7, 1.05, 12.3);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) box(m.dark, 0.42, 0.28, 0.02, -9.7 + i * 0.49, 0.42 + j * 0.34, 12.07);
  for (const x of [6, 7, 8]) {
    box(m.walnut, 0.9, 2, 0.4, x, 1.1, 12.34);
    box(m.steel, 0.34, 0.5, 0.14, x, 1.4, 12.1);
    box(m.black, 0.08, 0.26, 0.08, x - 0.12, 1.42, 12.0);
  }
}

function topBoxes(kit: Kit, m: Materials, group: THREE.Group, H: number): void {
  const { std, box, cyl } = kit;
  const { sofa, plant, table, scope } = furniture(kit, m);
  // the boardroom
  table(1.7, 5.6, 0.78, -6.9, -3.2);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const z = -5.4 + i * 1.1;
    const x = -6.9 + s * 0.72;
    box(m.cream, 0.24, 0.01, 0.32, x, 0.785, z);
    box(m.brass, 0.1, 0.4, 0.1, x + s * 0.55, 0.22, z);
    box(m.leather, 0.5, 0.1, 0.5, x + s * 0.55, 0.47, z);
    box(m.leather, 0.1, 0.62, 0.5, x + s * 0.8, 0.8, z);
  }
  // the coffee bar, against the elevator core
  box(m.walnut, 4.3, 1.0, 0.9, -4.4, 0.5, 7.75);
  box(m.stone, 4.5, 0.06, 1.05, -4.4, 1.04, 7.7);
  box(m.steel, 0.62, 0.62, 0.5, -5.4, 1.38, 7.8);
  box(m.black, 0.46, 0.22, 0.04, -5.4, 1.4, 7.54);
  box(m.amber, 0.06, 0.04, 0.02, -5.2, 1.58, 7.53);
  for (let i = 0; i < 5; i++) cyl(m.cream, 0.045, 0.1, -4.7 + i * 0.16, 1.12, 7.6, 'y', 8);
  for (let i = 0; i < 4; i++) cyl(i % 2 ? m.green : m.amber, 0.045, 0.34, -3.6 + i * 0.2, 1.24, 7.85, 'y', 8);
  // the lounge
  sofa(3.4, 5.4, -5.9, 0);
  table(1.6, 0.9, 0.42, 5.4, -3.6);
  box(m.black, 0.5, 0.03, 0.34, 5.3, 0.435, -3.6);
  // the chairman's desk, chair and books
  box(m.walnut, 2.9, 0.7, 1.05, 7.2, 0.36, 3.6);
  box(m.walnut, 3.1, 0.07, 1.25, 7.2, 0.76, 3.6);
  box(m.green, 1.1, 0.012, 0.6, 7.2, 0.8, 3.75);
  box(m.cream, 0.5, 0.03, 0.36, 7.2, 0.815, 3.35);
  box(m.black, 0.26, 0.1, 0.24, 8.2, 0.85, 3.6);
  cyl(m.brass, 0.03, 0.34, 6.1, 0.97, 3.6);
  box(m.green, 0.42, 0.12, 0.16, 6.1, 1.18, 3.6);
  cyl(m.brass, 0.05, 0.42, 7.2, 0.24, 5.5);
  box(m.leather, 0.8, 0.14, 0.8, 7.2, 0.5, 5.5);
  box(m.leather, 0.8, 0.85, 0.14, 7.2, 0.98, 5.88);
  for (const s of [-1, 1]) box(m.walnut, 0.08, 0.08, 0.6, 7.2 + s * 0.42, 0.76, 5.5);
  // two visitors' chairs, a credenza, a globe, a standing lamp and the books
  for (const x of [5.6, 8.8]) {
    box(m.leather, 0.72, 0.2, 0.7, x, 0.4, 2.0);
    box(m.leather, 0.72, 0.55, 0.14, x, 0.72, 1.7);
    for (const s of [-1, 1]) box(m.leather, 0.12, 0.3, 0.7, x + s * 0.32, 0.6, 2.0);
    box(m.brass, 0.5, 0.28, 0.5, x, 0.16, 2.0);
  }
  box(m.walnut, 0.6, 0.85, 2.6, 10.1, 0.43, 5.2);
  for (const z of [4.35, 5.2, 6.05]) box(m.brass, 0.02, 0.04, 0.3, 9.79, 0.6, z);
  box(m.steel, 0.36, 0.3, 0.5, 10.1, 1.0, 4.6);
  for (let i = 0; i < 3; i++) cyl(i ? m.amber : m.green, 0.05, 0.32, 10.1, 1.02, 5.5 + i * 0.18, 'y', 8);
  cyl(m.walnut, 0.28, 0.5, 9.6, 0.25, 7.6, 'y', 12);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), std(0x4f7f8c, 0.5));
  globe.position.set(9.6, 0.98, 7.6);
  group.add(globe);
  cyl(m.brass, 0.4, 0.03, 9.6, 0.98, 7.6, 'y', 24);
  cyl(m.brass, 0.03, 1.7, 3.4, 0.85, 5.9);
  cyl(m.lamp, 0.24, 0.32, 3.4, 1.78, 5.9, 'y', 14);
  box(m.walnut, 5, 2.3, 0.08, 5.2, 1.15, 8.42);
  for (let r = 0; r < 5; r++) {
    box(m.walnut, 5, 0.06, 0.5, 5.2, 0.06 + r * 0.55, 8.22);
    if (r === 4) break;
    for (let i = 0; i < 26; i++) {
      if ((i * 7 + r * 3) % 11 === 0) continue;
      box([m.leather, m.green, m.cream, m.dark, m.carpet][(i * 3 + r) % 5], 0.13, 0.32 + ((i * 5 + r) % 4) * 0.035, 0.28, 2.95 + i * 0.18, 0.27 + r * 0.55, 8.22);
    }
  }
  for (const x of [2.72, 7.68]) box(m.walnut, 0.06, 2.3, 0.5, x, 1.15, 8.22);
  plant(-9.9, -7.9, 0.38);
  plant(9.9, -7.9, 0.38);
  // the terrace and the roof
  for (const s of [-1, 1]) {
    box(m.steel, 3, 1.5, 1.8, s * 5, 0.78, 10.9);
    for (let i = 0; i < 7; i++) box(m.black, 2.6, 0.05, 0.02, s * 5, 0.4 + i * 0.16, 9.99);
  }
  scope(13.2, -11.2, -2.3, 0);
  box(m.steel, 3, 1.3, 1.8, 6.5, H + 0.68, 7.2);
  cyl(m.black, 0.6, 0.06, 6.5, H + 1.36, 7.2, 'y', 18);
  scope(-9.8, -7.8, 2.4, H);
}

export function dressCreditTower(group: THREE.Group, color: number, accent: number): void {
  const kit = createInteriorKit(group);
  const { std, box, cyl, light, paint, face, sign } = kit;
  const m = materials(kit);
  towerBody(kit, group, m, W, D, TOP_Y, color, accent);
  towerFront(kit, m, m.dark, W, D, 2.6, color, 0x8a7040);
  sign('HARBOR CREDIT TOWER', '', 9, 1.05, 0, 6.1, -D / 2 - 0.12, N, BRONZE, m.brass);

  /* ---------------- the lobby ---------------- */
  const marble = paint(checker('#d8cfbd', '#b7a98f', 'rgba(70,55,40,0.35)'), 128, 128);
  if (marble) {
    marble.wrapS = marble.wrapT = THREE.RepeatWrapping;
    marble.repeat.set(W / 2, D / 2);
    marble.anisotropy = 8;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.8, D - 0.8), new THREE.MeshStandardMaterial({ map: marble, roughness: 0.38 }));
    floor.rotation.x = -N / 2;
    floor.position.y = 0.07;
    floor.receiveShadow = true;
    group.add(floor);
  }
  box(m.carpet, 3, 0.02, 12.6, 0, 0.085, -5.9);
  for (const s of [-1, 1]) box(m.brass, 0.06, 0.025, 12.6, s * 1.5, 0.086, -5.9);
  box(m.carpet, 6, 0.02, 6.6, -10.7, 0.085, -5.8);
  // a coffered ceiling: beams over lit panels
  patternedCeiling(kit, 'plaster', 0xe6dfcf, W - 0.8, D - 0.8, 0.06, LOBBY_CEILING - 0.05);
  for (const x of [-10.8, -3.6, 3.6, 10.8]) box(m.walnut, 0.4, 0.3, D - 0.8, x, LOBBY_CEILING - 0.2, 0);
  for (const z of [-8.6, -1.6, 5.2]) box(m.walnut, W - 0.8, 0.3, 0.4, 0, LOBBY_CEILING - 0.2, z);
  for (const x of [-7.2, 0, 7.2]) for (const z of [-5.1, 1.8]) {
    box(m.lamp, 2.6, 0.05, 2.6, x, LOBBY_CEILING - 0.1, z);
    for (const s of [-1, 1]) {
      box(m.brass, 0.1, 0.1, 2.8, x + s * 1.35, LOBBY_CEILING - 0.12, z);
      box(m.brass, 2.6, 0.1, 0.1, x, LOBBY_CEILING - 0.12, z + s * 1.35);
      for (const [w, d, dx, dz] of [[0.05, 2.6, s * 0.44, 0], [2.6, 0.05, 0, s * 0.44]]) box(m.brass, w, 0.05, d, x + dx, LOBBY_CEILING - 0.125, z + dz);
    }
  }
  for (const [x, z] of [[-7.2, -5.1], [7.2, -5.1], [0, 1.8], [-7.2, 1.8], [7.2, 1.8]]) light(0xffe6c0, 15, 19, x, 3.1, z);
  for (const x of [-7, 7]) light(0xffe6c0, 12, 14, x, 3.4, 10.2);
  // walnut and brass up the walls and columns
  for (const s of [-1, 1]) {
    box(m.walnut, 0.06, 3.4, 11.6, s * 14.57, 1.7, 6.6);
    box(m.brass, 0.08, 0.06, 11.6, s * 14.56, 3.42, 6.6);
    for (const z of [-8.6, -1.6]) {
      box(m.brass, 1.0, 0.16, 1.0, s * 6.6, 0.15, z);
      box(m.brass, 1.0, 0.1, 1.0, s * 6.6, 3.9, z);
    }
  }
  box(m.walnut, 29, 3.4, 0.06, 0, 1.7, 12.57);

  fitOutTower(group, {
    tones: TONES, W, D, ceiling: LOBBY_CEILING, cabZ: CAB.z, core: { half: 7, front: 1.4, back: 1.7 }, lobby: true, pieces: [], prints: ['portrait', 'city', 'yacht', 'certificate'],
    columns: [-6.6, 6.6].flatMap((x) => [-8.6, -1.6].map((z): [number, number, number] => [x, z, 0.45])),
    covered: [['back', -10.1, -3.9, 0, 2.75], ['back', 5.4, 8.6, 0, 2.75]], lamps: [-7.2, 0, 7.2].flatMap((x) => [-5.1, 1.8].map((z): [number, number] => [x, z])),
  });

  if (hasRoomArt()) lobbyFurniture(kit, group);
  else lobbyBoxes(kit, m);
  sign('HARBOR CREDIT', 'EST. 1911', 3.8, 1.1, 14.5, 3.0, -5, -E, BRONZE, m.brass);

  // the elevator bank: brass-framed doors of the two cars that only serve the staff floors
  for (const s of [-1, 1]) {
    const x = s * 4.3;
    box(m.brass, 2.1, 2.9, 0.08, x, 1.45, 5.48);
    for (const l of [-1, 1]) box(m.steel, 0.86, 2.56, 0.06, x + l * 0.44, 1.3, 5.43);
    face((ctx, w, h) => {
      ctx.fillStyle = '#14100d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffb648';
      ctx.textAlign = 'center';
      ctx.font = 'bold 66px Arial';
      ctx.fillText('2 - 9  STAFF', w / 2, h * 0.72, w - 40);
    }, 1.6, 0.32, x, 3.12, 5.47, N, true);
  }
  box(std(0xcfc6b4, 0.82, 0.12), 1.6, LOBBY_CEILING - 2.6, 0.22, 0, (LOBBY_CEILING + 2.6) / 2, CAB.z - CAB.depth / 2);
  sign('HARBOR CREDIT TOWER', '', 6.4, 0.66, 0, 4.2, 5.42, N, BRONZE, m.brass);

  sign('TELEPHONES', '', 2, 0.34, 7, 2.5, 12.5, N, BRONZE, m.brass);
  sign('MAIL', '', 1.2, 0.34, -7, 2.5, 12.5, N, BRONZE, m.brass);
  mergeStatic(group, m.glass);
}

export function dressCreditTowerTop(group: THREE.Group, color: number, accent: number): void {
  const kit = createInteriorKit(group);
  const { std, box, cyl, light, face, sign } = kit;
  const m = materials(kit);
  const wall = std(color, 0.84, 0.06);
  const H = 6;

  towerCrown(kit, m, CROWN_W, CROWN_D, color, accent);

  /* ---------------- the executive floor ---------------- */
  box(m.carpet, 6.4, 0.02, 9, -6.9, 0.075, -3);
  box(m.carpet, 6.6, 0.02, 5.4, 5.8, 0.075, -4.7);
  box(m.pale, CROWN_W - 0.6, 0.08, CROWN_D - 0.6, 0, TOP_CEILING, 0);
  for (const x of [-6.9, 0, 6.6]) for (const z of [-4.6, 1.2]) box(m.lamp, 1.7, 0.04, 0.5, x, TOP_CEILING - 0.05, z);
  for (const [x, z] of [[-6.9, -3], [6.2, -4], [6.2, 3.4], [-4.4, 5]]) light(0xffe4c0, 12, 15, x, 2.7, z);

  box(std(0xcfc6b4, 0.82, 0.12), 1.6, TOP_CEILING - 2.6, 0.22, 0, (TOP_CEILING + 2.6) / 2, CAB.z - CAB.depth / 2);
  for (const x of [-9, -3.4, 3.4, 9]) box(m.walnut, 0.24, 0.2, CROWN_D - 0.6, x, TOP_CEILING - 0.12, 0);
  for (const z of [-7.2, -2, 3.6]) box(m.walnut, CROWN_W - 0.6, 0.2, 0.24, 0, TOP_CEILING - 0.12, z);
  // a runner from the elevator to the terrace doors, with the bank's seal set in it
  box(m.carpet, 2.6, 0.02, 12.4, 0, 0.076, -2.4);
  for (const s of [-1, 1]) box(m.brass, 0.05, 0.022, 12.4, s * 1.3, 0.077, -2.4);
  cyl(m.brass, 1.05, 0.02, 0, 0.086, -1.6, 'y', 32);
  cyl(m.dark, 0.95, 0.03, 0, 0.09, -1.6, 'y', 32);
  for (const [w, x] of [[0.14, -0.34], [0.14, 0], [0.14, 0.34]]) box(m.cream, w, 0.03, 0.72, x, 0.105, -1.6);
  for (const z of [-2.06, -1.14]) box(m.cream, 1.1, 0.03, 0.12, 0, 0.105, z);

  fitOutTower(group, {
    tones: TONES, W: CROWN_W, D: CROWN_D, ceiling: TOP_CEILING - 0.04, cabZ: CAB.z, core: { half: 1.6, front: 1.3, back: 1.4 }, lobby: false, pieces: [], prints: ['yacht', 'city', 'portrait'],
    lamps: [-6.9, 0, 6.6].flatMap((x) => [-4.6, 1.2].map((z): [number, number] => [x, z])),
  });

  if (hasRoomArt()) topFurniture(kit, group, H);
  else topBoxes(kit, m, group, H);
  // a walnut wall behind the books, with the founder's portrait over them
  box(m.walnut, 5.6, TOP_CEILING, 0.12, 5.2, TOP_CEILING / 2, 8.5);
  box(m.brass, 1.4, 1.5, 0.06, 5.2, 3.3, 8.42);
  face((ctx, w, h) => {
    ctx.fillStyle = '#2c3a33';
    ctx.fillRect(0, 0, w, h);
    const blob = (c: string, x: number, y: number, rx: number, ry: number) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x * w, y * h, rx * w, ry * h, 0, 0, 7);
      ctx.fill();
    };
    blob('#1d1a1e', 0.5, 1.02, 0.4, 0.36);
    blob('#e9e2d2', 0.5, 0.78, 0.1, 0.12);
    blob('#d8a67e', 0.5, 0.44, 0.16, 0.22);
    blob('#8d8a86', 0.5, 0.25, 0.18, 0.09);
    blob('#8d8a86', 0.5, 0.53, 0.1, 0.03);
    ctx.fillStyle = '#7a2028';
    ctx.fillRect(w * 0.48, h * 0.78, w * 0.04, h * 0.22);
  }, 1.24, 1.34, 5.2, 3.3, 8.38, N);
  // the rug under the chairman's desk
  box(m.carpet, 6.6, 0.02, 5.4, 7.0, 0.075, 4.2);
  box(m.brass, 6.2, 0.022, 5.0, 7.0, 0.0755, 4.2);
  box(m.carpet, 6.1, 0.024, 4.9, 7.0, 0.076, 4.2);
  sign('EXECUTIVE FLOOR', '', 2.6, 0.34, 0, 3.5, CAB.z - CAB.depth / 2 - 0.15, N, BRONZE, m.brass);

  /* ---------------- the terrace ---------------- */
  towerTerrace(kit, m, W, D);

  /* ---------------- the helipad ---------------- */
  const tar = std(0x4b4f52, 0.95);
  box(tar, CROWN_W - 0.6, 0.03, CROWN_D - 0.6, 0, H + 0.015, 0);
  towerHelipad(kit, group, accent, m.amber, -2.6, 5.5);
  towerRoofHouse(kit, m, wall, CAB.z - CAB.depth / 2);
  const red = std(0xb8402f, 0.6);
  box(red, 2.4, 1.15, 0.9, -5, H + 0.6, 7.7);
  sign('FIRE EQUIPMENT', '', 1.8, 0.34, -5, H + 0.7, 7.22, N, { bg: '#b8402f', fg: '#ffffff', trim: '#ffffff' }, red);
  // a windsock on the corner
  cyl(m.steel, 0.04, 3, 10.4, H + 1.5, -8.3, 'y', 8);
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.26, 1.5, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xd9632c, side: THREE.DoubleSide, roughness: 0.9 }));
  sock.rotation.z = E - 0.2;
  sock.position.set(9.65, H + 2.75, -8.3);
  group.add(sock);
  mergeStatic(group, m.glass);
}
