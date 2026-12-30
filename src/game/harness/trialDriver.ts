import { totalGates, gatePose, type GatePose } from '../sim/timeTrials';
import type { TrialCircuit } from '../data/timeTrials';
import type { VehicleState } from '../data/types';
import type { AgentHarness } from './agentHarness';

/** Drives a time trial (#810) the way a decent player does: along the road, late into the corners, sliding if asked to */

type Spot = { x: number; z: number };
const heading = (g: GatePose): Spot => ({ x: Math.round(Math.sin(g.yaw)), z: Math.round(Math.cos(g.yaw)) });

/** The start line, every gate and the corners between them, for all laps */
export function trialPath(h: AgentHarness, c: TrialCircuit): Spot[] {
  const gates = c.gates.map((_, i) => gatePose(h.sim.city, c, i));
  const out: Spot[] = [gates[0]];
  for (let n = 0; n < totalGates(c); n++) {
    const a = gates[n % gates.length], b = gates[(n + 1) % gates.length], way = heading(a);
    if (Math.abs(way.x) !== Math.abs(heading(b).x)) out.push(way.x ? { x: b.x, z: a.z } : { x: a.x, z: b.z });
    out.push(b);
  }
  const end = heading(gates[0]);
  return [...out, { x: gates[0].x + end.x * 40, z: gates[0].z + end.z * 40 }];
}

/** Stands the car in the start box, facing the line */
export function toStart(h: AgentHarness, c: TrialCircuit, car: VehicleState): void {
  const g = gatePose(h.sim.city, c, 0), way = heading(g);
  Object.assign(car, { pos: { x: g.x - way.x * 4, y: g.y, z: g.z - way.z * 4 }, vel: { x: 0, y: 0, z: 0 }, yaw: g.yaw, yawVel: 0, speed: 0 });
}

/** One step of driving along the path. `at` is how far along it the car is, and comes back moved on. */
export function driveStep(h: AgentHarness, path: Spot[], at: number, opts: { slide?: boolean } = {}): number {
  const car = h.sim.getLocalVehicle()!;
  const along = (d: number): Spot => {
    let left = d;
    for (let i = 0; i < path.length - 1; i++) {
      const [a, b] = [path[i], path[i + 1]], len = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= len) return { x: a.x + ((b.x - a.x) * left) / len, z: a.z + ((b.z - a.z) * left) / len };
      left -= len;
    }
    return path[path.length - 1];
  };
  const far = (d: number) => { const p = along(d); return Math.hypot(p.x - car.pos.x, p.z - car.pos.z); };
  while (far(at + 1) < far(at)) at++;
  const speed = Math.hypot(car.vel.x, car.vel.z);
  const aim = along(at + 7 + speed * 0.38);
  const turn = (to: Spot) => {
    const d = Math.atan2(to.x - car.pos.x, to.z - car.pos.z) - car.yaw;
    return Math.atan2(Math.sin(d), Math.cos(d));
  };
  if (opts.slide) {
    // a handbrake corner: throw it in early, hold it until the car points down the next street
    let d = 0;
    for (let i = 1; i < path.length - 1; i++) {
      d += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
      const out = Math.atan2(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
      const bend = Math.sin(out - Math.atan2(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
      const left = Math.atan2(Math.sin(out - car.yaw), Math.cos(out - car.yaw));
      if (Math.abs(bend) < 0.7 || at < d - speed * 0.62 || at > d + 12 || left * Math.sign(bend) < 0.12 || speed < 8) continue;
      h.hold({ steer: -Math.sign(bend), throttle: 1, handbrake: true }, 1 / 60);
      return at;
    }
  }
  const off = turn(aim), corner = Math.abs(turn(along(at + 12 + speed * 0.9)));
  const most = corner > 0.35 ? 17 : 99;
  h.hold({ steer: Math.max(-1, Math.min(1, -off * 2.6)), throttle: speed > most && !opts.slide ? -1 : 1 }, 1 / 60);
  return at;
}
