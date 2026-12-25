import * as THREE from 'three';
import { artParts, hasArt, type ArtPlacement, type Tint } from './artModels';
import { createInteriorKit } from './interiorKit';
import { nearOnly } from './nearDetail';
import { createFitter, drawFittings, hasRoomArt, placed, type Face, type Fitter } from './roomArt';
import type { PrintName } from './roomPrints';
import { describeSurface } from './surfaceHints';

/**
 * Brings the hand-dressed shops up to the detail of the walk-in rooms: bevelled boxes, Blender models from
 * art/baku/furniture_work.js for shelves, counters and curtains, panels on every bare cabinet side, and fittings on the
 * free wall. Without the models everything falls back to the plain shapes. Nothing here is solid.
 */
type Vec3 = [number, number, number];
export type StockKind = 'tin' | 'box' | 'bottle';

const shapes = new Map<string, THREE.BufferGeometry>();
/** A box with its edges cut off by `c`: 44 flat faces, so its corners catch the light */
function bevelled(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const key = [w, h, d, c].map((v) => v.toFixed(4)).join();
  const known = shapes.get(key);
  if (known) return known;
  const half = [w / 2, h / 2, d / 2];
  /** The corner towards `s`, on the face that looks along `axis` */
  const at = (s: number[], axis: number) => new THREE.Vector3(...(half.map((v, i) => s[i] * (i === axis ? v : v - c)) as Vec3));
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, e: THREE.Vector3) => {
    const n = b.clone().sub(a).cross(e.clone().sub(a)).normalize();
    const out = n.dot(a) > 0;
    if (!out) n.negate();
    for (const p of out ? [a, b, e] : [a, e, b]) {
      position.push(p.x, p.y, p.z);
      normal.push(n.x, n.y, n.z);
      uv.push(p.x / w + 0.5, p.y / h + 0.5);
    }
  };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, e: THREE.Vector3, f: THREE.Vector3) => { tri(a, b, e); tri(a, e, f); };
  for (let axis = 0; axis < 3; axis++) {
    const [p, q] = [(axis + 1) % 3, (axis + 2) % 3];
    for (const s of [-1, 1]) {
      const corner = (i: number, j: number) => { const v = [0, 0, 0]; v[axis] = s; v[p] = i; v[q] = j; return v; };
      quad(at(corner(-1, -1), axis), at(corner(1, -1), axis), at(corner(1, 1), axis), at(corner(-1, 1), axis));
      for (const t of [-1, 1]) quad(at(corner(t, -1), axis), at(corner(t, 1), axis), at(corner(t, 1), p), at(corner(t, -1), p));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shapes.set(key, g);
  return g;
}

export const darker = (color: number, k = 0.76): number =>
  [16, 8, 0].reduce((sum, shift) => sum | (Math.min(255, Math.round(((color >> shift) & 255) * k)) << shift), 0);

const TINS = [{ stock_a: 0xb8332a, stock_b: 0xe3b13a, stock_c: 0x2f6f78 }, { stock_a: 0x4f8a48, stock_b: 0xd9742c, stock_c: 0x24507e }] as const;
const GLASS = [{ stock_a: 0x8a4a1c, stock_b: 0x2f5a34, stock_c: 0xc98a2e }, { stock_a: 0x5a2430, stock_b: 0x9fc4bc, stock_c: 0x3c6f86 }] as const;

export interface Display {
  /** The middle of the unit, its length along the wall, its depth and height, and the way its front faces */
  x: number; z: number; len: number; deep: number; h: number; yaw: number;
  y?: number;
  /** What stands on each shelf, from the top down */
  kinds: readonly StockKind[];
  color: number; trim: number;
  /** Shelves on both sides, as in the middle of a shop */
  both?: boolean;
  /** Glass doors over the front, this many */
  doors?: number;
  /** What closes the ends: a panel, a pegboard of packets, or a drinks cabinet's steel */
  ends?: 'panel' | 'pegs' | 'steel';
  seed?: number;
}

const filled = new Map<THREE.Material, THREE.Material>();
/** An art-library finish that gives off `fill` of its own painted colours. One copy for all the shops, which share the amount */
function selfLit(material: THREE.Material, fill: number): THREE.Material {
  if (!(material instanceof THREE.MeshStandardMaterial)) return material;
  let own = filled.get(material);
  if (!own) {
    own = material.clone();
    const before = own.onBeforeCompile, key = own.customProgramCacheKey();
    own.onBeforeCompile = (shader, renderer) => {
      before.call(own, shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${fill.toFixed(3)};`);
    };
    describeSurface(own, { fill }, before);
    own.customProgramCacheKey = () => `${key}|shop-fill-${fill}`;
    filled.set(material, own);
  }
  return own;
}

/** `fill` is how much of its own colour everything gives off, for rooms whose lamps are kept short. Boxes can be left out, where some stand outdoors */
export function createShopArt(group: THREE.Group, fill: number, boxesToo = true) {
  const plain = createInteriorKit(group);
  const ready = hasRoomArt() && hasArt('shop_counter');
  const colors = new Map<THREE.Material, number>();
  const list: ArtPlacement[] = [];
  /** Walls, floors and ceilings: they don't count as standing in front of anything */
  const shell = new Set<THREE.Object3D>();
  const bodies: { mesh: THREE.Mesh; mat: THREE.Material }[] = [];

  const std = (color: number, roughness: number, metalness = 0) => {
    const m = plain.std(color, roughness, metalness);
    m.flatShading = true;
    if (boxesToo && ready) { m.emissive.copy(m.color); m.emissiveIntensity = fill; }
    colors.set(m, color);
    return m;
  };
  /** The colour a material was asked for, for tinting a model to match */
  const hex = (m: THREE.Material): number => colors.get(m) ?? 0x8a8f90;
  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = plain.box(mat, w, h, d, x, y, z);
    const thin = Math.min(w, h, d);
    if (thin >= 0.045) (m as THREE.Mesh).geometry = bevelled(w, h, d, Math.min(0.018, thin * 0.16));
    if (h >= 0.55 && Math.min(w, d) >= 0.35 && Math.max(w, d) < 9 && y - h / 2 < 0.4 && colors.has(mat)) bodies.push({ mesh: m, mat });
    return m;
  };
  /** One copy of a model. False when it isn't there, so the caller can draw its plain shape */
  const put = (model: string, x: number, y: number, z: number, yaw = 0, scale: Vec3 | number = 1, tint?: Tint): boolean => {
    if (!ready || !hasArt(model)) return false;
    list.push(placed(model, x, y, z, yaw, typeof scale === 'number' ? [scale, scale, scale] : scale, tint));
    return true;
  };
  /** Models `bay` metres long end to end over `len`, stretched to fit. `out` is how far in front of the line they stand; `scaled` is for models built as long as their bay */
  const row = (model: string, x: number, y: number, z: number, yaw: number, len: number, { out = 0, h = 1, d = 1, tint, bay = 1, scaled = false }: { out?: number; h?: number; d?: number; tint?: Tint; bay?: number; scaled?: boolean } = {}): boolean => {
    const n = Math.max(1, Math.round(len / bay));
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * len;
      if (!put(model, x + u * c + out * s, y, z - u * s + out * c, yaw, [len / n / (scaled ? bay : 1), h, d], tint)) return false;
    }
    return true;
  };

  /** A shelf unit with real stock on it */
  const display = ({ x, z, len, deep, h, yaw, y = 0.06, kinds, color, trim, both = false, doors = 0, ends = 'panel', seed = 0 }: Display): boolean => {
    if (!ready) return false;
    const [c, s] = [Math.round(Math.cos(yaw)), Math.round(Math.sin(yaw))];
    /** `u` along the unit, `v` out of its front */
    const spot = (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c];
    const part = (mat: THREE.Material, w: number, ph: number, d: number, u: number, py: number, v: number) => {
      const [px, pz] = spot(u, v);
      const [a, b] = s ? [d, w] : [w, d];
      (plain.box(mat, a, ph, b, px, py, pz) as THREE.Mesh).geometry = bevelled(a, ph, b, Math.min(0.012, Math.min(w, ph, d) * 0.2));
    };
    const body = std(color, 0.8);
    const back = doors ? plain.glow(0xb9d3da, 0xcfe8f0, 0.3, 0.42) : std(darker(color, 0.62), 0.9); // a cooler is lit from inside
    const lip = std(trim, 0.6);
    const front = deep / 2;
    const reach = both ? front - 0.03 : Math.min(deep - 0.05, 0.42);
    const rows = kinds.length;
    const [low, high] = [y + 0.12, y + h - 0.05];
    const pitch = (high - low) / rows;
    part(std(0x2a2826, 0.8), len - 0.06, 0.1, deep - 0.08, 0, y + 0.05, -0.02);
    part(body, len, 0.05, deep, 0, y + h - 0.025, 0);
    part(back, len - 0.04, h - 0.12, both ? 0.04 : deep - reach, 0, y + h / 2 + 0.03, both ? 0 : -reach / 2);
    for (const e of [-1, 1]) part(body, 0.04, h - 0.02, deep, e * (len / 2 - 0.02), y + h / 2, 0);
    for (const side of both ? [1, -1] : [1]) for (let j = 0; j < rows; j++) {
      const at = low + j * pitch;
      part(body, len - 0.08, 0.024, reach, 0, at - 0.012, side * (front - reach / 2 - 0.012));
      if (!doors) part(lip, len - 0.08, 0.045, 0.014, 0, at - 0.012, side * (front - 0.004));
      const kind = kinds[rows - 1 - j];
      const [model, tall] = kind === 'tin' ? ['shop_tins', 0.26] : kind === 'box' ? ['shop_boxes', 0.27] : ['shop_bottles', 0.29];
      row(model as string, x, at, z, yaw + (side < 0 ? Math.PI : 0), len - 0.1, {
        out: front - (doors ? 0.17 : 0.1), h: Math.min(1.35, (pitch * 0.84) / (tall as number)), tint: (kind === 'bottle' ? GLASS : TINS)[(seed + j + (side < 0 ? 1 : 0)) % 2],
      });
    }
    for (let i = 0; i < doors; i++) {
      const [px, pz] = spot(((i + 0.5) / doors - 0.5) * (len - 0.04), front - 0.05);
      put('shop_cool_door', px, y + 0.1, pz, yaw, [(len - 0.04) / doors, h - 0.14, 1]);
    }
    for (const e of [-1, 1]) {
      const [px, pz] = spot((e * len) / 2, 0);
      const model = { pegs: 'shop_pegs', steel: 'shop_steel_side', panel: 'shop_side' }[ends];
      put(model, px, y, pz, yaw + (e * Math.PI) / 2, [deep, h, ends === 'panel' ? 0.6 : 1], { ...TINS[seed % 2], paint: color, paint_dark: darker(color), trim });
    }
    return true;
  };

  const reachOf = (p: ArtPlacement) => {
    const all = new THREE.Box3();
    for (const { geometry } of artParts(p.model, p.tint)) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      all.union(geometry.boundingBox!);
    }
    return all.applyMatrix4(p.matrix);
  };

  /**
   * Closes the plain sides of every cabinet that stands clear of the walls and has nothing on them, hangs fittings where
   * the walls are free, and draws the models. Call it once, when all else is in place.
   */
  const finish = (faces: Face[], tint: Tint, hang: (art: Fitter) => void): void => {
    if (!ready) return;
    group.updateMatrixWorld(true);
    const home = group.matrixWorld.clone().invert();
    const things: { o?: THREE.Object3D; b: THREE.Box3 }[] = group.children.filter((o) => !shell.has(o) && !(o instanceof THREE.Light))
      .map((o) => ({ o, b: new THREE.Box3().setFromObject(o).applyMatrix4(home) }));
    things.push(...list.map((p) => ({ b: reachOf(p) })));
    for (const { mesh, mat } of bodies) {
      if (mesh.parent !== group || mesh.rotation.y) continue;
      const own = things.find(({ o }) => o === mesh)!.b;
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [side, across] = nx ? (['x', 'z'] as const) : (['z', 'x'] as const);
        const n = nx + nz;
        const at = n > 0 ? own.max[side] : own.min[side];
        const mid = (own.min[across] + own.max[across]) / 2;
        // its back is to a wall
        if (faces.some((f) => f.nx === -nx && f.nz === -nz && Math.abs(f.at - at) < 0.2 && mid > f.q0 && mid < f.q1)) continue;
        const slab = own.clone();
        slab.min[side] = Math.min(at, at + n * 0.05);
        slab.max[side] = Math.max(at, at + n * 0.05);
        const taken = things.some(({ o, b }) => {
          if (o === mesh || !b.intersectsBox(slab)) return false;
          const shared = b.clone().intersect(slab);
          return (shared.max[across] - shared.min[across]) * (shared.max.y - shared.min.y) > 0.03;
        });
        if (taken) continue;
        const color = hex(mat);
        const steel = (mat as THREE.MeshStandardMaterial).metalness > 0.1;
        const [len, h, edge] = [own.max[across] - own.min[across] - 0.03, own.max.y - own.min.y - 0.02, at - n * 0.004];
        row(steel ? 'shop_steel_side' : 'shop_side', nx ? edge : mid, own.min.y, nx ? mid : edge, Math.atan2(nx, nz), len,
          { h, d: 0.5, bay: 1.1, tint: { paint: color, paint_dark: darker(color), trim: darker(color, 0.88) } });
      }
    }
    for (const f of faces) for (const { b } of things) {
      const [side, along] = f.nz ? (['z', 'x'] as const) : (['x', 'z'] as const);
      const [gap, past] = f.nx + f.nz > 0 ? [b.min[side] - f.at, b.max[side] - f.at] : [f.at - b.max[side], f.at - b.min[side]];
      if (gap > 0.55 || past < 0.004 || b.max.y - b.min.y < 0.05 || b.max[along] < f.q0 || b.min[along] > f.q1) continue;
      f.used.push([b.min[along], b.max[along], b.min.y, b.max.y]);
    }
    const near = nearOnly(new THREE.Group(), 60);
    group.add(near);
    const art = createFitter(near, tint);
    hang(art);
    art.draw();
    drawFittings(near, list);
    near.traverse((o) => { if (o instanceof THREE.InstancedMesh && !Array.isArray(o.material)) o.material = selfLit(o.material, fill); });
  };
  return { ...plain, std, box, hex, put, row, display, finish, shell, ready };
}
export type ShopArt = ReturnType<typeof createShopArt>;

/** Hangs each of `names` once, at even steps round the faces, wherever there is room. Prints are written `print:name` */
export function hangAll(art: Fitter, faces: readonly Face[], names: readonly string[], mid = 1.95): void {
  const left = [...names];
  for (const f of faces) {
    const n = Math.max(1, Math.floor((f.q1 - f.q0) / 1.7));
    for (let k = 0; k < n; k++) {
      const q = f.q0 + ((k + 0.5) * (f.q1 - f.q0)) / n;
      const i = left.findIndex((name) => (name.startsWith('print:') ? art.picture(f, name.slice(6) as PrintName, q, 0.8, true, mid) : art.hang(f, name, q, 0.8)));
      if (i >= 0) left.splice(i, 1);
    }
  }
}
