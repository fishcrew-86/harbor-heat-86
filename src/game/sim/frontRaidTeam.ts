import type { AgentState, CareerEconomyState, CityConfig, FrontBusinessDef, Vec3, VehicleState } from '../data/types';
import { RAID_GETAWAY_M, loseFrontRaid, winFrontRaid } from '../modes/frontRaid';
import { saveCareerToStorage } from '../modes/economy';
import { stepAgentOnFoot } from './agentPhysics';
import { reachAhead, type DoorState } from './doors';
import { roadRoute, steerToward, type BotDriveCommand } from './botAI';
import { normalizeAngle, type SolidBox } from './math';

/**
 * The police side of a Front Raid (#517): a cruiser drives to the Front, two officers get out and walk in, and one
 * works on the safe. The safe timer only runs while an officer is there; if they're downed the other carries on.
 * When the raid is over, whoever is still standing walks back out and drives off.
 *
 * Where they park and walk is map data: the Front's Site has a `raid_curb` node (approach = the way in by road) and a
 * `raid_safe` node (approach = the same way in, then the walk from the curb to the safe). simulation.ts calls `drive` for the cruiser, `step` once a tick
 * and `clear` on a reset.
 */

export const RAID_CREW_PREFIX = 'raid_';
/** Officers and the cruiser of a Front Raid: the precinct leaves them alone (they go home on their own) */
export const isRaidCrew = (id: string): boolean => id.startsWith(RAID_CREW_PREFIX);

