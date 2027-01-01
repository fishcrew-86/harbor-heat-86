import type { CityConfig, Vec3, VehicleState } from '../data/types';
import { getDistrictAt } from './math';

/**
 * A police scanner on the dashboard (#954): nearby patrols on the corner map, and the calls dispatch makes about what the
 * police are really doing. It belongs to the car, so everyone aboard hears it.
 */
export const SCANNER = {
  /** Clean Cash, until the balance pass (#950) */
  cost: 1500,
  /** How far off a patrol still comes through (m) */
  range: 150,
  /** How long a call stays up, and the silence after it (s) */
  callSec: 5,
  gapSec: 1,
  /** With nothing going on, a nearby patrol reports in this often (s) */
  routineSec: 30,
};

export const SCANNER_CALLS = ['patrol', 'search', 'seen', 'roadblock', 'air', 'raid', 'lost'] as const;
export type ScannerCall = (typeof SCANNER_CALLS)[number];

/** One call, as friends aboard are told of it: `n` counts up, so that the same call twice is two calls */
export interface ScannerNews { n: number; call: ScannerCall; x: number; z: number }

const TEXT: Record<ScannerCall, (place: string, unit: number) => string> = {
  patrol: (place, unit) => `Unit ${unit}, ${place}. All quiet.`,
  search: (place) => `All units, search ${place}.`,
  seen: (place) => `Suspect seen, ${place}. Move in.`,
  roadblock: () => 'Close the bridges. Roadblocks going up.',
  air: () => 'Helicopter is in the air.',
  raid: (place) => `Search team, go to ${place}.`,
  lost: () => 'We lost them. Stand down.',
};

export interface Patrol { x: number; z: number; yaw: number; car: boolean; siren: boolean }
export interface ScannerLine { n: number; call: ScannerCall; text: string; urgent: boolean }

interface Cop { pos: Vec3; yaw: number; alive: boolean; isPolice: boolean; vehicleId: string | null }

export interface ScannerWorld {
  /** The vehicle you drive */
  car: VehicleState | null;
  heat: number;
  zones: readonly { pos: Vec3 }[];
  bridgesShut: number;
  helicopterUp: boolean;
  /** Where police are off to on a Front Raid */
  raidAt: { x: number; z: number } | null;
  me: Vec3;
  patrols: readonly Patrol[];
}

/** Police within reach of the scanner: cruisers with someone in them, yours and those after your friends, and officers on foot */
export function patrolsNear(me: Vec3, vehicles: readonly VehicleState[], friends: readonly VehicleState[], agents: readonly (Cop & { id: string })[]): Patrol[] {
  const near = (p: Vec3) => Math.hypot(p.x - me.x, p.z - me.z) <= SCANNER.range;
  const cops = new Map(agents.filter((a) => a.isPolice && a.alive).map((a) => [a.id, a]));
  const car = ({ pos, yaw, sirenActive }: VehicleState): Patrol => ({ x: pos.x, z: pos.z, yaw, car: true, siren: sirenActive });
  return [
    ...vehicles.filter((v) => v.archetype === 'police' && v.driverId && cops.has(v.driverId) && near(v.pos)).map(car),
    ...friends.filter((v) => near(v.pos)).map(car),
    ...[...cops.values()].filter((a) => !a.vehicleId && near(a.pos)).map((a) => ({ x: a.pos.x, z: a.pos.z, yaw: a.yaw, car: false, siren: false })),
  ];
}

export class PoliceScanner {
  private queue: Omit<ScannerNews, 'n'>[] = [];
  private live: { news: ScannerNews; until: number } | null = null;
  private clock = 0;
  private quietUntil = 0;
  private lastRoutine = 0;
  private sent = 0;
  private known: { heat: number; zones: readonly unknown[]; shut: number; up: boolean; raid: boolean } | null = null;
  private heardFrom: { who: string; n: number } | null = null;
  private carId: string | null = null;

  /** Once a step. What the police do is followed with no scanner too, so that fitting one brings no old news. */
  step(w: ScannerWorld, dt: number): void {
    this.clock += dt;
    const was = this.known;
    this.known = { heat: w.heat, zones: [...w.zones], shut: w.bridgesShut, up: w.helicopterUp, raid: Boolean(w.raidAt) };
    if (this.live && this.clock >= this.live.until) this.live = null;
    const on = w.car?.scanner && !w.car.disabled ? w.car.id : null;
    if (on !== this.carId) {
      this.queue = [];
      if (this.carId) this.live = null;
      this.carId = on;
      // the first one comes in soon after you get in
      this.lastRoutine = this.clock + 3 - SCANNER.routineSec;
    }
    if (!on || !was) return;
    const say = (call: ScannerCall, at: { x: number; z: number }) => this.queue.push({ call, x: at.x, z: at.z });
    const fresh = w.zones.find((z) => !was.zones.includes(z));
    if (w.heat > was.heat) say('seen', w.me);
    else if (fresh) say('search', fresh.pos);
    if (w.bridgesShut && !was.shut) say('roadblock', w.me);
    if (w.helicopterUp && !was.up) say('air', w.me);
    if (w.raidAt && !was.raid) say('raid', w.raidAt);
    if (!w.heat && was.heat) this.queue = [{ call: 'lost', x: w.me.x, z: w.me.z }];
    // old news is no news
    if (this.queue.length > 3) this.queue = this.queue.slice(-3);
    if (this.live || this.clock < this.quietUntil) return;
    let next = this.queue.shift();
    if (!next && !w.heat && this.clock - this.lastRoutine >= SCANNER.routineSec) {
      const away = (p: Patrol) => Math.hypot(p.x - w.me.x, p.z - w.me.z);
      const [nearest] = [...w.patrols].sort((a, b) => away(a) - away(b));
      if (nearest) next = { call: 'patrol', x: nearest.x, z: nearest.z };
    }
    if (next) this.show({ ...next, n: ++this.sent });
  }

  private show(news: ScannerNews): void {
    this.live = { news, until: this.clock + SCANNER.callSec };
    this.quietUntil = this.live.until + SCANNER.gapSec;
    this.lastRoutine = this.clock;
  }

  /** What comes in over the scanner of the car a friend drives you in */
  hear(driverId: string, news: ScannerNews | undefined): void {
    const last = this.heardFrom;
    this.heardFrom = { who: driverId, n: news?.n ?? 0 };
    if (news && news.n > 0 && last?.who === driverId && news.n !== last.n) this.show(news);
  }

  /** You are not in a friend's car, or it has no scanner */
  hush(): void {
    if (!this.heardFrom) return;
    this.heardFrom = null;
    this.live = null;
  }

  /** For friends aboard: the last call, also once it has gone quiet here. Undefined in a car with no scanner. */
  get news(): ScannerNews | undefined {
    if (!this.carId) return undefined;
    const at = this.live?.news ?? { n: 0, call: 'patrol' as const, x: 0, z: 0 };
    return { ...at, x: Math.round(at.x), z: Math.round(at.z) };
  }

  /** The call on it right now, in words */
  line(city: CityConfig): ScannerLine | null {
    if (!this.live) return null;
    const { n, call, x, z } = this.live.news;
    const place = getDistrictAt(city, x, z).toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase());
    return { n, call, text: TEXT[call](place, 1 + (Math.abs(Math.round(x * 7 + z * 13)) % 9)), urgent: call !== 'patrol' && call !== 'lost' };
  }
}
