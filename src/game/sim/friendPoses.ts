import type { CityConfig } from '../data/types';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';

/**
 * Where you see each friend (#762), for what touches them in your game. Their latest packet is a network delay old: a
 * fast car is drawn metres further on than it says.
 */
export class FriendPoses {
  private readonly motions = new Map<string, RemotePeerMotion>();

  step(peers: ReadonlyMap<string, PeerStatePacket>, dt: number, city: CityConfig): void {
    for (const id of this.motions.keys()) if (!peers.has(id)) this.motions.delete(id);
    for (const peer of peers.values()) {
      const motion = this.motions.get(peer.peerId);
      if (motion) stepRemotePeerMotion(motion, peer, dt, city);
      else this.motions.set(peer.peerId, createRemotePeerMotion(peer));
    }
  }

  of(peer: PeerStatePacket): { pos: PeerStatePacket['pos']; yaw: number } {
    return this.motions.get(peer.peerId) ?? peer;
  }
}
