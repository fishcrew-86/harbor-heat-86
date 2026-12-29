import { FLEET_ROUTES, newContract } from '../data/fleetConfig';
import { getHideoutPlacementSlots } from '../data/hideoutCatalog';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { CareerEconomyState, FleetContract } from '../data/types';
import { createInitialCareerState, saveCareerToStorage } from '../modes/economy';
import { FleetApp, fleetState } from '../render/fleetApp';
import { FleetBoard } from '../render/fleetBoard';
import { journal } from '../render/burnerPhone';
import { hasFleetApp } from '../sim/fleetApp';
import { cabShift, taxiAction } from '../sim/taxi';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';

/** Dispatching vans from the phone (#648) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Presses a button of the Fleet app as it is on the page now */
function phone(h: AgentHarness, app = new FleetApp()) {
  const page = () => app.page(h.sim.getSnapshot());
  return {
    page,
    press: (action: string) => {
      expect(page().includes(`data-action="${action}"`), `no button ${action} in: ${page()}`);
      const wish = app.press(action, h.sim.getSnapshot());
      if (wish && !('map' in wish)) h.sim.dispatchCommand(h.sim.localPlayerId, { type: 'fleet', payload: wish });
      return wish;
    },
  };
}
const slots = (h: AgentHarness) => h.sim.fleetRuns.map((r) => r.slot).join();

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'fleet app (#648): download it, hire a driver from the street and give the van a route, with no Fleet Screen',
    run: (h) => {
      const { sim } = h, c = sim.career, app = phone(h);
      expect(!hasFleetApp(c) && !app.page().includes('fleet-hire'), 'a new player has to download it');
      sim.dispatchCommand(sim.localPlayerId, { type: 'fleet', payload: { do: 'hire', count: 0 } });
      expect(!c.aiFleetCount, 'no hiring without the app');
      app.press('fleet-get');
      const cash = c.cleanCash;
      expect(hasFleetApp(c) && app.page().includes('No drivers yet'), app.page());
      const twice = app.press('fleet-hire-0');
      sim.dispatchCommand(sim.localPlayerId, { type: 'fleet', payload: twice });
      expect(c.aiFleetCount === 1 && c.cleanCash === cash - 3500, `a double press hires one van: ${c.aiFleetCount}`);
      expect(app.page().includes('A bigger hideout holds more vans.'), 'a full hideout says so');
      for (const route of Object.keys(FLEET_ROUTES)) {
        app.press(`fleet-route-1-${route}`);
        expect(c.fleetContracts[0].assignment === route, `route ${route}`);
      }
      const pin = app.press('fleet-map-1');
      expect(pin && 'map' in pin && pin.map.x === sim.fleetRuns[0].van.pos.x, 'the map button shows where the van is');
      app.press('fleet-route-1-park');
      expect((c.fleetContracts[0].assignment as string) === 'park' && app.page().includes('Recalled'), 'recall');
    },
  },
  {
    name: 'fleet app (#648): letting a driver go takes two presses, and the other vans keep their number, place and pay after a reload',
    run: () => withSavedCareer(() => {
      let h = new AgentHarness({ seed: 3 });
      const c = h.sim.career;
      c.realEstateTier = 2;
      h.cheatCash(40000, 0);
      for (const count of [0, 1, 2]) h.fleet({ do: 'hire', count });
      expect(slots(h) === '1,2,3', slots(h));
      h.fleet({ do: 'route', slot: 3, to: 'fronts' });
      c.fleetContracts[2].earnings = 1234;
      const third = h.sim.fleetRuns[2].van, cash = c.cleanCash, app = phone(h);
      app.press('fleet-open-2');
      app.press('fleet-dismiss-2');
      expect(c.aiFleetCount === 3 && app.page().includes('Sure? No refund'), 'the first press asks');
      app.press('fleet-open-2');
      app.press('fleet-dismiss-2');
      expect(c.aiFleetCount === 3, 'pressing something else takes the question back');
      app.press('fleet-dismiss-2');
      expect((c.aiFleetCount as number) === 2 && slots(h) === '1,3' && c.cleanCash === cash, `two left: ${slots(h)}`);
      expect(h.sim.fleetRuns[1].van === third && !h.sim.vehicles.some((v) => v.id === 'fleet_van_2'), 'van 3 drives on, van 2 is gone');
      expect(!h.sim.agents.some((a) => a.id === 'fleet_van_2_drv'), 'and so is its driver');

      saveCareerToStorage(c);
      h = new AgentHarness({ seed: 4 });
      expect(slots(h) === '1,3' && h.sim.career.fleetContracts[1].assignment === 'fronts' && h.sim.career.fleetContracts[1].earnings === 1234,
        `after a reload: ${slots(h)} ${JSON.stringify(h.sim.career.fleetContracts)}`);
      h.fleet({ do: 'hire', count: 2 });
      expect(h.sim.fleetRuns.map((r) => r.slot).sort().join() === '1,2,3', `the free number is used again: ${slots(h)}`);
      expect(new Set(h.sim.vehicles.map((v) => v.id)).size === h.sim.vehicles.length, 'two vans share an id');
    }),
  },
  {
    name: 'fleet app (#648): a van with your cargo, or you, in it is not let go',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent();
      h.fleet({ do: 'hire', count: 0 });
      const { van } = sim.fleetRuns[0];
      van.trunkSlots.push('something');
      h.fleet({ do: 'dismiss', slot: 1 });
      van.trunkSlots.length = 0;
      me.vehicleId = van.id;
      sim.dispatchCommand(sim.localPlayerId, { type: 'fleet', payload: { do: 'dismiss', slot: 1 } });
      expect(sim.fleetRuns.length === 1, 'the van should stay');
    },
  },
  {
    name: 'fleet app (#648): an older save with vans or a Fleet Screen has the app, its vans and every route',
    run: () => withSavedCareer(() => {
      const load = (change: (c: CareerEconomyState) => void) => {
        const c = createInitialCareerState(1);
        change(c);
        delete (c as Partial<CareerEconomyState>).phoneApps;
        saveCareerToStorage(c);
        return new AgentHarness({ seed: 5 });
      };
      const old = (assignment: FleetContract['assignment'], earnings: number) => ({ ...newContract(), assignment, earnings });
      const h = load((c) => {
        c.realEstateTier = 2;
        c.aiFleetCount = 3;
        c.fleetContracts = [old('rats', 100), old('park', 200), old('fronts', 300)];
      });
      const after = h.sim.fleetRuns.map((r) => `${r.slot} ${r.contract.assignment} ${r.contract.earnings}`).join();
      expect(after === '1 rats 100,2 park 200,3 fronts 300', `the vans came back as ${after}`);
      expect(hasFleetApp(h.sim.career), 'who has vans has the app');
      expect(hasFleetApp(load((c) => { c.placeableInventory.push({ id: 'x', kind: 'fleet_screen', value: 800 }); }).sim.career), 'who has the screen has the app');
      expect(!hasFleetApp(load(() => {}).sim.career), 'anyone else downloads it');
    }),
  },
  {
    name: 'fleet screen (#648): it shows the vans, gives you a load to drive, and leaves dispatch to the phone',
    run: (h) => {
      const { sim } = h, c = sim.career, home = sim.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const spot = getHideoutPlacementSlots(home).find((s) => s.id === 'floor_3')!;
      c.placedHideoutItems.push({ id: 't_fleet', kind: 'fleet_screen', value: 0, hideoutId: home.id, x: spot.x, y: spot.y, z: spot.z, yaw: 0 });
      h.fleet({ do: 'hire', count: 0 });
      h.cheatStation('fleet_screen');
      expect(sim.dispatchStatus().vans.length === 1, 'the screen still tracks the vans');
      h.press('interact');
      expect(c.activeFreightJob && c.aiFleetCount === 1, '[E] is a load for you, and hires nobody');
    },
  },
  {
    name: 'fleet board (#648): the laptop hires, routes, finds and lets go of drivers, and puts the app on the phone',
    run: (h) => {
      const { sim } = h, c = sim.career, board = new FleetBoard();
      h.cheatStation('laptop');
      const press = (action: string, key: string) => {
        const page = board.view(sim.getSnapshot(), true);
        expect(page.includes(`data-action="${action}" data-key="${key}"`), `no ${action} ${key} in: ${page}`);
        if (board.press(action, key)) sim.screens.act(action, key);
      };
      press('fleet_hire', '0');
      sim.screens.act('fleet_hire', '0');
      expect(c.aiFleetCount === 1 && hasFleetApp(c), `a double press hires one van: ${c.aiFleetCount}`);
      expect(!board.view(sim.getSnapshot(), true).includes('fleet_hire'), 'the starter garage is full');
      press('fleet_route', '1:pier');
      expect(c.fleetContracts[0].assignment === 'pier', 'the van gets its route');
      press('fleet_find', '1');
      expect(c.pinnedWaypoint?.label === 'VAN 1' && c.pinnedWaypoint.x === sim.fleetRuns[0].van.pos.x, 'the GPS shows the van');
      expect(!board.view(sim.getSnapshot(), false).includes('<button'), 'the Fleet Screen only shows the vans');
      press('fleet_dismiss', '1');
      expect(c.aiFleetCount === 1 && board.view(sim.getSnapshot(), true).includes('Sure? No refund'), 'the first press asks');
      press('fleet_dismiss', '1');
      expect((c.aiFleetCount as number) === 0 && !sim.fleetRuns.length, 'the second lets the driver go');
    },
  },
  {
    name: 'fleet board (#648): the picture of the trip follows the van from the yard to its delivery, and the badge says how it is',
    run: (h) => {
      h.fleet({ do: 'hire', count: 0 });
      const [run] = h.sim.fleetRuns, far = resolveCityPlacementVec3(h.sim.city, FLEET_ROUTES.east.stop);
      expect(run.along === 0 && fleetState(run).kind === 'dock', `it starts loading at the yard: ${run.along} ${fleetState(run).label}`);
      h.sim.career.clockPausedInOutskirts = false;
      for (let i = 0; i < 100 && !run.route; i++) run.step(h.sim.career, 0.1, () => 0.99, () => {});
      expect(run.along < 0.1 && fleetState(run).label === 'To East Freight', `setting off: ${run.along} ${fleetState(run).label}`);
      Object.assign(run.van.pos, far);
      expect(run.along > 0.99, `at the dock: ${run.along}`);
      run.van.disabled = true;
      run.step(h.sim.career, 0.1, () => 0.99, () => {});
      expect(fleetState(run).kind === 'broken', fleetState(run).label);
    },
  },
  {
    name: 'fleet app (#648): a guest hires with their own money, and the driver is theirs alone',
    run: coop('server', (room, earned) => {
      const [host, guest] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(1);
      const app = phone(guest);
      room.click(guest, () => app.press('fleet-get'));
      room.click(guest, () => app.press('fleet-hire-0'));
      room.tick(1);
      earned(guest, -3500);
      earned(host, 0);
      expect(guest.sim.fleetRuns.length === 1 && !host.sim.fleetRuns.length && !hasFleetApp(host.sim.career), 'the host has neither the app nor the van');
      room.click(guest, () => app.press('fleet-route-1-pier'));
      expect(guest.sim.career.fleetContracts[0].assignment === 'pier', 'the guest gives the orders');
    }) as () => void,
  },
  {
    name: 'cab (#648): a shift is a day cab by day and a night cab by night, and the fare in the Journal is neither',
    run: (h) => {
      const names = [5, 6, 12, 18, 19, 23].map((hour) => cabShift(hour)).join();
      expect(names === 'Night cab,Day cab,Day cab,Day cab,Night cab,Night cab', names);
      h.sim.career.taxiMedallion = true;
      taxiAction(h.sim, 'start');
      expect(h.sim.taxi, 'on duty by day');
      expect(journal(h.sim.getSnapshot(), h.sim.city)[0].title === 'Cab fare', journal(h.sim.getSnapshot(), h.sim.city)[0].title);
    },
  },
];
