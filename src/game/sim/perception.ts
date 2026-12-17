import type { AgentState, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';
import type { Pedestrian } from './pedestrians';

// ADR-027, rule 1. Tune the night multiplier and drain time during balancing.
const SIGHT = { civilian: 20, police: 35 };
const NIGHT_FACTOR = 0.65;
const HEARING = { shot: 80, glass: 25, suppressed: 0 };
const FILL_SECONDS = { mask: 2, body: 1, crime: 0 };
const DRAIN_SECONDS = 2;

type Witness = AgentState | Pedestrian;
type Sound = keyof typeof HEARING;
type Sight = keyof typeof FILL_SECONDS;
type Stimulus = { kind: Sound | Sight; pos: Vec3 };

export function canHear(listener: Vec3, sound: Sound, source: Vec3): boolean {
  const range = HEARING[sound];
  return range > 0 && Math.hypot(source.x-listener.x, source.y-listener.y, source.z-listener.z) <= range;
}

export function canSee(observer: Witness, target: Vec3, hour: number, world: RayWorld): boolean {
  const { pos, yaw } = observer;
  const dx = target.x-pos.x, dz = target.z-pos.z;
  if (dx*Math.sin(yaw) + dz*Math.cos(yaw) <= 0) return false;
  const dayRange = 'isPolice' in observer && observer.isPolice ? SIGHT.police : SIGHT.civilian;
  const range = dayRange * (hour < 6 || hour >= 18 ? NIGHT_FACTOR : 1);
  const eye = pos.y + ('vehicleId' in observer && observer.vehicleId ? 1.2 : 1.6);
  const dy = target.y-eye;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > range) return false;
  const dir = { x: dx/distance, y: dy/distance, z: dz/distance };
  return castRay(world, { x: pos.x, y: eye, z: pos.z }, dir, distance).kind === 'none';
}

/** Host-only witness memory. No reports, Heat, or HUD changes at this stage. */
export class Perception {
  private readonly levels = new WeakMap<Witness, number>();
  private readonly events: Stimulus[] = [];

  suspicion(witness: Witness): number {
    return this.levels.get(witness) ?? 0;
  }

  get needsSight(): boolean {
    return this.events.some(event => event.kind in FILL_SECONDS);
  }

  /** Positions are copied because the source can move before the end of the tick. */
  notice(kind: Sound | Sight, pos: Vec3) {
    if (kind !== 'suppressed') this.events.push({ kind, pos: { ...pos } });
  }

  step(dt: number, agents: readonly AgentState[], people: readonly Pedestrian[], hour: number, world: RayWorld) {
    for (const a of agents) {
      if (a.isPolice) this.observe(a, a.alive, dt, hour, world);
    }
    for (const p of people) {
      const awake = p.health > 0 && !p.ragdoll && p.state !== 'down' && p.state !== 'gettingUp' && p.state !== 'dead';
      this.observe(p, awake, dt, hour, world);
    }
    this.events.length = 0;
  }

  private observe(w: Witness, awake: boolean, dt: number, hour: number, world: RayWorld) {
    if (!awake) {
      this.levels.delete(w);
      return;
    }
    let rate = 0;
    for (const { kind, pos } of this.events) {
      if (kind === 'shot' || kind === 'glass' || kind === 'suppressed') {
        if (!canHear(w.pos, kind, pos)) continue;
      } else {
        if (!canSee(w, pos, hour, world)) continue;
        if (FILL_SECONDS[kind] > 0) {
          // Multiple visible targets must not multiply one witness's fill rate.
          rate = Math.max(rate, 1/FILL_SECONDS[kind]);
          continue;
        }
      }
      this.levels.set(w, 1);
      return;
    }
    const level = this.suspicion(w);
    if (!level && !rate) return;
    const next = level + dt*(rate || -1/DRAIN_SECONDS);
    if (next <= 1e-9) this.levels.delete(w);
    else this.levels.set(w, next >= 1-1e-9 ? 1 : next);
  }
}
