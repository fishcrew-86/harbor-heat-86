import type { Vec3 } from '../data/types';
import { HOLD_UP } from '../data/civilianConfig';
import type { CrowdActWire, CrowdHitWire, CrowdWire } from '../../../server/types';
import type { CivilianEvent, CivilianHit, CivilianState, Followed, PedestrianPopulation } from './pedestrians';

/**
 * Everyone in town sees the same pedestrians (#663). One game runs the crowd and tells the others ten times a second;
 * they show it as told. Whoever hits, holds up or robs someone sees it happen at once in their own game and tells the
 * crowd's owner, whose word then reaches everyone.
 *
 * Who runs it: the crowd that has been going longest. A friend who joins late has a new crowd of their own, so they
 * take the town's, and the town never takes theirs. When the owner goes, every game runs the crowd on from where it was
 * and keeps its age; they all have the same age then, and the first player by id wins.
 */

const SEND_SEC = 0.1;
/** Nothing from the owner for this long: they have gone */
const LOST_SEC = 2;
/** Crowds this close in age are as old as each other, and the first player by id has the say */
const SAME_AGE_SEC = 1;
/** One hold-up message per person this often, while the gun stays on them */
const HOLD_EVERY_SEC = 0.25;
/** How far from where the owner has someone a friend's report may come: about the longest shot */
const MAX_REACH_M = 200;
/** Enough to kill anyone. A fast car's damage is Infinity, which no message can carry. */
const MOST_DAMAGE = 1000;

const STATES: readonly CivilianState[] = ['idle', 'planning', 'walking', 'waiting', 'heldUp', 'stumbling', 'ragdoll', 'down', 'gettingUp', 'returning', 'dead'];
const EVENTS: readonly CivilianEvent['type'][] = ['struck', 'impact', 'killed'];
/** Per person: id, x, y, z (cm), yaw (mrad), speed (cm/s), state, health, fade (%), flags, rise (%) */
export const PERSON_FIELDS = 11;
/** ...then, for a limp body, each joint from where they are (cm) */
export const JOINT_FIELDS = 45;
const ROBBED = 1, INDOORS = 2, FACE_UP = 4;

const ok = (v: Vec3 | undefined) => Boolean(v && [v.x, v.y, v.z].every(Number.isFinite));
const cm = (v: number) => Math.round(v * 100);

export function crowdWire(pop: PedestrianPopulation, age: number, events: readonly CivilianEvent[]): CrowdWire {
  const people = pop.people.map((p) => {
    const row = [p.id, cm(p.pos.x), cm(p.pos.y), cm(p.pos.z), Math.round(p.yaw * 1000), cm(p.speed), STATES.indexOf(p.state),
      Math.round(p.health), Math.round(p.fade * 100), (p.robbed ? ROBBED : 0) | (p.indoors ? INDOORS : 0) | (p.faceUp ? FACE_UP : 0),
      Math.round(p.rise * 100)];
    if (p.ragdoll) for (const q of p.ragdoll.points) row.push(cm(q.x - p.pos.x), cm(q.y - p.pos.y), cm(q.z - p.pos.z));
    return row;
  });
  return {
    age,
    people,
    events: events.map((e) => [EVENTS.indexOf(e.type), e.id, cm(e.pos.x), cm(e.pos.y), cm(e.pos.z), cm(e.speed)]),
  };
}

function readPerson(row: readonly number[]): Followed {
  const pos = { x: row[1] / 100, y: row[2] / 100, z: row[3] / 100 };
  const points: Vec3[] = [];
  for (let i = PERSON_FIELDS; row.length === PERSON_FIELDS + JOINT_FIELDS && i < row.length; i += 3) points.push({ x: pos.x + row[i] / 100, y: pos.y + row[i + 1] / 100, z: pos.z + row[i + 2] / 100 });
  return {
    id: row[0], pos, yaw: row[4] / 1000, speed: row[5] / 100, state: STATES[row[6]] ?? 'idle', health: row[7], fade: row[8] / 100,
    robbed: Boolean(row[9] & ROBBED), indoors: Boolean(row[9] & INDOORS), faceUp: Boolean(row[9] & FACE_UP), rise: row[10] / 100,
    points: points.length ? points : undefined,
  };
}

export class SharedCrowd {
  /** How long this crowd has been going (s) */
  age = 0;
  /** The friend whose crowd this game shows, if anyone's */
  leader: string | null = null;
  private clock = 0;
  private heardAt = 0;
  private sendIn = 0;
  private sentSeq = 0;
  /** A friend before this player by id who runs a crowd too, though they hear of this one: since when, and last heard */
  private rival: { id: string; since: number; at: number } | null = null;
  private readonly heldAt = new Map<number, number>();

  get following(): boolean {
    return this.leader !== null;
  }

  /**
   * Once a step. Runs the crowd on if its owner has gone, and returns the crowd to send when this game runs it and
   * there is somebody to tell.
   */
  step(pop: PedestrianPopulation, peers: ReadonlySet<string>, canSend: boolean, dt: number): CrowdWire | null {
    this.clock += dt;
    this.age += dt;
    if (this.leader && (!peers.has(this.leader) || this.clock - this.heardAt > LOST_SEC)) {
      this.leader = null;
      pop.takeOver();
    }
    // what happened before there was anyone to tell, or in the last owner's crowd, is no news
    if (this.leader || !peers.size) this.sentSeq = pop.events.at(-1)?.seq ?? this.sentSeq;
    if (this.leader || !peers.size || !canSend || (this.sendIn -= dt) > 0) return null;
    this.sendIn = SEND_SEC;
    const fresh = pop.events.filter((e) => e.seq > this.sentSeq);
    this.sentSeq = pop.events.at(-1)?.seq ?? this.sentSeq;
    return crowdWire(pop, this.age, fresh);
  }

