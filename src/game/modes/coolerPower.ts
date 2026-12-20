import { isPrinter, PRINTER_CATALOG } from '../data/itemConfig';
import type { CareerEconomyState } from '../data/types';

/** Mirror #288 placement order for the fan motors. A machine that cannot fit is skipped. */
export function coolerPowered(c: CareerEconomyState, id?: string | null): boolean {
  if (!id) return false;
  let remaining = c.powerCapacity;
  for (const item of c.placedHideoutItems) {
    const draw = item.kind === 'power_cooler' ? 1 : isPrinter(item.kind) ? PRINTER_CATALOG[item.kind].power : 0;
    if (item.id === id) return item.kind === 'power_cooler' && remaining >= draw;
    if (draw <= remaining) remaining -= draw;
  }
  return false;
}
