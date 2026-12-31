import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BridgeDef, BuildingDef, CityConfig, DoorSide, RampDef, StreetGantryDef } from '../data/types';
import { rampProfile } from '../sim/math';
import { HIDEOUT_AREAS } from '../data/hideoutAreas';
import { streetLayout } from '../data/streetLayout';
import { ceilingOf } from '../data/walkIns';
import { CAB } from '../data/creditTower';
import { CAB_D, CROWN_H, TERRACE, TOP_H, towerFrame, towerOf } from '../data/towers';
import { inGarage } from './parkingGarageArt';
import { artParts, hasArt, type Finish, type Tint } from './artModels';
import { catchesLamps } from './lampLight';
import { roofTrim, wallTrim } from './farTrim';
import { createWindowMaterial, eraGrade, getFacadeTexture } from './atmosphere';

/**
 * Dresses the outsides of the buildings, gantries and bridges with parts built in Blender (art/baku/exterior.js).
 * The masses still come from the map data (ADR-024); rules here pick a set of parts by building type and place them the
 * same way every time. Anything already on a wall (a sign, a window, a stair, a neon tube) is found in the built scene,
 * and parts are laid around it. Nothing here collides, so at street level parts stay within about 0.35 m of the wall.
 */
export interface BuiltBuilding { b: BuildingDef; group: THREE.Group }

/** The skyline is always drawn, wall detail from further off than anyone can make it out, small fittings only nearby */
type Layer = 'far' | 'mid' | 'near';
const LAYERS: Record<Layer, { range: number; cell: number; shadow: boolean }> = {
  far: { range: 0, cell: 160, shadow: true },
  mid: { range: 170, cell: 160, shadow: false },
  near: { range: 100, cell: 80, shadow: false },
};
interface Put {
  model: string; tint?: Tint; matrix: THREE.Matrix4; layer: Layer;
  /** What it lies on, so it can ease flat far away: the wall it stands on (`off` m out from it) or the roof slope */
  trim?: { side: DoorSide; off?: number; deep?: number; stepped?: boolean; roof?: boolean };
  /** Catches the lamps at night: the sheds, whose own floodlights hang on these walls */
  lamps?: boolean;
  /** Catches them in full: a car park, lit by its own tubes */
  lit?: boolean;
}

/** These belong to a Big Score, or are the lab */
const LEAVE = new Set(['synchem_lab', 'casino', 'jewelry_exchange', 'art_gallery', 'art_gallery_first', 'art_gallery_second', 'armored_depot', 'evidence_lockup', 'prison']);

type Style = 'brick' | 'office' | 'works' | 'sea' | 'tower' | 'shop' | 'house' | 'unit';
const BRICK = /linden_flats|union_press|cinema|courtyard|engine_house|foundry|pattern_shop|alley_west|front_pawn|needle|exchange_arcade/;
const SEA = /tideline|motor_inn|lighthouse_tower|plant_shop/;
const WORKS = /freight|chop|respray|warehouse|maintenance|hangar|scrapyard|terrace|exchange_roof|garage_office/;

function styleOf(b: BuildingDef): Style {
  const i = b.interior;
  if (b.houseRoof) return 'house';
  if (i?.role === 'hideout') return 'unit';
  if (i?.role === 'quick_stop') return 'shop';
  if (i?.dressing === 'tower' || i?.dressing === 'credit_tower') return 'tower';
  return BRICK.test(b.id) ? 'brick' : SEA.test(b.id) ? 'sea' : WORKS.test(b.id) ? 'works' : 'office';
}

/** The buildings whose walls catch their own floodlights at night */
export const lampLitWalls = (city: CityConfig): Set<string> => new Set(city.buildings.filter((b) => styleOf(b) === 'unit').map((b) => b.id));

/** Lapped boards, painted on (see `sidingMaterial`): 1 m of one 0.3 m board */
const SIDING = 'siding';

/** The same number every time for the same thing, from 0 to 1 */
function chance(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[], key: string): T => list[Math.floor(chance(key) * list.length)];
const shade = (hex: number, k: number) => new THREE.Color(hex).multiplyScalar(k).getHex();
const mixed = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

const SIDES: DoorSide[] = ['north', 'east', 'south', 'west'];
const NORMAL: Record<DoorSide, [number, number]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
type Rect = [u0: number, u1: number, y0: number, y1: number];

/** Deep mouldings made of thin steps */
const STEPPED = new Set(['ex_cornice', 'ex_corbel', 'ex_coping', 'ex_gutter']);
/** The long thin mouldings, which ease flat from afar. Not what is built in layers a few millimetres apart (number plates, lamps, windows), nor what clasps the lit roof band: eased, one layer would sink into the next */
const LINES = new Set([...STEPPED, ...['batten', 'belt', 'rib', 'fascia', 'fin', 'pier', 'pier_head', 'pier_foot', 'pilaster', 'pilaster_cap', 'pilaster_foot', 'sill', 'hood', 'shoe', 'jamb', 'cap', 'dentil', 'modillion', 'conduit', 'downpipe', 'pipe_clip', 'deck_edge'].map((n) => `ex_${n}`)]);

/** One outside wall: u runs to the viewer's right from its middle, y up from the building's base */
class Wall {
  readonly taken: Rect[] = [];
  /** How far boards or ribs stand off the wall: what is fixed over them starts there */
  proud = 0;
  readonly yaw: number;
  readonly len: number;
  readonly cx: number;
  readonly cz: number;
  constructor(readonly out: Put[], readonly b: BuildingDef, readonly side: DoorSide) {
    const [nx, nz] = NORMAL[side];
    this.yaw = Math.atan2(nx, nz);
    this.len = nz ? b.width : b.depth;
    this.cx = b.x + (nx * b.width) / 2;
    this.cz = b.z + (nz * b.depth) / 2;
  }
  world(u: number, out: number): [number, number] {
    const [nx, nz] = NORMAL[this.side];
    return [this.cx + nz * u + nx * out, this.cz - nx * u + nz * out];
  }
  put(model: string, u: number, y: number, layer: Layer, tint?: Tint, scale: [number, number, number] = [1, 1, 1], out = 0, roll = 0): void {
    const [x, z] = this.world(u, out + this.proud);
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.yaw, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, roll)));
    this.out.push({ model, tint, layer, trim: LINES.has(model) ? { side: this.side, off: out + this.proud, deep: scale[2], stepped: STEPPED.has(model) } : undefined, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, this.b.baseY + y, z), turn, new THREE.Vector3(...scale)) });
  }
  free([u0, u1, y0, y1]: Rect): boolean {
    return u0 > -this.len / 2 - 0.4 && u1 < this.len / 2 + 0.4 && !this.taken.some(([a, b, c, d]) => a < u1 && b > u0 && c < y1 && d > y0);
  }
  take(...r: Rect[]): void { this.taken.push(...r); }
  /** Puts a fitting there if nothing is in the way, and keeps the space */
  fit(model: string, u: number, y: number, [w, below, above]: [number, number, number], layer: Layer, tint?: Tint, scale?: [number, number, number]): boolean {
    const r: Rect = [u - w / 2, u + w / 2, y - below, y + above];
    if (!this.free(r)) return false;
    this.take(r);
    this.put(model, u, y, layer, tint, scale);
    return true;
  }
  /** What is left of a line along the wall (`axis` 0) or up it (1) once everything in the way is taken out */
  gaps(axis: 0 | 1, from: number, to: number, side0: number, side1: number, shortest: number): [number, number][] {
    let runs: [number, number][] = [[from, to]];
    for (const r of this.taken) {
      const [a, b, c, d] = axis ? [r[2], r[3], r[0], r[1]] : r;
      if (c >= side1 || d <= side0) continue;
      runs = runs.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : [[p, Math.max(p, a)], [Math.min(q, b), q]]));
    }
    return runs.filter(([p, q]) => q - p >= shortest);
  }
  /** A moulding along the wall, broken where something is in the way. `reach` laps it round the corners */
  along(model: string, y: number, h: number, layer: Layer, tint?: Tint, reach = 0): void {
    for (const [p, q] of this.gaps(0, -this.len / 2 - reach, this.len / 2 + reach, y, y + h, 0.5)) this.put(model, (p + q) / 2, y, layer, tint, [q - p, 1, 1]);
  }
  /** An upright from y0 to y1, broken where something is in the way */
  up(model: string, u: number, y0: number, y1: number, half: number, layer: Layer, tint?: Tint, shortest = 0.8): [number, number][] {
    const runs = this.gaps(1, y0, y1, u - half, u + half, shortest);
    for (const [p, q] of runs) this.put(model, u, p, layer, tint, [1, q - p, 1]);
    return runs;
  }
}

interface Look { wall: Tint; trim: Tint; paint: Tint; stain: Tint; roof: Tint; mixed: Tint }
const TRIMS: Record<Style, readonly number[]> = {
  brick: [0xd8cdb4, 0xc9c2b0], office: [0xddd6c6, 0xcfc8b8], works: [0xb9b6aa], sea: [0xefe9dc], tower: [0xb8b3a8], shop: [0xe2d9c4], house: [0xe9e1cd, 0xdcd6c8], unit: [0xc4bca9],
};
const PAINTS = [0x4d8583, 0xa0523f, 0x4f7398, 0x6f8650, 0xb08a48];
function lookOf(b: BuildingDef, style: Style): Look {
  const trim = pick(TRIMS[style], `${b.id}trim`);
  const paint = pick(PAINTS, `${b.id}paint`);
  const wall = b.color;
  return {
    wall: { wall }, trim: { trim }, paint: { paint, trim }, stain: { stain: shade(wall, 0.88) }, roof: { roof: b.houseRoof?.color ?? 0x5a4a42 },
    mixed: { wall, trim, paint, brick: shade(wall, 0.92) },
  };
}

/* ---------------- what is already on the walls ---------------- */

/** World boxes of everything small enough to be a thing on a wall, not the wall itself */
function solidBoxes(root: THREE.Object3D): THREE.Box3[] {
  const found: THREE.Box3[] = [];
  const size = new THREE.Vector3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const m = o.material as THREE.Material;
    if (m.transparent && m.blending === THREE.AdditiveBlending) return; // light, not a thing
    o.geometry.boundingBox ?? o.geometry.computeBoundingBox();
    const box = new THREE.Box3().copy(o.geometry.boundingBox!).applyMatrix4(o.matrixWorld);
    box.getSize(size);
    if (size.y > 0.03 && Math.min(size.x, size.z) < 9) found.push(box);
  });
  return found;
}

function markTaken(wall: Wall, boxes: readonly THREE.Box3[]): void {
  const { b, side } = wall;
  const [nx, nz] = NORMAL[side];
  const deep = (nz ? b.depth : b.width) * 0.5;
  for (const box of boxes) {
    const [c0, c1] = nz ? [box.min.z, box.max.z] : [box.min.x, box.max.x];
    const face = nz ? wall.cz : wall.cx;
    const s = nx + nz;
    const [o0, o1] = s > 0 ? [c0 - face, c1 - face] : [face - c1, face - c0];
    if (o1 < 0.015 || o0 > 0.7 || o1 - o0 > deep) continue;
    const [a0, a1] = nz ? [box.min.x - wall.cx, box.max.x - wall.cx] : [box.min.z - wall.cz, box.max.z - wall.cz];
    const flip = nz ? nz : -nx;
    const [u0, u1] = flip > 0 ? [a0, a1] : [-a1, -a0];
    if (u1 < -wall.len / 2 || u0 > wall.len / 2) continue;
    wall.take([u0 - 0.06, u1 + 0.06, box.min.y - b.baseY - 0.05, box.max.y - b.baseY + 0.05]);
  }
}

/* ---------------- the lit window grid ---------------- */

const FRAMES: Partial<Record<Style, string>> = { brick: 'ex_win_sash', office: 'ex_win_office', works: 'ex_win_steel', sea: 'ex_win_shutter', tower: 'ex_win_tower' };
/** The wall colour as the facade texture shows it, for walling up a window */
const facadeWall = (hex: number) => new THREE.Color(hex).multiply(new THREE.Color(0xf4efe6)).getHex();
/** One painted window, in tiles of the facade texture: 8 bays across 24 m and 8 storeys up 28 m */
const BAY = 3;
const STOREY = 3.5;

/**
 * Lays each wall's painted windows out in whole bays and storeys, so none is cut off at a corner or under the roof band,
 * and gives every one a real frame, sill and glazing bars. A window that runs behind a sign is walled up instead.
 */
