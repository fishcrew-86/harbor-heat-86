import type { PropWire } from '../../../server/types';
import type { CityConfig, Vec3 } from '../data/types';
import { PROP_ASSETS, propColliderBox, type PropAssetId } from '../data/propLibrary';
import { streetLayout } from '../data/streetLayout';
import { clamp, type SolidBox } from './math';
import { fixedHook, looseHook, type HookPoint } from './winch';
import { rotate, corners, makeRigidProp, stepRigidProp, strike, type RigidProp } from './propPhysics';
import { BoxIndex, joinSolids } from './nearby';

/**
 * Collision for the prop library's placed props. Rigid props (phone booths, planters, dumpsters) always
 * block. Light props (lamps, hydrants, news boxes, benches, bins, dock pallets, drums, bollards) block anyone
 * on foot, but any moving vehicle breaks them loose: they fly off as rigid bodies (propPhysics.ts), tumbling,
 * bouncing and sliding to rest, and the vehicle loses the momentum it gave them. Lying debris gets kicked
 * again by the next car through. They stand back up where they were after RESPAWN_SEC once the spot is clear.
 */

export const KNOCK_SPEED = 1; // m/s: any moving vehicle tips a light prop over (only rigid props stop a car)
/** kg per unit of a vehicle archetype's relative mass (the sedan is 1.0) */
export const VEHICLE_KG = 1300;
/** how much faster than the car the struck point of a loose prop leaves (a bumper bounces it ahead) */
const BOUNCE = 1.3;
const BUMPER_Y = 0.55;
const STRIKE_COOLDOWN = 0.3; // s between strikes on the same piece of debris
const DEFLECT = 0.45; // sideways share of a strike, away from the car's centreline
export const RESPAWN_SEC = 90;
/** What stops a car but a winch can drag away (kg) */
const HAULED_KG: Partial<Record<PropAssetId, number>> = { dumpster: 650 };
/** A hook on a prop is `prop:<id>` */
export const PROP_HOOK = 'prop:';
/** Only the host stands props up. Its word can get lost, so the others wait this much longer before they do it themselves (s). */
export const HOST_GRACE_SEC = 30;
/** Two players' strikes on one prop this close together crossed on the way (s) */
const SAME_MOMENT = 0.5;
/** Rigid props big enough for the chase camera to keep its lens out of (thin bollards are left out) */
const CAMERA_ASSETS: ReadonlySet<PropAssetId> = new Set(['phone_booth', 'planter', 'dumpster', 'pallet_stack']);

export interface PropBody {
  id: string;
  asset: PropAssetId;
  box: SolidBox;
  knockable: boolean;
  /** sim time the prop stands back up; 0 while standing */
  knockedUntil: number;
  /** while knocked: the prop flying or lying as a rigid body */
  rigid: RigidProp | null;
  /** where it stands, to break it loose from: base position, yaw, collider size */
  rest: { x: number; y: number; z: number; yaw: number; w: number; h: number; d: number };
  /** On a tow truck's hook (#865): dragged, so cars don't knock it about and it doesn't stand back up */
  hooked?: boolean;
  /** This player's car moved it last, so this player tells the others how it lands (#141) */
  mine?: boolean;
}

interface Mover {
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
}

/** A vehicle as props see it: its footprint box (width x length, turned by yaw), height and mass (kg) */
export interface CarBody extends Mover {
  yaw: number;
  width: number;
  length: number;
  height: number;
  mass: number;
  /** A bot's car only this player's game has: light props are not its to knock over, so it passes through them (#141) */
  unshared?: boolean;
}

/** A relay passes on anything, and one bad number would spread through the tumble */
function usable(s: PropWire | null | undefined): s is PropWire {
  if (!s?.pos || !s.vel || !s.q || !s.ang) return false;
  const { pos, vel, q, ang } = s;
  return [s.remainingSec, pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, q.w, q.x, q.y, q.z, ang.x, ang.y, ang.z].every(Number.isFinite)
    && Math.abs(Math.hypot(q.w, q.x, q.y, q.z) - 1) < 0.01;
}

