import { ITEM_TEMPLATES } from '../data/itemConfig';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, ItemEntity, LockedCrateKind, Vec3 } from '../data/types';
import type { SimContext, SimFeatureModule } from './featureModule';
import { stow } from './inventory';
import { createItem } from './itemSystem';
import { isLockedCrate, PRIZE_OUT_SEC, RARITY_STYLE, REEL_SHOWN_SEC, REEL_SPIN_SEC, rollCrate, CRATE_LOOT, type CrateRoll } from './lockedCrates';
import type { PeerStatePacket } from '../net/roomSync';
import { distXZ } from './math';
import { CRACKER_FEE, CRACKER_ID, crackerSpot } from '../data/cracker';
import { cleanFunds, payClean, saveCareerToStorage } from '../modes/economy';
import type { GameSimulation } from './simulation';

/**
 * Locked Smuggled Crates in the sim (#15): where crates wash up, and the Cracker who opens them for a fee.
 * The roll is decided here, before the reel shows anything; the reel over his bench (render/crackerBoard.ts) only plays it back.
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
/** How near his bench you have to stand */
const BENCH_REACH = 2.4;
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

/** An opening under way, told to friends: they roll the same prize from the same seed (s since it began) */
export interface CrackNews { kind: LockedCrateKind; seed: number; sec: number }

export const OPENING_LABEL = 'Opening…';

/** Lying where it washed up */
const lies = (it: ItemEntity, home: Vec3) => !it.consumed && !it.holderId && !it.inVehicleTrunkId && distXZ(it.pos, home) < TAKEN_M;

interface Spot { placement: string; kind: LockedCrateKind; respawnSec: number; itemId: string | null; respawnAt: number }

export class LockedCratesModule implements SimFeatureModule {
  public readonly id = 'locked_crates';
  /** The last crate opened, for the reel. `seq` goes up every time. */
  public reveal: CrateReveal | null = null;
  /** Test/capture staging: the next crate uses this seed instead of a fresh draw. */
  public forcedSeed: number | null = null;
  /** The last crate a friend opened, for the same reel */
  private friends: { reveal: CrateReveal; by: string } | null = null;
  private seq = 0;
  private spots: Spot[] = [];

  constructor(private readonly sim: GameSimulation) {}

  reset(ctx: SimContext): void {
    this.reveal = null;
    this.friends = null;
    // A spot taken before a reload keeps its restock wait (saved in the career), so reloading never restocks early.
    const wait = this.sim.career.lockedCrateWaitSec ?? {};
    const now = this.sim.elapsedSec;
    this.spots = CRATE_SPOTS.map((s) => ({ ...s, itemId: null, respawnAt: now + Math.max(0, wait[s.placement] ?? 0) }));
    this.stepSpots(ctx);
  }

  tick(ctx: SimContext): void {
    const r = this.reveal;
    if (r) {
      // its name shows once it has floated out of the crate, or as soon as it leaves your hands: a friend may pick it up
      const item = ctx.items.find((i) => i.id === r.lootItemId);
      if (item?.label === OPENING_LABEL && (item.holderId !== this.sim.getLocalAgent().id || this.sim.elapsedSec >= r.startSec + REEL_SPIN_SEC + PRIZE_OUT_SEC)) item.label = r.roll.loot.label;
    }
    if (r && !r.announced && this.sim.elapsedSec >= r.startSec + REEL_SPIN_SEC) {
      r.announced = true;
      const { loot, rarity } = r.roll;
      const where = loot.kind === 'cyber_stash' ? 'sell it to the Fence' : loot.kind === 'garbage_bag' ? 'turn it in at Recycling' : 'stash it at home';
      ctx.pushEvent(this.sim.localPlayerId, `${RARITY_STYLE[rarity].label}! ${loot.label} ($${loot.value.toLocaleString()}) · ${where}`, rarity === 'scrap' ? 'info' : 'gold');
    }
    this.stepSpots(ctx);
  }

  /** The locked crates on you, the one you hold first, then the rest of the Quick Bar, pockets and Backpack */
  held(me: AgentState): ItemEntity[] {
    return [me.slots[me.activeSlot], ...me.slots, ...(me.packed ?? []).map((p) => p.id)].filter((id, i, all) => id && all.indexOf(id) === i)
      .flatMap((id) => this.sim.items.find((it) => it.id === id && !it.consumed && isLockedCrate(it.kind)) ?? []);
  }

