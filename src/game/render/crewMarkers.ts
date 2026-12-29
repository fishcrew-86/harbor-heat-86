import type { Vec3 } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import type { Waypoint } from './gpsMinimap';

/** One colour per Hideout Bay, the same on everybody's map. None is a colour the map already uses for something else. */
const BAY_COLORS = ['#c08bff', '#ff8fd0', '#7db4ff', '#d6f25e', '#ff7d70', '#7dff8a', '#f3e9ff', '#c9a27a'];

/** A Hideout Bay's colour, counting from 1 */
export const bayColor = (bayIndex: number): string => BAY_COLORS[(Math.max(1, bayIndex) - 1) % BAY_COLORS.length] ?? BAY_COLORS[0];

/** A friend on the map (#398), with the spot they pinned for the crew */
export interface CrewMarker {
  /** What the map calls them */
  label: string;
  color: string;
  pos: Vec3;
  yaw: number;
  pin: Waypoint | null;
}

const onMap = (p: { x: number; z: number } | null | undefined): boolean => Number.isFinite(p?.x) && Number.isFinite(p?.z);

/** Friends to draw. A friend's pin you have pinned yourself is left out: your own marker is already there. */
export function crewMarkers(peers: Iterable<PeerStatePacket>, mine: { x: number; z: number } | null): CrewMarker[] {
  const out: CrewMarker[] = [];
  for (const peer of peers) {
    if (!onMap(peer.pos)) continue;
    // nobody can choose a name yet, so everyone is "Runner-01 (Bay 2)": the bay is the part that tells them apart
    const label = (/^Runner-01 \((Bay \d+)\)$/.exec(peer.name)?.[1] ?? peer.name).slice(0, 16);
    const pin = peer.pin && onMap(peer.pin) && !(mine && Math.hypot(peer.pin.x - mine.x, peer.pin.z - mine.z) < 1)
      ? { label: `${label}'s pin`, x: peer.pin.x, z: peer.pin.z }
      : null;
    out.push({ label, color: bayColor(peer.bayIndex), pos: peer.pos, yaw: peer.yaw, pin });
  }
  return out;
}

/** Keeps a point inside a box round the middle of the map, on the line from the middle to it */
export function clampToEdge(x: number, y: number, width: number, height: number, inset: number): { x: number; y: number; off: boolean } {
  const cx = width / 2, cy = height / 2;
  const dx = x - cx, dy = y - cy;
  const t = Math.min(1, (cx - inset) / Math.max(1e-6, Math.abs(dx)), (cy - inset) / Math.max(1e-6, Math.abs(dy)));
  return { x: cx + dx * t, y: cy + dy * t, off: t < 1 };
}

/** A place the GPS directory offers for a friend: their pin, or where they are now (#398) */
export interface CrewDestination extends Waypoint {
  color: string;
}

/** What the GPS directory's Crew list offers: each friend's pin first, then where each friend stands right now. */
export function crewDestinations(markers: readonly CrewMarker[]): CrewDestination[] {
  return [
    ...markers.flatMap(({ pin, color }) => pin ? [{ ...pin, color }] : []),
    ...markers.map(({ label, pos, color }) => ({ label: `${label} (where they are)`, x: pos.x, z: pos.z, color })),
  ];
}
