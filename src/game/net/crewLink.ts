import { HELLO_ERRORS, PROTOCOL, type ClientMessage, type HelloMessage, type PeerStateWire, type ServerMessage, type StoreWire, type VaultWire } from '../../../server/types';
import type { StoreState } from '../sim/storeHeist';
import type { VaultState } from '../sim/vaultHeist';
import type { PeerStatePacket, RoomSyncMessage, RoomTransport } from './roomSync';

/**
 * The connection to the crew server (ADR-013, #25). It turns the server's messages into the ones RoomSyncAdapter already
 * understands, so the rest of the game doesn't know whether friends are tabs or on the other side of a server.
 */

const RETRY_MS = 3000;
/** The server says something every 4 s (BEAT_MS in server/crewHost.ts). After this long without a word the line is dead, whatever the browser thinks. */
const SILENT_MS = 12_000;
/** Longer than this between two looks and the game itself stood still: a tab in the background, or a computer asleep */
const STALLED_MS = 2000;
/** The list of locked bridges goes out again this often: a game that hasn't heard of the Heat yet ignores the first one */
const BRIDGES_MS = 1000;

type Welcome = Extract<ServerMessage, { type: 'welcome' }>;
export interface JoinRequest {
  url: string;
  code: string;
  key: string;
  name: string;
  /** The build this page is from, if it says */
  build?: string;
}

/** Refused at the door, with a sentence for the player */
export class JoinError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

const isRefusal = (code: string): boolean => (HELLO_ERRORS as readonly string[]).includes(code);

export class CrewLink implements RoomTransport {
  readonly peerId: string;
  readonly bayIndex: number;
  readonly crewCode: string;
  onMessage: ((msg: RoomSyncMessage) => void) | null = null;
  /** The same browser joined in another tab, or the server won't have us back. It never reconnects after this. */
  onEnd: ((message: string) => void) | null = null;
  /** The server has another build of the game than this page (#932). Stays true: only a reload helps. */
  outdated = false;
  private retryAt = 0;
  private heardAt = Date.now();
  private polledAt = Date.now();
  private ended = false;
  private lost = false;
  private bridges = '';
  private bridgesAt = 0;
  /** What arrived before the game was listening */
  private early: ServerMessage[] = [];

  /** Rejects with a JoinError when the server says no or can't be reached */
  static join(request: JoinRequest): Promise<CrewLink> {
    return new Promise((resolve, reject) => {
      const hangUp = CrewLink.knock(request, (answer) => {
        clearTimeout(timer);
        if (answer instanceof JoinError) reject(answer);
        else resolve(answer);
      });
      const timer = setTimeout(hangUp, 12_000);
    });
  }

  /** Knocks at the server; `answered` runs once. Returns how to stop waiting. */
  static knock(request: JoinRequest, answered: (answer: CrewLink | JoinError) => void): () => void {
    let open = true;
    const answer = (what: CrewLink | JoinError) => {
      if (open) answered(what);
      open = false;
    };
    const socket = new WebSocket(request.url);
    const unreachable = () => answer(new JoinError('unreachable', 'Can’t reach the crew server. Is it running?'));
    socket.onopen = () => socket.send(hello(request));
    socket.onclose = unreachable;
    socket.onmessage = (ev) => {
      const msg = read(ev.data);
      if (msg?.type === 'error') answer(new JoinError(msg.code, msg.message));
      else if (msg?.type === 'welcome' && open) answer(new CrewLink(request, socket, msg));
    };
    return () => {
      unreachable();
      socket.close();
    };
  }

  private constructor(private readonly request: JoinRequest, private socket: WebSocket | null, welcome: Welcome) {
    this.peerId = welcome.playerId;
    this.bayIndex = welcome.bayIndex;
    this.crewCode = welcome.crewCode;
    this.listen(socket!);
    this.early.push(welcome);
  }

  get connected(): boolean {
    return this.socket?.readyState === 1;
  }

  start(onMessage: (msg: RoomSyncMessage) => void): void {
    this.onMessage = onMessage;
    for (const msg of this.early.splice(0)) this.receive(msg);
  }

  private listen(socket: WebSocket): void {
    socket.onmessage = (ev) => {
      if (this.socket !== socket) return;
      this.heardAt = Date.now();
      const msg = read(ev.data);
      if (msg) this.receive(msg);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.retryAt = Date.now() + RETRY_MS;
      this.lose();
    };
  }

  private lose(): void {
    this.socket = null;
    if (this.lost || this.ended) return;
    this.lost = true;
    this.say('Lost the crew server. Trying again...');
  }

