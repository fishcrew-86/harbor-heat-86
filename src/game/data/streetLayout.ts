import { beforeWreckerYard, WRECKER_YARD_AREA } from './wreckerYard';
import { ROOM_SOLID_ID } from './roomSolids';
import { WAYFINDING_POST_ID } from './wayfindingPosts';
import type { BuildingDef, CityConfig, RoadDef } from './types';
import { isShopFurniture } from './exchangeShops';
import { resolveCityPlacementVec3 } from './sites';
import { propColliderBox, type PropAssetId, type PropInstance } from './propLibrary';
import { querySupportSurface } from '../sim/math';
import { findStreetLampPositions, isInsideRoad } from './streetLamps';

/**
 * Where the street dressing goes: sidewalk runs, building entrances, and every placed prop (street lamps,
 * street furniture, dumpsters, dock clutter) as instances of the prop library. Deterministic and free of
 * rendering code, so the renderer, the sim and the camera all see the same props for every player and load.
 */

export const SIDEWALK_W = 3.0;
export const SIDEWALK_TOP = 0.08;

/** Deterministic PRNG so the dressing is identical for every player and every load. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rect = { x0: number; x1: number; z0: number; z1: number };
export const rectOf = (x: number, z: number, w: number, d: number, pad = 0): Rect => ({ x0: x - w / 2 - pad, x1: x + w / 2 + pad, z0: z - d / 2 - pad, z1: z + d / 2 + pad });
export const inRect = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
/** (lx, lz) in a frame at (x, z) turned by yaw, to world (x, z) */
export const localToWorld = (x: number, z: number, yaw: number, lx: number, lz: number) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz] as const;

export interface SidewalkRun {
  road: RoadDef;
  side: number;
  a: number;
  b: number;
}

/** A building's street entrance: the face nearest a road, its centre and the yaw its fittings face out along. */
export interface Entrance {
  building: BuildingDef;
  index: number;
  fx: number;
  fz: number;
  yaw: number;
  faceW: number;
  tall: boolean;
}

/** The places dressing keeps clear of, shared with the renderer's ground breakup. */
export interface KeepClear {
  inRoad: (x: number, z: number, pad?: number, skip?: number) => boolean;
  inCanal: (z: number, pad?: number) => boolean;
  inWorld: (x: number, z: number, pad?: number) => boolean;
  buildingRects: Rect[];
  blockers: Rect[];
  circles: { x: number; z: number; r: number }[];
}

/** The spot just outside a door, kept free of solid props so nothing ever blocks a way in */
export interface Doorway {
  buildingId: string;
  x: number;
  z: number;
  r: number;
}

export interface StreetLayout {
  keep: KeepClear;
  sidewalkRuns: SidewalkRun[];
  crosswalks: Crosswalk[];
  entrances: Entrance[];
  doorways: Doorway[];
  props: PropInstance[];
}

/** The navigation bake and road paint share the same kerb-to-kerb strip and landings. */
export interface Crosswalk {
  roadId: string;
  strip: Rect;
  from: { x: number; z: number };
  to: { x: number; z: number };
}

/** Supplement junction crossings with clear mid-block and bridge approach crossings.
 * Existing indices stay stable. Future road paint can use this same list. */
