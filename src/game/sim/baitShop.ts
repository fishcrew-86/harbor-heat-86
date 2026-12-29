import { FISH, FISH_IDS, fishPrice, type FishId } from '../data/fishConfig';
import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type { AgentState } from '../data/types';
import { BELT_SLOTS, equippedTools, payClean, saveCareerToStorage } from '../modes/economy';
import type { ScreenMain } from './itemScreens';
import type { GameSimulation } from './simulation';

/** Shops that sell the Harbor Rod and buy your catch, at the laptop's and the pier's prices (#648) */
export const BAIT_SHOPS = ['docks_bait', 'marsh_bait'];
/** From the till, across the counter */
const REACH = 2.8;

/** Where the rod is: still on the wall, or already yours somewhere */
export type RodState = 'for_sale' | 'belt' | 'locker' | 'ordered';
export interface CatchRow { fish: FishId; label: string; count: number; lb: number; pay: number }
export interface BaitShopView {
  rod: { label: string; price: number; state: RodState; /** Clean Cash you still need */ missing: number; beltFull: boolean };
  /** One row for each kind you carry */
  rows: CatchRow[];
  count: number;
  total: number;
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

/** The counter in front of you, if there is somebody behind it and you aren't here to rob them */
export function baitCounter(sim: GameSimulation, me: AgentState): { id: string; name: string; x: number; z: number } | null {
  const id = me.insideBuildingId;
  if (!me.alive || me.vehicleId || me.masked || !id || !BAIT_SHOPS.includes(id) || !sim.stickUps.clerkAlive(id)) return null;
  const till = sim.city.sites.find((s) => s.id === id)?.nodes.till;
  if (!till || Math.hypot(me.pos.x - till.x, me.pos.z - till.z) >= REACH) return null;
  return { id, name: sim.city.buildings.find((b) => b.id === id)?.name ?? 'Bait Shop', x: till.x, z: till.z };
}

function rodState(sim: GameSimulation, me: AgentState): RodState {
  const c = sim.career;
  if (me.utilityBelt.rod) return 'belt';
  if (c.storedGear.some((g) => 'tool' in g && g.tool === 'rod')) return 'locker';
  return c.order?.product === 'rod' ? 'ordered' : 'for_sale';
}

export function baitShopView(sim: GameSimulation, me: AgentState): BaitShopView {
  const c = sim.career, { label, costClean: price } = UTILITY_TOOL_SHOP.rod;
  const rows = FISH_IDS.flatMap((fish) => {
    const mine = c.catches.filter((f) => f.fish === fish);
    if (!mine.length) return [];
    return [{ fish, label: FISH[fish].label, count: mine.length, lb: mine.reduce((n, f) => n + f.lb, 0), pay: mine.reduce((n, f) => n + fishPrice(f), 0) }];
  });
  return {
    rod: {
      label, price, state: rodState(sim, me), missing: Math.max(0, price - c.cleanCash - c.bankCash),
      beltFull: equippedTools(me.utilityBelt).length >= BELT_SLOTS,
    },
    rows, count: c.catches.length, total: rows.reduce((n, r) => n + r.pay, 0),
  };
}

/** What [E] does: sell the catch first, then the rod, then you're done here */
export function baitShopMain({ rod, count, total }: BaitShopView): ScreenMain {
  if (count) return { action: 'sell', key: '', label: `Sell all ${count} fish · ${usd(total)} Clean` };
  if (rod.state !== 'for_sale') return { action: 'close', key: '', label: 'Leave the counter' };
  return { action: 'buy', key: 'rod', label: `Buy · ${usd(rod.price)} Clean`, blocked: rodBlocked(rod) };
}

/** Why the rod can't be bought right now */
export function rodBlocked({ beltFull, missing }: BaitShopView['rod']): string | undefined {
  return beltFull ? 'Your belt is full' : missing ? `You need ${usd(missing)} more` : undefined;
}

export function baitShopNote(sim: GameSimulation, me: AgentState): string {
  const { rod, count, total } = baitShopView(sim, me);
  return count ? ` · sell ${count} fish for ${usd(total)}` : rod.state === 'for_sale' ? ` · ${rod.label} ${usd(rod.price)}` : '';
}

/** Sells one kind of fish, or all of them when no kind is given */
export function sellCatch(sim: GameSimulation, kind = ''): void {
  const c = sim.career;
  const sold = c.catches.filter((f) => !kind || f.fish === kind);
  if (!sold.length) return;
  const total = sold.reduce((n, f) => n + fishPrice(f), 0);
  c.cleanCash += total;
  c.catches = c.catches.filter((f) => !sold.includes(f));
  saveCareerToStorage(c);
  const what = kind ? `${sold.length} ${FISH[sold[0].fish].label}` : `${sold.length} fish`;
  sim.sandbox.pushEvent(`Sold ${what} · +${usd(total)} Clean Cash`, 'success');
}

export function buyRod(sim: GameSimulation, me: AgentState): void {
  const { state, beltFull } = baitShopView(sim, me).rod;
  if (state !== 'for_sale') return;
  const { label, costClean } = UTILITY_TOOL_SHOP.rod;
  if (beltFull) return sim.sandbox.pushEvent('Your belt is full. Put a tool in your Tool Locker first.', 'info');
  if (!payClean(sim.career, costClean)) return sim.sandbox.pushEvent(`Not enough Clean Cash. The ${label} costs ${usd(costClean)}.`, 'info');
  me.utilityBelt.rod = true;
  saveCareerToStorage(sim.career);
  sim.sandbox.pushEvent(`Bought a ${label}. Fish from the pier, the docks or the canal bank.`, 'success');
}
