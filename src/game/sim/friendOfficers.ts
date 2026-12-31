import type { OfficerHitWire, OfficerWire } from '../../../server/types';
import type { AgentState, Vec3 } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { AGENT_RADIUS, stopAtWalls } from './agentPhysics';
import type { RayHit } from './ballistics';
import { isRaidCrew } from './frontRaidTeam';
import { distXZ, normalizeAngle, type SolidBox } from './math';

/** The nearest few are plenty: more than that rarely leave their cars after one player */
export const MAX_OFFICERS = 4;
/** One who went down stays in the news this long, so friends see them fall (s) */
const DOWN_SEC = 3;
/** Ahead of the last news a stand-in walks on at the told speed this long at most, then waits for more (s) */
const AHEAD_SEC = 0.5;
/** How fast a stand-in closes on where its owner has them (1/s), and how far off it may be before it just jumps there (m) */
const CATCH_UP = 10;
const JUMP_M = 4;
/** Two people on foot stand this far apart at the closest (m) */
const PERSON_GAP = AGENT_RADIUS * 1.6;
/** Where a friend's bullet may strike from where its owner has the officer: with a delay they see them a little off (m) */
const NEAR_OFFICER = 6;
/** And how far the friend may be: as far as the longest gun reaches (m) */
const SHOT_REACH = 240;
/** A full shotgun blast at close range */
const MAX_SHOT = 130;
/** As stepAgentOnFoot strides */
const STRIDE = 2.2;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Every game runs its own police (ADR-013), so the officers who get out of a cruiser after you (#461) are in your game
 * alone. This tells friends where they are (#768): they can't arrest or hurt anyone but you, but friends see them, walk
 * into them, and shoot them, and what the bullets do is applied here.
 */
export class SharedOfficers {
  private readonly sharedAt = new Map<string, number>();
  private readonly downAt = new Map<string, number>();

  /** Whether friends are being told of this officer: only those can they shoot */
  sharing(id: string): boolean {
    return this.sharedAt.has(id) && !this.downAt.has(id);
  }

  /** `out`: whether this agent is out of their car on foot, after you (crewOnFoot.ts) or your safe (frontRaidTeam.ts) */
  news(local: AgentState, agents: readonly AgentState[], now: number, out: (id: string) => boolean): { officers?: OfficerWire[] } {
    const near: { a: AgentState; away: number }[] = [];
    for (const a of agents) {
      if (!a.isPolice || !a.isBot || a.vehicleId) continue;
      if (a.alive && out(a.id)) {
        this.sharedAt.set(a.id, now);
        this.downAt.delete(a.id);
      } else if (!a.alive && this.sharedAt.has(a.id)) {
        if (!this.downAt.has(a.id)) this.downAt.set(a.id, now);
        if (now - this.downAt.get(a.id)! > DOWN_SEC) continue;
      } else continue;
      near.push({ a, away: distXZ(a.pos, local.pos) });
    }
    for (const [id, at] of this.sharedAt) {
      const gone = !agents.some((a) => a.id === id && a.isPolice && !a.vehicleId && (a.alive ? out(id) : now - (this.downAt.get(id) ?? now) <= DOWN_SEC));
      if (gone || now < at) {
        this.sharedAt.delete(id);
        this.downAt.delete(id);
      }
    }
    if (!near.length) return {};
    // a raid's officers first (#517): friends came to stop them, however far off their owner is
    near.sort((x, y) => Number(isRaidCrew(y.a.id)) - Number(isRaidCrew(x.a.id)) || x.away - y.away);
    return {
      officers: near.slice(0, MAX_OFFICERS).map(({ a }) => ({
        id: a.id, pos: { x: round(a.pos.x), y: round(a.pos.y), z: round(a.pos.z) }, yaw: round(a.yaw),
        vx: a.alive ? round(a.vel.x) : 0, vz: a.alive ? round(a.vel.z) : 0, ...(a.alive ? {} : { down: true }),
      })),
    };
  }
}

/** The officers after a friend. A relay doesn't check what it passes on, so anything we can't draw is left out. */
export function officersAfter(peer: PeerStatePacket): OfficerWire[] {
  if (!Array.isArray(peer.officers)) return [];
  const ids = new Set<string>();
  return peer.officers.slice(0, MAX_OFFICERS).filter((o) => {
    const ok = typeof o?.id === 'string' && !ids.has(o.id) && typeof o.pos === 'object' && o.pos !== null &&
      [o.pos.x, o.pos.y, o.pos.z, o.yaw, o.vx, o.vz].every(Number.isFinite);
    if (ok) ids.add(o.id);
    return ok;
  });
}

interface Followed {
  owner: string;
  id: string;
  heard: OfficerWire;
  sinceHeard: number;
  person: AgentState;
}

const standInOf = (key: string, o: OfficerWire): AgentState => ({
  id: key, name: 'Officer', isLocal: false, isBot: true, isPolice: true, isFleetDriver: false, gang: null,
  suitColor: 0x1e3a8a, tieColor: 0x93c5fd,
  pos: { ...o.pos }, vel: { x: o.vx, y: 0, z: o.vz }, yaw: o.yaw, pitch: 0, vehicleId: null,
  slots: [null, null, null], activeSlot: 0,
  utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
  masked: false, insideBuildingId: null, health: 100, alive: !o.down, shootCooldown: 0, walkPhase: 0, grounded: true,
});

/**
 * The officers on foot chasing your friends (#768), where their games have them. Here they are stand-ins, never part of
 * the town's own agents: drawn as police, solid to walk into, and struck by your bullets, which go to the friend they
 * chase, whose game applies them. One that is down there falls here (botBodies.ts).
 */
export class FriendOfficers {
  people: AgentState[] = [];
  private readonly followed = new Map<string, Followed>();

  static key(owner: string, id: string): string {
    return `fcop_${owner}_${id}`;
  }

  /** Is this one of the stand-ins? */
  has(a: AgentState | null | undefined): boolean {
    return !!a && this.followed.get(a.id)?.person === a;
  }

  step(peers: Iterable<PeerStatePacket>, dt: number): void {
    const now = new Set<string>();
    for (const peer of peers) {
      for (const o of officersAfter(peer)) {
        const key = FriendOfficers.key(peer.peerId, o.id);
        now.add(key);
        const f = this.followed.get(key);
        if (!f) this.followed.set(key, { owner: peer.peerId, id: o.id, heard: o, sinceHeard: 0, person: standInOf(key, o) });
        else if (f.heard !== o) {
          f.heard = o;
          f.sinceHeard = 0;
        }
      }
    }
    for (const key of this.followed.keys()) if (!now.has(key)) this.followed.delete(key);
    this.people = [];
    for (const f of this.followed.values()) {
      const { heard: o, person: p } = f;
      f.sinceHeard += dt;
      p.alive = !o.down;
      if (p.alive) {
        // on at the told speed from the last news, and closing on it
        const ahead = Math.min(f.sinceHeard, AHEAD_SEC);
        const tx = o.pos.x + o.vx * ahead, tz = o.pos.z + o.vz * ahead;
        const far = Math.hypot(tx - p.pos.x, tz - p.pos.z) > JUMP_M;
        const k = far ? 1 : Math.min(1, CATCH_UP * dt);
        const was = { ...p.pos };
        p.pos.x += (tx - p.pos.x) * k;
        p.pos.z += (tz - p.pos.z) * k;
        p.pos.y += (o.pos.y - p.pos.y) * k;
        p.vel = { x: o.vx, y: 0, z: o.vz };
        p.yaw += normalizeAngle(o.yaw - p.yaw) * k;
        const moved = far ? 0 : Math.hypot(p.pos.x - was.x, p.pos.z - was.z);
        if (moved > 0.3 * dt) p.walkPhase += moved * STRIDE;
      } else {
        p.vel = { x: 0, y: 0, z: 0 };
      }
      this.people.push(p);
    }
  }

  /** You walk into one as into anybody: slid round them, never through, and never into a wall */
  block(a: AgentState, walls: SolidBox[]): void {
    if (a.vehicleId || !a.alive) return;
    const from = { ...a.pos };
    for (const p of this.people) {
      if (!p.alive || Math.abs(p.pos.y - a.pos.y) > 1.5) continue;
      const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d >= PERSON_GAP) continue;
      // straight on top of them: out the way you face away
      const nx = d > 1e-4 ? dx / d : -Math.sin(a.yaw), nz = d > 1e-4 ? dz / d : -Math.cos(a.yaw);
      a.pos.x = p.pos.x + nx * PERSON_GAP;
      a.pos.z = p.pos.z + nz * PERSON_GAP;
      const into = a.vel.x * nx + a.vel.z * nz;
      if (into < 0) {
        a.vel.x -= into * nx;
        a.vel.z -= into * nz;
      }
    }
    stopAtWalls(a, from, AGENT_RADIUS * 0.75, walls);
  }

  /** The bullets that struck an officer of a friend's, one report each. `damage`: what each one does. */
  shot(hits: readonly RayHit[], damage: number): OfficerHitWire[] {
    const out = new Map<string, OfficerHitWire>();
    for (const hit of hits) {
      if (hit.kind !== 'agent' || !this.has(hit.agent)) continue;
      const f = this.followed.get(hit.agent!.id)!;
      const was = out.get(f.person.id);
      if (was) was.damage = round(was.damage + damage);
      else out.set(f.person.id, { owner: f.owner, officer: f.id, damage: round(damage), at: { x: round(hit.point.x), y: round(hit.point.y), z: round(hit.point.z) } });
    }
    return [...out.values()];
  }
}

/**
 * A friend's bullets in one of your officers on foot, applied here where they are yours. A relay passes on anything, so
 * someone who isn't an officer of yours out after you, or a hit nowhere near them or the friend, changes nothing.
 * Returns the officer and the damage, for the game to shoot.
 */
export function applyOfficerHit(
  hit: OfficerHitWire, friendAt: Vec3 | undefined, agents: readonly AgentState[], sharing: (id: string) => boolean,
): { officer: AgentState; damage: number } | null {
  if (!hit || typeof hit.officer !== 'string' || !friendAt || !hit.at) return null;
  const officer = agents.find((a) => a.id === hit.officer);
  if (!officer || !officer.isPolice || !officer.isBot || !officer.alive || officer.vehicleId || !sharing(officer.id)) return null;
  if (![hit.damage, hit.at.x, hit.at.y, hit.at.z].every(Number.isFinite) || hit.damage <= 0) return null;
  if (distXZ(hit.at, officer.pos) > NEAR_OFFICER || Math.abs(hit.at.y - officer.pos.y) > NEAR_OFFICER) return null;
  if (distXZ(friendAt, officer.pos) > SHOT_REACH) return null;
  return { officer, damage: Math.min(hit.damage, MAX_SHOT) };
}
