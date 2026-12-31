import type { Vec3, VehicleArchetypeId } from '../data/types';

export interface PassengerSeatSpec {
  id: string;
  label: string;
  /** The middle of the seat's top, relative to the vehicle's origin: +X = the vehicle's left, +Y = up, +Z = forward. */
  localOffset: Vec3;
  /** Local kerb/dock exit offset when disembarking. */
  exitOffset: Vec3;
}

const seat = (
  id: string,
  label: string,
  sx: number,
  sy: number,
  sz: number,
  ex: number,
  ey: number,
  ez: number,
): PassengerSeatSpec => ({
  id,
  label,
  localOffset: { x: sx, y: sy, z: sz },
  exitOffset: { x: ex, y: ey, z: ez },
});

/**
 * Passenger seat layout and exit offsets for every vehicle/vessel/aircraft (#238).
 * rideAlong.ts seats players in them; a road vehicle's match its model (seatY and seatZ in art/baku/cars.js). The driver sits front left in a car and at the helm, on the right, in a boat.
 */
export const VEHICLE_PASSENGER_SEATS: Record<VehicleArchetypeId, readonly PassengerSeatSpec[]> = {
  coupe: [
    seat('front_right', 'Shotgun', -0.37, 0.4, -0.28, -1.55, 0, 0.15),
  ],
  sedan: [
    seat('front_right', 'Shotgun', -0.37, 0.52, -0.22, -1.6, 0, 0.25),
    seat('rear_left', 'Rear Left', 0.37, 0.52, -0.8, 1.6, 0, -0.75),
    seat('rear_right', 'Rear Right', -0.37, 0.52, -0.8, -1.6, 0, -0.75),
  ],
  police: [
    seat('front_right', 'Partner', -0.37, 0.54, -0.22, -1.6, 0, 0.25),
    seat('rear_left', 'Rear Left', 0.37, 0.54, -0.82, 1.6, 0, -0.75),
    seat('rear_right', 'Rear Right', -0.37, 0.54, -0.82, -1.6, 0, -0.75),
  ],
  van: [
    seat('front_right', 'Shotgun', -0.47, 0.86, 0.84, -1.75, 0, 0.85),
    seat('cargo_left', 'Crew Left', 0.62, 0.5, -0.8, 1.75, 0, -0.8),
    seat('cargo_right', 'Crew Right', -0.62, 0.5, -0.8, -1.75, 0, -0.8),
  ],
  truck: [
    seat('front_right', 'Co-Driver', -0.5, 1.04, 1.72, -1.85, 0, 1.45),
    seat('rear_jump', 'Middle Seat', 0, 1.04, 1.72, -1.85, 0, 0.65),
  ],
  garbage_truck: [
    seat('front_right', 'Co-Driver', -0.5, 1.04, 1.72, -1.85, 0, 1.45),
  ],
  tow_truck: [
    seat('front_right', 'Shotgun', -0.42, 0.88, 0.32, -1.75, 0, 0.3),
  ],
  pickup: [
    seat('front_right', 'Shotgun', -0.42, 0.76, -0.02, -1.7, 0, -0.1),
  ],
  muscle: [
    seat('front_right', 'Shotgun', -0.37, 0.46, -0.3, -1.6, 0, -0.4),
  ],
  offroad: [
    seat('front_right', 'Shotgun', -0.42, 0.8, -0.2, -1.65, 0, -0.3),
    seat('rear_left', 'Rear Left', 0.35, 0.8, -1.02, 1.65, 0, -1.0),
    seat('rear_right', 'Rear Right', -0.35, 0.8, -1.02, -1.65, 0, -1.0),
  ],
  exotic: [
    seat('front_right', 'Shotgun', -0.37, 0.31, -0.16, -1.65, 0, -0.3),
  ],
  boat: [
    // the bucket seat beside the helm and the two ends of the stern bench (art/baku/boat.js)
    seat('port_front', 'Shotgun', 0.4, 0.75, -1.28, 1.8, 0.2, -1.28),
    seat('stern_port', 'Stern Left', 0.52, 0.62, -2.24, 1.8, 0.2, -2.24),
    seat('stern_starboard', 'Stern Right', -0.52, 0.62, -2.24, -1.8, 0.2, -2.24),
  ],
  plane: [
    seat('copilot', 'Co-Pilot', -0.42, 0.52, 0.45, -1.65, 0, 0.45),
    seat('aft_left', 'Aft Left', 0.38, 0.5, -0.95, 1.65, 0, -0.95),
    seat('aft_right', 'Aft Right', -0.38, 0.5, -0.95, -1.65, 0, -0.95),
  ],
};

