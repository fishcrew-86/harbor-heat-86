import type { RoadDef, TrafficDirection } from '../data/types';
import type { Crosswalk } from '../data/streetLayout';

type Point = { x: number; z: number };
export interface Lane {
  junction: string;
  roadId: string;
  heading: TrafficDirection;
  index: number; // inside to outside
  adjacent?: number; // parallel lane on this segment, subject to a safe gap
  start: Point;
  end: Point;
  stops: { crossing: number; distance: number }[];
  // Quadratic Bezier from end through control to lanes[next].start.
  exits: { next: number; control: Point }[];
}

/** At-grade rectangular streets only. End the lanes at the edges of the
 * intersecting pavement, including where a short connector just touches it. */
export function bakeLanes(roads: RoadDef[], crossings: Crosswalk[]): Lane[] {
  const active = roads.filter(r => r.traffic && r.traffic.access !== 'none');
  const lanes: Lane[] = [];
  const ends: { from: string; to: string; count: number; dx: number; dz: number }[] = [];
  for (const road of active) {
    const ns = road.orientation === 'ns';
    const width = ns ? road.width : road.depth;
    const count = width >= 12 ? 2 : 1;
    const directions: TrafficDirection[] = ns ? ['north', 'south'] : ['west', 'east'];
    const access = road.traffic!.access ?? 'both';
    if (road.shape || width < 7 || (access !== 'both' && !directions.some(d => d === access)))
      throw new Error('Invalid traffic street: ' + road.id);
    // A connector and the opposite avenue share one junction. Use the wider mouth.
    const junctions = active.filter(r => r.orientation !== road.orientation &&
      Math.abs(r.x - road.x) * 2 <= r.width + road.width &&
      Math.abs(r.z - road.z) * 2 <= r.depth + road.depth).map(r => {
        const x = ns ? road.x : r.x, z = ns ? r.z : road.z;
        return { key: x + ',' + z, axis: ns ? z : x, half: (ns ? r.depth : r.width) / 2 };
      }).sort((a, b) => a.axis - b.axis || b.half - a.half)
      .filter((j, i, all) => !i || j.key !== all[i - 1].key);
    if (junctions.length < 2) throw new Error('Disconnected street: ' + road.id);
    for (let i = 1; i < junctions.length; i++) {
      const lo = junctions[i - 1], hi = junctions[i];
      if (lo.axis + lo.half >= hi.axis - hi.half) throw new Error('Overlapping junctions: ' + road.id);
      for (const sign of [-1, 1]) {
        const heading = directions[sign === 1 ? 1 : 0];
        if (access !== 'both' && access !== heading) continue;
        const [from, to] = sign === 1 ? [lo, hi] : [hi, lo];
        const dx = ns ? 0 : sign, dz = ns ? sign : 0;
        for (let index = 0; index < count; index++) {
          const offset = 3.5 * (index + 0.5);
          const at = (s: number) => ns ? { x: road.x - dz * offset, z: s } : { x: s, z: road.z + dx * offset };
          const a = from.axis + sign * from.half, b = to.axis - sign * to.half;
          const stops: Lane['stops'] = [];
          crossings.forEach(({ roadId, strip }, j) => {
            if (roadId !== road.id) return;
            const min = ns ? strip.z0 : strip.x0, max = ns ? strip.z1 : strip.x1;
            const entry = sign === 1 ? min : max;
            if ((entry - a) * sign >= 0 && (b - entry) * sign >= 0)
              stops.push({ crossing: j + 1, distance: Math.max(0, (entry - a) * sign - 3.5) });
          });
          stops.sort((u, v) => u.distance - v.distance);
          const adjacent = count === 1 ? undefined : lanes.length + (index ? -1 : 1);
          lanes.push({ junction: to.key, roadId: road.id, heading, index, adjacent, start: at(a), end: at(b), stops, exits: [] });
          ends.push({ from: from.key, to: to.key, count, dx, dz });
        }
      }
    }
  }
  const bans = active.flatMap(r => (r.traffic!.forbiddenTurns ?? []).map(rule => ({ ...rule, source: r.id })));
  const unused = new Set(bans);
  lanes.forEach((lane, i) => {
    const a = ends[i];
    const options = ends.flatMap((b, next) => {
      if (a.to !== b.from || a.dx * b.dx + a.dz * b.dz < 0) return [];
      const dest = lanes[next];
      const ban = bans.find(r => r.source === lane.roadId && r.from === lane.heading &&
        r.roadId === dest.roadId && r.to === dest.heading);
      if (ban) { unused.delete(ban); return []; }
      return [{ next, turn: a.dx * b.dz - a.dz * b.dx }];
    });
    const forced = new Set(options.map(o => o.turn)).size === 1;
    for (const { next, turn } of options) {
      const last = ends[next].count - 1;
      // When the street bends, both lanes follow the bend in their original order.
      if (!forced && turn && lane.index !== (turn > 0 ? a.count - 1 : 0)) continue;
      if (lanes[next].index !== (forced || !turn ? Math.min(lane.index, last) : turn > 0 ? last : 0)) continue;
      const p = lane.end, q = lanes[next].start;
      const control = !turn ? { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }
        : a.dx ? { x: q.x, z: p.z } : { x: p.x, z: q.z };
      lane.exits.push({ next, control });
    }
    if (!lane.exits.length) throw new Error('No traffic exit: ' + lane.roadId + ' at ' + a.to);
  });
  if (unused.size) throw new Error('Invalid forbidden turn: ' + JSON.stringify([...unused]));
  return lanes;
}
