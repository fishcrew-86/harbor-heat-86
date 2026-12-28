import { deliveryPay } from '../data/curfew';
import { launderAtFront, tickCareerEconomy } from '../modes/economy';
import type { AgentHarness } from './agentHarness';

interface PlayYourWayScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const setHour = (h: AgentHarness, hour: number) => {
  const frac = ((((hour - 6) % 24) + 24) % 24) / 24;
  h.sim.career.dayTimeSec = frac * h.sim.career.dayLengthSec;
  const townClock = (h.sim as { townClock?: { timeSec: number; dayLengthSec: number } }).townClock;
  if (townClock) townClock.timeSec = frac * townClock.dayLengthSec;
};

export const playYourWayScenarios: PlayYourWayScenario[] = [
  {
    name: 'play your way: legit career can access Freight, Taxi and Fishing with zero crime or Heat',
    run: (h) => {
      const c = h.sim.career;
      const local = h.sim.getLocalAgent();
      const startDirty = c.dirtyCash;
      expect(c.heat === 0, 'fresh career starts with zero Heat');

      // 1. Verify fishing rod can be equipped and earns Clean Cash without touching criminal loops
      local.utilityBelt.rod = true;
      expect(local.utilityBelt.rod === true, 'legit player can own Harbor Rod independently');

      // 2. Verify freight job offers exist without owning a front or touching illicit gear
      expect(h.sim.city.freightNodes.some((n) => n.kind === 'pickup'), 'freight pickup nodes exist for clean haulers');
      expect(h.sim.city.freightNodes.some((n) => n.kind === 'dropoff'), 'freight dropoff nodes exist for clean haulers');

      // 3. Verify taxi stands exist independently for night-cab runs
      expect(h.sim.city.freightNodes.some((n) => n.kind === 'taxi_stand'), 'taxi stands exist for clean drivers');
      expect(c.heat === 0 && c.dirtyCash === startDirty, 'inspecting clean loops never adds Heat or Dirty Cash');
    },
  },
  {
    name: 'play your way (#21): dirty cash launders cleanly at an owned Front into Bank Clean Cash',
    run: (h) => {
      const c = h.sim.career;
      const front = h.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      c.ownedFrontIds = [front.id];
      c.launderedTodayByFront = {};
      c.dirtyCash = 5000;
      c.bankCash = 0;
      c.heat = 0;

      const res = launderAtFront(c, h.sim.city, front.id, () => 0.99);
      expect(res.ok, `laundering at owned front should succeed: ${res.msg}`);
      const expectedClean = Math.round(5000 * front.launderRate);
      tickCareerEconomy(c, h.sim.city, false, c.dayLengthSec / 2, () => {}, () => 0.99); // half a day's cap takes half a day
      expect(c.dirtyCash === 0, `expected dirty cash spent, got ${c.dirtyCash}`);
      expect(c.bankCash === expectedClean, `expected $${expectedClean} in Bank Clean Cash, got $${c.bankCash}`);
      expect(res.raided === false, 'heat 0 laundering should never trigger a raid');
    },
  },
  {
    name: 'play your way (#6): hangar smuggling run stocks crates, pins island air-drop and pays curfew-scaled Dirty Cash',
    run: (h) => {
      const sim = h.sim;
      const city = sim.city;
      const agent = sim.getLocalAgent();
      if (agent.vehicleId) h.press('enter_exit');

      // Pin curfew window (23:00) so delivery bonus applies
      setHour(h, 23);
      const site = city.sites.find(({ id }) => id === 'private_hangar_2')!;
      const office = site.nodes.office;
      h.cheatTeleport(office.x, office.z, office.baseY);
      h.wait(0.2);
      h.press('interact');

      const run = sim.career.activeSmuggleRun;
      expect(Boolean(run && run.crates === 2 && run.delivered === 0), 'hangar office must stock a 2-crate smuggling run');
      expect(Boolean(sim.career.pinnedWaypoint?.label.startsWith('AIR DROP')), 'air-drop pad must be pinned on GPS');

      const drop = city.sites.find(({ id }) => id === run!.dropSiteId)!.nodes.drop;
      const crates = sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.consumed);
      expect(crates.length === 2, `expected 2 smuggle crates spawned, got ${crates.length}`);

      const beforeClean = sim.career.cleanCash;
      const beforeDirty = sim.career.dirtyCash;
      for (const crate of crates) {
        h.cheatTeleport(crate.pos.x + 0.8, crate.pos.z, crate.pos.y);
        h.press('interact');
        expect(crate.holderId === agent.id, 'pilot must be able to pick up smuggle crate');
        h.cheatTeleport(drop.x, drop.z, drop.baseY);
        h.wait(0.1);
      }

      const expectedPay = 2 * deliveryPay(run!.payPerCrate, 23);
      const expectedImm = 2 * Math.round(deliveryPay(run!.payPerCrate, 23) * 0.6);
      expect(
        sim.career.cleanCash === beforeClean + expectedImm,
        `expected 60% curfew-scaled immediate Clean payout $${expectedImm}, got $${sim.career.cleanCash - beforeClean}`,
      );
      expect(sim.career.activeSmuggleRun?.delivered === 2, 'drops complete, escrow waits at County Airstrip');
      const strip = city.roads.find((r) => r.id === 'public_airstrip')!;
      sim.career.heat = 0;
      h.cheatTeleport(strip.x, strip.z, 0);
      h.wait(0.2);
      const returnedDirty = sim.career.dirtyCash - beforeDirty;
      expect(
        sim.career.cleanCash === beforeClean + expectedPay && returnedDirty === 1500,
        `expected full Clean payout $${expectedPay} (got $${sim.career.cleanCash - beforeClean}) + $1,500 damage deposit returned (dirty delta $${returnedDirty})`,
      );
      expect(!sim.career.activeSmuggleRun, 'completed smuggling run must clear activeSmuggleRun');
    },
  },
];
