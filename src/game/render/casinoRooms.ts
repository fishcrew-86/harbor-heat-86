import { VAULT_GAPS } from '../data/casino';
import * as THREE from 'three';
import { HARBOR_CITY } from '../data/harborCity';
import { hasArt, type Tint } from './artModels';
import { createRoomArt, hangCeiling, hangPrint, lineWall, mapFurniture, shade, tileFloor, type RoomArt, type WallStyle } from './landmarkArt';
import { stillPerson } from './stillPeople';
import { SEATS } from '../sim/roulette';
import { SEATS as BLACKJACK_SEATS } from '../sim/blackjack';

/**
 * The Pierlight Casino's rooms (#660): panelled walls, carpets, ceilings, lamps, and the machines, tables and furniture
 * that stand on the map's solid props (data/casino.ts). In the building's local metres, like casinoInterior.ts.
 */
const ID = 'bldg_pierlight_casino';
const N = Math.PI;
const E = Math.PI / 2;
const UP = 4.5;
/** Inner faces of the outer walls */
const X = 16.64;
const Z = 10.64;
/** Ceilings: under the upper floors, and under the roof */
const LOW = 4.2;
const TOP = 8.45;

const WALNUT = 0x6b3f28;
const WALNUT_DARK = 0x3d2418;
const BRASS = 0xc99a45;
const WINE = 0x6d1a33;
const CREAM = 0xf0e4cb;
const HALL: WallStyle = { kind: 'panel', wall: 0xcfa274, dado: WALNUT, rail: BRASS, trim: WALNUT_DARK };
const UPSTAIRS: WallStyle = { ...HALL, dadoH: UP + 1.2 };
const SUITE: WallStyle = { kind: 'panel', wall: 0xc9ab7c, dado: WALNUT, rail: BRASS, trim: WALNUT_DARK, dadoH: UP + 1.1 };
const STAFF: WallStyle = { kind: 'block', wall: 0xcfcbbb, dado: 0x5f7a72, rail: 0xc9a14a, trim: 0x3f534d };
const HUB: WallStyle = { kind: 'block', wall: 0xc3cacb, dado: 0x4a6078, rail: 0xc9a14a, trim: 0x2f4052, dadoH: UP + 1.2 };
const VAULT: WallStyle = { kind: 'concrete', wall: 0xa9b0b2, dado: 0x69757a, rail: 0xd6a62c, trim: 0x3b4246 };
const COUNTER: Tint = { wood: WALNUT, trim: WALNUT_DARK, top: 0xe6d9bd };
const STEEL: Tint = { paint: 0x6d7c78, paint_d: 0x5a6965 };
const FILES: Tint = { body: 0x7f8c8a, body_dark: 0x5e6968, door: 0x95a19d };
const CASH = 0x6d9a5a;
const PAPER = 0xf1ead6;

type Props = ReturnType<typeof mapFurniture>;

export function fitOutCasino(group: THREE.Group): void {
  const room = createRoomArt();
  walls(room);
  floorsAndCeilings(room);
  columns(room);
  if (hasArt('slot_machine') && hasArt('lm_counter')) {
    const props = mapFurniture(room, ID);
    const at: Props = (id) => props(`cas_${id}`);
    slots(group, room);
    tables(room, at);
    hotelDesk(room, at);
    backOfHouse(room, at);
    vault(room, at);
    upstairs(room, at);
  }
  lamps(room);
  fittings(group, room);
  room.finish(group, 80);
}

