import type { AgentState, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createRemotePeerMotion } from '../net/remotePeerState';
import type { ParkedCar, PeerStatePacket } from '../net/roomSync';
import { distXZ } from './math';
import { standIn } from './rideAlong';

/** Every player's town has its own copy of each parked car: a friend's this close to one of yours is drawn once (m) */
const SAME_SPOT = 2;
const PROMPT_REACH = 3.8;

/**
 * The vehicles friends got out of (#25). Each player's game says where their own one stands, so it is also right for who
 * joins later and gone when they leave. The others see it and walk around it, but it stays its owner's: nobody else can
 * drive it, load it or hurt it.
 */
export class FriendCars {
  /** Stand-ins, never simulated and never part of the town's own vehicles */
  cars: VehicleState[] = [];
  private mine: string | null = null;

  /** This player's own vehicle for the others: the last one they drove, or after a reload the nearest they own */
  news(local: AgentState, vehicles: readonly VehicleState[]): ParkedCar | undefined {
    if (local.vehicleId) {
      if (vehicles.some((v) => v.id === local.vehicleId)) this.mine = local.vehicleId;
      return undefined;
    }
    this.mine ??= vehicles.filter((v) => v.ownerId === local.id).sort((a, b) => distXZ(local.pos, a.pos) - distXZ(local.pos, b.pos))[0]?.id ?? null;
    const car = vehicles.find((v) => v.id === this.mine);
    if (!car || car.driverId || car.impounded) return undefined;
    const { archetype, pos, yaw, pitch, roll, color, accentColor, hasRamBumper } = car;
    return { archetype, pos: { ...pos }, yaw, pitch, roll, color, accent: accentColor, ram: hasRamBumper };
  }

  step(peers: Iterable<PeerStatePacket>, own: readonly VehicleState[]): void {
    this.cars = [];
    for (const peer of peers) {
      const { parked } = peer;
      if (!parked || peer.inVehicle || !Object.hasOwn(VEHICLE_ARCHETYPES, parked.archetype)) continue;
      if (own.some((v) => !v.driverId && distXZ(v.pos, parked.pos) < SAME_SPOT && Math.abs(v.pos.y - parked.pos.y) < SAME_SPOT)) continue;
      const { archetype, pos, yaw, pitch, roll, color, accent, ram } = parked;
      const there = { ...peer, archetype, pos, yaw, pitch, roll, speed: 0, inVehicle: true };
      this.cars.push({
        ...standIn(there, createRemotePeerMotion(there)),
        id: `parked_${peer.peerId}_${archetype}_${color}_${accent}_${ram}`, driverId: null, locked: true,
        label: archetype, color, accentColor: accent, hasRamBumper: ram,
      });
    }
  }

  prompt(local: AgentState, peers: ReadonlyMap<string, PeerStatePacket>): string | null {
    if (local.vehicleId) return null;
    const car = this.cars.find((v) => distXZ(local.pos, v.pos) < PROMPT_REACH && Math.abs(local.pos.y - v.pos.y) < 2.2);
    const name = car && peers.get(car.ownerId!)?.name;
    return name ? `${name}'s ${car.label} · only ${name} can drive it` : null;
  }
}
