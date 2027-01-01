import { GEM, type Walk } from '../data/jewelryHeist';
import type { AgentState, CityConfig, Vec3 } from '../data/types';
import { stepAgentOnFoot } from './agentPhysics';
import { castRay, type RayWorld } from './ballistics';
import type { SolidBox } from './math';
import { canSee } from './perception';
import { createOnFootGuard, stepOnFootGuard, type OnFootGuardState } from './onFootAI';
import type { StorePlayer } from './storeHeist';

/**
 * The guards of a building that can be robbed, and the officers who walk in after the bell (#558). The host runs them;
 * everyone else draws the `CrewMember`s in the robbery's state. Seeing, shooting and remembering come from onFootAI.ts, and
 * they walk lines authored with the building, so they use the doors and stairs instead of bumping into furniture. What
 * differs from one building to the next is its `CrewHome`: the Gem Exchange (storeHeist.ts), the casino and the precinct
 * (vaultHeist.ts).
 */
export interface CrewMember {
  id: string;
  role: 'guard' | 'officer';
  name?: string;
  /** A guard in police uniform */
  cop?: true;
  /** Carries a vault's key: dressed to be told from the others */
  keys?: true;
  pos: Vec3;
  yaw: number;
  speed: number;
  health: number;
  pose?: 'handsUp' | 'tied' | 'down';
  /** Knows about the robbers */
  alert: boolean;
  aiming: boolean;
  /** Counts shots, and where the last one went, so everyone sees and hears each one once */
  shots: number;
  shotAt: Vec3;
}

export interface CrewWorld {
  city: CityConfig;
  players: readonly StorePlayer[];
  /** Walls, floors and shut doors: what stops a look or a bullet */
  rays: RayWorld;
  /** What stops a walker */
  solids: SolidBox[];
  random: () => number;
}

/** The building a crew works in, and what its robbery wants from them */
export interface CrewHome {
  readonly places: { walk: Walk } | null;
  readonly state: { crew: CrewMember[]; alarm: { rung: number } };
  /** Something changed that the others should hear about */
  dirty: boolean;
  readonly ringing: boolean;
  inside(p: Vec3): boolean;
  nearby(p: Vec3, range?: number): boolean;
  /** Someone saw or heard the robbery */
  warn(): void;
  grant(to: string, g: { kind: 'seen'; value: number } | { kind: 'hit'; value: number; from: Vec3 }): void;
  /** Where a guard on their round goes next */
  nextStop(n: CrewMember, random: () => number): string;
  /** Each wave of officers: their ids, how long after the bell the first may come, how long after a wave the next may */
  readonly officers: { ids: (wave: number) => string[]; firstSec: number; nextSec: number; /** Where they walk in from */ from: string[]; /** What they look over last */ sweep: string };
  /** What the police still have to deal with, and doing it */
  jobs(): { key: string; pos: Vec3; sec: number }[];
  finish(key: string, random: () => number): void;
  /** Somewhere visitors may not go: a guard who sees one there follows them and has them out */
  offLimits?(p: Vec3): boolean;
  tellOff?(id: string, out: boolean): void;
}

interface Brain {
  body: AgentState;
  ai: OnFootGuardState;
  route: string[];
  goal: string | null;
  pause: number;
  /** Seconds left with hands up before they try something */
  surrender: number;
  /** Seconds spent on the job at hand */
  work: number;
  stuck: number;
  leaving: boolean;
  /** The visitor they are seeing off the staff side: how long for, and how long since they last saw them */
  visitor: { id: string; sec: number; lost: number } | null;
  /** Something to put right, and where: nothing to do with any robber, as far as they know */
  errand: { at: Vec3 & { yaw: number }; sec: number; done: () => void } | null;
}

/** How far a voice, a gunshot or breaking glass carries through the building */
const HEARS = 40;
const GAIT = 0.42;
/** On the way to put something right: brisk, not running */
const ERRAND_GAIT = 0.62;
/** A visitor on the staff side gets this long to walk away before a guard beside them takes them out */
const SHOO_SEC = 3, SHOO_FORGET_SEC = 5;

