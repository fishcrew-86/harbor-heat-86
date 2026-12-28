import { HARBOR_CITY } from '../data/harborCity';
import { pedestrianCrossings } from '../data/streetLayout';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { bakeLanes } from './bakeLanes';
import { TrafficFleet } from '../sim/traffic';
import { resolveVehicleToVehicleCollisions } from '../sim/vehiclePhysics';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function makeVehicle(id: string, archetype: VehicleState['archetype'], x: number, z: number, yaw = 0, speed = 0): VehicleState {
  const spec = VEHICLE_ARCHETYPES[archetype];
  return {
    id,
    archetype,
    label: spec.name,
    pos: { x, y: 0, z },
    vel: { x: Math.sin(yaw) * speed, y: 0, z: Math.cos(yaw) * speed },
    yaw,
    pitch: 0,
    roll: 0,
    speed,
    steerAngle: 0,
    wheelSpin: 0,
    wheelTravel: [],
    grounded: true,
    health: spec.maxHealth,
    maxHealth: spec.maxHealth,
    disabled: false,
    trunkOpen: false,
    trunkSlots: [],
    color: 0x336699,
    accentColor: 0xffffff,
    hasRamBumper: false,
    locked: false,
    ownerId: null,
    driverId: null,
    isPersonalOwned: false,
    isStolen: false,
    impounded: false,
    impactFlash: 0,
    sirenActive: false,
    headlightsOn: false,
    lastSafePos: { x, y: 0, z },
    lastSafeYaw: yaw,
  } as unknown as VehicleState;
}

export const vehicleBatchScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'traffic braking (#707): cruising ambient car decelerates smoothly instead of snapping to zero in one tick',
    run: () => {
      const lanes = bakeLanes(HARBOR_CITY.roads, pedestrianCrossings(HARBOR_CITY));
      const fleet = new TrafficFleet(lanes, pedestrianCrossings(HARBOR_CITY), 1);
      const dt = 1 / 60;
      const car = fleet.cars[0];
      expect(Boolean(car), 'expected at least one traffic car');
      for (let i = 0; i < 600 && car.speed < 11.5; i++) {
        fleet.step(dt, [], []);
      }
      const speedBefore = car.speed;
      expect(speedBefore >= 11.5, `expected car to reach cruising speed, got ${speedBefore}`);

      // Place a stationary obstacle directly ahead overlapping the safe gap
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const bodyRadius = 2.2;
      const ahead = bodyRadius + car.radius + 0.5; // yields gap = -0.5
      fleet.step(dt, [], [{
        pos: { x: car.pos.x + fx * ahead, y: 0, z: car.pos.z + fz * ahead },
        vel: { x: 0, y: 0, z: 0 },
        radius: bodyRadius,
        vehicle: { yaw: car.yaw, width: 2.0 },
      }]);

      const speedAfter = car.speed;
      const deltaV = speedBefore - speedAfter;
      expect(speedAfter > 10.5, `car snapped too hard in 1 tick: ${speedBefore.toFixed(2)} -> ${speedAfter.toFixed(2)}`);
      expect(deltaV <= 16 * dt + 0.05, `single-tick decel exceeded EMERGENCY_BRAKE: deltaV=${deltaV.toFixed(3)}`);
    },
  },
  {
    name: 'vehicle collisions (#704): off-center hit induces yaw spin and traffic contact bounces & slows struck car',
    run: () => {
      const a = makeVehicle('v_a', 'sedan', 0, 0, 0, 15);
      const b = makeVehicle('v_b', 'sedan', 1.0, 4.2, 0, 0);
      resolveVehicleToVehicleCollisions([a, b]);
      expect(b.vel.z > 5, `expected victim to gain forward velocity, got ${b.vel.z}`);
      expect(Math.abs(a.yaw) > 0.01 || Math.abs(b.yaw) > 0.01,
        `expected off-center collision to induce yaw spin (a.yaw=${a.yaw}, b.yaw=${b.yaw})`);

      const lanes = bakeLanes(HARBOR_CITY.roads, pedestrianCrossings(HARBOR_CITY));
      const fleet = new TrafficFleet(lanes, pedestrianCrossings(HARBOR_CITY), 1);
      const tCar = fleet.cars[0];
      tCar.speed = 10;
      const fx = Math.sin(tCar.yaw), fz = Math.cos(tCar.yaw);
      tCar.vel.x = fx * 10;
      tCar.vel.z = fz * 10;
      // Player hits the ambient car from behind going much faster
      const playerCar = makeVehicle('p_car', 'sedan', tCar.pos.x - fx * 3.5, tCar.pos.z - fz * 3.5, tCar.yaw, 22);
      fleet.resolveContact(playerCar);
      expect(playerCar.speed < 22, `expected player car to slow/bounce on traffic contact, got ${playerCar.speed}`);
      expect(playerCar.impactFlash > 0, 'expected hard traffic impact to trigger impactFlash');
    },
  },
  {
    name: 'car lock ownership (#709): only personal owned key holder can lock a vehicle',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const unowned = h.sim.vehicles.find((v) => !v.isPersonalOwned && !v.driverId && v.ownerId !== me.id);
      if (unowned) {
        const prevOwner = unowned.ownerId;
        h.cheatTeleport(unowned.pos.x, unowned.pos.z, unowned.pos.y);
        h.press('enter_exit');
        h.press('lock');
        expect(!unowned.locked, 'should not lock an unowned vehicle');
        expect(unowned.ownerId === prevOwner, 'locking should never steal ownerId on an unowned vehicle');
        h.press('enter_exit');
      }
      const owned = h.sim.vehicles.find((v) => v.isPersonalOwned && v.ownerId === me.id && !v.impounded);
      expect(Boolean(owned), 'expected at least one personally owned vehicle');
      if (h.sim.getLocalAgent().vehicleId !== owned!.id) {
        if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
        h.cheatTeleport(owned!.pos.x, owned!.pos.z, owned!.pos.y);
        h.press('enter_exit');
      }
      const wasLocked = owned!.locked;
      h.press('lock');
      expect(owned!.locked === !wasLocked, 'key holder should toggle lock on their own vehicle');
    },
  },
];