function walls(room: RoomArt): void {
  const line = (axis: 'x' | 'z', n: 1 | -1, at: number, from: number, to: number, y0: number, top: number, look: WallStyle) => {
    lineWall(room, { axis, n, at, from, to, y0, top }, look);
    // a skirting for the floors above
    if (y0 === UP) room.box(look.trim, axis === 'z' ? to - from : 0.055, 0.18, axis === 'z' ? 0.055 : to - from, axis === 'z' ? (from + to) / 2 : at + n * 0.03, UP + 0.09, axis === 'z' ? at + n * 0.03 : (from + to) / 2);
  };
  // the gaming floor
  line('x', -1, X, -Z, -7.5, 0, LOW, HALL);
  line('x', -1, X, -Z, -7.5, UP, TOP, UPSTAIRS);
  for (const s of [-1, 1]) line('x', -1, X, s < 0 ? -7.5 : 2.05, s < 0 ? -2.05 : Z, 0, TOP, HALL);
  line('x', -1, X, -2.05, 2.05, 3.25, TOP, HALL);
  line('z', -1, Z, -5.8, -2.5, 0, LOW, HALL);
  line('z', -1, Z, -5.85, -2.5, UP, TOP, UPSTAIRS);
  line('z', -1, Z, -2.5, 12.55, 0, TOP, HALL);
  line('z', -1, Z, 12.55, X, 3.25, TOP, HALL);
  line('z', 1, -Z, -5.85, X, 0, LOW, HALL);
  line('z', 1, -Z, -5.85, X, UP, TOP, UPSTAIRS);
  line('x', 1, -5.85, -7.45, -5.05, 0, LOW, HALL);
  line('x', 1, -5.775, 0, Z, 0, LOW, HALL);
  line('x', 1, -5.85, -8.3, Z, UP, TOP, UPSTAIRS);
  // the store under the grand stair
  const store = mapFurniture(room, ID)('cas_under_stair');
  const [sx, sz] = [store.w / 2, store.d / 2];
  line('z', -1, store.z - sz, store.x - sx, store.x + sx, 0, store.h, HALL);
  line('x', -1, store.x - sx, store.z - sz, store.z + sz, 0, store.h, HALL);
  // the cage and the count room
  line('z', 1, -Z, -11.85, -6.1, 0, LOW, STAFF);
  line('x', -1, -6.15, -7.45, -5.05, 0, LOW, STAFF);
  line('x', 1, -11.85, -Z, -5, 0, LOW, STAFF);
  line('x', 1, -11.85, -2.4, 0.75, 0, LOW, STAFF);
  line('z', -1, 0.77, -11.85, -6.1, 0, LOW, STAFF);
  line('z', 1, -Z, -X, -12.15, 3.25, LOW, STAFF);
  line('x', 1, -X, -Z, 0.75, 0, LOW, STAFF);
  line('x', -1, -12.15, -Z, -5, 0, LOW, STAFF);
  line('z', -1, -5.35, -X, -13.6, 0, LOW, STAFF);
  line('z', 1, -5.05, -X, -13.6, 0, LOW, STAFF);
  line('z', -1, -2.15, -14.2, -12.2, 0, LOW, STAFF);
  // the vault
  line('z', 1, 1.23, -13.2, -6.3, 0, LOW, VAULT);
  line('x', 1, -X, 1.23, Z, 0, LOW, VAULT);
  line('x', -1, -6.24, 1.23, Z, 0, LOW, VAULT);
  line('z', -1, Z, -X, -6.24, 0, LOW, VAULT);
  // upstairs: the security hub and the suite
  line('z', 1, -Z, -X, -6.15, UP, TOP, HUB);
  line('x', 1, -X, -Z, 0.85, UP, TOP, HUB);
  line('x', -1, -6.15, -8.3, 0.85, UP, TOP, HUB);
  line('z', -1, 0.85, -X, -9, UP, TOP, HUB);
  line('z', 1, 1.15, -X, -9, UP, TOP, SUITE);
  line('x', 1, -X, 1.15, Z, UP, TOP, SUITE);
  line('x', -1, -6.15, 1.15, Z, UP, TOP, SUITE);
  line('z', -1, Z, -X, -6.15, UP, TOP, SUITE);
}

/** Woven carpet: a gold lozenge in every square of the field, all in one layer */
function carpet(room: RoomArt, x0: number, x1: number, z0: number, z1: number, y: number, field: number, ring: number, eye: number): void {
  const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / 1.3)), Math.max(1, Math.round((z1 - z0) / 1.3))];
  const [hw, hd] = [(x1 - x0) / nx / 2, (z1 - z0) / nz / 2];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const [cx, cz] = [x0 + (2 * i + 1) * hw, z0 + (2 * k + 1) * hd];
    const poly = (color: number, pts: [number, number][]) => {
      const flat: number[] = [];
      // wound to face up, whichever quarter it lies in
      const area = pts.reduce((sum, [u, v], q) => sum + u * pts[(q + 1) % pts.length][1] - v * pts[(q + 1) % pts.length][0], 0);
      const ring = area > 0 ? [...pts].reverse() : pts;
      for (let q = 1; q + 1 < ring.length; q++) for (const [u, v] of [ring[0], ring[q], ring[q + 1]]) flat.push(cx + u * hw, y, cz + v * hd);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(flat.map((_, q) => (q % 3 === 1 ? 1 : 0)), 3));
      room.paint(g, color, 'matte');
    };
    const tone = shade(field, (i + k) % 2 ? 0.86 : 1.06);
    for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const band = (color: number, r: number, q: number) => poly(color, [[a * r, 0], [0, b * r], [0, b * q], [a * q, 0]]);
      poly(tone, [[a * 0.8, 0], [a, 0], [a, b], [0, b], [0, b * 0.8]]);
      band(ring, 0.8, 0.7);
      band(shade(field, 0.7), 0.7, 0.34);
      band((i + k) % 2 ? eye : ring, 0.34, 0);
    }
  }
}

