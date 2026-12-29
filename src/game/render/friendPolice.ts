import * as THREE from 'three';
import type { CruiserWire } from '../../../server/types';
import type { CityConfig } from '../data/types';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { standIn } from '../sim/rideAlong';
import { cruisersAfter } from '../sim/sharedPolice';
import { createVehicleRig, syncVehicleRig, type VehicleRig } from './entityMeshes';

/** As vehiclePhysics.ts rolls every wheel */
const WHEEL_RADIUS = 0.38;

interface Cruiser {
  rig: VehicleRig;
  motion: RemotePeerMotion;
  /** The cruiser as last heard of, in the shape a friend's own vehicle has */
  packet: PeerStatePacket;
  heard: CruiserWire;
  wheelSpin: number;
}

const packetOf = (peer: PeerStatePacket, c: CruiserWire): PeerStatePacket => ({
  ...peer, peerId: c.id, archetype: 'police', inVehicle: true, riding: undefined,
  pos: c.pos, yaw: c.yaw, pitch: c.pitch, roll: c.roll, speed: c.speed,
});

/** The police chasing your friends (#25), drawn where their games have them. */
export class FriendPolice {
  private readonly cruisers = new Map<string, Cruiser>();

  constructor(private readonly scene: THREE.Scene) {}

  public update(peers: readonly PeerStatePacket[], dt: number, time: number, city?: CityConfig): void {
    const now = new Set<string>();
    for (const peer of peers) {
      for (const c of cruisersAfter(peer)) {
        const key = `${peer.peerId} ${c.id}`;
        now.add(key);
        let car = this.cruisers.get(key);
        if (!car) {
          const packet = packetOf(peer, c);
          const rig = createVehicleRig({ archetype: 'police', color: 0x16181d, accentColor: 0x1d4ed8, hasRamBumper: true });
          this.scene.add(rig.root);
          car = { rig, packet, heard: c, motion: createRemotePeerMotion(packet), wheelSpin: 0 };
          this.cruisers.set(key, car);
        } else if (car.heard !== c) {
          car.heard = c;
          car.packet = packetOf(peer, c);
        }
      }
    }
    for (const [key, car] of this.cruisers) {
      if (!now.has(key)) {
        this.scene.remove(car.rig.root);
        this.cruisers.delete(key);
        continue;
      }
      stepRemotePeerMotion(car.motion, car.packet, dt, city);
      car.wheelSpin += (car.packet.speed / WHEEL_RADIUS) * dt;
      syncVehicleRig(car.rig, { ...standIn(car.packet, car.motion), wheelSpin: car.wheelSpin, hasRamBumper: true, sirenActive: car.heard.siren }, time);
    }
  }
}