export function pedestrianCrossings(city: CityConfig): Crosswalk[] {
  const { crosswalks, keep, props } = streetLayout(city);
  const result = crosswalks.slice();
  const blocked = [...keep.blockers, ...keep.buildingRects];
  for (const p of props) {
    const box = propColliderBox(p);
    if (box) blocked.push({ x0: box.minX, x1: box.maxX, z0: box.minZ, z1: box.maxZ });
  }
  for (const r of city.roads) {
    if (r.shape || r.surface === 'dirt' || city.landingStrips?.some((s) => s.id === r.id)) continue;
    const ns = r.orientation === 'ns';
    const length = ns ? r.depth : r.width, span = ns ? r.width : r.depth;
    const add = (t: number, approach = false) => {
      const x = ns ? r.x : r.x + t, z = ns ? r.z + t : r.z;
      const strip = rectOf(x, z, ns ? span : 2, ns ? (approach ? 3 : 2) : span);
      const overlaps = (b: Rect, pad: number) => strip.x0 < b.x1 + pad && strip.x1 > b.x0 - pad &&
        strip.z0 < b.z1 + pad && strip.z1 > b.z0 - pad;
      if (city.roads.some((s) => s !== r && overlaps(rectOf(s.x, s.z, s.width, s.depth), 2))) return false;
      if (result.some((c) => overlaps(c.strip, approach ? 0 : 24))) return false;
      const end = (side: number) => ns ? { x: x + side * (span + 3) / 2, z } : { x, z: z + side * (span + 3) / 2 };
      const from = end(-1), to = end(1);
      // Only the ends need extra space for a landing. Leave clearance along
      // both edges for a pedestrian radius plus half the sampling interval.
      const marginX = ns ? 2.15 : 0.65, marginZ = ns ? 0.65 : 2.15;
      if (blocked.some((b) => strip.x0 < b.x1 + marginX && strip.x1 > b.x0 - marginX &&
          strip.z0 < b.z1 + marginZ && strip.z1 > b.z0 - marginZ)) return false;
      if ([from, to, { x, z }].some((p) => querySupportSurface(city, p.x, p.z, 0).isWater)) return false;
      result.push({ roadId: r.id, strip, from, to });
      return true;
    };
    for (const b of city.bridges) {
      if (b.kind !== 'city_exit' || !ns || b.x !== r.x) continue;
      const side = Math.sign(b.z - r.z);
      if (Math.abs(Math.abs(b.z - r.z) - (length + b.widthZ) / 2) < 1) add(side * (length / 2 - 1.5), true);
    }
    if (r.id === 'lighthouse_causeway') continue; // narrow shoulders on both shores
    for (let t = -length / 2 + 8; t <= length / 2 - 8; t++) {
      if (add(t)) t += 48;
    }
  }
  return result;
}

function generateCrosswalks(city: CityConfig, runs: SidewalkRun[], keep: KeepClear, props: PropInstance[]) {
  const obstacles = [...keep.blockers, ...keep.buildingRects];
  for (const prop of props) {
    const box = propColliderBox(prop);
    if (box) obstacles.push({ x0: box.minX, x1: box.maxX, z0: box.minZ, z1: box.maxZ });
  }
  const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
  const result: Crosswalk[] = [];
  const strips = new Set(city.landingStrips?.map((r) => r.id));
  // Runs are emitted in increasing distance along each side of each road.
  for (let i = 1; i < runs.length; i++) {
    const { road, side, a } = runs[i];
    const previous = runs[i - 1];
    if (previous.road !== road || previous.side !== side) continue;
    const ns = road.orientation === 'ns';
    const offset = side * ((ns ? road.width : road.depth) + SIDEWALK_W) / 2;
    const point = (t: number, shift = 0) => ns
      ? { x: road.x + offset + shift, z: road.z + t }
      : { x: road.x + t, z: road.z + offset + shift };
    const from = point(previous.b);
    const to = point(a);
    const mid = point((previous.b + a) / 2);
    const crossed = city.roads.find((r) => r.orientation !== road.orientation && isInsideRoad(r, mid.x, mid.z));
    if (!crossed || crossed.shape === 'circle' || crossed.surface === 'dirt' || strips.has(crossed.id)) continue;
    // Each sampled run stops half a pavement width plus at most one sample from the kerb.
    const span = ns ? crossed.depth : crossed.width;
    const centre = ns ? crossed.z - road.z : crossed.x - road.x;
    const margin = SIDEWALK_W / 2 + 1.001;
    if (centre - span / 2 - previous.b > margin || a - centre - span / 2 > margin) continue;
    const strip = ns ? rectOf(mid.x, crossed.z, 2, span) : rectOf(crossed.x, mid.z, span, 2);
    if (result.some((other) => overlaps(other.strip, strip))) continue;
    const corridor = rectOf(mid.x, mid.z, ns ? 2 : a - previous.b, ns ? a - previous.b : 2);
    if (obstacles.some((box) => overlaps(box, corridor))) continue;
    if (city.roads.some((r) => r !== crossed && overlaps(corridor, rectOf(r.x, r.z, r.width, r.depth)))) continue;
    let dry = true;
    for (let t = previous.b; dry && t <= a; t += 0.5) {
      for (const shift of [-1, 0, 1]) {
        const p = point(t, shift);
        if (querySupportSurface(city, p.x, p.z, 0).isWater) dry = false;
      }
    }
    if (dry) result.push({ roadId: crossed.id, strip, from, to });
  }
  return result;
}