function floorsAndCeilings(room: RoomArt): void {
  const teal = 0x2c6a72;
  carpet(room, -5.8, 12.4, -Z, -1.1, 0.07, WINE, BRASS, teal);
  carpet(room, 12.4, X, -7.6, -1.1, 0.07, WINE, BRASS, teal);
  carpet(room, -5.8, X, 1.1, Z, 0.07, WINE, BRASS, teal);
  carpet(room, -5.8, -1.3, -1.1, 1.1, 0.07, WINE, BRASS, teal);
  // a marble aisle in from the front doors, and marble before the hotel desk, edged in brass
  tileFloor(room, -1.3, X, -1.1, 1.1, 0.75, 0xeadfc9, 0x4a2a30, 0.07);
  tileFloor(room, 12.4, X, -Z, -7.6, 0.75, 0xeadfc9, 0x4a2a30, 0.07);
  for (const s of [-1, 1]) room.box(BRASS, X + 1.3, 0.02, 0.07, (X - 1.3) / 2, 0.068, s * 1.1, { finish: 'metal' });
  room.box(BRASS, X - 12.4, 0.02, 0.07, (X + 12.4) / 2, 0.068, -7.6, { finish: 'metal' });
  room.box(BRASS, 0.07, 0.02, Z - 7.6, 12.4, 0.068, -(Z + 7.6) / 2, { finish: 'metal' });
  carpet(room, -5.85, X, -Z, -7.55, UP + 0.012, WINE, BRASS, teal);
  carpet(room, -5.85, -2.55, -7.55, Z, UP + 0.012, WINE, BRASS, teal);
  tileFloor(room, -X, -6.1, -Z, 1, 0.9, 0xb7b9ae, 0x9aa39c);
  tileFloor(room, -X, -6.2, 1, Z, 1.2, 0x8f989b, 0x838c90);
  tileFloor(room, -X, -6, -Z, 1, 1.2, 0x5f6b76, 0x55616c, UP + 0.012);
  carpet(room, -X, -6, 1, Z, UP + 0.012, 0x35586e, 0xb99a5c, 0x8c3f45);

  const ceil = (kind: 'coffers' | 'tiles', x0: number, x1: number, z0: number, z1: number, y: number) =>
    hangCeiling(room, kind, x1 - x0, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, kind === 'tiles' ? 0xadaca3 : 0xb9ac8c, kind === 'tiles' ? 0x7d8486 : 0x8a4a34);
  ceil('coffers', -5.9, X, -Z, Z, TOP);
  ceil('coffers', -5.8, X, -Z, -7.5, LOW);
  ceil('coffers', -5.8, -2.5, -7.5, Z, LOW);
  ceil('tiles', -X, -6.1, -Z, 0.9, LOW + 0.02);
  ceil('tiles', -X, -6.2, 1.1, Z, LOW + 0.02);
  // the roof hatch and its ladder stay open over the hub
  ceil('tiles', -X, -6.1, -Z, -9.6, TOP);
  ceil('tiles', -X, -11.1, -9.6, -6.9, TOP);
  ceil('tiles', -8.4, -6.1, -9.6, -6.9, TOP);
  ceil('tiles', -X, -6.1, -6.9, 0.95, TOP);
  ceil('coffers', -X, -6.1, 1.05, Z, TOP);
  // the edges of the floor above: walnut with two lines of brass
  for (const [w, d, x, z] of [[X + 2.5, 0.08, (X - 2.5) / 2, -7.47], [0.08, Z + 7.5, -2.47, (Z - 7.5) / 2]] as const) {
    room.box(WALNUT_DARK, w, 0.38, d, x, 4.29, z);
    for (const y of [4.14, 4.42]) room.box(BRASS, w + (w < 1 ? 0.03 : 0), 0.05, d + (d < 1 ? 0.03 : 0), x, y, z, { finish: 'metal' });
  }
}

/** Fluting, feet and capitals on the map's columns */
function columns(room: RoomArt): void {
  const b = HARBOR_CITY.buildings.find((q) => q.id === ID)!;
  for (const p of HARBOR_CITY.pillars) {
    if (!p.id.startsWith('cas_column')) continue;
    const [x, z, w, top] = [p.x - b.x, p.z - b.z, p.width, p.topY - b.baseY];
    room.box(WALNUT_DARK, w + 0.16, 0.22, w + 0.16, x, 0.17, z);
    room.box(WALNUT, w + 0.08, 1.0, w + 0.08, x, 0.72, z);
    room.box(BRASS, w + 0.13, 0.07, w + 0.13, x, 1.24, z, { finish: 'metal' });
    for (const [h, g] of [[0.12, 0.3], [0.3, 0.16]] as const) room.box(h < 0.2 ? BRASS : CREAM, w + g, h, w + g, x, top - (h < 0.2 ? 0.12 : 0.33), z);
    for (const u of [-0.18, 0, 0.18]) for (const s of [-1, 1]) {
      room.box(0xb98a4a, 0.06, top - 2, 0.02, x + u, top / 2 + 0.4, z + s * (w / 2 + 0.005));
      room.box(0xb98a4a, 0.02, top - 2, 0.06, x + s * (w / 2 + 0.005), top / 2 + 0.4, z + u);
    }
  }
}

