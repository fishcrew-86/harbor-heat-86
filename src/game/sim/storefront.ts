import { PARTS, SHOP_PARTS } from '../data/benchParts';
import { HIDEOUT_AREAS } from '../data/hideoutAreas';
import { GUNS, GUN_ITEM_KINDS, spareRounds } from '../data/gunConfig';
import { ITEM_TEMPLATES, PRINTER_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { BATTERY_POWER, VENT_RANGE } from '../data/powerGear';
import type { CareerEconomyState, ItemEntity, ItemKind, PrinterKind, StoreOrder, StoreProduct, UtilityToolId } from '../data/types';
import { stockLeft } from '../modes/bench';
import { BELT_SLOTS, equippedTools, payClean } from '../modes/economy';
import { DEAD_DROPS } from '../data/placements';
import { KIT, VESTS, type KitKind, type VestKind } from './escapeKit';

// Only list Essentials registered by the active item catalog (#308, #309).
const homeProducts = new Set<string>(['fleet_screen', 'power_cooler', 'battery_bank', 'vent_filter', 'cyber_bench', 'rat_pen', 'tool_locker', 'corkboard', 'bed_mid', 'bed_top', 'shoebox', 'lockbox', 'strongbox']);
export const furnishings = Object.values(ITEM_TEMPLATES).filter(item => homeProducts.has(item.kind));

/** What it does, for things whose name alone doesn't say */
const ABOUT: Partial<Record<ItemKind, string>> = {
  power_cooler: '+25% within 3 m, 1 power',
  battery_bank: `+${BATTERY_POWER} power for your hideout`,
  vent_filter: `hides the noise of printers within ${VENT_RANGE} m`,
  cyber_bench: 'builds and fits parts for your drill and jammer',
  rat_pen: 'breeds rats to sell, 1 power',
  corkboard: 'hangs on a wall, shows your records',
};

export const DELIVERY_SEC = 15;
export const DROP_LABEL = 'DEAD-DROP · Chrome Alley';
export type Offer = Pick<StoreOrder, 'label' | 'product' | 'bulky' | 'illicit' | 'refill'> & {
  tab: 'Tools' | 'Weapons' | 'Hideout';
  price: number;
  dirty: boolean;
  blocked?: string;
  /** On the shop's card only */
  about?: string;
};

/** One quote path for the storefront and simulation. Recheck eligibility at checkout. `week`: the town's, for limited stock. */
export function offers(c: CareerEconomyState, held: ItemEntity[], locker: boolean, week = 0): Offer[] {
  const rows: Offer[] = [];
  for (const product of Object.keys(UTILITY_TOOL_SHOP) as UtilityToolId[]) {
    const tool = UTILITY_TOOL_SHOP[product];
    const owned = c.utilityBelt[product] || c.storedGear.some(g => 'tool' in g && g.tool === product);
    // Dirty Cash cannot be spent on items or tools (#729)
    rows.push({ tab: 'Tools', product, label: tool.label, dirty: false, price: tool.costClean,
      illicit: !['rod', 'mask', 'lockpick', 'cutters', 'crowbar'].includes(product), bulky: false, refill: false,
      blocked: owned ? 'Already owned' : product !== 'mask' && !locker && equippedTools(c.utilityBelt).length >= BELT_SLOTS ? 'Place a Tool Locker first' : undefined });
  }
  // the escape kit is always on sale and never locked (#952)
  const kit = c.escapeKit ?? {};
  for (const product of Object.keys(VESTS) as VestKind[]) {
    const { label, cost, about, holds } = VESTS[product];
    rows.push({ tab: 'Tools', product, label, dirty: false, price: cost, illicit: false, bulky: false, refill: false, about,
      blocked: kit.vest?.kind === product && kit.vest.left >= holds ? 'Already on you' : undefined });
  }
  for (const product of Object.keys(KIT) as KitKind[]) {
    const { label, cost, about, max } = KIT[product];
    rows.push({ tab: 'Tools', product, label, dirty: false, price: cost, illicit: product === 'smoke' || product === 'flash', bulky: false, refill: false, about,
      blocked: (kit[product] ?? 0) >= max ? `You can carry ${max}` : undefined });
  }
  const book = ITEM_TEMPLATES.security_manual;
  rows.push({ tab: 'Tools', product: 'security_manual', label: book.label, dirty: false, price: book.value,
    illicit: false, bulky: false, refill: false, about: 'which alarm wires to cut, in order',
    blocked: held.some((i) => i.kind === 'security_manual') ? 'Already in your hands' : undefined });
  for (const product of SHOP_PARTS) {
    rows.push({ tab: 'Tools', product, label: PARTS[product].label, dirty: false, price: PARTS[product].price!, illicit: false, bulky: false, refill: false,
      about: PARTS[product].about, blocked: stockLeft(c, product, week) ? undefined : 'Sold out this week' });
  }
  rows.push({ tab: 'Tools', product: 'bat' as StoreProduct, label: 'Baseball Bat', dirty: false, price: 50,
    illicit: false, bulky: false, refill: false, about: 'Smashes glass and people' });
  for (const product of GUN_ITEM_KINDS) {
    const spec = GUNS[product];
    const gun = held.find(i => i.kind === product);
    const full = gun && (gun.ammo ?? 0) >= spec.magazine && (gun.spareAmmo ?? 0) >= spareRounds(product);
    rows.push({ tab: 'Weapons', product, label: gun ? `${spec.shortLabel} ammo` : spec.label,
      price: gun ? spec.ammoCost : spec.cost, dirty: false,
      illicit: true, bulky: false, refill: !!gun, blocked: full ? 'Ammo already full' : undefined });
    if (spec.suppressorCost && gun) {
      rows.push({ tab: 'Weapons', product: `suppressor:${product}`, label: `${spec.shortLabel} suppressor`,
        price: spec.suppressorCost, dirty: false, illicit: true, bulky: false, refill: false,
        blocked: gun.suppressor ? 'Already fitted' : undefined });
    }
  }
  for (const product of Object.keys(PRINTER_CATALOG) as PrinterKind[]) {
    const spec = PRINTER_CATALOG[product];
    rows.push({ tab: 'Hideout', product, label: spec.label, price: spec.costDirty,
      dirty: false, illicit: true, bulky: true, refill: false });
  }
  for (const item of furnishings) {
    // One of each is enough, also while it's packed for Moving Day (#484)
    const single = item.kind === 'fleet_screen' || item.kind === 'tool_locker' || item.kind === 'corkboard' || item.kind === 'battery_bank' || item.kind === 'cyber_bench';
    const owned = single && [...c.placedHideoutItems, ...c.placeableInventory, ...(c.moving ?? []).flatMap(p => p.furniture)].some(i => i.kind === item.kind);
    rows.push({ tab: 'Hideout', product: item.kind as StoreProduct, label: item.shortLabel ?? item.label, about: ABOUT[item.kind],
      price: item.value, dirty: false, illicit: false, bulky: !['shoebox', 'lockbox', 'corkboard'].includes(item.kind),
      refill: false, blocked: owned ? 'Already owned' : undefined });
  }
  // Dock-only homes receive flat-packed goods that travel with the buyer by boat.
  if (isDockHome(c)) {
    for (const row of rows) row.bulky = false;
  }
  return rows;
}

export function isDockHome(c: Pick<CareerEconomyState, 'activeHideoutId'>) {
  return !!homeDock(c);
}

/** The dock Site of a home that can only be reached by boat */
export function homeDock(c: Pick<CareerEconomyState, 'activeHideoutId'>) {
  return HIDEOUT_AREAS.find(a => a.dock && c.activeHideoutId?.startsWith(a.id + '_unit_'))?.dock;
}

export function checkout(c: CareerEconomyState, offer: Offer): string | null {
  if (c.order) return 'Complete the current delivery first.';
  if (offer.blocked) return offer.blocked;
  const { price, label, product, refill, bulky, illicit } = offer;
  if (!payClean(c, price)) return `Need $${price.toLocaleString()} Clean Cash. Dirty Cash cannot be spent — clean it at the Casino or a Front.`;
  c.order = { product, label, refill, bulky, illicit, price, dirty: false, remaining: DELIVERY_SEC, carrier: null, drop: DEAD_DROPS[0] };
  return null;
}
