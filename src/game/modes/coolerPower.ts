import { isPrinter, PRINTER_CATALOG } from '../data/itemConfig';
import { RAT_PEN } from '../data/ratPen';
import type { CareerEconomyState, ItemKind } from '../data/types';

const powerDraw = (kind: ItemKind): number =>
  kind === 'power_cooler' ? 1 : kind === 'rat_pen' ? RAT_PEN.power : isPrinter(kind) ? PRINTER_CATALOG[kind].power : 0;

/** Who gets power (ADR-019): in the order they were placed, skipping whatever doesn't fit under the Power Limit */
export function poweredItems(c: Pick<CareerEconomyState, 'placedHideoutItems' | 'powerCapacity'>): { powered: Set<string>; used: number } {
  let used = 0;
  const powered = new Set<string>();
  for (const item of c.placedHideoutItems) {
    const draw = powerDraw(item.kind);
    if (!draw || used + draw > c.powerCapacity) continue;
    used += draw;
    powered.add(item.id);
  }
  return { powered, used };
}

/** For the fan motors */
export function coolerPowered(c: CareerEconomyState, id?: string | null): boolean {
  return Boolean(id) && c.placedHideoutItems.some((p) => p.id === id && p.kind === 'power_cooler') && poweredItems(c).powered.has(id!);
}
