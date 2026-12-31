import { GARBAGE_BINS, type GarbageBinDef } from '../data/garbageRoute';
import { CELL_HALF, cellDoorId } from '../data/policeStation';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, PlayerInput, Vec3, VehicleState } from '../data/types';
import { bankFrozen, cleanFunds, saveCareerToStorage } from '../modes/economy';
import { atCellDoor, BREAK_OUT, BreakOut } from './breakOut';
import { BUST_CARD_SEC } from './bustPenalty';
import { pressDoor } from './doors';
import { allCollectableLitter, type CollectableLitter } from './garbageHustle';
import type { PeerStatePacket } from '../net/roomSync';
import { distXZ, getContainingInteriorBuilding } from './math';
import type { GameSimulation } from './simulation';

/**
 * Under arrest (#804). You wake up in a cell and pay a bond, do community service, or wait for a friend to break you
 * out (breakOut.ts). Service is one full bag of litter, dropped in a city bin. Until it is done the police hold your vehicle keys and your Bank account, and you wear an
 * orange vest. The litter is whatever lies in town: you look for it yourself, and friends can put theirs in your bag.
 * It all hangs on `career.custody`, so a reload, a dropped connection or going down can't open the cell or lose the way out.
 */
/** More than a hospital bill, so being shot is never the cheap way out of an arrest */
export const BOND_MIN = 1000;
/** Pieces of litter in a full service bag */
export const SERVICE_LITTER = 6;
export const SERVICE_PIN = 'COMMUNITY SERVICE';
const PICK_SEC = 1.2;
const CARD_AFTER_SEC = 2;
const PICK_REACH = 2.6;
const BIN_REACH = 3.4;
/** A friend this close to you puts what they pick up in your bag (m) */
export const HELP_RANGE = 40;
/** Room for the delay when a friend says what they picked up (m) */
const HELP_SLACK = 5;
/** The key you were pressing when they got you doesn't choose for you */
const THINK_SEC = 0.8;
const CELLS = [1, 2, 3];
/** What turns up in the litter, now and then */
const FINDS = [
  'a mixtape marked "DO NOT PLAY"', 'half a set of false teeth', 'a parking ticket from 1974', 'a love letter to a parking meter',
  'one roller skate', 'a lottery ticket, one number off', 'a business card: "Definitely Not A Fence"', 'a sandwich, still warm',
  'a map to a treasure, minus the treasure', 'a left shoe. The right one is out there somewhere', 'your own wanted poster. Bad photo',
  'a police whistle. Best leave it', 'a fortune cookie: "Crime does not pay well"', 'a leg warmer. Just the one',
];
const usd = (n: number): string => `$${n.toLocaleString()}`;

/** What it costs to walk out: the old fine for your Heat and what they found on you, and never less than the floor */
export const bondFor = (fine: number): number => Math.max(BOND_MIN, Math.round(fine));

/** Your vehicles won't start for you: the police have the keys */
export const keysHeld = (c: CareerEconomyState): boolean => Boolean(c.custody?.service);

/** Wallet first, then the Bank. Null, and nothing changes, when the two together fall short. */
export function payBond(c: CareerEconomyState, bond: number): string | null {
  if (cleanFunds(c) < bond) return null;
  const wallet = Math.min(c.cleanCash, bond);
  c.cleanCash -= wallet;
  c.bankCash -= bond - wallet;
  return wallet === bond ? 'your Wallet' : wallet ? 'your Wallet and Bank' : 'your Bank';
}

/** For the screen and the map */
export type CustodyView =
  | { stage: 'cell'; bond: number; wallet: number; bank: number; frozen: boolean; funds: number; canPay: boolean; crew: string[]; waiting: boolean; atDoor: string | null }
  | { stage: 'service'; picked: number; needed: number; bin: { name: string; away: number; x: number; z: number } | null };

export class CustodyDesk {
  /** 0 to 1 while you hold [E] at a piece of litter */
  picking: { id: string; sec: number; friend: string | null } | null = null;
  private think = 0;
  private litter: CollectableLitter[] | null = null;

  /** Friends have been asked to break you out */
  private waiting = false;
  readonly breakOut: BreakOut;

  constructor(private readonly sim: GameSimulation) {
    this.breakOut = new BreakOut(sim, (p) => this.cellAt(p.pos));
  }

