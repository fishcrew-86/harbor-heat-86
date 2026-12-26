import type { AgentHarness } from './agentHarness';

function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const bags = (h: AgentHarness) => h.sim.items.filter((i) => i.kind === 'garbage_bag' && !i.consumed);
const promptNow = (h: AgentHarness) => h.observe().prompt ?? '';

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'City Hall: with a bag in hand, [E] gets you back into your parked car',
    run: (h) => {
      const desk = h.sim.city.freightNodes.find((n) => n.kind === 'recycling')!;
      const me = h.sim.getLocalAgent();
      h.cheatTeleport(desk.x, desk.z);
      h.press('interact');
      expect(!me.vehicleId, 'the test needs to start beside the car');
      h.press('interact');
      expect(bags(h).length === 1, `one [E] should give one bag, got ${bags(h).length}`);
      expect(promptNow(h).includes('Enter'), `the prompt should offer the car, not another bag: "${promptNow(h)}"`);
      h.press('interact');
      expect(me.vehicleId, 'the next [E] should get you into the car');
      expect(bags(h).length === 1, `no more bags, got ${bags(h).length}`);
      h.press('interact');
      me.activeSlot = me.slots.indexOf(bags(h)[0].id);
      h.press('interact');
      expect(me.vehicleId, 'also with the empty bag in the active hand');
      h.press('interact');
      bags(h)[0].trashCount = 2;
      const before = h.sim.career.cleanCash;
      h.press('interact');
      expect(!me.vehicleId && h.sim.career.cleanCash === before + 1200, 'a bag with litter is still handed in first');
    },
  },
];
