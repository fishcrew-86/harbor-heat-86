import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { ItemEntity, StoreOrder, VehicleState } from '../data/types';
import type { GameSimulation } from '../sim/simulation';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentHarness } from './agentHarness';

/** Walk up to the Dead-Drop with your order and take the parcel in your hands (#672) */
export function collectParcel(h: AgentHarness): ItemEntity {
  const { sim } = h, me = sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  const drop = resolveCityPlacementVec3(sim.city, sim.career.order!.drop);
  h.cheatTeleport(drop.x, drop.z, drop.y);
  h.press('interact');
  const parcel = sim.storeParcel.item();
  if (parcel?.holderId !== me.id || sim.career.order?.carrier !== me.id) throw new Error(`No parcel in hand: ${h.observe().events}`);
  return parcel;
}

/** Bring a car's tail up to where you stand, with room for it there */
export function backUp(h: AgentHarness, car: VehicleState): void {
  const { sim } = h, me = sim.getLocalAgent();
  car.driverId = null;
  car.trunkOpen = false;
  for (let turn = 0; turn < 8; turn++) {
    const yaw = turn * Math.PI / 4, away = VEHICLE_ARCHETYPES[car.archetype].length / 2 + 0.9;
    Object.assign(car, { yaw, speed: 0, vel: { x: 0, y: 0, z: 0 }, pos: { x: me.pos.x + Math.sin(yaw) * away, y: me.pos.y, z: me.pos.z + Math.cos(yaw) * away } });
    if (h.observe().prompt?.startsWith(`[E] Open ${car.label}`)) return;
  }
  throw new Error(`No room for the ${car.label}: ${h.observe().prompt}`);
}

/** [E] opens the trunk, [E] puts in what you hold */
export function loadParcel(h: AgentHarness, car: VehicleState): void {
  backUp(h, car);
  h.press('interact');
  h.press('interact');
  if (h.sim.career.order?.carrier !== car.id) throw new Error(`The parcel isn't in the ${car.label}: ${h.observe().events}`);
}

/** An order that is already on its way home when a test starts */
export function giveParcel(sim: GameSimulation, order: Omit<StoreOrder, 'remaining' | 'carrier'>, carrier: string = sim.getLocalAgent().id): ItemEntity {
  sim.career.order = { ...order, remaining: 0, carrier };
  sim.storeParcel.recover(true);
  const parcel = sim.storeParcel.item();
  if (!parcel) throw new Error('No room for the parcel');
  return parcel;
}

/** Give unrelated scenarios their starting gear through the same checkout and handoffs.
 * Skip the travel time without exposing instant purchases in the command protocol. */
export function deliverFixture(sim: GameSimulation, product: string): void {
  const me = sim.getLocalAgent(), c = sim.career;
  const desk = sim.laptopStatus().placed!;
  const { pos, vehicleId, insideBuildingId } = me;
  const waypoint = c.pinnedWaypoint;
  try {
    me.vehicleId = null;
    me.insideBuildingId = desk.hideoutId;
    me.pos = { x: desk.x, y: desk.y, z: desk.z };
    sim.placeOrder(product);
    if (!c.order) return;
    c.order.remaining = 0;
    me.insideBuildingId = null;
    me.pos = resolveCityPlacementVec3(sim.city, c.order.drop);
    sim.interactOrder();
    me.pos = { x: desk.x, y: desk.y, z: desk.z };
    me.insideBuildingId = desk.hideoutId;
    sim.interactOrder();
    if (c.order) throw new Error(`Fixture delivery failed: ${product}`);
  } finally {
    Object.assign(me, { pos, vehicleId, insideBuildingId });
    c.pinnedWaypoint = waypoint;
  }
}
