import { pickupSpace } from './inventory';
import { isGun, spareRounds } from '../data/gunConfig';
import { isPrinter, ITEM_TEMPLATES } from '../data/itemConfig';
import { LITTER_BAG } from '../data/litterConfig';
import { newPrinterState } from '../modes/printers';
import type { AgentState, CityConfig, ItemEntity, ItemKind, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { computeCargoMassKg, formatCargoLoadGauge } from './cargoWeight';
import { distXZ, querySupportSurface } from './math';

/** Moving cargo and laptop parcels: nobody else can take these */
export const cargoOwner = (item: ItemEntity): string | undefined => item.movingOwner ?? item.orderOwner;

let itemCounter = 1;
const USED_ITEM_SEC = 5;

export function createItem(templateKey: keyof typeof ITEM_TEMPLATES, pos: Vec3): ItemEntity {
  const tpl = ITEM_TEMPLATES[templateKey];
  return {
    id: `item_${itemCounter++}`,
    kind: tpl.kind,
    category: tpl.category,
    label: tpl.label,
    value: tpl.value,
    inVehicleTrunkId: null,
    holderId: null,
    ammo: tpl.ammo,
    spareAmmo: isGun(tpl.kind) ? spareRounds(tpl.kind) : undefined,
    trashCount: tpl.kind === 'garbage_bag' ? 0 : undefined,
    freightIntegrity: tpl.kind === 'freight_pallet' || tpl.kind === 'organ_cooler' ? 100 : undefined,
    printer: isPrinter(tpl.kind) ? newPrinterState() : undefined,
    pos: { ...pos },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    grounded: true,
    consumed: false,
  };
}

export function getActiveItem(agent: AgentState, items: ItemEntity[]): ItemEntity | null {
  const id = agent.slots[agent.activeSlot];
  if (!id) return null;
  return items.find((i) => i.id === id) ?? null;
}

export function getFirstEmptySlot(agent: AgentState): number {
  if (agent.slots[agent.activeSlot] === null) return agent.activeSlot;
  return agent.slots.findIndex((s) => s === null);
}

export function tryPickupNearestItem(agent: AgentState, items: ItemEntity[], maxRange = 3.5, skip?: (item: ItemEntity) => boolean): ItemEntity | null {
  if (agent.vehicleId) return null;

  const slot = getFirstEmptySlot(agent);

  let best: ItemEntity | null = null;
  let bestDist = maxRange;
  for (const item of items) {
    if (cargoOwner(item) && cargoOwner(item) !== agent.id) continue;
    if (item.holderId || item.inVehicleTrunkId || item.consumed || skip?.(item)) continue;
    const d = distXZ(agent.pos, item.pos);
    if (d < bestDist && Math.abs(agent.pos.y - item.pos.y) < 2.2) {
      bestDist = d;
      best = item;
    }
  }
  if (!best) return null;

  if (slot === -1) {
    const placement = pickupSpace(agent, items, best);
    if (!placement) return null;
    (agent.packed ??= []).push(placement);
  } else {
    agent.slots[slot] = best.id;
    agent.activeSlot = slot;
  }
  best.holderId = agent.id;
  best.grounded = false;
  best.vel = { x: 0, y: 0, z: 0 };
  return best;
}

export function giveItemToAgent(agent: AgentState, item: ItemEntity): boolean {
  const slot = getFirstEmptySlot(agent);
  if (slot === -1) return false;
  item.holderId = agent.id;
  item.inVehicleTrunkId = null;
  item.grounded = false;
  agent.slots[slot] = item.id;
  return true;
}

export function dropActiveItem(agent: AgentState, items: ItemEntity[], tossSpeed = 4.0, id = agent.slots[agent.activeSlot]): ItemEntity | null {
  const item = items.find(i => i.id === id && !i.consumed && i.holderId === agent.id);
  if (!item) return null;
  const slot = agent.slots.indexOf(id);
  if (slot >= 0) agent.slots[slot] = null;
  else if (agent.packed?.some(p => p.id === id)) agent.packed = agent.packed.filter(p => p.id !== id);
  else return null;
  item.holderId = null;
  item.grounded = false;
  const fwdX = Math.sin(agent.yaw);
  const fwdZ = Math.cos(agent.yaw);
  item.pos = { x: agent.pos.x + fwdX * 1.1, y: agent.pos.y + 1.05, z: agent.pos.z + fwdZ * 1.1 };
  item.vel = { x: fwdX * tossSpeed + agent.vel.x * 0.4, y: 2.6, z: fwdZ * tossSpeed + agent.vel.z * 0.4 };
  item.yaw = agent.yaw;
  return item;
}

/** Why this can't be loaded into that vehicle, or null when it can */
export function whyNotInTrunk(item: ItemEntity, vehicle: VehicleState): string | null {
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  if (item.needsTruck && vehicle.archetype !== 'truck') return 'Steel needs a box truck. Pin yours in Jobly [P]';
  if (item.category === 'bulk' && !spec.canHoldBulk) {
    return `${ITEM_TEMPLATES[item.kind]?.shortLabel ?? item.label} won't fit the ${vehicle.label} · needs a pickup, van, truck or plane`;
  }
  if (vehicle.trunkSlots.length >= spec.trunkCapacity) return `${vehicle.label} trunk is full (${spec.trunkCapacity}/${spec.trunkCapacity})`;
  return null;
}

/** What you hear when you try to get in with a bulk load in your hands */
export function cabinRefusal(item: ItemEntity, vehicle?: VehicleState): string {
  const refused = vehicle && whyNotInTrunk(item, vehicle);
  const next = refused && !item.needsTruck && !VEHICLE_ARCHETYPES[vehicle.archetype].canHoldBulk
    ? 'Find a pickup, van, truck or plane. Load it in the trunk first' : refused || 'Load it in the trunk first';
  return `${item.label} is too big for the cabin. ${next}.`;
}

/**
 * Enforces Compact vs Heavy Bulk rules:
 * - Compact items fit in any vehicle trunk.
 * - Heavy Bulk items (Bank Vault Gold Duffels, Freight Pallets) require a pickup, van or truck!
 */
export function loadOrUnloadVehicleTrunk(
  agent: AgentState,
  vehicle: VehicleState,
  items: ItemEntity[]
): { ok: boolean; message: string } {
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  if (!vehicle.trunkOpen) {
    vehicle.trunkOpen = true;
    vehicle.cargoMassKg = computeCargoMassKg(vehicle, items);
    return {
      ok: true,
      message: `Opened ${vehicle.label} trunk (${vehicle.trunkSlots.length}/${spec.trunkCapacity} · ${formatCargoLoadGauge(vehicle, items)}${spec.canHoldBulk ? ', BULK OK' : ', COMPACT ONLY'}).`,
    };
  }

  const active = getActiveItem(agent, items);
  if (active) {
    const refused = whyNotInTrunk(active, vehicle);
    // a full trunk also says how heavy it is (#7)
    if (refused) return { ok: false, message: refused.includes('trunk is full') ? `${refused.slice(0, -1)} · ${formatCargoLoadGauge(vehicle, items)}).` : `${refused}.` };
    agent.slots[agent.activeSlot] = null;
    active.holderId = null;
    active.inVehicleTrunkId = vehicle.id;
    vehicle.trunkSlots.push(active.id);
    vehicle.cargoMassKg = computeCargoMassKg(vehicle, items);
    return { ok: true, message: `Loaded ${active.label} into ${vehicle.label} trunk (${vehicle.trunkSlots.length}/${spec.trunkCapacity} · ${formatCargoLoadGauge(vehicle, items)}).` };
  }

  // Empty hand -> unload top trunk item (or close trunk if empty)
  if (vehicle.trunkSlots.length > 0) {
    const itemId = vehicle.trunkSlots.at(-1)!;
    const item = items.find((i) => i.id === itemId);
    if (item && cargoOwner(item) && cargoOwner(item) !== agent.id) return { ok: false, message: 'Owner only.' };
    if (item && giveItemToAgent(agent, item)) {
      vehicle.trunkSlots.pop();
      vehicle.cargoMassKg = computeCargoMassKg(vehicle, items);
      return { ok: true, message: `Unloaded ${item.label} from trunk (${formatCargoLoadGauge(vehicle, items)}).` };
    }
  }
  vehicle.trunkOpen = false;
  return { ok: true, message: `Closed ${vehicle.label} trunk.` };
}

/** Load a specific item from the agent's hands into a vehicle trunk/hold (#648 two-pane transfer). */
export function loadItemIntoVehicleTrunk(
  agent: AgentState,
  vehicle: VehicleState,
  items: ItemEntity[],
  itemId: string
): { ok: boolean; message: string } {
  const slotIdx = agent.slots.indexOf(itemId);
  const item = slotIdx >= 0 ? items.find((i) => i.id === itemId && !i.consumed) : undefined;
  if (!item) return { ok: false, message: 'That item is not in your hands.' };
  const spec = VEHICLE_ARCHETYPES[vehicle.archetype];
  if (vehicle.trunkSlots.length >= spec.trunkCapacity) {
    return { ok: false, message: `${vehicle.label} is full (${spec.trunkCapacity}/${spec.trunkCapacity}).` };
  }
  if (item.needsTruck && vehicle.archetype !== 'truck') {
    return { ok: false, message: 'Steel needs a box truck. Pin yours in Jobly [P].' };
  }
  if (item.category === 'bulk' && !spec.canHoldBulk) {
    return { ok: false, message: `${item.label} is HEAVY BULK — requires a pickup, van or truck.` };
  }
  agent.slots[slotIdx] = null;
  item.holderId = null;
  item.inVehicleTrunkId = vehicle.id;
  vehicle.trunkOpen = true;
  vehicle.trunkSlots.push(item.id);
  return { ok: true, message: `Loaded ${item.label} into ${vehicle.label} (${vehicle.trunkSlots.length}/${spec.trunkCapacity}).` };
}

/** Unload a specific item from a vehicle trunk/hold into the agent's hands (#648 two-pane transfer). */
export function unloadItemFromVehicleTrunk(
  agent: AgentState,
  vehicle: VehicleState,
  items: ItemEntity[],
  itemId: string
): { ok: boolean; message: string } {
  const idx = vehicle.trunkSlots.indexOf(itemId);
  const item = idx >= 0 ? items.find((i) => i.id === itemId && !i.consumed) : undefined;
  if (!item) return { ok: false, message: 'That item is no longer in the trunk.' };
  if (cargoOwner(item) && cargoOwner(item) !== agent.id) return { ok: false, message: 'Owner only.' };
  if (!giveItemToAgent(agent, item)) return { ok: false, message: 'Hands are full (3/3).' };
  vehicle.trunkSlots.splice(idx, 1);
  return { ok: true, message: `Took ${item.label} from ${vehicle.label}.` };
}

export function handOffActiveItem(
  giver: AgentState,
  receiver: AgentState,
  items: ItemEntity[]
): { ok: boolean; item?: ItemEntity; reason?: string } {
  const active = getActiveItem(giver, items);
  if (!active) return { ok: false, reason: 'Nothing held to hand off.' };
  if (active.movingOwner) return { ok: false, reason: 'Moving cargo stays with its owner.' };
  if (active.orderOwner) return { ok: false, reason: `The ${active.label} is your order. Unpack it at home.` };
  const targetSlot = getFirstEmptySlot(receiver);
  if (targetSlot === -1) return { ok: false, reason: `${receiver.name} has full hands.` };

  giver.slots[giver.activeSlot] = null;
  active.holderId = receiver.id;
  receiver.slots[targetSlot] = active.id;
  return { ok: true, item: active };
}

export function spillOneItemOnImpact(
  agent: AgentState,
  items: ItemEntity[],
  roll: () => number = Math.random
): ItemEntity | null {
  for (let i = 0; i < agent.slots.length; i++) {
    const id = agent.slots[i];
    if (!id) continue;
    const item = items.find((it) => it.id === id);
    if (!item) continue;
    agent.slots[i] = null;
    item.holderId = null;
    item.grounded = false;
    const angle = roll() * Math.PI * 2;
    item.pos = { x: agent.pos.x, y: agent.pos.y + 1.5, z: agent.pos.z };
    item.vel = { x: Math.cos(angle) * 5.0, y: 5.5, z: Math.sin(angle) * 5.0 };
    return item;
  }
  return null;
}

/**
 * Cash in every held item whose kind is accepted (hideout cash drop, fence).
 * Accepted items are consumed; returns the total value paid out.
 */
export function cashInCarriedItems(
  agent: AgentState,
  items: ItemEntity[],
  acceptedKinds: ItemKind[]
): { cashedIn: ItemEntity[]; total: number } {
  const cashedIn: ItemEntity[] = [];
  let total = 0;
  for (let i = 0; i < agent.slots.length; i++) {
    const id = agent.slots[i];
    if (!id) continue;
    const item = items.find((it) => it.id === id);
    if (!item || !acceptedKinds.includes(item.kind)) continue;
    agent.slots[i] = null;
    item.holderId = null;
    item.consumed = true;
    cashedIn.push(item);
    total += item.value;
  }
  return { cashedIn, total };
}

/**
 * Takes used-up items (sold, delivered, merged into a bundle) off the list, or a long session keeps every one of them.
 * They go on the second look, so the screen and other players' games have seen them used up first.
 */
export class UsedItems {
  private seen = new WeakSet<ItemEntity>();
  private sec = 0;

  sweep(items: ItemEntity[], dt: number): ItemEntity[] {
    if ((this.sec += dt) < USED_ITEM_SEC) return items;
    this.sec = 0;
    const kept = items.filter((i) => !(i.consumed && this.seen.has(i)));
    for (const i of kept) if (i.consumed) this.seen.add(i);
    return kept;
  }
}

export function stepWorldItems(items: ItemEntity[], agents: AgentState[], city: CityConfig, dt: number): void {
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  for (const item of items) {
    if (item.consumed || item.inVehicleTrunkId) continue;

    if (item.holderId) {
      const holder = agentMap.get(item.holderId);
      if (holder) {
        const fwdX = Math.sin(holder.yaw);
        const fwdZ = Math.cos(holder.yaw);
        // The holder's right-hand side (see stepAgentOnFoot)
        const rightX = -Math.cos(holder.yaw);
        const rightZ = Math.sin(holder.yaw);
        item.pos.x = holder.pos.x + rightX * 0.42 + fwdX * 0.28;
        item.pos.y = holder.pos.y + (holder.vehicleId ? 1.15 : 0.92);
        item.pos.z = holder.pos.z + rightZ * 0.42 + fwdZ * 0.28;
        item.yaw = holder.yaw;
      }
      continue;
    }

    if (!item.grounded) {
      // under a parachute (#257) it sinks at a steady few metres a second and keeps drifting with the plane's way
      const chute = Boolean(item.chute);
      item.vel.y = chute ? Math.max(item.vel.y - 18.0 * dt, -4.5) : item.vel.y - 18.0 * dt;
      item.pos.x += item.vel.x * dt;
      item.pos.y += item.vel.y * dt;
      item.pos.z += item.vel.z * dt;
      item.vel.x *= Math.max(0, 1 - dt * (chute ? 0.35 : 1.4));
      item.vel.z *= Math.max(0, 1 - dt * (chute ? 0.35 : 1.4));

      const surf = querySupportSurface(city, item.pos.x, item.pos.z, item.pos.y);
      const restY = surf.y + (item.printer ? 0.02 : 0.14); // printers stand on their base
      if (item.pos.y <= restY) {
        item.pos.y = restY;
        if (chute) {
          item.chute = false;
          item.vel = { x: 0, y: 0, z: 0 };
          item.grounded = true;
        } else if (Math.abs(item.vel.y) > 2.0) {
          item.vel.y = -item.vel.y * 0.28;
          item.vel.x *= 0.55;
          item.vel.z *= 0.55;
        } else {
          item.vel = { x: 0, y: 0, z: 0 };
          item.grounded = true;
        }
      }
    }
  }
}

/** Put saved litter back into a Community Service bag. Anything but a whole count up to a full bag is an empty bag. */
export function fillTrashBag(bag: ItemEntity, count: unknown): void {
  if (bag.kind !== 'garbage_bag' || !Number.isInteger(count) || (count as number) < 1) return;
  bag.trashCount = Math.min(LITTER_BAG, count as number);
  bag.label = `${ITEM_TEMPLATES.garbage_bag.label} (${bag.trashCount}/${LITTER_BAG})`;
}
