import { REAL_ESTATE_TIERS } from './economyConfig';
import type { BuildingDef, DoorSide, Vec3 } from './types';

export type HideoutTier = 1 | 2 | 3;
export type HiddenStorageKind = 'floor_safe' | 'wall_safe' | 'hidden_room';

export interface HideoutListing {
  id: string;
  name: string;
  district: string;
  tier: HideoutTier;
  costClean: number;
  storageKind: HiddenStorageKind;
  storageLabel: string;
  hiddenSlots: number;
  hiddenCash: number;
  maxAiFleet: number;
  powerCap: number;
}

const STORAGE_BY_TIER: Record<HideoutTier, { kind: HiddenStorageKind; label: string }> = {
  1: { kind: 'floor_safe', label: 'Floorboard Safe' },
  2: { kind: 'wall_safe', label: 'Concealed Wall Safe' },
  3: { kind: 'hidden_room', label: 'Secret Hidden Room' },
};

/** Classify any `role === 'hideout'` building into a purchasable tier & hidden-storage type (#217). */
export function getHideoutListing(b: BuildingDef): HideoutListing | null {
  if (b.interior?.role !== 'hideout') return null;
  let tier: HideoutTier = 3;
  let costClean = REAL_ESTATE_TIERS[3].costClean;
  if (b.garageBayNumber !== undefined && b.garageBayNumber <= 8) {
    tier = 1;
    costClean = 8000;
  } else if (b.id === 'alder_house_16') {
    tier = 3;
    costClean = 36000;
  } else if (b.id.startsWith('alder_house_')) {
    tier = 2;
    costClean = 24000;
  } else if (b.id.startsWith('motel_annex_')) {
    tier = 2;
    costClean = REAL_ESTATE_TIERS[2].costClean;
  }
  const spec = REAL_ESTATE_TIERS[tier];
  const storage = STORAGE_BY_TIER[tier];
  return {
    id: b.id,
    name: b.name,
    district: b.district,
    tier,
    costClean,
    storageKind: storage.kind,
    storageLabel: storage.label,
    hiddenSlots: spec.hiddenSlots,
    hiddenCash: spec.hiddenCash,
    maxAiFleet: spec.maxAiFleet,
    powerCap: spec.powerCap,
  };
}

/** Rotation (around Y) that aligns local -Z with the doorway side and local +Z with the back wall. */
export function hideoutBackYaw(doorSide: DoorSide): number {
  switch (doorSide) {
    case 'north': return 0;
    case 'south': return Math.PI;
    case 'east': return -Math.PI / 2;
    case 'west': return Math.PI / 2;
  }
}

/** Convert a local point (lx right, lz toward back wall) inside a hideout into world coordinates. */
export function hideoutLocalToWorld(b: BuildingDef, lx: number, ly: number, lz: number): Vec3 {
  const yaw = hideoutBackYaw(b.interior?.doorSide ?? 'north');
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: b.x + lx * cos + lz * sin,
    y: b.baseY + ly,
    z: b.z - lx * sin + lz * cos,
  };
}

/** Opposite wall of a doorway side. */
function oppositeSide(side: DoorSide): DoorSide {
  switch (side) {
    case 'north': return 'south';
    case 'south': return 'north';
    case 'east': return 'west';
    case 'west': return 'east';
  }
}

/** True when a hideout has a rear door opposite its primary door (e.g. Marsh Point Boathouse boat door). */
export function hideoutHasRearDoor(b: BuildingDef): boolean {
  const intr = b.interior;
  if (!intr) return false;
  const back = oppositeSide(intr.doorSide);
  return intr.secondaryDoorSide === back || Boolean(intr.additionalDoorSides?.includes(back));
}

/** The For Sale Keypad's spot in hideout space: on the front wall, clear of the garage door and its button (#273) */
export function hideoutKeypadLocal(b: BuildingDef): { lx: number; lz: number } {
  const doorSide = b.interior?.doorSide ?? 'north';
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const hw = (alongZ ? b.width : b.depth) / 2;
  const hd = (alongZ ? b.depth : b.width) / 2;
  const { doorWidth = 7, wallThickness = 0.6 } = b.interior ?? {};
  return { lx: -Math.min(hw - wallThickness - 0.4, doorWidth / 2 + 1.3), lz: -hd + wallThickness + 0.14 };
}

/** World position of the For Sale Keypad mounted beside a hideout's primary doorway (#217 review, ADR-022). */
export function getHideoutKeypadWorldPos(b: BuildingDef): Vec3 {
  const { lx, lz } = hideoutKeypadLocal(b);
  return hideoutLocalToWorld(b, lx, 0, lz);
}

