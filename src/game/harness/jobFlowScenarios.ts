import { resolveCityPlacementVec3 } from '../data/sites';
import { streetLayout } from '../data/streetLayout';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { saveCareerToStorage } from '../modes/economy';
import { DEAD_DROPS } from '../data/placements';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

interface JobFlowScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const events = (h: AgentHarness) => h.observe().events;
const crates = (h: AgentHarness) => h.sim.items.filter((i) => i.kind === 'smuggle_crate' && !i.consumed);

function toHangarOffice(h: AgentHarness): void {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const office = h.sim.city.sites.find(({ id }) => id === 'private_hangar_2')!.nodes.office;
  h.cheatTeleport(office.x, office.z, office.baseY);
  h.wait(0.2);
}

function toCityHall(h: AgentHarness): void {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const desk = h.sim.city.freightNodes.find((n) => n.kind === 'recycling')!;
  h.cheatTeleport(desk.x, desk.z, desk.baseY);
  h.wait(0.1);
}

const dropPad = (h: AgentHarness) =>
  h.sim.city.sites.find(({ id }) => id === h.sim.career.activeSmuggleRun!.dropSiteId)!.nodes.drop;

export const jobFlowScenarios: JobFlowScenario[] = [
  {
    name: 'smuggling (#482): crates in Hidden Storage or a stored car count, so a run never pays twice',
    run: (h) => {
      const c = h.sim.career;
      toHangarOffice(h);
      expect(h.observe().prompt?.startsWith('[E] Take a smuggling run'), `no prompt at the office desk: ${h.observe().prompt}`);
      h.press('interact');
      const [first, second] = crates(h);
      first.consumed = second.consumed = true;
      c.hiddenItems.push({ kind: 'smuggle_crate', value: 0 });
      c.storedRoadCars.spawn_player_sedan = [createItem('smuggle_crate', { x: 0, y: 0, z: 0 })];
      h.press('interact');
      expect(crates(h).length === 0, `the office handed out ${crates(h).length} more crates while both were stored`);

      // Even with spare crates in hand, only the run's two are paid
      const me = h.sim.getLocalAgent();
      me.slots.fill(null);
      for (let i = 0; i < 3; i++) {
        const spare = createItem('smuggle_crate', me.pos);
        h.sim.items.push(spare);
        if (me.slots.includes(null)) giveItemToAgent(me, spare);
      }
      const carried = me.slots.filter(Boolean).length;
      expect(carried >= 3, `needs three crates in hand, got ${carried}`);
      c.activeSmuggleRun!.delivered = 1;
      const pad = dropPad(h);
      h.cheatTeleport(pad.x, pad.z, pad.baseY);
      h.wait(0.2);
      expect(c.activeSmuggleRun?.delivered === 2, 'one more crate finishes the drops');
      expect(me.slots.filter(Boolean).length === carried - 1, 'spare crates must not be paid on a finished run');
      const strip = h.sim.city.roads.find((r) => r.id === 'public_airstrip')!;
      c.heat = 0;
      h.cheatTeleport(strip.x, strip.z, 0);
      h.wait(0.2);
      expect(!c.activeSmuggleRun, 'returning to County Airstrip settles and clears the run');
    },
  },
  {
    name: 'smuggling (#482): a crate given to someone else is replaced at the office',
    run: (h) => {
      toHangarOffice(h);
      h.press('interact');
      const gang = h.sim.agents.find((a) => a.isBot && !a.isPolice)!;
      crates(h)[0].holderId = gang.id;
      expect(h.observe().prompt === '[E] Re-buy 1 lost crate · $1,000 Clean', `prompt should offer the replacement: ${h.observe().prompt}`);
      h.press('interact');
      expect(crates(h).filter((c) => !c.holderId).length === 2, 'the office should replace the crate');
    },
  },
  {
    name: 'smuggling (#482): a crate dropped onto a building ends up where you can reach it, indoors or out',
    run: (h) => {
      toHangarOffice(h);
      h.press('interact');
      const solid = h.sim.city.buildings.find((b) => b.interior?.dressing === 'walk_in' && Math.min(b.width, b.depth) > 16)!;
      const plane = h.sim.vehicles.find((v) => VEHICLE_ARCHETYPES[v.archetype].air);
      expect(plane, 'no plane to drop from');
      const crate = crates(h)[0];
      crate.inVehicleTrunkId = plane.id;
      plane.trunkSlots = [crate.id];
      plane.pos = { x: solid.x, y: solid.baseY + solid.height + 12, z: solid.z };
      plane.vel = { x: 0, y: 0, z: 0 };
      plane.speed = 0;
      plane.grounded = false;
      (h.sim as unknown as { tryKickOutCrate(a: unknown, v: unknown): void }).tryKickOutCrate(h.sim.getLocalAgent(), plane);
      expect(!crate.inVehicleTrunkId, `the crate should leave the hold: ${events(h)[0]}`);
      h.wait(20);
      expect(crate.grounded && crate.pos.y < 0.6, `crate should come to rest at street level, not at ${crate.pos.y.toFixed(1)}`);
      const stuckIn = h.sim.city.props.find((q) => q.solid && q.baseY < 1 && Math.abs(crate.pos.x - q.x) < q.width / 2 && Math.abs(crate.pos.z - q.z) < q.depth / 2);
      expect(!stuckIn, `crate landed inside ${stuckIn?.id}`);
      h.cheatTeleport(crate.pos.x, crate.pos.z, crate.pos.y);
      h.press('interact');
      expect(crate.holderId === h.sim.getLocalAgent().id, `the crate should be in reach: ${h.observe().prompt}`);
    },
  },
  {
    name: 'jobs (#482): freight and smuggling runs can be cancelled, and taxi work opens up again',
    run: (h) => {
      const { sim } = h;
      const c = sim.career;
      sim.hideoutAcceptFreightJob(0);
      const pallets = () => sim.items.filter((i) => i.kind === 'freight_pallet' && !i.consumed).length;
      expect(c.activeFreightJob && pallets() === 1, 'freight should start');
      sim.cancelJob('freight');
      expect(!c.activeFreightJob && pallets() === 0 && !c.pinnedWaypoint, 'cancelling freight clears the job, its pallet and its pin');

      toHangarOffice(h);
      c.cleanCash = Math.max(c.cleanCash, 5000);
      h.press('interact');
      crates(h)[0].consumed = true;
      c.hiddenItems.push({ kind: 'smuggle_crate', value: 0 });
      const cash = c.cleanCash;
      sim.cancelJob('smuggle');
      expect(!c.activeSmuggleRun && !crates(h).length && !c.hiddenItems.length && !c.pinnedWaypoint, 'cancelling a run takes every crate back');
      expect(c.cleanCash === cash + 1500, 'cancelling returns only the $1,500 Clean damage deposit (crate deposit forfeited)');

      toHangarOffice(h);
      c.cleanCash = Math.max(c.cleanCash, 5000);
      h.press('interact');
      c.placedHideoutItems.push({ id: 'crate-at-home', hideoutId: c.activeHideoutId!, kind: 'smuggle_crate', value: 0, x: 0, y: 0, z: 0, yaw: 0 });
      sim.cancelJob('smuggle');
      expect(!c.placedHideoutItems.some((p) => p.kind === 'smuggle_crate'), 'a crate set down at home would come back after a reload');

      c.taxiMedallion = true;
      const car = sim.vehicles.find((v) => v.archetype === 'sedan' && v.ownerId === sim.getLocalAgent().id)!;
      sim.getLocalAgent().vehicleId = car.id;
      car.driverId = sim.getLocalAgent().id;
      sim.taxiAction('start');
      const jobKind = () => sim.career.activeFreightJob?.kind;
      expect(jobKind() === 'taxi', `taxi should start after cancelling: ${events(h)[0]}`);
      sim.cancelJob('freight');
      expect(jobKind() === 'taxi', 'cancelling freight must not touch a taxi fare');
    },
  },
  {
    name: 'freight (#482): delivering keeps a pin you set yourself',
    run: (h) => {
      const { sim } = h;
      const c = sim.career;
      const deliver = () => {
        const job = c.activeFreightJob!;
        const pallet = sim.items.find((i) => i.freightJobId === job.id && !i.consumed)!;
        const me = sim.getLocalAgent();
        me.slots.fill(null);
        giveItemToAgent(me, pallet);
        h.wait(0.1);
        expect(job.pickedUp && c.pinnedWaypoint?.label.startsWith('DELIVER'), 'the pallet in hand should pin the drop-off');
        return () => {
          const drop = sim.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
          h.cheatTeleport(drop.x, drop.z, drop.baseY);
          h.wait(0.1);
          expect(!c.activeFreightJob, 'the pallet should be delivered');
        };
      };
      if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
      sim.hideoutAcceptFreightJob(0);
      deliver()();
      expect(!c.pinnedWaypoint, 'the job\'s own pin goes away');
      toCityHall(h); // away from the depot
      sim.hideoutAcceptFreightJob(0);
      const finish = deliver();
      const far = resolveCityPlacementVec3(sim.city, 'impound_lot');
      sim.setPinnedWaypoint({ label: 'My pin', x: far.x, z: far.z });
      finish();
      expect(sim.career.pinnedWaypoint?.label === 'My pin', 'your own pin should survive the delivery');
    },
  },
  {
    name: 'city hall (#482): full hands get a message instead of bags on the floor',
    run: (h) => {
      toCityHall(h);
      const me = h.sim.getLocalAgent();
      while (me.slots.includes(null)) {
        const it = createItem('cyber_stash', me.pos);
        h.sim.items.push(it);
        giveItemToAgent(me, it);
      }
      const bags = () => h.sim.items.filter((i) => i.kind === 'garbage_bag').length;
      const before = bags();
      expect(h.observe().prompt?.startsWith('Hands full'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      h.press('interact');
      expect(bags() === before, `${bags() - before} bags were left on the floor`);
      expect(events(h).some((e) => e.includes('hands are full')), 'the player should be told why');

      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan' && v.ownerId === me.id)!;
      car.pos = { ...me.pos, x: me.pos.x + 1.8 };
      car.vel = { x: 0, y: 0, z: 0 };
      car.yaw = 0;
      expect(h.observe().prompt?.startsWith('[E] Enter'), `at a car door: ${h.observe().prompt}`);
      h.press('interact');
      expect(me.vehicleId === car.id, 'full hands should not stop you getting into your car');
    },
  },
  {
    name: 'saves (#482): scooped litter stays gone and a collected parcel stays collected after a reload',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      const c = h.sim.career;
      toCityHall(h);
      h.sim.getLocalAgent().slots.fill(null);
      h.press('interact');
      const me = h.sim.getLocalAgent();
      me.activeSlot = me.slots.findIndex(Boolean);
      const litter = streetLayout(h.sim.city).props.find((p) => p.asset === 'litter' && p.z > 100)!;
      h.cheatTeleport(litter.x, litter.z);
      h.press('interact');
      const scooped = h.sim.getSnapshot().collectedLitterIds;
      expect(scooped.length === 1, 'litter should be scooped');

      c.order = { product: 'drill', label: 'Drill', refill: false, bulky: false, illicit: false, remaining: 0, carrier: null, drop: DEAD_DROPS[0] };
      const drop = resolveCityPlacementVec3(h.sim.city, c.order.drop);
      h.cheatTeleport(drop.x, drop.z, drop.y);
      h.press('interact');
      expect(c.order?.carrier, 'the parcel should be collected');

      h.sim.dispose();
      const again = new AgentHarness();
      expect(again.sim.getSnapshot().collectedLitterIds.join() === scooped.join(), 'the litter came back after a reload');
      expect(again.sim.career.order?.carrier, 'the parcel went back to the Dead-Drop after a reload');
      again.sim.career.week++;
      saveCareerToStorage(again.sim.career);
      const nextWeek = new AgentHarness();
      expect(!nextWeek.sim.getSnapshot().collectedLitterIds.length, 'the same day next week brings new litter');
      nextWeek.sim.dispose();
      again.sim.career.day++;
      again.wait(0.1);
      expect(!again.sim.getSnapshot().collectedLitterIds.length, 'a new day brings new litter');
    }),
  },
];
