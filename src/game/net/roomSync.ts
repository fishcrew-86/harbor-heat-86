import type { BotBulletWire, CarRamWire, ClientMessage, CopHitWire, CrewCallWire, CrowdActWire, CrowdHitWire, CrowdWire, CruiserWire, ElevatorCallWire, ElevatorsWire, LootWire, ParkedWire, PlacedWire, ServerMessage, ShotWire, TownCarWire, TowWire, TrafficBumpWire, TrafficWire } from '../../../server/types';
import type { CrackNews } from '../sim/lockedCratesModule';
import type { HeistNews } from '../sim/sharedHeists';
import type { TownTimeNews } from '../sim/townTime';
import type { ItemKind, MaskUpState, Vec3, VehicleArchetypeId } from '../data/types';
import type { HelicopterWire, LockNoise, OfficerHitWire, OfficerWire, PropWire, RoadblockWire, RouletteWire } from '../../../server/types';
import { PROPS_A_MESSAGE } from '../../../server/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { RadioSetting } from '../data/radioStations';
import type { StoreAct, StoreState } from '../sim/storeHeist';
import type { VaultId } from '../data/vaultHeist';
import type { VaultAct, VaultState } from '../sim/vaultHeist';
import type { Tills } from '../sim/stickUp';
import type { ScannerNews } from '../sim/policeScanner';
import { PeerClock, type Echoes } from './peerClock';

/** How long after losing the relay to try it again (ms) */
const RETRY_MS = 3000;

/** The vehicle a friend got out of (sim/friendCars.ts) */
export type ParkedCar = Omit<ParkedWire, 'radio'> & { archetype: VehicleArchetypeId; radio?: { setting: RadioSetting; sec: number } };

export interface PeerStatePacket extends HeistNews {
  /** What was done to security cameras, and the town time until which it holds (sim/securityCameras.ts) */
  cctv?: Record<string, number>;
  /** Dumpsters they have been through this town week (#24) */
  searched?: { week: number; ids: string[] };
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
  /** The roulette table they are at (sim/roulette.ts) */
  roulette?: RouletteWire;
  /** Holding [E] on something, so what they carry is put away (#869) */
  holdingUse?: boolean;
  /** Picking a lock (#885) */
  pickingLock?: boolean;
  /** Both hands in an alarm box (#888) */
  atWires?: boolean;
  aiming?: boolean;
  carryingBulk?: boolean;
  /** What to draw in their hands (#581). Missing for empty hands, a gun under a coat and older games. */
  heldKind?: ItemKind;
  heldSuppressed?: boolean;
  /** What opens security doors for them (#513): a Cloned Keycard, or today's SynChem staff badge. Missing means neither. */
  keycard?: boolean;
  labBadge?: boolean;
  /** On community service (#804): in the orange vest, and whether their bag is full */
  serviceVest?: boolean;
  serviceFull?: boolean;
  /** Locked in a police cell, and asking to be broken out (sim/breakOut.ts) */
  jailed?: boolean;
  wantsOut?: boolean;
  /** The police cars after them (sim/sharedPolice.ts) */
  police?: CruiserWire[];
  /** Their officers on foot (sim/friendOfficers.ts) */
  officers?: OfficerWire[];
  /** What the police put down for them, and the helicopter after them (sim/sharedLadder.ts) */
  roadblocks?: RoadblockWire[];
  heli?: HelicopterWire;
  /** A spot they marked on the map for the crew (#398) */
  pin?: { x: number; z: number };
  parked?: ParkedCar;
  /** What their tow truck's winch is doing (sim/friendTows.ts) */
  tow?: TowWire;
  /** The crate the Cracker is opening for them, so the reel over his bench plays for everyone (#15) */
  crack?: CrackNews;
  /** The cars parked around town that are hurt in their game (sim/townCars.ts) */
  townCars?: TownCarWire[];
  /** The player whose vehicle they ride in, and their passenger seat (#238). `pos` is then that vehicle's. */
  riding?: { driverId: string; seat: number };
  /** How the vehicle they drive looks (#238). Older clients omit it and show a plain grey one. */
  car?: PeerCar;
  /** The radio in the vehicle they drive (#404). `sec` is their clock, so passengers hear the same moment of the song. */
  radio?: { setting: RadioSetting; sec: number };
  /** Thrown off their feet (#719): every joint from `pos`, in cm (sim/playerKnockdown.ts) */
  fallen?: number[];
  /** Lying there at 0 health (#47): seconds left to help them up, and 0..1 while an officer cuffs them. Read it with friendCritical. */
  critical?: { left: number; cuffs?: number };
  /** What time it is in their game (sim/townTime.ts). Missing through a crew server, which has its own clock. */
  town?: TownTimeNews;
  /** Their clock when they sent it, and the last clock they heard from each friend with how long ago (net/peerClock.ts) */
  sent?: number;
  echo?: Echoes;
  /** Not sent: how old its news already was when it arrived (s), once the delay is known */
  lag?: number;
  ts: number;
}

