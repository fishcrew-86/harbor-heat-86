import { HARBOR_CITY } from '../data/harborCity';
import { gpsCurbPoint, gpsRoute, trimRoute } from '../render/gpsMinimap';

const expect = (ok: boolean, why: string) => { if (!ok) throw new Error(why); };
type P = { x: number; z: number };
const at = (x: number, z: number): P => ({ x, z });
const length = (line: P[]) => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - line[i].x, p.z - line[i].z), 0);
/** Straight back on yourself somewhere along the line. */
const doublesBack = (line: P[]) => line.some((p, i) => {
  const a = line[i - 1], b = line[i + 1];
  if (!a || !b) return false;
  const ax = p.x - a.x, az = p.z - a.z, bx = b.x - p.x, bz = b.z - p.z, len = Math.hypot(ax, az) * Math.hypot(bx, bz);
  return len > 1 && (ax * bx + az * bz) / len < -0.99;
});

export const gpsRouteScenarios = [
  {
    name: 'GPS route: the line stops where you turn off and never doubles back past a corner',
    run: () => {
      const city = HARBOR_CITY;
      let fixed = 0;
      for (const from of city.freightNodes) for (const to of city.freightNodes) {
        const route = gpsRoute(city, { x: from.x, y: 0, z: from.z }, to, []);
        if (!route.length || from === to) continue;
        const curb = gpsCurbPoint(city, to);
        const start = gpsCurbPoint(city, from); // on the road
        const old = [start, ...route, curb], now = [start, ...trimRoute(route, start, curb), curb];
        expect(length(now) <= length(old) + 0.01, `${from.id} to ${to.id} got longer`);
        expect(!doublesBack(now), `${from.id} to ${to.id} still doubles back`);
        if (doublesBack(old)) fixed++;
      }
      expect(fixed > 0, 'the trimming should have something to do on this map');
    },
  },
  {
    name: 'GPS route: corners you really have to turn at are kept',
    run: () => {
      const corners = [at(0, 0), at(100, 0), at(100, 100)];
      expect(trimRoute(corners, at(-30, 0), at(160, 100)).length === 3, 'start and stop are outside the corners: keep them all');
      expect(trimRoute(corners, at(40, 3), at(100, 60)).length === 1, 'part-way along both roads: only the turn is left');
      expect(trimRoute(corners, null, at(100, 60)).length === 2, 'on a roof: the first point stays');
    },
  },
];
