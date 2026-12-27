import type { HomeMessage } from '../net/roomSync';

/** The server's answer is waited for this long, and it is told of the same thing no more often than this (s) */
const ANSWER_SEC = 3;

interface Room {
  readonly peerId: string;
  readonly peers: ReadonlyMap<string, { name: string }>;
  /** Null when there is no crew server: homes are then only known to be taken while their owner is online */
  readonly lootLine: 'open' | 'lost' | null;
  sendHome(msg: HomeMessage): void;
}

/**
 * Which homes the crew has bought (#227, ADR-022). The crew server keeps the list, so a home stays taken while its owner
 * is away, and it decides who is first: [E] at a For Sale Keypad asks it, and only its yes costs money.
 *
 * Where a player lives is in their own save, which always wins: whatever the server has for them is put right to match.
 */
export class CrewHomes {
  private readonly owners = new Map<string, string>();
  private readonly names = new Map<string, string>();
  private known = false;
  private asked: { id: string; sec: number } | null = null;
  private quiet = 0;

  constructor(private readonly room: Room, private readonly buy: (homeId: string) => void, private readonly say: (text: string) => void) {}

  /** Whose this home is, or null when it is free or your own */
  ownerOf(homeId: string): string | null {
    const id = this.owners.get(homeId);
    return id === undefined || id === this.room.peerId ? null : this.nameOf(id);
  }

  private nameOf(playerId: string): string {
    return this.room.peers.get(playerId)?.name ?? this.names.get(playerId) ?? 'a friend';
  }

  /** Nobody can say whether a home is free while the line to the server is down */
  get unsure(): boolean {
    return this.room.lootLine === 'lost';
  }

  /** Asks for a home, and buys it once the server has kept it for you. False when there is no server to ask. */
  ask(homeId: string): boolean {
    if (this.room.lootLine !== 'open') return false;
    if (this.asked) return true;
    this.asked = { id: homeId, sec: ANSWER_SEC };
    this.room.sendHome({ type: 'claim_hideout', hideoutId: homeId });
    return true;
  }

  hear(msg: HomeMessage): void {
    if (msg.type === 'homes') {
      this.owners.clear();
      for (const [id, owner] of Object.entries(msg.owners)) this.owners.set(id, owner);
      for (const [id, name] of Object.entries(msg.names)) this.names.set(id, name);
      this.known = true;
      return;
    }
    if (msg.type !== 'hideout_updated') return;
    const { hideoutId, ownerId } = msg;
    if (ownerId === null) return void this.owners.delete(hideoutId);
    this.owners.set(hideoutId, ownerId);
    if (msg.ownerName) this.names.set(ownerId, msg.ownerName);
    if (this.asked?.id !== hideoutId) return;
    this.asked = null;
    if (ownerId === this.room.peerId) this.buy(hideoutId);
    else this.say(`${this.nameOf(ownerId)} just bought this home. You keep your money.`);
  }

  /** `home` is where this player lives, or null in their starter bay: the server keeps those anyway */
  step(home: string | null, dt: number): void {
    if (this.asked && (this.asked.sec -= dt) <= 0) {
      this.asked = null;
      this.say('The crew server didn’t answer. Nothing was bought.');
    }
    this.quiet -= dt;
    if (!this.known || this.quiet > 0 || this.room.lootLine !== 'open') return;
    const { peerId } = this.room;
    const left = [...this.owners].filter(([id, owner]) => owner === peerId && id !== home && id !== this.asked?.id);
    for (const [id] of left) this.room.sendHome({ type: 'release_hideout', hideoutId: id });
    // from before homes were kept here. If a friend has it by now you both live there: nobody loses what they paid for.
    const untold = home !== null && !this.owners.has(home);
    if (untold) this.room.sendHome({ type: 'claim_hideout', hideoutId: home });
    if (left.length || untold) this.quiet = ANSWER_SEC;
  }
}
