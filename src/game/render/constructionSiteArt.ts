import * as THREE from 'three';
import {
  BEAM, COLUMN_X, COLUMN_Z, CRANE, decks, fence, FENCE, FLOOR, FRAME, GATES, HAUL_RAMP, KICKER, LITTER, pieces, PODIUM, PORTAL, RAIL_X, rails, SLAB, stairs, TOP_LAMP, TOP_X, WORKS_ID,
} from '../data/constructionSite';
import { artParts, hasArt, type ArtPlacement } from './artModels';
import { SIDEWALK_TOP } from '../data/streetLayout';
import { glowsAtNight, radialTexture } from './atmosphere';
import { setSiteLamps } from './lampLight';
import { mergeStreetArt, streetMaterial, streetPlace } from './streetArt';

/**
 * Draws the Ring Street building site (#643) with the models of art/baku/construction.js, on the spots laid out in
 * data/constructionSite.ts. All of it stands still, so it joins the city's merged meshes.
 */
export const drawsWorks = (id: string): boolean => id.startsWith(WORKS_ID) && hasArt('cs_column');

const QUARTER = Math.PI / 2;
const mid = (a: number, b: number) => (a + b) / 2;
/** Floodlit spots on the sand, some reaching over the pavement: x, z, radius, strength */
const POOLS: [number, number, number, number][] = [[-246, -84.5, 13, 1], [-238, -84.5, 17, 1], [-224, -91, 17, 1], [-208, -84, 18, 1], [-228, -64, 17, 0.9], [-210, -64, 15, 0.9], [-236, -96, 13, 0.9], [-214, -99, 15, 0.9], [-225, -112, 17, 0.8], [-196, -110, 18, 0.8], [-170, -110, 18, 0.7],
  [-172, -97, 15, 0.8], [-150, -95, 17, 1], [-140, -76, 17, 1], [-150, -64, 14, 0.9], [-143, -112, 14, 0.7], [-214, -84, 46, 0.4], [-160, -90, 46, 0.4]];
/** Drawn with the frame, in one mesh: what is seen over the fence from streets away */
const TALL = new Set(['tank', 'silo', 'tower', 'digger', 'culverts', 'cabin', 'floodlight', 'flag', 'panels']);
/** Bulbs under the floors: a column bay and the storey's floor */
const BULBS = [0, 1, 2].flatMap((floor) => [0, 2, 4].flatMap((bay) => [0, 1, 2].filter((row) => (row > 0 || floor === 0) && (floor < 2 || bay < 3)).map((row) => (
  { x: mid(COLUMN_X[bay], COLUMN_X[bay + 1]), z: mid(COLUMN_Z[row], COLUMN_Z[row + 1]), y: floor * FLOOR }))));

