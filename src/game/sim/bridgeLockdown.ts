import { HEAT } from '../data/heatRules';
import type { CareerEconomyState, CityConfig } from '../data/types';
import { updateBridgeRoadblocks } from '../modes/economy';

type RoomPeers = { readonly peers: ReadonlyMap<string, { heat: number }> };

/** The bridges are shared, so the most wanted player online decides whether they lock. */
export function roomHeat(ownHeat: number, room: RoomPeers): number {
  let heat = ownHeat;
  for (const peer of room.peers.values()) heat = Math.max(heat, peer.heat || 0);
  return heat;
}

/** Keeps the locked bridges in step with the whole room's Heat, whoever is host and whoever leaves. */
export class BridgeLockdown {
  private lastHeat = 0;
  /** Whose Heat that was: a save just loaded can hold bridges that a friend's Heat had locked */
  private career: CareerEconomyState | null = null;
  private hostLocked = false;
  /** Roadblocks rammed down since the bridges locked */
  private readonly smashed = new Set<string>();

  /** Call every tick, and right after your own Heat changes. Only acts when the room's Heat has changed, or on a save just loaded. */
  sync(career: CareerEconomyState, city: CityConfig, clock: { timeSec: number; day: number }, room: RoomPeers): void {
    const heat = roomHeat(career.heat, room);
    if (heat === this.lastHeat && career === this.career) return;
    this.career = career;
    this.lastHeat = heat;
    this.smashed.clear();
    if (heat < HEAT.lockdown) this.hostLocked = false;
    updateBridgeRoadblocks(career, city, heat, clock);
  }

  /** Someone rammed through a roadblock: it stays down, also while the host's older lists still arrive */
  smash(career: CareerEconomyState, bridgeId: string): void {
    this.smashed.add(bridgeId);
    career.blockedBridgeIds = career.blockedBridgeIds.filter((id) => id !== bridgeId);
  }

  /**
   * The host picks which bridges lock. For a moment after someone's Heat changes the host hasn't heard yet,
   * so a list that contradicts the room's Heat is ignored until it catches up.
   */
  acceptHostList(career: CareerEconomyState, room: RoomPeers, blockedBridgeIds: string[]): void {
    const wanted = roomHeat(career.heat, room) >= HEAT.lockdown;
    const locked = blockedBridgeIds.length > 0;
    if (locked && !wanted) return;
    // An empty list while someone is wanted is real only once this host has locked them (every barricade was smashed)
    if (!locked && wanted && !this.hostLocked) return;
    this.hostLocked = locked || (wanted && this.hostLocked);
    career.blockedBridgeIds = blockedBridgeIds.filter((id) => !this.smashed.has(id));
  }
}
