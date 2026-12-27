import { streetLayout } from '../data/streetLayout';
import type { CityConfig, ItemEntity, Vec3 } from '../data/types';

/** Clean Cash City Hall pays for a piece of street litter */
export const LITTER_PAY = 600;
export const LITTER_BAG = 5;

const WAYS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/** "40 m north-east": the closest litter still lying about (#648) */
export function nearestLitter(city: CityConfig, from: Vec3, taken: ReadonlySet<string>): string | null {
  let best: { dx: number; dz: number; d: number } | null = null;
  for (const p of streetLayout(city).props) {
    if (p.asset !== 'litter' || taken.has(p.id)) continue;
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz);
    if (!best || d < best.d) best = { dx, dz, d };
  }
  if (!best) return null;
  const way = Math.round(Math.atan2(best.dx, best.dz) / (Math.PI / 4));
  return `${Math.max(5, Math.round(best.d / 5) * 5)} m ${WAYS[(way + 8) % 8]}`;
}

/** With a Community Service bag in your hand and nothing else to do: where to go next */
export function litterBagHint(city: CityConfig, bag: ItemEntity, from: Vec3, taken: ReadonlySet<string>): string | null {
  const count = bag.trashCount ?? 0;
  if (count >= LITTER_BAG) return `Bag full · City Hall pays ${usd(count * LITTER_PAY)} Clean`;
  const near = nearestLitter(city, from, taken);
  return near && `Nearest litter · ${near} · ${usd(LITTER_PAY)} Clean each`;
}
