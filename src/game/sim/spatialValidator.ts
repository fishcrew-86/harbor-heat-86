import { overlapsVehicleSpace } from '../data/streetLamps';
import type { CityConfig, SpatialIssue, SpatialValidationReport } from '../data/types';
import { findPlacement } from '../data/sites';
import { sampleHeightfield } from '../data/terrain';
import { findConnectedRoadPath } from './pathfinding';
import { buildSolidColliders, querySupportSurface, sampleRampSurface, type SolidBox } from './math';
import { BoxIndex } from './nearby';
import { streetLayout } from '../data/streetLayout';
import { propColliderBox } from '../data/propLibrary';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { validateTunnels } from './tunnelValidator';

const TOLERANCE = 0.025;

function boxesOverlapXZ(
  ax: number,
  az: number,
  aw: number,
  ad: number,
  bx: number,
  bz: number,
  bw: number,
  bd: number,
  margin = 0.01
): boolean {
  return (
    Math.abs(ax - bx) < (aw + bw) * 0.5 - margin &&
    Math.abs(az - bz) < (ad + bd) * 0.5 - margin
  );
}

/**
 * Validates every geometric and spatial invariant of the 480m x 360m Two-Zone Bay Map:
 * - Buildings sit flush on ground, don't overlap each other, roads, or the harbor canal
 * - Walkable Hero Interiors have valid doorway widths & unobstructed entry aprons
 * - Garage decks, pillars, and parapets sit flush on exact slab elevations
 * - Ramps start flush on support surfaces, meet target decks seamlessly, and have approach clearance
 * - Service Bridge & all 3 City Exit Bridges span exact gaps with valid clearance
 * - Street Gantries sit flush on ground with >= 6.0m headroom
 * - Props, Spawns, and Safe Zones sit flush and clear of colliders
 */
