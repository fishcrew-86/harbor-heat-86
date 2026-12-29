import type { CareerEconomyState, CityConfig, FreightNodeDef, VehicleState } from '../data/types';
import { FARES, vipRefusal, type FareMode } from './fareModes';
import { findRoadPath } from './pathfinding';

/** The people waiting for a cab right now (#812): the Taxi app lists them, and the driver picks. */

export type CabRider = 'Commuter' | 'Rush' | 'VIP' | 'Wanted';

export interface CabCall {
  id: string;
  name: string;
  rider: CabRider;
  mode: FareMode;
  pickup: FreightNodeDef;
  destination: FreightNodeDef;
  /** Metres by road from one to the other */
  meters: number;
}

/** The meter: a flat start, and every metre of road */
export const FLAG_FALL = 650;
export const PER_METER = 7;
export const CAB_NIGHT_BONUS = 25;
export const WANTED_PAY = 1.6;
/** Somebody gives up and somebody new calls, this often (s) */
const TURNOVER_SEC = 90;

const RIDER_MODE: Record<CabRider, FareMode> = { Commuter: 'comfort', Rush: 'urgent', VIP: 'vip', Wanted: 'urgent' };
/** Who is on the list: always somebody of every kind */
const SLOTS: readonly CabRider[] = ['Commuter', 'Rush', 'Commuter', 'Rush', 'VIP', 'Wanted'];
const NAMES: Record<CabRider, readonly string[]> = {
  Commuter: ['Rosa', 'Walt', 'Mrs. Ortega', 'Hank', 'Denise', 'Mr. Pruitt', 'Lorraine', 'Sid'],
  Rush: ['Tanya', 'Nurse Bell', 'Rico', 'Dee', 'Marv', 'Coach Finn', 'Yolanda', 'Gus'],
  VIP: ['Ms. Devereaux', 'Mr. Castellane', 'Senator Hale', 'Vivian Starr', 'Baron Lutz'],
  Wanted: ['No name', 'A friend of Sal', 'Man in a hat', 'Ask no questions'],
};

export const isCabNight = (hour: number): boolean => hour >= 19 || hour < 6;
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function roadMeters(city: CityConfig, a: FreightNodeDef, b: FreightNodeDef): number {
  const at = (n: FreightNodeDef) => ({ x: n.x, y: n.baseY, z: n.z });
  const stops = [a, ...findRoadPath(city, at(a), at(b), [], { avoidTunnels: true }), b];
  return Math.round(stops.slice(1).reduce((sum, p, i) => sum + distance(p, stops[i]), 0));
}

/** What the meter comes to, before any tip or bonus */
export const callFare = (call: Pick<CabCall, 'meters' | 'mode' | 'rider'>, hour: number): number =>
  Math.round((FLAG_FALL + call.meters * PER_METER) * FARES[call.mode].pay * (call.rider === 'Wanted' ? WANTED_PAY : 1) * (isCabNight(hour) ? 1 + CAB_NIGHT_BONUS / 100 : 1));

export class CabBoard {
  calls: CabCall[] = [];
  private made = 0;
  private age = 0;
  private oldest = 0;

  constructor(private readonly city: () => CityConfig) {}

  /** The list, filled up if nobody has asked for it yet */
  list(): readonly CabCall[] {
    if (!this.calls.length) this.calls = SLOTS.flatMap((rider) => this.make(rider) ?? []);
    return this.calls;
  }

  tick(dt: number): void {
    if (!this.calls.length || (this.age += dt) < TURNOVER_SEC) return;
    this.age = 0;
    this.replace(this.calls[this.oldest++ % this.calls.length].id);
  }

  /** Takes somebody off the list, and puts another of the same kind there */
  replace(id: string): CabCall | null {
    const i = this.list().findIndex((c) => c.id === id);
    if (i < 0) return null;
    const next = this.make(this.calls[i].rider, this.calls[i].pickup);
    if (next) this.calls[i] = next;
    return next;
  }

  reset(): void {
    this.calls = [];
    this.age = 0;
  }

  /** Round the stands in turn, so the list never sends everybody to one corner */
  private make(rider: CabRider, notFrom?: FreightNodeDef): CabCall | null {
    const city = this.city(), stands = city.freightNodes.filter((n) => n.kind === 'taxi_stand');
    if (stands.length < 2) return null;
    const n = this.made++;
    let from = n % stands.length;
    if (stands[from] === notFrom) from = (from + 1) % stands.length;
    const to = (from + 1 + (Math.floor(n / stands.length) + n) % (stands.length - 1)) % stands.length;
    const names = NAMES[rider];
    return { id: `call${n}`, name: names[(n * 3) % names.length], rider, mode: RIDER_MODE[rider], pickup: stands[from], destination: stands[to], meters: roadMeters(city, stands[from], stands[to]) };
  }
}

/** Nearest first, with VIPs who won't ride with you at the end */
export function sortedCalls(calls: readonly CabCall[], at: { x: number; z: number }, locked: boolean): CabCall[] {
  return [...calls].sort((a, b) => Number(locked && a.mode === 'vip') - Number(locked && b.mode === 'vip') || distance(at, a.pickup) - distance(at, b.pickup));
}

/** Why this rider won't get in, or null */
export const callRefusal = (call: Pick<CabCall, 'mode'>, c: CareerEconomyState, car: VehicleState | null): string | null =>
  call.mode === 'vip' ? vipRefusal(c, car) : null;