/** Maps vehicleId -> ordered array of agentIds (or null for empty seats). */
export type PassengerRoster = Map<string, (string | null)[]>;

export function createPassengerRoster(): PassengerRoster {
  return new Map();
}

export function getSeatSpecs(archetype: VehicleArchetypeId): readonly PassengerSeatSpec[] {
  return VEHICLE_PASSENGER_SEATS[archetype];
}

export function getPassengerCapacity(archetype: VehicleArchetypeId): number {
  return VEHICLE_PASSENGER_SEATS[archetype].length;
}

export function findPassengerSeat(
  roster: PassengerRoster,
  agentId: string,
): { vehicleId: string; seatIndex: number } | null {
  for (const [vehicleId, seats] of roster) {
    const idx = seats.indexOf(agentId);
    if (idx >= 0) return { vehicleId, seatIndex: idx };
  }
  return null;
}

export function boardPassenger(
  roster: PassengerRoster,
  vehicleId: string,
  archetype: VehicleArchetypeId,
  agentId: string,
):
  | { ok: true; seatIndex: number; seat: PassengerSeatSpec }
  | { ok: false; reason: 'already_seated' | 'full' } {
  if (findPassengerSeat(roster, agentId) !== null) {
    return { ok: false, reason: 'already_seated' };
  }
  const specs = VEHICLE_PASSENGER_SEATS[archetype];
  let seats = roster.get(vehicleId);
  if (!seats) {
    seats = new Array<string | null>(specs.length).fill(null);
    roster.set(vehicleId, seats);
  }
  const openIdx = seats.indexOf(null);
  if (openIdx < 0) return { ok: false, reason: 'full' };
  seats[openIdx] = agentId;
  return { ok: true, seatIndex: openIdx, seat: specs[openIdx] };
}

export function disembarkPassenger(
  roster: PassengerRoster,
  vehicleId: string,
  agentId: string,
): { ok: true; seatIndex: number } | { ok: false; reason: 'not_seated' } {
  const seats = roster.get(vehicleId);
  if (!seats) return { ok: false, reason: 'not_seated' };
  const idx = seats.indexOf(agentId);
  if (idx < 0) return { ok: false, reason: 'not_seated' };
  seats[idx] = null;
  return { ok: true, seatIndex: idx };
}

export function listPassengers(roster: PassengerRoster, vehicleId: string): string[] {
  const seats = roster.get(vehicleId);
  if (!seats) return [];
  return seats.filter((id): id is string => id !== null);
}

export function ejectAllPassengers(roster: PassengerRoster, vehicleId: string): string[] {
  const seats = roster.get(vehicleId);
  if (!seats) return [];
  const riders = seats.filter((id): id is string => id !== null);
  seats.fill(null);
  return riders;
}

function rotateLocalOffset(origin: Vec3, yaw: number, offset: Vec3): Vec3 {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  return {
    x: origin.x + rightX * offset.x + fwdX * offset.z,
    y: origin.y + offset.y,
    z: origin.z + rightZ * offset.x + fwdZ * offset.z,
  };
}

/** World position of a seated passenger given the vehicle's position and yaw. */
export function computeSeatWorldPos(vehiclePos: Vec3, vehicleYaw: number, localOffset: Vec3): Vec3 {
  return rotateLocalOffset(vehiclePos, vehicleYaw, localOffset);
}

/** World position where a disembarking passenger steps out onto the kerb or dock. */
export function computeExitWorldPos(vehiclePos: Vec3, vehicleYaw: number, exitOffset: Vec3): Vec3 {
  return rotateLocalOffset(vehiclePos, vehicleYaw, exitOffset);
}
