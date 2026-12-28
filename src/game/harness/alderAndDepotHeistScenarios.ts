import { getHideoutKeypadWorldPos, getHideoutListing, getHideoutPlacementSlots, getHideoutStorageWorldPos } from '../data/hideoutCatalog';
import { createInitialCareerState, purchaseHideout } from '../modes/economy';
import {
  alertDepotHeist,
  createDepotHeist,
  DEPOT_HEIST_DEFAULTS,
  extractDepotHeist,
  grabDepotBag,
  jamDepotAlarm,
  stepDepotBreach,
  stepDepotHeist,
} from '../sim/depotHeist';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const ALDER_HOME_IDS = ['alder_house_1', 'alder_house_4', 'alder_house_10', 'alder_house_14', 'alder_house_16'] as const;

export const alderAndDepotHeistScenarios = [
  {
    name: '#706 Alder Point homes are purchasable Hideout-tier interiors with keypad/storage/placement slots',
    run: (h: AgentHarness) => {
      for (const id of ALDER_HOME_IDS) {
        const b = h.sim.city.buildings.find((x) => x.id === id);
        expect(b, `missing Alder Point home ${id}`);
        expect(b.interior?.role === 'hideout', `${id} should be a walkable hideout interior`);
        const listing = getHideoutListing(b);
        expect(listing, `missing hideout listing for ${id}`);
        expect(listing.costClean > 0, `${id} should have a Clean Cash price`);
        if (id === 'alder_house_16') {
          expect(listing.tier === 3 && listing.storageKind === 'hidden_room', 'alder_house_16 should be Tier 3');
        } else {
          expect(listing.tier === 2 && listing.storageKind === 'wall_safe', `${id} should be Tier 2`);
        }
        const keypad = getHideoutKeypadWorldPos(b);
        const storage = getHideoutStorageWorldPos(b);
        const slots = getHideoutPlacementSlots(b);
        expect(Number.isFinite(keypad.x) && Number.isFinite(storage.x), `${id} should resolve keypad & storage positions`);
        expect(slots.length > 0, `${id} should expose interior placement slots`);

        const career = createInitialCareerState();
        career.cleanCash = listing.costClean + 5000;
        const res = purchaseHideout(career, b, null);
        expect(res.ok, `purchaseHideout failed for ${id}: ${res.msg}`);
        expect(career.ownedHideoutIds.includes(id), `${id} should be added to ownedHideoutIds`);
        expect(career.activeHideoutId === id, `${id} should become activeHideoutId`);
      }
    },
  },
  {
    name: '#727 Harborline Armored Depot compound is expanded & depotHeist supports shifting seeds, jammer & greed curve',
    run: (h: AgentHarness) => {
      const { city } = h.sim;
      const trucks = city.props.filter((p) => p.id.startsWith('dep_yard_truck_') && !p.id.endsWith('_cab'));
      expect(trucks.length === 3, `expected 3 yard armored trucks, found ${trucks.length}`);
      const gatehouse = city.props.find((p) => p.id === 'dep_gatehouse');
      expect(gatehouse, 'missing dep_gatehouse booth');
      const heistNode = city.heistNodes.find((n) => n.id === 'heist_armored_depot');
      expect(heistNode, 'missing heist_armored_depot heistNode');

      // Seeded micro-node variation across runs
      const seeds = [101, 202, 303, 404, 505, 606].map((s) => createDepotHeist(s).microNodes);
      const uniqueKeycards = new Set(seeds.map((m) => m.keycardNode));
      expect(uniqueKeycards.size >= 2, 'different seeds should shift micro-nodes');

      // Stealth run with Stage 2 alarm delay -> jammer counterplay -> +20% ghost bonus
      const quietRun = createDepotHeist(1986);
      stepDepotBreach(quietRun, 2.5, { hasKeycard: true });
      expect(quietRun.stage === 'vault', 'keycard breach should open depot vault');
      alertDepotHeist(quietRun, 'spotted');
      expect(quietRun.escalation === 'alarm_delay', 'spotted should enter Stage 2 alarm_delay');
      expect(jamDepotAlarm(quietRun), 'jamDepotAlarm should succeed during grace window');
      expect((quietRun.escalation as string) === 'suspicion', 'jammer should pull alarm_delay back to suspicion');
      for (let i = 0; i < DEPOT_HEIST_DEFAULTS.minBags + 1; i++) {
        expect(grabDepotBag(quietRun).ok, 'bagging greed loot should succeed');
      }
      const quietOut = extractDepotHeist(quietRun);
      expect(quietOut.ok && quietOut.cleanBonus, 'quiet extraction should earn +20% clean bonus');
      expect(quietOut.payoutDirty > (DEPOT_HEIST_DEFAULTS.minBags + 1) * DEPOT_HEIST_DEFAULTS.payPerBag, 'ghost bonus should increase Dirty Cash payout');

      // Fail-forward Plan B: stealth breach progress carries into loud Search Zone
      const loudRun = createDepotHeist(42);
      stepDepotBreach(loudRun, 3.0, { hasDrill: true });
      const progressBefore = loudRun.breachProgress;
      expect(progressBefore > 0 && progressBefore < 1, 'breach should be partially complete');
      alertDepotHeist(loudRun, 'spotted');
      const stepped = stepDepotHeist(loudRun, 15.0);
      expect(loudRun.escalation === 'loud' && stepped.openedSearchZone, 'alarm grace expiry should open Search Zone');
      expect(loudRun.breachProgress === progressBefore, 'stealth breach progress must carry into loud Plan B');
      stepDepotBreach(loudRun, 5.0, { hasDrill: true });
      expect(loudRun.stage === 'vault', 'loud Plan B breach should complete seamlessly');
      expect(grabDepotBag(loudRun).ok && grabDepotBag(loudRun).ok, 'minBags should unlock getaway');
      const loudOut = extractDepotHeist(loudRun);
      expect(loudOut.ok && !loudOut.cleanBonus, 'loud extraction should pay base Dirty Cash without ghost bonus');
    },
  },
];
