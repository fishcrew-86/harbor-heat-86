import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityConfig, PropDef } from '../data/types';
import { HIDEOUT_AREAS, hideoutAreaFrame } from '../data/hideoutAreas';
import { artMaterial, artParts, drawnAs, hasArt, readsFinish, type ArtPlacement, type Finish, type Tint } from './artModels';
import type { PropInstance } from '../data/propLibrary';
import { glowsAtNight } from './atmosphere';
import { catchesLamps } from './lampLight';
import { describeSurface } from './surfaceHints';

/**
 * Blender-built street furniture, trees, fences and yard clutter (art/baku/street.js). Things that never move are
 * merged into one mesh per finish and map cell. Props a car can knock over are drawn by propMeshes.ts instead.
 */

const NIGHT_LIFT = 0.32;
/** Trees, fences and big yard pieces catch far less, or they would look lit from inside */
export const DIM_LIFT = 0.16;
const lifted = new Map<string, THREE.Material>();
/** The shared art finish with a faint glow of each corner's own colour after dark, as all street furniture has (#76) */
export function streetMaterial(finish: Finish, lift = NIGHT_LIFT, soft = false): THREE.Material {
  finish = drawnAs(finish);
  const key = `${finish}:${lift}:${soft}`;
  let m = lifted.get(key);
  if (m) return m;
  if (finish === 'glass') m = artMaterial('glass');
  else {
    const s = finish === 'glow'
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })
      : artMaterial(finish).clone() as THREE.MeshStandardMaterial;
    if (soft) s.flatShading = false;
    s.userData = {}; // litter and barrier arms use it and must stay apart from the static batches
    s.emissive.setHex(0xffffff);
    if (finish === 'glow') glowsAtNight(s, 'emissiveIntensity', 0.4, 1.6);
    else glowsAtNight(s, 'emissiveIntensity', 0, lift);
    // pale concrete and paper are held back, so they sit in the same dark as the ground under them
    const held = finish === 'glow' ? '' : ' / (1.0 + 6.0 * dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)))';
    s.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb${held};`);
    };
    describeSurface(s, { glowsOwn: true, soft: !!held, dimLamps: !!held }); // it scales the lamps' light too, as that is added first
    s.customProgramCacheKey = () => `street-lift${held}`;
    if (finish !== 'glow') catchesLamps(readsFinish(s), 0.6);
    s.name = `street-${finish}`;
    m = s;
  }
  lifted.set(key, m);
  return m;
}

/** The models that make up a prop-library prop, all on the prop's own origin */
export function streetPropModels(p: PropInstance): { model: string; tint?: Tint }[] {
  switch (p.asset) {
    case 'hydrant': return [{ model: 'st_hydrant' }];
    case 'news_boxes': return [{ model: p.variant ? 'st_news_3' : 'st_news_2' }];
    case 'phone_booth': return [{ model: 'st_phone_booth' }];
    case 'bench': return [{ model: 'st_bench' }];
    case 'bin': return [{ model: 'st_bin' }];
    case 'planter': return [{ model: pick(p.x, p.z) < 0.55 ? 'st_planter_a' : 'st_planter_b' }];
    case 'dumpster': return [{ model: 'st_dumpster', tint: DUMPSTER }, { model: 'st_dumpster_bags' }];
    case 'pallet_stack': return [{ model: p.variant ? 'st_pallet_high' : 'st_pallet_low' }];
    case 'drum_row': return [{ model: 'st_drum_row' }];
    case 'bollard_pair': return [{ model: 'st_bollards' }];
    default: return [];
  }
}

/** The street lamp's one-finish parts, for the street lighting to draw (it can't load them itself: the art takes its colours from there) */
export function lampPart(model: string): { geometry: THREE.BufferGeometry; material: THREE.Material } | undefined {
  const [part] = artParts(model);
  return part && { geometry: part.geometry, material: streetMaterial(part.finish) };
}

/** A yard lamp's bowls are always lit, like the plain head they replace */
const lampBowl = new THREE.MeshStandardMaterial({ color: 0xffe4a0, emissive: 0xffc864, emissiveIntensity: 3, flatShading: true });

/** Too low, thin or leafy for its shadow to be missed; there are thousands of them */
const NO_SHADOW = /^st_(bed_|bush|flowers|soil|grass|reeds|litter|fence_|rail_|picket|sign_foot|yard_foot|yard_lens|slat|shop_bin|piling)/;

const TREE = /^st_tree_/;
const softened = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** A tree with its corners' light mostly shared between the faces that meet there: leafy clumps, not cut stone */
export function softTree(tree: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = softened.get(tree);
  if (out) return out;
  out = tree.clone();
  const p = out.getAttribute('position');
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const at = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join();
  const faces: THREE.Vector3[] = [], shared = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    const n = new THREE.Vector3().crossVectors(b, c).normalize();
    faces.push(n);
    for (let k = i; k < i + 3; k++) shared.set(at(k), (shared.get(at(k)) ?? new THREE.Vector3()).add(n));
  }
  const normal = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) a.copy(shared.get(at(i))!).normalize().multiplyScalar(0.75).addScaledVector(faces[Math.floor(i / 3)], 0.25).normalize().toArray(normal, i * 3);
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  softened.set(tree, out);
  return out;
}

const CELL = 120;
/** Things lower than this are left out beyond SMALL_RANGE, where they are a few pixels tall. The rest show from anywhere, in bigger cells. */
const SMALL = 2.6;
const SMALL_RANGE = 180;
const BIG_CELL = 240;
const size = new THREE.Box3();
/** Draws things that never move: one solid mesh per map cell, so what is behind the camera is skipped. `alwaysShown` keeps low things in view from afar too, `oneCell` keeps a compact place in one piece wherever the cells' edges fall. */
export function mergeStreetArt(parent: THREE.Object3D, placements: readonly ArtPlacement[], lift = DIM_LIFT, alwaysShown = false, oneCell = false): void {
  const cells = new Map<string, { material: THREE.Material; cast: boolean; small: boolean; parts: THREE.BufferGeometry[] }>();
  for (const p of placements) {
    size.makeEmpty();
    for (const { geometry } of artParts(p.model, p.tint)) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      size.union(geometry.boundingBox!);
    }
    const small = !alwaysShown && !size.isEmpty() && size.applyMatrix4(p.matrix).max.y - size.min.y < SMALL;
    const across = small ? CELL : BIG_CELL;
    const cell = oneCell ? `${small}` : `${small}${Math.floor(p.matrix.elements[12] / across)},${Math.floor(p.matrix.elements[14] / across)}`;
    for (const { geometry, finish } of artParts(p.model, p.tint)) {
      const bowl = p.model === 'st_yard_lens';
      const cast = finish !== 'glass' && finish !== 'glow' && !NO_SHADOW.test(p.model);
      const soft = TREE.test(p.model) && finish === 'matte';
      const key = `${cell}|${bowl ? 'bowl' : finish}|${cast}|${soft}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { material: bowl ? lampBowl : streetMaterial(finish, lift, soft), cast, small, parts: [] }));
      c.parts.push((soft ? softTree(geometry) : geometry).clone().applyMatrix4(p.matrix));
    }
  }
  for (const { material, cast, small, parts } of cells.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    for (const g of parts) g.dispose();
    mesh.name = 'street-art';
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    if (small) mesh.userData.nearRange = SMALL_RANGE;
    parent.add(mesh);
  }
}