type Point = { x: number; z: number };
const distXZ = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
type PushEvent = (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void;

/** The cruiser sets off about this far from the Front, by air */
const START_M = { min: 70, best: 100, max: 160 };
/** Drive speeds (m/s): on the road, and over the last metres onto the forecourt */
const ROAD_SPEED = 13;
const PARK_SPEED = 4;
const LOOK_AHEAD = 12;
/** Parked when this close, or when slow and nearly there */
const PARKED_M = 2.8;
/** Taking longer than this to get there (stuck in traffic, say), the cruiser is put at the curb when nobody's looking */
const LATE_SEC = 45;
/** Close enough to a waypoint to head for the next one; the last one is the spot itself */
const WAYPOINT_M = 0.55;
const SPOT_M = 0.15;
/** A purposeful walk, a little slower than the player's */
const WALK_K = 0.75;
/** Turn rate on foot (rad/s) */
const TURN_RATE = 8;
/** No progress for this long on foot: skip to the next waypoint */
const STUCK_SEC = 3;
/** Gone for good once out of sight and this far away, or after this long */
const UNSEEN_M = 60;
const LEAVE_MAX_SEC = 90;
/** Metres an officer walks in a second, turns and the door included */
const WALK_MPS = 3.8;
/** Metres left to the curb and the speed from there on, nearest first: how `drive` slows the cruiser down */
const APPROACH: [number, number][] = [[14, PARK_SPEED], [35, PARK_SPEED * 2], [Infinity, ROAD_SPEED]];

export interface RaidPlan {
  curb: Point & { y: number; yaw: number };
  /** By road to the curb: where the forecourt meets the street, then the curb */
  roadIn: Point[];
  /** On foot from the curb to the safe; the last point is where the officer stands */
  walkIn: Point[];
  safeYaw: number;
}

/** Where a raid on this Front parks and walks, from its Site */
export function raidPlan(city: CityConfig, front: FrontBusinessDef): RaidPlan | null {
  const site = city.sites.find((s) => s.id === front.buildingId);
  const curb = site?.nodes.raid_curb;
  const safe = site?.nodes.raid_safe;
  if (!curb || !safe) return null;
  const flat = (p: { x: number; z: number }): Point => ({ x: p.x, z: p.z });
  return {
    curb: { x: curb.x, y: curb.baseY, z: curb.z, yaw: curb.yaw },
    roadIn: [...(curb.approach?.via ?? []).map(flat), flat(curb)],
    // the safe's approach is the whole way from the road (so verify:spatial checks the walk too): walk from the curb on
    walkIn: fromNearest([...(safe.approach?.via ?? []).map(flat), flat(safe)], curb),
    safeYaw: safe.yaw,
  };
}

export interface RaidWorld {
  city: CityConfig;
  career: CareerEconomyState;
  local: AgentState;
  agents: readonly AgentState[];
  vehicles: readonly VehicleState[];
  colliders: SolidBox[];
  /** The Front's door: officers push it open as they come to it, as a person does */
  doors: readonly DoorState[];
  /** In front of the player with nothing in the way */
  inView: (p: Vec3) => boolean;
  /** Where a friend would see something come or go */
  friendSees: (p: Vec3) => boolean;
  /** A line for the friends in town */
  tellFriends: (text: string) => void;
  /** A police cruiser at this spot */
  spawnCruiser: (id: string, at: Vec3 & { yaw: number }) => VehicleState;
  removeVehicle: (v: VehicleState) => void;
  addAgent: (a: AgentState) => void;
  removeAgent: (a: AgentState) => void;
  push: PushEvent;
  addHeat: (amount: number, reason: string) => void;
}

interface Officer {
  id: string;
  /** riding: in the cruiser; walk: on the way in; post: where they stand; out: walking back to the cruiser */
  mode: 'riding' | 'walk' | 'post' | 'out';
  path: Point[];
  next: number;
  /** works on the safe (0) or keeps watch beside them (1) */
  role: 0 | 1;
  stuck: number;
  last: Point;
  down: boolean;
  /** Seconds before they set off (the second officer follows half a step behind), or stand at the car door getting in */
  wait?: number;
}

interface Team {
  frontId: string;
  plan: RaidPlan;
  /** The officers' ways in, side by side so the two never stack up: the first ends at the safe, the second beside it */
  lead: Point[];
  side: Point[];
  /** Null once a player has driven off in it: from then on it's just their car */
  carId: string | null;
  /** in: driving there; parked; away: driving off */
  car: 'in' | 'parked' | 'away';
  officers: Officer[];
  sec: number;
  /** Set once the raid is over: everyone left goes home */
  leaving: boolean;
  leaveSec: number;
  start: Point;
  /** Metres of road left to the curb */
  roadLeft: number;
}

let serial = 0;

export class FrontRaidTeam {
  private team: Team | null = null;
  /** What the police took from each Front's safe in its last raid, for the counter to show */
  public readonly seized = new Map<string, number>();
  /** Officers a friend took down, and who */
  private readonly downedBy = new Map<string, string>();

  /** The raid team's agent ids, for tests and tools */
  public get officerIds(): string[] {
    return this.team?.officers.map((o) => o.id) ?? [];
  }

  public get carId(): string | null {
    return this.team?.carId ?? null;
  }

  /** Forget everyone, and what was taken (the world was rebuilt) */
  public clear(): void {
    this.team = null;
    this.seized.clear();
    this.downedBy.clear();
  }

  /** A friend's bullets or bat took this officer down */
  public creditFriend(officerId: string, friend: string): void {
    if (this.officerIds.includes(officerId)) this.downedBy.set(officerId, friend);
  }

  /** The cruiser's driving, while it belongs to a raid; undefined for every other car */
  public drive(city: CityConfig, v: VehicleState): BotDriveCommand | undefined {
    const t = this.team;
    if (!t || v.id !== t.carId) return undefined;
    if (t.car === 'parked') return { throttle: 0, steer: 0, handbrake: true, shiftUp: false, shiftDown: false, recover: false };
    const goal = t.car === 'in' ? t.plan.curb : t.start;
    const lastLeg = t.car === 'in' ? t.plan.roadIn : [t.start];
    const near = distXZ(v.pos, goal);
    if (t.car === 'in' && near < 14) t.roadLeft = near;
    if (t.car === 'in' && near < 14) return paced(v, steerToward(v, goal, PARK_SPEED), PARK_SPEED);
    const route = [...roadRoute(city, v.pos, { x: lastLeg[0].x, y: 0, z: lastLeg[0].z }), ...lastLeg];
    if (t.car === 'in') t.roadLeft = lengthOf(route);
    const speed = t.car === 'in' && near < 35 ? PARK_SPEED * 2 : ROAD_SPEED;
    return paced(v, steerToward(v, aimAlong(route, v.pos), speed), speed);
  }

  /**
   * The owner is back after `awaySec` out of the game. The police carried on without them: they are that much further
   * along, or they have been in the safe and are gone.
   */
  public catchUp(city: CityConfig, career: CareerEconomyState, awaySec: number, push: PushEvent): void {
    const raid = career.activeRaid;
    if (!raid) return;
    const front = city.frontBusinesses.find((f) => f.id === raid.frontId);
    const plan = front && career.ownedFrontIds.includes(front.id) ? raidPlan(city, front) : null;
    if (!raid.active || !plan) {
      career.activeRaid = null; // a Front that's gone from the map: its cash went back to the player on loading
      return;
    }
    const walk = lengthOf(plan.walkIn) / WALK_MPS;
    // a save from before `toSafeSec` only has the stage
    const toSafe = raid.stage === 'at_safe' ? 0 : raid.toSafeSec ?? walk + (raid.stage === 'inside' ? 0 : driveSec(START_M.best));
    if (awaySec >= toSafe + raid.timeRemainingSec) {
      this.seized.set(raid.frontId, loseFrontRaid(career, push));
      return;
    }
    if (awaySec < toSafe) {
      raid.toSafeSec = toSafe - awaySec;
      if (raid.toSafeSec <= walk) raid.stage = 'inside';
    } else {
      raid.toSafeSec = 0;
      raid.stage = 'at_safe';
      raid.timeRemainingSec -= awaySec - toSafe;
    }
  }

  public step(w: RaidWorld, dt: number): void {
    const raid = w.career.activeRaid;
    const front = raid?.active ? w.city.frontBusinesses.find((f) => f.id === raid.frontId) : undefined;
    let t = this.team;
    if (t && (!raid || !front || t.frontId !== front.id) && !t.leaving) this.leave(w);
    t = this.team;
    if (!t && raid && front) t = this.team = this.spawn(w, front);
    if (!t) return;
    t.sec += dt;
    let car = w.vehicles.find((v) => v.id === t!.carId);
    if (car?.driverId && !t.officers.some((o) => o.id === car!.driverId)) {
      this.loseCar(w, t, car);
      car = undefined;
    }
    const agent = (o: Officer) => w.agents.find((a) => a.id === o.id);

    // officers downed since the last tick
    for (const o of t.officers) {
      const a = agent(o);
      if (!o.down && (!a || !a.alive)) {
        o.down = true;
        const friend = this.downedBy.get(o.id);
        if (!t.leaving && friend) w.push(`${friend} took down a raiding officer!`, 'success');
        else if (!t.leaving) w.addHeat(1, 'You took down a raiding officer!');
        if (car?.driverId === o.id) car.driverId = null;
      }
    }

    if (t.car === 'in' && car) {
      const late = t.sec > LATE_SEC && !seen(w, car.pos) && !seen(w, t.plan.curb);
      if (late) Object.assign(car, { pos: { ...t.plan.curb }, yaw: t.plan.curb.yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      const there = distXZ(car.pos, t.plan.curb) < PARKED_M || (distXZ(car.pos, t.plan.curb) < 8 && Math.abs(car.speed) < 0.6 && t.sec > 3);
      if (there || late || car.disabled || !car.driverId) this.getOut(w, t, car);
    }

    for (const o of t.officers) {
      const a = agent(o);
      if (!a || o.down || o.mode === 'riding') continue;
      if ((o.mode === 'walk' || o.mode === 'out') && (o.wait ?? 0) > 0) {
        o.wait = (o.wait ?? 0) - dt;
        a.vel = { x: 0, y: 0, z: 0 };
        if (o.mode === 'out' && car && o.next >= o.path.length) a.yaw = turn(a.yaw, Math.atan2(car.pos.x - a.pos.x, car.pos.z - a.pos.z), TURN_RATE * dt);
      } else if (o.mode === 'walk' || o.mode === 'out') {
        const done = this.walk(w, o, a, dt);
        if (done && o.mode === 'walk') o.mode = 'post';
        else if (done && o.mode === 'out' && o.wait === undefined) o.wait = BOARD_SEC; // opening the door, getting in
        else if (done && o.mode === 'out') this.getIn(t, o, a, car);
      } else {
        a.vel = { x: 0, y: 0, z: 0 };
        if (o.role === 0) a.yaw = turn(a.yaw, t.plan.safeYaw, TURN_RATE * dt);
      }
    }

    if (!t.leaving && raid && front) this.stepRaid(w, t, front, dt);
    else this.stepLeaving(w, t, car, dt);
  }

  private stepRaid(w: RaidWorld, t: Team, front: FrontBusinessDef, dt: number): void {
    const raid = w.career.activeRaid!;
    const standing = t.officers.filter((o) => !o.down);
    if (!standing.length) {
      winFrontRaid(w.career, 'officers', w.push);
      w.tellFriends(`${w.local.name}'s ${front.name} is safe: the raiding officers are down.`);
      saveCareerToStorage(w.career);
      return this.leave(w);
    }
    // the officer at the safe is down: the one keeping watch carries on
    if (!standing.some((o) => o.role === 0)) {
      const next = standing[0];
      next.role = 0;
      const a = w.agents.find((x) => x.id === next.id);
      const path = a ? fromNearest(t.plan.walkIn, a.pos) : [...t.plan.walkIn];
      if (next.mode === 'post') this.sendTo(w, next, path);
      else if (next.mode === 'walk') this.sendTo(w, next, path);
      w.push(`Another officer is going for the safe at ${front.name}.`, 'alert');
    }
    const atSafe = standing.some((o) => o.role === 0 && o.mode === 'post');
    const stage = atSafe ? 'at_safe' : t.car === 'in' ? 'coming' : raid.stage === 'at_safe' ? 'at_safe' : 'inside';
    if (stage !== raid.stage) {
      if (stage === 'inside') w.push(`POLICE AT ${front.name.toUpperCase()}: they're going in for the safe.`, 'alert');
      if (stage === 'at_safe' && raid.stage !== 'at_safe') w.push(`AN OFFICER IS AT THE SAFE in ${front.name}: stop them before the timer runs out.`, 'alert');
      raid.stage = stage;
    }
    raid.working = atSafe;
    raid.toSafeSec = atSafe ? 0 : this.secToSafe(w, t);
    if (standing.length < 2) raid.officersLeft = standing.length;
    if (atSafe) raid.timeRemainingSec = Math.max(0, raid.timeRemainingSec - dt);
    if (raid.emptied && distXZ(w.local.pos, front) > RAID_GETAWAY_M) {
      winFrontRaid(w.career, 'getaway', w.push);
      w.tellFriends(`${w.local.name} got the cash out of ${front.name}. The raid is over.`);
      saveCareerToStorage(w.career);
      return this.leave(w);
    }
    if (atSafe && raid.timeRemainingSec <= 0) {
      const took = loseFrontRaid(w.career, w.push);
      this.seized.set(front.id, took);
      w.tellFriends(`The police opened the safe at ${w.local.name}'s ${front.name}${took > 0 ? ' and took the cash' : ' and found it empty'}.`);
      saveCareerToStorage(w.career);
      this.leave(w);
    }
  }

  /** How long until the officer going for the safe is there */
  private secToSafe(w: RaidWorld, t: Team): number {
    const lead = t.officers.find((o) => o.role === 0 && !o.down);
    const a = lead && w.agents.find((x) => x.id === lead.id);
    if (!lead || !a) return 0;
    if (lead.mode === 'riding') return driveSec(t.roadLeft) + lengthOf(t.lead) / WALK_MPS;
    return lengthOf([a.pos, ...lead.path.slice(lead.next)]) / WALK_MPS;
  }

  private stepLeaving(w: RaidWorld, t: Team, car: VehicleState | undefined, dt: number): void {
    t.leaveSec += dt;
    const unseen = (p: Vec3) => distXZ(p, w.local.pos) > UNSEEN_M && !seen(w, p);
    for (const o of t.officers) {
      const a = w.agents.find((x) => x.id === o.id);
      if (!a) continue;
      // the living walk out and drive off; the downed are taken away once nobody is looking
      const gone = o.down ? unseen(a.pos) || t.leaveSec > LEAVE_MAX_SEC
        : o.mode === 'riding' ? t.car === 'away' && !!car && unseen(car.pos) : t.leaveSec > LEAVE_MAX_SEC * 2;
      if (gone) w.removeAgent(a);
    }
    const inCar = t.officers.filter((o) => !o.down && o.mode === 'riding').length;
    const onFoot = t.officers.filter((o) => !o.down && o.mode !== 'riding' && w.agents.some((a) => a.id === o.id)).length;
    if (car && t.car !== 'away' && onFoot === 0 && inCar > 0) t.car = 'away';
    const carGone = !car || ((t.car === 'away' || inCar === 0) && unseen(car.pos) && onFoot === 0) || t.leaveSec > LEAVE_MAX_SEC * 2;
    if (carGone && t.officers.every((o) => !w.agents.some((a) => a.id === o.id))) {
      // a player's goods in its trunk: the cruiser is left where it stands
      if (car?.trunkSlots.length) Object.assign(car, { driverId: null, ownerId: null, sirenActive: false });
      else if (car) w.removeVehicle(car);
      this.team = null;
      this.downedBy.clear();
    }
  }

  /** A player drove off in the cruiser: it's theirs, and anyone still sitting in it is out on the street */
  private loseCar(w: RaidWorld, t: Team, car: VehicleState): void {
    t.carId = null;
    for (const o of t.officers) {
      const a = w.agents.find((x) => x.id === o.id);
      if (!a || o.down || a.vehicleId !== car.id) continue;
      a.vehicleId = null;
      a.pos = { ...doorSpot(car, o.role), y: car.pos.y };
      o.mode = 'post';
    }
  }

  /** The raid is over (or gone): officers walk back out to the cruiser and it drives off */
  private leave(w: RaidWorld): void {
    const t = this.team;
    if (!t || t.leaving) return;
    t.leaving = true;
    t.leaveSec = 0;
    for (const o of t.officers) {
      const a = w.agents.find((x) => x.id === o.id);
      if (!a || o.down || o.mode === 'riding') continue;
      // back the way they came, from the nearest point of it (nobody walks back to the safe first), to the cruiser
      const car = w.vehicles.find((v) => v.id === t.carId);
      const way = o.role === 0 ? t.lead : t.side;
      this.sendTo(w, o, [...fromNearest([...way.slice(1)].reverse(), a.pos), car ? doorSpot(car, o.role) : way[0]], 'out');
    }
    const car = w.vehicles.find((v) => v.id === t.carId);
    if (car && t.car === 'in' && t.officers.some((o) => o.mode === 'riding' && !o.down)) t.car = 'away';
  }

  private sendTo(w: RaidWorld, o: Officer, path: Point[], mode: Officer['mode'] = 'walk'): void {
    const a = w.agents.find((x) => x.id === o.id);
    o.mode = mode;
    o.path = path;
    o.next = 0;
    o.stuck = 0;
    o.wait = undefined;
    if (a) o.last = { x: a.pos.x, z: a.pos.z };
  }

  /** One step along the officer's path. True once they stand on its last point. */
  private walk(w: RaidWorld, o: Officer, a: AgentState, dt: number): boolean {
    const end = o.path.length - 1;
    if (o.next > end) return true;
    const target = o.path[o.next];
    const d = distXZ(a.pos, target);
    const last = o.next === end;
    if (d < (last ? SPOT_M : WAYPOINT_M)) {
      o.next++;
      o.stuck = 0;
      if (o.next > end) {
        a.vel = { x: 0, y: 0, z: 0 };
        return true;
      }
      return false;
    }
    const want = Math.atan2(target.x - a.pos.x, target.z - a.pos.z);
    a.yaw = turn(a.yaw, want, TURN_RATE * dt);
    const facing = Math.cos(normalizeAngle(want - a.yaw));
    const slow = last && d < 1.2 ? 0.45 : 1;
    reachAhead(w.doors, a.pos, a.vel, dt);
    stepAgentOnFoot(a, { throttle: Math.max(0, facing) * slow * WALK_K, steer: 0, strafe: 0, lookDeltaX: 0, lookDeltaY: 0, sprint: false }, w.city, w.colliders, dt);
    // stuck on a corner or a person: try the next point, and past the last one just stand there
    if (distXZ(a.pos, o.last) > 0.3) {
      o.last = { x: a.pos.x, z: a.pos.z };
      o.stuck = 0;
    } else if ((o.stuck += dt) > STUCK_SEC) {
      o.stuck = 0;
      if (!seen(w, { x: target.x, y: a.pos.y, z: target.z })) a.pos = { x: target.x, y: a.pos.y, z: target.z };
      o.next++;
    }
    return false;
  }

  private getOut(w: RaidWorld, t: Team, car: VehicleState): void {
    t.car = 'parked';
    car.driverId = null;
    car.sirenActive = true;
    t.officers.forEach((o) => {
      const a = w.agents.find((x) => x.id === o.id);
      if (!a || o.down || o.mode !== 'riding') return;
      a.vehicleId = null;
      a.pos = { ...doorSpot(car, o.role), y: car.pos.y };
      a.vel = { x: 0, y: 0, z: 0 };
      a.grounded = true;
      a.botState = 'raid';
      this.sendTo(w, o, [...(o.role === 0 ? t.lead : t.side).slice(1)]);
      if (o.role === 1) o.wait = FOLLOW_SEC;
    });
  }

  private getIn(t: Team, o: Officer, a: AgentState, car: VehicleState | undefined): void {
    if (!car || car.disabled) {
      o.mode = 'post';
      return;
    }
    o.mode = 'riding';
    a.vehicleId = car.id;
    a.pos = { ...car.pos };
    if (!car.driverId) car.driverId = a.id;
  }

  private spawn(w: RaidWorld, front: FrontBusinessDef): Team | null {
    const plan = raidPlan(w.city, front);
    const raid = w.career.activeRaid!;
    if (!plan) return null;
    // a cruiser a player took from an earlier raid keeps its id, also over a reload
    do serial++; while (w.vehicles.some((v) => v.id === `${RAID_CREW_PREFIX}cruiser_${serial}`));
    const n = serial;
    // already there in a reloaded raid: parked at the curb, officers in place
    const there = raid.stage === 'inside' || raid.stage === 'at_safe';
    // where they come from, and drive back to when it's over
    const start = startPoint(w, plan);
    const ways = sideBySide(plan, w.colliders);
    const route = [start, ...roadRoute(w.city, { x: start.x, y: 0, z: start.z }, { x: plan.roadIn[0].x, y: 0, z: plan.roadIn[0].z }), ...plan.roadIn];
    // a reloaded raid whose cruiser was under way: as far from the curb as it was
    const from = raid.toSafeSec === undefined || there ? start : lastMetres(route, driveMetres(raid.toSafeSec - lengthOf(ways.lead) / WALK_MPS))[0];
    const carId = `${RAID_CREW_PREFIX}cruiser_${n}`;
    const car = w.spawnCruiser(carId, there ? plan.curb : { x: from.x, y: 0, z: from.z, yaw: Math.atan2(plan.curb.x - from.x, plan.curb.z - from.z) });
    car.sirenActive = true;
    const t: Team = {
      frontId: front.id, plan, ...ways, carId, car: 'in', officers: [], sec: 0, leaving: false, leaveSec: 0,
      start: { x: start.x, z: start.z }, roadLeft: distXZ(from, plan.curb),
    };
    for (const role of ([0, 1] as const).slice(0, raid.officersLeft)) {
      const id = `${RAID_CREW_PREFIX}officer_${n}_${role}`;
      w.addAgent(officerAgent(id, role === 0 ? 'Raid Officer Kowalski' : 'Raid Officer Reyes', car));
      t.officers.push({ id, mode: 'riding', path: [], next: 0, role, stuck: 0, last: { x: car.pos.x, z: car.pos.z }, down: false });
    }
    car.driverId = t.officers[0].id;
    car.ownerId = t.officers[0].id;
    if (raid.stage === 'coming') w.tellFriends(`Police are on their way to raid ${w.local.name}'s ${front.name}. Two officers are after the safe.`);
    if (there) {
      this.getOut(w, t, car);
      if (raid.stage === 'at_safe') {
        for (const o of t.officers) {
          const a = w.agents.find((x) => x.id === o.id)!;
          const way = o.role === 0 ? t.lead : t.side;
          const spot = way[way.length - 1];
          a.pos = { x: spot.x, y: plan.curb.y, z: spot.z };
          a.yaw = plan.safeYaw;
          o.mode = 'post';
        }
      } else if (raid.toSafeSec !== undefined) {
        // on their way in: each as far from the safe as they were
        for (const o of t.officers) {
          const a = w.agents.find((x) => x.id === o.id)!;
          const way = [{ x: a.pos.x, z: a.pos.z }, ...o.path];
          const [at, ...rest] = lastMetres(way, raid.toSafeSec * WALK_MPS);
          if (rest.length === way.length - 1) continue; // still at the cruiser
          a.pos = { x: at.x, y: a.pos.y, z: at.z };
          a.yaw = Math.atan2(rest[0].x - at.x, rest[0].z - at.z);
          this.sendTo(w, o, rest);
        }
      }
    }
    return t;
  }
}

/** Whether the player or a friend would see something come, go or jump at a spot */
const seen = (w: RaidWorld, p: Vec3): boolean => w.inView(p) || w.friendSees(p);

/** Beside the driver's door (role 0) or the passenger's (role 1) */
function doorSpot(car: VehicleState, role: 0 | 1): Point {
  const side = role === 0 ? 1.6 : -1.6;
  return { x: car.pos.x + Math.cos(car.yaw) * side, z: car.pos.z - Math.sin(car.yaw) * side };
}

function officerAgent(id: string, name: string, car: VehicleState): AgentState {
  return {
    id, name, isLocal: false, isBot: true, isPolice: true, isFleetDriver: false, gang: null,
    suitColor: 0x1e3a8a, tieColor: 0x93c5fd,
    pos: { ...car.pos }, vel: { x: 0, y: 0, z: 0 }, yaw: car.yaw, pitch: 0, vehicleId: car.id,
    slots: [null, null, null], activeSlot: 0,
    utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
    masked: false, insideBuildingId: null, health: 100, alive: true, shootCooldown: 0,
    botState: 'raid', botHostileToLocal: false, walkPhase: 0,
  };
}

/** A street corner some way off and out of the player's sight, so the cruiser is seen driving up, not appearing */
function startPoint(w: RaidWorld, plan: RaidPlan): Point {
  const nodes = w.city.roadGraph.filter((n) => n.zone === 'city');
  const score = (n: Point) => {
    const d = distXZ(n, plan.curb);
    const off = d < START_M.min || d > START_M.max ? 1000 : 0;
    const watched = seen(w, { x: n.x, y: 0, z: n.z }) || distXZ(n, w.local.pos) < 30 ? 200 : 0;
    return off + watched + Math.abs(d - START_M.best);
  };
  return [...nodes].sort((a, b) => score(a) - score(b))[0] ?? plan.roadIn[0];
}

/** Brakes when going faster than it wants to: a cruiser pulling up shouldn't coast into the shop */
function paced(v: VehicleState, cmd: BotDriveCommand, speed: number): BotDriveCommand {
  return v.speed > speed + 1.5 ? { ...cmd, throttle: -0.8 } : cmd;
}

/** How long the second officer waits before following the first in, so the two read as two: about half a step */
const FOLLOW_SEC = 0.35;
/** How long an officer stands at the cruiser's door getting in */
const BOARD_SEC = 0.9;

/** How far to the side each officer walks, tried widest first while there is room: the two keep to opposite sides */
const BESIDE_M = [0.95, 0.7, 0.45, 0.3, 0.15, 0];
const LEAD_M = [0.45, 0.3, 0.15, 0];
/** Room an officer needs round a point */
const BODY_M = 0.4;

const clearOf = (p: Point, boxes: readonly SolidBox[]): boolean =>
  !boxes.some((b) => b.maxY > 0.3 && b.minY < 1.8 && p.x > b.minX - BODY_M && p.x < b.maxX + BODY_M && p.z > b.minZ - BODY_M && p.z < b.maxZ + BODY_M);

/**
 * The two officers' ways in, side by side instead of single file: the walk moved to opposite sides wherever there's
 * room. The first ends on the safe spot itself, the second beside it rather than behind.
 */
function sideBySide(plan: RaidPlan, boxes: readonly SolidBox[]): { lead: Point[]; side: Point[] } {
  const path = plan.walkIn;
  const lead: Point[] = [path[0]], side: Point[] = [path[0]];
  let sign = 1;
  const shift = (p: Point, nx: number, nz: number, widths: number[], prefer: number, fixed: boolean): [Point, number] => {
    for (const m of widths) for (const sg of fixed ? [prefer] : [prefer, -prefer]) {
      const q = { x: p.x + nx * m * sg, z: p.z + nz * m * sg };
      if (m === 0 || clearOf(q, boxes)) return [q, sg];
    }
    return [p, prefer];
  };
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i + 1], p = path[i];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    const [q, sg] = shift(p, dz / len, -dx / len, BESIDE_M, sign, false);
    sign = sg;
    side.push(q);
    lead.push(shift(p, dz / len, -dx / len, LEAD_M, -sign, true)[0]);
  }
  const safe = path[path.length - 1];
  lead.push(safe);
  side.push(shift(safe, Math.cos(plan.safeYaw), -Math.sin(plan.safeYaw), BESIDE_M, sign, false)[0]);
  return { lead, side };
}

const lengthOf = (path: readonly Point[]): number => path.reduce((sum, p, i) => sum + (i ? distXZ(path[i - 1], p) : 0), 0);

/** The last `metres` of a path: where that starts, then the points still ahead. The whole path when it's shorter. */
function lastMetres(path: readonly Point[], metres: number): Point[] {
  let left = Math.max(0.01, metres);
  for (let i = path.length - 1; i > 0; i--) {
    const a = path[i - 1], b = path[i], d = distXZ(a, b);
    if (d >= left) return [{ x: b.x + ((a.x - b.x) * left) / d, z: b.z + ((a.z - b.z) * left) / d }, ...path.slice(i)];
    left -= d;
  }
  return [...path];
}

/** How long the cruiser takes over its last `metres` to the curb */
function driveSec(metres: number): number {
  let sec = 0, from = 0;
  for (const [to, speed] of APPROACH) {
    sec += Math.max(0, Math.min(metres, to) - from) / speed;
    from = to;
  }
  return sec;
}

/** The other way round: how far from the curb it is, that long before it gets there */
function driveMetres(sec: number): number {
  let left = Math.max(0, sec), from = 0;
  for (const [to, speed] of APPROACH) {
    if (left <= (to - from) / speed) return from + left * speed;
    left -= (to - from) / speed;
    from = to;
  }
  return from;
}

/** The rest of a path from the point on it nearest to `pos` */
function fromNearest(path: Point[], pos: Point): Point[] {
  let from = 0;
  path.forEach((p, i) => { if (distXZ(pos, p) < distXZ(pos, path[from])) from = i; });
  return path.slice(from);
}

function turn(from: number, to: number, maxStep: number): number {
  const d = normalizeAngle(to - from);
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}

/** The point LOOK_AHEAD metres along a route */
function aimAlong(route: Point[], pos: Point): Point {
  let from = route[0], left = LOOK_AHEAD - Math.hypot(from.x - pos.x, from.z - pos.z);
  for (const to of route) {
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    if (left <= 0) break;
    if (d > left) return { x: from.x + ((to.x - from.x) * left) / d, z: from.z + ((to.z - from.z) * left) / d };
    left -= d;
    from = to;
  }
  return from;
}
