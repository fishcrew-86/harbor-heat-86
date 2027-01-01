import { breakerLocked } from './breaker';
import { strain } from './drillPush';
import { GEM, GEM_ID } from '../data/jewelryHeist';
import type { AgentState, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { DoorState } from './doors';
import { createItem, giveItemToAgent } from './itemSystem';
import { JOB_RANGE, jamOn } from './jammer';
import { RobberyBase, type RobberyWorld } from './robberyBase';
import { wrongSnips } from './wirePanel';
import { newStore, StoreHeist, type StoreAct, type StoreJob, type StoreState } from './storeHeist';
import { recordCleanTake } from './worldMemory';

/** Joins the Gem Exchange's robbery (storeHeist.ts) to the local player, their items and the other players (#558) */
export class StoreRobbery extends RobberyBase<StoreState, StoreAct, StoreHeist> {
  private lastGrant = 0;
  private told: { epoch: number; visit: number; stage: string; cut: boolean; wrong: number; jam: number; jamming: boolean; dead: number; drillJam: boolean; breakerOff: boolean; guards: number; safe: boolean; closed: boolean; officers: boolean; haul: number };
  /** You took something in this robbery */
  private took = false;
  private askSec = 0;
  private behindSec = 0;
  /** With friends this long, the robbery is the room's; alone this long, it is your own again */
  private static readonly TOGETHER_SEC = 3;
  /** Seconds since friends came or the last one left */
  private withSec = 0;
  /** The town's day this store was set out for */
  private day: number | undefined;
  private saveSec = 0;
  private savedAs = '';
  private readonly closing: DoorState[];

  constructor(w: RobberyWorld) {
    super(w, new StoreHeist(w.city, w.random));
    this.told = this.facts();
    this.closing = w.doors.filter(({ def }) => def.kind === 'swing' && def.buildingId === GEM_ID);
  }

  reset(): void {
    this.hold = null;
    this.sinceHurt = Infinity;
    if (this.w.net().peers.size) return; // friends are still in it
    const saved = this.w.career().gemExchange;
    this.took = saved?.took === true;
    if (saved && Array.isArray(saved.state?.cases)) this.store.restore(saved.state, this.w.net().peerId, saved.drill, saved.jammer);
    else {
      this.store.state = newStore(this.store.state.seed, this.store.state.epoch, this.store.state.visit, -1, this.store.state.rev);
      this.store.restock();
    }
    this.lastGrant = this.state.nextGrant - 1;
    this.jammerWas = this.jammerOut; // it left your belt before the reload
    this.savedAs = this.stamp();
    this.told = this.facts();
  }

  /** What a reload must not undo: loot taken, doors shut, bags about */
  private stamp(): string {
    const s = this.state;
    return JSON.stringify([s.epoch, s.visit, s.cases, s.safe.open, s.safe.loot, s.partsTaken, s.drill && [s.drill.by, s.drill.jammed], s.breaker, s.alarm.jam?.by, s.alarm.jams, s.alarm.cut, s.alarm.lid, s.alarm.snips, s.alarm.wrong, this.store.stage, s.closed > 0, s.bags.length, s.crew.map((n) => n.pose)]);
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
    c.gemExchange = { state: { ...structuredClone(this.state), grants: [] }, drill: this.drillOut, jammer: this.jammerOut, ...(this.took && { took: true }) };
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

  job(me: AgentState): StoreJob | null {
    if (!me.alive || me.vehicleId || !this.store.nearby(me.pos, JOB_RANGE)) return null;
    const { drill, cutters } = me.utilityBelt;
    // the drill is on the safe, not on your belt, until it comes off
    const job = this.store.jobAt({ pos: me.pos, yaw: me.yaw, masked: me.masked, belt: { drill: drill && !this.drillOut && !this.w.drillInUse?.(), cutters }, handsFull: this.handsFull(me) });
    if (job?.act?.do === 'fit') job.act.value = this.partIn('drill');
    return job;
  }

  /** Your drill is on the safe */
  get drillOut(): boolean { return this.state.drill?.by === this.w.net().peerId; }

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

  step(me: AgentState, interactHeld: boolean, dt: number): void {
    if (!this.store.places) return;
    const net = this.w.net();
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
      this.cover(me);
    }
    this.shareLooseBags();
    if (net.isHost) {
      this.nextDay(me);
      if (this.store.step(dt, this.crewWorld(me))) this.w.bell({ ...this.store.places.safe, y: 0 });
      this.send(dt);
    } else this.store.follow(dt);
    this.stepJammer(me);
    this.takeGrants(me);
    this.recover(me, dt);
    this.syncAgents(dt, net.isHost);
    for (const d of this.closing) d.locked = this.state.closed > 0;
    this.announce(me);
    this.save(dt);
  }

  /** A store nobody has touched is another one the next day, once nobody is about: the alarm box moves, and its wires with it */
  private nextDay(me: AgentState): void {
    const day = this.w.clock?.().day ?? 0;
    this.day ??= day;
    if (this.day === day || this.store.robbed || this.state.closed > 0) return;
    if ([me.pos, ...[...this.w.net().peers.values()].map((p) => p.pos)].some((p) => this.store.nearby(p))) return;
    this.day = day;
    this.store.restock();
  }

  /** A bag set down in the store or the alley becomes everyone's; with a friend in town, one set down out front does too */
  private shareLooseBags(): void {
    for (const it of this.w.items()) {
      if (it.kind !== 'jewelry_bag' || it.heistLoot || it.consumed || it.holderId || it.inVehicleTrunkId || !it.grounded) continue;
      if (!(this.w.net().peers.size ? this.store.sharesBag(it.pos) : this.store.holdsBag(it.pos))) continue;
      it.consumed = true;
      this.ask({ do: 'drop', pos: { ...it.pos }, value: it.value });
    }
  }

  private takeGrants(me: AgentState): void {
    const id = this.w.net().peerId, c = this.w.career();
    for (const g of [...this.state.grants]) {
      if (g.seq <= this.lastGrant) continue;
      this.lastGrant = g.seq;
      if (g.to !== id || this.takeJammer(me, g) || this.takeParts(g)) continue;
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
      } else this.takeHit(me, g);
    }
  }

  protected override pressed(me: AgentState, act: StoreAct): void { if (act.do === 'smash') me.swingSec = 0.4; }
  protected sendAct(act: StoreAct): void { this.w.net().sendStoreAct(act); }
  protected sendState(state: StoreState): void { this.w.net().sendStore(state); }

  private facts() {
    const s = this.state;
    return {
      epoch: s.epoch, visit: s.visit, stage: this.store.stage as string, cut: s.alarm.cut, wrong: wrongSnips(s.alarm), jam: s.alarm.jams ?? 0, jamming: jamOn(s.alarm), dead: s.alarm.jam?.calls ?? 0, drillJam: Boolean(s.drill?.jammed), breakerOff: Boolean(s.breaker?.off), guards: s.crew.filter((n) => n.role === 'guard' && !n.pose).length, safe: s.safe.open, closed: s.closed > 0,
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
    if (now.wrong > was.wrong) this.w.say(`Wrong wire! ${Math.ceil(this.state.alarm.run.alarmGraceSec)} s until the police are called`, 'alert');
    else if (now.stage !== was.stage && now.stage === 'alarm_delay') this.w.say(`ALARM WARNING · ${Math.ceil(this.state.alarm.run.alarmGraceSec)} s until the police are called`, 'alert');
    if (now.stage !== was.stage && now.stage === 'loud') this.w.say('ALARM! The police are on their way.', 'alert');
    if (now.cut && !was.cut) this.w.say('Alarm wires cut. No call will go out.', 'success');
    if (was.stage === 'alarm_delay' && now.stage === 'quiet' && !now.cut && !now.closed) this.w.say('The jammer wiped the warning. Nobody was called.', 'success');
    if (now.jam > was.jam) this.w.say(`Alarm Jammer: ${this.state.alarm.jam?.warm ? `starts in ${Math.ceil(this.state.alarm.jam.warm)} s, then ` : ''}no call gets out for ${Math.ceil(this.state.alarm.jam?.on ?? 0)} s`, 'gold');
    if (now.dead > was.dead) this.w.say('Somebody tried to call the police. The line was dead.', 'success');
    if (was.jamming && !now.jamming) this.w.say('The Alarm Jammer has stopped. Pick it up before you go.', 'alert');
    if (now.drillJam && !was.drillJam) this.w.say(strain(this.state.drill?.heat ?? 0, this.state.drill?.part) > 0 ? 'Pushed too hard: the drill has jammed!' : 'The drill has jammed!', 'alert');
    if (now.breakerOff && !was.breakerOff) this.w.say(now.guards ? 'The breaker is off. The nearest guard is going to look.' : 'The breaker is off, but there is no guard left to come.', now.guards ? 'success' : 'info');
    if (was.breakerOff && !now.breakerOff) this.w.say(breakerLocked(this.state.breaker) ? 'The guard put the power back on and locked the box.' : 'The guard put the power back on.', 'info');
    if (now.safe && !was.safe) this.w.say('The safe is open.', 'success');
    if (now.officers && !was.officers) this.w.say('Two officers are coming in.', 'alert');
    if (now.closed && !was.closed) this.w.say('The Gem Exchange has closed. It reopens in 10 minutes.', 'info');
  }
}