export const member = (id: string, role: CrewMember['role'], at: Vec3, yaw = 0): CrewMember => ({
  id, role, pos: { x: at.x, y: at.y, z: at.z }, yaw, speed: 0, health: GEM.guardHealth, alert: false, aiming: false, shots: 0, shotAt: { x: at.x, y: at.y, z: at.z },
});

/** The body the shared walking, seeing and drawing code works on */
export function crewBody(n: CrewMember): AgentState {
  const police = n.role === 'officer' || n.cop;
  return {
    id: n.id, name: n.name ?? (n.role === 'guard' ? 'Security Guard' : 'Police Officer'), isLocal: false, isBot: true, isPolice: n.role === 'officer', isFleetDriver: false, gang: null,
    suitColor: n.keys ? (police ? 0x1d2f52 : 0x2f3438) : police ? 0x2b4a80 : 0xb9c4cc, tieColor: n.keys ? 0xd6a24a : police ? 0x35568f : 0xd5dce0,
    botHostileToLocal: true, pos: { ...n.pos }, vel: { x: 0, y: 0, z: 0 }, yaw: n.yaw, pitch: 0, vehicleId: null, slots: [null, null, null], activeSlot: 0,
    utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
    masked: false, insideBuildingId: null, health: n.health, alive: true, shootCooldown: 0, walkPhase: 0, storeCrew: police ? 'officer' : 'guard',
  };
}

export class StoreCrew {
  private readonly brains = new Map<string, Brain>();
  private wave = 0;
  /** When the bell's clock allows more officers, and when each robber was last called in */
  private nextWave = 0;
  private readonly seenAt = new Map<string, number>();

  constructor(private readonly store: CrewHome) {}

  reset(): void {
    this.brains.clear();
    this.seenAt.clear();
    this.wave = 0;
    this.nextWave = 0;
  }

  body(id: string): AgentState | undefined { return this.brains.get(id)?.body; }

  private find(id: string) { return this.store.state.crew.find((n) => n.id === id); }

  /** Officers have nothing left to do, or none are coming */
  get cleared(): boolean {
    const s = this.store.state;
    return this.wave > 0 && !this.store.jobs().length && s.crew.every((n) => n.role !== 'officer' || n.pose || !n.alert);
  }

  /** An officer is on their feet in here */
  get policed(): boolean { return this.store.state.crew.some((n) => n.role === 'officer' && !n.pose); }

  private brain(n: CrewMember): Brain {
    let b = this.brains.get(n.id);
    if (!b) {
      b = { body: crewBody(n), ai: createOnFootGuard(n.id, n.role === 'guard' ? 'guard' : 'police', []), route: [], goal: null, pause: 2, surrender: GEM.surrenderSec, work: 0, stuck: 0, leaving: false, visitor: null, errand: null };
      this.brains.set(n.id, b);
    }
    return b;
  }

  /** Breaking glass or a shot: every guard still up goes to look. True if anyone heard. */
  hear(at: Vec3, range = HEARS): boolean {
    let heard = false;
    for (const n of this.store.state.crew) {
      if (n.pose === 'tied' || n.pose === 'down' || Math.hypot(n.pos.x - at.x, n.pos.z - at.z) > range) continue;
      if (n.pose !== 'handsUp') this.alert(n, at);
      heard = true;
    }
    return heard;
  }

  private alert(n: CrewMember, at: Vec3): void {
    const { ai } = this.brain(n);
    if (!n.alert) ai.fireCooldownSec = 0.7; // a moment to draw
    n.alert = true;
    this.brain(n).visitor = null;
    this.brain(n).errand = null;
    ai.lastSeenPos = { ...at };
    ai.loseSightSec = 0;
    this.store.dirty = true;
  }

  /** Sends the nearest guard who suspects nothing to see to something at `at`, which takes them `sec` once there. Their id, if anyone can go. */
  lure(at: Vec3 & { yaw: number }, sec: number, done: () => void): string | null {
    const away = (n: CrewMember) => gap(n.pos, at) + Math.abs(n.pos.y - at.y) * 4;
    const [n] = this.store.state.crew.filter((m) => m.role === 'guard' && !m.pose && !m.alert).sort((a, b) => away(a) - away(b));
    if (!n) return null;
    Object.assign(this.brain(n), { errand: { at, sec, done }, visitor: null, goal: null, route: [] });
    return n.id;
  }

