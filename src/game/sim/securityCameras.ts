import { CCTV, CCTV_SITES } from '../data/securityCameras';
import type { Site } from '../data/sites';
import type { AgentState, CityConfig, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';
import type { SolidBox } from './math';
import { createSimRng, type TownClock } from './simClock';
import { crewBody, member } from './storeCrew';

/**
 * Watched cameras in the Big Scores (#801). A mask, a running drill or a guard on the floor in view for 2.5 s and the
 * operator calls the police. Loop one camera, shoot it, or put the whole network out where its feeds come together: at
 * the operator's desk or at a relay by the back door, which changes from day to day.
 *
 * Each game watches its own player (ADR-013). What anyone did to a camera is a mark: a name and the town time until which
 * it holds. Marks travel in the state every player sends, and the latest time wins, so it doesn't matter who heard first.
 * A robbery can ask `blind` and `calledIn` about its building, or add to `CameraHooks.evidence`.
 */
export type CameraStatus = 'live' | 'looped' | 'broken' | 'dead';
type SiteNode = Site['nodes'][string];
export type HubNode = 'security_office' | 'back_entry';

export interface SecurityCamera {
  /** `<site>:<node>` */
  id: string;
  siteId: string;
  pos: Vec3;
  yaw: number;
}

interface Network {
  siteId: string;
  index: number;
  name: string;
  centre: Vec3;
  radius: number;
  cameras: SecurityCamera[];
  desk: Vec3 & { yaw: number };
  relay: Vec3 & { yaw: number };
  walls: SolidBox[];
}

export interface CameraHooks {
  city: CityConfig;
  walls: readonly SolidBox[];
  doors: () => readonly SolidBox[];
  clock: () => TownClock;
  /** What each friend's packet says about cameras */
  friends: () => Iterable<{ cctv?: Record<string, number> }>;
  armed: (a: AgentState) => boolean;
  /** Something else here wants [E], such as the door below a camera */
  busy: (a: AgentState) => boolean;
  /** Other things a camera should not see, near `at`: a drill at work, someone tied up or on the floor */
  evidence: (at: Vec3, radius: number) => readonly Vec3[];
  /** The police are told about this place */
  alarm: (at: Vec3) => void;
  /** Sparks and breaking glass, for whoever is near enough to hear */
  noise: (at: Vec3) => void;
  say: (text: string, tone: 'info' | 'gold' | 'alert' | 'success') => void;
}

interface Job { key: string; label: string; sec: number; done?: () => void }

const NEAR = 60;
/** The day a visit began on holds until you are this far away, so midnight never moves the relay under your hands */
const LEFT = 90;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const facing = (yaw: number, from: Vec3, to: Vec3) => {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
  return d < 0.35 ? 1 : (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d;
};
const place = (n: SiteNode, forward = 0, right = 0): Vec3 & { yaw: number } => ({
  x: n.x + Math.sin(n.yaw) * forward + Math.cos(n.yaw) * right, y: n.baseY, z: n.z + Math.cos(n.yaw) * forward - Math.sin(n.yaw) * right, yaw: n.yaw,
});

export class SecurityCameras {
  readonly networks: readonly Network[];
  private readonly marks = new Map<string, number>();
  private readonly days = new Map<string, number>();
  private readonly levels = new Map<string, number>();
  private readonly read = new WeakSet<object>();
  private readonly operators = new Map<string, AgentState>();
  /** Seconds each operator has had to reach the phone, and still has their hands up */
  private readonly panic = new Map<string, number>();
  private readonly covered = new Map<string, number>();
  private hold: { key: string; sec: number; need: number } | null = null;
  private lastNow: number | null = null;
  private warned = false;

  constructor(private readonly w: CameraHooks) {
    this.networks = CCTV_SITES.flatMap((siteId, index) => {
      const nodes = w.city.sites.find((s) => s.id === siteId)?.nodes;
      const building = w.city.buildings.find((b) => b.id === siteId);
      if (!nodes?.security_office || !nodes.back_entry || !building) return [];
      const cameras = Object.entries(nodes).filter(([id]) => id.startsWith('camera_'))
        .map(([id, n]): SecurityCamera => ({ id: `${siteId}:${id}`, siteId, pos: { x: n.x, y: n.baseY, z: n.z }, yaw: n.yaw }));
      const centre = { x: building.x, y: building.baseY, z: building.z };
      const radius = Math.max(building.width / 2, building.depth / 2, ...cameras.map((c) => flat(c.pos, centre))) + CCTV.range;
      const walls = w.walls.filter((s) => s.maxX > centre.x - radius && s.minX < centre.x + radius && s.maxZ > centre.z - radius && s.minZ < centre.z + radius);
      // a map may say where the relay hangs; otherwise it is on the outside wall, beside the back door
      const relay = nodes.cctv_relay ? place(nodes.cctv_relay) : place(nodes.back_entry, -0.35, 2.2);
      return [{ siteId, index, name: building.name, centre, radius, cameras, desk: place(nodes.cctv_desk ?? nodes.security_office), relay, walls }];
    });
  }

  private get now(): number {
    const c = this.w.clock();
    return c.day * c.dayLengthSec + c.timeSec;
  }

  private left(mark: string): number { return Math.max(0, (this.marks.get(mark) ?? 0) - this.now); }

  reset(): void {
    this.marks.clear();
    this.days.clear();
    this.levels.clear();
    this.operators.clear();
    this.panic.clear();
    this.covered.clear();
    this.hold = null;
    this.lastNow = null;
  }

  /** Where this building's feeds come together on this visit, the same for everyone in it */
  hub(siteId: string): HubNode {
    const n = this.networks.find((x) => x.siteId === siteId);
    const day = this.days.get(siteId) ?? this.w.clock().day;
    return createSimRng(((n?.index ?? 0) + 1) * 7919 + day * 104_729).int(2) === 0 ? 'security_office' : 'back_entry';
  }

  /** Nobody is watching this building's cameras */
  blind(siteId: string): boolean {
    return this.left(`cut:${siteId}`) > 0 || this.left(`tied:${siteId}`) > 0 || this.left(`down:${siteId}`) > 0;
  }

  /** The cameras here called the police a moment ago */
  calledIn(siteId: string): boolean { return this.left(`call:${siteId}`) > 0; }

  status(cam: SecurityCamera): CameraStatus {
    if (this.left(`off:${cam.id}`) > 0) return 'broken';
    if (this.blind(cam.siteId)) return 'dead';
    return this.left(`loop:${cam.id}`) > 0 ? 'looped' : 'live';
  }

  /** 0..1: how close this camera is to giving you away */
  level(cam: SecurityCamera): number { return this.levels.get(cam.id) ?? 0; }

  loopLeft(cam: SecurityCamera): number { return this.left(`loop:${cam.id}`); }

  /** The operators at their desks, for drawing and for bullets */
  get people(): AgentState[] { return [...this.operators.values()]; }

  /** What this player's packets tell their friends */
  news(): { cctv?: Record<string, number> } {
    const now = this.now, out: Record<string, number> = {};
    for (const [k, until] of this.marks) if (until > now) out[k] = Math.round(until * 10) / 10;
    for (const [site, day] of this.days) out[`day:${site}`] = day;
    return Object.keys(out).length ? { cctv: out } : {};
  }

  /** For a reload in the middle of play (#565): seconds left, not times, since the town may have moved on */
  saved(): [string, number][] { return [...this.marks.keys()].map((k): [string, number] => [k, this.left(k)]).filter(([, sec]) => sec > 0); }

  restore(saved: readonly [string, number][] | undefined, away: number): void {
    this.marks.clear();
    for (const [k, sec] of saved ?? []) if (sec > away && sec <= CCTV.repairSec) this.marks.set(k, this.now + sec - away);
  }

  /** Something was done to a camera, here or in a friend's game. Everyone hears the sparks and the call once. */
  private mark(key: string, until: number): void {
    const now = this.now, had = this.marks.get(key) ?? 0;
    if (!(until > now) || until > now + CCTV.repairSec + 10 || until <= had) return;
    this.marks.set(key, until);
    if (had > now) return;
    const [kind, siteId, node] = key.split(':');
    const net = this.networks.find((n) => n.siteId === siteId);
    if (kind === 'off') {
      const cam = net?.cameras.find((c) => c.id === `${siteId}:${node}`);
      if (cam) this.w.noise({ ...cam.pos });
    } else if (kind === 'call' && net) this.w.alarm({ ...net.centre });
  }

  private set(key: string, sec: number): void { this.mark(key, this.now + sec); }

  step(me: AgentState, interactHeld: boolean, dt: number): void {
    const now = this.now;
    // joining a town moves the clock: what was done here keeps the time it had left
    if (this.lastNow !== null && Math.abs(now - this.lastNow) > 10) for (const [k, until] of this.marks) this.marks.set(k, until + now - this.lastNow);
    this.lastNow = now;
    for (const [k, until] of this.marks) if (until <= now) this.marks.delete(k);
    const friends = [...this.w.friends()];
    for (const f of friends) {
      if (!f.cctv || this.read.has(f)) continue;
      this.read.add(f);
      for (const [k, v] of Object.entries(f.cctv)) if (!k.startsWith('day:') && Number.isFinite(v)) this.mark(k, v);
    }
    let watched = false;
    for (const net of this.networks) {
      const away = flat(me.pos, net.centre) - net.radius;
      if (away > LEFT) this.days.delete(net.siteId);
      if (away > NEAR) {
        this.operators.delete(net.siteId);
        this.panic.delete(net.siteId);
        for (const c of net.cameras) this.levels.delete(c.id);
        continue;
      }
      if (!this.days.has(net.siteId)) {
        const theirs = friends.map((f) => f.cctv?.[`day:${net.siteId}`]).find((d) => Number.isFinite(d));
        this.days.set(net.siteId, theirs ?? this.w.clock().day);
      }
      const rays: RayWorld = { colliders: [...net.walls, ...this.w.doors()], ramps: [], tunnels: [], vehicles: [], agents: [], ignoreAgentId: null };
      watched = this.watch(net, me, rays, dt) || watched;
      this.stepOperator(net, me, rays, dt);
    }
    if (watched && !this.warned) this.w.say('A camera has you in view! Get out of its light.', 'alert');
    this.warned = watched;
    this.stepHold(me, interactHeld, dt);
  }

  /** Whether `cam` sees this point, walls and shut doors in the way or not */
  sees(cam: SecurityCamera, p: Vec3, rays?: RayWorld): boolean {
    const dx = p.x - cam.pos.x, dz = p.z - cam.pos.z, d = Math.hypot(dx, dz);
    if (d > CCTV.range || p.y > cam.pos.y + 0.5 || p.y < cam.pos.y - 5) return false;
    if (d > 0.8 && facing(cam.yaw, cam.pos, p) < Math.cos(CCTV.halfAngle)) return false;
    const net = this.networks.find((n) => n.siteId === cam.siteId)!;
    return clear(rays ?? { colliders: [...net.walls, ...this.w.doors()], vehicles: [], agents: [], ignoreAgentId: null }, lens(cam), p);
  }

  private watch(net: Network, me: AgentState, rays: RayWorld, dt: number): boolean {
    const evidence = this.w.evidence(net.centre, net.radius);
    const masked = me.masked && me.alive && !me.vehicleId;
    let watched = false;
    for (const cam of net.cameras) {
      const was = this.level(cam);
      const live = this.status(cam) === 'live';
      const mask = live && masked && this.sees(cam, { ...me.pos, y: me.pos.y + 1.4 }, rays);
      const seen = mask || (live && evidence.some((p) => this.sees(cam, p, rays)));
      const level = seen ? Math.min(1, was + dt / CCTV.fillSec) : live ? Math.max(0, was - dt / CCTV.drainSec) : 0;
      if (level) this.levels.set(cam.id, level);
      else this.levels.delete(cam.id);
      watched ||= mask && level < 1;
      if (level >= 1 && seen && !this.calledIn(net.siteId)) this.call(net, `Camera operator: ${mask ? 'someone in a mask' : 'something is wrong'} at the ${net.name}. The police are on their way!`);
    }
    return watched;
  }

  private call(net: Network, text: string): void {
    this.set(`call:${net.siteId}`, CCTV.callAgainSec);
    this.w.say(text, 'alert');
  }

  private stepOperator(net: Network, me: AgentState, rays: RayWorld, dt: number): void {
    const { siteId, desk } = net, pose = this.left(`down:${siteId}`) > 0 ? 'down' : this.left(`tied:${siteId}`) > 0 ? 'tied' : undefined;
    let a = this.operators.get(siteId);
    if (this.hub(siteId) !== 'security_office') {
      this.operators.delete(siteId);
      return;
    }
    if (!a) {
      a = { ...crewBody(member(`cctv_${siteId}`, 'guard', desk, desk.yaw)), name: 'Camera Operator', health: CCTV.operatorHealth, botHostileToLocal: false };
      this.operators.set(siteId, a);
    }
    const covered = Math.max(0, (this.covered.get(siteId) ?? 0) - dt);
    this.covered.set(siteId, covered);
    a.alive = pose !== 'down';
    if (pose) {
      a.pose = pose;
      return;
    }
    if (a.pose === 'down') a.health = CCTV.operatorHealth;
    const eyes = { ...a.pos, y: a.pos.y + 1.6 }, chest = { ...me.pos, y: me.pos.y + 1.3 };
    const near = me.masked && me.alive && !me.vehicleId && Math.abs(me.pos.y - a.pos.y) < 2 && flat(me.pos, a.pos) < CCTV.operatorSight && clear(rays, eyes, chest);
    if (near && me.aiming && this.w.armed(me) && flat(me.pos, a.pos) < CCTV.coverRange && facing(me.yaw, me.pos, a.pos) > 0.94) this.covered.set(siteId, CCTV.coverSec);
    const up = this.covered.get(siteId)! > 0;
    a.pose = up ? 'handsUp' : undefined;
    const before = this.panic.get(siteId) ?? 0;
    const panic = up ? 0 : near ? before + dt : Math.max(0, before - dt);
    this.panic.set(siteId, panic);
    a.yaw = near || up ? Math.atan2(me.pos.x - a.pos.x, me.pos.z - a.pos.z) : desk.yaw;
    if (near && !up && !before) this.w.say('The camera operator is reaching for the phone! Aim at them to stop it.', 'alert');
    if (panic >= CCTV.phoneSec && !this.calledIn(siteId)) {
      this.panic.set(siteId, 0);
      this.call(net, `The camera operator called the police to the ${net.name}!`);
    }
  }

  /** A bullet found an operator. Null when it is nobody of ours, else whether it dropped them. */
  hurt(target: AgentState, damage: number): boolean | null {
    const found = [...this.operators].find(([, a]) => a.id === target.id);
    if (!found) return null;
    const [siteId, a] = found;
    if (!a.alive) return false;
    a.health = Math.max(0, a.health - damage);
    if (a.health > 0) return false;
    a.alive = false;
    a.pose = 'down';
    this.set(`down:${siteId}`, CCTV.repairSec);
    this.w.say('The camera operator is down. Nobody is watching the cameras.', 'success');
    return true;
  }

  /** A gun went off: cameras its bullets passed through or hit are broken */
  fired(muzzle: Vec3, hits: readonly Vec3[]): void {
    for (const net of this.networks) {
      if (flat(muzzle, net.centre) > net.radius + NEAR) continue;
      for (const cam of net.cameras) {
        if (this.status(cam) === 'broken' || !hits.some((h) => toSegment(cam.pos, muzzle, h) < CCTV.hitRadius)) continue;
        this.levels.delete(cam.id);
        this.set(`off:${cam.id}`, CCTV.repairSec);
        this.w.say('Camera broken. Someone may come to see what the noise was.', 'gold');
      }
    }
  }

  private job(me: AgentState): Job | null {
    if (!me.alive || me.vehicleId) return null;
    const net = this.networks.find((n) => flat(me.pos, n.centre) < n.radius);
    if (!net) return null;
    const { siteId } = net, a = this.operators.get(siteId), hub = this.hub(siteId);
    const by = (at: Vec3, reach: number) => flat(me.pos, at) < reach && Math.abs(me.pos.y - at.y) < 1.5 && facing(me.yaw, me.pos, at) > 0.5;
    if (a?.pose === 'handsUp' && by(a.pos, 1.9)) {
      return { key: `tie:${siteId}`, label: 'Hold to tie up the operator', sec: CCTV.tieSec, done: () => {
        this.set(`tied:${siteId}`, CCTV.repairSec);
        this.w.say('Operator tied up. Nobody is watching the cameras.', 'success');
      } };
    }
    if (hub === 'back_entry' && !this.blind(siteId)) {
      if (by(net.relay, CCTV.relayReach)) {
        return { key: `cut:${siteId}`, label: 'Hold to cut the camera feeds', sec: CCTV.cutHoldSec, done: () => {
          this.set(`cut:${siteId}`, CCTV.repairSec);
          this.w.say('Camera feeds cut. Every screen in the building is dark.', 'success');
        } };
      }
      if (by(net.desk, 1.8)) return { key: 'empty', label: 'Nobody at the desk: today the feeds run through the relay by the back door', sec: 0 };
    }
    const cam = net.cameras.filter((c) => this.status(c) === 'live' && flat(me.pos, c.pos) < CCTV.loopReach && c.pos.y - me.pos.y > 1 && c.pos.y - me.pos.y < 4.5
      && facing(me.yaw, me.pos, c.pos) > 0.3)
      .sort((p, q) => flat(me.pos, p.pos) - flat(me.pos, q.pos))[0];
    if (!cam || this.w.busy(me) || !this.reaches(net, me, cam)) return null;
    if (me.masked) return { key: 'mask', label: 'Take off your mask to loop this camera', sec: 0 };
    return { key: `loop:${cam.id}`, label: `Hold to loop this camera for ${CCTV.loopSec} s`, sec: CCTV.loopHoldSec, done: () => {
      this.set(`loop:${cam.id}`, CCTV.loopSec);
      this.w.say(`Camera looped: ${CCTV.loopSec} s of an empty room.`, 'success');
    } };
  }

  /** Not through a wall: an outside camera can't be looped from the room behind it */
  private reaches(net: Network, me: AgentState, cam: SecurityCamera): boolean {
    return clear({ colliders: [...net.walls, ...this.w.doors()], vehicles: [], agents: [], ignoreAgentId: null }, lens(cam), { ...me.pos, y: me.pos.y + 1.5 });
  }

  /** [E]: true when there was something here to do */
  press(me: AgentState): boolean {
    const job = this.job(me);
    if (!job?.done) return false;
    this.hold = { key: job.key, sec: 0, need: job.sec };
    return true;
  }

  prompt(me: AgentState): string | null {
    const job = this.job(me);
    if (!job) return null;
    if (this.hold) return `${job.label.replace(/^Hold to (\w)/, (_, c: string) => c.toUpperCase())}… keep holding [E]`;
    return job.done ? `[E] ${job.label}` : job.label;
  }

  /** 0..1 while [E] is held on a job */
  get progress(): number | null { return this.hold && Math.min(1, this.hold.sec / this.hold.need); }

  private stepHold(me: AgentState, held: boolean, dt: number): void {
    if (!this.hold) return;
    const job = this.job(me);
    if (!held || !job?.done || job.key !== this.hold.key) this.hold = null;
    else if ((this.hold.sec += dt) >= this.hold.need) {
      this.hold = null;
      job.done();
    }
  }
}

/** Sight starts at the lens, clear of the wall the camera hangs on */
const lens = (cam: SecurityCamera): Vec3 => ({ x: cam.pos.x + Math.sin(cam.yaw) * 0.45, y: cam.pos.y, z: cam.pos.z + Math.cos(cam.yaw) * 0.45 });

function clear(world: RayWorld, from: Vec3, to: Vec3): boolean {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  return d < 0.3 || castRay(world, from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d).kind === 'none';
}

function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, len = x * x + y * y + z * z;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / len)) : 0;
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t, p.z - a.z - z * t);
}
