import type { PeerStatePacket } from '../net/roomSync';

/** Riding with a passenger cuts fragile cargo / pallet knock damage by 40%. */
export const CARGO_STABILIZE_FACTOR = 0.6;

/** Prefix on a driver's GPS waypoint when it came from a riding passenger's map pin. */
export const SPOTTER_PIN_PREFIX = 'SPOTTER (';

export interface SpotterPin {
  peerId: string;
  name: string;
  x: number;
  z: number;
}

/** Scales continuous knock loss (e.g. organ cooler) when at least one passenger is aboard. */
export function stabilizeCargoLoss(rawLoss: number, passengerCount: number): number {
  if (passengerCount <= 0 || rawLoss <= 0) return rawLoss;
  return rawLoss * CARGO_STABILIZE_FACTOR;
}

/** Scales discrete crash damage on trunk freight pallets when at least one passenger is aboard. */
export function stabilizePalletDamage(rawDamage: number, passengerCount: number): number {
  if (passengerCount <= 0 || rawDamage <= 0) return rawDamage;
  return Math.max(1, Math.round(rawDamage * CARGO_STABILIZE_FACTOR));
}

/** Returns the first riding passenger's active map pin for the driver's GPS, if any. */
export function pickSpotterPin(peers: Iterable<PeerStatePacket>, driverPeerId: string): SpotterPin | null {
  for (const p of peers) {
    if (p.riding?.driverId !== driverPeerId || !p.pin) continue;
    return { peerId: p.peerId, name: p.name, x: p.pin.x, z: p.pin.z };
  }
  return null;
}
