import { MAX_CASH_GIFT } from './types';
import type { BlackjackWire, OfficerHitWire, OfficerWire, RouletteWire, SlotsWire } from './types';
import { CREW_CALLS, CREW_SAY_MAX, PROPS_A_MESSAGE } from './types';
import type { BotBulletWire, CarRamWire, ClientMessage, CopHitWire, CrowdActWire, CrowdHitWire, CrowdWire, CruiserWire, ElevatorCallWire, ElevatorLiftWire, ElevatorsWire, HeistLootWire, HelicopterWire, LootWire, PeerStateWire, PlacedWire, PropWire, RoadblockWire, SeizedBagWire, ShotWire, StoreActWire, StoreWire, TillsWire, TownCarWire, TrafficBumpWire, TrafficWire, VaultWire, Vec3Wire } from './types';
import { VAULT_BAGS } from './vaultRank';

const CREW_CODE_RE = /^[A-Z0-9][A-Z0-9-]{3,11}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_:-]{1,64}$/;
/** Parts of the map, such as the window `flip_side/front/1`. Only ever compared and passed on, never used as a file name. */
const MAP_ID_RE = /^[a-zA-Z0-9_:./~-]{1,96}$/;
const MAX_CHAT_LEN = 200;
const MAX_CAREER_BYTES = 256_000;
/** More than the map has panes. The server can't tell made-up ones from real ones, so it also remembers no more than this. */
export const MAX_BROKEN_GLASS = 1000;
const MAX_BRIDGE_IDS = 16;
const MAX_DOOR_HOLD_SEC = 60;
const MAX_HEIST_HITS = 32;
const MAX_LOCKDOWN_SEC = 600;
const MAX_CAMERA_MARKS = 96;
const MAX_SEARCHED = 96;
const MAX_TOWN_SEC = 1e11;
const MAX_LOOT_VALUE = 100_000_000;
const MAX_TILLS = 64;
const MAX_TILL_SEC = 86_400;
const MAX_TILL_VISIT = 1_000_000;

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

/** More than any vehicle has */
const MAX_CAR_HEALTH = 1000;
const isCarHealth = (v: unknown): v is number => isFiniteNum(v) && v >= 0 && v <= MAX_CAR_HEALTH;
const carHealth = (v: unknown): { health?: number } => (isCarHealth(v) ? { health: v } : {});

/** More than stand around town */
const MAX_TOWN_CARS = 32;
function validateTownCars(raw: unknown): TownCarWire[] {
  const ids = new Set<string>();
  return Array.isArray(raw) ? raw.slice(0, MAX_TOWN_CARS).flatMap((c) => {
    if (!isMapId(c?.id) || !isCarHealth(c.health) || ids.has(c.id)) return [];
    ids.add(c.id);
    return [{ id: c.id, health: c.health }];
  }) : [];
}

const FLAGS = ['masked', 'aiming', 'carryingBulk', 'heldSuppressed', 'keycard', 'labBadge', 'serviceVest', 'serviceFull', 'jailed', 'wantsOut'] as const;
const MAX_SEATS = 8;
const MAX_MASK_UP_SEC = 4;
const isColor = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffff;

const MAX_CRUISERS = 4;
/** More than any Hideout holds */
const MAX_PLACED = 80;
const FALLEN_JOINTS = 15;
/** A joint of someone lying down is never this far from the ground under their hips */
const MAX_FALLEN_CM = 400;
/** Nobody bleeds out for longer (s) */
const MAX_BLEED_SEC = 30;
function validateCruiser(raw: unknown): CruiserWire | null {
  const c = raw as Record<string, unknown> | null | undefined;
  if (!c || !isMapId(c.id) || !isVec(c.pos, 10_000)) return null;
  if (!isFiniteNum(c.yaw) || !isFiniteNum(c.pitch) || !isFiniteNum(c.roll) || !isFiniteNum(c.speed) || Math.abs(c.speed) > 250) return null;
  const { x, y, z } = c.pos;
  return { id: c.id, pos: { x, y, z }, yaw: c.yaw, pitch: c.pitch, roll: c.roll, speed: c.speed, siren: c.siren === true, ...(c.damaged === true ? { damaged: true } : {}), ...carHealth(c.health) };
}

/** Burst tyres: one bit for each of the four wheels, left out when they are all good */
const tyres = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 && (n as number) < 16 ? { flats: n as number } : {});

/** More than the hardest ram (38) or a full shotgun blast at the wheel does */
export const MAX_COP_HIT_DAMAGE = 200;
const MAX_COP_SHOVE = 60;

function validateCopHit(raw: unknown): CopHitWire | null {
  const h = raw as Record<string, unknown> | null | undefined;
  if (!h || !isValidId(h.owner) || !isMapId(h.car) || (h.kind !== 'ram' && h.kind !== 'shot')) return null;
  if (!isFiniteNum(h.damage) || h.damage < 0 || h.damage > MAX_COP_HIT_DAMAGE || !isVec(h.at, 10_000) || !isVec(h.dv, MAX_COP_SHOVE)) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  return { owner: h.owner, car: h.car, kind: h.kind, damage: h.damage, ...(h.kind === 'shot' && isFiniteNum(h.driver) && h.driver >= 0 && h.driver <= h.damage ? { driver: h.driver } : {}), at: vec(h.at), dv: vec(h.dv) };
}

const MAX_BUMPS = 1_000_000;
const within = (v: unknown, lo: number, hi: number): v is number => isFiniteNum(v) && v >= lo && v <= hi;
/** How a friend's car sounds (#782). Each bad field is dropped on its own; the car still shows. */
function carNoise(car: Record<string, unknown>): Partial<NonNullable<PeerStateWire['car']>> {
  const out: Partial<NonNullable<PeerStateWire['car']>> = {};
  if (within(car.revs, 0, 1)) out.revs = car.revs;
  if (within(car.throttle, -1, 1)) out.throttle = car.throttle;
  if (within(car.skid, 0, 1)) out.skid = car.skid;
  if (typeof car.horn === 'boolean') out.horn = car.horn;
  const bump = car.bump as Record<string, unknown> | null | undefined;
  if (bump && Number.isInteger(bump.n) && within(bump.n, 0, MAX_BUMPS - 1) && within(bump.power, 0, 1)) out.bump = { n: bump.n, power: bump.power };
  return out;
}

export const MAX_OFFICERS = 4;
/** Faster than anyone runs (m/s) */
const MAX_OFFICER_SPEED = 30;
function validateOfficer(raw: unknown): OfficerWire | null {
  const o = raw as Record<string, unknown> | null | undefined;
  if (!o || !isValidId(o.id) || !isVec(o.pos, 10_000) || !isFiniteNum(o.yaw)) return null;
  if (!isFiniteNum(o.vx) || !isFiniteNum(o.vz) || Math.hypot(o.vx, o.vz) > MAX_OFFICER_SPEED) return null;
  const { x, y, z } = o.pos;
  return { id: o.id, pos: { x, y, z }, yaw: o.yaw, vx: o.vx, vz: o.vz, ...(o.down === true ? { down: true } : {}) };
}

