import type { GunItemKind, ItemEntity, ItemKind } from './types';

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
  /** Camera kick per shot (radians) */
  kick: number;
  bustFine: number;
}

/** The six guns (#354). Every number here is a placeholder until the balance pass. */
export const GUNS: Record<GunItemKind, GunSpec> = {
  sidearm: {
    label: '9mm Street Sidearm', shortLabel: 'Pistol', cost: 2200, ammoCost: 350, fire: 'single', interval: 0.3, damage: 38, range: 90, pellets: 1, spread: 0,
    magazine: 12, spareMagazines: 3, reloadSec: 1.2, suppressorCost: 1500, kick: 0.035, bustFine: 750,
  },
  smg: {
    label: 'Compact SMG', shortLabel: 'SMG', cost: 5500, ammoCost: 600, fire: 'auto', interval: 0.08, damage: 24, range: 70, pellets: 1, spread: 0.035,
    magazine: 30, spareMagazines: 3, reloadSec: 1.8, suppressorCost: 2500, kick: 0.012, bustFine: 1500,
  },
  bolt_rifle: {
    label: 'Bolt-Action Rifle', shortLabel: 'Bolt Rifle', cost: 8000, ammoCost: 700, fire: 'bolt', interval: 1.3, damage: 125, range: 220, pellets: 1, spread: 0,
    magazine: 5, spareMagazines: 4, reloadSec: 2.4, suppressorCost: 3500, kick: 0.07, bustFine: 2000,
  },
  shotgun: {
    label: 'Pump Shotgun', shortLabel: 'Shotgun', cost: 4000, ammoCost: 450, fire: 'pump', interval: 0.85, damage: 16, range: 35, pellets: 8, spread: 0.06,
    magazine: 6, spareMagazines: 3, reloadSec: 2.6, kick: 0.08, bustFine: 1000,
  },
  assault_rifle: {
    label: 'Assault Rifle', shortLabel: 'Assault Rifle', cost: 12000, ammoCost: 900, fire: 'auto', interval: 0.095, damage: 34, range: 150, pellets: 1, spread: 0.028,
    magazine: 30, spareMagazines: 3, reloadSec: 2.2, kick: 0.018, bustFine: 2500,
  },
  machine_gun: {
    label: 'Belt-Fed Machine Gun', shortLabel: 'Machine Gun', cost: 20000, ammoCost: 1500, fire: 'auto', interval: 0.11, damage: 40, range: 150, pellets: 1, spread: 0.05,
    magazine: 100, spareMagazines: 1, reloadSec: 4.5, kick: 0.02, bustFine: 4000,
  },
};
export const GUN_ITEM_KINDS = Object.keys(GUNS) as GunItemKind[];

/** A fitted suppressor makes a shot silent and takes this much off its damage */
export const SUPPRESSED_DAMAGE = 0.85;

export const isGun = (kind: ItemKind): kind is GunItemKind => Object.hasOwn(GUNS, kind);
export const spareRounds = (kind: GunItemKind): number => GUNS[kind].magazine * GUNS[kind].spareMagazines;
/** "12/36": in the magazine / spare */
export const gunAmmoText = ({ ammo = 0, spareAmmo = 0 }: Pick<ItemEntity, 'ammo' | 'spareAmmo'>): string => `${ammo}/${spareAmmo}`;
