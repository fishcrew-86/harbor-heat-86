import type { CareerEconomyState, CityConfig, ItemEntity, SecretTriggerDef } from '../data/types';
import { WEEK_DAYS } from '../data/economyConfig';
import { createItem } from './itemSystem';

/**
 * The secret stashes after the first find (#23): somebody keeps using them, so each is topped up a few days after you
 * empty it. The big one-off reward stays once per career (#476).
 */
export const SECRET_STASH = {
  /** Work days between emptying a stash and the next drop */
  restockDays: 3,
  cashMin: 400,
  cashMax: 900,
  /** How often the drop is a SynChem Sample Case instead of cash */
  sampleChance: 0.3,
};

type Career = Pick<CareerEconomyState, 'week' | 'day' | 'paidSecretIds' | 'takenSecretCrateIds' | 'secretEmptied'>;

/** Tips that lead to a stash you haven't found. `ramp` must reach the roof, or the tip stays quiet. */
const TIPS: Record<string, { fromDay: number; text: string; ramp?: string }> = {
  secret_rooftop_stash: { fromDay: 2, text: 'Scrapyard garage, top deck. Take the bridge with the yellow rails across to the next roof.' },
  secret_mezzanine_stash: { fromDay: 4, text: 'Credit Plaza. Hit the steel plates flat out and land on the annex roof.', ramp: 'ramp_plaza' },
};

export const careerDay = (c: Pick<Career, 'week' | 'day'>): number => (c.week - 1) * WEEK_DAYS + c.day;

/** 0..1 from the stash and the day it was last emptied, so reloading can't change what is in it */
function roll(id: string, day: number, salt: number): number {
  let h = 2166136261 ^ salt;
  for (const ch of `${id}:${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const taken = (c: Career, id: string): boolean => !!c.takenSecretCrateIds?.includes(id);

/** The first crate waits until it is taken; after that a new drop comes `restockDays` after the last one went */
export function isStocked(c: Career, id: string): boolean {
  if (!taken(c, id)) return true;
  const emptied = c.secretEmptied?.[id];
  return emptied === undefined || careerDay(c) - emptied >= SECRET_STASH.restockDays;
}

export function stashLoot(c: Career, st: SecretTriggerDef): ItemEntity {
  const day = c.secretEmptied?.[st.id] ?? 0;
  const first = !taken(c, st.id);
  const sample = roll(st.id, day, 1) < SECRET_STASH.sampleChance;
  const item = createItem(first ? 'cyber_stash' : sample ? 'lab_sample' : 'cash_dirty', { x: st.x, y: st.baseY + 0.25, z: st.z });
  if (item.kind === 'cash_dirty') {
    const { cashMin, cashMax } = SECRET_STASH;
    item.value = Math.round((cashMin + roll(st.id, day, 2) * (cashMax - cashMin)) / 50) * 50;
    item.label = `$${item.value.toLocaleString('en-US')} Dirty Cash`;
  }
  item.secretStashId = st.id;
  return item;
}

/** Puts a drop in every stash that is due one */
export function restock(c: Career, city: CityConfig, items: ItemEntity[]): void {
  for (const st of city.secretTriggers) {
    if (isStocked(c, st.id) && !items.some((i) => i.secretStashId === st.id && !i.consumed)) items.push(stashLoot(c, st));
  }
}

/** Somebody took what was in the stash. Returns whether the item came from one. */
export function emptyStash(c: Career, item: ItemEntity): boolean {
  const id = item.secretStashId;
  if (!id) return false;
  if (!taken(c, id)) (c.takenSecretCrateIds ??= []).push(id);
  (c.secretEmptied ??= {})[id] = careerDay(c);
  item.secretStashId = undefined;
  return true;
}

export interface StashTip {
  id: string;
  text: string;
  /** Only for a stash you have already found: a tip to a new one leaves the looking to you */
  point?: { label: string; x: number; z: number };
}

export function stashTips(c: Career, city: CityConfig): StashTip[] {
  return city.secretTriggers.flatMap((st): StashTip[] => {
    if (c.paidSecretIds?.includes(st.id)) {
      if (!taken(c, st.id) || !isStocked(c, st.id)) return [];
      return [{ id: `${st.id}_restock`, text: `Fresh drop at the ${st.name}.`, point: { label: st.name, x: st.x, z: st.z } }];
    }
    const tip = TIPS[st.id];
    if (!tip || careerDay(c) < tip.fromDay) return [];
    if (tip.ramp && !city.ramps.some((r) => r.id === tip.ramp && r.topY >= st.baseY)) return [];
    return [{ id: st.id, text: tip.text }];
  });
}
