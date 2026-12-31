import type { HelicopterWire, RoadblockWire } from '../../../server/types';
import type { Vec3 } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { normalizeAngle } from './math';
import type { PoliceHelicopter } from './policeHelicopter';
import type { Roadblock } from './policeResponse';

/** As many as the hardest Heat puts down at once: three blockades and two spike strips */
export const MAX_ROADBLOCKS = 5;
/** No street is wider than this from its middle (m) */
export const MAX_ROADBLOCK_HALF = 20;
/** How fast a friend's helicopter closes on where their game has it (1/s), and how far off it may be before it jumps there (m) */
const CATCH_UP = 6;
const JUMP_M = 40;

const round = (n: number) => Math.round(n * 100) / 100;
const vec = (v: Vec3): Vec3 => ({ x: round(v.x), y: round(v.y), z: round(v.z) });
const isVec = (v: Vec3 | undefined | null): v is Vec3 => !!v && [v.x, v.y, v.z].every((n) => Number.isFinite(n) && Math.abs(n) <= 10_000);

/**
 * Every game runs its own police (ADR-013), so each wanted player's game puts down their roadblocks and flies their
 * helicopter. This tells the others where those are (#47): the same barriers stop everybody's cars and the same strips
 * burst everybody's tyres. They come with the player's state, so a late joiner has them at once, and they go when that
 * player's Heat clears or the player leaves, whoever hosts.
 */
export function ladderNews(roadblocks: readonly Roadblock[], heli: PoliceHelicopter): { roadblocks?: RoadblockWire[]; heli?: HelicopterWire } {
  return {
    ...(roadblocks.length ? { roadblocks: roadblocks.slice(0, MAX_ROADBLOCKS).map(({ id, kind, x, z, axis, half }) => ({ id, kind, x: round(x), z: round(z), axis, half: round(half) })) } : {}),
    ...(heli.active ? { heli: { pos: vec(heli.pos), yaw: round(heli.yaw), ...(heli.lightOn ? { light: vec(heli.light) } : {}) } } : {}),
  };
}

/** What the police put down for your friends. A relay doesn't check what it passes on, so anything that can't stand on a street is left out. */
export function friendRoadblocks(peers: Iterable<PeerStatePacket>): Roadblock[] {
  const out: Roadblock[] = [];
  for (const peer of peers) {
    if (!Array.isArray(peer.roadblocks)) continue;
    const ids = new Set<string>();
    for (const r of peer.roadblocks.slice(0, MAX_ROADBLOCKS)) {
      if (typeof r?.id !== 'string' || ids.has(r.id) || (r.kind !== 'blockade' && r.kind !== 'spikes') || (r.axis !== 'x' && r.axis !== 'z')) continue;
      if (![r.x, r.z].every((n) => Number.isFinite(n) && Math.abs(n) <= 10_000) || !Number.isFinite(r.half) || r.half <= 0 || r.half > MAX_ROADBLOCK_HALF) continue;
      ids.add(r.id);
      out.push({ id: `${peer.peerId}:${r.id}`, kind: r.kind, x: r.x, z: r.z, axis: r.axis, half: r.half, untilSec: Infinity });
    }
  }
  return out;
}

/** What is drawn of a police helicopter, yours or a friend's */
export type HelicopterView = Pick<PoliceHelicopter, 'active' | 'pos' | 'yaw' | 'light' | 'lightOn'>;

/** The helicopters after your friends, moving smoothly between one word of them and the next */
export class FriendHelicopters {
  readonly flying = new Map<string, HelicopterView>();

  step(peers: Iterable<PeerStatePacket>, dt: number): void {
    const now = new Set<string>();
    for (const { peerId, heli } of peers) {
      if (!heli || !isVec(heli.pos) || !Number.isFinite(heli.yaw)) continue;
      now.add(peerId);
      const light = isVec(heli.light) ? heli.light : null;
      const h = this.flying.get(peerId);
      if (!h) {
        this.flying.set(peerId, { active: true, pos: { ...heli.pos }, yaw: heli.yaw, light: { ...(light ?? heli.pos) }, lightOn: !!light });
        continue;
      }
      const k = Math.min(1, CATCH_UP * dt);
      follow(h.pos, heli.pos, k);
      h.yaw += normalizeAngle(heli.yaw - h.yaw) * k;
      if (light) follow(h.light, light, h.lightOn ? k : 1);
      h.lightOn = !!light;
    }
    for (const id of this.flying.keys()) if (!now.has(id)) this.flying.delete(id);
  }
}

function follow(at: Vec3, to: Vec3, k: number): void {
  const share = Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) > JUMP_M ? 1 : k;
  at.x += (to.x - at.x) * share;
  at.y += (to.y - at.y) * share;
  at.z += (to.z - at.z) * share;
}
