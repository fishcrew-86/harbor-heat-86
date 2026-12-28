import type * as THREE from 'three';
import { SIDE_DOOR_Z } from '../data/evidenceLockup';
import { hasArt, type Tint } from './artModels';
import { createRoomArt, hangCeiling, hangPrint, lineWall, mapFurniture, shade, tileFloor, type RoomArt, type WallStyle } from './landmarkArt';

/**
 * The Old Town Precinct's rooms (#660): panelled walls, floors, ceilings, lamps and the shaped furniture that stands on
 * the map's solid props (data/evidenceLockup.ts). In the building's local metres, like lockupInterior.ts.
 */
const N = Math.PI;
const E = Math.PI / 2;
const UP = 4.5;
/** Inner faces of the outer walls */
const X = 15.64;
const Z = 12.64;
/** Ceilings: under the upper floors, and under the roof */
const LOW = 4.2;
const TOP = 8.45;

const OAK = 0x7a5233;
const OAK_DARK = 0x4d3322;
/** The public rooms: oak panelling and cream plaster, as built in 1921 */
const HALL: WallStyle = { kind: 'wainscot', wall: 0xd9d1b8, dado: OAK, rail: 0xa37a48, trim: OAK_DARK, dadoH: 1.3 };
const CELLS: WallStyle = { kind: 'block', wall: 0xcbd1c6, dado: 0x5b7d70, rail: 0x35544a, trim: 0x35544a };
const CAGE: WallStyle = { kind: 'concrete', wall: 0xb7bab6, dado: 0x6d7a82, rail: 0xd6a62c, trim: 0x3b4246 };
const STAFF: WallStyle = { kind: 'block', wall: 0xc6cdcd, dado: 0x4f6a86, rail: 0xd8ad49, trim: 0x33475c };
const COUNTER: Tint = { wood: OAK, trim: OAK_DARK, top: 0xb58d5c };
const STEEL: Tint = { paint: 0x6d7c78, paint_d: 0x5a6965 };
const FILES: Tint = { body: 0x7f8c8a, body_dark: 0x5e6968, door: 0x95a19d };
const PAPER = 0xf1ead6;

type Room = RoomArt;
type Prop = ReturnType<ReturnType<typeof mapFurniture>>;

export function fitOutPrecinct(group: THREE.Group): void {
  const room = createRoomArt();
  walls(room);
  floorsAndCeilings(room);
  lamps(room);
  if (hasArt('lm_counter')) {
    const at = mapFurniture(room, 'bldg_evidence_lockup');
    const lck = (id: string) => at(`lck_${id}`);
    lobby(room, lck);
    cells(room, lck);
    records(lck);
    squadRoom(room, lck);
    upstairs(room, lck);
  }
  fittings(group, room);
  room.finish(group, 80);
}