const BANKS: readonly { name: string; tint: Tint; edge: number }[] = [
  { name: 'JACKPOT', tint: { paint: 0x7a1f3a, glow_belly: 0xb8325a, glow_top: 0xe89a3a }, edge: 0xc4304f },
  { name: 'LUCKY 7s', tint: { paint: 0x1f4a6e, glow_belly: 0xc26a24, glow_top: 0x3a94b8 }, edge: 0x2f7fb0 },
  { name: 'GOLDEN KOI', tint: { paint: 0x1f5a48, glow_belly: 0xc98a26, glow_top: 0xd8683a }, edge: 0x2f9068 },
  { name: 'HIGH TIDE', tint: { paint: 0x4a2f6e, glow_belly: 0x2f8a94, glow_top: 0xb85a9c }, edge: 0x7a4fb0 },
];

/** All the banks' names on one sheet, one line each */
function bankSheet(): THREE.MeshBasicMaterial | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  BANKS.forEach(({ name, edge }, i) => {
    ctx.fillStyle = '#1a0f16';
    ctx.fillRect(0, i * 128, 512, 128);
    ctx.fillStyle = `#${edge.toString(16).padStart(6, '0')}`;
    ctx.fillRect(10, i * 128 + 10, 492, 108);
    ctx.fillStyle = '#1a0f16';
    ctx.fillRect(18, i * 128 + 18, 476, 92);
    ctx.textAlign = 'center';
    ctx.font = 'italic bold 78px Georgia';
    ctx.fillStyle = '#e9b04a';
    ctx.fillText(name, 256, i * 128 + 91, 450);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

/** Back-to-back rows of machines on every slot bank in the map, a metre each, under a lit name board. Their reels, arms, bulbs and coins are drawn by render/slotsRig.ts. */
function slots(group: THREE.Group, room: RoomArt): void {
  const at = mapFurniture(room, ID);
  const sheet = bankSheet();
  HARBOR_CITY.props.filter((p) => p.id.startsWith('cas_slots_')).forEach((p, b) => {
    const { x, z, w, d, h } = at(p.id);
    const look = BANKS[b % BANKS.length];
    const n = Math.round(w);
    // no board on the bank by the craps table: it would hide the STAFF ONLY sign over the cage's door
    const named = p.id !== 'cas_slots_centre_mid_s';
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) room.art('slot_machine', x + (i - (n - 1) / 2) * (w / n), 0.06, z, s > 0 ? 0 : N, [w / n, (h - 0.06) / 1.9, d / 0.9], look.tint);
      if (!sheet || !named) continue;
      const g = new THREE.PlaneGeometry(1.9, 0.44);
      const uv = g.getAttribute('uv');
      for (let q = 0; q < uv.count; q++) uv.setY(q, 1 - (b % BANKS.length + 1 - uv.getY(q)) / BANKS.length);
      const board = new THREE.Mesh(g, sheet);
      board.position.set(x, h + 0.29, z + s * 0.112);
      board.rotation.y = s > 0 ? 0 : N;
      group.add(board);
    }
    if (!named) return;
    room.box(0x1a0f16, 2.0, 0.52, 0.2, x, h + 0.29, z);
    for (const y of [0.03, 0.55]) room.box(BRASS, 2.06, 0.04, 0.25, x, h + y, z, { finish: 'metal' });
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) room.box(0xffe2a0, 0.05, 0.05, 0.05, x + (i - 4) * 0.235, h + 0.55, z + s * 0.13, { finish: 'glow' });
  });
}

/** The house's burgundy jacket. The shirt's exact white settles whose face goes with it. */
const HOUSE = 0x6a1630;
const WHITES = [0xf1ede2, 0xf2ede3, 0xf0ece1, 0xf3eee4, 0xefece0, 0xf4efe5];

