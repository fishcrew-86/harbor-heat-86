import type { CityConfig, PlayerInput, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import { computeCargoLoadRatio, computeCargoMassKg, formatCargoLoadGauge } from '../sim/cargoWeight';
import type { AgentHarness } from './agentHarness';

interface CargoScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

const emptyInput = (overrides: Partial<PlayerInput> = {}): Pick<PlayerInput, 'throttle' | 'steer' | 'handbrake' | 'shiftUp' | 'shiftDown' | 'recover' | 'flightPitch'> => ({
  throttle: 0,
  steer: 0,
  handbrake: false,
  shiftUp: false,
  shiftDown: false,
  recover: false,
  flightPitch: 0,
  ...overrides,
});

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const pt = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });
const setForwardSpeed = (v: VehicleState, speed: number): void => {
  v.vel = pt(0, speed);
  v.speed = speed;
};

function flatCity(): CityConfig {
  return {
    id: 'cargo_test_flat',
    name: 'Cargo Test Flat',
    worldHalfX: 2000,
    worldHalfZ: 2000,
    canalMinZ: 1900,
    canalMaxZ: 1950,
    waterY: -4,
    buildings: [],
    roads: [],
    ramps: [],
    decks: [],
    bridges: [],
    spawns: [],
    zones: [],
    roadNodes: [],
    roadEdges: [],
  } as unknown as CityConfig;
}

function makeVehicle(id: string, archetype: VehicleArchetypeId): VehicleState {
  const spec = VEHICLE_ARCHETYPES[archetype];
  return {
    id,
    archetype,
    label: spec.name,
    ownerId: 'p1',
    isPersonalOwned: true,
    isStolen: false,
    hasRamBumper: false,
    locked: false,
    trunkOpen: false,
    trunkSlots: [],
    color: 0x334155,
    accentColor: 0x00d4ff,
    pos: pt(0, 0),
    vel: pt(0, 0),
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 0.2,
    airTilt: 0,
    pitchVel: 0,
    rollVel: 0,
    yawVel: 0,
    wheelTravel: [0, 0, 0, 0],
    drifting: false,
    grounded: true,
    health: spec.maxHealth,
    maxHealth: spec.maxHealth,
    disabled: false,
    driverId: 'p1',
    sirenActive: false,
    airTime: 0,
    lastLaunchPos: null,
    lastSafePos: pt(0, 0),
    lastSafeYaw: 0,
    impactFlash: 0,
    power: 0,
  };
}

