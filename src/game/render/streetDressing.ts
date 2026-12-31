import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleHeightfield } from '../data/terrain';
import type { CityConfig } from '../data/types';
import { inRect, localToWorld, rng, SIDEWALK_TOP, SIDEWALK_W, streetLayout } from '../data/streetLayout';
import { glowsAtNight } from './atmosphere';
import { buildPropMeshes, type PropMeshes } from './propMeshes';
import { artParts, hasArt, type ArtPlacement } from './artModels';
import { nearOnly } from './nearDetail';
import { DIM_LIFT, mergeStreetArt, streetMaterial, streetPlace } from './streetArt';
import { getAsphaltMaps, getConcreteMaps, getPavingMap, getSoilMap } from './surfaceTextures';

/**
 * Street set dressing (#33): sidewalks with kerbs, painted edge lines, building entrances and awnings,
 * street furniture (hydrants, news boxes, phone booths, benches, bins, planters, dumpsters), litter,
 * broken-up ground (grass, dirt and gravel lots) and dock clutter around freight drop-offs.
 *
 * Where things go comes from the shared street layout (`data/streetLayout.ts`); the props themselves are
 * prop-library assets drawn as instanced meshes (`propMeshes.ts`). Sidewalks, kerbs, edge lines, entrances,
 * ground breakup and litter are static and merged into one mesh per material.
 */

const DRESSING_CELL = 400;

/** Collects transformed geometry per (material, spatial cell) and merges it into frustum-cullable chunks. */
class Batch {
  private parts = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, sx = 1, sy = 1, sz = 1, pitch = 0, aoBottom = 1): void {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()) as THREE.BufferGeometry;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    this.e.set(pitch, yaw, 0, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    const std = mat as THREE.MeshStandardMaterial;
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (std.map || std.roughnessMap) {
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i) / 6;
        uvs[i * 2 + 1] = pos.getZ(i) / 6;
      }
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    }
    if (std.vertexColors) {
      const rgb = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const ao = aoBottom < 1 ? aoBottom + (1 - aoBottom) * Math.max(0, Math.min(1, pos.getY(i) / SIDEWALK_TOP)) : 1;
        rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = ao;
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    }
    const key = `${mat.uuid}|${Math.floor(x / DRESSING_CELL)},${Math.floor(z / DRESSING_CELL)}`;
    let bucket = this.parts.get(key);
    if (!bucket) this.parts.set(key, (bucket = { mat, geos: [] }));
    bucket.geos.push(g);
  }
  box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0, pitch = 0, aoBottom = 1): void {
    this.add(UNIT_BOX, mat, x, y, z, yaw, w, h, d, pitch, aoBottom);
  }
  quad(w: number, d: number, mat: THREE.Material, x: number, y: number, z: number, yaw = 0): void {
    this.add(UNIT_QUAD, mat, x, y, z, yaw, w, 1, d);
  }
  build(root: THREE.Group, noShadow: ReadonlySet<THREE.Material> = new Set()): void {
    for (const { mat, geos } of this.parts.values()) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = !noShadow.has(mat) && !(mat as THREE.MeshStandardMaterial).transparent;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      root.add(mesh);
      for (const g of geos) g.dispose();
    }
    this.parts.clear();
  }
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_QUAD = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const UNIT_BUSH = new THREE.DodecahedronGeometry(0.5, 0);

const mat = (color: number, roughness = 0.8, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const glowMat = (color: number, day: number, night: number) => {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: day, roughness: 0.5 });
  glowsAtNight(m, 'emissiveIntensity', day, night);
  return m;
};

/** Street furniture: a faint glow of its own colour after dark only (none by day), standing in for the
 *  bounce light a real street gets, so small props still read against the dark ground (#76) */
const NIGHT_LIFT = 0.35;
/** Litter catches the eye at night, as you have to find it yourself (#804) */
const LITTER_NIGHT_LIFT = 2.2;
const prop = (color: number, roughness = 0.8, metalness = 0.05) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: color, emissiveIntensity: 0 });
  glowsAtNight(m, 'emissiveIntensity', 0, NIGHT_LIFT);
  return m;
};

export interface StreetDressing {
  group: THREE.Group;
  /** The prop-library instances (street furniture, dumpsters, dock clutter), poseable one by one */
  props: PropMeshes;
  /** Collectible street litter patches, keyed by prop id */
  litterGroups: Map<string, THREE.Group>;
}

