import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HARBOR_CITY } from '../data/harborCity';
import type { CityConfig } from '../data/types';
import { artMaterial, artParts, drawnAs, finishMark, hasArt, type Finish, type Tint } from './artModels';
import { eraGrade } from './atmosphere';
import { nearOnly } from './nearDetail';
import { printPanel, type PrintName } from './roomPrints';

/**
 * Builds the hideouts' and landmarks' interiors: wall linings, ceilings and the shaped models of art/baku/landmarks.js.
 * A room's pieces are joined into one mesh for each finish, however many colours it has, and rooms that are the same
 * share them. None of it is solid: collision stays with the map data.
 */
type Vec3 = [number, number, number];
interface BoxOptions { finish?: Finish; yaw?: number; tilt?: number }
const joined = new Map<string, [Finish, THREE.BufferGeometry][]>();
const UP = new THREE.Vector3(0, 1, 0);

/** The same small number for the same spot, so a wall's odd bricks never change */
const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** A colour made lighter (k > 1) or darker */
export const shade = (color: number, k: number): number => {
  const c = new THREE.Color(color);
  return new THREE.Color(Math.min(1, c.r * k), Math.min(1, c.g * k), Math.min(1, c.b * k)).getHex();
};

/** A room is only seen through its doors and windows, so from further off it is left out */
const INDOORS = 110;

/**
 * Collects a room's pieces. Rooms given the same `key` are the same room: the first is built, and the rest only have to
 * be asked for the same pieces, which costs nothing.
 */
export function createRoomArt(key?: string) {
  const ready = key !== undefined && joined.has(key);
  const parts = new Map<Finish, THREE.BufferGeometry[]>();
  const put = (finish: Finish, g: THREE.BufferGeometry) => parts.set(finish, [...(parts.get(finish) ?? []), g]);
  const paint = (geo: THREE.BufferGeometry, color: number, finish: Finish): void => {
    if (ready) return;
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const c = new THREE.Color(finish === 'glow' ? color : eraGrade(color));
    c.r += finishMark(finish);
    const rgb = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    put(drawnAs(finish), g);
  };
  const box = (color: number, w: number, h: number, d: number, x: number, y: number, z: number, { finish = 'matte', yaw = 0, tilt = 0 }: BoxOptions = {}) => {
    if (ready) return;
    const g = new THREE.BoxGeometry(w, h, d);
    if (tilt) g.rotateZ(tilt);
    if (yaw) g.rotateY(yaw);
    paint(g.translate(x, y, z), color, finish);
  };
  const cyl = (color: number, r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', finish: Finish = 'metal', seg = 10) => {
    if (ready) return;
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    paint(g.translate(x, y, z), color, finish);
  };
  /** One copy of a Blender model. Nothing is drawn, and false comes back, when the models have not loaded. */
  const art = (model: string, x: number, y: number, z: number, yaw = 0, scale: Vec3 | number = 1, tint?: Tint): boolean =>
    posed(model, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw),
      typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale)), tint);
  /** The same, turned any way at all */
  const posed = (model: string, m: THREE.Matrix4, tint?: Tint): boolean => {
    if (!hasArt(model)) return false;
    if (!ready) for (const { finish, geometry } of artParts(model, tint)) put(finish, geometry.clone().applyMatrix4(m));
    return true;
  };
  /** A run of panelled counter `len` long: metre bays stretched to fit, closed at both ends. Its front faces +z at yaw 0. */
  const counter = (x: number, z: number, len: number, h: number, depth: number, yaw = 0, tint?: Tint, y = 0) => {
    const n = Math.max(1, Math.round(len / 1.05));
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * len;
      art('lm_counter', x + u * c, y, z - u * s, yaw, [len / n, h, depth], tint);
    }
    for (const e of [-1, 1]) art('lm_counter_end', x + (e * len * c) / 2, y, z - (e * len * s) / 2, yaw + (e > 0 ? 0 : Math.PI), [1, h, depth], tint);
  };
  /** Puts what was built into `parent`. `near` hides it beyond that many metres from the camera. */
  const finish = (parent: THREE.Object3D, near = 0): void => {
    let list = key ? joined.get(key) : undefined;
    if (!list) {
      list = [...parts].map(([f, geos]) => [f, mergeGeometries(geos)]);
      if (key) joined.set(key, list);
    }
    const group = nearOnly(new THREE.Group(), near || INDOORS);
    group.name = 'landmark-art';
    parent.add(group);
    for (const [f, geometry] of list) {
      // a one-copy InstancedMesh stays out of the city's static batches, which would lose its baked colours
      const mesh = new THREE.InstancedMesh(geometry, artMaterial(f), 1);
      mesh.setMatrixAt(0, new THREE.Matrix4());
      mesh.userData.still = true;
      mesh.castShadow = !near && f !== 'glass' && f !== 'glow';
      mesh.receiveShadow = f !== 'glow';
      group.add(mesh);
    }
  };
  return { box, cyl, art, posed, counter, paint, finish };
}
export type RoomArt = ReturnType<typeof createRoomArt>;

