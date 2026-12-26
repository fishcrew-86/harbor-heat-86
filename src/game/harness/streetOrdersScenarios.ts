import {
  acceptStreetOrder,
  completeStreetOrder,
  createStreetOrderInbox,
  declineStreetOrder,
  generateStreetOrder,
  stepStreetOrderInbox,
  streetOrderQuote,
} from '../sim/streetOrders';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DROPS = [
  { id: 'drop_chrome', label: 'Chrome Alley' },
  { id: 'drop_pier', label: 'Neon Pier' },
  { id: 'drop_auto', label: 'Auto District' },
] as const;

export const streetOrdersScenarios = [
  {
    name: 'street orders: generates Burner-Deck offers, quotes curfew bonus, and completes dead-drop handoff',
    run: () => {
      const inbox = createStreetOrderInbox();
      let seq = 0;
      const offer = generateStreetOrder(inbox, DROPS, {
        roll: () => 0.5,
        nextId: (p) => `${p}_${++seq}`,
      });
      expect(offer && offer.id === 'street_1' && offer.status === 'pending', 'generated pending offer');
      expect(streetOrderQuote(offer, 14) === offer.basePayDirty, 'daytime quote');
      expect(streetOrderQuote(offer, 23) === Math.round(offer.basePayDirty * 1.4), 'curfew +40% quote');

      expect(acceptStreetOrder(inbox, offer.id) && inbox.offers[0].status === 'accepted', 'accept offer');
      // Delivering during curfew pays +40% dirty cash!
      const paid = completeStreetOrder(inbox, offer.id, offer.dropId, 23.5);
      expect(paid.ok && paid.payoutDirty === Math.round(offer.basePayDirty * 1.4) && paid.curfewBonus && inbox.offers.length === 0, 'curfew handoff payout');
      expect(!completeStreetOrder(inbox, offer.id, offer.dropId, 23.5).ok, 'cannot pay twice');
    },
  },
  {
    name: 'street orders: rejects wrong drop site, declines offers, and expires missed deadlines',
    run: () => {
      const inbox = createStreetOrderInbox();
      let seq = 0;
      const o1 = generateStreetOrder(inbox, DROPS, { roll: () => 0.1, nextId: (p) => `${p}_${++seq}` })!;
      const o2 = generateStreetOrder(inbox, DROPS, { roll: () => 0.8, nextId: (p) => `${p}_${++seq}` })!;
      expect(declineStreetOrder(inbox, o1.id) && !inbox.offers.some((o) => o.id === o1.id), 'decline removes pending offer');

      expect(acceptStreetOrder(inbox, o2.id), 'accept o2');
      expect(!completeStreetOrder(inbox, o2.id, 'wrong_drop', 10).ok, 'reject wrong dead-drop');

      // Advance past deadline -> expires cleanly and clears activeOrderId
      const expired = stepStreetOrderInbox(inbox, o2.deadlineSec + 1);
      expect(expired.includes(o2) && inbox.offers.length === 0, 'deadline expiration');
    },
  },
];
