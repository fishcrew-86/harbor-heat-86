import type { ElevatorCallWire, ElevatorLiftWire, ElevatorsWire } from '../../../server/types';
import { HEAT } from '../data/heatRules';
import type { Vec3 } from '../data/types';
import { cabAt, departs, type ElevatorEvent, type ElevatorRide, type Elevators, type Rider } from './elevators';

/**
 * Everyone in town rides the same OTIS elevators (#779). One game owns them all: it decides when a ride sets off, where
 * it goes, when it is called off and whether a cab is locked down, and tells the others a few times a second. They run
 * each ride on by themselves between messages, so doors shut and the counter runs smoothly, and take the owner's word
 * whenever it comes. A rider who presses sees it at once in their own game, and asks the owner for it.
 *
 * Who owns them: the game that has run them longest, as with the crowd (sim/sharedCrowd.ts). A friend who joins late
 * takes the town's elevators. When the owner goes, the others carry on from where they were, and the first by id wins.
 *
 * The doors are not sent: every game opens them from where everyone stands, and the ride's phase says when they shut.
 */

const SEND_SEC = 0.1;
/** Nothing under way: just enough to say the owner is still here */
const IDLE_SEND_SEC = 0.5;
/** Nothing from the owner for this long: they have gone */
const LOST_SEC = 2;
const SAME_AGE_SEC = 1;
/** A press the owner hasn't taken up by then was refused, or lost */
const PENDING_SEC = 1.2;
/** How far outside its cab a friend may seem to be when they press: their position comes a little late */
const PRESS_SLACK_M = 1.2;
const PHASES: readonly ElevatorRide['phase'][] = ['pick', 'closing', 'travel'];

export interface ElevatorFriend {
  pos: Vec3;
  heat: number;
  inVehicle: boolean;
}

export class SharedElevators {
  /** How long this game's elevators have been running (s) */
  age = 0;
  /** The friend who owns them, or null when this game does */
  leader: string | null = null;
  private clock = 0;
  private heardAt = 0;
  private sendIn = 0;
  /** A friend before this player by id who owns elevators too, though they hear of this one: since when, and last heard */
  private rival: { id: string; since: number; at: number } | null = null;
  private told: ElevatorsWire | null = null;
  /** Rides and floors this player picked that the owner hasn't confirmed yet */
  private readonly pending = new Map<string, { to: number; at: number }>();

  get following(): boolean {
    return this.leader !== null;
  }

  /**
   * Once a step, before the elevators move. Takes the owner's latest word, or takes over from an owner who has gone,
   * and returns what to send when this game owns them and there is somebody to tell. `heat` is this player's. `events` are rides the owner
   * finished before this game did.
   */
  step(lifts: Elevators, me: Rider, heat: number, friends: ReadonlyMap<string, ElevatorFriend>, dt: number):
    { send: ElevatorsWire | null; events: ElevatorEvent[] } {
    this.clock += dt;
    this.age += dt;
    const events: ElevatorEvent[] = [];
    if (this.leader && (!friends.has(this.leader) || this.clock - this.heardAt > LOST_SEC)) {
      this.leader = null;
      this.told = null;
      this.pending.clear();
      for (const e of lifts.states) if (e.ride && e.ride.n === undefined) e.ride.n = ++e.seq;
    }
    lifts.following = this.following;
    if (this.following) {
      if (this.told) this.apply(lifts, me, this.told, events);
      this.told = null;
      for (const e of lifts.states) {
        const p = this.pending.get(e.def.id);
        if (p && this.clock - p.at > PENDING_SEC) {
          this.pending.delete(e.def.id);
          if (e.ride && e.ride.n === undefined) e.ride = null;
        }
      }
      return { send: null, events };
    }
    const riders = [{ pos: me.pos, heat, inVehicle: !!me.vehicleId || !me.alive }, ...friends.values()];
    const hot = riders.filter((r) => !r.inVehicle && r.heat >= HEAT.elevatorLockdown);
    for (const e of lifts.states) {
      e.locked = hot.map((r) => cabAt(e.def, r.pos)).filter((stop) => stop >= 0);
      // someone hot stepped in after the floor was picked: no way up for them either
      const r = e.ride;
      if (r && r.phase !== 'travel' && e.def.stops[r.to].y > e.def.stops[r.from].y && e.locked.includes(r.from)) e.ride = null;
    }
    if (!friends.size || (this.sendIn -= dt) > 0) return { send: null, events };
    const busy = lifts.states.filter((e) => e.ride || e.locked.length);
    for (const e of busy) if (e.ride) e.ride.n ??= ++e.seq;
    this.sendIn = busy.length ? SEND_SEC : IDLE_SEND_SEC;
    return {
      send: {
        age: this.age,
        lifts: busy.map((e): ElevatorLiftWire => ({
          id: e.def.id,
          ...(e.ride ? { ride: [e.ride.from, e.ride.to, PHASES.indexOf(e.ride.phase), Math.round(e.ride.t * 1000), e.ride.n!] } : {}),
          ...(e.locked.length ? { locked: [...e.locked] } : {}),
        })),
      },
      events,
    };
  }