const _c = new THREE.Color();
/** The colour made darker (below 1) or paler (above 1) */
export const shade = (color: number, k: number): number =>
  k <= 1 ? _c.setHex(color).multiplyScalar(k).getHex() : _c.setHex(color).lerp(new THREE.Color(0xffffff), k - 1).getHex();
const shades = (slot: string, color: number, hi = 1.12, lo = 0.6): Tint => ({ [slot]: color, [`${slot}_hi`]: shade(color, hi), [`${slot}_lo`]: shade(color, lo) });

/** A crown's own green, with sunlit tops leaning to yellow and shaded undersides */
const leaves = (color: number): Tint => {
  const times = (r: number, g: number, b: number) => { _c.setHex(color); return _c.setRGB(_c.r * r, _c.g * g, _c.b * b).getHex(); };
  return { leaf: times(1.15, 1.2, 0.95), leaf_hi: times(2.1, 1.95, 1.4), leaf_lo: times(0.6, 0.65, 0.6) };
};
const DUMPSTER = shades('metal_paint', 0x2c5d46);
const UP = new THREE.Vector3(0, 1, 0);
export function streetPlace(model: string, x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx, tint?: Tint): ArtPlacement {
  return { model, tint, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(sx, sy, sz)) };
}
/** A steady number from 0 to 1 for a place, so every player sees the same tree */
const pick = (x: number, z: number) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Chain-link as a printed net: it thins to a haze with distance instead of flickering */
function chainLink(): THREE.MeshStandardMaterial | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, 64, 64);
  g.lineWidth = 5;
  g.strokeStyle = '#ffffff';
  for (const o of [-64, 0, 64]) for (const s of [1, -1]) {
    g.beginPath();
    g.moveTo(o - 8, s > 0 ? -8 : 72);
    g.lineTo(o + 72, s > 0 ? 72 : -8);
    g.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, color: 0x9aa3a4, emissive: 0x9aa3a4, roughness: 0.6, metalness: 0.2, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  return glowsAtNight(m, 'emissiveIntensity', 0, 0.12);
}

