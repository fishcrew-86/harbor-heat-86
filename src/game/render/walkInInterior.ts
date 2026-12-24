import * as THREE from 'three';
import { ceilingOf, DOOR_H, DOOR_W, INNER_T, solidRuns, WALL_T, walkInFrame, type WalkIn } from '../data/walkIns';
import type { BuildingDef } from '../data/types';
import { pieceSize } from '../data/furniture';
import { drawPieces, makePalette } from './furnitureMeshes';
import { createInteriorKit, type Draw, mergeStatic } from './interiorKit';
import { nearOnly } from './nearDetail';

/** How the buildings in data/walkIns.ts look: real walls with see-through windows round one furnished floor. */
const N = Math.PI;
/** [from, to, sill, head] along a wall */
type Hole = [number, number, number, number];
const GAP_H = 2.25;

const floorFace = ([a, b]: [string, string], boards: boolean): Draw => (ctx, w, h) => {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  if (!boards) {
    ctx.fillRect(0, 0, w / 2, h / 2);
    ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    return;
  }
  for (let i = 0; i < 8; i += 2) ctx.fillRect((i * w) / 8, 0, w / 8, h);
  ctx.fillStyle = 'rgba(30,18,10,0.35)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect((i * w) / 8, 0, 1.5, h);
    ctx.fillRect((i * w) / 8, ((i * 37) % 100) * h * 0.01, w / 8, 1.5);
  }
};

const windowsAlong = (len: number): Hole[] => {
  const n = Math.max(1, Math.floor(len / 5.5));
  return Array.from({ length: n }, (_, i): Hole => {
    const mid = ((i + 0.5) / n - 0.5) * len;
    return [mid - 0.85, mid + 0.85, 1.05, 2.4];
  });
};

/** Small paintings for over the sofas and beds: a sunset sea, a sailing boat, hills, a bold 1980s print */
const PAINTINGS: Draw[] = [
  (ctx, w, h) => {
    ['#f3b562', '#e8804e', '#b9506a', '#2f5674', '#234560'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0, (h * i) / 5, w, h / 5 + 1); });
    ctx.fillStyle = '#fbe6a8';
    ctx.beginPath(); ctx.arc(w * 0.62, h * 0.58, h * 0.13, Math.PI, 0); ctx.fill();
  },
  (ctx, w, h) => {
    ctx.fillStyle = '#b8d3da'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3f7388'; ctx.fillRect(0, h * 0.66, w, h * 0.34);
    ctx.fillStyle = '#f5efe0'; ctx.beginPath(); ctx.moveTo(w * 0.5, h * 0.12); ctx.lineTo(w * 0.5, h * 0.62); ctx.lineTo(w * 0.7, h * 0.62); ctx.fill();
    ctx.fillStyle = '#c8503c'; ctx.beginPath(); ctx.moveTo(w * 0.48, h * 0.2); ctx.lineTo(w * 0.48, h * 0.62); ctx.lineTo(w * 0.34, h * 0.62); ctx.fill();
    ctx.fillStyle = '#5a3a28'; ctx.fillRect(w * 0.32, h * 0.65, w * 0.38, h * 0.08);
  },
  (ctx, w, h) => {
    ctx.fillStyle = '#e9dcb8'; ctx.fillRect(0, 0, w, h);
    ['#9db08a', '#6f8f6a', '#48694c'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(w * (0.2 + i * 0.32), h * (1.02 + i * 0.05), w * 0.42, h * (0.5 - i * 0.06), 0, 0, 7); ctx.fill(); });
  },
  (ctx, w, h) => {
    ctx.fillStyle = '#f1ebdc'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e2587a'; ctx.beginPath(); ctx.arc(w * 0.36, h * 0.46, h * 0.26, 0, 7); ctx.fill();
    ctx.fillStyle = '#2f9a9a'; ctx.fillRect(w * 0.46, h * 0.3, w * 0.34, h * 0.16);
    ctx.fillStyle = '#e8b23c'; ctx.beginPath(); ctx.moveTo(w * 0.5, h * 0.86); ctx.lineTo(w * 0.66, h * 0.52); ctx.lineTo(w * 0.82, h * 0.86); ctx.fill();
  },
];

