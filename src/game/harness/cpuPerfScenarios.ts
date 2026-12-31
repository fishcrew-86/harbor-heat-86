import type { VehicleState } from '../data/types';
import { canVehicleSleep, isVehicleMoving } from '../sim/vehicleSleep';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function baseCar(overrides: Partial<VehicleState> = {}): VehicleState {
  return {
    id: 'test_car',
    archetype: 'sedan',
    label: 'Sedan',
    ownerId: null,
    isPersonalOwned: false,
    isStolen: false,
    hasRamBumper: false,
    locked: false,
    trunkOpen: false,
    trunkSlots: [],
    color: 0xffffff,
    accentColor: 0xffffff,
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 0,
    airTilt: 0,
    pitchVel: 0,
    rollVel: 0,
    yawVel: 0,
    wheelTravel: [0, 0, 0, 0],
    drifting: false,
    grounded: true,
    health: 100,
    maxHealth: 100,
    disabled: false,
    driverId: null,
    sirenActive: false,
    airTime: 0,
    lastLaunchPos: null,
    lastSafePos: { x: 0, y: 0, z: 0 },
    lastSafeYaw: 0,
    impactFlash: 0,
    ...overrides,
  };
}

export const cpuPerfScenarios = [
  {
    name: 'vehicle sleep: sleeps only stationary grounded unpiloted land vehicles',
    run: () => {
      expect(canVehicleSleep(baseCar()), 'parked empty grounded sedan should sleep');
      expect(!canVehicleSleep(baseCar({ driverId: 'p1' })), 'driven car must not sleep');
      expect(!canVehicleSleep(baseCar({ grounded: false })), 'airborne car must not sleep');
      expect(!canVehicleSleep(baseCar({ impounded: true })), 'impounded car must not sleep');
      expect(!canVehicleSleep(baseCar({ vel: { x: 0.2, y: 0, z: 0 } })), 'moving car must not sleep');
      expect(!canVehicleSleep(baseCar({ speed: 0.1 })), 'car with non-zero speed must not sleep');
      expect(!canVehicleSleep(baseCar({ yawVel: 0.05 })), 'rotating car must not sleep');
      expect(!canVehicleSleep(baseCar({ impactFlash: 0.2 })), 'flashing car must not sleep');
      expect(!canVehicleSleep(baseCar({ archetype: 'boat' })), 'boats bob on water and must not sleep');
      expect(!canVehicleSleep(baseCar({ archetype: 'plane' })), 'aircraft must not sleep');
    },
  },
  {
    name: 'vehicle sleep: isVehicleMoving ignores stationary vehicles',
    run: () => {
      expect(!isVehicleMoving({ vel: { x: 0, y: 0, z: 0 } }), 'zero velocity is stationary');
      expect(!isVehicleMoving({ vel: { x: 0.01, y: 5, z: -0.02 } }), 'vertical-only or tiny jitter is stationary');
      expect(isVehicleMoving({ vel: { x: 0.2, y: 0, z: 0 } }), 'horizontal motion is moving');
      expect(isVehicleMoving({ vel: { x: 0, y: 0, z: -0.1 } }), 'negative Z motion is moving');
    },
  },
];