  /** A guard is seeing to something */
  get onErrand(): boolean { return this.store.state.crew.some((n) => !n.pose && this.brains.get(n.id)?.errand); }

  /** Over to it, and then busy with their back to the room */
  private runErrand(n: CrewMember, b: Brain, dt: number, places: { walk: Walk }, world: CrewWorld): Vec3 | null {
    const job = b.errand!, { at } = job;
    b.ai.mode = 'investigate';
    const stand = { x: at.x + Math.sin(at.yaw) * 0.75, y: n.pos.y, z: at.z + Math.cos(at.yaw) * 0.75 };
    if (Math.abs(n.pos.y - at.y) > 1.8) stand.y = at.y - 1.5; // another floor
    if (gap(stand, n.pos) > 0.45 || stand.y !== n.pos.y) return this.toward(b, n.pos, stand, places, world);
    b.body.yaw = at.yaw + Math.PI;
    if ((job.sec -= dt) > 0) return null;
    job.done();
    b.errand = null;
    b.goal = null;
    b.pause = 1;
    b.ai.mode = 'patrol';
    this.store.dirty = true;
    return null;
  }

  /** Someone has a gun on them. They give up only if it comes from behind, before they know. */
  cover(id: string, by: string): boolean {
    const n = this.find(id), p = this.players.find((x) => x.id === by);
    if (!n || n.role !== 'guard' || !p || Math.hypot(p.pos.x - n.pos.x, p.pos.z - n.pos.z) > GEM.holdUpRange) return false;
    const b = this.brain(n);
    if (n.pose === 'handsUp') {
      b.surrender = GEM.surrenderSec;
      return false; // nothing new to tell anyone
    }
    if (n.pose || n.alert || (p.pos.x - n.pos.x) * Math.sin(n.yaw) + (p.pos.z - n.pos.z) * Math.cos(n.yaw) > 0) return false;
    n.pose = 'handsUp';
    n.speed = 0;
    b.surrender = GEM.surrenderSec;
    return true;
  }

  tie(id: string): boolean {
    const n = this.find(id);
    if (n?.pose !== 'handsUp') return false;
    n.pose = 'tied';
    return true;
  }

  hurt(id: string, damage: number, by: string): boolean {
    const n = this.find(id);
    if (!n || n.pose === 'down') return false;
    n.health = Math.max(0, n.health - damage);
    const from = this.players.find((p) => p.id === by)?.pos ?? n.pos;
    if (n.health <= 0) {
      n.pose = 'down';
      n.speed = 0;
      n.aiming = false;
      return true;
    }
    if (n.pose === 'handsUp') n.pose = undefined;
    if (!n.pose) this.alert(n, from);
    if (n.role === 'guard' && !n.pose) this.store.warn();
    return true;
  }

  private players: readonly StorePlayer[] = [];

  step(dt: number, world: CrewWorld): void {
    this.players = world.players;
    const { state: s, places } = this.store;
    if (!places) return;
    this.sendOfficers(world, places);
    if (!world.players.some((p) => this.store.nearby(p.pos)) && !s.crew.some((n) => n.role === 'officer')) return; // nobody to see them
    for (const n of [...s.crew]) {
      if (n.pose === 'tied' || n.pose === 'down') continue;
      const b = this.brain(n);
      if (n.pose === 'handsUp') {
        if ((b.surrender -= dt) > 0) continue;
        n.pose = undefined; // left alone: they turn on you
        const nearest = [...world.players].sort((p, q) => gap(p.pos, n.pos) - gap(q.pos, n.pos))[0];
        this.alert(n, nearest?.pos ?? n.pos);
        this.store.warn();
      }
      this.act(n, b, dt, world, places);
      if (b.leaving && b.route.length === 0) {
        s.crew.splice(s.crew.indexOf(n), 1);
        this.brains.delete(n.id);
        this.store.dirty = true;
      }
    }
  }