function dressWindowGrid(mesh: THREE.Mesh<THREE.BoxGeometry>, walls: Map<DoorSide, Wall>, style: Style, look: Look, ground: number, top: number, boards: ReadonlySet<DoorSide>): void {
  const uv = mesh.geometry.attributes.uv as THREE.BufferAttribute;
  const { height, heightSegments } = mesh.geometry.parameters;
  // a tall wall is split into bands for its shading, so its corners aren't always four
  const perWall = 2 * (heightSegments + 1);
  const firstCorner = [0, perWall, 0, 0, 2 * perWall + 8, 3 * perWall + 8];
  const b = walls.values().next().value!.b;
  const mid = mesh.getWorldPosition(new THREE.Vector3());
  const y0 = mid.y - b.baseY - height / 2;
  const start = Math.max(y0, style === 'tower' ? ground : 0);
  const normals = [[1, 0], [-1, 0], null, null, [0, 1], [0, -1]] as const;
  const turn = mesh.getWorldQuaternion(new THREE.Quaternion());
  normals.forEach((n, f) => {
    if (!n) return;
    const v = new THREE.Vector3(n[0], 0, n[1]).applyQuaternion(turn);
    const side = SIDES.find((s) => Math.round(v.x) === NORMAL[s][0] && Math.round(v.z) === NORMAL[s][1])!;
    const wall = walls.get(side)!;
    const len = wall.len;
    const at = firstCorner[f];
    let [bays, rows, pitchU, pitchY, u0, first] = [Math.max(1, Math.round(len / BAY)), 0, 0, 0, -len / 2, start];
    if (boards.has(side)) {
      // a billboard hangs on this wall and was measured to the old grid: leave that, and frame the whole windows
      const [uA, vA] = [uv.getX(at) * 8, uv.getY(at + perWall - 2) * 8];
      const skipU = Math.ceil(uA - 1e-6) - uA;
      const skipV = Math.ceil(vA - 1e-6) - vA;
      [pitchU, pitchY] = [BAY, STOREY];
      bays = Math.floor(len / BAY - skipU + 1e-6);
      rows = Math.floor((top - y0) / STOREY - skipV + 1e-6);
      u0 = -len / 2 + skipU * BAY;
      first = y0 + skipV * STOREY;
    } else {
      rows = Math.round((top - start) / STOREY);
      if ((top - start) / STOREY < 0.6) rows = 0;
      if (!rows) {
        for (let i = 0; i < perWall; i++) uv.setXY(at + i, 0.01, 0.01);
        return;
      }
      pitchU = len / bays;
      pitchY = (top - start) / rows;
      const from = Math.floor(chance(`${b.id}${side}u`) * 8);
      const up = Math.floor(chance(`${b.id}${side}v`) * 8);
      for (let i = 0; i < perWall; i++) {
        const y = y0 + height * (1 - Math.floor(i / 2) / heightSegments);
        uv.setXY(at + i, (from + (i % 2 ? bays : 0)) / 8, (up + (y - start) / pitchY) / 8);
      }
    }
    const [sx, sy] = [pitchU / BAY, pitchY / STOREY];
    const frame = FRAMES[style] ?? 'ex_win_office';
    const tint = style === 'sea' ? look.paint : style === 'tower' ? undefined : look.trim;
    const open: boolean[][] = [];
    for (let r = 0; r < rows; r++) {
      open.push([]);
      for (let c = 0; c < bays; c++) {
        const u = u0 + (c + 0.5) * pitchU;
        const y = first + r * pitchY;
        const clear = wall.free([u - 1.12 * sx, u + 1.0 * sx, y + 0.72 * sy, y + 3.0 * sy]);
        open[r].push(clear);
        if (clear) {
          wall.put(frame, u, y, 'mid', tint, [sx, sy, 1]);
          if (style !== 'tower' && style !== 'works' && y > 3 && chance(`${b.id}${side}${r},${c}ac`) < 0.1) wall.put('ex_ac_window', u - 0.45 * sx, y + 0.86 * sy, 'near');
        } else wall.put('ex_panel', u, y, 'mid', { wall: facadeWall(b.color) }, [pitchU, pitchY * 0.97, 1]);
      }
    }
    // the taken marks go down after every window is judged, so neighbours don't wall each other up
    open.forEach((row, r) => row.forEach((clear, c) => {
      const [u, y] = [u0 + (c + 0.5) * pitchU, first + r * pitchY];
      const half = style === 'sea' ? 1.5 : 1.2;
      if (clear) wall.take([u - (half + 0.1) * sx, u + (half - 0.1) * sx, y + 0.5 * sy, y + 3.15 * sy]);
    }));
    if (style !== 'tower') return;
    for (let c = 0; c <= bays; c++) {
      const u = Math.max(-len / 2 + 0.13, Math.min(len / 2 - 0.13, u0 + c * pitchU));
      wall.up('ex_fin', u, first, top, 0.13, 'mid', look.trim, 1.5);
    }
    for (let r = 1; r < rows; r += 3) wall.along('ex_belt', first + r * pitchY - 0.02, 0.19, 'mid', look.trim);
  });
}

/* ---------------- sets of parts ---------------- */

/** The roof edge: a cap, and rails and straps that make the lit band read as a fitting. Returns the band's foot */
function crown(walls: Wall[], b: BuildingDef, style: Style, look: Look): number {
  const h = b.height;
  const hollow = b.interior && b.interior.dressing !== 'walk_in';
  const tower = style === 'tower';
  const bandH = hollow && !tower ? 0.7 : b.roofDriveable ? 0.55 : 1.1;
  const bandTop = tower ? h - 0.4 : hollow ? h - 0.05 : h - 0.15;
  const foot = b.accentColor ? bandTop - bandH : h - 0.2;
  const flat = b.roofDriveable || (hollow && !tower) || tower;
  for (const w of walls) {
    // a sign that stands up past the roof edge breaks it
    const cap = (model: string, y: number, tint: Tint, reach: number, sy: number, sz: number) => {
      for (const [p, q] of w.gaps(0, -w.len / 2 - reach, w.len / 2 + reach, h - 0.1, h - 0.02, 0.3)) w.put(model, (p + q) / 2, y, 'far', tint, [q - p, sy, sz]);
    };
    if (flat) cap('ex_coping', h - 0.2, { capping: 0x565e60 }, 0.14, 0.95, 1.05);
    else if (style === 'brick') cap('ex_corbel', h - 0.3, look.mixed, 0.25, 1, 1);
    else if (style === 'office') cap('ex_cornice', h - 0.27, look.trim, 0.33, 1, 1);
    else cap('ex_coping', h - 0.14, { capping: style === 'sea' ? 0xe4dfd0 : 0x565e60 }, 0.2, 1.35, 1.4);
    if (!b.accentColor) continue;
    w.along('ex_channel', foot - 0.04, 0.06, 'mid', undefined, 0.17);
    const n = Math.max(2, Math.round(w.len / 3));
    for (let i = 0; i <= n; i++) {
      const u = -w.len / 2 + 0.15 + (i * (w.len - 0.3)) / n;
      if (w.free([u - 0.09, u + 0.09, foot + 0.1, bandTop - 0.1])) w.put('ex_band_clip', u, foot - 0.02, 'near', undefined, [1, (bandH + 0.04) / 1.2, 1]);
    }
    if (style === 'brick' || style === 'office') {
      const m = Math.round(w.len / (style === 'brick' ? 0.75 : 1.5));
      for (let i = 0; i < m; i++) {
        const u = -w.len / 2 + ((i + 0.5) * w.len) / m;
        const dy = foot - (style === 'brick' ? 0.18 : 0.34);
        if (w.free([u - 0.1, u + 0.1, dy, foot])) w.put(style === 'brick' ? 'ex_dentil' : 'ex_modillion', u, dy, 'near', look.trim);
      }
    }
  }
  return foot;
}

/** A rainwater pipe with its head, clips and shoe */
function downpipe(w: Wall, u: number, top: number, tint?: Tint): void {
  if (!w.free([u - 0.17, u + 0.17, top - 0.35, top]) || !w.free([u - 0.17, u + 0.17, 0.06, 0.4])) return;
  const runs = w.up('ex_downpipe', u, 0.3, top - 0.3, 0.12, 'mid', tint, 0.6);
  if (!runs.length) return;
  w.put('ex_hopper', u, top - 0.34, 'mid', tint);
  w.put('ex_shoe', u, 0, 'near', tint);
  for (const [p, q] of runs) for (let y = p + 0.5; y < q; y += 2.1) w.put('ex_pipe_clip', u, y, 'near');
  w.take([u - 0.2, u + 0.2, 0, top]);
}

/** Meter and conduit, vents and the like on a stretch of plain wall between u0 and u1 */
function service(w: Wall, u: number, top: number, key: string, look: Look, windowed: boolean): void {
  const kind = Math.floor(chance(key) * 5);
  const side = chance(`${key}s`) < 0.5 ? -1 : 1;
  if (kind === 0) {
    if (w.fit('ex_meter', u + side * 0.7, 1.15, [0.7, 0.2, 0.8], 'near')) w.up('ex_conduit', u + side * 0.7, 1.77, Math.min(top, 3.2), 0.05, 'near', undefined, 0.3);
    if (w.fit('ex_vent', u - side * 0.6, 2.35, [0.4, 0.05, 0.4], 'near')) w.put('ex_stain', u - side * 0.6, 1.35, 'near', look.stain, [0.4, 1, 1]);
  } else if (kind === 1) {
    w.fit('ex_louvre', u, 2, [1.4, 0.15, 0.95], 'mid');
  } else if (kind === 2) {
    if (w.fit('ex_condenser', u, 2.65, [1.2, 0.4, 0.8], 'mid')) w.put('ex_stain', u + 0.2, 1.3, 'near', look.stain, [0.5, 1.05, 1]);
    w.up('ex_conduit', u - 0.36, 0.9, 2.6, 0.05, 'near', undefined, 0.6);
  } else if (kind === 3) {
    w.fit('ex_cable_box', u + side * 0.5, 0.05, [0.9, 0.05, 1.1], 'near');
    w.fit('ex_lamp_cage', u - side * 0.6, 2.4, [0.5, 0.1, 0.5], 'near');
  } else if (windowed) w.fit('ex_works_window', u, 1.35, [2.7, 0.2, 1.8], 'mid', look.trim);
  else w.fit('ex_fan', u, 1.95, [1.2, 0.1, 1.05], 'mid');
}

