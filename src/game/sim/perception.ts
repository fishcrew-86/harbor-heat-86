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
type Stimulus = { kind: Sound | Sight; pos: Vec3; body?: Pedestrian };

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

export interface SearchZone {
  pos: Vec3;
  level: number;
  radius: number;
  quiet: number;
}

/** Reports identify the scene of a find, never the player. */
export class Perception {
  readonly zones: SearchZone[] = [];
  private readonly reported = new WeakSet<Vec3>();
  private readonly finds = new WeakMap<Pedestrian, Vec3>();
  private readonly watching = new WeakMap<Witness, Pedestrian>();
  private readonly levels = new WeakMap<Witness, number>();
  private readonly reportedMask = new WeakSet<Witness>();
  private readonly events: Stimulus[] = [];

  suspicion(witness: Witness): number {
    return this.levels.get(witness) ?? 0;
  }

  /** Each fall is one find. Test sight at the current position but keep the
   * first discovery location for any calls still in progress. */
  noticeBodies(people: readonly Pedestrian[]) {
    for (const body of people) {
      if (body.state !== 'dead' && body.state !== 'down') {
        this.finds.delete(body);
        continue;
      }
      const find = this.finds.get(body);
      if (body.fade <= 0 || (find && this.reported.has(find))) continue;
      this.events.push({ kind: 'body', pos: { ...body.pos, y: body.pos.y + 0.25 }, body });
    }
  }

  get needsSight(): boolean {
    return this.events.some(event => event.kind in FILL_SECONDS);
  }

  /** Positions are copied because the source can move before the end of the tick. */
  notice(kind: Sound | Sight, pos: Vec3) {
    if (kind !== 'suppressed') this.events.push({ kind, pos: { ...pos } });
  }

  step(dt: number, agents: readonly AgentState[], people: readonly Pedestrian[], hour: number, world: RayWorld) {
    for (let i = this.zones.length-1; i >= 0; i--) {
      const zone = this.zones[i];
      zone.quiet += dt;
      while (zone.quiet >= 30-1e-9 && zone.level > 0) {
        zone.quiet -= 30;
        zone.level--;
        zone.radius -= 15;
      }
      if (!zone.level) this.zones.splice(i, 1);
    }
    for (const a of agents) {
      if (a.isPolice) this.observe(a, a.alive, dt, hour, world);
    }
    for (const p of people) {
      const awake = p.health > 0 && !p.ragdoll && p.state !== 'down' && p.state !== 'gettingUp' && p.state !== 'dead';
      if (!awake) p.call = undefined;
      if (p.call) {
        if (p.call.run > 0) p.call.run = p.call.run <= dt + 1e-9 ? 0 : p.call.run-dt;
        else if ((p.call.remaining -= dt) <= 1e-9) {
          this.report(p.call.source);
          p.call = undefined;
        }
      }
      this.observe(p, awake, dt, hour, world);
    }
    this.events.length = 0;
  }

  private report(source: Vec3) {
    // All witnesses of a single event share the same snapshot of its position.
    if (this.reported.has(source)) return;
    this.reported.add(source);
    const zone = this.zones.find(z => Math.hypot(z.pos.x-source.x, z.pos.z-source.z) <= z.radius);
    if (!zone) {
      this.zones.push({ pos: source, level: 1, radius: 60, quiet: 0 });
    } else {
      zone.quiet = 0;
      if (zone.level < 5) {
        zone.level++;
        zone.radius += 15;
      }
    }
  }

  private observe(w: Witness, awake: boolean, dt: number, hour: number, world: RayWorld) {
    if (!awake) {
      this.watching.delete(w);
      this.reportedMask.delete(w);
      this.levels.delete(w);
      return;
    }
    let rate = 0;
    let instant = false;
    let mask = false;
    let source: Vec3 | undefined;
    let target: Pedestrian | undefined;
    for (const { kind, pos, body } of this.events) {
      if (body && !('isPolice' in w) && w.call) continue;
      if (kind === 'shot' || kind === 'glass' || kind === 'suppressed') {
        if (!canHear(w.pos, kind, pos)) continue;
      } else {
        if (!canSee(w, pos, hour, world)) continue;
        if (FILL_SECONDS[kind] > 0) {
          // Multiple visible targets must not multiply one witness's fill rate.
          if (1/FILL_SECONDS[kind] > rate) {
            rate = 1/FILL_SECONDS[kind];
            mask = kind === 'mask';
            target = body;
            source = pos;
          }
          continue;
        }
      }
      source = pos;
      instant = true;
      break;
    }
    if (instant) target = undefined;
    const level = target && this.watching.get(w) !== target ? 0 : this.suspicion(w);
    if (target) this.watching.set(w, target);
    else if (source) this.watching.delete(w);
    if (!level && !source) return;
    const next = instant ? 1 : level + dt*(rate || -1/DRAIN_SECONDS);
    // A brief occlusion is still the same sighting. Rearm only after a full drain.
    if (source && (instant || (level < 1 && !(mask && this.reportedMask.has(w)))) && next >= 1-1e-9) {
      if (!instant && mask) this.reportedMask.add(w);
      if (target) {
        source = this.finds.get(target) ?? source;
        this.finds.set(target, source);
      }
      if ('isPolice' in w) this.report(source);
      else if (!w.call) w.call = { source, run: 1.5, remaining: 10 };
    }
    if (next <= 1e-9) {
      this.levels.delete(w);
      this.reportedMask.delete(w);
    }
    else this.levels.set(w, next >= 1-1e-9 ? 1 : next);
  }
}
