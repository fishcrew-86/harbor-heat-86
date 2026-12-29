import { CURFEW_BONUS } from '../data/curfew';
import { DEAD_DROPS, DEAD_DROP_NAMES } from '../data/placements';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, ItemEntity, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { SimCommand, SimContext, SimFeatureModule } from './featureModule';
import { createItem, tryPickupNearestItem } from './itemSystem';
import { distXZ } from './math';
import { createSimRng, townHours } from './simClock';
import type { GameSimulation } from './simulation';
import {
  acceptStreetOrder, completeStreetOrder, declineStreetOrder, FIRST_TEXT_SEC, generateStreetOrder, KEEN_GAP_SEC, packageCost, readStreetOrderInbox,
  stepStreetOrderInbox, streetOrderQuote, textGap, type StreetOrder, type StreetOrderInbox,
} from './streetOrders';
import { leadingTexts } from './welcomeTexts';
import { supplyMultiplier } from './townSupply';

export type StreetOrderAction = 'accept' | 'decline' | 'cancel' | 'pin';

/** How close you stand, or stop your car, to hand a package over */
const HANDOVER_REACH = 5;
const PICKUP_REACH = 3.6;
/** A car with the package in its trunk can stand this far off while you walk up to the customer */
const CURB_REACH = 9;
const STOPPED = 1.5;
const PIN = /^STREET (PICKUP|DROP): /;
const SPOTS = DEAD_DROPS.map((id) => ({ id, label: DEAD_DROP_NAMES[id] }));
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * Street orders in the world (#3): texts arrive, the package waits at a supplier's dead-drop as a real item, and the
 * customer pays Clean Cash for it. The package is ordinary illicit cargo, so searches, busts, trunks and raids treat it
 * like any other. It carries its order's id as `freightJobId`, as contract pallets do.
 */
export class StreetOrderRuns implements SimFeatureModule {
  readonly id = 'street_order';
  private lateWarned = new Set<string>();

  constructor(private readonly sim: GameSimulation) {}

  get inbox(): StreetOrderInbox {
    return (this.sim.career.streetOrders ??= readStreetOrderInbox(undefined, SPOTS));
  }

  private get accepted(): StreetOrder[] {
    return this.inbox.offers.filter((o) => o.status === 'accepted');
  }

  private at(dropId: string): Vec3 {
    return resolveCityPlacementVec3(this.sim.city, dropId);
  }

  private package(order: StreetOrder): ItemEntity | undefined {
    const me = this.sim.getLocalAgent().id;
    return this.sim.items.find((i) => i.freightJobId === order.id && !i.consumed && (!i.holderId || i.holderId === me));
  }

  /** The order the job card shows: the pinned one, or the most urgent one when nothing else is going on */
  current(): StreetOrder | null {
    const c = this.sim.career;
    const pin = c.pinnedWaypoint;
    const pinned = pin && PIN.test(pin.label) && this.accepted.find((o) => distXZ({ ...pin, y: 0 }, this.at(o.pickedUp ? o.dropId : o.supplierId)) < 1);
    if (pinned) return pinned;
    if (c.activeFreightJob || c.activeSmuggleRun) return null;
    return this.accepted.sort((a, b) => a.remainingSec - b.remainingSec)[0] ?? null;
  }

  private pin(order: StreetOrder): void {
    const { x, z } = this.at(order.pickedUp ? order.dropId : order.supplierId);
    this.sim.career.pinnedWaypoint = {
      label: order.pickedUp ? `STREET DROP: ${order.buyerName} · ${order.dropLabel}` : `STREET PICKUP: ${order.supplierLabel}`, x, z,
    };
  }

  /** The pin follows the other open order, but one you set yourself stays */
  private repin(): void {
    const c = this.sim.career;
    if (!c.pinnedWaypoint || !PIN.test(c.pinnedWaypoint.label)) return;
    c.pinnedWaypoint = null;
    if (this.accepted[0]) this.pin(this.accepted[0]);
  }

  private stock(order: StreetOrder): void {
    const pos = this.at(order.supplierId);
    const parcel = createItem('street_package', { ...pos, y: pos.y + 0.14 });
    parcel.label = order.itemLabel;
    parcel.freightJobId = order.id;
    this.sim.items.push(parcel);
  }

  private remove(order: StreetOrder): void {
    for (const item of this.sim.items) if (item.freightJobId === order.id && !item.consumed) this.sim.removeFreight(item);
  }

  /** A package you took and didn't deliver has to be paid for, from the Dirty Cash you have on you */
  private settle(order: StreetOrder, why: string): void {
    this.remove(order);
    const c = this.sim.career;
    const cost = order.pickedUp ? Math.min(c.dirtyCash, packageCost(order)) : 0;
    c.dirtyCash -= cost;
    this.repin();
    saveCareerToStorage(c);
    this.sim.sandbox.pushEvent(`${why}${cost ? ` You owed the supplier ${money(cost)} for the package.` : ''}`, cost ? 'alert' : 'info');
  }

  handleCommand(_ctx: SimContext, playerId: string, cmd: SimCommand): boolean {
    if (cmd.type !== this.id || playerId !== this.sim.localPlayerId) return false;
    const { action, id } = cmd.payload as { action: StreetOrderAction; id: string };
    const { inbox, sim } = this;
    const order = inbox.offers.find((o) => o.id === id);
    if (!order) return true;
    if (action === 'accept' && acceptStreetOrder(inbox, id)) {
      inbox.nextTextSec = Math.min(inbox.nextTextSec, KEEN_GAP_SEC);
      this.stock(order);
      this.pin(order);
      sim.sandbox.pushEvent(`Order taken. Collect the ${order.itemLabel} at the ${order.supplierLabel} dead-drop.`, 'success');
    } else if (action === 'decline') {
      if (declineStreetOrder(inbox, id)) sim.sandbox.pushEvent(`You turned ${order.buyerName} down.`, 'info');
    } else if (order.status === 'accepted' && action === 'pin') {
      this.pin(order);
    } else if (order.status === 'accepted' && action === 'cancel') {
      inbox.offers = inbox.offers.filter((o) => o !== order);
      this.settle(order, `Cancelled ${order.buyerName}'s order.`);
    }
    saveCareerToStorage(sim.career);
    return true;
  }

  /** World items aren't saved, so after a reload an accepted order starts over: package at the supplier, full clock */
  reset(): void {
    const { sim } = this;
    this.lateWarned.clear();
    const inbox = (sim.career.streetOrders = readStreetOrderInbox(sim.career.streetOrders, SPOTS));
    for (const order of inbox.offers) {
      order.pickedUp = false;
      if (order.status !== 'accepted') continue;
      order.remainingSec = order.deadlineSec;
      this.stock(order);
    }
    this.repin();
  }

  tick(_ctx: SimContext, dt: number): void {
    const { sim, inbox } = this;
    const me = sim.getLocalAgent();
    for (const order of stepStreetOrderInbox(inbox, dt)) {
      if (order.status === 'accepted') this.settle(order, `Too late: ${order.buyerName} is gone.`);
    }
    for (const order of this.accepted) {
      const parcel = this.package(order);
      if (!parcel) {
        inbox.offers = inbox.offers.filter((o) => o !== order);
        this.settle(order, `${order.buyerName}'s package is gone, and so is the order.`);
      } else if (!order.pickedUp && (parcel.holderId || parcel.inVehicleTrunkId)) {
        order.pickedUp = true;
        this.pin(order);
        saveCareerToStorage(sim.career);
        sim.sandbox.pushEvent(`Got the ${order.itemLabel}. ${order.handoff === 'meet' ? `Meet ${order.buyerName} at` : 'Leave it at'} ${order.dropLabel}.`, 'gold');
        if (!inbox.completedCount) sim.sandbox.pushEvent('Police search anyone they see holding a package. Switch slots [1-3] to put it away.', 'info');
      } else if (order.pickedUp && !parcel.holderId && !parcel.inVehicleTrunkId && parcel.grounded && this.near(parcel.pos, order)) {
        this.pay(order); // put down at the spot
      }
      if (order.pickedUp && order.remainingSec <= 0 && !this.lateWarned.has(order.id)) {
        this.lateWarned.add(order.id);
        sim.sandbox.pushEvent(`Running late for ${order.buyerName} — pay is dropping (-10% to -40%)!`, 'alert');
      }
    }
    // one thing at a time: a new player's first job comes before any customer (#563)
    if (leadingTexts(sim.career)) {
      inbox.nextTextSec = FIRST_TEXT_SEC;
      return;
    }
    // no texts while the police are on you or a heist is running
    if (inbox.offers.length > 1 || !me.alive || sim.career.heat || sim.policeStop || sim.activeHeist) return;
    inbox.nextTextSec -= dt;
    if (inbox.nextTextSec > 0) return;
    this.text(me);
  }

  private text(me: AgentState): void {
    const { sim, inbox } = this;
    // its own dice, so a text never changes how the rest of the world rolls
    const rng = createSimRng(sim.career.bayIndex * 7919 + inbox.seq * 104729);
    // a laptop order waits at Chrome Alley: one parcel at a time there
    const spots = SPOTS.filter((s) => s.id !== sim.career.order?.drop);
    const order = generateStreetOrder(inbox, spots, {
      roll: rng.next,
      metres: (from, to) => distXZ(from ? this.at(from) : me.pos, this.at(to)),
    });
    inbox.nextTextSec = textGap(rng.next());
    saveCareerToStorage(sim.career);
    if (!order) return;
    sim.sandbox.pushEvent(
      `TEXT from ${order.buyerName}: ${order.itemLabel} to ${order.dropLabel}, ${money(streetOrderQuote(order, townHours(sim.townClock)))} clean. Answer on your phone [P].`, 'gold');
  }

  private near(pos: Vec3, order: StreetOrder): boolean {
    const spot = this.at(order.dropId);
    return distXZ(pos, spot) <= HANDOVER_REACH && Math.abs(pos.y - spot.y) < 2.5;
  }

  private pay(order: StreetOrder): void {
    const { sim } = this;
    const late = order.remainingSec < 0;
    const paid = completeStreetOrder(this.inbox, order.id, order.dropId, townHours(sim.townClock));
    if (!paid.ok) return;
    this.lateWarned.delete(order.id);
    this.remove(order);
    const supplyMult = supplyMultiplier(sim.career.townSupply, sim.career.day, 'street');
    const payout = supplyMult > 1 ? Math.round((paid.payoutDirty * supplyMult) / 10) * 10 : paid.payoutDirty;
    sim.career.cleanCash += payout;
    this.repin();
    saveCareerToStorage(sim.career);
    sim.sandbox.pushEvent(`${order.itemLabel} delivered to ${order.buyerName}${late ? ' (late)' : ''}: +${money(payout)} Clean Cash${paid.curfewBonus ? ` (${CURFEW_BONUS}% curfew bonus included)` : ''}${supplyMult > 1 ? ' (supply boost)' : ''}`, 'success');
  }

  /** What [E] does here for an order: hand over a package you have with you, or pick one up */
  private action(me: AgentState): { prompt: string; run?: () => void } | null {
    const { sim } = this;
    if (!me.alive || sim.rideAlong.ride) return null;
    const car = sim.getLocalVehicle();
    if (car && Math.abs(car.speed) > STOPPED) return null;
    for (const order of this.accepted) {
      const parcel = this.package(order);
      if (!parcel) continue;
      if (order.pickedUp) {
        if (!this.near(me.pos, order)) continue;
        const trunk = sim.vehicles.find((v) => v.id === parcel.inVehicleTrunkId);
        const parked = trunk && (!trunk.driverId || trunk === car) && Math.abs(trunk.speed) <= STOPPED && distXZ(trunk.pos, this.at(order.dropId)) <= CURB_REACH;
        if (parcel.holderId !== me.id && !parked) continue;
        return { prompt: order.handoff === 'meet' ? `[E] Hand ${order.buyerName} the ${order.itemLabel}` : `[E] Leave the ${order.itemLabel} for ${order.buyerName}`, run: () => this.pay(order) };
      }
      if (me.vehicleId || distXZ(me.pos, parcel.pos) > PICKUP_REACH || Math.abs(me.pos.y - parcel.pos.y) > 2.2) continue;
      if (!me.slots.includes(null)) return { prompt: `Dead-Drop · free a hand for the ${order.itemLabel} [G]` };
      return {
        prompt: `[E] Collect ${order.itemLabel} · illicit`,
        run: () => {
          if (tryPickupNearestItem(me, [parcel], PICKUP_REACH + 0.1)) sim.sandbox.pushEvent(`Picked up ${parcel.label}`, 'gold');
        },
      };
    }
    return null;
  }

  prompt(me: AgentState): string | null {
    return this.action(me)?.prompt ?? null;
  }

  interact(me: AgentState): boolean {
    const action = this.action(me);
    action?.run?.();
    return Boolean(action?.run);
  }
}
