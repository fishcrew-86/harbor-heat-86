import type { LootSave, LootWire } from './types';

/** More than this on the ground and the next drop stays with whoever dropped it */
export const MAX_LOOT = 150;
/** Dropped before: a game that lost its connection asks again, and must not put the same bag down twice */
const MAX_SEEN = 600;

export const emptyLoot = (): LootSave => ({ ground: [], hands: [], seen: [] });

/**
 * Everything players dropped in town (#25). There is one of each thing, and it is on the ground here or in somebody's
 * game. A pickup stays in `hands` until that game says it has it, so a lost connection can't lose or double it.
 */
export class TownLoot {
  constructor(private readonly save: LootSave) {}

  get ground(): readonly LootWire[] {
    return this.save.ground;
  }

  drop(item: LootWire): 'added' | 'seen' | 'full' {
    if (this.save.seen.includes(item.id)) return 'seen';
    if (this.save.ground.length >= MAX_LOOT) return 'full';
    this.save.ground.push(item);
    this.save.seen.push(item.id);
    if (this.save.seen.length > MAX_SEEN) this.save.seen.shift();
    return 'added';
  }

  has(id: string): boolean {
    return this.save.ground.some((i) => i.id === id);
  }

  /** The first to ask gets it. With `keep` off it just leaves the town, such as to a police raid. */
  take(playerId: string, id: string, keep: boolean): LootWire | null {
    const at = this.save.ground.findIndex((i) => i.id === id);
    if (at < 0) return null;
    const [item] = this.save.ground.splice(at, 1);
    if (keep) this.save.hands.push({ to: playerId, item });
    return item;
  }

  got(playerId: string, id: string): void {
    this.save.hands = this.save.hands.filter((h) => h.to !== playerId || h.item.id !== id);
  }

  /** This player won't be back: what never reached their game lies in town again */
  giveUp(playerId: string): LootWire[] {
    const items = this.onTheWay(playerId);
    this.save.hands = this.save.hands.filter((h) => h.to !== playerId);
    this.save.ground.push(...items);
    return items;
  }

  /** Given to this player, who hasn't said they have it */
  onTheWay(playerId: string): LootWire[] {
    return this.save.hands.filter((h) => h.to === playerId).map((h) => h.item);
  }
}
