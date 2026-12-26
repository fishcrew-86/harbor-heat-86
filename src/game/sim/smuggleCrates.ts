import type { CareerEconomyState, CityConfig, ItemEntity, Vec3 } from '../data/types';
import { querySupportSurface, resolveHorizontalCollisions, type SolidBox } from './math';
import { sampleHeightfield } from '../data/terrain';

const isCrate = (it: { kind: string }) => it.kind === 'smuggle_crate';

/** Nobody can stand here to pick something up: it is inside a solid building or in the water */
function walledIn(city: CityConfig, colliders: SolidBox[], pos: Vec3): boolean {
  return querySupportSurface(city, pos.x, pos.z, pos.y).isWater ||
    resolveHorizontalCollisions({ ...pos }, 0.4, 1.7, colliders).hit;
}

/** The run's crates that can still be flown out, wherever they are kept (#482). The office replaces the rest. */
export function liveSmuggleCrates(
  career: CareerEconomyState, items: ItemEntity[], localId: string, city: CityConfig, colliders: SolidBox[],
): number {
  const loose = items.filter((it) => isCrate(it) && !it.consumed && (it.holderId
    ? it.holderId === localId
    : !!it.inVehicleTrunkId || !it.grounded || !walledIn(city, colliders, it.pos)));
  return loose.length +
    career.hiddenItems.filter(isCrate).length +
    Object.values(career.storedRoadCars).flat().filter(isCrate).length +
    (career.moving ?? []).flatMap((parcel) => parcel.hidden).filter(isCrate).length;
}

/** A cancelled run's crates go back to the office, wherever you kept them */
export function returnSmuggleCrates(career: CareerEconomyState, items: ItemEntity[], remove: (it: ItemEntity) => void): void {
  for (const it of items) if (isCrate(it) && !it.consumed) remove(it);
  const keep = (it: { kind: string }) => !isCrate(it);
  career.hiddenItems = career.hiddenItems.filter(keep);
  career.placedHideoutItems = career.placedHideoutItems.filter(keep);
  for (const id of Object.keys(career.storedRoadCars)) career.storedRoadCars[id] = career.storedRoadCars[id].filter(keep);
  for (const parcel of career.moving ?? []) parcel.hidden = parcel.hidden.filter(keep);
}

/** Lying on a roof or another high deck. Many, like the island sheds' flat roofs, have no way up. */
const ROOF_M = 3;
const onRoof = (city: CityConfig, x: number, y: number, z: number): boolean =>
  y - Math.max(city.waterY, city.terrain ? sampleHeightfield(city.terrain, x, z)?.y ?? 0 : 0) > ROOF_M;

/** A crate dropped onto a building slides off to the closest open ground beside it. True if it moved. */
export function slideOffRoof(crate: ItemEntity, city: CityConfig, colliders: SolidBox[]): boolean {
  if (!walledIn(city, colliders, crate.pos) && !onRoof(city, crate.pos.x, crate.pos.y, crate.pos.z)) return false;
  for (let r = 1; r <= 60; r++) {
    const n = Math.ceil(r * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = crate.pos.x + Math.sin(a) * r;
      const z = crate.pos.z + Math.cos(a) * r;
      const y = querySupportSurface(city, x, z, crate.pos.y).y;
      if (onRoof(city, x, y, z) || walledIn(city, colliders, { x, y, z })) continue;
      crate.pos = { x, y: y + 0.14, z };
      crate.vel = { x: 0, y: 0, z: 0 };
      return true;
    }
  }
  return false;
}
