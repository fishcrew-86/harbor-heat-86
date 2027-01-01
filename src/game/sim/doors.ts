import type { CityConfig, DoorSide, Vec3 } from '../data/types';
import type { SolidBox } from './math';

/**
 * Working doors (#273). A door sits in a building's opening and has one number, `open` (0 shut .. 1 open), that
 * the simulation steps, the colliders follow and the renderer draws. Garage doors come first: roll-up doors on the
 * hideout units and sliding doors on the hangars. They are derived from each building's `interior`, so a new hideout
 * or hangar gets its door without extra data.
 *
 * Shops, public buildings and the lab have push-through swing doors (#280): two leaves on a spring that swing away from whoever
 * walks into them and fall shut behind. They give way to everyone, so they have no button and block nothing,
 * unless the shop is shut and has locked them (#558).
 */
export interface DoorDef {
  id: string;
  buildingId: string;
  kind: 'rollup' | 'slide' | 'swing' | 'security';
  label: string;
  /** Centre of the opening on the door's own plane, at floor level */
  x: number;
  z: number;
  baseY: number;
  /** Outward normal of the wall; the opening runs along (-nz, nx) */
  nx: number;
  nz: number;
  width: number;
  height: number;
  wallThickness: number;
  accent: number;
  /** A swing door's look: glass for shops, solid below the window for public buildings */
  solid?: boolean;
  /** A front door at home: panels and knobs, no push bars */
  home?: boolean;
  /** A security door only a heist opens; other security doors open for a keycard */
  vault?: boolean;
  /** A cell door: no sensor and no keycard, only pressDoor */
  cell?: boolean;
  /** Drawn with its heist (render/vaultHeistFx.ts) */
  drawnBy?: string;
  /** A vault door that a keycard opens too */
  card?: boolean;
  /** A roll-up that rests open and only drops when a Big Score goes loud (#860); see shutters.ts */
  shutter?: boolean;
}

export interface DoorState {
  def: DoorDef;
  /** 0 shut .. 1 open. A swing door's is signed: 1 swung fully outward, -1 fully inward */
  open: number;
  /** A swing door's speed, in `open` per second */
  swing?: number;
  /** Seconds the door still wants to stay open */
  hold: number;
  /** Shut for business (#558): nobody gets in, and whoever is inside can still push their way out */
  locked?: boolean;
  /** A locked door letting someone out right now */
  leaving?: boolean;
  /** Whether a locked door blocked the way when the colliders were last built */
  blocking?: boolean;
  /** A vault's outer door (sim/vaultHeist.ts): how far open its heist wants it. No sensor moves it, not even from inside. */
  to?: number;
  /** It shuts with a slam */
  slams?: boolean;
  /** A shutter that has come down and not been forced yet */
  dropped?: boolean;
  /** Which way it last moved, for sound and the button lamp */
  moving: -1 | 0 | 1;
}

/** Someone a door can react to. Parked vehicles are bodies that only stop a door from closing. */
export interface DoorUser {
  pos: Vec3;
  yaw: number;
  speed: number;
  driving: boolean;
  /** Doors of this building open by themselves as the user arrives */
  ownsBuildingId: string | null;
  /** Another building whose garage door opens for the car being driven */
  expectedAt?: string | null;
  /** Carries something the building's security doors accept */
  hasAccess?: (buildingId: string) => boolean;
}

export interface DoorBody {
  pos: Vec3;
  /** Distance from `pos` that must be clear of the door */
  radius: number;
  /** How it is moving, for anything that can push a swing door. Without it a body only keeps an open one from closing. */
  vel?: { x: number; z: number };
  /** The player's chase camera, which only swing doors wait for: the others are solid, and the camera stays clear of them */
  camera?: boolean;
}

