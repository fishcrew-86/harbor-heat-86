import { ITEM_TEMPLATES } from '../data/itemConfig';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, ItemEntity, LockedCrateKind } from '../data/types';
import type { SimContext, SimFeatureModule } from './featureModule';
import { createItem } from './itemSystem';
import { isLockedCrate, RARITY_STYLE, REEL_SHOWN_SEC, REEL_SPIN_SEC, rollCrate, type CrateRoll } from './lockedCrates';
import { distXZ } from './math';
import { saveCareerToStorage } from '../modes/economy';
import type { GameSimulation } from './simulation';

/**
 * Locked Smuggled Crates in the sim (#15): where crates wash up, and cracking one with a Decrypter Key.
 * The roll is decided here, before the reel shows anything; the reel (render/crateReel.ts) only plays it back.
 */

/** Where each tier waits to be scavenged (Placements in map data) and how long until a fresh one turns up. */
export const CRATE_SPOTS: readonly { placement: string; kind: LockedCrateKind; respawnSec: number }[] = [
  // mainland: the Neon Pier cargo apron, a short drive from anywhere
  { placement: 'crate_dockside', kind: 'crate_dockside', respawnSec: 240 },
  // offshore: by boat or plane only
  { placement: 'crate_syndicate', kind: 'crate_syndicate', respawnSec: 360 },
  { placement: 'crate_vault', kind: 'crate_vault', respawnSec: 480 },
];

/** A crate counts as taken once it is carried, loaded, gone, or kicked this far off its spot. */
const TAKEN_M = 3;
/** The item's pivot sits this far above the ground it rests on (stepWorldItems) */
const REST_Y = 0.14;

export interface CrateReveal {
  seq: number;
  startSec: number;
  roll: CrateRoll;
  crateLabel: string;
  lootItemId: string;
  announced: boolean;
}

export const DECRYPTING_LABEL = 'Decrypting…';

export type CrackResult =
  | { ok: true; roll: CrateRoll; loot: ItemEntity }
  | { ok: false; reason: 'no_key' | 'no_crate' | 'in_vehicle' | 'spinning' };

interface Spot { placement: string; kind: LockedCrateKind; respawnSec: number; itemId: string | null; respawnAt: number }

export class LockedCratesModule implements SimFeatureModule {
  public readonly id = 'locked_crates';
  /** The last crack, for the reel. `seq` goes up on every crack. */
  public reveal: CrateReveal | null = null;
  /** Test/capture staging: the next crack uses this seed instead of a fresh draw. */
  public forcedSeed: number | null = null;
  private seq = 0;
  private spots: Spot[] = [];

  constructor(private readonly sim: GameSimulation) {}

  reset(ctx: SimContext): void {
    this.reveal = null;
    // A spot taken before a reload keeps its restock wait (saved in the career), so reloading never restocks early.
    const wait = this.sim.career.lockedCrateWaitSec ?? {};
    const now = this.sim.elapsedSec;
    this.spots = CRATE_SPOTS.map((s) => ({ ...s, itemId: null, respawnAt: now + Math.max(0, wait[s.placement] ?? 0) }));
    this.stepSpots(ctx);
  }

  tick(ctx: SimContext): void {
    const r = this.reveal;
    if (r && !r.announced && this.sim.elapsedSec >= r.startSec + REEL_SPIN_SEC) {
      r.announced = true;
      const { loot, rarity } = r.roll;
      const item = ctx.items.find((i) => i.id === r.lootItemId);
      if (item?.label === DECRYPTING_LABEL) item.label = loot.label;
      const where = loot.kind === 'cyber_stash' ? 'sell it to the Fence' : loot.kind === 'garbage_bag' ? 'turn it in at Recycling' : 'stash it at home';
      ctx.pushEvent(this.sim.localPlayerId, `${RARITY_STYLE[rarity].label}! ${loot.label} ($${loot.value.toLocaleString()}) · ${where}`, rarity === 'scrap' ? 'info' : 'gold');
    }
    this.stepSpots(ctx);
  }

  handleCommand(ctx: SimContext, playerId: string, cmd: { type: string }): boolean {
    if (cmd.type !== 'crack_crate' || playerId !== this.sim.localPlayerId) return false;
    const res = this.crack(ctx, playerId);
    if (res.ok) return true;
    if (res.reason === 'spinning') {
      ctx.pushEvent(playerId, 'The reel is still spinning…', 'info');
      return true;
    }
    return false;
  }