/** More than a full shotgun blast does */
export const MAX_OFFICER_HIT_DAMAGE = 200;
function validateOfficerHit(raw: unknown): OfficerHitWire | null {
  const h = raw as Record<string, unknown> | null | undefined;
  if (!h || !isValidId(h.owner) || !isValidId(h.officer) || !isVec(h.at, 10_000)) return null;
  if (!isFiniteNum(h.damage) || h.damage <= 0 || h.damage > MAX_OFFICER_HIT_DAMAGE) return null;
  const { x, y, z } = h.at;
  return { owner: h.owner, officer: h.officer, damage: h.damage, at: { x, y, z } };
}

/** Three blockades and two spike strips, on streets no wider than this from the middle (m) */
export const MAX_ROADBLOCKS = 5;
const MAX_ROADBLOCK_HALF = 20;
function validateRoadblock(raw: unknown): RoadblockWire | null {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || !isMapId(r.id) || (r.kind !== 'blockade' && r.kind !== 'spikes') || (r.axis !== 'x' && r.axis !== 'z')) return null;
  if (!isFiniteNum(r.x) || !isFiniteNum(r.z) || Math.abs(r.x) > 10_000 || Math.abs(r.z) > 10_000) return null;
  if (!isFiniteNum(r.half) || r.half <= 0 || r.half > MAX_ROADBLOCK_HALF) return null;
  return { id: r.id, kind: r.kind, x: r.x, z: r.z, axis: r.axis, half: r.half };
}

function validateHelicopter(raw: unknown): HelicopterWire | null {
  const h = raw as Record<string, unknown> | null | undefined;
  if (!h || !isVec(h.pos, 10_000) || !isFiniteNum(h.yaw)) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  return { pos: vec(h.pos), yaw: h.yaw, ...(isVec(h.light, 10_000) ? { light: vec(h.light) } : {}) };
}

function validateParked(raw: unknown): PeerStateWire['parked'] | null {
  const v = raw as Record<string, unknown> | null | undefined;
  if (!v || !isValidId(v.archetype) || !isVec(v.pos, 10_000) || !isColor(v.color) || !isColor(v.accent)) return null;
  if (!isFiniteNum(v.yaw) || !isFiniteNum(v.pitch) || !isFiniteNum(v.roll)) return null;
  const { x, y, z } = v.pos;
  const radio = validateRadio(v.radio);
  return { ...(isMapId(v.id) ? { id: v.id } : {}), archetype: v.archetype, pos: { x, y, z }, yaw: v.yaw, pitch: v.pitch, roll: v.roll, color: v.color, accent: v.accent, ram: v.ram === true, ...(v.damaged === true ? { damaged: true } : {}), ...carHealth(v.health), ...tyres(v.flats), ...(radio && { radio }) };
}

const WINCH_MODES = ['home', 'held', 'hooked', 'lifted'] as const;
/** Further than a cable reaches, with the longest load (m) */
const MAX_TOW = 60;
function validateTow(raw: unknown): PeerStateWire['tow'] | null {
  const t = raw as Record<string, unknown> | null | undefined;
  const mode = WINCH_MODES.find((m) => m === t?.mode);
  if (!t || !mode || !isFiniteNum(t.out) || t.out < 0 || t.out > MAX_TOW || !isFiniteNum(t.raised) || t.raised < 0 || t.raised > 1) return null;
  const reel = t.reel === 1 || t.reel === -1 ? t.reel : 0;
  const tow = { mode, out: t.out, raised: t.raised, reel, ...(t.lifts === true ? { lifts: true } : {}) } as const;
  if (t.load === undefined) return tow;
  const l = t.load as Record<string, unknown> | null;
  if (!l || !isMapId(l.id) || !isVec(l, MAX_TOW) || ![l.yaw, l.pitch, l.roll].every((n) => isFiniteNum(n) && Math.abs(n) < 10)) return null;
  const { x, y, z } = l;
  const q = l.q as { w: number; x: number; y: number; z: number } | null | undefined;
  if (q && (![q.w, q.x, q.y, q.z].every(isFiniteNum) || Math.abs(Math.hypot(q.w, q.x, q.y, q.z) - 1) > 0.01)) return null;
  const c = l.car as Record<string, unknown> | null | undefined;
  if (c && (!isValidId(c.archetype) || !isColor(c.color) || !isColor(c.accent))) return null;
  return {
    ...tow,
    load: {
      id: l.id as string, ...(isValidId(l.owner) ? { owner: l.owner } : {}), end: l.end === -1 ? -1 : 1, x, y, z, yaw: l.yaw as number, pitch: l.pitch as number, roll: l.roll as number,
      ...(q ? { q: { w: q.w, x: q.x, y: q.y, z: q.z } } : {}),
      ...(c ? { car: { archetype: c.archetype as string, color: c.color as number, accent: c.accent as number, ram: c.ram === true, ...(c.damaged === true ? { damaged: true } : {}), ...carHealth(c.health), ...tyres(c.flats) } } : {}),
    },
  };
}

function validateRadio(raw: unknown): { setting: string; sec: number } | null {
  const r = raw as Record<string, unknown> | null | undefined;
  return r && isValidId(r.setting) && isFiniteNum(r.sec) && r.sec >= 0 ? { setting: r.setting, sec: r.sec } : null;
}

/** A browser's clock in ms, and how long one may sit on a friend's clock before echoing it */
const isClock = (v: unknown): v is number => isFiniteNum(v) && v >= 0 && v <= 1e15;
const MAX_ECHO_HELD_MS = 60_000;
const MAX_ECHOES = 8;
function validateEcho(raw: unknown): PeerStateWire['echo'] | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > MAX_ECHOES) return null;
  const out: NonNullable<PeerStateWire['echo']> = {};
  for (const [id, v] of entries) {
    if (!isValidId(id) || !Array.isArray(v) || v.length !== 2 || !isClock(v[0]) || !isFiniteNum(v[1]) || v[1] < 0 || v[1] > MAX_ECHO_HELD_MS) return null;
    out[id] = [v[0], v[1]];
  }
  return out;
}

