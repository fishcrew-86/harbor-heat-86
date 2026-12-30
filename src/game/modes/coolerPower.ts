import { isPrinter, ITEM_TEMPLATES, PRINTER_CATALOG } from '../data/itemConfig';
import { BATTERY_POWER, RIG_NOISE_RAID_CHANCE, VENT_RANGE } from '../data/powerGear';
import { RAT_PEN } from '../data/ratPen';
import type { CareerEconomyState, ItemKind, PlacedHideoutItem } from '../data/types';

/** Hideout power (ADR-019, ADR-022, #806): the Power Limit, who gets power, and how loud your rigs are. */

type Home = Pick<CareerEconomyState, 'placedHideoutItems' | 'powerCapacity'>;

const powerDraw = (kind: ItemKind): number =>
  kind === 'power_cooler' ? 1 : kind === 'rat_pen' ? RAT_PEN.power : isPrinter(kind) ? PRINTER_CATALOG[kind].power : 0;

/** The hideout's own Power Limit, plus one Battery Bank. More banks add nothing. */
export function powerLimit(c: Home): number {
  return c.powerCapacity + (c.placedHideoutItems.some((p) => p.kind === 'battery_bank') ? BATTERY_POWER : 0);
}

/**
 * Who gets power: from the top of the fuse box down, skipping what is switched off or doesn't fit under the Power
 * Limit. The order is that of `placedHideoutItems`, so a new rig starts at the bottom.
 */
export function poweredItems(c: Home): { powered: Set<string>; used: number } {
  const limit = powerLimit(c);
  let used = 0;
  const powered = new Set<string>();
  for (const item of c.placedHideoutItems) {
    const draw = powerDraw(item.kind);
    if (!draw || item.powerOff || used + draw > limit) continue;
    used += draw;
    powered.add(item.id);
  }
  return { powered, used };
}

/** For the fan motors */
export function coolerPowered(c: CareerEconomyState, id?: string | null): boolean {
  return Boolean(id) && c.placedHideoutItems.some((p) => p.id === id && p.kind === 'power_cooler') && poweredItems(c).powered.has(id!);
}

const inVentRange = (vent: PlacedHideoutItem, rig: PlacedHideoutItem): boolean =>
  vent.kind === 'vent_filter' && vent.hideoutId === rig.hideoutId && Math.hypot(vent.x - rig.x, vent.y - rig.y, vent.z - rig.z) <= VENT_RANGE;

/** A Vent Filter close enough hides a rig's hum and hot air */
export const muffled = (c: Home, rig: PlacedHideoutItem): boolean => c.placedHideoutItems.some((p) => inVentRange(p, rig));

/** Has this Vent Filter a running printer to breathe for? Turns its fan. */
export function ventBusy(c: Home, id?: string | null): boolean {
  const vent = id ? c.placedHideoutItems.find((p) => p.id === id && p.kind === 'vent_filter') : undefined;
  if (!vent) return false;
  const { powered } = poweredItems(c);
  return c.placedHideoutItems.some((p) => isPrinter(p.kind) && powered.has(p.id) && inVentRange(vent, p));
}

/** Added to the day's raid chance by the printers left running in the open. Only while the police know of you at all. */
export function rigRaidChance(c: Home & Pick<CareerEconomyState, 'exposure'>): number {
  if (c.exposure <= 0) return 0;
  const { powered } = poweredItems(c);
  const loud = c.placedHideoutItems.filter((p) => isPrinter(p.kind) && powered.has(p.id) && !muffled(c, p));
  return loud.reduce((sum, p) => sum + powerDraw(p.kind), 0) * RIG_NOISE_RAID_CHANCE;
}

export interface FuseRow {
  id: string;
  kind: ItemKind;
  label: string;
  draw: number;
  state: 'on' | 'off' | 'no_room';
  /** Only printers make noise */
  noise: 'loud' | 'muffled' | null;
}

/** The fuse box, top breaker first. Two of a kind are numbered in the order they stand. */
export function fuseRows(c: Home): FuseRow[] {
  const { powered } = poweredItems(c);
  const rigs = c.placedHideoutItems.filter((p) => powerDraw(p.kind));
  const names = new Map<ItemKind, string[]>();
  for (const p of [...rigs].sort((a, b) => (a.id.length - b.id.length) || (a.id < b.id ? -1 : 1))) names.set(p.kind, [...(names.get(p.kind) ?? []), p.id]);
  return rigs.map((p) => {
    const twins = names.get(p.kind)!, name = ITEM_TEMPLATES[p.kind].shortLabel ?? ITEM_TEMPLATES[p.kind].label;
    return {
      id: p.id, kind: p.kind, draw: powerDraw(p.kind),
      label: twins.length > 1 ? `${name} ${twins.indexOf(p.id) + 1}` : name,
      state: powered.has(p.id) ? 'on' : p.powerOff ? 'off' : 'no_room',
      noise: !isPrinter(p.kind) ? null : muffled(c, p) ? 'muffled' : 'loud',
    };
  });
}

/** Flips one breaker. Off frees its power for whatever is waiting below. */
export function flipBreaker(c: Home, id: string): boolean {
  const rig = c.placedHideoutItems.find((p) => p.id === id && powerDraw(p.kind));
  if (!rig) return false;
  if (rig.powerOff) delete rig.powerOff;
  else rig.powerOff = true;
  return true;
}

/** Moves a rig one breaker up, ahead of the one above it. Nothing else changes place. */
export function raiseBreaker(c: Home, id: string): boolean {
  const all = c.placedHideoutItems, at = all.findIndex((p) => p.id === id && powerDraw(p.kind));
  let above = at - 1;
  while (above >= 0 && !powerDraw(all[above].kind)) above--;
  if (at < 0 || above < 0) return false;
  [all[at], all[above]] = [all[above], all[at]];
  return true;
}

/** Moves a waiting rig up just far enough to run. Whatever it passes may lose its power instead. */
export function powerNow(c: Home, id: string): boolean {
  let moved = false;
  while (!poweredItems(c).powered.has(id) && raiseBreaker(c, id)) moved = true;
  return moved;
}

/** The names of what goes dark if `powerNow` runs this rig */
export function cutBy(c: Home, id: string): string[] {
  const after = { ...c, placedHideoutItems: [...c.placedHideoutItems] };
  powerNow(after, id);
  const { powered } = poweredItems(after);
  return fuseRows(c).filter((r) => r.state === 'on' && !powered.has(r.id)).map((r) => r.label);
}
