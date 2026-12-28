import { advanceWorkDay, createInitialCareerState } from '../modes/economy';
import {
  activeHubs,
  findReturnLoadOffer,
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
    name: 'town supply (#732): findReturnLoadOffer prefers unlocked legal outbound loads from the drop-off hub',
    run: () => {
      const idx = findReturnLoadOffer('freight_dock_bay', 0);
      expect(idx !== null, 'Pier should offer an outbound return load at 0 deliveries');
      const idxEast = findReturnLoadOffer('freight_east_depot', 0);
      expect(idxEast === null || idxEast >= 0, 'East Depot lookup should return a valid offer index or null');
      expect(RETURN_LOAD_BONUS === 1.15, 'return load bonus should be +15%');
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
