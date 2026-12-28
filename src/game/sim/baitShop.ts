import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type { AgentState } from '../data/types';
import { BELT_SLOTS, equippedTools, payClean, saveCareerToStorage } from '../modes/economy';
import { saleValue } from './fishing';
import type { GameSimulation } from './simulation';

/** Shops that sell the Harbor Rod and buy your catch, at the laptop's and the pier's prices (#648) */
const BAIT_SHOPS = ['docks_bait', 'marsh_bait'];
/** From the till, across the counter */
const REACH = 2.8;

function atCounter(sim: GameSimulation, me: AgentState): boolean {
  if (!me.alive || me.vehicleId || me.masked || !me.insideBuildingId || !BAIT_SHOPS.includes(me.insideBuildingId)) return false;
  if (!sim.stickUps.clerkAlive(me.insideBuildingId)) return false;
  const till = sim.city.sites.find((s) => s.id === me.insideBuildingId)?.nodes.till;
  return !!till && Math.hypot(me.pos.x - till.x, me.pos.z - till.z) < REACH;
}

function hasRod(sim: GameSimulation, me: AgentState): boolean {
  const c = sim.career;
  return me.utilityBelt.rod || c.order?.product === 'rod' || c.storedGear.some((g) => 'tool' in g && g.tool === 'rod');
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export function baitShopPrompt(sim: GameSimulation, me: AgentState): string | null {
  if (!atCounter(sim, me)) return null;
  const fish = sim.career.catches.length;
  if (fish) return `[E] Sell ${fish} fish · ${usd(saleValue(sim.career))} Clean`;
  return hasRod(sim, me) ? null : `[E] Buy a ${UTILITY_TOOL_SHOP.rod.label} · ${usd(UTILITY_TOOL_SHOP.rod.costClean)} Clean`;
}

/** [E] at the counter. True if the shop had a use for it. */
export function pressBaitShop(sim: GameSimulation, me: AgentState): boolean {
  if (!baitShopPrompt(sim, me)) return false;
  const c = sim.career;
  const total = saleValue(c);
  if (total) {
    const fish = c.catches.length;
    c.cleanCash += total;
    c.catches = [];
    sim.sandbox.pushEvent(`Sold ${fish} fish · +${usd(total)} Clean Cash`, 'success');
  } else {
    const { label, costClean } = UTILITY_TOOL_SHOP.rod;
    if (equippedTools(me.utilityBelt).length >= BELT_SLOTS) {
      sim.sandbox.pushEvent('Your belt is full. Put a tool in your Tool Locker first.', 'info');
      return true;
    }
    if (!payClean(c, costClean)) {
      sim.sandbox.pushEvent(`Not enough Clean Cash. The ${label} costs ${usd(costClean)}.`, 'info');
      return true;
    }
    me.utilityBelt.rod = true;
    sim.sandbox.pushEvent(`Bought a ${label}. Fish from the pier, the docks or the canal bank.`, 'success');
  }
  saveCareerToStorage(c);
  return true;
}
