import { getHideoutListing, hiddenRoom, hideoutBackYaw, hideoutHasRearDoor, hideoutLocalToWorld } from '../data/hideoutCatalog';
import { placementSize } from '../data/placementSize';
import type { BuildingDef, ItemKind } from '../data/types';

/**
 * Hanging things on a Hideout's walls (ADR-022, #793). A wall item goes on the wall you look at, at eye height, and slides
 * along it as you turn. With snapping on it moves to the nearest free stretch, clear of what the room already has there.
 */
const WALL_ITEMS: readonly ItemKind[] = ['corkboard'];
export const isWallItem = (kind: ItemKind): boolean => WALL_ITEMS.includes(kind);

/** Lower edge above the floor, so it ends just under the pipes, shelves and stripes */
const HANG_Y = 1.1;
/** The wall's lining stands this far out from the wall itself */
const LINING = 0.05;
const SNAP_REACH = 1.35;
const GAP = 0.06;

type Side = 'back' | 'front' | 'east' | 'west';
export interface WallSpot { x: number; y: number; z: number; yaw: number; clear: boolean }

function room(b: BuildingDef) {
  const { doorSide = 'north', wallThickness = 0.6 } = b.interior ?? {};
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const hw = (alongZ ? b.width : b.depth) / 2, hd = (alongZ ? b.depth : b.width) / 2;
  return { hw, hd, ix: hw - wallThickness, iz: hd - wallThickness, turn: hideoutBackYaw(doorSide) };
}

/** Stretches of a wall that `dressHideoutInterior` (render/hideoutInterior.ts) has filled between knee and head height */
function filled(b: BuildingDef, side: Side): [from: number, to: number][] {
  const { hw, hd, ix, iz } = room(b);
  const around = (at: number, half: number): [number, number] => [at - half, at + half];
  const motel = b.id.startsWith('motel_annex'), loft = b.id.startsWith('rooftop_loft');
  const columns: [number, number][] = loft ? [-iz + 0.3, 0, iz - 0.3].map((z) => around(z, 0.15)) : [];
  switch (side) {
    case 'front': return [[-ix, ix]]; // the garage door, its keypad and the mains
    case 'back': {
      if (hideoutHasRearDoor(b)) return [[-ix, ix]];
      const kind = getHideoutListing(b)?.storageKind;
      return [kind === 'hidden_room' ? [-hw, -hw + 5.8] : kind === 'wall_safe' ? around(-hw + 2.5, 1.35) : around(-hw + 3.4, 1.25)];
    }
    case 'east': // hose reel, poster, Item Bench, first aid, coat hooks
      return [...columns, around(-iz + 1.5, 0.36), around(-2.6, 0.78), [-1.45, 3.05], around(3.6, 0.22), around(iz - 1.5, 0.65)];
    case 'west': // tools (or the motel's keys and notices) and a poster
      return [...columns, motel ? [-iz + 1.75, -iz + 5.2] : around(-iz + 1.5, 0.8), around(loft ? 1.6 : 0.5, 0.8), ...(hiddenRoom(b) ? [[hd - 4.8, hd] as [number, number]] : [])];
  }
}

/** Where a wall item goes for somebody standing at `from.pos` and looking along `from.yaw` */
export function wallSpot(b: BuildingDef, kind: ItemKind, from: { pos: { x: number; z: number }; yaw: number }, snap: boolean, taken: (s: Omit<WallSpot, 'clear'>) => boolean): WallSpot {
  const { ix, iz, turn } = room(b);
  const [w, , d] = placementSize(kind);
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const local = (dx: number, dz: number) => [dx * cos - dz * sin, dx * sin + dz * cos];
  const [u, v] = local(from.pos.x - b.x, from.pos.z - b.z);
  const [du, dv] = local(Math.sin(from.yaw), Math.cos(from.yaw));
  const toSide = Math.abs(du) < 1e-6 ? Infinity : (Math.sign(du) * ix - u) / du;
  const toEnd = Math.abs(dv) < 1e-6 ? Infinity : (Math.sign(dv) * iz - v) / dv;
  const side: Side = toSide < toEnd ? (du > 0 ? 'east' : 'west') : dv > 0 ? 'back' : 'front';
  const across = side === 'back' || side === 'front';
  const facing = { back: Math.PI, front: 0, east: -Math.PI / 2, west: Math.PI / 2 }[side];
  const end = (across ? ix : iz) - LINING - w / 2;
  const aimed = Math.max(-end, Math.min(end, across ? u + du * toEnd : v + dv * toSide));
  const out = (across ? iz : ix) - LINING - d / 2;
  const at = (a: number) => ({
    ...hideoutLocalToWorld(b, across ? a : side === 'east' ? out : -out, HANG_Y, across ? (side === 'back' ? out : -out) : a), yaw: turn + facing,
  });
  const busy = filled(b, side);
  const free = (a: number) => Math.abs(a) <= end + 1e-6 && !busy.some(([p, q]) => a + w / 2 + GAP > p && a - w / 2 - GAP < q) && !taken(at(a));
  if (free(aimed)) return { ...at(aimed), clear: true };
  if (snap) {
    for (let step = 0.05; step <= SNAP_REACH; step += 0.05) {
      for (const a of [aimed - step, aimed + step]) if (free(a)) return { ...at(a), clear: true };
    }
  }
  return { ...at(aimed), clear: false };
}

interface Standing { kind: ItemKind; y: number }
/** A wall item can hang over something low, like a bed. Two things on the floor never share a spot. */
export function passesOver(a: Standing, b: Standing): boolean {
  if (!isWallItem(a.kind) && !isWallItem(b.kind)) return false;
  return a.y >= b.y + placementSize(b.kind)[1] || b.y >= a.y + placementSize(a.kind)[1];
}
