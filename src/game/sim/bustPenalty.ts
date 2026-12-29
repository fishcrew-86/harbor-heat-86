import { isGun } from '../data/gunConfig';
import { isPrinter, ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import { isInsideRoad } from '../data/streetLamps';
import type { AgentState, CityConfig, ItemEntity, ItemKind, RoadGraphNode, SeizedBag, SeizedGood, UtilityToolId, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { AGENT_RADIUS, bodyFits } from './agentPhysics';
import { createItem, giveItemToAgent } from './itemSystem';
import { distXZ, getContainingInteriorBuilding, querySupportSurface, type SolidBox } from './math';
import { findConnectedRoadPath } from './pathfinding';
import { walledOff } from './walls';

/**
 * What an arrest costs (#804). Police take a share of your Dirty Cash that grows with Heat, one illegal tool, and the
 * goods on you. The goods lie in a duffel near the spot for a few minutes, for you or a friend to take back.
 */
export const SEIZE_LOW = 0.4;
export const SEIZE_HIGH = 0.75;
const HEAT_MAX = 5;
export const DUFFEL_SEC = 300;
/** More goods than this don't fit one duffel; the rest is lost */
export const DUFFEL_GOODS = 24;
export const DUFFEL_PIN = 'SEIZED GOODS';

/** The share of your Dirty Cash the police take at this Heat */
export function dirtySeizeShare(heat: number): number {
  return SEIZE_LOW + (SEIZE_HIGH - SEIZE_LOW) * Math.min(1, Math.max(0, heat / HEAT_MAX));
}

/** The one illegal tool they take: the most expensive */
export function toolToSeize<T extends UtilityToolId>(tools: readonly T[]): T | null {
  return [...tools].sort((a, b) => UTILITY_TOOL_SHOP[b].costClean - UTILITY_TOOL_SHOP[a].costClean)[0] ?? null;
}

const RECOVERABLE: readonly ItemKind[] = ['cyber_stash', 'lab_sample', 'vault_duffel', 'jewelry_bag'];
const goesInDuffel = (kind: ItemKind): boolean => isGun(kind) || isPrinter(kind) || RECOVERABLE.includes(kind);
/** Cargo of a job is gone for good: the job ends with it, so getting it back would be worth nothing or pay twice */
export const canRecover = (i: ItemEntity): boolean => goesInDuffel(i.kind) && !i.freightJobId && !i.movingOwner && !i.orderOwner;

export const clockText = (sec: number): string => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** "2× Tech Crate, 9mm" */
export function goodsText(kinds: readonly ItemKind[]): string {
  return [...new Set(kinds)].map((k) => {
    const n = kinds.filter((x) => x === k).length;
    return `${n > 1 ? `${n}× ` : ''}${ITEM_TEMPLATES[k]?.shortLabel ?? ITEM_TEMPLATES[k]?.label ?? k}`;
  }).join(', ');
}

/** What the arrest cost, for the bust card and the event line */
export interface BustReport {
  /** Counts up, so the screen knows a new arrest from the last one */
  seq: number;
  atSec: number;
  dirtyBefore: number;
  dirtyTaken: number;
  /** Gone for good: the tool and any job cargo */
  lost: string[];
  /** In the duffel */
  recoverable: string;
  kept: string;
  fine: string;
  /** Where you are now, and what happened to your car */
  after: string;
  cab: boolean;
}

export function bustLine(r: BustReport): string {
  const lost = [...(r.dirtyTaken > 0 ? [`$${r.dirtyTaken.toLocaleString()} of $${r.dirtyBefore.toLocaleString()} Dirty Cash`] : []), ...r.lost];
  return [
    'BUSTED',
    `Lost: ${lost.join(', ') || 'nothing'}`,
    ...(r.recoverable ? [`Get back within ${clockText(DUFFEL_SEC)}: ${r.recoverable}`] : []),
    r.fine,
    ...(r.kept ? [`Kept: ${r.kept}`] : []),
    r.after,
  ].join(' · ');
}

/** Packs the goods up. The seized items themselves are used up by the arrest, so each thing exists once. */
export function packDuffel(items: readonly ItemEntity[], pos: Vec3, by: { id: string; name: string }): ItemEntity {
  const bag = createItem('seized_duffel', { ...pos, y: pos.y + 0.2 });
  bag.grounded = false;
  bag.bag = {
    leftSec: DUFFEL_SEC, by: by.id, byName: by.name.slice(0, 32),
    // a printer's own cash is not in here: the duffel never holds money
    goods: items.map(({ kind, label, value, ammo, spareAmmo, suppressor }) => ({ kind, label, value, ammo, spareAmmo, suppressor })),
  };
  return bag;
}

/** Null when it isn't a duffel this game can open */
export function readBag(raw: unknown): SeizedBag | null {
  const b = raw as SeizedBag | null | undefined;
  if (!b || !Number.isFinite(b.leftSec) || typeof b.by !== 'string' || typeof b.byName !== 'string' || !Array.isArray(b.goods)) return null;
  const goods = b.goods.filter((g) => g && ITEM_TEMPLATES[g.kind]?.kind === g.kind && goesInDuffel(g.kind) && Number.isFinite(g.value));
  return goods.length ? { leftSec: Math.min(DUFFEL_SEC, b.leftSec), by: b.by, byName: b.byName, goods } : null;
}

/** Opens it: the goods go into free hands, and what doesn't fit lies at your feet. The duffel is used up. */
export function unpackDuffel(bag: ItemEntity, me: AgentState, items: ItemEntity[], claim: (item: ItemEntity) => void): { inHand: ItemKind[]; atFeet: ItemKind[] } {
  const inHand: ItemKind[] = [], atFeet: ItemKind[] = [];
  me.slots = me.slots.map((id) => (id === bag.id ? null : id));
  bag.consumed = true;
  bag.holderId = null;
  const goods: SeizedGood[] = bag.bag?.goods ?? [];
  goods.forEach(({ kind, label, value, ammo, spareAmmo, suppressor }, n) => {
    const item = Object.assign(createItem(kind, me.pos), { label, value, ammo, spareAmmo, suppressor });
    items.push(item);
    claim(item);
    if (me.alive && !(me.vehicleId && item.category === 'bulk') && giveItemToAgent(me, item)) {
      if (!inHand.length) me.activeSlot = me.slots.indexOf(item.id);
      inHand.push(kind);
      return;
    }
    const turn = (n / goods.length) * Math.PI * 2;
    Object.assign(item, { pos: { x: me.pos.x + Math.sin(turn) * 0.8, y: me.pos.y + 0.6, z: me.pos.z + Math.cos(turn) * 0.8 }, grounded: false });
    atFeet.push(kind);
  });
  return { inHand, atFeet };
}

/** Runs the clock. A duffel you are reaching for just now is left to the crew server's answer. */
export function stepDuffels(items: readonly ItemEntity[], dt: number, busy: (item: ItemEntity) => boolean): ItemEntity[] {
  const gone: ItemEntity[] = [];
  for (const item of items) {
    if (!item.bag || item.consumed) continue;
    item.bag.leftSec = Math.max(0, item.bag.leftSec - dt);
    if (item.bag.leftSec > 0 || busy(item)) continue;
    item.consumed = true;
    gone.push(item);
  }
  return gone;
}

export interface Ground {
  city: CityConfig;
  colliders: readonly SolidBox[];
  vehicles: readonly VehicleState[];
}

/** A garage's apron is named after its building, but it is ground */
export const isRoof = (surfaceId: string): boolean => surfaceId.startsWith('bldg_') && !surfaceId.endsWith('_apron');

/** Dry, level with where you'd come from, out of doors, and clear of walls and parked cars */
function standing({ city, colliders, vehicles }: Ground, x: number, z: number, y: number): Vec3 | null {
  const s = querySupportSurface(city, x, z, y);
  const spot = { x, y: s.y, z };
  if (s.isWater || s.isRamp || Math.abs(s.y - y) > 2 || isRoof(s.surfaceId) || getContainingInteriorBuilding(city, spot)) return null;
  if (vehicles.some((v) => Math.abs(v.pos.y - s.y) < 3 && distXZ(v.pos, spot) < VEHICLE_ARCHETYPES[v.archetype].length / 2 + 0.8)) return null;
  return bodyFits(spot, AGENT_RADIUS, colliders as SolidBox[]) ? spot : null;
}

function around(x: number, z: number, reach: number, test: (x: number, z: number) => Vec3 | null): Vec3 | null {
  for (let r = 0; r <= reach; r++) {
    const n = r ? 16 : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const spot = test(x + Math.sin(a) * r, z + Math.cos(a) * r);
      if (spot) return spot;
    }
  }
  return null;
}

/** The pavement by the nearest street you can drive to, at least `away` metres off */
export function streetSpot(ground: Ground, from: Vec3, away = 0): Vec3 | null {
  const { city } = ground;
  const town = resolveCityPlacementVec3(city, 'impound_counter');
  const far = (n: RoadGraphNode) => Math.hypot(n.x - from.x, n.z - from.z);
  const nodes = city.roadGraph.filter((n) => (n.zone === 'city' || n.zone === 'outskirts') && !n.footOnly && far(n) >= away).sort((a, b) => far(a) - far(b));
  for (const n of nodes.slice(0, 12)) {
    const y = n.baseY ?? 0;
    if (!findConnectedRoadPath(city, town, { x: n.x, y, z: n.z })) continue;
    const onRoad = (x: number, z: number) => city.roads.some((r) => isInsideRoad(r, x, z));
    const spot = around(n.x, n.z, 18, (x, z) => (onRoad(x, z) ? null : standing(ground, x, z, y))) ?? around(n.x, n.z, 6, (x, z) => standing(ground, x, z, y));
    if (spot) return spot;
  }
  return null;
}

/** Where the duffel lies: right there out in the open, else (indoors, on a roof, at sea, in the air) by the nearest street */
export function duffelSpot(ground: Ground, at: Vec3): Vec3 {
  const outdoors = !getContainingInteriorBuilding(ground.city, at);
  const here = outdoors ? around(at.x, at.z, 8, (x, z) =>
    walledOff(at, { x, z }, ground.colliders) ? null : standing(ground, x, z, at.y)) : null;
  return here ?? streetSpot(ground, at) ?? resolveCityPlacementVec3(ground.city, 'impound_counter');
}
