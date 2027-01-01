import { JAMMER_RADIUS, jammerRates, partCode, partOf, PARTS, type BenchTool } from '../data/benchParts';
import { GEM } from '../data/jewelryHeist';
import type { AgentState, CareerEconomyState, CityConfig, ItemEntity, ShotEvent, Vec3 } from '../data/types';
import { bench, losePart } from '../modes/bench';
import { saveCareerToStorage } from '../modes/economy';
import type { EventTone } from '../modes/sandbox';
import type { RoomSyncAdapter } from '../net/roomSync';
import type { RayWorld } from './ballistics';
import type { DoorState } from './doors';
import type { SolidBox } from './math';
import { friendCritical } from './critical';
import { CALL_GAP, holdsLeft, inJam, jamBusy, jamOn, type JamSpot } from './jammer';
import { drillGauge, DrillPush, type RunningDrill } from './drillPush';
import { crewBody, type CrewHome, type StoreCrew } from './storeCrew';
import type { StoreGrant, StorePlayer } from './storeHeist';
import type { AlarmWires, Site, WirePanel } from './wirePanel';

/** What the robbery needs from the simulation around it */
export interface RobberyWorld {
  city: CityConfig;
  net: () => RoomSyncAdapter;
  agents: () => AgentState[];
  items: () => ItemEntity[];
  career: () => CareerEconomyState;
  doors: readonly DoorState[];
  /** Walls for sight and bullets, walls for walking, and today's shut doors */
  shotBoxes: readonly SolidBox[];
  walls: readonly SolidBox[];
  doorBoxes: () => readonly SolidBox[];
  random: () => number;
  say: (text: string, tone: EventTone) => void;
  armed: (a: AgentState) => boolean;
  bell: (at: Vec3) => void;
  seen: () => void;
  /** A bullet has put you on the floor */
  shotDown: (a: AgentState, from: Vec3) => void;
  /** Officers have you */
  arrested: (a: AgentState) => void;
  shot: (e: Omit<ShotEvent, 'seq'>) => void;
  /** Your one drill is already on a door or a safe somewhere */
  drillInUse?: () => boolean;
  /** The player's hand in an alarm box */
  panel: WirePanel;
  /** The town's hour and day */
  clock?: () => { hour: number; day: number };
}

/** Hurt players recover on their own after a while out of the fire */
const RECOVER_AFTER_SEC = 6, RECOVER_PER_SEC = 12;
const STRIDE_PER_M = 2.2;

/** What everyone can ask of any robbery's crew */
export type CrewAct = { do: 'snip'; i: number } | { do: 'cover' | 'tie'; npc: string } | { do: 'hurt'; npc: string; value: number };

/** A robbery the host runs: its state is plain, and sent whole */
export interface HostedHeist<S, A> extends CrewHome {
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  readonly state: S & CrewHome['state'] & { drill: RunningDrill | null; epoch: number; closed: number; visit: number; seed: number; alarm: AlarmWires };
  readonly crew: StoreCrew;
  act(from: string, act: A): boolean;
  takeUpdate(crewMoving: boolean): S | null;
}

/** What [E] does here, for the prompt and the hold ring */
export interface HeistJob<A> {
  key: string;
  label: string;
  sec: number;
  act?: A;
  /** A drill at work here, to lean on for as long as [E] is held */
  push?: true;
  /** It opens this alarm box, to work on its wires by hand */
  wires?: { at: Vec3 & { yaw: number }; site: Site; byHand: boolean };
}

/**
 * What every robbery with its own crew has in common for the local player: holding [E] on a job, keeping guards covered,
 * being shot, and showing the crew as ordinary agents. The Gem Exchange (storeRobbery.ts) and the casino and the precinct
 * (vaultRobbery.ts) add what is in the building.
 */
export abstract class RobberyBase<S, A extends { do: string }, H extends HostedHeist<S, A>> implements JamSpot {
  protected hold: { key: string; sec: number; need: number; label: string } | null = null;
  protected sinceHurt = Infinity;
  private readonly shots = new Map<string, number>();
  private sendSec = 0;
  private readonly shotBoxes: SolidBox[];
  private readonly walls: SolidBox[];
  private readonly ramps: CityConfig['ramps'];

  constructor(protected readonly w: RobberyWorld, readonly store: H) {
    const b = store.bounds;
    const close = (s: SolidBox) => Boolean(b && s.maxX > b.minX - 35 && s.minX < b.maxX + 35 && s.maxZ > b.minZ - 35 && s.minZ < b.maxZ + 35);
    this.shotBoxes = w.shotBoxes.filter(close);
    this.walls = w.walls.filter(close);
    this.ramps = w.city.ramps.filter((r) => b && Math.hypot(r.x - (b.minX + b.maxX) / 2, r.z - (b.minZ + b.maxZ) / 2) < 60);
  }