  reset(): void {
    this.picking = null;
    this.think = 0;
    this.waiting = false;
    this.breakOut.reset();
  }

  /** Behind bars, with nothing decided yet */
  get locked(): boolean {
    return Boolean(this.sim.career.custody?.cell);
  }

  /** Into a cell: an empty one if there is one, else beside whoever is in it */
  arrest(local: AgentState, bond: number, caughtAt: Vec3): void {
    const taken = [...this.sim.roomSync.peers.values()].map((p) => p.pos);
    const n = CELLS.find((k) => !taken.some((p) => this.inCell(k, p))) ?? 1;
    this.sim.career.custody = { ...this.sim.career.custody, cell: { n, bond, caughtAt } };
    this.think = THINK_SEC;
    this.waiting = false;
    this.lockUp(local);
    // still open from whoever left it last
    const door = this.sim.doors.find((d) => d.def.id === cellDoorId(n));
    if (door) door.open = door.hold = 0;
  }

  /** Runs before anything the player does. In a cell all that is left is the bond, the bag and your friends. */
  step(local: AgentState, input: PlayerInput, dt: number): PlayerInput {
    const { career } = this.sim;
    this.openForTheFree(local);
    local.serviceVest = keysHeld(career) && !this.locked;
    const cell = career.custody?.cell;
    if (cell) {
      if (local.vehicleId || !this.inCell(cell.n, local.pos)) this.lockUp(local);
      career.heat = 0;
      if (local.health <= 0) local.health = 100;
      this.sim.policeStop = null;
      this.think = Math.max(0, this.think - dt);
      if (this.think) { /* not yet */ } else if (input.interact) this.pay(local);
      else if (input.drop) this.serve(local);
      else if (input.trade) this.callCrew();
      return {
        ...input, interact: false, interactHeld: false, drop: false, trade: false, enterExitVehicle: false, toggleMask: false, maskHeld: false,
        fireSidearm: false, fireHeld: false, aim: false, recover: false,
      };
    }
    input = this.breakOut.step(local, input, dt);
    if (!career.custody?.service) return this.collect(local, input, dt);
    this.handOverKeys(local);
    this.guide(local);
    return this.collect(local, input, dt);
  }

  private pay(local: AgentState): void {
    const { career, sandbox } = this.sim;
    const { bond, caughtAt } = career.custody!.cell!;
    const from = payBond(career, bond);
    if (!from) {
      sandbox.pushEvent(`You can't cover the ${usd(bond)} bond. Press [G] for community service.`, 'alert');
      return;
    }
    // service still owed from an earlier arrest is not bought off by this bond
    career.custody = career.custody!.service && { service: career.custody!.service };
    this.release(local, caughtAt, `BOND PAID: ${usd(bond)} from ${from}. You're free to go`, 'success');
  }

  private serve(local: AgentState): void {
    const { career } = this.sim;
    const { caughtAt } = career.custody!.cell!;
    career.custody = { service: { picked: 0 } };
    this.release(local, caughtAt, `COMMUNITY SERVICE: find ${SERVICE_LITTER} pieces of litter in the streets, then drop the bag in a bin. Your keys and Bank are held until then`, 'gold');
  }

  /** Friends in town who could come: the ones not behind bars themselves */
  private get crew(): PeerStatePacket[] {
    return [...this.sim.roomSync.peers.values()].filter((p) => !p.jailed);
  }

  /** You sit and wait. The bond and the bag stay open to you. */
  private callCrew(): void {
    const { crew } = this;
    if (this.waiting && crew.length) return;
    this.waiting = crew.length > 0;
    this.sim.sandbox.pushEvent(this.waiting ? `You called ${crew.map((p) => p.name).join(' and ')}. Now you wait.` : 'Nobody from your crew is free to come.', this.waiting ? 'info' : 'alert');
  }