const BOAT_TRIM = 0xe6d8b4, BOAT_ROOF = 0xb94a3a;
/** Yards whose dressing lays its own trim over plain boxes: the depot, casino, lockup and jewellers' yards */
const trimmedElsewhere = (id: string) => /^(dep|cas)_yard_|^dep_fence|^(lck_yard|gem_alley)_dumpster/.test(id);
const HIDEOUT_YARD = new RegExp(`^(${HIDEOUT_AREAS.map((a) => a.id).join('|')})_`);
/** The size the ice machine is modelled at */
const ICE = { x: 1.43, y: 1.88, z: 1.22 };
const SEAT = /^(docks|port|marsh)_\w+_bench$|^exchange_\w+_(bench|seat)$|^(last_call|night_owl)_bench$|^prison_yard_bench|_promenade_seat$/;

/** Gathers the city's outdoor props as art. Each method says whether it took the thing, so the plain shape can stand in. */
export class StreetArt {
  private readonly placed: ArtPlacement[] = [];
  private readonly nets: THREE.BufferGeometry[] = [];
  private readonly ready = hasArt('st_bench');

  private put(...args: Parameters<typeof streetPlace>): true {
    this.placed.push(streetPlace(...args));
    return true;
  }

  sign(s: NonNullable<CityConfig['wayfindingSigns']>[number]): boolean {
    if (!this.ready) return false;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    const at = (u: number, v: number): [number, number] => [s.pos.x + u * c + v * n, s.pos.z - u * n + v * c];
    this.put('st_sign_frame', s.pos.x, s.pos.y, s.pos.z, s.yaw, s.width, s.width, 1);
    const h = s.pos.y - s.baseY - s.width / 3.4 * 0.25;
    for (const side of [-1, 1]) {
      const [x, z] = at(side * s.width * 0.37, -0.075);
      this.put('st_sign_post', x, s.baseY, z, s.yaw, 1.3, h, 1.3);
      if (h > 1) this.put('st_sign_foot', x, s.baseY, z, s.yaw);
    }
    return true;
  }

  /** City Hall's community service board, 5.8 m wide on two tall posts */
  serviceBoard(x: number, y: number, z: number): boolean {
    if (!this.ready) return false;
    for (const side of [-1, 1]) {
      this.put('st_sign_post', x + side * 2.6, y, z - 0.24, 0, 2.6, 4.65, 2.6);
      this.put('st_sign_foot', x + side * 2.6, y, z - 0.24, 0, 2.4);
    }
    this.put('st_sign_frame', x, y + 3.9, z + 0.12, 0, 5.8, 1.5 * 3.4, 1);
    return true;
  }