function tables(room: RoomArt, at: Props): void {
  const felt = { felt: 0x1f7049, felt_dark: 0x175638 };
  const stool = (x: number, z: number) => room.art('stool_chrome', x, 0.06, z, 0, 1, { seat: 0x8a1a3a, seat_lo: 0x5f1228 });
  let hired = 0;
  const dealer = (x: number, z: number, yaw: number) => stillPerson(room, x, 0.06, z, yaw, HOUSE, WHITES[hired++ % WHITES.length]);
  // the dealer, the layout, the cards and the chips move, so render/blackjackRig.ts draws those
  for (const [id, side] of [['blackjack_1_-3.5', -1], ['blackjack_1_3.5', 1], ['blackjack_6_-3.5', -1]] as const) {
    const t = at(id);
    t.art('table_blackjack', { dy: 0.06, fit: [2.6, 0.9, 1.3], yaw: side > 0 ? 0 : N, tint: felt });
    for (const { x, stoolZ } of BLACKJACK_SEATS) stool(t.x + side * x, t.z + side * stoolZ);
  }
  const craps = at('craps');
  craps.art('table_craps', { dy: 0.06, fit: [3.4, 1.01, 1.6], tint: felt });
  dealer(craps.x + 0.3, craps.z - 1.2, 0);
  // the wheel, the printed layout and the chips move, so render/rouletteRig.ts draws those
  for (const id of ['roulette', 'roulette_2']) {
    const t = at(id);
    t.art('table_roulette', { dy: 0.06, fit: [2.8, 0.95, 1.4], tint: felt });
    dealer(t.x + 0.5, t.z - 1.05, 0);
    for (const { x, z } of SEATS) stool(t.x + x, t.z + z);
  }
  for (const s of [-1, 1]) {
    const t = at(`poker_${s * 1.8}`);
    t.art('table_poker', { dy: 0.06, fit: [2.6, 0.96, 1.3], tint: { felt: 0x25567a } });
    dealer(t.x, t.z + s * 1.05, s > 0 ? N : 0);
  }
  // the other guests play craps, and leave the blackjack stools to you and your friends
  for (const [dx, jacket, shirt] of [[-1.15, 0x2f6fb4, 0xf1ede2], [-0.45, 0xb8452e, 0xe8d9b0], [0.35, 0x6b8a3a, 0xf1ede2], [1.05, 0xc79a45, 0x3a2f4a]]) {
    stillPerson(room, craps.x + dx, 0.06, craps.z + 1.1, N + dx * 0.12, jacket, shirt);
  }
  // the change booths' windows look on to the aisle
  for (const [id, yaw] of [['change_booth_n', 0], ['change_booth_s', N]] as const) {
    const booth = at(id);
    booth.art('booth_change', { yaw, fit: [1.24, 1.61, 1.04], tint: { wood: WALNUT, wood_dark: WALNUT_DARK } });
  }
}

function hotelDesk(room: RoomArt, at: Props): void {
  const desk = at('hotel_desk');
  desk.counter(0, [0, 0.06, 0.06], COUNTER);
  const dy = desk.h + 0.06;
  // these two are built standing on a 1.13 m counter
  desk.art('counter_bell', { dx: -0.5, dy: dy - 1.13, dz: 0.2 });
  desk.art('lm_terminal', { dx: 0.9, dy, dz: -0.05, yaw: N, scale: 0.85 });
  desk.art('counter_lamp', { dx: -1.4, dy: dy - 1.13 });
  desk.art('lm_papers', { dx: 0.1, dy });
  room.art('lm_keyboard_motel', desk.x, 1.55, -Z + 0.04, 0, [1.7, 1.25, 1], { wood: WALNUT, wood_d: WALNUT_DARK });
  room.art('leisure_plant_palm', 16.0, 0.06, -8.2);
}

