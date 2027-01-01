import { HALL, HALLS, HARBOR_TUNNELS, WIDE, type ExitKey } from '../data/tunnelNetwork';
import { tunnelSigns } from '../data/tunnelSigns';
import { showsTunnels } from '../render/gpsTunnels';
import { gpsPlaces, gpsRoute } from '../render/gpsMinimap';
import { findPlacement } from '../data/sites';
import type { Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { steerToward } from '../sim/botAI';
import { canSee } from '../sim/perception';
import { isBelowGround, tunnelCeiling } from '../sim/belowGround';
import { SavedSession } from '../sim/savedSession';
import { querySupportSurface } from '../sim/math';
import { findConnectedRoadPath } from '../sim/pathfinding';
import { GameSimulation } from '../sim/simulation';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** Harbor City's own tunnels (#643): every way in and out, for every vehicle, the police and a boat. Run by scenarios.ts. */

const DT = 1 / 60;

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const show = (p: Vec3) => `(${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)})`;

function town(empty = true): AgentHarness {
  const h = new AgentHarness({ sim: new GameSimulation(`tunnels-${Math.random()}`) });
  if (empty) {
    h.sim.agents = [h.sim.getLocalAgent()];
    h.sim.vehicles = h.sim.vehicles.filter((v) => v.driverId === h.sim.getLocalAgent().id);
  }
  return h;
}

const spot = (h: AgentHarness, placement: string) => {
  const { node } = findPlacement(h.sim.city.sites, h.sim.city.placements[placement])!;
  return { x: node.x, y: node.baseY, z: node.z, yaw: node.yaw };
};
const outside = (h: AgentHarness, key: ExitKey) => spot(h, `tunnel_exit_${key}`);

function drive(h: AgentHarness, archetype: VehicleArchetypeId, at: Vec3, yaw: number): VehicleState {
  const me = h.sim.getLocalAgent();
  for (const v of h.sim.vehicles) if (v.driverId === me.id) v.driverId = null;
  h.sim.vehicles = h.sim.vehicles.filter((v) => v.driverId);
  const id = h.cheatGiveVehicle(archetype);
  const car = h.sim.vehicles.find((v) => v.id === id)!;
  car.driverId = me.id;
  me.vehicleId = car.id;
  h.cheatTeleport(at.x, at.z, at.y, yaw);
  return car;
}

function walk(h: AgentHarness, at: Vec3, yaw: number) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.sim.vehicles = h.sim.vehicles.filter((v) => v.driverId);
  h.cheatTeleport(at.x, at.z, at.y, yaw);
  return h.sim.getLocalAgent();
}

const roadTo = (h: AgentHarness, from: Vec3, to: Vec3, onFoot = false) => {
  const path = findConnectedRoadPath(h.sim.city, from, to, [], { onFoot });
  expect(path, `no way from ${show(from)} to ${show(to)}`);
  return path.map((n) => ({ x: n.x, y: n.baseY ?? 0, z: n.z }));
};

/** Drives like a person would: at `speed`, slower into the corners. Returns the seconds it took. */
function follow(h: AgentHarness, car: VehicleState, way: readonly Vec3[], speed: number, each?: () => void): number {
  let t = 0;
  way.forEach((to, i) => {
    const last = i === way.length - 1;
    for (let still = 0; Math.hypot(to.x - car.pos.x, to.z - car.pos.z) > (last ? 3.5 : 8); t += DT) {
      const far = Math.hypot(to.x - car.pos.x, to.z - car.pos.z);
      const top = Math.min(speed, 6 + far * 0.35);
      const cmd = steerToward(car, to, top);
      h.hold({ throttle: car.speed > top + 1 ? -0.6 : cmd.throttle, steer: cmd.steer }, DT);
      each?.();
      still = Math.abs(car.speed) < 0.5 ? still + DT : 0;
      expect(still < 4 && t < 240, `${car.label} got stuck at ${show(car.pos)} on the way to ${show(to)}`);
    }
  });
  return t;
}

const VEHICLE_EXITS: ExitKey[] = ['exchange', 'port', 'drain'];