const NORMAL: Record<DoorSide, [number, number]> = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const OPEN_SEC = { rollup: 1.6, slide: 3, security: 0.5 };
const CLOSE_SEC = { rollup: 2.2, slide: 3.6, security: 0.9 };
const VAULT_OPEN_SEC = 2.6, VAULT_SLAM_SEC = 0.4;
/** How long a door waits after the last person near it has gone, and after someone presses its button */
const LINGER_SEC = 1.5;
const BUTTON_HOLD_SEC = 6;
const PANEL_DEPTH = 0.16;
/** Sliding doors hang on the outside of the wall: two panels a side, one in front of the other */
export const SLIDE_PANEL_OFFSETS = [0.14, 0.32];
/** How far a swing door's leaves turn, in radians: fully open they stop just short of square to the wall */
export const SWING_ANGLE = 1.45;
/** A swing door's spring, pushed and let go: stiffness and damping. Pushed, it only carries the leaves on after the
 *  shove; let go, it swings a little past shut and settles. */
const PUSH_SPRING = [85, 15];
const RETURN_SPRING = [26, 5.4];
/** How long it hangs open after the last push */
const SWING_LINGER_SEC = 0.4;

const HOME_DOOR_COLORS = [0x2f5a52, 0x8a3f30, 0x34506e, 0xb8893a];
/** Painted steel for the police and the prison, oak for City Hall */
const PUBLIC_DOOR_COLORS: Record<string, number> = { police_station: 0x2f4a6b, city_hall: 0x7a4b28, prison: 0x5d666c, casino: 0x5a2a36, evidence_lockup: 0x2f4a6b, art_gallery: 0x7a5a3c, art_gallery_first: 0x7a5a3c, art_gallery_second: 0x7a5a3c };
/** Big Scores that are open to the public like a shop */
const PUSH_THROUGH = new Set(['jewelry_exchange', 'casino', 'evidence_lockup', 'art_gallery', 'art_gallery_first', 'art_gallery_second']);

/** A pair of swing doors in every street and staff entrance of the shops and public buildings */
export function buildSwingDoors(city: CityConfig): DoorDef[] {
  return city.buildings.flatMap((b) => {
    const intr = b.interior;
    if (!intr || (intr.role !== 'quick_stop' && intr.role !== 'front_shop' && intr.role !== 'lab' && !PUSH_THROUGH.has(intr.dressing ?? ''))) return [];
    const sides = [intr.doorSide, intr.secondaryDoorSide, ...(intr.additionalDoorSides ?? [])].filter((s): s is DoorSide => s !== undefined && s !== intr.dockSide);
    const hatches = (intr.roofDoors ?? []).map((d): DoorDef => ({ ...d, buildingId: b.id, kind: 'swing', label: 'roof door', accent: 0x4b5153, solid: true }))
      .concat((intr.innerDoors ?? []).map((d) => ({ ...d, buildingId: b.id, kind: 'swing', label: 'door', solid: true })));
    // an entrance the map gives a keycard door of its own gets no swing door as well (#944)
    const carded = (side: DoorSide) => {
      const [nx, nz] = NORMAL[side], off = intr.doorOffsets?.[side] ?? 0, out = (nx ? b.width : b.depth) / 2;
      return city.securityDoors?.some((d) => d.buildingId === b.id && Math.hypot(d.x - (b.x + nx * out + (nz ? off : 0)), d.z - (b.z + nz * out + (nx ? off : 0))) < 0.6);
    };
    return hatches.concat(sides.filter((side) => !carded(side)).map((side): DoorDef => {
      const [nx, nz] = NORMAL[side];
      const off = intr.doorOffsets?.[side] ?? 0;
      const size = intr.doorSizes?.[side] ?? { width: intr.doorWidth, height: intr.doorHeight };
      const out = (nx ? b.width : b.depth) / 2 - intr.wallThickness / 2;
      const glassFront = intr.dressing === 'casino' && side === intr.doorSide; // glass and brass off the street, painted steel elsewhere
      return {
        id: `${b.id}_door_${side}`, buildingId: b.id, kind: 'swing', label: 'door',
        x: b.x + nx * out + (nz ? off : 0), z: b.z + nz * out + (nx ? off : 0), baseY: b.baseY, nx, nz,
        width: size.width, height: size.height, wallThickness: intr.wallThickness,
        accent: glassFront ? 0xd6a24a : b.houseRoof ? HOME_DOOR_COLORS[b.id.length * 3 + b.id.charCodeAt(b.id.length - 1) & 3] : PUBLIC_DOOR_COLORS[intr.dressing ?? ''] ?? b.accentColor ?? b.color, home: Boolean(b.houseRoof), solid: intr.dressing !== undefined && (intr.dressing === 'walk_in' ? Boolean(b.houseRoof) : !/tower|jewelry|gallery/.test(intr.dressing) && !glassFront),
      };
    }));
  });
}