export class PropField {
  readonly bodies: PropBody[];
  /** Rigid props for the chase camera's collision world */
  readonly cameraBoxes: SolidBox[];
  /** Where the props stand, or stood until they were knocked over */
  private index: BoxIndex | null = null;
  private indexed: readonly PropBody[] = [];
  private solidCache: SolidBox[] | null = null;
  /** Props this player knocked, kicked or saw come to rest since the last `takeOutgoing` */
  private outgoing = new Set<string>();

  constructor(city: CityConfig) {
    this.bodies = [];
    for (const p of streetLayout(city).props) {
      const box = propColliderBox(p);
      if (!box) continue;
      const a = PROP_ASSETS[p.asset];
      const rest = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, w: a.variantWidth?.[p.variant] ?? a.collider!.w, h: a.collider!.h, d: a.collider!.d };
      this.bodies.push({ id: p.id, asset: p.asset, box, knockable: a.knockable, knockedUntil: 0, rigid: null, rest });
    }
    this.cameraBoxes = this.bodies.filter((b) => CAMERA_ASSETS.has(b.asset)).map((b) => b.box);
  }

  /** Every prop that blocks right now: rigid props plus light props that are standing */
  solid(): SolidBox[] {
    if (!this.solidCache) this.solidCache = this.bodies.filter((b) => b.knockedUntil === 0).map((b) => b.box);
    return this.solidCache;
  }

  /** Props that stop a vehicle (the rest get knocked over) */
  rigid(): SolidBox[] {
    this.rigidCache ??= this.bodies.filter((b) => !b.knockable && !b.rigid).map((b) => b.box);
    return this.rigidCache;
  }

  private rigidCache: SolidBox[] | null = null;

  /** Where a tow hook goes on a prop, or null for one that isn't there (#865). What is bolted down holds, whatever pulls on it. */
  hookPoint(id: string): HookPoint | null {
    const b = this.bodies.find((x) => x.id === id);
    if (!b) return null;
    const { label, mass, anchored = 1 } = PROP_ASSETS[b.asset];
    const { x, y, z, yaw, w, h, d } = b.rest;
    const kg = mass ?? HAULED_KG[b.asset];
    if (!b.rigid && (anchored < 1 || !kg)) return fixedHook(PROP_HOOK + id, label.toLowerCase(), { x, y: y + Math.min(0.6, h / 2), z }, Math.min(w, d) / 2);
    const at = b.rigid ?? { pos: { x, y: y + h / 2, z }, vel: { x: 0, y: 0, z: 0 } };
    const point = looseHook(PROP_HOOK + id, label.toLowerCase(), at, (kg ?? 40) / 1000, 0);
    // out to the face of the box that looks that way
    const side = (dx: number, dz: number) => {
      const q = b.rigid?.q ?? { w: Math.cos(yaw / 2), x: 0, y: Math.sin(yaw / 2), z: 0 };
      const across = ([[w, { x: 1, y: 0, z: 0 }], [h, { x: 0, y: 1, z: 0 }], [d, { x: 0, y: 0, z: 1 }]] as const).map(([size, axis]) => {
        const a = rotate(q, axis);
        return size / 2 / Math.max(1e-3, Math.abs(a.x * dx + a.z * dz));
      });
      return b.asset === 'bench' ? 0 : Math.min(...across);
    };
    return { ...point, under: Math.min(w, h, d) / 2, side, top: b.asset === 'dumpster' ? h / 2 - 0.3 : 0, shove: (dx, dz) => {
      const { pos } = this.loosen(b, kg ?? 40);
      pos.x += dx;
      pos.z += dz;
    }, tug: (dx, dz) => {
      // it breaks loose the moment the cable pulls
      const r = this.loosen(b, kg ?? 40);
      r.vel.x += dx;
      r.vel.z += dz;
    } };
  }

  /** The hook goes on or comes off. It stays where it was dragged for as long as anything knocked over does. */
  setHooked(id: string, hooked: boolean, now: number): void {
    const b = this.bodies.find((x) => x.id === id);
    if (!b) return;
    b.hooked = hooked || undefined;
    if (b.rigid) b.knockedUntil = now + RESPAWN_SEC;
    if (b.rigid && !hooked) this.outgoing.add(b.id); // friends' games take it from here
  }

  /** On a friend's hook, it is where their game says */
  follow(id: string, pos: Vec3, q: RigidProp['q'], now: number): void {
    const b = this.bodies.find((x) => x.id === id);
    if (!b) return;
    const r = this.loosen(b, PROP_ASSETS[b.asset].mass ?? HAULED_KG[b.asset] ?? 40);
    Object.assign(r, { pos: { ...pos }, q: { ...q }, vel: { x: 0, y: 0, z: 0 }, ang: { x: 0, y: 0, z: 0 } });
    b.hooked = true;
    b.mine = false;
    b.knockedUntil = now + RESPAWN_SEC;
    this.outgoing.delete(b.id);
  }

  /** Off that hook it lies where it is, until it stands up again like anything knocked over */
  unfollow(id: string, now: number): void {
    const b = this.bodies.find((x) => x.id === id);
    if (!b?.hooked) return;
    b.hooked = undefined;
    if (b.rigid) b.knockedUntil = now + RESPAWN_SEC;
  }

  private loosen(b: PropBody, kg: number): RigidProp {
    if (!b.rigid) {
      const r = b.rest;
      b.rigid = makeRigidProp(r.x, r.y, r.z, r.yaw, r.w, r.h, r.d, kg);
      b.knockedUntil = Infinity; // until the hook comes off
      this.solidCache = this.rigidCache = null;
      this.outgoing.add(b.id);
    }
    b.mine = true;
    b.rigid.asleep = false;
    b.rigid.awakeFor = b.rigid.calmFor = 0;
    return b.rigid;
  }

  isKnocked(id: string): boolean {
    return (this.bodies.find((b) => b.id === id)?.knockedUntil ?? 0) > 0;
  }

  /**
   * Break loose the light props each moving vehicle is about to hit, and kick debris already lying in its
   * way. Call before stepping vehicle physics, so the prop is out of the way and does not stop the car. A
   * vehicle tests its real footprint (an oriented box), so a lamp only goes when the car touches it; the car
   * loses the momentum it hands the prop. Returns the ids broken loose this step.
   */
  knockByVehicles(vehicles: readonly CarBody[], now: number, dt: number): string[] {
    const knocked: string[] = [];
    let index: BoxIndex | null = null, loose: number[] | null = null;
    for (const v of vehicles) {
      const speed = Math.hypot(v.vel.x, v.vel.z);
      if (speed < KNOCK_SPEED || v.unshared) continue;
      const ahead = { ...v, pos: { x: v.pos.x + v.vel.x * dt, y: v.pos.y, z: v.pos.z + v.vel.z * dt } };
      index ??= this.boxIndex();
      if (!loose) {
        loose = [];
        for (let i = 0; i < this.bodies.length; i++) if (this.bodies[i].rigid) loose.push(i);
      }
      const near = index.near(ahead.pos.x, ahead.pos.z, (v.width + v.length) / 2 + 0.2);
      // whatever stands nearby, and everything knocked loose wherever it lies now, in the usual order
      const at = near && (loose.length ? [...new Set([...near, ...loose])].sort((a, b) => a - b) : near);
      for (let n = 0; n < (at ?? this.bodies).length; n++) {
        const b = this.bodies[at ? at[n] : n];
        if (!b.knockable || b.hooked) continue;
        let hitPoint: { x: number; y: number; z: number };
        if (b.rigid) {
          // debris: kicked when one of its corners (or its middle) is inside the car's footprint; shoved
          // through its centre of mass
          if (now - b.rigid.lastStruck < STRIKE_COOLDOWN) continue;
          const pts = [...corners(b.rigid), b.rigid.pos];
          if (!pts.some((c) => insideFootprint(ahead, c, 0.1))) continue;
          hitPoint = { ...b.rigid.pos };
        } else {
          const box = b.box;
          if (!carOverlap(ahead, box, 0.1)) continue;
          const r = b.rest;
          b.rigid = makeRigidProp(r.x, r.y, r.z, r.yaw, r.w, r.h, r.d, PROP_ASSETS[b.asset].mass ?? HAULED_KG[b.asset] ?? 40);
          knocked.push(b.id);
          // struck at bumper height, square on through the middle of the face toward the car (any sideways
          // offset would spin a thin pole like a top about its own axis instead of felling it)
          const nx = v.vel.x / speed;
          const nz = v.vel.z / speed;
          const reach = (Math.abs(nx) * (box.maxX - box.minX) + Math.abs(nz) * (box.maxZ - box.minZ)) / 2;
          // a bolted post is held at its foot while the bumper bends it over, so it folds forward around its
          // base (pushed above its middle); a loose prop is struck at bumper height
          const tall = b.rigid.half.y > 0.8 && (PROP_ASSETS[b.asset].anchored ?? 1) < 1;
          const y = tall ? b.rigid.pos.y + b.rigid.half.y * 0.35 : Math.min(box.maxY, v.pos.y + BUMPER_Y);
          hitPoint = { x: (box.minX + box.maxX) / 2 - nx * reach, y, z: (box.minZ + box.maxZ) / 2 - nz * reach };
        }
        b.knockedUntil = now + RESPAWN_SEC;
        b.rigid.awakeFor = 0;
        b.mine = true;
        this.outgoing.add(b.id);
        // bumper bounce, less what goes into shearing a bolted prop off when it first breaks loose
        const transfer = BOUNCE * (knocked.includes(b.id) ? (PROP_ASSETS[b.asset].anchored ?? 1) : 1);
        // a bumper glances things off to the side they were hit on, so nothing rides along in front of the car
        const rx = Math.cos(v.yaw);
        const rz = -Math.sin(v.yaw);
        const lateral = (b.rigid.pos.x - v.pos.x) * rx + (b.rigid.pos.z - v.pos.z) * rz;
        const sideSign = Math.abs(lateral) > 0.05 ? Math.sign(lateral) : b.id.length % 2 ? 1 : -1;
        const push = { x: v.vel.x + rx * sideSign * speed * DEFLECT, y: 0, z: v.vel.z + rz * sideSign * speed * DEFLECT };
        // through the middle of the prop along the push (an offset across it would spin a thin pole like a top)
        const pl = Math.hypot(push.x, push.z);
        hitPoint = { x: b.rigid.pos.x - (push.x / pl) * 0.05, y: hitPoint.y, z: b.rigid.pos.z - (push.z / pl) * 0.05 };
        const J = strike(b.rigid, push, hitPoint, transfer);
        b.rigid.lastStruck = now;
        v.vel.x -= J.x / v.mass;
        v.vel.z -= J.z / v.mass;
      }
    }
    if (knocked.length) this.solidCache = null;
    return knocked;
  }

  /** Step the flying and sliding debris (rigid bodies against the ground, buildings and rigid props) */
  stepDebris(city: CityConfig, walls: readonly SolidBox[], dt: number): void {
    let all: SolidBox[] | null = null;
    for (const b of this.bodies) {
      if (!b.rigid || b.rigid.asleep) continue;
      all ??= joinSolids(walls, this.rigid());
      stepRigidProp(b.rigid, city, all, dt);
      if (b.rigid.asleep && b.mine) this.outgoing.add(b.id);
    }
  }

  private sync(b: PropBody, now: number): PropWire {
    const r = b.rigid!;
    return {
      id: b.id,
      remainingSec: clamp(b.knockedUntil - now, 0, RESPAWN_SEC),
      pos: { ...r.pos }, vel: { ...r.vel }, q: { ...r.q }, ang: { ...r.ang },
      asleep: r.asleep,
    };
  }

  /** What changed here for the other players: knocks, kicks and props coming to rest (#141) */
  takeOutgoing(now: number): PropWire[] {
    const out: PropWire[] = [];
    for (const id of this.outgoing) {
      const b = this.bodies.find((x) => x.id === id);
      if (b?.rigid && b.knockedUntil > 0) out.push(this.sync(b, now));
    }
    this.outgoing.clear();
    return out;
  }

  /** Every prop down right now, for a player joining the room (#141), or only those this player moved last */
  snapshot(now: number, onlyMine = false): PropWire[] {
    return this.bodies.filter((b) => b.rigid && b.knockedUntil > 0 && (b.mine || !onlyMine)).map((b) => this.sync(b, now));
  }

  /** This player hit it a moment ago, so what another player says of it now is from before that */
  private justStruck(b: PropBody, now: number): boolean {
    return !!b.mine && !!b.rigid && now - b.rigid.lastStruck < SAME_MOMENT;
  }

  /**
   * Another player knocked, kicked or settled these props: take their state (#141). When both hit one at the same moment
   * the `first` player's hit stands for everyone. `historical`: what lay about when the two met; `first` keeps its own.
   */
  receive(list: readonly PropWire[], now: number, first = false, historical = false): void {
    for (const s of list) {
      if (!usable(s)) continue;
      const b = this.bodies.find((x) => x.id === s.id);
      if (!b || b.hooked || !(b.knockable || HAULED_KG[b.asset])) continue;
      if (this.justStruck(b, now) && (first || s.asleep)) continue;
      if (historical && first && b.knockedUntil > 0) continue;
      const r = b.rest;
      b.rigid ??= makeRigidProp(r.x, r.y, r.z, r.yaw, r.w, r.h, r.d, PROP_ASSETS[b.asset].mass ?? HAULED_KG[b.asset] ?? 40);
      Object.assign(b.rigid, { pos: { ...s.pos }, vel: { ...s.vel }, q: { ...s.q }, ang: { ...s.ang }, asleep: s.asleep === true, calmFor: 0, awakeFor: 0, lastStruck: now });
      // 0 means standing, and a new game's clock starts there
      b.knockedUntil = Math.max(1e-6, now + clamp(s.remainingSec, 0, RESPAWN_SEC));
      b.mine = false;
      this.outgoing.delete(b.id);
    }
    if (list.length) this.solidCache = this.rigidCache = null;
  }

  /** The host stood these props back up (#141) */
  standUp(ids: readonly string[], now: number): void {
    for (const id of ids) {
      const b = this.bodies.find((x) => x.id === id);
      if (!b || b.knockedUntil === 0 || this.justStruck(b, now)) continue;
      b.knockedUntil = 0;
      b.rigid = null;
      b.mine = false;
    }
    if (ids.length) this.solidCache = this.rigidCache = null;
  }

  /** Debris still moving (renderers redraw these every frame) */
  get moving(): number {
    return this.bodies.reduce((n, b) => n + (b.rigid && !b.rigid.asleep ? 1 : 0), 0);
  }

  /** Where every prop stands when it is up */
  private boxIndex(): BoxIndex {
    if (!this.index || this.indexed.length !== this.bodies.length || this.bodies.some((b, i) => b !== this.indexed[i])) {
      this.indexed = [...this.bodies];
      this.index = new BoxIndex(this.bodies.map((b) => b.box));
    }
    return this.index;
  }

  /**
   * After vehicle physics: push each vehicle out of the standing props it overlaps (rigid props, and a light
   * prop a parked car rolled into) and take away its speed into them.
   */
  blockVehicles(vehicles: readonly CarBody[]): void {
    const index = this.boxIndex();
    for (const v of vehicles) {
      const { x, z } = v.pos, reach = (v.width + v.length) / 2;
      let near = index.near(x, z, reach);
      for (let n = 0; n < (near ?? this.bodies).length; n++) {
        const at = near ? near[n] : n, b = this.bodies[at];
        if (b.knockedUntil > 0 || (v.unshared && b.knockable)) continue;
        const mtv = carOverlap(v, b.box, 0);
        if (!mtv) continue;
        v.pos.x += mtv.nx * mtv.depth;
        v.pos.z += mtv.nz * mtv.depth;
        if (near && !BoxIndex.covers(x, z, v.pos.x, v.pos.z, reach)) [near, n] = [null, at]; // pushed far: all of them from here on
        const vn = v.vel.x * mtv.nx + v.vel.z * mtv.nz;
        if (vn < 0) {
          v.vel.x -= mtv.nx * vn * 1.3;
          v.vel.z -= mtv.nz * vn * 1.3;
          v.vel.x *= 0.85;
          v.vel.z *= 0.85;
        }
      }
    }
  }

  /**
   * Stand knocked props back up once their time is up and nothing stands in their footprint. Returns their ids.
   * In a room only the host does this and tells the others (#141), so they all stand up together.
   */
  respawn(now: number, occupants: readonly Pick<Mover, 'pos'>[], radius = 1.9): string[] {
    const up: string[] = [];
    for (const b of this.bodies) {
      if (b.knockedUntil === 0 || b.hooked || now < b.knockedUntil) continue;
      if (occupants.some((o) => overlaps(b.box, o.pos.x, o.pos.y, o.pos.z, radius, 2))) continue;
      b.knockedUntil = 0;
      b.rigid = null;
      b.mine = false;
      this.outgoing.delete(b.id);
      this.solidCache = this.rigidCache = null;
      up.push(b.id);
    }
    return up;
  }
}

