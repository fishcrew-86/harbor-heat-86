import { CCTV, CCTV_SITES } from '../data/securityCameras';
import { VAULT_IDS, VAULTS } from '../data/vaultHeist';
import type { Site } from '../data/sites';
import type { AgentState, CityConfig, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';
import { BEAT_PAUSE, onBeat, planBeat, type Beat, type Stop } from './cctvBeat';
import { WALK_PHASE_PER_M } from './agentPhysics';
import { normalizeAngle, type SolidBox } from './math';
import { createSimRng, type TownClock } from './simClock';
import { crewBody, member } from './storeCrew';

/**
 * Watched cameras in the Big Scores (#801). A mask, a running drill or a guard on the floor in view for 2.5 s and the
 * operator calls the police. Loop one camera, shoot it, or put the whole network out where its feeds come together: at
 * the operator's desk or at a relay by the back door, which changes from day to day. So does the way each camera points,
 * and the round of the guard, who walks over to any broken camera they come across (?), then calls it in (! and ☎).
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
  /** Where it points on this visit: one of `angles` */
  yaw: number;
  angles: readonly number[];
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
  /** Where the guard may start their round, and every spot worth stopping at */
  posts: Vec3[];
  stops: Stop[];
  solids: SolidBox[];
}

export interface CameraHooks {
  city: CityConfig;
  walls: readonly SolidBox[];
  /** What nobody walks through; doors, all shut when the town is built, are taken from `doors` */
  solids: readonly SolidBox[];
  doors: () => readonly SolidBox[];
  clock: () => TownClock;
  /** What each friend's packet says about cameras */
  friends: () => Iterable<{ cctv?: Record<string, number> }>;
  armed: (a: AgentState) => boolean;
  /** Something else here wants [E], such as the door below a camera. A vault waits: it gets [E] once its camera is looped. */
  busy: (a: AgentState) => boolean;
  /** Other things a camera should not see, near `at`: a drill at work, someone tied up or on the floor */
  evidence: (at: Vec3, radius: number) => readonly Vec3[];
  /** The police are told about this place */
  alarm: (at: Vec3) => void;
  /** Sparks and breaking glass, for whoever is near enough to hear */
  noise: (at: Vec3) => void;
  /** A jammer covers this spot: no phone or radio reaches the police from it */
  jammed?: (at: Vec3) => boolean;
  say: (text: string, tone: 'info' | 'gold' | 'alert' | 'success') => void;
}

interface Job { key: string; label: string; sec: number; done?: () => void }
type Role = 'operator' | 'guard';
interface Staff {
  role: Role;
  body: AgentState;
  /** Seconds into reaching the phone or radio, and how long they still have their hands up */
  panic: number;
  covered: number;
  /** Seconds they are behind on their round, for having stopped */
  late: number;
  /** The broken camera they have noticed */
  found: SecurityCamera | null;
  /** The walk over to it and back to their round: `t` s along, `there` when they stand by it; `sec` of `need` s of looking into it */
  trip: { way: Beat; t: number; there: number; sec: number; need: number } | null;
  /** They know something is wrong right now */
  sure: boolean;
}