/* ---------------- furniture that stands on a map prop ---------------- */
/** Where a model stands on its prop: a shift from the prop's middle, and the way it faces when the prop is not turned */
interface Stand { dx?: number; dy?: number; dz?: number; yaw?: number; scale?: Vec3 | number; tint?: Tint;
  /** The prop size (along the model's own width, height and depth) that the model fits as built. It stretches to any other. */
  fit?: Vec3 }

/**
 * Looks up a building's solid furniture in the map data, in the building's own metres. The map is the only place that
 * says where a piece stands, how big it is and how it is turned, so moving a prop there moves its model as well.
 */
export function mapFurniture(room: RoomArt, buildingId: string, city: CityConfig = HARBOR_CITY) {
  const b = city.buildings.find((q) => q.id === buildingId);
  if (!b) throw new Error(`No building ${buildingId} in the map`);
  return (propId: string) => {
    const p = city.props.find((q) => q.id === propId);
    if (!p) throw new Error(`No prop ${propId} in the map for ${buildingId}`);
    const [x, y, z] = [p.x - b.x, p.baseY - b.baseY, p.z - b.z];
    const [w, h, d] = [p.width, p.height, p.depth];
    const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
    const at = (dx: number, dz: number): [number, number] => [x + dx * c + dz * s, z - dx * s + dz * c];
    const sideways = (yaw: number) => Math.abs(Math.sin(yaw)) > 0.7;
    return {
      x, y, z, w, h, d,
      art(model: string, { dx = 0, dy = 0, dz = 0, yaw = 0, scale = 1, tint, fit }: Stand = {}): boolean {
        const [ax, az] = at(dx, dz);
        const [mw, md] = sideways(yaw) ? [d, w] : [w, d];
        return room.art(model, ax, y + dy, az, yaw + p.yaw, fit ? [mw / fit[0], h / fit[1], md / fit[2]] : scale, tint);
      },
      /** A counter over the whole prop, standing out from it by `over` in length, height and depth */
      counter(yaw: number, over: Vec3, tint?: Tint, dz = 0): void {
        const [ax, az] = at(0, dz);
        const [len, depth] = sideways(yaw) ? [d, w] : [w, d];
        room.counter(ax, az, len + over[0], h + over[1], depth + over[2], yaw + p.yaw, tint, y);
      },
      /** A run of counter front only, `len` long and as high as the prop and `lift` more */
      rail(dx: number, dz: number, len: number, yaw: number, lift: number): void {
        const [ax, az] = at(dx, dz);
        room.counter(ax, az, len, h + lift, 0.14, yaw + p.yaw, undefined, y);
      },
    };
  };
}

/* ---------------- walls ---------------- */
export type WallKind = 'block' | 'brick' | 'plank' | 'panel' | 'tin' | 'concrete' | 'wainscot';
export interface WallStyle { kind: WallKind; wall: number; dado: number; rail: number; trim: number; dadoH?: number }
/** A stretch of wall: `at` is its face along the axis it looks down (`n` = 1 or -1), from..to its ends along the other */
export interface WallRun { axis: 'x' | 'z'; n: 1 | -1; at: number; from: number; to: number; y0?: number; top: number; base?: boolean }

