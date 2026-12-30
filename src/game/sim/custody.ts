import { GARBAGE_BINS, type GarbageBinDef } from '../data/garbageRoute';
import { CELL_HALF, cellDoorId } from '../data/policeStation';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, PlayerInput, Vec3, VehicleState } from '../data/types';
import { bankFrozen, cleanFunds, saveCareerToStorage } from '../modes/economy';
import { BUST_CARD_SEC } from './bustPenalty';
import { pressDoor } from './doors';
import { allCollectableLitter, type CollectableLitter } from './garbageHustle';
import { distXZ, getContainingInteriorBuilding } from './math';
import type { GameSimulation } from './simulation';

/**
 * Under arrest (#804). You wake up in a cell and either pay a bond or do community service: one full bag of litter,
 * dropped in a city bin. Until it is done the police hold your vehicle keys and your Bank account.
 * It all hangs on `career.custody`, so a reload, a dropped connection or going down can't open the cell or lose the way out.
 */
export const BOND_MIN = 500;
/** Pieces of litter in a full service bag */
export const SERVICE_LITTER = 12;
export const SERVICE_PIN = 'COMMUNITY SERVICE';
const PICK_SEC = 1.2;
const CARD_AFTER_SEC = 2;
const PICK_REACH = 2.6;
const BIN_REACH = 3.4;
/** Litter shown on the map at once */
const LITTER_SHOWN = 6;
/** The key you were pressing when they got you doesn't choose for you */
const THINK_SEC = 0.8;
/** The route keeps to the streets around the precinct: a metre away from it counts this much extra */
const STAY_CLOSE = 1.6;
const CELLS = [1, 2, 3];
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
  | { stage: 'cell'; bond: number; wallet: number; bank: number; funds: number; canPay: boolean }
  | { stage: 'service'; picked: number; needed: number; bin: { name: string; away: number } | null; targets: { x: number; z: number }[] };

export class CustodyDesk {
  /** 0 to 1 while you hold [E] at a piece of litter */
  picking: { id: string; sec: number } | null = null;
  /** How full the bag was when the route was set */
  private pinnedFor = -1;
  private think = 0;
  private litter: CollectableLitter[] | null = null;

  constructor(private readonly sim: GameSimulation) {}

  reset(): void {
    this.picking = null;
    this.pinnedFor = -1;
    this.think = 0;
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
    this.lockUp(local);
    // still open from whoever left it last
    const door = this.sim.doors.find((d) => d.def.id === cellDoorId(n));
    if (door) door.open = door.hold = 0;
  }

  /** Runs before anything the player does. In a cell the only two things left are the bond and the bag. */
  step(local: AgentState, input: PlayerInput, dt: number): PlayerInput {
    const { career } = this.sim;
    this.openForTheFree(local);
    const cell = career.custody?.cell;
    if (cell) {
      if (local.vehicleId || !this.inCell(cell.n, local.pos)) this.lockUp(local);
      career.heat = 0;
      if (local.health <= 0) local.health = 100;
      this.sim.policeStop = null;
      this.think = Math.max(0, this.think - dt);
      if (this.think) { /* not yet */ } else if (input.interact) this.pay(local);
      else if (input.drop) this.serve(local);
      return {
        ...input, interact: false, interactHeld: false, drop: false, trade: false, enterExitVehicle: false, toggleMask: false, maskHeld: false,
        fireSidearm: false, fireHeld: false, aim: false, recover: false,
      };
    }
    if (!career.custody?.service) return input;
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
    this.layOutLitter();
    this.release(local, caughtAt, `COMMUNITY SERVICE: fill a bag with ${SERVICE_LITTER} pieces of litter and drop it in a bin. Your keys and Bank are held until then`, 'gold');
  }

  private release(local: AgentState, caughtAt: Vec3, text: string, tone: 'success' | 'gold'): void {
    const { sim } = this;
    this.pinnedFor = -1;
    const outside = resolveCityPlacementVec3(sim.city, 'impound_counter');
    const cab = sim.quickCab.call({ city: sim.city, colliders: sim.staticColliders, vehicles: sim.vehicles }, outside, caughtAt);
    this.openForTheFree(local);
    // you have had time to read the card: it makes way for the open door
    if (sim.bust) sim.bust.atSec = Math.min(sim.bust.atSec, sim.elapsedSec - BUST_CARD_SEC + CARD_AFTER_SEC);
    saveCareerToStorage(sim.career);
    sim.sandbox.pushEvent(`${text}.${cab ? ' A cab waits outside.' : ''}`, tone);
  }

  /** The door of a cell stands open for as long as a free player is in it, so nobody can be shut in */
  private openForTheFree(local: AgentState): void {
    if (this.locked) return;
    const n = CELLS.find((k) => this.inCell(k, local.pos));
    const door = n && this.sim.doors.find((d) => d.def.id === cellDoorId(n));
    if (door) pressDoor(door, 1.5);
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
      vehicleId: null, pos, vel: { x: 0, y: 0, z: 0 }, yaw: spot.yaw, pitch: 0, grounded: true, lastGroundY: pos.y, health: 100,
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

  /** The pieces in the order to fetch them: close to you and not far from the precinct */
  private round(from: { x: number; z: number }): CollectableLitter[] {
    const home = resolveCityPlacementVec3(this.sim.city, 'impound_counter');
    const cost = (p: CollectableLitter) => Math.hypot(p.x - from.x, p.z - from.z) + STAY_CLOSE * Math.hypot(p.x - home.x, p.z - home.z);
    return this.left(from).sort((a, b) => cost(a) - cost(b));
  }

  /** There is always enough lying near the precinct, also when you have scooped the streets clean today */
  private layOutLitter(): void {
    const { x, z } = resolveCityPlacementVec3(this.sim.city, 'impound_counter');
    const near = [...this.allLitter].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, SERVICE_LITTER + 4);
    for (const p of near) this.gone.delete(p.id);
    this.saveLitter();
  }

