import type { AgentState, Vec3 } from '../data/types';
import { castRay, type RayWorld } from './ballistics';
import { smokeBetween } from './escapeKit';
import type { Pedestrian } from './pedestrians';

// ADR-027, rule 1. Tune the night multiplier and drain time during balancing.
const SIGHT = { civilian: 20, police: 35 };
const NIGHT_FACTOR = 0.65;
const HEARING = { shot: 80, glass: 25, suppressed: 0 };
const FILL_SECONDS = { mask: 2, body: 1, crime: 0 };
const DRAIN_SECONDS = 2;
const SEEN: Partial<Record<Sound | Sight, string>> = {
  mask: 'You were seen in a mask', shot: 'You were seen firing a gun', suppressed: 'You were seen firing a gun', crime: 'You were seen breaking the law',
};

type Witness = AgentState | Pedestrian;
type Sound = keyof typeof HEARING;
type Sight = keyof typeof FILL_SECONDS;
type Stimulus = { kind: Sound | Sight; pos: Vec3; body?: Pedestrian };

export function canHear(listener: Vec3, sound: Sound, source: Vec3): boolean {
  const range = HEARING[sound];
  return range > 0 && Math.hypot(source.x-listener.x, source.y-listener.y, source.z-listener.z) <= range;
}

export function canSee(observer: Witness, target: Vec3, hour: number, world: RayWorld): boolean {
  if ('blindSec' in observer && observer.blindSec) return false; // a flash went off in their face
  const { pos, yaw } = observer;
  const dx = target.x-pos.x, dz = target.z-pos.z;
  const lookout = 'lookout' in observer && observer.lookout;
  if (!lookout && dx*Math.sin(yaw) + dz*Math.cos(yaw) <= 0) return false;
  const dayRange = 'isPolice' in observer && observer.isPolice ? SIGHT.police : SIGHT.civilian;
  const range = dayRange * (hour < 6 || hour >= 18 ? NIGHT_FACTOR : 1);
  const eye = pos.y + ('vehicleId' in observer && observer.vehicleId ? 1.2 : 1.6);
  const dy = target.y-eye;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > range || smokeBetween(world.smoke, { x: pos.x, y: eye, z: pos.z }, target)) return false;
  const dir = { x: dx/distance, y: dy/distance, z: dz/distance };
  return castRay(world, { x: pos.x, y: eye, z: pos.z }, dir, distance).kind === 'none';
}

export interface SearchZone {
  pos: Vec3;
  level: number;
  radius: number;
  quiet: number;
}

export class Perception {
  readonly zones: SearchZone[] = [];
  private readonly reported = new WeakMap<Vec3, SearchZone>();
  private identified?: SearchZone;
  private readonly deeds = new WeakMap<Vec3, string>();
  /** Crimes seen that a friend did, not this game's player (#885), and those to tell them about */
  private readonly culprits = new WeakMap<Vec3, string>();
  private readonly spotted: { who: string; level: number }[] = [];
  /** What the witness who just identified you saw, for the player */
  seenDoing = '';
  tracked?: SearchZone;
  private alarmZone?: SearchZone;
  private unseen = 0;
  private lastCar?: string;
  /** Cars you have driven in this chase: getting back into one fools nobody (#485) */
  private readonly usedCars = new Set<string>();
  private readonly finds = new WeakMap<Pedestrian, Vec3>();
  private readonly watching = new WeakMap<Witness, Pedestrian>();
  private readonly levels = new WeakMap<Witness, number>();
  private readonly reportedMask = new WeakSet<Witness>();
  private readonly events: Stimulus[] = [];

  /** Calls that were being made when the page was reloaded: those callers are gone, but the police still hear about it */
  private readonly calls: { source: Vec3; identifies: boolean; remaining: number }[] = [];

