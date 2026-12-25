import type { PeerStatePacket } from '../net/roomSync';

/** How long a place stays shut after a heist */
export const HEIST_LOCKDOWN_SEC = 45;
/** No step for this long means the game stood still */
const ASLEEP_SEC = 1;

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
  /** Seconds left, for heists done here and for all that this player knows of. Only their own are passed on. */
  private readonly mine = new Map<string, number>();
  private readonly shut = new Map<string, number>();
  private readonly read = new WeakSet<PeerStatePacket>();
  private steppedAt = 0;

  constructor(private readonly room: Room) {}

  /** Every frame. Tells why a heist under way here has to stop, if it does. */
  step(dt: number, onNow: string | undefined): { by: string; done: boolean } | null {
    // a tab in the background stands still, but the town doesn't
    const now = Date.now();
    const away = this.steppedAt ? (now - this.steppedAt) / 1000 : 0;
    this.steppedAt = now;
    this.pass(away > ASLEEP_SEC ? away : dt);
    let lost: { by: string; done: boolean } | null = null;
    for (const peer of this.room.peers.values()) {
      if (this.read.has(peer)) continue;
      this.read.add(peer);
      for (const [id, sec] of Object.entries(peer.heistHits ?? {})) {
        if (!(sec > 0)) continue;
        this.shut.set(id, Math.max(this.shut.get(id) ?? 0, Math.min(sec, HEIST_LOCKDOWN_SEC)));
        if (id === onNow) lost = { by: peer.name, done: true };
      }
      // both started before hearing of the other: everyone agrees that the lower id was first
      if (onNow && peer.heist === onNow && peer.peerId < this.room.peerId) lost ??= { by: peer.name, done: false };
    }
    return lost;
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

  /** The friend who is robbing this place now */
  robber(id: string): string | null {
    for (const peer of this.room.peers.values()) if (peer.heist === id) return peer.name;
    return null;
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
