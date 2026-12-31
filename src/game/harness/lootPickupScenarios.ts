import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { ItemEntity, ItemKind } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';

/** Loot near heist spots, vans and the chop shop stays within reach (#483) */
interface LootPickupScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

function drop(h: AgentHarness, kind: ItemKind, x: number, z: number, y: number): ItemEntity {
  const item = createItem(kind, { x, y, z });
  item.grounded = true;
  h.sim.items.push(item);
  return item;
}

function emptyHands(h: AgentHarness): void {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  for (const item of h.sim.items) if (item.holderId === me.id) item.consumed = true;
  me.slots.fill(null);
}

function atHeist(h: AgentHarness, id: string) {
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  emptyHands(h);
  h.cheatTeleport(node.x, node.z, node.baseY);
  h.sim.getLocalAgent().masked = true;
  h.wait(0.1);
  return node;
}

export const lootPickupScenarios: LootPickupScenario[] = [
  {
    name: 'loot (#483): a crate beside a heist spot is picked up, and does not start another robbery',
    run: (h) => {
      const node = atHeist(h, 'heist_synchem_lab');
      h.cheatGiveTool('keycard');
      const me = h.sim.getLocalAgent();
      const crate = drop(h, 'cyber_stash', me.pos.x, me.pos.z, me.pos.y);
      expect(h.observe().prompt?.startsWith('[E] Pick up'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(crate.holderId === me.id && !h.sim.getSnapshot().activeHeist, 'the first press picks the crate up');
      h.press('interact');
      expect(h.sim.getSnapshot().activeHeist?.nodeId === node.id, 'the next press starts the robbery');
      h.wait(node.durationSec + 1);
      expect(!h.sim.getSnapshot().activeHeist, 'the robbery should finish');
      expect(h.observe().prompt?.includes('security lockdown'), `prompt during the lockdown: ${h.observe().prompt}`);
    },
  },
  {
    name: 'loot (#483): the chop shop leaves your trunk loot on the ground',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      emptyHands(h);
      const car = h.sim.vehicles.find((v) => v.id === 'spawn_burner_2')!;
      const chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      car.pos = { x: chop.x, y: chop.baseY, z: chop.z };
      car.isStolen = true;
      car.driverId = me.id;
      me.vehicleId = car.id;
      const crates = [drop(h, 'cyber_stash', chop.x, chop.z, chop.baseY), drop(h, 'cyber_stash', chop.x, chop.z, chop.baseY)];
      for (const crate of crates) {
        crate.inVehicleTrunkId = car.id;
        car.trunkSlots.push(crate.id);
      }
      h.press('interact');
      expect(h.observe().events.some((e) => e.includes('trunk loot on the ground') && !e.includes('+$')), `no word about the loot: ${h.observe().events[0]}`);
      expect(car.trunkSlots.length === 0, 'the car must not keep the loot');
      h.wait(1.5);
      for (const crate of crates) {
        expect(!crate.inVehicleTrunkId && Math.hypot(crate.pos.x - chop.x, crate.pos.z - chop.z) < 5, 'the loot stays at the chop shop');
        h.cheatTeleport(crate.pos.x, crate.pos.z, crate.pos.y);
        h.press('interact');
        expect(crate.holderId === me.id, `the loot should be in reach: ${h.observe().prompt}`);
      }
    },
  },
  {
    name: 'loot (#483): loot at your feet behind a van is picked up before the trunk opens',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      emptyHands(h);
      const van = h.sim.vehicles.find((v) => (v.archetype === 'van' || v.archetype === 'truck') && !v.driverId)!;
      const back = VEHICLE_ARCHETYPES[van.archetype].length / 2 + 1;
      h.cheatTeleport(van.pos.x - Math.sin(van.yaw) * back, van.pos.z - Math.cos(van.yaw) * back, van.pos.y);
      van.trunkOpen = false;
      const crate = drop(h, 'cyber_stash', me.pos.x, me.pos.z, me.pos.y);
      expect(h.observe().prompt?.startsWith('[E] Pick up'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(crate.holderId === me.id, 'the crate should be picked up first');
      expect(van.trunkOpen, 'trunk auto-opens once carrying behind the van');
      h.press('interact');
      expect(crate.inVehicleTrunkId === van.id, 'then [E] loads the crate directly');
    },
  },
  {
    name: 'loot (#483): full hands stow compact goods but leave bulk on the ground (#896)',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const node = atHeist(h, 'heist_synchem_lab');
      me.masked = false;
      // a spot on the street with no car or heist in reach
      const spot = h.sim.city.freightNodes
        .find((n) => h.sim.vehicles.every((v) => Math.hypot(v.pos.x - n.x, v.pos.z - n.z) > 8) && Math.hypot(n.x - node.x, n.z - node.z) > 20 && n.kind === 'taxi_stand')!;
      h.cheatTeleport(spot.x, spot.z, spot.baseY);
      while (me.slots.includes(null)) giveItemToAgent(me, drop(h, 'cyber_stash', me.pos.x, me.pos.z, me.pos.y));
      const slots = me.slots.slice();
      const crate = drop(h, 'cyber_stash', me.pos.x, me.pos.z, me.pos.y);
      h.press('interact');
      expect(crate.holderId === me.id && me.packed?.some(p => p.id === crate.id), 'stowed in pockets');
      expect(slots.every((id,i) => id === me.slots[i]), 'quick slots unchanged');
      const bulk = drop(h, 'freight_pallet', me.pos.x, me.pos.z, me.pos.y);
      expect(h.observe().prompt?.startsWith('Hands full'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(!bulk.holderId && h.observe().events.some((e) => e.includes('hands are full')), `no message: ${h.observe().events[0]}`);
    },
  },
  {
    name: 'heist (#483): a jammed alarm is not reported as triggered',
    run: (h) => {
      const node = atHeist(h, 'heist_synchem_lab');
      h.cheatGiveTool('keycard');
      h.cheatGiveTool('jammer');
      h.press('interact');
      expect(h.observe().events.some((e) => e.includes('ALARM JAMMED')), `the heist should start jammed: ${h.observe().events[0]}`);
      h.wait(node.durationSec + 0.5);
      const log = h.observe().events;
      expect(!h.sim.getSnapshot().activeHeist && !log.some((e) => e.includes('alarm triggered')), `contradicting alarm text: ${log.join(' | ')}`);
    },
  },
];
