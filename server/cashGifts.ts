import type { CashArrivalWire, CashGiftSave, CashGiftWire, CashRefusal, PeerStateWire } from './types';

/** A little past the game's own reach (6.2 m): what the server last heard of either player can be a step behind */
export const CASH_REACH = 8;
const HIGHER = 2.5;
/** Gifts remembered: a game that lost its connection asks again, and must not give the same cash twice */
const MAX_DECIDED = 600;

export const emptyCash = (): CashGiftSave => ({ hands: [], decided: [] });

/**
 * Cash friends give each other (#778). The giver's game takes it from their wallet before asking; the server decides
 * once whether it goes through, and says the same thing every time it is asked again. A gift stays in `hands` until the
 * friend's game says it has it, so a lost connection or a reload can't lose it or pay it twice.
 */
export class TownCash {
  constructor(private readonly save: CashGiftSave) {}

  /** `from` and `to` are what the server last heard of the two players; `to` is null when the friend isn't in town */
  give(fromId: string, fromName: string, gift: CashGiftWire, from: PeerStateWire | null, to: PeerStateWire | null): 'ok' | CashRefusal {
    const before = this.save.decided.find(([id]) => id === gift.id);
    if (before) return before[1];
    const result = decide(fromId, gift, from, to);
    this.save.decided.push([gift.id, result]);
    if (this.save.decided.length > MAX_DECIDED) this.save.decided.shift();
    if (result === 'ok') this.save.hands.push({ to: gift.to, gift: { id: gift.id, from: fromId, fromName, amount: gift.amount, dirty: gift.dirty } });
    return result;
  }

  got(playerId: string, id: string): void {
    this.save.hands = this.save.hands.filter((h) => h.to !== playerId || h.gift.id !== id);
  }

  /** Given to this player, who hasn't said they have it */
  onTheWay(playerId: string): CashArrivalWire[] {
    return this.save.hands.filter((h) => h.to === playerId).map((h) => h.gift);
  }
}

function decide(fromId: string, gift: CashGiftWire, from: PeerStateWire | null, to: PeerStateWire | null): 'ok' | CashRefusal {
  if (gift.to === fromId) return 'self';
  if (!to || !from) return 'gone';
  if (from.inVehicle || to.inVehicle || to.riding || from.riding) return 'far';
  const far = Math.hypot(from.pos.x - to.pos.x, from.pos.z - to.pos.z);
  return far > CASH_REACH || Math.abs(from.pos.y - to.pos.y) > HIGHER ? 'far' : 'ok';
}