  prop(p: PropDef): boolean {
    if (!this.ready || trimmedElsewhere(p.id)) return false;
    const { x, z, baseY: y, width: w, depth: d, height: h, color } = p;
    const along = w >= d;
    const len = along ? w : d, wid = along ? d : w;
    const turn = along ? 0 : Math.PI / 2;
    /** a point t metres along the long side */
    const on = (t: number): [number, number] => [x + (along ? t : 0), z + (along ? 0 : -t)];
    /** pieces about `size` long, stretched to fill the length */
    const run = (model: string, size: number, sy: number, sz: number, tint?: Tint) => {
      const n = Math.max(1, Math.round(len / size));
      for (let i = 0; i < n; i++) this.put(model, on(-len / 2 + (len * (i + 0.5)) / n)[0], y, on(-len / 2 + (len * (i + 0.5)) / n)[1], turn, len / n, sy, sz, tint);
      return n;
    };
    switch (p.kind) {
      case 'lamp': {
        this.put('st_yard_foot', x, y, z);
        this.put('st_yard_shaft', x, y + 0.5, z, 0, 1, h - 0.7, 1);
        this.put('st_yard_head', x, y + h, z);
        return this.put('st_yard_lens', x, y + h, z);
      }
      case 'tree': {
        const kind = /promenade/.test(p.id) ? 'pine' : /linden/.test(p.id) ? 'linden' : /sycamore/.test(p.id) || pick(x, z) < 0.5 ? 'sycamore' : 'linden';
        return this.put(`st_tree_${kind}`, x, y, z, pick(z, x) * 6.28, h / 4.6, h / 4.6, h / 4.6, leaves(color));
      }
      case 'reeds':
        return this.put('st_reeds', x, y - 0.04, z, p.yaw, w / 1.3, h / 1.1, d / 1.3);
      case 'planter':
        if (/hedge/.test(p.id)) return run('st_hedge', 1, h / 0.92, wid / 0.92) > 0;
        return this.bed(p);
      case 'railing': {
        if (wid > 0.3) return false; // a cage's side is only as deep as its collision
        const fence = h > 2;
        const paint = shades('metal_paint', shade(color, 1.06), 1.2, 0.72);
        const n = run(fence ? 'st_fence_bay' : 'st_rail_bay', fence ? 2.7 : 1.4, h / (fence ? 2.4 : 1.1), 1, fence ? undefined : paint);
        for (let i = 0; i <= n; i++) {
          const [px, pz] = on(-len / 2 + (len * i) / n);
          this.put(fence ? 'st_fence_post' : 'st_rail_post', px, y, pz, turn, 1, h / (fence ? 2.4 : 1.1), 1, fence ? undefined : paint);
        }
        if (fence) this.net(x, y, z, len, h, turn);
        return true;
      }
      case 'bollard':
        if (/gatepost/.test(p.id)) return this.put('st_gatepost', x, y, z, 0, w / 0.5, h / 2.4, d / 0.5);
        if (/gate_post/.test(p.id)) return this.put('st_timber_post', x, y, z, 0, w / 0.2, h, d / 0.2, shades('board', color, 1.1, 0.75));
        if (/slip/.test(p.id)) return this.put('st_piling', x, y, z, 0, w / 0.35, h / 0.9, d / 0.35);
        return this.put('st_bollard', x, y, z, 0, w / 0.26, h, d / 0.26);
      case 'container':
        if (/fuel_tank/.test(p.id)) return this.put('st_fuel_tank', x, y, z, turn, len / 6, h / 2.5, wid / 2.4);
        return len > 8
          ? this.put('st_container_long', x, y, z, turn, len / 11, h / 3, wid / 3, shades('metal_paint', color, 1.12, 0.72))
          : this.put('st_container', x, y, z, turn, len / 6.4, h / 2.6, wid / 2.8, shades('metal_paint', color, 1.12, 0.72));
      case 'dumpster':
        return this.put('st_dumpster', x, y, z, turn, len / 1.95, h / 1.25, wid / 1.15, shades('metal_paint', color, 1.12, 0.7));
      case 'table':
        return SEAT.test(p.id) && this.put('st_slat_bench', x, y, z, turn, len / 2.4, h / 0.55, wid / 0.6, { slat: color, slat_hi: shade(color, 1.1) });
      case 'counter':
        if (/^(docks|port|marsh)_\w+_bin$/.test(p.id)) return this.put('st_shop_bin', x, y, z, 0, w / 0.6, h / 0.95, d / 0.62);
        if (/_(ice_machine|bait_freezer)$/.test(p.id)) {
          // the front faces the compound's road side, so the yard sees it; on a quarter turn its width lies along z
          const area = HIDEOUT_AREAS.find((q) => p.id.startsWith(`${q.id}_`));
          const f = area && hideoutAreaFrame(area);
          const yaw = f ? Math.atan2(f.nx, f.nz) : p.yaw;
          const quarter = Math.abs(Math.sin(yaw)) > 0.5;
          return this.put('st_ice_machine', x, y, z, yaw, (quarter ? d : w) / ICE.x, h / ICE.y, (quarter ? w : d) / ICE.z);
        }
        if (/gas_pump/.test(p.id)) return this.put('st_shop_pump', x, y, z, turn, len / 1.2, h / 1.75, wid / 0.8, { paint: color, paint_lo: shade(color, 0.75), paint_trim: 0xb5382e });
        return p.id === 'night_owl_news_boxes' && this.put('st_news_2', x, y, z, 0, w / 1.1, h / 0.95, d / 0.45);
      case 'crate':
        if (/_(net_)?crates$/.test(p.id) && HIDEOUT_YARD.test(p.id)) return run('st_wood_crate', 1.2, h / 0.8, wid / 1.2) > 0;
        if (/_vent_stack$/.test(p.id) && HIDEOUT_YARD.test(p.id)) return this.put('st_vent_stack', x, y, z, 0, w / 2.2, h / 2.2, d / 2.2, shades('metal_paint', color, 1.12, 0.72));
        if (/_empties/.test(p.id)) return this.put('st_wood_crate', x, y, z, 0, w / 1.2, h / 0.8, d / 1.2);
        if (p.id === 'exchange_paper_pallet') return this.put('st_pallet_low', x, y, z, 0, w / 1.2, h / 0.6, d);
        if (/_boat_\d+_hull$/.test(p.id)) return this.put('st_boat_hull', x, y, z, turn, len / 8, h / 1.75, wid / 2.6, { paint: color, paint_lo: shade(color, 0.55), paint_trim: BOAT_TRIM });
        if (/_boat_\d+_cabin$/.test(p.id)) return this.put('st_boat_house', x, y, z, turn, len / 2.3, h / 3.95, wid / 1.7, { paint: BOAT_ROOF, paint_lo: shade(BOAT_ROOF, 0.55) });
        return false;
      case 'partition':
        if (/_(yard|west)_fence$/.test(p.id)) return run('st_picket_bay', 1, h, 1, shades('board', color, 1.1, 0.75)) > 0;
        if (/_open_gate$/.test(p.id)) return run('st_garden_gate', 2, h, 1, shades('board', color, 1.1, 0.75)) > 0;
        if (/_(gate_wall|low_wall_west)$/.test(p.id)) return run('st_low_wall', 1, h, wid / 0.28, shades('bed', color)) > 0;
        return /_boat_door_\d+$/.test(p.id) && this.put('st_boat_door', x, y, z, turn, len, h, wid, { paint: color, paint_lo: shade(color, 0.7), paint_trim: shade(color, 1.25) });
      default:
        return false;
    }
  }

