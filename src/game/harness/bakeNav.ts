import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { propColliderBox } from '../data/propLibrary';
import { SIDEWALK_TOP, SIDEWALK_W, rectOf, streetLayout, type Rect } from '../data/streetLayout';
import { sampleHeightfield } from '../data/terrain';
import type { CityConfig } from '../data/types';
import { isOverCanalWater } from '../sim/math';
import { cell, offsets, step, type Bake } from '../sim/pedestrianNav';

export const navFile = new URL('../../../public/pedestrians.json', import.meta.url);
export function navHash(city: CityConfig) {
  // Ignore sub-micrometre differences in procedural terrain between JS engines.
  const hash = createHash('sha256').update(JSON.stringify(city, (_, v) =>
    typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  for (const file of ['bakeNav', '../sim/pedestrianNav', '../data/streetLayout', '../data/propLibrary',
    '../data/terrain', '../data/streetLamps', '../sim/math']) {
    hash.update(readFileSync(new URL(file + '.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  }
  return hash.digest('hex');
}

export function bakeNav(city: CityConfig): Bake {
  const width = 2 * (Math.ceil(city.worldHalfX / step) + 2);
  const { sidewalkRuns, crosswalks, props, keep } = streetLayout(city);
  const grid = new Map<number, { crossing: number; cm: number; links: number; region: number }>();
  function raster(box: Rect, visit: (id: number, x: number, z: number) => void) {
    for (let j = Math.ceil(box.z0 / step - 0.5); j < box.z1 / step - 0.5; j++) {
      for (let i = Math.ceil(box.x0 / step - 0.5); i < box.x1 / step - 0.5; i++) {
        const x = (i + 0.5) * step, z = (j + 0.5) * step;
        if (keep.inWorld(x, z)) visit(cell(width, x, z), x, z);
      }
    }
  }
  function paint(box: Rect, crossing = 0) {
    raster(box, (id, x, z) => {
      const road = keep.inRoad(x, z);
      if (!crossing && (road || keep.inRoad(x, z, step / 2 - 1e-6))) return;
      const land = city.terrain && sampleHeightfield(city.terrain, x, z);
      if (city.terrain ? !land || land.y < city.waterY : isOverCanalWater(city, x, z)) return;
      const cm = Math.round(((land?.y ?? 0) + (road ? 0 : SIDEWALK_TOP)) * 100);
      // Include the dry approaches so steering can stop before the road boundary.
      grid.set(id, { crossing, cm, links: 0, region: 0 });
    });
  }
  for (const { road, side, a, b } of sidewalkRuns) {
    const ns = road.orientation === 'ns';
    const off = side * ((ns ? road.width : road.depth) + SIDEWALK_W) / 2;
    const mid = (a + b) / 2;
    paint(rectOf(road.x + (ns ? off : mid), road.z + (ns ? mid : off),
      ns ? SIDEWALK_W : b - a, ns ? b - a : SIDEWALK_W));
  }
  crosswalks.forEach(({ from, to, strip }, i) => {
    // Include both approaches across the gap left by the sidewalk sampler.
    paint({ x0: Math.min(strip.x0, from.x), x1: Math.max(strip.x1, to.x),
      z0: Math.min(strip.z0, from.z), z1: Math.max(strip.z1, to.z) }, i + 1);
  });
  const clear = (box: Rect) => raster({ x0: box.x0 - 0.35, x1: box.x1 + 0.35,
    z0: box.z0 - 0.35, z1: box.z1 + 0.35 }, (id) => grid.delete(id));
  for (const box of [...keep.buildingRects, ...keep.blockers]) clear(box);
  for (const prop of props) {
    const b = propColliderBox(prop);
    if (b) clear({ x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ });
  }

  const directions = offsets(width);
  for (const [id, tile] of grid) {
    const adjacent = (delta: number) => Math.abs((grid.get(id + delta)?.cm ?? Infinity) - tile.cm) <= 30;
    directions.forEach((delta, i) => {
      if (!adjacent(delta)) return;
      // Both orthogonal neighbours must be open before taking a diagonal.
      const dx = i % 2 ? -1 : 1;
      if (i >= 4 && (!adjacent(dx) || !adjacent(delta - dx))) return;
      if (i >= 4 && [dx, delta - dx].some((d) =>
        Math.abs(grid.get(id + d)!.cm - grid.get(id + delta)!.cm) > 30)) return;
      tile.links |= 1 << i;
    });
  }
  const ids = [...grid.keys()].sort((a, b) => a - b);
  let region = 0;
  for (const start of ids) {
    if (grid.get(start)!.region) continue;
    grid.get(start)!.region = ++region;
    const queue = [start];
    for (const id of queue) {
      const links = grid.get(id)!.links;
      directions.forEach((delta, i) => {
        if (!(links & (1 << i))) return;
        const next = grid.get(id + delta)!;
        if (!next.region) { next.region = region; queue.push(id + delta); }
      });
    }
  }
  const runs: Bake['runs'] = [];
  for (const id of ids) {
    const { region, crossing, links, cm } = grid.get(id)!;
    const last = runs.at(-1);
    if (last && last[0] + last[1] === id && last[2] === region && last[3] === crossing &&
        last[4] === links && last[5] === cm) last[1]++;
    else runs.push([id, 1, region, crossing, links, cm]);
  }
  return { width, hash: navHash(city), runs };
}
