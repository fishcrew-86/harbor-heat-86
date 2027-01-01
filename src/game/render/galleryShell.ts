import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GALLERY_VOLUMES, GALLERY_WELLS, GALLERY_Y } from '../data/artGallery';
import { glowsAtNight } from './atmosphere';
import { createInteriorKit } from './interiorKit';
import type { Opening as WayOut, SealedBuilding } from './throughOpenings';

/**
 * The Art Gallery's outside (#858): the shell modelled in art/baku/gallery.js, and the straight rooms' own walls inside it.
 * Everything is in the ground floor's local metres. The model's windows are one-sided, so from a room you look out
 * through them, and from the street you see glass with a plain lit room behind it.
 */
type Key = keyof typeof GALLERY_VOLUMES;
type Side = 'north' | 'south' | 'east' | 'west';
interface Opening { side: Side; from: number; to: number; y0: number; y1: number; door?: boolean }

const { first: F, second: S, roof: R } = GALLERY_Y;
const WALL = 0.36;
const SLAB = 0.34;
const win = (side: Side, from: number, to: number, y0: number, y1: number): Opening => ({ side, from, to, y0, y1 });
const way = (side: Side, middle: number, width: number, y0: number, height: number): Opening =>
  ({ side, from: middle - width / 2, to: middle + width / 2, y0, y1: y0 + height, door: true });

/** Each floor's walls, with openings where the shell has doors or glass */
const FLOORS: Record<Key, { y0: number; ceiling: number; openings: Opening[] }> = {
  ground: {
    y0: 0, ceiling: F - SLAB,
    openings: [
      way('north', -7, 3.6, 0, 3), way('east', -4, 3.6, 0, 3), way('south', 3.6, 3.6, 0, 3), way('west', 5.2, 3.6, 0, 3),
      win('north', -13.6, -10, 0.6, 4.6), win('north', -4.4, 2.2, 0.6, 4.6), win('south', -13.6, -10.2, 0.6, 4.6), win('south', -8.6, 0.8, 0.6, 4.6),
    ],
  },
  first: {
    y0: F, ceiling: S - SLAB,
    openings: [
      way('south', 13, 3.6, F, 3),
      win('north', -12.6, -6, F + 1.5, F + 2.9), win('east', 2.6, 6.4, F + 1.2, F + 3.1), win('south', -12.4, 2.4, F + 1.95, F + 2.5),
    ],
  },
  second: {
    y0: S, ceiling: R - SLAB,
    openings: [
      way('west', 4.6, 2, S, 2.6), way('east', 0, 3.6, S, 3),
      win('north', -7.4, 1.4, S + 1.95, S + 2.5), win('east', 11.6, 18.6, S + 1.95, S + 2.5), win('west', 18.4, 23.4, S + 1.95, S + 2.5),
      win('south', -12.4, -5, S + 0.95, S + 4), win('south', 1, 8.4, S + 0.95, S + 4),
    ],
  },
};

const between = (cuts: number[], from: number, to: number) =>
  [...new Set([from, ...cuts.filter((c) => c > from && c < to), to])].sort((a, b) => a - b);