  get state() { return this.store.state; }

  abstract job(me: AgentState): HeistJob<A> | null;
  /** Tells the other players' host */
  protected abstract sendAct(act: A): void;
  protected abstract sendState(state: S): void;

  protected ask(act: A | CrewAct): void {
    const net = this.w.net();
    if (net.isHost) this.store.act(net.peerId, act as A);
    else this.sendAct(act as A);
  }

  /** What is fitted in your own tool, as the host is told it */
  protected partIn(tool: BenchTool): number { return partCode(this.w.career().bench?.fitted[tool]); }

  /** Your jammer stood here a moment ago */
  protected jammerWas = false;
  /** Yours is standing here */
  get jammerOut(): boolean { return this.state.alarm.jam?.by === this.w.net().peerId; }
  /** The jammer standing here keeps this spot's calls from getting through */
  jams(at: Vec3): boolean { const { alarm } = this.state; return jamOn(alarm) && inJam(alarm.jam!, at); }

  private blockedAt = -Infinity;
  /** Somebody here tries to call the police: whether the jammer stops it, which everyone at the robbery then hears */
  blockCall(at: Vec3): boolean {
    if (!this.jams(at)) return false;
    const { jam, jams = 0 } = this.state.alarm, now = jams * 1000 - jam!.on;
    if (now - this.blockedAt >= CALL_GAP) {
      this.blockedAt = now;
      this.ask({ do: 'jam', i: 2 } as unknown as A);
    }
    return true;
  }

  jamHere(me: AgentState): ReturnType<JamSpot['jamHere']> {
    const b = this.store.bounds, { alarm, closed } = this.state, { jam } = alarm;
    if (!b || !me.alive || me.vehicleId || (!me.utilityBelt.jammer && !this.jammerOut)) return null;
    const away = Math.hypot(me.pos.x - (b.minX + b.maxX) / 2, me.pos.z - (b.minZ + b.maxZ) / 2);
    if (this.jammerOut ? !inJam(jam!, me.pos) : !this.store.nearby(me.pos, JAMMER_RADIUS)) return null;
    const label = this.jammerOut ? 'Switch the jammer on again' : 'Set down the Alarm Jammer';
    const blocked = closed > 0 ? 'It is closed: there is no alarm to jam.' : this.store.ringing ? 'Too late: the alarm has gone out.'
      : jamBusy(alarm) ? 'A jammer is already working here.' : jam && !this.jammerOut ? 'A friend has a jammer standing here.'
        : holdsLeft(alarm, jam ? jam.part : partOf(this.partIn('jammer'), 'jammer')) ? undefined : 'They are on another frequency now: no more jamming this job.';
    return { away, label, blocked };
  }

  useJammer(me: AgentState): void { this.ask({ do: 'jam', pos: { ...me.pos }, value: this.partIn('jammer') } as unknown as A); }

  /** It leaves your belt once the host has it standing, and its part with it: the one standing there remembers that */
  protected stepJammer(me: AgentState): void {
    const out = this.jammerOut;
    if (out && !this.jammerWas && me.utilityBelt.jammer) {
      me.utilityBelt.jammer = false;
      losePart(this.w.career(), 'jammer');
      saveCareerToStorage(this.w.career());
    }
    this.jammerWas = out;
  }

  /** Picked up, or left to the police. True if the grant was one of those. */
  protected takeJammer(me: AgentState, g: { kind: string; value: number }): boolean {
    if (g.kind !== 'jammer' && g.kind !== 'jammer_lost') return false;
    const c = this.w.career(), part = partOf(g.value, 'jammer'), b = bench(c);
    if (g.kind === 'jammer_lost') {
      this.w.say(`The police found your Alarm Jammer${part ? ` and the ${PARTS[part].label} in it` : ''}.`, 'alert');
    } else {
      // another one, on your belt or in the locker, keeps its own part, and this one's goes in the drawer
      if (part && (me.utilityBelt.jammer || b.fitted.jammer)) b.parts.push(part);
      else if (part) b.fitted.jammer = part;
      me.utilityBelt.jammer = true;
      const { alarm } = this.state, full = jammerRates(part).recharges && alarm.charged !== undefined && alarm.charged === alarm.jams;
      this.w.say(`You have your Alarm Jammer back${full ? ', and it is charged up again' : ''}.`, 'success');
    }
    saveCareerToStorage(c);
    return true;
  }

