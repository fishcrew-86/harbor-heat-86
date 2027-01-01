import { sampleHeightfield, type Heightfield } from '../data/terrain';
import { HEAT, POLICE_TACTICS as T } from '../data/heatRules';
import { ALL_FLAT, wheelSpot } from './flatTyres';
import type { AgentState, CityConfig, RoadDef, VehicleState, Vec3 } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SolidBox } from './math';

/**
 * The police heat ladder on the road (#47): what cruisers do to your car as Heat climbs.
 *   Heat 2: PIT manoeuvres (a cruiser taps your rear quarter and spins you) and blockades across the road ahead
 *   Heat 3: spike strips ahead of you that shred your tyres
 *   Heat 5: cruisers shoot on sight
 * The bridge lockdown is bridgeLockdown.ts, the helicopter policeHelicopter.ts, officers on foot crewOnFoot.ts.
 * simulation.ts calls `step`, `pursuitGoal`, `onCarHit`, `afterVehicleStep` and `colliders`, and applies the results.
 */

export type RoadblockKind = 'blockade' | 'spikes';

export interface Roadblock {
  id: string;
  kind: RoadblockKind;
  /** centre, on the road surface */
  x: number;
  z: number;
  /** the axis the roadblock spans: 'x' lies across a north-south road, 'z' across an east-west one */
  axis: 'x' | 'z';
  /** half its length across the road (m) */
  half: number;
  untilSec: number;
}

interface Spin {
  carId: string;
  untilSec: number;
  rate: number;
}

export interface PoliceResponseEvent {
  text: string;
  tone: 'alert' | 'info';
}

/** Blockade barriers stand this deep (m) and this high */
const BLOCKADE_DEPTH = 1.0;
const BLOCKADE_HEIGHT = 1.2;
/** A tyre counts as on the strip within this distance of its line (m) */
const SPIKE_REACH = 1.0;
/** The car has to be moving this fast for roadblocks to go down ahead of it (m/s) */
const DEPLOY_MIN_SPEED = 8;
/** A cruiser goes for the PIT within this range of a car moving faster than PIT_MIN_SPEED */
const PIT_RANGE_M = 28;
const PIT_MIN_SPEED = 6;
/** Bot cars stop this far short of a blockade (m) */
const HOLD_SHORT_M = 3;
/** A cruiser starts round a blockade this far before it (m), and at this speed (m/s) */
const PASS_FROM_M = 45;
/** Nose to nose with it, it first backs off until it has this much room to turn (m) */
const PASS_TIGHT_M = 5;
const PASS_ROOM_M = 9;
const PASS_SPEED = 9;
/** Its middle passes the end of the barrier by at least this, and at most this (m) */
const PASS_CLEAR_M = 1.8;
const PASS_WIDE_M = 8;
/** The lane it takes there is open this wide either side of its middle, and this far before and after the barrier (m) */
const PASS_HALF_M = 1.4;
const PASS_ALONG_M = 10;
/** It crosses over to that lane this far from the barrier (m) */
const PASS_CROSS_M = [4.2, 8];
/** It keeps to the road until it is this near the barrier: lamps and bins line the pavement further back */
const PASS_CUT_M = 12;

type Point = Pick<Vec3, 'x' | 'z'>;

/** Ground this far above or below the road (m) is a bank or a drop, not a way round */
const PASS_STEP_M = 0.6;

