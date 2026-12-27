import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import type { ItemKind } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** The box your Dirty Cash moved in can't be sold from under it. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function goHome(h: AgentHarness): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY);
  h.wait(0.2);
}

/** Place something from the Placeable Inventory, turning until it fits */
function place(h: AgentHarness, kind: ItemKind): void {
  const { sim } = h;
  goHome(h);
  const stored = sim.career.placeableInventory.find((i) => i.kind === kind);
  expect(stored && sim.hideoutStartPlacementFromInventory(stored.id), `the ${kind} should be ready to place`);
  for (let turn = 0; turn < 16; turn++) {
    sim.getLocalAgent().yaw = (turn * Math.PI) / 8;
    if (sim.hideoutConfirmPlacement()) return;
  }
  throw new Error(`no room to place the ${kind}`);
}

const owns = (h: AgentHarness, kind: ItemKind) => h.sim.career.placeableInventory.some((i) => i.kind === kind);

/** Press Sell beside it on your laptop */
function sell(h: AgentHarness, kind: ItemKind): void {
  const { sim } = h;
  const desk = sim.laptopStatus().placed!;
  h.cheatTeleport(desk.x, desk.z, desk.y);
  h.cheatStation('laptop');
  h.screen('sell', sim.career.placeableInventory.find((i) => i.kind === kind)!.id);
}

export const sellStashScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'cash stash (#658): placing a bigger box says where the old one went, and keeps the cash',
    run: (h) => {
      const c = h.sim.career;
      const told = () => h.sim.sandbox.eventLog[0].text;
      const placed = () => c.placedHideoutItems.filter((p) => p.kind === 'shoebox' || p.kind === 'strongbox').map((p) => p.kind).join();
      c.placeableInventory.push({ id: 'old', kind: 'shoebox', value: 250 }, { id: 'big', kind: 'strongbox', value: 5000 });
      place(h, 'shoebox');
      expect(placed() === 'shoebox' && !told().includes('packed'), `nothing was replaced: "${told()}"`);
      c.hideoutDirtyCash = 4200;
      place(h, 'strongbox');
      expect(placed() === 'strongbox' && owns(h, 'shoebox'), `the Shoebox should be back in storage, not ${placed()}`);
      expect(told().includes('Shoebox is packed away') && told().includes('Laptop'), `nothing says where the Shoebox went: "${told()}"`);
      expect(c.hideoutDirtyCash === 4200, `the swap changed the cash to $${c.hideoutDirtyCash}`);
    },
  },
  {
    name: 'sell stash: a Strongbox that moved with your cash cannot be sold until the cash has another box',
    run: (h) => {
      const c = h.sim.career;
      c.placeableInventory.push({ id: 'big', kind: 'strongbox', value: 5000 });
      place(h, 'strongbox');
      c.hideoutDirtyCash = 60000;

      const home = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      const pad = getHideoutKeypadWorldPos(home);
      c.cleanCash = 500000;
      h.cheatTeleport(pad.x, pad.z, home.baseY);
      h.wait(0.2);
      h.use();
      const box = h.sim.items.find((i) => i.kind === 'moving_box' && !i.consumed)!;
      h.cheatTeleport(box.pos.x, box.pos.z, box.pos.y);
      h.press('interact');
      goHome(h);
      h.press('interact');
      place(h, 'laptop');

      const funds = c.cleanCash;
      sell(h, 'strongbox');
      expect(owns(h, 'strongbox') && c.cleanCash === funds, 'the Strongbox was sold and left $60,000 with nowhere to go');
      expect(h.observe().events.some((e) => e.includes('$60,000')), `the player should be told why: ${h.observe().events}`);

      // a spare that never held the cash still sells, and so does the Strongbox once it is empty
      c.placeableInventory.push({ id: 'small', kind: 'lockbox', value: 1250 });
      sell(h, 'lockbox');
      expect(!owns(h, 'lockbox') && c.cleanCash === funds + 625, 'the spare Lockbox should sell');
      place(h, 'strongbox');
      const placed = c.placedHideoutItems.find((p) => p.kind === 'strongbox')!;
      h.cheatTeleport(placed.x, placed.z, placed.y);
      h.sim.hideoutTakeStash();
      expect(c.dirtyCash >= 60000, 'the cash should come back out');
      h.sim.essentialAction('pack', placed.id);
      sell(h, 'strongbox');
      expect(!owns(h, 'strongbox') && c.cleanCash === funds + 625 + 2500, 'an empty Strongbox should sell');
    },
  },
];