  /** The search as it stands, for a saved session (#565). Everyone calling about one event counts as one call. */
  save(people: readonly Pedestrian[] = []) {
    const calls = this.calls.map((call) => ({ ...call }));
    for (const { call } of people) {
      if (!call) continue;
      const remaining = call.run + call.remaining;
      const identifies = call.identifies && !this.culprits.has(call.source); // after a reload nobody can say it was a friend
      const same = calls.find((c) => c.source === call.source);
      if (same) Object.assign(same, { identifies: same.identifies || identifies, remaining: Math.min(same.remaining, remaining) });
      else calls.push({ source: call.source, identifies, remaining });
    }
    const index = (zone?: SearchZone) => zone ? this.zones.indexOf(zone) : -1;
    return { calls, zones: this.zones, tracked: index(this.tracked), alarm: index(this.alarmZone), unseen: this.unseen, lastCar: this.lastCar, usedCars: [...this.usedCars] };
  }

  restore(saved: ReturnType<Perception['save']>) {
    this.zones.splice(0, Infinity, ...saved.zones);
    this.calls.splice(0, Infinity, ...saved.calls);
    this.tracked = this.zones[saved.tracked];
    this.alarmZone = this.zones[saved.alarm];
    this.unseen = saved.unseen;
    this.lastCar = saved.lastCar;
    this.usedCars.clear();
    for (const id of saved.usedCars) this.usedCars.add(id);
  }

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
    return this.events.some(event => event.kind !== 'glass');
  }

  /** Positions are copied because the source can move before the end of the tick. */
  notice(kind: Sound | Sight, pos: Vec3, seenDoing = SEEN[kind]) {
    const at = { ...pos };
    if (seenDoing) this.deeds.set(at, seenDoing);
    this.events.push({ kind, pos: at });
  }

  step(dt: number, agents: readonly AgentState[], people: readonly Pedestrian[], hour: number, world: RayWorld) {
    this.identified = undefined;
    for (let i = this.zones.length-1; i >= 0; i--) {
      const zone = this.zones[i];
      if (zone === this.tracked && zone.level === 1) continue;
      zone.quiet += dt;
      while (zone.quiet >= 30-1e-9 && zone.level > 0) {
        zone.quiet -= 30;
        zone.level--;
        zone.radius -= 15;
      }
      if (!zone.level) this.zones.splice(i, 1);
    }
    for (const call of [...this.calls]) {
      if ((call.remaining -= dt) > 0) continue;
      this.calls.splice(this.calls.indexOf(call), 1);
      this.phone(call.source, call);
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
          this.phone(p.pos, p.call);
          p.call = undefined;
        }
      }
      this.observe(p, awake, dt, hour, world);
    }
    this.events.length = 0;
  }

  /** Apply identification and escape before the simulation updates bridge locks. */
  track(dt: number, player: AgentState, agents: readonly AgentState[], hour: number, world: RayWorld, heat: number, outskirts: boolean, spotted = false) {
    if (!heat) this.usedCars.clear();
    const switched = player.vehicleId && this.lastCar && player.vehicleId !== this.lastCar && !this.usedCars.has(player.vehicleId);
    if (this.lastCar) this.usedCars.add(this.lastCar);
    if (player.vehicleId) {
      this.lastCar = player.vehicleId;
      this.usedCars.add(player.vehicleId);
    }
    if (!heat || !player.alive) {
      if (this.alarmZone) {
        const index = this.zones.indexOf(this.alarmZone);
        if (index >= 0) this.zones.splice(index, 1);
        this.alarmZone = undefined;
      }
      this.tracked = undefined;
      this.unseen = 0;
      if (!player.alive || !this.identified) return heat;
    }
    if (outskirts) {
      this.unseen = 0;
      return heat;
    }
    if (this.identified) {
      this.tracked = this.identified;
      heat = Math.max(heat, this.tracked.level);
      this.unseen = 0;
    }
    const target = { ...player.pos, y: player.pos.y + 1.2 };
    // `spotted`: the police helicopter's searchlight is on you (#47)
    const seen = spotted || agents.some(a => a.isPolice && a.alive && canSee(a, target, hour, world));
    // Legacy alarm and raid Heat starts at the incident.
    if (!this.tracked) {
      this.tracked = { pos: { ...player.pos }, level: heat, radius: 45 + heat*15, quiet: 0 };
      this.zones.push(this.tracked);
      this.alarmZone = this.tracked;
    }
    const zone = this.tracked;
    if (seen) {
      zone.pos = { ...player.pos };
      zone.quiet = 0;
    } else if (switched) heat--;
    const outside = Math.hypot(zone.pos.x-player.pos.x, zone.pos.z-player.pos.z) > zone.radius;
    this.unseen = !seen && outside ? this.unseen + dt : 0;
    if (this.unseen >= 15-1e-9 && heat) {
      heat--;
      this.unseen = 0;
    }
    if (!heat) this.tracked = undefined;
    return heat;
  }

  /** A witness is sure of what they saw someone do: police act on it, anyone else phones it in. `who`: a friend's id, or null for this player */
  sighted(w: Witness, source: Vec3, who: string | null, doing: string): void {
    if (who) this.culprits.set(source, who);
    this.deeds.set(source, doing);
    if ('isPolice' in w) this.report(source, true);
    else w.call ??= { source, identifies: true, run: 1.5, remaining: 10 };
  }

  /** Friends the police now know, for the host to tell them */
  takeSpotted(): { who: string; level: number }[] {
    return this.spotted.splice(0);
  }

  /** Told where every crime was that somebody reported */
  onReport?: (source: Vec3) => void;

  /** Somebody calls from here: whether a jammer stops it (#24) */
  jammed?: (at: Vec3) => boolean;

  /** A call is done: it gets through, unless a jammer covers whoever is making it */
  private phone(from: Vec3, call: { source: Vec3; identifies: boolean }) {
    if (!this.jammed?.(from)) this.report(call.source, call.identifies);
  }

  private report(source: Vec3, identifies: boolean) {
    this.onReport?.(source);
    // All witnesses of a single event share the same snapshot of its position.
    const zone = this.reported.get(source) ?? this.findZone(source);
    this.reported.set(source, zone);
    const friend = this.culprits.get(source);
    if (friend) {
      if (identifies) this.spotted.push({ who: friend, level: zone.level });
      return;
    }
    if (identifies && zone.level >= (this.identified?.level ?? 0)) {
      this.identified = zone;
      this.seenDoing = this.deeds.get(source) ?? 'The police have your description'; // a call from before a reload
    }
  }

  /** A ringing alarm: police search around it, knowing nobody's face (#558) */
  alarm(pos: Vec3) {
    this.findZone({ ...pos });
  }

  private findZone(source: Vec3) {
    const zone = this.zones.find(z => Math.hypot(z.pos.x-source.x, z.pos.z-source.z) <= z.radius);
    if (!zone) {
      const fresh = { pos: source, level: 1, radius: 60, quiet: 0 };
      this.zones.push(fresh);
      return fresh;
    } else {
      zone.quiet = 0;
      if (zone === this.alarmZone) this.alarmZone = undefined;
      if (zone.level < 5) {
        zone.level++;
        zone.radius += 15;
      }
      return zone;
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
    let identifies = false;
    let source: Vec3 | undefined;
    let target: Pedestrian | undefined;
    for (const { kind, pos, body } of this.events) {
      if (body && !('isPolice' in w) && w.call) continue;
      if (kind === 'shot' || kind === 'glass' || kind === 'suppressed') {
        if (kind !== 'glass' && canSee(w, pos, hour, world)) identifies = true;
        else if (canHear(w.pos, kind, pos)) identifies = false;
        else continue;
      } else {
        if (!canSee(w, pos, hour, world)) continue;
        if (FILL_SECONDS[kind] > 0) {
          // Multiple visible targets must not multiply one witness's fill rate.
          if (1/FILL_SECONDS[kind] > rate) {
            rate = 1/FILL_SECONDS[kind];
            target = body;
            source = pos;
            identifies = kind === 'mask';
          }
          continue;
        }
        identifies = true;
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
    // Only the mask is a gradual cue that identifies the player.
    const mask = !instant && identifies;
    if (source && (instant || (level < 1 && !(mask && this.reportedMask.has(w)))) && next >= 1-1e-9) {
      if (mask) this.reportedMask.add(w);
      if (target) {
        source = this.finds.get(target) ?? source;
        this.finds.set(target, source);
      }
      if ('isPolice' in w) this.report(source, identifies);
      else if (!w.call) w.call = { source, identifies, run: 1.5, remaining: 10 };
    }
    if (next <= 1e-9) {
      this.levels.delete(w);
      this.reportedMask.delete(w);
    }
    else this.levels.set(w, next >= 1-1e-9 ? 1 : next);
  }
}
