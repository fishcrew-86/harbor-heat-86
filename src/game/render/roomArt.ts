import * as THREE from 'three';
import { artMaterial, artParts, hasArt, placeArt, type ArtPlacement, type Finish, type Tint } from './artModels';
import { pieceSize, type Piece } from '../data/furniture';
import { printPanel, PRINTS, type PrintName } from './roomPrints';

/**
 * Hangs the fittings in art/baku/rooms.js on a room's walls and ceiling: mouldings, sockets, clocks, pictures, pipes.
 * Everything goes where there is free wall, so nothing covers a door, a window, a cupboard or another fitting, and the
 * same room always comes out the same. None of it is solid.
 */
type Rect = [q0: number, q1: number, y0: number, y1: number];
/** A stretch of wall, seen from the room: `at` is its surface along the axis it faces, q0..q1 its ends along the other */
export interface Face { nx: number; nz: number; at: number; q0: number; q1: number; used: Rect[]; doors: [number, number, number][] }

export const face = (nx: number, nz: number, at: number, q0: number, q1: number): Face => ({ nx, nz, at, q0, q1, used: [], doors: [] });

/** Size of each wall fitting, and the height its foot usually hangs at. `lift` is where the model itself starts */
const HUNG: Record<string, [w: number, h: number, y: number, lift?: number]> = {
  socket: [0.16, 0.1, 0.34], switch: [0.09, 0.14, 1.12], thermostat: [0.13, 0.13, 1.4], radiator: [1.1, 0.7, 0.1], grille: [0.62, 0.38, 2.7],
  clock: [0.4, 0.4, 2.2], clock_sun: [0.7, 0.7, 1.72], timeclock: [1.05, 0.72, 1.05, 0.06], noticeboard: [1.2, 0.82, 1.2], exit: [0.5, 0.24, 2.86],
  hooks: [1.0, 1.1, 0.95, 0.09], shelf: [1.22, 0.55, 1.42], mirror: [0.62, 0.84, 1.2], gulls: [0.95, 0.52, 1.75], phone: [0.26, 0.62, 1.12],
  payphone: [0.68, 1.02, 0.86], extinguisher: [0.28, 0.98, 0.62], fusebox: [0.7, 1.36, 1.25], toolboard: [1.58, 0.95, 1.1], hosereel: [0.7, 1.0, 1.0, -0.26],
  firstaid: [0.4, 0.34, 1.5], aircon: [0.8, 0.46, 2.35], sconce: [0.22, 0.32, 1.85], mailslots: [0.92, 0.54, 1.15], speaker: [0.36, 0.3, 2.85, -0.03], callplate: [0.16, 0.32, 1.1],
};

const IDENTITY = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
export const placed = (model: string, x: number, y: number, z: number, yaw = 0, scale: [number, number, number] = [1, 1, 1], tint?: Tint): ArtPlacement => ({
  model, tint, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), yaw ? new THREE.Quaternion().setFromAxisAngle(UP, yaw) : IDENTITY, new THREE.Vector3(...scale)),
});

/** Past this many corners in one room, copies of a model are drawn as instances instead of being joined with the rest */
const MANY = 9000;

/**
 * Draws a room's fittings with one call for each finish. They are joined up rather than instanced, as a room has few of
 * each kind. A one-copy InstancedMesh keeps the city's batcher from taking them, which would lose their baked colours.
 */
export function drawFittings(parent: THREE.Object3D, list: readonly ArtPlacement[]): void {
  const count = new Map<string, number>();
  for (const p of list) count.set(p.model, (count.get(p.model) ?? 0) + 1);
  const corners = (model: string) => artParts(model).reduce((n, { geometry }) => n + geometry.getAttribute('position').count, 0);
  const many = new Set([...count].filter(([model, n]) => n > 3 && n * corners(model) > MANY).map(([model]) => model));
  placeArt(parent, list.filter((p) => many.has(p.model)), false);
  const byFinish = new Map<Finish, { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]>();
  for (const p of list) if (!many.has(p.model)) for (const { finish, geometry } of artParts(p.model, p.tint)) byFinish.set(finish, [...(byFinish.get(finish) ?? []), { geometry, matrix: p.matrix }]);
  const v = new THREE.Vector3();
  const turn = new THREE.Matrix3();
  for (const [finish, parts] of byFinish) {
    const total = parts.reduce((n, { geometry }) => n + geometry.getAttribute('position').count, 0);
    const position = new Float32Array(total * 3);
    const normal = new Int8Array(total * 4);
    const color = new Float32Array(total * 3);
    let i = 0;
    for (const { geometry, matrix } of parts) {
      const [p, n] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
      turn.getNormalMatrix(matrix);
      color.set(geometry.getAttribute('color').array as Float32Array, i * 3);
      for (let k = 0; k < p.count; k++, i++) {
        v.fromBufferAttribute(p, k).applyMatrix4(matrix).toArray(position, i * 3);
        v.fromBufferAttribute(n, k).applyMatrix3(turn).normalize().multiplyScalar(127).toArray(normal, i * 4);
      }
    }
    const joined = new THREE.BufferGeometry();
    joined.setAttribute('position', new THREE.BufferAttribute(position, 3));
    joined.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    joined.setAttribute('color', new THREE.BufferAttribute(color, 3));
    const mesh = new THREE.InstancedMesh(joined, artMaterial(finish), 1);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.name = 'room-fittings';
    mesh.userData.still = true;
    mesh.receiveShadow = finish !== 'glow';
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    parent.add(mesh);
  }
}

