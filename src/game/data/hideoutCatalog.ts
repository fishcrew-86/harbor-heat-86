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
  maxRacks: number;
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
    maxRacks: spec.maxRacks,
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

/** World position of the Hidden Safe (Tier 1/2) or Secret Hidden Room interior (Tier 3) inside a hideout. */
export function getHideoutStorageWorldPos(b: BuildingDef): Vec3 {
  const listing = getHideoutListing(b);
  const doorSide = b.interior?.doorSide ?? 'north';
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const spanW = alongZ ? b.width : b.depth;
  const spanD = alongZ ? b.depth : b.width;
  const hw = spanW / 2;
  const hd = spanD / 2;
  if (listing?.storageKind === 'hidden_room') {
    return hideoutLocalToWorld(b, -hw + 3.2, 0, hd - 2.6);
  }
  if (listing?.storageKind === 'wall_safe') {
    return hideoutLocalToWorld(b, -hw + 2.4, 0, hd - 1.8);
  }
  return hideoutLocalToWorld(b, -hw + 3.4, 0, hd - 2.2);
}