/** What is over somebody's head: `level` is how full its ring is */
export interface StaffAlert { body: AgentState; label: '?' | '!' | '☎'; level: number }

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
  /** `<site>:<role>` */
  private readonly staff = new Map<string, Staff>();
  private readonly beats = new Map<string, Beat>();
  private hold: { key: string; sec: number; need: number } | null = null;
  private lastNow: number | null = null;
  private warned = false;

  constructor(private readonly w: CameraHooks) {
    this.networks = CCTV_SITES.flatMap((siteId, index) => {
      const nodes = w.city.sites.find((s) => s.id === siteId)?.nodes;
      const building = w.city.buildings.find((b) => b.id === siteId);
      if (!nodes?.security_office || !nodes.back_entry || !building) return [];
      const cameras = Object.entries(nodes).filter(([id]) => id.startsWith('camera_'))
        .map(([id, n]): SecurityCamera => ({ id: `${siteId}:${id}`, siteId, pos: { x: n.x, y: n.baseY, z: n.z }, yaw: n.yaw, angles: [n.yaw] }));
      const centre = { x: building.x, y: building.baseY, z: building.z };
      const radius = Math.max(building.width / 2, building.depth / 2, ...cameras.map((c) => flat(c.pos, centre))) + CCTV.range;
      const walls = w.walls.filter((s) => s.maxX > centre.x - radius && s.minX < centre.x + radius && s.maxZ > centre.z - radius && s.minZ < centre.z + radius);
      // a map may say where the relay hangs; otherwise it is on the outside wall, beside the back door
      const relay = nodes.cctv_relay ? place(nodes.cctv_relay) : place(nodes.back_entry, -0.35, 2.2);
      for (const c of cameras) c.angles = turns(c, walls, w.city.heistNodes.map((h) => ({ x: h.x, y: h.baseY + 1, z: h.z })));
      // The Casino and Lockup already have their own patrols and key holders (#836).
      const vault = VAULT_IDS.some(id => VAULTS[id].buildingId === siteId);
      const posts = vault ? [] : Object.entries(nodes).filter(([id, n]) => id.startsWith('guard_') && Math.abs(n.baseY - centre.y) < 1).map(([, n]) => ({ x: n.x, y: n.baseY, z: n.z }));
      const near = (s: SolidBox) => s.maxX > centre.x - radius && s.minX < centre.x + radius && s.maxZ > centre.z - radius && s.minZ < centre.z + radius;
      const stops = [
        ...posts.map((at) => ({ at, look: centre })),
        // a few steps out from every camera on this floor, looking up at it
        ...cameras.filter((c) => c.pos.y - centre.y < 4.4).map((c) => ({ at: { x: c.pos.x + Math.sin(c.yaw) * 3, y: centre.y, z: c.pos.z + Math.cos(c.yaw) * 3 }, look: c.pos })),
      ];
      return [{ siteId, index, name: building.name, centre, radius, cameras, desk: place(nodes.cctv_desk ?? nodes.security_office), relay, walls,
        posts, stops, solids: [...w.solids, ...w.doors()].filter(near) }];
    });
    for (const net of this.networks) this.turn(net);
  }

  /** The town day this visit to a building began on */
  private day(siteId: string): number { return this.days.get(siteId) ?? this.w.clock().day; }

  private roll(net: Network, salt: number, of: number): number {
    return createSimRng((net.index + 1) * 15_485_863 + salt * 32_452_843 + this.day(net.siteId) * 49_979_687).int(of);
  }

  /** Points every camera where it points today */
  private turn(net: Network): void {
    net.cameras.forEach((c, i) => { c.yaw = c.angles[this.roll(net, i + 1, c.angles.length)]; });
  }

  /** The guard's round today */
  beat(net: Network): Beat | null {
    if (!net.posts.length) return null;
    const post = net.posts[this.roll(net, 0, net.posts.length)], key = `${net.siteId}:${post.x}:${post.z}`;
    let beat = this.beats.get(key);
    if (!beat) this.beats.set(key, beat = planBeat(post, net.stops, net.solids, net.radius));
    return beat;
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
    this.staff.clear();
    this.hold = null;
    this.lastNow = null;
  }

  /** Where this building's feeds come together on this visit, the same for everyone in it */
  hub(siteId: string): HubNode {
    const n = this.networks.find((x) => x.siteId === siteId);
    const day = this.day(siteId);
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

  /** The operators at their desks and the guards on their rounds, for drawing and for bullets */
  get people(): AgentState[] { return [...this.staff.values()].map((s) => s.body); }

  /** The marks over their heads, the same as a witness has: ? looking into it, ! sure, ☎ calling the police */
  get alerts(): StaffAlert[] {
    const out: StaffAlert[] = [];
    for (const { role, body, panic, sure, found, trip } of this.staff.values()) {
      if ((body.pose && body.pose !== 'calling') || !body.alive) continue;
      const need = role === 'guard' ? CCTV.radioSec : CCTV.phoneSec;
      if (sure && panic < CCTV.alertSec) out.push({ body, label: '!', level: 1 });
      else if (sure) out.push({ body, label: '☎', level: (need - panic) / (need - CCTV.alertSec) });
      else if (panic > 0) out.push({ body, label: '?', level: panic / need });
      else if (found && trip) out.push({ body, label: '?', level: Math.min(1, trip.sec / trip.need) });
    }
    return out;
  }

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
        this.staff.delete(`${net.siteId}:operator`);
        this.staff.delete(`${net.siteId}:guard`);
        for (const c of net.cameras) this.levels.delete(c.id);
        continue;
      }
      if (!this.days.has(net.siteId)) {
        const theirs = friends.map((f) => f.cctv?.[`day:${net.siteId}`]).find((d) => Number.isFinite(d));
        this.days.set(net.siteId, theirs ?? this.w.clock().day);
        this.turn(net);
      }
      const rays: RayWorld = { colliders: [...net.walls, ...this.w.doors()], ramps: [], tunnels: [], vehicles: [], agents: [], ignoreAgentId: null };
      watched = this.watch(net, me, rays, dt) || watched;
      this.stepStaff(net, 'operator', me, rays, dt);
      this.stepStaff(net, 'guard', me, rays, dt);
    }
    if (watched && !this.warned) this.w.say('A camera sees your mask! Get out of its light.', 'alert');
    this.warned = watched;
    this.stepHold(me, interactHeld, dt);
  }

  /** Whether `cam` sees this point, walls and shut doors in the way or not */
  sees(cam: SecurityCamera, p: Vec3, rays?: RayWorld): boolean {
    const dx = p.x - cam.pos.x, dz = p.z - cam.pos.z, d = Math.hypot(dx, dz);
    if (d > CCTV.range || p.y > cam.pos.y + 0.5 || p.y < cam.pos.y - 5) return false;
    if (d < CCTV.blindSpot || facing(cam.yaw, cam.pos, p) < Math.cos(CCTV.halfAngle)) return false;
    const net = this.networks.find((n) => n.siteId === cam.siteId)!;
    return clear(rays ?? { colliders: [...net.walls, ...this.w.doors()], vehicles: [], agents: [], ignoreAgentId: null }, lens(cam), p);
  }

  private watch(net: Network, me: AgentState, rays: RayWorld, dt: number): boolean {
    const evidence = [...this.w.evidence(net.centre, net.radius)], guard = this.staff.get(`${net.siteId}:guard`)?.body;
    if (guard && (guard.pose === 'tied' || guard.pose === 'down')) evidence.push({ ...guard.pos, y: guard.pos.y + 0.6 });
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

  /** What was done to them, as a mark: `tied:<site>` for the operator, `gtied:<site>` for the guard */
  private poseMark(role: Role, siteId: string, pose: 'tied' | 'down'): string { return `${role === 'guard' ? 'g' : ''}${pose}:${siteId}`; }

  private stepStaff(net: Network, role: Role, me: AgentState, rays: RayWorld, dt: number): void {
    const { siteId } = net, key = `${siteId}:${role}`, beat = role === 'guard' ? this.beat(net) : null;
    if (role === 'guard' ? !beat : this.hub(siteId) !== 'security_office') {
      this.staff.delete(key);
      return;
    }
    const pose = (['down', 'tied'] as const).find((p) => this.left(this.poseMark(role, siteId, p)) > 0);
    let s = this.staff.get(key);
    if (!s) {
      // someone tied up before we came lies where their round had taken them
      const since = pose ? this.marks.get(this.poseMark(role, siteId, pose))! - CCTV.repairSec : this.now;
      const at = beat ? onBeat(beat, since) : { pos: net.desk, yaw: net.desk.yaw };
      const body = { ...crewBody(member(`cctv_${key}`, 'guard', at.pos, at.yaw)), name: role === 'guard' ? 'Security Guard' : 'Camera Operator', health: CCTV.operatorHealth, botHostileToLocal: false };
      this.staff.set(key, s = { role, body, panic: 0, covered: 0, late: 0, found: null, trip: null, sure: false });
    }
    const a = s.body;
    s.covered = Math.max(0, s.covered - dt);
    a.alive = pose !== 'down';
    a.vel = { x: 0, y: 0, z: 0 };
    if (pose) {
      a.pose = pose;
      return;
    }
    if (a.pose === 'down') a.health = CCTV.operatorHealth;
    const eyes = { ...a.pos, y: a.pos.y + 1.6 }, chest = { ...me.pos, y: me.pos.y + 1.3 };
    const ahead = (to: Vec3, cos: number) => role === 'operator' || s.panic > 0 || facing(a.yaw, a.pos, to) > cos;
    const near = me.masked && me.alive && !me.vehicleId && Math.abs(me.pos.y - a.pos.y) < 2 && flat(me.pos, a.pos) < CCTV.operatorSight && ahead(me.pos, 0.3) && clear(rays, eyes, chest);
    if (me.masked && me.aiming && me.alive && this.w.armed(me) && Math.abs(me.pos.y - a.pos.y) < 2 && flat(me.pos, a.pos) < CCTV.coverRange && facing(me.yaw, me.pos, a.pos) > 0.94 && clear(rays, eyes, chest)) s.covered = CCTV.coverSec;
    const up = s.covered > 0;
    if (role === 'guard') {
      const fresh = (c: SecurityCamera) => this.status(c) === 'broken' && this.left(`told:${c.id}`) <= 0;
      if (s.found && !fresh(s.found)) s.found = null;
      const spotted = s.found || s.trip ? null : net.cameras.find((c) => fresh(c) && flat(c.pos, a.pos) < CCTV.guardSight && facing(a.yaw, a.pos, c.pos) > 0.5 && clear(rays, eyes, lens(c)));
      if (spotted) Object.assign(s, { found: spotted, trip: this.lookInto(net, a.pos, spotted) });
    }
    const wasFacing = a.yaw;
    const { trip } = s;
    if (trip && s.found && !near && !up) trip.sec += dt;
    const alarmed = near || (s.found !== null && !!trip && trip.sec >= trip.need), before = s.panic;
    s.sure = alarmed && !up;
    a.pose = up ? 'handsUp' : s.sure && before >= CCTV.alertSec ? 'calling' : undefined;
    s.panic = up ? 0 : alarmed ? before + dt : Math.max(0, before - dt);
    if (near || up) {
      a.yaw = Math.atan2(me.pos.x - a.pos.x, me.pos.z - a.pos.z);
      s.late += dt;
    } else if (trip) {
      s.late += dt;
      trip.t = s.found ? Math.min(Math.max(trip.t, trip.there), trip.t + dt) : trip.t + dt;
      if (trip.t < trip.way.sec) {
        const at = onBeat(trip.way, trip.t);
        Object.assign(a, { pos: at.pos, yaw: at.yaw, vel: { x: Math.sin(at.yaw) * at.speed, y: 0, z: Math.cos(at.yaw) * at.speed } });
      } else s.trip = null;
    } else if (beat) {
      s.late = Math.max(0, s.late - dt * 0.2); // a little brisker until they are back on time
      const at = onBeat(beat, this.now - s.late);
      Object.assign(a, { pos: at.pos, yaw: at.yaw, vel: { x: Math.sin(at.yaw) * at.speed, y: 0, z: Math.cos(at.yaw) * at.speed } });
    } else a.yaw = net.desk.yaw;
    const turned = normalizeAngle(a.yaw - wasFacing), most = CCTV.turnRate * dt;
    if (Math.abs(turned) > most) a.yaw = wasFacing + Math.sign(turned) * most;
    a.walkPhase += Math.hypot(a.vel.x, a.vel.z) * dt * WALK_PHASE_PER_M;
    if (alarmed && !up && !before && !this.calledIn(siteId)) {
      this.w.say(role === 'operator' ? 'The camera operator is reaching for the phone! Aim at them to stop it.'
        : `A guard has seen ${near ? 'your mask' : 'the broken camera'} and is reaching for the radio! Aim at them to stop it.`, 'alert');
    }
    const need = role === 'guard' ? CCTV.radioSec : CCTV.phoneSec;
    if (s.panic < need) return;
    if (this.w.jammed?.(a.pos)) { // a dead line: they keep trying
      s.panic = need;
      return;
    }
    s.panic = 0;
    s.sure = false;
    a.pose = undefined;
    if (s.found) this.set(`told:${s.found.id}`, this.left(`off:${s.found.id}`));
    if (!this.calledIn(siteId)) this.call(net, role === 'operator' ? `The camera operator called the police to the ${net.name}!` : `A guard called the police to the ${net.name}${s.found && !near ? ' about a broken camera' : ''}!`);
    s.found = null;
  }

  /** Over to a broken camera, to stand looking up at it, and back. From where they are if there is no way to it. */
  private lookInto(net: Network, from: Vec3, cam: SecurityCamera): NonNullable<Staff['trip']> {
    const stop = net.stops.find((s) => s.look === cam.pos) ?? { at: from, look: cam.pos };
    const way = planBeat({ ...from }, [stop], net.solids, net.radius), k = way.steps.findIndex((s, i) => i > 0 && s.look);
    const there = k > 0 ? way.times[k] : 0, t = k > 0 ? BEAT_PAUSE - CCTV.noticeSec : 0;
    return { way, t, there, sec: 0, need: there - t + CCTV.checkSec + (k > 0 ? 0 : CCTV.noticeSec) };
  }

  /** A bullet found an operator or a guard. Null when it is nobody of ours, else whether it dropped them. */
  hurt(target: AgentState, damage: number): boolean | null {
    const found = [...this.staff].find(([, s]) => s.body.id === target.id);
    if (!found) return null;
    const { role, body: a } = found[1], siteId = found[0].split(':')[0];
    if (!a.alive) return false;
    a.health = Math.max(0, a.health - damage);
    if (a.health > 0) return false;
    a.alive = false;
    a.pose = 'down';
    this.set(this.poseMark(role, siteId, 'down'), CCTV.repairSec);
    this.w.say(role === 'guard' ? 'The guard is down. A camera that sees them will be called in.' : 'The camera operator is down. Nobody is watching the cameras.', 'success');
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
    const { siteId } = net, hub = this.hub(siteId);
    const by = (at: Vec3, reach: number) => flat(me.pos, at) < reach && Math.abs(me.pos.y - at.y) < 1.5 && facing(me.yaw, me.pos, at) > 0.5;
    for (const role of ['operator', 'guard'] as const) {
      const a = this.staff.get(`${siteId}:${role}`)?.body;
      if (a?.pose !== 'handsUp' || !by(a.pos, 1.9)) continue;
      return { key: `tie:${siteId}:${role}`, label: `Hold to tie up the ${role}`, sec: CCTV.tieSec, done: () => {
        this.set(this.poseMark(role, siteId, 'tied'), CCTV.repairSec);
        this.w.say(role === 'guard' ? 'Guard tied up. A camera that sees them will be called in.' : 'Operator tied up. Nobody is watching the cameras.', 'success');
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
    const cam = net.cameras.filter((c) => this.status(c) === 'live' && flat(me.pos, c.pos) < CCTV.blindSpot && c.pos.y - me.pos.y > 1 && c.pos.y - me.pos.y < 4.5)
      .sort((p, q) => flat(me.pos, p.pos) - flat(me.pos, q.pos))[0];
    if (!cam || this.w.busy(me) || !this.reaches(net, me, cam)) return null;
    if (!me.masked) return { key: 'mask', label: 'Mask up to loop this camera', sec: 0 };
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

  /** The job [E] is held on, for the ring */
  get holding(): { sec: number; need: number; label: string } | null {
    const kind = this.hold?.key.split(':')[0];
    return this.hold && { sec: this.hold.sec, need: this.hold.need, label: kind === 'tie' ? 'Tying up' : kind === 'cut' ? 'Cutting the feeds' : 'Looping the camera' };
  }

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

/** The ways a camera can be turned and still watch its room, and any safe or vault it was hung for */
function turns(cam: SecurityCamera, walls: SolidBox[], loot: readonly Vec3[]): number[] {
  const world: RayWorld = { colliders: walls, ramps: [], tunnels: [], vehicles: [], agents: [], ignoreAgentId: null };
  const view = (yaw: number) => {
    const from = lens({ ...cam, yaw });
    let open = 0;
    for (let i = -4; i <= 4; i++) {
      const a = yaw + CCTV.halfAngle * i / 4, hit = castRay(world, { ...from, y: from.y - 1.6 }, { x: Math.sin(a), y: 0, z: Math.cos(a) }, CCTV.range);
      open += (hit.kind === 'none' ? CCTV.range : hit.t) ** 2;
    }
    const kept = loot.filter((p) => flat(p, cam.pos) < CCTV.range && Math.abs(p.y - cam.pos.y) < 4 && facing(yaw, cam.pos, p) > Math.cos(CCTV.halfAngle) && clear(world, from, p));
    return { open, kept };
  };
  const hung = view(cam.yaw);
  return CCTV.turns.map((t) => cam.yaw + t).filter((yaw) => {
    const v = view(yaw);
    return v.open >= hung.open * 0.65 && hung.kept.every((p) => v.kept.includes(p));
  });
}

function clear(world: RayWorld, from: Vec3, to: Vec3): boolean {
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  return d < 0.3 || castRay(world, from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d).kind === 'none';
}

function toSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, len = x * x + y * y + z * z;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y + (p.z - a.z) * z) / len)) : 0;
  return Math.hypot(p.x - a.x - x * t, p.y - a.y - y * t, p.z - a.z - z * t);
}
