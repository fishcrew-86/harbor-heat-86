import type { CareerEconomyState, VehicleState } from '../data/types';

/**
 * How a cab fare is driven and paid (#812). A Comfort rider tips for a smooth trip and is in no hurry. An Urgent rider
 * pays a bonus for every second saved, and doesn't mind how. A VIP pays most, and gets out disappointed after a rough trip.
 */
export type FareMode = 'comfort' | 'urgent' | 'vip';

export interface FareRules {
  /** What the phone, the dispatcher and the job card call it */
  name: string;
  /** One line for the phone: how to earn the most */
  pitch: string;
  /** Times the ordinary fare */
  pay: number;
  /** Seconds the rider gives you: some to pull away, and some for every metre of road */
  startSec: number;
  secPerMeter: number;
  /** The extra on top, as a share of the fare: a perfect Comfort or VIP trip, or an Urgent one that took no time at all */
  topExtra: number;
}

export const FARES: Record<FareMode, FareRules> = {
  comfort: { name: 'Comfort', pitch: 'Drive gently. Smooth ride, bigger tip.', pay: 1, startSec: 45, secPerMeter: 0.25, topExtra: 0.35 },
  urgent: { name: 'Urgent', pitch: 'Beat the clock. Rough driving is fine.', pay: 1, startSec: 10, secPerMeter: 0.11, topExtra: 0.7 },
  vip: { name: 'VIP', pitch: 'Best pay, fussiest rider. No bumps.', pay: 1.8, startSec: 45, secPerMeter: 0.25, topExtra: 0.5 },
};

/** The push (in g) a rider puts up with before the trip feels rough. A full brake or a flat-out corner is 2 g or more here. */
const LIMIT_G: Record<FareMode, number> = { comfort: 1.2, urgent: Infinity, vip: 1 };
/** How much of the ride's 100 points one g too many takes each second */
const ROUGH_PER_G_SEC: Record<FareMode, number> = { comfort: 10, urgent: 0, vip: 15 };
/** Points off for each point of damage the car takes with the rider aboard */
const ROUGH_PER_DAMAGE: Record<FareMode, number> = { comfort: 1.6, urgent: 0, vip: 2.5 };
/** Points off once the police are after you */
const POLICE_POINTS = 18;
/** A push has to last about this long to count, so a kerb or one frame doesn't (s) */
const SMOOTH_SEC = 0.2;
/** No tip at or under this much comfort; the tip grows from here to a perfect ride */
const TIP_FROM = 0.5;
/** A VIP under this much comfort pays half, and tells the others */
export const VIP_WALKOUT = 0.6;
/** How long an Urgent rider sits on after the clock runs out, while the fare falls to half (s) */
export const LATE_SEC = 30;

/** Good fares it takes before VIPs ask for you */
export const VIP_STANDING = 5;
/** A VIP doesn't get into a car more battered than this */
export const VIP_CONDITION = 0.7;

export interface RideFeel {
  mode?: FareMode;
  patience: number;
  budget: number;
  /** Points of comfort lost to hard braking, turns and bumps */
  roughness: number;
  damage: number;
  police: boolean;
  /** The push on the rider right now, and the speed it was worked out from */
  push?: number;
  lastVel?: { x: number; z: number };
}

export type Jolt = 'brake' | 'turn' | 'speed';

export const fareMode = (ride: { mode?: FareMode }): FareMode => ride.mode ?? 'comfort';

export const fareBudget = (mode: FareMode, roadMeters: number): number =>
  Math.ceil(FARES[mode].startSec + roadMeters * FARES[mode].secPerMeter);

/** Feels one tick of driving. Returns what was too much for the rider, if anything was. */
export function feelRide(ride: RideFeel, vel: { x: number; z: number }, dt: number): Jolt | null {
  const mode = fareMode(ride), was = ride.lastVel ?? vel;
  const ax = (vel.x - was.x) / dt / 9.81, az = (vel.z - was.z) / dt / 9.81;
  ride.lastVel = { x: vel.x, z: vel.z };
  ride.push = (ride.push ?? 0) + (Math.hypot(ax, az) - (ride.push ?? 0)) * Math.min(1, dt / SMOOTH_SEC);
  const over = ride.push - LIMIT_G[mode];
  if (over <= 0) return null;
  ride.roughness += over * ROUGH_PER_G_SEC[mode] * dt;
  const speed = Math.hypot(was.x, was.z) || 1;
  const ahead = (ax * was.x + az * was.z) / speed;
  if (Math.abs(ahead) < Math.hypot(ax, az) * 0.7) return 'turn';
  return ahead < 0 ? 'brake' : 'speed';
}

/** How the rider feels about the trip, 0 to 1. An Urgent rider doesn't care. */
export function rideComfort(ride: RideFeel): number {
  const mode = fareMode(ride);
  if (mode === 'urgent') return 1;
  const off = ride.roughness + ride.damage * ROUGH_PER_DAMAGE[mode] + (ride.police ? POLICE_POINTS : 0);
  return Math.max(0, Math.min(1, 1 - off / 100));
}

export interface FarePay {
  /** The fare itself, after anything taken off */
  fare: number;
  /** The tip, or the bonus for being early */
  extra: number;
}

/** What the rider would pay if you pulled up now */
export function farePay(ride: RideFeel, base: number): FarePay {
  const mode = fareMode(ride), { topExtra } = FARES[mode];
  if (mode === 'urgent') {
    const left = Math.min(1, ride.patience / ride.budget);
    if (left >= 0) return { fare: base, extra: Math.round(base * topExtra * left) };
    return { fare: Math.round(base * (1 - 0.5 * Math.min(1, -ride.patience / LATE_SEC))), extra: 0 };
  }
  const comfort = rideComfort(ride);
  if (mode === 'vip' && comfort < VIP_WALKOUT) return { fare: Math.round(base * 0.5), extra: 0 };
  const tip = Math.max(0, (comfort - TIP_FROM) / (1 - TIP_FROM));
  return { fare: Math.round(base * (0.6 + 0.4 * comfort)), extra: Math.round(base * topExtra * tip) };
}

/** Good fares behind you, up to what the VIPs ask for. Cabbies from before VIPs keep the fares they drove. */
export const cabStanding = (c: Pick<CareerEconomyState, 'taxiStanding' | 'taxiFares'>): number =>
  c.taxiStanding ?? Math.min(VIP_STANDING, c.taxiFares ?? 0);

/** What a finished fare does for your name with the VIPs */
export function standingAfter(ride: RideFeel, standing: number): number {
  const mode = fareMode(ride), comfort = rideComfort(ride);
  const change = mode === 'urgent' ? (ride.patience >= 0 ? 1 : 0)
    : comfort >= 0.8 ? 1 : mode === 'vip' && comfort < VIP_WALKOUT ? -2 : 0;
  return Math.max(0, Math.min(VIP_STANDING, standing + change));
}

/** Why no VIP would get in, or null when one would. An exotic turns heads: it needs no good name. */
export function vipRefusal(c: Pick<CareerEconomyState, 'taxiStanding' | 'taxiFares'>, car: VehicleState | null): string | null {
  const left = VIP_STANDING - cabStanding(c);
  if (left > 0 && car?.archetype !== 'exotic') return `${left} more good ${left === 1 ? 'fare' : 'fares'}, or a Stiletto`;
  if (car && car.health < car.maxHealth * VIP_CONDITION) return 'Repair your car first';
  return null;
}