/** Both sides of a wall that stands across x, z0 to z1 */
function walls(room: Room): void {
  const line = (axis: 'x' | 'z', n: 1 | -1, at: number, from: number, to: number, top: number, look: WallStyle, y0 = 0) => lineWall(room, { axis, n, at, from, to, top, y0 }, look);
  // lobby, squad room and the walkway over it share one tall hall
  for (const s of [-1, 1]) line('z', -1, Z, s < 0 ? -5.85 : 2.05, s < 0 ? -2.05 : 5.85, 3.2, HALL);
  line('z', -1, Z, -2.05, 2.05, TOP, HALL, 3.3);
  for (const s of [-1, 1]) line('z', -1, Z, s < 0 ? -6 : 2.05, s < 0 ? -2.05 : X, TOP, HALL, 3.2);
  line('x', 1, -5.85, 5.1, Z, LOW, HALL);
  line('x', -1, 5.85, 5.1, Z, 3.2, HALL);
  for (const s of [-1, 1]) line('z', 1, -Z, s < 0 ? -5.9 : 2.05, s < 0 ? -2.05 : X, LOW, HALL);
  line('z', 1, -Z, -2.05, 2.05, LOW, HALL, 3.3);
  line('z', 1, -Z, -6, X, TOP, HALL, UP);
  line('x', -1, X, -Z, 4.9, TOP, HALL);
  line('x', -1, X, 4.9, Z, TOP, HALL, 3.05);
  line('x', 1, -5.85, -10.5, -1, TOP, HALL, UP);
  // the cells: painted block, one pair of walls each
  line('x', -1, X, 5.1, Z, 3.05, CELLS);
  line('x', 1, 6.15, 5.1, Z, 3.15, CELLS);
  for (const x of [9.2, 12.4]) for (const n of [1, -1] as const) line('x', n, x + n * 0.125, 5.1, Z, 2.98, CELLS);
  line('z', -1, Z, 6.15, X, 3.22, CELLS);
  // records, west of the lobby, and the staff door
  line('z', -1, Z, -X, -6.15, LOW, HALL);
  line('x', 1, -X, SIDE_DOOR_Z + 2.05, Z, LOW, HALL);
  line('x', 1, -X, -0.85, SIDE_DOOR_Z - 2.05, LOW, HALL);
  line('x', 1, -X, SIDE_DOOR_Z - 2.05, SIDE_DOOR_Z + 2.05, LOW, HALL, 3.3);
  line('x', -1, -6.15, 5, Z, LOW, HALL);
  line('z', 1, -0.85, -X, -6, LOW, HALL);
  // the evidence cage: bare concrete with a hazard line
  line('z', 1, -Z, -X, -6.1, LOW, CAGE);
  line('x', 1, -X, -Z, -1.15, LOW, CAGE);
  line('z', -1, -1.15, -X, -6.1, LOW, CAGE);
  // upstairs: security north of the partition, the locker room south of it
  line('z', 1, -Z, -X, -6, TOP, STAFF, UP);
  line('x', 1, -X, -Z, Z, TOP, STAFF, UP);
  line('z', -1, Z, -X, -6, TOP, STAFF, UP);
  line('x', -1, -6.15, -10.5, -1, TOP, STAFF, UP);
  for (const [n, z] of [[1, -0.85], [-1, -1.15]] as const) for (const [a, b] of [[-X, -10.6], [-7.5, -6]]) line('z', n, z, a, b, TOP, STAFF, UP);
  // upstairs, the panelling and skirting start at the floor above
  for (const [axis, at, a, b] of [['z', -Z, -X, -6], ['x', -X, -Z, Z], ['z', Z, -X, -6]] as const) {
    const n = at < 0 ? 0.03 : -0.03;
    if (axis === 'z') { room.box(STAFF.dado, b - a, 1.2, 0.03, (a + b) / 2, UP + 0.6, at + n * 1.5); room.box(STAFF.rail, b - a, 0.08, 0.05, (a + b) / 2, UP + 1.22, at + n * 1.7); room.box(STAFF.trim, b - a, 0.16, 0.05, (a + b) / 2, UP + 0.08, at + n * 1.8); }
    else { room.box(STAFF.dado, 0.03, 1.2, b - a, at + n * 1.5, UP + 0.6, (a + b) / 2); room.box(STAFF.rail, 0.05, 0.08, b - a, at + n * 1.7, UP + 1.22, (a + b) / 2); room.box(STAFF.trim, 0.05, 0.16, b - a, at + n * 1.8, UP + 0.08, (a + b) / 2); }
  }
  // the edges of the floor above, boxed in and trimmed in police blue
  const edge = (w: number, d: number, x: number, z: number) => { room.box(OAK_DARK, w, 0.36, d, x, 4.35, z); room.box(0x2f5fa0, w + (w < 1 ? 0.02 : 0), 0.07, d + (d < 1 ? 0.02 : 0), x, 4.42, z); };
  edge(18.5, 0.06, 3.3, -8.58);
  edge(0.06, 13.6, -5.95, 5.85);
}