const below = (v: unknown, n: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
const ROULETTE = { tables: 2, seats: 4, chips: 100, stack: 10, kinds: 3, sec: 13 };
const BOX = /^(red|black|odd|even|low|high|dozen[1-3]|column[1-3])$/;
const POCKET = /^(00|[0-9]|[12][0-9]|3[0-6])$/;
/** A box of the layout, or a chip on one number or on the lines between up to six */
const isRouletteSpot = (id: string): boolean => BOX.test(id) || (id.length <= 20 && id.split('-').length <= 6 && id.split('-').every((n) => POCKET.test(n)));
function validateRoulette(raw: unknown): RouletteWire | null {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || !below(r.table, ROULETTE.tables) || !below(r.seat, ROULETTE.seats) || !Array.isArray(r.chips) || r.chips.length > ROULETTE.chips) return null;
  const chips: RouletteWire['chips'] = [];
  let count = 0;
  for (const c of r.chips) {
    if (!Array.isArray(c) || typeof c[0] !== 'string' || !isRouletteSpot(c[0]) || !below(c[1], ROULETTE.kinds)
      || !below(c[2], ROULETTE.chips + 1) || c[2] < 1 || (count += c[2]) > ROULETTE.chips) return null;
    chips.push([c[0], c[1], c[2]]);
  }
  const s = r.spin as Record<string, unknown> | null | undefined;
  const spin = s && isValidId(s.id) && typeof s.pocket === 'string' && POCKET.test(s.pocket) && isFiniteNum(s.sec) && s.sec >= 0 && s.sec <= ROULETTE.sec
    ? { id: s.id, pocket: s.pocket, sec: s.sec } : null;
  const rail = Array.isArray(r.rail) && r.rail.length === ROULETTE.kinds && r.rail.every((n) => below(n, ROULETTE.stack + 1)) ? (r.rail as number[]) : null;
  return { table: r.table, seat: r.seat, ...(rail ? { rail } : {}), chips, ...(spin ? { spin } : {}) };
}

const SLOTS = { machines: 200, bets: 3, stops: 20, sec: 12 };
function validateSlots(raw: unknown): SlotsWire | null {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || !below(r.machine, SLOTS.machines) || !below(r.bet, SLOTS.bets)) return null;
  const s = r.spin as Record<string, unknown> | null | undefined;
  const spin = s && isValidId(s.id) && Array.isArray(s.stops) && s.stops.length === 3 && s.stops.every((n) => below(n, SLOTS.stops)) && isFiniteNum(s.sec) && s.sec >= 0 && s.sec <= SLOTS.sec
    ? { id: s.id, stops: s.stops as [number, number, number], sec: s.sec } : null;
  return { machine: r.machine, bet: r.bet, ...(r.here === true ? { here: true as const } : {}), ...(spin ? { spin } : {}) };
}

const BLACKJACK = { tables: 3, seats: 4, chips: 40, stack: 10, kinds: 3, from: -6, sec: 150 };
function validateBlackjack(raw: unknown): BlackjackWire | null {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || !below(r.table, BLACKJACK.tables) || !below(r.seat, BLACKJACK.seats) || !Array.isArray(r.chips) || r.chips.length > BLACKJACK.chips || !r.chips.every((c) => below(c, BLACKJACK.kinds))) return null;
  const t = r.round as Record<string, unknown> | null | undefined;
  const round = t && isValidId(t.id) && below(t.seed, 2 ** 32) && isFiniteNum(t.sec) && t.sec >= BLACKJACK.from && t.sec <= BLACKJACK.sec
    ? { id: t.id, seed: t.seed, sec: t.sec, ...(isFiniteNum(t.turn) && t.turn >= 0 && t.turn <= BLACKJACK.sec ? { turn: t.turn } : {}) } : null;
  const rail = Array.isArray(r.rail) && r.rail.length === BLACKJACK.kinds && r.rail.every((n) => below(n, BLACKJACK.stack + 1)) ? (r.rail as number[]) : null;
  const moves = typeof r.moves === 'string' && /^[hsd]{0,20}$/.test(r.moves) ? r.moves : null;
  return { table: r.table, seat: r.seat, ...(rail ? { rail } : {}), chips: r.chips as number[], ...(moves === null ? {} : { moves }), ...(round ? { round } : {}) };
}

