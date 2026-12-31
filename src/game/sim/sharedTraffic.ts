import type { Vec3 } from '../data/types';
import type { ShotWire, TrafficBumpWire, TrafficWire } from '../../../server/types';
import { CAR_BULLETS, friendBullets } from './carBullets';
import { trafficKind, type TrafficFleet } from './traffic';

/**
 * Everyone in town sees the same traffic (#764). One game runs the cars and tells the others ten times a second; they
 * show them as told, moving each car on along its lane between words, and their cars run into them there. A friend who
 * runs into one tells the game that runs the traffic, whose car then stops for them.
 *
 * Who runs it is the rule of the shared crowd (#663): the traffic that has been going longest. A friend who joins late
 * has new traffic of their own, so they take the town's, and the town never takes theirs. When the owner goes, every
 * game runs the traffic on from where it was and keeps its age; they all have the same age then, and the first player
 * by id wins. It is not the host election.
 */

const SEND_SEC = 0.1;
/** ...but a car that stops short is told of at once, no sooner than this after the last word */
const SOONEST_SEC = 1 / 30;
/** Nothing from the owner for this long: they have gone */
const LOST_SEC = 2;
/** Traffic this close in age is as old as each other, and the first player by id has the say */
const SAME_AGE_SEC = 1;
/** One bump message per car this often, while the two cars stay in contact */
const BUMP_EVERY_SEC = 0.5;
/** Slower than this (m/s) a touch is no bump */
const BUMP_SPEED = 1;
/** How far from the owner's car a friend may be, to have run into it */
const BUMP_REACH_M = 12;

export class SharedTraffic {
  /** How long this traffic has been going (s) */
  age = 0;
  /** The friend whose traffic this game shows, if anyone's */
  leader: string | null = null;
  private clock = 0;
  private heardAt = 0;
  private sendIn = 0;
  /** A friend before this player by id who runs traffic too, though they hear of this one: since when, and last heard */
  private rival: { id: string; since: number; at: number } | null = null;
  private readonly bumpedAt = new Map<number, number>();

  get following(): boolean {
    return this.leader !== null;
  }

  /**
   * Once a step. Runs the traffic on if its owner has gone, and returns the traffic to send when this game runs it and
   * there is somebody to tell.
   */
  step(fleet: TrafficFleet, peers: ReadonlySet<string>, canSend: boolean, dt: number): TrafficWire | null {
    this.clock += dt;
    this.age += dt;
    if (this.leader && (!peers.has(this.leader) || this.clock - this.heardAt > LOST_SEC)) {
      this.leader = null;
      fleet.takeOver();
    }
    const jolt = fleet.takeJolt();
    this.sendIn -= dt;
    if (this.leader || !peers.size || !canSend || (this.sendIn > 0 && !(jolt && this.sendIn <= SEND_SEC - SOONEST_SEC))) return null;
    this.sendIn = SEND_SEC;
    const hurt = fleet.hurt();
    return { age: this.age, cars: fleet.rows(), ...(hurt.length ? { hurt } : {}) };
  }

  /** A friend's traffic. This game shows it if theirs is the older, or was already being shown, and it fits this town. */
  hear(fleet: TrafficFleet, me: string, from: string, wire: TrafficWire): boolean {
    // tabs and relays pass on what any game says: traffic this game can't read is left alone
    if (!Number.isFinite(wire?.age) || !Array.isArray(wire.cars)) return false;
    if (from !== this.leader) {
      const us = this.leader ?? me;
      if (!(wire.age > this.age + SAME_AGE_SEC || (Math.abs(wire.age - this.age) <= SAME_AGE_SEC && from < us)) && !this.stuckWith(me, from)) return false;
    }
    if (!fleet.follow(wire.cars, Array.isArray(wire.hurt) ? wire.hurt : [])) return false;
    this.leader = from;
    this.rival = null;
    this.heardAt = this.clock;
    this.age = wire.age;
    return true;
  }

  /**
   * Each game hears the other's age a little late, so with about SAME_AGE_SEC between them neither may take the other's
   * traffic. If that lasts, the first by id has it.
   */
  private stuckWith(me: string, from: string): boolean {
    if (this.leader || from > me) return false;
    if (this.rival?.id !== from || this.clock - this.rival.at > LOST_SEC) this.rival = { id: from, since: this.clock, at: this.clock };
    this.rival.at = this.clock;
    return this.clock - this.rival.since > LOST_SEC;
  }

  /**
   * What to tell the owner about this player's car running into traffic cars, as it happened here. None when this game
   * runs the traffic, for a soft touch, or while the same car was told of just now.
   */
  bumpWires(contacts: readonly { id: number; closing: number }[], car: Vec3): TrafficBumpWire[] {
    if (!this.leader) return [];
    const out: TrafficBumpWire[] = [];
    for (const { id, closing } of contacts) {
      if (closing < BUMP_SPEED || this.clock - (this.bumpedAt.get(id) ?? -Infinity) < BUMP_EVERY_SEC) continue;
      this.bumpedAt.set(id, this.clock);
      out.push({ id, at: { x: car.x, y: car.y, z: car.z }, speed: Math.min(100, closing) });
    }
    return out;
  }

  /** The owner stops its car for a friend who ran into it, if that friend is near enough to have. `friendPos`: where they are. */
  applyBump(fleet: TrafficFleet, friendPos: Vec3 | undefined, bump: TrafficBumpWire): boolean {
    if (this.leader || !friendPos) return false;
    const near = Math.hypot(bump.at.x - friendPos.x, bump.at.z - friendPos.z) <= BUMP_REACH_M && Math.abs(bump.at.y - friendPos.y) <= 4;
    return near && fleet.bump(bump.id, bump.at, BUMP_REACH_M);
  }

  /** A friend's shot on the traffic (#750): only the game that runs it counts it, and tells everyone what is left */
  applyShot(fleet: TrafficFleet, shooter: { pos: Vec3 } | undefined, shot: ShotWire): void {
    if (this.leader) return;
    for (const id of new Set(shot.hits.map((h) => h.traffic))) {
      const car = id === undefined ? undefined : fleet.cars.find((c) => c.id === id);
      if (car) fleet.shoot(car.id, friendBullets(shooter, shot, { archetype: trafficKind(car.id), pos: car.pos }, (h) => h.traffic === id) * CAR_BULLETS.share);
    }
  }
}
