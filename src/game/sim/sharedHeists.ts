import type { PeerStatePacket } from '../net/roomSync';

/** How long a place stays shut after a heist */
export const HEIST_LOCKDOWN_SEC = 45;
/** No step for this long means the game stood still */
const ASLEEP_SEC = 1;
/** By then the slowest friend's word is in too, and it is clear who of several was first (s) */
const SETTLE_SEC = 0.8;

/** A heist that has to stop, and what to tell its player: that can come a moment later */
export interface HeistLost {
  stop: boolean;
  by?: string;
  done: boolean;
}

/** What a player's packets say about heists: the one they are on, and those they finished, with the seconds each stays shut */
export interface HeistNews {
  heist?: string;
  heistHits?: Record<string, number>;
}

interface Room {
  readonly peerId: string;
  readonly peers: ReadonlyMap<string, PeerStatePacket>;
}

/**
 * One town, one set of places to rob (#25): whoever starts first has it, and once it's done it is shut for everybody.
 * This travels in the state each player sends anyway, so late friends know too, and a robber who drops out lets go.
 */
export class SharedHeists {
  /**
   * Seconds left, for heists done here and for all that this player knows of. Only their own are passed on, and those of
   * a robber who left: from then on everyone who heard of it keeps the word.
   */
  private readonly mine = new Map<string, number>();
  private readonly shut = new Map<string, number>();
  /** Who told of each one */
  private readonly from = new Map<string, string>();
  private readonly read = new WeakSet<PeerStatePacket>();
  private steppedAt = 0;
  /** Gave way here a moment ago, to `by` as far as was known then */
  private gaveWay: { id: string; by: string; sec: number } | null = null;

  constructor(private readonly room: Room) {}

  /** Every frame. Tells why a heist under way here has to stop, if it does. */
  step(dt: number, onNow: string | undefined): HeistLost | null {
    // a tab in the background stands still, but the town doesn't
    const now = Date.now();
    const away = this.steppedAt ? (now - this.steppedAt) / 1000 : 0;
    this.steppedAt = now;
    this.pass(away > ASLEEP_SEC ? away : dt);
    let lost: HeistLost | null = null;
    for (const peer of this.room.peers.values()) {
      if (this.read.has(peer)) continue;
      this.read.add(peer);
      for (const [id, sec] of Object.entries(peer.heistHits ?? {})) {
        if (!(sec > 0)) continue;
        this.shut.set(id, Math.max(this.shut.get(id) ?? 0, Math.min(sec, HEIST_LOCKDOWN_SEC)));
        this.from.set(id, peer.peerId);
        // the last bit of an old lockdown can come late: that is no reason to stop
        if (id === onNow && sec > 1) lost = { stop: true, by: peer.name, done: true };
      }
      // both started before hearing of the other: everyone agrees that the lower id was first
      if (onNow && peer.heist === onNow && peer.peerId < this.room.peerId && !lost) {
        lost = { stop: true, done: false };
        // nobody comes before the lowest id of all, so that one needs no waiting
        const sure = [...this.room.peers.keys()].every((id) => peer.peerId <= id);
        this.gaveWay = { id: onNow, by: peer.name, sec: sure ? 0 : SETTLE_SEC };
      }
    }
    for (const [id, teller] of this.from) {
      if (this.room.peers.has(teller)) continue;
      this.from.delete(id);
      const sec = this.shut.get(id);
      if (sec && !this.mine.has(id)) this.mine.set(id, sec);
    }
    if (lost?.done) this.gaveWay = null;
    if (lost?.done || !this.gaveWay || (this.gaveWay.sec -= dt) > 0) return lost;
    const { id, by } = this.gaveWay;
    this.gaveWay = null;
    return { stop: !!lost, by: this.robber(id) ?? by, done: false };
  }

  private pass(seconds: number): void {
    for (const list of [this.mine, this.shut]) {
      for (const [id, sec] of list) {
        if (sec <= seconds) list.delete(id);
        else list.set(id, sec - seconds);
      }
    }
  }

  lockdown(id: string): number {
    return this.shut.get(id) ?? 0;
  }

  /** The friend who is robbing this place now: the lowest id, as long as several think they are */
  robber(id: string): string | null {
    let first: PeerStatePacket | null = null;
    for (const peer of this.room.peers.values()) if (peer.heist === id && (!first || peer.peerId < first.peerId)) first = peer;
    return first?.name ?? null;
  }

  /** For a reload in the middle of play (#565). True marks their own, which newcomers still have to hear about. */
  saved(): [string, number, boolean][] {
    return [...this.shut].map(([id, sec]) => [id, sec, this.mine.has(id)]);
  }

  /** `away`: the seconds since it was saved */
  restore(saved: readonly [string, number, boolean?][], away: number): void {
    this.mine.clear();
    this.shut.clear();
    for (const [id, sec, own] of saved) {
      this.shut.set(id, sec);
      if (own === true) this.mine.set(id, sec);
    }
    this.pass(away);
  }

  finish(id: string): void {
    this.mine.set(id, HEIST_LOCKDOWN_SEC);
    this.shut.set(id, HEIST_LOCKDOWN_SEC);
  }

  news(onNow: string | undefined): HeistNews {
    return { heist: onNow, heistHits: this.mine.size ? Object.fromEntries([...this.mine].map(([id, sec]) => [id, Math.ceil(sec * 10) / 10])) : undefined };
  }
}