/** Walls of offices, flats, works, seafront and corner shops, from the pavement to the foot of the roof band */
function dressBlock(w: Wall, b: BuildingDef, style: Style, look: Look, foot: number, front: boolean, ground: number): void {
  const key = `${b.id}${w.side}`;
  const bays = Math.max(1, Math.round(w.len / BAY));
  const pitch = w.len / bays;
  const tall = foot > ground + 0.5;
  const edge = w.len / 2 - 0.36;
  // corners: quoins on brick, plain piers elsewhere
  for (const s of [-1, 1]) {
    if (style === 'brick') {
      for (let y = 0.85, i = 0; y + 0.4 < foot; y += 0.44, i++) {
        const wide = i % 2 ? 0.5 : 0.76;
        const u = s * (w.len / 2 - wide / 2 + 0.02);
        if (w.free([u - wide / 2, u + wide / 2, y, y + 0.38])) w.put('ex_quoin', u, y, 'mid', look.trim, [wide / 0.5, 1, 1]);
      }
      w.take([s > 0 ? w.len / 2 - 0.82 : -w.len / 2, s > 0 ? w.len / 2 : -w.len / 2 + 0.82, 0.8, foot]);
    }
  }
  if (tall) w.along('ex_belt', ground - 0.1, 0.19, 'mid', look.trim, 0.12);
  // piers stand on the window grid, so they rise between the windows
  if (style !== 'sea' && style !== 'brick') {
    const every = style === 'shop' ? 1 : 2;
    const at = new Set([-edge, edge]);
    if (!front) for (let i = every; i < bays; i += every) if (style !== 'shop' || i % 2 === 0) at.add(-w.len / 2 + i * pitch);
    for (const u of at) {
      const runs = w.up('ex_pier', u, 0, foot - 0.02, 0.3, 'mid', { wall: mixed(b.color, look.trim.trim, 0.25) }, 1.6);
      for (const [p, q] of runs) {
        if (p < 0.1) w.put('ex_pier_foot', u, 0, 'mid');
        if (q > foot - 0.1) w.put('ex_pier_head', u, foot - 0.24, 'mid', look.trim);
        w.take([u - 0.34, u + 0.34, p, q]);
      }
    }
  }
  const pipe = style === 'sea' ? { metal_paint: 0xd8d2c2 } : style === 'brick' ? { metal_paint: 0x3d4a44 } : undefined;
  if (front) {
    // lamps over the shop windows, lighting the fascia
    if (style === 'works' || style === 'brick') for (const u of [-w.len / 3.4, w.len / 3.4]) w.fit('ex_lamp_goose', u, 3.35, [0.5, 0.35, 0.3], 'mid', look.paint);
    else if (style !== 'shop') for (const u of [-1, 1]) w.fit('ex_lamp_cage', u * (w.len / 2 - 0.36), 2.3, [0.3, 0.1, 0.5], 'near');
    if (style === 'sea' || style === 'brick') downpipe(w, w.len / 2 - (style === 'brick' ? 1.02 : 0.4), foot - 0.05, pipe);
    return;
  }
  if (style === 'brick' && foot > 12 && fireEscape(w, foot, ground, pitch)) return;
  downpipe(w, w.len / 2 - (style === 'brick' ? 1.05 : style === 'sea' ? 0.4 : 0.92), foot - 0.05, pipe);
  if (w.len > 18) downpipe(w, -w.len / 2 + (style === 'brick' ? 1.05 : style === 'sea' ? 0.4 : 0.92), foot - 0.05, pipe);
  // one thing or another in most of the ground-floor bays
  const every = style === 'shop' ? 1 : 2;
  const room = Math.min(ground, foot);
  for (let i = 0; i + every <= bays; i += every) {
    const u = -w.len / 2 + (i + every / 2) * pitch;
    if (style !== 'shop' && i % 4 === 2) {
      // a blind window: the rooms behind have their own walls
      if (style === 'works' ? w.fit('ex_works_window', u, 1.35, [2.7, 0.2, 1.8], 'mid', look.trim) : false) continue;
    }
    service(w, u, room, `${key}${i}`, look, style === 'works');
  }
  // a storey too low for the window grid gets high louvres and streaks instead of nothing
  if (tall && foot - ground < STOREY * 0.6) for (let i = 1; i < bays; i += 3) {
    const u = -w.len / 2 + (i + 0.5) * pitch;
    if (foot - ground > 1.3 && w.fit('ex_louvre', u, ground + 0.3, [1.3, 0.1, 0.95], 'mid')) w.put('ex_stain', u, ground - 0.9, 'near', look.stain, [0.8, 1, 1]);
  }
  for (let i = 0; i < bays; i += 2) {
    const u = -w.len / 2 + (i + 0.2 + 0.6 * chance(`${key}st${i}`)) * pitch;
    const tallStain = 0.8 + chance(`${key}sh${i}`) * 1.3;
    if (w.free([u - 0.3, u + 0.3, foot - tallStain, foot - 0.05])) w.put('ex_stain', u, foot - 0.05 - tallStain, 'near', look.stain, [0.6, tallStain, 1]);
  }
}

/** Landings and flights up the back of brick flats, with a drop ladder that stops well above the pavement */
function fireEscape(w: Wall, foot: number, ground: number, pitch: number): boolean {
  if (w.len < 9 || chance(`${w.b.id}${w.side}fe`) < 0.1) return false;
  const rows = Math.round((foot - ground) / STOREY);
  const step = (foot - ground) / rows;
  const u = pitch * (Math.round(w.len / BAY) % 2 ? 0 : 0.5);
  if (w.taken.some(([a, b, c, d]) => a < u + 1.8 && b > u - 1.8 && d > ground && c < foot && b - a > 3.2)) return false;
  for (let r = 0; r < rows; r++) w.put('ex_fire_escape', u, ground + r * step + 0.55, 'mid', undefined, [r % 2 ? -1 : 1, 1, 1].map((v, i) => (i === 1 ? step / 3 : v)) as [number, number, number]);
  w.put('ex_ladder', u + 1.2, ground - 1.1, 'mid', undefined, [1, 1.65, 1], 0.4);
  return true;
}

const HOUSE_EAVE = 0.55;
function dressHouse(walls: Map<DoorSide, Wall>, b: BuildingDef, look: Look, out: Put[]): void {
  const { front, axis, rise } = b.houseRoof!;
  const h = b.height;
  const door = b.interior?.doorSide ?? front;
  const boards = { wall: b.color };
  const number = 100 + Math.floor(chance(b.id) * 80) * 2 + Number(b.id.replace(/\D/g, '')) % 2;
  for (const w of walls.values()) {
    const isFront = w.side === door;
    const holes: [number, number, boolean, boolean][] = [];
    if (isFront) holes.push([-3.7, -1.8, true, false], [1.8, 3.7, false, true]);
    else {
      const n = Math.max(1, Math.floor(w.len / 5.5));
      for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n - 0.5) * w.len; holes.push([m - 0.85, m + 0.85, true, true]); }
    }
    for (const [a, z, left, right] of holes) {
      const u = (a + z) / 2;
      w.put('ex_sill', u, 0.86, 'mid', look.trim, [z - a + 0.36, 1, 1]);
      w.put('ex_hood', u, 2.47, 'mid', look.trim, [z - a + 0.34, 1, 1]);
      if (left) w.put('ex_shutter', a - 0.32, 0.98, 'mid', look.paint);
      if (right) w.put('ex_shutter', z + 0.32, 0.98, 'mid', look.paint);
      if (isFront || chance(`${b.id}${w.side}${a}box`) < 0.3) w.put('ex_window_box', u, 0.62, 'near', undefined, [(z - a - 0.1) / 1.3, 1, 1]);
      w.take([left ? a - 0.55 : a - 0.12, right ? z + 0.55 : z + 0.12, 0.55, 2.75]);
    }
    if (isFront) w.take([-2.05, 2.05, 0, 3.2]);
    for (const s of [-1, 1]) { w.put('ex_batten', s * (w.len / 2 - 0.06), 0, 'mid', { wall: look.trim.trim }, [2, h, 0.6]); w.take([s * (w.len / 2 - 0.06) - 0.08, s * (w.len / 2 - 0.06) + 0.08, 0, h]); }
    w.put('ex_belt', 0, 0.02, 'mid', { trim: 0x8f8a80 }, [w.len, 1.1, 0.3]);
    // lapped boards between the openings
    for (let y = 0.25; y < h - 0.12; y += 0.3) w.along(SIDING, y, Math.min(0.3, h - y), 'near', boards);
    w.proud = 0.03;
    if (isFront) {
      for (const s of [-1, 1]) w.put('ex_porch_bracket', s * 1.76, 2.32, 'mid', look.trim, [1, 0.98, 1]);
      w.fit('ex_lamp_porch', 4.75, 1.85, [0.3, 0.1, 0.4], 'mid');
      w.fit('ex_letterbox', -4.75, 1.05, [0.5, 0.1, 0.45], 'near', look.paint);
      if (w.fit('ex_number_plate', 4.75, 1.4, [0.55, 0.05, 0.3], 'near')) [...String(number)].forEach((d, i) => w.put(`ex_digit_${d}`, 4.75 + (i - 1) * 0.125, 1.455, 'near'));
    } else if (axis === 'x' ? w.side === 'east' || w.side === 'west' : w.side === 'north' || w.side === 'south') {
      if (w.fit('ex_meter', w.len / 2 - 1.1, 1.1, [0.6, 0.1, 0.7], 'near')) w.up('ex_conduit', w.len / 2 - 1.1, 1.72, h - 0.1, 0.05, 'near', undefined, 0.3);
    }
    w.proud = 0;
    const gableEnd = axis === 'x' ? w.side === 'east' || w.side === 'west' : w.side === 'north' || w.side === 'south';
    const half = w.len / 2 + HOUSE_EAVE;
    if (gableEnd) {
      // the gable: boards narrowing to the ridge, a vent, and barge boards down the slopes
      w.take([-0.4, 0.4, h + rise * 0.3, h + rise * 0.3 + 0.66]);
      for (let y = 0.02; y < rise - 0.35; y += 0.3) {
        const reach = half * (1 - (y + 0.3) / rise) - 0.12;
        for (const [p, q] of w.gaps(0, -reach, reach, h + y, h + y + 0.3, 0.2)) w.put(SIDING, (p + q) / 2, h + y, 'mid', boards, [q - p, 1, 1], HOUSE_EAVE);
      }
      w.put('ex_gable_vent', 0, h + rise * 0.3, 'mid', look.trim, [1, 1, 1], HOUSE_EAVE);
      const slope = Math.hypot(half, rise);
      for (const s of [-1, 1]) w.put('ex_fascia', (s * half) / 2, h + rise / 2 - 0.2, 'far', look.trim, [slope + 0.06, 1, 1.4], HOUSE_EAVE, s * -Math.atan2(rise, half));
    } else {
      w.put('ex_fascia', 0, h - 0.22, 'far', look.trim, [w.len + 1.08, 1, 1], HOUSE_EAVE - 0.01);
      w.put('ex_gutter', 0, h - 0.17, 'far', undefined, [w.len + 1.16, 1, 1], HOUSE_EAVE + 0.02);
      // under the eaves, so the fascia doesn't hang off nothing
      w.put('ex_panel', 0, h - 0.2, 'mid', look.trim, [w.len + 1.05, 0.06, HOUSE_EAVE / 0.05]);
      const u = w.len / 2 - 0.32;
      w.up('ex_downpipe', u, 0.3, h - 0.2, 0.1, 'mid', { metal_paint: 0xcfc9ba }, 1);
      w.put('ex_shoe', u, 0, 'near', { metal_paint: 0xcfc9ba });
      for (const y of [0.9, 2.6]) w.put('ex_pipe_clip', u, y, 'near');
    }
  }
  // the roof: courses of shingles on both slopes, a ridge cap, chimney and aerial
  const across = (axis === 'x' ? b.depth : b.width) / 2 + HOUSE_EAVE;
  const long = (axis === 'x' ? b.width : b.depth) + HOUSE_EAVE * 2;
  const slope = Math.hypot(across, rise);
  const ridge = axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const base = new THREE.Vector3(b.x, b.baseY + h, b.z);
  for (const s of [-1, 1]) {
    const down = (axis === 'x' ? new THREE.Vector3(0, -rise, s * across) : new THREE.Vector3(s * across, -rise, 0)).divideScalar(slope);
    const x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), down).normalize();
    const up = new THREE.Vector3().crossVectors(down, x);
    const n = Math.round(slope / 0.62);
    for (let i = 0; i < n; i++) {
      const at = base.clone().add(new THREE.Vector3(0, rise, 0)).addScaledVector(down, (i * slope) / n).addScaledVector(up, 0.012);
      const m = new THREE.Matrix4().makeBasis(x.clone().multiplyScalar(long + 0.04), up, down.clone().multiplyScalar(slope / n / 0.5)).setPosition(at);
      out.push({ model: 'ex_course', trim: { side: axis === 'x' ? (s > 0 ? 'south' : 'north') : s > 0 ? 'east' : 'west', roof: true }, tint: { roof: i % 3 === 1 ? shade(b.houseRoof!.color, 0.9) : b.houseRoof!.color }, matrix: m, layer: 'mid' });
    }
  }
  const yaw = axis === 'x' ? 0 : Math.PI / 2;
  const place = (model: string, t: number, off: number, y: number, layer: Layer, scale: [number, number, number], tint?: Tint) => {
    const side = axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const p = base.clone().addScaledVector(ridge, t).addScaledVector(side, off).add(new THREE.Vector3(0, y, 0));
    out.push({ model, tint, layer, matrix: new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(...scale)) });
  };
  place('ex_ridge', 0, 0, rise + 0.03, 'far', [long + 0.1, 1, 1], { roof: shade(b.houseRoof!.color, 0.8) });
  const end = chance(`${b.id}chimney`) < 0.5 ? -1 : 1;
  place('ex_chimney', end * long * 0.27, across * 0.16, rise * 0.84 - 0.55, 'far', [1, 0.92, 1], { brick: pick([0x9a5a44, 0x8a6250, 0xa27a5e], `${b.id}brick`) });
  if (chance(`${b.id}tv`) < 0.7) place('ex_aerial', -end * long * 0.22, 0, rise - 0.05, 'mid', [0.7, 0.62, 0.7]);
  if (chance(`${b.id}stack`) < 0.8) place('ex_stack', -end * long * 0.05, -across * 0.45, rise * 0.55 - 0.1, 'mid', [0.8, 0.7, 0.8]);
}

