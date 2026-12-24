export const SAVE_SCHEMA_VERSION = 2 as const;
export const MAX_CREW_PLAYERS = 8 as const;
/** Goes up when an older game could no longer play with this server */
export const PROTOCOL = 1 as const;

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
  /** How the vehicle they drive looks */
  car?: { color: number; accent: number; ram: boolean; steer: number; damaged: boolean };
  /** A spot they marked on the map for the crew */
  pin?: { x: number; z: number };
  /** Putting the Mask on or taking it off, and the seconds since they started */
  maskUp?: { to: boolean; sec: number };
  /** The place they are robbing, and those they finished with the seconds each stays shut */
  heist?: string;
  heistHits?: Record<string, number>;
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

export type ClientMessage =
  | { type: 'state'; payload: PeerStateWire }
  | { type: 'claim_hideout'; hideoutId: string }
  | { type: 'release_hideout'; hideoutId: string }
  | { type: 'door'; doorId: string; holdSec?: number }
  /** Left the town but still connected, or about to go */
  | { type: 'away' }
  | { type: 'bridge_smashed'; bridgeId: string }
  | { type: 'glass'; ids: string[] }
  | { type: 'chat_event'; text: string }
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
      bayOwners: Record<number, string>;
      hideoutReservations: Record<string, string>;
      onlinePeers: PeerStateWire[];
      careerJson: string | null;
    }
  | { type: 'peer_state'; payload: PeerStateWire }
  | { type: 'peer_leave'; peerId: string }
  | { type: 'world_sync'; townClockSec: number; dayNumber: number; blockedBridgeIds: string[] }
  | { type: 'hideout_updated'; hideoutId: string; ownerId: string | null }
  | { type: 'door'; peerId: string; doorId: string; holdSec?: number }
  | { type: 'bridge_smashed'; peerId: string; bridgeId: string }
  | { type: 'glass'; peerId: string; ids: string[] }
  | { type: 'chat_event'; peerId: string; text: string }
  | { type: 'error'; code: string; message: string };
