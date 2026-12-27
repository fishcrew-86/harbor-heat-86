import type { RadioSetting } from '../data/radioStations';
import type { MaskUpState, Vec3, VehicleArchetypeId } from '../data/types';
import type { StoreAct, StoreState } from '../sim/storeHeist';
import type { Tills } from '../sim/stickUp';

export interface PeerStatePacket {
  peerId: string;
  name: string;
  archetype: VehicleArchetypeId;
  bayIndex: number;
  activeHideoutId?: string | null;
  inVehicle: boolean;
  pos: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  heldItemLabel: string | null;
  heat: number;
  /** Optional on-foot pose hints (#342); older clients omit these and show a normal walk. */
  masked?: boolean;
  /** Putting the mask on or taking it off (#545) */
  maskUp?: MaskUpState;
  aiming?: boolean;
  carryingBulk?: boolean;
  /** What opens security doors for them (#513): a Cloned Keycard, or today's SynChem staff badge. Missing means neither. */
  keycard?: boolean;
  labBadge?: boolean;
  /** A spot they marked on the map for the crew (#398) */
  pin?: { x: number; z: number };
  /** The player whose vehicle they ride in, and their passenger seat (#238). `pos` is then that vehicle's. */
  riding?: { driverId: string; seat: number };
  /** How the vehicle they drive looks (#238). Older clients omit it and show a plain grey one. */
  car?: PeerCar;
  /** The radio in the vehicle they drive (#404). `sec` is their clock, so passengers hear the same moment of the song. */
  radio?: { setting: RadioSetting; sec: number };
  ts: number;
}

export interface PeerCar {
  color: number;
  accent: number;
  ram: boolean;
  /** Steering angle, as VehicleState.steerAngle */
  steer: number;
  /** Badly enough hurt to smoke */
  damaged: boolean;
}

export type RoomSyncMessage =
  | { type: 'state'; payload: PeerStatePacket }
  | { type: 'host_world'; hostId: string; blockedBridgeIds: string[] }
  | { type: 'glass'; peerId: string; ids: string[]; forPeer?: string }
  | { type: 'chat_event'; peerId: string; text: string }
  | { type: 'door'; peerId: string; doorId: string; holdSec?: number }
  /** The Gem Exchange (#558): a player asks the host to do something, and the host tells everyone how it stands */
  | { type: 'store_act'; peerId: string; act: StoreAct }
  | { type: 'store'; peerId: string; state: StoreState; forPeer?: string }
  | { type: 'till_claim'; peerId: string; shopId: string; visit: number }
  | { type: 'tills'; peerId: string; tills: Tills }
  | { type: 'radio'; peerId: string; driverId: string; setting: RadioSetting }
  | { type: 'leave'; peerId: string };

export interface RoomSyncCallbacks {
  onRemoteEvent: (text: string) => void;
  onHostWorldSync?: (blockedBridgeIds: string[]) => void;
  brokenPanes?: () => Iterable<string>;
  /** The robbery as this player knows it, for a newcomer */
  store?: () => StoreState | null;
  onStore?: (state: StoreState) => void;
  onStoreAct?: (from: string, act: StoreAct) => void;
  onGlass?: (ids: string[], historical: boolean) => void;
  /** Another player pressed a door's button (#273), or released it to stay open for `holdSec` (#513) */
  onDoorPressed?: (doorId: string, holdSec?: number) => void;
  /** Quick Stop tills (#564): this player's list, someone else's, and (host only) a player who has just emptied one */
  tills?: () => Tills;
  onTills?: (tills: unknown) => void;
  onTillClaim?: (shopId: string, visit: number, peerId: string) => void;
  /** A passenger tuned the radio in this player's vehicle (#404) */
  onRadioTuned?: (peerId: string, setting: RadioSetting) => void;
}

/**
 * Host-Authority Election + 4 Instanced Outskirts Garage Bays (Bay 1..4)
 * over BroadcastChannel + optional WebSocket relay (?ws=ws://...).
 */
export class RoomSyncAdapter {
  public readonly peerId: string;
  public readonly roomId: string;
  public readonly peers: Map<string, PeerStatePacket> = new Map();
  public wsConnected = false;

  private channel: BroadcastChannel | null = null;
  private socket: WebSocket | null = null;
  private sendAccumulator = 0;
  private callbacks: RoomSyncCallbacks;

