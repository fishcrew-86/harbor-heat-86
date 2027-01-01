import { breakerLocked } from './breaker';
import { strain } from './drillPush';
import { BLAST_DOOR, DRILL, VAULT, VAULT_IDS, type VaultId } from '../data/vaultHeist';
import type { AgentState, ItemEntity, Vec3, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { pressDoor, type DoorState } from './doors';
import { createItem, giveItemToAgent } from './itemSystem';
import { JOB_RANGE, jamOn } from './jammer';
import type { SolidBox } from './math';
import { RobberyBase, type RobberyWorld } from './robberyBase';
import { clock12, newVault, VaultHeist, type HeistLoot, type VaultAct, type VaultClue, type VaultJob, type VaultState } from './vaultHeist';
import { wrongSnips } from './wirePanel';

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const CLUES: Record<VaultClue, string> = {
  seen: 'You were seen', door: 'A guard found the open bar door', drill: 'A guard found the drill', noise: 'Someone heard a shot', called: 'Someone nearby called the police', wire: 'Wrong wire', box: 'Opening the box set it off',
};
const KEEP_PAID = 60;
const TOGETHER_SEC = 3;

/** The next thing to do, for the objective card */
export interface HeistStep { title: string; main: string; sub: string; alert: boolean }

/** Joins one vault's robbery (vaultHeist.ts) to the local player, their items, its doors and the other players */
export class VaultRobbery extends RobberyBase<VaultState, VaultAct, VaultHeist> {
  private lastGrant = 0;
  private told: ReturnType<VaultRobbery['facts']>;
  private askSec = 0;
  private behindSec = 0;
  /** Seconds since friends came or the last one left */
  private withSec = 0;
  private saveSec = 0;
  private savedAs = '';
  private clockSec = 0;
  private carriedOut = -1;
  /** The street and yard doors, which lock while the place is closed */
  private readonly outer: DoorState[];
  readonly vaultDoor: DoorState | undefined;
  readonly gate: DoorState | undefined;
  /** Dazzled by the police's flashbang: how long is left, and where you stand */
  flash: { sec: number; at: Vec3 } | null = null;
  private solidKey = '';
  /** What the robbery puts in the way: the blast door's leaf, and the grille over the roof hatch */
  solids: SolidBox[] = [];

  constructor(w: RobberyWorld, readonly id: VaultId) {
    super(w, new VaultHeist(id, w.city, w.random));
    this.told = this.facts();
    const { buildingId, gateId, outer } = this.store.def;
    this.outer = w.doors.filter(({ def }) => def.kind === 'swing' && def.id.startsWith(`${buildingId}_door_`));
    this.vaultDoor = w.doors.find(({ def }) => def.id === outer?.doorId);
    this.gate = w.doors.find(({ def }) => def.id === gateId);
    this.moveSolids();
  }

  reset(): void {
    this.hold = this.flash = null;
    this.sinceHurt = Infinity;
    if (this.w.net().peers.size) return; // friends are still in it
    const saved = this.w.career().vaultHeists?.states?.[this.id], { store } = this;
    if (saved && saved.state?.taken?.length === store.def.loot.length && saved.state.plan && saved.state.gate) store.restore(saved.state, this.w.net().peerId, saved.drill, saved.jammer);
    else {
      const { seed, epoch, visit, rev, plan } = this.state;
      store.state = newVault(store.def, store.places, seed, epoch, visit, plan, rev);
      store.today(this.clock().day);
      store.restock();
    }
    const { way } = this.state.outer ?? {};
    if (this.vaultDoor && way) this.vaultDoor.open = this.wants(way); // as it was, not swinging there
    this.lastGrant = this.state.nextGrant - 1;
    this.jammerWas = this.jammerOut; // it left your belt before the reload
    this.savedAs = this.stamp();
    this.told = this.facts();
  }

  /** What a reload must not undo */
  private stamp(): string {
    const s = this.state;
    return JSON.stringify([s.epoch, s.visit, s.key, s.chainOff, s.gate.open, s.outer && [s.outer.way, s.outer.called, s.outer.slam !== null, s.outer.release !== null], s.taken, s.partsTaken, s.drill && [s.drill.by, s.drill.jammed], s.breaker, s.alarm.jam?.by, s.alarm.jams, s.alarm.cut, s.alarm.lid, s.alarm.snips, s.alarm.wrong, this.store.stage, s.closed > 0, s.bags.length, s.crew.map((n) => n.pose)]);
  }

  private save(dt: number): void {
    this.saveSec += dt;
    // its clocks go into whatever save is written next, so a reload never winds them back far
    if (this.store.robbed && (this.clockSec += dt) > 1) {
      this.clockSec = 0;
      this.record();
    }
    // a drill or a release at work is written down more often: it is all a reload could wind back
    const due = this.saveSec > (this.state.drill || (this.store.outerShut && this.state.outer!.slam !== null) ? 3 : 10) && (this.store.robbed || this.state.closed > 0);
    const stamp = this.saveSec > 0.5 || due ? this.stamp() : this.savedAs;
    if (stamp === this.savedAs && !due) return;
    this.saveSec = 0;
    this.savedAs = stamp;
    this.record();
    saveCareerToStorage(this.w.career());
  }

  private record(): void {
    (this.w.career().vaultHeists ??= { states: {}, paid: [] }).states[this.id] = { state: { ...structuredClone(this.state), grants: [] }, drill: this.drillOut, jammer: this.jammerOut };
  }

  onAct(from: string, act: VaultAct): void {
    if (this.w.net().isHost) this.store.act(from, act);
  }

  onState(next: VaultState): void {
    const net = this.w.net();
    const { epoch } = this.state, taken = this.store.receive(next);
    if (this.state.epoch !== epoch) this.lastGrant = 0;
    if (net.isHost) this.store.dirty = true; // taken over from the last host, or ours stands: tell the rest
    else if (!taken && this.behindSec <= 0) {
      this.behindSec = 1;
      net.sendVault(this.state, [net.peerId, ...net.peers.keys()].sort()[0]); // the host missed something we saw
    }
  }

  protected sendAct(act: VaultAct): void { this.w.net().sendVaultAct(this.id, act); }
  protected sendState(state: VaultState): void { this.w.net().sendVault(state); }

  job(me: AgentState): VaultJob | null {
    if (!me.alive || me.vehicleId || !this.store.nearby(me.pos, JOB_RANGE)) return null;
    const { drill, cutters } = me.utilityBelt;
    const job = this.store.jobAt({ pos: me.pos, yaw: me.yaw, masked: me.masked, belt: { drill: drill && !this.w.drillInUse?.(), cutters }, handsFull: this.handsFull(me) });
    if (job?.act?.do === 'fitOuter' || job?.act?.do === 'fitGate') job.act.value = this.partIn('drill');
    return job;
  }

  /** Your drill is on this door */
  get drillOut(): boolean { return this.state.drill?.by === this.w.net().peerId; }

  /** The clock that matters most to anyone close by */
  timer(me: AgentState): { label: string; sec: number } | null {
    if (!this.store.nearby(me.pos, 60)) return null;
    const jam = this.state.alarm.jam;
    if (jam && jam.on > 0) return jam.warm > 0 ? { label: 'JAMMER STARTS IN', sec: jam.warm } : { label: 'JAMMER HOLDS', sec: jam.on };
    if (this.store.stage === 'alarm_delay') return { label: 'ALARM IN', sec: this.state.alarm.run.alarmGraceSec };
    const { outer } = this.state;
    if (!outer || !this.caught(me)) return null;
    if (outer.release !== null) return { label: 'DOOR OPENS IN', sec: this.store.releaseLeft };
    return this.store.ringing && outer.slam !== null ? { label: 'POLICE OPEN IT IN', sec: Math.max(1, VAULT.policeOpenSec - outer.slam) } : null;
  }

  /** Behind the shut outer door */
  private caught(me: AgentState): boolean { return this.store.outerShut && this.store.inVault(me.pos); }
  private clock() { return this.w.clock?.() ?? { hour: 12, day: 1 }; }

  /** Someone is reporting a crime to the police from here */
  policeCalled(at: Vec3): void {
    const c = this.store.places?.center;
    if (c && Math.hypot(at.x - c.x, at.z - c.z) < VAULT.calledRange) this.ask({ do: 'called' });
  }

  fired(muzzle: Vec3, suppressed: boolean): void {
    if (!suppressed && this.store.nearby(muzzle, 30)) this.ask({ do: 'noise', pos: muzzle });
  }

  step(me: AgentState, cars: readonly VehicleState[], interactHeld: boolean, dt: number): void {
    const { store } = this;
    if (!store.places) return;
    const net = this.w.net();
    this.stepHold(me, interactHeld, dt);
    this.stepFlash(me, dt);
    this.behindSec -= dt;
    this.withSec = Boolean(this.state.shared) === net.peers.size > 0 ? 0 : this.withSec + dt;
    if (this.withSec > TOGETHER_SEC && net.isHost) this.state.shared = net.peers.size > 0;
    this.askSec -= dt;
    if (this.askSec <= 0 && store.nearby(me.pos, 60)) {
      this.askSec = 0.1;
      this.cover(me);
      // pushed open from inside: the chain gives, so nobody is ever shut in
      if (store.chainOn && this.outer.some((d) => d.def.id === this.chainedDoor && d.open > 0.2)) this.ask({ do: 'chain' });
    }
    this.stepBags(me, cars);
    if (net.isHost) {
      if (store.step(dt, { ...this.crewWorld(me), ...this.clock() })) this.w.bell({ ...store.places.lock, y: 0 });
      this.send(dt);
    } else store.follow(dt);
    this.stepJammer(me);
    this.takeGrants(me);
    this.recover(me, dt);
    this.syncAgents(dt, net.isHost);
    this.stepDoors();
    this.announce(me);
    this.save(dt);
  }

  private get chainedDoor(): string | null { return this.store.def.chains[this.state.plan.chained].doorId; }

  private stepDoors(): void {
    const { closed, gate, outer } = this.state;
    for (const d of this.outer) d.locked = closed > 0 || (this.store.chainOn && d.def.id === this.chainedDoor);
    if (gate.open && this.gate) pressDoor(this.gate, 0.3);
    if (outer && this.vaultDoor) {
      this.vaultDoor.to = this.wants(outer.way);
      this.vaultDoor.slams = outer.slam !== null;
    }
    this.moveSolids();
  }

  /** How far the outer door stands open */
  private wants(way: 'open' | 'shut' | 'ajar'): number { return way === 'open' ? 1 : way === 'ajar' ? BLAST_DOOR.ajar : 0; }

  /** The flashbang has you on the floor; then you are under arrest */
  private stepFlash(me: AgentState, dt: number): void {
    if (!this.flash) return;
    Object.assign(me, { pos: { ...this.flash.at }, vel: { x: 0, y: 0, z: 0 } });
    if ((this.flash.sec -= dt) > 0) return;
    this.flash = null;
    if (me.alive) this.w.arrested(me);
  }

  /** The grille lies over the roof hatch: chained today, or closed */
  get hatchShut(): boolean { return this.state.closed > 0 || (this.store.chainOn && this.state.plan.chained === 'roof'); }

  private moveSolids(): void {
    const { places, def } = this.store;
    if (!places) return;
    const open = this.vaultDoor?.open ?? 0, swinging = Boolean(this.vaultDoor && this.vaultDoor.open !== this.vaultDoor.to), key = `${open}|${swinging}|${this.hatchShut}`;
    if (key === this.solidKey) return;
    this.solidKey = key;
    const { roof } = places.chains, box = (id: string, x: number, z: number, half: number, minY: number, maxY: number): SolidBox =>
      ({ id: `${def.id}_${id}`, minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, minY, maxY });
    this.solids = this.hatchShut ? [box('hatch_grille', roof.x, roof.z, 1.45, roof.y, roof.y + 1.7)] : [];
    // while it swings the leaf pushes nobody about: it could shove them into the corner behind it
    if (!this.vaultDoor || (swinging && open > 0.03 && open < 0.97)) return;
    const turn = BLAST_DOOR.shut + (BLAST_DOOR.open - BLAST_DOOR.shut) * open, { x, z } = this.vaultDoor.def;
    for (let r = 0.25; r < BLAST_DOOR.width; r += 0.32) {
      this.solids.push(box(`leaf_${r}`, x + BLAST_DOOR.hingeX + Math.cos(turn) * r, z - BLAST_DOOR.hingeOut - Math.sin(turn) * r, 0.16, places.lock.y, places.lock.y + 3));
    }
  }

  private mine(item: ItemEntity): HeistLoot | null {
    const l = item.heistLoot, s = this.state;
    return l && !item.consumed && l.heist === this.id && l.epoch === s.epoch && l.visit === s.visit ? l : null;
  }

  /** Bags of this robbery: set down in the building or its yard they are everyone's, and once the bell rings none is clean */
  private stepBags(me: AgentState, cars: readonly VehicleState[]): void {
    const { state: s, store } = this;
    for (const it of this.w.items()) {
      const l = this.mine(it);
      if (!l) continue;
      if (store.rang) l.rang = true;
      if (s.bags.some((b) => b.loot === l.loot)) { // an older save's copy of a bag that lies here for everyone
        it.consumed = true;
        const slot = me.slots.indexOf(it.id);
        if (slot >= 0) me.slots[slot] = null;
        for (const car of cars) if (car.trunkSlots.includes(it.id)) car.trunkSlots = car.trunkSlots.filter((id) => id !== it.id);
        continue;
      }
      const held = it.holderId || it.inVehicleTrunkId;
      if (!held && it.grounded && s.closed <= 0 && store.holdsBag(it.pos)) {
        it.consumed = true;
        this.ask({ do: 'drop', i: l.loot, pos: { ...it.pos } });
      }
    }
    if (this.carriedOut === s.visit || store.holdsBag(me.pos) || !this.carrying(me, cars)) return;
    this.carriedOut = s.visit;
    if (!store.rang) this.w.say('Clean so far! Cash in before any alarm rings there and each bag pays 20% more.', 'success');
  }

  /** Has a bag of this robbery in hand, or in the car they are in */
  private carrying(me: AgentState, cars: readonly VehicleState[]): boolean {
    const car = cars.find((c) => c.id === me.vehicleId);
    return this.w.items().some((it) => this.mine(it) && (me.slots.includes(it.id) || car?.trunkSlots.includes(it.id)));
  }

  private takeGrants(me: AgentState): void {
    const id = this.w.net().peerId, { store, state: s } = this;
    for (const g of [...s.grants]) {
      if (g.seq <= this.lastGrant) continue;
      this.lastGrant = g.seq;
      if (g.to !== id || this.takeJammer(me, g) || this.takeParts(g)) continue;
      if (g.kind === 'loot') {
        const def = store.loot(g.value);
        const bag = createItem(def.heavy ? 'vault_duffel' : 'jewelry_bag', { x: me.pos.x, y: me.pos.y + 0.5, z: me.pos.z });
        bag.value = def.value;
        bag.label = `${def.name} · ${money(def.value)}`;
        bag.heistLoot = { heist: this.id, epoch: s.epoch, visit: s.visit, loot: g.value, ...(store.rang ? { rang: true } : {}) };
        this.w.items().push(bag);
        if (!giveItemToAgent(me, bag)) continue; // it lands at your feet
        me.activeSlot = me.slots.indexOf(bag.id);
        this.w.say(`${def.best ? 'The best prize in here! ' : ''}${bag.label}: load it in a vehicle and take it to your Hideout`, 'gold');
      } else if (g.kind === 'flash') {
        if (!me.alive || me.vehicleId) continue;
        this.hold = null;
        this.flash = { sec: VAULT.flashSec, at: { ...me.pos } };
        this.w.say('Flashbang! The police have opened the vault.', 'alert');
      } else if (g.kind === 'told') this.w.say('Staff only! Leave now, or security walks you out.', 'alert');
      else if (g.kind === 'out') {
        const out = store.places!.shownOut;
        if (!me.alive || me.vehicleId || !store.offLimits(me.pos)) continue;
        Object.assign(me, { pos: { x: out.x, y: out.y, z: out.z }, vel: { x: 0, y: 0, z: 0 }, yaw: out.yaw });
        this.hold = null;
        this.w.say(`Security walked you back out front. Staff rooms are off limits.`, 'info');
      } else if (g.kind === 'hit' || g.kind === 'seen') this.takeHit(me, g);
    }
  }

  private facts() {
    const s = this.state;
    return {
      visit: s.visit, stage: this.store.stage as string, key: s.key, cut: s.alarm.cut, wrong: wrongSnips(s.alarm), jam: s.alarm.jams ?? 0, jamming: jamOn(s.alarm), dead: s.alarm.jam?.calls ?? 0, drillJam: Boolean(s.drill?.jammed), breakerOff: Boolean(s.breaker?.off), guards: s.crew.filter((n) => n.role === 'guard' && !n.pose).length, open: s.gate.open,
      way: s.outer?.way, slammed: s.outer ? s.outer.slam !== null : false, broken: Boolean(s.outer?.broken), pulling: s.outer ? s.outer.release !== null : false, raided: Boolean(s.outer?.raided), closed: s.closed > 0, officers: s.crew.filter((n) => n.role === 'officer').map((n) => n.id).length, chain: s.chainOff, drilling: s.drill?.on,
    };
  }

  /** Tells whoever is near what just changed */
  private announce(me: AgentState): void {
    const now = this.facts(), was = this.told, { def } = this.store, say = this.w.say;
    this.told = now;
    if (now.visit !== was.visit || !this.store.nearby(me.pos, 70)) return;
    if (now.key && !was.key) say('You have the key to the bar door.', 'success');
    if (now.wrong > was.wrong) say(`${CLUES.wire}! ${Math.ceil(this.state.alarm.run.alarmGraceSec)} s until the police are called`, 'alert');
    else if (now.stage !== was.stage && now.stage === 'alarm_delay') say(`${CLUES[this.state.alarm.why]}! ${Math.ceil(this.state.alarm.run.alarmGraceSec)} s until the police are called`, 'alert');
    if (now.stage !== was.stage && now.stage === 'loud') say(this.state.alarm.why === 'called' ? `${CLUES.called}! They are on their way. You can still finish the job.` : 'ALARM! The police are on their way. You can still finish the job.', 'alert');
    if (now.cut && !was.cut) say('Alarm wires cut. No call will go out.', 'success');
    if (was.stage === 'alarm_delay' && now.stage === 'quiet' && !now.cut && !now.closed) say('The jammer wiped the warning. Nobody was called.', 'success');
    if (now.jam > was.jam) say(`Alarm Jammer: ${this.state.alarm.jam?.warm ? `starts in ${Math.ceil(this.state.alarm.jam.warm)} s, then ` : ''}no call gets out for ${Math.ceil(this.state.alarm.jam?.on ?? 0)} s`, 'gold');
    if (now.dead > was.dead) say('Somebody tried to call the police. The line was dead.', 'success');
    if (was.jamming && !now.jamming) say('The Alarm Jammer has stopped. Pick it up before you go.', 'alert');
    if (now.chain && !was.chain && now.stage !== 'loud') say('The chain is off.', 'success');
    if (now.drillJam && !was.drillJam) say(strain(this.state.drill?.heat ?? 0, this.state.drill?.part) > 0 ? 'Pushed too hard: the drill has jammed!' : 'The drill has jammed!', 'alert');
    if (now.breakerOff && !was.breakerOff) say(now.guards ? 'The breaker is off. The nearest guard is going to look.' : 'The breaker is off, but there is no guard left to come.', now.guards ? 'success' : 'info');
    if (was.breakerOff && !now.breakerOff) say(breakerLocked(this.state.breaker) ? 'The guard put the power back on and locked the box.' : 'The guard put the power back on.', 'info');
    if (was.drilling && !now.drilling && !now.closed && (was.drilling === 'gate' ? !now.open : now.way === 'shut')) say('The police pulled the drill off. What it has cut stays cut.', 'alert');
    if (now.open && !was.open) say('The bar door is open.', 'success');
    const inVault = this.store.inVault(me.pos);
    if (now.slammed && !was.slammed) say(inVault ? `The ${def.room} door slammed shut on you! Pull the red emergency release next to it.` : `The ${def.room} door has slammed shut! It has to be drilled now.`, 'alert');
    if (now.pulling && !was.pulling) say(`Emergency release pulled: the door opens in ${VAULT.releaseSec} s`, 'gold');
    if (now.broken && !was.broken) say(`The ${def.room} door is drilled through. It can't lock any more.`, 'success');
    if (now.way === 'ajar' && was.way === 'shut') say(now.raided ? 'The police have the vault door open.' : 'The door is open a gap: enough to slip out.', now.raided ? 'alert' : 'success');
    if (now.officers > was.officers) say(`${now.officers} officers are coming in.`, 'alert');
    if (now.closed && !was.closed) say(`The ${def.name} has closed. It reopens in 10 minutes.`, 'info');
  }

  /** The next step, for whoever is in there or in its yard */
  objective(me: AgentState): HeistStep | null {
    const { store, state: s } = this, { def, places } = store;
    if (!places || !me.alive) return null;
    if (!store.inside(me.pos) && !store.robbed && this.atChain(me)) {
      return { title: def.name.toUpperCase(), main: `The ${def.chains[s.plan.chained].name} is chained shut`, sub: 'Try another way in, or cut the chain with Wire Cutters', alert: false };
    }
    if (!store.holdsBag(me.pos)) return this.outside(me);
    const { gate, outer } = s, title = def.name.toUpperCase();
    const step = (main: string, sub = '', alert = store.ringing): HeistStep => ({ title, main, sub, alert });
    if (s.closed > 0) return step(`Closed. Opens again in ${clock(s.closed)}`, '', false);
    if (outer && this.caught(me)) {
      if (outer.release !== null) return step(`The door opens in ${store.releaseLeft} s`, store.ringing ? 'Be ready: the police are gathering outside' : '');
      return step('Pull the red emergency release next to the door', store.ringing ? 'A friend can drill from outside. The police open it too, and arrest you.' : '');
    }
    if (outer?.way === 'ajar' && store.ringing && store.inVault(me.pos)) return step('Slip out through the gap in the door', 'The police are gathering outside. The longer you stay, the more of them.');
    const bags = `${store.left} ${store.left === 1 ? 'bag' : 'bags'} left`;
    const inHand = this.w.items().some((it) => this.mine(it) && me.slots.includes(it.id));
    if (inHand) return step('Carry it out to a vehicle in the yard', `Back for more, or drive off: ${bags}`);
    if (!store.left && gate.open && !s.partsTaken) return step('Take the Precision Parts', 'For your Workbench: they need no free hand');
    if (!store.left) return step(s.bags.length ? 'Pick up the loose bags' : 'All bags are out: get to your Hideout');
    if (s.drill) return step(s.drill.jammed ? 'Restart the drill' : `Keep the drill running: ${store.drillLeft} s`, 'Guards and police will try to stop it');
    const noDrill = !me.utilityBelt.drill ? 'You have none with you. Order one on your laptop.' : this.w.drillInUse?.() ? 'Yours is still at work on another door or safe.' : '';
    if (store.outerShut) {
      return outer!.slam !== null || store.robbed ? step(`Fix a Thermal Vault Drill to the ${def.room} door`, noDrill)
        : step(`The ${def.room} is shut until ${clock12(def.outer!.opens)}`, `Come back then, or drill its door${noDrill ? '' : ': you have a drill with you'}`, false);
    }
    const quieter = !s.alarm.cut && !store.ringing ? `Quieter: cut the alarm first, in the ${def.alarms.map((a) => a.where).join(' or the ')}` : '';
    if (gate.open) return step(`Take what you can carry: ${bags}`, outer && !outer.broken && outer.way === 'open' && !store.ringing && !s.alarm.cut ? 'An alarm would slam the vault door behind you' : 'One bag is enough to go');
    if (s.key) return step('Unlock the bar door with the key', quieter);
    if (store.ringing || gate.drilled > 0 || !s.plan.keeper) {
      if (store.robbed || me.masked) return step(`Fix a Thermal Vault Drill to the bar door${gate.drilled > 0 ? ` (${Math.round(gate.drilled / DRILL.gate.sec * 100)}% done)` : ''}`, noDrill || quieter);
    }
    const who = `${/^[AEIOU]/.test(def.keyGuard) ? 'an' : 'a'} ${def.keyGuard}`;
    if (!me.masked && !store.robbed) return step('Look around: who has the bar door key today?', `${who[0].toUpperCase()}${who.slice(1)} has it on their belt, but isn't on duty every day. No mask needed to look.`, false);
    return step(`Lift the bar door key off the ${def.keyGuard}, or drill the door`, quieter);
  }

  private atChain(me: AgentState): boolean {
    const at = this.store.places!.chains[this.state.plan.chained];
    return this.store.chainOn && Math.hypot(at.x - me.pos.x, at.z - me.pos.z) < 6 && Math.abs(at.y - me.pos.y) < 2;
  }

  /** Out in the street with a robbery still going on */
  private outside(me: AgentState): HeistStep | null {
    const { store, state: s } = this, title = store.def.name.toUpperCase();
    if (s.closed > 0 || !store.nearby(me.pos, 60)) return null;
    const step = (main: string, sub: string): HeistStep => ({ title, main, sub, alert: store.ringing });
    if (this.w.items().some((it) => this.mine(it) && me.slots.includes(it.id))) return step('Get the bag to your Hideout', 'It pays when you bring it there');
    if (!store.robbed) return null;
    const left = `${store.left} ${store.left === 1 ? 'bag' : 'bags'} left inside`;
    if (!store.left) return step('All bags are out: get to your Hideout', '');
    return store.ringing ? step('Get away from the police, or go back in', left) : step('Go back in and finish the job', left);
  }
}

/** The vaults together, as the simulation meets them */
export class VaultRobberies {
  readonly all: VaultRobbery[];
  /** Whether a door or a grille has moved since the walls were last put together */
  private built: SolidBox[][] = [];

  constructor(private readonly w: RobberyWorld) {
    this.all = VAULT_IDS.map((id) => new VaultRobbery(w, id));
  }

  private get(id: VaultId) { return this.all.find((v) => v.id === id); }
  reset(): void { for (const v of this.all) v.reset(); }
  states(): VaultState[] { return this.all.map((v) => v.state); }
  onState(state: VaultState): void { this.get(state.id)?.onState(state); }
  onAct(from: string, id: VaultId, act: VaultAct): void { this.get(id)?.onAct(from, act); }
  press(me: AgentState): boolean { return this.all.some((v) => v.press(me)); }
  prompt(me: AgentState): string | null { return this.first((v) => v.prompt(me)); }
  get holding() { return this.first((v) => v.holding); }
  get pushing(): boolean { return this.all.some((v) => v.pushing); }
  gauge(me: AgentState) { return this.first((v) => v.gauge(me)); }
  /** Whoever stands dazzled in a vault: 1 at the bang, 0 when it is over */
  get flash(): number { return this.first((v) => v.flash && v.flash.sec / VAULT.flashSec) ?? 0; }
  policeCalled(at: Vec3): void { for (const v of this.all) v.policeCalled(at); }
  timer(me: AgentState) { return this.first((v) => v.timer(me), me); }
  objective(me: AgentState): HeistStep | null { return this.first((v) => v.objective(me), me); }
  get drillOut(): boolean { return this.all.some((v) => v.drillOut); }
  fired(muzzle: Vec3, suppressed: boolean): void { for (const v of this.all) v.fired(muzzle, suppressed); }
  hurtCrew(target: AgentState, damage: number): boolean { return this.all.some((v) => v.hurtCrew(target, damage)); }
  step(me: AgentState, cars: readonly VehicleState[], interactHeld: boolean, dt: number): void { for (const v of this.all) v.step(me, cars, interactHeld, dt); }

  /** `near`: the place closest to this player answers first, so two robberies at once don't mix up */
  private first<T>(of: (v: VaultRobbery) => T | null, near?: AgentState): T | null {
    const far = ({ store: { places } }: VaultRobbery) => (places && near ? Math.hypot(places.center.x - near.pos.x, places.center.z - near.pos.z) : 0);
    for (const v of near ? [...this.all].sort((a, b) => far(a) - far(b)) : this.all) { const found = of(v); if (found !== null) return found; }
    return null;
  }

  solids(): SolidBox[] { return (this.built = this.all.map((v) => v.solids)).flat(); }
  get solidsMoved(): boolean { return this.all.some((v, i) => v.solids !== this.built[i]); }

  /** A heavy bag in your hands slows you more than any other load */
  pace(me: AgentState): number | null {
    return this.w.items().some((it) => it.heistLoot && it.kind === 'vault_duffel' && me.slots.includes(it.id)) ? VAULT.heavyPace : null;
  }

  /** What a bag pays at your Hideout, once: a fifth more if its robbery's alarm never went out. Null for goods of any other kind. */
  cashIn(it: ItemEntity): { value: number; note: string } | null {
    const l = it.heistLoot;
    if (!l) return null;
    const c = this.w.career(), book = c.vaultHeists ??= { states: {}, paid: [] }, key = `${l.heist}:${l.epoch}:${l.visit}:${l.loot}`;
    if (book.paid.includes(key)) return { value: 0, note: ' You had already cashed this bag in.' };
    book.paid = [...book.paid, key].slice(-KEEP_PAID);
    if (l.rang) return { value: it.value, note: '' };
    const value = Math.round(it.value * VAULT.cleanBonus);
    this.w.say(`QUIET RUN! No alarm rang: ${money(value - it.value)} of that is your 20% bonus.`, 'gold');
    return { value, note: '' };
  }
}
