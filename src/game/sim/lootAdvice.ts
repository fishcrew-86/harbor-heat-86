import { activeEssential } from '../data/essentials';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, CareerEconomyState, CityConfig, ItemEntity, ItemKind, VehicleState } from '../data/types';
import { OPENING_LABEL } from './lockedCratesModule';

/** Where stolen goods turn into money. Nothing on the street says so, so the game tells you once you have some. */

type Buyer = 'fence' | 'hideout';
/** What they pay in: heist loot brought home is Dirty Cash, goods sold to the Fence are Clean (#729) */
const PAYS: Record<Buyer, string> = { fence: 'Clean', hideout: 'Dirty' };
/** A crate's prize is no business of these until the Cracker's reel has shown it (#15) */
const secret = (i: ItemEntity): boolean => i.label === OPENING_LABEL;
const BUYER: Partial<Record<ItemKind, Buyer>> = { cyber_stash: 'fence', lab_sample: 'fence', vault_duffel: 'hideout', jewelry_bag: 'hideout' };

const WHERE: Record<Buyer, { pin: string; journal: string; told: string }> = {
  fence: {
    pin: 'The Fence', journal: "Sell it to the Fence, in the stockroom of Al's TV & Radio Repair",
    told: "The Fence buys that, in the stockroom of Al's TV & Radio Repair",
  },
  hideout: {
    pin: 'Your Hideout', journal: 'Bring it inside your Hideout to get paid', told: 'Bring that inside your Hideout to get paid',
  },
};

/** What to do with a bundle of Dirty Cash. A new Hideout has no Cash Stash yet, and nothing else takes the bundle. */
export const cashAdvice = (c: CareerEconomyState): string => (activeEssential(c, false)
  ? 'Put it in your Cash Stash at home' : 'You need a Cash Stash at home for it: order a Shoebox on your laptop there');

/** Loot the Fence turns down is paid for at home, and he says so */
export const paidAtHideout = (kind: ItemKind): boolean => BUYER[kind] === 'hideout';

export interface LootEntry { title: string; detail: string; point: { label: string; x: number; z: number } }

/** Journal entries for the goods in your hands and in your own vehicles, one for each place that pays for them */
export function lootEntries(city: CityConfig, me: AgentState, vehicles: readonly VehicleState[], items: readonly ItemEntity[]): LootEntry[] {
  const mine = items.filter((i) => !i.consumed && !secret(i) && BUYER[i.kind] && (i.holderId === me.id
    || vehicles.some((v) => v.id === i.inVehicleTrunkId && (v.ownerId === me.id || v.driverId === me.id))));
  return (['fence', 'hideout'] as const).flatMap((buyer) => {
    const goods = mine.filter((i) => BUYER[i.kind] === buyer);
    if (!goods.length) return [];
    const { x, z } = resolveCityPlacementVec3(city, buyer);
    const worth = goods.reduce((sum, i) => sum + i.value, 0);
    return [{ title: 'Loot', detail: `Worth $${worth.toLocaleString('en-US')} ${PAYS[buyer]} Cash. ${WHERE[buyer].journal}`, point: { label: WHERE[buyer].pin, x, z } }];
  });
}

/** Says where the goods in your hands go, the first time you hold any for that buyer */
export class LootAdvice {
  private readonly told = new Set<Buyer>();

  step(me: AgentState, items: readonly ItemEntity[], say: (text: string) => void): void {
    if (this.told.size === 2) return;
    for (const id of me.slots) {
      const item = id ? items.find((i) => i.id === id) : undefined;
      const buyer = item && !item.consumed && !secret(item) ? BUYER[item.kind] : undefined;
      if (!buyer || this.told.has(buyer)) continue;
      this.told.add(buyer);
      say(`${WHERE[buyer].told} · way there: phone [P], Journal`);
    }
  }
}
