import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import { resolveCityPlacementVec3 } from '../data/sites';
import { buyFrontBusiness, saveCareerToStorage } from '../modes/economy';
import { freeSpot, ownMarkers, type OwnMarkerKind, type Spot } from '../render/ownMarkers';
import { DROP_LABEL } from '../sim/storefront';
import { AgentHarness } from './agentHarness';
import { leaveCell } from './leaveCell';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const shown = (h: AgentHarness, kind: OwnMarkerKind) => ownMarkers(h.sim.city, h.sim.getSnapshot()).filter((m) => m.kind === kind);
const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) < 1;
const node = (h: AgentHarness, id: string) => h.sim.city.freightNodes.find((n) => n.id === id)!;
const SEDAN = 'spawn_player_sedan';

export const ownMarkersScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'own markers (#398): your car shows once you leave it, moves with it, and goes when you drive it or put it away',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      try {
        const car = h.sim.getLocalVehicle()!;
        const seen = () => shown(h, 'vehicle').find((m) => m.label === car.label);
        expect(car.id === SEDAN && !seen(), 'the car you are driving is your own arrow');
        h.press('enter_exit');
        expect(seen() && near(seen()!, car.pos), 'a parked car should show where it stands');
        car.pos = { ...car.pos, x: car.pos.x + 60 };
        expect(near(seen()!, car.pos), 'the marker should follow the car');
        expect(shown(h, 'vehicle').length === 2, `only the sedan and your truck: ${shown(h, 'vehicle').map((m) => m.label)}`);

        // borrowing a street car or hiring a van adds nothing
        const stray = h.sim.vehicles.find((v) => !v.isPersonalOwned && !v.driverId)!;
        stray.ownerId = h.sim.getLocalAgent().id;
        h.sim.career.aiFleetCount = 1;
        saveCareerToStorage(h.sim.career);
        h.sim.resetWorld();
        h.press('enter_exit');
        expect(h.sim.fleetRuns.length > 0 && shown(h, 'vehicle').length === 2, 'hired vans and borrowed cars are not marked');

        h.sim.career.storedRoadCars[SEDAN] = [];
        saveCareerToStorage(h.sim.career);
        h.sim.resetWorld();
        expect(!seen(), 'a car put away on the Key Rack is off the map');
      } finally {
        h.dispose();
      }
    }),
  },
  {
    name: 'own markers (#398): a busted car shows at the impound, still does after a reload, and is an ordinary car once paid for',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      try {
        const { sim } = h;
        const lot = resolveCityPlacementVec3(sim.city, 'impound_lot');
        sim.career.heat = 1;
        (sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(sim.getLocalAgent());
        const held = () => shown(h, 'impounded');
        expect(held().length === 1 && near(held()[0], lot) && held()[0].label.endsWith('impounded'), `at the lot: ${JSON.stringify(held())}`);
        expect(!shown(h, 'vehicle').some((m) => near(m, lot)), 'marked twice');
        sim.resetWorld();
        expect(held().length === 1 && near(held()[0], lot), 'still there after a reload');
        leaveCell(h);
        const desk = resolveCityPlacementVec3(sim.city, 'impound_counter');
        sim.career.bankCash = 5000;
        h.cheatTeleport(desk.x, desk.z);
        h.use();
        expect(held().length === 0 && shown(h, 'vehicle').some((m) => near(m, lot)), 'paid for: an ordinary car, still in the lot');
      } finally {
        h.dispose();
      }
    }),
  },
  {
    name: 'own markers (#398): a freight job marks both ends, then the drop-off, survives a reload and clears when cancelled or done',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      try {
        const { sim } = h;
        const ends = () => [shown(h, 'pickup'), shown(h, 'dropoff')] as const;
        expect(ends().every((e) => !e.length), 'no job, no markers');
        sim.hideoutAcceptFreightJob(0);
        const job = sim.career.activeFreightJob!;
        const both = () => {
          const [from, to] = ends();
          return from.length === 1 && near(from[0], node(h, job.pickupNodeId)) && to.length === 1 && near(to[0], node(h, job.dropoffNodeId));
        };
        expect(both(), `pick-up and drop-off: ${JSON.stringify(ends())}`);
        expect(shown(h, 'pickup')[0].label === sim.career.pinnedWaypoint?.label, 'the marker and the job\'s own pin should have one name');
        sim.pinOnMap(null);
        expect(both(), 'clearing your waypoint does not lose the job');
        sim.resetWorld();
        expect(both(), 'the job is back on the map after a reload');
        sim.career.activeFreightJob!.pickedUp = true;
        expect(!shown(h, 'pickup').length && shown(h, 'dropoff').length === 1, 'collected: only the drop-off is left');
        sim.cancelJob('freight');
        expect(ends().every((e) => !e.length), 'cancelled: both gone');

        // and when it's delivered
        sim.hideoutAcceptFreightJob(0);
        const again = sim.career.activeFreightJob!;
        const pallet = sim.items.find((i) => i.freightJobId === again.id && !i.consumed)!;
        const me = sim.getLocalAgent();
        if (me.vehicleId) h.press('enter_exit');
        me.slots.fill(null);
        me.slots[0] = pallet.id;
        pallet.holderId = me.id;
        h.wait(0.1);
        expect(again.pickedUp && !shown(h, 'pickup').length, 'pallet in hand: the pick-up is done');
        const drop = node(h, again.dropoffNodeId);
        h.cheatTeleport(drop.x, drop.z, drop.baseY);
        h.wait(0.2);
        expect(!sim.career.activeFreightJob && ends().every((e) => !e.length), 'delivered: both gone');
      } finally {
        h.dispose();
      }
    }),
  },
  {
    name: 'own markers (#398): cab fares, smuggling runs and dead-drop orders mark where to go, and nothing before you take them',
    run: (h) => {
      const { sim } = h;
      const jobs = () => [...shown(h, 'pickup'), ...shown(h, 'dropoff')];
      sim.career.taxiMedallion = true;
      sim.taxiAction('start');
      expect(sim.taxi && jobs().length === 2 && near(jobs()[0], sim.taxi.pickup) && near(jobs()[1], sim.taxi.destination), `cab fare: ${JSON.stringify(jobs())}`);
      sim.taxiAction('stop');
      expect(!jobs().length, 'off duty: gone');

      const pad = sim.city.sites.find(({ id }) => id.startsWith('smuggle_drop_'))!;
      sim.career.activeSmuggleRun = { dropSiteId: pad.id, dropName: 'island', crates: 2, delivered: 0, payPerCrate: 1 };
      expect(jobs().length === 1 && near(jobs()[0], pad.nodes.drop), 'smuggling run: the island pad');
      sim.cancelJob('smuggle');
      expect(!jobs().length, 'cancelled run: gone');

      const order = { product: 'drill' as const, label: 'Drill', refill: false, bulky: false, illicit: true, remaining: 30, carrier: null as string | null, drop: 'front_pawn' };
      sim.career.order = order;
      expect(jobs().length === 1 && jobs()[0].label === DROP_LABEL, 'an order: its dead-drop');
      order.carrier = sim.getLocalAgent().id;
      expect(!jobs().length && shown(h, 'hideout').length === 1, 'collected: your Hideout is marked already');
      delete sim.career.order;
    },
  },
  {
    name: 'own markers (#398): a front shows as yours once bought, and your Hideout moves when you do',
    run: (h) => {
      const { sim } = h;
      const front = sim.city.frontBusinesses[0];
      expect(!shown(h, 'front').length, 'none owned yet');
      sim.career.bankCash = front.costClean;
      expect(buyFrontBusiness(sim.career, sim.city, front.id).ok && shown(h, 'front').length === 1 && near(shown(h, 'front')[0], front), 'bought: marked');

      const home = () => shown(h, 'hideout');
      const before = home()[0];
      const flat = sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      const pad = getHideoutKeypadWorldPos(flat);
      sim.career.cleanCash = 500000;
      h.press('enter_exit'); // leave the car at the garage
      h.wait(0.5);
      h.cheatTeleport(pad.x, pad.z, flat.baseY);
      h.use();
      expect(sim.career.activeHideoutId === flat.id, `bought and moved in: ${h.observe().events.at(-1)}`);
      expect(home().length === 1 && !near(home()[0], before) && near(home()[0], resolveCityPlacementVec3(sim.city, 'hideout')), 'the marker should move with you');
      const boxes = () => shown(h, 'pickup').filter((m) => m.label === 'MOVING DAY');
      expect(boxes().length === 1, 'your packed things wait at the old place');
      for (const i of sim.items) if (i.movingOwner) i.inVehicleTrunkId = 'spawn_freight_truck';
      expect(!boxes().length, 'loaded up: nothing left to fetch');
    },
  },
  {
    name: 'own markers (#398): crowded badges step aside instead of covering each other, and stay on the map',
    run: () => {
      const taken: Spot[] = [{ x: 60, y: 60, r: 10 }];
      for (let i = 0; i < 8; i++) {
        const at = freeSpot(60, 60, 9, taken, 256, 216);
        expect(taken.every((t) => Math.hypot(t.x - at.x, t.y - at.y) >= t.r + at.r), `badge ${i} covers another: ${JSON.stringify(at)}`);
        expect(at.x >= 9 && at.y >= 9 && at.x <= 247 && at.y <= 207, `badge ${i} is off the map`);
        taken.push(at);
      }
      const alone = freeSpot(200, 30, 9, taken, 256, 216);
      expect(alone.x === 200 && alone.y === 30, 'with room, a badge stays on its place');
    },
  },
];