export function buildGarageDoors(city: CityConfig): DoorDef[] {
  return city.buildings.flatMap((b) => {
    const intr = b.interior;
    if (!intr || (intr.role !== 'hideout' && intr.role !== 'hangar' && !intr.dockSide)) return [];
    const side = intr.dockSide ?? intr.doorSide;
    const kind = intr.role === 'hangar' ? 'slide' as const : 'rollup' as const;
    const [nx, nz] = NORMAL[side];
    const off = intr.doorOffsets?.[side] ?? 0;
    const size = intr.doorSizes?.[side] ?? { width: intr.doorWidth, height: intr.doorHeight };
    // a roll-up door runs in the middle of the wall, so its slats disappear up into the lintel
    const out = (nx ? b.width : b.depth) / 2 - (kind === 'rollup' ? intr.wallThickness / 2 : 0);
    return [{
      id: `${b.id}_door`, buildingId: b.id, kind, label: intr.dockSide && intr.dressing !== 'walk_in' ? 'loading dock' : kind === 'slide' ? 'hangar door' : 'garage door',
      x: b.x + nx * out + (nz ? off : 0), z: b.z + nz * out + (nx ? off : 0), baseY: b.baseY, nx, nz,
      width: size.width, height: size.height, wallThickness: intr.wallThickness, accent: b.accentColor ?? b.color,
    }];
  });
}

/** The keycard doors inside buildings, from the map */
export function buildSecurityDoors(city: CityConfig): DoorDef[] {
  return (city.securityDoors ?? []).map((d) => ({ ...d, kind: 'security', wallThickness: d.vault ? 0.5 : 0.3, accent: d.vault ? 0xd9a62e : 0x14b8a6 }));
}

export const takesCard = (d: DoorDef) => !d.vault || Boolean(d.card);

/** A shut security door right in front of the user that won't open for them, for the prompt */
export function lockedDoorAhead(doors: readonly DoorState[], u: DoorUser): DoorState | null {
  return doors.find(({ def, open, hold }) => {
    if (def.kind !== 'security' || def.cell || u.driving || open > 0 || hold > 0 || !levelWith(def, u.pos)) return false;
    const { out, along } = toDoor(def, u.pos);
    return out > 0 && out < 2 && Math.abs(along) < def.width / 2 + 0.5 && facing(def, u, out) && !(takesCard(def) && u.hasAccess?.(def.buildingId));
  }) ?? null;
}

/** A point in door space: `out` metres in front of the door (negative inside), `along` metres from its centre */
function toDoor(d: DoorDef, p: Vec3): { out: number; along: number } {
  const dx = p.x - d.x;
  const dz = p.z - d.z;
  return { out: dx * d.nx + dz * d.nz, along: -dx * d.nz + dz * d.nx };
}

const levelWith = (d: DoorDef, p: Vec3) => p.y > d.baseY - 1.5 && p.y < d.baseY + d.height;

/** True while the user is heading (or, stopped, pointing) at the door */
function facing(d: DoorDef, u: DoorUser, out: number): boolean {
  const toward = -Math.sign(out) * (Math.sin(u.yaw) * d.nx + Math.cos(u.yaw) * d.nz);
  return (u.driving && u.speed < -0.5 ? -toward : toward) > 0.5; // reversing in counts
}

