import type { LootWire } from '../../../server/types';
import { isGun } from '../data/gunConfig';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import type { ItemEntity, ItemKind } from '../data/types';
import type { LootMessage } from '../net/roomSync';
import { readBag } from './bustPenalty';
import { createItem } from './itemSystem';

const LOOT_KINDS: readonly ItemKind[] = ['cash_dirty', 'cyber_stash', 'lab_sample', 'vault_duffel', 'garbage_bag', 'seized_duffel'];
/** A pickup the server hasn't answered by now is forgotten here; the answer still counts when it comes (s) */
const ANSWER_SEC = 3;
const SAVED_PICKUPS = 50;

const isLoot = (kind: ItemKind): boolean => isGun(kind) || LOOT_KINDS.includes(kind);
/** Cargo of a job, furniture and crates of a run belong to one player and stay in their game */
const canShare = (i: ItemEntity): boolean =>
  isLoot(i.kind) && !i.chute && !i.freightJobId && !i.movingOwner && !i.placedHideoutItemId && !i.secretStashId && !i.heistLoot;

interface Room {
  readonly peerId: string;
  /** Null when there is no crew server: what you drop is then only in your own game */
  readonly lootLine: 'open' | 'lost' | null;
  readonly peers: ReadonlyMap<string, { name: string }>;
  sendLoot(msg: LootMessage): void;
}

/**
 * Loot on the ground that everybody in town sees (#25). The crew server has the list and decides who gets what, so
 * [E] asks first. What a player drops is theirs until the server has it, and the server's until a game has it.
 */
export class SharedLoot {
  private readonly ground = new Map<string, ItemEntity>();
  private readonly offered = new Map<string, ItemEntity>();
  private readonly asked = new Map<string, number>();
  /** Had by this player, so it's shared once it lies on the ground. Crates the town puts out are everyone's own. */
  private readonly mine = new WeakSet<ItemEntity>();
  private readonly got = new Set<string>();
  /** Picked up, but not in the save yet: the server keeps it for us until then */
  private unconfirmed: string[] = [];
  /** What the server said before the first step: only then is a resumed session (#565) in place */
  private early: LootMessage[] | null = [];
  private count = 0;
  private readonly visit = Math.random().toString(36).slice(2, 10);

  constructor(
    private readonly room: Room,
    private readonly receive: (item: ItemEntity) => void,
    private readonly say: (text: string) => void,
    /** What this player has just changed. Written before the server's side of it can be forgotten by a crash. */
    private readonly save: () => void,
  ) {}

  /** This player's, though it never was in their hands: a bag that landed at their feet */
  claim(item: ItemEntity): void {
    this.mine.add(item);
  }

  step(items: ItemEntity[], localId: string, dt: number): void {
    if (!this.room.lootLine) return;
    for (const [id, sec] of this.asked) {
      if (sec <= dt) this.asked.delete(id);
      else this.asked.set(id, sec - dt);
    }
    for (const item of items) {
      if (!item.lootOffer || item.consumed || this.offered.has(item.lootOffer)) continue;
      // from before a reload: it may be the town's by now, or a friend's
      this.offered.set(item.lootOffer, item);
      this.sendOffer(item.lootOffer, item);
    }
    const early = this.early ?? [];
    this.early = null;
    for (const msg of early) this.hear(msg);
    const offered = new Set(this.offered.values());
    for (const item of items) {
      if (item.consumed || item.townLootId) continue;
      if (item.holderId === localId || item.inVehicleTrunkId) this.mine.add(item);
      else if (!item.holderId && this.mine.has(item) && canShare(item) && !offered.has(item) && this.room.lootLine === 'open') this.offer(item);
    }
    for (const [id, item] of this.ground) {
      if (item.consumed) { // a raid took it
        this.ground.delete(id);
        this.room.sendLoot({ type: 'loot_take', id, keep: false });
      } else if (!items.includes(item)) items.push(item); // the world was set up again
    }
  }

  private offer(item: ItemEntity): void {
    const id = `${this.room.peerId}-${this.visit}-${++this.count}`;
    item.lootOffer = id;
    this.offered.set(id, item);
    this.sendOffer(id, item);
    this.save();
  }

  private sendOffer(id: string, item: ItemEntity): void {
    this.room.sendLoot({ type: 'loot_drop', item: toWire(id, item) });
  }

  /** Between two games: it can't be picked up until the server has answered */
  busy(item: ItemEntity): boolean {
    if (item.townLootId) return this.asked.has(item.townLootId);
    for (const other of this.offered.values()) if (other === item) return true;
    return false;
  }

