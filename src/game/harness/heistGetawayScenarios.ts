import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { getContainingInteriorBuilding } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** From the cracked vault to the getaway car. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function rob(h: AgentHarness, id: string, crowdedHands = false) {
  const me = h.sim.getLocalAgent();
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  if (me.vehicleId) h.press('enter_exit');
  h.cheatTeleport(node.x, node.z, node.baseY);
  if (node.requiredTool) h.cheatGiveTool(node.requiredTool);
  me.masked = true;
  while (crowdedHands && me.slots.includes(null)) {
    const item = createItem('lab_sample', me.pos);
    h.sim.items.push(item);
    giveItemToAgent(me, item);
  }
  h.press('interact');
  expect(h.sim.activeHeist?.nodeId === id, `the heist should start: ${h.observe().prompt}`);
  h.wait(node.durationSec + 0.3);
  return me;
}

export const heistGetawayScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'heists: every one is inside a building you have to get into, never on the pavement',
    run: (h) => {
      const { city } = h.sim;
      const outside = city.heistNodes.filter((n) => !getContainingInteriorBuilding(city, { x: n.x, y: n.baseY, z: n.z })).map((n) => n.id).join();
      expect(city.heistNodes.length > 0 && !outside, `started from outside: ${outside}`);
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      h.sim.getLocalAgent().masked = true;
      const flats = city.buildings.find((b) => b.id === 'bldg_alley_west')!;
      h.cheatTeleport(flats.x + flats.width / 2 + 2, 14);
      expect(!/\[E\] Start/.test(h.observe().prompt ?? ''), `prompt outside the flats: ${h.observe().prompt}`);
      h.press('interact');
      expect(!h.sim.activeHeist, 'nothing to rob outside the flats');
    },
  },
  ...(['heist_bank_vault', 'heist_synchem_lab'] as const).map((id) => ({
    name: `heist getaway: with your gun out, [E] at the van loads the loot from ${id} and not the gun`,
    run: (h: AgentHarness) => {
      const me = rob(h, id);
      const loot = h.sim.items.find((i) => i.holderId === me.id && (i.kind === 'vault_duffel' || i.kind === 'cyber_stash'));
      expect(loot, 'the loot should be in your hands');
      const vanId = h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.id === vanId)!;
      const street = h.sim.city.freightNodes.find((n) => n.kind === 'taxi_stand')!;
      Object.assign(van, { pos: { x: street.x, y: street.baseY, z: street.z }, yaw: 0, trunkOpen: true });
      h.cheatTeleport(street.x, street.z - VEHICLE_ARCHETYPES.van.length / 2 - 0.8, street.baseY, 0);
      expect(h.observe().prompt?.startsWith('[E] Load'), `prompt behind the van: ${h.observe().prompt}`);
      h.press('interact');
      expect(loot.inVehicleTrunkId === van.id, `the first [E] should load the loot: ${h.sim.sandbox.eventLog[0]?.text}`);
      expect(h.sim.items.some((i) => i.kind === 'sidearm' && i.holderId === me.id), 'the gun stays with you');
    },
  })),
  {
    name: 'heist getaway: cracking the bank vault with full hands says the duffel is on the floor',
    run: (h) => {
      rob(h, 'heist_bank_vault', true);
      const duffel = h.sim.items.find((i) => i.kind === 'vault_duffel' && !i.consumed);
      expect(duffel && !duffel.holderId, 'the duffel should be left on the floor');
      const said = h.sim.sandbox.eventLog.find((e) => e.text.startsWith('BANK VAULT CRACKED'))?.text ?? '';
      expect(said.includes('at your feet') && !said.includes('Grabbed'), `the message should say where it is: ${said}`);
    },
  },
  ...(['heist_bank_vault', 'heist_synchem_lab'] as const).map((id) => ({
    name: `heist getaway: with full hands the loot from ${id} lies on the floor, not in the air`,
    run: (h: AgentHarness) => {
      const me = rob(h, id, true);
      h.wait(2);
      const loot = h.sim.items.find((i) => !i.holderId && !i.consumed && i.kind === (id === 'heist_bank_vault' ? 'vault_duffel' : 'cyber_stash')
        && Math.hypot(i.pos.x - me.pos.x, i.pos.z - me.pos.z) < 3);
      expect(loot, 'the loot should be beside you');
      const dropped = createItem(loot.kind, { ...me.pos, y: me.pos.y + 1 });
      dropped.grounded = false;
      h.sim.items.push(dropped);
      h.wait(3);
      expect(Math.abs(loot.pos.y - dropped.pos.y) < 0.02, `it hangs ${(loot.pos.y - dropped.pos.y).toFixed(2)} m above where a dropped one lies`);
    },
  })),
  {
    name: 'heist getaway: loot dropped facing a wall stays on your side of it, and in the open it still flies ahead',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const shop = h.sim.city.buildings.find((b) => b.id === 'exchange_mart')!;
      const wall = shop.x - shop.width / 2; // its west wall has no door or window
      const drop = (x: number, z: number, y: number, yaw: number) => {
        h.cheatTeleport(x, z, y, yaw);
        const duffel = createItem('vault_duffel', me.pos);
        h.sim.items.push(duffel);
        giveItemToAgent(me, duffel);
        me.activeSlot = me.slots.indexOf(duffel.id);
        h.press('drop');
        h.wait(2);
        return duffel;
      };
      for (const side of [1, -1]) { // in the shop, then out in the alley
        const duffel = drop(wall + side, shop.z - shop.depth * 0.3, shop.baseY, -side * Math.PI / 2);
        expect((me.insideBuildingId === shop.id) === (side > 0), 'should stand on the side being tested');
        expect((duffel.pos.x - wall) * side > 0, `it went through the wall, ${((duffel.pos.x - wall) * side).toFixed(1)} m from it`);
        h.press('interact');
        expect(duffel.holderId === me.id, `it can be picked up again: ${h.observe().prompt}`);
        me.slots[me.slots.indexOf(duffel.id)] = null;
        duffel.consumed = true;
      }
      const street = h.sim.city.freightNodes.find((n) => n.kind === 'taxi_stand')!;
      const duffel = drop(street.x, street.z, street.baseY, 0);
      expect(duffel.pos.z - street.z > 1.5, `a throw in the open should fly ahead, not ${(duffel.pos.z - street.z).toFixed(1)} m`);
    },
  },
];
