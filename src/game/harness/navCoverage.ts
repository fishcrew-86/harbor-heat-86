import type { CityConfig, DistrictDef } from '../data/types';
import { centre, type Bake } from '../sim/pedestrianNav';

/** Count every mainland cell, including isolated fragments. Only map-designated
 * offshore districts without a land connection are outside the denominator. */
export function navCoverage(city: CityConfig, data: Bake) {
  const islands = city.districts.filter((d) => d.isolatedIsland);
  // Hideout subdistricts wholly inside an island share its land access.
  const areas = city.districts.filter((d) => !islands.some((island) =>
    d.minX >= island.minX && d.maxX <= island.maxX &&
    d.minZ >= island.minZ && d.maxZ <= island.maxZ));
  const sizes = new Map<number, number>();
  const districts = new Map<number, Set<string>>();
  const ends: number[] = [];
  let total = 0;
  for (const [id, n, region, , links] of data.runs) {
    const covered = districts.get(region) ?? new Set<string>();
    districts.set(region, covered);
    for (let i = 0; i < n; i++) {
      const { x, z } = centre(data.width, id + i);
      const contains = (d: DistrictDef) => x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ;
      if (islands.some(contains)) continue;
      for (const d of areas) if (contains(d)) covered.add(d.id);
      sizes.set(region, (sizes.get(region) ?? 0) + 1);
      total++;
      if (!(links & (links - 1))) ends.push(id + i);
    }
  }
  const main = [...sizes].sort((a, b) => b[1] - a[1])[0];
  if (!main) throw new Error('No mainland pedestrian routes');
  const missing = areas.filter((d) => !districts.get(main[0])!.has(d.id)).map((d) => d.id);
  return { main, total, fraction: main[1] / total, missing, islands, ends };
}