function floorsAndCeilings(room: Room): void {
  tileFloor(room, -5.85, 5.85, 5.1, Z, 0.9, 0xe2d9c3, 0x6b7078);
  tileFloor(room, 6.15, X, 5.1, Z, 1.2, 0xa9aea9, 0x9fa59f);
  tileFloor(room, -X, -6, -0.85, Z, 0.7, 0xa8774c, 0x966741);
  tileFloor(room, -6, X, -Z, 5, 1.2, 0xb4b8a8, 0x98a294);
  tileFloor(room, -X, -6, -Z, -1.15, 1.2, 0xa2a8aa, 0x949b9e);
  tileFloor(room, -X, -6, -Z, -1, 1.2, 0x66727f, 0x5c6875, UP + 0.012);
  tileFloor(room, -X, -6, -1, Z, 0.8, 0xc9cfca, 0x9db0b9, UP + 0.012);
  tileFloor(room, -6, 12.55, -Z, -8.62, 1.2, 0xa8774c, 0x966741, UP + 0.012);
  tileFloor(room, 12.55, X, -Z, -10.5, 1.2, 0xa8774c, 0x966741, UP + 0.012);

  const ceil = (kind: 'coffers' | 'tiles', x0: number, x1: number, z0: number, z1: number, y: number) =>
    hangCeiling(room, kind, x1 - x0, z1 - z0, (x0 + x1) / 2, y, (z0 + z1) / 2, kind === 'tiles' ? 0xadaca3 : 0xb8b1a0, kind === 'tiles' ? 0x7d8486 : 0x9f9276);
  ceil('coffers', -6, X, -Z, Z, TOP);
  // the roof hatch and its ladder stay open over the security room
  ceil('tiles', -X, -6, -Z, -8.4, TOP);
  ceil('tiles', -X, -12.4, -8.4, -5.6, TOP);
  ceil('tiles', -9.6, -6, -8.4, -5.6, TOP);
  ceil('tiles', -X, -6, -5.6, Z, TOP);
  ceil('tiles', -X, -6.1, -Z, -1.1, LOW + 0.02);
  ceil('tiles', -X, -6.1, -0.9, Z, LOW + 0.02);
  ceil('tiles', -5.9, 12.5, -Z, -8.65, LOW + 0.02);
  ceil('tiles', 12.5, X, -Z, -10.6, LOW + 0.02);
}

function lamps(room: Room): void {
  const strip = (x: number, y: number, z: number, yaw = 0) => {
    const [w, d] = Math.abs(Math.sin(yaw)) > 0.5 ? [0.06, 2.2] : [2.2, 0.06];
    room.art('lm_striplight', x, y - 0.5, z, yaw, [0.72, 1, 1]);
    for (const s of [-0.08, 0.08]) room.box(0xeef4f8, w, 0.05, d, x + (w < 1 ? s : 0), y - 0.48, z + (d < 1 ? s : 0), { finish: 'glow' });
  };
  for (const x of [-1, 5, 11]) for (const z of [-6.5, -0.8]) strip(x, TOP - 0.2, z, E);
  for (const x of [8, 13]) strip(x, TOP - 0.2, 9, E);
  // milk-glass globes on brass rods, over the lobby and in the records office
  for (const [x, y, z, drop] of [[-3, TOP, 9, 2.4], [3, TOP, 9, 2.4], [-13, LOW, 5, 0], [-9, LOW, 5, 0], [-11, LOW, 10, 0]] as const) {
    if (drop) room.cyl(0xc79a45, 0.02, drop, x, y - drop / 2, z);
    room.art('room_lamp_globe', x, y - drop, z, 0, drop ? 1.7 : 1.1, { glow_warm: 0xf0dcae });
  }
  for (const [x, z] of [[-11, -9.6], [-11, -4]] as const) strip(x, LOW + 0.24, z);
  for (const x of [0, 7]) strip(x, LOW + 0.24, -10.6);
  for (const [x, z] of [[-13.6, -4], [-7.8, -4], [-11, 3], [-11, 9]] as const) strip(x, TOP, z);
}