/** Loot in town, to and from the crew server (sim/sharedLoot.ts) */
export type LootMessage =
  | { type: 'loot'; items: LootWire[] }
  | Extract<ServerMessage, { type: 'loot_added' | 'loot_taken' | 'loot_refused' }>
  | Extract<ClientMessage, { type: 'loot_drop' | 'loot_take' | 'loot_got' }>;

/** Cash friends give each other, to and from the crew server (sim/cashGifts.ts, #778) */
export type CashMessage =
  | Extract<ServerMessage, { type: 'cash_sent' | 'cash_refused' | 'cash_gift' }>
  | Extract<ClientMessage, { type: 'cash_give' | 'cash_got' }>;

/** Who owns which home, to and from the crew server (sim/crewHomes.ts) */
export type HomeMessage =
  | { type: 'homes'; owners: Record<string, string>; names: Record<string, string> }
  | Extract<ServerMessage, { type: 'hideout_updated' }>
  | Extract<ClientMessage, { type: 'claim_hideout' | 'release_hideout' }>;

export interface PeerCar {
  color: number;
  accent: number;
  /** Its paint's finish (#949); older games leave it out */
  finish?: number;
  ram: boolean;
  /** burst tyres, one bit per wheel (#47) */
  flats?: number;
  /** Steering angle, as VehicleState.steerAngle */
  steer: number;
  /** Badly enough hurt to smoke */
  damaged: boolean;
  /** What is left of it, 0 for a wreck (#750). Missing for a car without a scratch, and from older games. */
  health?: number;
  /** True while a plane holds at least one unconsumed smuggling crate (#733) */
  hasCrate?: boolean;
  /** The police scanner on its dashboard and the last call on it, for who rides along (#954) */
  scanner?: ScannerNews;
  /** How it sounds besides its speed (#782): sim/carNoise.ts. Older games leave these out. */
  revs?: number;
  throttle?: number;
  skid?: number;
  scrape?: number;
  horn?: boolean;
  bump?: { n: number; power: number };
}

export type RoomSyncMessage =
  | LootMessage
  | CashMessage
  | HomeMessage
  /** `town` travels beside what is said about the player: the crew server has its own clock and never gets it */
  | { type: 'state'; payload: Omit<PeerStatePacket, 'town'>; town?: TownTimeNews }
  | { type: 'town_time'; days: number }
  | { type: 'pause'; on: boolean }
  | { type: 'host_world'; hostId: string; blockedBridgeIds: string[] }
  | { type: 'shot'; peerId: string; shot: ShotWire }
  | { type: 'car_ram'; peerId: string; ram: CarRamWire }
  | { type: 'bot_bullet'; peerId: string; bullet: BotBulletWire }
  /** The town's pedestrians (#663), from whichever game runs them, and what the others did to them */
  | { type: 'crowd'; peerId: string; crowd: CrowdWire }
  | { type: 'crowd_hit'; peerId: string; hit: CrowdHitWire }
  | { type: 'crowd_act'; peerId: string; act: CrowdActWire }
  /** A friend rammed or shot one of the cruisers after `hit.owner` (#763) */
  | { type: 'cop_hit'; peerId: string; hit: CopHitWire }
  /** A friend shot one of the officers on foot after `hit.owner` (#768) */
  | { type: 'officer_hit'; peerId: string; hit: OfficerHitWire }
  /** The OTIS elevators (#779), from whichever game owns them, and a floor a rider picked */
  | { type: 'elevators'; peerId: string; lifts: ElevatorsWire }
  | { type: 'elevator_call'; peerId: string; call: ElevatorCallWire }
  /** The town's traffic (#764), from whichever game runs it, and a friend's car running into it */
  | { type: 'traffic'; peerId: string; traffic: TrafficWire }
  | { type: 'traffic_bump'; peerId: string; bump: TrafficBumpWire }
  | { type: 'glass'; peerId: string; ids: string[]; forPeer?: string }
  | { type: 'props'; peerId: string; props: PropWire[]; forPeer?: string }
  | { type: 'props_up'; peerId: string; ids: string[] }
  | { type: 'chat_event'; peerId: string; text: string }
  /** Crew chat (#760): a typed line, and a quick call at a spot */
  | { type: 'crew_say'; peerId: string; text: string; n: number }
  | { type: 'crew_ping'; peerId: string; call: CrewCallWire; at: Vec3; n: number }
  | { type: 'bridge_smashed'; peerId: string; bridgeId: string }
  | { type: 'door'; peerId: string; doorId: string; holdSec?: number }
  /** The Gem Exchange (#558): a player asks the host to do something, and the host tells everyone how it stands */
  | { type: 'store_act'; peerId: string; act: StoreAct }
  | { type: 'store'; peerId: string; state: StoreState; forPeer?: string }
  | { type: 'vault_act'; peerId: string; heist: VaultId; act: VaultAct }
  | { type: 'vault'; peerId: string; state: VaultState; forPeer?: string }
  | { type: 'till_claim'; peerId: string; shopId: string; visit: number }
  | { type: 'tills'; peerId: string; tills: Tills }
  | { type: 'radio'; peerId: string; driverId: string; setting: RadioSetting }
  | { type: 'placed'; peerId: string; items: PlacedWire[] }
  | { type: 'coop_drop'; peerId: string; driverId: string }
  | { type: 'coop_payout'; peerId: string; toPeerId: string; amount: number; currency: 'clean' | 'dirty'; label: string }
  /** Helped the friend `to` up off the ground (#753) */
  | { type: 'help_up'; peerId: string; to: string }
  | { type: 'lock_noise'; peerId: string; kind: LockNoise }
  | { type: 'spotted'; peerId: string; to: string; level: number }
  /** Picked up a piece of litter for the friend `to`, who is on community service (#804) */
  | { type: 'litter_help'; peerId: string; to: string; litter: string }
  | { type: 'break_out'; peerId: string; to: string }
  | { type: 'leave'; peerId: string };

