import type { Vec3 } from '../data/types';
import { clamp, type SolidBox } from './math';
import type { CarBody } from './propCollision';

/**
 * A limp body: 15 joints with mass, held together by fixed-length links and joint limits (position-based
 * dynamics). It falls, folds and slides against the ground, walls and cars, then falls asleep once it settles.
 * Deterministic, and it knows nothing about who the body belongs to.
 */

export const JOINTS = ['head', 'neck', 'chest', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'footL', 'footR'] as const;
export type Joint = typeof JOINTS[number];

/** Bones first, then the braces that keep the torso in shape */
export const LINKS: readonly (readonly [Joint, Joint])[] = [
  ['head', 'neck'],
  ['shoulderL', 'elbowL'], ['elbowL', 'handL'], ['shoulderR', 'elbowR'], ['elbowR', 'handR'],
  ['hipL', 'kneeL'], ['kneeL', 'footL'], ['hipR', 'kneeR'], ['kneeR', 'footR'],
  ['neck', 'shoulderL'], ['neck', 'shoulderR'], ['shoulderL', 'shoulderR'], ['hipL', 'hipR'],
  ['shoulderL', 'hipL'], ['shoulderL', 'hipR'], ['shoulderR', 'hipL'], ['shoulderR', 'hipR'],
  ['chest', 'neck'], ['chest', 'shoulderL'], ['chest', 'shoulderR'], ['chest', 'hipL'], ['chest', 'hipR'],
];

export interface RagdollWorld {
  /** The surface under a point that is at height y */
  groundAt(x: number, z: number, y: number): { y: number; isWater: boolean };
  boxes: readonly SolidBox[];
  /** Vehicles, already moved this step */
  cars: readonly CarBody[];
}

export interface Ragdoll {
  /** In JOINTS order */
  points: Vec3[];
  /** Before the latest step, for drawing in between */
  prev: Vec3[];
  vel: Vec3[];
  /** Rest length of each of LINKS */
  rest: number[];
  asleep: boolean;
  calmFor: number;
  awakeFor: number;
  inWater: boolean;
  wetFor: number;
  /** Lying on a car or a box, which may go away from under it */
  propped: boolean;
  /** Seconds left of having just been squeezed between a car and a wall */
  pinnedFor: number;
  /** Hardest ground, wall or car contact of the latest step (m/s) */
  impact: number;
}

const J = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>;
const PAIRS = LINKS.map(([a, b]) => [J[a], J[b]] as const);
//             head neck chest shoulders elbows hands hips    knees     feet (kg, 75 in total)
const MASS = [5, 2, 22, 4, 4, 2, 2, 1, 1, 10, 10, 4.5, 4.5, 1.5, 1.5];
const TOTAL_MASS = MASS.reduce((a, b) => a + b, 0);
const INV = MASS.map((m) => 1 / m);
export const RADIUS: readonly number[] = [0.13, 0.12, 0.12, 0.12, 0.12, 0.07, 0.07, 0.07, 0.07, 0.12, 0.12, 0.07, 0.07, 0.07, 0.07];
/** Every joint, in JOINTS order: across, up, forward */
export type Pose = readonly (readonly [number, number, number])[];
/** Standing pose at scale 1: across (the person's left is +x), up, forward. Matches the drawn body. */
const STANDING: Pose = [
  [0, 1.67, 0], [0, 1.51, 0], [0, 1.25, 0.03], [0.24, 1.4, 0], [-0.24, 1.4, 0], [0.24, 1.1, -0.02], [-0.24, 1.1, -0.02],
  [0.24, 0.79, 0.03], [-0.24, 0.79, 0.03], [0.1, 0.91, 0], [-0.1, 0.91, 0], [0.1, 0.49, 0.02], [-0.1, 0.49, 0.02],
  [0.1, 0.09, 0], [-0.1, 0.09, 0],
];

