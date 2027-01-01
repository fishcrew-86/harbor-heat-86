import { ESSENTIALS, isEssential } from './essentials';
import { isPrinter, PRINTER_SIZE } from './itemConfig';
import { RAT_PEN } from './ratPen';
import type { ItemKind } from './types';

export function placementSize(kind: ItemKind): [number, number, number] {
  if (isEssential(kind)) return ESSENTIALS[kind].size;
  if (isPrinter(kind)) return PRINTER_SIZE[kind];
  switch (kind) {
    case 'fleet_screen': return [1.36, 1.98, 0.97];
    case 'key_rack': return [0.92, 1.73, 0.52];
    case 'laptop': return [1.9, 1.54, 1.6];
    case 'corkboard': return [1.5, 1, 0.1];
    case 'tool_locker': return [0.9, 1.65, 0.55];
    case 'power_cooler': return [0.58, 0.74, 0.46];
    case 'battery_bank': return [0.9, 0.95, 0.5];
    case 'cyber_bench': return [1.82, 1.36, 0.84];
    case 'vent_filter': return [0.6, 0.9, 0.5];
    case 'jewelry_bag': return [0.62, 0.36, 0.36];
    case 'rat_pen': return RAT_PEN.size;
    case 'vault_duffel': return [0.64, 0.34, 0.34];
    case 'freight_pallet': return [1.1, 0.56, 0.9];
    case 'cyber_stash': return [0.46, 0.28, 0.36];
    case 'organ_cooler': return [0.48, 0.33, 0.3];
    case 'lab_sample': return [0.4, 0.3, 0.26];
    default: return [0.44, 0.34, 0.36];
  }
}
