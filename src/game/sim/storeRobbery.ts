import { GEM, GEM_ID } from '../data/jewelryHeist';
import type { AgentState, CareerEconomyState, CityConfig, ItemEntity, ShotEvent, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { EventTone } from '../modes/sandbox';
import type { RoomSyncAdapter } from '../net/roomSync';
import type { RayWorld } from './ballistics';
import type { DoorState } from './doors';
import type { Air } from './weather';
import { createItem, giveItemToAgent } from './itemSystem';
import type { SolidBox } from './math';
import { recordCleanTake } from './worldMemory';
import { crewBody } from './storeCrew';
import { newStore, StoreHeist, type StoreAct, type StoreJob, type StorePlayer, type StoreState } from './storeHeist';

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
  shotDown: (a: AgentState) => void;
  shot: (e: Omit<ShotEvent, 'seq'>) => void;
  /** Today's weather (#864) */
  air?: () => Air | undefined;
}

/** Hurt players recover on their own after a while out of the fire */
const RECOVER_AFTER_SEC = 6, RECOVER_PER_SEC = 12;
const STRIDE_PER_M = 2.2;

/** Joins the Gem Exchange's robbery (storeHeist.ts) to the local player, their items and the other players (#558) */
export class StoreRobbery {
  readonly store: StoreHeist;
  private hold: { key: string; sec: number; need: number; label: string } | null = null;
  private lastGrant = 0;
  private told: { epoch: number; visit: number; stage: string; cut: boolean; jam: boolean; drillJam: boolean; safe: boolean; closed: boolean; officers: boolean; haul: number };
  /** You took something in this robbery */
  private took = false;
  private readonly shots = new Map<string, number>();
  private askSec = 0;
  private sendSec = 0;
  private behindSec = 0;
  /** With friends this long, the robbery is the room's; alone this long, it is your own again */
  private static readonly TOGETHER_SEC = 3;
  /** Seconds since friends came or the last one left */
  private withSec = 0;
  private saveSec = 0;
  private savedAs = '';
  private sinceHurt = Infinity;
  private readonly shotBoxes: SolidBox[];
  private readonly walls: SolidBox[];
  private readonly ramps: CityConfig['ramps'];
  private readonly closing: DoorState[];

  constructor(private readonly w: RobberyWorld) {
    this.store = new StoreHeist(w.city, w.random);
    this.told = this.facts();
    const b = this.store.places?.bounds;
    const close = (s: SolidBox) => Boolean(b && s.maxX > b.minX - 35 && s.minX < b.maxX + 35 && s.maxZ > b.minZ - 35 && s.minZ < b.maxZ + 35);
    this.shotBoxes = w.shotBoxes.filter(close);
    this.walls = w.walls.filter(close);
    this.ramps = w.city.ramps.filter((r) => b && Math.hypot(r.x - (b.minX + b.maxX) / 2, r.z - (b.minZ + b.maxZ) / 2) < 60);
    this.closing = w.doors.filter(({ def }) => def.kind === 'swing' && def.buildingId === GEM_ID);
  }

  get state(): StoreState { return this.store.state; }

  reset(): void {
    this.hold = null;
    this.sinceHurt = Infinity;
    if (this.w.net().peers.size) return; // friends are still in it
    const saved = this.w.career().gemExchange;
    this.took = saved?.took === true;
    if (saved && Array.isArray(saved.state?.cases)) this.store.restore(saved.state, this.w.net().peerId, saved.drill);
    else {
      this.store.state = newStore(this.store.state.seed, this.store.state.epoch, this.store.state.visit, -1, this.store.state.rev);
      this.store.restock();
    }
    this.lastGrant = this.state.nextGrant - 1;
    this.savedAs = this.stamp();
    this.told = this.facts();
  }

  /** What a reload must not undo: loot taken, doors shut, bags about */
  private stamp(): string {
    const s = this.state;
    return JSON.stringify([s.epoch, s.visit, s.cases, s.safe.open, s.safe.loot, s.drill, s.alarm.cut, this.store.stage, s.closed > 0, s.bags.length, s.crew.map((n) => n.pose)]);
  }