const GRAVITY = 9.81;
const SUBSTEPS = 4;
const PASSES = 8;
const FRICTION = 1;
const CAR_FRICTION = 0.15; // smooth bodywork: someone struck is scooped up rather than dragged down
const RESTITUTION = 0.1;
const MAX_SPEED = 30;
const CAR_CLEARANCE = 0.35; // under this a car rolls over someone lying down
const THIGH_GAP = 1.5; // least distance from neck to knee, in thigh lengths: about 110 degrees of fold
const FOOT_GAP = 1.6; // and from neck to foot
const PINNED_SEC = 0.15;
const PINNED_RISE = 2.5; // m/s
const SHIN_SLACK = 0.04; // m a shin may point ahead of its thigh
const CAR_PASSES = PASSES - 3;
const EASE_OUT = 1; // m/s: how fast a car squeezes out a joint caught inside it, on top of its own speed
const CALM_SPEED = 0.15;
const CALM_SEC = 0.4;
const MAX_AWAKE = 10;
const FLOAT_SEC = 2;
const SINK_DEPTH = 1.2;

export function standingPoints(pos: Vec3, yaw: number, scale: number, pose = STANDING): Vec3[] {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return pose.map(([x, y, z]) => ({
    x: pos.x + (x * c + z * s) * scale,
    y: pos.y + y * scale,
    z: pos.z + (z * c - x * s) * scale,
  }));
}

export function makeRagdoll(points: Vec3[], vel: Vec3): Ragdoll {
  return {
    points: points.map((p) => ({ ...p })),
    prev: points.map((p) => ({ ...p })),
    vel: points.map(() => ({ ...vel })),
    rest: PAIRS.map(([a, b]) => Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y, points[a].z - points[b].z)),
    asleep: false, calmFor: 0, awakeFor: 0, inWater: false, wetFor: 0, propped: false, pinnedFor: 0, impact: 0,
  };
}

/** A sudden change of velocity at a point: in full there, falling to 30% beyond `radius` */
export function pushRagdoll(r: Ragdoll, at: Vec3, dv: Vec3, radius: number): void {
  r.points.forEach((p, i) => {
    const k = 1 - 0.7 * clamp(Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) / radius, 0, 1);
    r.vel[i].x += dv.x * k;
    r.vel[i].y += dv.y * k;
    r.vel[i].z += dv.z * k;
  });
  r.asleep = false;
  r.calmFor = 0;
  r.awakeFor = 0;
}