/** The fields a game may leave out. A bad one is dropped on its own: it only costs a detail, never the player's position. */
function optionalPeerState(p: Record<string, unknown>): Partial<PeerStateWire> {
  const out: Partial<PeerStateWire> = {};
  for (const flag of FLAGS) if (typeof p[flag] === 'boolean') out[flag] = p[flag];
  if (p.activeHideoutId === null || isValidId(p.activeHideoutId)) out.activeHideoutId = p.activeHideoutId;
  if (isValidId(p.heldKind)) out.heldKind = p.heldKind;
  const riding = p.riding as Record<string, unknown> | null | undefined;
  if (riding && isValidId(riding.driverId) && Number.isInteger(riding.seat) && (riding.seat as number) >= 0 && (riding.seat as number) < MAX_SEATS) {
    out.riding = { driverId: riding.driverId, seat: riding.seat as number };
  }
  const radio = validateRadio(p.radio);
  if (radio) out.radio = radio;
  const car = p.car as Record<string, unknown> | null | undefined;
  if (car && isColor(car.color) && isColor(car.accent) && isFiniteNum(car.steer) && Math.abs(car.steer) <= 2) {
    out.car = {
      color: car.color,
      accent: car.accent,
      ram: car.ram === true, ...tyres(car.flats),
      steer: car.steer,
      damaged: car.damaged === true,
      ...carHealth(car.health),
      ...(car.hasCrate === true ? { hasCrate: true } : {}),
      ...carNoise(car),
    };
  }
  const pin = p.pin as Record<string, unknown> | null | undefined;
  if (pin && isFiniteNum(pin.x) && isFiniteNum(pin.z) && Math.abs(pin.x) <= 10_000 && Math.abs(pin.z) <= 10_000) out.pin = { x: pin.x, z: pin.z };
  const parked = validateParked(p.parked);
  if (parked) out.parked = parked;
  const tow = validateTow(p.tow);
  if (tow) out.tow = tow;
  const crack = p.crack as Record<string, unknown> | null | undefined;
  if (crack && isValidId(crack.kind) && Number.isInteger(crack.seed) && (crack.seed as number) >= 0 && (crack.seed as number) < 2 ** 32 && isFiniteNum(crack.sec) && crack.sec >= 0 && crack.sec < 60) {
    out.crack = { kind: crack.kind, seed: crack.seed as number, sec: crack.sec };
  }
  const townCars = validateTownCars(p.townCars);
  if (townCars.length) out.townCars = townCars;
  const maskUp = p.maskUp as Record<string, unknown> | null | undefined;
  if (maskUp && typeof maskUp.to === 'boolean' && isFiniteNum(maskUp.sec) && maskUp.sec >= 0 && maskUp.sec <= MAX_MASK_UP_SEC) out.maskUp = { to: maskUp.to, sec: maskUp.sec };
  const roulette = validateRoulette(p.roulette);
  if (roulette) out.roulette = roulette;
  const slots = validateSlots(p.slots);
  if (slots) out.slots = slots;
  const blackjack = validateBlackjack(p.blackjack);
  if (blackjack) out.blackjack = blackjack;
  if (p.holdingUse === true) out.holdingUse = true;
  if (p.pickingLock === true) out.pickingLock = true;
  if (p.atWires === true) out.atWires = true;
  if (isValidId(p.heist)) out.heist = p.heist;
  if (p.heistHits && typeof p.heistHits === 'object') {
    const hits = Object.entries(p.heistHits).slice(0, MAX_HEIST_HITS).filter(([id, sec]) => isValidId(id) && isFiniteNum(sec) && sec > 0 && sec <= MAX_LOCKDOWN_SEC);
    if (hits.length) out.heistHits = Object.fromEntries(hits);
  }
  if (p.cctv && typeof p.cctv === 'object') {
    const marks = Object.entries(p.cctv).slice(0, MAX_CAMERA_MARKS).filter(([id, until]) => isValidId(id) && isFiniteNum(until) && until > 0 && until < MAX_TOWN_SEC);
    if (marks.length) out.cctv = Object.fromEntries(marks);
  }
  const searched = p.searched as Record<string, unknown> | null | undefined;
  if (searched && isCount(searched.week) && Array.isArray(searched.ids)) {
    const ids = searched.ids.slice(0, MAX_SEARCHED).filter(isValidId);
    if (ids.length) out.searched = { week: searched.week, ids };
  }
  if (Array.isArray(p.fallen) && p.fallen.length === FALLEN_JOINTS * 3 && p.fallen.every((v) => Number.isInteger(v) && Math.abs(v) <= MAX_FALLEN_CM)) {
    out.fallen = [...p.fallen];
    const critical = p.critical as Record<string, unknown> | null | undefined;
    if (critical && Number.isInteger(critical.left) && (critical.left as number) >= 0 && (critical.left as number) <= MAX_BLEED_SEC) {
      const { cuffs } = critical;
      out.critical = { left: critical.left as number, ...(isFiniteNum(cuffs) && cuffs >= 0 && cuffs <= 1 ? { cuffs } : {}) };
    }
  }
  if (isClock(p.sent)) out.sent = p.sent;
  const echo = validateEcho(p.echo);
  if (echo) out.echo = echo;
  const police = Array.isArray(p.police) ? p.police.slice(0, MAX_CRUISERS).flatMap((c) => validateCruiser(c) ?? []) : [];
  if (police.length) out.police = police;
  const ids = new Set<string>();
  const officers = Array.isArray(p.officers) ? p.officers.slice(0, MAX_OFFICERS).flatMap((o) => {
    const ok = validateOfficer(o);
    if (!ok || ids.has(ok.id)) return [];
    ids.add(ok.id);
    return [ok];
  }) : [];
  if (officers.length) out.officers = officers;
  const laid = new Set<string>();
  const roadblocks = Array.isArray(p.roadblocks) ? p.roadblocks.slice(0, MAX_ROADBLOCKS).flatMap((r) => {
    const ok = validateRoadblock(r);
    if (!ok || laid.has(ok.id)) return [];
    laid.add(ok.id);
    return [ok];
  }) : [];
  if (roadblocks.length) out.roadblocks = roadblocks;
  const heli = validateHelicopter(p.heli);
  if (heli) out.heli = heli;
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

const isVec = (v: unknown, most: number): v is Vec3Wire => {
  const p = v as Vec3Wire | null | undefined;
  return !!p && [p.x, p.y, p.z].every((n) => isFiniteNum(n) && Math.abs(n) <= most);
};
const isRounds = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9999;

/** The longest a seized duffel lies in town, and the most in one */
const MAX_BAG_SEC = 300;
const MAX_BAG_GOODS = 24;

function validateHeistLoot(raw: unknown): HeistLootWire | null {
  const l = raw as HeistLootWire | null | undefined;
  if (!l || !isValidId(l.heist) || !isFiniteNum(l.epoch) || !isFiniteNum(l.visit) || !isFiniteNum(l.loot)) return null;
  return { heist: l.heist, epoch: l.epoch, visit: l.visit, loot: l.loot, ...(l.rang === true ? { rang: true } : {}) };
}

function validateBag(raw: unknown): SeizedBagWire | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (!isFiniteNum(b.leftSec) || b.leftSec < 0 || b.leftSec > MAX_BAG_SEC || !isValidId(b.by) || !isNonEmptyStr(b.byName, 64)) return null;
  if (!Array.isArray(b.goods) || !b.goods.length || b.goods.length > MAX_BAG_GOODS) return null;
  const goods: SeizedBagWire['goods'] = [];
  for (const g of b.goods as Record<string, unknown>[]) {
    if (!g || typeof g !== 'object' || !isValidId(g.kind) || !isNonEmptyStr(g.label, 64) || !isFiniteNum(g.value) || g.value < 0 || g.value > MAX_LOOT_VALUE) return null;
    const heistLoot = validateHeistLoot(g.heistLoot);
    goods.push({
      kind: g.kind, label: g.label, value: g.value,
      ...(isRounds(g.ammo) ? { ammo: g.ammo } : {}),
      ...(isRounds(g.spareAmmo) ? { spareAmmo: g.spareAmmo } : {}),
      ...(g.suppressor === 'fitted' || g.suppressor === 'off' ? { suppressor: g.suppressor } : {}),
      ...(heistLoot && { heistLoot }),
    });
  }
  return { leftSec: b.leftSec, by: b.by, byName: b.byName, goods };
}

function validateLoot(raw: unknown): LootWire | null {
  if (!raw || typeof raw !== 'object') return null;
  const i = raw as Record<string, unknown>;
  if (!isValidId(i.id) || !isValidId(i.kind) || !isNonEmptyStr(i.label, 64)) return null;
  if (!isFiniteNum(i.value) || i.value < 0 || i.value > MAX_LOOT_VALUE || !isFiniteNum(i.yaw)) return null;
  if (!isVec(i.pos, 10_000) || !isVec(i.vel, 250)) return null;
  const bag = i.bag === undefined ? null : validateBag(i.bag);
  if (i.bag !== undefined && !bag) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  return {
    ...(bag ? { bag } : {}),
    id: i.id, kind: i.kind, label: i.label, value: i.value, pos: vec(i.pos), vel: vec(i.vel), yaw: i.yaw,
    ...(isRounds(i.ammo) ? { ammo: i.ammo } : {}),
    ...(isRounds(i.spareAmmo) ? { spareAmmo: i.spareAmmo } : {}),
    ...(i.suppressor === 'fitted' || i.suppressor === 'off' ? { suppressor: i.suppressor } : {}),
    ...(isRounds(i.trashCount) ? { trashCount: i.trashCount } : {}),
  };
}

/** A shot that hits nothing ends beyond the edge of the map */
const MAX_SHOT_REACH = 11_000;
const MAX_PELLETS = 16;