/** The door's own sensor: anyone leaving, and the owner arriving */
function sensed(d: DoorDef, u: DoorUser): boolean {
  if (d.cell || d.shutter || !levelWith(d, u.pos)) return false;
  const { out, along } = toDoor(d, u.pos);
  if (Math.abs(along) > d.width / 2 + (u.driving ? 2.5 : 1)) return false;
  if (d.kind === 'security') return !u.driving && (out < 0 ? out > -2.4 : out < 2.6 && takesCard(d) && Boolean(u.hasAccess?.(d.buildingId)));
  if (out < 0) return u.driving ? out > -11 && facing(d, u, out) : out > -3.2;
  if (u.ownsBuildingId !== d.buildingId && u.expectedAt !== d.buildingId) return false;
  return u.driving ? out < 14 + Math.abs(u.speed) * 0.9 && facing(d, u, out) : out < 5;
}

/** A shut door the user could open with [E]: from outside, close by on foot or lined up in front of it in a car */
export function doorInReach(doors: readonly DoorState[], u: DoorUser): DoorState | null {
  return doors.find(({ def, open, hold }) => {
    if (def.kind === 'swing' || def.kind === 'security' || def.shutter || open > 0.05 || hold > 0 || !levelWith(def, u.pos)) return false;
    const { out, along } = toDoor(def, u.pos);
    if (out < 0 || out > (u.driving ? 14 : 3.5) || Math.abs(along) > def.width / 2 + (u.driving ? 0 : 1.5)) return false;
    return facing(def, u, out);
  }) ?? null;
}

/** Holds a door open: for its button's few seconds, or for as long as a release asks */
export function pressDoor(door: DoorState, holdSec = BUTTON_HOLD_SEC): void {
  door.hold = Math.max(door.hold, holdSec);
}

/** How far ahead of a swing door someone walking at it on purpose reaches out and pushes it */
const REACH_AHEAD_M = 1.8;

/**
 * Someone walking through a swing door on purpose (a raiding officer, #517) pushes it open a step ahead, like a hand on
 * the glass, instead of walking into the shut panel. Once it has swung, `stepDoors` holds it for them as for anyone.
 */
export function reachAhead(doors: readonly DoorState[], pos: Vec3, vel: { x: number; z: number }, dt: number): void {
  for (const door of doors) {
    const { def } = door;
    if (def.kind !== 'swing' || !levelWith(def, pos)) continue;
    const { out, along } = toDoor(def, pos);
    const v = vel.x * def.nx + vel.z * def.nz;
    if (Math.abs(along) > def.width / 2 + 0.2 || Math.abs(out) > REACH_AHEAD_M || Math.abs(v) < 0.5 || v * out > 0) continue;
    const side = Math.sign(v);
    if (door.open * side >= 0.3) continue;
    door.open = Math.min(0.3, Math.max(0, door.open * side) + dt * 2) * side;
    door.swing = Math.max((door.swing ?? 0) * side, 1.5) * side;
    door.hold = Math.max(door.hold, SWING_LINGER_SEC);
  }
}

/** How far ahead of its centre a moving body touches a door: a walker's hand or leading foot, a car's bumper */
const touch = (b: DoorBody) => b.radius + (b.radius > 1 ? 0 : 0.2);

/** Which way a body is pushing a swing door: 1 outward, -1 inward, 0 not at all */
function push({ def, open }: DoorState, b: DoorBody): number {
  if (!levelWith(def, b.pos)) return 0;
  const { out, along } = toDoor(def, b.pos);
  if (Math.abs(along) > def.width / 2 + 0.2) return 0;
  const reach = b.radius - 0.1;
  if (Math.abs(open) > 0.15) {
    // already swung: held by anyone in the doorway or in the way of the leaves coming back
    const side = Math.sign(open);
    return out * side > -reach && out * side < def.width / 2 + b.radius ? side : 0;
  }
  if (!b.vel) return 0;
  const v = b.vel.x * def.nx + b.vel.z * def.nz;
  // shut until it is touched: no sensor, so it never opens ahead of anyone
  if (Math.abs(v) > 0.3) return Math.abs(out) < touch(b) && (v * out < 0 || Math.abs(out) < 0.1) ? Math.sign(v) : 0;
  return Math.abs(out) < reach ? -Math.sign(out) || 1 : 0;
}

