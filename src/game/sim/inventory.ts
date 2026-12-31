import type { AgentState, ItemEntity } from '../data/types';
import { isGun } from '../data/gunConfig';

export const spaces = { pockets: [4, 3], backpack: [5, 4], holster: [2, 1] } as const;
export type Space = keyof typeof spaces;
export interface Placement { id: string; space: Space; cell: number; rotated: boolean }
export type Destination = Omit<Placement, 'id'> | { space: 'quick'; cell: number };

export function footprint(item: ItemEntity, rotated = false): [number, number] {
  const kind = item.kind;
  if (kind === 'moving_box' || kind === 'organ_cooler' || kind === 'garbage_bag') return [2, 2];
  const length = kind === 'sidearm' || kind === 'smg' ? 2 : isGun(kind) || kind === 'bat' ? 3 : 1;
  return rotated ? [length, 1] : [1, length];
}

export function fits(me: AgentState, items: readonly ItemEntity[], item: ItemEntity, to: Destination): boolean {
  if (!Number.isInteger(to.cell) || to.cell < 0) return false;
  if (to.space === 'quick') return me.slots[to.cell] === null;
  if (item.category === 'bulk' || !Object.hasOwn(spaces, to.space)) return false;
  if (to.space === 'backpack' && !me.backpack) return false;
  if (to.space === 'holster' && !isGun(item.kind) && item.kind !== 'bat') return false;
  const [cols, rows] = spaces[to.space];
  const x = to.cell % cols, y = Math.floor(to.cell / cols);
  const [w, h] = to.space === 'holster' ? [1, 1] : footprint(item, to.rotated);
  if (x + w > cols || y + h > rows) return false;
  let count = 1;
  for (const p of me.packed ?? []) {
    if (p.id === item.id || p.space !== to.space) continue;
    const other = items.find(i => i.id === p.id);
    if (!other) continue;
    const [a,b] = p.space === 'holster' ? [1, 1] : footprint(other, p.rotated);
    const u = p.cell % cols, v = Math.floor(p.cell / cols);
    if (x >= u+a || u >= x+w || y >= v+b || v >= y+h) continue;
    if (item.kind !== other.kind || !['lab_sample','street_package','cyber_stash'].includes(item.kind) || ++count > 5) return false;
  }
  return true;
}

// Keep every stacked object and its mission/ownership metadata intact.
export function moveItem(me: AgentState, items: readonly ItemEntity[], id: string, to: Destination): boolean {
  const item = items.find(i => i.id === id && !i.consumed && i.holderId === me.id);
  const slot = me.slots.indexOf(id);
  if (!item || (slot < 0 && !me.packed?.some(p => p.id === id)) || !fits(me, items, item, to)) return false;
  if (slot >= 0) me.slots[slot] = null;
  me.packed = (me.packed ?? []).filter(p => p.id !== id);
  if (to.space === 'quick') {
    me.slots[to.cell] = id;
    me.activeSlot = to.cell;
  } else me.packed.push({ ...to, id });
  return true;
}

function findSpace(me: AgentState, items: readonly ItemEntity[], item: ItemEntity): Placement | undefined {
  if (item.category === 'bulk') return;
  for (const p of me.packed ?? []) {
    if (p.space !== 'holster' && p.id !== item.id && fits(me, items, item, p)) return { ...p, id: item.id };
  }
  for (const space of ['pockets','backpack'] as const) {
    const [w,h] = spaces[space];
    for (let cell = 0; cell < w*h; cell++) {
      for (const rotated of [false,true]) if (fits(me, items, item, { space, cell, rotated })) return { id: item.id, space, cell, rotated };
    }
  }
}

export function stow(me: AgentState, items: readonly ItemEntity[], id: string): boolean {
  const item = items.find(i => i.id === id);
  const to = item && findSpace(me, items, item);
  return !!to && moveItem(me, items, id, to);
}

// Shared drops require a server claim. Job cargo and cash have their own hand interactions.
export function pickupSpace(me: AgentState, items: readonly ItemEntity[], item: ItemEntity) {
  if (item.townLootId || item.orderOwner || item.movingOwner || item.holderId || item.inVehicleTrunkId || item.consumed) return;
  if (isGun(item.kind) || ['bat','lab_sample','cyber_stash'].includes(item.kind)) {
    return findSpace(me, items, item);
  }
}

export function togglePack(me: AgentState): boolean {
  if (me.backpack && me.packed?.some(p => p.space === 'backpack')) return false;
  me.backpack = !me.backpack;
  return true;
}
