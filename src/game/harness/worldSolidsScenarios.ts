import { gantryLines } from '../data/gantrySigns';
import type { RampDef } from '../data/types';
import * as THREE from 'three';
import { HALL_COLUMN_ID } from '../data/cityHall';
import { OUTSIDE_SOLID_ID } from '../data/roomSolids';
import { airDropBeacons, beaconFootBoxes, marshTrailGate, WAYFINDING_POST_ID } from '../data/wayfindingPosts';
import { streetLayout } from '../data/streetLayout';
import { batchStaticMeshes, fillsLater } from '../render/staticBatcher';
import { isOverCanalWater, sampleRampSurface } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Things around town that look solid are solid, and ramps go where they lead. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const TICK = 1 / 60;
type Spot = { id: string; x: number; z: number };

const signLegs = (h: AgentHarness): Spot[] => h.sim.city.gantries.flatMap((g) => [-1, 1].map((side) => ({
  id: `${g.id} leg ${side}`,
  x: g.x + Math.cos(g.yaw) * side * g.spanWidth * 0.5,
  z: g.z - Math.sin(g.yaw) * side * g.spanWidth * 0.5,
})));
const hallColumns = (h: AgentHarness): Spot[] => h.sim.city.props.filter((p) => p.id.startsWith(HALL_COLUMN_ID));

/** Go straight at each post along z and along x, starting on dry land; lists those whose middle someone got within `reach` of */
function throughPosts(h: AgentHarness, posts: Spot[], body: { pos: { x: number; z: number } }, reach: number): string[] {
  const me = h.sim.getLocalAgent();
  const wrong: string[] = [];
  for (const p of posts) {
    for (const way of [0, Math.PI / 2]) {
      const yaw = isOverCanalWater(h.sim.city, p.x - Math.sin(way) * 4, p.z - Math.cos(way) * 4) ? way + Math.PI : way;
      h.cheatTeleport(p.x - Math.sin(yaw) * 4, p.z - Math.cos(yaw) * 4, 0, yaw);
      let nearest = Infinity;
      for (let i = 0; i < 90; i++) {
        if (!me.vehicleId) me.yaw = yaw;
        h.hold({ throttle: 1 }, TICK);
        nearest = Math.min(nearest, Math.hypot(body.pos.x - p.x, body.pos.z - p.z));
      }
      if (nearest < reach) wrong.push(p.id);
    }
  }
  return [...new Set(wrong)];
}

const spot = (r: RampDef, up: number, side: number) => ({ x: r.x + r.dirX * up - r.dirZ * side, z: r.z + r.dirZ * up + r.dirX * side });