function validateShot(raw: unknown): ShotWire | null {
  const s = raw as Record<string, unknown> | null | undefined;
  if (!s || !isValidId(s.gun) || typeof s.suppressed !== 'boolean' || !isVec(s.from, 10_000)) return null;
  if (!Array.isArray(s.hits) || !s.hits.length || s.hits.length > MAX_PELLETS) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  const hits: ShotWire['hits'] = [];
  for (const hit of s.hits) {
    if (!isVec(hit?.to, MAX_SHOT_REACH)) return null;
    const peer = isValidId(hit.peer) ? { peer: hit.peer, ...(hit.car === true ? { car: true, ...(within(hit.driver, 0, 1) ? { driver: hit.driver } : {}) } : {}) } : {};
    const traffic = Number.isInteger(hit.traffic) && hit.traffic >= 0 && hit.traffic <= TRAFFIC_MOST[0] ? { traffic: hit.traffic as number } : {};
    const town = isMapId(hit.town) ? { town: hit.town } : {};
    // one bullet, one car
    const whose = [peer, traffic, town].find((w) => Object.keys(w).length) ?? {};
    hits.push({ to: vec(hit.to), solid: hit.solid === true, ...whose });
  }
  return { gun: s.gun, suppressed: s.suppressed, from: vec(s.from), hits };
}

/** The crowd (#663): 50 people, with room for the new ones who replace the dead */
const MAX_CROWD = 120;
const MAX_CROWD_EVENTS = 32;
/** Person rows: 11 numbers, or 11 + 45 for a limp body (src/game/sim/sharedCrowd.ts) */
const CROWD_ROW = [11, 56];
const isWhole = (v: unknown, most: number): v is number => Number.isInteger(v) && Math.abs(v as number) <= most;
const isRows = (v: unknown, max: number, ok: (row: unknown[]) => boolean): v is number[][] =>
  Array.isArray(v) && v.length <= max && v.every((row) => Array.isArray(row) && ok(row));

function validateCrowd(raw: unknown): CrowdWire | null {
  const c = raw as Record<string, unknown> | null | undefined;
  if (!c || !isFiniteNum(c.age) || c.age < 0 || c.age > 1e9) return null;
  // cm across the map, and joints from the ground under their person: a body can be thrown high, or land on a roof
  const person = (row: unknown[]) => CROWD_ROW.includes(row.length) && Number.isInteger(row[0]) && (row[0] as number) >= 0
    && row.every((n, i) => isWhole(n, i < 11 ? 2_000_000 : 10_000));
  const event = (row: unknown[]) => row.length === 6 && row.every((n) => isWhole(n, 2_000_000));
  if (!isRows(c.people, MAX_CROWD, person) || !isRows(c.events, MAX_CROWD_EVENTS, event)) return null;
  return { age: c.age, people: c.people, events: c.events };
}

function validateCrowdHit(raw: unknown): CrowdHitWire | null {
  const h = raw as Record<string, unknown> | null | undefined;
  if (!h || !isWhole(h.id, 1e9) || (h.id as number) < 0 || !isValidId(h.source) || !isVec(h.at, 10) || !isVec(h.dv, 100)) return null;
  if (!isFiniteNum(h.damage) || h.damage < 0 || h.damage > 1000 || typeof h.knockdown !== 'boolean') return null;
  if (h.struck !== undefined && (!isFiniteNum(h.struck) || h.struck < 0 || h.struck > 200)) return null;
  if (h.radius !== undefined && (!isFiniteNum(h.radius) || h.radius <= 0 || h.radius > 5)) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  return { id: h.id as number, source: h.source, at: vec(h.at), dv: vec(h.dv), damage: h.damage, knockdown: h.knockdown,
    ...(h.struck !== undefined ? { struck: h.struck as number } : {}), ...(h.radius !== undefined ? { radius: h.radius as number } : {}) };
}

function validateCrowdAct(raw: unknown): CrowdActWire | null {
  const a = raw as Record<string, unknown> | null | undefined;
  if (!a || (a.act !== 'hold' && a.act !== 'release' && a.act !== 'rob') || !isWhole(a.id, 1e9) || (a.id as number) < 0 || !isVec(a.from, 10_000)) return null;
  const { x, y, z } = a.from as Vec3Wire;
  return { act: a.act, id: a.id as number, from: { x, y, z } };
}

/** OTIS elevators (#779). The server has no map, so it checks the shape: a lift id, and a stop index a tower could have. */
const LIFT_ID_RE = /^lift_[a-z0-9_]{1,60}$/;
const MAX_LIFTS = 32;
const MAX_LIFT_STOPS = 16;
const isStop = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MAX_LIFT_STOPS;
const isLiftId = (v: unknown): v is string => typeof v === 'string' && LIFT_ID_RE.test(v);

function validateElevatorCall(raw: unknown): ElevatorCallWire | null {
  const c = raw as Record<string, unknown> | null | undefined;
  if (!c || !isLiftId(c.id) || !isStop(c.from) || !isStop(c.to) || c.from === c.to) return null;
  return { id: c.id, from: c.from, to: c.to };
}

function validateElevators(raw: unknown): ElevatorsWire | null {
  const w = raw as Record<string, unknown> | null | undefined;
  if (!w || !isFiniteNum(w.age) || w.age < 0 || w.age > 1e9 || !Array.isArray(w.lifts) || w.lifts.length > MAX_LIFTS) return null;
  const lifts: ElevatorLiftWire[] = [];
  for (const raw of w.lifts as unknown[]) {
    const l = raw as Record<string, unknown> | null | undefined;
    if (!l || !isLiftId(l.id) || lifts.some((o) => o.id === l.id)) return null;
    const { locked } = l;
    if (locked !== undefined && (!Array.isArray(locked) || locked.length > MAX_LIFT_STOPS || !locked.every(isStop))) return null;
    const r = l.ride;
    if (r !== undefined) {
      if (!Array.isArray(r) || r.length !== 5 || !isStop(r[0]) || !isStop(r[1]) || r[0] === r[1]) return null;
      if (!Number.isInteger(r[2]) || r[2] < 0 || r[2] > 2 || !Number.isInteger(r[3]) || r[3] < 0 || r[3] > 60_000) return null;
      if (!Number.isInteger(r[4]) || r[4] < 1 || r[4] > 1e9) return null;
    }
    lifts.push({ id: l.id, ...(r ? { ride: [...r] as ElevatorLiftWire['ride'] } : {}), ...(locked ? { locked: [...locked] as number[] } : {}) });
  }
  return { age: w.age, lifts };
}

/** Civilian traffic (#764): 15 cars, 25 at the most a game is asked for, and room to spare */
const MAX_TRAFFIC = 40;
/** id, lane, exit, s, speed, flags, lane changed to (+1), where the change began, horn time, two crossings held (+1), room ahead */
const TRAFFIC_ROW = 12;
/** The largest each field may be: lanes and crossings by index, distances in cm, speed in cm/s, horn time in 0.1 s */
const TRAFFIC_MOST = [9_999, 99_999, 63, 1_000_000, 5_000, 7, 99_999, 1_000_000, 99_999, 99_999, 99_999, 10_000];

