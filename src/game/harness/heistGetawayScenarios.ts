import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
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
];
