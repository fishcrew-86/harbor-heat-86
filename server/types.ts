export const SAVE_SCHEMA_VERSION = 2 as const;
export const MAX_CREW_PLAYERS = 8 as const;
/** Goes up when an older game could no longer play with this server */
export const PROTOCOL = 1 as const;

/** A pick skidding, which turns heads, or every pin in a till dropping, which people phone in */
export type LockNoise = 'scrape' | 'clatter';

/** Crew chat (#760): the longest line a player can send, and the quick calls they can ping a spot with */
export const CREW_SAY_MAX = 120;
export const CREW_CALLS = ['here', 'danger', 'ride'] as const;
export type CrewCallWire = typeof CREW_CALLS[number];
/** The most knocked street props in one message (#141): the game sends more in parts */
export const PROPS_A_MESSAGE = 64;

export interface Vec3Wire {
  x: number;
  y: number;
  z: number;
}

/** A police car chasing the player who tells of it */
export interface CruiserWire {
  id: string;
  pos: Vec3Wire;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  siren: boolean;
  /** Hurt enough to smoke, or wrecked */
  damaged?: boolean;
  /** What is left of it, 0 for a wreck (#750) */
  health?: number;
}

/**
 * A friend rammed or shot a cruiser that is chasing `owner` (#763), as it happened in the friend's game. Only the owner's
 * game applies it. `damage`: what the ram took off the car, or what the bullets would cost a person;
 * `driver`: how much of that reached the officer at the wheel (#750);
 * `dv`: the ram's shove on the car (m/s); `at`: where it struck.
 */
export interface CopHitWire {
  owner: string;
  car: string;
  kind: 'ram' | 'shot';
  damage: number;
  driver?: number;
  at: Vec3Wire;
  dv: Vec3Wire;
}

/** An officer on foot after a player (#768): where they stand, which way they face, how fast they go, and whether they are down */
export interface OfficerWire {
  id: string;
  pos: Vec3Wire;
  yaw: number;
  vx: number;
  vz: number;
  down?: boolean;
}

/** A friend's bullets struck one of the officers on foot after `owner` (#768), as it happened in the friend's game */
export interface OfficerHitWire {
  owner: string;
  officer: string;
  damage: number;
  at: Vec3Wire;
}

/** A police blockade or spike strip (#47): the middle of it on the road, the axis it lies along and half its length */
export interface RoadblockWire {
  id: string;
  kind: 'blockade' | 'spikes';
  x: number;
  z: number;
  axis: 'x' | 'z';
  half: number;
}

/** The police helicopter after a player (#47). `light`: where its searchlight falls, while it is on */
export interface HelicopterWire {
  pos: Vec3Wire;
  yaw: number;
  light?: Vec3Wire;
}

export interface ParkedWire {
  /** What its owner's game calls it (#865) */
  id?: string;
  archetype: string;
  pos: Vec3Wire;
  yaw: number;
  pitch: number;
  roll: number;
  color: number;
  accent: number;
  ram: boolean;
  /** Smoking: shot or rammed (#750) */
  damaged?: boolean;
  health?: number;
  /** burst tyres, one bit per wheel (#47) */
  flats?: number;
  /** Its radio, while it plays on for its owner: the setting and their broadcast clock (#757) */
  radio?: { setting: string; sec: number };
}

/** A tow truck's winch (#865). The truck is the one its player drives or got out of. */
export interface TowWire {
  mode: 'home' | 'held' | 'hooked' | 'lifted';
  /** Cable off the drum (m), 1 while reeling in and -1 while letting out, and how far up the lift is (0..1) */
  out: number;
  reel: -1 | 0 | 1;
  raised: number;
  lifts?: boolean;
  /**
   * What is on the hook, and where as seen from the truck: metres right, up and ahead, and its turn from the truck's.
   * `car` is how it looks, missing for a street prop, whose own turn is `q`. `owner`: the friend whose car it is.
   */
  load?: {
    id: string; owner?: string; end: 1 | -1; x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
    q?: { w: number; x: number; y: number; z: number };
    car?: { archetype: string; color: number; accent: number; ram: boolean; damaged?: boolean; health?: number; flats?: number };
  };
}

/** A car parked around town that belongs to nobody, and what is left of it (#750) */
export interface TownCarWire {
  id: string;
  health: number;
}