  private sendOfficers(world: CrewWorld, places: { walk: Walk }): void {
    const s = this.store.state, { officers } = this.store;
    if (!this.store.ringing || s.crew.some((n) => n.role === 'officer' && !n.pose)) return;
    if (s.alarm.rung < Math.max(officers.firstSec, this.nextWave)) return;
    if (this.wave > 0 && !this.store.jobs().length && !world.players.some((p) => p.masked && this.store.inside(p.pos))) return;
    this.wave++;
    this.nextWave = s.alarm.rung + officers.nextSec;
    // from whichever end of the street nobody is standing at
    const far = (id: string) => Math.min(...world.players.map((p) => gap(p.pos, places.walk.nodes[id])), 200);
    const from = officers.from.reduce((best, id) => (far(id) > far(best) ? id : best));
    s.crew = s.crew.filter((n) => n.role !== 'officer');
    officers.ids(this.wave).forEach((id, i) => {
      const at = places.walk.nodes[from];
      this.brains.delete(id);
      s.crew.push({ ...member(id, 'officer', { ...at, x: at.x + i * 1.2 }), alert: true });
    });
    this.store.dirty = true;
  }

  private act(n: CrewMember, b: Brain, dt: number, world: CrewWorld, places: { walk: Walk }): void {
    const { body, ai } = b, officer = n.role === 'officer';
    const targets = world.players.filter((p) => p.masked && p.onFoot && this.store.nearby(p.pos, 45))
      .map((p) => ({ id: p.id, pos: p.pos, alive: true, hostile: true, heat: p.heat }));
    const wasAiming = n.aiming, knew = n.alert;
    const seen = targets.length || ai.lastSeenPos ? stepOnFootGuard(ai, body, targets, [], 12, world.rays, dt) : null;
    const target = seen?.targetId ? world.players.find((p) => p.id === seen.targetId)! : null;
    if (target) {
      b.errand = null;
      if (!knew) {
        ai.fireCooldownSec = 0.7; // a moment to draw
        n.alert = true;
        this.store.dirty = true;
      }
      if (officer) {
        if (target.heat < 1) this.tellSeen(target.id);
      } else this.store.warn();
    } else if (n.alert && !officer && !ai.lastSeenPos) n.alert = false; // gave up looking
    // officers arrest a small-time robber by staying on them (the usual Busted timer) and shoot a wanted one
    const arrest = officer && target !== null && target.heat < 3;
    const shooting = target !== null && seen!.mode === 'shoot' && !arrest;
    n.aiming = target !== null && (shooting || arrest);
    if (n.aiming !== wasAiming) this.store.dirty = true;
    if (shooting && knew && seen!.fireAt) this.fire(n, target, seen!.damage, world);

    let to: Vec3 | null = null, run = false;
    if (shooting) b.goal = null;
    else if (target && arrest) {
      to = gap(target.pos, n.pos) > 2.2 ? this.toward(b, n.pos, target.pos, places, world) : null;
      run = true;
    } else if (target || ai.lastSeenPos) {
      to = this.toward(b, n.pos, target?.pos ?? ai.lastSeenPos!, places, world);
      run = target !== null;
    } else {
      const off = officer ? undefined : b.errand ? this.runErrand(n, b, dt, places, world) : this.seeOff(n, b, dt, places, world);
      to = off !== undefined ? off : officer ? this.police(n, b, dt, places, world) : this.patrol(n, b, dt, places, world);
    }

    const look = target ? Math.atan2(target.pos.x - n.pos.x, target.pos.z - n.pos.z) : to ? Math.atan2(to.x - n.pos.x, to.z - n.pos.z) : body.yaw;
    const turn = Math.atan2(Math.sin(look - body.yaw), Math.cos(look - body.yaw));
    body.yaw += Math.max(-7 * dt, Math.min(7 * dt, turn));
    const before = { ...body.pos };
    const pace = run || officer || n.alert || b.visitor ? 1 : b.errand ? ERRAND_GAIT : GAIT;
    stepAgentOnFoot(body, { throttle: to && Math.abs(turn) < 0.9 ? pace : 0, steer: 0, strafe: 0, lookDeltaX: 0, lookDeltaY: 0, sprint: false }, world.city, world.solids, dt);
    const moved = Math.hypot(body.pos.x - before.x, body.pos.z - before.z);
    b.stuck = to && Math.abs(turn) < 0.9 && moved < 0.3 * dt ? b.stuck + dt : 0;
    if (b.stuck > 1.5) { // wedged on something: start again from the nearest walkable spot
      b.stuck = 0;
      b.route = [];
      b.goal = null;
      const back = nearestNode(places, body.pos, world.rays);
      Object.assign(body.pos, places.walk.nodes[back]);
    }
    n.pos = { ...body.pos };
    n.yaw = body.yaw;
    n.speed = moved / dt;
  }

