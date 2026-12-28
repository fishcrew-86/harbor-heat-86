import type { CruiserWire } from '../../../server/types';
import type { AgentState, VehicleState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { distXZ } from './math';

/** The nearest few are plenty to see that a friend is in trouble */
export const MAX_CRUISERS = 4;
/** They stay in sight this long after giving up, so they don't vanish the moment the Heat is gone (s) */
const LINGER_SEC = 6;

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Every game has its own police (until the server runs them, ADR-013). This tells friends about the cruisers that are
 * after you, to draw and nothing more: they can't arrest or hit anyone but you.
 */
export class SharedPolice {
  private readonly chasedAt = new Map<string, number>();

  /** `leftBy`: whether an officer of this car is out of it on foot, after you (#461) */
  news(local: AgentState, agents: readonly AgentState[], vehicles: readonly VehicleState[], now: number, leftBy: (carId: string) => boolean = () => false): { police?: CruiserWire[] } {
    const near: { car: VehicleState; away: number }[] = [];
    for (const car of vehicles) {
      if (car.archetype !== 'police' || car.disabled) continue;
      const cop = car.driverId ? agents.find((a) => a.id === car.driverId) : undefined;
      if (car.driverId ? !cop?.isPolice || !cop.alive : !leftBy(car.id)) continue;
      if (car.sirenActive) this.chasedAt.set(car.id, now);
      if (now - (this.chasedAt.get(car.id) ?? -Infinity) <= LINGER_SEC) near.push({ car, away: distXZ(car.pos, local.pos) });
    }
    for (const [id, at] of this.chasedAt) if (now - at > LINGER_SEC || now < at) this.chasedAt.delete(id);
    if (!near.length) return {};
    near.sort((a, b) => a.away - b.away);
    return {
      police: near.slice(0, MAX_CRUISERS).map(({ car }) => ({
        id: car.id, pos: { x: round(car.pos.x), y: round(car.pos.y), z: round(car.pos.z) },
        yaw: round(car.yaw), pitch: round(car.pitch), roll: round(car.roll), speed: round(car.speed), siren: car.sirenActive,
      })),
    };
  }
}

/** The cruisers after a friend. A relay doesn't check what it passes on, so anything we can't draw is left out. */
export function cruisersAfter(peer: PeerStatePacket): CruiserWire[] {
  if (!Array.isArray(peer.police)) return [];
  const ids = new Set<string>();
  return peer.police.slice(0, MAX_CRUISERS).filter((c) => {
    const ok = typeof c?.id === 'string' && !ids.has(c.id) && c.pos && [c.pos.x, c.pos.y, c.pos.z, c.yaw, c.pitch, c.roll, c.speed].every(Number.isFinite);
    if (ok) ids.add(c.id);
    return ok;
  });
}