function lobby(room: Room, at: (id: string) => Prop): void {
  const desk = at('front_desk');
  desk.counter(0, [0, 0.06, 0.12], COUNTER);
  const dy = desk.h + 0.06;
  for (const dx of [-1.8, 2.9]) desk.art('lm_terminal', { dx, dy, dz: -0.1, yaw: N, scale: 0.85 });
  desk.art('lm_papers', { dx: -0.4, dy, dz: -0.1, yaw: N });
  desk.art('chair_office', { dx: 1.2, dy: 0.06, dz: -1.1, yaw: 0.3 });
  desk.art('chair_office', { dx: -1.8, dy: 0.06, dz: -1.1, yaw: -0.2 });
  for (const s of [-1, 1]) room.art('lm_pew', s * 5.42, 0.06, 10.5, -s * E, [0.93, 0.95, 1], { wood: OAK, wood_d: OAK_DARK, wood_l: shade(OAK, 1.2) });
  room.art('leisure_plant_rubber', 5.3, 0.06, 12.1);
  room.art('leisure_plant_fern', -5.2, 0.06, 6.0, 1);
  // the blue one stands in the corner, clear of the street door from inside the lobby
  for (const [x, paint] of [[2.7, 0xb03a34], [-5.35, 0x34558a]] as const) room.art('lm_flag', x, 0.06, 12.25, N, 1, { paint });
  room.art('room_doormat', 0, 0.066, 12, 0, [1.7, 1, 1.2]);
}

function cells(room: Room, at: (id: string) => Prop): void {
  for (const lx of [7.6, 10.8, 14]) {
    const bunk = at(`cell_bunk_${lx}`);
    bunk.art('lm_bunk', { yaw: N, dy: 0.06, scale: [0.82, 1, 0.95], tint: { cloth: 0x5a6b7c, cloth_d: 0x8c9aa6 } });
    room.art('lm_toilet', lx + 1.1, 0.06, 9.6, -E);
    room.art('lm_cell_mirror', lx + 1.36, 1.45, 10.5, -E);
    room.art('lm_bulkhead', lx, 2.45, Z - 0.05, N);
    room.art('lm_vent', lx + 0.1, 1.75, Z - 0.05, N, 0.8);
  }
}

/** The records office: a wall of filing cabinets, a sorting table and the archivist's desk */
function records(at: (id: string) => Prop): void {
  const files = at('records_files_s');
  const n = 13;
  for (let i = 0; i < n; i++) files.art('lm_files', { dx: ((i + 0.5) / n - 0.5) * files.w, yaw: N, scale: [files.w / n / 0.6, files.h / 2.13, files.d / 0.77], tint: STEEL });
  const table = at('records_table');
  table.art('lm_court_table', { fit: [3.2, 0.85, 1.1], tint: { wood: OAK, wood_d: OAK_DARK } });
  for (const [dx, yaw] of [[-0.9, 0.2], [0.1, -0.1], [1, N]] as const) table.art('lm_papers', { dx, dy: table.h, dz: 0.05, yaw });
  for (const dx of [-0.8, 0.7]) table.art('chair_wood', { dx, dy: 0.06, dz: 1, yaw: N, tint: { wood: OAK, wood_lo: OAK_DARK } });
  table.art('desk_top', { dx: 3.5, dy: 0.06, dz: 4.4, scale: [1.8, 1, 0.9], tint: { wood: OAK, wood_dark: OAK_DARK } });
  for (const s of [-1, 1]) table.art('desk_pedestal', { dx: 3.5 + s * 0.62, dy: 0.06, dz: 4.4, scale: [1, 1, 0.9], tint: { wood: OAK, wood_dark: OAK_DARK } });
  table.art('desk_set_type', { dx: 3.5, dy: 0.06, dz: 4.4 });
  table.art('chair_office', { dx: 3.5, dy: 0.06, dz: 5.4, yaw: N });
}