  /** The case of Precision Parts goes straight in the drawer of your bench. True if the grant was one. */
  protected takeParts(g: { kind: string; value: number }): boolean {
    if (g.kind !== 'parts') return false;
    const c = this.w.career(), b = bench(c);
    b.precision += g.value;
    saveCareerToStorage(c);
    this.w.say(`Precision Parts +${g.value} · you have ${b.precision}. Build a Tier 3 part at a Workbench.`, 'gold');
    return true;
  }

  protected handsFull(me: AgentState): boolean {
    return !me.slots.includes(null) || me.slots.some((id) => id !== null && this.w.items().find((i) => i.id === id)?.category === 'bulk');
  }

  /** [E]: true when the building had something to do with it */
  press(me: AgentState): boolean {
    const job = this.job(me);
    if (job?.push) return this.pushing = true;
    if (!job?.act) return false;
    if (job.sec) this.hold = { key: job.key, sec: 0, need: job.sec, label: job.label.replace(/^Hold to /, '') };
    else {
      this.pressed(me, job.act);
      this.ask(job.act);
      if (job.wires) this.openBox(me, job.wires);
    }
    return true;
  }

  private openBox(me: AgentState, wires: NonNullable<HeistJob<A>['wires']>): void {
    const { epoch, visit, seed } = this.state;
    this.w.panel.open({
      ...wires, seed, key: `${epoch}:${visit}:${seed}`, alarm: () => this.state.alarm, snip: (i) => this.ask({ do: 'snip', i }),
      ok: () => this.state.seed === seed && Boolean(this.job(me)?.wires),
    }, me);
  }

  /** The move your arms make for a job done at once */
  protected pressed(_me: AgentState, _act: A): void {}

  prompt(me: AgentState): string | null {
    const job = this.job(me);
    if (!job) return null;
    if (job.push) return `${job.label}. ${this.pushing ? (this.state.drill?.heat ?? 0) < 0.7 ? 'Let go of [E] to cool it' : 'LET GO of [E] before it jams!' : 'Hold [E] to push it'}`;
    if (this.hold) return `${job.label.replace(/^Hold to (\w)/, (_, c: string) => c.toUpperCase())}… keep holding [E]`;
    return job.act ? `[E] ${job.label}` : job.label;
  }

  /** Leaning on the drill (sim/drillPush.ts), and when that was last said */
  pushing = false;
  private pushSec = 0;
  private stepPush(me: AgentState, held: boolean, dt: number): void {
    if (!this.pushing) return;
    this.pushing = held && Boolean(this.job(me)?.push);
    if (this.pushing && (this.pushSec -= dt) > 0) return;
    this.pushSec = this.pushing ? DrillPush.SAY_SEC : 0;
    this.ask({ do: 'push', value: this.pushing ? 1 : 0 } as unknown as A);
  }

  /** How hot the drill in front of them is */
  gauge(me: AgentState): ReturnType<typeof drillGauge> {
    const { drill } = this.state;
    return drill?.heat !== undefined && (this.pushing || this.job(me)?.push) ? drillGauge(drill) : null;
  }

  /** The job [E] is held on, for the ring */
  get holding(): { sec: number; need: number; label: string } | null { return this.hold; }


  /** A bullet found one of the crew. True if it drops them. */
  hurtCrew(target: AgentState, damage: number): boolean {
    const n = this.state.crew.find((c) => c.id === target.id);
    if (!n || n.pose === 'down') return false;
    this.ask({ do: 'hurt', npc: n.id, value: damage });
    return n.health <= 0 || n.health - damage <= 0;
  }

  protected stepHold(me: AgentState, held: boolean, dt: number): void {
    this.stepPush(me, held, dt);
    if (!this.hold) return;
    const job = this.job(me);
    if (!held || !job?.act || job.key !== this.hold.key) {
      this.hold = null;
      return;
    }
    if ((this.hold.sec += dt) < this.hold.need) return;
    this.hold = null;
    this.ask(job.act);
  }

