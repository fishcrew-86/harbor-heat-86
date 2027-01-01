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
  if (!item || !carries(me, id) || !fits(me, items, item, to)) return false;
  letGo(me, id);
  put(me, id, to);
  return true;
}

export const carries = (me: AgentState, id: string): boolean => me.slots.includes(id) || Boolean(me.packed?.some(p => p.id === id));

function put(me: AgentState, id: string, to: Destination): void {
  if (to.space === 'quick') {
    me.slots[to.cell] = id;
    me.activeSlot = to.cell;
  } else me.packed = [...me.packed ?? [], { ...to, id }];
}

/** Takes something off you, wherever you had it. Who holds it is for the caller to say. */
export function letGo(me: AgentState, id: string): void {
  me.slots = me.slots.map(s => s === id ? null : s);
  me.packed = (me.packed ?? []).filter(p => p.id !== id);
}

/** The first place it goes: a free Quick Bar slot, then pockets and Backpack */
export function roomFor(me: AgentState, items: readonly ItemEntity[], item: ItemEntity): Destination | null {
  const free = me.slots.indexOf(null);
  return free >= 0 ? { space: 'quick', cell: free } : storageFor(me, items, item);
}

function storageFor(me: AgentState, items: readonly ItemEntity[], item: ItemEntity): Destination | null {
  for (const space of ['pockets','backpack'] as const) {
    const [w,h] = spaces[space];
    for (let cell = 0; cell < w*h; cell++) {
      for (const rotated of [false,true]) if (fits(me, items, item, { space, cell, rotated })) return { space, cell, rotated };
    }
  }
  return null;
}

/** Picks up something that isn't on you yet, into this place */
export function takeInto(me: AgentState, items: readonly ItemEntity[], item: ItemEntity, to: Destination | null): boolean {
  if (!to || !fits(me, items, item, to)) return false;
  Object.assign(item, { holderId: me.id, inVehicleTrunkId: null, grounded: false });
  put(me, item.id, to);
  return true;
}

export function stow(me: AgentState, items: readonly ItemEntity[], id: string): boolean {
  const item = items.find(i => i.id === id), to = item && storageFor(me, items, item);
  return Boolean(to && moveItem(me, items, id, to));
}

export function togglePack(me: AgentState): boolean {
  if (me.backpack && me.packed?.some(p => p.space === 'backpack')) return false;
  me.backpack = !me.backpack;
  return true;
}