export function validateCitySpatialInvariants(city: CityConfig): SpatialValidationReport {
  const issues: SpatialIssue[] = [];
  let checkedInteriors = 0;
  const terrain = city.terrain;
  if (terrain && (
    !Number.isInteger(terrain.rows) || !Number.isInteger(terrain.columns) ||
    terrain.rows < 2 || terrain.columns < 2 ||
    !Number.isFinite(terrain.cellSize) || terrain.cellSize <= 0 ||
    !Number.isFinite(terrain.minX) || !Number.isFinite(terrain.minZ) ||
    terrain.heights.length !== terrain.rows * terrain.columns ||
    Array.from(terrain.heights).some((height) => !Number.isFinite(height))
  )) {
    issues.push({ severity: 'error', code: 'INVALID_HEIGHTFIELD', entityId: city.name, message: 'Terrain needs a complete grid of finite heights and a positive cell size' });
    return {
      passed: false,
      issues,
      checkedBuildings: 0,
      checkedInteriors: 0,
      checkedRamps: 0,
      checkedBridges: 0,
      checkedDecks: 0,
      checkedPillars: 0,
      checkedGantries: 0,
      checkedSpawns: 0,
      checkedTunnels: 0,
    };
  }

  for (const [feature, placement] of Object.entries(city.placements)) {
    if (!findPlacement(city.sites, placement)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_PLACEMENT',
        entityId: feature,
        message: `Placement ${feature} references missing Site/node ${placement.siteId}/${placement.nodeId}`,
      });
    }
  }

  // A front a player can buy is never a heist or stick-up target
  const inside = (b: CityConfig['buildings'][number], x: number, z: number) => Math.abs(x - b.x) <= b.width / 2 && Math.abs(z - b.z) <= b.depth / 2;
  const targets = new Map(city.heistNodes.map((h) => [city.placements[h.id]?.siteId ?? city.buildings.find((b) => inside(b, h.x, h.z))?.id, h.name]));
  for (const b of city.buildings) if (b.interior?.role === 'quick_stop') targets.set(b.id, 'the stick-up at its till');
  for (const front of city.frontBusinesses) {
    const target = targets.get(front.buildingId);
    if (target) issues.push({ severity: 'error', code: 'FRONT_IS_TARGET', entityId: front.id, message: `${front.name} can be bought, so it can't also be the target of ${target}` });
  }

  // 1. Buildings flush with dry ground, non-overlapping and clear of roads
  for (let i = 0; i < city.buildings.length; i++) {
    const b = city.buildings[i];
    const groundY = terrain ? sampleHeightfield(terrain, b.x, b.z)?.y : 0;
    // or it stands on raised decks (a podium, or the storey below) that carry its walls all the way round at its base (#196, #858)
    const level = b.baseY > TOLERANCE ? city.decks.filter((d) => Math.abs(d.topY - b.baseY) <= TOLERANCE) : [];
    const carried = (x: number, z: number) => level.some((d) => Math.abs(x - d.x) <= d.width / 2 + TOLERANCE && Math.abs(z - d.z) <= d.depth / 2 + TOLERANCE);
    const steps = Math.ceil(Math.max(b.width, b.depth) / 0.5);
    const onDeck = level.length > 0 && Array.from({ length: steps + 1 }, (_, k) => k / steps - 0.5).every((t) => [-0.5, 0.5].every((side) =>
      carried(b.x + t * b.width, b.z + side * b.depth) && carried(b.x + side * b.width, b.z + t * b.depth)));
    if (!onDeck && (groundY === undefined || (terrain && groundY < city.waterY) || Math.abs(b.baseY - groundY) > TOLERANCE)) {
      issues.push({ severity: 'error', code: 'BUILDING_NOT_GROUNDED', entityId: b.id, message: `Building ${b.id} baseY=${b.baseY} does not meet dry ground at ${groundY}` });
    }
    // Must not intrude into harbor canal
    const bMinZ = b.z - b.depth * 0.5;
    const bMaxZ = b.z + b.depth * 0.5;
    if (!terrain && bMaxZ > city.canalMinZ + 0.1 && bMinZ < city.canalMaxZ - 0.1) {
      issues.push({ severity: 'error', code: 'BUILDING_IN_CANAL', entityId: b.id, message: `Building ${b.id} overlaps harbor canal z=[${city.canalMinZ}, ${city.canalMaxZ}]` });
    }
    for (let j = i + 1; j < city.buildings.length; j++) {
      const o = city.buildings[j];
      // one may stand on the other's roof (a tower's crown), but not share its height
      const apart = b.baseY >= o.baseY + o.height - TOLERANCE || o.baseY >= b.baseY + b.height - TOLERANCE;
      if (!apart && boxesOverlapXZ(b.x, b.z, b.width, b.depth, o.x, o.z, o.width, o.depth)) {
        issues.push({ severity: 'error', code: 'BUILDING_OVERLAP', entityId: b.id, message: `Building ${b.id} overlaps ${o.id}` });
      }
    }
    for (const r of city.roads) {
      if (boxesOverlapXZ(b.x, b.z, b.width, b.depth, r.x, r.z, r.width, r.depth, 0.2)) {
        issues.push({ severity: 'error', code: 'BUILDING_BLOCKS_ROAD', entityId: b.id, message: `Building ${b.id} intrudes into road ${r.id}` });
      }
    }
    if (b.interior) {
      checkedInteriors++;
      if (b.interior.doorWidth < 3.2 || b.interior.doorHeight < 2.8) {
        issues.push({ severity: 'error', code: 'INTERIOR_DOOR_TOO_SMALL', entityId: b.id, message: `Interior ${b.id} door (${b.interior.doorWidth}x${b.interior.doorHeight}) too tight` });
      }
    }
  }

  // 2. Pillars grounded flush and meeting deck underside flush
  for (const p of city.pillars) {
    let baseOk = Math.abs(p.baseY) <= TOLERANCE;
    if (!baseOk) {
      for (const d of city.decks) {
        if (Math.abs(p.baseY - d.topY) <= TOLERANCE && Math.abs(p.x - d.x) <= d.width * 0.5 + 0.05 && Math.abs(p.z - d.z) <= d.depth * 0.5 + 0.05) {
          baseOk = true;
          break;
        }
      }
    }
    if (!baseOk) {
      issues.push({ severity: 'error', code: 'PILLAR_BASE_FLOATING', entityId: p.id, message: `Pillar ${p.id} baseY=${p.baseY} floating` });
    }
    let topOk = false;
    for (const d of city.decks) {
      const undersideY = d.topY - d.thickness;
      if (Math.abs(p.topY - undersideY) <= TOLERANCE && Math.abs(p.x - d.x) <= d.width * 0.5 + 0.05 && Math.abs(p.z - d.z) <= d.depth * 0.5 + 0.05) {
        topOk = true;
        break;
      }
    }
    if (!topOk) {
      issues.push({ severity: 'error', code: 'PILLAR_TOP_GAP', entityId: p.id, message: `Pillar ${p.id} topY=${p.topY} does not meet deck underside` });
    }
  }

  // 3. Parapets flush on decks
  for (const para of city.parapets) {
    const supported = city.decks.some(
      (d) => Math.abs(para.baseY - d.topY) <= TOLERANCE && Math.abs(para.x - d.x) <= d.width * 0.5 + 0.3 && Math.abs(para.z - d.z) <= d.depth * 0.5 + 0.3
    );
    if (!supported) {
      issues.push({ severity: 'error', code: 'PARAPET_FLOATING', entityId: para.id, message: `Parapet ${para.id} baseY=${para.baseY} floating` });
    }
  }

  // 4. Ramps
  const colliders = buildSolidColliders(city);
  for (const strip of city.landingStrips ?? []) {
    const runwayGround = querySupportSurface(city, strip.x, strip.z, 0);
    const along = (strip.orientation === 'ns' ? strip.depth : strip.width) / 2 + 8;
    const across = (strip.orientation === 'ns' ? strip.width : strip.depth) / 2;
    let clear = true;
    for (let length = -along; length <= along && clear; length += 1) {
      for (const width of [-across, 0, across]) {
        const x = strip.x + (strip.orientation === 'ns' ? width : length);
        const z = strip.z + (strip.orientation === 'ns' ? length : width);
        const ground = querySupportSurface(city, x, z, runwayGround.y);
        if (ground.isWater || Math.abs(ground.y - runwayGround.y) > 0.35 ||
          colliders.some((box) => box.maxY > runwayGround.y + 0.25 && box.minY < runwayGround.y + 5 &&
            x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ)) {
          clear = false;
          break;
        }
      }
    }
    if (!clear) issues.push({ severity: 'error', code: 'RUNWAY_OBSTRUCTED', entityId: strip.id, message: 'Landing strip or its runout lacks level support or clearance' });
  }
  // routes must also clear the street props placed by the shared layout: they collide from #115 on (#121)
  const routeColliders: SolidBox[] = [...colliders, ...streetLayout(city).props.map(propColliderBox).filter((box): box is SolidBox => box !== null)];
  const routeIndex = new BoxIndex(routeColliders), nearRoute = (x: number, z: number) => routeIndex.near(x, z, 0.3)?.values() ?? routeColliders.keys();
  const inTheWay = (x: number, y: number, z: number) => {
    for (const i of nearRoute(x, z)) {
      const box = routeColliders[i];
      if (y + 1.8 > box.minY && y + 0.05 < box.maxY && x >= box.minX - 0.3 && x <= box.maxX + 0.3 && z >= box.minZ - 0.3 && z <= box.maxZ + 0.3) return true;
    }
    return false;
  };
  const roadOrigin = city.roadGraph[0];
  for (const site of city.sites) {
    for (const [nodeId, node] of Object.entries(site.nodes)) {
      if (!node.approach) continue;
      let roadPoint: { x: number; y: number; z: number } | undefined;
      const dock = node.approach.dock;
      if (dock) {
        // reached by boat (#109): the way in starts at a dock's landing, and the dock needs a berth on open water
        const dockSite = city.sites.find(({ id }) => id === dock.siteId);
        const landing = dockSite?.nodes[dock.nodeId];
        const berth = dockSite?.nodes.berth;
        if (!landing || !berth || !querySupportSurface(city, berth.x, berth.z, city.waterY).isWater) {
          issues.push({ severity: 'error', code: 'SITE_ENTRY_UNREACHABLE', entityId: site.id, message: `${nodeId} has no dock with a berth on open water` });
          continue;
        }
        roadPoint = { x: landing.x, y: landing.baseY, z: landing.z };
      } else {
        const road = city.roadGraph.find(({ id }) => id === node.approach?.roadNodeId);
        roadPoint = road && { x: road.x, y: 0, z: road.z };
        if (!roadPoint || !roadOrigin || !findConnectedRoadPath(city, { ...roadOrigin, y: 0 }, roadPoint)) {
          issues.push({ severity: 'error', code: 'SITE_ENTRY_UNREACHABLE', entityId: site.id, message: `${nodeId} has no connected road approach` });
          continue;
        }
      }
      const points = [roadPoint, ...node.approach.via, { x: node.x, y: node.baseY, z: node.z }];
      let blocked = false;
      for (let i = 1; i < points.length && !blocked; i++) {
        const start = points[i - 1];
        const end = points[i];
        const samples = Math.max(1, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z) / 0.25));
        for (let step = 0; step <= samples && !blocked; step++) {
          const t = step / samples;
          const x = start.x + (end.x - start.x) * t;
          const y = start.y + (end.y - start.y) * t;
          const z = start.z + (end.z - start.z) * t;
          const support = querySupportSurface(city, x, z, y + 0.2);
          blocked = support.isWater || Math.abs(support.y - y) > 0.25 || inTheWay(x, y, z);
        }
      }
      if (blocked) {
        issues.push({ severity: 'error', code: 'SITE_ENTRY_BLOCKED', entityId: site.id, message: `${nodeId} approach lacks clearance or support` });
      }
    }
  }
  for (const r of city.ramps) {
    // Ramps stand beside a street, never on it, so traffic and pavements stay clear (#515)
    const halfX = (r.dirX ? r.length : r.width) / 2, halfZ = (r.dirX ? r.width : r.length) / 2;
    const street = city.roads.find((q) => Math.abs(r.x - q.x) < halfX + q.width / 2 - TOLERANCE && Math.abs(r.z - q.z) < halfZ + q.depth / 2 - TOLERANCE);
    if (street) issues.push({ severity: 'error', code: 'RAMP_ON_STREET', entityId: r.id, message: `Ramp ${r.id} stands on street ${street.id}` });
    const entryX = r.x - r.dirX * (r.length * 0.5 + 0.1);
    const entryZ = r.z - r.dirZ * (r.length * 0.5 + 0.1);
    const support = querySupportSurface(city, entryX, entryZ, r.baseY + 0.2);
    if (Math.abs(support.y - r.baseY) > TOLERANCE) {
      issues.push({ severity: 'error', code: 'RAMP_ENTRY_MISMATCH', entityId: r.id, message: `Ramp ${r.id} baseY=${r.baseY} != support y=${support.y}` });
    }
    const s0 = sampleRampSurface(r, r.x - r.dirX * r.length * 0.5, r.z - r.dirZ * r.length * 0.5);
    const s1 = sampleRampSurface(r, r.x + r.dirX * r.length * 0.5, r.z + r.dirZ * r.length * 0.5);
    if (!s0 || !s1 || Math.abs(s0.y - r.baseY) > TOLERANCE || Math.abs(s1.y - r.topY) > TOLERANCE) {
      issues.push({ severity: 'error', code: 'RAMP_PROFILE_ERROR', entityId: r.id, message: `Ramp ${r.id} profile error` });
    }
    if (r.category === 'garage' || r.category === 'return') {
      const exitX = r.x + r.dirX * (r.length * 0.5 + 0.35);
      const exitZ = r.z + r.dirZ * (r.length * 0.5 + 0.35);
      const exitSurf = querySupportSurface(city, exitX, exitZ, r.topY + 0.2);
      if (Math.abs(exitSurf.y - r.topY) > TOLERANCE) {
        issues.push({ severity: 'error', code: 'RAMP_EXIT_MISMATCH', entityId: r.id, message: `Ramp ${r.id} topY=${r.topY} != exit y=${exitSurf.y}` });
      }
    } else {
      // Stunt ramps must have a dry, collider-free recovery landing zone ahead of the lip
      const minDist = r.category === 'canal_stunt' ? 18 : 4;
      const maxDist = r.category === 'canal_stunt' ? 56 : 28;
      let hasSafeLanding = false;
      for (let d = minDist; d <= maxDist; d += 2) {
        const lx = r.x + r.dirX * (r.length * 0.5 + d);
        const lz = r.z + r.dirZ * (r.length * 0.5 + d);
        const landing = querySupportSurface(city, lx, lz, r.topY + 1);
        if (landing.isWater) continue;
        const blocked = colliders.some(
          (box) => landing.y + 1.8 > box.minY && landing.y + 0.4 < box.maxY &&
            lx >= box.minX - 1.0 && lx <= box.maxX + 1.0 && lz >= box.minZ - 1.0 && lz <= box.maxZ + 1.0
        );
        if (!blocked) {
          hasSafeLanding = true;
          break;
        }
      }
      if (!hasSafeLanding) {
        issues.push({ severity: 'error', code: 'RAMP_NO_SAFE_LANDING', entityId: r.id, message: `Stunt ramp ${r.id} has no dry, unobstructed landing recovery zone` });
      }
    }
    const probeDist = Math.min(r.approachClearance, 7.0);
    for (let d = 2.0; d <= probeDist; d += 2.5) {
      const px = r.x - r.dirX * (r.length * 0.5 + d);
      const pz = r.z - r.dirZ * (r.length * 0.5 + d);
      for (const box of colliders) {
        if (r.baseY + 1.8 <= box.minY || r.baseY + 0.4 >= box.maxY) continue;
        if (px >= box.minX - 1.2 && px <= box.maxX + 1.2 && pz >= box.minZ - 1.2 && pz <= box.maxZ + 1.2) {
          issues.push({ severity: 'error', code: 'RAMP_APPROACH_BLOCKED', entityId: r.id, message: `Ramp ${r.id} approach blocked by ${box.id}` });
        }
      }
    }
  }

  // 5. Bridges (both Service Bridge and City Exit Bridges)
  for (const br of city.bridges) {
    if (br.kind === 'service') {
      const leftSurf = querySupportSurface(city, br.x - br.lengthX * 0.5 - 0.1, br.z, br.topY + 0.2);
      const rightSurf = querySupportSurface(city, br.x + br.lengthX * 0.5 + 0.1, br.z, br.topY + 0.2);
      if (Math.abs(leftSurf.y - br.topY) > TOLERANCE) {
        issues.push({ severity: 'error', code: 'BRIDGE_LEFT_GAP', entityId: br.id, message: `Bridge ${br.id} west end mismatch` });
      }
      if (Math.abs(rightSurf.y - br.topY) > TOLERANCE) {
        issues.push({ severity: 'error', code: 'BRIDGE_RIGHT_GAP', entityId: br.id, message: `Bridge ${br.id} east end mismatch` });
      }
      if (br.topY - br.thickness - br.groundY < 4.0) {
        issues.push({ severity: 'error', code: 'BRIDGE_LOW_CLEARANCE', entityId: br.id, message: `Bridge ${br.id} headroom < 4.0m` });
      }
    } else {
      // City exit bridge must span canalMinZ..canalMaxZ flush at y=0
      const minZ = br.z - br.widthZ * 0.5;
      const maxZ = br.z + br.widthZ * 0.5;
      if (minZ > city.canalMinZ + TOLERANCE || maxZ < city.canalMaxZ - TOLERANCE) {
        issues.push({ severity: 'error', code: 'EXIT_BRIDGE_SHORT', entityId: br.id, message: `Exit bridge ${br.id} does not fully span canal [${city.canalMinZ}, ${city.canalMaxZ}]` });
      }
      if (Math.abs(br.topY) > TOLERANCE) {
        issues.push({ severity: 'error', code: 'EXIT_BRIDGE_ELEVATION', entityId: br.id, message: `Exit bridge ${br.id} topY=${br.topY} != 0` });
      }
      // Verify north and south approaches land on dry, level ground
      for (const zProbe of [minZ - 0.5, maxZ + 0.5]) {
        const surf = querySupportSurface(city, br.x, zProbe, br.topY + 0.25);
        if (surf.isWater || Math.abs(surf.y - br.topY) > 0.25) {
          issues.push({ severity: 'error', code: 'EXIT_BRIDGE_APPROACH_INVALID', entityId: br.id, message: `Exit bridge ${br.id} approach at z=${zProbe.toFixed(1)} lacks dry level ground` });
        }
      }
    }
  }

  // 5b. Road crossings: every road centerline stays on dry support (never submerged in water)
  for (const r of city.roads) {
    const alongNS = r.orientation === 'ns';
    const halfLen = (alongNS ? r.depth : r.width) * 0.5;
    for (let s = -halfLen + 1; s <= halfLen - 1; s += 4) {
      const rx = r.x + (alongNS ? 0 : s);
      const rz = r.z + (alongNS ? s : 0);
      const surf = querySupportSurface(city, rx, rz, 2);
      if (surf.isWater) {
        issues.push({ severity: 'error', code: 'ROAD_OVER_WATER', entityId: r.id, message: `Road ${r.id} has submerged water gap at (${rx.toFixed(1)}, ${rz.toFixed(1)})` });
        break;
      }
    }
  }

  // 5c. Neighbouring starter hideout bays: grounded on dry surface and non-overlapping between distinct bays
  const starterBays: Array<{ id: string; x: number; z: number }> = [];
  for (const [feature, placement] of Object.entries(city.placements)) {
    if (!feature.startsWith('starter_bay_')) continue;
    const resolved = findPlacement(city.sites, placement);
    if (!resolved) continue;
    const surf = querySupportSurface(city, resolved.node.x, resolved.node.z, resolved.node.baseY + 0.25);
    if (surf.isWater || Math.abs(surf.y - resolved.node.baseY) > 0.25) {
      issues.push({ severity: 'error', code: 'HIDEOUT_BAY_INVALID', entityId: feature, message: `Hideout bay ${feature} is not on dry level ground` });
    }
    if (/^starter_bay_\d+_entry$/.test(feature)) {
      for (const prev of starterBays) {
        if (Math.hypot(resolved.node.x - prev.x, resolved.node.z - prev.z) < 4.5) {
          issues.push({ severity: 'error', code: 'HIDEOUT_BAY_OVERLAP', entityId: feature, message: `Hideout bay ${feature} overlaps ${prev.id}` });
        }
      }
      starterBays.push({ id: feature, x: resolved.node.x, z: resolved.node.z });
    }
  }

  // 6. Street Gantries
  for (const g of city.gantries) {
    if (Math.abs(g.baseY) > TOLERANCE) {
      issues.push({ severity: 'error', code: 'GANTRY_FLOATING', entityId: g.id, message: `Gantry ${g.id} baseY=${g.baseY} != 0` });
    }
    if (g.height < 6.0) {
      issues.push({ severity: 'error', code: 'GANTRY_LOW_CLEARANCE', entityId: g.id, message: `Gantry ${g.id} height=${g.height} < 6.0m` });
    }
  }

  // 7. Props
  for (const prop of city.props) {
    if (prop.kind === 'lamp' && overlapsVehicleSpace(city, prop.x, prop.z, Math.max(prop.width, prop.depth) / 2)) {
      issues.push({ severity: 'error', code: 'LAMP_BLOCKS_ROAD', entityId: prop.id, message: 'Street lamp overlaps a roadway, bridge, or vehicle apron' });
    }
    const surf = querySupportSurface(city, prop.x, prop.z, prop.baseY + 0.2);
    const stacked = prop.kind === 'container' && city.props.some((base) =>
      base !== prop && base.solid && base.kind === 'container' && base.yaw === prop.yaw &&
      Math.abs(base.baseY + base.height - prop.baseY) <= TOLERANCE &&
      Math.abs(prop.x - base.x) <= (base.width - prop.width) / 2 + TOLERANCE &&
      Math.abs(prop.z - base.z) <= (base.depth - prop.depth) / 2 + TOLERANCE
    );
    if (!stacked && Math.abs(surf.y - prop.baseY) > TOLERANCE) {
      issues.push({ severity: 'error', code: 'PROP_FLOATING', entityId: prop.id, message: `Prop ${prop.id} baseY=${prop.baseY} != surface y=${surf.y}` });
    }
  }

  // 8. Spawns
  for (let i = 0; i < city.spawns.length; i++) {
    const sp = city.spawns[i];
    const surf = querySupportSurface(city, sp.x, sp.z, sp.baseY + 0.2);
    // a boat (#233) spawns floating on open water, clear of land under its bow and stern
    if (VEHICLE_ARCHETYPES[sp.archetype]?.water) {
      const half = VEHICLE_ARCHETYPES[sp.archetype].length / 2;
      const ends = [-half, half].map((d) => querySupportSurface(city, sp.x + Math.sin(sp.yaw) * d, sp.z + Math.cos(sp.yaw) * d, city.waterY));
      if (!surf.isWater || ends.some((e) => !e.isWater)) {
        issues.push({ severity: 'error', code: 'BOAT_SPAWN_AGROUND', entityId: sp.id, message: `Boat spawn ${sp.id} is not on open water` });
      }
    } else if (Math.abs(surf.y - sp.baseY) > TOLERANCE || surf.isWater) {
      issues.push({ severity: 'error', code: 'SPAWN_FLOATING', entityId: sp.id, message: `Spawn ${sp.id} invalid surface y=${surf.y}` });
    }
    for (const box of colliders) {
      if (sp.baseY + 1.8 <= box.minY || sp.baseY + 0.3 >= box.maxY) continue;
      if (sp.x >= box.minX - 1.5 && sp.x <= box.maxX + 1.5 && sp.z >= box.minZ - 2.3 && sp.z <= box.maxZ + 2.3) {
        issues.push({ severity: 'error', code: 'SPAWN_IN_COLLIDER', entityId: sp.id, message: `Spawn ${sp.id} overlaps collider ${box.id}` });
      }
    }
    // nothing may be left in the way up a ramp: its foot, and a car's length more than its clear approach
    for (const r of city.ramps) {
      if (r.stairs || Math.abs(sp.baseY - r.baseY) > 1) continue;
      const dx = sp.x - r.x;
      const dz = sp.z - r.z;
      const along = dx * r.dirX + dz * r.dirZ + r.length / 2; // from the foot, up the ramp
      const across = Math.abs(dx * r.dirZ - dz * r.dirX);
      if (along > -(r.approachClearance + 5) && along < r.length && across < r.width / 2 + 2.5) {
        issues.push({ severity: 'error', code: 'SPAWN_ON_RAMP', entityId: sp.id, message: `Spawn ${sp.id} blocks the way up ${r.id}` });
      }
    }
    for (let j = i + 1; j < city.spawns.length; j++) {
      const other = city.spawns[j];
      const d = Math.hypot(sp.x - other.x, sp.z - other.z);
      if (d < 5.5) {
        issues.push({ severity: 'error', code: 'SPAWN_OVERLAP', entityId: sp.id, message: `Spawn ${sp.id} too close (${d.toFixed(1)}m) to ${other.id}` });
      }
    }
  }

  issues.push(...validateTunnels(city));

  return {
    passed: issues.filter((i) => i.severity === 'error').length === 0,
    checkedBuildings: city.buildings.length,
    checkedInteriors,
    checkedDecks: city.decks.length,
    checkedPillars: city.pillars.length,
    checkedRamps: city.ramps.length,
    checkedBridges: city.bridges.length,
    checkedGantries: city.gantries.length,
    checkedSpawns: city.spawns.length,
    checkedTunnels: city.tunnels?.length ?? 0,
    issues,
  };
}
