import type { ItemEntity, VehicleState } from '../data/types';

/**
 * A hidden compartment in a car's trunk (#954). What is tucked away in it still takes up its trunk slot, so the car carries
 * no more than before. A Police Stop that finds nothing else usually misses it. Anyone who searches harder finds it: police
 * who have already found something, an arrest, a raid on the hideout.
 */
export const HIDDEN_SPACE = {
  /** Clean Cash, until the balance pass (#950) */
  cost: 3000,
  slots: 2,
  /** How often a Police Stop finds it all the same */
  found: 0.35,
};

type Trunk = Pick<VehicleState, 'hiddenSpace' | 'tucked' | 'trunkSlots'>;

/** What is in there now: whatever left the trunk another way is no longer hidden either */
export const tuckedIn = (car: Trunk): string[] => (car.hiddenSpace ? (car.tucked ?? []).filter((id) => car.trunkSlots.includes(id)) : []);

/** Something put in the trunk lies in the open, even if it was hidden in there once */
export function inTheOpen(car: Trunk, id: string): void {
  if (car.tucked?.includes(id)) car.tucked = car.tucked.filter((t) => t !== id);
}

/** Why this can't be hidden, or null */
export function whyNotTuck(car: Trunk, item: Pick<ItemEntity, 'id' | 'category'>): string | null {
  if (!car.hiddenSpace) return 'No hidden space in this car';
  if (!car.trunkSlots.includes(item.id)) return 'Not in the trunk';
  if (item.category === 'bulk') return 'Too big to hide';
  return tuckedIn(car).length >= HIDDEN_SPACE.slots ? 'Hidden space is full' : null;
}

/** Hides something lying in the trunk, or puts it back in the open. False when it can't. */
export function toggleTuck(car: Trunk, item: Pick<ItemEntity, 'id' | 'category'>): boolean {
  const tucked = tuckedIn(car);
  if (tucked.includes(item.id)) car.tucked = tucked.filter((id) => id !== item.id);
  else if (whyNotTuck(car, item)) return false;
  else car.tucked = [...tucked, item.id];
  return true;
}