export function buildStreetDressing(city: CityConfig): StreetDressing {
  const root = new THREE.Group();
  root.name = 'street-dressing';
  const layout = streetLayout(city);
  const { inRoad, inCanal, buildingRects, blockers, circles } = layout.keep;
  const rand = rng(0x86_0087); // litter and ground breakup only: placement comes from the layout
  const b = new Batch();

  const concreteMaps = getConcreteMaps();
  const asphalt = getAsphaltMaps();
  const ground = (color: number, map: THREE.Texture | null) => new THREE.MeshStandardMaterial({ color, map, roughness: 0.96, metalness: 0.01 });
  const kerbMat = prop(0x6b6a66, 0.92, 0.03);
  kerbMat.vertexColors = true;
  const M = {
    sidewalk: new THREE.MeshStandardMaterial({
      color: 0x92908a,
      map: concreteMaps?.map ?? null,
      roughness: 0.95,
      roughnessMap: concreteMaps?.roughnessMap ?? null,
      metalness: 0.02,
    }),
    kerb: kerbMat,
    edgeLine: prop(0xe8e4d8, 0.7, 0.02),
    grass: ground(0x6f8a4a, getSoilMap()), // light enough to stay green, not a black hole, under the night lamps
    dirt: ground(0x7a6c5a, getSoilMap()),
    gravel: ground(0x86817a, getPavingMap()),
    lotTar: asphalt ? ground(0xffffff, asphalt.map) : mat(0x45454a, 0.9, 0.02),
    lotLine: mat(0xd8d2c0, 0.7, 0.02),
    hydrant: prop(0xc62828, 0.55, 0.2),
    newsBlue: prop(0x1f5fbf, 0.5, 0.25),
    newsYellow: prop(0xe8b31c, 0.5, 0.2),
    newsWindow: prop(0xd9dde3, 0.3, 0.1),
    boothFrame: mat(0x2b2f36, 0.5, 0.5),
    boothGlass: new THREE.MeshStandardMaterial({ color: 0x9fc3d9, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.45 }),
    boothSign: glowMat(0x4fa8ff, 0.4, 1.6),
    benchWood: prop(0x7a4f2c, 0.85, 0.02),
    iron: prop(0x26292e, 0.6, 0.6),
    binGreen: prop(0x2f5a3a, 0.7, 0.15),
    concrete: prop(0x9a968e, 0.92, 0.02),
    bush: prop(0x3f6b34, 0.95, 0),
    dumpster: prop(0x2c5d46, 0.7, 0.3),
    dumpsterLid: prop(0x1b1e22, 0.8, 0.2),
    paper: prop(0xe6e1d6, 0.95, 0),
    can: prop(0xb8bec6, 0.35, 0.7),
    door: mat(0x1a1d24, 0.6, 0.3),
    doorGlow: glowMat(0xffc977, 0.25, 1.8),
    frame: prop(0x3a3d44, 0.6, 0.4),
    pallet: prop(0x9a7448, 0.9, 0),
    carton: prop(0xb38b5d, 0.9, 0),
    drum: prop(0x2f61a8, 0.6, 0.35),
    drumRed: prop(0xa8322f, 0.6, 0.35),
    bollard: prop(0xe2b51a, 0.6, 0.2),
    container: prop(0xa8452d, 0.75, 0.35),
  };
  const AWNINGS = [0xd9475f, 0x2f8f83, 0xe39b2d, 0x3f6fd1, 0x8c4fc0].map((c) => prop(c, 0.75, 0.02));
  const awningStripe = prop(0xf2ece0, 0.75, 0.02);

  /* ---------------- sidewalks, kerbs and edge lines ---------------- */
  for (const run of layout.sidewalkRuns) {
    const r = run.road;
    const ns = r.orientation === 'ns';
    const len = run.b - run.a + 1;
    const mid = (run.a + run.b) / 2;
    const off = (ns ? r.width : r.depth) / 2 + SIDEWALK_W / 2;
    const cx = ns ? r.x + run.side * off : r.x + mid;
    const cz = ns ? r.z + mid : r.z + run.side * off;
    b.box(ns ? SIDEWALK_W : len, SIDEWALK_TOP, ns ? len : SIDEWALK_W, M.sidewalk, cx, SIDEWALK_TOP / 2, cz);
    // kerb lip on the road edge (baked gutter-contact AO)
    const kx = ns ? r.x + run.side * ((r.width / 2) + 0.1) : cx;
    const kz = ns ? cz : r.z + run.side * ((r.depth / 2) + 0.1);
    b.box(ns ? 0.2 : len, SIDEWALK_TOP + 0.03, ns ? len : 0.2, M.kerb, kx, (SIDEWALK_TOP + 0.03) / 2, kz, 0, 0, 0.68);
    // paving joints every 3 m
    for (let t = run.a + 1.5; t < run.b; t += 3) {
      const jx = ns ? cx : r.x + t;
      const jz = ns ? r.z + t : cz;
      b.quad(ns ? SIDEWALK_W - 0.3 : 0.05, ns ? 0.05 : SIDEWALK_W - 0.3, M.kerb, jx, SIDEWALK_TOP + 0.004, jz);
    }
  }
  // solid white edge lines, 0.5 m inside each road edge, broken at junctions (same width everywhere)
  const runwayIds = new Set(city.landingStrips?.map((strip) => strip.id));
  city.roads.forEach((r, ri) => {
    if (r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id)) return; // no edge lines on cul-de-sacs, dirt or strips
    const ns = r.orientation === 'ns';
    const half = (ns ? r.depth : r.width) / 2;
    const off = (ns ? r.width : r.depth) / 2 - 0.5;
    for (const side of [-1, 1]) {
      let start: number | null = null;
      for (let t = -half; t <= half + 0.001; t += 1) {
        const x = ns ? r.x + side * off : r.x + t;
        const z = ns ? r.z + t : r.z + side * off;
        const ok = !inRoad(x, z, 1.0, ri) && !inCanal(z, 0);
        if (ok && start === null) start = t;
        if ((!ok || t + 1 > half + 0.001) && start !== null) {
          const end = ok ? t : t - 1;
          if (end - start >= 2) {
            const m = (start + end) / 2;
            const len = end - start;
            b.quad(ns ? 0.16 : len, ns ? len : 0.16, M.edgeLine, ns ? x : r.x + m, 0.037, ns ? r.z + m : z);
          }
          start = null;
        }
      }
    }
  });

  /* ---------------- prop-library street furniture, dumpsters and dock clutter ---------------- */
  const props = buildPropMeshes(layout.props, M);
  root.add(props.group);

  /* ---------------- litter (collectible street patches + decorative dirt-lot scatter) ---------------- */
  type PropFn = (x: number, z: number, yaw: number) => void;
  const local = localToWorld;
  const y0 = SIDEWALK_TOP;
  const paperGeo = new THREE.BoxGeometry(0.22, 0.01, 0.16);
  const canGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.12, 6);
  canGeo.rotateZ(Math.PI / 2);
  const litterGroups = new Map<string, THREE.Group>();
  const planted: ArtPlacement[] = [];
  const litter: PropFn = (x, z, yaw) => {
    if (hasArt('st_litter_a')) {
      planted.push(streetPlace(`st_litter_${'abc'[planted.length % 3]}`, x, 0.032, z, yaw));
      return;
    }
    for (let i = 0; i < 3; i++) {
      const [px, pz] = local(x, z, yaw, (rand() - 0.5) * 1.6, (rand() - 0.5) * 1.2);
      if (rand() < 0.6) b.quad(0.22, 0.16, M.paper, px, y0 + 0.011, pz, rand() * 6);
      else b.add(UNIT_CYL, M.can, px, y0 + 0.035, pz, rand() * 6, 0.07, 0.12, 0.07, Math.PI / 2);
    }
  };
  for (const p of layout.props) {
    if (p.asset !== 'litter') continue;
    const g = new THREE.Group();
    const model = `st_litter_${'abc'[litterGroups.size % 3]}`;
    if (hasArt(model)) {
      for (const { geometry, finish } of artParts(model)) {
        const mesh = new THREE.Mesh(geometry, streetMaterial(finish, LITTER_NIGHT_LIFT));
        mesh.receiveShadow = true;
        g.add(mesh);
      }
      g.position.set(p.x, y0, p.z);
      g.rotation.y = p.yaw;
    } else for (let i = 0; i < 3; i++) {
      const [px, pz] = local(p.x, p.z, p.yaw, (rand() - 0.5) * 1.6, (rand() - 0.5) * 1.2);
      const isPaper = rand() < 0.6;
      const mesh = new THREE.Mesh(isPaper ? paperGeo : canGeo, isPaper ? M.paper : M.can);
      mesh.position.set(px, y0 + (isPaper ? 0.006 : 0.035), pz);
      mesh.rotation.y = rand() * 6;
      g.add(mesh);
    }
    // in a group of its own, as picking the litter up hides `g`
    root.add(nearOnly(new THREE.Group(), 60).add(g));
    litterGroups.set(p.id, g);
  }

  /* ---------------- building entrances and awnings ---------------- */
  for (const e of layout.entrances) {
    const { fx, fz, yaw, tall } = e;
    const i = e.index;
    const f = { w: e.faceW };
    const doorW = tall ? 2.6 : 1.6;
    const [dx, dz] = local(fx, fz, yaw, 0, 0.06);
    b.box(doorW + 0.3, 2.75, 0.1, M.frame, dx, 1.375, dz, yaw);
    const [gx, gz] = local(fx, fz, yaw, 0, 0.12);
    b.box(doorW, 2.5, 0.04, M.door, gx, 1.25, gz, yaw);
    const [lx, lz] = local(fx, fz, yaw, 0, 0.15);
    b.box(doorW * 0.9, 0.12, 0.02, M.doorGlow, lx, 2.3, lz, yaw);
    // side windows flanking the door on shops
    if (!tall && f.w > 7) {
      for (const s of [-1, 1]) {
        const [wx, wz] = local(fx, fz, yaw, s * (doorW / 2 + 1.5), 0.08);
        b.box(2.2, 1.5, 0.05, M.doorGlow, wx, 1.4, wz, yaw);
        const [mx, mz] = local(fx, fz, yaw, s * (doorW / 2 + 1.5), 0.11);
        b.box(0.06, 1.5, 0.04, M.frame, mx, 1.4, mz, yaw);
      }
    }
    // a striped awning (shops) or a flat canopy (towers) over the entrance
    const awW = tall ? doorW + 2.2 : Math.min(f.w - 1, doorW + 6.4);
    const [ax, az] = local(fx, fz, yaw, 0, 0.75);
    if (tall) b.box(awW, 0.22, 1.6, M.frame, ax, 3.3, az, yaw);
    else {
      const awMat = AWNINGS[i % AWNINGS.length];
      const n = Math.max(3, Math.round(awW / 0.9));
      for (let k = 0; k < n; k++) {
        const [sx, sz] = local(fx, fz, yaw, -awW / 2 + (k + 0.5) * (awW / n), 0.75);
        b.box(awW / n + 0.002, 0.06, 1.55, k % 2 ? awningStripe : awMat, sx, 3.05, sz, yaw, 0.38);
      }
      const [vx, vz] = local(fx, fz, yaw, 0, 1.48);
      b.box(awW, 0.28, 0.04, awMat, vx, 2.62, vz, yaw);
    }
  }

  /* ---------------- ground breakup: grass, dirt and gravel lots ---------------- */
  const CELL = 6;
  const kinds = [M.grass, M.dirt, M.gravel, M.lotTar, M.grass];
  const cellKinds = new Map<string, THREE.Material>();
  const groundHalfX = city.groundDressingHalfX ?? city.worldHalfX;
  const groundHalfZ = city.groundDressingHalfZ ?? city.worldHalfZ;
  for (let x = -city.worldHalfX + CELL; x < city.worldHalfX - CELL; x += CELL) {
    // only what stands in this strip of the map: checking the whole city for every cell took seconds
    const walls = buildingRects.filter((r) => r.x0 - 1 <= x + CELL && r.x1 + 1 >= x).map((r) => ({ x0: r.x0 - 1, x1: r.x1 + 1, z0: r.z0 - 1, z1: r.z1 + 1 }));
    const things = blockers.filter((r) => r.x0 <= x + CELL && r.x1 >= x);
    const round = circles.filter((c) => c.x - c.r <= x + CELL && c.x + c.r >= x);
    for (let z = -city.worldHalfZ + CELL; z < city.worldHalfZ - CELL; z += CELL) {
      const cx = x + CELL / 2;
      const cz = z + CELL / 2;
      if ((Math.abs(cx) > groundHalfX || Math.abs(cz) > groundHalfZ) && !city.districts.some((district) =>
        x >= district.minX && x + CELL <= district.maxX && z >= district.minZ && z + CELL <= district.maxZ
      )) continue;
      if (city.districts.some((district) => district.naturalGround &&
        cx >= district.minX && cx <= district.maxX && cz >= district.minZ && cz <= district.maxZ
      )) continue;
      const corners = [[x, z], [x + CELL, z], [x, z + CELL], [x + CELL, z + CELL], [cx, cz]];
      // the patches are flat: on a slope (the islands' shores) they would hang over the ground people walk on
      const level = corners.every(([px, pz]) => Math.abs((city.terrain && sampleHeightfield(city.terrain, px, pz)?.y) ?? 0) < 0.05);
      const free = level && corners.every(([px, pz]) =>
        !inRoad(px, pz, SIDEWALK_W + 0.6) &&
        !inCanal(pz, 3) &&
        !walls.some((r) => inRect(r, px, pz)) &&
        !things.some((r) => inRect(r, px, pz)) &&
        !round.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r)
      );
      if (!free) continue;
      const k = (Math.abs(Math.floor(cx / 30) * 7 + Math.floor(cz / 30) * 13) >>> 0) % kinds.length;
      const m = kinds[k];
      cellKinds.set(`${x},${z}`, m);
      b.box(CELL, 0.03, CELL, m, cx, 0.015, cz);
      if (m === M.lotTar) {
        for (let s = 0; s < 3; s++) b.quad(0.12, 4.2, M.lotLine, x + 1 + s * 2.2, 0.036, cz);
      } else if (m === M.grass && rand() < 0.3) {
        const [bx, bz, turn] = [cx + (rand() - 0.5) * 3, cz + (rand() - 0.5) * 3, rand() * 6];
        if (hasArt('st_bush_a')) planted.push(streetPlace(turn < 3.6 ? 'st_bush_a' : 'st_bush_b', bx, 0.02, bz, turn, 0.95));
        else b.add(UNIT_BUSH, M.bush, bx, 0.35, bz, turn, 1.2, 0.8, 1.2);
      }
      // Dirt-lot litter is only spawned via collectable street/construction litter props (#725).
    }
  }

  // Every patch gets a pale concrete edge on its outer sides only (not between neighbouring cells of the same
  // kind): without one it reads as a loose sheet by day, and the dark ones as holes in the ground at night.
  const RIM = 0.18;
  for (const [key, m] of cellKinds) {
    const [x, z] = key.split(',').map(Number);
    const same = (dx: number, dz: number) => cellKinds.get(`${x + dx * CELL},${z + dz * CELL}`) === m;
    if (!same(0, -1)) b.box(CELL, 0.06, RIM, M.sidewalk, x + CELL / 2, 0.03, z + RIM / 2);
    if (!same(0, 1)) b.box(CELL, 0.06, RIM, M.sidewalk, x + CELL / 2, 0.03, z + CELL - RIM / 2);
    if (!same(-1, 0)) b.box(RIM, 0.06, CELL, M.sidewalk, x + RIM / 2, 0.03, z + CELL / 2);
    if (!same(1, 0)) b.box(RIM, 0.06, CELL, M.sidewalk, x + CELL - RIM / 2, 0.03, z + CELL / 2);
  }

  const NO_SHADOW = new Set<THREE.Material>([
    M.sidewalk, M.kerb, M.edgeLine, M.grass, M.dirt, M.gravel, M.lotTar, M.lotLine, M.paper, M.can,
  ]);
  b.build(root, NO_SHADOW);
  mergeStreetArt(root, planted);
  if (hasArt('st_grass')) root.add(growGrass([...cellKinds].flatMap(([key, m]) => (m === M.grass ? [key.split(',').map(Number) as [number, number]] : [])), CELL));
  return { group: root, props, litterGroups };
}

