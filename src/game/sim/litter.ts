import { COMMUNITY_SERVICE } from '../data/cityHall';
import { LITTER_BAG, LITTER_BAG_PAY } from '../data/litterConfig';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CityConfig, ItemEntity, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import { allCollectableLitter } from './garbageHustle';
import { createItem, getActiveItem, giveItemToAgent } from './itemSystem';
import { distXZ } from './math';
import type { GameSimulation } from './simulation';

/** Community Service (#648): fill a bag with street litter, and City Hall's counter pays for each full one */

/** From the spot in front of the counter: its whole length, never the City Clerk's across the lobby */
const DESK_REACH = 3.2;
/** Around the Recycling Plant's tipping bay */
const PLANT_REACH = 12;

const WAYS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
const PAY = `$${LITTER_BAG_PAY.toLocaleString('en-US')} Clean`;

export const isBagFull = (bag: ItemEntity) => (bag.trashCount ?? 0) >= LITTER_BAG;

/** "40 m north-east": the closest litter still lying about */
export function nearestLitter(city: CityConfig, from: Vec3, taken: ReadonlySet<string>): string | null {
  let best: { dx: number; dz: number; d: number } | null = null;
  for (const p of allCollectableLitter(city)) {
    if (taken.has(p.id)) continue;
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz);
    if (!best || d < best.d) best = { dx, dz, d };
  }
  if (!best) return null;
  const way = Math.round(Math.atan2(best.dx, best.dz) / (Math.PI / 4));
  return `${Math.max(5, Math.round(best.d / 5) * 5)} m ${WAYS[(way + 8) % 8]}`;
}

/** With a Community Service bag in your hand and nothing else to do: where to go next */
export function litterBagHint(city: CityConfig, bag: ItemEntity, from: Vec3, taken: ReadonlySet<string>): string | null {
  const plant = city.placements.recycling_plant_bay && resolveCityPlacementVec3(city, 'recycling_plant_bay');
  if (plant && distXZ(from, plant) < PLANT_REACH) return `Garbage trucks only · City Hall pays ${PAY} for a full litter bag`;
  if (isBagFull(bag)) return `Bag full · Community Service in City Hall pays ${PAY}`;
  const near = nearestLitter(city, from, taken);
  return near && `Bag ${bag.trashCount ?? 0}/${LITTER_BAG} · Nearest litter ${near} · ${PAY} when full`;
}

const atDesk = (sim: GameSimulation, me: AgentState) => {
  if (!me.alive || me.vehicleId || !sim.city.placements[COMMUNITY_SERVICE]) return false;
  const desk = resolveCityPlacementVec3(sim.city, COMMUNITY_SERVICE);
  return distXZ(me.pos, desk) < DESK_REACH && Math.abs(me.pos.y - desk.y) < 2;
};

/** The bags in your hands, the one in use first */
function bagsHeld(sim: GameSimulation, me: AgentState): ItemEntity[] {
  const active = getActiveItem(me, sim.items);
  return sim.items.filter((i) => i.kind === 'garbage_bag' && !i.consumed && me.slots.includes(i.id))
    .sort((a, b) => Number(b === active) - Number(a === active));
}

/** What the Community Service counter in City Hall says */
export function serviceDeskPrompt(sim: GameSimulation, me: AgentState, taken: ReadonlySet<string>): string | null {
  if (!atDesk(sim, me)) return null;
  const bags = bagsHeld(sim, me), [bag] = bags;
  if (bags.some(isBagFull)) return `[E] Hand in your full bag · ${PAY} & -1 Heat`;
  if (!bag) {
    return me.slots.includes(null) ? `[E] Take Community Service Bag · ${PAY} when full (${LITTER_BAG} pieces)`
      : 'Hands full · free one for a Community Service bag';
  }
  if (bag.id !== me.slots[me.activeSlot]) return '[E] Use your Community Service Bag';
  const near = nearestLitter(sim.city, me.pos, taken);
  return `Bag ${bag.trashCount ?? 0}/${LITTER_BAG} · Only full bags are paid${near ? ` · Nearest litter ${near}` : ''}`;
}

/** [E] at the counter. True if it had a use for it. */
export function pressServiceDesk(sim: GameSimulation, me: AgentState): boolean {
  if (!atDesk(sim, me)) return false;
  const say = (text: string, tone: 'info' | 'success' = 'info') => sim.sandbox.pushEvent(text, tone);
  const bags = bagsHeld(sim, me), [bag] = bags, full = bags.find(isBagFull);
  if (full) {
    me.slots[me.slots.indexOf(full.id)] = null;
    full.consumed = true;
    sim.career.cleanCash += LITTER_BAG_PAY;
    sim.coolDown(1);
    saveCareerToStorage(sim.career);
    say(`CITY HALL: Full litter bag handed in · +${PAY} Cash, -1 Heat`, 'success');
  } else if (bag) {
    // a part-filled bag stays yours, with what is in it
    const count = bag.trashCount ?? 0, more = LITTER_BAG - count;
    me.activeSlot = me.slots.indexOf(bag.id);
    say(count ? `Only full bags are paid. Yours has ${count} of ${LITTER_BAG}: keep it and pick up ${more} more ${more === 1 ? 'piece' : 'pieces'}.`
      : `Your bag is empty. Pick up ${LITTER_BAG} pieces of litter from the sidewalks with [E].`);
  } else if (!me.slots.includes(null)) {
    say('Your hands are full. Free one for a Community Service bag.');
  } else {
    const issued = createItem('garbage_bag', me.pos);
    sim.items.push(issued);
    if (giveItemToAgent(me, issued)) me.activeSlot = me.slots.indexOf(issued.id); // litter only goes in the bag you hold
    say(`Fill the bag with ${LITTER_BAG} pieces of litter from the sidewalks, then bring it back to this counter.`, 'success');
  }
  return true;
}