  /** Aiming at a guard keeps them covered */
  protected cover(me: AgentState): void {
    if (!me.masked || !me.aiming || !this.w.armed(me)) return;
    for (const n of this.state.crew) {
      if (n.role !== 'guard' || (n.pose && n.pose !== 'handsUp') || Math.abs(n.pos.y - me.pos.y) > 1.5) continue;
      const dx = n.pos.x - me.pos.x, dz = n.pos.z - me.pos.z, d = Math.hypot(dx, dz);
      if (d < GEM.holdUpRange && (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / (d || 1) > 0.94) this.ask({ do: 'cover', npc: n.id });
    }
  }

  protected crewWorld(me: AgentState) {
    const net = this.w.net();
    const players: StorePlayer[] = [
      { id: net.peerId, pos: me.pos, masked: me.masked, heat: this.w.career().heat, onFoot: me.alive && !me.vehicleId && me.health > 0 },
      ...[...net.peers.values()].map((p) => ({ id: p.peerId, pos: p.pos, masked: Boolean(p.masked), heat: p.heat, onFoot: !p.inVehicle && !p.riding && !friendCritical(p) })),
    ];
    const doors = this.w.doorBoxes();
    const rays: RayWorld = { colliders: [...this.shotBoxes, ...doors], ramps: this.ramps, vehicles: [], agents: [], ignoreAgentId: null };
    return { city: this.w.city, players, rays, solids: [...this.walls, ...doors], random: this.w.random };
  }

  protected send(dt: number): void {
    const net = this.w.net();
    this.sendSec -= dt;
    if (!net.peers.size) {
      // alone: nobody to tell, but a newcomer must still see a newer state than their own
      if (this.store.dirty) this.store.takeUpdate(false);
      return;
    }
    const moving = this.sendSec <= 0 && this.state.crew.some((n) => n.speed > 0.05) && [...net.peers.values()].some((p) => this.store.nearby(p.pos));
    const next = this.store.takeUpdate(moving);
    if (!next) return;
    this.sendSec = 0.1;
    this.sendState(next);
  }

  /** An officer has seen your face, or a bullet has found you. True if the grant was one of those. */
  protected takeHit(me: AgentState, g: StoreGrant): boolean {
    if (g.kind === 'seen') {
      if (this.w.career().heat < 1) this.w.seen();
      return true;
    }
    if (g.kind !== 'hit') return false;
    if (!me.alive || me.vehicleId || me.health <= 0) return true;
    me.health = Math.max(0, me.health - g.value);
    this.sinceHurt = 0;
    me.hurtFrom = { ...g.from };
    me.hurts = (me.hurts ?? 0) + 1;
    if (me.health <= 0) {
      this.hold = null;
      this.w.shotDown(me, g.from);
    }
    return true;
  }

  protected recover(me: AgentState, dt: number): void {
    this.sinceHurt += dt;
    if (this.sinceHurt > RECOVER_AFTER_SEC && this.sinceHurt < 1e6 && me.health > 0 && me.health < 100) me.health = Math.min(100, me.health + RECOVER_PER_SEC * dt);
  }

  /** The crew stand in the world as ordinary agents, so bullets, police sight and drawing need nothing new */
  protected syncAgents(dt: number, host: boolean): void {
    const agents = this.w.agents(), { crew } = this.state;
    for (let i = agents.length - 1; i >= 0; i--) if (this.shots.has(agents[i].id) && !crew.some((n) => n.id === agents[i].id)) agents.splice(i, 1);
    for (const n of crew) {
      let i = agents.findIndex((a) => a.id === n.id);
      const own = host ? this.store.crew.body(n.id) : undefined;
      if (i < 0) i = agents.push(own ?? crewBody(n)) - 1;
      else if (own && agents[i] !== own) agents[i] = own;
      const a = agents[i];
      if (!own) {
        // ease toward the host's word; jump if it is far off
        const far = Math.hypot(n.pos.x - a.pos.x, n.pos.z - a.pos.z) > 4, k = far ? 1 : Math.min(1, 10 * dt);
        for (const axis of ['x', 'y', 'z'] as const) a.pos[axis] += (n.pos[axis] - a.pos[axis]) * k;
        a.yaw += Math.atan2(Math.sin(n.yaw - a.yaw), Math.cos(n.yaw - a.yaw)) * k;
        a.vel = { x: Math.sin(n.yaw) * n.speed, y: 0, z: Math.cos(n.yaw) * n.speed };
        a.walkPhase += n.speed * dt * STRIDE_PER_M;
      }
      a.health = n.health;
      a.pose = n.pose;
      a.alive = n.pose !== 'down';
      a.aiming = n.aiming;
      if (n.pose) a.vel = { x: 0, y: 0, z: 0 };
      const before = this.shots.get(n.id) ?? n.shots;
      this.shots.set(n.id, n.shots);
      if (n.shots <= before) continue;
      const from = { x: n.pos.x + Math.sin(n.yaw) * 0.6, y: n.pos.y + 1.42, z: n.pos.z + Math.cos(n.yaw) * 0.6 };
      this.w.shot({ shooterId: n.id, kind: 'shot', from, to: { ...n.shotAt }, hit: 'none', targetId: null, killed: false, gun: 'sidearm', suppressed: false });
    }
  }
}
