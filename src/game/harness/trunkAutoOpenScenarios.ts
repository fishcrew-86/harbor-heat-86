import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';

/** Trunk [E] interaction and rear auto-open (#673). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function emptyHands(h: AgentHarness): void {
  const me = h.sim.getLocalAgent();
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
}

function behindSpot(car: { pos: { x: number; y: number; z: number }; yaw: number; archetype: keyof typeof VEHICLE_ARCHETYPES }, extra = 1.0) {
  const back = VEHICLE_ARCHETYPES[car.archetype].length * 0.5 + extra;
  return { x: car.pos.x - Math.sin(car.yaw) * back, y: car.pos.y, z: car.pos.z - Math.cos(car.yaw) * back };
}

export const trunkAutoOpenScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'trunk (#889): inspect every parked hold, load to capacity and lift a chosen item exactly once',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      const car = h.sim.vehicles.find(v => v.ownerId === me.id && !v.impounded)!;
      for (const spec of Object.values(VEHICLE_ARCHETYPES)) {
        emptyHands(h);
        car.archetype = spec.id;
        car.trunkSlots = [];
        car.locked = false;
        me.pos = behindSpot(car);
        expect(h.sim.openNearestTrunkScreen(), spec.id + ' cannot inspect its hold');
        expect(h.sim.screens.view()?.trunk?.capacity === spec.trunkCapacity, spec.id + ' capacity changed');
        const load = (kind: 'cyber_stash' | 'vault_duffel') => {
          const item = createItem(kind, me.pos);
          h.sim.items.push(item);
          expect(giveItemToAgent(me, item), 'no room in hands');
          h.sim.screens.act('hold', String(me.slots.indexOf(item.id) + 1));
          expect(me.slots[me.activeSlot] === item.id, 'hand selection lost');
          h.sim.screens.act('load', item.id);
          return item;
        };
        const bulk = load('vault_duffel');
        expect(car.trunkSlots.includes(bulk.id) === spec.canHoldBulk, spec.id + ' bulk rule changed');
        const count = spec.trunkCapacity - car.trunkSlots.length;
        for (let i = 0; i < count; i++) load('cyber_stash');
        const extra = load('cyber_stash');
        expect(me.slots.includes(extra.id) && car.trunkSlots.length === spec.trunkCapacity, 'overloaded ' + spec.id);
        const first = car.trunkSlots[0];
        h.sim.screens.act('unload', first);
        h.sim.screens.act('unload', first);
        expect(me.slots.filter(id => id === first).length === 1 && !car.trunkSlots.includes(first), 'stale click duplicated cargo');
        h.sim.screens.close();
      }
      car.locked = true;
      expect(!h.sim.openNearestTrunkScreen(), 'locked hold opened');
      car.locked = false;
      car.speed = 2;
      expect(!h.sim.openNearestTrunkScreen(), 'moving hold opened');
    },
  },
  {
    name: 'trunk (#673): walking up to the rear of a vehicle auto-opens the trunk and prompt omits [I]',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      emptyHands(h);
      const van = h.sim.vehicles.find((v) => (v.archetype === 'van' || v.archetype === 'truck') && !v.driverId && !v.impounded)!;
      van.trunkOpen = false;
      const far = behindSpot(van, 3.2);
      h.cheatTeleport(far.x, far.z, far.y, van.yaw);
      expect(!van.trunkOpen, 'trunk starts closed while out of reach');
      h.hold({ throttle: 1 }, 0.45);
      expect(van.trunkOpen, 'moving up to the rear auto-opens the trunk');
      const prompt = h.observe().prompt ?? '';
      expect(!prompt.includes('[I]'), `rear prompt should not mention [I]: "${prompt}"`);
    },
  },
  {
    name: 'trunk (#673): carrying an item near the rear auto-opens the trunk and loads in one [E]',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      emptyHands(h);
      const van = h.sim.vehicles.find((v) => (v.archetype === 'van' || v.archetype === 'truck') && !v.driverId && !v.impounded)!;
      van.trunkOpen = false;
      const crate = createItem('cyber_stash', { ...me.pos });
      h.sim.items.push(crate);
      giveItemToAgent(me, crate);
      me.activeSlot = me.slots.indexOf(crate.id);

      const spot = behindSpot(van, 1.0);
      h.cheatTeleport(spot.x, spot.z, spot.y, van.yaw);
      expect(van.trunkOpen, 'carrying a crate near the rear should auto-open the trunk');
      h.press('interact');
      expect(crate.inVehicleTrunkId === van.id, 'one [E] press should load the crate into the auto-opened trunk');
    },
  },
  {
    name: 'trunk (#673): [E] behind an open empty trunk with a non-active item opens the trunk screen',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      emptyHands(h);
      const van = h.sim.vehicles.find((v) => (v.archetype === 'van' || v.archetype === 'truck') && !v.driverId && !v.impounded)!;
      van.trunkOpen = true;
      van.trunkSlots = [];
      const crate = createItem('cyber_stash', { ...me.pos });
      h.sim.items.push(crate);
      giveItemToAgent(me, crate);
      // Select an empty slot so the crate is in a non-active hand slot
      me.activeSlot = me.slots.indexOf(null);

      const spot = behindSpot(van, 1.0);
      h.cheatTeleport(spot.x, spot.z, spot.y, van.yaw);
      const prompt = h.observe().prompt ?? '';
      expect(prompt.startsWith('[E] Trunk') && !prompt.includes('[I]'), `expected [E] Trunk prompt without [I], got "${prompt}"`);
      h.press('interact');
      expect(h.observe().screen?.id === 'trunk', `expected trunk screen to open on [E], got ${h.observe().screen?.id}`);
    },
  },
  {
    name: 'trunk (#673): carrying behind a wall next to a vehicle does not auto-open the trunk',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      emptyHands(h);
      const wall = h.sim.city.buildings.find((b) => b.interior && b.width >= 8 && b.depth >= 8)!;
      const van = h.sim.vehicles.find((v) => (v.archetype === 'van' || v.archetype === 'truck') && !v.driverId && !v.impounded)!;
      const backX = wall.x - wall.width * 0.5;
      // Place van just outside the west wall, facing away so its rear bumper presses against the wall
      van.pos = { x: backX - VEHICLE_ARCHETYPES[van.archetype].length * 0.5 - 0.5, y: wall.baseY, z: wall.z };
      van.yaw = -Math.PI / 2;
      van.vel = { x: 0, y: 0, z: 0 };
      van.speed = 0;
      van.trunkOpen = false;
      const crate = createItem('cyber_stash', { ...me.pos });
      h.sim.items.push(crate);
      giveItemToAgent(me, crate);
      me.activeSlot = me.slots.indexOf(crate.id);

      h.cheatTeleport(backX + 0.8, wall.z, wall.baseY, -Math.PI / 2);
      expect(!van.trunkOpen, 'trunk must not auto-open through a wall');
    },
  },
  {
    name: 'trunk (#673): closing a trunk with [E] keeps it closed while walking away, then walking back up auto-opens it',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      emptyHands(h);
      const van = h.sim.vehicles.find((v) => (v.archetype === 'truck' || v.archetype === 'van') && !v.driverId && !v.impounded && !v.locked)!;
      van.trunkOpen = true;
      van.trunkSlots = [];
      const spot = behindSpot(van, 1.0);
      h.cheatTeleport(spot.x, spot.z, spot.y, van.yaw + Math.PI);

      h.press('interact');
      expect(!van.trunkOpen, 'pressing [E] behind an open empty trunk should close it');
      expect(h.observe().events.some((e) => e.includes('Closed')), 'expected Closed trunk message after [E]');

      h.hold({ turnDeg: 180 }, 0.05);
      h.hold({ throttle: 1 }, 0.3);
      expect(!van.trunkOpen, 'trunk must stay closed 0.3s after walking away');

      h.hold({ throttle: 1 }, 2.0);
      expect(!van.trunkOpen, 'trunk must stay closed 2s later after walking out of reach');

      h.hold({ turnDeg: 180 }, 0.05);
      h.hold({ throttle: 1 }, 2.3);
      expect(van.trunkOpen, 'walking back up to the rear should auto-open the trunk again');
    },
  },
];
