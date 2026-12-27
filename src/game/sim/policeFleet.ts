import type { AgentState, CityConfig, VehicleState, Vec3 } from '../data/types';
import { nearestStreet } from './botAI';
import { distXZ, querySupportSurface, type SolidBox } from './math';
import type { SearchZone } from './perception';
import { isRaidCrew } from './frontRaidTeam';

/** How long an officer goes without a working car, out of your sight, before the precinct sends them out again */
const STRANDED_SEC = 30;
/** How long a cruiser can sit off the road going nowhere before it is put back on the street */
const STUCK_SEC = 15;
const STUCK_MOVED_M = 3;
/** Further than this from the middle of the street counts as off the road */
const OFF_ROAD_M = 11;
/** Closer than this you'd notice an officer or a cruiser disappear */
const NOTICE_M = 60;
const CHECK_SEC = 1;

export interface PoliceWorld {
  city: CityConfig;
  local: AgentState;
  agents: readonly AgentState[];
  vehicles: readonly VehicleState[];
  zones: readonly SearchZone[];
  inView: (p: Vec3) => boolean;
  /** Adds a new cruiser parked at a police spawn */
  spawnCruiser: (spawnId: string, id: string) => VehicleState;
  removeCruiser: (car: VehicleState) => void;
}

/** Each officer keeps their own cruiser, and always gets back to work (#485) */
export class PoliceFleet {
  /** officer id -> the cruiser they are assigned */
  private readonly own = new Map<string, string>();
  private readonly stranded = new Map<string, number>();
  private readonly still = new Map<string, { x: number; z: number; sec: number }>();
  /** Cruisers that were replaced because you had them. Removed once you've left them behind. */
  private readonly left = new Set<string>();
  private checkIn = CHECK_SEC;
  private replacements = 0;

  clear(): void {
    this.own.clear();
    this.stranded.clear();
    this.still.clear();
    this.left.clear();
  }

  assign(copId: string, carId: string): void {
    this.own.set(copId, carId);
  }

  forget(copId: string): void {
    this.own.delete(copId);
    this.stranded.delete(copId);
  }

  step(dt: number, w: PoliceWorld): void {
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = CHECK_SEC;
    for (const cop of w.agents) {
      if (!cop.isPolice || !cop.alive || cop.storeCrew || isRaidCrew(cop.id)) continue; // a raid team goes home on its own (#517)
      const car = w.vehicles.find((v) => v.id === cop.vehicleId);
      if (car && !car.disabled && !car.impounded) {
        this.stranded.delete(cop.id);
        this.freeStuck(car, w);
        continue;
      }
      const sec = (this.stranded.get(cop.id) ?? 0) + CHECK_SEC;
      this.stranded.set(cop.id, sec);
      if (sec >= STRANDED_SEC && this.unnoticed(cop.pos, w)) this.returnToDuty(cop, w);
    }
    for (const id of this.left) {
      const car = w.vehicles.find((v) => v.id === id);
      if (!car) this.left.delete(id);
      else if (!car.driverId && !car.impounded && !car.trunkSlots.length && this.unnoticed(car.pos, w)) {
        w.removeCruiser(car);
        this.left.delete(id);
      }
    }
  }

  /** Puts an officer back in their own cruiser at the precinct. If you have it, or your loot is in it, they get another. */
  returnToDuty(cop: AgentState, w: PoliceWorld): void {
    const ownId = this.own.get(cop.id);
    const old = w.vehicles.find((v) => v.id === cop.vehicleId);
    if (old?.driverId === cop.id) old.driverId = null;
    let car = w.vehicles.find((v) => v.id === ownId);
    if (!car || car.driverId || car.impounded || car.trunkSlots.length || !this.unnoticed(car.pos, w)) {
      if (car) this.left.add(car.id);
      const spawnId = (ownId ?? '').replace(/^curfew_/, '').replace(/~\d+$/, '');
      const spawn = w.city.spawns.find((s) => s.id === spawnId) ?? w.city.spawns.find((s) => s.archetype === 'police');
      if (!spawn) return;
      // a resumed session already has some replacements in it
      do this.replacements++; while (w.vehicles.some((v) => v.id === `${spawn.id}~${this.replacements}`));
      car = w.spawnCruiser(spawn.id, `${spawn.id}~${this.replacements}`);
      this.own.set(cop.id, car.id);
    }
    const spot = this.freeSpot(car, w);
    Object.assign(car, {
      pos: { x: spot.x, y: spot.y, z: spot.z }, yaw: spot.yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0, pitch: 0, roll: 0,
      health: car.maxHealth, disabled: false, trunkOpen: false, driverId: cop.id, ownerId: cop.id,
    });
    Object.assign(cop, { alive: true, health: 100, vehicleId: car.id, pos: { ...car.pos }, vel: { x: 0, y: 0, z: 0 } });
    this.stranded.delete(cop.id);
    this.still.delete(car.id);
  }

