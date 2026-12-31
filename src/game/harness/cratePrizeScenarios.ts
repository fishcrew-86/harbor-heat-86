import { readFileSync } from 'node:fs';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import { CRATE_LOOT, PRIZE_IDS, prizeOf, spokenName } from '../sim/lockedCrates';
import { OPENING_LABEL } from '../sim/lockedCratesModule';
import { SavedSession } from '../sim/savedSession';
import { resolveCityPlacementVec3 } from '../data/sites';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';

interface CratePrizeScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const LOOT = Object.values(CRATE_LOOT).flat();
const GUITAR = LOOT.find((l) => l.id === 'mythic_guitar')!;

/** Puts a prize in hand, as the Cracker does */
function give(h: AgentHarness, loot = GUITAR): string {
  const id = h.cheatGiveItem('cyber_stash')!;
  Object.assign(h.sim.items.find((i) => i.id === id)!, { label: loot.label, value: loot.value });
  return id;
}

export const cratePrizeScenarios: CratePrizeScenario[] = [
  {
    name: 'crate prizes (#895): every prize that lands as a Tech Stash Crate has a model of its own, and nothing else does',
    run: () => {
      const data = readFileSync(new URL('../../assets/models/prizes.glb', import.meta.url));
      const { nodes } = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))) as { nodes: { name: string }[] };
      const stash = LOOT.filter((l) => l.kind === 'cyber_stash');
      expect(stash.length === PRIZE_IDS.length && new Set(stash.map((l) => l.label)).size === stash.length, 'each prize needs a name of its own');
      for (const loot of stash) {
        expect(prizeOf(loot) === loot.id, `${loot.label} should be drawn as ${loot.id}: ${prizeOf(loot)}`);
        expect(nodes.some((n) => n.name === loot.id), `prizes.glb has no ${loot.id}`);
        expect(spokenName(loot) === loot.label, `${loot.label} should go by its own name`);
      }
      const plain = ITEM_TEMPLATES.cyber_stash;
      expect(!prizeOf(plain) && spokenName(plain) === 'Tech Crate', 'an ordinary Tech Stash Crate stays one');
      expect(!prizeOf({ kind: 'cyber_stash', label: OPENING_LABEL }), 'nothing is given away while the reel spins');
      for (const loot of LOOT.filter((l) => l.kind !== 'cyber_stash')) expect(!prizeOf(loot), `${loot.label} looks as it did`);
      expect(!prizeOf({ kind: 'cash_dirty', label: GUITAR.label }), 'a name alone makes no prize');
    },
  },
  {
    name: 'crate prizes (#895): a prize stays itself through Hidden Storage, a trunk and a reload, and sells for its price',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      const open = () => { const h = new AgentHarness({ seed: 7 }); new SavedSession(h.sim, () => clock).start(); return h; };
      let h = open();
      const mine = () => h.sim.items.filter((i) => !i.consumed && prizeOf(i) === 'mythic_guitar');
      h.sim.wakeAtBed();
      const id = give(h);
      h.cheatStation('hidden_safe');
      h.screen('hide_item', id);
      expect(h.sim.career.hiddenItems.some((i) => prizeOf(i) === 'mythic_guitar') && !mine().length, 'the guitar should be in Hidden Storage, by name');
      h.sim.hideoutTakeHidden();
      expect(mine().length === 1 && mine()[0].value === GUITAR.value, 'the guitar should come out again');

      h.cheatStation('trunk');
      const car = h.sim.nearTrunkVehicle(h.sim.getLocalAgent())!;
      h.screen('load', mine()[0].id);
      expect(car.trunkSlots.includes(mine()[0].id), 'the guitar should fit the trunk like any Tech Stash Crate');
      h.wait(1);
      h.sim.session!.leave();
      h.dispose();
      clock += 3000;
      h = open();
      expect(mine().length === 1 && mine()[0].value === GUITAR.value, `the guitar should be there after a reload: ${mine().length}`);

      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      for (const i of mine()) i.consumed = true;
      const sold = give(h);
      const fence = resolveCityPlacementVec3(h.sim.city, 'fence');
      h.cheatTeleport(fence.x, fence.z, fence.y);
      h.wait(1);
      const cash = h.sim.career.cleanCash;
      h.press('interact');
      h.wait(0.4);
      h.screen('sell', sold);
      expect(h.sim.career.cleanCash === cash + GUITAR.value, `the Fence should pay $${GUITAR.value}: ${cash} -> ${h.sim.career.cleanCash}`);
      const { events } = h.observe();
      expect(events.some((e) => e.includes('Sold Stolen Rock Star Guitar')), `and say what he bought: ${events.slice(-3)}`);
      h.dispose();
    }),
  },
  {
    name: 'crate prizes (#895): Hidden Storage from an older save, which kept no names, still gives a crate back at its price',
    run: (h) => {
      h.sim.wakeAtBed();
      h.sim.career.hiddenItems.push({ kind: 'cyber_stash', value: GUITAR.value });
      h.cheatStation('hidden_safe');
      h.sim.hideoutTakeHidden();
      const item = h.sim.items.find((i) => i.kind === 'cyber_stash' && i.holderId && !i.consumed);
      expect(item?.value === GUITAR.value && item.label === ITEM_TEMPLATES.cyber_stash.label, `out of an old save: ${item?.label} ${item?.value}`);
    },
  },
  ...(['relay', 'tabs', 'server'] as const).map((link) => ({
    name: `crate prizes (#895), co-op over ${link}: a friend sees which prize you hold`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      for (const h of [a, b]) if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const me = a.sim.getLocalAgent(), id = give(a);
      me.activeSlot = me.slots.indexOf(id);
      room.recount(a); // the prize was staged
      room.tick(1);
      const seen = [...b.sim.roomSync.peers.values()].find((p) => p.heldKind === 'cyber_stash');
      expect(seen && prizeOf({ kind: seen.heldKind!, label: seen.heldItemLabel ?? undefined }) === 'mythic_guitar', `b should see the guitar: ${seen?.heldItemLabel}`);
    }),
  })),
];