export interface PeerStateWire {
  peerId: string;
  name: string;
  archetype: string;
  inVehicle: boolean;
  pos: Vec3Wire;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  heldItemLabel: string | null;
  heat: number;
  bayIndex?: number;
  activeHideoutId?: string | null;
  masked?: boolean;
  aiming?: boolean;
  carryingBulk?: boolean;
  /** What they hold where others can see it */
  heldKind?: string;
  heldSuppressed?: boolean;
  keycard?: boolean;
  labBadge?: boolean;
  /** On community service, and whether their litter bag is full */
  serviceVest?: boolean;
  serviceFull?: boolean;
  /** Locked in a police cell, and asking to be broken out */
  jailed?: boolean;
  wantsOut?: boolean;
  /** Whose vehicle they ride in, and which passenger seat they have */
  riding?: { driverId: string; seat: number };
  /** The radio in the vehicle they drive: its setting and their broadcast clock */
  radio?: { setting: string; sec: number };
  /** How the vehicle they drive looks */
  car?: {
    color: number; accent: number; ram: boolean; steer: number; damaged: boolean; health?: number; flats?: number; hasCrate?: boolean;
    /** How it sounds: revs 0..1, throttle -1..1, skid 0..1, the horn held, and a count of crashes with the last one's strength */
    revs?: number; throttle?: number; skid?: number; horn?: boolean; bump?: { n: number; power: number };
  };
  /** A spot they marked on the map for the crew */
  pin?: { x: number; z: number };
  /** The vehicle they got out of, and where it stands */
  parked?: ParkedWire;
  /** What their tow truck's winch is doing (#865) */
  tow?: TowWire;
  /** The crate the Cracker is opening for them: its kind, its roll and the seconds since he began (#15) */
  crack?: { kind: string; seed: number; sec: number };
  /** The hurt ones among the cars that belong to nobody */
  townCars?: TownCarWire[];
  /** Putting the Mask on or taking it off, and the seconds since they started */
  maskUp?: { to: boolean; sec: number };
  /** The roulette table they are at, their chips on it, and the ball if it is rolling */
  roulette?: RouletteWire;
  /** The slot machine they play, and its reels if they turn */
  slots?: SlotsWire;
  /** The blackjack table they are at, their chips and the hand they play */
  blackjack?: BlackjackWire;
  /** Holding [E] on something with both hands, so their gun is away */
  holdingUse?: boolean;
  pickingLock?: boolean;
  atWires?: boolean;
  /** The place they are robbing, and those they finished with the seconds each stays shut */
  heist?: string;
  heistHits?: Record<string, number>;
  /** Security cameras looped, broken or cut off, and until when in town seconds */
  cctv?: Record<string, number>;
  /** Dumpsters they have been through this town week (#24) */
  searched?: { week: number; ids: string[] };
  /** The officers on foot after them */
  officers?: OfficerWire[];
  /** The police cars after them */
  police?: CruiserWire[];
  /** What the police put across the road for them, and the helicopter after them (#47) */
  roadblocks?: RoadblockWire[];
  heli?: HelicopterWire;
  /** Lying limp: each joint from `pos`, in cm */
  fallen?: number[];
  /** Critically injured: whole seconds left to help them up, and 0..1 while an officer cuffs them */
  critical?: { left: number; cuffs?: number };
  /** Their clock when they sent it (ms), and for each friend the last such clock heard and how long ago (ms) */
  sent?: number;
  echo?: Record<string, [number, number]>;
  ts?: number;
}

/**
 * Roulette (#868). `rail`: how many chips stand in each of their stacks, sent while they sit there. Chips are [spot, which
 * chip, how many]; a spin is its id, the pocket the ball ends in and the seconds since it was thrown.
 */
export interface RouletteWire {
  table: number;
  seat: number;
  rail?: number[];
  chips: [string, number, number][];
  spin?: { id: string; pocket: string; sec: number };
}

/** A slot machine (#883): which one, the bet on its buttons, whether they stand `here` still, and a pull: its id, where the reels stop and the seconds since */
export interface SlotsWire {
  machine: number;
  bet: number;
  here?: true;
  spin?: { id: string; stops: [number, number, number]; sec: number };
}

/**
 * Blackjack (#884). `rail`: how many chips stand in each of their stacks, sent while they sit there. `chips`: what each
 * chip in their circle is. `moves`: what they did with their hand so far (h, s, d), once the house has their bet.
 */
