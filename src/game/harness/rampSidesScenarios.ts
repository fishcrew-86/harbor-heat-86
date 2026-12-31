import type { RampDef } from '../data/types';
import { sampleRampSurface } from '../sim/math';
import * as THREE from 'three';
import { createMakeshiftRampMesh } from '../render/makeshiftRamps';
import type { AgentHarness } from './agentHarness';

/** Solid ramps are solid: you go up them, not through them. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const TICK = 1 / 60;
const solidRamps = (h: AgentHarness) => h.sim.city.ramps.filter((r) => r.solidBase && !r.stairs);
/** A spot on a ramp: `up` metres from its middle toward the tall end, `side` metres across */
const spot = (r: RampDef, up: number, side: number) => ({ x: r.x + r.dirX * up - r.dirZ * side, z: r.z + r.dirZ * up + r.dirX * side });
/** How far below the slope someone is, when they are inside the ramp's outline (not under the deck it stands on) */
const under = (r: RampDef, p: { x: number; y: number; z: number }) => (p.y < r.baseY - 0.5 ? 0 : (sampleRampSurface(r, p.x, p.z)?.y ?? p.y) - p.y);

export const rampSidesScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'ramps (#642): only car parks have a proper ramp; the rest are knocked together, and look as high as they drive',
    run: (h) => {
      const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
      const wrong: string[] = [];
      for (const r of h.sim.city.ramps) {
        if (r.stairs) continue;
        if (!r.build) {
          expect(r.category === 'garage', `${r.id} has no build: only a ramp into a car park may do without`);
          continue;
        }
        const mesh = createMakeshiftRampMesh({ ...r, build: r.build });
        mesh.updateMatrixWorld(true);
        let least = Infinity, most = -Infinity;
        for (let up = 0.3 - r.length / 2; up < r.length / 2 - 0.1; up += 0.45) for (let side = 0.35 - r.width / 2; side < r.width / 2 - 0.3; side += 0.4) {
          const p = spot(r, up, side), drive = sampleRampSurface(r, p.x, p.z)!.y;
          ray.set(new THREE.Vector3(p.x, r.topY + 5, p.z), down);
          const gap = (ray.intersectObject(mesh, true)[0]?.point.y ?? -Infinity) - drive;
          least = Math.min(least, gap);
          most = Math.max(most, gap);
        }
        // wheels may sink a tyre's tread into it or float as little
        if (least < -0.12 || most > 0.09) wrong.push(`${r.id} (${r.build}) is drawn ${least.toFixed(2)} to ${most.toFixed(2)} m off its driving surface`);
      }
      expect(!wrong.length, wrong.join('; '));
    },
  },
  {
    name: 'ramps: nobody walks into a solid ramp through its side or its tall end',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const wrong: string[] = [];
      for (const r of solidRamps(h)) {
        const tall = r.length / 2;
        for (const [from, up, side] of [
          ['left', tall - 1.5, -r.width / 2 - 1.2], ['right', tall - 1.5, r.width / 2 + 1.2], ['tall end', tall + 1.2, 0],
        ] as const) {
          const p = spot(r, up, side);
          const goal = spot(r, tall - 1.5, 0);
          h.cheatTeleport(p.x, p.z, r.baseY);
          for (let i = 0; i < 90; i++) {
            me.yaw = Math.atan2(goal.x - me.pos.x, goal.z - me.pos.z);
            h.hold({ throttle: 1 }, TICK);
            if (under(r, me.pos) > 1.3) {
              wrong.push(`${r.id} from the ${from}`);
              break;
            }
          }
        }
      }
      expect(!wrong.length, `walked inside ${wrong.join(', ')}`);
    },
  },
  {
    name: 'ramps: on foot, in a car and in the biggest truck you still get up every solid ramp',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const wrong: string[] = [];
      const climb = (r: RampDef, who: string, body: { pos: { x: number; y: number; z: number } }, throttle: number, seconds: number) => {
        // most of the way: a gate or the roof's edge may wait at the very top
        const goal = r.baseY + (r.topY - r.baseY) * 0.7;
        let top = r.baseY;
        for (let i = 0; i < seconds * 60 && top < goal; i++) {
          h.hold({ throttle, sprint: throttle === 1 }, TICK);
          if (sampleRampSurface(r, body.pos.x, body.pos.z)) top = Math.max(top, body.pos.y);
        }
        if (top < goal) wrong.push(`${who} stopped at ${top.toFixed(1)} of ${r.topY} m on ${r.id}`);
      };
      const car = h.sim.getLocalVehicle()!;
      const kind = car.archetype;
      const parked = { ...car.pos };
      for (const r of solidRamps(h)) {
        const p = spot(r, -r.length / 2 + 0.5, 0);
        const yaw = Math.atan2(r.dirX, r.dirZ);
        for (const id of ['sedan', 'truck'] as const) {
          car.archetype = id;
          h.cheatTeleport(p.x, p.z, r.baseY, yaw);
          climb(r, id, car, 0.8, 8);
        }
      }
      car.archetype = kind;
      h.cheatTeleport(parked.x, parked.z, parked.y); // out of the walker's way
      h.wait(1);
      h.press('enter_exit');
      expect(!me.vehicleId, 'should be on foot');
      for (const r of solidRamps(h)) {
        const p = spot(r, -r.length / 2 + 0.5, 0);
        h.cheatTeleport(p.x, p.z, r.baseY, Math.atan2(r.dirX, r.dirZ));
        climb(r, 'a walker', me, 1, 10);
      }
      expect(!wrong.length, wrong.slice(0, 8).join('; '));
    },
  },
  {
    name: 'ramps: a car stops at the side of a solid ramp instead of driving into it',
    run: (h) => {
      const car = h.sim.getLocalVehicle()!;
      const r = h.sim.city.ramps.find((q) => q.id === 'ramp_plaza')!;
      const p = spot(r, r.length / 2 - 1.5, r.width / 2 + 5);
      const goal = spot(r, r.length / 2 - 1.5, 0);
      h.cheatTeleport(p.x, p.z, r.baseY, Math.atan2(goal.x - p.x, goal.z - p.z));
      for (let i = 0; i < 120; i++) {
        h.hold({ throttle: 1 }, TICK);
        expect(under(r, car.pos) < 1.3, 'the car is inside the ramp');
      }
    },
  },
];