/** The hideouts: working units, each compound with its own trade */
function dressUnit(w: Wall, b: BuildingDef, look: Look, foot: number, front: boolean): void {
  const i = b.interior!;
  const kind = HIDEOUT_AREAS.find((a) => b.id.startsWith(a.id))?.id ?? 'bay';
  const unit = Number(b.id.match(/\d+$/)?.[0] ?? 1);
  const key = `${b.id}${w.side}`;
  const boards = kind === 'marsh_boathouse' || kind === 'cay_sheds';
  const half = i.doorWidth / 2;
  const edge = w.len / 2 - 0.3;
  // a coat of pale paint: these fronts mostly face away from the sun, and their own colour sinks to black there
  const color = mixed(b.color, 0xfff6e2, kind === 'salvage_shed' || boards ? 0.3 : 0.55);
  const coat = (u0: number, u1: number, y0: number, y1: number) => w.put('ex_panel', (u0 + u1) / 2, y0, 'mid', { wall: color }, [u1 - u0, y1 - y0, 0.4]);
  if (front) {
    coat(-w.len / 2, -half, 0, foot);
    coat(half, w.len / 2, 0, foot);
    coat(-half, half, i.doorHeight + 0.02, foot);
  } else coat(-w.len / 2, w.len / 2, 0, foot);
  if (front) {
    for (const s of [-1, 1]) {
      w.put('ex_jamb', s * (half + 0.13), 0, 'mid', undefined, [1, i.doorHeight + 0.03, 1]);
      w.put('ex_jamb_guard', s * (half + 0.13), 0, 'mid');
      w.put('ex_tube_cap', s * (half + 0.24), i.doorHeight - 0.02, 'near', undefined, [1, 1, 0.8]);
    }
    w.take([-half - 0.4, half + 0.4, 0, i.doorHeight + 0.4], [half + 0.3, half + 0.9, 0.9, 1.8]);
  }
  const post = (u: number) => {
    if (kind === 'rocky_bunkers') {
      if (w.fit('ex_buttress', u, 0, [0.8, 0, foot - 0.1], 'mid', undefined, [1, (foot - 0.1) / 4.75, 1])) return;
    }
    const runs = w.up('ex_pier', u, 0, foot - 0.02, 0.3, 'mid', { wall: boards ? 0x8a7258 : mixed(color, 0xfff6e2, 0.3) }, 1.2);
    for (const [p, q] of runs) {
      if (p < 0.1) w.put('ex_pier_foot', u, 0, 'mid');
      if (q > foot - 0.1) w.put('ex_pier_head', u, foot - 0.24, 'mid', look.trim);
      w.take([u - 0.34, u + 0.34, p, q]);
    }
  };
  for (const s of [-1, 1]) post(s * edge);
  if (!front && w.len > 12) post(0);
  // what the walls are made of
  if (boards || kind === 'salvage_shed') {
    const [step, model] = boards ? [0.55, 'ex_batten'] : [0.62, 'ex_rib'];
    const n = Math.floor((w.len - 1.3) / step);
    for (let c = 0; c <= n; c++) w.up(model, (c - n / 2) * step, 0.02, foot - 0.02, boards ? 0.06 : 0.14, 'mid', { wall: shade(color, boards ? 0.7 : 0.85) }, 0.35);
  } else if (kind === 'lighthouse_station' || kind === 'motel_annex') {
    const to = kind === 'motel_annex' ? 0.9 : foot - 0.2;
    for (let y = 0.05; y < to; y += 0.3) w.along(SIDING, y, 0.29, 'near', kind === 'motel_annex' ? { wall: look.paint.paint } : { wall: color });
    if (kind === 'motel_annex') w.along('ex_sill', 0.97, 0.13, 'mid', look.trim);
  } else {
    // blockwork: two flush courses standing just proud
    for (const y of [1.05, i.doorHeight + 0.42]) if (y < foot - 0.3) w.along('ex_belt', y, 0.19, 'mid', look.trim);
    w.along('ex_panel', 0.02, 0.98, 'mid', { wall: kind === 'bay' ? shade(look.paint.paint, 0.95) : shade(color, 0.6) });
  }
  w.proud = boards || kind === 'salvage_shed' ? 0.045 : 0.03;
  // the plain stretch either side of the shutter
  const gap = w.len / 2 - half - 1;
  const right = half + 0.95 + (w.len / 2 - 0.65 - half - 0.95) / 2;
  const left = -(half + 0.4 + (w.len / 2 - 0.65 - half - 0.4) / 2);
  if (front) {
    if (kind === 'motel_annex') {
      w.fit('ex_motel_window', left, 0, [2, -0.2, 2.45], 'mid', { ...look.trim, curtain: pick([0xc98a5a, 0x9c5148, 0x5f8a86], key) }, [0.95, 1, 1]);
      if (w.fit('ex_number_plate', right, 1.75, [0.6, 0.05, 0.35], 'near')) [1, 0, unit].forEach((d, n) => w.put(`ex_digit_${d}`, right + (n - 1) * 0.125, 1.805, 'near'));
      w.fit('ex_lamp_cage', right, 2.35, [0.5, 0.1, 0.5], 'mid');
      w.fit('ex_letterbox', right, 1.0, [0.5, 0.05, 0.45], 'near', look.paint);
    } else if (boards || kind === 'lighthouse_station') {
      w.fit(unit % 2 ? 'ex_lifering' : 'ex_rope', left, 1.6, [0.9, 0.1, 0.85], 'mid');
      if (unit % 2 && kind !== 'lighthouse_station') w.fit('ex_oars', right, 0.75, [1.9, 0.1, 2.3], 'mid', look.paint, [0.85, 1, 1]);
      else w.fit('ex_meter', right, 1.3, [0.6, 0.1, 0.75], 'near');
      w.fit('ex_lamp_goose', left, 3.3, [0.5, 0.4, 0.3], 'mid', look.paint);
    } else if (kind === 'rocky_bunkers') {
      w.fit('ex_louvre', left, 2.3, [1.35, 0.1, 0.9], 'mid');
      w.fit('ex_cable_box', right, 0.05, [0.9, 0.05, 1.1], 'near');
      w.fit('ex_lamp_cage', right, 2.3, [0.4, 0.1, 0.5], 'mid');
    } else {
      const works = gap > 2.6 || kind === 'rooftop_loft';
      const wide = Math.min(1.35, (gap - 0.35) / 2.5);
      if (works && w.fit('ex_works_window', left, 1.35, [2.5 * wide + 0.05, 0.15, 2], 'mid', look.trim, [wide, 1.15, 1])) w.fit('ex_lamp_goose', left, 3.55, [0.5, 0.35, 0.3], 'mid', look.paint);
      else w.fit('ex_fan', left, 2.3, [1.1, 0.1, 1.05], 'mid');
      if (w.fit('ex_cable_box', right + (gap > 3 ? 0.5 : 0), 0.05, [0.9, 0.05, 1.1], 'near')) w.up('ex_conduit', right + (gap > 3 ? 0.5 : 0), 1.03, foot, 0.05, 'near', undefined, 0.4);
      w.fit('ex_lamp_cage', right + (gap > 3 ? 0.5 : 0) + 0.45, 2.4, [0.4, 0.1, 0.5], 'near');
    }
    if (kind === 'bay') for (const s of [-1, 1]) w.fit('ex_louvre', s * (half + gap / 2 + 0.7), i.doorHeight + 0.45, [1.3, 0.1, 0.95], 'mid');
  } else {
    downpipe(w, w.len / 2 - 0.85, foot - 0.05);
    for (const [n, u] of [-w.len / 4, w.len / 4].entries()) service(w, u, foot, `${key}${n}`, { ...look, stain: { stain: shade(color, 0.88) } }, !boards && kind !== 'motel_annex');
  }
  for (let c = 0; c < 4; c++) {
    const u = (chance(`${key}st${c}`) - 0.5) * (w.len - 2);
    const tall = 0.7 + chance(`${key}sh${c}`) * 1.2;
    if (!boards && w.free([u - 0.3, u + 0.3, foot - tall, foot - 0.05])) w.put('ex_stain', u, foot - 0.05 - tall, 'near', { stain: shade(color, 0.88) }, [0.55, tall, 4]);
  }
}

/* ---------------- landmarks: buildings with a front of their own ---------------- */

type Landmark = 'police' | 'city_hall' | 'laundromat' | 'fence' | 'bank' | 'hangar' | 'tower_top';
function landmarkOf(b: BuildingDef): Landmark | undefined {
  const i = b.interior;
  if (i?.detailedBank) return 'bank';
  if (i?.role === 'hangar') return 'hangar';
  switch (i?.dressing) {
    case 'police_station': return 'police';
    case 'city_hall': case 'laundromat': case 'fence': return i.dressing;
    case 'tower_top': case 'credit_tower_top': return 'tower_top';
    default: return undefined;
  }
}

/** Points a pane of glass at one window of the lit window grid, so it is dark, warm or curtained like any other window */
export function pickWindow(geometry: THREE.BufferGeometry, key: string): void {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const [col, row] = [Math.floor(chance(`${key}col`) * 8), Math.floor(chance(`${key}row`) * 8)];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (col * 32 + 5.5 + uv.getX(i) * 19) / 256, 1 - (row * 32 + 6.5 + (1 - uv.getY(i)) * 17) / 256);
}

/** A row of framed windows on a blank wall, each lit or dark like the rest of the city's */
function windowRow(w: Wall, y: number, places: readonly number[], look: Look, panes: THREE.BufferGeometry[]): void {
  for (const u of places) {
    if (!w.fit('ex_win_office', u, y, [2.6, -0.55, 3.2], 'mid', look.trim)) continue;
    const pane = new THREE.PlaneGeometry(2, 2.1);
    pickWindow(pane, `${w.b.id}${w.side}${y}${u}`);
    const [x, z] = w.world(u - 0.094, 0.012);
    panes.push(pane.rotateY(w.yaw).translate(x, w.b.baseY + y + 1.86, z));
  }
}

const stains = (w: Wall, look: Look, top: number, n: number, key: string): void => {
  for (let c = 0; c < n; c++) {
    const u = ((c + 0.2 + 0.6 * chance(`${key}st${c}`)) / n - 0.5) * w.len;
    const tall = 0.8 + chance(`${key}sh${c}`) * 1.3;
    if (w.free([u - 0.3, u + 0.3, top - tall, top])) w.put('ex_stain', u, top - tall, 'near', look.stain, [0.6, tall, 1]);
  }
};
/** Capping over a roof edge that is already there, `reach` out from the wall */
const capping = (walls: readonly Wall[], y: number, reach: number, color: number): void => {
  for (const w of walls) w.put('ex_coping', 0, y, 'far', { capping: color }, [w.len + reach * 2, 1, reach / 0.13]);
};
/** A plain pier with its foot and head, wherever the wall is clear */
function pier(w: Wall, u: number, y0: number, y1: number, tint: Tint, head: Tint): void {
  for (const [p, q] of w.up('ex_pier', u, y0, y1, 0.3, 'mid', tint, 1.4)) {
    if (p < 0.1) w.put('ex_pier_foot', u, 0, 'mid');
    if (q > y1 - 0.1) w.put('ex_pier_head', u, y1 - 0.22, 'mid', head);
    w.take([u - 0.34, u + 0.34, p, q]);
  }
}