  constructor(roomId: string, callbacks: RoomSyncCallbacks, wsUrl?: string) {
    this.roomId = roomId;
    this.callbacks = callbacks;
    this.peerId = `runner_${Math.random().toString(36).slice(2, 7)}`;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`harbor-heat-${roomId}`);
      this.channel.onmessage = (ev: MessageEvent<RoomSyncMessage>) => this.handleIncoming(ev.data);
    }

    if (wsUrl && typeof WebSocket !== 'undefined') {
      try {
        this.socket = new WebSocket(wsUrl);
        this.socket.onopen = () => {
          this.wsConnected = true;
        };
        this.socket.onclose = () => {
          this.wsConnected = false;
        };
        this.socket.onmessage = (ev) => {
          try {
            this.handleIncoming(JSON.parse(String(ev.data)) as RoomSyncMessage);
          } catch {
            // ignore
          }
        };
      } catch {
        this.wsConnected = false;
      }
    }
  }

  /** Deterministic host election: lowest lexicographical peerId among active peers */
  public get isHost(): boolean {
    const ids = [this.peerId, ...this.peers.keys()].sort();
    return ids[0] === this.peerId;
  }

  /** Assigns a unique Outskirts Garage Bay (1..4) based on sorted active peer rank */
  public get assignedBayIndex(): number {
    const ids = [this.peerId, ...this.peers.keys()].sort();
    return (ids.indexOf(this.peerId) % 4) + 1;
  }

  private handleIncoming(msg: RoomSyncMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'state') {
      if (msg.payload.peerId === this.peerId) return;
      // Send the existing room's history before election. A new arrival may become host.
      if (!this.peers.has(msg.payload.peerId) && this.isHost) {
        const ids = Array.from(this.callbacks.brokenPanes?.() ?? []);
        if (ids.length) this.transmit({ type: 'glass', peerId: this.peerId, forPeer: msg.payload.peerId, ids });
        const state = this.callbacks.store?.();
        if (state) this.transmit({ type: 'store', peerId: this.peerId, forPeer: msg.payload.peerId, state });
        const tills = this.callbacks.tills?.() ?? {};
        if (Object.keys(tills).length) this.sendTills(tills);
      }
      this.peers.set(msg.payload.peerId, { ...msg.payload, ts: Date.now() });
    } else if (msg.type === 'host_world') {
      if (msg.hostId === this.peerId || this.isHost) return;
      this.callbacks.onHostWorldSync?.(msg.blockedBridgeIds);
    } else if (msg.type === 'glass') {
      if (msg.peerId === this.peerId || !Array.isArray(msg.ids)) return;
      if (msg.forPeer !== undefined) {
        if (msg.forPeer !== this.peerId) return;
      } else if (msg.peerId !== [this.peerId, ...this.peers.keys()].sort()[0]) return;
      this.callbacks.onGlass?.(msg.ids, msg.forPeer !== undefined);
    } else if (msg.type === 'store') {
      if (msg.peerId === this.peerId || !msg.state) return;
      if (msg.forPeer !== undefined ? msg.forPeer !== this.peerId : this.isHost) return;
      // a copy: on a shared channel in tests both games would otherwise change one object
      this.callbacks.onStore?.(structuredClone(msg.state));
    } else if (msg.type === 'store_act') {
      if (msg.peerId !== this.peerId && msg.act) this.callbacks.onStoreAct?.(msg.peerId, msg.act);
    } else if (msg.type === 'chat_event') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onRemoteEvent(msg.text);
    } else if (msg.type === 'door') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onDoorPressed?.(msg.doorId, msg.holdSec);
    } else if (msg.type === 'till_claim') {
      if (msg.peerId === this.peerId || !this.isHost || !Number.isInteger(msg.visit)) return;
      this.callbacks.onTillClaim?.(msg.shopId, msg.visit, msg.peerId);
    } else if (msg.type === 'tills') {
      if (msg.peerId !== this.peerId) this.callbacks.onTills?.(msg.tills);
    } else if (msg.type === 'radio') {
      if (msg.peerId !== this.peerId && msg.driverId === this.peerId) this.callbacks.onRadioTuned?.(msg.peerId, msg.setting);
    } else if (msg.type === 'leave') {
      this.peers.delete(msg.peerId);
    }
  }

  private transmit(msg: RoomSyncMessage): void {
    this.channel?.postMessage(msg);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  public broadcastState(packet: Omit<PeerStatePacket, 'peerId' | 'ts'>, blockedBridgeIds: string[], dt: number): void {
    this.sendAccumulator += dt;
    const now = Date.now();
    for (const [id, p] of this.peers) {
      if (now - p.ts > 4000) this.peers.delete(id);
    }
    if (this.sendAccumulator < 0.065) return;
    this.sendAccumulator = 0;

    this.transmit({
      type: 'state',
      payload: { ...packet, peerId: this.peerId, ts: now },
    });
    if (this.isHost) {
      this.transmit({ type: 'host_world', hostId: this.peerId, blockedBridgeIds });
    }
  }

  sendGlassBreak(id: string): void {
    if (this.isHost) this.transmit({ type: 'glass', peerId: this.peerId, ids: [id] });
  }

  sendStore(state: StoreState, forPeer?: string): void {
    this.transmit({ type: 'store', peerId: this.peerId, state, forPeer });
  }

  sendStoreAct(act: StoreAct): void {
    this.transmit({ type: 'store_act', peerId: this.peerId, act });
  }

  /** Doors that open by themselves need no message: every player works them out from where everyone is */
  public sendDoorPressed(doorId: string, holdSec?: number): void {
    this.transmit({ type: 'door', peerId: this.peerId, doorId, holdSec });
  }

  /** Asks the host for a till; the host answers everyone with `sendTills` */
  public sendTillClaim(shopId: string, visit: number): void {
    this.transmit({ type: 'till_claim', peerId: this.peerId, shopId, visit });
  }

  public sendTills(tills: Tills): void {
    this.transmit({ type: 'tills', peerId: this.peerId, tills });
  }

  public sendRadio(driverId: string, setting: RadioSetting): void {
    this.transmit({ type: 'radio', peerId: this.peerId, driverId, setting });
  }

  public dispose(): void {
    this.transmit({ type: 'leave', peerId: this.peerId });
    this.channel?.close();
    this.socket?.close();
  }
}
