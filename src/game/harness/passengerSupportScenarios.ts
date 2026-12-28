import { HARBOR_CITY } from '../data/harborCity';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { PeerStatePacket } from '../net/roomSync';
import {
  CARGO_STABILIZE_FACTOR,
  SPOTTER_PIN_PREFIX,
  pickSpotterPin,
  stabilizeCargoLoss,
  stabilizePalletDamage,
} from '../sim/passengerSupport';
import { GameSimulation } from '../sim/simulation';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function makePeer(peerId: string, name: string, driverId: string | undefined, pin?: { x: number; z: number }): PeerStatePacket {
  return {
    peerId,
    name,
    archetype: 'sedan',
    bayIndex: 0,
    inVehicle: false,
    pos: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    heldItemLabel: null,
    heat: 0,
    riding: driverId ? { driverId, seat: 0 } : undefined,
    pin,
    ts: 0,
  };
}

export const passengerSupportScenarios: { name: string; run: () => void }[] = [
  {
    name: 'passenger-support: riding passenger reduces cargo knock and pallet crash damage by 40%',
    run: () => {
      expect(stabilizeCargoLoss(10, 0) === 10, 'solo cargo loss should be unchanged');
      expect(Math.abs(stabilizeCargoLoss(10, 1) - 10 * CARGO_STABILIZE_FACTOR) < 1e-6, 'passenger should cut cooler knock by 40%');
      expect(stabilizePalletDamage(14, 0) === 14, 'solo pallet damage should be unchanged');
      expect(stabilizePalletDamage(14, 1) === Math.round(14 * CARGO_STABILIZE_FACTOR), 'passenger should cut pallet crash damage by 40%');
      expect(stabilizePalletDamage(1, 2) === 1, 'positive damage should stay at least 1');
    },
  },
  {
    name: 'passenger-support: spotter pin guides driver GPS, preserves job pins, and clears cleanly',
    run: () => withSavedCareer(() => {
      const sim = new GameSimulation('passenger-support', undefined, HARBOR_CITY, 'passenger-support', 1);
      const local = sim.getLocalAgent();
      const car = sim.vehicles[0];
      local.vehicleId = car.id;
      car.driverId = local.id;

      const drop = resolveCityPlacementVec3(HARBOR_CITY, 'fleet_city');
      const spot = resolveCityPlacementVec3(HARBOR_CITY, 'fleet_pier');
      const peerId = sim.roomSync.peerId;
      const stepSpotter = () => (sim as unknown as { stepSpotterPin: (a: typeof local) => void }).stepSpotterPin(local);

      expect(pickSpotterPin([makePeer('p2', 'Alex', peerId, { x: spot.x, z: spot.z })], peerId)?.name === 'Alex', 'pickSpotterPin should return riding passenger pin');
      expect(pickSpotterPin([makePeer('p2', 'Alex', 'other-driver', { x: spot.x, z: spot.z })], peerId) === null, 'non-riding peer pin should be ignored');

      sim.roomSync.peers.set('p2', makePeer('p2', 'Alex', peerId, { x: spot.x, z: spot.z }));
      sim.career.pinnedWaypoint = null;
      stepSpotter();
      const spotterWp = sim.career.pinnedWaypoint as { label: string; x: number; z: number } | null;
      expect(spotterWp?.label === `${SPOTTER_PIN_PREFIX}Alex)`, `expected spotter pin, got ${spotterWp?.label}`);
      expect(spotterWp?.x === spot.x && spotterWp?.z === spot.z, 'spotter pin coords should match passenger pin');

      // Clearing the pin removes the spotter waypoint.
      sim.roomSync.peers.set('p2', makePeer('p2', 'Alex', peerId));
      stepSpotter();
      expect(sim.career.pinnedWaypoint === null, 'spotter waypoint should clear when passenger clears pin');

      // An active job pin must never be overwritten by a spotter pin.
      sim.career.pinnedWaypoint = { label: 'DELIVER: Dock', x: drop.x, z: drop.z };
      sim.roomSync.peers.set('p2', makePeer('p2', 'Alex', peerId, { x: spot.x, z: spot.z }));
      stepSpotter();
      expect(sim.career.pinnedWaypoint?.label === 'DELIVER: Dock', 'active job pin must not be clobbered by spotter pin');
    }),
  },
];
