/**
 * How late a friend's news is when it arrives (#762), measured from the packets themselves so the two clocks never have
 * to agree. Each packet carries its sender's clock (`sent`) and, for every friend, the last `sent` heard from them and
 * how long ago (`echo`). A player who finds their own clock echoed back knows the round trip; half of it is the delay.
 * Each packet's own lateness is that, plus how much later than usual it came (jitter).
 */

/** Never trusted beyond this: a slower link just shows friends a little behind (s) */
export const MOST_LAG = 0.4;
/** The quickest of the last few seconds' measures is the one without jitter in it (ms) */
const WINDOW_MS = 4000;
/** No more friends than this are echoed */
const MOST_ECHOES = 8;

export type Echoes = Record<string, [sent: number, heldMs: number]>;

interface Heard {
  /** Their clock in the latest packet, and ours when it came */
  sent: number;
  at: number;
  /** Recent round trips, and gaps between our clock and theirs on arrival: [when, ms] */
  rtts: [number, number][];
  gaps: [number, number][];
}

/** Adds a measure and gives the least of those still in the window */
function least(list: [number, number][], now: number, ms: number): number {
  list.push([now, ms]);
  while (list[0][0] < now - WINDOW_MS) list.shift();
  return Math.min(...list.map(([, v]) => v));
}

export class PeerClock {
  private readonly heard = new Map<string, Heard>();

  /** The clock fields for the next packet out */
  stamp(now: number): { sent: number; echo?: Echoes } {
    if (!this.heard.size) return { sent: now };
    const echo: Echoes = {};
    for (const [id, h] of [...this.heard].slice(0, MOST_ECHOES)) echo[id] = [h.sent, Math.max(0, now - h.at)];
    return { sent: now, echo };
  }

  /**
   * A friend's packet came now. Returns how old its news is (s), or undefined while that is not yet known: the quickest
   * one way trip lately (half the quickest round trip), and as much as this one came later than the quickest did.
   */
  hear(peerId: string, me: string, sent: unknown, echo: unknown, now: number): number | undefined {
    if (typeof sent !== 'number' || !Number.isFinite(sent)) return undefined;
    const h = this.heard.get(peerId) ?? { sent, at: now, rtts: [], gaps: [] };
    this.heard.set(peerId, h);
    const back = echo && typeof echo === 'object' ? (echo as Record<string, unknown>)[me] : undefined;
    if (Array.isArray(back) && back.length === 2 && back.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      const rtt = now - back[0] - back[1];
      // our own clock came back: anything outside a sane round trip is someone else's mistake
      if (rtt >= 0 && rtt < 5000) least(h.rtts, now, rtt);
    }
    const gap = least(h.gaps, now, now - sent);
    // only the newest of their clocks is echoed, so a stale copy (the server's, for who joins) can't spoil a round trip
    if (sent >= h.sent) Object.assign(h, { sent, at: now });
    if (!h.rtts.length) return undefined;
    const late = Math.min(...h.rtts.map(([, v]) => v)) / 2 + (now - sent - gap);
    return Math.max(0, Math.min(MOST_LAG, late / 1000));
  }

  forget(peerId: string): void {
    this.heard.delete(peerId);
  }
}