export const cargoWeightScenarios: CargoScenario[] = [
  {
    name: 'cargo weight (#7): loaded van accelerates slower, brakes longer, turns wider and shows kg load gauge',
    run: (h: AgentHarness) => {
      const city = flatCity();
      const emptyVan = makeVehicle('van-empty', 'van');
      const loadedVan = makeVehicle('van-loaded', 'van');

      // Load 3 freight pallets via loadOrUnloadVehicleTrunk so cargoMassKg & gauge message are exercised
      const local = h.sim.agents[0];
      const items = [
        createItem('freight_pallet', pt(0, 0)),
        createItem('freight_pallet', pt(0, 0)),
        createItem('freight_pallet', pt(0, 0)),
      ];
      loadedVan.trunkOpen = true;
      let lastMsg = '';
      for (const it of items) {
        local.slots = [null, null, null, null, null];
        local.activeSlot = 0;
        giveItemToAgent(local, it);
        const res = loadOrUnloadVehicleTrunk(local, loadedVan, items);
        expect(res.ok, `failed to load pallet: ${res.message}`);
        lastMsg = res.message;
      }

      const massKg = computeCargoMassKg(loadedVan, items);
      const ratio = computeCargoLoadRatio(loadedVan, items);
      expect(massKg > 300, `3 freight pallets should weigh >300 kg, got ${massKg}`);
      expect(ratio > 0.65 && ratio <= 1.2, `expected load ratio ~0.88, got ${ratio.toFixed(2)}`);
      expect(lastMsg.includes('kg'), `trunk load message should include kg gauge, got "${lastMsg}"`);
      expect(formatCargoLoadGauge(loadedVan, items).includes(`${massKg} /`), 'gauge should format current / max kg');

      // 1. Acceleration over 3.0s full throttle
      const gas = emptyInput({ throttle: 1 });
      for (let i = 0; i < 180; i++) {
        stepVehiclePhysics(emptyVan, gas, city, [], 1 / 60);
        stepVehiclePhysics(loadedVan, gas, city, [], 1 / 60);
      }
      expect(
        loadedVan.speed < emptyVan.speed - 1.5,
        `loaded van (${loadedVan.speed.toFixed(2)} m/s) should accelerate slower than empty van (${emptyVan.speed.toFixed(2)} m/s)`
      );
      expect(loadedVan.speed > 14, `loaded van should stay playable (>14 m/s), got ${loadedVan.speed.toFixed(2)}`);

      // 2. Braking distance from equal 18 m/s
      const brakeEmpty = makeVehicle('van-b-empty', 'van');
      const brakeLoaded = makeVehicle('van-b-loaded', 'van');
      brakeLoaded.trunkSlots = [...loadedVan.trunkSlots];
      brakeLoaded.cargoMassKg = massKg;
      setForwardSpeed(brakeEmpty, 18);
      setForwardSpeed(brakeLoaded, 18);

      const brake = emptyInput({ throttle: -1 });
      for (let i = 0; i < 120; i++) {
        if (brakeEmpty.vel.z > 0.1) stepVehiclePhysics(brakeEmpty, brake, city, [], 1 / 60);
        if (brakeLoaded.vel.z > 0.1) stepVehiclePhysics(brakeLoaded, brake, city, [], 1 / 60);
      }
      expect(
        brakeLoaded.pos.z > brakeEmpty.pos.z + 1.0,
        `loaded van should brake longer (${brakeLoaded.pos.z.toFixed(2)}m vs ${brakeEmpty.pos.z.toFixed(2)}m)`
      );

      // 3. Turn radius at equal speed (14 m/s) under full right steer for 1.0s
      const turnEmpty = makeVehicle('van-t-empty', 'van');
      const turnLoaded = makeVehicle('van-t-loaded', 'van');
      turnLoaded.trunkSlots = [...loadedVan.trunkSlots];
      turnLoaded.cargoMassKg = massKg;
      setForwardSpeed(turnEmpty, 14);
      setForwardSpeed(turnLoaded, 14);
      const steerIn = emptyInput({ throttle: 0.4, steer: 1 });
      for (let i = 0; i < 60; i++) {
        stepVehiclePhysics(turnEmpty, steerIn, city, [], 1 / 60);
        stepVehiclePhysics(turnLoaded, steerIn, city, [], 1 / 60);
      }
      expect(
        Math.abs(turnLoaded.yaw) < Math.abs(turnEmpty.yaw) - 0.1,
        `loaded van should turn wider (yaw ${Math.abs(turnLoaded.yaw).toFixed(2)} vs ${Math.abs(turnEmpty.yaw).toFixed(2)})`
      );
    },
  },
  {
    name: 'cargo weight (#7): loaded bush plane needs a longer takeoff roll, climbs slower, turns wider and stops longer than empty',
    run: () => {
      const city = flatCity();
      const emptyPlane = makeVehicle('plane-empty', 'plane');
      const loadedPlane = makeVehicle('plane-loaded', 'plane');
      loadedPlane.trunkSlots = ['c1', 'c2', 'c3'];
      loadedPlane.cargoMassKg = 225; // 3 x 75kg contraband air crates out of 250kg max

      // 1. Takeoff roll: hold full throttle + pitch up until each plane lifts off
      const takeoffIn = emptyInput({ throttle: 1, flightPitch: 1 });
      let emptyLiftoffTick = -1;
      let loadedLiftoffTick = -1;
      for (let i = 0; i < 600; i++) {
        if (emptyLiftoffTick < 0) {
          stepVehiclePhysics(emptyPlane, takeoffIn, city, [], 1 / 60);
          if (!emptyPlane.grounded) emptyLiftoffTick = i;
        }
        if (loadedLiftoffTick < 0) {
          stepVehiclePhysics(loadedPlane, takeoffIn, city, [], 1 / 60);
          if (!loadedPlane.grounded) loadedLiftoffTick = i;
        }
      }
      expect(emptyLiftoffTick > 0, 'empty plane must lift off');
      expect(loadedLiftoffTick > 0, 'loaded plane must still be able to lift off');
      expect(
        loadedLiftoffTick > emptyLiftoffTick + 30,
        `loaded plane should need a longer takeoff roll (${loadedLiftoffTick} vs ${emptyLiftoffTick} ticks)`
      );

      // 2. Climb rate from identical airborne cruise state (38 m/s, 30m altitude, full power + pitch up)
      const climbEmpty = makeVehicle('plane-c-empty', 'plane');
      const climbLoaded = makeVehicle('plane-c-loaded', 'plane');
      climbLoaded.trunkSlots = ['c1', 'c2', 'c3'];
      climbLoaded.cargoMassKg = 225;
      for (const p of [climbEmpty, climbLoaded]) {
        p.grounded = false;
        p.pos = pt(0, 0, 30);
        p.speed = 38;
        p.vel = pt(0, 38, 0);
        p.power = 1;
      }
      for (let i = 0; i < 180; i++) {
        stepVehiclePhysics(climbEmpty, takeoffIn, city, [], 1 / 60);
        stepVehiclePhysics(climbLoaded, takeoffIn, city, [], 1 / 60);
      }
      expect(
        climbLoaded.pos.y < climbEmpty.pos.y - 3.0,
        `loaded plane should climb slower (${climbLoaded.pos.y.toFixed(1)}m vs ${climbEmpty.pos.y.toFixed(1)}m)`
      );
      expect(climbLoaded.pos.y > 40, `loaded plane should still climb cleanly, got ${climbLoaded.pos.y.toFixed(1)}m`);

      // 3. A loaded plane flies slower, but still needs more room to turn and to stop
      /** Metres flown per radian turned in a settled full-power bank */
      const turnRadius = (loaded: boolean): number => {
        const p = makeVehicle('plane-turn', 'plane');
        if (loaded) { p.trunkSlots = ['c1', 'c2', 'c3']; p.cargoMassKg = 225; }
        Object.assign(p, { grounded: false, pos: pt(0, 0, 150), speed: 50, power: 1 });
        const bank = () => stepVehiclePhysics(p, emptyInput({ throttle: 1, steer: 1 }), city, [], 1 / 60);
        for (let i = 0; i < 900; i++) bank();
        const yaw = p.yaw;
        bank();
        return (p.speed / 60) / Math.abs(p.yaw - yaw);
      };
      const wide = turnRadius(true), tight = turnRadius(false);
      expect(wide > tight * 1.05, `loaded plane should turn wider (${wide.toFixed(0)}m vs ${tight.toFixed(0)}m)`);

      const stopRoll = (loaded: boolean): number => {
        const p = makeVehicle('plane-stop', 'plane');
        if (loaded) { p.trunkSlots = ['c1', 'c2', 'c3']; p.cargoMassKg = 225; }
        Object.assign(p, { speed: 32, power: 0 });
        for (let i = 0; i < 900 && p.speed > 0; i++) stepVehiclePhysics(p, emptyInput({ handbrake: true }), city, [], 1 / 60);
        return p.pos.z;
      };
      const long = stopRoll(true), short = stopRoll(false);
      expect(long > short + 3 && long < 50, `loaded plane should need more runway to stop, but fit the island strips (${long.toFixed(0)}m vs ${short.toFixed(0)}m)`);
    },
  },
];