/** The cashier's cage and the count room */
function backOfHouse(room: RoomArt, at: Props): void {
  const front = at('cage_counter');
  front.counter(E, [0, 0.03, 0.12], COUNTER);
  const drawers = at('cage_drawers');
  drawers.counter(E, [0, 0.02, 0.06], { ...COUNTER, wood: 0x6d7c78, trim: 0x3f534d });
  const dy = drawers.h + 0.02;
  for (const dz of [-1.3, 1.2]) drawers.art('lm_terminal', { dz, dy, yaw: E, scale: 0.8 });
  const { x, z } = drawers;
  const stack = (sx: number, y: number, sz: number, n: number) => {
    for (let k = 0; k < n; k++) { room.box(shade(CASH, 0.94 + (k % 2) * 0.12), 0.32, 0.05, 0.14, sx, y + 0.03 + k * 0.055, sz); room.box(PAPER, 0.07, 0.053, 0.145, sx, y + 0.03 + k * 0.055, sz); }
  };
  [2, 4, 3, 5].forEach((n, i) => stack(x - 0.15 + (i % 2) * 0.36, dy, z - 0.4 + (i >> 1) * 0.2, n));
  // racks of chips along the drawers
  for (let r = 0; r < 2; r++) { room.box(0x1c1a20, 0.3, 0.05, 0.5, x + (r - 0.5) * 0.36, dy + 0.025, z + 0.45); for (let i = 0; i < 5; i++) room.cyl([0xc4302b, 0x2c5fa8, 0x3a8f52, 0xe8b53a, 0x6a3f8f][i], 0.035, 0.26, x + (r - 0.5) * 0.36, dy + 0.075, z + 0.27 + i * 0.09, 'x', 'gloss', 8); }
  room.art('lm_safe_floor', -11.1, 0.06, -10.05, 0, 0.9);
  for (let i = 0; i < 3; i++) room.art('files_bay', -9.7 + i * 0.6, 0.06, -10.3, 0, 1, FILES);
  room.art('chair_office', -10.6, 0.06, -5.2, -E + 0.3);

  const table = at('count_table');
  table.art('lm_steel_desk', { yaw: E, fit: [2.82, 1.02, 1.32], tint: STEEL });
  for (const dz of [-0.9, -0.2, 0.5]) {
    // a note counter: a hopper, a sloping face and its green figures
    room.box(0xd6d0bf, 0.42, 0.2, 0.36, table.x, table.h + 0.1, table.z + dz);
    room.box(0x2b3036, 0.3, 0.16, 0.26, table.x - 0.04, table.h + 0.26, table.z + dz);
    room.box(CASH, 0.1, 0.12, 0.2, table.x - 0.02, table.h + 0.38, table.z + dz);
    room.box(0x58c98a, 0.02, 0.05, 0.18, table.x + 0.216, table.h + 0.13, table.z + dz, { finish: 'glow' });
  }
  [3, 5, 2, 4, 5, 3].forEach((n, i) => stack(table.x - 0.2 + (i % 2) * 0.4, table.h, table.z + 0.86 + (i >> 1) * 0.16, n));
  at('count_cart').art('lm_tool_chest', { yaw: E, fit: [1.46, 1.29, 0.73], tint: { paint: 0x5f6d74, paint_d: 0x7d8a8c } });
}

function vault(room: RoomArt, at: Props): void {
  for (const [id, face] of [['vault_rack_-15.5', 1], ['vault_rack_-8.5', -1]] as const) {
    const { x, z, w, d, h } = at(id);
    room.box(0x59646a, 0.05, h - 0.06, d, x - face * (w / 2 - 0.03), 0.06 + (h - 0.06) / 2, z);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) room.box(0x46505a, 0.07, h - 0.06, 0.07, x + s * (w / 2 - 0.035), 0.06 + (h - 0.06) / 2, z + (i / 4 - 0.5) * (d - 0.07));
    for (let row = 0; row < 5; row++) {
      const y = 0.2 + row * 0.54;
      room.box(0x8d989d, w, 0.05, d, x, y, z);
      if (row === 4) continue;
      room.box(0xd6a62c, 0.02, 0.06, d, x + face * (w / 2 + 0.005), y, z);
      for (let i = 0; i < 12; i++) {
        const u = z + ((i + 0.5) / 12 - 0.5) * (d - 0.2);
        if (VAULT_GAPS.some((gap) => gap.row === row && Math.abs(gap.lz - u) < 0.58)) continue; // where the bags stand
        const kind = (i * 5 + row * 3 + (face > 0 ? 1 : 0)) % 7;
        // blocks of notes, a few strapped bags and trays of coin
        if (kind === 6) continue;
        if (kind === 5) { room.box(0xcfc4a6, 0.5, 0.3, 0.34, x + face * 0.18, y + 0.17, u); room.box(0x7a5233, 0.52, 0.05, 0.1, x + face * 0.18, y + 0.33, u); continue; }
        const tall = 0.16 + (kind % 3) * 0.09;
        room.box(shade(CASH, 0.9 + (kind % 4) * 0.07), 0.7, tall, 0.3, x + face * 0.1, y + 0.025 + tall / 2, u);
        room.box(PAPER, 0.71, tall + 0.005, 0.08, x + face * 0.1, y + 0.025 + tall / 2, u);
      }
    }
  }
  const cart = at('vault_cart');
  cart.art('lm_tool_chest', { fit: [1.46, 1.29, 0.73], tint: { paint: 0x5f6d74, paint_d: 0x7d8a8c }, yaw: N });
  for (let i = 0; i < 12; i++) {
    const y = i < 8 ? 0 : 1;
    room.box(0xe3b341, 0.24, 0.1, 0.3, cart.x + ((i % 4) - 1.5) * 0.28, cart.h + 0.06 + y * 0.105, cart.z + (y ? 0 : i < 4 ? -0.18 : 0.18), { finish: 'metal' });
  }
  // safe deposit boxes over the south wall: numbered steel doors with a pair of locks each
  const [cols, rows, cw, ch] = [18, 8, 0.44, 0.31];
  room.box(0x3b4246, cols * cw + 0.12, rows * ch + 0.12, 0.05, -11.4, 1.6, Z - 0.07);
  for (let i = 0; i < cols; i++) for (let r = 0; r < rows; r++) {
    const [bx, by] = [-11.4 + (i - (cols - 1) / 2) * cw, 1.6 + (r - (rows - 1) / 2) * ch];
    room.box(shade(0x97a2a6, 0.92 + ((i * 7 + r * 3) % 5) * 0.04), cw - 0.03, ch - 0.03, 0.04, bx, by, Z - 0.1, { finish: 'metal' });
    room.box(PAPER, 0.09, 0.035, 0.01, bx, by + 0.07, Z - 0.125);
    room.box(BRASS, 0.12, 0.035, 0.02, bx, by - 0.05, Z - 0.125);
  }
}