/** Moves the leaves with the body shoving them: at least as far as it has come, and no faster than it is going */
function shove(door: DoorState, b: DoorBody, side: number, dt: number): void {
  const { def } = door;
  const v = b.vel ? (b.vel.x * def.nx + b.vel.z * def.nz) * side : 0;
  if (v <= 0.3) return;
  const { out, along } = toDoor(def, b.pos);
  const halfBody = b.radius > 1 ? 0.9 : 0.25;
  const lever = Math.max(0.4, def.width / 2 - 0.1 - Math.abs(along) - halfBody);
  const rate = v / lever / SWING_ANGLE;
  const open = door.open * side;
  const reached = Math.min(1, Math.atan2(out * side + touch(b), lever) / SWING_ANGLE);
  if (reached <= open) return;
  door.open = Math.min(reached, Math.max(0, open) + rate * 1.2 * dt) * side;
  door.swing = Math.max((door.swing ?? 0) * side, rate) * side;
}

/** Whoever stands just inside a locked door, on their way out */
function leaving(def: DoorDef, bodies: readonly DoorBody[]): boolean {
  return bodies.some((b) => {
    if (!b.vel || !levelWith(def, b.pos)) return false;
    const { out, along } = toDoor(def, b.pos);
    return out > -1.4 && out < 0.2 && Math.abs(along) < def.width / 2 + 0.3;
  });
}

function stepSwing(door: DoorState, bodies: readonly DoorBody[], dt: number): void {
  let to = 0;
  for (const b of bodies) {
    const side = push(door, b);
    if (!side || (to && side !== to) || (door.locked && (side < 0 || !door.leaving))) continue;
    to = side;
    shove(door, b, side, dt);
  }
  door.hold = to ? SWING_LINGER_SEC : Math.max(0, door.hold - dt);
  if (!to && door.hold > 0) to = Math.sign(door.open);
  if (!to && door.open === 0) return;
  const [k, c] = to ? PUSH_SPRING : RETURN_SPRING;
  const v = (door.swing ?? 0) + (k * (to - door.open) - c * (door.swing ?? 0)) * dt;
  const open = Math.max(-1, Math.min(1, door.open + v * dt));
  const settled = !to && Math.abs(open) < 0.01 && Math.abs(v) < 0.08;
  door.open = settled ? 0 : open;
  door.swing = settled || Math.abs(open) === 1 ? 0 : v;
  door.moving = settled ? 0 : to ? 1 : -1;
}

/** A swing door blocks nobody unless it is locked, and then not while someone leaves by it */
const swingBlocks = (d: DoorState) => Boolean(d.locked && !d.leaving);

/** Further than this past its own width and the body's size, nobody can push a swing door or be in its way (m) */
const SWING_REACH = 3;