export const hasRoomArt = () => hasArt('room_run_skirting');

/** Hangs things on faces and collects them; `draw` puts the lot in `parent` */
export function createFitter(parent: THREE.Group, tint: Tint) {
  const list: ArtPlacement[] = [];
  const yawOf = (f: Face) => Math.atan2(f.nx, f.nz);
  /** The point `q` along a face and `off` out from it */
  const spot = (f: Face, q: number, off: number): [number, number] => (f.nz ? [q, f.at + f.nz * off] : [f.at + f.nx * off, q]);
  const add = (model: string, x: number, y: number, z: number, yaw = 0, scale?: [number, number, number], more?: Tint) => {
    if (hasArt(`room_${model}`)) list.push(placed(`room_${model}`, x, y, z, yaw, scale, more ? { ...tint, ...more } : tint));
  };
  const on = (f: Face, model: string, q: number, y: number, off = 0, scale?: [number, number, number], more?: Tint) => {
    const [x, z] = spot(f, q, off);
    add(model, x, y, z, yawOf(f), scale, more);
  };
  /** A moulding the length of a face, broken where a door reaches its height */
  const run = (f: Face, model: string, y: number, off = 0, more?: Tint) => {
    let at = f.q0;
    for (const [a, b] of [...f.doors.filter(([, , top]) => top > y), [f.q1, f.q1, 9] as const].sort((p, q) => p[0] - q[0])) {
      if (a - at > 0.05) on(f, `run_${model}`, (at + a) / 2, y, off, [a - at, 1, 1], more);
      at = Math.max(at, b);
    }
  };
  const free = (f: Face, q: number, y: number, w: number, h: number, gap = 0.1) =>
    q - w / 2 > f.q0 + 0.12 && q + w / 2 < f.q1 - 0.12 && !f.used.some(([a, b, c, d]) => q + w / 2 + gap > a && q - w / 2 - gap < b && y + h + gap / 2 > c && y - gap / 2 < d);
  /** The nearest free place to `q`, no more than `slack` away */
  const find = (f: Face, q: number, y: number, w: number, h: number, slack: number): number | null => {
    for (let d = 0; d <= slack; d += 0.15) for (const s of d ? [1, -1] : [1]) if (free(f, q + s * d, y, w, h)) return q + s * d;
    return null;
  };
  const take = (f: Face, q: number, y: number, w: number, h: number) => { f.used.push([q - w / 2, q + w / 2, y, y + h]); };
  const hang = (f: Face, name: string, q: number, slack = 1, off = 0, y = HUNG[name][2]): boolean => {
    const [w, h, , lift = 0] = HUNG[name];
    const spotAt = find(f, q, y, w, h, slack);
    if (spotAt === null) return false;
    take(f, spotAt, y, w, h);
    on(f, name, spotAt, y - lift, off);
    return true;
  };
  /** A framed print with its middle at eye height; a bare one is taped up */
  const picture = (f: Face, name: PrintName, q: number, slack = 1, framed = true, mid = 1.72, scale = 1): boolean => {
    const [pw, ph] = PRINTS[name].size.map((s) => s * scale);
    const [w, h] = framed ? [pw / 0.86, ph / 0.86] : [pw, ph];
    const spotAt = find(f, q, mid - h / 2, w, h, slack);
    if (spotAt === null) return false;
    take(f, spotAt, mid - h / 2, w, h);
    if (framed) on(f, 'frame', spotAt, mid - h / 2, 0, [w, h, 1]);
    const panel = printPanel(name, pw, ph);
    if (panel) {
      const [x, z] = spot(f, spotAt, framed ? 0.022 : 0.012);
      panel.position.set(x, mid, z);
      panel.rotation.y = yawOf(f);
      parent.add(panel);
    }
    return true;
  };
  return { add, on, run, hang, picture, spot, yawOf, free, take, find, draw: () => drawFittings(parent, list) };
}
export type Fitter = ReturnType<typeof createFitter>;
/** How high up the foot of a fitting hangs */
export const hungAt = (name: string): number => HUNG[name][2];

/** Marks the wall behind each piece of furniture as taken, and says which face a piece has its back to */
export function leanOn(faces: Face[], pieces: readonly Piece[]): Map<Piece, Face> {
  const backs = new Map<Piece, Face>();
  for (const p of pieces) {
    const { width, depth, height } = pieceSize(p);
    const yaw = ((p.turn ?? 0) * Math.PI) / 2;
    const [px, pz] = (p.turn ?? 0) % 2 ? [depth / 2, width / 2] : [width / 2, depth / 2];
    for (const f of faces) {
      const [across, along, reach, half] = f.nz ? [p.z, p.x, pz, px] : [p.x, p.z, px, pz];
      const gap = (across - f.at) * (f.nx + f.nz) - reach;
      if (gap < -0.25 || gap > 0.6 || along + half < f.q0 || along - half > f.q1) continue;
      f.used.push([along - half, along + half, 0, height + 0.16]);
      if (Math.round(Math.sin(yaw)) === f.nx && Math.round(Math.cos(yaw)) === f.nz) backs.set(p, f);
    }
  }
  return backs;
}