/** Carries messages to friends some other way than tabs or a relay: the crew server (net/crewLink.ts) */
export interface RoomTransport {
  /** The server decides who you are */
  readonly peerId: string;
  readonly crewCode: string;
  readonly connected: boolean;
  start(onMessage: (msg: RoomSyncMessage) => void): void;
  send(msg: RoomSyncMessage): void;
  /** Called every step */
  poll(): void;
  close(): void;
}

export interface RoomSyncCallbacks {
  onLoot?: (msg: LootMessage) => void;
  onCash?: (msg: CashMessage) => void;
  onHome?: (msg: HomeMessage) => void;
  onRemoteEvent: (text: string) => void;
  /** A friend's chat line or quick call (sim/crewChat.ts) */
  onCrewSay?: (peerId: string, text: unknown, n: unknown) => void;
  onCrewPing?: (peerId: string, call: unknown, at: unknown, n: unknown) => void;
  /** The crew server's clock */
  onTownTime?: (days: number) => void;
  onHostWorldSync?: (blockedBridgeIds: string[]) => void;
  /** Another player rammed through a bridge's roadblock */
  onBridgeSmashed?: (bridgeId: string) => void;
  brokenPanes?: () => Iterable<string>;
  onShot?: (peerId: string, shot: ShotWire) => void;
  /** A friend rammed your car (#750) */
  onCarRam?: (peerId: string, ram: CarRamWire) => void;
  onBotBullet?: (peerId: string, bullet: BotBulletWire) => void;
  onCrowd?: (peerId: string, crowd: CrowdWire) => void;
  onCrowdHit?: (peerId: string, hit: CrowdHitWire) => void;
  onCrowdAct?: (peerId: string, act: CrowdActWire) => void;
  onCopHit?: (peerId: string, hit: CopHitWire) => void;
  onOfficerHit?: (peerId: string, hit: OfficerHitWire) => void;
  onElevators?: (peerId: string, lifts: ElevatorsWire) => void;
  onElevatorCall?: (peerId: string, call: ElevatorCallWire) => void;
  onTraffic?: (peerId: string, traffic: TrafficWire) => void;
  onTrafficBump?: (peerId: string, bump: TrafficBumpWire) => void;
  /** The robbery as this player knows it, for a newcomer */
  store?: () => StoreState | null;
  onStore?: (state: StoreState) => void;
  onStoreAct?: (from: string, act: StoreAct) => void;
  /** The casino's and the precinct's robberies, the same way */
  vaults?: () => VaultState[];
  onVault?: (state: VaultState) => void;
  onVaultAct?: (from: string, heist: VaultId, act: VaultAct) => void;
  onGlass?: (ids: string[], historical: boolean) => void;
  /** Another player pressed a door's button (#273), or released it to stay open for `holdSec` (#513) */
  onDoorPressed?: (doorId: string, holdSec?: number) => void;
  /** Street props down right now, for a player joining (#141), or only those this player moved last */
  knockedProps?: (onlyMine?: boolean) => PropWire[];
  /**
   * Another player knocked, kicked or settled street props (#141). `first`: this player's id comes before theirs, which
   * decides whose word stands. `historical`: what already lay about when the two met.
   */
  onProps?: (props: PropWire[], first: boolean, historical: boolean) => void;
  /** The host stood street props back up (#141) */
  onPropsUp?: (ids: string[]) => void;
  /** Quick Stop tills (#564): this player's list, someone else's, and (host only) a player who has just emptied one */
  tills?: () => Tills;
  onTills?: (tills: unknown) => void;
  onTillClaim?: (shopId: string, visit: number, peerId: string) => void;
  /** A passenger tuned the radio in this player's vehicle (#404) */
  onRadioTuned?: (peerId: string, setting: RadioSetting) => void;
  /** What a friend placed in their Hideouts (#721) */
  onPlaced?: (peerId: string, items: unknown) => void;
  /** A passenger in this pilot's plane pressed [G] to drop a crate (#733) */
  onCoopDrop?: (peerId: string) => void;
  /** A driver shared a delivery assist payout with this riding passenger (#733) */
  onCoopPayout?: (peerId: string, amount: number, currency: 'clean' | 'dirty', label: string) => void;
  /** A friend held [E] over this player lying on the ground (#753) */
  onHelpUp?: (peerId: string) => void;
  /** A friend's pick slipped (#885) */
  onLockNoise?: (peerId: string, kind: LockNoise) => void;
  /** The host's witnesses saw this player picking a lock */
  onSpotted?: (level: number) => void;
  onLitterHelp?: (peerId: string, litter: string) => void;
  onBreakOut?: (peerId: string) => void;
}