/** The ground floor and, for a house, the walls to the eaves. sceneBuilder draws everything above and the signs */
export function dressWalkIn(outer: THREE.Group, b: BuildingDef, spec: WalkIn): void {
  const group = new THREE.Group();
  const f = walkInFrame(spec.door, b);
  group.rotation.y = f.yaw;
  outer.add(group);
  const room = nearOnly(new THREE.Group(), 50);
  group.add(room);
  const shell = createInteriorKit(group);
  const kit = createInteriorKit(room);
  const m = makePalette(kit, spec.look, b.name);
  const { W, D } = f;
  const ceil = ceilingOf(b);
  const house = Boolean(b.houseRoof);
  const outside = shell.std(b.color, house ? 0.91 : 0.84);
  const plinth = shell.std(0x3a3e45, 0.88);
  const top = house ? b.height : ceil + 0.05;
  const paper = kit.std(spec.look.wall, 0.9);
  const casing = kit.std(0xe6ddc8, 0.75);
  const dado = kit.std(spec.look.wall, 0.8);
  dado.color.multiplyScalar(0.72);

  const wall = (k: typeof kit, mat: THREE.Material, len: number, holes: Hole[], t: number, top: number, out: number, side: 0 | 1 | 2 | 3, glazed: boolean) => {
    const [s, c] = [[0, -1], [-1, 0], [0, 1], [1, 0]][side];
    const put = (what: THREE.Material, a: number, z: number, y0: number, y1: number, thick: number) => {
      if (z - a < 0.01 || y1 - y0 < 0.01) return;
      const mid = (a + z) / 2;
      const o = k.box(what, s ? thick : z - a, y1 - y0, s ? z - a : thick, s ? s * out : mid, (y0 + y1) / 2, s ? mid : c * out);
      o.castShadow = what !== m.glass;
    };
    let at = -len / 2;
    for (const [a, z, sill, head] of holes) {
      put(mat, at, a, 0, top, t);
      put(mat, a, z, 0, sill, t);
      put(mat, a, z, head, top, t);
      if (glazed && sill > 0) {
        put(m.glass, a, z, sill, head, 0.03);
        for (const [p, q, y0, y1] of [[a - 0.09, a + 0.015, sill - 0.09, head + 0.09], [z - 0.015, z + 0.09, sill - 0.09, head + 0.09], [a, z, sill - 0.09, sill + 0.015], [a, z, head - 0.015, head + 0.09]]) put(casing, p, q, y0, y1, t + 0.1);
        const panes = Math.max(2, Math.round((z - a) / 1.6));
        for (let i = 1; i < panes; i++) put(casing, a + ((z - a) * i) / panes - 0.03, a + ((z - a) * i) / panes + 0.03, sill, head, 0.08);
      }
      at = z;
    }
    put(mat, at, len / 2, 0, top, t);
  };
  // a house has a window either side of its door; a shop or office has glass to the corners
  const edge = house ? 3.7 : W / 2 - 0.8;
  const [sill, head] = house ? [1.05, 2.4] : [0.8, 2.9];
  const beside = DOOR_W / 2 + (house ? 0.2 : 0.5);
  const front: Hole[] = [[-edge, -beside, sill, head], [-DOOR_W / 2, DOOR_W / 2, 0, DOOR_H], [beside, edge, sill, head]];
  const [sides, rear] = house ? [windowsAlong(D), windowsAlong(W)] : [[], []];
  const holes: [number, Hole[], number][] = [[W, front, D / 2], [D - WALL_T * 2, sides, W / 2], [W, rear, D / 2], [D - WALL_T * 2, sides, W / 2]];
  holes.forEach(([len, cut, out], i) => {
    const side = i as 0 | 1 | 2 | 3;
    wall(shell, outside, len, cut, WALL_T, top, out - WALL_T / 2, side, true);
    if (!house) wall(shell, plinth, len + (i % 2 ? WALL_T * 2 : 0.14), cut.map(([a, z, s]): Hole => [a, z, Math.min(s, 0.78), 0.8]), 0.1, 0.8, out + 0.03, side, false);
    wall(kit, paper, len - (i % 2 ? 0 : WALL_T * 2), cut, 0.03, ceil, out - WALL_T - 0.015, side, false);
  });

  const map = kit.paint(floorFace(spec.look.floor, Boolean(spec.look.boards)), 256, 256);
  if (map) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(W / 2, D / 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - WALL_T * 2, D - WALL_T * 2), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
    floor.rotation.x = -N / 2;
    floor.position.y = 0.1; // over the 8 cm pavement that runs in under some buildings
    floor.receiveShadow = true;
    room.add(floor);
  }
  // panelling to waist height, a rail over it, and curtains at every window
  const curtain = m.seat;
  holes.forEach(([len, cut, out], i) => {
    const [s, c] = [[0, -1], [-1, 0], [0, 1], [1, 0]][i];
    const put = (mat: THREE.Material, a: number, z: number, y0: number, y1: number, thick: number, inset: number) =>
      kit.box(mat, s ? thick : z - a, y1 - y0, s ? z - a : thick, s ? s * (out - inset) : (a + z) / 2, (y0 + y1) / 2, s ? (a + z) / 2 : c * (out - inset));
    const doors = cut.filter(([, , sill]) => sill === 0);
    const ends = len / 2 - (i % 2 ? 0 : WALL_T);
    for (const [a, z] of doors.length ? [[-ends, doors[0][0]], [doors[0][1], ends]] : [[-ends, ends]]) {
      put(dado, a, z, 0.07, 0.92, 0.03, WALL_T + 0.04);
      put(casing, a, z, 0.92, 0.98, 0.06, WALL_T + 0.05);
      put(casing, a, z, 0.07, 0.2, 0.05, WALL_T + 0.06);
    }
    if (house) for (const [a, z, sill, head] of cut) if (sill > 0) {
      put(m.trim, a - 0.22, z + 0.22, head + 0.16, head + 0.2, 0.04, WALL_T + 0.12);
      for (const [p, q] of [[a - 0.2, a + 0.2], [z - 0.2, z + 0.2]]) put(curtain, p, q, sill - 0.12, head + 0.17, 0.07, WALL_T + 0.1);
    }
  });
  // rugs before the sofas and under the beds, and a picture over anything that stands against a bare wall
  let hung = b.id.length + Number(b.id.replace(/\D/g, ''));
  for (const p of spec.pieces) {
    const yaw = ((p.turn ?? 0) * N) / 2;
    const [fx, fz] = [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))];
    const { depth } = pieceSize(p);
    if (p.kind === 'bed' || (p.kind === 'sofa' && house)) {
      const reach = p.kind === 'sofa' ? 1.5 : 0.7;
      const [w, d] = p.kind === 'sofa' ? [3, 2.2] : [2.5, 2];
      const [x, z] = [p.x + fx * reach, p.z + fz * reach];
      const [halfX, halfZ] = [Math.min(fx ? d / 2 : w / 2, W / 2 - 0.45 - Math.abs(x)), Math.min(fx ? w / 2 : d / 2, D / 2 - 0.45 - Math.abs(z))];
      kit.box(m.seat, halfX * 2, 0.012, halfZ * 2, x, 0.078, z);
      kit.box(m.top, halfX * 2 - 0.3, 0.012, halfZ * 2 - 0.3, x, 0.082, z);
      kit.box(m.seat, halfX * 2 - 0.5, 0.012, halfZ * 2 - 0.5, x, 0.086, z);
    }
    if (!['sofa', 'bed', 'piano', 'files', 'desk'].includes(p.kind)) continue;
    const [bx, bz] = [p.x - fx * (depth / 2 + 0.02), p.z - fz * (depth / 2 + 0.02)];
    const side = [[0, -1], [-1, 0], [0, 1], [1, 0]].findIndex(([sx, sz]) => sx === -fx && sz === -fz);
    const along = fx ? p.z : p.x;
    const onOuter = Math.abs(fx ? p.x : p.z) + depth / 2 > (fx ? W : D) / 2 - WALL_T - 0.4;
    if (onOuter && holes[side][1].some(([a, z]) => along + 0.65 > a - 0.25 && along - 0.65 < z + 0.25)) continue;
    const art = PAINTINGS[hung++ % PAINTINGS.length];
    kit.box(m.wood, fx ? 0.05 : 1.12, 0.82, fx ? 1.12 : 0.05, bx, 1.78, bz);
    kit.face(art, 1, 0.7, bx + fx * 0.03, 1.78, bz + fz * 0.03, yaw);
  }
  kit.box(m.cream, W - WALL_T * 2, 0.06, D - WALL_T * 2, 0, ceil + 0.03, 0);
  for (const w of spec.walls) {
    const put = (mat: THREE.Material, a: number, z: number, y0: number, y1: number, t: number) =>
      kit.box(mat, w.along === 'x' ? z - a : t, y1 - y0, w.along === 'x' ? t : z - a, w.along === 'x' ? (a + z) / 2 : w.at, (y0 + y1) / 2, w.along === 'x' ? w.at : (a + z) / 2);
    for (const [a, z] of solidRuns(w)) {
      put(paper, a, z, 0, ceil, INNER_T);
      put(dado, a, z, 0.07, 0.92, INNER_T + 0.03);
      put(casing, a, z, 0.92, 0.98, INNER_T + 0.07);
      put(casing, a, z, 0.07, 0.2, INNER_T + 0.06);
    }
    for (const [a, z] of w.gaps ?? []) {
      put(paper, a, z, GAP_H, ceil, INNER_T);
      for (const [p, q, y0] of [[a, a + 0.07, 0.07], [z - 0.07, z, 0.07], [a, z, GAP_H - 0.07]]) put(casing, p, q, y0, GAP_H, INNER_T + 0.08);
    }
  }
  for (const [x, z] of spec.lamps) {
    if (house) kit.cyl(m.lamp, 0.24, 0.12, x, ceil - 0.08, z, 'y', 14);
    else {
      kit.box(m.dark, 1.5, 0.08, 0.36, x, ceil - 0.04, z);
      kit.box(m.lamp, 1.4, 0.05, 0.26, x, ceil - 0.1, z);
    }
    kit.light(spec.look.light, house ? 13 : 15, house ? 12 : 13, x, ceil - 0.95, z);
  }
  // the front step, the path light and a hood over the doors
  // (short at a shop, whose door opens straight onto the pavement)
  const step = house ? 1.3 : 0.6;
  shell.box(shell.std(0xa49d8e, 0.94), DOOR_W + 0.7, 0.1, step, 0, 0.05, -D / 2 - 0.03 - step / 2);
  shell.box(shell.std(0x4c4038, 0.88), DOOR_W + 0.8, 0.14, 1.1, 0, DOOR_H + 0.28, -D / 2 - 0.5).castShadow = true;
  shell.box(m.lamp, 0.34, 0.08, 0.34, 0, DOOR_H + 0.17, -D / 2 - 0.55);
  shell.light(0xffd9a0, house ? 5 : 8, house ? 8 : 10, 0, 2.6, -D / 2 - 1.3);
  drawPieces(room, spec.pieces, m);
  mergeStatic(room, m.glass);
  // 56 of these rooms: the city's batcher joins what shares a finish, so give everything one of three. No shadows
  // either, as the sun never gets past the roof
  room.traverse((o) => {
    if (o !== room) delete o.userData.nearRange;
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    o.receiveShadow = true;
    if (o instanceof THREE.InstancedMesh) return; // shared art materials
    const mat: unknown = o.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.map || mat.transparent) return;
    [mat.roughness, mat.metalness] = mat.metalness > 0 ? [0.44, 0.3] : [mat.roughness < 0.65 ? 0.55 : 0.85, 0];
  });
  mergeStatic(group, m.glass);
}