interface CachedStreetLayout {
  roads: CityConfig['roads'];
  props: CityConfig['props'];
  decks: CityConfig['decks'];
  pillars: CityConfig['pillars'];
  ramps: CityConfig['ramps'];
  bridges: CityConfig['bridges'];
  tunnels: CityConfig['tunnels'];
  layout: StreetLayout;
}
const cache = new WeakMap<CityConfig['buildings'], CachedStreetLayout>();

/** Keep-clear radius around a validated Site route: the largest solid prop's half-diagonal (~1.1 m) plus 0.3 m */
const ROUTE_CLEAR = 1.5;
/** How far past the lip of a jump onto a roof the ground stays clear (m) */
const ROOF_JUMP_GAP = 10;

/** The street layout for a city, computed once per city config (survives shallow clones). */

export function streetLayout(city: CityConfig): StreetLayout {
  const hit = cache.get(city.buildings);
  if (
    hit &&
    hit.roads === city.roads &&
    hit.props === city.props &&
    hit.decks === city.decks &&
    hit.pillars === city.pillars &&
    hit.ramps === city.ramps &&
    hit.bridges === city.bridges &&
    hit.tunnels === city.tunnels
  ) {
    return hit.layout;
  }
  const layout = buildLayout(city);
  cache.set(city.buildings, {
    roads: city.roads,
    props: city.props,
    decks: city.decks,
    pillars: city.pillars,
    ramps: city.ramps,
    bridges: city.bridges,
    tunnels: city.tunnels,
    layout,
  });
  return layout;
}

/** Most are far away, which the sides alone tell */
const inCircle = ({ x: cx, z: cz, r }: { x: number; z: number; r: number }, x: number, z: number) =>
  Math.abs(x - cx) < r && Math.abs(z - cz) < r && Math.hypot(x - cx, z - cz) < r;

