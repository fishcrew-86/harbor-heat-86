import type { AgentState, ItemEntity, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { distXZ } from './math';

/**
 * Stealing cars out of traffic and what the chop shop gives for them (#397). Mask or no mask (ADR-027: driving crimes
 * work either way). Placeholders until the balance pass.
 */
export const CAR_THEFT = {
  /** How close you stand to the car, and how slowly it has to be going */
  reach: 3.2,
  maxSpeed: 3,
  /** The chop shop's share of the dealer price for a car without a scratch, and for one that is wrecked */
  share: 0.08,
  wreckShare: 0.03,
  cooldownSec: 90,
  /** At this Heat they won't open the door */
  refusesAtHeat: 3,
  /** Stolen cars left standing around town: over this many, the oldest out of sight is towed */
  keepAbandoned: 3,
  towedBeyond: 90,
} as const;

const PREFIX = 'stolen_';

export const stolenCarId = (n: number): string => `${PREFIX}${n}`;

/** Dirty Cash for a car as it stands, by its class and what is left of it */
export function chopPay(v: Pick<VehicleState, 'archetype' | 'health' | 'maxHealth' | 'disabled'>): number {
  const left = v.disabled ? 0 : Math.max(0, Math.min(1, v.health / v.maxHealth));
  const share = CAR_THEFT.wreckShare + (CAR_THEFT.share - CAR_THEFT.wreckShare) * left;
  return Math.round((VEHICLE_ARCHETYPES[v.archetype].costClean * share) / 10) * 10;
}

const NAMES: Partial<Record<VehicleArchetypeId, string>> = { sedan: 'Sedan', coupe: 'Coupe' };
export const civilianCarName = (kind: VehicleArchetypeId): string => NAMES[kind] ?? VEHICLE_ARCHETYPES[kind].name;

/** The pin a stolen car sets, so you know where to sell it. It never replaces another pin. */
export const CHOP_PIN = 'SELL THE CAR: Rustvale Chop Shop';

/** That pin has done its job once no car you took is near you: sold, towed, left behind, or you were busted */
export const chopPinDone = (pin: { label: string } | null, me: AgentState, vehicles: readonly VehicleState[]): boolean =>
  pin?.label === CHOP_PIN && !vehicles.some((v) => v.isStolen && (v.driverId === me.id || v.ownerId === me.id) && distXZ(v.pos, me.pos) < CAR_THEFT.towedBeyond);

export interface TrafficCar { id: number; pos: Vec3; speed: number }

/** The car in traffic you could pull the driver out of: beside you, in front of you or right up close, and slow enough */
export function trafficInReach<T extends TrafficCar>(me: AgentState, cars: readonly T[]): T | null {
  if (me.vehicleId || !me.alive) return null;
  let best: T | null = null;
  let nearest: number = CAR_THEFT.reach;
  for (const car of cars) {
    const d = distXZ(me.pos, car.pos);
    if (d >= nearest || car.speed > CAR_THEFT.maxSpeed || Math.abs(me.pos.y - car.pos.y) > 2) continue;
    const facing = ((car.pos.x - me.pos.x) * Math.sin(me.yaw) + (car.pos.z - me.pos.z) * Math.cos(me.yaw)) / Math.max(d, 0.01);
    if (d > 2.4 && facing < 0.35) continue;
    best = car;
    nearest = d;
  }
  return best;
}

/** Cars taken from traffic and left behind, oldest first, that can go: too many, out of sight, empty and nobody in them */
export function carsToTow(vehicles: readonly VehicleState[], items: readonly ItemEntity[], me: Vec3, seen: (p: Vec3) => boolean): VehicleState[] {
  const left = vehicles.filter((v) => v.id.startsWith(PREFIX) && !v.driverId);
  const extra = left.length - CAR_THEFT.keepAbandoned;
  if (extra <= 0) return [];
  return left.filter((v) => distXZ(v.pos, me) > CAR_THEFT.towedBeyond && !seen(v.pos) && !items.some((i) => i.inVehicleTrunkId === v.id && !i.consumed)).slice(0, extra);
}

/** Off the street for good once chopped; the marked burners come back to where they started */
export const isTrafficTheft = (v: Pick<VehicleState, 'id'>): boolean => v.id.startsWith(PREFIX);