function validateTraffic(raw: unknown): TrafficWire | null {
  const t = raw as Record<string, unknown> | null | undefined;
  if (!t || !isFiniteNum(t.age) || t.age < 0 || t.age > 1e9 || !Array.isArray(t.cars) || t.cars.length > MAX_TRAFFIC) return null;
  const ids = new Set<number>();
  for (const row of t.cars) {
    if (!Array.isArray(row) || row.length !== TRAFFIC_ROW) return null;
    if (!row.every((n, i) => Number.isInteger(n) && n >= 0 && n <= TRAFFIC_MOST[i])) return null;
    if (ids.has(row[0])) return null;
    ids.add(row[0]);
  }
  if (t.hurt === undefined) return { age: t.age, cars: (t.cars as number[][]).map((row) => [...row]) };
  if (!Array.isArray(t.hurt) || t.hurt.length > MAX_TRAFFIC) return null;
  const hurt = new Set<number>();
  for (const row of t.hurt) {
    if (!Array.isArray(row) || row.length !== 2 || !row.every((n) => Number.isInteger(n) && n >= 0)) return null;
    if (!ids.has(row[0]) || hurt.has(row[0]) || row[1] > MAX_CAR_HEALTH * 100) return null;
    hurt.add(row[0]);
  }
  return { age: t.age, cars: (t.cars as number[][]).map((row) => [...row]), hurt: (t.hurt as number[][]).map((row) => [...row]) };
}

function validateTrafficBump(raw: unknown): TrafficBumpWire | null {
  const b = raw as Record<string, unknown> | null | undefined;
  if (!b || !Number.isInteger(b.id) || (b.id as number) < 0 || (b.id as number) > TRAFFIC_MOST[0] || !isVec(b.at, 10_000)) return null;
  if (!isFiniteNum(b.speed) || b.speed < 0 || b.speed > 100) return null;
  const { x, y, z } = b.at;
  return { id: b.id as number, at: { x, y, z }, speed: b.speed };
}

/** Knocked street props (#141): more than the map has */
export const MAX_KNOCKED_PROPS = 1000;
const MAX_PROP_DOWN_SEC = 600;
/** Far beyond what the tumble allows (m/s and rad/s) */
const MAX_PROP_SPEED = 1000;

function validateProp(raw: unknown): PropWire | null {
  const p = raw as Record<string, unknown> | null | undefined;
  if (!p || !isMapId(p.id) || !isFiniteNum(p.remainingSec) || p.remainingSec < 0 || p.remainingSec > MAX_PROP_DOWN_SEC) return null;
  if (!isVec(p.pos, 10_000) || !isVec(p.vel, MAX_PROP_SPEED) || !isVec(p.ang, MAX_PROP_SPEED) || typeof p.asleep !== 'boolean') return null;
  const q = p.q as PropWire['q'] | null | undefined;
  if (!q || ![q.w, q.x, q.y, q.z].every(isFiniteNum) || Math.abs(Math.hypot(q.w, q.x, q.y, q.z) - 1) > 0.01) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  return { id: p.id, remainingSec: p.remainingSec, pos: vec(p.pos), vel: vec(p.vel), q: { w: q.w, x: q.x, y: q.y, z: q.z }, ang: vec(p.ang), asleep: p.asleep };
}

/** Numbers a player's messages so a copy that arrives twice is shown once */
const isSeq = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isVisit = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_TILL_VISIT;

function validateTills(raw: unknown): TillsWire | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const all = Object.entries(raw as Record<string, Record<string, unknown> | null>);
  if (all.length > MAX_TILLS) return null;
  const tills: TillsWire = {};
  for (const [id, t] of all) {
    if (!isValidId(id) || !t || !isFiniteNum(t.readyIn) || t.readyIn < 0 || t.readyIn > MAX_TILL_SEC || !isVisit(t.visit)) return null;
    tills[id] = { readyIn: t.readyIn, visit: t.visit, ...(isValidId(t.by) ? { by: t.by } : {}) };
  }
  return tills;
}

const STORE_ACTS = new Set(['smash', 'small', 'tray', 'fit', 'fix', 'safe', 'lid', 'snip', 'jam', 'drop', 'bag', 'cover', 'tie', 'hurt', 'noise']);
const VAULT_ACTS = new Set(['lift', 'open', 'fitOuter', 'fitGate', 'fix', 'lid', 'snip', 'jam', 'chain', 'release', 'called', 'take', 'drop', 'bag', 'cover', 'tie', 'hurt', 'noise']);
const VAULTS = new Set(['casino', 'lockup']);

/** Faster than any vehicle closes on another (m/s) */
export const MAX_RAM_SPEED = 150;

function validateCarRam(raw: unknown): CarRamWire | null {
  const r = raw as Record<string, unknown> | null | undefined;
  if (!r || !isValidId(r.peer) || !isFiniteNum(r.speed) || r.speed <= 0 || r.speed > MAX_RAM_SPEED || !isVec(r.at, 10_000)) return null;
  const { x, y, z } = r.at;
  return { peer: r.peer, speed: r.speed, at: { x, y, z } };
}

/** What a gang member's bullet costs a person (HP) */
const MAX_BOT_BULLET = 14;
function validateBotBullet(raw: unknown): BotBulletWire | null {
  const b = raw as Record<string, unknown> | null | undefined;
  if (!b || !isVec(b.from, 10_000) || !isVec(b.to, 10_000)) return null;
  const vec = ({ x, y, z }: Vec3Wire) => ({ x, y, z });
  const ends = { from: vec(b.from), to: vec(b.to) };
  if (b.peer === undefined) return isWhole(b.traffic, TRAFFIC_MOST[0]) && b.traffic >= 0 && b.cop === undefined ? { ...ends, traffic: b.traffic } : null;
  if (!isValidId(b.peer) || b.traffic !== undefined || (b.cop !== undefined && !isMapId(b.cop))) return null;
  return { ...ends, peer: b.peer, ...(b.cop === undefined ? (within(b.driver, 0, MAX_BOT_BULLET) ? { driver: b.driver } : {}) : { cop: b.cop }) };
}

const MAX_STORE_BYTES = 16_000;
const MAX_LOOT = 50_000;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function validateStoreAct(raw: unknown, known = STORE_ACTS): StoreActWire | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a !== 'object' || typeof a.do !== 'string' || !known.has(a.do)) return null;
  const out: StoreActWire = { do: a.do };
  if (a.i !== undefined) {
    if (!isCount(a.i)) return null;
    out.i = a.i;
  }
  if (a.npc !== undefined) {
    if (!isValidId(a.npc)) return null;
    out.npc = a.npc;
  }
  if (a.value !== undefined) {
    if (!isFiniteNum(a.value) || a.value < 0 || a.value > MAX_LOOT) return null;
    out.value = a.value;
  }
  if (a.pos !== undefined) {
    const p = a.pos as Record<string, unknown> | null;
    if (!p || !isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.z)) return null;
    out.pos = { x: p.x, y: p.y, z: p.z };
  }
  return out;
}