/** Lines one stretch of wall: courses, boards or panels in close shades of its colours, a skirting, a rail and a cornice */
export function lineWall(room: RoomArt, run: WallRun, style: WallStyle): void {
  const { axis, n, at, from, to, y0 = 0, top } = run;
  const len = to - from;
  if (len < 0.05 || top - y0 < 0.05) return;
  // u runs along the wall, `out` is the piece's far face from the wall
  const piece = (color: number, u: number, y: number, w: number, h: number, t: number, foot = 0) => {
    const mid = at + n * (foot + t / 2);
    if (axis === 'z') room.box(color, w, h, t, u, y, mid);
    else room.box(color, t, h, w, mid, y, u);
  };
  const tile = (color: number, u: number, y: number, w: number, h: number, out: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.rotateY(axis === 'z' ? (n > 0 ? 0 : Math.PI) : (n * Math.PI) / 2);
    room.paint(axis === 'z' ? g.translate(u, y, at + n * out) : g.translate(at + n * out, y, u), color, 'matte');
  };
  const dadoTop = Math.max(y0, Math.min(top, style.dadoH ?? 1.25));
  const zones: [number, number, number, boolean][] = [[y0, dadoTop, style.dado, true], [dadoTop, top, style.wall, false]];
  for (const [a, b, color, low] of zones) {
    if (b - a < 0.04) continue;
    piece(color, (from + to) / 2, (a + b) / 2, len, b - a, 0.03);
    const kind = style.kind === 'panel' && !low ? 'plain' : style.kind;
    if (kind === 'block' || kind === 'brick') {
      const [bw, bh, share] = kind === 'block' ? [0.8, 0.4, 0.45] : [0.52, 0.18, 0.4];
      for (let r = Math.floor(a / bh); r * bh < b; r++) for (let i = Math.floor(from / bw) - 1; i * bw < to; i++) {
        const k = hash(i + at, r);
        if (k > share) continue;
        const [u0, u1] = [Math.max(from, (i + (r % 2) / 2) * bw), Math.min(to, (i + 1 + (r % 2) / 2) * bw)];
        const [v0, v1] = [Math.max(a, r * bh), Math.min(b, (r + 1) * bh)];
        if (u1 - u0 > 0.05 && v1 - v0 > 0.03) tile(shade(color, k < share / 3 ? 0.86 : k < share * 0.7 ? 0.93 : 1.07), (u0 + u1) / 2, (v0 + v1) / 2, u1 - u0 - 0.02, v1 - v0 - 0.02, 0.034);
      }
    } else if (kind === 'plank' || kind === 'panel' || kind === 'tin') {
      const count = Math.max(1, Math.round(len / (kind === 'plank' ? 0.42 : kind === 'panel' ? 1.2 : 0.38)));
      const w = len / count;
      for (let i = 0; i < count; i++) {
        const u = from + (i + 0.5) * w;
        const k = hash(i + at, low ? 1 : 1.5);
        // boards and ribs are tone, not relief: edges this thin break up into dashes across a room
        if (kind === 'plank') tile(shade(color, 0.86 + k * 0.22 + (i % 2) * 0.05), u, (a + b) / 2, w, b - a, 0.034);
        else if (kind === 'tin') { tile(shade(color, 0.8), u - w * 0.36, (a + b) / 2, w * 0.28, b - a, 0.034); tile(shade(color, 1.1), u - w * 0.12, (a + b) / 2, w * 0.2, b - a, 0.034); }
        else {
          piece(shade(color, 0.92 + k * 0.16), u, (a + b) / 2, w - 0.05, b - a, 0.012, 0.03);
          for (const q of [-0.25, 0, 0.25]) tile(shade(color, 0.78), u + q * w, (a + b) / 2, 0.02, b - a, 0.046);
        }
      }
    } else if (kind === 'plain') {
      // faded wallpaper stripes
      const count = Math.max(1, Math.round(len / 0.5));
      for (let i = 0; i < count; i += 2) tile(shade(color, 0.94), from + ((i + 0.5) * len) / count, (a + b) / 2, len / count, b - a, 0.034);
    } else if (kind === 'concrete') {
      const count = Math.max(1, Math.round(len / 2.2));
      const w = len / count;
      for (let r = 0; a + r * 1.3 < b - 0.2; r++) for (let i = 0; i < count; i++) {
        const [v0, v1] = [a + r * 1.3, Math.min(b, a + (r + 1) * 1.3)];
        const u = from + (i + 0.5) * w;
        piece(shade(color, 0.95 + hash(i + at, r) * 0.1), u, (v0 + v1) / 2, w - 0.03, v1 - v0 - 0.03, 0.014, 0.03);
        for (const s of [-1, 1]) tile(shade(color, 0.6), u + s * w * 0.32, (v0 + v1) / 2, 0.06, 0.06, 0.048);
      }
    } else if (kind === 'wainscot' && low && b - a > 0.8) {
      const count = Math.max(1, Math.round(len / 1.15));
      const w = len / count;
      if (w > 0.5) for (let i = 0; i < count; i++) {
        const u = from + (i + 0.5) * w;
        piece(shade(color, 0.8), u, (a + b) / 2 + 0.05, w - 0.2, b - a - 0.42, 0.014, 0.03);
        piece(shade(color, 1.1), u, (a + b) / 2 + 0.05, w - 0.34, b - a - 0.56, 0.014, 0.04);
      }
    }
  }
  const mid = (from + to) / 2;
  if (dadoTop > y0 && dadoTop < top) piece(style.rail, mid, dadoTop, len, 0.09, 0.06);
  if (y0 < 0.05) piece(style.trim, mid, 0.09, len, 0.18, 0.055);
  if (run.base !== false) { piece(style.trim, mid, top - 0.07, len, 0.14, 0.075); piece(shade(style.trim, 1.2), mid, top - 0.17, len, 0.06, 0.045); }
}