export const worldSolidsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'world: a street gantry points each way round for whoever reads that face',
    run: (h) => {
      for (const g of h.sim.city.gantries) for (const face of [1, -1] as const) {
        expect(gantryLines(g, face).length >= 1, `${g.id} tells a driver nothing`);
        for (const { name, arrow } of gantryLines(g, face)) {
          const other = gantryLines(g, face === 1 ? -1 : 1).find((l) => l.name === name);
          // seen from the other side, left and right swap, and straight on is behind you
          expect(arrow === '↑' ? !other : !other || other.arrow === (arrow === '←' ? '→' : '←'), `${g.id}: ${name} is ${arrow} on one face and ${other?.arrow} on the other`);
        }
      }
      const blvd = h.sim.city.gantries.find((g) => g.id === 'gantry_central_city')!;
      // heading north up Chrome Blvd, Credit Row is to the north-west
      expect(gantryLines(blvd, 1).some((l) => l.name === 'CREDIT ROW' && l.arrow === '←'), 'northbound, Credit Row should be on the left');
    },
  },
  {
    name: "world: nobody walks or drives through the overhead signs' legs or City Hall's columns",
    run: (h) => {
      const posts = [...signLegs(h), ...hallColumns(h)];
      expect(signLegs(h).length === 8 && hallColumns(h).length === 8, `${posts.length} posts found`);
      const drove = throughPosts(h, posts, h.sim.getLocalVehicle()!, 1);
      expect(!drove.length, `drove through ${drove.join(', ')}`);
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId, 'should be on foot');
      const walked = throughPosts(h, posts, me, 0.5);
      expect(!walked.length, `walked through ${walked.join(', ')}`);
    },
  },
  {
    name: "world: nobody walks or drives through the gas price sign, the marsh gate's feet, the rod racks or the air-drop beacons",
    run: (h) => {
      const posts: Spot[] = h.sim.city.props.filter((p) => p.id.startsWith(WAYFINDING_POST_ID));
      const beacons = beaconFootBoxes(h.sim.city).map((b): Spot => ({ id: b.id, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }));
      expect(posts.length === 6 && beacons.length === 6, `${posts.length} posts and ${beacons.length} beacon parts found`);
      const drove = throughPosts(h, posts, h.sim.getLocalVehicle()!, 1);
      expect(!drove.length, `drove through ${drove.join(', ')}`);
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId, 'should be on foot');
      const walked = throughPosts(h, [...posts, ...beacons], me, 0.5);
      expect(!walked.length, `walked through ${walked.join(', ')}`);
    },
  },
  {
    name: "world: nobody walks or drives through the police globes, the casino's planters, the depot's posts or the lockup's columns",
    run: (h) => {
      const posts: Spot[] = h.sim.city.props.filter((p) => p.id.startsWith(OUTSIDE_SOLID_ID));
      expect(posts.length === 14, `${posts.length} pieces found`);
      const drove = throughPosts(h, posts, h.sim.getLocalVehicle()!, 1);
      expect(!drove.length, `drove through ${drove.join(', ')}`);
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId, 'should be on foot');
      const walked = throughPosts(h, posts, me, 0.5);
      expect(!walked.length, `walked through ${walked.join(', ')}`);
    },
  },
  {
    name: 'world: the biggest truck fits through the marsh gate, and no plane gets stuck at an air-drop beacon',
    run: (h) => {
      const car = h.sim.getLocalVehicle()!;
      const gate = marshTrailGate(h.sim.city)!;
      car.archetype = 'truck';
      for (const side of [-2, 0, 2]) {
        h.cheatTeleport(gate.x + side, gate.z - 8, 0, 0);
        for (let i = 0; i < 600 && car.pos.z < gate.z + 8; i++) h.hold({ throttle: 0.5 }, TICK);
        expect(car.pos.z >= gate.z + 8, `the truck stopped ${(gate.z - car.pos.z).toFixed(1)} m before the gate, ${side} m off the middle`);
      }
      car.archetype = 'plane';
      for (const b of airDropBeacons(h.sim.city)) {
        // a plane has no reverse, so taxi at each beacon and on past it
        for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          h.cheatTeleport(b.x - Math.sin(yaw) * 6, b.z - Math.cos(yaw) * 6, 0, yaw);
          for (let i = 0; i < 6 * 60 && Math.hypot(car.pos.x - b.x, car.pos.z - b.z) < 7; i++) h.hold({ throttle: 0.4 }, TICK);
          expect(Math.hypot(car.pos.x - b.x, car.pos.z - b.z) >= 7, `the plane is stuck at ${b.id}, heading ${yaw.toFixed(1)}`);
        }
      }
    },
  },
  {
    name: 'world: no street lamp or other street furniture comes up through a ramp',
    run: (h) => {
      const { city } = h.sim;
      const wrong = streetLayout(city).props.filter((p) => city.ramps.some((r) => {
        const slope = sampleRampSurface(r, p.x, p.z);
        return slope && r.baseY < p.y + 0.3 && slope.y > p.y + 0.1;
      }));
      expect(!wrong.length, `in a ramp: ${wrong.map((p) => `${p.asset} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).join('; ')}`);
    },
  },
  {
    name: 'world: nobody walks through the lower steps of a stair from the side or from behind',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const wrong = new Set<string>();
      for (const r of h.sim.city.ramps.filter((q) => q.stairs)) {
        const run = r.length / (r.topY - r.baseY);
        for (const rise of [1.5, 1.9]) {
          const up = rise * run - r.length / 2;
          const goal = spot(r, up, 0);
          for (const from of [spot(r, up, -r.width / 2 - 1.2), spot(r, up, r.width / 2 + 1.2), spot(r, up + 3, 0)]) {
            // nobody can be standing inside what is stored there (the crates under the gallery's tower stair, #944)
            if (h.sim.city.props.some((p) => p.solid && p.baseY === r.baseY && Math.abs(from.x - p.x) < p.width / 2 && Math.abs(from.z - p.z) < p.depth / 2)) continue;
            h.cheatTeleport(from.x, from.z, r.baseY);
            for (let i = 0; i < 60; i++) {
              me.yaw = Math.atan2(goal.x - me.pos.x, goal.z - me.pos.z);
              h.hold({ throttle: 1 }, TICK);
              const over = (sampleRampSurface(r, me.pos.x, me.pos.z)?.y ?? me.pos.y) - me.pos.y;
              if (me.pos.y > r.baseY - 0.5 && over > 1 && over < 2) wrong.add(r.id);
            }
          }
        }
      }
      expect(!wrong.size, `walked through the steps of ${[...wrong].join(', ')}`);
    },
  },
  {
    name: 'world: every stair can still be climbed to the top on foot',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const wrong: string[] = [];
      for (const r of h.sim.city.ramps.filter((q) => q.stairs)) {
        const foot = spot(r, -r.length / 2 + 0.3, 0);
        h.cheatTeleport(foot.x, foot.z, r.baseY, Math.atan2(r.dirX, r.dirZ));
        let top = r.baseY;
        for (let i = 0; i < 300; i++) {
          me.yaw = Math.atan2(r.dirX, r.dirZ);
          h.hold({ throttle: 1 }, TICK);
          top = Math.max(top, me.pos.y);
        }
        if (top < r.topY - 0.4) wrong.push(`${r.id} (${top.toFixed(1)} of ${r.topY} m)`);
      }
      expect(!wrong.length, `stopped on ${wrong.join(', ')}`);
    },
  },
  {
    name: 'world: a prop whose model loads after the city is batched still shows up',
    run: () => {
      const city = new THREE.Group();
      const holder = fillsLater(new THREE.Group());
      const empty = new THREE.Group();
      city.add(holder, empty);
      batchStaticMeshes(city, []);
      holder.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
      let shown = 0;
      city.traverse((o) => { if (o instanceof THREE.Mesh) shown++; });
      expect(shown === 1, 'the late model is not in the city');
      expect(empty.parent === null, 'groups that stay empty should still be pruned');
    },
  },
];