const DOOR_WAYS = new Set(['open', 'shut', 'ajar']);
const isBore = (raw: unknown): raw is Record<string, unknown> => {
  const d = raw as Record<string, unknown> | null;
  return d !== null && typeof d === 'object' && isFiniteNum(d.drilled) && Array.isArray(d.jams);
};
const isDrill = (raw: unknown) => raw === null || ['outer', 'gate'].includes((raw as { on?: string } | undefined)?.on ?? '');

/** The lists every game reads, so a bad state can't crash the friends it is passed on to */
function isVaultState(raw: unknown): raw is VaultWire {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !VAULTS.has(s.id) || !isCount(s.epoch) || !isCount(s.visit) || !isCount(s.rev) || !isFiniteNum(s.closed)) return false;
  const alarm = s.alarm as Record<string, unknown> | null, plan = s.plan as Record<string, unknown> | null;
  return Array.isArray(s.taken) && s.taken.length === VAULT_BAGS && Array.isArray(plan?.shelves) && Array.isArray(s.bags) && Array.isArray(s.crew) && Array.isArray(s.grants)
    && Boolean(alarm?.run) && isBore(s.gate) && (s.outer === null || (isBore(s.outer) && DOOR_WAYS.has(s.outer.way as string))) && isDrill(s.drill) && JSON.stringify(s).length <= MAX_STORE_BYTES;
}