function dressLandmark(kind: Landmark, b: BuildingDef, walls: Map<DoorSide, Wall>, look: Look, out: Put[], panes: THREE.BufferGeometry[]): void {
  const all = [...walls.values()];
  const i = b.interior!;
  for (const side of [i.doorSide, i.secondaryDoorSide, ...(i.additionalDoorSides ?? [])]) if (side && kind !== 'tower_top') {
    const [nx, nz] = NORMAL[side];
    const u = (i.doorOffsets?.[side] ?? 0) * (nz - nx);
    const half = (i.doorSizes?.[side]?.width ?? i.doorWidth) / 2;
    walls.get(side)!.take([u - half, u + half, 0, (i.doorSizes?.[side]?.height ?? i.doorHeight) + 0.3]);
  }
  const door = i.doorSide;
  const on = (model: string, x: number, y: number, z: number, layer: Layer = 'far', tint?: Tint, yaw = 0, scale?: [number, number, number]) =>
    out.push({ model, tint, layer, matrix: at(b.x + x, b.baseY + y, b.z + z, yaw, scale) });

  if (kind === 'police') {
    const pale = { trim: 0xc3cad2 };
    capping(all, 15.05, 0.42, 0x3a4854);
    for (const w of all) {
      const ns = w.side === 'north' || w.side === 'south';
      const cols = ns ? [-9.5, -3.2, 3.2, 9.5] : [-8.5, -3, 3, 8.5];
      const wide = ns ? 3.4 : 3.2;
      for (const u of cols) for (const y of [7.2, 12.1]) {
        w.put('ex_sill', u, y - 1.27, 'mid', pale, [wide + 0.3, 1, 1.15]);
        w.put('ex_hood', u, y + 1.13, 'mid', pale, [wide + 0.3, 1, 1.1]);
        if (chance(`${w.side}${u}${y}ac`) < 0.2) w.put('ex_ac_window', u - wide / 4, y - 1.12, 'near');
      }
      if (w.side === 'east') {
        for (const u of [-8.2, 8.2]) { w.put('ex_grille', u, 2.2, 'mid'); w.put('ex_sill', u, 0.98, 'mid', pale, [3.7, 1, 1]); }
        w.fit('ex_star_badge', 0, 7.3, [1.9, 0.95, 0.95], 'mid', { paint: 0x1d3a66 });
        w.put('ex_lamp_cage', -5.6, 2.3, 'near');
        w.put('ex_lamp_cage', 5.6, 2.3, 'near');
      }
      const tint = { wall: mixed(b.color, 0xd5dbe0, 0.45) };
      const edge = w.len / 2 - 0.34;
      for (const u of ns ? [-edge, -6.35, 0, 6.35, edge] : [-edge, -5.75, 0, 5.75, edge]) pier(w, u, 0.75, 14.35, tint, pale);
      for (const u of [-edge, edge]) w.put('ex_pier_foot', u, 0, 'mid', undefined, [1, 1.5, 1.95]);
      if (w.side === 'south' || w.side === 'west') {
        // the cells run along these two sides: small barred lights, too high to see in
        for (const u of cols) w.fit('ex_cell_window', u, 2.7, [2.1, 0.1, 1], 'mid');
        downpipe(w, edge - 0.62, 14.3);
        w.fit('ex_cable_box', cols[0] + 1.6, 0.05, [0.9, 0.05, 1.1], 'near');
        w.fit('ex_meter', cols[2] - 1.5, 1.15, [0.7, 0.2, 0.8], 'near');
      } else if (w.side === 'north') {
        for (const u of [-9.5, 9.5]) w.fit('ex_louvre', u, 2.3, [1.4, 0.15, 0.95], 'mid');
        for (const u of [-3, 3]) w.fit('ex_lamp_cage', u, 2.4, [0.5, 0.1, 0.5], 'near');
      }
      stains(w, look, 4.6, 4, `${b.id}${w.side}`);
      stains(w, look, 9.4, 4, `${b.id}${w.side}b`);
    }
    // the landing circle in the middle of the roof stays clear
    on('ex_chiller', -11.6, 15, -4.6);
    on('ex_stack', -12, 15, -1.6);
    on('ex_turbine', -12, 15, 9.8);
    on('ex_stack', 12.2, 15, -9.9);
    return;
  }

  if (kind === 'city_hall') {
    const stone = { trim: 0xe6dfcd };
    for (const w of all) {
      const ns = w.side === 'north' || w.side === 'south';
      const cols = ns ? [-11.5, -5.8, 5.8, 11.5] : w.side === 'west' ? [-6.5, 0, 6.5] : [-6.5, 0];
      const north = w.side === 'north';
      for (const u of cols) w.put('ex_civic_surround', u, 3.2, 'mid', stone);
      const edge = w.len / 2 - 0.5;
      for (const u of north ? [-edge, edge] : ns ? [-edge, -8.65, -2.9, 2.9, 8.65, edge] : [-edge, -3.25, 3.25, edge]) {
        if (!w.free([u - 0.45, u + 0.45, 0.8, 7.6])) continue;
        w.put('ex_pilaster', u, 0.65, 'mid', stone, [1, 7.1, 1]);
        w.put('ex_pilaster_foot', u, 0.6, 'mid', stone);
        w.put('ex_pilaster_cap', u, 7.72, 'mid', stone);
        w.take([u - 0.5, u + 0.5, 0.6, 8.2]);
      }
      // blocks under the frieze, and a balustrade over the cornice; the portico has its own
      const n = Math.round(w.len / 1.25);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * w.len;
        if (!north || Math.abs(u) > 11.2) w.put('ex_modillion', u, 8.24, 'near', stone, [1.3, 1, 1.35]);
      }
      const m = Math.round(w.len / 1.5);
      for (let i = 0; i < m; i++) {
        const u = ((i + 0.5) / m - 0.5) * w.len;
        w.put('ex_balustrade', u, 9.18, 'mid', stone, [w.len / m / 1.5, 1, 1], 0.12);
      }
      if (!north) {
        w.along('ex_belt', 6.55, 0.19, 'mid', stone);
        if (w.side === 'south') {
          w.fit('ex_meter', 1.6, 1.15, [0.7, 0.2, 0.8], 'near');
          w.fit('ex_louvre', -0.6, 1.2, [1.4, 0.15, 0.95], 'mid');
        }
      } else for (const u of [-13.9, 13.9]) w.fit('ex_lamp_cage', u, 2.5, [0.4, 0.1, 0.5], 'near');
      stains(w, look, 6.4, 5, `${b.id}${w.side}`);
    }
    on('ex_cupola', 0, 9, 1.5, 'far', { ...stone, wall: b.color, paint: 0x5c8c7c });
    on('ex_hvac', -10.5, 9, 6.5);
    on('ex_stack', 10.8, 9, 6.8);
    on('ex_stack', 9.6, 9, 7.6);
    return;
  }

  if (kind === 'laundromat') {
    const teal = 0x2f7d80;
    capping(all, 7.86, 0.24, 0x3d5c60);
    for (const w of all) {
      const edge = w.len / 2 - 0.34;
      const front = w.side === door;
      for (const u of front ? [-edge, edge] : [-edge, 0, edge]) pier(w, u, 0, 7.5, { wall: mixed(b.color, 0xffffff, 0.35) }, look.trim);
      if (front) continue;
      // a tiled foot, then the machines' vents, each with its streak of lint
      for (const [p, q] of w.gaps(0, -w.len / 2 + 0.6, w.len / 2 - 0.6, 0.05, 1.1, 0.6)) w.put('ex_panel', (p + q) / 2, 0.05, 'mid', { wall: teal }, [q - p, 1, 0.6]);
      w.along('ex_belt', 1.05, 0.19, 'mid', look.trim);
      w.along('ex_belt', 3.75, 0.19, 'mid', look.trim);
      const dryers = w.side === 'south';
      if (dryers) for (let i = 0; i < 8; i++) {
        const u = 1.3 + i * 0.85;
        if (w.fit('ex_vent', u, 2.35, [0.4, 0.05, 0.4], 'mid', undefined, [1.3, 1.3, 1.3])) w.put('ex_stain', u, 1.45, 'near', look.stain, [0.35, 0.9, 1]);
      }
      for (const u of dryers ? [-6.6, -2.8] : [-w.len / 4, w.len / 4]) {
        if (w.fit('ex_works_window', u, 1.75, [2.7, 0.2, 1.8], 'mid', look.trim)) continue;
        w.fit('ex_louvre', u, 2, [1.4, 0.15, 0.95], 'mid');
      }
      if (!dryers) {
        w.fit('ex_condenser', w.len / 8 - 0.4, 5.1, [1.2, 0.4, 0.8], 'mid');
        w.fit('ex_fan', -w.len / 3.2, 4.9, [1.2, 0.1, 1.05], 'mid');
        w.fit('ex_louvre', w.len / 3.2, 5, [1.4, 0.15, 0.95], 'mid');
      }
      downpipe(w, edge - 0.62, 7.45);
      stains(w, look, 7.4, 6, `${b.id}${w.side}`);
    }
    return;
  }

  if (kind === 'fence') {
    const stone = { trim: 0xcdbf9f };
    capping(all, 11.92, 0.28, 0x51483e);
    for (const w of all) {
      const front = w.side === door;
      for (const s of [-1, 1]) for (let y = 0.85, i = 0; y < 11; y += 0.44, i++) {
        const wide = i % 2 ? 0.5 : 0.76;
        const u = s * (w.len / 2 - wide / 2 + 0.02);
        if (w.free([u - wide / 2, u + wide / 2, y, y + 0.38])) w.put('ex_quoin', u, y, 'mid', stone, [wide / 0.5, 1, 1]);
      }
      w.take([w.len / 2 - 0.82, w.len / 2, 0.8, 11.4], [-w.len / 2, -w.len / 2 + 0.82, 0.8, 11.4]);
      const n = Math.round(w.len / 0.75);
      for (let i = 0; i < n; i++) w.put('ex_dentil', ((i + 0.5) / n - 0.5) * w.len, 11.36, 'near', stone);
      for (const y of [6.7, 9.6]) for (const u of [-5.6, 0, 5.6]) {
        w.put('ex_quoin', u, y + 0.92, 'mid', stone, [0.5, 0.85, 1.6]);
        const what = chance(`${w.side}${y}${u}`);
        if (what < 0.22) w.put('ex_ac_window', u - 0.38, y - 0.92, 'mid');
        else if (what < 0.36) w.put('ex_window_box', u, y - 1.12, 'mid', undefined, undefined, 0.06);
      }
      if (front) { downpipe(w, w.len / 2 - 1.05, 11.35, { metal_paint: 0x3d4a44 }); continue; }
      downpipe(w, w.len / 2 - 1.05, 11.35, { metal_paint: 0x3d4a44 });
      w.along('ex_belt', 3.3, 0.19, 'mid', stone);
      for (const u of [-5.6, 0, 5.6]) if (w.side === 'east' ? u !== 0 : u !== 5.6) w.fit('ex_works_window', u, 1.3, [2.7, 0.2, 1.8], 'mid', look.trim);
      service(w, w.side === 'east' ? 0 : 5.6, 3.2, `${b.id}${w.side}`, look, false);
      stains(w, look, 4.7, 5, `${b.id}${w.side}`);
      stains(w, look, 11.3, 5, `${b.id}${w.side}b`);
    }
    // a repair man's roof: somewhere to try the aerials
    for (const [x, z, yaw] of [[-6, -6.4, 0.3], [-3.4, -7, 1.2], [6.6, -6.2, 2.2]] as const) on('ex_aerial', x, 12, z, 'far', undefined, yaw);
    on('ex_dish', -5.6, 12, 5.8, 'far', undefined, -0.7);
    on('ex_water_tank', 5.8, 12, 5.6);
    on('ex_stack', 1.6, 12, 7.4);
    return;
  }

  if (kind === 'bank') {
    const stone = { trim: 0xe4ddcc };
    for (const w of all) {
      for (const [p, q] of w.gaps(0, -w.len / 2 - 0.33, w.len / 2 + 0.33, 13.75, 13.98, 0.4)) w.put('ex_cornice', (p + q) / 2, 13.73, 'far', stone, [q - p, 1, 1]);
      const n = Math.round(w.len / 1.5);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) / n - 0.5) * w.len;
        if (w.free([u - 0.1, u + 0.1, 13.4, 13.7])) w.put('ex_modillion', u, 13.42, 'near', stone);
      }
      const edge = w.len / 2 - 0.56;
      const long = w.len > 20;
      // the pilasters clear the doorways, with a window in each gap
      const places = long ? [-9.35, -5.25, 0, 5.25, 9.35] : [-5.8, 0, 5.8];
      for (const u of long ? [-edge, -7.3, -3.2, 3.2, 7.3, edge] : [-edge, -3.2, 3.2, edge]) {
        for (const [p, q] of w.up('ex_pilaster', u, 0.4, 13, 0.47, 'mid', stone, 1.8)) {
          w.put('ex_pilaster_cap', u, q - 0.1, 'mid', stone);
          w.put('ex_pilaster_foot', u, p - (p < 0.5 ? 0.4 : 0), 'mid', stone, [1, p < 0.5 ? 1.9 : 1, 1]);
          w.take([u - 0.5, u + 0.5, p - 0.4, q + 0.35]);
        }
      }
      w.along('ex_panel', 0.02, 0.8, 'mid', { wall: 0x4b4a4c });
      for (const y of [9.6, 5.3]) windowRow(w, y, places, look, panes);
      w.along('ex_belt', 5.1, 0.19, 'mid', stone);
      w.along('ex_belt', 9.5, 0.19, 'mid', stone);
      const open = [door, i.secondaryDoorSide, ...(i.additionalDoorSides ?? [])].includes(w.side);
      if (open) for (const u of [-4, 4]) w.fit('ex_lamp_cage', u, 2.3, [0.3, 0.1, 0.5], 'near');
      for (const [i, u] of places.entries()) {
        if (i % 2) w.fit('ex_louvre', u, 2.2, [1.4, 0.15, 0.95], 'mid');
        else w.fit('ex_works_window', u, 1.6, [2.7, 0.2, 1.8], 'mid', stone);
      }
      stains(w, look, 13.3, 6, `${b.id}${w.side}`);
    }
    return;
  }

  if (kind === 'hangar') {
    const tin = { wall: mixed(b.color, 0xffffff, 0.18) };
    const accent = { paint: b.accentColor ?? 0xd9822b };
    const foot = b.height - 0.75;
    for (const w of all) {
      const front = w.side === door;
      const ends = w.side === 'north' || w.side === 'south';
      w.along('ex_channel', foot - 0.04, 0.06, 'mid', undefined, 0.17);
      const clips = Math.round(w.len / 3);
      for (let i = 0; i <= clips; i++) w.put('ex_band_clip', -w.len / 2 + 0.15 + (i * (w.len - 0.3)) / clips, foot - 0.02, 'near', undefined, [1, 0.62, 1]);
      if (!front) {
        w.along('ex_panel', 0.02, 0.8, 'mid', { wall: 0x7d7f7a });
        // the frame shows through the cladding every few metres
        const bays = Math.round(w.len / 5);
        for (let i = 0; i <= bays; i++) pier(w, Math.max(-w.len / 2 + 0.34, Math.min(w.len / 2 - 0.34, (i / bays - 0.5) * w.len)), 0, foot - 0.05, { wall: 0x68737a }, { trim: 0x7a858a });
        for (let i = 0; i < bays; i++) {
          const u = ((i + 0.5) / bays - 0.5) * w.len;
          if (w.side === 'north' || w.side === 'west' ? i % 2 === 0 : i % 2) w.fit('ex_works_window', u, 4.7, [2.7, 0.2, 1.8], 'mid', look.trim);
          else w.fit(i % 3 ? 'ex_louvre' : 'ex_fan', u, 5, [1.4, 0.15, 1.05], 'mid');
          if (i % 2) service(w, u, 4.2, `${b.id}${w.side}${i}`, look, false);
          else if (i === 0) w.fit('ex_cable_box', u, 0.85, [0.9, 0.05, 1.1], 'near');
        }
        const ribs = Math.floor((w.len - 1.2) / 0.7);
        for (let i = 0; i <= ribs; i++) w.up('ex_rib', (i - ribs / 2) * 0.7, 0.84, foot - 0.05, 0.15, 'mid', tin, 0.4);
        if (!ends) for (const u of [-w.len / 2 + 1.1, w.len / 2 - 1.1]) downpipe(w, u, foot - 0.05);
      } else for (const s of [-1, 1]) {
        w.fit('ex_lamp_goose', s * (w.len / 2 - 1.9), 6.9, [0.5, 0.35, 0.3], 'mid', accent);
        pier(w, s * (w.len / 2 - 0.34), 0, foot - 0.05, { wall: 0x68737a }, { trim: 0x7a858a });
        w.fit('ex_cable_box', s * (w.len / 2 - 1.6), 0.05, [0.9, 0.05, 1.1], 'near');
        w.up('ex_conduit', s * (w.len / 2 - 1.6), 1.05, 6.4, 0.05, 'near', undefined, 0.6);
      }
      if (!ends) w.put('ex_gutter', 0, b.height - 0.2, 'far', undefined, [w.len + 0.6, 1, 1], 0.3);
      else {
        // a big louvre in the arch, over the building's own colour
        w.put('ex_gable_vent', 0, b.height + 0.9, 'mid', { trim: 0x7a858a }, [3.4, 2.9, 1], 0.3);
        for (const u of [-5, 5]) w.put('ex_louvre', u, b.height + 0.8, 'mid', undefined, undefined, 0.3);
        w.put('ex_belt', 0, b.height + 0.3, 'mid', { trim: 0x7a858a }, [w.len - 0.8, 1, 1], 0.3);
      }
    }
    // turning vents along the ridge of the arched roof
    for (const z of [-8, 0, 8]) on('ex_turbine', 0, b.height + (b.width / 2 + 0.3) * 0.42 - 0.1, z, 'far', undefined, 0, [1.5, 1.5, 1.5]);
    return;
  }

  // a tower's glass top floor
  const spec = towerOf(b.id);
  for (const w of all) {
    const band = CROWN_H - 0.85;
    w.put('ex_coping', 0, CROWN_H - 0.55, 'far', { capping: 0x565e60 }, [w.len + 0.28, 1.1, 1.05]);
    w.put('ex_channel', 0, band - 0.06, 'mid', undefined, [w.len + 0.34, 1, 1]);
    const n = Math.round(w.len / 3);
    for (let i = 0; i <= n; i++) w.put('ex_band_clip', -w.len / 2 + 0.15 + (i * (w.len - 0.3)) / n, band - 0.02, 'near', undefined, [1, 0.29, 0.95]);
    w.put('ex_belt', 0, TOP_H - 0.06, 'mid', look.trim, [w.len + 0.26, 1.2, 1.3]);
    // fins up the corners, and brackets under the eave between the panes
    for (const s of [-1, 1]) w.put('ex_fin', s * (w.len / 2 - 0.14), 0.06, 'mid', look.trim, [1, TOP_H - 0.1, 0.7]);
    const m = Math.round((w.len - 0.9) / 2.1);
    for (let i = 1; i < m; i++) w.put('ex_modillion', -w.len / 2 + 0.45 + ((w.len - 0.9) * i) / m, TOP_H - 0.34, 'near', look.trim, [0.8, 1, 0.8]);
  }
  // plant on the roof of the elevator house, out of reach
  const body = spec && towerFrame(spec, { x: b.x, z: b.z, width: b.width + TERRACE * 2, depth: b.depth + TERRACE * 2 });
  const shaft = (body ? body.cabZ - CAB_D / 2 : CAB.z - CAB.depth / 2) + 1.2;
  const put = (model: string, lx: number, lz: number, y: number, scale: [number, number, number], tint?: Tint) => {
    const [x, z] = body ? body.turned(lx, lz) : [lx, lz];
    on(model, x, CROWN_H + y, z, 'far', tint, body?.yaw ?? 0, scale);
  };
  for (const s of [-1, 1]) put('ex_cap', 0, shaft + s * 1.5, 3.18, [3.8, 0.9, 0.3], { concrete: 0xb0aa9c });
  for (const s of [-1, 1]) put('ex_cap', s * 1.75, shaft, 3.18, [0.3, 0.9, 3], { concrete: 0xb0aa9c });
  put('ex_chiller', -0.75, shaft + 0.2, 3.2, [0.9, 0.9, 0.9]);
  put('ex_stack', 0.5, shaft - 0.9, 3.2, [1, 1, 1]);
}

