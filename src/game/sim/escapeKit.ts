import type { AgentState, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';

/**
 * The escape kit (#952): a vest that soaks up bullets, a bandage or medkit to recover with somewhere quiet, smoke that
 * police can't see through and a flash that blinds them for a moment. It is carried in your pockets, not in your hands.
 * None of it works once you are critically injured: only a friend gets you up then (ADR-032).
 */
export type VestKind = 'light_vest' | 'heavy_vest';
export type KitKind = 'bandage' | 'medkit' | 'smoke' | 'flash';
export type HealKind = 'bandage' | 'medkit';
export type ThrowKind = 'smoke' | 'flash';

/** What you have on you. Saved with the career. */
export interface EscapeKit extends Partial<Record<KitKind, number>> {
  vest?: { kind: VestKind; left: number };
}

/** Prices are a first guess for the balance pass */
export const VESTS: Record<VestKind, { label: string; cost: number; holds: number; pace: number; about: string }> = {
  light_vest: { label: 'Light Vest', cost: 900, holds: 50, pace: 1, about: 'takes most of a bullet until it gives out' },
  heavy_vest: { label: 'Heavy Vest', cost: 2400, holds: 120, pace: 0.86, about: 'lasts longer, but slows you on foot' },
};
export const KIT: Record<KitKind, { label: string; cost: number; max: number; about: string }> = {
  bandage: { label: 'Bandage', cost: 120, max: 3, about: '[4] on foot, gives back some health' },
  medkit: { label: 'Medkit', cost: 600, max: 1, about: '[4] on foot, gives back all your health' },
  smoke: { label: 'Smoke Canister', cost: 350, max: 2, about: '[5] on foot, police can’t see through it' },
  flash: { label: 'Flash', cost: 450, max: 2, about: '[6] on foot, blinds police for a few seconds' },
};
export const isVest = (id: string): id is VestKind => Object.hasOwn(VESTS, id);
export const isKit = (id: string): id is KitKind => Object.hasOwn(KIT, id);

/** The share of a bullet a vest takes while it holds */
const VEST_TAKES = 0.65;
export const HEAL = {
  bandage: { sec: 3, gives: 40, upTo: 75 },
  medkit: { sec: 6, gives: 100, upTo: 100 },
} as const;

/** What of a bullet reaches you; the vest wears by what it takes, and is thrown away once it gives out */
export function throughVest(kit: EscapeKit, damage: number): number {
  if (!kit.vest || damage <= 0) return damage;
  const taken = Math.min(damage * VEST_TAKES, kit.vest.left);
  kit.vest.left -= taken;
  if (kit.vest.left <= 0.01) delete kit.vest;
  return damage - taken;
}

/** How fast you walk and run in what you wear */
export const paceIn = (kit: EscapeKit): number => (kit.vest ? VESTS[kit.vest.kind].pace : 1);

/** An arrest takes what was for getting away; they leave you the medicine */
export function seizeKit(kit: EscapeKit): string[] {
  const taken = [...(kit.vest ? [VESTS[kit.vest.kind].label] : []), ...(['smoke', 'flash'] as const).filter((k) => kit[k]).map((k) => KIT[k].label)];
  delete kit.vest;
  delete kit.smoke;
  delete kit.flash;
  return taken;
}

/** What a damaged or edited save is allowed to hold */
export function cleanKit(raw: unknown): EscapeKit {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, kit: EscapeKit = {};
  for (const k of Object.keys(KIT) as KitKind[]) {
    const n = Math.floor(Number(from[k]));
    if (n > 0) kit[k] = Math.min(n, KIT[k].max);
  }
  const vest = from.vest as { kind?: string; left?: number } | undefined;
  if (vest?.kind && isVest(vest.kind) && Number(vest.left) > 0) kit.vest = { kind: vest.kind, left: Math.min(Number(vest.left), VESTS[vest.kind].holds) };
  return kit;
}

/** The one that wastes least: a bandage while it still helps, unless you are badly hurt and have a medkit */
export function healWith(kit: EscapeKit, health: number): HealKind | null {
  const bandage = Boolean(kit.bandage) && health < HEAL.bandage.upTo, medkit = Boolean(kit.medkit) && health < HEAL.medkit.upTo;
  if (medkit && (!bandage || health <= 35)) return 'medkit';
  return bandage ? 'bandage' : null;
}

/** Patching yourself up: hold [4] and stand still. Being hit, moving off or letting go stops it, and nothing is used up. */
export class Patching {
  now: { kind: HealKind; sec: number } | null = null;
  private from: Vec3 = { x: 0, y: 0, z: 0 };
  private health = 0;

  /** Returns what it was done with, on the step it is done */
  step(kit: EscapeKit, me: AgentState, held: boolean, free: boolean, dt: number): HealKind | null {
    if (!held || !free) {
      this.now = null;
      return null;
    }
    if (!this.now) {
      const kind = healWith(kit, me.health);
      if (!kind) return null;
      this.now = { kind, sec: 0 };
      this.from = { ...me.pos };
      this.health = me.health;
    }
    if (me.health < this.health || Math.hypot(me.pos.x - this.from.x, me.pos.z - this.from.z) > 0.6) {
      this.now = null;
      return null;
    }
    const { kind } = this.now, heal = HEAL[kind];
    if ((this.now.sec += dt) < heal.sec) return null;
    this.now = null;
    kit[kind] = (kit[kind] ?? 0) - 1;
    if (!kit[kind]) delete kit[kind];
    me.health = Math.max(me.health, Math.min(heal.upTo, me.health + heal.gives));
    return kind;
  }

  get part(): number {
    return this.now ? this.now.sec / HEAL[this.now.kind].sec : 0;
  }
}

export const THROW = {
  /** Speed it leaves the hand at, and how much of that is upwards (m/s) */
  speed: 13, up: 4.5, gravity: 14,
  /** It goes off this long after it lands (s), and never later than this after the throw */
  fuse: { smoke: 0.3, flash: 0.5 }, longest: 4,
  /** Smoke: how wide it gets (m), how long it takes to, how long it lasts and how long it takes to clear (s) */
  radius: 7, growSec: 1.5, lastSec: 16, clearSec: 3,
  /** Flash: how close they must be (m) and how long they see nothing (s) */
  reach: 14, blindSec: 5,
} as const;

/** One canister in the air, on the ground or going off. `by`: whose it is, so friends see it too. */
export interface Thrown {
  n: number;
  by: string;
  kind: ThrowKind;
  pos: Vec3;
  vel: Vec3;
  landed: number | null;
  age: number;
  /** Seconds since it went off */
  off: number | null;
}

/** The radius of smoke this long after it started */
export function smokeRadius(off: number): number {
  const { radius, growSec, lastSec, clearSec } = THROW;
  if (off < 0 || off >= lastSec + clearSec) return 0;
  if (off < growSec) return radius * Math.sqrt(off / growSec);
  return off <= lastSec ? radius : radius * (1 - (off - lastSec) / clearSec);
}

export interface Smoke { pos: Vec3; r: number }

/** Whether smoke lies between two points, or around either of them */
export function smokeBetween(smoke: readonly Smoke[] | undefined, a: Vec3, b: Vec3): boolean {
  if (!smoke?.length) return false;
  const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, len2 = d.x * d.x + d.y * d.y + d.z * d.z || 1e-9;
  return smoke.some(({ pos, r }) => {
    const t = Math.max(0, Math.min(1, ((pos.x - a.x) * d.x + (pos.y - a.y) * d.y + (pos.z - a.z) * d.z) / len2));
    return Math.hypot(a.x + d.x * t - pos.x, a.y + d.y * t - pos.y, a.z + d.z * t - pos.z) < r;
  });
}

/** What a friend's game tells yours about their last throw */
export interface ThrowWire { n: number; kind: ThrowKind; from: Vec3; vel: Vec3 }

/** Everything thrown that is still about: yours and your friends' */
export class Throws {
  readonly list: Thrown[] = [];
  /** Counts on from the clock: after a reload you are the same player to your friends, so it must not start over */
  private n = Date.now();
  private last?: ThrowWire;
  private readonly heard = new Map<string, number>();

  /** Out of the hand, the way you look */
  throw(kind: ThrowKind, me: AgentState, by: string): void {
    const pitch = Math.max(-0.5, Math.min(0.9, me.pitch ?? 0)), flat = Math.cos(pitch) * THROW.speed;
    const from = { x: me.pos.x + Math.sin(me.yaw) * 0.4, y: me.pos.y + 1.5, z: me.pos.z + Math.cos(me.yaw) * 0.4 };
    const vel = { x: Math.sin(me.yaw) * flat, y: Math.sin(pitch) * THROW.speed + THROW.up, z: Math.cos(me.yaw) * flat };
    this.last = { n: ++this.n, kind, from, vel };
    this.add(this.last, by);
  }

  private add({ n, kind, from, vel }: ThrowWire, by: string): void {
    this.list.push({ n, by, kind, pos: { ...from }, vel: { ...vel }, landed: null, age: 0, off: null });
  }

  /** For your packet, for as long as it is about */
  get news(): { thrown?: ThrowWire } {
    return this.last && this.list.some((t) => t.n === this.last!.n && t.by === 'me') ? { thrown: this.last } : {};
  }

  /** A friend's packet: each throw counts once. What was thrown before you first heard from them is old news unless it is smoke. */
  hear(peerId: string, wire: ThrowWire | undefined): void {
    if (!wire || this.heard.get(peerId) === wire.n) return;
    this.heard.set(peerId, wire.n);
    this.add(wire, peerId);
  }

  /** Flies, bounces off walls, lands and goes off. Returns what went off in this step. */
  step(world: RayWorld, floorAt: (x: number, z: number, y: number) => number, dt: number): Thrown[] {
    const gone: Thrown[] = [];
    for (const t of [...this.list]) {
      t.age += dt;
      if (t.off !== null) {
        t.off += dt;
        if (t.off > (t.kind === 'smoke' ? THROW.lastSec + THROW.clearSec : 1)) this.list.splice(this.list.indexOf(t), 1);
        continue;
      }
      if (t.landed === null) this.fly(t, world, floorAt, dt);
      else t.landed += dt;
      if ((t.landed !== null && t.landed >= THROW.fuse[t.kind]) || t.age >= THROW.longest) {
        t.off = 0;
        gone.push(t);
      }
    }
    return gone;
  }

  private fly(t: Thrown, world: RayWorld, floorAt: (x: number, z: number, y: number) => number, dt: number): void {
    t.vel.y -= THROW.gravity * dt;
    const far = Math.hypot(t.vel.x, t.vel.y, t.vel.z) * dt;
    if (far > 1e-6) {
      const dir = { x: (t.vel.x * dt) / far, y: (t.vel.y * dt) / far, z: (t.vel.z * dt) / far };
      if (castRay(world, t.pos, dir, far + 0.08).kind === 'none') t.pos = { x: t.pos.x + dir.x * far, y: t.pos.y + dir.y * far, z: t.pos.z + dir.z * far };
      else t.vel = { x: -t.vel.x * 0.25, y: Math.min(t.vel.y, 0), z: -t.vel.z * 0.25 }; // drops at the foot of what it hit
    }
    const floor = floorAt(t.pos.x, t.pos.z, t.pos.y);
    if (t.pos.y > floor + 0.06) return;
    t.pos.y = floor + 0.06;
    t.landed = 0;
  }

  get smoke(): Smoke[] {
    return this.list.flatMap((t) => {
      const r = t.kind === 'smoke' && t.off !== null ? smokeRadius(t.off) : 0;
      return r > 0.5 ? [{ pos: { ...t.pos, y: t.pos.y + 1.2 }, r }] : [];
    });
  }
}

/** Who a flash blinds: anyone near with nothing in the way, whichever way they face */
export function blindedBy(at: Vec3, agents: readonly AgentState[], world: RayWorld): AgentState[] {
  const from = { ...at, y: at.y + 0.5 };
  return agents.filter((a) => {
    const d = { x: a.pos.x - from.x, y: a.pos.y + 1.5 - from.y, z: a.pos.z - from.z }, dist = Math.hypot(d.x, d.y, d.z);
    if (!a.alive || dist > THROW.reach) return false;
    return dist < 0.5 || castRay(world, from, { x: d.x / dist, y: d.y / dist, z: d.z / dist }, dist - 0.3).kind === 'none';
  });
}