function squadRoom(room: Room, at: (id: string) => Prop): void {
  const desks = ['1_-4', '8.5_-1', '8.5_-5.5', '1_-8.5', '5_-8.5', 'front', 'mid'];
  desks.forEach((id, i) => deskPair(room, at(`squad_desk_${id}`), i));
  // dividers: cloth panels in steel frames, on feet
  for (const id of ['squad_divider', 'squad_divider_w', 'squad_divider_e']) {
    const { x, z, w, d, h } = at(id);
    const long = Math.max(w, d);
    const across = w > d;
    const slab = (c: number, len: number, hh: number, t: number, u: number, y: number) => room.box(c, across ? len : t, hh, across ? t : len, x + (across ? u : 0), y, z + (across ? 0 : u));
    slab(0x46505a, long, 0.06, 0.12, 0, h - 0.03);
    slab(0x46505a, long, 0.06, 0.12, 0, 0.24);
    for (const s of [-1, 0, 1]) slab(0x46505a, 0.06, h - 0.1, 0.12, s * (long / 2 - 0.03), 0.06 + (h - 0.1) / 2);
    for (const s of [-1, 1]) { slab(0x5f7f94, long / 2 - 0.08, h - 0.34, 0.08, (s * long) / 4, h / 2 + 0.1); slab(0x2c3238, 0.12, 0.06, 0.4, s * (long / 2 - 0.12), 0.09); }
  }
  const files = at('squad_files');
  for (let i = 0; i < 4; i++) files.art('files_bay', { dz: (i - 1.5) * 0.6, yaw: -E, scale: [1, files.h / 1.4, 1], tint: FILES });
  files.art('files_boxes', { dy: files.h - 1.4, dz: -0.6, yaw: -E });
  const front = at('squad_files_front');
  for (let i = 0; i < 5; i++) front.art('files_bay', { dx: (i - 2) * 0.6, yaw: N, scale: [1, front.h / 1.4, 1], tint: FILES });
  front.art('files_boxes', { dx: 0.7, dy: front.h - 1.4, yaw: N });
  front.art('files_plant', { dx: -1, dy: front.h - 1.4 });
  // the kitchen counter under the walkway, and the coffee stand on the cage wall
  const bench = at('squad_bench');
  bench.counter(0, [0, 0.03, 0.05], COUNTER);
  bench.art('bench_crt', { dx: -1.5, dy: bench.h + 0.03 - 0.95, yaw: 0.2 });
  bench.art('leisure_bar_setting', { dx: 0.9, dy: bench.h + 0.03 });
  bench.art('lm_boombox', { dx: 0.2, dy: bench.h + 0.03, dz: -0.1 });
  bench.art('lm_papers', { dx: 1.5, dy: bench.h + 0.03, yaw: 0.4 });
  const coffee = at('squad_coffee');
  coffee.art('leisure_coffee', { yaw: E, scale: [coffee.d / 1.44, 1.12, coffee.w / 0.7], tint: { wood: OAK, wood_dark: OAK_DARK, trim: OAK_DARK } });
  const sergeant = at('sergeant_desk');
  sergeant.counter(N, [0.1, 0.05, 0.1], COUNTER);
  const dy = sergeant.h + 0.05;
  sergeant.art('lm_terminal', { dx: -0.6, dy, dz: 0.05 });
  sergeant.art('lm_papers', { dx: 0.5, dy });
  sergeant.art('chair_office', { dy: 0.06, dz: 1.1, yaw: N, tint: { seat: 0x3b4a3e } });
  room.art('files_bay', -4.6, 0.06, 3.9, N, [1.15, 0.8, 1], FILES);
  // the photocopier: a cabinet with paper trays, a lid ajar and a stack of copies
  const { x, z, h, w, d } = at('squad_copier');
  room.box(0xcfcabb, w, h - 0.2, d, x, 0.06 + (h - 0.2) / 2, z);
  room.box(0x3a4046, w + 0.02, 0.05, d + 0.02, x, h - 0.12, z);
  room.box(0xe0dccf, w, 0.13, d, x, h - 0.03, z);
  room.box(0x8f9a9c, w * 0.9, 0.06, d * 0.8, x, h + 0.09, z + 0.04);
  room.box(0x2b3036, 0.16, 0.02, d * 0.7, x - w / 2 + 0.1, h + 0.05, z);
  for (let k = 0; k < 4; k++) room.box(k ? 0xd9d4c4 : 0x58c98a, 0.05, 0.03, 0.05, x - w / 2 + 0.1, h + 0.06, z - 0.2 + k * 0.1, { finish: k ? 'matte' : 'glow' });
  for (const y of [0.24, 0.44]) { room.box(0xb8b3a4, 0.02, 0.17, d * 0.9, x - w / 2 - 0.01, y, z); room.box(0x3a4046, 0.02, 0.03, 0.2, x - w / 2 - 0.025, y + 0.04, z); }
  room.box(PAPER, 0.24, 0.04, 0.34, x - w / 2 - 0.13, 0.64, z);
  room.box(0x8f9a9c, 0.28, 0.02, 0.4, x - w / 2 - 0.14, 0.61, z);
}