/** World position of the Hidden Safe (Tier 1/2) or Secret Hidden Room interior (Tier 3) inside a hideout. */
export function getHideoutStorageWorldPos(b: BuildingDef): Vec3 {
  const listing = getHideoutListing(b);
  const doorSide = b.interior?.doorSide ?? 'north';
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const spanW = alongZ ? b.width : b.depth;
  const spanD = alongZ ? b.depth : b.width;
  const hw = spanW / 2;
  const hd = spanD / 2;
  const rearOpen = hideoutHasRearDoor(b);
  if (listing?.storageKind === 'hidden_room') {
    return hideoutLocalToWorld(b, -hw + 3.2, 0, rearOpen ? 0.2 : hd - 2.6);
  }
  if (listing?.storageKind === 'wall_safe') {
    return hideoutLocalToWorld(b, -hw + 2.4, 0, rearOpen ? 0.2 : hd - 1.8);
  }
  return hideoutLocalToWorld(b, -hw + 3.4, 0, rearOpen ? 0.2 : hd - 2.2);
}

/** The fuse box on the front wall, on the other side of the door from the keypad (#806): in hideout space, and in the world */
export function hideoutFuseBoxLocal(b: BuildingDef): { lx: number; lz: number } {
  const { doorSide = 'north', doorWidth = 7, wallThickness = 0.6 } = b.interior ?? {};
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const ix = (alongZ ? b.width : b.depth) / 2 - wallThickness, iz = (alongZ ? b.depth : b.width) / 2 - wallThickness;
  return { lx: Math.min(ix - 0.45, doorWidth / 2 + 2), lz: -iz + 0.045 };
}

export function getHideoutFuseBoxWorldPos(b: BuildingDef): Vec3 {
  const { lx, lz } = hideoutFuseBoxLocal(b);
  return hideoutLocalToWorld(b, lx, 0, lz);
}

