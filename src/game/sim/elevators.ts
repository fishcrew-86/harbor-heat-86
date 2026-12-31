import { HEAT } from '../data/heatRules';
import type { AgentState, CityConfig, ElevatorDef, Vec3 } from '../data/types';
import type { SolidBox } from './math';

/**
 * OTIS elevators (#240, ADR-023). A shaft has a cab at every stop, all at the same x and z, so a ride only changes the
 * rider's height: the doors shut, the counter runs, and the doors open on the other floor. Nothing solid ever moves.
 *
 * [E] in a cab picks the next floor along; pressing again before the doors shut changes it. At Heat 3+ no elevator goes
 * up, but it always goes down: towers have no stairs, so refusing that would strand the player.
 */
const PICK_SEC = 1.3;
const DOOR_SEC = 0.7;
export const TRANSIT_SEC = 1.5;
/** Nobody in the cab for this long, and the ride is off. Long enough for a friend's position to catch up with their press. */
const EMPTY_SEC = 0.3;
/** How near the doors someone has to be for them to open */
const SENSE = 2.6;
const DOOR_THICK = 0.12;
export const ELEVATOR_DOOR_WIDTH = 1.6;
export const LOCKDOWN_TEXT = 'ELEVATOR LOCKDOWN — DOWN ONLY';
/** Told in the cab on another floor: a shaft runs one ride at a time */
const BUSY_TEXT = 'Elevator in use';

export interface ElevatorRide {
  from: number;
  to: number;
  phase: 'pick' | 'closing' | 'travel';
  t: number;
  /** Which ride of this elevator it is, as its owner counts them (sim/sharedElevators.ts). Missing until the owner hears of it. */
  n?: number;
  /** How long nobody has stood in the cab (s) */
  empty?: number;
}

export interface ElevatorState {
  def: ElevatorDef;
  /** 0 shut .. 1 open, one per stop */
  open: number[];
  ride: ElevatorRide | null;
  /** Rides started, and the last one finished, by the owner's count */
  seq: number;
  done: number;
  /** The stops where someone in the cab is at Heat 3+: down only from there, whoever presses */
  locked: readonly number[];
}

export type ElevatorEvent = { kind: 'depart' | 'arrive'; id: string; from: number; to: number; pos: Vec3 };
/** `refused`: why nothing was picked, or null when the prompt says it already */
export type ElevatorPress = { id: string; from: number; to: number } | { refused: string | null };

export type Rider = Pick<AgentState, 'pos' | 'vel' | 'alive' | 'vehicleId'>;

/** Metres out through the doors and sideways, from the middle of the cab */
const local = (def: ElevatorDef, p: Vec3) => {
  const dx = p.x - def.x;
  const dz = p.z - def.z;
  return { out: dx * def.nx + dz * def.nz, side: dx * -def.nz + dz * def.nx };
};
const level = (def: ElevatorDef, p: Vec3) => def.stops.findIndex((s) => Math.abs(p.y - s.y) < 1.5);

/** The stop whose cab this point is in, or -1 */
export function cabAt(def: ElevatorDef, p: Vec3): number {
  const { out, side } = local(def, p);
  return Math.abs(out) < def.depth / 2 && Math.abs(side) < def.width / 2 ? level(def, p) : -1;
}

/** The floor number the counter shows part-way through a ride: it runs through the floors the express skips */
export function counterText(e: ElevatorState, stop: number): string {
  const r = e.ride;
  const at = e.def.stops[r?.phase === 'travel' ? r.from : stop];
  if (r?.phase !== 'travel') return at.short;
  const to = e.def.stops[r.to];
  const k = Math.min(1, r.t / TRANSIT_SEC);
  const floor = Math.round(at.floor + (to.floor - at.floor) * k);
  return e.def.stops.find((s) => s.floor === floor)?.short ?? `${floor}`;
}

export const departs = ({ def, ride }: ElevatorState): ElevatorEvent =>
  ({ kind: 'depart', id: def.id, from: ride!.from, to: ride!.to, pos: { x: def.x, y: def.stops[ride!.from].y, z: def.z } });

export class Elevators {
  public readonly states: ElevatorState[];
  /** Another game owns the rides: this one never calls one off by itself, the owner does (sim/sharedElevators.ts) */
  public following = false;

  constructor(city: CityConfig) {
    this.states = (city.elevators ?? []).map((def) => ({ def, open: def.stops.map(() => 0), ride: null, seq: 0, done: 0, locked: [] }));
  }

  /** The elevator whose cab the player stands in */
  public cabOf(a: Pick<AgentState, 'pos'>): { e: ElevatorState; stop: number } | null {
    for (const e of this.states) {
      const stop = cabAt(e.def, a.pos);
      if (stop >= 0) return { e, stop };
    }
    return null;
  }

  private choices(e: ElevatorState, stop: number, heat: number): number[] {
    const down = heat >= HEAT.elevatorLockdown || e.locked.includes(stop);
    return e.def.stops.map((_, i) => i).filter((i) => i !== stop && (!down || e.def.stops[i].y < e.def.stops[stop].y));
  }

  private next(e: ElevatorState, stop: number, heat: number): number | undefined {
    const all = this.choices(e, stop, heat);
    return e.ride ? all[(all.indexOf(e.ride.to) + 1) % all.length] : all[0];
  }

