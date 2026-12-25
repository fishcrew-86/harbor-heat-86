import * as THREE from 'three';
import {
  BEAM, COLUMN_X, COLUMN_Z, CRANE, decks, fence, FENCE, FLOOR, FRAME, GATES, HAUL_RAMP, KICKER, pieces, PODIUM, PORTAL, RAIL_X, rails, SLAB, stairs, TOP_X, WORKS_ID,
} from '../data/constructionSite';
import { hasArt, type ArtPlacement } from './artModels';
import { glowsAtNight, radialTexture } from './atmosphere';
import { setSiteLamps } from './lampLight';
import { mergeStreetArt, streetPlace } from './streetArt';

/**
 * Draws the Ring Street building site (#643) with the models of art/baku/construction.js, on the spots laid out in
 * data/constructionSite.ts. All of it stands still, so it joins the city's merged meshes.
 */
export const drawsWorks = (id: string): boolean => id.startsWith(WORKS_ID) && hasArt('cs_column');

const QUARTER = Math.PI / 2;
const mid = (a: number, b: number) => (a + b) / 2;
/** Floodlit spots on the sand: x, z, radius */
const POOLS: [number, number, number][] = [[-221.6, -66, 17], [-209, -96, 17], [-151, -94, 15], [-141, -74, 15], [-237, -95, 10], [-180, -108, 16], [-233, -83, 14], [-210, -78, 14], [-224, -112, 14]];
/** Bulbs under the floors: a column bay and the storey's floor */
const BULBS = [0, 1, 2].flatMap((floor) => [0, 2, 4].flatMap((bay) => [0, 1, 2].filter((row) => (row > 0 || floor === 0) && (floor < 2 || bay < 3)).map((row) => (
  { x: mid(COLUMN_X[bay], COLUMN_X[bay + 1]), z: mid(COLUMN_Z[row], COLUMN_Z[row + 1]), y: floor * FLOOR }))));

