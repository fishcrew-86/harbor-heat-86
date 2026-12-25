import type { PeerStatePacket } from '../net/roomSync';

/** How long a place stays shut after a heist */
export const HEIST_LOCKDOWN_SEC = 45;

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

  constructor(private readonly room: Room) {}

  /** Every frame. Tells why a heist under way here has to stop, if it does. */
  step(dt: number, onNow: string | undefined): { by: string; done: boolean } | null {
    for (const list of [this.mine, this.shut]) {
      for (const [id, sec] of list) {
        if (sec <= dt) list.delete(id);
        else list.set(id, sec - dt);
      }
    }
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

  lockdown(id: string): number {
    return this.shut.get(id) ?? 0;
  }

  /** The friend who is robbing this place now */
  robber(id: string): string | null {
    for (const peer of this.room.peers.values()) if (peer.heist === id) return peer.name;
    return null;
  }

  /** For a reload in the middle of play (#565). Only for this player: friends have kept count themselves. */
  saved(): [string, number][] {
    return [...this.shut];
  }

  restore(saved: readonly [string, number][]): void {
    this.shut.clear();
    for (const [id, sec] of saved) this.shut.set(id, sec);
  }

  finish(id: string): void {
    this.mine.set(id, HEIST_LOCKDOWN_SEC);
    this.shut.set(id, HEIST_LOCKDOWN_SEC);
  }

  news(onNow: string | undefined): HeistNews {
    return { heist: onNow, heistHits: this.mine.size ? Object.fromEntries([...this.mine].map(([id, sec]) => [id, Math.ceil(sec * 10) / 10])) : undefined };
  }
}