export function hipCentre({ points }: Ragdoll): Vec3 {
  const a = points[J.hipL], b = points[J.hipR];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

/** The way the chest faces (unit vector) */
export function torsoForward({ points }: Ragdoll): Vec3 {
  return forwardOf(points);
}

function forwardOf(p: Vec3[]): Vec3 {
  const l = p[J.shoulderL], r = p[J.shoulderR], n = p[J.neck], a = p[J.hipL], b = p[J.hipR];
  const rx = r.x - l.x, ry = r.y - l.y, rz = r.z - l.z;
  const ux = n.x - (a.x + b.x) / 2, uy = n.y - (a.y + b.y) / 2, uz = n.z - (a.z + b.z) / 2;
  const x = uy * rz - uz * ry, y = uz * rx - ux * rz, z = ux * ry - uy * rx;
  const d = Math.hypot(x, y, z) || 1;
  return { x: x / d, y: y / d, z: z / d };
}

/** What a joint is touching in the current substep */
interface Contact { joint: number; nx: number; ny: number; nz: number; vx: number; vz: number; grip: number }

/** Move two joints apart or together along the line between them until they are `want` apart */
function hold(p: Vec3[], a: number, b: number, want: number): void {
  const dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, dz = p[b].z - p[a].z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; // much quicker than hypot, and this runs the most
  const k = (d - want) / d / (INV[a] + INV[b]);
  p[a].x += dx * k * INV[a]; p[a].y += dy * k * INV[a]; p[a].z += dz * k * INV[a];
  p[b].x -= dx * k * INV[b]; p[b].y -= dy * k * INV[b]; p[b].z -= dz * k * INV[b];
}

function keepApart(p: Vec3[], a: number, b: number, least: number): void {
  const dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, dz = p[b].z - p[a].z;
  if (dx * dx + dy * dy + dz * dz < least * least) hold(p, a, b, least);
}

function keepWithin(p: Vec3[], a: number, b: number, most: number): void {
  const dx = p[b].x - p[a].x, dy = p[b].y - p[a].y, dz = p[b].z - p[a].z;
  if (dx * dx + dy * dy + dz * dz > most * most) hold(p, a, b, most);
}

/** The way a kneecap points: square to the thigh and to the shoulders, however far the hip is bent */
function frontOfThigh(p: Vec3[], hip: number, knee: number): Vec3 {
  const l = p[J.shoulderL], r = p[J.shoulderR];
  const ax = r.x - l.x, ay = r.y - l.y, az = r.z - l.z;
  const tx = p[knee].x - p[hip].x, ty = p[knee].y - p[hip].y, tz = p[knee].z - p[hip].z;
  const x = ay * tz - az * ty, y = az * tx - ax * tz, z = ax * ty - ay * tx;
  // a thigh out sideways points its kneecap nowhere in particular: fade out instead of flipping over
  const d = Math.max(0.5 * Math.hypot(ax, ay, az) * Math.hypot(tx, ty, tz), Math.hypot(x, y, z)) || 1;
  return { x: x / d, y: y / d, z: z / d };
}

/** Keep a middle joint on one side (sign) of the line between its neighbours, seen along the chest's facing */
function hinge(p: Vec3[], a: number, mid: number, b: number, f: Vec3, sign: number): void {
  const off = (p[mid].x - (p[a].x + p[b].x) / 2) * f.x + (p[mid].y - (p[a].y + p[b].y) / 2) * f.y + (p[mid].z - (p[a].z + p[b].z) / 2) * f.z;
  if (off * sign >= 0) return;
  const k = -off / (INV[mid] + (INV[a] + INV[b]) / 4);
  const move = (i: number, w: number) => { p[i].x += f.x * k * w; p[i].y += f.y * k * w; p[i].z += f.z * k * w; };
  move(mid, INV[mid]);
  move(a, -INV[a] / 2);
  move(b, -INV[b] / 2);
}

/**
 * Knees only bend one way. The joints' starting places move along with the correction, so it adds no speed:
 * which way a kneecap points turns with the thigh, and pushing against that would make the leg kick.
 */
function holdShin(p: Vec3[], old: Vec3[], hip: number, knee: number, foot: number): void {
  const f = frontOfThigh(p, hip, knee);
  const ahead = (p[foot].x - p[knee].x) * f.x + (p[foot].y - p[knee].y) * f.y + (p[foot].z - p[knee].z) * f.z - SHIN_SLACK;
  if (ahead <= 0) return;
  const k = Math.min(ahead, 0.004) / (INV[knee] + INV[foot]);
  for (const q of [p, old]) {
    q[knee].x += f.x * k * INV[knee]; q[knee].y += f.y * k * INV[knee]; q[knee].z += f.z * k * INV[knee];
    q[foot].x -= f.x * k * INV[foot]; q[foot].y -= f.y * k * INV[foot]; q[foot].z -= f.z * k * INV[foot];
  }
}

/** A shin that has reached the limit stops swinging forwards */
function stopShin(p: Vec3[], vel: Vec3[], hip: number, knee: number, foot: number): void {
  const f = frontOfThigh(p, hip, knee), a = vel[knee], b = vel[foot];
  if ((p[foot].x - p[knee].x) * f.x + (p[foot].y - p[knee].y) * f.y + (p[foot].z - p[knee].z) * f.z < SHIN_SLACK * 0.9) return;
  const swing = (b.x - a.x) * f.x + (b.y - a.y) * f.y + (b.z - a.z) * f.z;
  if (swing <= 0) return;
  const k = swing / (INV[knee] + INV[foot]);
  a.x += f.x * k * INV[knee]; a.y += f.y * k * INV[knee]; a.z += f.z * k * INV[knee];
  b.x -= f.x * k * INV[foot]; b.y -= f.y * k * INV[foot]; b.z -= f.z * k * INV[foot];
}

/** Keep a thigh from swinging more than `most` metres out behind its hip, seen along the chest's facing */
function holdForward(p: Vec3[], hip: number, knee: number, f: Vec3, most: number): void {
  const back = -((p[knee].x - p[hip].x) * f.x + (p[knee].y - p[hip].y) * f.y + (p[knee].z - p[hip].z) * f.z) - most;
  if (back <= 0) return;
  const k = back / (INV[knee] + INV[hip]);
  p[knee].x += f.x * k * INV[knee]; p[knee].y += f.y * k * INV[knee]; p[knee].z += f.z * k * INV[knee];
  p[hip].x -= f.x * k * INV[hip]; p[hip].y -= f.y * k * INV[hip]; p[hip].z -= f.z * k * INV[hip];
}

function limits(p: Vec3[], old: Vec3[], rest: readonly number[], neckGap: number): void {
  const f = forwardOf(p);
  // hips: a thigh folds to a deep squat at most, and only a little way back
  keepApart(p, J.neck, J.kneeL, rest[5] * THIGH_GAP);
  keepApart(p, J.neck, J.kneeR, rest[7] * THIGH_GAP);
  keepApart(p, J.neck, J.footL, rest[5] * FOOT_GAP);
  keepApart(p, J.neck, J.footR, rest[7] * FOOT_GAP);
  holdForward(p, J.hipL, J.kneeL, f, rest[5] * 0.4);
  holdForward(p, J.hipR, J.kneeR, f, rest[7] * 0.4);
  holdShin(p, old, J.hipL, J.kneeL, J.footL);
  holdShin(p, old, J.hipR, J.kneeR, J.footR);
  keepWithin(p, J.kneeL, J.kneeR, (rest[5] + rest[7]) * 0.8);
  hinge(p, J.shoulderL, J.elbowL, J.handL, f, -1);
  hinge(p, J.shoulderR, J.elbowR, J.handR, f, -1);
  // arms are links 1-4, legs 5-8
  keepApart(p, J.shoulderL, J.handL, (rest[1] + rest[2]) * 0.35);
  keepApart(p, J.shoulderR, J.handR, (rest[3] + rest[4]) * 0.35);
  keepApart(p, J.hipL, J.footL, (rest[5] + rest[6]) * 0.53);
  keepApart(p, J.hipR, J.footR, (rest[7] + rest[8]) * 0.53);
  keepApart(p, J.head, J.chest, neckGap);
}

/**
 * The way out of a box (grown by the joint's radius) for a joint inside it: back through the side it was
 * outside of at the start of the substep, else the shallowest side.
 */
function boxExit(x: number, y: number, z: number, ox: number, oy: number, oz: number,
  x0: number, x1: number, y1: number, z0: number, z1: number): { axis: 'x' | 'y' | 'z'; to: number; dir: number } {
  if (ox <= x0) return { axis: 'x', to: x0, dir: -1 };
  if (ox >= x1) return { axis: 'x', to: x1, dir: 1 };
  if (oz <= z0) return { axis: 'z', to: z0, dir: -1 };
  if (oz >= z1) return { axis: 'z', to: z1, dir: 1 };
  if (oy >= y1) return { axis: 'y', to: y1, dir: 1 };
  const least = Math.min(x - x0, x1 - x, z - z0, z1 - z, y1 - y);
  if (least === y1 - y) return { axis: 'y', to: y1, dir: 1 };
  if (least === x - x0) return { axis: 'x', to: x0, dir: -1 };
  if (least === x1 - x) return { axis: 'x', to: x1, dir: 1 };
  if (least === z - z0) return { axis: 'z', to: z0, dir: -1 };
  return { axis: 'z', to: z1, dir: 1 };
}

const inBox = (b: SolidBox, x: number, y: number, z: number, rad: number) =>
  x > b.minX - rad && x < b.maxX + rad && z > b.minZ - rad && z < b.maxZ + rad && y > b.minY && y < b.maxY + rad;

/** Is the car or box a sleeping body lies on still there, and still? */
function supported({ points }: Ragdoll, world: RagdollWorld): boolean {
  const slack = 0.03;
  return points.some((p, i) => world.boxes.some((b) => inBox(b, p.x, p.y, p.z, RADIUS[i] + slack)) || world.cars.some((c) => {
    const dx = p.x - c.pos.x, dz = p.z - c.pos.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw), rad = RADIUS[i] + slack;
    return Math.hypot(c.vel.x, c.vel.z) < 0.3 && p.y > c.pos.y && p.y < c.pos.y + c.height + rad &&
      Math.abs(dx * k - dz * s) < c.width / 2 + rad && Math.abs(dx * s + dz * k) < c.length / 2 + rad;
  }));
}