export const tunnelNetworkScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'tunnels: nobody walks through the Cracker\'s crates or round behind his bench (#948)',
    run: (h) => {
      h.cheatStation('cracker');
      const me = h.sim.getLocalAgent(), counter = { ...me.pos };
      for (const side of [-2, -1.2, 0, 1.2, 2]) {
        Object.assign(me, { pos: { x: counter.x + side, y: counter.y, z: counter.z }, yaw: 0, vel: { x: 0, y: 0, z: 0 } });
        h.hold({ throttle: 1 }, 1.5);
        expect(me.pos.z < counter.z + 1.2, `${side} m along, you walked behind the bench (z ${me.pos.z.toFixed(2)} from ${counter.z.toFixed(2)})`);
      }
    },
  },
  {
    name: 'tunnels: a car takes every bend at a good pace, and nothing on the outside line stops it',
    run: () => {
      const h = town(), nodes = new Map(h.sim.city.roadGraph.map((n) => [n.id.replace(`${HARBOR_TUNNELS.id}_`, ''), n]));
      for (const [from, bend, to] of [['se', 'port_turn', 'port_foot'], ['port_foot', 'port_turn', 'se'], ['sw', 'drain_turn', 'drain_corner'], ['drain_corner', 'drain_turn', 'sw']]) {
        const [a, b, c] = [from, bend, to].map((id) => nodes.get(id)!), dir = (p: typeof a, q: typeof a) => { const d = Math.hypot(q.x - p.x, q.z - p.z); return { x: (q.x - p.x) / d, z: (q.z - p.z) / d }; };
        const [into, out] = [dir(a, b), dir(b, c)];
        // a wide way in, the inside of the bend, and a wide way out
        const line = [...[40, 30, 20, 13].map((d) => ({ x: b.x - into.x * d - out.x * 2.2, z: b.z - into.z * d - out.z * 2.2 })), { x: b.x - into.x * 2.2 + out.x * 2.2, z: b.z - into.z * 2.2 + out.z * 2.2 },
          ...[12, 24, 36].map((d) => ({ x: b.x + out.x * d + into.x * 1.6, z: b.z + out.z * d + into.z * 1.6 }))];
        const car = drive(h, 'sedan', { ...line[0], y: -7 }, Math.atan2(into.x, into.z));
        let slowest = Infinity, i = 1;
        for (let t = 0; t < 25 && i < line.length; t += DT) {
          const next = line[i];
          if (Math.hypot(next.x - car.pos.x, next.z - car.pos.z) < 3.4) { i++; continue; }
          const cmd = steerToward(car, next, i < 4 ? 14 : 11);
          h.hold({ throttle: car.speed > 11.5 ? -0.5 : cmd.throttle, steer: cmd.steer }, DT);
          if (i > 3) slowest = Math.min(slowest, car.speed);
        }
        expect(i === line.length && slowest > 6 && car.health === car.maxHealth, `${bend} from ${from}: slowest ${(slowest * 3.6).toFixed(0)} km/h, at ${show(car.pos)}, health ${car.health}/${car.maxHealth}`);
      }
    },
  },
  {
    name: 'tunnels: the map changes level once on the way down a ramp and once on the way up',
    run: () => {
      const { city } = town().sim;
      for (const r of HARBOR_TUNNELS.ramps) {
        let shows = false;
        const levels = [...Array(61).keys()].map((i) => (i <= 30 ? i / 30 : 2 - i / 30)).map((k) => {
          const t = (0.5 - k) * r.length, y = r.topY + (r.baseY - r.topY) * k;
          return { y, on: (shows = showsTunnels(city, { x: r.x + r.dirX * t * 0.99, y, z: r.z + r.dirZ * t * 0.99 }, shows)) };
        });
        const changes = levels.filter((l, i) => i && l.on !== levels[i - 1].on);
        expect(changes.length === (r.baseY < -5 ? 2 : 0), `${r.id} changes level ${changes.length} times`);
        for (const { y } of changes) expect(y < -2.5 && y > -4.5, `${r.id} changes level at ${y.toFixed(1)} m`);
      }
    },
  },
  {
    name: 'tunnels: every sprayed arrow points the way that gets there, and a car is only sent to the stairs at their own junction',
    run: () => {
      const { city } = town().sim, { roadGraph } = city;
      // only the way underground counts, never over the street
      const ours = new Set(roadGraph.filter((n) => n.id.startsWith(HARBOR_TUNNELS.id)).map((n) => n.id));
      const under = { ...city, roadGraph: roadGraph.filter((n) => ours.has(n.id)).map((n) => ({ ...n, neighbors: n.neighbors.filter((to) => ours.has(to)) })) };
      const signs = tunnelSigns(roadGraph, HARBOR_TUNNELS, HALLS, HALL, WIDE);
      const below = roadGraph.filter((n) => n.zone === 'tunnel');
      for (const kind of ['junction', 'corner', 'turn']) expect(signs.filter((s) => s.kind === kind).length >= 5, `there are hardly any ${kind} marks`);
      for (const s of signs) {
        const over = signs.find((o) => o !== s && o.nx === s.nx && o.nz === s.nz && Math.hypot(o.x - s.x, o.z - s.z) < 5);
        expect(!over, `two marks run into each other at (${s.x.toFixed(0)}, ${s.z.toFixed(0)})`);
        expect(HARBOR_TUNNELS.walls.some((w) => Math.abs(s.x - s.nx * 0.3 - w.x) < w.width / 2 && Math.abs(s.z - s.nz * 0.3 - w.z) < w.depth / 2), `the ${s.kind} mark at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) is not on a wall`);
        expect(!HARBOR_TUNNELS.walls.some((w) => Math.abs(s.x + s.nx * 0.1 - w.x) < w.width / 2 && Math.abs(s.z + s.nz * 0.1 - w.z) < w.depth / 2), `the ${s.kind} mark at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) is behind a wall`);
        for (const u of [-0.49, 0.49]) expect(HARBOR_TUNNELS.walls.some((w) => Math.abs(s.x + s.nz * s.w * u - s.nx * 0.1 - w.x) < w.width / 2 && Math.abs(s.z - s.nx * s.w * u - s.nz * 0.1 - w.z) < w.depth / 2), `the ${s.kind} mark at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) hangs off the end of its wall`);
        expect(s.w > 2.5, `the ${s.kind} mark at (${s.x.toFixed(0)}, ${s.z.toFixed(0)}) is squeezed to ${s.w.toFixed(1)} m`);
        for (const { arrow, exits } of s.lines) for (const { id, metres } of exits) {
          const what = `the ${s.kind} mark at (${s.x.toFixed(0)}, ${s.z.toFixed(0)})`;
          const exit = HARBOR_TUNNELS.exits.find((e) => e.id === id)!, top = roadGraph.find((n) => n.id === exit.roadNodeId)!;
          // you read it facing the wall
          const wall = { x: -s.nx, z: -s.nz }, k = arrow === 'right' ? 1 : -1, go = { x: -wall.z * k, z: wall.x * k };
          const first = below.map((n) => ({ n, on: (n.x - s.x) * go.x + (n.z - s.z) * go.z, off: (n.x - s.x) * s.nx + (n.z - s.z) * s.nz }))
            .filter(({ on, off }) => on > 3 && off > 1 && off < HALL / 2 + 1).sort((a, b) => a.on - b.on)[0];
          expect(first, `${what} points ${arrow} at a wall for ${id}`);
          const length = (from: typeof top) => {
            const path = findConnectedRoadPath(under, { x: from.x, y: from.baseY ?? 0, z: from.z }, { x: top.x, y: top.baseY ?? 0, z: top.z }, [], { onFoot: true });
            expect(path, `no way to ${id}`);
            return path.reduce((sum, n, i) => (i ? sum + Math.hypot(n.x - path[i - 1].x, n.z - path[i - 1].z) : 0), 0);
          };
          let real = first.on + length(first.n);
          if (s.kind === 'junction' && first.on < 18) {
            // it is sprayed before the junction: take the arm it means, straight on or the stairs right beside it
            const way = top.footOnly && first.on < 8 ? wall : go;
            const arm = under.roadGraph.find((n) => n.neighbors.includes(first.n.id) && (n.x - first.n.x) * way.x + (n.z - first.n.z) * way.z > 1);
            expect(arm, `${what} says ${arrow} for ${id}, and nothing goes that way`);
            real = Math.hypot(arm.x - first.n.x, arm.z - first.n.z) + length(arm);
          }
          expect(Math.abs(real - metres) < 12, `${what} thinks ${metres.toFixed(0)} m ${arrow} to ${id}, and it is ${real.toFixed(0)}`);
          // along a side wall an arrow reads one way driving up and the other driving down
          expect(s.kind !== 'junction' || s.lines.length > 1 || top.footOnly, `${what} is on a side wall`);
        }
      }
    },
  },
  {
    name: 'tunnels: the GPS never sends a car or a truck down the stairs, does send you down them on foot, and shows every way in',
    run: () => {
      const { city } = town().sim, bay = findPlacement(city.sites, city.placements.tunnel_bay)!.node, stairs = findPlacement(city.sites, city.placements.tunnel_exit_alley)!.node;
      const from = { x: stairs.x, y: 0, z: stairs.z }, usesStairs = (onFoot: boolean) => gpsRoute(city, from, bay, [], onFoot).some((n) => n.footOnly);
      expect(!usesStairs(false), 'the GPS takes a car down the stairs');
      expect(usesStairs(true), 'the GPS does not know the stairs on foot');
      const out = gpsRoute(city, { x: bay.x, y: bay.baseY, z: bay.z }, stairs, [], false);
      expect(out.some((n) => n.zone === 'tunnel') && !out.some((n) => n.footOnly), 'the GPS does not take a car out of the bay by a ramp');
      expect(gpsPlaces(city).filter((p) => p.kind === 'tunnel').length === HARBOR_TUNNELS.exits.length, 'the map does not show every way in');
    },
  },
  {
    name: 'tunnels: a car and the box truck drive in through the site portal and out at every other vehicle exit, and back',
    run: () => {
      for (const archetype of ['sedan', 'truck'] as const) for (const key of VEHICLE_EXITS) for (const back of [false, true]) {
        const h = town();
        const from = outside(h, back ? key : 'works'), to = outside(h, back ? 'works' : key);
        const way = roadTo(h, from, to);
        const car = drive(h, archetype, from, back ? outside(h, key).yaw + Math.PI : from.yaw + Math.PI);
        let deepest = 0, under = 0;
        follow(h, car, way, archetype === 'truck' ? 16 : 20, () => {
          deepest = Math.min(deepest, car.pos.y);
          if (tunnelCeiling(h.sim.city.tunnels!, car.pos.x, car.pos.z, car.pos.y) !== null) under += DT;
        });
        const what = `${archetype} ${back ? 'from' : 'to'} the ${key} exit`;
        expect(deepest < -6.5 && deepest > -7.6 && under > 4, `${what}: should go through the tunnel (lowest ${deepest.toFixed(1)}, ${under.toFixed(1)} s covered)`);
        expect(Math.abs(car.pos.y) < 0.4, `${what}: should end on the street, is at ${show(car.pos)}`);
        expect(car.health > car.maxHealth * 0.9, `${what}: health ${car.health} of ${car.maxHealth}`);
        h.dispose();
      }
    },
  },
  {
    name: 'tunnels: two box trucks pass each other on every line, and a truck gets round the loop both ways',
    run: () => {
      const h = town(), node = (key: string) => {
        const n = h.sim.city.roadGraph.find(({ id }) => id === `harbor_tunnels_${key}`)!;
        return { x: n.x, y: n.baseY ?? 0, z: n.z };
      };
      for (const loop of [['nw', 'ne', 'se', 'sw', 'nw'], ['nw', 'sw', 'se', 'ne', 'nw']]) {
        const car = drive(h, 'truck', node(loop[0]), Math.atan2(node(loop[1]).x - node(loop[0]).x, node(loop[1]).z - node(loop[0]).z));
        follow(h, car, loop.slice(1).map(node), 15, () => expect(isBelowGround(h.sim.city, car.pos), `left the tunnel at ${show(car.pos)}`));
      }
      const truck = VEHICLE_ARCHETYPES.truck;
      for (const f of [...HARBOR_TUNNELS.floors, ...HARBOR_TUNNELS.ramps]) {
        const across = 'length' in f ? f.width : Math.min(f.width, f.depth), long = 'length' in f ? f.length : Math.max(f.width, f.depth);
        const forPeople = across < 4;
        expect(forPeople || across >= truck.width * 2 + 1 || long < 15, `${f.id}: two trucks need more than ${across} m`);
      }
    },
  },
  {
    name: 'tunnels: in at the portal on foot and up the alley stairs, and no car gets down them',
    run: () => {
      const h = town();
      const from = spot(h, 'tunnel_portal'), to = outside(h, 'alley');
      const me = walk(h, from, from.yaw);
      let t = 0;
      for (const p of roadTo(h, from, to, true)) {
        for (; Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 0.9; t += DT) {
          me.yaw = Math.atan2(p.x - me.pos.x, p.z - me.pos.z);
          h.hold({ throttle: 1, sprint: true }, DT);
          expect(t < 120, `stuck at ${show(me.pos)} on the way to ${show(p)}`);
        }
      }
      expect(Math.abs(me.pos.y) < 0.05, `should stand in the alley, is at ${show(me.pos)}`);
      const { city } = h.sim;
      expect(!findConnectedRoadPath(city, { ...from }, { ...to })?.some((n) => n.footOnly), 'a car is never sent up the stairs');
      // a car trying from the alley
      const car = drive(h, 'coupe', { ...to, z: to.z + 8 }, Math.PI);
      h.hold({ throttle: 1 }, 5);
      expect(car.pos.y > -1, `the post should keep a car out, is at ${show(car.pos)}`);
    },
  },
  {
    name: 'tunnels: step off a boat onto the quay, walk in through the canal wall, and out of the site portal',
    run: () => {
      const h = town(), { city } = h.sim;
      const quay = spot(h, 'tunnel_quay');
      const boat = drive(h, 'boat', { x: quay.x - 30, y: city.waterY, z: 82 }, Math.PI / 2); // synthetic fixture
      const me = h.sim.getLocalAgent();
      for (let i = 0; i < 60 * 20 && boat.pos.x < quay.x - 3; i++) h.hold({ throttle: boat.speed > 6 ? 0 : 0.6, steer: 0 }, DT);
      boat.pos.z = Math.min(boat.pos.z, 80); // synthetic fixture
      h.hold({}, 3);
      h.press('enter_exit');
      h.wait(0.3);
      expect(!me.vehicleId && Math.abs(me.pos.y - quay.y) < 0.1, `should stand on the quay, is at ${show(me.pos)}`);
      const inside = roadTo(h, { ...outside(h, 'drain') }, spot(h, 'tunnel_portal')).slice(1);
      for (const p of [{ x: quay.x, z: quay.z }, { x: quay.x, z: quay.z - 9 }, ...inside.slice(0, 3)]) {
        for (let i = 0; Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 1; i++) {
          me.yaw = Math.atan2(p.x - me.pos.x, p.z - me.pos.z);
          h.hold({ throttle: 1, sprint: true }, DT);
          expect(i < 60 * 30, `stuck at ${show(me.pos)}`);
        }
      }
      expect(isBelowGround(city, me.pos), `should be down in the drain, is at ${show(me.pos)}`);
      // and the posts keep a car on the quay
      const car = drive(h, 'sedan', { ...quay, z: quay.z - 6 }, 0);
      h.hold({ throttle: 1 }, 4);
      expect(!querySupportSurface(city, car.pos.x, car.pos.z, car.pos.y).isWater && car.pos.z < quay.z + 4, `the car should stay on the quay, is at ${show(car.pos)}`);
    },
  },
  {
    name: 'tunnels: the streets above are as they were, but for the holes',
    run: () => {
      const h = town(), { city } = h.sim;
      const plain = { ...city, tunnels: undefined };
      const holes = HARBOR_TUNNELS.openings;
      for (const f of [...HARBOR_TUNNELS.floors, ...HARBOR_TUNNELS.ceilings]) for (let x = f.x - f.width / 2 - 2; x < f.x + f.width / 2 + 2; x += 3) for (let z = f.z - f.depth / 2 - 2; z < f.z + f.depth / 2 + 2; z += 3) {
        if (holes.some((o) => Math.abs(x - o.x) <= o.width / 2 && Math.abs(z - o.z) <= o.depth / 2)) continue;
        for (const y of [-0.6, 0, 6]) {
          const a = querySupportSurface(city, x, z, y), b = querySupportSurface(plain, x, z, y);
          expect(a.y === b.y && a.surfaceId === b.surfaceId, `the street changed at (${x}, ${z}): ${a.surfaceId} ${a.y}, was ${b.surfaceId} ${b.y}`);
        }
      }
    },
  },
  {
    name: 'tunnels: no police car or traffic drives down after you, they wait at the ways out, and Heat stays',
    run: () => {
      const h = town(false), { sim } = h, { city } = sim;
      const from = outside(h, 'works');
      const cops = sim.agents.filter((a) => a.isPolice && a.vehicleId);
      expect(cops.length === 2, `the town should have two police cars, has ${cops.length}`);
      sim.agents = [sim.getLocalAgent(), ...cops];
      const car = drive(h, 'sedan', from, Math.PI / 2);
      // one behind you by the gate, the other wherever it patrols
      cops.slice(0, 1).forEach((cop, i) => {
        const cruiser = sim.vehicles.find((v) => v.id === cop.vehicleId)!;
        Object.assign(cruiser, { pos: { x: from.x - 14 - i * 8, y: 0, z: from.z }, yaw: Math.PI / 2, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
        cop.pos = { ...cruiser.pos };
        cop.yaw = cruiser.yaw;
      });
      h.cheatHeat(3);
      h.wait(0.2);
      const pinned = () => { sim.career.heat = Math.max(sim.career.heat, 1); sim.career.bustedTimer = 0; sim.getLocalAgent().health = 100; car.health = car.maxHealth; };
      const node = (key: string) => { const n = city.roadGraph.find(({ id }) => id === `harbor_tunnels_${key}`)!; return { x: n.x, y: n.baseY ?? 0, z: n.z }; };
      let waiting = 0, lowest = Infinity;
      const tops = HARBOR_TUNNELS.exits.filter((e) => e.fits === 'cars');
      const look = () => {
        lowest = Math.min(lowest, sim.career.heat);
        pinned();
        for (const v of sim.vehicles) if (v !== car) expect(!isBelowGround(city, v.pos), `${v.id} drove down to ${show(v.pos)}`);
        waiting = Math.max(waiting, cops.filter((c) => tops.some((e) => Math.hypot(e.x - c.pos.x, e.z - c.pos.z) < 16)).length);
      };
      follow(h, car, ['works_foot', 'w_mid', 'nw', 'ne', 'se'].map(node), 17, look);
      expect(lowest >= 3, `Heat should not drop for going under, fell to ${lowest}`);
      for (let i = 0; i < 60 * 60 && waiting < 2; i++) { h.hold({ handbrake: true }, DT); look(); }
      expect(waiting === 2, `both should wait at a way out, ${waiting} do`);
      // out you come, behind the back of the one that waits there
      const guard = sim.vehicles.find((v) => v.id === cops[0].vehicleId)!, back = { x: -Math.sin(guard.yaw) * 9, z: -Math.cos(guard.yaw) * 9 };
      Object.assign(car, { pos: { x: guard.pos.x + back.x, y: guard.pos.y, z: guard.pos.z + back.z }, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      sim.getLocalAgent().pos = { ...car.pos };
      h.hold({ handbrake: true }, 0.5);
      const seen = sim.perception.tracked?.pos;
      expect(seen && Math.hypot(seen.x - car.pos.x, seen.z - car.pos.z) < 3, 'the officer waiting there should notice you coming out');
      // and away: they saw you leave, so nobody goes on guarding the way in
      Object.assign(car, { pos: { x: from.x - 90, y: 0, z: from.z - 60 } });
      sim.getLocalAgent().pos = { ...car.pos };
      h.hold({ handbrake: true }, 3);
      expect(cops.every((c) => !c.lookout), 'they should come after you again, not wait for you to come out twice');
      h.dispose();
    },
  },
  {
    name: 'tunnels: a police car that waited at a way in turns round and leaves by the street',
    run: () => {
      for (const key of ['works', ...VEHICLE_EXITS] as ExitKey[]) for (const slew of key === 'works' ? [0, 0.7, -0.7] : [0.7]) {
        const h = town(false), { sim } = h, at = outside(h, key);
        const cop = sim.agents.find((a) => a.isPolice && a.vehicleId)!;
        sim.agents = [sim.getLocalAgent(), cop];
        const cruiser = sim.vehicles.find((v) => v.id === cop.vehicleId)!;
        sim.vehicles = [cruiser];
        const top = HARBOR_TUNNELS.exits.find((e) => e.id === `harbor_tunnels_exit_${key}`)!;
        // nose at the ramp, as it stops when the one it chased went down there
        Object.assign(cruiser, { pos: { x: top.x, y: 0, z: top.z }, yaw: Math.atan2(top.x - at.x, top.z - at.z) + slew, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
        cop.pos = { ...cruiser.pos };
        sim.career.heat = 0;
        let far = 0;
        for (let i = 0; i < 25 * 60; i++) {
          h.hold({}, DT);
          expect(!isBelowGround(sim.city, cruiser.pos), `${key}: the police car drove down to ${show(cruiser.pos)}`);
          far = Math.max(far, Math.hypot(cruiser.pos.x - top.x, cruiser.pos.z - top.z));
        }
        expect(far > 25, `${key}: the police car is stuck at the way in, got ${far.toFixed(0)} m away`);
        h.dispose();
      }
    },
  },
  {
    name: 'tunnels: the slab hides you from an officer on the street, and an open ramp does not',
    run: () => {
      const h = town(false), { sim } = h;
      const cop = sim.agents.find((a) => a.isPolice)!;
      cop.vehicleId = null;
      const world = { colliders: sim.staticColliders, ramps: sim.city.ramps, tunnels: sim.city.tunnels, vehicles: [], agents: [], ignoreAgentId: null };
      const foot = spot(h, 'tunnel_portal');
      const see = (at: Vec3, target: Vec3) => {
        cop.pos = at;
        cop.yaw = Math.atan2(target.x - at.x, target.z - at.z);
        return canSee(cop, { ...target, y: target.y + 1.2 }, 12, world);
      };
      expect(!see({ x: foot.x + 20, y: 0, z: foot.z }, { ...foot, x: foot.x + 26 }), 'nobody sees through the street');
      expect(see({ x: foot.x - 24, y: querySupportSurface(sim.city, foot.x - 24, foot.z, 0).y, z: foot.z }, foot), 'from the ramp you can be seen');
    },
  },
  {
    name: 'tunnels: a reload in the bay wakes you in the bay, in your own car',
    run: () => withSavedCareer(() => {
      const load = () => {
        const h = new AgentHarness({ sim: new GameSimulation('tunnels-reload', undefined, undefined, 'tunnels') });
        const session = new SavedSession(h.sim);
        return { h, session, back: session.start() };
      };
      let { h, session, back } = load();
      expect(!back, 'a first visit starts at home');
      const me = h.sim.getLocalAgent(), bay = spot(h, 'tunnel_bay');
      const own = h.sim.vehicles.find((v) => v.isPersonalOwned && !v.driverId && !VEHICLE_ARCHETYPES[v.archetype].air && !VEHICLE_ARCHETYPES[v.archetype].water)!;
      own.driverId = me.id;
      me.vehicleId = own.id;
      h.cheatTeleport(bay.x, bay.z, bay.y, bay.yaw);
      h.wait(0.3);
      session.leave(); // the page
      h.dispose();
      ({ h, session, back } = load());
      h.wait(1);
      const now = h.sim.getLocalAgent();
      expect(back && now.vehicleId === own.id && Math.hypot(now.pos.x - bay.x, now.pos.z - bay.z) < 1 && isBelowGround(h.sim.city, now.pos), `should be back in the bay, is at ${show(now.pos)}`);
      h.dispose();
    }),
  },
];