  /** Saves the robbery with the career on every such change, and now and then for its clocks */
  private save(dt: number): void {
    this.saveSec += dt;
    const due = this.saveSec > 10 && (this.store.robbed || this.state.closed > 0);
    const stamp = this.saveSec > 0.5 || due ? this.stamp() : this.savedAs;
    if (stamp === this.savedAs && !due) return;
    this.saveSec = 0;
    this.savedAs = stamp;
    const c = this.w.career();
    c.gemExchange = { state: { ...structuredClone(this.state), grants: [] }, drill: this.drillOut, ...(this.took && { took: true }) };
    saveCareerToStorage(c);
  }

  /** From the network: another player asks, or the host tells */
  onAct(from: string, act: StoreAct): void {
    if (this.w.net().isHost) this.store.act(from, act);
  }

  onState(next: StoreState): void {
    const net = this.w.net();
    const { epoch } = this.state, given = next.nextGrant - 1, newer = this.store.receive(next);
    // what it gave out before you came has been paid, and it may have counted less far than your own did
    if (newer) this.lastGrant = next.epoch === epoch ? Math.min(this.lastGrant, given) : given;
    if (net.isHost) this.store.dirty = true; // taken over from the last host, or ours stands: tell the rest
    else if (!newer && this.behindSec <= 0) {
      this.behindSec = 1;
      net.sendStore(this.state, [net.peerId, ...net.peers.keys()].sort()[0]); // the host missed something we saw
    }
  }

  private ask(act: StoreAct): void {
    const net = this.w.net();
    if (net.isHost) this.store.act(net.peerId, act);
    else net.sendStoreAct(act);
  }

  private handsFull(me: AgentState): boolean {
    return !me.slots.includes(null) || me.slots.some((id) => id !== null && this.w.items().find((i) => i.id === id)?.category === 'bulk');
  }

  job(me: AgentState): StoreJob | null {
    if (!me.alive || me.vehicleId || !this.store.nearby(me.pos, 30)) return null;
    const { drill, cutters } = me.utilityBelt;
    // the drill is on the safe, not on your belt, until it comes off
    return this.store.jobAt({ pos: me.pos, yaw: me.yaw, masked: me.masked, belt: { drill: drill && !this.drillOut, cutters }, handsFull: this.handsFull(me) });
  }

  /** Your drill is on the safe */
  get drillOut(): boolean { return this.state.drill?.by === this.w.net().peerId; }

  /** [E]: true when the store had something to do with it */
  press(me: AgentState): boolean {
    const job = this.job(me);
    if (!job?.act) return false;
    if (job.sec) this.hold = { key: job.key, sec: 0, need: job.sec, label: job.label.replace(/^Hold to /, '') };
    else {
      if (job.act.do === 'smash') me.swingSec = 0.4;
      this.ask(job.act);
    }
    return true;
  }

  prompt(me: AgentState): string | null {
    const job = this.job(me);
    if (!job) return null;
    if (this.hold) return `${job.label.replace(/^Hold to (\w)/, (_, c: string) => c.toUpperCase())}… keep holding [E]`;
    return job.act ? `[E] ${job.label}` : job.label;
  }

  /** The job [E] is held on */
  get holding(): { sec: number; need: number; label: string } | null { return this.hold; }

  /** The warning's countdown, for anyone close enough to care */
  countdown(me: AgentState): number | null {
    return this.store.stage === 'alarm_delay' && this.store.nearby(me.pos, 60) ? this.state.alarm.run.alarmGraceSec : null;
  }

  /** A gun went off: glass it hit breaks, and the guards hear it */
  fired(muzzle: Vec3, hits: readonly Vec3[], suppressed: boolean): void {
    if (!this.store.nearby(muzzle, 60)) return;
    for (const p of hits) {
      const i = this.store.caseAt(p);
      if (i >= 0 && !this.state.cases[i].broken) this.ask({ do: 'smash', i });
    }
    if (!suppressed) this.ask({ do: 'noise', pos: muzzle });
  }

