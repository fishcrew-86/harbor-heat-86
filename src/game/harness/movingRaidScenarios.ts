import { getHideoutKeypadWorldPos } from '../data/hideoutCatalog';
import type { ItemKind } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** A raid on your new Hideout can't take what is still in the Moving Boxes. Discovered and run by scenarios.ts. */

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

function moveTo(h: AgentHarness, id: string): void {
  const home = h.sim.city.buildings.find((b) => b.id === id)!;
  const pad = getHideoutKeypadWorldPos(home);
  h.sim.career.cleanCash = 500000;
  h.cheatTeleport(pad.x, pad.z, home.baseY);
  h.wait(0.2);
  h.use();
  expect(h.sim.career.activeHideoutId === id, `the new home should be bought: ${h.observe().events}`);
}

function raid(h: AgentHarness): void {
  h.sim.career.hideoutRaidAtSec = h.sim.career.dayTimeSec;
  h.wait(0.3);
  expect(h.sim.career.hideoutRaidAtSec === null, 'the raid should have happened');
}

function unpack(h: AgentHarness, kind: ItemKind): void {
  const load = h.sim.items.find((i) => i.kind === kind && !i.consumed)!;
  h.cheatTeleport(load.pos.x, load.pos.z, load.pos.y);
  h.press('interact');
  expect(load.holderId === h.sim.getLocalAgent().id, `the ${kind} should be in hand`);
  goHome(h);
  h.press('interact');
  expect(load.consumed, `the ${kind} should be unpacked`);
}

export const movingRaidScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'moving raid: leaving storage packed past moving day no longer shelters cash or guns',
    run: (h) => {
      const c = h.sim.career;
      c.placeableInventory.push({ id: 'box', kind: 'strongbox', value: 5000 }, { id: 'locker', kind: 'tool_locker', value: 600 });
      place(h, 'strongbox');
      place(h, 'tool_locker');
      c.hideoutDirtyCash = 60000;
      c.storedGear.push({ tool: 'drill' });
      moveTo(h, 'motel_annex_unit_1');
      c.day++;
      raid(h);
      expect(!c.hideoutDirtyCash && !c.storedGear.length, 'packed storage should be raidable the next day');
    },
  },
  {
    name: 'moving raid: police at the new home cannot take cash and guns still packed at the old one',
    run: (h) => {
      const c = h.sim.career;
      c.placeableInventory.push({ id: 'box', kind: 'strongbox', value: 5000 }, { id: 'locker', kind: 'tool_locker', value: 600 });
      place(h, 'strongbox');
      place(h, 'tool_locker');
      c.hideoutDirtyCash = 60000;
      c.storedGear.push({ tool: 'drill' }, { gun: { kind: 'smg', ammo: 30, spareAmmo: 60 } });
      const left = () => `$${c.hideoutDirtyCash} and ${c.storedGear.length} in the locker`;
      moveTo(h, 'motel_annex_unit_1');
      raid(h);
      expect(left() === '$60000 and 2 in the locker', `the packed Strongbox and Tool Locker should be untouched, but ${left()} are left`);

      // once the loads are open in the new home, a raid takes it all as before
      unpack(h, 'moving_box');
      unpack(h, 'moving_crate');
      raid(h);
      expect(left() === '$0 and 0 in the locker', `unpacked goods should be seized, but ${left()} are left`);
    },
  },
];