export function stepRagdoll(r: Ragdoll, world: RagdollWorld, dt: number): void {
  r.impact = 0;
  const p = r.points;
  r.prev = p.map((q) => ({ ...q }));
  if (r.asleep) {
    if (!r.propped || supported(r, world)) return;
    r.asleep = false;
    r.calmFor = r.awakeFor = 0;
  }
  r.propped = false;
  const h = dt / SUBSTEPS;
  const neckGap = (r.rest[0] + r.rest[17]) * 0.87; // a nod of about 55 degrees

  // Everything the body could meet this step
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, fastest = 0;
  p.forEach((q, i) => {
    minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
    minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
    minZ = Math.min(minZ, q.z); maxZ = Math.max(maxZ, q.z);
    fastest = Math.max(fastest, Math.hypot(r.vel[i].x, r.vel[i].y, r.vel[i].z));
  });
  const reach = 0.3 + Math.min(MAX_SPEED, fastest + 1) * dt;
  const boxes = world.boxes.filter((b) => b.minX < maxX + reach && b.maxX > minX - reach && b.minZ < maxZ + reach &&
    b.maxZ > minZ - reach && b.minY < maxY + reach && b.maxY > minY - reach);
  const cars = world.cars.filter((c) => {
    const far = (c.width + c.length) / 2 + reach + Math.hypot(c.vel.x, c.vel.z) * dt;
    return c.pos.x + far > minX && c.pos.x - far < maxX && c.pos.z + far > minZ && c.pos.z - far < maxZ &&
      c.pos.y < maxY + reach && c.pos.y + c.height > minY - reach;
  }).map((c) => ({ c, s: Math.sin(c.yaw), k: Math.cos(c.yaw), shove: ((Math.hypot(c.vel.x, c.vel.z) * 1.5 + EASE_OUT) * h) / CAR_PASSES }));

  // The ground is looked up again only once a joint has moved on
  const ground = p.map((q) => ({ x: q.x, z: q.z, ...world.groundAt(q.x, q.z, q.y) }));
  const hips = hipCentre(r);
  const under = world.groundAt(hips.x, hips.z, hips.y);
  r.inWater = under.isWater && hips.y < under.y + 0.1;
  if (r.inWater) r.wetFor += dt;
  const depth = r.wetFor > FLOAT_SEC ? SINK_DEPTH : 0.1;

  for (let s = 0; s < SUBSTEPS; s++) {
    const old = p.map((q) => ({ ...q }));
    const before = r.vel.map((v, i) => {
      if (ground[i].isWater && p[i].y < ground[i].y + 0.05) {
        // buoyancy towards the depth it floats (or has sunk) to, in thick water
        const lift = clamp((ground[i].y - depth - p[i].y) * 25, -5, 25);
        const drag = Math.exp(-3 * h);
        v.x *= drag; v.z *= drag;
        v.y = v.y * drag + lift * h;
      } else v.y -= GRAVITY * h;
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed > MAX_SPEED) { const k = MAX_SPEED / speed; v.x *= k; v.y *= k; v.z *= k; }
      p[i].x += v.x * h; p[i].y += v.y * h; p[i].z += v.z * h;
      return { ...v };
    });
    const touched = new Map<string, Contact>();
    const touch = (kind: string, joint: number, nx: number, ny: number, nz: number, vx = 0, vz = 0) =>
      touched.set(kind + joint, { joint, nx, ny, nz, vx, vz, grip: kind === 'car' ? CAR_FRICTION : FRICTION });

    let byCar = false, byWall = false;
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 0; i < PAIRS.length; i++) hold(p, PAIRS[i][0], PAIRS[i][1], r.rest[i]);
      limits(p, old, r.rest, neckGap);
      for (let i = 0; i < p.length; i++) {
        const q = p[i], o = old[i], rad = RADIUS[i];
        // the last passes leave cars out, so limb lengths and walls always have the final say
        if (pass < CAR_PASSES) for (const { c, s: sn, k, shove } of cars) {
          // where the car was at the end of this substep, so it sweeps through the step instead of jumping
          const late = dt - (s + 1) * h;
          const cx = c.pos.x - c.vel.x * late, cz = c.pos.z - c.vel.z * late;
          if (q.y < c.pos.y + CAR_CLEARANCE || q.y > c.pos.y + c.height + rad) continue;
          const dx = q.x - cx, dz = q.z - cz;
          const across = dx * k - dz * sn, along = dx * sn + dz * k;
          const hw = c.width / 2 + rad, hl = c.length / 2 + rad;
          if (Math.abs(across) >= hw || Math.abs(along) >= hl) continue;
          const px = o.x - cx + c.vel.x * h, pz = o.z - cz + c.vel.z * h;
          const out = boxExit(across, q.y, along, px * k - pz * sn, o.y, px * sn + pz * k, -hw, hw, c.pos.y + c.height + rad, -hl, hl);
          if (out.axis === 'y') {
            q.y = Math.min(out.to, q.y + shove);
            r.propped = true;
            touch('car', i, 0, 1, 0, c.vel.x, c.vel.z);
            continue;
          }
          byCar = true;
          const a = out.axis === 'x' ? out.to : across, l = out.axis === 'z' ? out.to : along;
          const ex = cx + a * k + l * sn, ez = cz - a * sn + l * k;
          // Caught between a car and a wall: the wall wins and the car's nose (which the game lets into walls) gives way
          if (boxes.some((b) => inBox(b, ex, q.y, ez, rad))) continue;
          const far = Math.hypot(ex - q.x, ez - q.z), give = Math.min(1, shove / (far || 1));
          q.x += (ex - q.x) * give;
          q.z += (ez - q.z) * give;
          if (out.axis === 'x') touch('car', i, k * out.dir, 0, -sn * out.dir, c.vel.x, c.vel.z);
          else touch('car', i, sn * out.dir, 0, k * out.dir, c.vel.x, c.vel.z);
        }
        // ground before walls: a foot pressed under the street must not slip under a wall
        const g = ground[i];
        if (Math.abs(q.x - g.x) + Math.abs(q.z - g.z) > 0.08) Object.assign(g, { x: q.x, z: q.z }, world.groundAt(q.x, q.z, q.y));
        if (!g.isWater && q.y < g.y + rad) {
          q.y = g.y + rad;
          touch('ground', i, 0, 1, 0);
        }
        for (const b of boxes) {
          if (!inBox(b, q.x, q.y, q.z, rad)) continue;
          const out = boxExit(q.x, q.y, q.z, o.x, o.y, o.z, b.minX - rad, b.maxX + rad, b.maxY + rad, b.minZ - rad, b.maxZ + rad);
          q[out.axis] = out.to;
          if (out.axis === 'y') r.propped = true;
          else byWall = true;
          touch(`box${out.axis}`, i, out.axis === 'x' ? out.dir : 0, out.axis === 'y' ? 1 : 0, out.axis === 'z' ? out.dir : 0);
        }
      }
    }

    // they take turns touching, so it counts for a moment longer
    r.pinnedFor = byCar && byWall ? PINNED_SEC : Math.max(0, r.pinnedFor - h);
    const pinned = r.pinnedFor > 0;
    for (let i = 0; i < p.length; i++) {
      r.vel[i].x = (p[i].x - old[i].x) / h;
      r.vel[i].y = (p[i].y - old[i].y) / h;
      r.vel[i].z = (p[i].z - old[i].z) / h;
    }
    stopShin(p, r.vel, J.hipL, J.kneeL, J.footL);
    stopShin(p, r.vel, J.hipR, J.kneeR, J.footR);
    for (const { joint, nx, ny, nz, vx, vz, grip } of touched.values()) {
      const v = r.vel[joint], b = before[joint];
      const hit = Math.max(0, -((b.x - vx) * nx + b.y * ny + (b.z - vz) * nz));
      r.impact = Math.max(r.impact, hit);
      // being pushed out of something must not fling the joint: at most a small bounce
      const vn = (v.x - vx) * nx + v.y * ny + (v.z - vz) * nz;
      const most = Math.max(0.5, hit > 1.5 ? hit * RESTITUTION : 0);
      const cut = Math.max(0, vn - most);
      v.x -= nx * cut; v.y -= ny * cut; v.z -= nz * cut;
      const left = vn - cut;
      const tx = v.x - vx - nx * left, ty = v.y - ny * left, tz = v.z - vz - nz * left;
      const slide = Math.hypot(tx, ty, tz);
      if (slide < 1e-6) continue;
      const k = Math.min(1, (grip * hit) / slide);
      v.x -= tx * k; v.y -= ty * k; v.z -= tz * k;
    }
    // Squeezed between a car and a wall there is no room for the body, and all that pushing would shoot it upwards
    if (pinned) {
      const rise = (vs: readonly Vec3[]) => vs.reduce((sum, v, i) => sum + v.y * MASS[i], 0) / TOTAL_MASS;
      const extra = rise(r.vel) - clamp(rise(before), 0, PINNED_RISE);
      const most = Math.max(2, ...before.map((v) => Math.hypot(v.x, v.y, v.z)));
      for (const v of r.vel) {
        if (extra > 0) v.y -= extra;
        const speed = Math.hypot(v.x, v.y, v.z);
        if (speed > most) { const k = most / speed; v.x *= k; v.y *= k; v.z *= k; }
      }
    }
    // Loose limbs lose a little energy all the time, and much more once the body lies nearly still
    const quick = r.vel.reduce((m, v) => Math.max(m, Math.hypot(v.x, v.y, v.z)), 0);
    const loose = Math.exp(-0.4 * h), settling = touched.size > 0 && quick < 1.2;
    const damp = settling ? Math.exp(-8 * h) : loose;
    r.vel.forEach((v, i) => {
      // a limb still up in the air drops at its own pace
      const falling = settling && v.y < 0 && p[i].y > ground[i].y + RADIUS[i] + 0.1;
      v.x *= damp; v.y *= falling ? loose : damp; v.z *= damp;
    });
  }

  r.awakeFor += dt;
  // judged by how far the joints really moved over the step, as the props are
  const moved = p.reduce((m, q, i) => Math.max(m, Math.hypot(q.x - r.prev[i].x, q.y - r.prev[i].y, q.z - r.prev[i].z)), 0) / dt;
  const afloat = r.inWater && r.wetFor < FLOAT_SEC + 3;
  r.calmFor = moved < CALM_SPEED && !afloat ? r.calmFor + dt : 0;
  if (r.calmFor >= CALM_SEC || r.awakeFor > MAX_AWAKE) {
    r.asleep = true;
    for (const v of r.vel) v.x = v.y = v.z = 0;
  }
}
