import type { ItemKind } from './types';

/** Gear for the hideout's power (#806). Starting numbers, open to tuning. */

/** What a Battery Bank adds to the Power Limit */
export const BATTERY_POWER = 2;
/** How far a Vent Filter reaches (m) */
export const VENT_RANGE = 3.5;
/** Raid chance a day for each unit of power that printers run on in the open, once you have any Exposure */
export const RIG_NOISE_RAID_CHANCE = 0.02;
/** Printers in this range of a Power Cooler print more (m) */
export const COOLER_RANGE = 3;

/** Rings shown while placing */
export const GEAR_RANGE: Partial<Record<ItemKind, number>> = { power_cooler: COOLER_RANGE, vent_filter: VENT_RANGE };

const GEAR: readonly ItemKind[] = ['power_cooler', 'battery_bank', 'vent_filter'];
/** Carried by hand, stowed in the laptop's storage, and kept in the save while it lies around */
export const isPowerGear = (kind: ItemKind): boolean => GEAR.includes(kind);