/* ---------------- roofs ---------------- */

/** Machinery on roofs nobody walks, drives or lands on */
function dressRoof(b: BuildingDef, style: Style, look: Look, boxes: readonly THREE.Box3[], out: Put[]): void {
  const y = b.baseY + b.height;
  const taken: [number, number, number, number][] = [];
  const [hw, hd] = [b.width / 2, b.depth / 2];
  for (const box of boxes) {
    if (box.max.y < y + 0.2 || box.min.y > y + 6 || box.max.x < b.x - hw || box.min.x > b.x + hw || box.max.z < b.z - hd || box.min.z > b.z + hd) continue;
    if (box.min.y < y - 3 && box.max.y < y + 0.6) continue;
    taken.push([box.min.x - b.x - 0.4, box.max.x - b.x + 0.4, box.min.z - b.z - 0.4, box.max.z - b.z + 0.4]);
  }
  const add = (model: string, w: number, d: number, tint?: Tint, turn = false): void => {
    const [rw, rd] = turn ? [d, w] : [w, d];
    const [ax, az] = [hw - rw / 2 - 0.7, hd - rd / 2 - 0.7];
    if (ax < 0 || az < 0) return;
    for (let i = 0; i < 14; i++) {
      const [x, z] = [(chance(`${b.id}${model}${turn}x${i}`) * 2 - 1) * ax, (chance(`${b.id}${model}${turn}z${i}`) * 2 - 1) * az];
      const r: [number, number, number, number] = [x - rw / 2, x + rw / 2, z - rd / 2, z + rd / 2];
      if (taken.some(([a, c, e, f]) => a < r[1] && c > r[0] && e < r[3] && f > r[2])) continue;
      taken.push([r[0] - 0.4, r[1] + 0.4, r[2] - 0.4, r[3] + 0.4]);
      out.push({ model, tint, layer: 'far', matrix: new THREE.Matrix4().makeRotationY(turn ? Math.PI / 2 : 0).setPosition(b.x + x, y, b.z + z) });
      return;
    }
  };
  const area = b.width * b.depth;
  const small = area < 130;
  if (!small && (style === 'brick' || style === 'office') && b.height > 9) {
    add('ex_stair_hut', 3, 4, look.mixed);
    if (style === 'brick' || b.height > 18) add('ex_water_tank', 3.2, 3.2);
  }
  if (!small && style === 'works') { add('ex_skylight', 2.8, 1.9); add('ex_skylight', 2.8, 1.9, undefined, true); }
  if (area > 190) add('ex_hvac', 2.8, 2);
  add('ex_chiller', 1.4, 1.4);
  add(style === 'works' || style === 'unit' ? 'ex_turbine' : 'ex_stack', 0.7, 0.7);
  add('ex_stack', 0.7, 0.7, undefined, true);
  if (style === 'office' && chance(`${b.id}dish`) < 0.6) add('ex_dish', 2.6, 2.4);
  if (chance(`${b.id}aerial`) < 0.65) add('ex_aerial', 1.8, 1.4);
}

/* ---------------- gantries, bridges and decks ---------------- */

const at = (x: number, y: number, z: number, yaw = 0, scale: [number, number, number] = [1, 1, 1], roll = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ')), new THREE.Vector3(...scale));
const HALF_TURN = Math.PI / 2;

/** A run of box truss between two points on one axis: `roll` stands it up. `thick` scales its section */
function truss(out: Put[], frame: THREE.Matrix4, from: number, to: number, upright: boolean, across: number, height: number, thick: [number, number] = [1, 1], tint?: Tint): void {
  const n = Math.max(1, Math.round((to - from) / 1.1));
  const step = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const t = from + (i + 0.5) * step;
    const m = upright ? at(across, t, 0, 0, [step, thick[0], thick[1]], HALF_TURN) : at(t, height, 0, 0, [step, thick[0], thick[1]]);
    out.push({ model: 'ex_truss', layer: 'far', tint, matrix: m.premultiply(frame) });
  }
}

/** The steelwork of a street gantry, in place of plain box legs and beam. The sign board itself stays as it was */
export function gantryParts(g: StreetGantryDef): Put[] {
  const out: Put[] = [];
  const frame = at(g.x, g.baseY, g.z, g.yaw);
  const add = (model: string, m: THREE.Matrix4, layer: Layer = 'far', tint?: Tint) => out.push({ model, layer, tint, matrix: m.premultiply(frame) });
  const hw = g.spanWidth / 2;
  const topY = g.height + 1.25;
  for (const s of [-1, 1]) {
    add('ex_gantry_foot', at(s * hw, 0, 0));
    truss(out, frame, 0.36, topY - 0.3, true, s * hw, 0);
    add('ex_truss_joint', at(s * hw, topY, 0, 0, [3.6, 1, 1]));
    add('ex_truss_joint', at(s * hw, topY / 2, 0, 0, [1, 1, 1], HALF_TURN), 'mid');
  }
  truss(out, frame, -hw + 0.3, hw - 0.3, false, 0, topY);
  const boardW = Math.min(14, g.spanWidth - 2.5);
  const y = g.height - 0.1;
  for (const s of [-1, 1]) add('ex_sign_rail', at(0, y, 0, 0, [boardW + 0.1, 1, 1]), 'mid');
  for (let i = 0; i <= 4; i++) if (i % 4 === 0) add('ex_sign_post', at((i / 4 - 0.5) * (boardW + 0.05), y, 0), 'mid');
  for (const u of [-0.35, 0.35]) add('ex_sign_post', at(boardW * u, y + 1.2 + (topY - y - 1.4) / 2, 0, 0, [1.4, (topY - y - 1.2) / 2.44, 0.4]), 'mid');
  for (const s of [-1, 1]) for (const u of [-0.3, 0, 0.3]) add('ex_sign_lamp', at(boardW * u, y + 1.2, s * 0.15, s > 0 ? 0 : Math.PI), 'near');
  return out;
}