  /** A walled bed, planted along its length: shrubs and flowers, with small trees in the park's big ones */
  private bed(p: PropDef): boolean {
    const { x, z, baseY: y, width: w, depth: d } = p;
    const h = p.height * 0.5;
    const tint = shades('bed', p.color);
    const soil = h * 0.86;
    for (const s of [-1, 1]) {
      const n = Math.max(1, Math.round(w / 1.4)), m = Math.max(1, Math.round(d / 1.4));
      for (let i = 0; i < n; i++) this.put('st_bed_side', x - w / 2 + (w * (i + 0.5)) / n, y, z + s * (d / 2 - 0.08), 0, w / n, h, 1, tint);
      for (let i = 0; i < m; i++) this.put('st_bed_side', x + s * (w / 2 - 0.08), y, z - d / 2 + (d * (i + 0.5)) / m, Math.PI / 2, d / m, h, 1, tint);
      for (const t of [-1, 1]) this.put('st_bed_corner', x + s * (w / 2 - 0.08), y, z + t * (d / 2 - 0.08), 0, 1, h, 1, tint);
    }
    this.put('st_soil', x, y, z, 0, w - 0.18, soil, d - 0.18);
    const along = w >= d;
    const len = along ? w : d, wid = along ? d : w;
    const big = wid > 2.5 && len > 8;
    const rows = big ? [-wid * 0.24, wid * 0.24] : [0];
    const n = Math.max(2, Math.round(len / 0.95));
    for (const [r, off] of rows.entries()) for (let i = 0; i < n; i++) {
      const t = -len / 2 + (len * (i + 0.5)) / n;
      const px = x + (along ? t : off), pz = z + (along ? off : t);
      const k = pick(px, pz);
      const s = Math.min(0.95, (wid - 0.25) / 1.2) * (0.85 + k * 0.25);
      this.put((i + r) % 3 === 1 ? 'st_flowers' : k < 0.5 ? 'st_bush_a' : 'st_bush_b', px, y + soil, pz, k * 6.28, s);
    }
    if (big) for (const t of [-0.32, 0, 0.32]) this.put('st_tree_small', x + (along ? t * len : 0), y + soil, z + (along ? 0 : t * len), t * 9, 1.15);
    return true;
  }

  private net(x: number, y: number, z: number, len: number, h: number, turn: number): void {
    const y0 = (0.1 / 2.4) * h, y1 = (2.02 / 2.4) * h;
    const g = new THREE.PlaneGeometry(len, y1 - y0);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 0.16, (uv.getY(i) * (y1 - y0)) / 0.16);
    g.rotateY(turn).translate(x, y + (y0 + y1) / 2, z);
    this.nets.push(g);
  }

  build(root: THREE.Object3D): void {
    mergeStreetArt(root, this.placed);
    const material = this.nets.length ? chainLink() : null;
    if (!material) return;
    const mesh = new THREE.Mesh(mergeGeometries(this.nets), material);
    mesh.name = 'chain-link';
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}