function buildLayout(city: CityConfig): StreetLayout {
  const rand = rng(0x86_0086);
  const props: PropInstance[] = [];
  const put = (asset: PropAssetId, x: number, y: number, z: number, yaw: number, variant = 0) => {
    props.push({ id: `${asset}_${props.length}`, asset, x, y, z, yaw, variant });
  };

  /* ---------------- what to keep clear of ---------------- */
  const roads = city.roads;
  const roadRects = roads.map((r) => rectOf(r.x, r.z, r.width, r.depth));
  const inRoad = (x: number, z: number, pad = 0, skip = -1) => roads.some((r, i) => i !== skip && isInsideRoad(r, x, z, pad));
  // no sidewalks, kerbs or kerbside furniture on circular cul-de-sacs, dirt tracks or landing strips
  const runwayIds = new Set(city.landingStrips?.map((strip) => strip.id));
  const noKerb = (r: RoadDef) => r.shape === 'circle' || r.surface === 'dirt' || runwayIds.has(r.id);
  const buildingRects = city.buildings.map((bd) => rectOf(bd.x, bd.z, bd.width, bd.depth));
  const interiorRects = city.buildings.filter((bd) => bd.interior && bd.interior.dressing !== 'walk_in').map((bd) => rectOf(bd.x, bd.z, bd.width, bd.depth, 1.5));
  const decks = city.decks.filter((d) => d.overStreet !== true), pillars = city.pillars.filter((p) => !p.overStreet);
  const buildingIds = new Set(city.buildings.map((b) => b.id));
  const blockers: Rect[] = [
    ...decks.map((d) => rectOf(d.x, d.z, d.width, d.depth, 1)),
    ...pillars.map((p) => rectOf(p.x, p.z, p.width, p.depth, 1)),
    ...city.ramps.map((r) => {
      // a jump onto a roof keeps the gap before the building clear too, for cars that fall short to drive out of
      const gap = r.category === 'stunt' && r.baseY === 0 && buildingIds.has(r.landingTargetId ?? '') ? ROOF_JUMP_GAP : 0, long = r.length + gap;
      const len = Math.abs(r.dirX) > Math.abs(r.dirZ) ? [long, r.width] : [r.width, long];
      return rectOf(r.x + (r.dirX * gap) / 2, r.z + (r.dirZ * gap) / 2, len[0], len[1], gap ? 3 : 2);
    }),
    // a shop's own furniture stands behind its walls: it takes no pavement from the people outside
    // and collision-only props change nothing about where the street dressing goes
    ...city.props.filter((p) => !isShopFurniture(p.id) && !p.id.startsWith('wi_') && !p.id.startsWith(ROOM_SOLID_ID) && !p.id.startsWith(WAYFINDING_POST_ID)).map((p) => rectOf(p.x, p.z, p.width, p.depth, 1.2)),
  ];
  const circles: { x: number; z: number; r: number }[] = [
    ...city.freightNodes.map((n) => ({ x: n.x, z: n.z, r: n.radius + 2.5 })),
    // nothing in front of City Hall's signboard
    ...[resolveCityPlacementVec3(city, 'community_service_sign')].map((n) => ({ x: n.x, z: n.z, r: 7.5 })),
    ...city.frontBusinesses.map((f) => ({ x: f.x, z: f.z, r: 4 })),
    ...city.sites.flatMap(({ nodes }) => (nodes.shop_window ? [{ x: nodes.shop_window.x, z: nodes.shop_window.z, r: 4 }] : [])),
    ...city.spawns.map((s) => ({ x: s.x, z: s.z, r: 4 })),
    // where a marked car is picked up and left (getawayJobs.ts), and where a heist's van waits
    ...Object.keys(city.placements).filter((id) => /getaway/.test(id)).map((id) => ({ ...resolveCityPlacementVec3(city, id), r: 4 })),
    ...city.heistNodes.map((h) => ({ x: h.x, z: h.z, r: 4 })),
    ...city.secretTriggers.map((t) => ({ x: (t as { x: number }).x, z: (t as { z: number }).z, r: 6 })),
    ...city.garageBays.map((g) => ({ x: g.x, z: g.z, r: 4 })),
  ];
  const inCanal = (z: number, pad = 2) => z > city.canalMinZ - pad && z < city.canalMaxZ + pad;
  const inWorld = (x: number, z: number, pad = 3) => Math.abs(x) < city.worldHalfX - pad && Math.abs(z) < city.worldHalfZ - pad;
  const placed: { x: number; z: number }[] = [];
  const clear = (x: number, z: number, opts: { building?: number; spacing?: number } = {}) => {
    if (!inWorld(x, z) || inCanal(z, 3) || inRoad(x, z, 0.3)) return false;
    if (buildingRects.some((r) => inRect({ x0: r.x0 - (opts.building ?? 0.4), x1: r.x1 + (opts.building ?? 0.4), z0: r.z0 - (opts.building ?? 0.4), z1: r.z1 + (opts.building ?? 0.4) }, x, z))) return false;
    if (blockers.some((r) => inRect(r, x, z))) return false;
    if (circles.some((c) => inCircle(c, x, z))) return false;
    const sp = opts.spacing ?? 3;
    return !placed.some((p) => Math.hypot(x - p.x, z - p.z) < sp);
  };

  /* ---------------- street lamps: every 26 m along both kerbs ---------------- */
  // the axis each lamp's kerb runs along, so a lamp that has to move off a doorway slides along its own kerb
  const kerbAxis = new Map<PropInstance, 'x' | 'z'>();
  const inAnyRoad = (x: number, z: number, skip: number) =>
    roads.some((r, i) => i !== skip && Math.abs(x - r.x) < r.width / 2 + 0.2 && Math.abs(z - r.z) < r.depth / 2 + 0.2);
  const circularRoads = roads.some((r) => r.shape === 'circle');
  if (circularRoads) {
    for (const lamp of findStreetLampPositions(city)) {
      put('street_lamp', lamp.x, 0, lamp.z, 0);
      if (lamp.axis) kerbAxis.set(props[props.length - 1], lamp.axis);
    }
  }
  if (!circularRoads) roads.forEach((r, ri) => {
    const step = 26;
    if (r.orientation === 'ns') {
      for (let z = r.z - r.depth / 2 + 8; z < r.z + r.depth / 2 - 4; z += step) {
        for (const side of [-1, 1]) {
          const x = r.x + side * (r.width / 2 + 0.7);
          if (!inAnyRoad(x, z, ri)) {
            put('street_lamp', x, 0, z + (side > 0 ? step / 2 : 0), 0);
            kerbAxis.set(props[props.length - 1], 'z');
          }
        }
      }
    } else {
      for (let x = r.x - r.width / 2 + 8; x < r.x + r.width / 2 - 4; x += step) {
        for (const side of [-1, 1]) {
          const z = r.z + side * (r.depth / 2 + 0.7);
          if (!inAnyRoad(x, z, ri)) {
            put('street_lamp', x + (side > 0 ? step / 2 : 0), 0, z, 0);
            kerbAxis.set(props[props.length - 1], 'x');
          }
        }
      }
    }
  });

  /* ---------------- sidewalk runs ---------------- */
  // Each road gets a sidewalk on both sides, cut wherever it would cross another road, the canal, a ramp,
  // a garage deck or a walk-in interior. Runs are sampled every metre.
  const sidewalkRuns: SidewalkRun[] = [];
  roads.forEach((r, ri) => {
    if (noKerb(r)) return;
    const ns = r.orientation === 'ns';
    const half = (ns ? r.depth : r.width) / 2;
    const off = (ns ? r.width : r.depth) / 2 + SIDEWALK_W / 2;
    for (const side of [-1, 1]) {
      let start: number | null = null;
      for (let t = -half; t <= half + 0.001; t += 1) {
        const x = ns ? r.x + side * off : r.x + t;
        const z = ns ? r.z + t : r.z + side * off;
        const ok =
          !inRoad(x, z, SIDEWALK_W / 2, ri) &&
          !inCanal(z, 1) &&
          inWorld(x, z, 1.5) &&
          !interiorRects.some((rc) => inRect(rc, x, z)) &&
          !blockers.slice(0, decks.length + pillars.length + city.ramps.length).some((rc) => inRect(rc, x, z));
        if (ok && start === null) start = t;
        if ((!ok || t + 1 > half + 0.001) && start !== null) {
          const end = ok ? t : t - 1;
          if (end - start >= 2) sidewalkRuns.push({ road: r, side, a: start, b: end });
          start = null;
        }
      }
    }
  });

  /* ---------------- building entrances (before the furniture, which keeps clear of every door) ---------------- */
  const entrances: Entrance[] = [];
  const doorways: Doorway[] = [];
  // walk-in buildings: the door is centred on the interior's door side
  const DOOR_NORMAL = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] } as const;
  for (const bd of city.buildings) {
    if (!bd.interior || bd.baseY > 0.5) continue;
    const sides = new Set([bd.interior.doorSide, bd.interior.secondaryDoorSide, ...(bd.interior.additionalDoorSides ?? [])]);
    for (const side of sides) {
      if (!side) continue;
      const [nx, nz] = DOOR_NORMAL[side];
      const off = bd.interior.doorOffsets?.[side] ?? 0; // along the wall: +x on north/south walls, +z on east/west
      doorways.push({ buildingId: bd.id, x: bd.x + nx * (bd.width / 2 + 1.6) + (nz ? off : 0), z: bd.z + nz * (bd.depth / 2 + 1.6) + (nx ? off : 0), r: (bd.interior.doorSizes?.[side]?.width ?? bd.interior.doorWidth) / 2 + 2 });
    }
  }
  const backs: { bd: BuildingDef; back: { nx: number; nz: number } }[] = [];
  const distToRoad = (x: number, z: number) =>
    Math.min(...roadRects.map((rc) => Math.hypot(Math.max(rc.x0 - x, 0, x - rc.x1), Math.max(rc.z0 - z, 0, z - rc.z1))));
  city.buildings.forEach((bd, i) => {
    // a walk-in building's yard is laid out like any other's; only its entrance is drawn with the building
    const walkIn = bd.interior?.dressing === 'walk_in';
    if ((bd.interior && !walkIn) || bd.houseRoof || bd.shopfront || bd.baseY > 0.5 || bd.width < 5 || bd.depth < 5) return;
    // the face nearest a road gets the entrance
    const faces = [
      { nx: 0, nz: 1, w: bd.width },
      { nx: 0, nz: -1, w: bd.width },
      { nx: 1, nz: 0, w: bd.depth },
      { nx: -1, nz: 0, w: bd.depth },
    ].map((f) => ({ ...f, d: distToRoad(bd.x + f.nx * (bd.width / 2 + 3), bd.z + f.nz * (bd.depth / 2 + 3)) }));
    faces.sort((a, c) => a.d - c.d);
    const f = faces[0];
    if (f.d > 14) return;
    const e = { building: bd, index: i, fx: bd.x + f.nx * (bd.width / 2), fz: bd.z + f.nz * (bd.depth / 2), yaw: Math.atan2(f.nx, f.nz), faceW: f.w, tall: bd.height > 14 };
    if (!walkIn) entrances.push(e);
    // keep the doorway and the path out to the kerb free of furniture (solid props must never block a door)
    const [dx, dz] = localToWorld(e.fx, e.fz, e.yaw, 0, 1.6);
    doorways.push({ buildingId: bd.id, x: dx, z: dz, r: (e.tall ? 2.6 : 1.6) / 2 + 2 });
    backs.push({ bd, back: faces[faces.length - 1] });
  });

  circles.push(...doorways); // keep every doorway clear of the furniture placed below
  // ...and every validated route from the road to a Site node (front doors, back doors, carry-out routes),
  // sampled each metre at ground level, wide enough for the biggest prop plus the validator's 0.3 m (#121)
  const routeClear: { x: number; z: number; r: number }[] = [];
  for (const site of city.sites) {
    for (const node of Object.values(site.nodes)) {
      if (!node.approach) continue;
      const road = city.roadGraph.find(({ id }) => id === node.approach!.roadNodeId);
      if (!road) continue;
      const pts = [{ x: road.x, y: 0, z: road.z }, ...node.approach.via, { x: node.x, y: node.baseY, z: node.z }];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          if (a.y + (b.y - a.y) * t > 0.5) continue; // props only stand at street level
          routeClear.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, r: ROUTE_CLEAR });
        }
      }
    }
  }
  circles.push(...routeClear);
  // Street lamps were placed before doors and routes were known. A lamp standing in front of a door or on a
  // route slides along its kerb until it's clear (keeping the light), and only goes if no spot nearby works.
  const keepOut = [...doorways, ...routeClear];
  // ...and lamps also stay out of the view of a Quick Stop's shop front: the strip as wide as its front,
  // (and a little past each corner) from the front wall out across the kerb, so no pole stands in front of the sign
  const shopFronts: Rect[] = city.buildings.flatMap((bd) => {
    if (bd.interior?.role !== 'quick_stop' || bd.baseY > 0.5) return [];
    const [nx, nz] = DOOR_NORMAL[bd.interior.doorSide];
    const hw = bd.width / 2;
    const hd = bd.depth / 2;
    const reach = 22;
    const wing = 3; // past the corners too, so a pole beside the shop doesn't cut the sign from an angle
    if (nz) {
      const z0 = bd.z + nz * hd;
      return [{ x0: bd.x - hw - wing, x1: bd.x + hw + wing, z0: Math.min(z0, z0 + nz * reach), z1: Math.max(z0, z0 + nz * reach) }];
    }
    const x0 = bd.x + nx * hw;
    return [{ x0: Math.min(x0, x0 + nx * reach), x1: Math.max(x0, x0 + nx * reach), z0: bd.z - hd - wing, z1: bd.z + hd + wing }];
  });
  // ...and off the ramps: a pole would come up through the slope
  const slopes: Rect[] = city.ramps.map((r) => {
    const alongX = Math.abs(r.dirX) > Math.abs(r.dirZ);
    return rectOf(r.x, r.z, alongX ? r.length : r.width, alongX ? r.width : r.length, 1);
  });
  const inHardKeepOut = (x: number, z: number) => keepOut.some((c) => inCircle(c, x, z)) || slopes.some((r) => inRect(r, x, z));
  const inKeepOut = (x: number, z: number) => inHardKeepOut(x, z) || shopFronts.some((r) => inRect(r, x, z));
  for (let i = props.length - 1; i >= 0; i--) {
    const lamp = props[i];
    if (lamp.asset !== 'street_lamp' || !inKeepOut(lamp.x, lamp.z)) continue;
    // slide along the kerb only (never across it, onto the sidewalk or into a lot), both ways at each distance;
    // a lamp on a cul-de-sac ring has no straight kerb, so it gives way instead
    const axis = kerbAxis.get(lamp);
    const along = axis === 'x';
    let moved = false;
    for (let d = 1; d <= 10 && !moved && axis; d++) {
      for (const [dx, dz] of along ? [[d, 0], [-d, 0]] : [[0, d], [0, -d]]) {
        const x = lamp.x + dx;
        const z = lamp.z + dz;
        const inBuilding = buildingRects.some((r) => x > r.x0 - 0.5 && x < r.x1 + 0.5 && z > r.z0 - 0.5 && z < r.z1 + 0.5);
        const nearLamp = props.some((p, j) => j !== i && p.asset === 'street_lamp' && Math.hypot(p.x - x, p.z - z) < 8);
        if (!inKeepOut(x, z) && !inRoad(x, z, 0.2) && !inBuilding && inWorld(x, z) && !nearLamp) {
          lamp.x = x;
          lamp.z = z;
          moved = true;
          break;
        }
      }
    }
    // a lamp only in a shop front's view keeps its light where it stands if it can't slide clear;
    // only a door or a route forces one out
    if (!moved && inHardKeepOut(lamp.x, lamp.z)) props.splice(i, 1);
  }

  /* ---------------- street furniture along the sidewalks ---------------- */
  // asset, weight, clearance radius
  const STREET: [PropAssetId, number, number][] = [
    ['hydrant', 3, 2.5],
    ['news_boxes', 2, 3],
    ['phone_booth', 1.2, 3.5],
    ['bench', 2, 3],
    ['bin', 3, 2.5],
    ['planter', 2, 3],
    ['litter', 3, 2],
  ];
  const totalW = STREET.reduce((s, p) => s + p[1], 0);
  const pick = () => {
    let t = rand() * totalW;
    for (const p of STREET) if ((t -= p[1]) <= 0) return p;
    return STREET[0];
  };
  for (const run of sidewalkRuns) {
    const r = run.road;
    const ns = r.orientation === 'ns';
    const off = (ns ? r.width : r.depth) / 2 + 2.2; // lamps stand at +0.7 m; furniture sits nearer the shopfronts
    // furniture faces the road: +Z of the prop points from the sidewalk toward the kerb
    const yaw = ns ? (run.side > 0 ? -Math.PI / 2 : Math.PI / 2) : run.side > 0 ? Math.PI : 0;
    for (let t = run.a + 3 + rand() * 4; t < run.b - 2; t += 6 + rand() * 7) {
      const x = ns ? r.x + run.side * off : r.x + t;
      const z = ns ? r.z + t : r.z + run.side * off;
      const [asset, , rad] = pick();
      if (!clear(x, z, { building: 0.2, spacing: rad })) continue;
      put(asset, x, SIDEWALK_TOP, z, yaw, asset === 'news_boxes' ? (rand() < 0.5 ? 0 : 1) : 0);
      placed.push({ x, z });
    }
  }

  /* ---------------- dumpsters against a side wall away from each entrance ---------------- */
  for (const { bd, back } of backs) {
    const along = back.nx === 0 ? bd.width : bd.depth;
    const ox = bd.x + back.nx * (bd.width / 2 + 1.0) + (back.nx === 0 ? along * 0.25 : 0);
    const oz = bd.z + back.nz * (bd.depth / 2 + 1.0) + (back.nz === 0 ? along * 0.25 : 0);
    if (clear(ox, oz, { building: 0, spacing: 3 })) {
      put('dumpster', ox, 0, oz, Math.atan2(back.nx, back.nz));
      placed.push({ x: ox, z: oz });
    }
  }

  /* ---------------- dock clutter at freight drop-offs and pickups ---------------- */
  const DOCK: PropAssetId[] = ['pallet_stack', 'drum_row', 'bollard_pair'];
  for (const n of city.freightNodes) {
    if (n.kind !== 'dropoff' && n.kind !== 'pickup') continue;
    const ring = n.radius + 2.6;
    const items = 6;
    for (let i = 0; i < items; i++) {
      const a = (i / items) * Math.PI * 2 + rand() * 0.5;
      const x = n.x + Math.cos(a) * (ring + rand() * 2);
      const z = n.z + Math.sin(a) * (ring + rand() * 2);
      if (!inWorld(x, z) || inCanal(z, 1) || inRoad(x, z, 0.5)) continue;
      if (buildingRects.some((r) => inRect(r, x, z)) || blockers.some((r) => inRect(r, x, z))) continue;
      if (placed.some((p) => Math.hypot(x - p.x, z - p.z) < 2.2)) continue;
      const asset = DOCK[i % 3];
      put(asset, x, n.baseY, z, a + Math.PI / 2, asset === 'pallet_stack' && rand() < 0.6 ? 1 : 0);
      placed.push({ x, z });
    }
  }

  // Nothing stands in a gate's opening. Moved last, and never dropped, so every other prop keeps its id and spot.
  for (const { axis, at, from, to } of city.kerbGates ?? []) {
    const across = axis === 'x' ? 'z' : 'x';
    for (const p of props) {
      if (p.asset === 'litter' || Math.abs(p[across] - at) > SIDEWALK_W + 1 || p[axis] < from || p[axis] > to) continue;
      const past = p.asset === 'street_lamp' ? 1 : 3;
      p[axis] = p[axis] - from < to - p[axis] ? from - past : to + past;
    }
  }

  // A tunnel's openings come last: they take away what would stand in the hole, and everything else stays where it was
  const holes = (city.tunnels ?? []).flatMap((t) => t.openings.map((o) => rectOf(o.x, o.z, o.width, o.depth, 1)));
  if (holes.length) {
    blockers.push(...holes);
    props.splice(0, props.length, ...props.filter((p) => !holes.some((r) => inRect(r, p.x, p.z))));
  }

  // So does a slab built out over the street: its pavement goes too, and the rest of the city stays as it was
  const over = city.decks.filter((d) => d.overStreet).map((d) => rectOf(d.x, d.z, d.width, d.depth, 0.3));
  if (over.length) {
    blockers.push(...over);
    props.splice(0, props.length, ...props.filter((p) => !over.some((r) => inRect(r, p.x, p.z))));
    for (const run of sidewalkRuns.splice(0)) {
      const ns = run.road.orientation === 'ns', off = run.side * ((ns ? run.road.width : run.road.depth) + SIDEWALK_W) / 2;
      const covered = (t: number) => over.some((r) => (ns ? inRect(r, run.road.x + off, run.road.z + t) : inRect(r, run.road.x + t, run.road.z + off)));
      let { a, b } = run;
      while (a < b && covered(a)) a++;
      while (b > a && covered(b)) b--;
      if (b - a >= 2) sidewalkRuns.push({ ...run, a, b });
    }
  }

  const keep = { inRoad, inCanal, inWorld, buildingRects, blockers, circles };
  // Only bake and validation consumers need crossing geometry during this phase.
  let crossings: Crosswalk[] | undefined;
  const before = beforeWreckerYard(city), yard = WRECKER_YARD_AREA;
  if (before) {
    const all = buildLayout(before).props;
    props.splice(0, props.length, ...all.filter((p) => p.x < yard.x0 || p.x > yard.x1 || p.z < yard.z0 || p.z > yard.z1 + 1));
  }

  return {
    keep, sidewalkRuns, entrances, doorways, props,
    get crosswalks() { return crossings ??= generateCrosswalks(city, sidewalkRuns, keep, props); },
  };
}

/** Whether any raised sidewalk lies inside `area` */
export function onSidewalk(city: CityConfig, area: Rect): boolean {
  return streetLayout(city).sidewalkRuns.some(({ road: r, side, a, b }) => {
    const ns = r.orientation === 'ns';
    const across = side * ((ns ? r.width : r.depth) + SIDEWALK_W) / 2, mid = (a + b) / 2, len = b - a + 1;
    const run = ns ? rectOf(r.x + across, r.z + mid, SIDEWALK_W, len) : rectOf(r.x + mid, r.z + across, len, SIDEWALK_W);
    return run.x0 < area.x1 && run.x1 > area.x0 && run.z0 < area.z1 && run.z1 > area.z0;
  });
}