function isStoreState(raw: unknown): raw is StoreWire {
  const s = raw as Record<string, unknown> | null;
  if (!s || typeof s !== 'object' || !isCount(s.epoch) || !isCount(s.visit) || !isCount(s.rev) || !isFiniteNum(s.closed)) return false;
  const alarm = s.alarm as Record<string, unknown> | null, safe = s.safe as Record<string, unknown> | null;
  return Array.isArray(s.cases) && s.cases.length === 6 && Array.isArray(s.bags) && Array.isArray(s.crew) && Array.isArray(s.grants)
    && isCount(s.box) && s.box < 5 && Boolean(alarm?.run) && Array.isArray(safe?.jams) && JSON.stringify(s).length <= MAX_STORE_BYTES;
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
    case 'pause':
      return { ok: true, msg: { type: 'pause', on: m.on === true } };
    case 'placed': {
      if (!Array.isArray(m.items) || m.items.length > MAX_PLACED) return { ok: false, error: 'invalid_placed' };
      const items: PlacedWire[] = [];
      for (const p of m.items as Record<string, unknown>[]) {
        if (!p || !isValidId(p.id) || !isValidId(p.hideoutId) || !isValidId(p.kind) || !isVec(p, 10_000) || !isFiniteNum(p.yaw)) return { ok: false, error: 'invalid_placed' };
        items.push({ id: p.id, hideoutId: p.hideoutId, kind: p.kind, x: p.x as number, y: p.y as number, z: p.z as number, yaw: p.yaw });
      }
      return { ok: true, msg: { type: 'placed', items } };
    }
    case 'shot': {
      const shot = validateShot(m.shot);
      return shot ? { ok: true, msg: { type: 'shot', shot } } : { ok: false, error: 'invalid_shot' };
    }
    case 'car_ram': {
      const ram = validateCarRam(m.ram);
      return ram ? { ok: true, msg: { type: 'car_ram', ram } } : { ok: false, error: 'invalid_car_ram' };
    }
    case 'bot_bullet': {
      const bullet = validateBotBullet(m.bullet);
      return bullet ? { ok: true, msg: { type: 'bot_bullet', bullet } } : { ok: false, error: 'invalid_bot_bullet' };
    }
    case 'crowd': {
      const crowd = validateCrowd(m.crowd);
      return crowd ? { ok: true, msg: { type: 'crowd', crowd } } : { ok: false, error: 'invalid_crowd' };
    }
    case 'crowd_hit': {
      const hit = validateCrowdHit(m.hit);
      return hit ? { ok: true, msg: { type: 'crowd_hit', hit } } : { ok: false, error: 'invalid_crowd_hit' };
    }
    case 'crowd_act': {
      const act = validateCrowdAct(m.act);
      return act ? { ok: true, msg: { type: 'crowd_act', act } } : { ok: false, error: 'invalid_crowd_act' };
    }
    case 'cop_hit': {
      const hit = validateCopHit(m.hit);
      return hit ? { ok: true, msg: { type: 'cop_hit', hit } } : { ok: false, error: 'invalid_cop_hit' };
    }
    case 'officer_hit': {
      const hit = validateOfficerHit(m.hit);
      return hit ? { ok: true, msg: { type: 'officer_hit', hit } } : { ok: false, error: 'invalid_officer_hit' };
    }
    case 'elevators': {
      const lifts = validateElevators(m.lifts);
      return lifts ? { ok: true, msg: { type: 'elevators', lifts } } : { ok: false, error: 'invalid_elevators' };
    }
    case 'elevator_call': {
      const call = validateElevatorCall(m.call);
      return call ? { ok: true, msg: { type: 'elevator_call', call } } : { ok: false, error: 'invalid_elevator_call' };
    }
    case 'traffic': {
      const traffic = validateTraffic(m.traffic);
      return traffic ? { ok: true, msg: { type: 'traffic', traffic } } : { ok: false, error: 'invalid_traffic' };
    }
    case 'traffic_bump': {
      const bump = validateTrafficBump(m.bump);
      return bump ? { ok: true, msg: { type: 'traffic_bump', bump } } : { ok: false, error: 'invalid_traffic_bump' };
    }
    case 'bridge_smashed': {
      if (!isValidId(m.bridgeId)) return { ok: false, error: 'invalid_bridge_id' };
      return { ok: true, msg: { type: 'bridge_smashed', bridgeId: m.bridgeId } };
    }
    case 'radio': {
      if (!isValidId(m.driverId) || !isValidId(m.setting)) return { ok: false, error: 'invalid_radio' };
      return { ok: true, msg: { type: 'radio', driverId: m.driverId, setting: m.setting } };
    }
    case 'coop_drop': {
      if (!isValidId(m.driverId)) return { ok: false, error: 'invalid_coop_drop' };
      return { ok: true, msg: { type: 'coop_drop', driverId: m.driverId } };
    }
    case 'coop_payout': {
      if (!isValidId(m.toPeerId) || !isFiniteNum(m.amount) || m.amount <= 0 || m.amount > 50000) {
        return { ok: false, error: 'invalid_coop_payout' };
      }
      if (m.currency !== 'clean' && m.currency !== 'dirty') return { ok: false, error: 'invalid_coop_payout' };
      const label = typeof m.label === 'string' ? m.label.slice(0, 80) : 'crew assist';
      return { ok: true, msg: { type: 'coop_payout', toPeerId: m.toPeerId, amount: Math.round(m.amount), currency: m.currency, label } };
    }
    case 'help_up': {
      if (!isValidId(m.to)) return { ok: false, error: 'invalid_help_up' };
      return { ok: true, msg: { type: 'help_up', to: m.to } };
    }
    case 'lock_noise':
      return m.kind === 'scrape' || m.kind === 'clatter' ? { ok: true, msg: { type: 'lock_noise', kind: m.kind } } : { ok: false, error: 'invalid_lock_noise' };
    case 'spotted': {
      if (!isValidId(m.to) || typeof m.level !== 'number' || !Number.isInteger(m.level) || m.level < 1 || m.level > 5) return { ok: false, error: 'invalid_spotted' };
      return { ok: true, msg: { type: 'spotted', to: m.to, level: m.level } };
    }
    case 'break_out': {
      if (!isValidId(m.to)) return { ok: false, error: 'invalid_break_out' };
      return { ok: true, msg: { type: 'break_out', to: m.to } };
    }
    case 'litter_help': {
      if (!isValidId(m.to) || !isMapId(m.litter)) return { ok: false, error: 'invalid_litter_help' };
      return { ok: true, msg: { type: 'litter_help', to: m.to, litter: m.litter } };
    }
    case 'glass': {
      if (!Array.isArray(m.ids) || m.ids.length === 0 || m.ids.length > MAX_BROKEN_GLASS) {
        return { ok: false, error: 'invalid_glass_ids' };
      }
      const ids: string[] = [];
      for (const id of m.ids) {
        if (!isMapId(id)) return { ok: false, error: 'invalid_glass_id' };
        ids.push(id);
      }
      return { ok: true, msg: { type: 'glass', ids } };
    }
    case 'props': {
      if (!Array.isArray(m.props) || m.props.length === 0 || m.props.length > PROPS_A_MESSAGE) return { ok: false, error: 'invalid_props' };
      const props: PropWire[] = [];
      for (const raw of m.props) {
        const prop = validateProp(raw);
        if (!prop) return { ok: false, error: 'invalid_prop' };
        props.push(prop);
      }
      return { ok: true, msg: { type: 'props', props } };
    }
    case 'props_up': {
      if (!Array.isArray(m.ids) || m.ids.length === 0 || m.ids.length > MAX_KNOCKED_PROPS || !m.ids.every(isMapId)) return { ok: false, error: 'invalid_prop_ids' };
      return { ok: true, msg: { type: 'props_up', ids: [...m.ids] } };
    }
    case 'store_act': {
      const act = validateStoreAct(m.act);
      return act ? { ok: true, msg: { type: 'store_act', act } } : { ok: false, error: 'invalid_store_act' };
    }
    case 'vault_act': {
      const act = validateStoreAct(m.act, VAULT_ACTS);
      return act && typeof m.heist === 'string' && VAULTS.has(m.heist) ? { ok: true, msg: { type: 'vault_act', heist: m.heist, act } } : { ok: false, error: 'invalid_vault_act' };
    }
    case 'vault': {
      if (!isVaultState(m.state)) return { ok: false, error: 'invalid_vault' };
      if (m.forPeer !== undefined && !isValidId(m.forPeer)) return { ok: false, error: 'invalid_peer_id' };
      return { ok: true, msg: { type: 'vault', state: m.state, ...(m.forPeer === undefined ? {} : { forPeer: m.forPeer }) } };
    }
    case 'store': {
      if (!isStoreState(m.state)) return { ok: false, error: 'invalid_store' };
      if (m.forPeer !== undefined && !isValidId(m.forPeer)) return { ok: false, error: 'invalid_peer_id' };
      return { ok: true, msg: { type: 'store', state: m.state, ...(m.forPeer === undefined ? {} : { forPeer: m.forPeer }) } };
    }
    case 'chat_event': {
      if (!isNonEmptyStr(m.text, MAX_CHAT_LEN)) return { ok: false, error: 'invalid_chat_text' };
      return { ok: true, msg: { type: 'chat_event', text: m.text.trim() } };
    }
    case 'crew_say': {
      // a typed line: printable, one line, and short enough for the event log
      if (!isNonEmptyStr(m.text, CREW_SAY_MAX) || /[\u0000-\u001f\u007f\u2028\u2029]/.test(m.text) || !isSeq(m.n)) return { ok: false, error: 'invalid_crew_say' };
      return { ok: true, msg: { type: 'crew_say', text: m.text.trim(), n: m.n } };
    }
    case 'crew_ping': {
      const call = CREW_CALLS.find((c) => c === m.call);
      if (!call || !isVec(m.at, 10_000) || !isSeq(m.n)) return { ok: false, error: 'invalid_crew_ping' };
      return { ok: true, msg: { type: 'crew_ping', call, at: { x: m.at.x, y: m.at.y, z: m.at.z }, n: m.n } };
    }
    case 'till_claim': {
      if (!isValidId(m.shopId) || !isVisit(m.visit)) return { ok: false, error: 'invalid_till' };
      return { ok: true, msg: { type: 'till_claim', shopId: m.shopId, visit: m.visit } };
    }
    case 'tills': {
      const tills = validateTills(m.tills);
      return tills ? { ok: true, msg: { type: 'tills', tills } } : { ok: false, error: 'invalid_till' };
    }
    case 'save_career': {
      if (typeof m.careerJson !== 'string' || m.careerJson.length === 0 || m.careerJson.length > MAX_CAREER_BYTES) {
        return { ok: false, error: 'invalid_career_json' };
      }
      return { ok: true, msg: { type: 'save_career', careerJson: m.careerJson } };
    }
    case 'loot_drop': {
      const item = validateLoot(m.item);
      return item ? { ok: true, msg: { type: 'loot_drop', item } } : { ok: false, error: 'invalid_loot' };
    }
    case 'loot_take': {
      if (!isValidId(m.id) || typeof m.keep !== 'boolean') return { ok: false, error: 'invalid_loot' };
      return { ok: true, msg: { type: 'loot_take', id: m.id, keep: m.keep } };
    }
    case 'loot_got': {
      if (!isValidId(m.id)) return { ok: false, error: 'invalid_loot' };
      return { ok: true, msg: { type: 'loot_got', id: m.id } };
    }
    case 'cash_give': {
      const g = m.gift as Record<string, unknown> | null;
      if (!g || typeof g !== 'object' || !isValidId(g.id) || !isValidId(g.to) || typeof g.dirty !== 'boolean') return { ok: false, error: 'invalid_cash' };
      if (typeof g.amount !== 'number' || !Number.isInteger(g.amount) || g.amount < 1 || g.amount > MAX_CASH_GIFT) return { ok: false, error: 'invalid_cash' };
      return { ok: true, msg: { type: 'cash_give', gift: { id: g.id, to: g.to, amount: g.amount, dirty: g.dirty } } };
    }
    case 'cash_got': {
      if (!isValidId(m.id)) return { ok: false, error: 'invalid_cash' };
      return { ok: true, msg: { type: 'cash_got', id: m.id } };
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
