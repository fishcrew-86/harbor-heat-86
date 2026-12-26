import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import type { AgentState, VehicleState } from '../data/types';
import { createItem } from '../sim/itemSystem';
import { createPopulation } from '../sim/pedestrians';
import { TrafficFleet } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';

/** Police cars and officers behave (#485). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function onFoot(h: AgentHarness): AgentState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  return h.sim.getLocalAgent();
}

const officers = (h: AgentHarness) => h.sim.agents.filter((a) => a.isPolice);
const rideOf = (h: AgentHarness, cop: AgentState) => h.sim.vehicles.find((v) => v.id === cop.vehicleId);

function park(car: VehicleState, x: number, z: number, y = 0): void {
  Object.assign(car, { pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
}

function takeWheel(h: AgentHarness, car: VehicleState): void {
  const me = h.sim.getLocalAgent();
  const old = h.sim.getLocalVehicle();
  if (old) old.driverId = null;
  const driver = h.sim.agents.find((a) => a.id === car.driverId);
  if (driver) driver.vehicleId = null;
  car.driverId = me.id;
  me.vehicleId = car.id;
  me.pos = { ...car.pos };
}

const bank = (h: AgentHarness) => h.sim.city.buildings.find((b) => b.interior?.role === 'bank_vault')!;
/** The cab stand in town furthest from the precinct */
function farAway(h: AgentHarness) {
  const base = h.sim.city.spawns.find((s) => s.archetype === 'police')!;
  const gap = (n: { x: number; z: number }) => Math.hypot(n.x - base.x, n.z - base.z);
  return h.sim.city.freightNodes.filter((n) => n.kind === 'taxi_stand' && n.z < h.sim.city.canalMinZ).sort((a, b) => gap(b) - gap(a))[0];
}

