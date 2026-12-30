import { CREW_CALLS, CREW_SAY_MAX, type CrewCallWire } from '../../../server/types';
import type { Vec3 } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { bayColor, crewMarkers } from '../render/crewMarkers';
import type { EventTone } from '../modes/sandbox';
import type { SimFeatureModule } from './featureModule';

export { CREW_SAY_MAX };
export type CrewCall = CrewCallWire;

/** What each quick call says, in the world and on the map */
export const CALL_TEXT: Record<CrewCall, string> = { here: 'Here', danger: 'Danger', ride: 'Need a ride' };
export const CALLS: readonly CrewCall[] = CREW_CALLS;
/** How long a quick call stays up (s) */
export const PING_SEC = 10;
/** The fewest seconds between two lines, and between two calls, from one player: enough to stop a held key flooding the log */
const SAY_GAP_SEC = 0.5;
const PING_GAP_SEC = 1;
/** How long a message number is remembered, so a copy that comes twice (two links to one friend) shows once (s) */
const SEEN_SEC = 60;
/** Lines kept for the chat box */
const KEEP_LINES = 8;

/** Who sent something, as the map shows them */
export interface CrewWho {
  peerId: string;
  label: string;
  color: string;
  mine: boolean;
}

export interface CrewLine extends CrewWho {
  text: string;
  age: number;
}

export interface CrewPing extends CrewWho {
  call: CrewCall;
  at: Vec3;
  age: number;
}

/** What the module needs from the game */
export interface CrewChatNet {
  readonly peerId: string;
  readonly peers: ReadonlyMap<string, PeerStatePacket>;
  sendCrewSay(text: string, n: number): void;
  sendCrewPing(call: CrewCall, at: Vec3, n: number): void;
}

/** A typed line made fit to send: one line of printable text, trimmed, with no runs of spaces. Null for nothing, or too long. */
export function cleanSay(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  return text && text.length <= CREW_SAY_MAX ? text : null;
}

export const isCall = (v: unknown): v is CrewCall => CALLS.includes(v as CrewCall);

const isSpot = (v: unknown): v is Vec3 => {
  const p = v as Vec3 | null | undefined;
  return !!p && [p.x, p.y, p.z].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10_000);
};

/**
 * Crew chat and quick calls (#760). A player types a short line, or pings a spot with "Here", "Danger" or "Need a ride".
 * Friends see the line in their event log under the sender's name, and the call for a few seconds in the world and on the
 * corner map. Each player has one call up at a time: a new one replaces the last.
 */
export class CrewChat implements SimFeatureModule {
  readonly id = 'crew_chat';
  readonly lines: CrewLine[] = [];
  readonly pings: CrewPing[] = [];
  /** Numbers this game's messages; it starts at the time, so a reload never repeats one a friend has just seen */
  private n: number;
  private readonly seen = new Map<string, number>();
  private clock = 0;
  private saidAt = -Infinity;
  private pingedAt = -Infinity;

  constructor(private readonly net: () => CrewChatNet, private readonly myBay: () => number,
    private readonly log: (text: string, tone: EventTone) => void, start = Date.now()) {
    this.n = Math.max(0, Math.floor(start));
  }

  /** Sends a typed line. False when there is nothing fit to send, or it comes too soon after the last one. */
  say(raw: string): boolean {
    const text = cleanSay(raw);
    if (!text || this.clock - this.saidAt < SAY_GAP_SEC) return false;
    this.saidAt = this.clock;
    this.net().sendCrewSay(text, ++this.n);
    this.addLine(this.me(), text);
    return true;
  }

  /** Pings a spot with a quick call, for everyone in town and for this player too */
  ping(call: CrewCall, at: Vec3): boolean {
    if (!isCall(call) || !isSpot(at) || this.clock - this.pingedAt < PING_GAP_SEC) return false;
    this.pingedAt = this.clock;
    const spot = { x: at.x, y: at.y, z: at.z };
    this.net().sendCrewPing(call, spot, ++this.n);
    this.addPing(this.me(), call, spot);
    return true;
  }

  hearSay(peerId: string, text: unknown, n: unknown): void {
    const clean = cleanSay(text);
    if (clean && this.fresh(peerId, n)) this.addLine(this.who(peerId), clean);
  }

  hearPing(peerId: string, call: unknown, at: unknown, n: unknown): void {
    if (isCall(call) && isSpot(at) && this.fresh(peerId, n)) this.addPing(this.who(peerId), call, { x: at.x, y: at.y, z: at.z });
  }

  tick(_ctx: unknown, dt: number): void {
    this.clock += dt;
    for (const line of this.lines) line.age += dt;
    for (const ping of this.pings) ping.age += dt;
    for (let i = this.pings.length - 1; i >= 0; i--) if (this.pings[i].age >= PING_SEC) this.pings.splice(i, 1);
    for (const [key, at] of this.seen) if (this.clock - at > SEEN_SEC) this.seen.delete(key);
  }

  reset(): void {
    this.lines.length = 0;
    this.pings.length = 0;
  }

  private fresh(peerId: string, n: unknown): boolean {
    if (!Number.isSafeInteger(n)) return false;
    const key = `${peerId}#${n as number}`;
    if (this.seen.has(key)) return false;
    this.seen.set(key, this.clock);
    return true;
  }

  private me(): CrewWho {
    const net = this.net();
    return { peerId: net.peerId, label: 'You', color: bayColor(this.myBay()), mine: true };
  }

  /** A friend by the name and colour the map gives them */
  private who(peerId: string): CrewWho {
    const net = this.net();
    const peer = net.peers.get(peerId);
    const marker = peer ? crewMarkers([peer], null)[0] : undefined;
    return { peerId, label: marker?.label ?? 'A friend', color: marker?.color ?? '#f3e9ff', mine: peerId === net.peerId };
  }

  private addLine(who: CrewWho, text: string): void {
    this.lines.push({ ...who, text, age: 0 });
    if (this.lines.length > KEEP_LINES) this.lines.shift();
    this.log(`${who.label}: ${text}`, 'info');
  }

  private addPing(who: CrewWho, call: CrewCall, at: Vec3): void {
    const old = this.pings.findIndex((p) => p.peerId === who.peerId);
    if (old >= 0) this.pings.splice(old, 1);
    this.pings.push({ ...who, call, at, age: 0 });
    if (!who.mine) this.log(`${who.label} pinged: ${CALL_TEXT[call]}`, call === 'danger' ? 'alert' : 'info');
  }
}