  /** Crack the first locked crate you carry, with the Decrypter Key in your active hand. */
  crack(ctx: SimContext, playerId: string): CrackResult {
    const me = ctx.getPlayerAgent(playerId);
    if (!me) return { ok: false, reason: 'no_key' };
    const { key, crate } = this.held(ctx, me);
    if (!key) return { ok: false, reason: 'no_key' };
    if (!crate) return { ok: false, reason: 'no_crate' };
    if (me.vehicleId) return { ok: false, reason: 'in_vehicle' };
    if (this.reveal && this.sim.elapsedSec < this.reveal.startSec + REEL_SPIN_SEC) return { ok: false, reason: 'spinning' };

    const seed = this.forcedSeed ?? Math.floor(ctx.rng.next() * 0x100000000);
    this.forcedSeed = null;
    const kind = crate.kind as LockedCrateKind;
    const roll = rollCrate(kind, seed);
    const crateSlot = me.slots.indexOf(crate.id);
    for (const used of [key, crate]) {
      me.slots[me.slots.indexOf(used.id)] = null;
      used.holderId = null;
      used.consumed = true;
    }
    const loot = createItem(roll.loot.kind, me.pos);
    // the hands panel shows "Decrypting…" until the reel stops, so it never spoils the reveal
    loot.label = DECRYPTING_LABEL;
    loot.value = roll.loot.value;
    if (roll.loot.trash !== undefined) loot.trashCount = roll.loot.trash;
    loot.holderId = me.id;
    loot.grounded = false;
    me.slots[crateSlot] = loot.id;
    me.activeSlot = crateSlot;
    ctx.items.push(loot);

    const crateLabel = ITEM_TEMPLATES[kind].shortLabel ?? kind;
    this.reveal = { seq: ++this.seq, startSec: this.sim.elapsedSec, roll, crateLabel, lootItemId: loot.id, announced: false };
    ctx.pushEvent(playerId, `Cracking the ${crateLabel}… Decrypter Key used`, 'info');
    return { ok: true, roll, loot };
  }

  /** The [E] prompt: `ready` when [E] will crack, `hint` for what's missing (shown only when nothing else applies). */
  prompt(ctx: SimContext, me: AgentState, stage: 'ready' | 'hint'): string | null {
    if (me.vehicleId) return null;
    const { key, crate, active } = this.held(ctx, me);
    const name = (it: ItemEntity) => ITEM_TEMPLATES[it.kind]?.shortLabel ?? it.label;
    if (stage === 'ready') {
      // while the reel is up, its crate owns the prompt (not a crate lying nearby)
      const r = this.reveal;
      const t = r ? this.sim.elapsedSec - r.startSec : Infinity;
      if (r && t >= 0 && t < REEL_SHOWN_SEC) {
        return t < REEL_SPIN_SEC
          ? `Cracking the ${r.crateLabel}…`
          : `${RARITY_STYLE[r.roll.rarity].label} · ${r.roll.loot.label} from the ${r.crateLabel}`;
      }
      return key && crate ? `[E] Crack the ${name(crate)} with your Decrypter Key` : null;
    }
    if (active && isLockedCrate(active.kind)) {
      const spare = me.slots.some((id) => ctx.items.find((i) => i.id === id)?.kind === 'decrypter_key');
      return spare
        ? `Switch to your Decrypter Key to crack the ${name(active)}`
        : `LOCKED ${name(active).toUpperCase()} · needs a Decrypter Key (Laptop › Tools)`;
    }
    if (active?.kind === 'decrypter_key') return 'DECRYPTER KEY · carry a locked crate to crack it';
    return null;
  }

  private held(ctx: SimContext, me: AgentState) {
    const items = me.slots.map((id) => (id ? ctx.items.find((i) => i.id === id && !i.consumed) : undefined));
    const active = items[me.activeSlot];
    const key = active?.kind === 'decrypter_key' ? active : undefined;
    const crate = items.find((i): i is ItemEntity => !!i && isLockedCrate(i.kind));
    return { key, crate, active };
  }

  /** The host keeps one crate on each spot, replacing a taken one after its respawn time. */
  private stepSpots(ctx: SimContext): void {
    if (!this.sim.roomSync.isHost) return;
    const now = this.sim.elapsedSec;
    for (const spot of this.spots) {
      const home = resolveCityPlacementVec3(ctx.city, spot.placement);
      if (spot.itemId) {
        const it = ctx.items.find((i) => i.id === spot.itemId);
        if (it && !it.consumed && !it.holderId && !it.inVehicleTrunkId && distXZ(it.pos, home) < TAKEN_M) continue;
        spot.itemId = null;
        spot.respawnAt = now + spot.respawnSec;
        (this.sim.career.lockedCrateWaitSec ??= {})[spot.placement] = spot.respawnSec;
        saveCareerToStorage(this.sim.career);
      }
      const wait = this.sim.career.lockedCrateWaitSec;
      if (now < spot.respawnAt) {
        // keep the saved wait current, so a later save stores the time actually left
        if (wait && spot.placement in wait) {
          const before = wait[spot.placement];
          wait[spot.placement] = spot.respawnAt - now;
          // save every 30 s of waiting, so a reload keeps about the time actually left
          if (Math.ceil(before / 30) !== Math.ceil(wait[spot.placement] / 30)) saveCareerToStorage(this.sim.career);
        }
        continue;
      }
      if (wait && spot.placement in wait) delete wait[spot.placement];
      const crate = createItem(spot.kind, { x: home.x, y: home.y + REST_Y, z: home.z });
      crate.grounded = true;
      // the lock faces the way a player walks up (the node's yaw)
      crate.yaw = findPlacement(ctx.city.sites, ctx.city.placements[spot.placement])?.node.yaw ?? 0;
      ctx.items.push(crate);
      spot.itemId = crate.id;
    }
  }
}
