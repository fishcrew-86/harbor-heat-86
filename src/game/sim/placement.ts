import type { AgentState, BuildingDef, CareerEconomyState, ItemKind } from '../data/types';
import { hideoutBackYaw, hideoutLocalToWorld, getHideoutListing } from '../data/hideoutCatalog';
import { placementSize } from '../data/placementSize';
import { footprintsOverlap } from './math';

/** Match the local frame and fittings of dressHideoutInterior. Raised slots sit on the bench. */
export function fitsHideout(b: BuildingDef, kind: ItemKind, x: number, y: number, z: number, yaw: number) {
  const [w, , d] = placementSize(kind);
  const wall = b.interior?.wallThickness ?? .6;
  const cos = Math.abs(Math.cos(yaw)), sin = Math.abs(Math.sin(yaw));
  if (Math.abs(x - b.x) + (cos * w + sin * d) / 2 > b.width / 2 - wall ||
      Math.abs(z - b.z) + (sin * w + cos * d) / 2 > b.depth / 2 - wall) return false;
  const side = b.interior!.doorSide;
  const along = side === 'north' || side === 'south';
  const hw = (along ? b.width : b.depth) / 2, hd = (along ? b.depth : b.width) / 2;
  const overlaps = (u: number, v: number, width: number, depth: number) =>
    footprintsOverlap({ x, z, w, d, yaw }, { ...hideoutLocalToWorld(b, u, 0, v), w: width, d: depth, yaw: hideoutBackYaw(side) }, .03);
  if (y < b.baseY + .95 && overlaps(hw - wall - .78, .8, 1.32, 4.35)) return false;
  switch (getHideoutListing(b)?.storageKind) {
    case 'hidden_room':
      return !overlaps(-hw + 5.6, hd - 2.3, .28, 4.6) && !overlaps(-hw + 2.8, hd - 4.7, 5.6, .45) &&
        !overlaps(-hw + .95, hd - 2.4, .75, 3.2) && !overlaps(-hw + 2.8, hd - 1.2, 2.16, .98);
    case 'wall_safe': return !overlaps(-hw + 2.5, hd - 1.05, 2.2, .95);
    default: return !overlaps(-hw + 3.4, hd - 1.25, 1.4, 1.08);
  }
}

/** Floor machines you can't walk through */
const SOLID: ItemKind[] = ['printer_medium', 'printer_huge', 'rat_pen'];

/** Resolve in printer-local axes so diagonal machines leave their corners walkable. */
export function blockPrinters(a: AgentState, items: CareerEconomyState['placedHideoutItems']) {
  for (const p of items) {
    if (p.hideoutId !== a.insideBuildingId || !SOLID.includes(p.kind) ||
        Math.abs(a.pos.y - p.y) > 1.5) continue;
    const [w, , d] = placementSize(p.kind);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const dx = a.pos.x - p.x, dz = a.pos.z - p.z;
    const u = dx * cos - dz * sin, v = dx * sin + dz * cos;
    const px = w / 2 + .38 - Math.abs(u), pz = d / 2 + .38 - Math.abs(v);
    if (px <= 0 || pz <= 0) continue;
    const du = px < pz ? Math.sign(u || 1) * px : 0;
    const dv = px < pz ? 0 : Math.sign(v || 1) * pz;
    a.pos.x += du * cos + dv * sin;
    a.pos.z += dv * cos - du * sin;
  }
}
