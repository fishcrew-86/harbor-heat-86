import type { ItemEntity } from '../data/types';

/** Each item keeps its own terms even if the seller splits or combines lots. */
export function quote(lot: ItemEntity[]) {
  let cash = 0, room = Infinity;
  for (const item of lot) {
    const bid = item.fenceBid;
    const pushed = bid?.pushes ?? 0;
    const left = (bid?.patience ?? 0) - pushed;
    room = Math.min(room, left);
    cash += Math.round(item.value * (left < 0 ? 0.85 : 1 + pushed * 0.05));
  }
  return { cash, mood: Math.min(2, room) };
}

export function layOut(lot: ItemEntity[], random: () => number) {
  for (const item of lot) item.fenceBid ??= { patience: Math.floor(random() * 4), pushes: 0 };
}

export function counterOffer(lot: ItemEntity[]) {
  if (quote(lot).mood < 0) return;
  for (const item of lot) item.fenceBid!.pushes++;
}