  /** A friend says they opened your cell. It counts while you are locked in and they stand at its door. */
  takeBreakOut(helper: PeerStatePacket | undefined): void {
    const { sim } = this;
    const cell = sim.career.custody?.cell;
    if (!cell || !helper || helper.jailed || helper.inVehicle || helper.riding || !atCellDoor(sim.doors, cell.n, helper.pos, BREAK_OUT.slack)) return;
    // no bond to pay, but service still owed from an earlier arrest is not forgotten
    sim.career.custody = sim.career.custody!.service && { service: sim.career.custody!.service };
    this.waiting = false;
    this.freed(sim.getLocalAgent());
    this.breakOut.wanted('You broke out of the police cells!');
    saveCareerToStorage(sim.career);
    sim.sandbox.pushEvent(`${helper.name} broke you out. Run!`, 'gold');
  }

  /** The door opens, and the card makes way for it: you have had time to read it */
  private freed(local: AgentState): void {
    const { sim } = this;
    this.openForTheFree(local);
    if (sim.bust) sim.bust.atSec = Math.min(sim.bust.atSec, sim.elapsedSec - BUST_CARD_SEC + CARD_AFTER_SEC);
  }

  private release(local: AgentState, caughtAt: Vec3, text: string, tone: 'success' | 'gold'): void {
    const { sim } = this;
    const outside = resolveCityPlacementVec3(sim.city, 'impound_counter');
    const cab = sim.quickCab.call({ city: sim.city, colliders: sim.staticColliders, vehicles: sim.vehicles }, outside, caughtAt);
    this.freed(local);
    saveCareerToStorage(sim.career);
    sim.sandbox.pushEvent(`${text}.${cab ? ' A cab waits outside.' : ''}`, tone);
  }

  /** The door of a cell stands open for as long as a free player is in it, so nobody can be shut in */
  private openForTheFree(local: AgentState): void {
    const free = [...(this.locked ? [] : [local.pos]), ...this.crew.filter((p) => !p.inVehicle).map((p) => p.pos)];
    for (const pos of free) {
      const n = this.cellAt(pos);
      const door = n && this.sim.doors.find((d) => d.def.id === cellDoorId(n));
      if (door) pressDoor(door, 1.5);
    }
  }

  private cellAt(p: Vec3): number | null {
    return CELLS.find((k) => this.inCell(k, p)) ?? null;
  }