export function addConstructionSiteArt(root: THREE.Object3D): Map<string, THREE.Group> {
  const litterGroups = new Map<string, THREE.Group>();
  if (!hasArt('cs_column')) return litterGroups;
  const far: ArtPlacement[] = [], near: ArtPlacement[] = [];
  const crane: ArtPlacement[] = [], jump: ArtPlacement[] = [];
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
  for (const r of rails) {
    const along = r.width > r.depth, length = Math.max(r.width, r.depth), n = Math.max(1, Math.round(length / 1.7));
    for (let i = 0; i < n; i++) { const t = length * ((i + 0.5) / n - 0.5); small('cs_rail', r.x + (along ? t : 0), r.baseY, r.z + (along ? 0 : t), along ? 0 : QUARTER, length / n, 1, 1); }
  }

  jump.push(streetPlace('cs_kicker', KICKER.x, 0, KICKER.z, QUARTER), streetPlace('cs_gate_string', FENCE.x0, 0, mid(GATES.jump.z0, GATES.jump.z1), QUARTER));
  put('cs_haul', HAUL_RAMP.x, 0, HAUL_RAMP.z, -QUARTER);

  // the crane
  const sections = Math.round((CRANE.mast - 1) / 3);
  for (let i = 0; i < sections; i++) crane.push(streetPlace('cs_crane_mast', CRANE.x, 1 + i * 3, CRANE.z, (i % 2) * Math.PI));
  for (let i = 2; i < sections; i += 2) crane.push(streetPlace('cs_crane_bulbs', CRANE.x, 1 + i * 3, CRANE.z));
  for (const i of [6, 12]) crane.push(streetPlace('cs_crane_lamp', CRANE.x, 1 + i * 3, CRANE.z));
  for (const part of ['head', 'jib', 'tail']) crane.push(streetPlace(`cs_crane_${part}`, CRANE.x, CRANE.mast, CRANE.z));

  for (const p of pieces) {
    if (p.model === 'cabins') for (const y of [0, 2.75]) put('cs_cabin', p.x, y, p.z, p.turn * QUARTER);
    else if (p.model === 'board_l' || p.model === 'board_r') jump.push(streetPlace(`cs_${p.model}`, p.x, p.y, p.z, p.turn * QUARTER));
    else (p.y > 0 || TALL.has(p.model) ? put : small)(`cs_${p.model}`, p.x, p.y, p.z, p.turn * QUARTER);
  }
  for (const [i, [x, z, turn]] of LITTER.entries()) {
    const id = `cs_litter_${i}`;
    const g = new THREE.Group();
    g.name = id;
    if (hasArt('cs_litter')) {
      for (const { geometry, finish } of artParts('cs_litter')) {
        const mesh = new THREE.Mesh(geometry, streetMaterial(finish));
        mesh.receiveShadow = true;
        g.add(mesh);
      }
    }
    g.position.set(x, 0.02, z);
    g.rotation.y = turn * QUARTER;
    root.add(g);
    litterGroups.set(id, g);
  }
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

  mergeStreetArt(root, near, undefined, false, true);
  mergeStreetArt(root, far, 0.26, true, true);
  mergeStreetArt(root, jump, 1.6, true, true); // the kicker, its boards and the lights over the gate
  mergeStreetArt(root, crane, 2.4, true, true); // floodlit steel: a landmark after dark too
  addHalos(root);

  // light on the ground: floodlights on the sand, bulbs on the floors
  setSiteLamps('construction', POOLS.filter(([, , radius]) => radius < 20).map(([x, z]) => ({ x, z })));
  const flat = (map: THREE.Texture, color: number, spots: { x: number; y: number; z: number; w: number; d: number; k?: number }[], opacity: [number, number] | number) => {
    const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    if (typeof opacity === 'number') m.opacity = opacity; else { m.blending = THREE.AdditiveBlending; glowsAtNight(m, 'opacity', ...opacity); }
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-QUARTER), m, spots.length);
    spots.forEach((s, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(s.w, 1, s.d).setPosition(s.x, s.y, s.z)));
    if (spots.some((s) => s.k)) spots.forEach((s, i) => mesh.setColorAt(i, new THREE.Color().setScalar(s.k ?? 1)));
    mesh.computeBoundingSphere();
    mesh.name = 'works-ground-light';
    root.add(mesh);
  };
  const glow = radialTexture();
  flat(glow, 0xffc887, [...POOLS.map(([x, z, r, k]) => ({ x, y: SIDEWALK_TOP + 0.04, z, w: r * 2, d: r * 2, k })), ...BULBS.map((b) => ({ x: b.x, y: b.y + 0.05, z: b.z, w: 9, d: 9, k: 0.55 })),
    { x: TOP_LAMP.x, y: FLOOR * 3 + 0.05, z: mid(FRAME.z0, FRAME.z1), w: 26, d: 20, k: 2 }], [0, 0.62]);
  // damp, driven-over sand under the work areas, and the tracks worn between them
  flat(glow, 0x5d4526, [[-226, -66, 34, 18], [-208, -65, 22, 20], [-233, -99, 30, 16], [-214, -98, 24, 14], [-209, -84.5, 22, 14], [-150, -90, 26, 18], [-142, -70, 22, 24], [-238, -84.5, 20, 9]]
    .map(([x, z, w, d]) => ({ x, y: 0.03, z, w, d })), 0.4);
  addTracks(root);
  return litterGroups;
}

