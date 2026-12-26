export const SAVE_SCHEMA_VERSION = 2 as const;
export const MAX_CREW_PLAYERS = 8 as const;

export interface Vec3Wire {
  x: number;
  y: number;
  z: number;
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
  keycard?: boolean;
  labBadge?: boolean;
  /** Whose vehicle they ride in, and which passenger seat they have */
  riding?: { driverId: string; seat: number };
  /** The radio in the vehicle they drive: its setting and their broadcast clock */
  radio?: { setting: string; sec: number };
  /** How the vehicle they drive looks */
  car?: { color: number; accent: number; ram: boolean; steer: number; damaged: boolean };
  /** A spot they marked on the map for the crew */
  pin?: { x: number; z: number };
  /** Putting the Mask on or taking it off, and the seconds since they started */
  maskUp?: { to: boolean; sec: number };
  ts?: number;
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
  townClockSec: number;
  dayNumber: number;
  blockedBridgeIds: string[];
  brokenGlassIds: string[];
  /** Bay 1..8 -> playerId (persists even when player is offline, ADR-022 / #227) */
  bayOwners: Record<number, string>;
  /** Hideout site ID -> playerId (persists even when player is offline, ADR-022 / #227) */
  hideoutReservations: Record<string, string>;
  players: Record<string, PersistedPlayerRecord>;
}

/** The Gem Exchange robbery (#558). The game's host decides it (sim/storeHeist.ts); the server checks its shape, keeps the
 *  newest one for whoever joins, and passes it on. */
export type StoreWire = Record<string, unknown> & { epoch: number; visit: number; rev: number };
export type StoreActWire = { do: string; i?: number; npc?: string; value?: number; pos?: { x: number; y: number; z: number } };

export type ClientMessage =
  | { type: 'state'; payload: PeerStateWire }
  | { type: 'claim_hideout'; hideoutId: string }
  | { type: 'release_hideout'; hideoutId: string }
  | { type: 'door'; doorId: string }
  | { type: 'radio'; driverId: string; setting: string }
  | { type: 'glass'; ids: string[] }
  | { type: 'chat_event'; text: string }
  | { type: 'store_act'; act: StoreActWire }
  | { type: 'store'; state: StoreWire; forPeer?: string }
  | { type: 'save_career'; careerJson: string }
  | { type: 'set_blocked_bridges'; blockedBridgeIds: string[] };

export type ServerMessage =
  | {
      type: 'welcome';
      crewCode: string;
      playerId: string;
      bayIndex: number;
      townClockSec: number;
      dayNumber: number;
      blockedBridgeIds: string[];
      brokenGlassIds: string[];
      store: StoreWire | null;
      bayOwners: Record<number, string>;
      hideoutReservations: Record<string, string>;
      onlinePeers: PeerStateWire[];
      careerJson: string | null;
    }
  | { type: 'peer_state'; payload: PeerStateWire }
  | { type: 'peer_leave'; peerId: string }
  | { type: 'world_sync'; townClockSec: number; dayNumber: number; blockedBridgeIds: string[] }
  | { type: 'hideout_updated'; hideoutId: string; ownerId: string | null }
  | { type: 'door'; peerId: string; doorId: string }
  | { type: 'radio'; peerId: string; driverId: string; setting: string }
  | { type: 'glass'; peerId: string; ids: string[] }
  | { type: 'chat_event'; peerId: string; text: string }
  | { type: 'store_act'; peerId: string; act: StoreActWire }
  | { type: 'store'; peerId: string; state: StoreWire; forPeer?: string }
  | { type: 'error'; code: string; message: string };
