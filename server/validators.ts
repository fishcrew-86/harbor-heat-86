import type { ClientMessage, PeerStateWire } from './types';

const CREW_CODE_RE = /^[A-Z0-9][A-Z0-9-]{3,11}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_:-]{1,64}$/;
/** Parts of the map, such as the window `flip_side/front/1`. Only ever compared and passed on, never used as a file name. */
const MAP_ID_RE = /^[a-zA-Z0-9_:./~-]{1,96}$/;
const MAX_CHAT_LEN = 200;
const MAX_CAREER_BYTES = 256_000;
const MAX_GLASS_BATCH = 64;
const MAX_BRIDGE_IDS = 16;
const MAX_DOOR_HOLD_SEC = 60;
const MAX_HEIST_HITS = 32;
const MAX_LOCKDOWN_SEC = 600;

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isNonEmptyStr = (v: unknown, maxLen: number): v is string =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= maxLen;

/** Normalizes and validates a crew room code (4..12 chars, A-Z / 0-9 / hyphen). */
export function normalizeCrewCode(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  return CREW_CODE_RE.test(trimmed) ? trimmed : null;
}

/** Validates an identifier used for player IDs and hideout IDs. */
export function isValidId(raw: unknown): raw is string {
  return typeof raw === 'string' && SAFE_ID_RE.test(raw);
}

const isMapId = (raw: unknown): raw is string => typeof raw === 'string' && MAP_ID_RE.test(raw);

const FLAGS = ['masked', 'aiming', 'carryingBulk', 'keycard', 'labBadge'] as const;
const MAX_SEATS = 8;
const MAX_MASK_UP_SEC = 4;
const isColor = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffff;

/** The fields a game may leave out. A bad one is dropped on its own: it only costs a detail, never the player's position. */
function optionalPeerState(p: Record<string, unknown>): Partial<PeerStateWire> {
  const out: Partial<PeerStateWire> = {};
  for (const flag of FLAGS) if (typeof p[flag] === 'boolean') out[flag] = p[flag];
  if (p.activeHideoutId === null || isValidId(p.activeHideoutId)) out.activeHideoutId = p.activeHideoutId;
  const riding = p.riding as Record<string, unknown> | null | undefined;
  if (riding && isValidId(riding.driverId) && Number.isInteger(riding.seat) && (riding.seat as number) >= 0 && (riding.seat as number) < MAX_SEATS) {
    out.riding = { driverId: riding.driverId, seat: riding.seat as number };
  }
  const car = p.car as Record<string, unknown> | null | undefined;
  if (car && isColor(car.color) && isColor(car.accent) && isFiniteNum(car.steer) && Math.abs(car.steer) <= 2) {
    out.car = { color: car.color, accent: car.accent, ram: car.ram === true, steer: car.steer, damaged: car.damaged === true };
  }
  const pin = p.pin as Record<string, unknown> | null | undefined;
  if (pin && isFiniteNum(pin.x) && isFiniteNum(pin.z) && Math.abs(pin.x) <= 10_000 && Math.abs(pin.z) <= 10_000) out.pin = { x: pin.x, z: pin.z };
  const maskUp = p.maskUp as Record<string, unknown> | null | undefined;
  if (maskUp && typeof maskUp.to === 'boolean' && isFiniteNum(maskUp.sec) && maskUp.sec >= 0 && maskUp.sec <= MAX_MASK_UP_SEC) out.maskUp = { to: maskUp.to, sec: maskUp.sec };
  if (isValidId(p.heist)) out.heist = p.heist;
  if (p.heistHits && typeof p.heistHits === 'object') {
    const hits = Object.entries(p.heistHits).slice(0, MAX_HEIST_HITS).filter(([id, sec]) => isValidId(id) && isFiniteNum(sec) && sec > 0 && sec <= MAX_LOCKDOWN_SEC);
    if (hits.length) out.heistHits = Object.fromEntries(hits);
  }
  return out;
}