export interface BlackjackWire {
  table: number;
  seat: number;
  rail?: number[];
  chips: number[];
  moves?: string;
  /** The round on the table: what the cards are shuffled by, the seconds since the first one, and when the dealer's turn came */
  round?: { id: string; seed: number; sec: number; turn?: number };
}

/** One thing a player placed in their Hideout */
export interface PlacedWire {
  id: string;
  hideoutId: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * The OTIS elevators as the game that owns them has them (#779). `age`: how long that game has run them (s). Only
 * elevators with a ride under way, or locked down, are listed: the rest stand idle.
 */
export interface ElevatorsWire {
  age: number;
  lifts: ElevatorLiftWire[];
}

export interface ElevatorLiftWire {
  id: string;
  /** from, to (stop indexes, lowest first), phase (0 pick, 1 closing, 2 travel), ms into the phase, and the ride's number */
  ride?: [number, number, number, number, number];
  /** The stops where someone in the cab is at Heat 3+: down only from there */
  locked?: number[];
}

/** A rider picked a floor in their own game, and asks the elevator's owner for it */
export interface ElevatorCallWire {
  id: string;
  from: number;
  to: number;
}

/** One shot, for the others to see and hear. `solid`: it struck something, rather than flying off or hitting one of the shooter's own townspeople. */
export interface ShotWire {
  gun: string;
  suppressed: boolean;
  from: Vec3Wire;
  /**
   * The bullet, or every pellet. `peer`: the friend hit (#720); `car`: in their car, or the one they left (#750). `traffic`: the traffic car hit, and
   * `town`: the car hit that belongs to nobody. A bullet hits one of these at most. `driver`: how much of it reaches the friend at the wheel, 0..1.
   */
  hits: { to: Vec3Wire; solid: boolean; peer?: string; car?: boolean; driver?: number; traffic?: number; town?: string }[];
}

/**
 * A bullet from a police or gang member of the sender's game that hit a car another game runs (#750). Always a pistol's.
 * `peer`: a friend's car, or with `cop` the cruiser of that id chasing them; or `traffic`: the traffic car hit.
 */
export interface BotBulletWire {
  from: Vec3Wire;
  to: Vec3Wire;
  peer?: string;
  cop?: string;
  traffic?: number;
  /** What it costs the friend at the wheel (HP); not set when it misses them */
  driver?: number;
}

/** A friend's car rammed (#750): whose, how fast the two closed (m/s), and where they met */
export interface CarRamWire {
  peer: string;
  speed: number;
  at: Vec3Wire;
}

/**
 * The town's pedestrians as the game that runs them has them (#663). `age`: how long that crowd has been going (s).
 * Each person is a row of whole numbers, see src/game/sim/sharedCrowd.ts; each event is type, person, x, y, z, speed.
 */
export interface CrowdWire {
  age: number;
  people: number[][];
  events: number[][];
}

/** A friend's car or bullet struck someone, as it happened in their game: `at` is from where that person stood */
export interface CrowdHitWire {
  id: number;
  source: string;
  at: Vec3Wire;
  dv: Vec3Wire;
  damage: number;
  knockdown: boolean;
  struck?: number;
  /** How far the push spreads over their body (m) */
  radius?: number;
}

export interface CrowdActWire {
  act: 'hold' | 'release' | 'rob';
  id: number;
  from: Vec3Wire;
}

/**
 * The town's civilian traffic as the game that runs it has it (#764). `age`: how long that traffic has been going (s).
 * Each car is a row of whole numbers, see src/game/sim/traffic.ts (`TRAFFIC_ROW`).
 */
export interface TrafficWire {
  age: number;
  cars: number[][];
  /** The cars that have been shot (#750): id, and what is left in hundredths */
  hurt?: number[][];
}

/** A friend's car ran into a traffic car, in their game: where their car was and how hard it closed (m/s) */
export interface TrafficBumpWire {
  id: number;
  at: Vec3Wire;
  speed: number;
}

/**
 * A knocked street prop as the other players need it (#141): how long until it stands back up, and its rigid body's
 * state. Sent when it is knocked or kicked (so every player plays the same tumble with the same solver) and
 * again once it comes to rest (so float differences between machines can't leave it somewhere else).
 */
export interface PropWire {
  id: string;
  remainingSec: number;
  /** Centre of mass, speed, orientation (a unit quaternion) and spin */
  pos: Vec3Wire;
  vel: Vec3Wire;
  q: { w: number; x: number; y: number; z: number };
  ang: Vec3Wire;
  asleep: boolean;
}

export interface PersistedPlayerRecord {
  playerId: string;
  name: string;
  bayIndex: number;
  lastSeenMs: number;
  /** Opaque versioned client CareerEconomyState JSON snapshot */
  careerJson: string | null;
}

export interface CrewRoomSave {
  version: typeof SAVE_SCHEMA_VERSION;
  crewCode: string;
  createdAtMs: number;
  updatedAtMs: number;
  /** See TownTime */
  townClockSec: number;
  dayNumber: number;
  blockedBridgeIds: string[];
  brokenGlassIds: string[];
  /** Bay 1..8 -> playerId (persists even when player is offline, ADR-022 / #227) */
  bayOwners: Record<number, string>;
  /** Hideout site ID -> playerId (persists even when player is offline, ADR-022 / #227) */
  hideoutReservations: Record<string, string>;
  players: Record<string, PersistedPlayerRecord>;
  /** Missing in towns saved before loot was shared */
  loot?: LootSave;
  /** Missing in towns saved before friends could give each other cash */
  cash?: CashGiftSave;
}

/** The first message of every connection. `key` is the browser's own secret: it is how a returning player gets their bay back. */
export interface HelloMessage {
  type: 'hello';
  protocol: number;
  code: string;
  key: string;
  name: string;
}

/** Errors that end the connection for good: trying again would only get the same answer */
export const HELLO_ERRORS = ['wrong_code', 'old_version', 'bad_key', 'room_full', 'replaced'] as const;

/** Something a player dropped in town. `pos` and `vel` are how it left their hands: every game works out where it lands. */
export interface LootWire {
  id: string;
  kind: string;
  label: string;
  value: number;
  pos: Vec3Wire;
  vel: Vec3Wire;
  yaw: number;
  ammo?: number;
  spareAmmo?: number;
  suppressor?: 'fitted' | 'off';
  trashCount?: number;
  /** A duffel with what the police took off `by` (#804). It is gone when `leftSec` runs out. */
  bag?: SeizedBagWire;
}

/** Which vault robbery and shelf a bag is from */
export interface HeistLootWire { heist: string; epoch: number; visit: number; loot: number; rang?: boolean }

export interface SeizedBagWire {
  leftSec: number;
  by: string;
  byName: string;
  goods: { kind: string; label: string; value: number; ammo?: number; spareAmmo?: number; suppressor?: 'fitted' | 'off'; heistLoot?: HeistLootWire }[];
}

/** See TownLoot */
export interface LootSave {
  ground: LootWire[];
  hands: { to: string; item: LootWire }[];
  seen: string[];
  /** When a seized duffel is gone (server time, ms), by loot id. Missing in older towns. */
  until?: Record<string, number>;
}

/** No limit on a gift of cash (#778) but what a wallet can hold: a save keeps no more than this */
export const MAX_CASH_GIFT = 1e9;
/** Why the server didn't pass a gift of cash on: the friend is too far away, not in town, or is the giver */
export type CashRefusal = 'far' | 'gone' | 'self';
/** Cash one player gives another (#778). `id` is the giver's, so a gift sent twice is still one gift. */
export interface CashGiftWire {
  id: string;
  to: string;
  amount: number;
  dirty: boolean;
}
/** A gift as it reaches the friend */
export interface CashArrivalWire {
  id: string;
  from: string;
  fromName: string;
  amount: number;
  dirty: boolean;
}
/** See CashGifts */
export interface CashGiftSave {
  hands: { to: string; gift: CashArrivalWire }[];
  /** Every gift decided lately, and how: a gift asked about again gets the same answer */
  decided: [string, 'ok' | CashRefusal][];
}

/** Quick Stop tills by shop: seconds until each fills up again, how often it was robbed, and by whom last */
export type TillsWire = Record<string, { readyIn: number; visit: number; by?: string }>;
/** The Gem Exchange robbery (#558). The game's host decides it (sim/storeHeist.ts); the server checks its shape, keeps the
 *  newest one for whoever joins, and passes it on. */
export type StoreWire = Record<string, unknown> & { epoch: number; visit: number; rev: number };
/** The casino and precinct robberies (sim/vaultHeist.ts), handled the same way: one state for each `id` */
export type VaultWire = StoreWire & { id: string };
export type StoreActWire = { do: string; i?: number; npc?: string; value?: number; pos?: { x: number; y: number; z: number } };

export type ClientMessage =
  | { type: 'state'; payload: PeerStateWire }
  | { type: 'claim_hideout'; hideoutId: string }
  | { type: 'release_hideout'; hideoutId: string }
  | { type: 'door'; doorId: string; holdSec?: number }
  /** Left the town but still connected, or about to go */
  | { type: 'away' }
  /** In the menu while alone in town, which stops its clock (ADR-034), or out of it again */
  | { type: 'pause'; on: boolean }
  | { type: 'bridge_smashed'; bridgeId: string }
  | { type: 'shot'; shot: ShotWire }
  | { type: 'car_ram'; ram: CarRamWire }
  | { type: 'bot_bullet'; bullet: BotBulletWire }
  /** Everything in this player's Hideouts, when it changes and when someone arrives */
  | { type: 'placed'; items: PlacedWire[] }
  | { type: 'crowd'; crowd: CrowdWire }
  | { type: 'crowd_hit'; hit: CrowdHitWire }
  | { type: 'crowd_act'; act: CrowdActWire }
  | { type: 'cop_hit'; hit: CopHitWire }
  | { type: 'officer_hit'; hit: OfficerHitWire }
  | { type: 'elevators'; lifts: ElevatorsWire }
  | { type: 'elevator_call'; call: ElevatorCallWire }
  | { type: 'traffic'; traffic: TrafficWire }
  | { type: 'traffic_bump'; bump: TrafficBumpWire }
  | { type: 'radio'; driverId: string; setting: string }
  | { type: 'coop_drop'; driverId: string }
  | { type: 'coop_payout'; toPeerId: string; amount: number; currency: 'clean' | 'dirty'; label: string }
  /** Helped the friend `to` up off the ground: their game decides whether it counts */
  | { type: 'help_up'; to: string }
  /** A pick slipped (#885): only the host's game has the people who hear it */
  | { type: 'lock_noise'; kind: LockNoise }
  /** The host's witnesses saw the friend `to` picking a lock: how wanted that makes them, 1 to 5 */
  | { type: 'spotted'; to: string; level: number }
  | { type: 'litter_help'; to: string; litter: string }
  /** Opened the cell of the friend `to`: their game decides whether it counts */
  | { type: 'break_out'; to: string }
  | { type: 'glass'; ids: string[] }
  /** Street props this player knocked, kicked or saw settle, and ones the host stood back up (#141) */
  | { type: 'props'; props: PropWire[] }
  | { type: 'props_up'; ids: string[] }
  | { type: 'chat_event'; text: string }
  /** A line typed to the crew, and a quick call at a spot (#760). `n` tells repeats of one message apart. */
  | { type: 'crew_say'; text: string; n: number }
  | { type: 'crew_ping'; call: CrewCallWire; at: Vec3Wire; n: number }
  /** Emptied a till, for the player whose game decides who was first */
  | { type: 'till_claim'; shopId: string; visit: number }
  | { type: 'tills'; tills: TillsWire }
  | { type: 'loot_drop'; item: LootWire }
  /** Asking for it. Without `keep` it leaves the town. */
  | { type: 'loot_take'; id: string; keep: boolean }
  /** It arrived in the game */
  | { type: 'loot_got'; id: string }
  | { type: 'cash_give'; gift: CashGiftWire }
  /** The friend has the cash safe in their save */
  | { type: 'cash_got'; id: string }
  | { type: 'store_act'; act: StoreActWire }
  | { type: 'store'; state: StoreWire; forPeer?: string }
  | { type: 'vault_act'; heist: string; act: StoreActWire }
  | { type: 'vault'; state: VaultWire; forPeer?: string }
  | { type: 'save_career'; careerJson: string }
  | { type: 'set_blocked_bridges'; blockedBridgeIds: string[] };

export type ServerMessage =
  | {
      type: 'welcome';
      /** The build this server hands out (#932). Left out by an older server, or when it has no built page. */
      build?: string;
      crewCode: string;
      playerId: string;
      bayIndex: number;
      townClockSec: number;
      dayNumber: number;
      blockedBridgeIds: string[];
      brokenGlassIds: string[];
      /** Street props lying about, where they were last told of (#141). An older server leaves it out. */
      knockedProps?: PropWire[];
      store: StoreWire | null;
      vaults?: VaultWire[];
      bayOwners: Record<number, string>;
      hideoutReservations: Record<string, string>;
      /** Names of the players in `hideoutReservations`, who may be away */
      ownerNames?: Record<string, string>;
      onlinePeers: PeerStateWire[];
      loot: LootWire[];
      careerJson: string | null;
    }
  | { type: 'peer_state'; payload: PeerStateWire }
  | { type: 'peer_leave'; peerId: string }
  | { type: 'world_sync'; townClockSec: number; dayNumber: number; blockedBridgeIds: string[] }
  | { type: 'hideout_updated'; hideoutId: string; ownerId: string | null; ownerName?: string }
  | { type: 'door'; peerId: string; doorId: string; holdSec?: number }
  | { type: 'bridge_smashed'; peerId: string; bridgeId: string }
  | { type: 'shot'; peerId: string; shot: ShotWire }
  | { type: 'car_ram'; peerId: string; ram: CarRamWire }
  | { type: 'bot_bullet'; peerId: string; bullet: BotBulletWire }
  | { type: 'placed'; peerId: string; items: PlacedWire[] }
  | { type: 'crowd'; peerId: string; crowd: CrowdWire }
  | { type: 'crowd_hit'; peerId: string; hit: CrowdHitWire }
  | { type: 'crowd_act'; peerId: string; act: CrowdActWire }
  | { type: 'cop_hit'; peerId: string; hit: CopHitWire }
  | { type: 'officer_hit'; peerId: string; hit: OfficerHitWire }
  | { type: 'elevators'; peerId: string; lifts: ElevatorsWire }
  | { type: 'elevator_call'; peerId: string; call: ElevatorCallWire }
  | { type: 'traffic'; peerId: string; traffic: TrafficWire }
  | { type: 'traffic_bump'; peerId: string; bump: TrafficBumpWire }
  | { type: 'radio'; peerId: string; driverId: string; setting: string }
  | { type: 'coop_drop'; peerId: string; driverId: string }
  | { type: 'coop_payout'; peerId: string; toPeerId: string; amount: number; currency: 'clean' | 'dirty'; label: string }
  | { type: 'help_up'; peerId: string; to: string }
  | { type: 'lock_noise'; peerId: string; kind: LockNoise }
  | { type: 'spotted'; peerId: string; to: string; level: number }
  | { type: 'litter_help'; peerId: string; to: string; litter: string }
  | { type: 'break_out'; peerId: string; to: string }
  | { type: 'glass'; peerId: string; ids: string[] }
  | { type: 'props'; peerId: string; props: PropWire[] }
  | { type: 'props_up'; peerId: string; ids: string[] }
  | { type: 'chat_event'; peerId: string; text: string }
  | { type: 'crew_say'; peerId: string; text: string; n: number }
  | { type: 'crew_ping'; peerId: string; call: CrewCallWire; at: Vec3Wire; n: number }
  | { type: 'till_claim'; peerId: string; shopId: string; visit: number }
  | { type: 'tills'; peerId: string; tills: TillsWire }
  | { type: 'loot_added'; item: LootWire }
  /** `item` only for the player who gets it. `by` is empty when it just left the town. */
  | { type: 'loot_taken'; id: string; by: string; item?: LootWire }
  /** The ground is full: it stays with whoever dropped it */
  | { type: 'loot_refused'; id: string }
  /** To the giver: it is on its way to the friend, or it went back */
  | { type: 'cash_sent'; id: string }
  | { type: 'cash_refused'; id: string; reason: CashRefusal }
  /** To the friend */
  | { type: 'cash_gift'; gift: CashArrivalWire }
  | { type: 'store_act'; peerId: string; act: StoreActWire }
  | { type: 'store'; peerId: string; state: StoreWire; forPeer?: string }
  | { type: 'vault_act'; peerId: string; heist: string; act: StoreActWire }
  | { type: 'vault'; peerId: string; state: VaultWire; forPeer?: string }
  /** Still here: a page can't see the server's pings, and a dead line looks just like a quiet town (#715) */
  | { type: 'beat' }
  | { type: 'error'; code: string; message: string };