/** Tufts scattered over the grass lots, in patches that are only drawn near the camera */
function growGrass(cells: readonly [number, number][], size: number): THREE.Group {
  const PATCH = 48;
  const PER_CELL = 12;
  const rand = rng(0x86_0634); // its own numbers, so the litter and bushes stay where they were
  const patches = new Map<string, THREE.Matrix4[]>();
  for (const [x, z] of cells) {
    const key = `${Math.floor(x / PATCH)},${Math.floor(z / PATCH)}`;
    const list = patches.get(key) ?? [];
    for (let i = 0; i < PER_CELL; i++) {
      const s = 0.38 + rand() * 0.42;
      list.push(streetPlace('st_grass', x + 0.4 + rand() * (size - 0.8), 0.02, z + 0.4 + rand() * (size - 0.8), rand() * 6.28, s).matrix);
    }
    patches.set(key, list);
  }
  const lawn = new THREE.Group();
  for (const list of patches.values()) {
    const patch = nearOnly(new THREE.Group(), 60);
    for (const { geometry, finish } of artParts('st_grass')) {
      const mesh = new THREE.InstancedMesh(geometry, streetMaterial(finish, DIM_LIFT), list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.receiveShadow = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      patch.add(mesh);
    }
    lawn.add(patch);
  }
  return lawn;
}
