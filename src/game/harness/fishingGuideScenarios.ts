import { GUIDE_PRICE, GUIDE_SHOPS, GUIDE_TEXT_SEC, guidePage } from '../data/fishingGuide';
import { FISH, FISH_IDS } from '../data/fishConfig';
import { findPlacement } from '../data/sites';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const fishingGuideScenarios: { name: string; run: (h: AgentHarness) => void }[] = GUIDE_SHOPS.map((shop) => ({
  name: `fishing guide (#647): bought once at ${shop}, then the shop texts you`,
  run: (h) => {
    const { sim } = h;
    const counter = findPlacement(sim.city.sites, { siteId: shop, nodeId: 'counter' })!.node;
    if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
    h.cheatTeleport(counter.x, counter.z, counter.baseY, counter.yaw);
    h.wait(0.5);
    const c = sim.career, before = c.cleanCash + c.bankCash;
    expect(!c.fishingGuide, 'a new player has no guide');
    h.press('interact');
    expect(sim.screens.view()?.id === 'bait_counter', `[E] at the counter opens the shop, got ${sim.screens.view()?.id}`);
    h.wait(0.5);
    h.press('interact');
    expect(c.fishingGuide && before - c.cleanCash - c.bankCash === GUIDE_PRICE, 'buying takes the price once');
    h.wait(0.5);
    h.press('interact');
    expect(before - c.cleanCash - c.bankCash === GUIDE_PRICE, 'it cannot be bought twice');
    h.wait(GUIDE_TEXT_SEC);
    expect(sim.sandbox.eventLog.some((e) => e.text.startsWith('Text from') && e.text.includes('Fishing app')), 'the shop texts you');
    const rows = guidePage(2, {});
    expect(rows.length === FISH_IDS.length && rows.every(([head], i) => head.includes(String(FISH[FISH_IDS[i]].price))), 'every fish and its price is in the guide');
  },
}));
