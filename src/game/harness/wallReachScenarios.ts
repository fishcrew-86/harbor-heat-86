import type { VehicleState } from '../data/types';
import { createItem } from '../sim/itemSystem';
import type { PeerStatePacket } from '../net/roomSync';
import type { AgentHarness } from './agentHarness';

/** What [E] reaches, and what a wall keeps out of reach. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Spot = { x: number; z: number };

function onFoot(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  return h.sim.getLocalAgent();
}

function newVan(h: AgentHarness): VehicleState {
  const id = h.cheatGiveVehicle('van');
  return h.sim.vehicles.find((v) => v.id === id)!;
}

/** A friend waiting at the wheel of a sedan */
function friendAt(h: AgentHarness, at: Spot, yaw: number): void {
  const packet: PeerStatePacket = { peerId: 'friend', name: 'Sal', archetype: 'sedan', bayIndex: 2, inVehicle: true, pos: { ...at, y: 0 }, yaw, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: Date.now() };
  h.sim.roomSync.peers.set('friend', packet);
}

function park(car: VehicleState, at: Spot, yaw: number): void {
  Object.assign(car, { pos: { ...at, y: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, yaw, trunkOpen: false });
}

/** The west wall of the Port Mart's stockroom, which has no door or window: points `out` metres outside it (negative: inside) */
function sideWall(h: AgentHarness) {
  const shop = h.sim.city.buildings.find((b) => b.id === 'exchange_mart')!;
  const at = (out: number): Spot => ({ x: shop.x - shop.width / 2 - out, z: shop.z - shop.depth * 0.3 });
  return { shop, inside: at(-1), at, yaw: -Math.PI / 2 };
}

export const wallReachScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'reach: [E] inside a shop does not open a trunk, take a seat or pick things up through the wall',
    run: (h) => {
      const me = onFoot(h), { shop, inside, at, yaw } = sideWall(h);
      const van = newVan(h);
      const loot = createItem('cyber_stash', { ...at(60), y: 0.2 });
      h.sim.items.push(loot);
      const stand = () => h.cheatTeleport(inside.x, inside.z, shop.baseY, yaw);
      const prompt = () => h.observe().prompt ?? '';

      park(van, at(4), yaw);
      stand();
      expect(me.insideBuildingId === shop.id, 'should be standing in the shop');
      expect(!/Trunk/.test(prompt()), `offered "${prompt()}" through the wall`);
      h.press('interact');
      expect(!van.trunkOpen, 'the trunk opened through the wall');

      park(van, at(1.6), yaw + Math.PI / 2);
      stand();
      expect(!/Enter/.test(prompt()), `offered "${prompt()}" through the wall`);
      h.press('enter_exit');
      expect(!me.vehicleId, 'got into the van through the wall');

      park(van, at(60), yaw);
      loot.pos = { ...at(0.8), y: shop.baseY + 0.2 };
      stand();
      expect(!/Pick up/.test(prompt()), `offered "${prompt()}" through the wall`);
      h.press('interact');
      expect(!loot.holderId, 'picked it up through the wall');

      loot.pos = { ...at(60), y: 0.2 };
      friendAt(h, at(1.6), yaw + Math.PI / 2);
      stand();
      expect(!/Ride with/.test(prompt()), `offered "${prompt()}" through the wall`);
      h.press('interact');
      expect(!me.vehicleId, 'got in with a friend through the wall');
      h.sim.roomSync.peers.clear();

      loot.pos = { ...at(-1.6), y: shop.baseY + 0.2 };
      stand();
      expect(/Pick up/.test(prompt()), `on this side it can be picked up, not "${prompt()}"`);
    },
  },
  {
    name: 'reach: outside, the same van still opens, loads and lets you in, and so does a friend in it',
    run: (h) => {
      const me = onFoot(h), { at, yaw } = sideWall(h);
      const van = newVan(h);
      park(van, at(5), yaw + Math.PI / 2);
      const rear = { x: van.pos.x - Math.sin(van.yaw) * 4, z: van.pos.z - Math.cos(van.yaw) * 4 };
      h.cheatTeleport(rear.x, rear.z, 0, van.yaw);
      expect(/Open .*Trunk/.test(h.observe().prompt ?? ''), `at the rear doors: "${h.observe().prompt}"`);
      h.press('interact');
      expect(van.trunkOpen, 'the trunk should open');
      const cab = { x: van.pos.x + Math.cos(van.yaw) * 2.2, z: van.pos.z - Math.sin(van.yaw) * 2.2 };
      h.cheatTeleport(cab.x, cab.z, 0, van.yaw - Math.PI / 2);
      h.press('enter_exit');
      expect(me.vehicleId === van.id, 'should get in');
      h.press('enter_exit');
      park(van, at(60), yaw);
      friendAt(h, at(5), yaw + Math.PI / 2);
      h.cheatTeleport(cab.x, cab.z, 0, van.yaw - Math.PI / 2);
      expect(/Ride with Sal/.test(h.observe().prompt ?? ''), `at a friend's door: "${h.observe().prompt}"`);
    },
  },
];
