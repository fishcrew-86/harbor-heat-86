import type { GameSimulation } from '../sim/simulation';
import { resolveCityPlacementVec3 } from '../data/sites';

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
    if (c.order.bulky) me.vehicleId = sim.vehicles.find(v => v.archetype === 'truck' || v.archetype === 'van')!.id;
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
