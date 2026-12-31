import type { CityConfig } from '../data/types';
import type { SolidBox } from './math';

/**
 * What stands near a point, so that nothing has to go through the whole city to find it. The answers are the same as from
 * the full lists: everything comes in its original order, and callers go through the full list where these don't reach.
 */

const CELL = 16; // m
/** How far outside its cell a list still holds everything (m) */
const MARGIN = 12;
const cellOf = (x: number) => Math.floor(x / CELL);
const keyOf = (cx: number, cz: number) => cx * 100003 + cz;

type Box = Pick<SolidBox, 'minX' | 'maxX' | 'minZ' | 'maxZ'>;

/** Boxes that stay where they are, by where they stand. Each cell's list is made the first time something is there. */
export class BoxIndex {
  private readonly cells = new Map<number, Int32Array>();
  private readonly count: number;

  constructor(private readonly boxes: readonly Box[]) {
    this.count = boxes.length;
  }

  /** Which boxes could touch anything within `reach` of the point, in order; null where the index can't say */
  near(x: number, z: number, reach: number): Int32Array | null {
    if (!(reach <= MARGIN) || !Number.isFinite(x + z) || this.boxes.length !== this.count) return null;
    const cx = cellOf(x), cz = cellOf(z), key = keyOf(cx, cz);
    let list = this.cells.get(key);
    if (!list) {
      const x0 = cx * CELL - MARGIN, x1 = (cx + 1) * CELL + MARGIN, z0 = cz * CELL - MARGIN, z1 = (cz + 1) * CELL + MARGIN;
      const found: number[] = [];
      this.boxes.forEach((b, i) => { if (b.maxX >= x0 && b.minX <= x1 && b.maxZ >= z0 && b.minZ <= z1) found.push(i); });
      list = Int32Array.from(found);
      this.cells.set(key, list);
    }
    return list;
  }

  /** Whether the list for (x, z) still holds everything within `reach` of (nowX, nowZ) */
  static covers(x: number, z: number, nowX: number, nowZ: number, reach: number): boolean {
    const x0 = cellOf(x) * CELL, z0 = cellOf(z) * CELL, room = MARGIN - reach;
    return nowX >= x0 - room && nowX <= x0 + CELL + room && nowZ >= z0 - room && nowZ <= z0 + CELL + room;
  }
}

/** Collider lists that begin with boxes that never move */
const fixedStart = new WeakMap<readonly SolidBox[], { index: BoxIndex; count: number }>();

/** Marks a list whose boxes never move, so that lists joined onto it are quick to search */
export function fixSolids(boxes: SolidBox[]): SolidBox[] {
  fixedStart.set(boxes, { index: new BoxIndex(boxes), count: boxes.length });
  return boxes;
}

/** `[...first, ...rest]`, still quick to search if `first` is */
export function joinSolids(first: readonly SolidBox[], ...rest: readonly (readonly SolidBox[])[]): SolidBox[] {
  const joined = first.concat(...rest), start = fixedStart.get(first);
  if (start) fixedStart.set(joined, start);
  return joined;
}

/** The boxes near the point among the ones that never move, and how many of those the list begins with. The rest follow. */
export function fixedNear(boxes: readonly SolidBox[], x: number, z: number, reach: number): { near: Int32Array; count: number } | null {
  const start = fixedStart.get(boxes), near = start?.index.near(x, z, reach);
  return near ? { near, count: start!.count } : null;
}

type Structures = Pick<CityConfig, 'buildings' | 'decks' | 'bridges' | 'ramps'>;
const structures = new WeakMap<CityConfig, { of: Structures; sizes: number; cells: Map<number, Structures> }>();
const sizesOf = (c: Structures) => c.buildings.length + c.decks.length + c.bridges.length + c.ramps.length;

/** The roofs, decks, bridges and ramps that could be under the point */
export function structuresNear(city: CityConfig, x: number, z: number): Structures {
  if (!Number.isFinite(x + z)) return city;
  let known = structures.get(city);
  if (!known || known.of.buildings !== city.buildings || known.of.decks !== city.decks || known.of.bridges !== city.bridges
    || known.of.ramps !== city.ramps || known.sizes !== sizesOf(city)) {
    known = { of: { buildings: city.buildings, decks: city.decks, bridges: city.bridges, ramps: city.ramps }, sizes: sizesOf(city), cells: new Map() };
    structures.set(city, known);
  }
  const cx = cellOf(x), cz = cellOf(z), key = keyOf(cx, cz);
  let near = known.cells.get(key);
  if (!near) {
    const mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL;
    const within = (o: { x: number; z: number }, w: number, d: number) =>
      Math.abs(o.x - mx) <= (w + CELL) / 2 + 1 && Math.abs(o.z - mz) <= (d + CELL) / 2 + 1;
    near = {
      buildings: city.buildings.filter((b) => b.roofDriveable && within(b, b.width, b.depth)),
      decks: city.decks.filter((d) => within(d, d.width, d.depth)),
      bridges: city.bridges.filter((b) => within(b, b.lengthX, b.widthZ)),
      ramps: city.ramps.filter((r) => within(r, r.length + r.width, r.length + r.width)),
    };
    known.cells.set(key, near);
  }
  return near;
}