/** The glow round the crane's lamps, so it reads from streets away: x along the jib, y above the mast top */
function addHalos(root: THREE.Object3D): void {
  const halos = (color: number, size: number, night: number, spots: [number, number, number][]) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(([x, y, z]) => [CRANE.x + x, CRANE.mast + y, CRANE.z + z]), 3));
    const m = glowsAtNight(new THREE.PointsMaterial({ map: radialTexture(), color, size, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 'opacity', 0, night);
    const points = new THREE.Points(g, m);
    points.name = 'works-crane-glow';
    root.add(points);
  };
  halos(0xff3020, 9, 0.95, [[0, 9.6, 0], [CRANE.reach - 0.5, 3.9, 0], [CRANE.reach / 2 + 1, 3.9, 0], [0.2 - CRANE.tail, 3.2, 0], [0, -33, 0], [0, -15, 0]]);
  halos(0xffc070, 11, 0.8, [[1.7, 1, 1.75]]);
  halos(0xffc070, 4.5, 0.55, Array.from({ length: 11 }, (_, i): [number, number, number] => [3.2 + i * 4.04, 1.2, 0]));
}

/** Tyre tracks: pairs of ribbons that follow the lines people drive, printed with a tread */
function addTracks(root: THREE.Object3D): void {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (!g) return;
  const fade = g.createLinearGradient(0, 0, 64, 0);
  for (const [at, a] of [[0, 0], [0.2, 0.75], [0.8, 0.75], [1, 0]]) fade.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let y = 0; y < 64; y += 16) { g.fillRect(8, y, 20, 6); g.fillRect(36, y + 8, 20, 6); }
  const map = new THREE.CanvasTexture(c);
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const run = KICKER.z, lane = mid(PORTAL.z0, PORTAL.z1), yard = mid(GATES.portal.z0, GATES.portal.z1), gate = mid(GATES.south.x0, GATES.south.x1), round = PODIUM.z0 - 2.4;
  const lines: [number, number][][] = [
    [[-249, run], [KICKER.x - 5.5, run]], [[-249, run + 2.6], [-240, run + 1.2], [KICKER.x - 5.6, run + 0.9]], [[-249, run - 3], [-239, run - 1.4], [KICKER.x - 5.6, run - 1]],
    [[-248, run - 4], [-236, run - 6], [-224, run - 7.2], [-212, run - 5], [-203, run - 1], [-190, run]], [[-216, run], [-206, run], [-198, run + 1]],
    [[-248, yard - 2], [-225, yard], [-213, yard + 3], [-209, -98], [-210, run], [-207, lane - 2.5], [-198, lane]], [[-248, yard - 4], [-222, yard - 1], [-212, yard + 4], [-209.5, -96], [-210, run], [-211, -74]],
    [[-206, yard], [-208, -100], [-205, round], [-180, round], [-152, round], [-143, -88], [-128, run]], [[-128, run + 1.4], [HAUL_RAMP.x + 8.2, run + 0.4]], [[gate, -53], [gate, -66], [-147, -78], [-139, run], [-128, run - 1]], [[gate + 1.4, -53], [gate + 1, -78]],
  ];
  const position: number[] = [], uv: number[] = [];
  for (const line of lines) {
    const curve = new THREE.CatmullRomCurve3(line.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const length = curve.getLength(), n = Math.ceil(length / 1.5), at = curve.getSpacedPoints(n);
    for (const wheel of [-0.8, 0.8]) {
      const edge = (i: number, o: number) => { const a = at[Math.max(0, i - 1)], b = at[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); return [at[i].x - (b.z - a.z) / l * o, 0.035, at[i].z + (b.x - a.x) / l * o]; };
      for (let i = 0; i < n; i++) {
        const [a, b, p, q] = [edge(i, wheel - 0.2), edge(i, wheel + 0.2), edge(i + 1, wheel - 0.2), edge(i + 1, wheel + 0.2)], v = length / n * i / 0.8, w = length / n * (i + 1) / 0.8;
        position.push(...a, ...b, ...p, ...b, ...q, ...p);
        uv.push(0, v, 1, v, 0, w, 1, v, 1, w, 0, w);
      }
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, color: 0x4a3518, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }));
  mesh.name = 'works-tracks';
  root.add(mesh);
}