export interface HideoutPlacementSlot {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Clean floor & workbench snap slots inside a hideout (#220, ADR-022), aligned with `dressHideoutInterior`.
 * Local +Z is the back wall opposite the doorway; east wall (+X) carries the Item Placement Workbench.
 */
export function getHideoutPlacementSlots(b: BuildingDef): HideoutPlacementSlot[] {
  const doorSide = b.interior?.doorSide ?? 'north';
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const spanW = alongZ ? b.width : b.depth;
  const spanD = alongZ ? b.depth : b.width;
  const hw = spanW / 2;
  const hd = spanD / 2;
  const wallT = b.interior?.wallThickness ?? 0.6;
  const sideWallX = hw - wallT - 0.08;
  const baseYaw = hideoutBackYaw(doorSide);

  const slots: HideoutPlacementSlot[] = [];
  const add = (id: string, label: string, lx: number, ly: number, lz: number, localYaw = 0) => {
    const p = hideoutLocalToWorld(b, lx, ly, lz);
    slots.push({ id, label, x: p.x, y: p.y, z: p.z, yaw: baseYaw + localYaw });
  };

  // 3 elevated workbench slots along the east Item Bench (bench top is y = 0.98)
  const benchX = sideWallX - 0.7;
  add('bench_1', 'Workbench North', benchX, 0.98, -0.6, -Math.PI / 2);
  add('bench_2', 'Workbench Center', benchX, 0.98, 0.8, -Math.PI / 2);
  add('bench_3', 'Workbench South', benchX, 0.98, 2.2, -Math.PI / 2);

  // 4 clean floor stations in the main bay clear of the doorway, desk, and safe
  add('floor_1', 'Bay Floor West 1', -hw + 2.0, 0.02, -1.0, Math.PI / 2);
  add('floor_2', 'Bay Floor West 2', -hw + 2.0, 0.02, 0.8, Math.PI / 2);
  add('floor_3', 'Bay Floor Center 1', 0.2, 0.02, -0.6, Math.PI); // fronts face the doorway
  add('floor_4', 'Bay Floor Center 2', 0.2, 0.02, 1.4, Math.PI);

  if (hiddenRoom(b)) {
    add('hidden_1', 'Hidden Room · East', -hw + 4.5, 0.02, hd - 2.1, -Math.PI / 2);
    add('hidden_2', 'Hidden Room · Entry', -hw + 4.5, 0.02, hd - 3.5, -Math.PI / 2);
  }
  return slots;
}

/** True when world (x, z) sits cleanly inside the hideout's walkable interior walls with `margin` clearance. */
export function isPointInsideHideoutPlacementBounds(b: BuildingDef, x: number, z: number, margin = 0.75): boolean {
  const wallT = b.interior?.wallThickness ?? 0.6;
  const pad = wallT + margin;
  return (
    Math.abs(x - b.x) <= Math.max(0.5, b.width / 2 - pad) &&
    Math.abs(z - b.z) <= Math.max(0.5, b.depth / 2 - pad)
  );
}


// Cardinal rotations keep the rendered partitions and their collision boxes axis aligned.
export const ROOM_SLIDE = 2.1;
function makeRoom(b: BuildingDef) {
  if (getHideoutListing(b)?.storageKind !== 'hidden_room' || hideoutHasRearDoor(b)) return null;
  const side = b.interior!.doorSide;
  const alongZ = side === 'north' || side === 'south';
  const left = -(alongZ ? b.width : b.depth) / 2;
  const back = (alongZ ? b.depth : b.width) / 2;
  const front = back - 4.6;
  const at = (x: number, z: number) => hideoutLocalToWorld(b, left + x, 0, front + z);
  const box = (name: string, x: number, z: number, w: number, d: number) => {
    const p = at(x, z);
    const dx = (alongZ ? w : d) / 2, dz = (alongZ ? d : w) / 2;
    return { id: b.id + ':' + name, minX: p.x - dx, maxX: p.x + dx, minZ: p.z - dz,
      maxZ: p.z + dz, minY: b.baseY, maxY: b.baseY + 3.6 };
  };
  const walls = [
    box('partition', 5.6, 2.3, .28, 4.6),
    box('west', .8, 0, 1.6, .28),
    box('east', 4.65, 0, 1.9, .28),
    box('shelf', .95, 2.2, .75, 3.2),
    box('vault', 2.8, 3.4, 2.1, .95),
  ];
  const panel = (open: number) => box('panel', 2.65 + ROOM_SLIDE * open, -.2, ROOM_SLIDE, .14);
  const inside = box('room', 2.8, 2.37, 5.32, 4.46);
  const contains = (p: { x: number; z: number }) =>
    p.x > inside.minX && p.x < inside.maxX && p.z > inside.minZ && p.z < inside.maxZ;
  return { walls, panel, contains, control: at(2.65, -.2), threshold: panel(0) };
}

const rooms = new WeakMap<BuildingDef, ReturnType<typeof makeRoom>>();
export function hiddenRoom(b: BuildingDef) {
  if (!rooms.has(b)) rooms.set(b, makeRoom(b));
  return rooms.get(b) ?? null;
}

/**
 * The built-in Item Bench and safe that `dressHideoutInterior` draws in every hideout, as boxes to walk around. They
 * reach into the wall behind them, so nobody can be pushed into a gap at the back.
 */
export function hideoutFixtures(b: BuildingDef) {
  const listing = getHideoutListing(b);
  if (!listing) return [];
  const side = b.interior!.doorSide;
  const alongZ = side === 'north' || side === 'south';
  const hw = (alongZ ? b.width : b.depth) / 2;
  const hd = (alongZ ? b.depth : b.width) / 2;
  const box = (name: string, x0: number, x1: number, z0: number, z1: number, height: number) => {
    const p = hideoutLocalToWorld(b, x0, 0, z0), q = hideoutLocalToWorld(b, x1, 0, z1);
    return { id: `${b.id}:${name}`, minX: Math.min(p.x, q.x), maxX: Math.max(p.x, q.x), minZ: Math.min(p.z, q.z),
      maxZ: Math.max(p.z, q.z), minY: b.baseY, maxY: b.baseY + height };
  };
  const benchX = hw - b.interior!.wallThickness - 0.78;
  const bench = box('bench', benchX - 0.66, hw, 0.8 - 2.18, 0.8 + 2.18, 0.98);
  if (hiddenRoom(b)) return [bench]; // its safe stands inside the room, with the room's own walls
  return [bench, listing.storageKind === 'wall_safe'
    ? box('safe', -hw + 1.4, -hw + 3.6, hd - 1.47, hd, 2.35)
    : box('safe', -hw + 2.7, -hw + 4.1, hd - 1.79, hd, 1.27)];
}

/** The former terminal desk, facing into the bay. */
export function laptopSlot(b: BuildingDef) {
  const side = b.interior?.doorSide ?? 'north';
  const depth = side === 'north' || side === 'south' ? b.depth : b.width;
  const wall = b.interior?.wallThickness ?? .6;
  const x = getHideoutListing(b)?.tier === 3 ? 2.4 : 1.2;
  return { ...hideoutLocalToWorld(b, x, .02, depth / 2 - wall - 1.55), yaw: hideoutBackYaw(side) + Math.PI };
}