/** A vertical cylinder (x, z, radius, from y up height) overlapping a box, with the same height bands as the movers' collisions */
function overlaps(box: SolidBox, x: number, y: number, z: number, radius: number, height: number): boolean {
  if (y + height <= box.minY + 0.05 || y + 0.42 >= box.maxY - 0.08) return false;
  const dx = x - clamp(x, box.minX, box.maxX);
  const dz = z - clamp(z, box.minZ, box.maxZ);
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Separating-axis test of a vehicle's footprint against a prop box (with the same height bands as the movers'
 * collisions). Returns the shortest push (unit normal away from the prop, and depth) or null when apart.
 */
function carOverlap(v: CarBody, box: SolidBox, margin: number): { nx: number; nz: number; depth: number } | null {
  // At any yaw, each projected half-extent is at most the sum of the padded
  // half-extents. Reject distant props before trig and allocating SAT axes.
  const reach = (v.width + v.length) * 0.5 + 2 * margin;
  if (v.pos.x + reach < box.minX || v.pos.x - reach > box.maxX ||
      v.pos.z + reach < box.minZ || v.pos.z - reach > box.maxZ) return null;
  if (v.pos.y + v.height <= box.minY + 0.05 || v.pos.y + 0.3 >= box.maxY - 0.08) return null;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  const hw = v.width / 2 + margin;
  const hl = v.length / 2 + margin;
  const bx = (box.minX + box.maxX) / 2;
  const bz = (box.minZ + box.maxZ) / 2;
  const bhx = (box.maxX - box.minX) / 2;
  const bhz = (box.maxZ - box.minZ) / 2;
  const dx = v.pos.x - bx;
  const dz = v.pos.z - bz;
  let best: { nx: number; nz: number; depth: number } | null = null;
  // axes: world x, world z, car right, car forward
  for (const [ax, az] of [[1, 0], [0, 1], [fz, -fx], [fx, fz]]) {
    const carR = hw * Math.abs(ax * fz - az * fx) + hl * Math.abs(ax * fx + az * fz);
    const boxR = bhx * Math.abs(ax) + bhz * Math.abs(az);
    const d = dx * ax + dz * az;
    const depth = carR + boxR - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: d >= 0 ? ax : -ax, nz: d >= 0 ? az : -az, depth };
  }
  return best;
}

/** A point inside a vehicle's footprint (grown by margin) and below its roof */
function insideFootprint(v: CarBody, c: { x: number; y: number; z: number }, margin: number): boolean {
  if (c.y > v.pos.y + v.height || c.y < v.pos.y - 0.3) return false;
  const dx = c.x - v.pos.x;
  const dz = c.z - v.pos.z;
  const fx = Math.sin(v.yaw);
  const fz = Math.cos(v.yaw);
  return Math.abs(dx * fz - dz * fx) < v.width / 2 + margin && Math.abs(dx * fx + dz * fz) < v.length / 2 + margin;
}
