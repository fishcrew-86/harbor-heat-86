import { DRIVER_EYE, HELM_SEAT, ROAD_LAYOUT, type DriverEye, type RoadKind } from '../data/roadLayout';
import type { Vec3, VehicleArchetypeId } from '../data/types';
import { getSeatSpecs } from './passengerSeats';

/** Where people sit in each road vehicle and how they fold to fit it (#238). carCrew.ts poses the bodies. */

/** Heights on a standing body: the seat of the trousers, the knee joint's distance below the hip, and sole and hair */
const HIP = 0.79;
const SHIN = 0.44;
const TALL = 1.07;
/** A seat's backrest stands this far behind the middle of its cushion, and a body is this deep */
const BACKREST = 0.3;
const HALF_BODY = 0.11;
const HEADROOM = 0.05;

export interface SeatFit {
  /** How far the body leans back (rad) */
  recline: number;
  /** Low roofs seat people a little smaller, down to about four fifths */
  scale: number;
}

/** Leans someone back until their head clears the roof, and only then makes them smaller */
export function fitSeat(seatY: number, roof: number): SeatFit {
  const room = roof - HEADROOM - seatY;
  const recline = Math.max(0.16, Math.min(0.42, Math.acos(Math.min(1, room / TALL))));
  return { recline, scale: Math.min(1, room / (TALL * Math.cos(recline))) };
}

/** Seat 0.. are the passengers'; 'driver' is at the wheel, across from the front passenger. Null where nobody can be seen. */
export function carSeat(kind: VehicleArchetypeId, seat: number | 'driver'): (Vec3 & { roof: number }) | null {
  const layout = ROAD_LAYOUT[kind as RoadKind];
  const spec = getSeatSpecs(kind)[seat === 'driver' ? 0 : seat];
  if (!layout || !spec || spec.id.startsWith('cargo')) return null; // the van's hold has no windows
  const { x, y, z } = spec.localOffset;
  return { x: seat === 'driver' ? -x : x, y, z, roof: spec.id.startsWith('rear_') && kind !== 'truck' ? layout.cabin.rearRoof ?? layout.cabin.roof : layout.cabin.roof };
}

/** Where a passenger's eyes are: the driver's, moved across to their own seat */
export function riderEye(kind: VehicleArchetypeId, seat: number): DriverEye | undefined {
  const eye = DRIVER_EYE[kind];
  const at = getSeatSpecs(kind)[seat]?.localOffset;
  const wheel = kind === 'boat' ? HELM_SEAT : carSeat(kind, 'driver');
  if (!eye || !at || !wheel || (kind !== 'boat' && !carSeat(kind, seat))) return undefined;
  return [eye[0] + at.x - wheel.x, eye[1] + at.y - wheel.y, eye[2] + at.z - wheel.z, eye[3]];
}

export interface SeatedPose extends SeatFit {
  /** Where the body's feet-level origin goes, in the car body's space; it turns about this point */
  root: Vec3;
  /** Turns of the thigh from the leaning body, and of the shin from the thigh (rad) */
  thigh: number;
  knee: number;
}

const THIGH = -1.5;

/** A driver sits up to the wheel, bent this far forward where the roof lets them */
const DRIVER_LEAN = 0.12;

/** `forward` slides the seat towards the wheel (m) */
export function seatedPose(kind: VehicleArchetypeId, seat: number | 'driver', forward = 0): SeatedPose | null {
  const at = carSeat(kind, seat);
  if (!at) return null;
  const fit = fitSeat(at.y, at.roof);
  const { scale } = fit;
  const upright = seat === 'driver' && TALL * scale * Math.cos(DRIVER_LEAN) <= at.roof - HEADROOM - at.y;
  const recline = upright ? -DRIVER_LEAN : fit.recline;
  const hipZ = at.z + forward - BACKREST + HALF_BODY + 0.5 * scale * Math.sin(Math.max(0, recline));
  // low cars leave no room to hang the shins, so the feet go forward
  const drop = (at.y + 0.07 * scale - ROAD_LAYOUT[kind as RoadKind].cabin.floor) / (SHIN * scale);
  return {
    recline, scale,
    root: { x: at.x, y: at.y - scale * HIP * Math.cos(recline), z: hipZ + scale * HIP * Math.sin(recline) },
    thigh: THIGH + recline,
    knee: -Math.acos(Math.max(0.15, Math.min(1, drop))) - THIGH,
  };
}
