import { FLEET_ROUTES } from '../data/fleetConfig';
import type { CareerEconomyState, FleetContract } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { SimFeatureModule } from './featureModule';
import type { GameSimulation } from './simulation';

/** The Fleet app on the burner phone (#648): hire drivers, give them routes and let them go, from anywhere */
export const FLEET_APP = 'Fleet';

export type FleetOrder =
  | { do: 'download' }
  /** `count`: how many vans you had when you pressed, so a double press never hires two */
  | { do: 'hire'; count: number }
  | { do: 'route'; slot: number; to: FleetContract['assignment'] }
  | { do: 'dismiss'; slot: number };

export const hasFleetApp = (c: CareerEconomyState): boolean => c.phoneApps.includes(FLEET_APP);

/** Why this driver can't be let go now */
function whyKeep(sim: GameSimulation, slot: number): string | null {
  const { van } = sim.fleetRuns.find((r) => r.slot === slot)!;
  if (sim.getLocalAgent().vehicleId === van.id) return `Get out of van ${slot} first.`;
  return van.trunkSlots.length ? `Van ${slot} has your cargo in the back. Take it out first.` : null;
}

export function fleetOrder(sim: GameSimulation, order: FleetOrder): void {
  const c = sim.career;
  if (order.do === 'download') {
    if (hasFleetApp(c)) return;
    c.phoneApps.push(FLEET_APP);
    saveCareerToStorage(c);
    return sim.sandbox.pushEvent('Fleet app downloaded. It hires drivers and sends them on routes.', 'success');
  }
  if (!hasFleetApp(c)) return;
  if (order.do === 'hire') {
    if (order.count === c.aiFleetCount) sim.hideoutHireAiFleet();
    return;
  }
  const run = sim.fleetRuns.find((r) => r.slot === order.slot);
  if (!run) return;
  if (order.do === 'route') {
    if (order.to !== 'park' && !Object.hasOwn(FLEET_ROUTES, order.to)) return;
    return sim.assignFleet(order.slot, order.to);
  }
  const no = whyKeep(sim, order.slot);
  if (no) return sim.sandbox.pushEvent(no, 'info');
  sim.dismissFleet(run);
}

/** The laptop's Fleet page gives the same orders, and puts the app on your phone too. `key`: vans you have, a van, or van:route */
export function fleetDesk(sim: GameSimulation, action: string, key: string): void {
  const c = sim.career, [slot, to] = key.split(':');
  if (!hasFleetApp(c)) c.phoneApps.push(FLEET_APP);
  if (action === 'fleet_hire') return fleetOrder(sim, { do: 'hire', count: Number(key) });
  if (action === 'fleet_route') return fleetOrder(sim, { do: 'route', slot: Number(slot), to: to as FleetContract['assignment'] });
  if (action === 'fleet_dismiss') return fleetOrder(sim, { do: 'dismiss', slot: Number(slot) });
  const run = sim.fleetRuns.find((r) => r.slot === Number(slot));
  if (run) sim.setPinnedWaypoint({ label: `VAN ${slot}`, x: run.van.pos.x, z: run.van.pos.z });
}

export function createFleetAppModule(sim: GameSimulation): SimFeatureModule {
  return {
    id: 'fleet_app',
    handleCommand(_ctx, playerId, cmd) {
      if (cmd.type !== 'fleet' || playerId !== sim.localPlayerId) return false;
      fleetOrder(sim, cmd.payload as FleetOrder);
      return true;
    },
  };
}
