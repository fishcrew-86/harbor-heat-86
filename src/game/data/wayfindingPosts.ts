import type { CityConfig, PropDef } from './types';

/** Where the big wayfinding models stand (drawn by render/wayfindingProps.ts) and the parts of them that are solid. */

export interface WayfindingSpot { id: string; x: number; z: number; baseY: number; yaw: number; scale: number }

/** Props with this prefix only collide */
export const WAYFINDING_POST_ID = 'wayfinding_post_';

const DROP_SITE_IDS = ['smuggle_drop_lighthouse', 'smuggle_drop_cay', 'smuggle_drop_rocky'];
/** Between the inner sides of the feet of marshTrailGate.glb (m) */
const TRAIL_GATE_SPAN = 3.85;

/** A beacon beside each island's drop pad */
export function airDropBeacons(city: CityConfig): WayfindingSpot[] {
  return DROP_SITE_IDS.flatMap((id) => {
    const drop = city.sites.find((s) => s.id === id)?.nodes.drop;
    return drop ? [{ id, x: drop.x - 3.6, z: drop.z + 3.2, baseY: drop.baseY, yaw: -Math.PI / 2, scale: 1 }] : [];
  });
}

/** The price sign on the corner of Marsh Road Gas' lot, clear of both roads */
export function gasTotem(city: CityConfig): WayfindingSpot | null {
  const canopy = city.decks.find((d) => d.id === 'marsh_gas_canopy');
  return canopy ? { id: 'gas_totem', x: canopy.x - 6, z: canopy.z - 10, baseY: 0, yaw: -Math.PI / 2, scale: 1 } : null;
}

/** The timber gate over the South Marsh dirt track, a foot on either side of it */
export function marshTrailGate(city: CityConfig): WayfindingSpot | null {
  const sign = (city.wayfindingSigns ?? []).find((s) => s.label.trim().toUpperCase() === 'SOUTH MARSH');
  const track = city.roads.find((r) => r.id === 'marsh_track_1');
  return sign && track
    ? { id: 'marsh_gate', x: track.x, z: sign.pos.z, baseY: sign.baseY, yaw: sign.yaw, scale: track.width / TRAIL_GATE_SPAN } : null;
}

/** The free loaner rods (#811), one rack beside each fishing spot */
export function rodRacks(city: CityConfig): WayfindingSpot[] {
  return city.sites.flatMap(({ id, nodes: { rod_rack: at } }) =>
    (at ? [{ id: `rod_rack_${id}`, x: at.x, z: at.z, baseY: at.baseY, yaw: at.yaw, scale: 1 }] : []));
}

/** Solid parts in the model's own frame: name, x, z, width, depth, height */
type Part = [string, number, number, number, number, number];
const BEACON: Part[] = [['mast', 0.05, 0, 0.8, 0.6, 5.4], ['crate', -1, 0.4, 1.1, 0.8, 1.2]];
const TOTEM: Part[] = [['leg_0', -0.78, 0, 0.6, 0.6, 5.6], ['leg_1', 0.88, 0, 0.4, 0.6, 5.6]];
const GATE: Part[] = [['foot_0', -2.14, 0, 0.43, 0.5, 3.3], ['foot_1', 2.14, 0, 0.43, 0.5, 3.3]];
const ROD_RACK: Part[] = [['frame', 0, 0.02, 1.5, 0.5, 2.1]];

function posts(spot: WayfindingSpot, parts: Part[]): PropDef[] {
  const cos = Math.cos(spot.yaw), sin = Math.sin(spot.yaw);
  const turned = Math.abs(sin) > 0.5;
  return parts.map(([name, x, z, w, d, height]) => ({
    id: `${WAYFINDING_POST_ID}${spot.id}_${name}`, kind: 'counter', baseY: spot.baseY, yaw: 0, color: 0, solid: true,
    x: spot.x + (x * cos + z * sin) * spot.scale, z: spot.z + (z * cos - x * sin) * spot.scale,
    width: (turned ? d : w) * spot.scale, depth: (turned ? w : d) * spot.scale, height: height * spot.scale,
  }));
}

/**
 * The beacons stop people on foot only: planes taxi past them to the pads, and a plane has no reverse, so one that
 * rolled nose first into a solid mast could never leave.
 */
export function beaconFootBoxes(city: CityConfig) {
  return airDropBeacons(city).flatMap((s) => posts(s, BEACON)).map((p) => ({
    id: p.id, minX: p.x - p.width / 2, maxX: p.x + p.width / 2, minZ: p.z - p.depth / 2, maxZ: p.z + p.depth / 2,
    minY: p.baseY, maxY: p.baseY + p.height,
  }));
}

export function addWayfindingPosts(city: CityConfig): CityConfig {
  const totem = gasTotem(city), gate = marshTrailGate(city);
  return { ...city, props: [...city.props,
    ...(totem ? posts(totem, TOTEM) : []),
    ...(gate ? posts(gate, GATE) : []),
    ...rodRacks(city).flatMap((rack) => posts(rack, ROD_RACK)),
  ] };
}
