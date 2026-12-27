import * as THREE from 'three';
import { modules } from './furnitureArt';
import { createInteriorKit } from './interiorKit';
import { nearOnly } from './nearDetail';
import { createFitter, face, hasRoomArt, leanOn, type Face } from './roomArt';
import type { Piece } from '../data/furniture';
import { floorMap, FLOORS, FLUTES, mapToMetres, shadeMap, SHADES, type FloorPattern, type Shade } from './roomPatterns';
import type { PrintName } from './roomPrints';

/** Panelling, mouldings and fittings for the towers' lobbies and top floors, in the tower's own frame (street at -z). */
type Kit = ReturnType<typeof createInteriorKit>;
export interface TowerTones { wood: number; trim: number; seat: number; wall: number; core: number }
interface Floor {
  tones: TowerTones; W: number; D: number; ceiling: number; cabZ: number;
  /** Half the width of the elevator block, and how far it reaches either side of `cabZ` */
  core: { half: number; front: number; back: number };
  lobby: boolean;
  columns?: [x: number, z: number, half: number][];
  pieces: readonly Piece[];
  /** Wall already covered: which wall, then from, to, bottom and top */
  covered?: ['left' | 'right' | 'back', number, number, number, number][];
  prints: PrintName[];
  lamps: [number, number][];
}

const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