/** Two detectives' desks back to back: end panels, a screen between them, drawers, a terminal each and the case work */
function deskPair(room: Room, desk: Prop, i: number): void {
  const { x, z, w, d, h } = desk;
  const top = 1.02;
  const paint = i % 2 ? 0x6b7f8b : 0x72817a;
  room.box(0x46505a, w, 1.82, 0.06, x, 0.97, z);
  room.box(i % 2 ? 0x5b7d70 : 0x5f7f94, w - 0.14, 0.7, 0.09, x, 1.45, z);
  room.box(0x2f363c, w + 0.04, 0.05, 0.12, x, 1.89, z);
  for (const s of [-1, 1]) {
    room.box(paint, 0.05, h - 0.06, d, x + s * (w / 2 - 0.025), 0.06 + (h - 0.06) / 2, z);
    room.box(0x2f363c, 0.08, 0.05, d + 0.03, x + s * (w / 2 - 0.025), h + 0.01, z);
    // each side is worked from its own aisle, s across
    const out = (o: number) => z + s * o;
    room.box(0xa97e52, w - 0.1, 0.05, d / 2 - 0.02, x, top - 0.025, out(d / 4 + 0.01));
    room.box(OAK_DARK, w - 0.1, 0.05, 0.03, x, top - 0.03, out(d / 2 - 0.005));
    for (const e of [-1, 1]) {
      const px = x + e * (w / 2 - 0.36);
      room.box(paint, 0.54, top - 0.14, d / 2 - 0.1, px, 0.09 + (top - 0.14) / 2, out(d / 4 - 0.01));
      for (let k = 0; k < 3; k++) {
        room.box(shade(paint, 1.14), 0.48, 0.25, 0.025, px, 0.27 + k * 0.28, out(d / 2 - 0.05));
        room.box(0xaab2b4, 0.16, 0.025, 0.03, px, 0.33 + k * 0.28, out(d / 2 - 0.025), { finish: 'metal' });
      }
    }
    const yaw = s > 0 ? 0 : N;
    const at = (dx: number, dz: number) => ({ dx: s * dx, dy: top, dz: s * dz, yaw });
    desk.art('lm_terminal', { ...at(0.62, 0.32), scale: 0.88 });
    desk.art('lm_papers', { ...at(-0.25, 0.36), yaw: yaw + 0.25 * (i % 3) });
    // trays, a telephone and a mug
    for (let k = 0; k < 3; k++) room.box(k % 2 ? 0xb08a5a : PAPER, 0.32, 0.03, 0.24, x - s * 0.95, top + 0.02 + k * 0.045, out(0.3));
    room.box(i % 3 ? 0x24272c : 0x9c3528, 0.2, 0.07, 0.19, x + s * 0.12, top + 0.035, out(0.3));
    room.box(i % 3 ? 0x24272c : 0x9c3528, 0.24, 0.045, 0.06, x + s * 0.12, top + 0.095, out(0.26));
    room.cyl([0xe8e6de, 0x2f5fa0, 0xc0482e][(i + (s > 0 ? 1 : 0)) % 3], 0.04, 0.1, x + s * 1.12, top + 0.05, out(0.45), 'y', 'gloss', 8);
    for (let k = 0; k < 3; k++) room.box([PAPER, 0xe9c85a, 0xd9e2e4][(k + i) % 3], 0.2, 0.26, 0.01, x + s * (-0.9 + k * 0.34), 1.5 + (k % 2) * 0.06, out(0.052));
    desk.art('chair_office', { dx: s * 0.45, dy: 0.06, dz: s * 1.15, yaw: yaw + N + (i % 2 ? 0.35 : -0.25), tint: { seat: i % 2 ? 0x3f5a6e : 0x7a4a34 } });
  }
}