/** Steps every door; true when any that can block something moved, so the caller knows to rebuild the colliders. */
export function stepDoors(doors: readonly DoorState[], users: readonly DoorUser[], bodies: readonly DoorBody[], dt: number): boolean {
  let moved = false;
  const n = bodies.length, xs = new Float64Array(n), zs = new Float64Array(n), sizes = new Float64Array(n);
  for (let i = 0; i < n; i++) [xs[i], zs[i], sizes[i]] = [bodies[i].pos.x, bodies[i].pos.z, bodies[i].radius];
  for (const door of doors) {
    const { def } = door;
    if (def.kind === 'swing') {
      // hardly anyone is ever near a given door
      const near: DoorBody[] = [];
      for (let i = 0; i < xs.length; i++) {
        const far = def.width + SWING_REACH + sizes[i];
        if (Math.abs(xs[i] - def.x) <= far && Math.abs(zs[i] - def.z) <= far) near.push(bodies[i]);
      }
      door.leaving = Boolean(door.locked) && leaving(def, near);
      stepSwing(door, near, dt);
      const blocking = swingBlocks(door);
      moved ||= blocking !== Boolean(door.blocking);
      door.blocking = blocking;
      continue;
    }
    const inTheWay = () => bodies.some((b) => {
      if (b.camera || !levelWith(def, b.pos)) return false;
      const { out, along } = toDoor(def, b.pos);
      return Math.abs(out) < b.radius + 0.5 && Math.abs(along) < def.width / 2 + b.radius;
    });
    if (door.to !== undefined) {
      const before = door.open, way = Math.sign(door.to - before);
      if (way < 0 && !inTheWay()) door.open = Math.max(door.to, before - dt / (door.slams ? VAULT_SLAM_SEC : VAULT_OPEN_SEC));
      else if (way > 0) door.open = Math.min(door.to, before + dt / VAULT_OPEN_SEC);
      door.moving = Math.sign(door.open - before) as DoorState['moving'];
      moved ||= door.moving !== 0;
      continue;
    }
    door.hold = def.shutter && !door.dropped ? LINGER_SEC : Math.max(0, door.hold - dt);
    if (users.some((u) => sensed(def, u))) door.hold = Math.max(door.hold, LINGER_SEC);
    // never close on someone or something: reopen and wait for the way to clear
    if (door.hold === 0 && door.open > 0 && inTheWay()) door.hold = LINGER_SEC;
    const before = door.open;
    door.open = door.hold > 0
      ? Math.min(1, before + dt / (def.vault ? VAULT_OPEN_SEC : OPEN_SEC[def.kind]))
      : Math.max(0, before - dt / CLOSE_SEC[def.kind]);
    door.moving = Math.sign(door.open - before) as DoorState['moving'];
    moved ||= door.moving !== 0;
  }
  return moved;
}

/** Where a sliding door's four panels are: centre along the opening, and how far out from the wall */
export function slidePanels(def: DoorDef, open: number): { along: number; out: number; width: number }[] {
  const w = def.width / 4;
  return [-1, 1].flatMap((s) => [
    { along: s * (w * 0.5 + 2 * w * open), out: SLIDE_PANEL_OFFSETS[1], width: w },
    { along: s * (w * 1.5 + w * open), out: SLIDE_PANEL_OFFSETS[0], width: w },
  ]);
}

/** A security door's two leaves part into the wall: their centres along the opening */
export const securityLeaves = (def: DoorDef, open: number): number[] => [-1, 1].map((s) => s * def.width * (0.25 + 0.5 * open));

/** What the doors block right now. A roll-up's box rises with its bottom edge; a sliding door's panels part. */
export function buildDoorColliders(doors: readonly DoorState[]): SolidBox[] {
  return doors.flatMap((door) => {
    const { def, open } = door;
    if (def.kind === 'swing' && !swingBlocks(door)) return [];
    const box = (id: string, along: number, out: number, width: number, minY: number): SolidBox => {
      const cx = def.x + def.nx * out - def.nz * along;
      const cz = def.z + def.nz * out + def.nx * along;
      const hx = def.nx ? PANEL_DEPTH / 2 : width / 2;
      const hz = def.nx ? width / 2 : PANEL_DEPTH / 2;
      return { id, minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, minY, maxY: def.baseY + def.height };
    };
    if (def.kind === 'slide') return slidePanels(def, open).map((p, i) => box(`${def.id}_${i}`, p.along, p.out, p.width, def.baseY));
    if (def.kind === 'security') return open >= 0.98 ? [] : securityLeaves(def, open).map((along, i) => box(`${def.id}_${i}`, along, 0, def.width / 2, def.baseY));
    if (def.kind === 'swing') return [box(def.id, 0, 0, def.width, def.baseY)];
    return open >= 0.98 ? [] : [box(def.id, 0, 0, def.width, def.baseY + def.height * open)];
  });
}