  /** At the Cracker's bench with nothing on the reel, which has the screen to itself until it is gone */
  atBench(me: AgentState): boolean {
    const at = crackerSpot(this.sim.city);
    return !!at && !this.showing() && distXZ(me.pos, at) < BENCH_REACH && Math.abs(me.pos.y - at.y) < 2;
  }

  /** You have met him: from now on he is on this career's map */
  meet(): void {
    const found = (this.sim.career.foundShortcutIds ??= []);
    if (found.includes(CRACKER_ID)) return;
    found.push(CRACKER_ID);
    saveCareerToStorage(this.sim.career);
    this.sim.sandbox.pushEvent('You met the Cracker. He is on your map', 'gold');
    this.sim['pendingSfx'].push('smooth_chime');
  }

  /** Why he won't open one right now, or null when he will */
  refuses(me: AgentState): string | null {
    if (!this.held(me).length) return 'No locked crate on you';
    return cleanFunds(this.sim.career) < CRACKER_FEE ? 'Not enough Clean Cash' : null;
  }

  /** He takes his fee and opens a crate you carry: the one named, else the one in your active hand. */
  open(crateId?: string): CrateRoll | null {
    const { sim } = this, me = sim.getLocalAgent();
    const crate = crateId ? this.held(me).find((it) => it.id === crateId) : this.held(me)[0];
    if (!crate || !this.atBench(me) || !payClean(sim.career, CRACKER_FEE)) return null;

    const seed = this.forcedSeed ?? Math.floor(sim.rng.next() * 0x100000000);
    this.forcedSeed = null;
    const kind = crate.kind as LockedCrateKind;
    const roll = rollCrate(kind, seed);
    let slot = me.slots.indexOf(crate.id);
    // out of a pocket, the prize goes to a free hand first
    if (slot < 0) {
      me.packed = me.packed?.filter((p) => p.id !== crate.id);
      slot = me.slots.indexOf(null);
    }
    crate.holderId = null;
    crate.consumed = true;
    const loot = createItem(roll.loot.kind, me.pos);
    // the hands panel shows "Opening…" until the prize has come out, so it never spoils the reveal
    loot.label = OPENING_LABEL;
    loot.value = roll.loot.value;
    if (roll.loot.trash !== undefined) loot.trashCount = roll.loot.trash;
    loot.holderId = me.id;
    loot.grounded = false;
    sim.items.push(loot);
    if (slot >= 0) {
      me.slots[slot] = loot.id;
      me.activeSlot = slot;
    } else if (!stow(me, sim.items, loot.id)) loot.holderId = null; // no room anywhere: it lands at your feet

    const crateLabel = ITEM_TEMPLATES[kind].shortLabel ?? kind;
    this.reveal = { seq: ++this.seq, startSec: sim.elapsedSec, roll, crateLabel, lootItemId: loot.id, announced: false };
    sim.sandbox.pushEvent(`The Cracker takes $${CRACKER_FEE.toLocaleString()} and starts on the ${crateLabel}…`, 'info');
    saveCareerToStorage(sim.career);
    return roll;
  }

  /** What the reel over his bench plays: your own crate first, else a friend's */
  showing(): CrateReveal | null {
    const on = (r?: CrateReveal | null) => {
      const t = r ? this.sim.elapsedSec - r.startSec : Infinity;
      return t >= 0 && t < REEL_SHOWN_SEC ? r! : null;
    };
    return on(this.reveal) ?? on(this.friends?.reveal);
  }

  news(): CrackNews | undefined {
    const r = this.reveal, sec = r ? this.sim.elapsedSec - r.startSec : Infinity;
    return r && sec < REEL_SHOWN_SEC ? { kind: r.roll.tier, seed: r.roll.seed, sec: Math.round(sec * 100) / 100 } : undefined;
  }