export const policeFleetScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'police (#485): cruisers stay out of the bank and never push you through its wall',
    run: (h) => {
      const me = onFoot(h);
      const b = bank(h);
      h.cheatTeleport(b.x, b.z, b.baseY);
      h.wait(0.1);
      expect(me.insideBuildingId === b.id, 'should be standing in the bank');
      const inside = (p: { x: number; z: number }, margin = 0) =>
        Math.abs(p.x - b.x) < b.width / 2 - margin && Math.abs(p.z - b.z) < b.depth / 2 - margin;
      const cruisers = () => h.sim.vehicles.filter((v) => v.archetype === 'police');
      // Officers on foot (#461) may follow you in, but only through one of the bank's doors
      const intr = b.interior!;
      const doorSides = [intr.doorSide, intr.secondaryDoorSide, ...(intr.additionalDoorSides ?? [])].filter(Boolean);
      const throughDoor = (from: { x: number; z: number }, to: { x: number; z: number }) => {
        const dx = from.x - b.x, dz = from.z - b.z;
        const side = Math.abs(dx) - b.width / 2 > Math.abs(dz) - b.depth / 2 ? (dx > 0 ? 'east' : 'west') : dz > 0 ? 'south' : 'north';
        if (!doorSides.includes(side)) return false;
        const along = side === 'north' || side === 'south' ? to.x - b.x : to.z - b.z;
        const width = intr.doorSizes?.[side]?.width ?? intr.doorWidth;
        return Math.abs(along - (intr.doorOffsets?.[side] ?? 0)) < width / 2;
      };
      const was = new Map<string, { x: number; z: number }>();
      let walkedIn = false, lastBust = -1;
      for (let i = 0; i < 1000; i++) {
        h.sim.career.heat = 2;
        h.wait(0.1);
        for (const car of cruisers()) expect(!inside(car.pos), `a cruiser drove into the bank after ${(i / 10).toFixed(1)} s`);
        for (const cop of officers(h)) {
          const before = was.get(cop.id);
          if (before && !inside(before) && inside(cop.pos)) {
            expect(!cop.vehicleId, `${cop.name} got into the bank still seated in a cruiser`);
            expect(throughDoor(before, cop.pos), `${cop.name} walked through the bank wall at ${(cop.pos.x - b.x).toFixed(1)}, ${(cop.pos.z - b.z).toFixed(1)}`);
            walkedIn = true;
          }
          was.set(cop.id, { ...cop.pos });
        }
        if (!inside(me.pos)) {
          // An officer who walked in by the door may arrest you: that's a bust, not a push through the wall
          const bust = h.sim.sandbox.eventLog.find((e) => e.text.startsWith('BUSTED') && e.id > lastBust);
          expect(walkedIn && bust, `pushed out of the bank after ${(i / 10).toFixed(1)} s`);
          lastBust = bust.id;
          h.cheatTeleport(b.x, b.z, b.baseY);
          h.wait(0.1);
        }
      }
      // Even a car right on top of you leaves you on your side of the wall
      const car = cruisers()[0];
      const driver = h.sim.agents.find((a) => a.id === car.driverId);
      if (driver) driver.vehicleId = null;
      car.driverId = null;
      h.cheatTeleport(b.x + b.width / 2 - 1.2, b.z, b.baseY);
      park(car, me.pos.x - 0.6, me.pos.z, b.baseY);
      h.wait(0.5);
      expect(inside(me.pos), 'a parked car pushed you through the wall');
    },
  },
  {
    name: 'police (#485): a cruiser across the canal drives back by road and never sticks on its bank',
    run: (h) => {
      const { city } = h.sim;
      // with the real traffic lanes: that's what a cruiser heads back to after a search
      const baked = JSON.parse(readFileSync(new URL('../../../public/pedestrians.json', import.meta.url), 'utf8'));
      const crossings = pedestrianCrossings(city);
      h.sim.population = createPopulation(baked, crossings);
      h.sim.traffic = new TrafficFleet(baked.lanes, crossings, 15);
      onFoot(h);
      h.cheatTeleport(farAway(h).x, farAway(h).z);
      const bridge = city.bridges.filter((b) => b.kind === 'city_exit').sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
      const car = rideOf(h, officers(h)[0])!;
      h.wait(2); // on patrol first, then a search leaves it on the Outskirts side of the canal
      park(car, bridge.x + 20, city.canalMaxZ + 16);
      car.yaw = Math.PI;
      h.wait(30);
      const before = { ...car.pos };
      h.wait(30);
      expect(car.pos.z < city.canalMinZ || Math.hypot(car.pos.x - before.x, car.pos.z - before.z) > 5, `still stuck at ${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)}`);
    },
  },
  {
    name: 'police (#485): a returning officer never takes the cruiser you are using',
    run: (h) => {
      const [first, second] = officers(h);
      const mine = rideOf(h, first)!;
      takeWheel(h, mine);
      const loot = createItem('cyber_stash', mine.pos);
      loot.inVehicleTrunkId = mine.id;
      h.sim.items.push(loot);
      mine.trunkSlots.push(loot.id);
      const me = onFoot(h);
      expect(!mine.driverId, 'you should have left the cruiser');
      const at = { ...mine.pos };
      for (const cop of [first, second]) {
        cop.alive = false;
        const ride = rideOf(h, cop);
        if (ride) ride.driverId = null;
        cop.vehicleId = null;
        (h.sim as unknown as { policeRespawnTimers: Map<string, number> }).policeRespawnTimers.set(cop.id, 0.5);
      }
      h.wait(1);
      expect(first.alive && second.alive && first.vehicleId && second.vehicleId, 'both officers should be back at work');
      expect(!mine.driverId && mine.trunkSlots.includes(loot.id), 'an officer took your cruiser and the loot');
      expect(Math.hypot(mine.pos.x - at.x, mine.pos.z - at.z) < 2, 'your cruiser was moved');
      expect(first.vehicleId !== second.vehicleId && me.alive, 'officers must not share a cruiser');
    },
  },
  {
    name: 'police (#485): officers without a car or in a wreck go back to work',
    run: (h) => {
      const [first, second] = officers(h);
      const taken = rideOf(h, first)!;
      const wreck = rideOf(h, second)!;
      onFoot(h);
      h.cheatTeleport(farAway(h).x, farAway(h).z);
      first.vehicleId = null;
      taken.driverId = null;
      wreck.health = 0;
      wreck.disabled = true;
      const me = h.sim.getLocalAgent();
      for (let i = 0; i < 12; i++) {
        me.yaw += Math.PI / 2; // look around, so nobody has to vanish in view
        h.wait(5);
      }
      for (const cop of [first, second]) {
        const ride = rideOf(h, cop);
        expect(ride && !ride.disabled && ride.driverId === cop.id, `${cop.name} never got a working car again`);
      }
      expect(h.sim.vehicles.filter((v) => v.archetype === 'police').length === 2, 'no extra cruisers should be left over');
    },
  },
  {
    name: 'police (#485): swapping between the same two cars only helps once',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const node = farAway(h);
      const cars = h.sim.vehicles.filter((v) => v.archetype !== 'police' && !v.driverId).slice(0, 2);
      cars.forEach((car, i) => park(car, node.x + i * 6, node.z));
      for (const cop of officers(h)) cop.yaw = 0;
      takeWheel(h, cars[0]);
      h.wait(0.1);
      h.sim.career.heat = 5;
      h.wait(0.1);
      for (let i = 1; i <= 6; i++) {
        takeWheel(h, cars[i % 2]);
        h.wait(0.1);
      }
      expect(me.vehicleId === cars[0].id && h.sim.career.heat === 4, `six swaps between two cars left Heat ${h.sim.career.heat}, not 4`);
    },
  },
  {
    name: 'police (#485): a stop that began outside cannot end in a bust inside the Outskirts',
    run: (h) => {
      const me = onFoot(h);
      const sim = h.sim as unknown as { policeStop: { carId: string | null; anchor: null; pullOverSec: number; progress: number; rate: number } | null };
      const stand = h.sim.city.garageBays[0];
      h.cheatTeleport(stand.x, stand.z, stand.baseY ?? 0);
      h.sim.career.dirtyCash = 1234;
      sim.policeStop = { carId: me.vehicleId, anchor: null, pullOverSec: 4, progress: 0, rate: 1 };
      h.wait(7);
      expect(h.sim.career.dirtyCash === 1234 && !sim.policeStop, 'busted in the safe Outskirts');
      expect(h.sim.career.heat === 0, 'the stop should simply end');
    },
  },
  {
    name: 'police (#485): no arrest through a wall, but one across open ground',
    run: (h) => {
      const me = onFoot(h);
      const b = bank(h);
      const cop = officers(h)[0];
      const car = rideOf(h, cop)!;
      const step = (carAt: { x: number; z: number }, at: { x: number; z: number; baseY: number }) => {
        h.sim.career.bustedTimer = 0;
        h.cheatTeleport(at.x, at.z, at.baseY);
        me.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 10; i++) {
          h.sim.career.heat = 1;
          car.disabled = true; // holds still
          park(car, carAt.x, carAt.z, at.baseY);
          h.wait(0.1);
        }
        return h.sim.career.bustedTimer;
      };
      const wall = b.x + b.width / 2;
      const open = farAway(h);
      expect(step({ x: wall + 3, z: b.z }, { x: wall - 1.5, z: b.z, baseY: b.baseY }) === 0, 'arrested through the bank wall');
      expect(step({ x: open.x, z: open.z + 4 }, open) > 0.5, 'an officer with a clear line should still arrest you');
    },
  },
  {
    name: 'police (#485): the night shift goes home, also when an officer lost the cruiser',
    run: (h) => {
      const s = h.sim;
      const setTime = (sec: number) => { s.career.dayTimeSec = sec; s.townClock.timeSec = sec; };
      const me = onFoot(h);
      const node = farAway(h);
      h.cheatTeleport(node.x, node.z);
      setTime(240);
      h.wait(3);
      const night = officers(h).filter((a) => a.id.startsWith('driver_curfew_'));
      expect(night.length > 0, 'the night shift should be out');
      // One officer ends up in another car, and the old cruiser is left empty
      const spare = s.vehicles.find((v) => v.id === 'spawn_police_1')!;
      const day = s.agents.find((a) => a.id === spare.driverId)!;
      const cruiser = rideOf(h, night[0])!;
      cruiser.driverId = day.id;
      day.vehicleId = cruiser.id;
      spare.driverId = night[0].id;
      night[0].vehicleId = spare.id;
      setTime(345);
      for (let i = 0; i < 40 && s.agents.some((a) => night.includes(a)); i++) {
        me.yaw += Math.PI / 2; // look around, so nobody has to vanish in view
        h.wait(1.2);
      }
      expect(!s.agents.some((a) => night.includes(a)), 'a night officer stayed out all day');
    },
  },
];