  private saveLitter(): void {
    const { career } = this.sim;
    career.scoopedLitter = { week: career.week, day: career.day, ids: [...this.gone] };
  }

  private bin(from: { x: number; z: number }): { def: GarbageBinDef; away: number } {
    return GARBAGE_BINS.map((def) => ({ def, away: Math.hypot(def.x - from.x, def.z - from.z) })).sort((a, b) => a.away - b.away)[0];
  }

  private full(): boolean {
    return (this.sim.career.custody?.service?.picked ?? 0) >= SERVICE_LITTER;
  }

  private litterInReach(local: AgentState): CollectableLitter | null {
    if (this.full() || local.vehicleId || !local.alive || local.pos.y > 1.5) return null;
    const [p] = this.left(local.pos);
    return p && Math.hypot(p.x - local.pos.x, p.z - local.pos.z) < PICK_REACH ? p : null;
  }

  private binInReach(local: AgentState): GarbageBinDef | null {
    if (!this.full() || local.vehicleId || !local.alive || local.pos.y > 1.5) return null;
    const { def, away } = this.bin(local.pos);
    return away < BIN_REACH ? def : null;
  }

  prompt(local: AgentState): string | null {
    if (!keysHeld(this.sim.career) || this.locked) return null;
    if (this.litterInReach(local)) return `[E] Hold to pick up litter (${this.sim.career.custody!.service!.picked}/${SERVICE_LITTER})`;
    return this.binInReach(local) ? '[E] Drop the bag in the bin' : null;
  }

  get progress(): number | null {
    return this.picking ? Math.min(1, this.picking.sec / PICK_SEC) : null;
  }

  private collect(local: AgentState, input: PlayerInput, dt: number): PlayerInput {
    if (this.sim.screens.open) return input;
    if (input.interact && this.binInReach(local)) {
      this.finish();
      return { ...input, interact: false };
    }
    const litter = this.litterInReach(local);
    if (input.interact && litter) this.picking = { id: litter.id, sec: 0 };
    if (!this.picking) return input;
    if (litter?.id !== this.picking.id || !(input.interactHeld || input.interact)) {
      this.picking = null;
      return { ...input, interact: false };
    }
    this.picking.sec += dt;
    if (this.picking.sec >= PICK_SEC) {
      const service = this.sim.career.custody!.service!;
      this.gone.add(litter.id);
      service.picked++;
      this.picking = null;
      this.saveLitter();
      saveCareerToStorage(this.sim.career);
      if (this.full()) this.sim.sandbox.pushEvent('The bag is full. Drop it in a bin: the nearest is on your map.', 'gold');
    }
    return { ...input, interact: false, interactHeld: false };
  }

  private finish(): void {
    const { career, sandbox } = this.sim;
    career.custody = undefined;
    if (career.pinnedWaypoint?.label === SERVICE_PIN) career.pinnedWaypoint = null;
    this.reset();
    saveCareerToStorage(career);
    sandbox.pushEvent('COMMUNITY SERVICE DONE: your keys and your Bank account are yours again.', 'success');
  }

  /** Pins the next piece, or the bin. Your own pin and the one on your seized goods stay. */
  private guide(local: AgentState): void {
    const pin = this.sim.career.pinnedWaypoint;
    const { picked } = this.sim.career.custody!.service!;
    if (pin?.label === SERVICE_PIN && this.pinnedFor === picked) return;
    const useless = !pin || pin.label === SERVICE_PIN || pin.label.startsWith('IMPOUND ·') || this.sim.vehicles.some((v) => v.ownerId === local.id && v.label === pin.label);
    const [next] = !useless ? [] : this.full() ? [this.bin(local.pos).def] : this.round(local.pos);
    if (!next) return;
    this.pinnedFor = picked;
    this.sim.career.pinnedWaypoint = { label: SERVICE_PIN, x: next.x, z: next.z };
  }

  view(local: AgentState): CustodyView | null {
    const { career } = this.sim;
    const { cell, service } = career.custody ?? {};
    if (cell) return { stage: 'cell', bond: cell.bond, wallet: career.cleanCash, bank: bankFrozen(career) ? 0 : career.bankCash, funds: cleanFunds(career), canPay: cleanFunds(career) >= cell.bond };
    if (!service) return null;
    const { def, away } = this.bin(local.pos);
    return {
      stage: 'service', picked: service.picked, needed: SERVICE_LITTER, bin: this.full() ? { name: def.name, away } : null,
      targets: this.full() ? [def] : this.round(local.pos).slice(0, LITTER_SHOWN).map(({ x, z }) => ({ x, z })),
    };
  }
}