  private tellSeen(id: string): void {
    const { rung } = this.store.state.alarm;
    if (rung - (this.seenAt.get(id) ?? -10) < 3) return;
    this.seenAt.set(id, rung);
    this.store.grant(id, { kind: 'seen', value: 1 });
  }

  /** Close and still is easy to hit; far or sprinting is not */
  private fire(n: CrewMember, target: StorePlayer, damage: number, world: CrewWorld): void {
    const hit = world.random() < Math.max(0.2, 0.85 - gap(target.pos, n.pos) * 0.035);
    const wide = () => (hit ? 0 : (world.random() < 0.5 ? -1 : 1) * (0.5 + world.random() * 0.5));
    n.shots++;
    n.shotAt = { x: target.pos.x + wide(), y: target.pos.y + 1.2 + (hit ? 0 : world.random() * 0.6), z: target.pos.z + wide() };
    this.store.dirty = true;
    if (hit) this.store.grant(target.id, { kind: 'hit', value: damage, from: { ...n.pos } });
  }

  private patrol(n: CrewMember, b: Brain, dt: number, places: { walk: Walk }, world: CrewWorld): Vec3 | null {
    if (b.goal === null) {
      if ((b.pause -= dt) > 0) return null;
      this.send(b, n.pos, this.store.nextStop(n, world.random), places, world);
    }
    const to = this.follow(b, n.pos, places);
    if (!to) {
      b.goal = null;
      b.pause = 2 + world.random() * 4;
    }
    return to;
  }

  /** An unmasked visitor on the staff side is told off, followed, and taken out, never shot at. Undefined: nobody to see off. */
  private seeOff(n: CrewMember, b: Brain, dt: number, places: { walk: Walk }, world: CrewWorld): Vec3 | null | undefined {
    const home = this.store;
    if (!home.offLimits || !home.tellOff) return undefined;
    const strays = world.players.filter((p) => !p.masked && p.onFoot && home.offLimits!(p.pos));
    const sees = (p: StorePlayer) => canSee(b.body, { ...p.pos, y: p.pos.y + 1.2 }, 12, world.rays);
    if (!b.visitor) {
      const p = strays.find(sees);
      if (!p) return undefined;
      b.visitor = { id: p.id, sec: 0, lost: 0 };
      b.goal = null;
      home.tellOff(p.id, false);
    }
    const v = b.visitor, p = strays.find(({ id }) => id === v.id);
    v.sec += dt;
    v.lost = p && sees(p) ? 0 : v.lost + dt;
    if (!p || v.lost > SHOO_FORGET_SEC) { // gone, or behaving
      b.visitor = null;
      b.goal = null;
      return undefined;
    }
    if (gap(p.pos, n.pos) > 1.8 || Math.abs(p.pos.y - n.pos.y) > 1) return this.toward(b, n.pos, p.pos, places, world);
    if (v.sec >= SHOO_SEC) {
      home.tellOff(p.id, true);
      b.visitor = null;
      b.goal = null;
    }
    return null;
  }

