import { ITEM_TEMPLATES, UTILITY_TOOL_SHOP, handLabel } from '../data/itemConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import { streetLayout } from '../data/streetLayout';
import { createEmptyPlayerInput } from '../sim/botAI';
import { createItem } from '../sim/itemSystem';
import { HARBOR_ASCII_BILLBOARDS } from '../render/asciiBillboard';
import type { AgentHarness } from './agentHarness';

/** What the game says is true and has one name. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const said = (h: AgentHarness, start: string) => h.sim.sandbox.eventLog.find((e) => e.text.includes(start))?.text;
const prompt = (h: AgentHarness) => h.sim.getSnapshot().contextPrompt ?? '';

export const wordsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: "words: City Hall's bag keeps one name from the desk to the hand slot and back",
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const desk = h.sim.city.freightNodes.find((n) => n.kind === 'community_service')!;
      h.cheatTeleport(desk.x, desk.z, desk.baseY);
      h.press('interact');
      const bag = h.sim.items.find((i) => i.kind === 'garbage_bag' && i.holderId === me.id)!;
      expect(`${bag.label} / ${handLabel(bag)}` === 'Community Service Bag / Service Bag', `issued as ${bag.label} / ${handLabel(bag)}`);
      const litter = streetLayout(h.sim.city).props.find((p) => p.asset === 'litter')!;
      h.cheatTeleport(litter.x, litter.z);
      h.press('interact');
      expect(bag.label === 'Community Service Bag (1/10)' && handLabel(bag) === 'Service Bag (1/10)', `with litter: ${bag.label} / ${handLabel(bag)}`);
      h.cheatTeleport(desk.x, desk.z, desk.baseY);
      expect(prompt(h).startsWith('Bag 1/10 · Only full bags are paid'), prompt(h));
      bag.trashCount = 10;
      expect(prompt(h).startsWith('[E] Hand in your full bag · $600 Clean'), prompt(h));
    },
  },
  {
    name: 'words: nothing cyberpunk on items, tools, drivers or billboards (ADR-012)',
    run: (h) => {
      const shown = [
        ...Object.values(ITEM_TEMPLATES).flatMap((t) => [t.label, t.shortLabel ?? '']),
        ...Object.values(UTILITY_TOOL_SHOP).flatMap((t) => [t.label, t.description]),
        ...h.sim.agents.map((a) => a.name),
        ...HARBOR_ASCII_BILLBOARDS.flatMap((b) => [b.headline, b.subline]),
      ];
      const wrong = shown.filter((text) => /cyber|neural|synthwave/i.test(text));
      expect(!wrong.length, `out of place in 1986: ${wrong.join(' | ')}`);
    },
  },
  {
    name: 'words: the Key Rack says illicit goods come out first, and where a towed car leaves its cargo',
    run: (h) => {
      const s = h.sim, c = s.career;
      const car = s.getLocalVehicle()!;
      h.press('enter_exit');
      const home = resolveCityPlacementVec3(s.city, 'hideout');
      const room = s.city.buildings.find((b) => b.id === c.activeHideoutId)!;
      c.placedHideoutItems.push({ id: 'rack', kind: 'key_rack', value: 0, hideoutId: room.id, x: room.x, y: home.y, z: room.z, yaw: 0 });
      car.health = 0;
      car.disabled = true;
      Object.assign(car.pos, resolveCityPlacementVec3(s.city, 'drop_chrome'));
      const load = createItem('cyber_stash', car.pos);
      load.inVehicleTrunkId = car.id;
      s.items.push(load);
      car.trunkSlots.push(load.id);
      c.cleanCash = 5000;
      h.cheatStation('key_rack');
      const row = () => s.rackStatus().cars.find((r) => r.id === car.id)!;
      expect(row().tow && row().illicit && row().cargo, 'the rack should know what is in the trunk');
      s.rackAction(car.id);
      expect(s.vehicles.includes(car) && said(h, 'Unload the illicit goods before a tow.'), 'no word on what is in the way');
      load.kind = 'freight_pallet';
      expect(!row().illicit && row().cargo, 'legal cargo should only be left behind');
      s.rackAction(car.id);
      expect(said(h, 'towed. Its cargo is on the ground where it stood.'), `said: ${said(h, 'towed')}`);
      expect(load.pos.x === car.pos.x && load.pos.z === car.pos.z && !load.inVehicleTrunkId, 'and that is where it is');
    },
  },
  {
    name: 'words: a heist names its tool as the shop does, and knows one in the Tool Locker',
    run: (h) => {
      const s = h.sim, me = s.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      h.cheatGiveTool('mask');
      const vault = s.city.heistNodes.find((n) => n.requiredTool === 'drill')!;
      h.cheatTeleport(vault.x, vault.z, vault.baseY);
      me.masked = true;
      expect(prompt(h).includes('Needs Thermal Vault Drill'), prompt(h));
      h.press('interact');
      expect(said(h, 'You need a Thermal Vault Drill for this. Order one on your laptop.'), 'should send you to the laptop');
      s.career.storedGear.push({ tool: 'drill' });
      h.press('interact');
      expect(said(h, 'You need a Thermal Vault Drill for this. Yours is in your Tool Locker.'), 'the laptop sells no second one');
    },
  },
  {
    name: 'words: a catch worth thousands shows a comma',
    run: (h) => {
      const s = h.sim, me = s.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      me.slots[me.activeSlot] = null;
      const [spot] = s.fishing.spots;
      h.cheatTeleport(spot.x, spot.z, spot.y);
      s.career.catches.push({ fish: 'butterfly', lb: 0.8 }, { fish: 'butterfly', lb: 0.8 });
      expect(prompt(h).includes('Sell all $1,500 Clean'), prompt(h));
      h.press('drop');
      expect(said(h, 'Catch sold · +$1,500 Clean Cash'), `said: ${said(h, 'Catch sold')}`);
    },
  },
  {
    name: 'words: a light car in the open sea is not told it was too heavy for the canal',
    run: (h) => {
      const s = h.sim, car = s.getLocalVehicle()!;
      const strip = s.city.landingStrips!.find((item) => item.id === 'lighthouse_strip')!;
      Object.assign(car.pos, { ...car.pos, x: strip.x, y: s.city.waterY });
      car.pos.z = strip.z + strip.depth;
      s.step(createEmptyPlayerInput(), 1 / 60);
      expect(said(h, 'SPLASH') === `SPLASH! The ${car.label} is back on dry land.`, `said: ${said(h, 'SPLASH')}`);
    },
  },
];