  /** A network that died says nothing, and the browser may take minutes to notice (#715) */
  private listenForSilence(now: number): void {
    if (now - this.polledAt > STALLED_MS) this.heardAt = now;
    this.polledAt = now;
    const { socket } = this;
    if (!socket || now - this.heardAt <= SILENT_MS) return;
    this.lose();
    socket.close();
  }

  /** Called every step: a lost connection is tried again while the game runs */
  poll(): void {
    if (this.ended) return;
    const now = Date.now();
    this.listenForSilence(now);
    if (this.socket || now < this.retryAt) return;
    this.retryAt = now + RETRY_MS;
    this.heardAt = now;
    try {
      const socket = new WebSocket(this.request.url);
      this.socket = socket;
      this.listen(socket);
      socket.onopen = () => socket.send(hello(this.request));
    } catch {
      this.socket = null;
    }
  }

  private say(text: string): void {
    this.onMessage?.({ type: 'chat_event', peerId: 'server', text });
  }

  private receive(msg: ServerMessage): void {
    if (!this.onMessage) {
      this.early.push(msg);
      return;
    }
    const tell = this.onMessage;
    switch (msg.type) {
      case 'welcome':
        if (msg.build && this.request.build && msg.build !== this.request.build) this.outdated = true;
        tell({ type: 'town_time', days: townDays(msg) });
        for (const peer of msg.onlinePeers) tell({ type: 'state', payload: asPacket(peer) });
        tell({ type: 'glass', peerId: 'server', forPeer: this.peerId, ids: msg.brokenGlassIds });
        tell({ type: 'props', peerId: 'server', forPeer: this.peerId, props: msg.knockedProps ?? [] });
        tell({ type: 'loot', items: msg.loot });
        if (msg.store) tell({ type: 'store', peerId: 'server', forPeer: this.peerId, state: msg.store as unknown as StoreState });
        for (const vault of msg.vaults ?? []) tell({ type: 'vault', peerId: 'server', forPeer: this.peerId, state: vault as unknown as VaultState });
        tell({ type: 'homes', owners: msg.hideoutReservations, names: msg.ownerNames ?? {} });
        if (this.lost) this.say('Back with the crew.');
        this.lost = false;
        break;
      case 'peer_state':
        tell({ type: 'state', payload: asPacket(msg.payload) });
        break;
      case 'peer_leave':
        tell({ type: 'leave', peerId: msg.peerId });
        break;
      case 'world_sync':
        tell({ type: 'town_time', days: townDays(msg) });
        tell({ type: 'host_world', hostId: 'server', blockedBridgeIds: msg.blockedBridgeIds });
        break;
      case 'door':
      case 'radio':
      case 'coop_drop':
      case 'coop_payout':
      case 'help_up':
      case 'lock_noise':
      case 'spotted':
      case 'litter_help':
      case 'break_out':
      case 'glass':
      case 'props':
      case 'props_up':
      case 'chat_event':
      case 'crew_say':
      case 'crew_ping':
      case 'bridge_smashed':
      case 'shot':
      case 'car_ram':
      case 'bot_bullet':
      case 'placed':
      case 'crowd':
      case 'crowd_hit':
      case 'crowd_act':
      case 'cop_hit':
      case 'officer_hit':
      case 'elevators':
      case 'elevator_call':
      case 'traffic':
      case 'traffic_bump':
      case 'till_claim':
      case 'tills':
      case 'store':
      case 'store_act':
      case 'vault':
      case 'vault_act':
      case 'loot_added':
      case 'loot_taken':
      case 'loot_refused':
      case 'cash_sent':
      case 'cash_refused':
      case 'cash_gift':
      case 'hideout_updated':
        tell(msg as unknown as RoomSyncMessage);
        break;
      case 'error':
        if (isRefusal(msg.code)) this.end(msg.message);
        else console.warn(`The crew server refused a message: ${msg.code}`);
        break;
    }
  }

  private end(message: string): void {
    this.ended = true;
    this.socket?.close();
    this.socket = null;
    this.onEnd?.(message);
  }

  send(msg: RoomSyncMessage): void {
    const out = this.translate(msg);
    if (out && this.connected) this.socket!.send(JSON.stringify(out));
  }

