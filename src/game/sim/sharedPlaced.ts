import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { ItemEntity, ItemKind, PlacedHideoutItem } from '../data/types';
import { createItem } from './itemSystem';
import type { PlacedWire } from '../../../server/types';

/**
 * What friends placed in their Hideouts (#721). Each player's game tells the others what is in their own Hideouts,
 * when it changes and whenever a friend arrives, so latecomers see it too. Friends' things are only there to be seen
 * and walked around: they are never part of this game's items, saves or screens.
 */

export type { PlacedWire };

/** More than any Hideout holds; a list past it is cut short */
export const MAX_PLACED = 80;
/** How often this game looks for changes to tell (s) */
const CHECK_SEC = 0.5;

const round = (v: number) => Math.round(v * 1000) / 1000;

export function placedWire(items: readonly PlacedHideoutItem[]): PlacedWire[] {
  return items.slice(0, MAX_PLACED).map(({ id, hideoutId, kind, x, y, z, yaw }) => ({ id, hideoutId, kind, x: round(x), y: round(y), z: round(z), yaw: round(yaw) }));
}

/** A friend's list, keeping only what this game can draw */
export function usablePlaced(raw: unknown): PlacedWire[] {
  if (!Array.isArray(raw)) return [];
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10_000;
  return raw.slice(0, MAX_PLACED).filter((p): p is PlacedWire =>
    Boolean(p) && typeof p.id === 'string' && typeof p.hideoutId === 'string' && typeof p.kind === 'string' &&
    Object.hasOwn(ITEM_TEMPLATES, p.kind) && ok(p.x) && ok(p.y) && ok(p.z) && ok(p.yaw));
}

export class SharedPlaced {
  /** Kept while a friend is away: their game only says it again when something changed, or somebody is new to them */
  private readonly friends = new Map<string, PlacedWire[]>();
  private told = '';
  private readonly heardBy = new Set<string>();
  private readonly present = new Set<string>();
  private checkIn = 0;
  private shown: ItemEntity[] = [];
  private stale = true;

  /**
   * This player's list when it has changed since it was last told, or a friend has come who hasn't heard it.
   * Checked twice a second, from the game's own step, so a link still opening never swallows it.
   */
  news(mine: readonly PlacedHideoutItem[], peerIds: Iterable<string>, dt: number): PlacedWire[] | null {
    if ((this.checkIn -= dt) > 0) return null;
    this.checkIn = CHECK_SEC;
    const wire = placedWire(mine);
    const said = JSON.stringify(wire);
    const fresh = [...peerIds].filter((id) => !this.heardBy.has(id));
    for (const id of fresh) this.heardBy.add(id);
    if (said === this.told && !fresh.length) return null;
    this.told = said;
    return wire;
  }

  hear(peerId: string, raw: unknown): void {
    this.friends.set(peerId, usablePlaced(raw));
    this.stale = true;
  }

  /** The connection is down: what was told last may never have arrived */
  lineLost(): void {
    this.told = '';
  }

  /** Only friends still in town show: anyone gone takes their things with them, and has them again when they are back */
  keep(peerIds: Iterable<string>): void {
    const here = new Set(peerIds);
    for (const id of here) {
      if (this.present.has(id)) continue;
      this.present.add(id);
      this.stale = true;
    }
    for (const id of [...this.present]) {
      if (here.has(id)) continue;
      this.present.delete(id);
      this.heardBy.delete(id);
      this.stale = true;
    }
  }

  private inTown(): [string, PlacedWire[]][] {
    return [...this.friends].filter(([peer]) => this.present.has(peer));
  }

  /** Friends' things as items to draw, ids kept apart from this game's own */
  items(): readonly ItemEntity[] {
    if (!this.stale) return this.shown;
    this.stale = false;
    this.shown = this.inTown().flatMap(([peer, list]) => list.map((p) => {
      const item = createItem(p.kind as ItemKind, { x: p.x, y: p.y, z: p.z });
      return Object.assign(item, { id: `friend_${peer}_${p.id}`, yaw: p.yaw, grounded: true, value: 0, placedHideoutItemId: `friend_${peer}_${p.id}` });
    }));
    return this.shown;
  }

  /** Friends' things laid out like this game's own, for walking around them */
  placed(): PlacedHideoutItem[] {
    return this.inTown().flatMap(([peer, list]) => list.map((p) => ({ ...p, id: `friend_${peer}_${p.id}`, kind: p.kind as ItemKind, value: 0 })));
  }
}
