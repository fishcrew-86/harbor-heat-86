import { ESSENTIALS } from './essentials';
import { GUNS } from './gunConfig';
import { RAT_PEN } from './ratPen';
import type { GangId, GunItemKind, ItemCategory, ItemKind, PrinterKind, UtilityToolId } from './types';

export interface ItemTemplate {
  kind: ItemKind;
  category: ItemCategory;
  label: string;
  value: number;
  colorHex: number;
  ammo?: number;
  /** Short name for HUD messages */
  shortLabel?: string;
  /** Illicit Goods (ADR-015): a bust confiscates these; legit job cargo is kept */
  illicit?: boolean;
  /** Extra fine per item seized in a bust, on top of the heat fine (#44) */
  bustFine?: number;
  /** Physical mass in kg when carried or stowed in a vehicle trunk/hold (#7) */
  weightKg?: number;
}

/** Placeholder rival gang identities (real names TBD) — named after ADR-003 districts */
export const GANGS: Record<GangId, { name: string; primary: number; hex: string; suit: number; tie: number }> = {
  pier_rats: { name: 'PIER RATS', primary: 0xf43f5e, hex: '#f43f5e', suit: 0x261d28, tie: 0xf43f5e },
  scrapyard_kings: { name: 'SCRAPYARD KINGS', primary: 0x10b981, hex: '#10b981', suit: 0x192a28, tie: 0x10b981 },
  chrome_alley_crew: { name: 'CHROME ALLEY CREW', primary: 0xf59e0b, hex: '#f59e0b', suit: 0x2a2723, tie: 0xf59e0b },
};

/** Default look for player crews (remote peers + local runner) */
export const PLAYER_CREW_COLORS = { primary: 0x00d4ff, hex: '#00d4ff', suit: 0xece5d3, tie: 0x2fc6c0 };

export const UTILITY_TOOL_SHOP: Record<
  UtilityToolId,
  { label: string; costDirty: number; costClean: number; description: string }
> = {
  rod: {
    label: 'Harbor Rod',
    costClean: 600,
    costDirty: 600,
    description: 'Cast at fishing spots marked on the map.',
  },
  mask: {
    label: 'Ski Mask [X]',
    costDirty: 800,
    costClean: 1000,
    description: 'Knit balaclava for heists and armed stickups; flags you to Metro Police patrols in the City.',
  },
  lockpick: {
    label: 'Lockpick Kit',
    costDirty: 1200,
    costClean: 1500,
    description: 'Quietly opens parked cars and shop tills.',
  },
  keycard: {
    label: 'Cloned Keycard',
    costDirty: 3000,
    costClean: 3500,
    description: 'Bypasses security doors at SynChem Lab & locked stashes.',
  },
  jammer: {
    label: 'Alarm Jammer',
    costDirty: 3800,
    costClean: 4500,
    description: 'Hold [J] to set it down. For 30 s no call to the police gets out within 60 m, and a tripped alarm waits. Pick it up before you leave.',
  },
  drill: {
    label: 'Thermal Vault Drill',
    costDirty: 5500,
    costClean: 6500,
    description: "Opens the vaults at the bank, the Gem Exchange and the casino, and the precinct's evidence cage.",
  },
  cutters: {
    label: 'Wire Cutters',
    costDirty: 700,
    costClean: 900,
    description: "Cuts alarm wires at the alarm box, if you can find it, and chains on doors.",
  },
  crowbar: {
    label: 'Crowbar',
    costDirty: 90,
    costClean: 90,
    description: 'Pries open locked cash registers fast — loud enough for bystanders outside to hear and sets off alarms.',
  },
};

/** Money printers (ADR-019), all priced in Dirty Cash. `floorOnly` ones are too big for the workbench. */
export const PRINTER_CATALOG: Record<PrinterKind, { label: string; costDirty: number; power: number; dailyMax: number; floorOnly: boolean }> = {
  printer_small: { label: 'Small Printer', costDirty: 1500, power: 1, dailyMax: 1000, floorOnly: false },
  printer_medium: { label: 'Medium Printer', costDirty: 10000, power: 2, dailyMax: 2500, floorOnly: true },
  printer_huge: { label: 'Huge Printer', costDirty: 36000, power: 4, dailyMax: 6000, floorOnly: true },
};

/** Overall width, height and depth in metres; a printer's front faces +Z and its base sits at y = 0 */
export const PRINTER_SIZE: Record<PrinterKind, [number, number, number]> = {
  printer_small: [0.6, 0.45, 0.5],
  printer_medium: [0.9, 1.1, 0.7],
  printer_huge: [2.2, 1.5, 1.1],
};

export const isPrinter = (kind: ItemKind): kind is PrinterKind => Object.hasOwn(PRINTER_CATALOG, kind);

const PRINTER_WEIGHT_KG: Record<PrinterKind, number> = {
  printer_small: 28,
  printer_medium: 70,
  printer_huge: 160,
};

