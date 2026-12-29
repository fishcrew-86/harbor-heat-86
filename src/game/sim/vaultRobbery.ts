import { BLAST_DOOR, VAULT, VAULT_IDS, type VaultId } from '../data/vaultHeist';
import type { AgentState, ItemEntity, Vec3, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { pressDoor, type DoorState } from './doors';
import { createItem, giveItemToAgent } from './itemSystem';
import type { SolidBox } from './math';
import { RobberyBase, type RobberyWorld } from './robberyBase';
import { newVault, VaultHeist, type HeistLoot, type VaultAct, type VaultClue, type VaultJob, type VaultState } from './vaultHeist';

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const CLUES: Record<VaultClue, string> = {
  seen: 'You were seen', door: 'A guard found the open door', drill: 'A guard found the drill', noise: 'Someone heard a shot',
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
  private carriedOut = -1;
  /** The street and yard doors, which lock while the place is closed */
  private readonly outer: DoorState[];
  readonly vaultDoor: DoorState | undefined;
  private solidKey = '';
  /** What the robbery puts in the way: the blast door's leaf, and the grille over the roof hatch */
  solids: SolidBox[] = [];

  constructor(w: RobberyWorld, readonly id: VaultId) {
    super(w, new VaultHeist(id, w.city, w.random));
    this.told = this.facts();
    const { buildingId, doorId } = this.store.def;
    this.outer = w.doors.filter(({ def }) => def.kind === 'swing' && def.id.startsWith(`${buildingId}_door_`));
    this.vaultDoor = w.doors.find(({ def }) => def.id === doorId);
    this.moveSolids();
  }

  reset(): void {
    this.hold = null;
    this.sinceHurt = Infinity;
    if (this.w.net().peers.size) return; // friends are still in it
    const saved = this.w.career().vaultHeists?.states?.[this.id], { store } = this;
    if (saved && saved.state?.taken?.length === store.def.loot.length && saved.state.plan) store.restore(saved.state, this.w.net().peerId, saved.drill);
    else {
      const { seed, epoch, visit, rev, plan } = this.state;
      store.state = newVault(store.def, store.places, seed, epoch, visit, plan, rev);
      store.restock();
    }
    this.lastGrant = this.state.nextGrant - 1;
    this.savedAs = this.stamp();
    this.told = this.facts();
  }

  /** What a reload must not undo */
  private stamp(): string {
    const s = this.state;
    return JSON.stringify([s.epoch, s.visit, s.card, s.chainOff, s.door.open, s.door.sealed, s.taken, s.drill, s.alarm.cut, this.store.stage, s.closed > 0, s.bags.length, s.crew.map((n) => n.pose)]);
  }

  private save(dt: number): void {
    this.saveSec += dt;
    const due = this.saveSec > 10 && (this.store.robbed || this.state.closed > 0);
    const stamp = this.saveSec > 0.5 || due ? this.stamp() : this.savedAs;
    if (stamp === this.savedAs && !due) return;
    this.saveSec = 0;
    this.savedAs = stamp;
    const c = this.w.career();
    c.vaultHeists ??= { states: {}, paid: [] };
    c.vaultHeists.states[this.id] = { state: { ...structuredClone(this.state), grants: [] }, drill: this.drillOut };
    saveCareerToStorage(c);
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
    if (!me.alive || me.vehicleId || !this.store.nearby(me.pos, 40)) return null;
    const { drill, cutters } = me.utilityBelt;
    return this.store.jobAt({ pos: me.pos, yaw: me.yaw, masked: me.masked, belt: { drill: drill && !this.w.drillInUse?.(), cutters }, handsFull: this.handsFull(me) });
  }

  /** Your drill is on this door */
  get drillOut(): boolean { return this.state.drill?.by === this.w.net().peerId; }

  /** The clock that matters most to anyone close by */
  timer(me: AgentState): { label: string; sec: number } | null {
    if (!this.store.nearby(me.pos, 60)) return null;
    if (this.store.stage === 'alarm_delay') return { label: 'ALARM IN', sec: this.state.alarm.run.alarmGraceSec };
    const { left } = this.state.door;
    return left === null ? null : { label: `${this.store.def.room.toUpperCase()} SHUTS IN`, sec: left };
  }

  fired(muzzle: Vec3, suppressed: boolean): void {
    if (!suppressed && this.store.nearby(muzzle, 30)) this.ask({ do: 'noise', pos: muzzle });
  }

  step(me: AgentState, cars: readonly VehicleState[], interactHeld: boolean, dt: number): void {
    const { store } = this;
    if (!store.places) return;
    const net = this.w.net();
    this.stepHold(me, interactHeld, dt);
    this.behindSec -= dt;
    this.withSec = Boolean(this.state.shared) === net.peers.size > 0 ? 0 : this.withSec + dt;
    if (this.withSec > TOGETHER_SEC && net.isHost) this.state.shared = net.peers.size > 0;
    this.askSec -= dt;
    if (this.askSec <= 0 && store.nearby(me.pos, 60)) {
      this.askSec = 0.1;
      if (store.stage === 'alarm_delay' && !this.state.alarm.jammed && me.utilityBelt.jammer) this.ask({ do: 'jam' });
      this.cover(me);
      // pushed open from inside: the chain gives, so nobody is ever shut in
      if (store.chainOn && this.outer.some((d) => d.def.id === this.chainedDoor && d.open > 0.2)) this.ask({ do: 'chain' });
    }
    this.stepBags(me, cars);
    if (net.isHost) {
      if (store.step(dt, this.crewWorld(me))) this.w.bell({ ...store.places.lock, y: 0 });
      this.send(dt);
    } else store.follow(dt);
    this.takeGrants(me);
    this.recover(me, dt);
    this.syncAgents(dt, net.isHost);
    this.stepDoors();
    this.announce(me);
    this.save(dt);
  }

  private get chainedDoor(): string | null { return this.store.def.chains[this.state.plan.chained].doorId; }

  private stepDoors(): void {
    const { closed, door } = this.state;
    for (const d of this.outer) d.locked = closed > 0 || (this.store.chainOn && d.def.id === this.chainedDoor);
    if (door.open && this.vaultDoor) pressDoor(this.vaultDoor, 0.3);
    this.moveSolids();
  }

  /** The grille lies over the roof hatch: chained tonight, or closed */
  get hatchShut(): boolean { return this.state.closed > 0 || (this.store.chainOn && this.state.plan.chained === 'roof'); }

  private moveSolids(): void {
    const { places, def } = this.store;
    if (!places) return;
    const open = this.vaultDoor?.open ?? 0, key = `${open}|${this.hatchShut}`;
    if (key === this.solidKey) return;
    this.solidKey = key;
    const { roof } = places.chains, box = (id: string, x: number, z: number, half: number, minY: number, maxY: number): SolidBox =>
      ({ id: `${def.id}_${id}`, minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half, minY, maxY });
    this.solids = this.hatchShut ? [box('hatch_grille', roof.x, roof.z, 1.45, roof.y, roof.y + 1.7)] : [];
    // while it swings the leaf pushes nobody about: it could shove them into the corner behind it
    if (this.id !== 'casino' || (open > 0.03 && open < 0.97)) return;
    const turn = BLAST_DOOR.shut + (BLAST_DOOR.open - BLAST_DOOR.shut) * open, { x, z } = this.vaultDoor!.def;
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

  /** Has a bag from tonight in hand, or in the car they are in */
  private carrying(me: AgentState, cars: readonly VehicleState[]): boolean {
    const car = cars.find((c) => c.id === me.vehicleId);
    return this.w.items().some((it) => this.mine(it) && (me.slots.includes(it.id) || car?.trunkSlots.includes(it.id)));
  }

  private takeGrants(me: AgentState): void {
    const id = this.w.net().peerId, { store, state: s } = this;
    for (const g of [...s.grants]) {
      if (g.seq <= this.lastGrant) continue;
      this.lastGrant = g.seq;
      if (g.to !== id) continue;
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
      visit: s.visit, stage: this.store.stage as string, card: s.card, cut: s.alarm.cut, jam: s.alarm.jammed, drillJam: Boolean(s.drill?.jammed), open: s.door.open, sealed: s.door.sealed,
      lock: s.door.left !== null, closed: s.closed > 0, officers: s.crew.filter((n) => n.role === 'officer').map((n) => n.id).length, chain: s.chainOff, pulled: Boolean(s.drill),
    };
  }

  /** Tells whoever is near what just changed */
  private announce(me: AgentState): void {
    const now = this.facts(), was = this.told, { def } = this.store, say = this.w.say;
    this.told = now;
    if (now.visit !== was.visit || !this.store.nearby(me.pos, 70)) return;
    if (now.card && !was.card) say(`You have the ${def.room} keycard.`, 'success');
    if (now.stage !== was.stage && now.stage === 'alarm_delay') say(`${CLUES[this.state.alarm.why]}! ${VAULT.warningSec} s until the police are called`, 'alert');
    if (now.stage !== was.stage && now.stage === 'loud') say('ALARM! The police are on their way. You can still finish the job.', 'alert');
    if (now.cut && !was.cut) say('Alarm wires cut. No call will go out.', 'success');
    if (now.jam && !was.jam) say(`Alarm Jammer: ${VAULT.jammerSec} s more before the call goes out`, 'gold');
    if (now.chain && !was.chain && now.stage !== 'loud') say('The chain is off.', 'success');
    if (now.drillJam && !was.drillJam) say('The drill has jammed!', 'alert');
    if (was.pulled && !now.pulled && !now.open && !now.closed) say('The police pulled the drill off. What it has cut stays cut.', 'alert');
    if (now.open && !was.open) say(`The ${def.room} is open.`, 'success');
    if (now.lock && !was.lock) say(`Time lock! The ${def.room} door shuts in ${VAULT.timeLockSec} s. From inside it always opens.`, 'alert');
    if (now.sealed && !was.sealed) say(`The time lock has shut the ${def.room}. A drill can open it again.`, 'alert');
    if (now.officers > was.officers) say(`${now.officers} officers are coming in.`, 'alert');
    if (now.closed && !was.closed) say(`The ${def.name} has closed. It reopens in 10 minutes.`, 'info');
  }

  /** The next step, for whoever is in there or in its yard */
  objective(me: AgentState): HeistStep | null {
    const { store, state: s } = this, { def, places } = store;
    if (!places || !me.alive) return null;
    if (!store.inside(me.pos) && !store.robbed && this.atChain(me)) {
      return { title: def.name.toUpperCase(), main: `The ${def.chains[s.plan.chained].name} is chained shut tonight`, sub: 'Try another way in, or cut the chain with Wire Cutters', alert: false };
    }
    if (!store.holdsBag(me.pos)) return this.outside(me);
    const { door, plan } = s, title = def.name.toUpperCase();
    const step = (main: string, sub = '', alert = store.ringing): HeistStep => ({ title, main, sub, alert });
    if (s.closed > 0) return step(`Closed. Opens again in ${clock(s.closed)}`, '', false);
    const bags = `${store.left} ${store.left === 1 ? 'bag' : 'bags'} left`;
    const inHand = this.w.items().some((it) => this.mine(it) && me.slots.includes(it.id));
    if (inHand) return step('Carry it out to a vehicle in the yard', `Back for more, or drive off: ${bags}`);
    if (door.open && store.left) return step(`Take what you can carry: ${bags}`, store.ringing ? 'The door shuts soon. One bag is enough to go.' : 'One bag is enough to go');
    if (!store.left) return step(s.bags.length ? 'Pick up the loose bags' : 'All bags are out: get to your Hideout');
    if (s.drill) return step(s.drill.jammed ? 'Restart the drill' : `Keep the drill running: ${Math.ceil(VAULT.drillSec - door.drilled)} s`, 'Guards and police will try to stop it');
    if (door.sealed || (!s.card && me.utilityBelt.drill && (store.ringing || door.drilled > 0))) return step(`Fix a Thermal Vault Drill to the ${def.room} door`, !me.utilityBelt.drill ? 'You have none with you. Order one on your laptop.' : this.w.drillInUse?.() ? 'Yours is still at work on another door or safe.' : '');
    if (s.card) return step(`Open the ${def.room} with the keycard`, !s.alarm.cut && !store.ringing ? `Quieter: cut the alarm first, in the ${def.alarms.map((a) => a.where).join(' or the ')}` : '');
    const where = [...def.cards.map((c) => c.where), "a guard's belt"];
    if (!me.masked && !store.robbed) return step(`Look around for the ${def.room} keycard`, `It is in the ${where.slice(0, -1).join(', ')} or on ${where[where.length - 1]}. No mask needed to look.`, false);
    return step(`Find the ${def.room} keycard, or drill the door`, `Keycard: ${where.join(', ')}`);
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
  get progress(): number | null { return this.first((v) => v.progress); }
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
    this.w.say(`CLEAN JOB! No alarm rang: ${money(value - it.value)} of that is your 20% bonus.`, 'gold');
    return { value, note: '' };
  }
}