  /** The owner's elevators. Taken if theirs have run longer, or are the ones already followed. */
  hear(lifts: Elevators, me: string, from: string, wire: ElevatorsWire): void {
    // tabs and relays pass on what any game says: what this game can't read is left alone
    if (!Number.isFinite(wire?.age) || !Array.isArray(wire.lifts)) return;
    if (from !== this.leader) {
      const us = this.leader ?? me;
      if (!(wire.age > this.age + SAME_AGE_SEC || (Math.abs(wire.age - this.age) <= SAME_AGE_SEC && from < us)) && !this.stuckWith(me, from)) return;
      // a new owner counts rides its own way, and its word goes for what this game has under way. Only a press nobody
      // has confirmed yet still waits for it.
      for (const e of lifts.states) {
        e.seq = 0;
        e.done = 0;
        if (e.ride) delete e.ride.n;
      }
    }
    this.leader = from;
    this.rival = null;
    this.heardAt = this.clock;
    this.age = wire.age;
    this.told = wire;
  }

  /**
   * Each game hears the other's age a little late, so with about SAME_AGE_SEC between them neither may take the other's
   * elevators. If that lasts, the first by id has them.
   */
  private stuckWith(me: string, from: string): boolean {
    if (this.leader || from > me) return false;
    if (this.rival?.id !== from || this.clock - this.rival.at > LOST_SEC) this.rival = { id: from, since: this.clock, at: this.clock };
    this.rival.at = this.clock;
    return this.clock - this.rival.since > LOST_SEC;
  }

  /** This player picked a floor. Returns what to ask the owner, or null when this game owns the elevators. */
  pressed(call: ElevatorCallWire): ElevatorCallWire | null {
    if (!this.following) return null;
    this.pending.set(call.id, { to: call.to, at: this.clock });
    return { id: call.id, from: call.from, to: call.to };
  }

  /** The owner hears a friend pick a floor: taken if they could have, from where the owner sees them */
  call(lifts: Elevators, friend: ElevatorFriend | undefined, call: ElevatorCallWire): void {
    const e = lifts.states.find((s) => s.def.id === call.id);
    if (this.following || !e || !friend || friend.inVehicle) return;
    const { def } = e;
    const at = def.stops[call.from], to = def.stops[call.to];
    if (!at || !to || call.from === call.to) return;
    const off = Math.hypot(friend.pos.x - def.x, friend.pos.z - def.z);
    if (Math.abs(friend.pos.y - at.y) > 1.5 || off > Math.hypot(def.width, def.depth) / 2 + PRESS_SLACK_M) return;
    if (to.y > at.y && (friend.heat >= HEAT.elevatorLockdown || e.locked.includes(call.from))) return;
    lifts.start(call.id, call.from, call.to);
  }

  private apply(lifts: Elevators, me: Rider, wire: ElevatorsWire, events: ElevatorEvent[]): void {
    for (const e of lifts.states) {
      const w = wire.lifts.find((l) => l?.id === e.def.id);
      e.locked = Array.isArray(w?.locked) ? w.locked : [];
      const local = e.ride;
      const r = w?.ride;
      if (!Array.isArray(r) || r.length !== 5 || !r.every(Number.isFinite) || !e.def.stops[r[0]] || !e.def.stops[r[1]] || !PHASES[r[2]]) {
        // the owner has no ride here: it got there first, or it was called off
        if (!local || (local.n === undefined && this.pending.has(e.def.id))) continue;
        if (local.phase === 'travel') lifts.arrive(e, me, events);
        else e.ride = null;
        continue;
      }
      const [from, to, phase, ms, n] = r;
      e.seq = Math.max(e.seq, n);
      if (n <= e.done) continue; // one this game has already finished
      const p = this.pending.get(e.def.id);
      const same = local && local.from === from && (local.n === n || local.n === undefined);
      // this player's floor waits for the owner's answer, but not once the owner's doors are shutting
      if (!same || (local.to !== to && (phase > 0 || p?.to !== local.to))) {
        e.ride = { from, to, phase: PHASES[phase], t: ms / 1000, n };
        if (phase === 2 && local?.phase !== 'travel') events.push(departs(e));
        this.pending.delete(e.def.id); // the owner's word over this player's
        continue;
      }
      local.n = n;
      if (p?.to === to) this.pending.delete(e.def.id);
      const ahead = PHASES.indexOf(local.phase);
      if (phase > ahead) {
        Object.assign(local, { phase: PHASES[phase], t: ms / 1000 });
        if (local.phase === 'travel') events.push(departs(e));
      }
      else if (phase === ahead) local.t = Math.max(local.t, ms / 1000);
    }
  }
}