  /** Why a friend couldn't pick this up if you put it down for them, or null when they can */
  keeps(item: ItemEntity): string | null {
    if (!canShare(item)) return `Only you can use the ${item.label}. You keep it.`;
    if (this.room.lootLine === 'open') return null;
    return this.room.lootLine ? 'No connection to the crew server. You keep it until you are back.'
      : `Friends can only take things from you in a crew server's town. You keep the ${item.label}.`;
  }

  get asking(): boolean {
    return this.asked.size > 0;
  }

  take(item: ItemEntity): void {
    if (this.room.lootLine !== 'open') return this.say('No connection to the crew server. It stays here until you are back.');
    this.asked.set(item.townLootId!, ANSWER_SEC);
    this.room.sendLoot({ type: 'loot_take', id: item.townLootId!, keep: true });
  }

  hear(msg: LootMessage): void {
    if (this.early) return void this.early.push(msg);
    switch (msg.type) {
      case 'loot': {
        const there = new Set(msg.items.map((i) => i.id));
        for (const [id, item] of this.ground) if (!there.has(id)) this.remove(id, item);
        for (const wire of msg.items) this.add(wire);
        this.asked.clear();
        // not on the list: the server never heard of it, or somebody has it already. It knows which.
        for (const [id, item] of this.offered) this.sendOffer(id, item);
        break;
      }
      case 'loot_added':
        this.add(msg.item);
        break;
      case 'loot_taken': {
        const { id, by } = msg;
        const wanted = this.asked.delete(id);
        const item = this.ground.get(id) ?? this.offered.get(id);
        if (by === this.room.peerId && msg.item) {
          this.unconfirmed.push(id);
          if (this.got.has(id)) return;
          this.got.add(id);
          const picked = item ?? fromWire(msg.item);
          if (!picked) return;
          this.ground.delete(id);
          this.offered.delete(id);
          picked.townLootId = picked.lootOffer = undefined;
          this.mine.add(picked);
          this.receive(picked);
          this.save();
          return;
        }
        if (item) this.remove(id, item);
        if (wanted) this.say(item?.bag && !by ? 'Too late: the duffel is gone.' : `${this.room.peers.get(by)?.name ?? 'Someone'} got there first.`);
        break;
      }
      case 'loot_refused': {
        const item = this.offered.get(msg.id);
        this.offered.delete(msg.id);
        if (!item) break;
        this.mine.delete(item);
        item.lootOffer = undefined;
        break;
      }
    }
  }

  /** At the end of a step, after any save: what was picked up is safe here, so the server can let go of it */
  confirm(): void {
    for (const id of this.unconfirmed.splice(0)) this.room.sendLoot({ type: 'loot_got', id });
  }

  /** The last pickups, for the session save: the server may offer them again if it never heard `loot_got` */
  saved(): string[] {
    return [...this.got].slice(-SAVED_PICKUPS);
  }

  restore(ids: unknown): void {
    if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') this.got.add(id);
  }

  private add(wire: LootWire): void {
    if (this.ground.has(wire.id) || this.got.has(wire.id)) return;
    const item = this.offered.get(wire.id) ?? fromWire(wire);
    this.offered.delete(wire.id);
    if (!item) return;
    if (item.bag && wire.bag) item.bag.leftSec = wire.bag.leftSec; // the server's clock ran on through a reload
    item.townLootId = wire.id;
    item.lootOffer = undefined;
    this.ground.set(wire.id, item);
  }

  private remove(id: string, item: ItemEntity): void {
    this.ground.delete(id);
    this.offered.delete(id);
    item.townLootId = item.lootOffer = undefined;
    item.consumed = true;
  }
}

function toWire(id: string, i: ItemEntity): LootWire {
  return {
    id, kind: i.kind, label: i.label, value: i.value, pos: { ...i.pos }, vel: { ...i.vel }, yaw: i.yaw,
    ammo: i.ammo, spareAmmo: i.spareAmmo, suppressor: i.suppressor, gunParts: i.gunParts, trashCount: i.trashCount,
    ...(i.bag ? { bag: { ...i.bag, goods: i.bag.goods.map((g) => ({ ...g })) } } : {}),
  };
}

/** Null for something this game doesn't know */
function fromWire({ id: _id, kind, pos, vel, bag: sent, ...rest }: LootWire): ItemEntity | null {
  const known = Object.keys(ITEM_TEMPLATES).find((k) => ITEM_TEMPLATES[k].kind === kind);
  if (!known || !isLoot(ITEM_TEMPLATES[known].kind)) return null;
  const bag = readBag(sent) ?? undefined;
  if (kind === 'seized_duffel' && !bag) return null; // an older server left out what is in it
  return Object.assign(createItem(known, pos), { ...rest, bag, vel: { ...vel }, grounded: false });
}
