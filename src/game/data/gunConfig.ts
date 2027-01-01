import type { GunItemKind, GunPart, ItemEntity, ItemKind } from './types';

export interface GunSpec {
  label: string;
  shortLabel: string;
  /** Dirty cash for the gun, and for filling it and its spare rounds up again */
  cost: number;
  ammoCost: number;
  /** One shot a click (`bolt` and `pump` are worked by hand between shots), or firing while the button is held */
  fire: 'single' | 'bolt' | 'pump' | 'auto';
  /** Seconds between shots */
  interval: number;
  /** Per bullet; people have 100 HP */
  damage: number;
  /** Metres */
  range: number;
  /** Bullets a shot */
  pellets: number;
  /** How far bullets stray from the crosshair, as a slope; half while aiming unless it fires pellets */
  spread: number;
  magazine: number;
  spareMagazines: number;
  reloadSec: number;
  /** Dirty cash; the loud guns take none */
  suppressorCost?: number;
  /** The parts it takes and their price */
  parts: Partial<Record<GunPart, number>>;
  /** Rounds in its bigger magazine */
  bigMagazine?: number;
  /** Camera kick per shot (radians) */
  kick: number;
  bustFine: number;
}

/** The six guns (#354). Every number here is a placeholder until the balance pass. */
export const GUNS: Record<GunItemKind, GunSpec> = {
  sidearm: {
    label: '9mm Street Sidearm', shortLabel: 'Pistol', cost: 2200, ammoCost: 350, fire: 'single', interval: 0.3, damage: 38, range: 90, pellets: 1, spread: 0,
    magazine: 12, spareMagazines: 3, reloadSec: 1.2, suppressorCost: 1500, parts: { magazine: 400, sight: 700, grip: 350 }, bigMagazine: 18, kick: 0.035, bustFine: 750,
  },
  smg: {
    label: 'Compact SMG', shortLabel: 'SMG', cost: 5500, ammoCost: 600, fire: 'auto', interval: 0.08, damage: 24, range: 70, pellets: 1, spread: 0.035,
    magazine: 30, spareMagazines: 3, reloadSec: 1.8, suppressorCost: 2500, parts: { magazine: 800, sight: 900, grip: 600 }, bigMagazine: 45, kick: 0.012, bustFine: 1500,
  },
  bolt_rifle: {
    label: 'Bolt-Action Rifle', shortLabel: 'Bolt Rifle', cost: 8000, ammoCost: 700, fire: 'bolt', interval: 1.3, damage: 125, range: 220, pellets: 1, spread: 0,
    magazine: 5, spareMagazines: 4, reloadSec: 2.4, suppressorCost: 3500, parts: { magazine: 900 }, bigMagazine: 8, kick: 0.07, bustFine: 2000,
  },
  shotgun: {
    label: 'Pump Shotgun', shortLabel: 'Shotgun', cost: 4000, ammoCost: 450, fire: 'pump', interval: 0.85, damage: 16, range: 35, pellets: 8, spread: 0.06,
    magazine: 6, spareMagazines: 3, reloadSec: 2.6, parts: { magazine: 600, sight: 800, grip: 500 }, bigMagazine: 9, kick: 0.08, bustFine: 1000,
  },
  assault_rifle: {
    label: 'Assault Rifle', shortLabel: 'Assault Rifle', cost: 12000, ammoCost: 900, fire: 'auto', interval: 0.095, damage: 34, range: 150, pellets: 1, spread: 0.028,
    magazine: 30, spareMagazines: 3, reloadSec: 2.2, parts: { magazine: 1200, sight: 1500, grip: 900 }, bigMagazine: 45, kick: 0.018, bustFine: 2500,
  },
  machine_gun: {
    label: 'Belt-Fed Machine Gun', shortLabel: 'Machine Gun', cost: 20000, ammoCost: 1500, fire: 'auto', interval: 0.11, damage: 40, range: 150, pellets: 1, spread: 0.05,
    magazine: 100, spareMagazines: 1, reloadSec: 4.5, parts: { sight: 1800, grip: 1200 }, kick: 0.02, bustFine: 4000,
  },
};
export const GUN_ITEM_KINDS = Object.keys(GUNS) as GunItemKind[];

/** A fitted suppressor makes a shot silent and takes this much off its damage */
export const SUPPRESSED_DAMAGE = 0.85;

/** Parts (#955). None of them changes what a bullet does. The balance pass may move the numbers. */
export const GUN_PARTS: Record<GunPart, { label: string; about: string }> = {
  magazine: { label: 'bigger magazine', about: 'more shots before a reload' },
  sight: { label: 'red dot sight', about: 'a closer, truer aim' },
  grip: { label: 'steady grip', about: 'less kick' },
};
/** How much of its stray a bullet keeps when aimed through the sight, and of its kick with the grip */
export const SIGHT_SPREAD = 0.5;
export const GRIP_KICK = 0.55;
type Fitted = Pick<ItemEntity, 'gunParts'>;
export const hasPart = (gun: Fitted | null | undefined, part: GunPart): boolean => Boolean(gun?.gunParts?.includes(part));
/** Rounds in this gun's magazine */
export const magazineOf = (kind: GunItemKind, gun: Fitted): number => (hasPart(gun, 'magazine') && GUNS[kind].bigMagazine) || GUNS[kind].magazine;
export const kickOf = (kind: GunItemKind, gun: Fitted | null | undefined): number => GUNS[kind].kick * (hasPart(gun, 'grip') ? GRIP_KICK : 1);
/** The parts in a list from a save or another player that this gun takes, each once */
export const fittingParts = (kind: GunItemKind, list: unknown): GunPart[] => (Object.keys(GUNS[kind].parts) as GunPart[]).filter((p) => Array.isArray(list) && list.includes(p));
/** What an order like `sight:smg` is for */
export function accessoryOf(product: string): { part: GunPart | 'suppressor'; kind: GunItemKind } | null {
  const [part, kind, more] = product.split(':');
  return more === undefined && kind && (part === 'suppressor' || Object.hasOwn(GUN_PARTS, part)) && Object.hasOwn(GUNS, kind) ? { part: part as GunPart, kind: kind as GunItemKind } : null;
}

export const isGun = (kind: ItemKind): kind is GunItemKind => Object.hasOwn(GUNS, kind);
export const spareRounds = (kind: GunItemKind): number => GUNS[kind].magazine * GUNS[kind].spareMagazines;
/** "12/36": in the magazine / spare */
export const gunAmmoText = ({ ammo = 0, spareAmmo = 0 }: Pick<ItemEntity, 'ammo' | 'spareAmmo'>): string => `${ammo}/${spareAmmo}`;