function upstairs(room: Room, at: (id: string) => Prop): void {
  const console = at('sec_console');
  for (let i = 0; i < 3; i++) {
    console.art('lm_dispatch', { dz: (i - 1) * (console.d / 3), yaw: E, scale: [console.d / 3 / 1.28, 0.78, console.w / 1.41], tint: { paint: 0x4a6480, paint_d: 0x35495f } });
    if (i !== 1) console.art('chair_office', { dx: 1.35, dz: (i - 1) * 1.4, yaw: -E + (i - 1) * 0.2 });
  }
  const desk = at('sec_desk');
  desk.art('lm_steel_desk', { fit: [2.8, 1, 1.3], tint: STEEL });
  desk.art('chair_office', { dz: -0.95 });
  const lockers = at('lockers');
  for (let i = 0; i < 14; i++) lockers.art((i * 3) % 4 === 1 ? 'lockers_bay_used' : 'lockers_bay', { dz: (i - 6.5) * (lockers.d / 14), yaw: E, scale: [1, lockers.h / 1.9, 1.1], tint: { body: 0x4a6278, body_dark: 0x35495f, door: 0x5f7a92 } });
  room.art('lm_bank_bench', -13.6, UP, 6, E, [0.85, 0.95, 0.6], { wood: OAK, wood_d: OAK_DARK });
  const table = at('interview_table');
  table.art('lm_court_table', { fit: [3.2, 0.85, 1.1], tint: { wood: OAK, wood_d: OAK_DARK } });
  for (const s of [-1, 1]) table.art('chair_office', { dx: s * 0.45, dz: s * 1, yaw: s > 0 ? N : 0 });
  table.art('lm_papers', { dy: table.h, dx: -0.4 });
  for (const [i, x] of [-2, 8, 11.6].entries()) for (let k = 0; k < 2; k++) room.art('files_bay', x + k * 0.6, UP, -12.25, 0, [1, 1, 0.8], i % 2 ? FILES : { ...FILES, door: 0x8a9a8c });
  room.art('room_credenza', 3, UP, -12.2, 0, [0.85, 0.85, 0.8], { wood: OAK, wood_dark: OAK_DARK });
  const cart = at('cage_cart');
  cart.art('lm_tool_chest', { yaw: E, fit: [1.46, 1.29, 0.73], tint: { paint: 0x5f6d74, paint_d: 0x7d8a8c } });
}