const printerTemplate = (kind: PrinterKind): ItemTemplate => ({
  kind,
  category: 'bulk',
  label: `${PRINTER_CATALOG[kind].label.replace('Printer', 'Money Printer')} (BULK)`,
  value: PRINTER_CATALOG[kind].costDirty,
  colorHex: 0x9a8f78,
  illicit: true,
  shortLabel: PRINTER_CATALOG[kind].label,
  weightKg: PRINTER_WEIGHT_KG[kind],
});

const gunTemplate = (kind: GunItemKind): ItemTemplate => ({
  kind,
  category: 'compact',
  label: GUNS[kind].label,
  value: GUNS[kind].cost,
  colorHex: 0x334155,
  ammo: GUNS[kind].magazine,
  illicit: true,
  bustFine: GUNS[kind].bustFine,
  shortLabel: GUNS[kind].shortLabel,
  weightKg: kind === 'sidearm' ? 3 : kind === 'smg' ? 5 : 8,
});

export const ITEM_TEMPLATES: Record<string, ItemTemplate> = {
  ...Object.fromEntries(Object.entries(ESSENTIALS).map(([kind, spec]) => [kind, {
    kind, label: spec.label, shortLabel: spec.label, category: 'bulk', illicit: false, value: spec.cost, colorHex: 0x288887, weightKg: 45,
  }])) as Record<keyof typeof ESSENTIALS, ItemTemplate>,
  printer_small: printerTemplate('printer_small'),
  printer_medium: printerTemplate('printer_medium'),
  printer_huge: printerTemplate('printer_huge'),
  cash_dirty: {
    kind: 'cash_dirty',
    category: 'compact',
    label: '$5,000 Dirty Cash',
    value: 5000,
    colorHex: 0x2f855a,
    illicit: true,
    shortLabel: 'Dirty Cash',
    weightKg: 6,
  },
  bat: {
    kind: 'bat',
    category: 'compact',
    label: 'Baseball Bat',
    shortLabel: 'Bat',
    value: 50,
    colorHex: 0xc2935a,
    illicit: false,
    weightKg: 1.5,
  },
  cyber_stash: {
    kind: 'cyber_stash',
    category: 'compact',
    label: 'Tech Stash Crate',
    value: 9500,
    colorHex: 0x06b6d4,
    illicit: true,
    bustFine: 1000,
    shortLabel: 'Tech Crate',
    weightKg: 22,
  },
  lab_sample: {
    kind: 'lab_sample',
    category: 'compact',
    label: 'SynChem Sample Case',
    value: 1500,
    colorHex: 0xe08a2e,
    illicit: true,
    bustFine: 300,
    shortLabel: 'Sample Case',
  },
  organ_cooler: {
    kind: 'organ_cooler',
    category: 'compact',
    label: 'Organ Cooler',
    value: 0, // worth something only to the people waiting for it
    colorHex: 0xd9483b,
    illicit: true,
    bustFine: 1500,
    shortLabel: 'Organ Cooler',
  },
  street_package: {
    kind: 'street_package',
    category: 'compact',
    label: 'Street Package',
    value: 1000,
    colorHex: 0xb47846,
    illicit: true,
    bustFine: 200,
    shortLabel: 'Street Package',
  },
  // left behind by an arrest (#804): [E] takes the goods out, so nobody ever carries the bag itself
  seized_duffel: { kind: 'seized_duffel', category: 'compact', label: 'Seized Goods', shortLabel: 'Seized Goods', value: 0, colorHex: 0x2b3a55 },
  // a laptop order on its way home (#672): named after what is in it, and bulk when that is
  order_parcel: { kind: 'order_parcel', category: 'compact', label: 'Parcel', value: 0, colorHex: 0xb47846 },
  order_parcel_illicit: { kind: 'order_parcel_illicit', category: 'compact', label: 'Parcel', value: 0, colorHex: 0xb47846, illicit: true },
  vault_duffel: {
    kind: 'vault_duffel',
    category: 'bulk',
    label: 'Bank Vault Gold Duffel (BULK)',
    value: 26000,
    colorHex: 0xd97706,
    illicit: true,
    bustFine: 2500,
    shortLabel: 'Gold Duffel',
    weightKg: 85,
  },
  jewelry_bag: {
    kind: 'jewelry_bag',
    category: 'bulk',
    label: 'Jewelry Bag (BULK)',
    value: 4000,
    colorHex: 0x1f2937,
    illicit: true,
    bustFine: 1000,
    shortLabel: 'Jewelry Bag',
    weightKg: 35,
  },
  freight_pallet: {
    kind: 'freight_pallet',
    category: 'bulk',
    label: 'Freight Pallet (BULK)',
    value: 4500,
    colorHex: 0x8b6c42,
    shortLabel: 'Freight Pallet',
    weightKg: 140,
  },
  garbage_bag: {
    kind: 'garbage_bag',
    category: 'compact',
    label: 'Community Service Bag',
    value: 600,
    colorHex: 0x1e293b,
    shortLabel: 'Service Bag',
    weightKg: 12,
  },
  sidearm: gunTemplate('sidearm'),
  smg: gunTemplate('smg'),
  bolt_rifle: gunTemplate('bolt_rifle'),
  shotgun: gunTemplate('shotgun'),
  assault_rifle: gunTemplate('assault_rifle'),
  machine_gun: gunTemplate('machine_gun'),
  smuggle_crate: {
    kind: 'smuggle_crate',
    category: 'bulk',
    label: 'Contraband Air Crate (BULK)',
    value: 6000,
    colorHex: 0x6b5a3a,
    illicit: true,
    bustFine: 1500,
    shortLabel: 'Air Crate',
    weightKg: 75,
  },
  // Locked Smuggled Crates (#15). Illicit (ADR-015): smuggled goods, so a bust takes them and Hidden Storage hides them.
  // `value` is about what the crate pays on average (expectedCrateValue in lockedCrates.ts). Nobody buys one unopened.
  crate_dockside: {
    kind: 'crate_dockside', category: 'compact', label: 'Dockside Crate (Locked)', shortLabel: 'Dockside Crate',
    value: 770, colorHex: 0x9a6b3a, illicit: true,
  },
  crate_syndicate: {
    kind: 'crate_syndicate', category: 'compact', label: 'Syndicate Tech Crate (Locked)', shortLabel: 'Syndicate Crate',
    value: 860, colorHex: 0x2b3442, illicit: true, bustFine: 500,
  },
  crate_vault: {
    kind: 'crate_vault', category: 'compact', label: 'Black-Market Vault Crate (Locked)', shortLabel: 'Vault Crate',
    value: 940, colorHex: 0x1a1a1f, illicit: true, bustFine: 1000,
  },
  fleet_screen: {
    kind: 'fleet_screen', category: 'bulk', label: 'Fleet Screen', shortLabel: 'Fleet Screen',
    value: 800, colorHex: 0xc8bda1, weightKg: 35,
  },
  key_rack: {
    kind: 'key_rack', category: 'bulk', label: 'Key Rack', shortLabel: 'Key Rack',
    value: 0, colorHex: 0xb33829, weightKg: 12,
  },
  laptop: {
    kind: 'laptop', category: 'bulk', label: 'Portable Laptop', shortLabel: 'Laptop',
    value: 0, colorHex: 0xcdbf96, illicit: false, weightKg: 10,
  },
  tool_locker: {
    kind: 'tool_locker', category: 'bulk', label: 'Tool Locker', shortLabel: 'Tool Locker',
    value: 600, colorHex: 0x26766d, weightKg: 75,
  },
  security_manual: {
    kind: 'security_manual', category: 'compact', label: 'Security Panel Guidebook', shortLabel: 'Guidebook',
    value: 650, colorHex: 0x2b4a6f, weightKg: 1,
  },
  corkboard: {
    kind: 'corkboard', category: 'bulk', label: 'Corkboard', shortLabel: 'Corkboard',
    value: 150, colorHex: 0xc99355, weightKg: 6,
  },
  moving_box: { kind: 'moving_box', category: 'compact', label: 'Moving Box', value: 0, colorHex: 0xc48a4a, weightKg: 15 },
  moving_crate: { kind: 'moving_crate', category: 'bulk', label: 'Moving Crate', value: 0, colorHex: 0x176468, weightKg: 65 },
  power_cooler: {
    kind: 'power_cooler',
    category: 'bulk',
    label: 'Power Cooler (3m Range)',
    value: 3200,
    colorHex: 0x38bdf8,
    shortLabel: 'Power Cooler',
    weightKg: 55,
  },
  battery_bank: {
    kind: 'battery_bank', category: 'bulk', label: 'Battery Bank', shortLabel: 'Battery Bank',
    value: 6000, colorHex: 0xd9a441, weightKg: 90,
  },
  vent_filter: {
    kind: 'vent_filter', category: 'bulk', label: 'Vent Filter', shortLabel: 'Vent Filter',
    value: 1800, colorHex: 0x8d979c, weightKg: 40,
  },
  cyber_bench: {
    kind: 'cyber_bench', category: 'bulk', label: 'Cyber Bench', shortLabel: 'Cyber Bench',
    value: 2500, colorHex: 0x2a8a84, illicit: false, weightKg: 85,
  },
  rat_pen: {
    kind: 'rat_pen', category: 'bulk', label: 'Rat Pen', shortLabel: 'Rat Pen',
    value: RAT_PEN.costClean, colorHex: 0xa8753f, illicit: false,
  },
};

/** Returns physical weight in kg for any item kind (#7). */
export function getItemWeightKg(kind: ItemKind): number {
  const tpl = ITEM_TEMPLATES[kind];
  if (tpl?.weightKg !== undefined) return tpl.weightKg;
  return tpl?.category === 'bulk' ? 60 : 8;
}

/** An item's name in a hand slot, which cuts off long ones. An amount stays as it is; a count stays behind the short name */
export function handLabel(item: { kind: ItemKind; label: string }): string {
  const usual = ITEM_TEMPLATES[item.kind];
  if (!usual?.shortLabel || item.label.startsWith('$')) return item.label;
  if (item.kind === 'garbage_bag') return item.label.replace(usual.label, usual.shortLabel);
  return item.label === usual.label ? usual.shortLabel : item.label;
}