/** The rooms' walls as one mesh: the face you see from inside, and the depth of every opening */
export function buildGalleryWalls(keys: Key[] = ['ground', 'first', 'second']): THREE.Mesh {
  const pos: number[] = [], g = GALLERY_VOLUMES.ground;
  const quad = (...corners: [number, number, number][]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...corners[i]); };
  for (const key of keys) {
    const { y0, ceiling, openings } = FLOORS[key], v = GALLERY_VOLUMES[key];
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      const alongX = side === 'north' || side === 'south', sign = side === 'south' || side === 'east' ? 1 : -1;
      const mid = alongX ? v.x - g.x : v.z - g.z, half = (alongX ? v.w : v.d) / 2;
      const face = (alongX ? v.z - g.z : v.x - g.x) + (sign * (alongX ? v.d : v.w)) / 2;
      const at = (t: number, y: number, depth: number): [number, number, number] => (alongX ? [t, y, face - sign * depth] : [face - sign * depth, y, t]);
      const holes = openings.filter((o) => o.side === side);
      const ts = between(holes.flatMap((h) => [h.from, h.to]), mid - half, mid + half), ys = between(holes.flatMap((h) => [h.y0, h.y1]), y0, ceiling + 0.01);
      for (let i = 1; i < ts.length; i++) for (let k = 1; k < ys.length; k++) {
        const t = (ts[i - 1] + ts[i]) / 2, y = (ys[k - 1] + ys[k]) / 2;
        if (holes.some((h) => t > h.from && t < h.to && y > h.y0 && y < h.y1)) continue;
        quad(at(ts[i - 1], ys[k - 1], WALL), at(ts[i], ys[k - 1], WALL), at(ts[i], ys[k], WALL), at(ts[i - 1], ys[k], WALL));
      }
      for (const o of holes) {
        const rim = [[o.from, o.y0], [o.to, o.y0], [o.to, o.y1], [o.from, o.y1]];
        rim.forEach(([t, y], k) => { const [t2, y2] = rim[(k + 1) % 4]; if (!o.door || k) quad(at(t, y, WALL), at(t2, y2, WALL), at(t2, y2, 0), at(t, y, 0)); });
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  geometry.computeVertexNormals();
  const mat = createInteriorKit(new THREE.Group()).glow(0xf0ede6, 0xfff0dc, 0.1, 0.2);
  mat.roughness = 0.9;
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'wall';
  mesh.receiveShadow = true;
  return mesh;
}

/** What you can see out through from the rooms, in the world: every opening in the walls above, and the hatch in the roof */
export function gallerySightLines(): SealedBuilding {
  const g = GALLERY_VOLUMES.ground, SPARE = 0.25; // a little over each edge, to be safe
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const openings: WayOut[] = [], rooms: THREE.Box3[] = [], home = new THREE.Box3();
  const tops: Record<Key, number> = { ground: F, first: S, second: R };
  for (const key of ['ground', 'first', 'second'] as const) {
    const v = GALLERY_VOLUMES[key];
    rooms.push(new THREE.Box3(v3(v.x - v.w / 2, FLOORS[key].y0, v.z - v.d / 2), v3(v.x + v.w / 2, tops[key], v.z + v.d / 2)));
    for (const { side, from, to, y0, y1 } of FLOORS[key].openings) {
      const alongX = side === 'north' || side === 'south', sign = side === 'south' || side === 'east' ? 1 : -1;
      const face = alongX ? v.z + (sign * v.d) / 2 : v.x + (sign * v.w) / 2;
      const at = (t: number, y: number) => (alongX ? v3(g.x + t, y, face) : v3(face, y, g.z + t));
      const [a, b, low, high] = [from - SPARE, to + SPARE, y0 - SPARE, y1 + SPARE];
      openings.push({ corners: [at(a, low), at(b, low), at(b, high), at(a, high)], out: alongX ? v3(0, 0, sign) : v3(sign, 0, 0) });
    }
  }
  for (const [x0, x1, z0, z1] of GALLERY_WELLS.roof) {
    const [a, b, c, d] = [g.x + x0 - SPARE, g.x + x1 + SPARE, g.z + z0 - SPARE, g.z + z1 + SPARE];
    openings.push({ corners: [v3(a, R, c), v3(b, R, c), v3(b, R, d), v3(a, R, d)], out: v3(0, 1, 0) });
  }
  for (const r of rooms) home.union(r);
  return { rooms, openings, home: home.expandByVector(v3(6, 3, 6)) }; // the shell's curves, the balconies and the quay's rails
}

let model: THREE.Object3D | undefined;
/** A stuck download must not keep the game from starting (artModels.ts waits as long) */
const PATIENCE_MS = 45_000;
const download = async (): Promise<THREE.Object3D> => {
  const url = Object.values(import.meta.glob<string>('../../assets/models/gallery.glb', { query: '?url', import: 'default', eager: true }))[0];
  return (await new GLTFLoader().loadAsync(url)).scene;
};
/**
 * The shell stands in the scene before the city is batched, so it loads with the art library. Never rejects or hangs:
 * without it the straight walls and plain columns show, and a model that comes too late is left out.
 */
export async function loadGalleryModel(load = download, patience = PATIENCE_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('it took too long')), patience); });
    useGalleryModel(await Promise.race([load(), late]));
  } catch (err) {
    console.warn('Could not load the Art Gallery model', err);
  }
  clearTimeout(timer);
}
export const hasGalleryModel = (): boolean => model !== undefined;
export const useGalleryModel = (scene: THREE.Object3D): void => { model = scene; };