/** Everything on an exit bridge but its road, its status gantry and its barricades */
export function exitBridgeParts(br: BridgeDef, gz: number, hw: number, gantryH: number): Put[] {
  const out: Put[] = [];
  const add = (model: string, m: THREE.Matrix4, layer: Layer = 'far', tint?: Tint) => out.push({ model, layer, tint, matrix: m });
  const long = br.widthZ;
  for (const s of [-1, 1]) {
    const x = br.x + s * (br.lengthX / 2 - 0.32);
    add('ex_jersey', at(x, 0, br.z, HALF_TURN, [long, 1.28, 1]));
    const n = Math.round(long / 4);
    for (let i = 0; i < n; i++) add('ex_jersey_joint', at(x, 0, br.z - long / 2 + (i + 0.5) * (long / n), HALF_TURN, [1, 1.28, 1]), 'mid');
    const m = Math.round(long / 2);
    for (let i = 0; i < m; i++) add('ex_bridge_rail', at(x, 1.04, br.z - long / 2 + (i + 0.5) * (long / m), HALF_TURN, [long / m / 2, 1, 1]), 'mid');
    const outer = br.x + (s * br.lengthX) / 2;
    add('ex_deck_edge', at(outer, -0.42, br.z, s * HALF_TURN, [long, 1, 1]));
    for (const z of [-9, 0, 9]) add('ex_drain', at(outer, -0.4, br.z + z, s * HALF_TURN), 'mid');
    for (const pz of [-9, 9]) add('ex_bearing', at(br.x + s * br.lengthX * 0.38, -1.36, br.z + pz));
    for (let i = 0; i < Math.round(br.lengthX); i++) add('ex_expansion', at(br.x - br.lengthX / 2 + i + 0.5, 0.017, br.z + s * (long / 2 - 0.5)), 'near');
    // the status towers: bolted feet, and lacing between their chords
    const tx = br.x + s * hw;
    for (const dz of [-0.45, 0.45]) add('ex_gantry_foot', at(tx, 0, gz + dz, 0, [0.82, 0.8, 0.8]), 'mid');
    truss(out, at(tx, 0, gz, HALF_TURN), 0.4, gantryH, true, 0, 0, [2.2, 0.9], { metal_paint: 0x59636a });
  }
  return out;
}

/** Side girders, couplers and base plates for a scaffolding bridge */
export function serviceBridgeParts(br: BridgeDef): Put[] {
  const out: Put[] = [];
  const add = (model: string, m: THREE.Matrix4, layer: Layer = 'mid', tint?: Tint) => out.push({ model, layer, tint, matrix: m });
  const under = br.topY - br.thickness;
  for (const s of [-1, 1]) {
    const z = br.z + s * (br.widthZ / 2 - 0.18);
    truss(out, at(br.x, 0, z), -br.lengthX / 2 + 0.05, br.lengthX / 2 - 0.05, false, 0, under - 0.28, [1, 0.7]);
    for (const x of br.stanchionXs) {
      add('ex_gantry_foot', at(x, br.groundY, z, 0, [0.72, 0.75, 0.72]), 'far');
      for (const k of [0.33, 0.68, 0.93]) add('ex_coupler', at(x, br.groundY + (under - br.groundY) * k, z, 0, [2.1, 1.6, 2.1]));
    }
    for (let i = 0; i < 6; i++) for (const y of [0.49, 0.95]) add('ex_coupler', at(br.x - br.lengthX * 0.46 + (i / 5) * br.lengthX * 0.92, br.topY + y, br.z + s * (br.widthZ / 2 - 0.14)), 'near');
    for (const e of [-1, 1]) add('ex_truss_joint', at(br.x + e * br.lengthX * 0.44, br.topY + 3.4, br.z + s * (br.widthZ / 2 - 0.14), 0, [2, 0.62, 0.45]), 'mid');
  }
  return out;
}

const OPEN_DECKS = /^(garage_d|exchange_garage_deck|exchange_walkover|tideline_garage$|old_town_garage_deck|old_town_foundry_link|port_crane_catwalk|rooftop_loft_podium)/;
const COLUMNS = /^(pil_|exchange_garage_|tideline_\w+_pier|old_town_garage_pier|port_crane_|rooftop_loft_column)/;

/** Car parks and catwalks: kerbed slab edges, columns with a painted foot and a flared head, coping on the parapets */
function dressDecks(city: CityConfig, out: Put[]): void {
  const inside = (x: number, z: number, y: number) =>
    city.decks.some((d) => Math.abs(d.topY - y) < 0.6 && Math.abs(x - d.x) < d.width / 2 && Math.abs(z - d.z) < d.depth / 2) ||
    city.buildings.some((b) => b.baseY + b.height > y - 0.6 && Math.abs(x - b.x) < b.width / 2 + 0.1 && Math.abs(z - b.z) < b.depth / 2 + 0.1) ||
    city.bridges.some((b) => b.kind === 'service' && Math.abs(b.topY - y) < 0.6 && Math.abs(x - b.x) < b.lengthX / 2 && Math.abs(z - b.z) < b.widthZ / 2) ||
    city.ramps.some((r) => {
      const [dx, dz] = [x - r.x, z - r.z];
      return Math.abs(dx * r.dirX + dz * r.dirZ) < r.length / 2 + 0.6 && Math.abs(dx * r.dirZ - dz * r.dirX) < r.width / 2 + 0.3;
    });
  for (const d of city.decks) {
    if (!OPEN_DECKS.test(d.id)) continue;
    for (const side of SIDES) {
      const [nx, nz] = NORMAL[side];
      const len = nz ? d.width : d.depth;
      const n = Math.round(len / 2);
      const step = len / n;
      // whole runs of open edge, so a car park's side is one long piece
      let start = -1;
      for (let i = 0; i <= n; i++) {
        const t = -len / 2 + (i + 0.5) * step;
        const [x, z] = [d.x + (nx * d.width) / 2 + nz * t, d.z + (nz * d.depth) / 2 - nx * t];
        const open = i < n && !inside(x + nx * 0.6, z + nz * 0.6, d.topY);
        if (open && start < 0) start = i;
        if (open || start < 0) continue;
        const mid = -len / 2 + ((start + i) / 2) * step;
        out.push({ model: 'ex_deck_edge', lit: inGarage(d.id), layer: 'far', tint: { concrete: mixed(d.color, 0xffffff, 0.15) },
          matrix: at(d.x + (nx * d.width) / 2 + nz * mid, d.topY - 0.44, d.z + (nz * d.depth) / 2 - nx * mid, Math.atan2(nx, nz), [(i - start) * step, 1, 1]) });
        start = -1;
      }
    }
  }
  for (const p of city.pillars) {
    if (!COLUMNS.test(p.id)) continue;
    out.push({ model: 'ex_column_head', lit: inGarage(p.id), layer: 'far', tint: { concrete: mixed(p.color, 0xffffff, 0.12) }, matrix: at(p.x, p.topY, p.z, 0, [p.width, 1, p.depth]) });
    out.push({ model: 'ex_column_foot', lit: inGarage(p.id), layer: 'mid', matrix: at(p.x, p.baseY, p.z, 0, [p.width, 1, p.depth]) });
  }
  for (const p of city.parapets) {
    if (p.id.startsWith('prison')) continue;
    const alongX = p.width > p.depth;
    out.push({ model: 'ex_cap', lit: inGarage(p.id), layer: 'mid', matrix: at(p.x, p.baseY + p.height, p.z, alongX ? 0 : HALF_TURN, [alongX ? p.width : p.depth, 0.8, (alongX ? p.depth : p.width) * 1.25]) });
  }
}

/** The sides of a solid ramp: a plinth, piers up to the slope with brick bays between them, and a moulding under the kerb */
function dressRamp(r: RampDef, out: Put[]): void {
  const h = r.topY - r.baseY;
  if (r.stairs || r.build || !r.solidBase || h < 1.2) return;
  const wall = { wall: mixed(r.color, 0xfff6e2, 0.5) };
  const pierTint = { wall: mixed(r.color, 0xfff6e2, 0.25) };
  const slope = Math.atan2(h, r.length);
  for (const s of [-1, 1]) {
    const [nx, nz] = [-r.dirZ * s, r.dirX * s];
    const yaw = Math.atan2(nx, nz);
    const [cx, cz] = [r.x + (nx * r.width) / 2, r.z + (nz * r.width) / 2];
    const rise = nz * r.dirX - nx * r.dirZ > 0 ? 1 : -1; // whether it climbs to the viewer's right
    /** `t` metres up the ramp from its foot, `y` above its base */
    const put = (model: string, t: number, y: number, layer: Layer, tint?: Tint, scale?: [number, number, number], roll = 0) =>
      out.push({ model, layer, tint, lit: inGarage(r.id), matrix: at(cx + r.dirX * (t - r.length / 2), r.baseY + y, cz + r.dirZ * (t - r.length / 2), yaw, scale, roll) });
    // these two are straight from end to end, so a ramp that eases in and out goes without
    if (!r.ease) put('ex_ramp_side', 0, 0, 'far', wall, [r.length * rise, h, 1]);
    if (!r.ease) put('ex_fascia', r.length / 2 + 0.2, h / 2 - 0.23, 'mid', { trim: mixed(r.color, 0xfff6e2, 0.7) }, [Math.hypot(r.length, h) - 1.2, 1, 2], slope * rise);
    const foot = (0.95 / h) * r.length;
    if (h > 1.6) put('ex_panel', (foot + r.length) / 2, 0, 'mid', { wall: 0x5b5a56 }, [r.length - foot, 0.6, 1]);
    const n = Math.max(1, Math.round((r.length - foot) / 3.6));
    for (let i = 0; i <= n; i++) {
      const t = Math.min(r.length - 0.3, foot + 0.6 + (i * (r.length - foot - 0.9)) / n);
      const top = rampProfile(r, (t - 0.25) / r.length).rise - 0.2;
      put('ex_pier', t, 0, 'mid', pierTint, [1, top, 1]);
      if (top > 1.3) put('ex_pier_foot', t, 0, 'mid');
      if (i < n && top > 1.8) {
        const gap = (r.length - foot - 0.9) / n;
        const u = t + gap / 2;
        // Each bay is filled in with brick up to a sill that steps up with the slope, and has one piece of works kit on it
        const fill = Math.min(top - 0.35, 3.2);
        put('ex_panel', u, 0.6, 'mid', { wall: i % 3 === 1 ? 0xb07a60 : 0xb9836a }, [gap - 0.5, fill - 0.6, 1.4]);
        put('ex_sill', u, fill - 0.04, 'mid', { trim: mixed(r.color, 0xfff6e2, 0.7) }, [gap - 0.5, 1, 1]);
        const kit = fill > 2.4 ? i % 3 : 3;
        if (kit === 0) put('ex_louvre', u, fill - 1.15, 'mid', undefined, [1, 1, 1.8]);
        else if (kit === 1) {
          put('ex_meter', u - 0.5, 1.05, 'near', undefined, [1, 1, 1.3]);
          put('ex_conduit', u - 0.5, 1.67, 'near', undefined, [1, fill - 1.75, 2]);
          put('ex_cable_box', u + 0.55, 0.62, 'near', undefined, [1, 1, 1.2]);
        } else if (kit === 2) put('ex_lamp_cage', u, fill - 0.75, 'near', undefined, [1, 1, 1.3]);
        else put('ex_stain', u, fill - 0.95, 'near', { stain: 0x94604a }, [0.7, 0.8, 4]);
      }
    }
  }
}

