import type { AgentState, ItemEntity } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { dropActiveItem, getActiveItem } from './itemSystem';
import { distXZ } from './math';
import type { SharedLoot } from './sharedLoot';

/** As far as the drivers in town reach for what you hand them */
const REACH = 6.2;

/** The friend [T] is for: the nearest one, whoever else is around */
export function friendInReach(local: AgentState, peers: Iterable<PeerStatePacket>, sameRoom: (peer: PeerStatePacket) => boolean): PeerStatePacket | null {
  let best: PeerStatePacket | null = null;
  let reach = REACH;
  for (const p of peers) {
    const far = distXZ(local.pos, p.pos);
    if (far >= reach || Math.abs(local.pos.y - p.pos.y) >= 2.5 || !sameRoom(p)) continue;
    best = p;
    reach = far;
  }
  return best;
}

const onFoot = (local: AgentState, friend: PeerStatePacket): boolean => !local.vehicleId && !friend.inVehicle && !friend.riding;

export function handOverPrompt(local: AgentState, friend: PeerStatePacket, items: ItemEntity[], loot: SharedLoot): string | null {
  const held = getActiveItem(local, items);
  return held && onFoot(local, friend) && !loot.keeps(held) ? `[T] Give ${held.label} to ${friend.name}` : null;
}

/** [T] beside a friend sets what you hold down between you, where the crew server lets them pick it up (#25). Returns what to say, and what to tell the crew. */
export function handOver(local: AgentState, friend: PeerStatePacket, items: ItemEntity[], loot: SharedLoot): { text: string; given: boolean; news?: string } {
  const held = getActiveItem(local, items);
  if (!held) return { text: 'Nothing held to hand off.', given: false };
  if (!onFoot(local, friend)) return { text: `You and ${friend.name} both have to be on foot for that.`, given: false };
  const kept = loot.keeps(held);
  if (kept) return { text: kept, given: false };
  dropActiveItem(local, items, 0);
  const dx = friend.pos.x - local.pos.x, dz = friend.pos.z - local.pos.z;
  const part = Math.min(0.5, 1.1 / Math.max(0.01, Math.hypot(dx, dz)));
  held.pos = { x: local.pos.x + dx * part, y: local.pos.y + 0.6, z: local.pos.z + dz * part };
  held.vel = { x: 0, y: 0, z: 0 };
  loot.claim(held);
  return { text: `Put the ${held.label} down for ${friend.name}. They can take it with [E]`, given: true, news: `${local.name} put the ${held.label} down for ${friend.name}.` };
}