  /** Officers without anyone in sight tidy up: the drill, the safe, the bags. Then they leave. */
  private police(n: CrewMember, b: Brain, dt: number, places: { walk: Walk }, world: CrewWorld): Vec3 | null {
    const jobs = this.store.jobs();
    // the second officer starts from the other end of the list, so they split up
    const job = Number(n.id.slice(-1)) % 2 ? jobs[0] : jobs[jobs.length - 1];
    if (!job) {
      if (!b.leaving) {
        // look the showroom over first, then go
        if (b.goal === null) this.send(b, n.pos, this.store.officers.sweep, places, world);
        const to = this.follow(b, n.pos, places);
        if (to) return to;
        b.leaving = true;
        n.alert = false;
        this.nextWave = this.store.state.alarm.rung + this.store.officers.nextSec;
        this.send(b, n.pos, this.store.officers.from[0], places, world);
        this.store.dirty = true;
      }
      return this.follow(b, n.pos, places);
    }
    b.leaving = false;
    n.alert = true;
    if (gap(job.pos, n.pos) > 1.7 || Math.abs(job.pos.y - n.pos.y) > 1.8) {
      b.work = 0;
      return this.toward(b, n.pos, job.pos, places, world);
    }
    b.goal = null;
    b.body.yaw = Math.atan2(job.pos.x - n.pos.x, job.pos.z - n.pos.z);
    if ((b.work += dt) < job.sec) return null;
    b.work = 0;
    this.store.finish(job.key, world.random);
    this.store.dirty = true;
    return null;
  }

  /** Straight there if the way is clear, else along the walking lines to the spot nearest it */
  private toward(b: Brain, from: Vec3, to: Vec3, places: { walk: Walk }, world: CrewWorld): Vec3 {
    if (Math.abs(from.y - to.y) < 1 && clear(from, to, world.rays)) {
      b.goal = null;
      return to;
    }
    const goal = nearestNode(places, to, world.rays);
    if (b.goal !== goal) this.send(b, from, goal, places, world);
    return this.follow(b, from, places) ?? to;
  }

  private send(b: Brain, from: Vec3, goal: string, places: { walk: Walk }, world: CrewWorld): void {
    b.goal = goal;
    b.route = path(places, nearestNode(places, from, world.rays), goal);
    // already past the first spot on the way to the second: don't walk back to it
    const second = b.route[1] && places.walk.nodes[b.route[1]];
    if (second && Math.abs(second.y - from.y) < 1 && clear(from, second, world.rays)) b.route.shift();
  }

  private follow(b: Brain, from: Vec3, places: { walk: Walk }): Vec3 | null {
    while (b.route.length) {
      const next = places.walk.nodes[b.route[0]];
      if (gap(next, from) > 0.45) return next;
      b.route.shift();
    }
    return null;
  }
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Nothing at shin or chest height between two spots, across a body's width */
function clear(a: Vec3, b: Vec3, rays: RayWorld): boolean {
  const d = gap(a, b);
  if (d < 0.1) return true;
  const dir = { x: (b.x - a.x) / d, y: 0, z: (b.z - a.z) / d };
  return [-0.4, 0.4].every((side) => [0.5, 1.4].every((up) =>
    castRay(rays, { x: a.x - dir.z * side, y: a.y + up, z: a.z + dir.x * side }, dir, d).kind === 'none'));
}

function nearestNode(places: { walk: Walk }, p: Vec3, rays: RayWorld): string {
  const ranked = Object.entries(places.walk.nodes).map(([id, at]) => ({ id, d: gap(at, p) + Math.abs(at.y - p.y) * 6, at })).sort((a, b) => a.d - b.d);
  return (ranked.slice(0, 5).find(({ at }) => Math.abs(at.y - p.y) < 1 && clear(p, at, rays)) ?? ranked[0]).id;
}

/** Fewest steps along the walking lines */
export function path(places: { walk: Walk }, from: string, to: string): string[] {
  const back: Record<string, string | null> = { [from]: null };
  const queue = [from];
  for (const at of queue) {
    if (at === to) break;
    for (const next of places.walk.next[at]) if (!(next in back)) {
      back[next] = at;
      queue.push(next);
    }
  }
  const route: string[] = [];
  for (let at: string | null | undefined = to; at; at = back[at]) route.unshift(at);
  return route;
}