/* ---------------- drawing ---------------- */

/**
 * The boards' shadow lines are a texture, not strips: a line that thin is less than a pixel wide from across a street and
 * breaks into dashes, where a texture fades it into the wall.
 */
let siding: { finish: 'siding'; geometry: THREE.BufferGeometry; material: THREE.Material } | undefined;
function sidingPart() {
  if (siding) return siding;
  const rows = 32;
  const data = new Uint8Array(rows * 4 * 4).fill(255);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) data.fill(y === 4 ? 225 : 175, (y * 4 + x) * 4, (y * 4 + x) * 4 + 3);
  const map = new THREE.DataTexture(data, 4, rows, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(1, 0.3).toNonIndexed();
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) + 0.15, p.getY(i) > 0 ? 0.014 : 0.04);
  geometry.computeVertexNormals();
  return (siding = { finish: 'siding', geometry, material: new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.85, metalness: 0 }) });
}

const lampLitPaints = new Map<THREE.Material, THREE.Material>();
/** The same paint, catching the lamps */
function lampLit(paint: THREE.Material): THREE.Material {
  let lit = lampLitPaints.get(paint);
  if (!lit) lampLitPaints.set(paint, (lit = catchesLamps(paint.clone() as THREE.MeshStandardMaterial, 0.5)));
  return lit;
}

const trimmed = new Map<string, { finish: Finish | 'siding'; geometry: THREE.BufferGeometry; material: THREE.Material }[]>();
/** A part's geometry without the faces that lie flat against the wall */
function wallParts(model: string, tint?: Tint) {
  const key = `${model}|${tint ? JSON.stringify(tint) : ''}`;
  let parts = trimmed.get(key);
  if (parts) return parts;
  if (model === SIDING) {
    const { finish, material, geometry } = sidingPart();
    const g = geometry.clone();
    const c = new THREE.Color(eraGrade(tint!.wall));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    parts = [{ finish, material, geometry: g }];
    trimmed.set(key, parts);
    return parts;
  }
  parts = artParts(model, tint).map(({ geometry, finish, material }) => {
    const [p, n, c] = ['position', 'normal', 'color'].map((k) => geometry.getAttribute(k));
    const keep: number[] = [];
    for (let i = 0; i < p.count; i += 3) if (!(n.getZ(i) < -0.95 && p.getZ(i) < 0.004 && p.getZ(i) > -0.004)) keep.push(i, i + 1, i + 2);
    const g = new THREE.BufferGeometry();
    for (const [name, a] of [['position', p], ['normal', n], ['color', c]] as const) {
      const data = new Float32Array(keep.length * 3);
      keep.forEach((v, i) => data.set([a.getX(v), a.getY(v), a.getZ(v)], i * 3));
      g.setAttribute(name, new THREE.BufferAttribute(data, 3));
    }
    return { finish, material, geometry: g };
  });
  trimmed.set(key, parts);
  return parts;
}

const litCopies = new Map<THREE.Material, THREE.Material>();
/** The same finish, catching the lamps */
function litCopy(own: THREE.Material): THREE.Material {
  let copy = litCopies.get(own);
  if (!copy) litCopies.set(own, (copy = catchesLamps(own.clone() as THREE.MeshStandardMaterial)));
  return copy;
}

/**
 * Draws the parts by map cell, so what is behind the camera is skipped. A part there are many of in a cell is instanced;
 * the rest of a cell is joined into one mesh per finish, which costs far fewer draw calls than an instance list each.
 */
function draw(puts: readonly Put[]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'exterior-art';
  const cells = new Map<string, Put[]>();
  for (const p of puts) {
    const { cell } = LAYERS[p.layer];
    const e = p.matrix.elements;
    const key = `${p.layer}|${Math.floor(e[12] / cell)},${Math.floor(e[14] / cell)}${p.lit ? '|lit' : ''}`;
    const list = cells.get(key);
    if (list) list.push(p);
    else cells.set(key, [p]);
  }
  for (const [key, list] of cells) {
    const layer = LAYERS[key.split('|')[0] as Layer];
    const group = new THREE.Group();
    if (layer.range) group.userData.nearRange = layer.range;
    root.add(group);
    const show = (geometry: THREE.BufferGeometry, own: THREE.Material, finish: Finish | 'siding', matrices: readonly THREE.Matrix4[]) => {
      // instanced even when single: the static batcher leaves these alone, as they are already joined
      const material = list[0].lit && finish !== 'glow' ? litCopy(own) : own;
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.userData.still = true;
      mesh.castShadow = layer.shadow && finish !== 'glow';
      mesh.receiveShadow = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      group.add(mesh);
    };
    const same = new Map<string, Put[]>();
    for (const p of list) {
      const k = `${p.model}|${p.tint ? JSON.stringify(p.tint) : ''}|${p.lamps ?? ''}`;
      const l = same.get(k);
      if (l) l.push(p);
      else same.set(k, [p]);
    }
    const joined = new Map<string, { finish: Finish | 'siding';  material: THREE.Material; items: Joined[] }>();
    for (const items of same.values()) for (const { geometry, material: plain, finish } of wallParts(items[0].model, items[0].tint)) {
      const lit = !!items[0].lamps && (finish === 'matte' || finish === 'siding');
      const material = lit ? lampLit(plain) : plain;
      if (items.every((p) => p.matrix.determinant() > 0) && items.length * geometry.getAttribute('position').count > 12000) { show(geometry, material, finish, items.map((p) => p.matrix)); continue; }
      const j = joined.get(`${finish}${lit}`) ?? { finish, material, items: [] };
      joined.set(`${finish}${lit}`, j);
      for (const p of items) j.items.push({ g: geometry, m: p.matrix, trim: p.trim });
    }
    for (const { finish, material, items } of joined.values()) show(join(items), material, finish, [new THREE.Matrix4()]);
  }
  return root;
}

interface Joined { g: THREE.BufferGeometry; m: THREE.Matrix4; trim?: Put['trim'] }
function join(items: readonly Joined[]): THREE.BufferGeometry {
  const count = items.reduce((n, { g }) => n + g.getAttribute('position').count, 0);
  const position = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const relief = new Int8Array(count);
  const uv = items[0].g.hasAttribute('uv') ? new Float32Array(count * 2) : undefined;
  const [v, n3] = [new THREE.Vector3(), new THREE.Matrix3()];
  let o = 0;
  for (const { g, m, trim } of items) {
    const [p, n, c] = ['position', 'normal', 'color'].map((k) => g.getAttribute(k));
    n3.getNormalMatrix(m);
    const mirrored = m.determinant() < 0;
    color.set(c.array as Float32Array, o * 3);
    uv?.set(g.getAttribute('uv').array as Float32Array, o * 2);
    for (let i = 0; i < p.count; i++, o++) {
      // a mirrored part's corners go round the other way, so swap two of each three
      const from = mirrored ? i - (i % 3) + [0, 2, 1][i % 3] : i;
      v.fromBufferAttribute(p, from).applyMatrix4(m).toArray(position, o * 3);
      v.fromBufferAttribute(n, from).applyMatrix3(n3).normalize();
      normal.set([v.x * 127, v.y * 127, v.z * 127], o * 4);
      if (trim) relief[o] = trim.roof ? roofTrim(trim.side) : wallTrim(trim.side, trim.off! + p.getZ(from) * trim.deep!, trim.stepped);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.setAttribute('relief', new THREE.BufferAttribute(relief, 1));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

export const hasExteriorArt = (): boolean => hasArt('ex_cornice');

/** Call once everything else in the city is built: the parts go round what is there */
export function dressExteriors(root: THREE.Object3D, city: CityConfig, built: readonly BuiltBuilding[], extra: readonly Put[]): THREE.Group {
  root.updateMatrixWorld(true);
  const boxes = solidBoxes(root);
  const props = streetLayout(city).props;
  const puts: Put[] = [...extra];
  const panes: THREE.BufferGeometry[] = [];
  for (const { b, group } of built) {
    const dressing = b.interior?.dressing;
    const landmark = landmarkOf(b);
    if ((dressing && LEAVE.has(dressing)) || (b.interior?.role === 'big_score' && !landmark)) continue;
    const style = landmark === 'laundromat' ? 'works' : landmark === 'fence' ? 'brick' : styleOf(b);
    const look = lookOf(b, style);
    const near = boxes.filter((x) => x.max.x > b.x - b.width / 2 - 1 && x.min.x < b.x + b.width / 2 + 1 && x.max.z > b.z - b.depth / 2 - 1 && x.min.z < b.z + b.depth / 2 + 1);
    const walls = new Map(SIDES.map((s) => [s, new Wall(puts, b, s)]));
    const ground = style === 'tower' ? 7 : b.interior?.dressing === 'walk_in' ? ceilingOf(b) + 0.05 : Math.min(3.3, b.height);
    const door = b.interior?.doorSide ?? 'south';
    for (const w of walls.values()) {
      markTaken(w, near);
      for (const p of props) {
        const [px, pz] = [p.x - w.cx, p.z - w.cz];
        const [nx, nz] = NORMAL[w.side];
        const off = px * nx + pz * nz;
        const u = px * nz - pz * nx;
        if (off > -0.3 && off < 1.1 && Math.abs(u) < w.len / 2) w.take([u - 0.9, u + 0.9, 0, 1.8]);
      }
      const bay = b.interior?.dressing === 'walk_in' && b.interior.dockSide === w.side ? b.interior.doorSizes?.[w.side] : undefined;
      if (bay) { // a walk-in's garage door, and room for its buttons
        const [nx, nz] = NORMAL[w.side];
        const u = (b.interior!.doorOffsets?.[w.side] ?? 0) * (nz - nx);
        w.take([u - bay.width / 2 - 1.1, u + bay.width / 2 + 1.1, 0, bay.height + 0.4]);
      }
      if (style === 'house' || style === 'unit' || landmark) continue;
      if (style === 'tower') w.take([-w.len / 2, w.len / 2, 0, 7]);
      else if (w.side === door && b.interior?.dressing === 'walk_in') w.take([-w.len / 2 + 0.68, w.len / 2 - 0.68, 0, 3.12]);
      else if (style === 'shop' && [b.interior?.doorSide, b.interior?.secondaryDoorSide].includes(w.side)) w.take([-2.3, 2.3, 0, 3.9]);
    }
    if (style === 'house') { dressHouse(walls, b, look, puts); continue; }
    if (landmark) {
      dressLandmark(landmark, b, walls, look, puts, panes);
      if (landmark === 'laundromat') dressRoof(b, style, look, near, puts);
      continue;
    }
    // a wall hard up against the next building, or another unit, is never seen
    const seen = [...walls.values()].filter((w) => {
      const [x, z] = w.world(0, 0.8);
      return !city.buildings.some((o) => o !== b && Math.abs(x - o.x) < o.width / 2 && Math.abs(z - o.z) < o.depth / 2 && o.baseY + o.height > b.baseY + 1 && o.baseY < b.baseY + b.height - 1);
    });
    const foot = crown(seen, b, style, look);
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || (o.material as THREE.MeshStandardMaterial).map !== getFacadeTexture()) return;
      const boards = new Set<DoorSide>(/lab_spire|auto_tower|credit_tower|north_east/.test(b.id) ? ['south'] : []);
      dressWindowGrid(o as THREE.Mesh<THREE.BoxGeometry>, walls, style, look, ground, foot, boards);
    });
    const before = puts.length;
    for (const w of seen) {
      if (style === 'unit') dressUnit(w, b, look, foot, w.side === door);
      else if (style !== 'tower') dressBlock(w, b, style, look, foot, w.side === door, ground);
    }
    if (style === 'unit') for (const p of puts.slice(before)) p.lamps = true;
    const walked = b.roofDriveable || b.hasHelipad || city.decks.some((d) => Math.abs(d.topY - b.baseY - b.height) < 0.4 && Math.abs(d.x - b.x) < (d.width + b.width) / 2 && Math.abs(d.z - b.z) < (d.depth + b.depth) / 2);
    if (!walked && style !== 'tower') dressRoof(b, style, look, near, puts);
  }
  dressDecks(city, puts);
  for (const ramp of city.ramps) dressRamp(ramp, puts);
  const art = draw(puts.filter((p) => p.model === SIDING || hasArt(p.model)));
  if (panes.length) art.add(new THREE.Mesh(mergeGeometries(panes), createWindowMaterial(0xffffff, 1.25)));
  return art;
}
