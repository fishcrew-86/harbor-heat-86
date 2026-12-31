import { isParcel } from './storeParcel';
import type { CareerEconomyState, ItemEntity } from '../data/types';
import { chargeFine, isIllicit } from '../modes/economy';

/**
 * Waking at the hospital (#47, ADR-015, ADR-032), one of the ways a critical injury ends (critical.ts). You've lost the
 * Illicit Goods and dirty cash you had on you, and pay a hospital bill (Bank first, then Wallet; any shortfall goes to
 * Loan Shark Debt). A gang that did it has also taken the clean cash in your Wallet. simulation.ts moves you and saves;
 * this works out what you lose.
 */

export const HOSPITAL_BILL = 750;

export interface HospitalBill {
  items: number;
  dirty: number;
  wallet: number;
  bill: number;
  toDebt: number;
}

/**
 * Take what you lose at the hospital. `slots` are your hand and pocket slots; lost items are marked consumed and
 * their slots emptied. `gang`: the gang that did it, if one did.
 */
export function takeHospitalLosses(career: CareerEconomyState, slots: (string | null)[], items: readonly ItemEntity[], gang: string | null): HospitalBill {
  let lost = 0;
  for (let i = 0; i < slots.length; i++) {
    const it = slots[i] ? items.find((x) => x.id === slots[i]) : undefined;
    if (!it || !isIllicit(it.kind) || isParcel(it)) continue; // an order you paid for stays yours (#672)
    it.consumed = true;
    it.holderId = null;
    slots[i] = null;
    lost++;
  }
  const dirty = career.dirtyCash;
  career.dirtyCash = 0;
  const wallet = gang ? career.cleanCash : 0;
  if (gang) career.cleanCash = 0;
  const { toDebt } = chargeFine(career, HOSPITAL_BILL);
  return { items: lost, dirty, wallet, bill: HOSPITAL_BILL, toDebt };
}

/** The event-log line when you wake. No bill: a friend did it, and nothing is lost. */
export function hospitalReport(b: HospitalBill | null, gang: string | null): string {
  if (!b) return 'HOSPITAL · No bill, and nothing lost: it was a friend.';
  const lost = [
    b.dirty > 0 ? `$${b.dirty.toLocaleString()} dirty` : '',
    b.items ? `${b.items} illicit item${b.items > 1 ? 's' : ''}` : '',
  ].filter(Boolean);
  const took = gang && b.wallet > 0 ? ` · ${gang} took $${b.wallet.toLocaleString()} from your Wallet` : '';
  const bill = `Bill $${b.bill.toLocaleString()}${b.toDebt > 0 ? ` ($${b.toDebt.toLocaleString()} to debt)` : ' paid'}`;
  return `HOSPITAL · Lost: ${lost.length ? lost.join(', ') : 'nothing'}${took} · ${bill}`;
}