/** How each of the model's materials is drawn: [colour, its light, by day, by night, roughness] */
const LOOKS: Record<string, [color: number, light: number, day: number, night: number, rough: number]> = {
  lime: [0xf3e2c6, 0xffd8a8, 0.12, 0.2, 0.85],
  base: [0xb9a688, 0xffd8a8, 0.05, 0.1, 0.9],
  soffit_: [0xa97a50, 0xa97a50, 0.24, 0.7, 0.8],
  bronze: [0x5b4532, 0x000000, 0, 0, 0.45],
  sign_: [0x6b5138, 0xffdca8, 0, 0.9, 0.5],
  room_: [0xb8a88e, 0xffd9a0, 0.25, 0.85, 0.9],
  lamp_: [0xffd9a0, 0xffd9a0, 0.4, 1.1, 0.8],
  glass_: [0x5f7c8a, 0x8fb4c8, 0.22, 0, 0.06],
};

/** The lit room behind the glass: bright under the ceiling, dimmer to the floor, with plain walls and openings further in */
function roomLight(): THREE.DataTexture {
  const w = 128, h = 32, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const up = y / (h - 1), edge = (from: number, to: number) => Math.min(1, Math.max(0, Math.min(x - from, to - x) / 1.5));
    const wall = 0.16 * edge(14, 58), opening = up < 0.72 ? 0.34 * edge(74, 92) : 0;
    const light = (0.5 + 0.5 * up ** 1.4) * (1 - wall - opening);
    data.set([light * 255, light * (0.9 + 0.1 * up) * 255, light * (0.8 + 0.2 * up) * 255, 255], (y * w + x) * 4);
  }
  const map = new THREE.DataTexture(data, w, h);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

/** Lays roomLight round the building: across by the angle from its middle, up by how high each pane's backing is */
function roomUv(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
  const REPEATS = 10;
  for (let i = 0; i < p.count; i += 3) {
    const ys = [0, 1, 2].map((k) => p.getY(i + k)), middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    const us = [0, 1, 2].map((k) => (Math.atan2(p.getX(i + k), p.getZ(i + k)) / (2 * Math.PI)) * REPEATS);
    for (let k = 0; k < 3; k++) uv.set([us[k] < Math.max(...us) - REPEATS / 2 ? us[k] + REPEATS : us[k], ys[k] > middle ? 0.98 : 0.02], (i + k) * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** The model's meshes in the game's own materials; empty until it has loaded */
export function buildGalleryShell(): THREE.Mesh[] {
  const kit = createInteriorKit(new THREE.Group()), out: THREE.Mesh[] = [];
  model?.updateMatrixWorld(true);
  model?.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const slot = (o.material as THREE.Material).name, look = LOOKS[slot];
    if (!look) throw new Error(`The gallery model has an unknown material, ${slot}`);
    let geometry = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    geometry.deleteAttribute('tangent');
    const mat = kit.glow(look[0], look[1], look[2], look[3]);
    mat.roughness = look[4];
    if (slot === 'bronze' || slot === 'sign_') mat.metalness = 0.4;
    if (slot === 'glass_') glowsAtNight(Object.assign(mat, { metalness: 0.25, transparent: true, depthWrite: false }), 'opacity', 0.8, 0.14);
    if (slot === 'room_') {
      geometry = roomUv(geometry);
      mat.emissiveMap = roomLight();
    }
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = slot;
    mesh.castShadow = slot === 'lime' || slot === 'bronze' || slot === 'soffit_';
    mesh.receiveShadow = slot !== 'glass_';
    out.push(mesh);
  });
  return out;
}

/** The whole outside, and the rooms' walls */
export function dressGalleryShell(group: THREE.Group): void {
  group.add(buildGalleryWalls(), ...buildGalleryShell());
}