/** False for a packet this game can't show, such as a vehicle only a newer version has: using it would stop the game */
function usable(p: PeerStatePacket | undefined): p is PeerStatePacket {
  return Boolean(p?.peerId && p.pos && Object.hasOwn(VEHICLE_ARCHETYPES, p.archetype)
    && [p.pos.x, p.pos.y, p.pos.z, p.yaw, p.speed].every(Number.isFinite));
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
  private retryAt = 0;
  private sendAccumulator = 0;
  private callbacks: RoomSyncCallbacks;
  private readonly clock = new PeerClock();

  constructor(roomId: string, callbacks: RoomSyncCallbacks, private readonly wsUrl?: string, private readonly crew?: RoomTransport) {
    this.roomId = roomId;
    this.callbacks = callbacks;
    this.peerId = crew?.peerId ?? `runner_${Math.random().toString(36).slice(2, 7)}`;
    if (crew) return; // see `open`

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`harbor-heat-${roomId}`);
      this.channel.onmessage = (ev: MessageEvent<RoomSyncMessage>) => this.handleIncoming(ev.data);
    }

    this.connect();
  }

  /** Once the town stands: the crew server may already have sent news about it, and that comes only once */
  public open(): void {
    this.crew?.start((msg) => {
      try {
        this.handleIncoming(msg);
      } catch (error) {
        console.error('Could not use a message from the crew', error);
      }
    });
  }

  /** Opens the relay connection when there is none, and tries a lost one again every few seconds. Call it while the game is paused too. */
  public connect(): void {
    if (this.crew) {
      this.crew.poll();
      this.wsConnected = this.crew.connected;
      return;
    }
    if (!this.wsUrl || this.socket || typeof WebSocket === 'undefined' || Date.now() < this.retryAt) return;
    this.retryAt = Date.now() + RETRY_MS;
    try {
      const socket = new WebSocket(this.wsUrl);
      this.socket = socket;
      socket.onopen = () => {
        this.wsConnected = true;
      };
      socket.onclose = () => {
        this.wsConnected = false;
        this.socket = null;
        this.retryAt = Date.now() + RETRY_MS;
      };
      socket.onmessage = (ev) => {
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

  /** Deterministic host election: lowest lexicographical peerId among active peers */
  public get isHost(): boolean {
    return this.hostId === this.peerId;
  }

  private get hostId(): string {
    return [this.peerId, ...this.peers.keys()].sort()[0];
  }

  /** Assigns a unique Outskirts Garage Bay (1..4) based on sorted active peer rank */
  public get assignedBayIndex(): number {
    const ids = [this.peerId, ...this.peers.keys()].sort();
    return (ids.indexOf(this.peerId) % 4) + 1;
  }

  private handleIncoming(msg: RoomSyncMessage): void {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'state') {
      if (!usable(msg.payload) || msg.payload.peerId === this.peerId) return;
      // Send the existing room's history before election. A new arrival may become host.
      if (!this.peers.has(msg.payload.peerId) && this.isHost) {
        const ids = Array.from(this.callbacks.brokenPanes?.() ?? []);
        if (ids.length) this.transmit({ type: 'glass', peerId: this.peerId, forPeer: msg.payload.peerId, ids });
        const props = this.callbacks.knockedProps?.() ?? [];
        if (props.length) this.transmit({ type: 'props', peerId: this.peerId, forPeer: msg.payload.peerId, props });
        const state = this.callbacks.store?.();
        if (state) this.transmit({ type: 'store', peerId: this.peerId, forPeer: msg.payload.peerId, state });
        for (const vault of this.callbacks.vaults?.() ?? []) this.transmit({ type: 'vault', peerId: this.peerId, forPeer: msg.payload.peerId, state: vault });
        const tills = this.callbacks.tills?.() ?? {};
        if (Object.keys(tills).length) this.sendTills(tills);
      }
      const { peerId, sent, echo } = msg.payload;
      const lag = this.clock.hear(peerId, this.peerId, sent, echo, Date.now());
      this.peers.set(peerId, { ...msg.payload, town: msg.town, ts: Date.now(), lag });
    } else if (msg.type === 'town_time') {
      this.callbacks.onTownTime?.(msg.days);
    } else if (msg.type === 'host_world') {
      if (msg.hostId === this.peerId || this.isHost) return;
      this.callbacks.onHostWorldSync?.(msg.blockedBridgeIds);
    } else if (msg.type === 'glass') {
      if (msg.peerId === this.peerId || !Array.isArray(msg.ids)) return;
      const history = msg.forPeer !== undefined;
      if (history && msg.forPeer !== this.peerId) return;
      this.callbacks.onGlass?.(msg.ids, history);
      if (history && this.crew) {
        // what broke here while the line was down
        const known = new Set(msg.ids);
        this.sendGlassBreak(Array.from(this.callbacks.brokenPanes?.() ?? []).filter((id) => !known.has(id)));
      }
    } else if (msg.type === 'store') {
      if (msg.peerId === this.peerId || !msg.state) return;
      if (msg.forPeer !== undefined ? msg.forPeer !== this.peerId : this.isHost) return;
      // a copy: on a shared channel in tests both games would otherwise change one object
      this.callbacks.onStore?.(structuredClone(msg.state));
    } else if (msg.type === 'store_act') {
      if (msg.peerId !== this.peerId && msg.act) this.callbacks.onStoreAct?.(msg.peerId, msg.act);
    } else if (msg.type === 'vault') {
      if (msg.peerId === this.peerId || !msg.state) return;
      if (msg.forPeer !== undefined ? msg.forPeer !== this.peerId : this.isHost) return;
      this.callbacks.onVault?.(structuredClone(msg.state));
    } else if (msg.type === 'vault_act') {
      if (msg.peerId !== this.peerId && msg.act) this.callbacks.onVaultAct?.(msg.peerId, msg.heist, msg.act);
    } else if (msg.type === 'props') {
      if (msg.peerId === this.peerId || !Array.isArray(msg.props)) return;
      const history = msg.forPeer !== undefined;
      if (history && msg.forPeer !== this.peerId) return;
      this.callbacks.onProps?.(msg.props, msg.peerId !== 'server' && this.peerId < msg.peerId, history);
      if (history && this.crew) {
        // what was knocked here while the line was down, unless it is about to stand up anyway
        const known = new Set(msg.props.map((p) => p?.id));
        this.sendProps((this.callbacks.knockedProps?.(true) ?? []).filter((p) => !known.has(p.id) && p.remainingSec > 1));
      }
    } else if (msg.type === 'props_up') {
      // only the host stands props back up
      if (msg.peerId === this.peerId || !Array.isArray(msg.ids) || msg.peerId !== [this.peerId, ...this.peers.keys()].sort()[0]) return;
      this.callbacks.onPropsUp?.(msg.ids);
    } else if (msg.type === 'chat_event') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onRemoteEvent(msg.text);
    } else if (msg.type === 'crew_say') {
      if (msg.peerId !== this.peerId) this.callbacks.onCrewSay?.(msg.peerId, msg.text, msg.n);
    } else if (msg.type === 'crew_ping') {
      if (msg.peerId !== this.peerId) this.callbacks.onCrewPing?.(msg.peerId, msg.call, msg.at, msg.n);
    } else if (msg.type === 'bridge_smashed') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onBridgeSmashed?.(msg.bridgeId);
    } else if (msg.type === 'shot') {
      if (msg.peerId !== this.peerId && this.peers.has(msg.peerId)) this.callbacks.onShot?.(msg.peerId, msg.shot);
    } else if (msg.type === 'car_ram') {
      if (msg.peerId !== this.peerId && msg.ram?.peer === this.peerId && this.peers.has(msg.peerId)) this.callbacks.onCarRam?.(msg.peerId, msg.ram);
    } else if (msg.type === 'bot_bullet') {
      if (msg.peerId !== this.peerId && msg.bullet && this.peers.has(msg.peerId)) this.callbacks.onBotBullet?.(msg.peerId, msg.bullet);
    } else if (msg.type === 'crowd' || msg.type === 'crowd_hit' || msg.type === 'crowd_act') {
      // from a friend this game knows of: their state comes first
      if (msg.peerId === this.peerId || !this.peers.has(msg.peerId)) return;
      if (msg.type === 'crowd' && msg.crowd) this.callbacks.onCrowd?.(msg.peerId, msg.crowd);
      else if (msg.type === 'crowd_hit' && msg.hit) this.callbacks.onCrowdHit?.(msg.peerId, msg.hit);
      else if (msg.type === 'crowd_act' && msg.act) this.callbacks.onCrowdAct?.(msg.peerId, msg.act);
    } else if (msg.type === 'cop_hit') {
      // only the game whose police they are applies it
      if (msg.peerId !== this.peerId && this.peers.has(msg.peerId) && msg.hit?.owner === this.peerId) this.callbacks.onCopHit?.(msg.peerId, msg.hit);
    } else if (msg.type === 'officer_hit') {
      if (msg.peerId !== this.peerId && this.peers.has(msg.peerId) && msg.hit?.owner === this.peerId) this.callbacks.onOfficerHit?.(msg.peerId, msg.hit);
    } else if (msg.type === 'elevators' || msg.type === 'elevator_call') {
      // from a friend this game knows of: their position comes first
      if (msg.peerId === this.peerId || !this.peers.has(msg.peerId)) return;
      if (msg.type === 'elevators' && msg.lifts) this.callbacks.onElevators?.(msg.peerId, msg.lifts);
      else if (msg.type === 'elevator_call' && msg.call) this.callbacks.onElevatorCall?.(msg.peerId, msg.call);
    } else if (msg.type === 'traffic' || msg.type === 'traffic_bump') {
      // from a friend this game knows of: their state comes first
      if (msg.peerId === this.peerId || !this.peers.has(msg.peerId)) return;
      if (msg.type === 'traffic' && msg.traffic) this.callbacks.onTraffic?.(msg.peerId, msg.traffic);
      else if (msg.type === 'traffic_bump' && msg.bump) this.callbacks.onTrafficBump?.(msg.peerId, msg.bump);
    } else if (msg.type === 'door') {
      if (msg.peerId === this.peerId) return;
      this.callbacks.onDoorPressed?.(msg.doorId, msg.holdSec);
    } else if (msg.type === 'loot' || msg.type === 'loot_added' || msg.type === 'loot_taken' || msg.type === 'loot_refused') {
      this.callbacks.onLoot?.(msg);
    } else if (msg.type === 'cash_sent' || msg.type === 'cash_refused' || msg.type === 'cash_gift') {
      if (this.crew) this.callbacks.onCash?.(msg); // only the server says these, never a friend's tab or relay
    } else if (msg.type === 'homes' || msg.type === 'hideout_updated') {
      this.callbacks.onHome?.(msg);
    } else if (msg.type === 'till_claim') {
      if (msg.peerId === this.peerId || !this.isHost || !Number.isInteger(msg.visit)) return;
      this.callbacks.onTillClaim?.(msg.shopId, msg.visit, msg.peerId);
    } else if (msg.type === 'tills') {
      if (msg.peerId !== this.peerId) this.callbacks.onTills?.(msg.tills);
    } else if (msg.type === 'radio') {
      if (msg.peerId !== this.peerId && msg.driverId === this.peerId) this.callbacks.onRadioTuned?.(msg.peerId, msg.setting);
    } else if (msg.type === 'placed') {
      if (msg.peerId !== this.peerId) this.callbacks.onPlaced?.(msg.peerId, msg.items);
    } else if (msg.type === 'coop_drop') {
      if (msg.peerId !== this.peerId && msg.driverId === this.peerId) this.callbacks.onCoopDrop?.(msg.peerId);
    } else if (msg.type === 'coop_payout') {
      if (
        msg.peerId !== this.peerId &&
        msg.toPeerId === this.peerId &&
        Number.isFinite(msg.amount) &&
        msg.amount > 0 &&
        msg.amount <= 50000 &&
        (msg.currency === 'clean' || msg.currency === 'dirty')
      ) {
        const amount = Math.round(msg.amount);
        if (amount > 0) {
          const label = typeof msg.label === 'string' ? msg.label.slice(0, 80) : 'crew assist';
          this.callbacks.onCoopPayout?.(msg.peerId, amount, msg.currency, label);
        }
      }
    } else if (msg.type === 'help_up') {
      if (msg.peerId !== this.peerId && msg.to === this.peerId && this.peers.has(msg.peerId)) this.callbacks.onHelpUp?.(msg.peerId);
    } else if (msg.type === 'lock_noise') {
      if (msg.peerId !== this.peerId && this.peers.has(msg.peerId) && (msg.kind === 'scrape' || msg.kind === 'clatter')) this.callbacks.onLockNoise?.(msg.peerId, msg.kind);
    } else if (msg.type === 'spotted') {
      // only the host has witnesses
      if (msg.to === this.peerId && !this.isHost && msg.peerId === this.hostId && Number.isInteger(msg.level) && msg.level >= 1 && msg.level <= 5) this.callbacks.onSpotted?.(msg.level);
    } else if (msg.type === 'litter_help') {
      if (msg.peerId !== this.peerId && msg.to === this.peerId && typeof msg.litter === 'string') this.callbacks.onLitterHelp?.(msg.peerId, msg.litter);
    } else if (msg.type === 'break_out') {
      if (msg.peerId !== this.peerId && msg.to === this.peerId) this.callbacks.onBreakOut?.(msg.peerId);
    } else if (msg.type === 'leave') {
      this.peers.delete(msg.peerId);
      this.clock.forget(msg.peerId);
    }
  }

  private transmit(msg: RoomSyncMessage): void {
    this.crew?.send(msg);
    this.channel?.postMessage(msg);
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  public broadcastState({ town, ...packet }: Omit<PeerStatePacket, 'peerId' | 'ts'>, blockedBridgeIds: string[], dt: number): void {
    this.connect();
    this.sendAccumulator += dt;
    const now = Date.now();
    for (const [id, p] of this.peers) {
      if (now - p.ts > 4000) {
        this.peers.delete(id);
        this.clock.forget(id);
      }
    }
    if (this.sendAccumulator < 0.065) return;
    this.sendAccumulator = 0;

    this.transmit({
      type: 'state',
      payload: { ...packet, ...this.clock.stamp(now), peerId: this.peerId, ts: now },
      town,
    });
    if (this.isHost) {
      this.transmit({ type: 'host_world', hostId: this.peerId, blockedBridgeIds });
    }
  }

  /** Whoever breaks a window says so. Every game skips panes it already has broken, so two at once are still one. */
  sendGlassBreak(ids: string[]): void {
    if (ids.length) this.transmit({ type: 'glass', peerId: this.peerId, ids });
  }

  sendStore(state: StoreState, forPeer?: string): void {
    this.transmit({ type: 'store', peerId: this.peerId, state, forPeer });
  }

  sendVault(state: VaultState, forPeer?: string): void {
    this.transmit({ type: 'vault', peerId: this.peerId, state, forPeer });
  }

  sendVaultAct(heist: VaultId, act: VaultAct): void {
    this.transmit({ type: 'vault_act', peerId: this.peerId, heist, act });
  }

  sendStoreAct(act: StoreAct): void {
    this.transmit({ type: 'store_act', peerId: this.peerId, act });
  }

  /** Street props this player knocked, kicked or saw settle (#141) */
  sendProps(props: PropWire[]): void {
    for (let i = 0; i < props.length; i += PROPS_A_MESSAGE) this.transmit({ type: 'props', peerId: this.peerId, props: props.slice(i, i + PROPS_A_MESSAGE) });
  }

  /** The host stood street props back up (#141) */
  sendPropsUp(ids: string[]): void {
    if (ids.length && this.isHost) this.transmit({ type: 'props_up', peerId: this.peerId, ids });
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

  public sendCoopDrop(driverId: string): void {
    this.transmit({ type: 'coop_drop', peerId: this.peerId, driverId });
  }

  public sendCoopPayout(toPeerId: string, amount: number, currency: 'clean' | 'dirty', label: string): void {
    this.transmit({ type: 'coop_payout', peerId: this.peerId, toPeerId, amount, currency, label });
  }

  public sendHelpUp(to: string): void {
    this.transmit({ type: 'help_up', peerId: this.peerId, to });
  }

  public sendLockNoise(kind: LockNoise): void {
    this.transmit({ type: 'lock_noise', peerId: this.peerId, kind });
  }

  public sendSpotted(to: string, level: number): void {
    this.transmit({ type: 'spotted', peerId: this.peerId, to, level });
  }

  public sendBreakOut(to: string): void {
    this.transmit({ type: 'break_out', peerId: this.peerId, to });
  }

  public sendLitterHelp(to: string, litter: string): void {
    this.transmit({ type: 'litter_help', peerId: this.peerId, to, litter });
  }

  /** Loot is shared through the crew server only: without one nobody could say who was first */
  public get lootLine(): 'open' | 'lost' | null {
    return this.crew ? (this.crew.connected ? 'open' : 'lost') : null;
  }

  /** Which town this is, by its crew code; null without a crew server */
  public get crewCode(): string | null {
    return this.crew?.crewCode ?? null;
  }

  public sendLoot(msg: LootMessage): void {
    this.crew?.send(msg);
  }

  /** Like loot, cash goes through the crew server only: it is the one that decides */
  public sendCash(msg: CashMessage): void {
    this.crew?.send(msg);
  }

  /** Tabs and relays need no word of it: there the clock is the game's own */
  public sendPause(on: boolean): void {
    this.crew?.send({ type: 'pause', on });
  }

  /** A line of text for everyone else in town */
  public sendNews(text: string): void {
    this.transmit({ type: 'chat_event', peerId: this.peerId, text });
  }

  public sendCrewSay(text: string, n: number): void {
    this.transmit({ type: 'crew_say', peerId: this.peerId, text, n });
  }

  public sendCrewPing(call: CrewCallWire, at: Vec3, n: number): void {
    this.transmit({ type: 'crew_ping', peerId: this.peerId, call, at: { x: at.x, y: at.y, z: at.z }, n });
  }

  public sendHome(msg: HomeMessage): void {
    this.crew?.send(msg);
  }

  /** Messages sent now reach the others: the crew server has let this player in, the relay is connected, or neither is used */
  get canSend(): boolean {
    return this.crew ? this.crew.connected : !this.wsUrl || this.wsConnected;
  }

  public sendPlaced(items: PlacedWire[]): void {
    this.transmit({ type: 'placed', peerId: this.peerId, items });
  }

  public sendShot(shot: ShotWire): void {
    this.transmit({ type: 'shot', peerId: this.peerId, shot });
  }

  /** You rammed a friend's car (#750): their game decides what it costs */
  public sendCarRam(ram: CarRamWire): void {
    this.transmit({ type: 'car_ram', peerId: this.peerId, ram });
  }

  /** A police or gang bullet of this game's in a car another game runs (#750) */
  public sendBotBullet(bullet: BotBulletWire): void {
    this.transmit({ type: 'bot_bullet', peerId: this.peerId, bullet });
  }

  public sendCrowd(crowd: CrowdWire): void {
    this.transmit({ type: 'crowd', peerId: this.peerId, crowd });
  }

  public sendCrowdHit(hit: CrowdHitWire): void {
    this.transmit({ type: 'crowd_hit', peerId: this.peerId, hit });
  }

  public sendCrowdAct(act: CrowdActWire): void {
    this.transmit({ type: 'crowd_act', peerId: this.peerId, act });
  }

  public sendCopHit(hit: CopHitWire): void {
    this.transmit({ type: 'cop_hit', peerId: this.peerId, hit });
  }

  public sendOfficerHit(hit: OfficerHitWire): void {
    this.transmit({ type: 'officer_hit', peerId: this.peerId, hit });
  }

  public sendElevators(lifts: ElevatorsWire): void {
    this.transmit({ type: 'elevators', peerId: this.peerId, lifts });
  }

  public sendElevatorCall(call: ElevatorCallWire): void {
    this.transmit({ type: 'elevator_call', peerId: this.peerId, call });
  }

  public sendTraffic(traffic: TrafficWire): void {
    this.transmit({ type: 'traffic', peerId: this.peerId, traffic });
  }

  public sendTrafficBump(bump: TrafficBumpWire): void {
    this.transmit({ type: 'traffic_bump', peerId: this.peerId, bump });
  }

  public sendBridgeSmashed(bridgeId: string): void {
    this.transmit({ type: 'bridge_smashed', peerId: this.peerId, bridgeId });
  }

  /**
   * Closing the page: friends see you go now, not when your last packet gets old. The browser may still draw a last
   * frame, so nothing is sent for a second. Playing on brings you back.
   */
  public sendLeave(): void {
    this.sendAccumulator = -1;
    this.transmit({ type: 'leave', peerId: this.peerId });
  }

  public dispose(): void {
    this.sendLeave();
    this.crew?.close();
    this.channel?.close();
    this.socket?.close();
  }
}