/** What hangs on the walls: radiators, clocks, notices, pictures and pipes. None of it is solid. */
function fittings(group: THREE.Group, room: Room): void {
  const art = (model: string, x: number, y: number, z: number, yaw: number, scale = 1) => room.art(`room_${model}`, x, y, z, yaw, scale);
  // lobby
  art('radiator', -4, 0.06, 12.54, N);
  art('payphone', 5.78, 0.95, 6.55, -E);
  art('clock', 0, 3.75, 12.54, N, 1.6);
  hangPrint(group, room, 'city', 1.5, 1.1, -3.9, 2.4, 12.57, N, OAK_DARK);
  hangPrint(group, room, 'hours', 0.8, 1, 3.7, 2.2, 12.57, N, OAK_DARK);
  room.box(OAK_DARK, 0.03, 1.4, 4.9, -5.79, 1.98, 9);
  room.box(0xb08a5a, 0.03, 1.24, 4.74, -5.78, 1.98, 9);
  // squad room
  for (const z of [-3.2, 2]) art('radiator', 15.58, 0.06, z, -E);
  art('clock', -3.6, 3.4, -12.55, 0, 1.5);
  art('noticeboard', -3.8, 1.45, -12.57, 0, 1.4);
  art('exit', 0, 3.42, -12.55, 0, 1.2);
  art('extinguisher', 2.35, 0.62, -12.57, 0);
  hangPrint(group, room, 'rota', 1.2, 0.95, 9.3, 2.1, -12.57, 0, OAK_DARK);
  hangPrint(group, room, 'staff', 1.1, 0.72, 11.2, 2.1, -12.57, 0, OAK_DARK);
  hangPrint(group, room, 'portrait', 0.9, 1.15, -4.4, 6.4, -12.57, 0, 0xa37a48);
  hangPrint(group, room, 'lighthouse', 0.9, 1.25, 11.5, 6.4, -12.57, 0, 0xa37a48);
  hangPrint(group, room, 'yacht', 1.7, 1.2, 15.57, 6.5, 1.6, -E, 0xa37a48);
  for (const s of [-1, 1]) room.art('lm_badge', s * 3.6, 5.8, 12.56, N, 1.3, { paint: 0x4a6480, paint_d: 0x223650 });
  hangPrint(group, room, 'sunset', 2, 1.4, 0, 6.4, 12.57, N, 0xa37a48);
  // records
  hangPrint(group, room, 'planner', 1.7, 1.1, -15.57, 2.3, 4.95, E, OAK_DARK);
  hangPrint(group, room, 'certificate', 0.9, 0.7, -15.57, 2.3, 6.6, E, OAK_DARK);
  art('radiator', -15.58, 0.06, 9.6, E);
  art('clock', -11, 3, 12.54, N, 1.3);
  art('fusebox', -6.22, 1.1, 11.4, -E);
  // the evidence cage
  room.art('lm_vent', -9, 3.1, -12.57, 0);
  room.art('lm_extinguisher', -6.9, 1, -1.22, N);
  hangPrint(group, room, 'safety', 0.75, 1, -7.4, 2.4, -1.21, N, 0x3b4246);
  for (const z of [-11, -3.2]) for (const x of [-14, -12, -10, -8]) art('pipes', x, LOW, z, 0);
  // upstairs
  hangPrint(group, room, 'routes', 2.2, 1.45, -12.9, 6.6, -1.21, N, 0x33475c);
  room.art('lm_vent', -9, 7.6, -12.57, 0);
  hangPrint(group, room, 'staff', 1.1, 0.72, -13.4, 6.5, -0.79, 0, 0x33475c);
  hangPrint(group, room, 'rowers', 0.9, 1.15, -7.4, 6.5, 12.57, N, 0x33475c);
  art('radiator', -7.4, UP, 12.54, N);
  art('clock', -15.57, 7.7, 6, E, 1.4);
}