/** Shallow pilasters with a foot and a cap, standing against a wall at each of `spots` */
export function pilasters(room: RoomArt, axis: 'x' | 'z', n: 1 | -1, at: number, spots: readonly number[], top: number, color: number): void {
  for (const u of spots) for (const [w, h, t, y] of [[0.62, top, 0.13, top / 2], [0.8, 0.5, 0.17, 0.25], [0.84, 0.14, 0.24, top - 0.45], [0.74, 0.3, 0.18, top - 0.24], [0.05, top - 1.6, 0.145, top / 2]] as const) {
    const c = w < 0.1 ? shade(color, 0.78) : h === top ? color : shade(color, 1.08);
    for (const du of w < 0.1 ? [-0.14, 0, 0.14] : [0]) {
      if (axis === 'z') room.box(c, w, h, t, u + du, y, at + (n * t) / 2);
      else room.box(c, t, h, w, at + (n * t) / 2, y, u + du);
    }
  }
}

/** Checked floor tiles about `size` across, laid at `y`: just over the building's slab (its top is at 0.06) unless told otherwise */
export function tileFloor(room: RoomArt, x0: number, x1: number, z0: number, z1: number, size: number, a: number, b: number, y = 0.066): void {
  const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / size)), Math.max(1, Math.round((z1 - z0) / size))];
  const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x0 + (i + 0.5) * w, y, z0 + (k + 0.5) * d);
    room.paint(g, shade((i + k) % 2 ? a : b, 0.97 + hash(i, k) * 0.06), 'matte');
  }
}

