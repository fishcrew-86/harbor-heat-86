import type { Vec3, VehicleArchetypeId } from '../data/types';
import {
  boardPassenger,
  computeExitWorldPos,
  computeSeatWorldPos,
  createPassengerRoster,
  disembarkPassenger,
  ejectAllPassengers,
  findPassengerSeat,
  getPassengerCapacity,
  getSeatSpecs,
  listPassengers,
} from '../sim/passengerSeats';
import type { AgentHarness } from './agentHarness';

interface PassengerScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const pt = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const approx = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) <= eps;

const ALL_ARCHETYPES: readonly VehicleArchetypeId[] = [
  'coupe',
  'sedan',
  'van',
  'truck',
  'police',
  'pickup',
  'muscle',
  'offroad',
  'exotic',
  'boat',
  'plane',
];

export const passengerSeatsScenarios: PassengerScenario[] = [
  {
    name: 'passenger seats (#238): every vehicle archetype defines distinct seat and exit offsets',
    run: () => {
      for (const arch of ALL_ARCHETYPES) {
        const specs = getSeatSpecs(arch);
        expect(specs.length >= 1, `${arch} must define at least 1 passenger seat`);
        expect(getPassengerCapacity(arch) === specs.length, `${arch} capacity must match seat count`);
        const ids = new Set(specs.map((s) => s.id));
        expect(ids.size === specs.length, `${arch} seat IDs must be unique`);
        for (const s of specs) {
          const sameOffset =
            approx(s.localOffset.x, s.exitOffset.x) &&
            approx(s.localOffset.z, s.exitOffset.z);
          expect(!sameOffset, `${arch}/${s.id} exit offset must sit outside the seat offset`);
          // +x is the vehicle's left, so a seat called left or right has to be there, and you get out on that side
          const side = s.id.endsWith('_left') ? 1 : s.id.endsWith('_right') ? -1 : 0;
          expect(side === 0 || (s.localOffset.x * side > 0 && s.exitOffset.x * side > 0), `${arch}/${s.id} is on the other side`);
        }
      }
      for (const arch of ALL_ARCHETYPES) for (const s of getSeatSpecs(arch)) { // +X is the vehicle's left, where the driver sits
        const side = /left|port/.test(s.id) ? 1 : /right|starboard|copilot/.test(s.id) ? -1 : 0;
        expect(!side || (s.localOffset.x * side > 0 && s.exitOffset.x * side > 0), `${arch}/${s.id} is on the wrong side`);
      }
      expect(getPassengerCapacity('coupe') === 1, 'coupe should have 1 passenger seat');
      expect(getPassengerCapacity('truck') === 2, 'truck should have 2 passenger seats');
      expect(getPassengerCapacity('sedan') === 3, 'sedan should have 3 passenger seats');
      expect(getPassengerCapacity('van') === 3, 'van should have 3 passenger seats');
      expect(getPassengerCapacity('boat') === 3, 'boat should have 3 passenger seats');
      expect(getPassengerCapacity('plane') === 3, 'plane should have 3 passenger seats');
    },
  },
  {
    name: 'passenger seats (#238): boarding, duplicate guard, overflow, disembark and ejectAll work',
    run: () => {
      const roster = createPassengerRoster();
      const b1 = boardPassenger(roster, 'v_coupe', 'coupe', 'p1');
      expect(b1.ok && b1.seatIndex === 0, 'first passenger should take seat 0');

      const dup = boardPassenger(roster, 'v_coupe', 'coupe', 'p1');
      expect(!dup.ok && dup.reason === 'already_seated', 'duplicate boarding must be rejected');

      const full = boardPassenger(roster, 'v_coupe', 'coupe', 'p2');
      expect(!full.ok && full.reason === 'full', 'overflow passenger must be rejected when coupe is full');

      const found = findPassengerSeat(roster, 'p1');
      expect(found !== null && found.vehicleId === 'v_coupe' && found.seatIndex === 0, 'findPassengerSeat must locate p1');

      const left = disembarkPassenger(roster, 'v_coupe', 'p1');
      expect(left.ok && left.seatIndex === 0, 'disembark should free seat 0');
      expect(findPassengerSeat(roster, 'p1') === null, 'disembarked passenger should no longer be seated');

      const b2 = boardPassenger(roster, 'v_coupe', 'coupe', 'p2');
      expect(b2.ok && b2.seatIndex === 0, 'freed seat 0 should accept next passenger');

      // Boat fills 3 seats and ejectAll clears all riders
      boardPassenger(roster, 'v_boat', 'boat', 'a1');
      boardPassenger(roster, 'v_boat', 'boat', 'a2');
      boardPassenger(roster, 'v_boat', 'boat', 'a3');
      expect(listPassengers(roster, 'v_boat').length === 3, 'boat should hold 3 passengers');
      const ejected = ejectAllPassengers(roster, 'v_boat');
      expect(ejected.length === 3, 'ejectAll should return all 3 riders');
      expect(listPassengers(roster, 'v_boat').length === 0, 'boat should be empty after ejectAll');
    },
  },
  {
    name: 'passenger seats (#238): seat and exit world positions rotate cleanly with vehicle yaw',
    run: () => {
      const origin = pt(10, 1, 20);
      const localSeat = pt(0.5, 0.2, 1.0);
      const localExit = pt(1.5, 0, 0);

      // yaw = 0 -> fwd = (0, 1), right = (1, 0)
      const s0 = computeSeatWorldPos(origin, 0, localSeat);
      expect(approx(s0.x, 10.5) && approx(s0.y, 1.2) && approx(s0.z, 21.0), `yaw=0 seat mismatch: ${JSON.stringify(s0)}`);

      const e0 = computeExitWorldPos(origin, 0, localExit);
      expect(approx(e0.x, 11.5) && approx(e0.y, 1.0) && approx(e0.z, 20.0), `yaw=0 exit mismatch: ${JSON.stringify(e0)}`);

      // yaw = PI/2 -> fwd = (1, 0), right = (0, -1)
      const s90 = computeSeatWorldPos(origin, Math.PI / 2, localSeat);
      expect(approx(s90.x, 11.0) && approx(s90.y, 1.2) && approx(s90.z, 19.5), `yaw=90 seat mismatch: ${JSON.stringify(s90)}`);

      const e90 = computeExitWorldPos(origin, Math.PI / 2, localExit);
      expect(approx(e90.x, 10.0) && approx(e90.y, 1.0) && approx(e90.z, 18.5), `yaw=90 exit mismatch: ${JSON.stringify(e90)}`);
    },
  },
];
