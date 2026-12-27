import { CIVILIAN_TUNING as TUNING } from '../data/civilianConfig';
import type { AgentState, Vec3 } from '../data/types';
import { runOver, vehicleContact } from './civilianHits';
import type { CarBody } from './propCollision';
import { hipCentre, makeRagdoll, pushRagdoll, standingPoints, stepRagdoll, type Pose, type Ragdoll, type RagdollWorld } from './ragdoll';

/**
 * The bodies of killed police officers, gang members and Gem Exchange crew (#676). A body is a thing of its own: the
 * agent it came from stays dead, and may come back to duty elsewhere while the body still lies here. Nothing in the
 * rules looks at bodies, they are only there to be seen.
 */
export interface BotBody {
  id: string;
  agentId: string;
  /** The agent as they died, for drawing them */
  look: AgentState;
  /** The ground under the hips */
  pos: Vec3;
  ragdoll: Ragdoll;
  /** Shot at the wheel: they drop out beside the car */
  fromCar: boolean;
  /** 1 = solid, 0 = gone */
  fade: number;
  fading: boolean;
  age: number;
}

interface Blow { point: Vec3; dv: Vec3; age: number }

/** Where the joints of `createAgentRig` are on someone standing, in JOINTS order: across (left is +x), up, forward */
export const AGENT_STANDING: Pose = [
  [0, 1.63, 0], [0, 1.458, 0], [0, 1.17, 0.02], [0.261, 1.35, 0], [-0.261, 1.35, 0], [0.261, 1.049, -0.02], [-0.261, 1.049, -0.02],
  [0.261, 0.756, 0.02], [-0.261, 0.756, 0.02], [0.099, 0.774, 0], [-0.099, 0.774, 0], [0.099, 0.396, 0.02], [-0.099, 0.396, 0.02],
  [0.099, 0.07, 0], [-0.099, 0.07, 0],
];
/** The same person sitting at the wheel */
const AGENT_SEATED: Pose = AGENT_STANDING.map(([x, y, z], i) =>
  i < 7 || i === 9 || i === 10 ? [x, y - 0.3, z] : i < 9 ? [x, 0.62, 0.22] : i < 13 ? [x, 0.45, 0.38] : [x, 0.13, 0.42]);
const BLOW_SEC = 1; // a friend's kill reaches this game a little after the shot
const CHECK_SEC = 0.5; // how often bodies look for a chance to go unseen
const SLUMP = 0.5; // radians a driver already leans out of the door
const DOOR_AHEAD = 0.4; // m from the middle of a car forward to its front seats
const TOPPLE = 1.5; // m/s
const SETTLE_STEPS = 180;

export class BotBodies {
  readonly bodies: BotBody[] = [];
  private readonly standing = new Set<string>();
  private readonly dealtWith = new Set<string>();
  private readonly blows = new Map<string, Blow>();
  private seq = 0;
  private checkIn = 0;

  clear(): void {
    this.bodies.length = 0;
    this.standing.clear();
    this.dealtWith.clear();
    this.blows.clear();
  }

  /** The latest shot that hit someone, which shoves the body if they die of it */
  struck(agentId: string, point: Vec3, dir: Vec3): void {
    this.blows.set(agentId, { point: { ...point }, dv: { x: dir.x * TUNING.shotPush, y: 0, z: dir.z * TUNING.shotPush }, age: 0 });
  }

  /** Anyone who died since the last step falls. `world` is only asked for when there is a body to move. */
  step(dt: number, agents: readonly AgentState[], world: () => RagdollWorld, seen: (p: Vec3) => boolean): void {
    for (const [id, blow] of this.blows) if ((blow.age += dt) > BLOW_SEC) this.blows.delete(id);
    let around: RagdollWorld | undefined;
    for (const a of agents) {
      if (!a.isBot) continue;
      if (a.alive) {
        this.standing.add(a.id);
        this.dealtWith.delete(a.id);
        continue;
      }
      if (this.dealtWith.has(a.id) || a.vehicleId) continue;
      this.dealtWith.add(a.id);
      const fell = this.standing.delete(a.id);
      // a guard who was down before this player came near is already lying there
      if (fell || a.storeCrew) this.fall(a, (around ??= world()), fell ? 0 : SETTLE_STEPS, dt);
    }
    if (!this.bodies.length) return;
    around ??= world();
    for (const b of this.bodies) this.move(b, around, dt);
    this.clearAway(dt, seen);
  }