  private lockUp(local: AgentState): void {
    const { sim } = this;
    const { n } = sim.career.custody!.cell!;
    const spot = findPlacement(sim.city.sites, sim.city.placements[`police_cell_${n}`])!.node;
    const car = sim.vehicles.find((v) => v.id === local.vehicleId);
    if (car?.driverId === local.id) car.driverId = null;
    // two in one cell stand side by side
    const side = [...sim.roomSync.peers.values()].some((p) => this.inCell(n, p.pos) && Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z) < 0.8) ? 1 : 0;
    const pos = { x: spot.x + side, y: spot.baseY, z: spot.z };
    Object.assign(local, {
      vehicleId: null, pos, vel: { x: 0, y: 0, z: 0 }, yaw: spot.yaw, pitch: 0, grounded: true, lastGroundY: pos.y, health: local.health > 0 ? local.health : 100,
      insideBuildingId: getContainingInteriorBuilding(sim.city, pos)?.id ?? null,
    });
  }

  private inCell(n: number, p: Vec3): boolean {
    const node = findPlacement(this.sim.city.sites, this.sim.city.placements[`police_cell_${n}`])?.node;
    return Boolean(node) && Math.abs(p.x - node!.x) < CELL_HALF.x && Math.abs(p.z - node!.z) < CELL_HALF.z && Math.abs(p.y - node!.baseY) < 3;
  }

  /** A new day in the game starts you at the wheel of your own car: not while they have the keys */
  private handOverKeys(local: AgentState): void {
    const car = this.sim.vehicles.find((v) => v.id === local.vehicleId);
    if (!car || !this.held(car, local)) return;
    this.sim['exitOrEnter'](local);
    if (!local.vehicleId) return;
    local.vehicleId = car.driverId = null;
    local.pos = resolveCityPlacementVec3(this.sim.city, 'hideout_agent_return');
  }

  held(car: VehicleState, local: AgentState): boolean {
    return keysHeld(this.sim.career) && car.isPersonalOwned && car.ownerId === local.id;
  }

  // ---- the bag

  private get allLitter(): CollectableLitter[] {
    return this.litter ??= allCollectableLitter(this.sim.city);
  }

  private get gone(): Set<string> {
    return this.sim['collectedLitterIds'];
  }

  private left(from: { x: number; z: number }): CollectableLitter[] {
    const far = (p: CollectableLitter) => Math.hypot(p.x - from.x, p.z - from.z);
    return this.allLitter.filter((p) => !this.gone.has(p.id)).sort((a, b) => far(a) - far(b));
  }

  private saveLitter(): void {
    const { career } = this.sim;
    career.scoopedLitter = { week: career.week, day: career.day, ids: [...this.gone] };
  }

  private bin(from: { x: number; z: number }): { def: GarbageBinDef; away: number } {
    return GARBAGE_BINS.map((def) => ({ def, away: Math.hypot(def.x - from.x, def.z - from.z) })).sort((a, b) => a.away - b.away)[0];
  }

  /** Six pieces, or fewer on a day the whole town has been picked clean */
  private full(): boolean {
    const service = this.sim.career.custody?.service;
    return Boolean(service) && (service!.picked >= SERVICE_LITTER || this.allLitter.every((p) => this.gone.has(p.id)));
  }

  /** The friend whose bag you would fill: the nearest one on service, unless you owe a bag or carry one of your own */
  private friendToHelp(local: AgentState): PeerStatePacket | null {
    if (this.sim.career.custody || local.slots.some((id) => id && this.sim.items.some((i) => i.id === id && i.kind === 'garbage_bag'))) return null;
    let best: PeerStatePacket | null = null, reach = HELP_RANGE;
    for (const p of this.sim.roomSync.peers.values()) {
      const away = distXZ(p.pos, local.pos);
      if (p.serviceVest && !p.serviceFull && away < reach) [best, reach] = [p, away];
    }
    return best;
  }

  private litterInReach(local: AgentState): CollectableLitter | null {
    if (this.full() || local.vehicleId || !local.alive || local.insideBuildingId || local.pos.y > 1.5) return null;
    const [p] = this.left(local.pos);
    return p && Math.hypot(p.x - local.pos.x, p.z - local.pos.z) < PICK_REACH ? p : null;
  }

  private binInReach(local: AgentState): GarbageBinDef | null {
    if (!this.full() || local.vehicleId || !local.alive || local.pos.y > 1.5) return null;
    const { def, away } = this.bin(local.pos);
    return away < BIN_REACH ? def : null;
  }

  prompt(local: AgentState): string | null {
    if (this.locked) return null;
    const door = this.breakOut.prompt(local);
    if (door) return door;
    const service = this.sim.career.custody?.service;
    const friend = service ? null : this.friendToHelp(local);
    if (!service && !friend) return null;
    if (this.litterInReach(local)) return friend ? `[E] Hold to pick up litter for ${friend.name}` : `[E] Hold to pick up litter (${service!.picked}/${SERVICE_LITTER})`;
    return this.binInReach(local) ? '[E] Drop the bag in the bin' : null;
  }

  /** While holding [E], for the ring every press-and-hold shows (render/holdRing.ts) */
  holdView(): { part: number; left: number; label: string } | null {
    const p = this.picking;
    return this.breakOut.view() ?? (p && { part: Math.min(1, p.sec / PICK_SEC), left: Math.max(0, PICK_SEC - p.sec), label: 'PICKING UP LITTER' });
  }

  private collect(local: AgentState, input: PlayerInput, dt: number): PlayerInput {
    if (this.sim.screens.open) return input;
    if (input.interact && this.binInReach(local)) {
      this.finish(local);
      return { ...input, interact: false };
    }
    const service = this.sim.career.custody?.service;
    const friend = service ? null : this.friendToHelp(local);
    const litter = service || friend ? this.litterInReach(local) : null;
    if (input.interact && litter && this.picking?.id !== litter.id) this.picking = { id: litter.id, sec: 0, friend: friend?.peerId ?? null };
    if (!this.picking) return input;
    if (litter?.id !== this.picking.id || (friend?.peerId ?? null) !== this.picking.friend || !(input.interactHeld || input.interact)) {
      this.picking = null;
      return { ...input, interact: false };
    }
    this.picking.sec += dt;
    if (this.picking.sec >= PICK_SEC) {
      this.picking = null;
      this.gone.add(litter.id);
      this.saveLitter();
      if (friend) {
        this.sim.roomSync.sendLitterHelp(friend.peerId, litter.id);
        saveCareerToStorage(this.sim.career);
        this.sim.sandbox.pushEvent(`Into ${friend.name}'s bag.${this.found(litter.id)}`, 'success');
      } else this.bagged(litter.id);
    }
    return { ...input, interact: false, interactHeld: false };
  }

  private bagged(litterId: string, by?: string): void {
    const service = this.sim.career.custody!.service!;
    service.picked++;
    saveCareerToStorage(this.sim.career);
    const count = `${by ? `${by} put litter in your bag` : 'In the bag'} (${service.picked}/${SERVICE_LITTER}).`;
    this.sim.sandbox.pushEvent(this.full() ? `${count} It's full: drop it in a bin. The nearest is on your map.` : `${count}${this.found(litterId)}`, this.full() ? 'gold' : 'success');
  }

  /** Every third piece or so is worth a second look; the same one all day */
  private found(litterId: string): string {
    let n = this.sim.career.day * 7 + this.sim.career.week * 31;
    for (const ch of litterId) n = (n * 33 + ch.charCodeAt(0)) % 100_003;
    return n % 5 < 2 ? ` You found ${FINDS[Math.floor(n / 5) % FINDS.length]}.` : '';
  }

  /** A friend says they picked this piece up for you. It counts once, while it still lies here and they stand by it. */
  takeHelp(helper: PeerStatePacket | undefined, litterId: string): void {
    const piece = this.allLitter.find((p) => p.id === litterId);
    if (!helper || !piece || !keysHeld(this.sim.career) || this.locked || this.full() || this.gone.has(litterId)) return;
    if (helper.inVehicle || helper.riding || Math.hypot(helper.pos.x - piece.x, helper.pos.z - piece.z) > PICK_REACH + HELP_SLACK) return;
    this.gone.add(litterId);
    this.saveLitter();
    this.bagged(litterId, helper.name);
  }

  /** What friends' games are told: you are locked in and asking for help, or you wear the vest and whether the bag takes any more */
  get news(): { serviceVest?: boolean; serviceFull?: boolean; jailed?: boolean; wantsOut?: boolean } {
    if (this.locked) return { jailed: true, wantsOut: this.waiting };
    return keysHeld(this.sim.career) && !this.locked ? { serviceVest: true, serviceFull: this.full() } : {};
  }

  private finish(local: AgentState): void {
    const { career, sandbox } = this.sim;
    career.custody = undefined;
    local.serviceVest = false;
    if (career.pinnedWaypoint?.label === SERVICE_PIN) career.pinnedWaypoint = null;
    this.reset();
    saveCareerToStorage(career);
    sandbox.pushEvent('COMMUNITY SERVICE DONE: your keys and your Bank account are yours again.', 'success');
  }

  /** Pins the bin once the bag is full; the litter is yours to find. Your own pin and the one on your seized goods stay. */
  private guide(local: AgentState): void {
    const pin = this.sim.career.pinnedWaypoint;
    if (!this.full()) {
      if (pin?.label === SERVICE_PIN) this.sim.career.pinnedWaypoint = null; // from an older save
      return;
    }
    if (pin?.label === SERVICE_PIN) return;
    if (pin && !pin.label.startsWith('IMPOUND ·') && !this.sim.vehicles.some((v) => v.ownerId === local.id && v.label === pin.label)) return;
    const { x, z } = this.bin(local.pos).def;
    this.sim.career.pinnedWaypoint = { label: SERVICE_PIN, x, z };
  }

  view(local: AgentState): CustodyView | null {
    const { career } = this.sim;
    const { cell, service } = career.custody ?? {};
    if (cell) return { stage: 'cell', bond: cell.bond, wallet: career.cleanCash, bank: bankFrozen(career) ? 0 : career.bankCash, frozen: bankFrozen(career), funds: cleanFunds(career), canPay: cleanFunds(career) >= cell.bond,
      crew: this.crew.map((p) => p.name), waiting: this.waiting && this.crew.length > 0, atDoor: this.crew.find((p) => atCellDoor(this.sim.doors, cell.n, p.pos))?.name ?? null };
    if (!service) return null;
    const { def, away } = this.bin(local.pos);
    return { stage: 'service', picked: service.picked, needed: SERVICE_LITTER, bin: this.full() ? { name: def.name, away, x: def.x, z: def.z } : null };
  }
}
