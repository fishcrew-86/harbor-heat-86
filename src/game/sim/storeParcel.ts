import { GUNS, accessoryOf } from '../data/gunConfig';
import { getItemWeightKg, ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { DEAD_DROP_NAMES } from '../data/placements';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, GunItemKind, ItemEntity, ItemKind, StoreOrder, UtilityToolId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { saveCareerToStorage } from '../modes/economy';
import { createItem, giveItemToAgent } from './itemSystem';
import { distXZ, querySupportSurface } from './math';
import type { GameSimulation } from './simulation';
import { DROP_LABEL, isDockHome } from './storefront';

/** The parcel's `freightJobId`: like job cargo it can't be hidden, placed or kept as goods, only delivered */
const PARCEL_JOB = 'laptop_order';
/** `order.carrier` while the parcel lies somewhere. Otherwise it is who holds it or the vehicle it is in. */
const ON_THE_GROUND = 'ground';
const HOME_PIN = 'DELIVERY · Hideout';
export const PARCEL_PIN = 'YOUR PARCEL';
/** How close to your home a vehicle has to be to unpack from it: it takes in both of the home's parking spaces */
const HOME_UNLOAD_M = 9;
const COLLECT_M = 5;
/** A small parcel in the water can be pulled into a boat for as long as you are this close */
const ADRIFT_M = 40;

const TOOL_NAMES: Record<UtilityToolId, string> = {
  rod: 'Fishing Rod', mask: 'Ski Mask', lockpick: 'Lockpick', keycard: 'Keycard', jammer: 'Jammer', drill: 'Drill', cutters: 'Wire Cutters', crowbar: 'Crowbar',
};

const PART_NAMES = { suppressor: 'Suppressor', magazine: 'Magazine', sight: 'Sight', grip: 'Grip' };

export const isParcel = (item: Pick<ItemEntity, 'kind'> | null | undefined): boolean =>
  item?.kind === 'order_parcel' || item?.kind === 'order_parcel_illicit';

/** "Drill parcel": what is in it, short enough for a hand slot */
export function parcelName({ product, label, refill }: Pick<StoreOrder, 'product' | 'label' | 'refill'>): string {
  const extra = accessoryOf(product), gun = GUNS[(extra?.kind ?? product) as GunItemKind]?.shortLabel;
  const what = Object.hasOwn(UTILITY_TOOL_SHOP, product) ? TOOL_NAMES[product as UtilityToolId]
    : gun ? `${gun}${extra ? ` ${PART_NAMES[extra.part]}` : refill ? ' Ammo' : ''}`
      : ITEM_TEMPLATES[product as keyof typeof ITEM_TEMPLATES]?.shortLabel ?? label;
  return `${what} parcel`;
}

export type ParcelAt = 'coming' | 'drop' | 'hands' | 'trunk' | 'ground' | 'rack';
interface ParcelView {
  career: CareerEconomyState;
  items: readonly ItemEntity[];
  vehicles: readonly VehicleState[];
  localAgent: AgentState;
}

/** Where your laptop order is (`car`: in the trunk of which kind) and what to do next, `spot` being the part that stands out */
export function parcelStep({ career, items, vehicles, localAgent: me }: ParcelView): { at: ParcelAt; name: string; text: string; spot: string; car?: string } | null {
  const o = career.order;
  if (!o) return null;
  const step = (at: ParcelAt, text: string, spot: string) => ({ at, name: parcelName(o), text, spot });
  const drop = DEAD_DROP_NAMES[o.drop as keyof typeof DEAD_DROP_NAMES] ?? 'Chrome Alley';
  if (!o.carrier) return o.remaining > 0 ? step('coming', `Lands in ${Math.ceil(o.remaining)}s in`, drop) : step('drop', 'Collect it in', drop);
  const home = Boolean(me.insideBuildingId) && me.insideBuildingId === career.activeHideoutId;
  const item = items.find((i) => isParcel(i) && !i.consumed);
  if (!item) return step('rack', 'Take the vehicle from your', 'Key Rack');
  if (item.inVehicleTrunkId) {
    const spec = VEHICLE_ARCHETYPES[vehicles.find((v) => v.id === item.inVehicleTrunkId)?.archetype ?? 'sedan'];
    const car = spec.air ? 'plane' : spec.water ? 'boat' : spec.id === 'van' || spec.id === 'pickup' || spec.id === 'truck' ? spec.id : 'car';
    // home, but it is still out in the vehicle
    return { ...(home ? step('trunk', 'Bring it in from', `your ${car}`) : step('trunk', 'Drive it to your', 'Hideout')), car };
  }
  if (!item.holderId) return step('ground', 'Pick it up', 'where it lies');
  if (home) return step('hands', 'Unpack it with', '[E]');
  return o.bulky ? step('hands', 'Load it into a', 'pickup, van or truck') : step('hands', 'Take it to your', 'Hideout');
}

/** Whether the pin on the map belongs to the order, or there is none in its way */
export const parcelIsPinned = ({ pinnedWaypoint: pin }: CareerEconomyState): boolean =>
  !pin || pin.label === DROP_LABEL || pin.label === HOME_PIN || pin.label === PARCEL_PIN;

interface OrderAction {
  prompt: string;
  /** False: only something to read */
  allowed: boolean;
  /** Why it can't be done yet. [E] is free for what is in the way. */
  blocked?: string | null;
}

/**
 * The parcel of a laptop order (#672): a real thing from the Dead-Drop to your home, carried, loaded and searched like
 * other cargo. The order says it exists and the item says where it is; `order.carrier` follows the item, for the save.
 */
export class StoreParcel {
  /** What was in your hand when you picked the parcel up */
  private heldBefore: string | null = null;

  constructor(private readonly sim: GameSimulation) {}

  private get order(): StoreOrder | undefined {
    return this.sim.career.order;
  }

  item(): ItemEntity | undefined {
    return this.sim.items.find((i) => isParcel(i) && !i.consumed);
  }

  /** In a vehicle that hangs on the Key Rack, its load is in the save instead of in the world */
  private onRack(): boolean {
    return Object.values(this.sim.career.storedRoadCars).flat().some(isParcel);
  }

  private create(o: StoreOrder): ItemEntity {
    const { sim } = this;
    const pos = resolveCityPlacementVec3(sim.city, o.drop);
    const item = createItem(o.illicit ? 'order_parcel_illicit' : 'order_parcel', { ...pos, y: pos.y + 0.14 });
    Object.assign(item, { label: parcelName(o), category: o.bulky ? 'bulk' : 'compact', freightJobId: PARCEL_JOB, orderOwner: sim.getLocalAgent().id,
      weightKg: getItemWeightKg(o.product as ItemKind) });
    sim.items.push(item);
    return item;
  }

  /** Takes the parcel out of the world, wherever it is. Out of your hand, you hold what you held before it. */
  remove(): void {
    const me = this.sim.getLocalAgent();
    for (const item of this.sim.items) {
      if (!isParcel(item) || item.consumed) continue;
      const inHand = me.slots[me.activeSlot] === item.id;
      this.sim.removeFreight(item);
      const before = me.slots.indexOf(this.heldBefore);
      if (inHand && this.heldBefore && before >= 0) me.activeSlot = before;
    }
  }

  /** Ends the order: unpacked, refunded or seized */
  clear(): void {
    const c = this.sim.career;
    this.remove();
    delete c.order;
    if (c.pinnedWaypoint && parcelIsPinned(c)) c.pinnedWaypoint = null;
  }

  private pin(): CareerEconomyState['pinnedWaypoint'] {
    const { sim, order: o } = this;
    if (!o) return null;
    const item = o.carrier === ON_THE_GROUND ? this.item() : undefined;
    if (item) return { label: PARCEL_PIN, x: item.pos.x, z: item.pos.z };
    const { x, z } = resolveCityPlacementVec3(sim.city, o.carrier ? 'hideout' : o.drop);
    return { label: o.carrier ? HOME_PIN : DROP_LABEL, x, z };
  }

  route(): void {
    const pin = this.pin();
    if (pin) this.sim.setPinnedWaypoint(pin);
  }

  /** Follows the parcel, but a pin you set yourself stays */
  private repin(): void {
    const c = this.sim.career;
    if (c.pinnedWaypoint && parcelIsPinned(c)) c.pinnedWaypoint = this.pin();
  }

  /** Back to where it came from, for free */
  private returnToDrop(why: string): void {
    const o = this.order!;
    this.remove();
    o.carrier = null;
    this.route();
    saveCareerToStorage(this.sim.career);
    this.sim.sandbox.pushEvent(`${why} The ${parcelName(o)} is back at the Dead-Drop. Collect it again for free.`, 'info');
  }

  /**
   * Logging in with a parcel under way that is not in the world. A resumed game puts it back where the save says. After a
   * longer break vehicles are back where they started, so a big one waits at the Dead-Drop again and a small one is on you.
   */
  recover(resumed: boolean): void {
    const { sim, order: o } = this;
    if (!o?.carrier || this.item() || this.onRack()) return;
    if (o.bulky) {
      const car = resumed ? sim.vehicles.find((v) => v.id === o.carrier && !v.impounded && !v.disabled) : undefined;
      const spec = car && VEHICLE_ARCHETYPES[car.archetype];
      if (!car || !spec?.canHoldBulk || car.trunkSlots.length >= spec.trunkCapacity) {
        o.carrier = null;
        this.route();
        return;
      }
      const item = this.create(o);
      item.inVehicleTrunkId = car.id;
      item.pos = { ...car.pos };
      car.trunkSlots.push(item.id);
      return;
    }
    const me = sim.getLocalAgent();
    if (me.slots.includes(null)) {
      const item = this.create(o);
      giveItemToAgent(me, item);
      item.pos = { ...me.pos };
      o.carrier = me.id;
    } else {
      o.carrier = null;
      this.route();
    }
  }

  step(dt: number): void {
    const { sim, order: o } = this;
    if (!o?.carrier) this.remove(); // none without an order, and none but the one at the Dead-Drop before you collect it
    if (!o) return;
    // Dock-only homes get flat packs that travel by boat, also when you move there with an order under way
    if (o.bulky && isDockHome(sim.career)) this.flatPack(o);
    if (o.carrier) this.follow(o);
    if (o.remaining <= 0) return;
    const before = Math.ceil(o.remaining);
    o.remaining = Math.max(0, o.remaining - dt);
    if (!o.remaining) sim.sandbox.pushEvent(`${o.label} ready at ${DROP_LABEL}${o.bulky ? ' · bring a van' : ''}`, 'gold');
    if (before !== Math.ceil(o.remaining)) saveCareerToStorage(sim.career);
  }

  private flatPack(o: StoreOrder): void {
    const { sim } = this;
    o.bulky = false;
    const old = this.item();
    if (!old) return;
    // a new item, because it also looks smaller from now on
    const item = this.create(o);
    const swap = (id: string | null) => (id === old.id ? item.id : id);
    Object.assign(item, { pos: old.pos, vel: old.vel, yaw: old.yaw, grounded: old.grounded, holderId: old.holderId, inVehicleTrunkId: old.inVehicleTrunkId });
    for (const agent of sim.agents) {
      agent.slots = agent.slots.map(swap);
      for (const p of agent.packed ?? []) if (p.id === old.id) p.id = item.id;
    }
    for (const car of sim.vehicles) car.trunkSlots = car.trunkSlots.map((id) => swap(id)!);
    Object.assign(old, { consumed: true, holderId: null, inVehicleTrunkId: null });
  }

  private follow(o: StoreOrder): void {
    const { sim } = this;
    const item = this.item();
    if (!item) {
      if (!this.onRack()) this.returnToDrop('Your parcel is gone.');
      return;
    }
    const at = item.holderId ?? item.inVehicleTrunkId ?? ON_THE_GROUND;
    if (item.inVehicleTrunkId) {
      const car = sim.vehicles.find((v) => v.id === item.inVehicleTrunkId);
      if (!car || car.impounded || car.disabled) return this.returnToDrop(`The ${car?.label ?? 'vehicle'} can't deliver.`);
    } else if (at === ON_THE_GROUND && item.grounded) {
      const { x, y, z } = item.pos;
      const adrift = item.category === 'bulk' || distXZ(item.pos, sim.getLocalAgent().pos) > ADRIFT_M;
      if (adrift && querySupportSurface(sim.city, x, z, y).isWater) return this.returnToDrop('Your parcel went in the water.');
      const pin = sim.career.pinnedWaypoint;
      if (pin?.label === PARCEL_PIN && Math.hypot(pin.x - x, pin.z - z) > 0.5) this.repin(); // it rolled on
    }
    if (o.carrier === at) return;
    o.carrier = at;
    this.repin();
    saveCareerToStorage(sim.career);
  }

  private action(me: AgentState): (OrderAction & { run?: () => void }) | null {
    const { sim, order: o } = this;
    if (!o || !me.alive) return null;
    if (o.carrier) {
      const item = this.item();
      const home = sim.city.buildings.find((b) => b.id === sim.career.activeHideoutId);
      if (!item || !home || (item.holderId !== me.id && !(me.vehicleId && item.inVehicleTrunkId === me.vehicleId))) return null;
      const there = me.vehicleId
        ? Math.hypot(me.pos.x - home.x, me.pos.z - home.z) <= Math.max(home.width, home.depth) / 2 + HOME_UNLOAD_M
        : me.insideBuildingId === home.id;
      if (!there) return null;
      return { prompt: `[E] Unpack ${o.label} at home`, allowed: true, blocked: sim['unpackBlocked'](o, me), run: () => sim['unpackDelivery']() };
    }
    const drop = resolveCityPlacementVec3(sim.city, o.drop);
    if (distXZ(me.pos, drop) > COLLECT_M || Math.abs(me.pos.y - drop.y) > 3) return null;
    if (o.remaining > 0) return { prompt: `Dead-Drop · ${Math.ceil(o.remaining)}s until delivery`, allowed: false };
    const name = parcelName(o);
    const car = sim.getLocalVehicle();
    if (me.vehicleId) {
      const fits = !o.bulky || (car && VEHICLE_ARCHETYPES[car.archetype].canHoldBulk);
      return { prompt: fits ? `Dead-Drop · [E] Get out to collect the ${name}` : `Dead-Drop · the ${name} needs a pickup, van or truck`, allowed: false };
    }
    if (!me.slots.includes(null)) return { prompt: `Dead-Drop · free a hand for the ${name} [G]`, allowed: false };
    return { prompt: `[E] Collect ${name} · ${o.illicit ? 'illicit' : 'legal'}`, allowed: true, run: () => this.collect(o, me) };
  }

  private collect(o: StoreOrder, me: AgentState): void {
    const { sim } = this;
    const item = this.create(o);
    this.heldBefore = me.slots[me.activeSlot];
    giveItemToAgent(me, item);
    me.activeSlot = me.slots.indexOf(item.id);
    o.carrier = me.id;
    this.route();
    saveCareerToStorage(sim.career);
    sim.sandbox.pushEvent(`Got the ${item.label}.`, 'gold'); // the objective box says what is next, and keeps up
  }

  /** At the Dead-Drop with no free hand: [E] still does whatever else is here */
  handsFull(me: AgentState): string | null {
    const o = this.order;
    return o && !o.carrier && !o.remaining && !me.vehicleId && !me.slots.includes(null) ? this.action(me)?.prompt ?? null : null;
  }

  prompt(me: AgentState): OrderAction | null {
    return this.handsFull(me) ? null : this.action(me);
  }

  /** What [E] does for the order here. False leaves the press for something else. */
  interact(): boolean {
    const { sim } = this;
    const me = sim.getLocalAgent();
    const action = this.action(me);
    if (!action) return false;
    if (action.run && !action.blocked) {
      action.run();
      return true;
    }
    if (me.vehicleId && !action.blocked) return false; // it gets you out
    // hands full, but [E] does something else here, such as loading a trunk
    if (this.handsFull(me) && sim['promptBesideOrders'](me)?.startsWith('[E]')) return false;
    // Let [E] through: what's in the way (moving cargo, the gun on the floor) is often sorted out with it (#479)
    sim.sandbox.pushEvent(action.blocked || action.prompt, 'info');
    return !action.blocked;
  }
}