function upstairs(room: RoomArt, at: Props): void {
  const console = at('hub_console');
  for (let i = 0; i < 3; i++) console.art('lm_dispatch', { dz: (i - 1) * (console.d / 3), yaw: E, scale: [console.d / 3 / 1.28, 0.78, console.w / 1.41], tint: { paint: 0x4a6078, paint_d: 0x35485c } });
  room.art('chair_office', console.x + 1.4, UP, console.z - 0.7, -E + 0.2);
  room.art('chair_office', console.x + 1.35, UP, console.z + 1, -E - 0.3);
  const desk = at('hub_desk');
  desk.art('lm_steel_desk', { fit: [2.82, 1.02, 1.32], tint: STEEL });
  desk.art('lm_papers', { dy: desk.h, dx: -0.6 });
  desk.art('chair_office', { dz: -0.85 });
  for (let i = 0; i < 4; i++) room.art('files_bay', -16.3, UP, -0.2 - i * 0.6, E, 1, FILES);
  room.art('files_boxes', -16.3, UP, -1.4, E);
  room.art('desk_top', -13, UP, -9.95, 0, [1.7, 1, 0.9], { wood: WALNUT, wood_dark: WALNUT_DARK });
  for (const s of [-1, 1]) room.art('desk_pedestal', -13 + s * 0.58, UP, -9.95, 0, [1, 1, 0.9], { wood: WALNUT, wood_dark: WALNUT_DARK });
  room.art('desk_set_type', -13, UP, -9.95);
  room.art('chair_office', -13, UP, -8.95, N);

  // the suite
  const linen: Tint = { wood: WALNUT, wood_lo: WALNUT_DARK, seat: 0x8c3f45, seat_lo: 0x6a2c33, seat_hi: 0xb06a60 };
  const bed = at('suite_bed');
  const long = [bed.w / 1.72, bed.h / 0.62, bed.d / 2.1] as [number, number, number];
  bed.art('bed_base', { yaw: N, scale: long, tint: linen });
  bed.art('bed_head_pad', { yaw: N, scale: [long[0], 1, long[2]], tint: linen });
  for (const s of [-1, 1]) bed.art('nightstand', { dx: s * (bed.w / 2 + 0.36), dz: 0.85, yaw: N, tint: linen });
  const sofa = at('suite_sofa');
  const tint: Tint = { ...linen, seat: 0x35586e, seat_lo: 0x27424f };
  for (const s of [-1, 1]) sofa.art('sofa_arm', { dx: s * (sofa.w / 2 - 0.125), yaw: N, scale: [1, 1, 0.9], tint });
  for (let i = 0; i < 3; i++) sofa.art('sofa_seat', { dx: (i - 1) * ((sofa.w - 0.5) / 3), yaw: N, scale: [(sofa.w - 0.5) / 2.4, 1, 0.9], tint });
  room.art('lamp_drum', -10.1, UP, 9.9);
  room.art('wardrobe', -16.2, UP, 3.2, E, 1, linen);
  room.art('tv_set', -13.6, UP, 1.5, 0);
  room.art('leisure_plant_fern', -6.8, UP, 9.9);

  // the high-limit tables
  for (const id of ['highlimit_3', 'highlimit_11']) {
    const t = at(id);
    t.art('table_poker', { fit: [2.6, 0.95, 1.3], tint: { felt: 0x7a1f3a, wood: WALNUT } });
    for (const s of [-1, 1]) room.art('stool_chrome', t.x + s * 0.6, UP, t.z + 0.85, 0, 1, { seat: 0x2c6a72, seat_lo: 0x1f4c52 });
  }
}