  private fall(a: AgentState, world: RagdollWorld, settle: number, dt: number): void {
    const car = world.cars.find((c) => aboard(c, a.pos));
    const side = car && freeSide(car, world);
    const pos = side ? side.pos : { ...a.pos };
    const points = standingPoints(pos, a.yaw, 1, side ? AGENT_SEATED : AGENT_STANDING);
    if (side) for (const p of points) {
      const up = p.y - pos.y;
      p.x += side.out.x * up * Math.sin(SLUMP);
      p.z += side.out.z * up * Math.sin(SLUMP);
      p.y = pos.y + up * Math.cos(SLUMP);
    }
    const ragdoll = makeRagdoll(points, a.vel);
    const blow = this.blows.get(a.id);
    this.blows.delete(a.id);
    // without a shot to go by they still topple backwards, instead of folding up on the spot
    const { point, dv } = blow ?? { point: points[0], dv: { x: -Math.sin(a.yaw) * TOPPLE, y: 0, z: -Math.cos(a.yaw) * TOPPLE } };
    if (side) pushRagdoll(ragdoll, points[1], { x: side.out.x * TOPPLE, y: 0, z: side.out.z * TOPPLE }, 0.5);
    else pushRagdoll(ragdoll, point, dv, 0.5);
    const body: BotBody = { id: `body_${++this.seq}`, agentId: a.id, look: { ...a }, pos, ragdoll, fromCar: Boolean(car), fade: 1, fading: false, age: 0 };
    for (let i = 0; i < settle; i++) this.move(body, world, dt);
    this.bodies.push(body);
  }

  private move(b: BotBody, world: RagdollWorld, dt: number): void {
    // one pass is one shove, as for civilians: the next counts once they have come to rest
    if (b.ragdoll.asleep) for (const car of world.cars) {
      if (Math.abs(car.pos.x - b.pos.x) > car.length || Math.abs(car.pos.z - b.pos.z) > car.length) continue;
      const touch = vehicleContact(car, { pos: b.pos, yaw: 0, speed: 0, ragdoll: b.ragdoll }, dt);
      if (!touch || touch.closing < TUNING.nudgeSpeed) continue;
      pushRagdoll(b.ragdoll, touch.point, runOver(touch.normal, touch.closing), 0.5);
      break;
    }
    stepRagdoll(b.ragdoll, world, dt);
    if (b.ragdoll.asleep) return;
    const hips = hipCentre(b.ragdoll);
    b.pos = { x: hips.x, y: world.groundAt(hips.x, hips.z, hips.y).y, z: hips.z };
  }

  /** As dead civilians go: once nobody can see them, or fading in plain sight when they have lain there long enough */
  private clearAway(dt: number, seen: (p: Vec3) => boolean): void {
    const { bodies } = this;
    const check = (this.checkIn -= dt) <= 0;
    if (check) this.checkIn = CHECK_SEC;
    let extra = bodies.filter((b) => !b.fading).length - TUNING.maxBodies;
    // oldest first
    for (const b of [...bodies]) {
      b.age += dt;
      if (b.age >= TUNING.bodyMaxSec) b.fading = true;
      if (b.fading) b.fade = Math.max(0, b.fade - dt / TUNING.bodyFadeSec);
      const unseen = check && !b.fading && (b.age >= TUNING.bodyMinSec || extra > 0) && !seen(b.pos);
      if (unseen) extra--;
      if (unseen || b.fade === 0) bodies.splice(bodies.indexOf(b), 1);
    }
    if (check && extra > 0 && !bodies.some((b) => b.fading)) bodies[0].fading = true;
  }
}

/** Is this spot inside the car's body? */
function aboard(c: CarBody, p: Vec3): boolean {
  const dx = p.x - c.pos.x, dz = p.z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
  return Math.abs(dx * k - dz * s) < c.width / 2 && Math.abs(dx * s + dz * k) < c.length / 2 && Math.abs(p.y - c.pos.y) < 0.5;
}

/** Beside the driver's door, or the other one if that is against a wall or another car */
function freeSide(car: CarBody, world: RagdollWorld): { pos: Vec3; out: Vec3 } {
  const [left, right] = [1, -1].map((side) => {
    const out = { x: Math.cos(car.yaw) * side, y: 0, z: -Math.sin(car.yaw) * side };
    const at = (far: number) => ({
      x: car.pos.x + out.x * (car.width / 2 + far) + Math.sin(car.yaw) * DOOR_AHEAD, y: car.pos.y,
      z: car.pos.z + out.z * (car.width / 2 + far) + Math.cos(car.yaw) * DOOR_AHEAD,
    });
    return { pos: at(0.25), out, reach: [0.3, 0.8, 1.3].map(at) };
  });
  const blocked = left.reach.some((p) => world.cars.some((c) => c !== car && aboard(c, p)) ||
    world.boxes.some((b) => p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && p.y + 1 > b.minY && p.y + 0.4 < b.maxY));
  return blocked ? right : left;
}
