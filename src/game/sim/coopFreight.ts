import type { FreightActWire } from '../../../server/types';
import { validateFreightAct } from '../../../server/validators';
import type { AgentState, CareerEconomyState, FreightJobState, ItemEntity, Vec3, VehicleState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { computeCargoMassKg } from './cargoWeight';
import { whyNotInTrunk } from './itemSystem';
import { distXZ } from './math';

/** How near a friend stands to a pallet to lift it, with room for their packets being a moment old (m) */
export const HELP_REACH = 2.4;
/** How far a pallet can be from the owner's parked van and still be heaved into it by a friend (m) */
export const LOAD_REACH = 6;
/** Within this of the drop-off when it pays, a helper gets a cut (m, past the drop-off's own radius) */
export const CUT_REACH = 14;
/** Faster than this (m/s) a van is driving, not being loaded */
const PARKED_SPEED = 1.2;
/** Between two asks for the same lift (s) */
const ASK_SEC = 0.6;

interface Room {
  readonly peerId: string;
  readonly peers: ReadonlyMap<string, PeerStatePacket>;
  sendFreight(to: string, act: FreightActWire): void;
}

/** One friend's share of a delivery, as the job owner's game worked it out */
export interface Split {
  keep: number;
  /** Names of the friends who got a cut, and how much each */
  cuts: { name: string; amount: number }[];
}

const onFoot = (p: PeerStatePacket): boolean => !p.inVehicle && !p.riding;

/**
 * Co-op freight (#733). A freight job, its pallets and its pay belong to the player who took it, and only their game
 * decides about them. A friend standing at one of those pallets asks that game to load it into the owner's parked van;
 * the owner's packet says where such pallets lie, so the friend's game knows when to offer it. Whoever loaded a pallet,
 * or rides along, and is still there at the drop-off splits the pay evenly with the owner. The owner's game takes the
 * cuts out of its own pay and sends each one once, so the crew's money adds up to exactly what the job paid.
 */
export class CoopFreight {
  /** Friends who loaded a pallet, by job */
  private readonly helped = new Map<string, Set<string>>();
  /** Cuts credited here, by `sender/id`: a message heard twice still pays once */
  private readonly paid = new Set<string>();
  private askedSec = 0;
  private readonly visit = Math.random().toString(36).slice(2, 8);

  constructor(private readonly room: Room, private readonly say: (text: string, tone: 'info' | 'success' | 'gold') => void) {}

  step(dt: number): void {
    this.askedSec = Math.max(0, this.askedSec - dt);
  }

  // ----- the job owner's game -----

  /** The owner's own van a pallet could go into right now */
  private vanFor(pallet: ItemEntity, local: AgentState, vehicles: readonly VehicleState[]): VehicleState | null {
    for (const v of vehicles) {
      if (v.ownerId !== local.id || v.impounded || v.disabled || (v.driverId && v.driverId !== local.id)) continue;
      if (Math.abs(v.speed) >= PARKED_SPEED || distXZ(v.pos, pallet.pos) > LOAD_REACH || whyNotInTrunk(pallet, v)) continue;
      return v;
    }
    return null;
  }

  private loosePallets(job: FreightJobState | null, items: readonly ItemEntity[]): ItemEntity[] {
    if (!job || job.kind !== 'pallet') return [];
    return items.filter((i) => i.freightJobId === job.id && !i.consumed && !i.holderId && !i.inVehicleTrunkId);
  }

  /** For this player's packet: where pallets of their job lie that a friend could load into their van */
  news(local: AgentState, job: FreightJobState | null, items: readonly ItemEntity[], vehicles: readonly VehicleState[]): Vec3[] | undefined {
    const ready = this.loosePallets(job, items).filter((p) => this.vanFor(p, local, vehicles));
    return ready.length ? ready.map((p) => ({ x: p.pos.x, y: p.pos.y, z: p.pos.z })) : undefined;
  }

  /** A friend asked to load a pallet of this player's job. Returns what to tell this player, or null when nothing happened. */
  hearLoad(from: string, local: AgentState, job: FreightJobState | null, items: ItemEntity[], vehicles: readonly VehicleState[]): string | null {
    const friend = this.room.peers.get(from);
    if (!friend || !onFoot(friend) || !job) return null;
    const pallet = this.loosePallets(job, items)
      .filter((p) => distXZ(p.pos, friend.pos) <= HELP_REACH + 0.6 && Math.abs(p.pos.y - friend.pos.y) < 2.5)
      .sort((a, b) => distXZ(a.pos, friend.pos) - distXZ(b.pos, friend.pos))[0];
    const van = pallet && this.vanFor(pallet, local, vehicles);
    if (!pallet || !van) return null;
    pallet.inVehicleTrunkId = van.id;
    pallet.grounded = false;
    van.trunkSlots.push(pallet.id);
    van.trunkOpen = true;
    van.cargoMassKg = computeCargoMassKg(van, items);
    if (!this.helped.has(job.id)) this.helped.set(job.id, new Set());
    this.helped.get(job.id)!.add(from);
    return `${friend.name} loaded the ${pallet.label} into your ${van.label}. They share the pay if they're there when you deliver.`;
  }

  /**
   * At the drop-off: who of the crew shares this delivery, and the cuts sent to them. Even split; the owner keeps what
   * doesn't divide. Friends riding in this player's vehicle count; friends who helped load count if they are at the
   * drop-off now. A rider's packets put them where the vehicle was a moment ago, so for them the seat is enough.
   */
  split(pay: number, dirty: boolean, job: FreightJobState, drop: { x: number; z: number; radius: number }): Split {
    const helped = this.helped.get(job.id);
    this.helped.delete(job.id);
    const near = (p: PeerStatePacket) => Math.hypot(p.pos.x - drop.x, p.pos.z - drop.z) <= drop.radius + CUT_REACH;
    const crew = [...this.room.peers.values()]
      .filter((p) => p.riding?.driverId === this.room.peerId || (helped?.has(p.peerId) && onFoot(p) && near(p)))
      .sort((a, b) => (a.peerId < b.peerId ? -1 : 1));
    if (!crew.length || pay < crew.length + 1) return { keep: pay, cuts: [] };
    const share = Math.floor(pay / (crew.length + 1));
    for (const p of crew) this.room.sendFreight(p.peerId, { do: 'cut', id: `${this.visit}-${job.id}`, amount: share, dirty });
    return { keep: pay - share * crew.length, cuts: crew.map((p) => ({ name: p.name, amount: share })) };
  }

  /** A job ended some other way: nobody is owed anything for it */
  forget(jobId: string): void {
    this.helped.delete(jobId);
  }

  // ----- a friend's game -----

  /** The friend whose pallet is within reach, and where it lies */
  private palletInReach(local: AgentState): PeerStatePacket | null {
    if (local.vehicleId || !local.alive) return null;
    let best: PeerStatePacket | null = null;
    let reach = HELP_REACH;
    for (const p of this.room.peers.values()) {
      for (const at of p.freightPallets ?? []) {
        const far = distXZ(local.pos, at);
        if (far >= reach || Math.abs(local.pos.y - at.y) >= 2.5) continue;
        best = p;
        reach = far;
      }
    }
    return best;
  }

  prompt(local: AgentState): string | null {
    const owner = this.palletInReach(local);
    return owner ? `[E] Help ${owner.name} load their pallet · share the pay` : null;
  }

  /** [E] at a friend's pallet asks their game to load it. True when that used the press. */
  press(local: AgentState): boolean {
    const owner = this.palletInReach(local);
    if (!owner) return false;
    if (this.askedSec > 0) return true;
    this.askedSec = ASK_SEC;
    this.room.sendFreight(owner.peerId, { do: 'load' });
    this.say(`Heaving ${owner.name}'s pallet into their van. Be at the drop-off when they deliver for your cut.`, 'info');
    return true;
  }

  /** A cut of a friend's delivery. Pays once, whatever comes twice. Returns true when it paid. */
  hearCut(from: string, raw: unknown, career: CareerEconomyState): boolean {
    const act = validateFreightAct(raw);
    const friend = this.room.peers.get(from);
    if (!act || act.do !== 'cut' || !friend) return false;
    const key = `${from}/${act.id}`;
    if (this.paid.has(key)) return false;
    this.paid.add(key);
    if (act.dirty) career.dirtyCash += act.amount;
    else career.cleanCash += act.amount;
    this.say(`Your cut of ${friend.name}'s delivery: +$${act.amount.toLocaleString()} ${act.dirty ? 'Dirty' : 'Clean'} Cash`, 'gold');
    return true;
  }
}