/* ---------------- ceilings ---------------- */
export type CeilingKind = 'joists' | 'timber' | 'tiles' | 'ribs' | 'coffers';
/** A ceiling whose underside is at `y`, over w x d metres round (x, z) */
export function hangCeiling(room: RoomArt, kind: CeilingKind, w: number, d: number, x: number, y: number, z: number, deck: number, beam: number): void {
  room.box(deck, w, 0.04, d, x, y + 0.02, z);
  if (kind === 'joists' || kind === 'timber') {
    const n = Math.max(2, Math.round(d / 2.4));
    // decking boards run from front to back over the joists
    const boards = Math.round(w / 0.9);
    for (let i = 0; i < boards; i++) if (hash(i, w) < 0.55) room.box(shade(deck, 0.86 + hash(i, d) * 0.24), w / boards - 0.03, 0.012, d, x - w / 2 + (i + 0.5) * (w / boards), y - 0.006, z);
    for (let i = 0; i < n; i++) {
      const at = z - d / 2 + (i + 0.5) * (d / n);
      if (kind === 'timber') room.box(shade(beam, 0.92 + hash(i, 3) * 0.16), w, 0.26, 0.2, x, y - 0.13, at);
      else { room.box(beam, w, 0.03, 0.18, x, y - 0.22, at); room.box(shade(beam, 0.8), w, 0.2, 0.05, x, y - 0.1, at); }
    }
    if (kind === 'timber') for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      // a knee brace at each end of every beam
      room.box(shade(beam, 0.85), 0.9, 0.13, 0.13, x + s * (w / 2 - 0.36), y - 0.52, z - d / 2 + (i + 0.5) * (d / n), { tilt: s * -0.78 });
    }
  } else if (kind === 'ribs') {
    const n = Math.max(2, Math.round(d / 1.8));
    for (let i = 0; i < n; i++) room.box(beam, w, 0.16, 0.34, x, y - 0.08, z - d / 2 + (i + 0.5) * (d / n));
    for (const s of [-1, 1]) room.box(shade(beam, 0.85), 0.28, 0.22, d, x + s * (w / 2 - 0.14), y - 0.11, z);
  } else {
    // a grid of tiles, or deep plaster coffers
    const cell = kind === 'tiles' ? 1.2 : 3;
    const [nx, nz] = [Math.max(1, Math.round(w / cell)), Math.max(1, Math.round(d / cell))];
    const [bw, bh] = kind === 'tiles' ? [0.05, 0.02] : [0.3, 0.24];
    for (let i = 0; i <= nx; i++) room.box(beam, bw, bh, d, x - w / 2 + (i * w) / nx, y - bh / 2, z);
    for (let i = 0; i <= nz; i++) room.box(beam, w, bh - 0.004, bw, x, y - bh / 2, z - d / 2 + (i * d) / nz);
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const [cx, cz] = [x - w / 2 + ((i + 0.5) * w) / nx, z - d / 2 + ((k + 0.5) * d) / nz];
      if (kind === 'coffers') room.box(shade(deck, 1.08), w / nx - 0.9, 0.05, d / nz - 0.9, cx, y - 0.025, cz);
      else if (hash(i + w, k) < 0.4) room.box(shade(deck, 0.93), w / nx - 0.05, 0.008, d / nz - 0.05, cx, y - 0.004, cz);
    }
  }
}

/** A framed picture or poster, centred on (x, y, z) and facing `yaw`. The print joins the city's batches. */
export function hangPrint(parent: THREE.Object3D, room: RoomArt, name: PrintName, w: number, h: number, x: number, y: number, z: number, yaw: number, frame = 0x6a452e): void {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const bar = (bw: number, bh: number, u: number, v: number) => room.box(frame, bw, bh, 0.05, x + u * c + 0.025 * s, y + v, z - u * s + 0.025 * c, { yaw });
  for (const e of [-1, 1]) { bar(w + 0.12, 0.06, 0, e * (h / 2 + 0.03)); bar(0.06, h, e * (w / 2 + 0.03), 0); }
  const panel = printPanel(name, w, h);
  if (!panel) return;
  panel.position.set(x + s * 0.02, y, z + c * 0.02);
  panel.rotation.y = yaw;
  parent.add(panel);
}

/* ---------------- props drawn here instead of as plain boxes ---------------- */
const DRAWN = /^(ch_(clerk_counter|service_counter|lobby_bench_[ns]|judge_bench|witness_box|counsel_[we]|flag_[we]|jury_box|pew_[we])|hq_(booking_counter|lobby_bench_[ns]|cell_bunk_\d|dispatch_console|detective_desk_[ns]|locker_bank)|lck_(front_desk|cell_bunk_[\d.]+|cage_cart|records_(files_s|table)|squad_(desk_\w[-\w.]*|bench|divider(_[we])?|files(_front)?|coffee|copier)|sergeant_desk|sec_(console|desk)|lockers|interview_table)|cas_(cage_(counter|drawers)|blackjack_[-\d._]+|poker_[-\d.]+|craps|roulette(_2)?|slots_[-\w.]+|change_booth_[ns]|hotel_desk|count_(table|cart)|vault_(cart|rack_[-\d.]+)|hub_(console|desk)|suite_(bed|sofa)|highlimit_\d+)|bank_(teller_counter|service_counter|lobby_bench_(west|east)|security_desk|record_cabinets)|fnc_(counter|desk|crate_[ab])|private_hangar_\d+_(workbench|tool_chest|fuel_drums|tug|tarp_load))$/;
/** True for the solid pieces of the landmarks that this file's models stand in for. Without the models the boxes show. */
export const isDressedLandmarkProp = (id: string): boolean => DRAWN.test(id) && hasArt('lm_counter');