  private unnoticed(p: Vec3, w: PoliceWorld): boolean {
    return distXZ(p, w.local.pos) > NOTICE_M && !w.inView(p);
  }

  /** The first police parking spot with no other car on it, out of your sight if there is one */
  private freeSpot(car: VehicleState, w: PoliceWorld): Vec3 & { yaw: number } {
    const spots = w.city.spawns.filter((s) => s.archetype === 'police').map((s) => ({ x: s.x, y: s.baseY, z: s.z, yaw: s.yaw }));
    const free = spots.filter((s) => w.vehicles.every((v) => v === car || distXZ(v.pos, s) > 6));
    return free.find((s) => this.unnoticed(s, w)) ?? free[0] ?? spots[0];
  }

  /** A cruiser that left the road (into the canal, say) and hasn't moved goes back onto the nearest street */
  private freeStuck(car: VehicleState, w: PoliceWorld): void {
    const last = this.still.get(car.id);
    if (!last || Math.hypot(car.pos.x - last.x, car.pos.z - last.z) > STUCK_MOVED_M) {
      this.still.set(car.id, { x: car.pos.x, z: car.pos.z, sec: 0 });
      return;
    }
    last.sec += CHECK_SEC;
    if (last.sec < STUCK_SEC || !this.unnoticed(car.pos, w)) return;
    // Holding inside a search area is their job
    if (w.zones.some((z) => distXZ(z.pos, car.pos) <= z.radius)) return;
    const street = nearestStreet(w.city, car.pos)?.point;
    if (!street || Math.hypot(street.x - car.pos.x, street.z - car.pos.z) < OFF_ROAD_M) return;
    const y = querySupportSurface(w.city, street.x, street.z, 20).y;
    const spot = { ...street, y };
    if (!this.unnoticed(spot, w) || w.vehicles.some((v) => v !== car && distXZ(v.pos, spot) < 8)) return;
    Object.assign(car, { pos: spot, vel: { x: 0, y: 0, z: 0 }, speed: 0, pitch: 0, roll: 0 });
    this.still.delete(car.id);
  }
}

/** How far down a tunnel ramp a police or gang car can put its nose, to turn round (m) */
const NOSE_IN = 3;

/** Walkable buildings are solid to police and gang cars: they park outside instead of driving in (#485). So are the ways down into the tunnels (#643) */
export function closedToCars(city: CityConfig): SolidBox[] {
  const ramps = (city.tunnels ?? []).flatMap((t) => t.ramps).filter((r) => !r.stairs).map((r) => {
    const low = r.length / 2, high = low - NOSE_IN; // from the middle, down the ramp and up it
    const ends = (dir: number) => [-dir * low, dir * high];
    const [x0, x1] = ends(r.dirX), [z0, z1] = ends(r.dirZ);
    const w = r.width / 2, across = { x: Math.abs(r.dirZ) * w, z: Math.abs(r.dirX) * w };
    return {
      id: `no_cars_${r.id}`,
      minX: r.x + Math.min(x0, x1) - across.x, maxX: r.x + Math.max(x0, x1) + across.x,
      minY: r.baseY, maxY: r.topY + 2,
      minZ: r.z + Math.min(z0, z1) - across.z, maxZ: r.z + Math.max(z0, z1) + across.z,
    };
  });
  return [...ramps, ...city.buildings.filter((b) => b.interior).map((b) => ({
    id: `no_cars_${b.id}`,
    minX: b.x - b.width / 2, maxX: b.x + b.width / 2,
    minY: b.baseY, maxY: b.baseY + b.height,
    minZ: b.z - b.depth / 2, maxZ: b.z + b.depth / 2,
  }))];
}

/** ...except one it is already in, so it can drive out again */
export function closedTo(car: VehicleState, boxes: readonly SolidBox[]): SolidBox[] {
  return boxes.filter((b) => !(car.pos.x > b.minX && car.pos.x < b.maxX && car.pos.z > b.minZ && car.pos.z < b.maxZ));
}