  private translate(msg: RoomSyncMessage): ClientMessage | null {
    switch (msg.type) {
      case 'state':
        return { type: 'state', payload: msg.payload };
      case 'host_world': {
        const list = msg.blockedBridgeIds.join();
        const now = Date.now();
        if (list === this.bridges && now - this.bridgesAt < BRIDGES_MS) return null;
        this.bridges = list;
        this.bridgesAt = now;
        return { type: 'set_blocked_bridges', blockedBridgeIds: msg.blockedBridgeIds };
      }
      case 'glass': // the server tells latecomers what is broken
        return msg.forPeer === undefined ? { type: 'glass', ids: msg.ids } : null;
      case 'props': // likewise what lies about
        return msg.forPeer === undefined ? { type: 'props', props: msg.props } : null;
      case 'props_up':
        return { type: 'props_up', ids: msg.ids };
      case 'door':
        return { type: 'door', doorId: msg.doorId, holdSec: msg.holdSec };
      case 'radio':
        return { type: 'radio', driverId: msg.driverId, setting: msg.setting };
      case 'coop_drop':
        return { type: 'coop_drop', driverId: msg.driverId };
      case 'coop_payout':
        return { type: 'coop_payout', toPeerId: msg.toPeerId, amount: msg.amount, currency: msg.currency, label: msg.label };
      case 'help_up':
        return { type: 'help_up', to: msg.to };
      case 'lock_noise':
        return { type: 'lock_noise', kind: msg.kind };
      case 'spotted':
        return { type: 'spotted', to: msg.to, level: msg.level };
      case 'litter_help':
        return { type: 'litter_help', to: msg.to, litter: msg.litter };
      case 'break_out':
        return { type: 'break_out', to: msg.to };
      case 'chat_event':
        return { type: 'chat_event', text: msg.text };
      case 'crew_say':
        return { type: 'crew_say', text: msg.text, n: msg.n };
      case 'crew_ping':
        return { type: 'crew_ping', call: msg.call, at: msg.at, n: msg.n };
      case 'bridge_smashed':
        return { type: 'bridge_smashed', bridgeId: msg.bridgeId };
      case 'shot':
        return { type: 'shot', shot: msg.shot };
      case 'car_ram':
        return { type: 'car_ram', ram: msg.ram };
      case 'bot_bullet':
        return { type: 'bot_bullet', bullet: msg.bullet };
      case 'placed':
        return { type: 'placed', items: msg.items };
      case 'crowd':
        return { type: 'crowd', crowd: msg.crowd };
      case 'crowd_hit':
        return { type: 'crowd_hit', hit: msg.hit };
      case 'crowd_act':
        return { type: 'crowd_act', act: msg.act };
      case 'cop_hit':
        return { type: 'cop_hit', hit: msg.hit };
      case 'officer_hit':
        return { type: 'officer_hit', hit: msg.hit };
      case 'elevators':
        return { type: 'elevators', lifts: msg.lifts };
      case 'elevator_call':
        return { type: 'elevator_call', call: msg.call };
      case 'traffic':
        return { type: 'traffic', traffic: msg.traffic };
      case 'traffic_bump':
        return { type: 'traffic_bump', bump: msg.bump };
      case 'till_claim':
        return { type: 'till_claim', shopId: msg.shopId, visit: msg.visit };
      case 'tills':
        return { type: 'tills', tills: msg.tills };
      case 'store':
        return { type: 'store', state: msg.state as unknown as StoreWire, forPeer: msg.forPeer };
      case 'store_act':
        return { type: 'store_act', act: msg.act };
      case 'vault':
        return { type: 'vault', state: msg.state as unknown as VaultWire, forPeer: msg.forPeer };
      case 'vault_act':
        return { type: 'vault_act', heist: msg.heist, act: msg.act };
      case 'loot_drop':
      case 'loot_take':
      case 'loot_got':
      case 'cash_give':
      case 'cash_got':
      case 'claim_hideout':
      case 'release_hideout':
        return msg;
      case 'pause':
        return msg;
      case 'leave':
        return { type: 'away' };
      default: // only the server says these
        return null;
    }
  }

  close(): void {
    this.ended = true;
    this.socket?.close();
    this.socket = null;
  }
}

const hello = ({ code, key, name }: JoinRequest): string => JSON.stringify({ type: 'hello', protocol: PROTOCOL, code, key, name } satisfies HelloMessage);

function read(data: unknown): ServerMessage | null {
  try {
    const msg = JSON.parse(String(data));
    return msg && typeof msg === 'object' ? msg : null;
  } catch {
    return null;
  }
}

/** The server counts from midnight, but its days begin at 06:00 like the game's */
const townDays = ({ dayNumber, townClockSec }: { dayNumber: number; townClockSec: number }): number => dayNumber + ((townClockSec / 3600 + 18) % 24) / 24;

/** RoomSyncAdapter checks what it can't use, such as a vehicle this game doesn't have */
const asPacket = (peer: PeerStateWire): PeerStatePacket => ({ bayIndex: 0, ts: 0, ...peer }) as PeerStatePacket;