/** The lanes past a barrier, one round each end that has room for a car: how far they are from its middle, along it */
export function lanesRound(r: Pick<Roadblock, 'x' | 'z' | 'axis' | 'half'>, walls: readonly SolidBox[], terrain?: Heightfield): number[] {
  const mid = r.axis === 'x' ? r.x : r.z, line = r.axis === 'x' ? r.z : r.x;
  const near = walls.flatMap((b) => {
    const [from, to, before, after] = r.axis === 'x' ? [b.minX, b.maxX, b.minZ, b.maxZ] : [b.minZ, b.maxZ, b.minX, b.maxX];
    return b.maxY > 0.4 && b.minY < 2 && after > line - PASS_ALONG_M && before < line + PASS_ALONG_M ? [{ from: from - mid, to: to - mid, gap: Math.max(before - line, line - after) }] : [];
  });
  /** The road's own height all the way past, across the width of a car */
  const level = (lane: number) => {
    if (!terrain) return true;
    const y = (across: number, along: number) => sampleHeightfield(terrain, r.axis === 'x' ? mid + across : line + along, r.axis === 'x' ? line + along : mid + across)?.y ?? 0;
    const road = y(0, 0);
    return [-PASS_ALONG_M, -PASS_ALONG_M / 2, 0, PASS_ALONG_M / 2, PASS_ALONG_M].every((along) =>
      [lane - PASS_HALF_M, lane, lane + PASS_HALF_M].every((across) => Math.abs(y(across, along) - road) <= PASS_STEP_M));
  };
  return [1, -1].flatMap((side) => {
    for (let d = r.half + PASS_CLEAR_M; d <= r.half + PASS_WIDE_M; d += 0.4) {
      const inner = side * (r.half - 1), lane = side * d;
      if (!near.some((b) => (b.to > lane - PASS_HALF_M && b.from < lane + PASS_HALF_M)
        // nor may anything stand where it crosses over from the road
        || (b.gap > PASS_CROSS_M[0] && b.gap < PASS_CROSS_M[1] && b.to > Math.min(inner, lane) && b.from < Math.max(inner, lane))) && level(lane)) return [lane];
    }
    return [];
  });
}

