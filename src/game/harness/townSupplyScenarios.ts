import type { FreightJobState } from '../data/types';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { advanceWorkDay, createInitialCareerState } from '../modes/economy';
import { giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import {
  activeHubs,
  findReturnLoadOffer,
  formatSupplyHud,
  recordFishSupply,
  recordFreightSupply,
  RETURN_LOAD_BONUS,
  supplyMultiplier,
} from '../sim/townSupply';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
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
];