export function addConstructionSiteArt(root: THREE.Object3D): void {
  if (!hasArt('cs_column')) return;
  const far: ArtPlacement[] = [], near: ArtPlacement[] = [];
  const crane: ArtPlacement[] = [];
  const put = (...args: Parameters<typeof streetPlace>) => far.push(streetPlace(...args));
  const small = (...args: Parameters<typeof streetPlace>) => near.push(streetPlace(...args));

  // floors, poured bay by bay
  for (const d of decks) {
    if (d.label === 'Scaffold Landing') { small('cs_landing', d.x, d.topY, d.z, 0, d.width / 2, 1, d.depth / 1.7); continue; }
    const nx = Math.round(d.width / 7.2), nz = Math.max(1, Math.round(d.depth / 8));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const tone = ['a', 'b', 'a', 'c', 'b'][(i * 2 + j * 3 + Math.round(d.topY)) % 5];
      put(`cs_slab_${tone}`, d.x + d.width * ((i + 0.5) / nx - 0.5), d.topY, d.z + d.depth * ((j + 0.5) / nz - 0.5), 0, d.width / nx, 1, d.depth / nz);
    }
  }
  const beam = (x0: number, x1: number, z0: number, z1: number, top: number) => {
    const along = x1 - x0 > z1 - z0;
    put('cs_beam', mid(x0, x1), top - SLAB, mid(z0, z1), along ? 0 : QUARTER, along ? x1 - x0 : z1 - z0, (BEAM - SLAB) / 0.28, 0.4 / 0.42);
  };
  const edge = 0.2, west = FRAME.x0 + edge, south = FRAME.z1 - edge;
  beam(west, west, PODIUM.z0, FRAME.z1, FLOOR);
  beam(PODIUM.x0, PODIUM.x1, PODIUM.z0 + edge, PODIUM.z0 + edge, FLOOR);
  for (const floor of [1, 2, 3]) {
    const x1 = floor === 3 ? TOP_X : FRAME.x1;
    beam(FRAME.x0, x1, south, south, floor * FLOOR);
    beam(FRAME.x0, x1, COLUMN_Z[1], COLUMN_Z[1], floor * FLOOR);
    if (floor > 1) beam(west, west, FRAME.z0, FRAME.z1, floor * FLOOR);
    if (floor < 3) beam(x1 - edge, x1 - edge, FRAME.z0, FRAME.z1, floor * FLOOR);
  }
  // bars left out where the top floor will carry on
  for (let z = FRAME.z0 + 0.6; z < FRAME.z1; z += 1) small('cs_edge_bars', TOP_X, FLOOR * 3 - 0.17, z, QUARTER);
  for (const [i, x] of COLUMN_X.entries()) for (const [row, z] of COLUMN_Z.entries()) for (let floor = 0; floor < 3; floor++) {
    if ((floor > 0 && row === 0) || (floor === 2 && x > TOP_X)) continue;
    put('cs_column', x, floor * FLOOR, z, ((i + row) % 4) * QUARTER);
  }
  put('cs_tarp', FRAME.x0 - 0.1, FLOOR * 3 - 0.4, -72.4, -QUARTER);
  put('cs_tarp', mid(COLUMN_X[3], COLUMN_X[4]), FLOOR * 2 - 0.4, FRAME.z1 + 0.1);

  // stairs in their scaffold
  for (const s of stairs) small('cs_stair', s.x, s.baseY, s.z, Math.atan2(s.dirX, s.dirZ), 1, 1, s.length / 5.8);
  const out = RAIL_X + 0.02, feet = stairs[0].z + stairs[0].length / 2, back = decks[decks.length - 1].z - decks[decks.length - 1].depth / 2;
  const legs = [feet, stairs[0].z - stairs[0].length / 2, stairs[1].z + stairs[1].length / 2, stairs[1].z, stairs[1].z - stairs[1].length / 2, back + 0.05];
  for (const [i, z] of legs.entries()) {
    const top = i === 0 ? FLOOR + 1 : FLOOR * 2 + 1.1;
    put('cs_scaffold_leg', out, 0, z, 0, 1, top); small('cs_scaffold_foot', out, 0, z);
    if (i) for (let y = 0; y < (i === 1 ? 1 : 2); y++) put('cs_scaffold_brace', out, y * FLOOR + 0.1, mid(legs[i - 1], z), (i + y) % 2 ? QUARTER : -QUARTER, Math.abs(legs[i - 1] - z), FLOOR - 0.2, 1);
  }
  for (const r of rails) small('cs_rail', r.x, r.baseY, r.z, r.width > r.depth ? 0 : QUARTER, Math.max(r.width, r.depth));

  put('cs_kicker', KICKER.x, 0, KICKER.z, QUARTER);
  put('cs_haul', HAUL_RAMP.x, 0, HAUL_RAMP.z, -QUARTER);

  // the crane
  const sections = Math.round((CRANE.mast - 1) / 3);
  for (let i = 0; i < sections; i++) crane.push(streetPlace('cs_crane_mast', CRANE.x, 1 + i * 3, CRANE.z, (i % 2) * Math.PI));
  for (const i of [6, 12]) crane.push(streetPlace('cs_crane_lamp', CRANE.x, 1 + i * 3, CRANE.z));
  for (const part of ['head', 'jib', 'tail']) crane.push(streetPlace(`cs_crane_${part}`, CRANE.x, CRANE.mast, CRANE.z));

  for (const p of pieces) (p.y > 0 ? put : small)(`cs_${p.model}`, p.x, p.y, p.z, p.turn * QUARTER);
  for (const [i, r] of fence.entries()) {
    const length = r.to - r.from, n = Math.max(1, Math.round(length / 3));
    // the street side faces out
    const yaw = r.axis === 'x' ? (r.at === FENCE.z1 ? 0 : Math.PI) : r.at === FENCE.x1 ? QUARTER : -QUARTER;
    for (let k = 0; k < n; k++) {
      const t = r.from + length * (k + 0.5) / n, x = r.axis === 'x' ? t : r.at, z = r.axis === 'x' ? r.at : t;
      small(r.kind === 'wall' ? 'cs_wall' : `cs_hoarding_${(k + i) % 3 === 1 ? 'b' : 'a'}`, x, 0, z, yaw, length / n / 3, 1, 1);
      if (r.kind === 'hoarding' && (k * 2 + i) % 5 === 1) small('cs_posters', x, 0, z, yaw);
    }
  }
  // each gate's posts stand against the ends of the fence
  for (const [line, gate] of [[FENCE.x0, GATES.portal], [FENCE.x0, GATES.jump], [FENCE.x1, GATES.haul]] as const) for (const z of [gate.z0, gate.z1]) small('cs_gatepost', line, 0, z);
  for (const x of [GATES.south.x0, GATES.south.x1]) small('cs_gatepost', x, 0, FENCE.z1);
  for (const b of BULBS) small('cs_bulb', b.x, b.y + FLOOR - SLAB, b.z);

  mergeStreetArt(root, near);
  mergeStreetArt(root, far, 0.26, true);
  mergeStreetArt(root, crane, 0.42, true); // a landmark, so it keeps more of its yellow after dark

  // light on the ground: floodlights on the sand, bulbs on the floors
  setSiteLamps(POOLS.map(([x, z]) => ({ x, z })));
  const flat = (map: THREE.Texture, color: number, spots: { x: number; y: number; z: number; w: number; d: number }[], opacity: [number, number] | number) => {
    const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    if (typeof opacity === 'number') m.opacity = opacity; else { m.blending = THREE.AdditiveBlending; glowsAtNight(m, 'opacity', ...opacity); }
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-QUARTER), m, spots.length);
    spots.forEach((s, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(s.w, 1, s.d).setPosition(s.x, s.y, s.z)));
    mesh.computeBoundingSphere();
    mesh.name = 'works-ground-light';
    root.add(mesh);
  };
  const glow = radialTexture();
  flat(glow, 0xffdfae, POOLS.map(([x, z, r]) => ({ x, y: 0.05, z, w: r * 2, d: r * 2 })), [0, 0.6]);
  flat(glow, 0xffb868, BULBS.map((b) => ({ x: b.x, y: b.y + 0.05, z: b.z, w: 9, d: 9 })), [0, 0.36]);
  // wheel tracks worn into the sand
  const track = (x0: number, x1: number, z0: number, z1: number) => (x1 - x0 > z1 - z0
    ? [-0.85, 0.85].map((o) => ({ x: mid(x0, x1), y: 0.03, z: mid(z0, z1) + o, w: x1 - x0, d: 1.1 }))
    : [-0.85, 0.85].map((o) => ({ x: mid(x0, x1) + o, y: 0.03, z: mid(z0, z1), w: 1.1, d: z1 - z0 })));
  const lane = mid(PORTAL.z0, PORTAL.z1), gate = mid(GATES.south.x0, GATES.south.x1);
  flat(glow, 0x5d4526, [
    ...track(-249, KICKER.x - 6, KICKER.z, KICKER.z), ...track(-248, -196, lane, lane), ...track(-214, -140, lane + 1.5, lane + 1.5), ...track(-211, -211, -119, -62),
    ...track(-149, -128, HAUL_RAMP.z, HAUL_RAMP.z), ...track(gate, gate, -80, -54), ...track(-216, -200, -76, -76),
  ], 0.34);
}
