import * as THREE from 'three';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { PeerStatePacket } from '../net/roomSync';
import { friendCritical } from '../sim/critical';
import { crewMarkers } from './crewMarkers';

/** Friends further off than this have no name; it fades over the last stretch (m) */
export const TAG_RANGE = 70;
const FADE = 15;
/** A critically injured friend's tag shows through things from this close to the camera (m) */
const NEAR = 7;
const FONT = '700 44px system-ui, sans-serif';
const HEIGHT = 72;

/** How strong a friend's name is at this distance, 0 to 1 */
export const tagStrength = (range: number): number => Math.max(0, Math.min(1, (TAG_RANGE - range) / FADE));

/** How far above their feet or wheels it floats. None while they ride along: whoever drives has the name. */
export function tagHeight(peer: Pick<PeerStatePacket, 'inVehicle' | 'riding' | 'archetype'>): number | null {
  if (peer.riding) return null;
  return peer.inVehicle ? (VEHICLE_ARCHETYPES[peer.archetype]?.height ?? 1.6) + 0.35 : 2.05;
}

interface Tag { sprite: THREE.Sprite; look: string; aspect: number }

/**
 * Friends' names above their heads (#579), in the colour they have on the map. Walls hide them, so a name never gives
 * away where somebody is.
 */
export class FriendTags extends THREE.Group {
  private readonly tags = new Map<string, Tag>();

  private paint(label: string, color: string): { map: THREE.CanvasTexture; aspect: number } {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = FONT;
    canvas.width = Math.ceil(ctx.measureText(label).width) + 44;
    canvas.height = HEIGHT;
    ctx.fillStyle = '#121829';
    ctx.fillRect(0, 0, canvas.width, HEIGHT);
    ctx.fillStyle = color;
    ctx.fillRect(5, 5, canvas.width - 10, HEIGHT - 10);
    ctx.fillStyle = '#121829';
    ctx.font = FONT; // setting the size cleared it
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, canvas.width / 2, HEIGHT / 2 + 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, aspect: canvas.width / HEIGHT };
  }

  /** `where` gives the spot a friend is drawn at, which is smoother than their packets */
  update(peers: readonly PeerStatePacket[], where: (peerId: string) => { x: number; y: number; z: number } | undefined, eye: THREE.Vector3): void {
    for (const [id, tag] of this.tags) if (!peers.some((p) => p.peerId === id)) this.drop(id, tag);
    for (const peer of peers) {
      const [marker] = crewMarkers([peer], null);
      const pos = where(peer.peerId), up = tagHeight(peer);
      let tag = this.tags.get(peer.peerId);
      const range = pos ? Math.hypot(pos.x - eye.x, pos.y - eye.y, pos.z - eye.z) : Infinity;
      if (!marker || !pos || up === null || range >= TAG_RANGE) {
        if (tag) tag.sprite.visible = false;
        continue;
      }
      const hurt = friendCritical(peer);
      const label = hurt ? `${marker.label} · ${hurt.cuffs === null ? `HELP ${hurt.left}s` : 'BEING CUFFED'}` : marker.label;
      const color = hurt ? '#ff6b6b' : marker.color;
      const look = `${color} ${label}`;
      if (tag?.look !== look) {
        if (tag) this.drop(peer.peerId, tag);
        const { map, aspect } = this.paint(label, color);
        tag = { sprite: new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false, fog: false })), look, aspect };
        this.tags.set(peer.peerId, tag);
        this.add(tag.sprite);
      }
      const { sprite, aspect } = tag;
      // it writes depth, or the haze behind it washes it out; the same size on screen from a few metres on, so it can still be read across the street
      const size = Math.min(2.4, Math.max(0.24, range * 0.036));
      sprite.visible = true;
      sprite.material.depthTest = !(hurt && range < NEAR); // whoever stands over them to help would hide it
      sprite.material.opacity = tagStrength(range);
      sprite.scale.set(size * aspect, size, 1);
      sprite.position.set(pos.x, pos.y + up + size / 2, pos.z);
    }
  }

  private drop(id: string, { sprite }: Tag): void {
    this.remove(sprite);
    sprite.material.map?.dispose();
    sprite.material.dispose();
    this.tags.delete(id);
  }

  dispose(): void {
    for (const [id, tag] of this.tags) this.drop(id, tag);
  }
}