  /** A friend's crowd. This game shows it if theirs is the older one, or was already being shown. */
  hear(pop: PedestrianPopulation, me: string, from: string, wire: CrowdWire): void {
    // tabs and relays pass on what any game says, a newer one too: a crowd this game can't read is left alone
    if (!Number.isFinite(wire?.age) || !Array.isArray(wire.people) || !Array.isArray(wire.events)) return;
    if (!wire.people.every((row) => Array.isArray(row) && (row.length === PERSON_FIELDS || row.length === PERSON_FIELDS + JOINT_FIELDS) && row.every(Number.isFinite))) return;
    if (!wire.events.every((row) => Array.isArray(row) && row.length === 6 && row.every(Number.isFinite))) return;
    if (from !== this.leader) {
      const us = this.leader ?? me;
      if (!(wire.age > this.age + SAME_AGE_SEC || (Math.abs(wire.age - this.age) <= SAME_AGE_SEC && from < us)) && !this.stuckWith(me, from)) return;
    }
    this.leader = from;
    this.rival = null;
    this.heardAt = this.clock;
    this.age = wire.age;
    pop.follow(wire.people.map(readPerson), wire.age);
    pop.hearEvents(wire.events.map(([type, id, x, y, z, speed]) => ({
      type: EVENTS[type] ?? 'impact', id, pos: { x: x / 100, y: y / 100, z: z / 100 }, speed: speed / 100,
    })));
  }

  /**
   * Each game hears the other's age a little late, so with about SAME_AGE_SEC between them neither may take the other's
   * crowd. If that lasts, the first by id has it.
   */
  private stuckWith(me: string, from: string): boolean {
    if (this.leader || from > me) return false;
    if (this.rival?.id !== from || this.clock - this.rival.at > LOST_SEC) this.rival = { id: from, since: this.clock, at: this.clock };
    this.rival.at = this.clock;
    return this.clock - this.rival.since > LOST_SEC;
  }

  /** What to tell the owner about a hit this game's player made, as it happened here. Null when this game runs the crowd. */
  hitWire(pop: PedestrianPopulation, id: number, hit: CivilianHit): CrowdHitWire | null {
    const p = pop.people.find((q) => q.id === id);
    if (!this.leader || !p) return null;
    const v = (q: Vec3) => ({ x: q.x, y: q.y, z: q.z });
    return {
      id, source: hit.sourceId, at: v({ x: hit.point.x - p.pos.x, y: hit.point.y - p.pos.y, z: hit.point.z - p.pos.z }),
      dv: v(hit.dv), damage: Math.min(hit.damage, MOST_DAMAGE), knockdown: hit.knockdown, ...(hit.struck !== undefined ? { struck: hit.struck } : {}),
      ...(hit.radius !== undefined ? { radius: hit.radius } : {}),
    };
  }

  /** A hold-up, its end or a robbery to tell the owner about, or null. Holding someone up is told a few times a second. */
  actWire(act: CrowdActWire['act'], id: number, from: Vec3): CrowdActWire | null {
    if (!this.leader) return null;
    if (act === 'hold') {
      if (this.clock - (this.heldAt.get(id) ?? -Infinity) < HOLD_EVERY_SEC) return null;
      this.heldAt.set(id, this.clock);
    } else {
      this.heldAt.delete(id);
    }
    return { act, id, from: { x: from.x, y: from.y, z: from.z } };
  }

  /** The owner applies a friend's hit to the person it struck, from where the owner has them. `friendPos`: where that friend is. */
  applyHit(pop: PedestrianPopulation, from: string, friendPos: Vec3 | undefined, hit: CrowdHitWire): void {
    const p = pop.people.find((q) => q.id === hit.id);
    if (!ok(hit.at) || !ok(hit.dv) || !Number.isFinite(hit.damage)) return;
    if (this.leader || !p || !friendPos || Math.hypot(p.pos.x - friendPos.x, p.pos.z - friendPos.z) > MAX_REACH_M) return;
    pop.hit(hit.id, {
      sourceId: `${from}:${hit.source}`, byPlayer: false, damage: hit.damage, knockdown: hit.knockdown, struck: hit.struck, radius: hit.radius, dv: hit.dv,
      point: { x: p.pos.x + hit.at.x, y: p.pos.y + hit.at.y, z: p.pos.z + hit.at.z },
    });
  }

  /** ...and a friend's hold-up or robbery, if they are near enough to have done it */
  applyAct(pop: PedestrianPopulation, friendPos: Vec3 | undefined, a: CrowdActWire): boolean {
    const p = pop.people.find((q) => q.id === a.id);
    if (this.leader || !p || !friendPos || !ok(a.from)) return false;
    const near = (q: Vec3, r: Vec3, m: number) => Math.hypot(q.x - r.x, q.z - r.z) <= m && Math.abs(q.y - r.y) <= 3;
    if (!near(a.from, friendPos, 5) || !near(p.pos, a.from, HOLD_UP.range + 5)) return false;
    if (a.act === 'hold') return pop.holdUp(a.id, a.from) !== 'ignored';
    if (a.act === 'rob') {
      if (!pop.rob(a.id, a.from)) return false;
      // they phone it in, but the face they saw is the friend's, not this player's
      if (p.call) p.call = { ...p.call, identifies: false };
      return true;
    }
    pop.release(a.id);
    return true;
  }
}