  /** A bullet found one of the crew. True if it drops them. */
  hurtCrew(target: AgentState, damage: number): boolean {
    const n = this.state.crew.find((c) => c.id === target.id);
    if (!n || n.pose === 'down') return false;
    this.ask({ do: 'hurt', npc: n.id, value: damage });
    return n.health <= 0 || n.health - damage <= 0;
  }

  step(me: AgentState, interactHeld: boolean, dt: number): void {
    if (!this.store.places) return;
    const net = this.w.net();
    this.store.crew.deaf = Boolean(this.w.air?.()?.thunder);
    if (me.swingSec) me.swingSec = Math.max(0, me.swingSec - dt);
    this.stepHold(me, interactHeld, dt);
    this.behindSec -= dt;
    const together = net.peers.size > 0;
    this.withSec = Boolean(this.state.shared) === together ? 0 : this.withSec + dt;
    if (this.withSec > StoreRobbery.TOGETHER_SEC && net.isHost) {
      this.state.shared = together;
      this.store.dirty = true;
    }
    this.askSec -= dt;
    if (this.askSec <= 0 && this.store.nearby(me.pos, 60)) {
      this.askSec = 0.1;
      if (this.store.stage === 'alarm_delay' && !this.state.alarm.jammed && me.utilityBelt.jammer) this.ask({ do: 'jam' });
      this.cover(me);
    }
    this.shareLooseBags();
    if (net.isHost) {
      if (this.store.step(dt, this.crewWorld(me))) this.w.bell({ ...this.store.places.safe, y: 0 });
      this.send(dt);
    } else this.store.follow(dt);
    this.takeGrants(me);
    this.recover(me, dt);
    this.syncAgents(dt, net.isHost);
    for (const d of this.closing) d.locked = this.state.closed > 0;
    this.announce(me);
    this.save(dt);
  }

  private stepHold(me: AgentState, held: boolean, dt: number): void {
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
  private cover(me: AgentState): void {
    if (!me.masked || !me.aiming || !this.w.armed(me)) return;
    for (const n of this.state.crew) {
      if (n.role !== 'guard' || (n.pose && n.pose !== 'handsUp') || Math.abs(n.pos.y - me.pos.y) > 1.5) continue;
      const dx = n.pos.x - me.pos.x, dz = n.pos.z - me.pos.z, d = Math.hypot(dx, dz);
      if (d < GEM.holdUpRange && (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw)) / (d || 1) > 0.94) this.ask({ do: 'cover', npc: n.id });
    }
  }

  /** A bag set down in the store or the alley becomes everyone's */
  private shareLooseBags(): void {
    for (const it of this.w.items()) {
      if (it.kind !== 'jewelry_bag' || it.consumed || it.holderId || it.inVehicleTrunkId || !it.grounded || !this.store.holdsBag(it.pos)) continue;
      it.consumed = true;
      this.ask({ do: 'drop', pos: { ...it.pos }, value: it.value });
    }
  }

  private crewWorld(me: AgentState) {
    const net = this.w.net();
    const players: StorePlayer[] = [
      { id: net.peerId, pos: me.pos, masked: me.masked, heat: this.w.career().heat, onFoot: me.alive && !me.vehicleId },
      ...[...net.peers.values()].map((p) => ({ id: p.peerId, pos: p.pos, masked: Boolean(p.masked), heat: p.heat, onFoot: !p.inVehicle && !p.riding })),
    ];
    const doors = this.w.doorBoxes();
    const rays: RayWorld = { colliders: [...this.shotBoxes, ...doors], ramps: this.ramps, vehicles: [], agents: [], ignoreAgentId: null, air: this.w.air?.() };
    return { city: this.w.city, players, rays, solids: [...this.walls, ...doors], random: this.w.random };
  }

  private send(dt: number): void {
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
    net.sendStore(next);
  }

