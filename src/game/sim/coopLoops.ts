import type { PeerStatePacket } from '../net/roomSync';

/**
 * Co-op freight, smuggling, and shared pier fishing helpers (#733).
 * Pure, deterministic, zero Three.js, zero Math.random().
 */

export const COOP_CREW_BONUS = 1.15;
export const CREW_CUT_SHARE = 0.35;
export const FISHING_BUDDY_RADIUS = 18;
export const FISHING_BUDDY_WAIT_SCALE = 0.72;

export function passengersAboard(peers: ReadonlyMap<string, PeerStatePacket>, driverPeerId: string): PeerStatePacket[] {
  const out: PeerStatePacket[] = [];
  for (const p of peers.values()) {
    if (p.riding?.driverId === driverPeerId) out.push(p);
  }
  return out;
}

/**
 * Positive-sum crew assist split:
 * - Solo (`crewCount <= 0`): driver receives 100% of `basePay`.
 * - With riding friends: total pool scales up by `COOP_CREW_BONUS` (+15%), each rider earns an equal assist cut,
 *   and the driver always keeps at least `basePay`.
 */
export function coopDeliverySplit(basePay: number, crewCount: number): { driverPay: number; crewEachPay: number } {
  const safe = Math.max(0, Math.round(basePay));
  if (crewCount <= 0) return { driverPay: safe, crewEachPay: 0 };
  const crewEachPay = Math.max(10, Math.round((safe * CREW_CUT_SHARE) / crewCount / 10) * 10);
  const driverPay = Math.max(safe, Math.round(safe * COOP_CREW_BONUS) - crewEachPay * crewCount);
  return { driverPay, crewEachPay };
}

export function nearbyFishingBuddies(peers: ReadonlyMap<string, PeerStatePacket>, spot: { x: number; z: number }): number {
  let count = 0;
  for (const p of peers.values()) {
    if (!p.inVehicle && Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z) <= FISHING_BUDDY_RADIUS) {
      count++;
    }
  }
  return count;
}

export function biteWaitScale(buddyCount: number): number {
  return buddyCount > 0 ? FISHING_BUDDY_WAIT_SCALE : 1;
}