  public prompt(a: Rider, heat: number): string | null {
    const cab = a.alive && !a.vehicleId ? this.cabOf(a) : null;
    if (!cab) return null;
    const { e, stop } = cab;
    if (e.ride && e.ride.from !== stop) return BUSY_TEXT;
    if (e.ride && e.ride.phase !== 'pick') return `${e.def.stops[e.ride.to].y > e.def.stops[stop].y ? 'Going up' : 'Going down'} · Floor ${counterText(e, stop)}`;
    const next = this.next(e, stop, heat);
    if (next === undefined) return LOCKDOWN_TEXT;
    const name = e.def.stops[next].label;
    if (!e.ride) return `[E] Elevator: ${name}`;
    const going = `Going to ${e.def.stops[e.ride.to].label}`;
    return next === e.ride.to ? going : `${going} · [E] Change to ${name}`;
  }

  /** [E]: null when the player isn't in a cab */
  public press(a: Rider, heat: number): ElevatorPress | null {
    const cab = a.alive && !a.vehicleId ? this.cabOf(a) : null;
    if (!cab) return null;
    const { e, stop } = cab;
    if (e.ride && (e.ride.from !== stop || e.ride.phase !== 'pick')) return { refused: null };
    const to = this.next(e, stop, heat);
    if (to === undefined) return { refused: LOCKDOWN_TEXT };
    this.start(e.def.id, stop, to);
    return { id: e.def.id, from: stop, to };
  }

  /** Starts a ride, or changes its floor from the same cab while the doors are still open. Also what a crewmate's press does here. */
  public start(id: string, from: number, to: number): void {
    const e = this.states.find((s) => s.def.id === id);
    if (!e || from === to || !e.def.stops[from] || !e.def.stops[to] || (e.ride && (e.ride.from !== from || e.ride.phase !== 'pick'))) return;
    // a new floor for the same ride keeps its number; the owner numbers a new one, a follower waits to be told it
    const n = e.ride ? e.ride.n : this.following ? undefined : ++e.seq;
    e.ride = { from, to, phase: 'pick', t: 0, ...(n !== undefined ? { n } : {}) };
  }

  /** The ride ends at its floor: whoever is in the cab is there now */
  public arrive(e: ElevatorState, rider: Rider, events: ElevatorEvent[]): void {
    const r = e.ride;
    if (!r) return;
    const { def } = e;
    if (rider.alive && !rider.vehicleId && cabAt(def, rider.pos) === r.from) {
      rider.pos.y += def.stops[r.to].y - def.stops[r.from].y;
      rider.vel.y = 0;
    }
    events.push({ kind: 'arrive', id: def.id, from: r.from, to: r.to, pos: { x: def.x, y: def.stops[r.to].y, z: def.z } });
    if (r.n !== undefined) e.done = Math.max(e.done, r.n);
    e.ride = null;
  }

  /** `near` is everyone who can open the doors or stand in their way. Returns whether any door moved, and what happened. */
  public step(rider: Rider, near: readonly { pos: Vec3 }[], dt: number): { moved: boolean; events: ElevatorEvent[] } {
    const events: ElevatorEvent[] = [];
    let moved = false;
    for (const e of this.states) {
      const { def } = e;
      const r = e.ride;
      if (r) {
        r.t += dt;
        r.empty = near.some((n) => cabAt(def, n.pos) === r.from) ? 0 : (r.empty ?? 0) + dt;
        if (r.empty > EMPTY_SEC && !this.following) e.ride = null; // everyone walked out again
        else if (r.phase === 'pick' && r.t >= PICK_SEC) Object.assign(r, { phase: 'closing', t: 0 });
        // a follower's doors are its own: the owner's say when they are all shut and the car sets off
        else if (r.phase === 'closing' && e.open[r.from] === 0 && !this.following) {
          Object.assign(r, { phase: 'travel', t: 0 });
          events.push(departs(e));
        } else if (r.phase === 'travel' && r.t >= TRANSIT_SEC) this.arrive(e, rider, events);
      }
      for (let i = 0; i < def.stops.length; i++) {
        const shutting = e.ride?.from === i && e.ride.phase !== 'pick';
        const want = near.some((n) => {
          if (Math.abs(n.pos.y - def.stops[i].y) > 1.5) return false;
          const { out, side } = local(def, n.pos);
          const edge = def.depth / 2;
          // someone in the doorway always holds the doors, even as they shut
          if (Math.abs(out - edge) < 0.65 && Math.abs(side) < ELEVATOR_DOOR_WIDTH / 2 + 0.3) return e.ride?.phase !== 'travel';
          return !shutting && Math.abs(side) < def.width / 2 + 0.6 && out > -edge && out < edge + SENSE;
        });
        const to = Math.min(1, Math.max(0, e.open[i] + (want ? dt : -dt) / DOOR_SEC));
        if (to !== e.open[i]) moved = true;
        e.open[i] = to;
      }
    }
    return { moved, events };
  }

  /** The shut doors. They stop blocking once they're half open. */
  public colliders(): SolidBox[] {
    return this.states.flatMap((e) => e.def.stops.flatMap((s, i) => {
      if (e.open[i] > 0.5) return [];
      const { def } = e;
      const x = def.x + def.nx * (def.depth / 2);
      const z = def.z + def.nz * (def.depth / 2);
      const hx = def.nx ? DOOR_THICK / 2 : ELEVATOR_DOOR_WIDTH / 2;
      const hz = def.nz ? DOOR_THICK / 2 : ELEVATOR_DOOR_WIDTH / 2;
      return [{ id: `${def.id}_door_${s.id}`, minX: x - hx, maxX: x + hx, minY: s.y, maxY: s.y + 2.6, minZ: z - hz, maxZ: z + hz }];
    }));
  }
}