  private takeGrants(me: AgentState): void {
    const id = this.w.net().peerId, c = this.w.career();
    for (const g of [...this.state.grants]) {
      if (g.seq <= this.lastGrant) continue;
      this.lastGrant = g.seq;
      if (g.to !== id) continue;
      if (g.kind === 'cash' || g.kind === 'bag') this.took = true;
      if (g.kind === 'cash') {
        c.dirtyCash += g.value;
        saveCareerToStorage(c);
        this.w.say(`Pocketed the small pieces: $${g.value.toLocaleString()} Dirty Cash`, 'gold');
      } else if (g.kind === 'bag') {
        const bag = createItem('jewelry_bag', { x: me.pos.x, y: me.pos.y + 0.5, z: me.pos.z });
        bag.value = g.value;
        bag.label = `Jewelry Bag · $${g.value.toLocaleString()}`;
        this.w.items().push(bag);
        if (!giveItemToAgent(me, bag)) continue; // it lands at your feet
        me.activeSlot = me.slots.indexOf(bag.id);
        this.w.say(`${bag.label}: load it in a vehicle and take it to your Hideout`, 'gold');
      } else if (g.kind === 'seen') {
        if (c.heat < 1) this.w.seen();
      } else if (me.alive && !me.vehicleId) {
        me.health = Math.max(0, me.health - g.value);
        this.sinceHurt = 0;
        me.hurtFrom = { ...g.from };
        me.hurts = (me.hurts ?? 0) + 1;
        if (me.health <= 0) {
          me.health = 100;
          this.hold = null;
          this.w.shotDown(me);
        }
      }
    }
  }

  private recover(me: AgentState, dt: number): void {
    this.sinceHurt += dt;
    if (this.sinceHurt > RECOVER_AFTER_SEC && this.sinceHurt < 1e6 && me.health < 100) me.health = Math.min(100, me.health + RECOVER_PER_SEC * dt);
  }

  /** The crew stand in the world as ordinary agents, so bullets, police sight and drawing need nothing new */
  private syncAgents(dt: number, host: boolean): void {
    const agents = this.w.agents(), { crew } = this.state;
    for (let i = agents.length - 1; i >= 0; i--) if (agents[i].storeCrew && !crew.some((n) => n.id === agents[i].id)) agents.splice(i, 1);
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

  private facts() {
    const s = this.state;
    return {
      epoch: s.epoch, visit: s.visit, stage: this.store.stage as string, cut: s.alarm.cut, jam: s.alarm.jammed, drillJam: Boolean(s.drill?.jammed), safe: s.safe.open, closed: s.closed > 0,
      officers: s.crew.some((n) => n.role === 'officer'), haul: this.store.haul,
    };
  }

  /** The store closes behind you: with no bell rung, what the crew got out of it may be your cleanest take (#793) */
  private remember(was: StoreRobbery['told'], now: StoreRobbery['told']): void {
    const same = now.epoch === was.epoch && now.visit === was.visit;
    if (same && (was.closed || !now.closed)) return;
    if (this.took && same && !this.state.alarm.rung && was.haul > 0) {
      const c = this.w.career();
      c.notoriety = recordCleanTake(c.notoriety, 'gem', was.haul);
      saveCareerToStorage(c);
    }
    this.took = false;
  }

  /** Tells whoever is near what just changed */
  private announce(me: AgentState): void {
    const now = this.facts(), was = this.told;
    this.told = now;
    this.remember(was, now);
    if (now.visit !== was.visit || !this.store.nearby(me.pos, 70)) return;
    if (now.stage !== was.stage && now.stage === 'alarm_delay') this.w.say(`ALARM WARNING · ${GEM.warningSec} s until the police are called`, 'alert');
    if (now.stage !== was.stage && now.stage === 'loud') this.w.say('ALARM! The police are on their way.', 'alert');
    if (now.cut && !was.cut) this.w.say('Alarm wires cut. No call will go out.', 'success');
    if (now.jam && !was.jam) this.w.say(`Alarm Jammer: ${GEM.jammerSec} s more before the call goes out`, 'gold');
    if (now.drillJam && !was.drillJam) this.w.say('The drill has jammed!', 'alert');
    if (now.safe && !was.safe) this.w.say('The safe is open.', 'success');
    if (now.officers && !was.officers) this.w.say('Two officers are coming in.', 'alert');
    if (now.closed && !was.closed) this.w.say('The Gem Exchange has closed. It reopens in 10 minutes.', 'info');
  }
}