function lamps(room: RoomArt): void {
  for (const [x, z] of [[4, 0], [12, 0], [8, 6.5]] as const) room.art('lm_chandelier', x, 5.9, z, 0.3, [1.9, 1.1, 1.9]);
  const globe = (x: number, y: number, z: number) => room.art('room_lamp_globe', x, y, z, 0, 1, { glow_warm: 0xf0d6a0 });
  for (const x of [-1, 3, 7, 11, 15]) globe(x, LOW, -9.1);
  // clear of the CASHIER sign as seen from the doors
  for (const z of [-5.8, 0.9, 3.9, 7]) globe(-4.2, LOW, z);
  for (const x of [-1, 4, 10, 15]) globe(x, TOP, -9.1);
  for (const z of [-3, 3, 9]) globe(-4.2, TOP, z);
  for (const [x, z] of [[-13.6, 6], [-9.2, 6]] as const) globe(x, TOP, z);
  const strip = (x: number, y: number, z: number) => {
    room.art('lm_striplight', x, y - 0.5, z, 0, [0.6, 1, 1]);
    for (const s of [-0.08, 0.08]) room.box(0xeef4f8, 1.8, 0.05, 0.06, x, y - 0.48, z + s, { finish: 'glow' });
  };
  for (const [x, z] of [[-9, -8], [-9, -2.5], [-14.4, -8], [-14.4, -3.6], [-12, 4], [-12, 8]] as const) strip(x, LOW + 0.24, z);
  for (const [x, z] of [[-13.6, -4.5], [-9, -4.5], [-12.5, -1.6]] as const) strip(x, TOP, z);
}

/** What hangs on the walls. None of it is solid. */
function fittings(group: THREE.Group, room: RoomArt): void {
  const sconce = (x: number, y: number, z: number, yaw: number) => room.art('room_sconce', x, y, z, yaw, 1.5, { glow_warm: 0xf0cf94 });
  const picture = (name: Parameters<typeof hangPrint>[2], w: number, h: number, x: number, y: number, z: number, yaw: number) => hangPrint(group, room, name, w, h, x, y, z, yaw, BRASS);
  for (const z of [-6.4, -2.9, 2.9, 6, 9.6]) sconce(X - 0.05, 2.3, z, -E);
  for (const x of [-1.5, 3, 7.5, 12]) sconce(x, 6.2, Z - 0.05, N);
  for (const x of [-3, 1, 7, 12]) sconce(x, 2.3, -Z + 0.05, 0);
  for (const x of [-4, 1, 9, 13, 16]) sconce(x, 6.2, -Z + 0.05, 0);
  for (const z of [0.6, 4.4, 8.2]) sconce(-5.8, 6.2, z, E);
  for (const z of [1.6, 6.4, 9.6]) sconce(-5.73, 2.3, z, E);
  picture('yacht', 2.2, 1.55, X - 0.05, 2.5, 7.8, -E);
  picture('sunset', 2.2, 1.55, X - 0.05, 2.5, -4.7, -E);
  picture('sunset', 2.6, 1.8, 5.2, 6.6, Z - 0.05, N);
  picture('city', 2.2, 1.6, 10, 6.6, Z - 0.05, N);
  picture('portrait', 1.2, 1.5, -1, 2.5, -Z + 0.05, 0);
  picture('yacht', 2.2, 1.55, 9.5, 2.5, -Z + 0.05, 0);
  picture('lighthouse', 1.2, 1.6, -5.72, 2.5, 4, E);
  picture('portrait', 1.2, 1.5, -5.8, 6.7, 2.5, E);
  picture('lighthouse', 1.2, 1.6, -5.8, 6.7, 6.3, E);
  // the suite and the rooms behind
  picture('hills', 2.2, 1.5, -13.9, 6.9, Z - 0.05, N);
  picture('sunset', 1.7, 1.2, -13.6, 6.8, 1.2, 0);
  sconce(-16.58, 6.2, 5.4, E);
  sconce(-16.58, 6.2, 8.8, E);
  picture('city', 2.4, 1.6, -13, 6.9, -Z + 0.05, 0);
  picture('rota', 1.2, 0.95, -14, 6.6, 0.8, N);
  room.art('room_clock', -11, 6.9, 0.8, N, 1.4);
  picture('rota', 1.1, 0.85, -7.4, 2.4, -Z + 0.05, 0);
  picture('safety', 0.75, 1, -7.5, 2.2, 0.72, N);
  room.art('room_clock', -8.5, 2.95, 0.72, N, 1.3);
  room.art('lm_vent', -9, 3.2, -Z + 0.05, 0);
  room.art('lm_extinguisher', -16.58, 1, -1.8, E);
  picture('staff', 1.1, 0.72, -16.58, 2.3, -6.3, E);
  room.art('lm_vent', -9, 3.2, Z - 0.05, N);
}