export function fitOutTower(group: THREE.Group, o: Floor): void {
  if (!hasRoomArt()) return;
  const room = nearOnly(new THREE.Group(), 60);
  group.add(room);
  const { tones: t, W, D, ceiling, cabZ, core } = o;
  const stone = shade(t.core, 0.93);
  const art = createFitter(room, { casing: stone, casing_dark: shade(t.core, 0.68), wood: t.wood, wood_dark: shade(t.wood, 0.66), trim: t.trim, fabric: t.seat, fabric_dark: shade(t.seat, 0.68), paint: shade(t.wood, 0.8), paint_dark: shade(t.wood, 0.5) });
  const [z0, z1] = [cabZ - core.front, cabZ + core.back];
  const sides = [face(1, 0, core.half, z0, z1), face(-1, 0, -core.half, z0, z1)];
  const behind = face(0, 1, z1, -core.half, core.half);
  const bank = face(0, -1, z0, -core.half, core.half);
  bank.doors.push([-1, 1, 2.72]);
  bank.used.push([-1.7, 1.7, 0, ceiling]);
  const outer: Face[] = [];
  if (o.lobby) {
    // the two staff cars, and the name over the bank
    for (const s of [-1, 1]) { bank.used.push([s * 4.3 - 1.1, s * 4.3 + 1.1, 0, 3.4]); bank.doors.push([s * 4.3 - 1.05, s * 4.3 + 1.05, 2.9]); }
    bank.used.push([-3.4, 3.4, 3.6, 4.8]);
    const left = face(1, 0, -W / 2 + 0.475, 0.05, D / 2 - 0.48);
    const right = face(-1, 0, W / 2 - 0.475, 0.05, D / 2 - 0.48);
    const back = face(0, -1, D / 2 - 0.475, -W / 2 + 0.48, W / 2 - 0.48);
    for (const [name, a, b, y0, y1] of o.covered ?? []) ({ left, right, back })[name].used.push([a, b, y0, y1]);
    outer.push(left, right, back);
    // the street wall and the glazed ends of the side walls only take a skirting, a cornice and what fits by the doors
    const street = face(0, 1, -D / 2 + 0.41, -W / 2 + 0.41, W / 2 - 0.41);
    street.doors.push([-2.2, 2.2, 3.4]);
    for (const [f, off] of [[street, 0.05], [face(1, 0, -W / 2 + 0.41, -D / 2 + 0.41, 0.05), 0.05], [face(-1, 0, W / 2 - 0.41, -D / 2 + 0.41, 0.05), 0.05]] as const) { art.run(f, 'skirting', 0.08, off); art.run(f, 'cornice', ceiling - 0.08); }
    art.on(street, 'exit', 0, 3.52);
    for (const s of [-1, 1]) { art.on(street, s < 0 ? 'extinguisher' : 'noticeboard', s * 3.1, s < 0 ? 0.7 : 1.25, 0.05); art.on(street, 'sconce', s * 3.1, 2.5); }
    for (const s of [-1, 1]) art.on(bank, 'callplate', s * 2.92, 1.12);
  }
  const all = [...sides, behind, bank, ...outer];
  leanOn(all, o.pieces);

  // the elevator block stands between the lamps: a facing that gives off a little of its own colour keeps it from going black
  const facing = createInteriorKit(room).std(t.core, 0.85);
  facing.emissive.copy(facing.color);
  facing.emissiveIntensity = 0.2;
  for (const f of [...sides, behind]) {
    // flat, as the end of a thin board shows as a broken line down the corner
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(f.q1 - f.q0, ceiling - 1.2), facing);
    const [x, z] = art.spot(f, (f.q0 + f.q1) / 2, 0.005);
    mesh.position.set(x, (ceiling + 1.2) / 2, z);
    mesh.rotation.y = art.yawOf(f);
    room.add(mesh);
  }

  // flutes as one see-through sheet over each pilaster: its texture blurs evenly with distance where thin strips flicker
  const flutes: THREE.Matrix4[] = [];
  const flute = (f: Face, q: number, y0: number, y1: number, w: number, out: number) => {
    const [x, z] = art.spot(f, q, out + 0.004);
    flutes.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (y0 + y1) / 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), art.yawOf(f)), new THREE.Vector3(w, y1 - y0, 1)));
  };
  const foot = 0.08;
  const railAt = 1.19;
  let n = 0;
  let print = 0;
  for (const f of all) {
    const top = ceiling - 0.06;
    art.run(f, 'skirting', foot);
    art.run(f, 'rail', railAt);
    art.run(f, 'cornice', top);
    // raised panels under the rail, between the doors
    let at = f.q0 + 0.06;
    for (const [a, b] of [...[...f.doors].sort((p, q) => p[0] - q[0]), [f.q1 - 0.06, f.q1]]) {
      const len = a - at;
      if (len > 0.5) {
        const { at: mids, stretch } = modules(len, 1.05);
        for (const q of mids) art.on(f, 'panel', at + len / 2 + q, 0.17, 0, [stretch * 1.02, 1.2, 1]);
      }
      at = Math.max(at, b);
    }
    // pilasters at the ends and evenly between, wherever the wall is clear from floor to ceiling
    const len = f.q1 - f.q0;
    const bays = Math.max(1, Math.round((len - 0.6) / 3.7));
    if (len > 2.4) for (let i = 0; i <= bays; i++) {
      const q = f.q0 + 0.4 + ((len - 0.8) * i) / bays;
      if (!art.free(f, q, 0.1, 0.5, ceiling - 0.2, 0.02)) continue;
      art.take(f, q, 0, 0.54, ceiling);
      art.on(f, 'pilaster_foot', q, foot);
      art.on(f, 'pilaster', q, foot + 0.18, 0, [1, top - 0.36 - foot, 1]);
      flute(f, q, foot + 0.2, top - 0.2, 0.42, 0.07);
      art.on(f, 'pilaster_head', q, top);
    }
    const slots = Math.max(1, Math.floor(len / 1.85));
    const extras = ['sconce', 'print', 'sconce', o.lobby ? 'payphone' : 'phone', 'sconce', 'print', 'sconce', 'clock', 'sconce', 'print', 'sconce', 'extinguisher'];
    for (let i = 0; i < slots; i++) for (let tries = 0; tries < 4; tries++) {
      const name = extras[n++ % extras.length];
      const q = f.q0 + ((i + 0.5) * len) / slots;
      if (name === 'print' ? art.picture(f, o.prints[print++ % o.prints.length], q, 0.6, true, 2.15, 1.15) : art.hang(f, name, q, 0.6, 0.045)) break;
    }
    for (let q = f.q0 + 1; q < f.q1; q += 6) art.hang(f, 'socket', q, 0.8, 0.012, 0.2);
    if (len > 6) art.hang(f, 'grille', (f.q0 + f.q1) / 2, 3, 0, ceiling - 0.85);
  }
  // fluted facings on the columns, wide enough to meet at the corners
  for (const [x, z, r] of o.columns ?? []) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const f = face(nx, nz, (nx ? x : z) + (nx + nz) * r, (nx ? z : x) - r, (nx ? z : x) + r);
    art.on(f, 'pilaster', (f.q0 + f.q1) / 2, 0.28, 0, [(r * 2 + 0.028) / 0.42, ceiling - 0.62, 0.2], { wood: stone });
    flute(f, (f.q0 + f.q1) / 2, 0.28, ceiling - 0.34, r * 1.7, 0.014);
  }
  o.lamps.forEach(([x, z], i) => { const k = x > 0 ? -1 : 1; art.add(['vent', 'sprinkler', 'smoke'][i % 3], x + k * 0.2, ceiling - 0.055, z + (i % 2 ? 1.5 : -1.5)); });
  art.add('mat_rubber', 0, o.lobby ? 0.1 : 0.09, o.lobby ? -D / 2 + 1.4 : -D / 2 + 1.1);
  art.draw();
  const map = FLUTES();
  if (map && flutes.length) {
    const sheet = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }), flutes.length);
    flutes.forEach((m, i) => sheet.setMatrixAt(i, m));
    sheet.computeBoundingSphere();
    room.add(sheet);
  }
}

/** A ceiling slab with a shared pattern, softly lit by itself so it isn't black between the lamps */
export function patternedCeiling(kit: Kit, name: Shade, color: number, w: number, d: number, thick: number, y: number, glow = 0.16): void {
  const mat = kit.std(color, 0.9);
  const map = shadeMap(name);
  if (map) Object.assign(mat, { map, emissiveMap: map, emissive: mat.color.clone(), emissiveIntensity: glow });
  mapToMetres([kit.box(mat, w, thick, d, 0, y, 0)], SHADES[name].size as [number, number]);
}

/** A tiled floor `w` x `d`; the pattern is drawn a half larger than in a shop */
export function towerTiles(group: THREE.Group, pattern: FloorPattern, colors: [string, string], w: number, d: number, y: number): void {
  const map = floorMap(pattern, ...colors);
  if (!map) return;
  const geo = new THREE.PlaneGeometry(w, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const size = FLOORS[pattern].size * 1.5;
  for (let i = 0; i < 4; i++) uv.setXY(i, ((uv.getX(i) - 0.5) * w) / size, ((uv.getY(i) - 0.5) * d) / size);
  const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.42 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = y;
  floor.receiveShadow = true;
  group.add(floor);
}