function flat(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function inRoad(r: RoadDef, x: number, z: number, margin = 0): boolean {
  return Math.abs(x - r.x) < r.width / 2 - margin && Math.abs(z - r.z) < r.depth / 2 - margin;
}

/**
 * A spot across the road you're heading down, `ahead` metres in front of you, clear of junctions, bridges and the
 * Outskirts. Null when there's no straight run of road there.
 */
export function roadAhead(city: CityConfig, from: Vec3, yaw: number, ahead: number): Omit<Roadblock, 'id' | 'kind' | 'untilSec'> | null {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const ns = Math.abs(fz) >= Math.abs(fx);
  const streets = city.roads.filter((r) => !r.shape && !r.surface && r.orientation === (ns ? 'ns' : 'ew'));
  const cross = city.roads.filter((r) => !r.shape && r.orientation !== (ns ? 'ns' : 'ew'));
  for (const d of [ahead, ahead - 15, ahead + 15, ahead - 25, ahead + 30]) {
    const x = from.x + fx * d, z = from.z + fz * d;
    const road = streets.find((r) => inRoad(r, x, z));
    if (!road) continue;
    // Across the street at this point; the whole barrier must sit off any crossing road
    const spot = ns ? { x: road.x, z, axis: 'x' as const, half: road.width / 2 - 0.4 } : { x, z: road.z, axis: 'z' as const, half: road.depth / 2 - 0.4 };
    const ends = spot.axis === 'x' ? [[spot.x - spot.half, z], [spot.x + spot.half, z]] : [[x, spot.z - spot.half], [x, spot.z + spot.half]];
    const pad = 3;
    if (cross.some((r) => ends.some(([ex, ez]) => Math.abs(ex - r.x) < r.width / 2 + pad && Math.abs(ez - r.z) < r.depth / 2 + pad))) continue;
    if (spot.z >= city.canalMinZ - 6) continue; // the canal, its bridges and the Outskirts beyond
    if (city.bridges.some((b) => Math.abs(spot.x - b.x) < b.lengthX / 2 + 4 && Math.abs(spot.z - b.z) < b.widthZ / 2 + 4)) continue;
    if (flat(spot, from) < 30) continue;
    return spot;
  }
  return null;
}

/** The event-log line when Heat crosses into a bridge lockdown, or null */
export function heatLadderAlert(prev: number, heat: number, locked: number, total: number): string | null {
  // Short banner-style alerts: the HUD shows lines starting with "BRIDGES LOCKED" as a timed banner.
  if (heat >= HEAT.citywide && prev < HEAT.citywide) return `BRIDGES LOCKED ${locked}/${total} — CITYWIDE LOCKDOWN`;
  if (heat >= HEAT.lockdown && prev < HEAT.lockdown) return `BRIDGES LOCKED ${locked}/${total} — FIND THE GREEN GANTRY`;
  return null;
}

export class PoliceResponse {
  /** The ones put down for you */
  public roadblocks: Roadblock[] = [];
  /** The ones put down for your friends (sharedLadder.ts): just as solid, but their games clear them */
  public friends: Roadblock[] = [];
  private spin: Spin | null = null;
  private readonly pitReadyAt = new Map<string, number>();
  private readonly shotReadyAt = new Map<string, number>();
  /** the lane past a blockade each cruiser is taking: `<cruiser> <blockade>` -> lane */
  private readonly passing = new Map<string, number>();
  /** cruisers backing off a blockade to get room, by the same key */
  private readonly backing = new Set<string>();
  private nextDeploySec = 0;
  private seq = 0;

  public reset(): void {
    this.roadblocks = [];
    this.friends = [];
    this.spin = null;
    this.pitReadyAt.clear();
    this.shotReadyAt.clear();
    this.passing.clear();
    this.backing.clear();
    this.nextDeploySec = 0;
  }

  public isSpinning(carId: string): boolean {
    return this.spin?.carId === carId;
  }

  /** Every roadblock in town */
  public get all(): Roadblock[] {
    return this.friends.length ? [...this.roadblocks, ...this.friends] : this.roadblocks;
  }

  /** Lay down and clear roadblocks, and shred the tyres of cars that cross a spike strip */
  public step(city: CityConfig, heat: number, localCar: VehicleState | null, vehicles: readonly VehicleState[], nowSec: number, traffic: readonly { pos: Vec3 }[] = [], walls: () => readonly SolidBox[] = () => []): PoliceResponseEvent[] {
    const events: PoliceResponseEvent[] = [];
    this.roadblocks = this.roadblocks.filter((r) =>
      r.untilSec > nowSec && heat >= (r.kind === 'blockade' ? HEAT.blockade : HEAT.spikes));
    if (localCar && !localCar.disabled && nowSec >= this.nextDeploySec && Math.abs(localCar.speed) > DEPLOY_MIN_SPEED && localCar.pos.z < city.canalMinZ) {
      const want = (kind: RoadblockKind) => this.roadblocks.filter((r) => r.kind === kind).length < (kind === 'blockade' ? T.blockades : T.spikes)[heat];
      // Spikes first: they go closer, so they need the car still heading down the same road
      const kind: RoadblockKind | null = want('spikes') ? 'spikes' : want('blockade') ? 'blockade' : null;
      const heading = Math.atan2(localCar.vel.x, localCar.vel.z);
      const spot = kind && roadAhead(city, localCar.pos, heading, kind === 'spikes' ? T.spikesAheadM : T.blockadeAheadM);
      // Never drop a barrier on top of a car already there
      const clear = (sp: NonNullable<typeof spot>) => ![...vehicles, ...traffic].some((v) => {
        const across = sp.axis === 'x' ? v.pos.x - sp.x : v.pos.z - sp.z;
        const along = sp.axis === 'x' ? v.pos.z - sp.z : v.pos.x - sp.x;
        return Math.abs(across) < sp.half + 2 && Math.abs(along) < 6;
      });
      // ...or a blockade where their own cruisers couldn't get round it
      if (kind && spot && clear(spot) && (kind === 'spikes' || lanesRound(spot, walls(), city.terrain).length) && !this.all.some((r) => flat(r, spot) < 20)) {
        this.roadblocks.push({ id: `${kind}_${++this.seq}`, kind, ...spot, untilSec: nowSec + T.roadblockSec });
        this.nextDeploySec = nowSec + T.deployEverySec;
        events.push({ text: kind === 'spikes' ? 'SPIKE STRIP AHEAD!' : 'POLICE BLOCKADE AHEAD!', tone: 'alert' });
      }
    }
    for (const strip of this.all) {
      if (strip.kind !== 'spikes') continue;
      for (const v of vehicles) {
        if (v.archetype === 'police' || v.flats === ALL_FLAT || !v.grounded || VEHICLE_ARCHETYPES[v.archetype].air || v.archetype === 'boat') continue;
        const before = v.flats ?? 0;
        for (let wheel = 0; wheel < 4; wheel++) {
          const at = wheelSpot(v, wheel);
          const across = strip.axis === 'x' ? at.x - strip.x : at.z - strip.z;
          const along = strip.axis === 'x' ? at.z - strip.z : at.x - strip.x;
          if (Math.abs(across) <= strip.half && Math.abs(along) <= SPIKE_REACH) v.flats = (v.flats ?? 0) | (1 << wheel);
        }
        if (v === localCar && !before && v.flats) events.push({ text: 'SPIKED! Your tyres are shredded: get it repaired.', tone: 'alert' });
      }
    }
    if (this.spin && this.spin.untilSec <= nowSec) this.spin = null;
    return events;
  }

  /** This cruiser is on its way round a blockade, so it isn't held short of it */
  public isPassing(carId: string): boolean {
    return [...this.passing.keys()].some((k) => k.startsWith(`${carId} `));
  }

  /** Blockade barriers, as walls for cars and people */
  public colliders(): SolidBox[] {
    return this.all.filter((r) => r.kind === 'blockade').map((r) => {
      const hx = r.axis === 'x' ? r.half : BLOCKADE_DEPTH / 2, hz = r.axis === 'x' ? BLOCKADE_DEPTH / 2 : r.half;
      return { id: r.id, minX: r.x - hx, maxX: r.x + hx, minY: 0, maxY: BLOCKADE_HEIGHT, minZ: r.z - hz, maxZ: r.z + hz };
    });
  }

  /** Blockades as things street traffic stops short of, so lane cars queue behind the barrier line (#47) */
  public trafficBodies(): { pos: Vec3; vel: Vec3; radius: number }[] {
    const out: { pos: Vec3; vel: Vec3; radius: number }[] = [];
    for (const r of this.all) {
      if (r.kind !== 'blockade') continue;
      for (let u = -r.half + 1; u <= r.half - 1 + 1e-6; u += 2) {
        out.push({ pos: { x: r.axis === 'x' ? r.x + u : r.x, y: 0, z: r.axis === 'x' ? r.z : r.z + u }, vel: { x: 0, y: 0, z: 0 }, radius: 2.2 });
      }
    }
    return out;
  }

  /** A bot driver heading for a blockade brakes and stops a car's length short of it, instead of nosing into it */
  public holdShort<C extends { throttle: number; handbrake: boolean }>(v: VehicleState, cmd: C): C {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const nose = VEHICLE_ARCHETYPES[v.archetype].length / 2;
    for (const r of this.all) {
      if (r.kind !== 'blockade') continue;
      const dx = r.x - v.pos.x, dz = r.z - v.pos.z;
      const across = r.axis === 'x' ? -dx : -dz;
      if (Math.abs(across) > r.half + 1.5) continue;
      // distance to the barrier line along the way the car faces
      const toLine = r.axis === 'x' ? dz : dx;
      const facing = r.axis === 'x' ? fz : fx;
      const ahead = toLine * Math.sign(facing || 1);
      if (Math.abs(facing) < 0.3 || ahead < 0 || ahead - nose > HOLD_SHORT_M + Math.max(0, v.speed) * 0.6) continue;
      return { ...cmd, throttle: ahead - nose > HOLD_SHORT_M && v.speed < 2 ? Math.min(cmd.throttle, 0.3) : Math.min(cmd.throttle, v.speed > 0.5 ? -1 : 0), handbrake: ahead - nose <= HOLD_SHORT_M };
    }
    return cmd;
  }

  /**
   * A cruiser whose way (the points it drives through) crosses a blockade goes round the end of it instead (#47): first
   * beside the end, then straight past. Null when nothing is in its way.
   */
  public wayRound(v: VehicleState, way: readonly Point[], walls: () => readonly SolidBox[], terrain?: Heightfield): { aim: Point; speed: number; back?: boolean; wide?: boolean } | null {
    for (const r of this.all) {
      if (r.kind !== 'blockade') continue;
      // along: distance to the barrier line, positive ahead of it on the side the cruiser is on; across: from its middle
      const split = (p: Point) => (r.axis === 'x' ? { along: p.z - r.z, across: p.x - r.x } : { along: p.x - r.x, across: p.z - r.z });
      const key = `${v.id} ${r.id}`;
      const me = split(v.pos);
      const near = Math.sign(me.along) || 1;
      if (Math.abs(me.along) > PASS_FROM_M || Math.abs(me.across) > r.half + PASS_WIDE_M + 6) {
        this.passing.delete(key);
        this.backing.delete(key);
        continue;
      }
      let from = me, crosses = false;
      for (const p of way) {
        const to = split(p);
        if (Math.sign(to.along) !== near && Math.abs(to.along) > 0.1) {
          const t = from.along / (from.along - to.along || 1);
          crosses = Math.abs(from.across + (to.across - from.across) * t) < r.half + PASS_CLEAR_M;
          break;
        }
        from = to;
      }
      if (!crosses) {
        this.passing.delete(key);
        this.backing.delete(key);
        continue;
      }
      let lane = this.passing.get(key);
      if (lane === undefined) {
        const taken = (l: number) => Number([...this.passing].some(([k, x]) => x === l && k.endsWith(` ${r.id}`)));
        // The nearer one, unless another cruiser is on its way through it and the other is free
        [lane] = lanesRound(r, walls(), terrain).sort((a, b) => taken(a) - taken(b) || Math.abs(me.across - a) - Math.abs(me.across - b));
        if (lane === undefined) continue; // walled in on both sides: it waits like any other car
        this.passing.set(key, lane);
      }
      const lined = Math.abs(me.across - lane) < 1;
      const into = (r.axis === 'x' ? Math.cos(v.yaw) : Math.sin(v.yaw)) * -near > 0.3;
      if (!lined && into && Math.abs(me.along) < PASS_TIGHT_M && Math.abs(me.across) < r.half + 1) this.backing.add(key);
      else if (Math.abs(me.along) > PASS_ROOM_M) this.backing.delete(key);
      const onRoad = !lined && Math.abs(me.along) > PASS_CUT_M + 1 && Math.abs(me.across) < r.half;
      const across = onRoad ? Math.sign(lane) * Math.max(0, r.half - 2) : lane;
      const past = lined || Math.abs(me.along) < 6.5 && Math.abs(me.across) > r.half + 1;
      const along = past ? -near * 8 : near * (onRoad ? PASS_CUT_M - 2 : Math.min(8, Math.max(5.5, Math.abs(me.along) - 5)));
      return {
        aim: r.axis === 'x' ? { x: r.x + across, z: r.z + along } : { x: r.x + along, z: r.z + across },
        speed: lined ? PASS_SPEED : Math.max(PASS_SPEED, Math.abs(me.along) * 0.5),
        ...(this.backing.has(key) ? { back: true } : {}),
        // still far enough off to steer round the cars waiting at it
        ...(onRoad && Math.abs(me.along) > PASS_CUT_M + 8 ? { wide: true } : {}),
      };
    }
    return null;
  }

  /**
   * Where a pursuing cruiser aims: at Heat 2+ alongside your rear quarter, so the next touch is a PIT. Null when it
   * should just chase you (no car, too slow, too far, or it just tried).
   */
  public pursuitGoal(cruiser: VehicleState, localCar: VehicleState | null, heat: number, nowSec: number): Vec3 | null {
    if (cruiser.archetype !== 'police' || !localCar || heat < HEAT.pit) return null;
    if (Math.abs(localCar.speed) < PIT_MIN_SPEED || flat(cruiser.pos, localCar.pos) > PIT_RANGE_M) return null;
    if ((this.pitReadyAt.get(cruiser.id) ?? 0) > nowSec) return null;
    const fx = Math.sin(localCar.yaw), fz = Math.cos(localCar.yaw);
    const rx = Math.cos(localCar.yaw), rz = -Math.sin(localCar.yaw);
    const rel = { x: cruiser.pos.x - localCar.pos.x, z: cruiser.pos.z - localCar.pos.z };
    const side = rel.x * rx + rel.z * rz >= 0 ? 1 : -1;
    const back = VEHICLE_ARCHETYPES[localCar.archetype].length * 0.3;
    // Lead the car a little: aim where its rear quarter will be
    const lead = 0.35;
    return {
      x: localCar.pos.x - fx * back + rx * side * 1.2 + localCar.vel.x * lead,
      y: 0,
      z: localCar.pos.z - fz * back + rz * side * 1.2 + localCar.vel.z * lead,
    };
  }

  /**
   * A cruiser touching your rear quarter at Heat 2+ is a PIT: your car spins away from the side it was hit on.
   * Returns true when it was one.
   */
  public onCarHit(a: VehicleState, b: VehicleState, localCar: VehicleState | null, agents: readonly AgentState[], heat: number, nowSec: number): boolean {
    if (!localCar || heat < HEAT.pit || this.spin) return false;
    const cruiser = a === localCar ? b : b === localCar ? a : null;
    if (!cruiser || cruiser.archetype !== 'police') return false;
    const driver = agents.find((x) => x.id === cruiser.driverId);
    if (!driver?.isPolice || !driver.isBot) return false;
    if ((this.pitReadyAt.get(cruiser.id) ?? 0) > nowSec || Math.abs(localCar.speed) < PIT_MIN_SPEED) return false;
    const fx = Math.sin(localCar.yaw), fz = Math.cos(localCar.yaw);
    const rx = Math.cos(localCar.yaw), rz = -Math.sin(localCar.yaw);
    const rel = { x: cruiser.pos.x - localCar.pos.x, z: cruiser.pos.z - localCar.pos.z };
    const ahead = rel.x * fx + rel.z * fz;
    const side = rel.x * rx + rel.z * rz;
    // Behind the middle of your car and off to one side: its nose is on your rear quarter
    if (ahead > 0.4 || Math.abs(side) < 0.6) return false;
    this.pitReadyAt.set(cruiser.id, nowSec + T.pitCooldownSec);
    // Pushed at the back on the right, the tail swings left and the nose turns right (yaw grows: +yaw turns right)
    this.spin = { carId: localCar.id, untilSec: nowSec + T.pitSpinSec, rate: side > 0 ? T.pitSpinRate : -T.pitSpinRate };
    return true;
  }

  /** After a car's physics step: a PIT spins it out */
  public afterVehicleStep(v: VehicleState, dt: number): void {
    if (this.spin?.carId === v.id) {
      v.yaw += this.spin.rate * dt;
      const keep = Math.max(0, 1 - 1.6 * dt);
      v.vel.x *= keep;
      v.vel.z *= keep;
      v.speed *= keep;
    }
  }

  /**
   * Citywide Heat: officers in cruisers shoot on sight. Returns the drivers who fire this step; the caller checks
   * line of sight through `canSee` and resolves the shot.
   */
  public cruiserShooters(vehicles: readonly VehicleState[], agents: readonly AgentState[], local: AgentState, heat: number, nowSec: number, canSee: (cop: AgentState) => boolean): AgentState[] {
    if (heat < HEAT.citywide || !local.alive) return [];
    const out: AgentState[] = [];
    for (const v of vehicles) {
      if (v.archetype !== 'police' || v.disabled || !v.driverId) continue;
      const cop = agents.find((a) => a.id === v.driverId);
      if (!cop?.isPolice || !cop.isBot || !cop.alive) continue;
      if (flat(v.pos, local.pos) > T.cruiserShotRangeM || (this.shotReadyAt.get(cop.id) ?? 0) > nowSec) continue;
      if (!canSee(cop)) continue;
      this.shotReadyAt.set(cop.id, nowSec + T.cruiserShotEverySec);
      out.push(cop);
    }
    return out;
  }
}