function validatePeerState(raw: unknown): { ok: true; payload: PeerStateWire } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'invalid_payload' };
  const p = raw as Record<string, unknown>;
  if (!isValidId(p.peerId)) return { ok: false, error: 'invalid_peer_id' };
  if (!isNonEmptyStr(p.name, 32)) return { ok: false, error: 'invalid_name' };
  if (!isValidId(p.archetype)) return { ok: false, error: 'invalid_archetype' };
  if (typeof p.inVehicle !== 'boolean') return { ok: false, error: 'invalid_in_vehicle' };

  const pos = p.pos as Record<string, unknown> | undefined;
  if (!pos || typeof pos !== 'object' || !isFiniteNum(pos.x) || !isFiniteNum(pos.y) || !isFiniteNum(pos.z)) {
    return { ok: false, error: 'invalid_pos' };
  }
  if (Math.abs(pos.x) > 10_000 || Math.abs(pos.y) > 2_000 || Math.abs(pos.z) > 10_000) {
    return { ok: false, error: 'pos_out_of_bounds' };
  }
  if (!isFiniteNum(p.yaw) || !isFiniteNum(p.pitch) || !isFiniteNum(p.roll)) {
    return { ok: false, error: 'invalid_orientation' };
  }
  if (!isFiniteNum(p.speed) || Math.abs(p.speed) > 250) {
    return { ok: false, error: 'invalid_speed' };
  }
  if (p.heldItemLabel !== null && !isNonEmptyStr(p.heldItemLabel, 64)) {
    return { ok: false, error: 'invalid_held_item' };
  }
  if (!isFiniteNum(p.heat) || p.heat < 0 || p.heat > 5) {
    return { ok: false, error: 'invalid_heat' };
  }

  return {
    ok: true,
    payload: {
      peerId: p.peerId,
      name: p.name.trim(),
      archetype: p.archetype,
      inVehicle: p.inVehicle,
      pos: { x: pos.x, y: pos.y, z: pos.z },
      yaw: p.yaw,
      pitch: p.pitch,
      roll: p.roll,
      speed: p.speed,
      heldItemLabel: p.heldItemLabel,
      heat: p.heat,
      ...optionalPeerState(p),
    },
  };
}

/** Strictly validates any untrusted client message before mutating room state. */
export function validateClientMessage(
  raw: unknown,
): { ok: true; msg: ClientMessage } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'not_an_object' };
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case 'state': {
      const checked = validatePeerState(m.payload);
      return checked.ok ? { ok: true, msg: { type: 'state', payload: checked.payload } } : checked;
    }
    case 'claim_hideout':
    case 'release_hideout': {
      if (!isValidId(m.hideoutId)) return { ok: false, error: 'invalid_hideout_id' };
      return { ok: true, msg: { type: m.type, hideoutId: m.hideoutId } };
    }
    case 'door': {
      if (!isMapId(m.doorId)) return { ok: false, error: 'invalid_door_id' };
      const holds = isFiniteNum(m.holdSec) && m.holdSec >= 0 && m.holdSec <= MAX_DOOR_HOLD_SEC;
      return { ok: true, msg: { type: 'door', doorId: m.doorId, ...(holds ? { holdSec: m.holdSec as number } : {}) } };
    }
    case 'away':
      return { ok: true, msg: { type: 'away' } };
    case 'bridge_smashed': {
      if (!isValidId(m.bridgeId)) return { ok: false, error: 'invalid_bridge_id' };
      return { ok: true, msg: { type: 'bridge_smashed', bridgeId: m.bridgeId } };
    }
    case 'glass': {
      if (!Array.isArray(m.ids) || m.ids.length === 0 || m.ids.length > MAX_GLASS_BATCH) {
        return { ok: false, error: 'invalid_glass_ids' };
      }
      const ids: string[] = [];
      for (const id of m.ids) {
        if (!isMapId(id)) return { ok: false, error: 'invalid_glass_id' };
        ids.push(id);
      }
      return { ok: true, msg: { type: 'glass', ids } };
    }
    case 'chat_event': {
      if (!isNonEmptyStr(m.text, MAX_CHAT_LEN)) return { ok: false, error: 'invalid_chat_text' };
      return { ok: true, msg: { type: 'chat_event', text: m.text.trim() } };
    }
    case 'save_career': {
      if (typeof m.careerJson !== 'string' || m.careerJson.length === 0 || m.careerJson.length > MAX_CAREER_BYTES) {
        return { ok: false, error: 'invalid_career_json' };
      }
      return { ok: true, msg: { type: 'save_career', careerJson: m.careerJson } };
    }
    case 'set_blocked_bridges': {
      if (!Array.isArray(m.blockedBridgeIds) || m.blockedBridgeIds.length > MAX_BRIDGE_IDS) {
        return { ok: false, error: 'invalid_bridges' };
      }
      const ids: string[] = [];
      for (const id of m.blockedBridgeIds) {
        if (!isValidId(id)) return { ok: false, error: 'invalid_bridge_id' };
        ids.push(id);
      }
      return { ok: true, msg: { type: 'set_blocked_bridges', blockedBridgeIds: ids } };
    }
    default:
      return { ok: false, error: 'unknown_message_type' };
  }
}