  /** Friends' openings, each rolled again here from its seed */
  hear(peers: Iterable<Pick<PeerStatePacket, 'peerId' | 'crack'>>): void {
    for (const { peerId, crack } of peers) {
      if (!crack || !isLockedCrate(crack.kind) || !(crack.sec >= 0 && crack.sec < REEL_SHOWN_SEC)) continue;
      const startSec = this.sim.elapsedSec - crack.sec, last = this.friends;
      // told again and again while it runs: it keeps the start first heard, so the reel never jumps
      if (last?.by === peerId && last.reveal.roll.seed === crack.seed && Math.abs(last.reveal.startSec - startSec) < REEL_SHOWN_SEC) continue;
      const roll = rollCrate(crack.kind, crack.seed);
      this.friends = { by: peerId, reveal: { seq: ++this.seq, startSec, roll, crateLabel: ITEM_TEMPLATES[crack.kind].shortLabel ?? crack.kind, lootItemId: '', announced: true } };
    }
  }

  /** [E] at his bench: you meet him, and he starts on the crate in your hand */
  use(me: AgentState): void {
    this.meet();
    const no = this.held(me).length ? this.refuses(me) : null;
    if (no) this.sim.sandbox.pushEvent(no, 'alert');
    else this.open();
  }

  /** At his bench with a crate and the money for it */
  ready(me: AgentState): boolean { return this.atBench(me) && !this.refuses(me); }

  /** What [E] does at his bench, or null when there is nothing to do */
  benchPrompt(me: AgentState): string | null {
    const [crate] = this.held(me), fee = `$${CRACKER_FEE.toLocaleString()} Clean`;
    if (!crate) return this.sim.career.foundShortcutIds?.includes(CRACKER_ID) ? null : '[E] Meet the Cracker';
    return this.refuses(me) ? `Not enough Clean Cash · ${fee}` : `[E] Open the ${ITEM_TEMPLATES[crate.kind].shortLabel} · ${fee}`;
  }

  /** While the reel is up it owns the prompt, not a crate lying nearby */
  reelPrompt(): string | null {
    const r = this.showing();
    if (!r || r !== this.reveal) return null;
    return this.sim.elapsedSec < r.startSec + REEL_SPIN_SEC
      ? `Opening the ${r.crateLabel}…`
      : `${RARITY_STYLE[r.roll.rarity].label} · ${r.roll.loot.label} from the ${r.crateLabel}`;
  }

  /** What to do with the crate you hold, when nothing else is in reach */
  hint(me: AgentState): string | null {
    const [crate] = me.vehicleId ? [] : this.held(me);
    if (!crate || crate.id !== me.slots[me.activeSlot]) return null;
    const name = (ITEM_TEMPLATES[crate.kind].shortLabel ?? crate.label).toUpperCase();
    return this.sim.career.foundShortcutIds?.includes(CRACKER_ID)
      ? `LOCKED ${name} · the Cracker opens it for $${CRACKER_FEE.toLocaleString()}`
      : `LOCKED ${name} · a mark is chalked on it. Find the same mark on a wall`;
  }

  /** A resumed session (#565) brings its own items: each spot takes the crate that lies there, or waits for the next one. */
  relink(): void {
    // saved while the reel was spinning: nothing is left to reveal, so the prize gets its name
    for (const it of this.sim.items) {
      if (it.label === OPENING_LABEL) it.label = Object.values(CRATE_LOOT).flat().find((l) => l.kind === it.kind && l.value === it.value)?.label ?? ITEM_TEMPLATES[it.kind].label;
    }
    const wait = this.sim.career.lockedCrateWaitSec;
    for (const spot of this.spots) {
      const home = resolveCityPlacementVec3(this.sim.city, spot.placement);
      const here = this.sim.items.find((it) => it.kind === spot.kind && lies(it, home));
      spot.itemId = here?.id ?? null;
      spot.respawnAt = this.sim.elapsedSec + Math.max(0, wait?.[spot.placement] ?? 0);
    }
  }

  /** One crate on each spot, a taken one replaced after its respawn time. Everyone has their own: friends don't share them. */
  private stepSpots(ctx: SimContext): void {
    const now = this.sim.elapsedSec;
    for (const spot of this.spots) {
      const home = resolveCityPlacementVec3(ctx.city, spot.placement);
      if (spot.itemId) {
        const it = ctx.items.find((i) => i.id === spot.itemId);
        if (it && lies(it, home)) continue;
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
