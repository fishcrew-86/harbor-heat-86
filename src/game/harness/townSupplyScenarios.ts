import type { FreightJobState } from '../data/types';
import { deliveryPay } from '../data/curfew';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { advanceWorkDay, createInitialCareerState } from '../modes/economy';
import { giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import {
  activeHubs,
  findReturnLoadOffer,
  FISH_REST_SEC,
  formatSupplyHud,
  freightRate,
  jobPaidToday,
  recordFishSupply,
  recordFreightSupply,
  REST_BUFF_SEC,
  restBuffSec,
  RETURN_LOAD_BONUS,
  suppliedOrderPay,
  supplyMultiplier,
} from '../sim/townSupply';
import { townHours } from '../sim/simClock';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Takes a freight run, drives it there in a van and settles it. Returns what it paid. */
function deliver(h: AgentHarness, offerIndex: number, archetype: 'van' | 'truck' = 'van'): number {
  const s = h.sim, me = s.getLocalAgent();
  if (!s.career.activeFreightJob) h.menu(`freight:${offerIndex}`);
  const job = s.career.activeFreightJob!;
  expect(job.offerIndex === offerIndex, `took run ${job.offerIndex}, wanted ${offerIndex}`);
  const seat = s.vehicles.find((v) => v.id === me.vehicleId);
  if (seat && seat.archetype !== archetype) seat.driverId = me.vehicleId = null;
  const vanId = me.vehicleId ?? h.cheatGiveVehicle(archetype);
  const van = s.vehicles.find((v) => v.id === vanId)!;
  for (const it of s.items.filter((i) => i.freightJobId === job.id && !i.consumed)) {
    it.inVehicleTrunkId = van.id;
    van.trunkSlots.push(it.id);
  }
  me.vehicleId = van.id;
  van.driverId = me.id;
  const at = (id: string) => s.city.freightNodes.find((n) => n.id === id)!;
  const from = at(job.pickupNodeId), to = at(job.dropoffNodeId);
  h.cheatTeleport(from.x, from.z, from.baseY);
  h.wait(0.1);
  expect(job.pickedUp, 'the load should be aboard');
  const before = s.career.cleanCash;
  h.cheatTeleport(to.x, to.z, to.baseY);
  h.wait(0.15);
  expect(!s.career.activeFreightJob, 'the run should settle at the drop-off');
  return s.career.cleanCash - before;
}

export const townSupplyScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'town supply (#732): freight and fish deliveries boost district payouts, cap at +25%, and reset next day',
    run: () => {
      const s1 = recordFreightSupply(undefined, 'freight_east_depot', 1);
      expect(s1.newlyStocked && s1.message !== null, 'first East Depot delivery should stock hub');
      expect(supplyMultiplier(s1.next, 1, 'front') === 1.1, '1 hub -> front +10%');
      expect(supplyMultiplier(s1.next, 1, 'taxi') === 1.15, 'East Depot -> taxi +15%');
      expect(supplyMultiplier(s1.next, 1, 'street') === 1.15, 'East Depot -> street +15%');

      // Repeating same hub does not double-count
      const dup = recordFreightSupply(s1.next, 'freight_east_depot', 1);
      expect(!dup.newlyStocked && dup.next.stocked.length === 1, 'same hub should not stack twice');

      // Stocking Pier, Yard, and Fish Market caps front boost at +25%
      const s2 = recordFreightSupply(s1.next, 'freight_dock_bay', 1);
      const s3 = recordFreightSupply(s2.next, 'freight_outskirts_yard', 1);
      const s4 = recordFishSupply(s3.next, 250, 1);
      expect(supplyMultiplier(s4.next, 1, 'front') === 1.25, 'front boost should cap at +25%');
      expect(Math.abs(supplyMultiplier(s4.next, 1, 'taxi') - 1.2) < 0.001, 'taxi boost should reach +20% with fish');
      expect(Math.abs(supplyMultiplier(s4.next, 1, 'freight') - 1.15) < 0.001, 'freight boost should reach +15%');

      // Day rollover clears active hubs
      expect(activeHubs(s4.next, 2).length === 0 && supplyMultiplier(s4.next, 2, 'front') === 1, 'boosts reset on new day');
    },
  },
  {
    name: 'town supply (#732): findReturnLoadOffer only offers unlocked legal outbound loads and never promises +15% on illegal jobs',
    run: () => {
      const idx = findReturnLoadOffer('freight_dock_bay', 0);
      expect(idx !== null && !FREIGHT_JOBS[idx].illegal, 'Pier should offer an outbound legal return load at 0 deliveries');
      for (const hub of ['freight_east_depot', 'freight_dock_bay', 'freight_outskirts_yard'] as const) {
        for (const completed of [0, 1, 2, 3, 5]) {
          const offerIdx = findReturnLoadOffer(hub, completed);
          expect(
            offerIdx === null || !FREIGHT_JOBS[offerIdx].illegal,
            `findReturnLoadOffer(${hub}, ${completed}) returned illegal offer ${offerIdx}`
          );
        }
      }
      expect(findReturnLoadOffer('unknown_hub', 10) === null, 'hub with no legal outbound jobs should return null');
      expect(RETURN_LOAD_BONUS === 1.15, 'return load bonus should be +15%');
    },
  },
  {
    name: 'town supply (#732): HUD readout shows supplied hub names when idle and accurate per-job boost',
    run: () => {
      expect(formatSupplyHud(undefined, 1, null) === null, 'no HUD row before any hub is supplied');

      const east = recordFreightSupply(undefined, 'freight_east_depot', 1).next;
      const idle = formatSupplyHud(east, 1, null)!;
      expect(idle.label === 'TOWN SUPPLY' && idle.value === 'East Depot', `expected East Depot hub label, got ${idle.label}: ${idle.value}`);
      expect(!idle.value.includes('+10%'), 'idle HUD should not show misleading +10% BOOST for all jobs');

      const taxi = formatSupplyHud(east, 1, { kind: 'taxi' })!;
      expect(taxi.label === 'TAXI SUPPLY' && taxi.value === '+15%', `East Depot taxi boost should be +15%, got ${taxi.value}`);

      const street = formatSupplyHud(east, 1, { kind: 'street' })!;
      expect(street.label === 'STREET SUPPLY' && street.value === '+15%', `East Depot street boost should be +15%, got ${street.value}`);

      const freight = formatSupplyHud(east, 1, { kind: 'freight', illegal: false })!;
      expect(freight.label === 'FREIGHT SUPPLY' && freight.value === '+0%', `East Depot freight boost should be +0%, got ${freight.value}`);

      const yardAndFish = recordFishSupply(recordFreightSupply(east, 'freight_outskirts_yard', 1).next, 250, 1).next;
      const multiIdle = formatSupplyHud(yardAndFish, 1, null)!;
      expect(multiIdle.value === 'East, Yard, Fish', `expected multi-hub names, got ${multiIdle.value}`);

      const legalFreight = formatSupplyHud(yardAndFish, 1, { kind: 'freight', illegal: false })!;
      expect(legalFreight.value === '+15%', `Yard + Fish legal freight should be +15%, got ${legalFreight.value}`);

      const illegalFreight = formatSupplyHud(yardAndFish, 1, { kind: 'freight', illegal: true })!;
      expect(illegalFreight.value === '+0%', `illegal freight must show +0%, got ${illegalFreight.value}`);

      expect(formatSupplyHud(yardAndFish, 2, null) === null, 'HUD readout clears on new day');
    },
  },
  {
    name: 'town supply (#732): [E] beside van door right after delivery boards van instead of taking a return load',
    run: (h) => {
      const s = h.sim;
      const me = s.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');

      const vanId = h.cheatGiveVehicle('van');
      const van = s.vehicles.find((v) => v.id === vanId)!;
      h.menu('freight:0');
      const job = s.career.activeFreightJob!;
      const cargo = s.items.filter((i) => i.freightJobId === job.id);
      expect(cargo.length === 1, 'expected 1 freight pallet');

      van.trunkOpen = true;
      expect(giveItemToAgent(me, cargo[0]), 'could not lift pallet');
      me.activeSlot = me.slots.indexOf(cargo[0].id);
      expect(loadOrUnloadVehicleTrunk(me, van, s.items).ok, 'could not load pallet into van');

      me.vehicleId = van.id;
      van.driverId = me.id;
      const pickup = s.city.freightNodes.find((n) => n.id === job.pickupNodeId)!;
      const drop = s.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
      h.cheatTeleport(pickup.x, pickup.z, pickup.baseY);
      expect(job.pickedUp, 'pallet pickup should trigger at pickup node');

      h.cheatTeleport(drop.x, drop.z, drop.baseY);
      h.wait(0.15);
      expect(!s.career.activeFreightJob, 'freight job should settle at drop-off');
      expect(!h.observe().prompt?.includes('Return Load'), `prompt inside van must not offer return load: ${h.observe().prompt}`);

      // Step out of the van beside the driver door
      h.press('interact');
      expect(!me.vehicleId, 'pressing [E] inside van should exit');
      const doorPrompt = h.observe().prompt ?? '';
      expect(doorPrompt.includes('Enter') && !doorPrompt.includes('Return Load'), `expected Enter prompt at van door, got: ${doorPrompt}`);

      // Pressing [E] right at the van door must board the van, not hijack into a return load
      h.press('interact');
      expect(me.vehicleId === van.id, 'pressing [E] beside van door should board the van');
      expect(!s.career.activeFreightJob, 'pressing [E] beside van door must not accidentally chain a return load');

      // Stepping away from the van within the drop-off bay still offers and chains the return load
      h.press('interact');
      expect(!me.vehicleId, 'should exit van again');
      h.cheatTeleport(drop.x + 6.5, drop.z, drop.baseY);
      h.wait(0.05);
      const bayPrompt = h.observe().prompt ?? '';
      expect(bayPrompt.includes('Take Return Load (+15%)'), `expected return load prompt away from van, got: ${bayPrompt}`);

      h.press('interact');
      const chained = h.sim.career.activeFreightJob as FreightJobState | null;
      expect(chained && chained.returnLoadBonus === RETURN_LOAD_BONUS, 'pressing [E] away from van should chain return load with +15%');
      expect(!FREIGHT_JOBS[chained.offerIndex ?? 0].illegal, 'chained return load must be legal');
    },
  },
  {
    name: 'town supply (#732): daily Front revenue applies active town supply boost',
    run: (h) => {
      const c = createInitialCareerState(1);
      const front = h.sim.city.frontBusinesses[0]!;
      c.ownedFrontIds = [front.id];
      c.bankCash = 0;
      c.dailyRent = 0;
      c.townSupply = recordFreightSupply(undefined, 'freight_east_depot', c.day).next;
      advanceWorkDay(c, h.sim.city, () => {}, () => 0.99);
      const expected = Math.round(front.dailyCleanRevenue * 1.1);
      expect(c.bankCash === expected, `expected boosted front revenue $${expected}, got $${c.bankCash}`);
    },
  },
  {
    name: 'town supply (#732): the return load can be taken from the driver\'s seat, is one your vehicle can haul, and pays the 15% it shows',
    run: (h) => {
      const s = h.sim, c = s.career;
      deliver(h, 0); // East to Pier, in a van
      const back = s.getSnapshot().returnLoadIndex;
      expect(back !== null && s.getLocalAgent().vehicleId, 'a return load should be on offer at the wheel');
      const offer = FREIGHT_JOBS[back];
      expect(offer.cargo !== 'heavy', 'a van should not be offered the steel that needs a truck');
      h.menu(`freight:${back}`); // Jobly's button
      const job = c.activeFreightJob as FreightJobState | null;
      expect(job?.returnLoadBonus === RETURN_LOAD_BONUS, 'the run taken at the bay should carry the bonus');
      const shown = deliveryPay(jobPaidToday(c)!.payoutClean, townHours(s.townClock));
      expect(Math.abs(shown - deliveryPay(offer.payoutClean * 1.15, townHours(s.townClock))) <= 1, `should show 15% more, shows $${shown}`);
      const paid = deliver(h, back);
      expect(Math.abs(paid - shown) <= 1, `paid $${paid}, showed $${shown}`);
    },
  },
  {
    name: 'town supply (#732): a truck gets the truck run back, and leaving the bay or waiting too long just ends the offer',
    run: (h) => {
      const s = h.sim, c = s.career;
      deliver(h, 0, 'truck');
      expect(FREIGHT_JOBS[s.getSnapshot().returnLoadIndex!].cargo === 'heavy', 'a truck at the Pier can take the steel');
      const drop = s.city.freightNodes.find((n) => n.id === 'freight_dock_bay')!;
      const yard = s.city.freightNodes.find((n) => n.id === 'freight_outskirts_yard')!;
      h.cheatTeleport(yard.x, yard.z, yard.baseY);
      expect(s.getSnapshot().returnLoadIndex === null, 'no offer away from the bay');
      h.menu('freight:2');
      expect(!c.activeFreightJob?.returnLoadBonus, 'the same run taken elsewhere pays its normal price');
      s.cancelJob('freight');
      h.cheatTeleport(drop.x, drop.z, drop.baseY);
      expect(s.getSnapshot().returnLoadIndex === null, 'one offer per delivery');
      const cash = c.cleanCash;
      deliver(h, 0);
      expect(c.cleanCash > cash && s.getSnapshot().returnLoadIndex !== null, 'the next delivery offers another');
      s.elapsedSec += 61;
      expect(s.getSnapshot().returnLoadIndex === null && c.cleanCash > cash, 'the offer lapses, and costs nothing');
    },
  },
  {
    name: 'town supply (#732): the pay you are shown has today\'s boost in it, and nothing stacks or outlives the day',
    run: () => {
      const c = createInitialCareerState(1);
      expect(suppliedOrderPay(500, c) === 500 && freightRate({ offerIndex: 0 }, c.townSupply, c.day) === 1, 'no boost, no change');
      for (let i = 0; i < 5; i++) c.townSupply = recordFreightSupply(c.townSupply, 'freight_dock_bay', c.day).next;
      expect(suppliedOrderPay(500, c) === 580, `five loads to one pier are one boost: ${suppliedOrderPay(500, c)}`);
      c.activeFreightJob = { id: 't', kind: 'taxi', title: '', pickupNodeId: '', dropoffNodeId: '', pickedUp: false, payoutClean: 1000 };
      expect(jobPaidToday(c)!.payoutClean === 1150 && c.activeFreightJob.payoutClean === 1000, 'a fare shows the boost, and keeps its own price');
      for (let i = 0; i < 5; i++) c.townSupply = recordFreightSupply(c.townSupply, 'freight_outskirts_yard', c.day).next;
      expect(Math.abs(freightRate({ offerIndex: 0, returnLoadBonus: RETURN_LOAD_BONUS }, c.townSupply, c.day) - 1.15 * 1.1) < 1e-9, 'return load and Yard supply');
      const organ = FREIGHT_JOBS.findIndex((o) => o.illegal);
      expect(freightRate({ offerIndex: organ, returnLoadBonus: RETURN_LOAD_BONUS }, c.townSupply, c.day) === 1, 'illegal runs get neither');
      c.day++;
      expect(suppliedOrderPay(500, c) === 500 && jobPaidToday(c)!.payoutClean === 1000, 'gone the next day');
    },
  },
  {
    name: 'town supply (#732): fish sold at the pier makes Well Rested last two minutes longer that day',
    run: (h) => {
      const s = h.sim, c = s.career;
      const rest = () => {
        s.wakeAtBed();
        s.essentialAction('sleep', '');
        h.wait(3.2);
        return c.restedSec;
      };
      expect(Math.abs(rest() - REST_BUFF_SEC) < 1, 'ten minutes on an ordinary day');
      const pier = s.fishing.spots[0], me = s.getLocalAgent();
      const sell = () => {
        h.cheatTeleport(pier.x, pier.z, pier.y);
        me.slots = me.slots.map(() => null);
        c.catches = Array.from({ length: 6 }, () => ({ fish: 'butterfly', lb: 0.8 }));
        h.press('drop');
        expect(!c.catches.length, 'the fish should be sold');
      };
      const before = c.restedSec;
      sell();
      expect(Math.abs(c.restedSec - before - FISH_REST_SEC) < 1, `a rest already running gets the two minutes: ${before} to ${c.restedSec}`);
      sell();
      expect(c.restedSec < before + FISH_REST_SEC + 1, 'but only once a day');
      expect(Math.abs(rest() - REST_BUFF_SEC - FISH_REST_SEC) < 1, 'and the next rest lasts twelve');
      expect(restBuffSec(recordFishSupply(c.townSupply, 900, c.day).next, c.day) === REST_BUFF_SEC + FISH_REST_SEC, 'more fish is not more minutes');
      expect(restBuffSec(c.townSupply, c.day + 1) === REST_BUFF_SEC, 'ten again tomorrow');
    },
  },
];
