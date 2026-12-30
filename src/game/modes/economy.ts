import { deliveryPay } from '../data/curfew';
import { FISH, FISH_IDS, type FishId } from '../data/fishConfig';
import { activeEssential, isBed, isEssential, stashRoom } from '../data/essentials';
import { freeSlot, hirePrice, newContract } from '../data/fleetConfig';
import { HEAT } from '../data/heatRules';
import { supplyMultiplier } from '../sim/townSupply';
import { isGun } from '../data/gunConfig';
import { isPrinter, ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { FRONT_DAILY_LAUNDER_CAP, cashInFrontSafe, cashInFrontSafes, launderSecLeft, launderTimeLeft, putInFrontSafe, returnLostFrontSafes, seizeFrontSafe, tickFrontSafes } from './frontSafe';
import { mendCareer, MOST } from './saveGuard';
import { resetPrinterDay, tickPrinters } from './printers';
import { tickRatPens } from './ratPens';
import { FREIGHT_JOBS, REAL_ESTATE_TIERS, WORK_WEEK_RENT } from '../data/economyConfig';
import { hiddenRoom, getHideoutListing, type HideoutListing } from '../data/hideoutCatalog';
import { findPlacement } from '../data/sites';
import type { FleetContract, BuildingDef, CareerEconomyState, CityConfig, ItemKind, UtilityToolId } from '../data/types';

export const SAVE_SCHEMA_VERSION = 2;
const STORAGE_KEY = 'harbor_heat_save_v1';
const careerStorageKeys = new WeakMap<CareerEconomyState, string>();
const ephemeralCareers = new WeakSet<CareerEconomyState>();
/** New careers that replaced a save nobody could read, and whether a copy of that save was kept */
const unreadableSaves = new WeakMap<CareerEconomyState, { kept: boolean }>();
export const replacedSave = (state: CareerEconomyState): { kept: boolean } | undefined => unreadableSaves.get(state);

/** Puts the running game into every save of its career (sim/savedSession.ts). `hold` is true in the middle of a step. */
export interface SessionWriter {
  hold(): boolean;
  capture(): object | undefined;
}
const sessionWriters = new WeakMap<CareerEconomyState, SessionWriter>();
/** Saves that were loaded with a session in them, as they were before logging in changed anything */
const suspendedSaves = new WeakMap<CareerEconomyState, string>();

export function writeSessionWith(state: CareerEconomyState, writer: SessionWriter): void {
  sessionWriters.set(state, writer);
}

/** The career and session this career was loaded from, untouched by login; null when the save has no session */
export function readSuspendedSave(state: CareerEconomyState): { career: CareerEconomyState; session: unknown } | null {
  const raw = suspendedSaves.get(state);
  if (!raw) return null;
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const career = { ...migrateCareerSave(parsed, state.bayIndex), bayIndex: state.bayIndex };
  careerStorageKeys.set(career, careerStorageKeys.get(state) ?? STORAGE_KEY);
  return { career, session: parsed.session };
}
/** Saves written before the Harbor Heat '86 rename; read once so nobody loses progress. */
const LEGACY_STORAGE_KEY = 'chrome_harbor_sandbox_v1';

/** The browser's storage; null when there is none, or when the browser blocks it (then even looking at it throws) */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Mark a non-local player session's career so saveCareerToStorage never writes it to localStorage. */
export function markEphemeralCareer(state: CareerEconomyState): void {
  ephemeralCareers.add(state);
}

export function createInitialCareerState(bayIndex = 1): CareerEconomyState {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    nextIdSeq: 0,
    week: 1,
    day: 1,
    lastWeekSummary: null,
    dayTimeSec: 0,
    dayLengthSec: 360, // 6 minutes of active City time per day (paused in Outskirts!)
    clockPausedInOutskirts: true,
    cleanCash: 4500, // Wallet: clean cash on you
    bankCash: 0,
    dirtyCash: 5000, // dirty cash on you
    hideoutDirtyCash: 0,
    safeDirtyCash: 0,
    starterBedGranted: false,
    restedSec: 0,
    restedTier: 0,
    launderedTodayByFront: {},
    frontSafes: {},
    loanSharkDebt: 0,
    dailyRent: WORK_WEEK_RENT[1],
    realEstateTier: 1,
    ownedHideoutIds: [],
    activeHideoutId: null,
    placedHideoutItems: [],
    placeableInventory: [],
    catches: [],
    fishRecords: {},
    storedGear: [],
    loosePrinters: [],
    guns: null,
    utilityBelt: { mask: true, lockpick: true, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
    storedRoadCars: {},
    roadKey: 'spawn_player_sedan',
    vehicleCondition: {},
    ownedFrontIds: [],
    powerCapacity: REAL_ESTATE_TIERS[1].powerCap,
    powerUsed: 0,
    aiFleetCount: 0,
    fleetContracts: [],
    phoneApps: [],
    heat: 0,
    exposure: 0,
    exposureRaisedToday: false,
    hiddenItems: [],
    hideoutRaidAtSec: null,
    heatClearTimer: 0,
    bustedTimer: 0,
    blockedBridgeIds: [],
    activeRaid: null,
    freightCompleted: 0,
    activeFreightJob: null,
    pinnedWaypoint: null,
    bayIndex,
    impoundedVehicleIds: [],
  };
}

export function loadCareerFromStorage(bayIndex = 1, profile?: string): CareerEconomyState {
  const key = profile ? `${STORAGE_KEY}:${profile}` : STORAGE_KEY;
  const career = readCareerFromStorage(bayIndex, key);
  careerStorageKeys.set(career, key);
  return career;
}

/** Whether this profile has been played before (#563) */
export function hasSavedCareer(profile: string): boolean {
  try {
    return (storage()?.getItem(`${STORAGE_KEY}:${profile}`) ?? null) !== null;
  } catch {
    return false;
  }
}

/**
 * The save a browser tab plays on. Bay 1 (or no `?bay=`, or a bay that doesn't exist) keeps the original save; every
 * other bay has its own, so two tabs never overwrite each other (#481). A save made before that is copied to the bay it
 * was last played in, whichever bay opens first: playing on the original save marks it as bay 1's.
 */
export function careerProfileForBay(base: string, bay: number | undefined, bays: readonly { bayIndex: number }[]): string {
  const ownSave = (index: unknown) => index !== 1 && bays.some((b) => b.bayIndex === index);
  const profileOf = (index: number) => `${base}-bay${index}`;
  if (storage()) {
    try {
      const shared = localStorage.getItem(`${STORAGE_KEY}:${base}`);
      const owner = shared ? JSON.parse(shared).bayIndex : undefined;
      if (shared && ownSave(owner) && !localStorage.getItem(`${STORAGE_KEY}:${profileOf(owner)}`)) {
        localStorage.setItem(`${STORAGE_KEY}:${profileOf(owner)}`, shared);
      }
    } catch {
      // an unreadable shared save has nothing to move
    }
  }
  return bay !== undefined && ownSave(bay) ? profileOf(bay) : base;
}

/** Pure, lossless save migration (preserves heat, raids, bayIndex, and schemaVersion > 2). */
export function migrateCareerSave(raw: Record<string, unknown>, fallbackBayIndex = 1): CareerEconomyState {
  const parsed = mendCareer(raw, createInitialCareerState(fallbackBayIndex)) as Partial<CareerEconomyState> & { syndicateDebt?: number; ownedVehicleArchetypes?: unknown; session?: unknown };
  delete parsed.session; // not part of the career: see readSuspendedSave
  // Migrate pre-rename saves (Syndicate Debt -> Loan Shark Debt)
  if (parsed.loanSharkDebt === undefined && typeof parsed.syndicateDebt === 'number') parsed.loanSharkDebt = parsed.syndicateDebt;
  delete parsed.syndicateDebt;
  delete parsed.ownedVehicleArchetypes; // removed unwired vehicle-buying field
  // Fish were counts before they had weights (#556): each becomes one of the usual size, worth what it was
  const counts = (parsed as { fish?: Partial<Record<FishId, number>> }).fish;
  delete (parsed as { fish?: unknown }).fish;
  if (!Array.isArray(parsed.catches)) {
    parsed.catches = FISH_IDS.flatMap((fish) => Array.from({ length: Math.max(0, Math.floor(counts?.[fish] ?? 0)) }, () => ({ fish, lb: FISH[fish].lb[1] })));
  }
  const validBay = typeof parsed.bayIndex === 'number' && Number.isFinite(parsed.bayIndex) && parsed.bayIndex >= 1
    ? Math.round(parsed.bayIndex)
    : fallbackBayIndex;
  const defaults = createInitialCareerState(validBay);
  for (const tool of Object.keys(defaults.utilityBelt) as UtilityToolId[]) {
    const owned = parsed.utilityBelt?.[tool];
    if (typeof owned === 'boolean') defaults.utilityBelt[tool] = owned;
  }
  // The mask is worn, not a tool: one left in a locker by an older save goes back on you (#558)
  const storedGear = (Array.isArray(parsed.storedGear) ? parsed.storedGear : []).filter((g) => {
    const mask = 'tool' in g && g.tool === 'mask';
    if (mask) defaults.utilityBelt.mask = true;
    return !mask;
  });
  for (const tool of equippedTools(defaults.utilityBelt).slice(BELT_SLOTS)) {
    defaults.utilityBelt[tool] = false;
    storedGear.push({ tool });
  }
  const incomingVersion = typeof parsed.schemaVersion === 'number' && Number.isFinite(parsed.schemaVersion)
    ? parsed.schemaVersion
    : 1;
  return {
    ...defaults,
    ...parsed,
    schemaVersion: Math.max(SAVE_SCHEMA_VERSION, incomingVersion),
    nextIdSeq: typeof parsed.nextIdSeq === 'number' && Number.isFinite(parsed.nextIdSeq) ? Math.max(0, Math.floor(parsed.nextIdSeq)) : 0,
    fleetContracts: numberVans(Array.from({ length: parsed.aiFleetCount ?? 0 }, (_, i) =>
      parsed.fleetContracts?.[i] ?? newContract())),
    // vans were hired on the Fleet Screen before the Fleet app: whoever has either gets the app with it
    phoneApps: parsed.phoneApps ?? (parsed.aiFleetCount
      || [...(parsed.placedHideoutItems ?? []), ...(parsed.placeableInventory ?? [])].some((i) => i.kind === 'fleet_screen') ? ['Fleet'] : []),
    placeableInventory: parsed.safeDirtyCash === undefined
      ? [...(parsed.placeableInventory ?? []), { id: 'legacy_stash', kind: 'strongbox', value: 0 }]
      : parsed.placeableInventory ?? [],
    utilityBelt: defaults.utilityBelt,
    storedGear,
    storedRoadCars: parsed.storedRoadCars ?? {},
    vehicleCondition: parsed.vehicleCondition ?? {},
    bayIndex: validBay,
  };
}

/** Every van its own number: its own if it has one, the next free one otherwise */
function numberVans(contracts: FleetContract[]): FleetContract[] {
  const done: FleetContract[] = [];
  for (const k of contracts) done.push({ ...k, slot: k.slot && !done.some((d) => d.slot === k.slot) ? k.slot : freeSlot([...done, ...contracts]) });
  return done;
}

function readCareerFromStorage(bayIndex: number, key: string): CareerEconomyState {
  if (!storage()) return createInitialCareerState(bayIndex);
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key) ?? (key === STORAGE_KEY ? localStorage.getItem(LEGACY_STORAGE_KEY) : null);
    if (!raw) return createInitialCareerState(bayIndex);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || !parsed || Array.isArray(parsed)) throw new Error('not a save');
    const migrated = migrateCareerSave(parsed, bayIndex);
    const career: CareerEconomyState = {
      ...migrated,
      bayIndex,
      heat: 0,
      bustedTimer: 0,
      blockedBridgeIds: [],
      activeRaid: null,
    };
    if (parsed.session) suspendedSaves.set(career, raw);
    return career;
  } catch (error) {
    console.warn(`Could not read the save: ${error}`);
    const career = createInitialCareerState(bayIndex);
    if (raw) {
      let kept = true;
      try {
        localStorage.setItem(`${key}:unreadable`, raw); // the new game is about to be saved over it
      } catch {
        kept = false; // no room for a copy
      }
      unreadableSaves.set(career, { kept });
    }
    return career;
  }
}

/**
 * Migrates a loaded career save onto the active map (#111): preserves owned fronts, hideout bay/tier,
 * active jobs, impounded vehicles (#82), hidden storage (#45), and re-resolves pinned waypoints whose
 * target moved on the new map.
 */
export function migrateCareerForCity(state: CareerEconomyState, city: CityConfig): void {
  // 1. Hideout bay & real-estate power capacity (preserve bays 1..N that exist on this city)
  const bay = Math.max(1, Math.round(state.bayIndex || 1));
  const hasBay = Boolean(city.placements[`starter_bay_${bay}_entry`] ?? city.placements[`starter_bay_${bay}`]);
  state.bayIndex = hasBay || bay <= 8 ? bay : 1;
  const tierSpec = REAL_ESTATE_TIERS[state.realEstateTier] ?? REAL_ESTATE_TIERS[1];
  state.powerCapacity = tierSpec.powerCap;

  // 2. Owned fronts & daily laundering counters
  const validFrontIds = new Set(city.frontBusinesses.map((f) => f.id));
  const fronts = Array.from(new Set([...state.ownedFrontIds, ...((state.kept?.ownedFrontIds ?? []) as string[])]));
  state.ownedFrontIds = fronts.filter((id) => validFrontIds.has(id));
  const unknownFronts = fronts.filter((id) => !validFrontIds.has(id)); // another version's: bought and paid for
  if (unknownFronts.length || state.kept?.ownedFrontIds) state.kept = { ...state.kept, ownedFrontIds: unknownFronts };
  for (const id of Object.keys(state.launderedTodayByFront)) {
    if (!validFrontIds.has(id)) delete state.launderedTodayByFront[id];
  }
  returnLostFrontSafes(state);

  // 3. Hidden storage (#45): drop any unknown item kinds, keep valid stashed items
  state.hiddenItems = (state.hiddenItems ?? []).filter((entry) => Boolean(entry && ITEM_TEMPLATES[entry.kind]));

  state.guns = state.guns?.filter((gun) => isGun(gun.kind)) ?? null;

  // 4. Impounded vehicles (#82): deduplicate valid vehicle IDs
  state.impoundedVehicleIds = Array.from(new Set((state.impoundedVehicleIds ?? []).filter((id) => typeof id === 'string' && id.length > 0)));

  // A passenger cannot respawn in a different car. Keep the licence and completed fares.
  if (state.activeFreightJob?.kind === 'taxi') {
    state.activeFreightJob = null;
    if (/^(PICKUP|TAXI DROP): /.test(state.pinnedWaypoint?.label ?? '')) state.pinnedWaypoint = null;
  }

  // 5. Active freight job: verify pickup and dropoff nodes exist on this map
  if (state.activeFreightJob) {
    const pickup = city.freightNodes.find((n) => n.id === state.activeFreightJob!.pickupNodeId);
    const dropoff = city.freightNodes.find((n) => n.id === state.activeFreightJob!.dropoffNodeId);
    const job = state.activeFreightJob;
    if (job.offerIndex === undefined || !FREIGHT_JOBS[job.offerIndex]) {
      // Legacy jobs used a route pair, without an offer index or cargo rules.
      job.offerIndex = 0;
      job.kind = 'pallet';
      job.payoutClean ??= FREIGHT_JOBS[0].payoutClean;
    }
    if (!pickup || !dropoff) {
      state.activeFreightJob = null;
    }
  }

  // 6. Pinned waypoint: re-resolve known labels to their coordinates on this map
  if (state.pinnedWaypoint) {
    const wp = state.pinnedWaypoint;
    if (wp.label === 'Your Hideout') {
      const bayFeature = `starter_bay_${state.bayIndex}`;
      const placement = city.placements[bayFeature] ?? city.placements.hideout;
      const resolved = placement ? findPlacement(city.sites, placement) : null;
      if (resolved) state.pinnedWaypoint = { label: wp.label, x: resolved.node.x, z: resolved.node.z };
    } else if (wp.label.startsWith('PICKUP: ') || wp.label.startsWith('DELIVER: ') || wp.label.startsWith('TAXI DROP: ')) {
      const name = wp.label.replace(/^(PICKUP|DELIVER|TAXI DROP):\s*/, '');
      const node =
        city.freightNodes.find((n) => n.name === name) ??
        (state.activeFreightJob
          ? city.freightNodes.find((n) => n.id === (wp.label.startsWith('PICKUP:') ? state.activeFreightJob!.pickupNodeId : state.activeFreightJob!.dropoffNodeId))
          : undefined);
      if (node) state.pinnedWaypoint = { label: wp.label, x: node.x, z: node.z };
    } else {
      const named =
        city.freightNodes.find((n) => n.name === wp.label) ??
        city.frontBusinesses.find((f) => f.name === wp.label) ??
        city.heistNodes.find((h) => h.name === wp.label);
      if (named) state.pinnedWaypoint = { label: wp.label, x: named.x, z: named.z };
    }
    if (
      state.pinnedWaypoint &&
      (Math.abs(state.pinnedWaypoint.x) > city.worldHalfX || Math.abs(state.pinnedWaypoint.z) > city.worldHalfZ)
    ) {
      state.pinnedWaypoint = null;
    }
  }
}

/** How far your money is from a price, as "$1,200 Clean Cash short", or undefined when it is enough */
export const shortBy = (have: number, price: number, kind = 'Clean Cash'): string | undefined =>
  have < price ? `$${Math.ceil(price - have).toLocaleString('en-US')}${kind && ` ${kind}`} short` : undefined;

/** Clean Cash you can spend: the Bank plus your Wallet. */
export function cleanFunds(state: CareerEconomyState): number {
  return state.bankCash + state.cleanCash;
}

/**
 * Pays clean cash from the Bank first, then the Wallet (crew decision on #43). Returns which pocket paid, for
 * the event text, or null (and changes nothing) when the two together fall short.
 */
export function payClean(state: CareerEconomyState, cost: number): 'Bank' | 'Wallet' | 'Bank + Wallet' | null {
  if (cleanFunds(state) < cost) return null;
  const fromBank = Math.min(state.bankCash, cost);
  state.bankCash -= fromBank;
  state.cleanCash -= cost - fromBank;
  return fromBank === cost ? 'Bank' : fromBank === 0 ? 'Wallet' : 'Bank + Wallet';
}

/** Bust fine (#44, ADR-015): a base charge per heat level, plus a charge per illicit item seized */
export const BUST_FINE_PER_HEAT = 250;

export function isIllicit(kind: ItemKind): boolean {
  return ITEM_TEMPLATES[kind]?.illicit === true;
}

export function bustFine(heat: number, seized: ItemKind[]): number {
  return heat * BUST_FINE_PER_HEAT + seized.reduce((sum, k) => sum + (ITEM_TEMPLATES[k]?.bustFine ?? 0), 0);
}

/** Pay a fine from clean cash (Bank first, then Wallet); whatever you can't cover becomes Loan Shark Debt */
export function chargeFine(state: CareerEconomyState, amount: number): { paid: number; toDebt: number } {
  const paid = Math.min(amount, cleanFunds(state));
  if (paid > 0) payClean(state, paid);
  const toDebt = amount - paid;
  state.loanSharkDebt += toDebt;
  return { paid, toDebt };
}

/** Impound fee (#44): pay it in clean cash at the precinct counter to get a busted car back */
export const IMPOUND_FEE = 500;
export const IMPOUND_WHERE = 'at the impound window, left of the precinct doors (or inside at the Booking Desk)';

export function payImpoundFee(state: CareerEconomyState, car: { id: string; label: string }): { ok: boolean; msg: string } {
  const from = payClean(state, IMPOUND_FEE);
  if (!from) return { ok: false, msg: `The impound fee is $${IMPOUND_FEE.toLocaleString()} Clean. Your Bank and Wallet can't cover it.` };
  state.impoundedVehicleIds = state.impoundedVehicleIds.filter((id) => id !== car.id);
  saveCareerToStorage(state);
  return { ok: true, msg: `Paid the $${IMPOUND_FEE.toLocaleString()} impound fee (${from}). ${car.label} is released: it's in the lot beside the precinct.` };
}

/** Exposure (#45): how much the police can tie crimes to you personally. Capped, so a bad day is recoverable. */
export const EXPOSURE_MAX = 10;

/** Confiscated goods raise Exposure and prevent the next quiet-day drop. */
export function raiseExposure(state: CareerEconomyState, amount: number): void {
  state.exposure = Math.min(EXPOSURE_MAX, state.exposure + amount);
  state.exposureRaisedToday = true;
}

/** Legit work or a quiet day lowers Exposure. Returns how much it actually dropped. */
export function lowerExposure(state: CareerEconomyState, amount: number): number {
  const before = state.exposure;
  state.exposure = Math.max(0, state.exposure - amount);
  return before - state.exposure;
}

export const BANK_WITHDRAWAL = 1000;

/** At the bank: deposits `wanted` from the Wallet (clamped to balance), or the whole Wallet when omitted */
export function depositWallet(state: CareerEconomyState, wanted?: number): { ok: boolean; msg: string } {
  const amount = wanted !== undefined && Number.isFinite(wanted) && wanted > 0
    ? Math.min(Math.floor(wanted), state.cleanCash)
    : state.cleanCash;
  if (amount <= 0) return { ok: false, msg: 'Your Wallet is empty.' };
  state.bankCash += amount;
  state.cleanCash -= amount;
  saveCareerToStorage(state);
  return { ok: true, msg: `Deposited $${amount.toLocaleString()} into the Bank ($${state.bankCash.toLocaleString()} safe).` };
}

/** At the bank: up to this much comes out into the Wallet */
export function withdrawFromBank(state: CareerEconomyState, wanted: number): { ok: boolean; msg: string } {
  const amount = Math.min(wanted, state.bankCash);
  if (!(amount > 0)) return { ok: false, msg: 'Your Bank account is empty.' };
  state.bankCash -= amount;
  state.cleanCash += amount;
  saveCareerToStorage(state);
  return { ok: true, msg: `Withdrew $${amount.toLocaleString()} to your Wallet ($${state.bankCash.toLocaleString()} left in the Bank).` };
}

/** Hidden Storage (#45): how much manually deposited dirty cash your hideout tier can hide from a raid */
export function hiddenCashCap(state: CareerEconomyState): number {
  return REAL_ESTATE_TIERS[state.realEstateTier as 1 | 2 | 3]?.hiddenCash ?? REAL_ESTATE_TIERS[1].hiddenCash;
}

/** Hidden Storage (#45): how many illicit items your hideout tier can hide */
export function hiddenSlotCap(state: CareerEconomyState): number {
  return REAL_ESTATE_TIERS[state.realEstateTier as 1 | 2 | 3]?.hiddenSlots ?? REAL_ESTATE_TIERS[1].hiddenSlots;
}

export function stashInTheOpen(state: CareerEconomyState, city: CityConfig): number {
  const stash = activeEssential(state, false);
  if (!stash && packedForMove(state, (kind) => isEssential(kind) && !isBed(kind))) return 0;
  if (stash && state.hideoutDirtyCash) {
    const home = city.buildings.find(b => b.id === stash.hideoutId);
    if (home && hiddenRoom(home)?.contains(stash)) return 0;
  }
  return state.hideoutDirtyCash;
}

export function stashDirtyCash(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.dirtyCash <= 0) return { ok: false, msg: 'No dirty cash on you to stash.' };
  const amount = Math.min(state.dirtyCash, stashRoom(state));
  if (!amount) return { ok: false, msg: 'Place a Cash Stash with room first.' };
  state.hideoutDirtyCash += amount;
  state.dirtyCash -= amount;
  saveCareerToStorage(state);
  return { ok: true, msg: `Stashed $${amount.toLocaleString()} Dirty Cash at the hideout.` };
}

/**
 * The whole stash comes back out onto you. A separate button on its screen rather than another [E] press, so
 * pressing [E] twice can't undo the stash.
 */
export function takeFromStash(state: CareerEconomyState): { ok: boolean; msg: string } {
  if (state.hideoutDirtyCash <= 0) return { ok: false, msg: 'The hideout stash is empty.' };
  const amount = state.hideoutDirtyCash;
  state.dirtyCash += amount;
  state.hideoutDirtyCash = 0;
  saveCareerToStorage(state);
  return { ok: true, msg: `Took $${amount.toLocaleString()} Dirty Cash from the stash.` };
}

/** Returns false when the browser wouldn't take it: storage full or blocked */
export function saveCareerToStorage(state: CareerEconomyState): boolean {
  if (ephemeralCareers.has(state)) return true;
  const writer = sessionWriters.get(state);
  if (writer?.hold()) return true;
  try {
    if (typeof localStorage === 'undefined') return true; // no browser: the headless game
    if (!state.schemaVersion || state.schemaVersion < SAVE_SCHEMA_VERSION) state.schemaVersion = SAVE_SCHEMA_VERSION;
    localStorage.setItem(careerStorageKeys.get(state) ?? STORAGE_KEY, JSON.stringify(writer ? { ...state, session: writer.capture() } : state));
    return true;
  } catch {
    return false;
  }
}

/** The save as it is in storage right now, whoever wrote it last */
export function storedSave(state: CareerEconomyState): string | null {
  try {
    return storage()?.getItem(careerStorageKeys.get(state) ?? STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Another tab takes this career over (#574): saves it one last time and never again. Returns the save. */
export function handOverCareer(state: CareerEconomyState): string | null {
  saveCareerToStorage(state);
  markEphemeralCareer(state);
  try {
    return localStorage.getItem(careerStorageKeys.get(state) ?? STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Puts a save handed over by another tab in place, before it's loaded (#574) */
export function receiveCareer(profile: string, save: string | null): void {
  const key = `${STORAGE_KEY}:${profile}`;
  try {
    if (save !== null && localStorage.getItem(key) !== save) localStorage.setItem(key, save);
  } catch {
    // storage is off or full: play on whatever is there
  }
}

export function updateBridgeRoadblocks(
  state: CareerEconomyState,
  city: CityConfig,
  heat: number,
  clock: { timeSec: number; day: number }
): void {
  const exitBridges = city.bridges.filter((b) => b.kind === 'city_exit');
  if (heat < HEAT.lockdown) {
    state.blockedBridgeIds = [];
    return;
  }
  if (state.blockedBridgeIds.length === 2) return;
  // Dynamically barricade 2 of the 3 Exit Bridges, leaving 1 shifting bridge open!
  const openIdx = Math.floor((clock.timeSec / 35 + clock.day) % exitBridges.length);
  state.blockedBridgeIds = exitBridges.filter((_, idx) => idx !== openIdx).map((b) => b.id);
}

export function tickCareerEconomy(
  state: CareerEconomyState,
  city: CityConfig,
  inOutskirts: boolean,
  dt: number,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void,
  roll: () => number = Math.random
): { raidTriggered: boolean } {
  let raidTriggered = false;

  // Phase-gated Day Clock: pauses while inside Outskirts Settlement!
  state.clockPausedInOutskirts = inOutskirts;
  if (!inOutskirts) {
    if (tickFrontSafes(state, city, dt, pushEvent)) saveCareerToStorage(state);
    state.dayTimeSec += dt;
    if (state.dayTimeSec >= state.dayLengthSec) {
      advanceWorkDay(state, city, pushEvent, roll);
    }
  }

  tickPrinters(state, dt, pushEvent);
  tickRatPens(state, dt, pushEvent);

  // City Front Business Raid Countdown (Raids ONLY hit City Fronts—never Outskirts Hideout!)
  if (state.activeRaid && state.activeRaid.active) {
    state.activeRaid.timeRemainingSec -= dt;
    if (state.activeRaid.timeRemainingSec <= 0) {
      const raid = state.activeRaid;
      const loss = Math.min(state.dirtyCash, 4500);
      state.dirtyCash -= loss;
      const safe = seizeFrontSafe(state, raid.frontId);
      if (raid.fromDrop) state.launderedTodayByFront[raid.frontId] = FRONT_DAILY_LAUNDER_CAP;
      const seized = [loss > 0 ? `$${loss.toLocaleString()} Dirty Cash` : '', safe > 0 ? `$${safe.toLocaleString()} from the safe` : ''].filter(Boolean);
      pushEvent(`RAID COMPLETED at ${raid.frontName}! Seized ${seized.length ? seized.join(' and ') : 'nothing'}${raid.fromDrop ? ' · counter shut for today' : ''}.`, 'alert');
      state.activeRaid = null;
      saveCareerToStorage(state);
    }
  } else if (state.ownedFrontIds.length > 0 && state.heat >= HEAT.lockdown && !inOutskirts && roll() < dt * 0.012) {
    const frontId = state.ownedFrontIds[Math.floor(roll() * state.ownedFrontIds.length)];
    const front = city.frontBusinesses.find((f) => f.id === frontId);
    if (front) {
      state.activeRaid = {
        frontId: front.id,
        frontName: front.name,
        x: front.x,
        z: front.z,
        timeRemainingSec: 55,
        active: true,
      };
      pushEvent(`RAID ON ${front.name.toUpperCase()} — DEFEND IT OR LIE LOW`, 'alert');
      raidTriggered = true;
    }
  }

  // Heat clearing when safely inside Outskirts
  if (inOutskirts && state.heat > 0) {
    state.heatClearTimer += dt;
    if (state.heatClearTimer >= 4.5) {
      state.heatClearTimer = 0;
      state.heat = Math.max(0, state.heat - 1);
      pushEvent(state.heat === 0 ? 'OUTSKIRTS SAFE: Criminal Heat cleared!' : `Heat cooling in Outskirts (${state.heat}/5)...`, 'success');
    }
  } else {
    state.heatClearTimer = 0;
  }

  return { raidTriggered };
}

/** Hideout Raid odds per day (#45): 6% per point of Exposure, +30% when the day ends at heat 5 */
export const RAID_CHANCE_PER_EXPOSURE = 0.06;
export const RAID_CHANCE_AT_HEAT_5 = 0.3;
/** A tipped-off raid lands this far into the next day, so there's time to get home and hide things */
export const RAID_AT_DAY_FRACTION = 0.4;
/** A raid tells the police what they wanted to know: Exposure drops by this much afterwards */
export const RAID_EXPOSURE_RELIEF = 3;

export function hideoutRaidChance(state: CareerEconomyState): number {
  return Math.min(1, state.exposure * RAID_CHANCE_PER_EXPOSURE + (state.heat >= HEAT.hideoutRisk ? RAID_CHANCE_AT_HEAT_5 : 0));
}

/** All your cash, also while it's packed for a move, plus your Fronts, vans and hideout tier at their price, minus your debt */
export function netWorth(state: CareerEconomyState, city: CityConfig): number {
  const packed = (state.moving ?? []).reduce((sum, load) => sum + load.cash, 0);
  const cash = cleanFunds(state) + state.dirtyCash + state.hideoutDirtyCash + state.safeDirtyCash + packed + cashInFrontSafes(state);
  const fronts = city.frontBusinesses.reduce((sum, f) => sum + (state.ownedFrontIds.includes(f.id) ? f.costClean : 0), 0);
  const vans = state.fleetContracts.reduce((sum, _, i) => sum + hirePrice(i), 0);
  return cash + fronts + vans + REAL_ESTATE_TIERS[state.realEstateTier].costClean - state.loanSharkDebt;
}

export function advanceWorkDay(
  state: CareerEconomyState,
  city: CityConfig,
  pushEvent: (text: string, tone?: 'info' | 'gold' | 'alert' | 'success') => void,
  roll: () => number = Math.random
): void {
  resetPrinterDay(state);
  // each front's daily laundering cap starts over
  state.launderedTodayByFront = {};

  // A day without confiscation: the police lose the trail a little (#45)
  if (!state.exposureRaisedToday && lowerExposure(state, 1) > 0) {
    pushEvent(`A quiet day: Exposure down to ${state.exposure}/${EXPOSURE_MAX}`, 'info');
  }
  state.exposureRaisedToday = false;

  // Pay owned Chrome Alley Front passive Clean daily revenue
  let frontIncome = 0;
  for (const fid of state.ownedFrontIds) {
    const f = city.frontBusinesses.find((b) => b.id === fid);
    if (f) frontIncome += f.dailyCleanRevenue;
  }
  if (frontIncome > 0) {
    const mult = supplyMultiplier(state.townSupply, state.day, 'front');
    const boosted = Math.round(frontIncome * mult);
    state.bankCash += boosted; // fronts bank their takings
    pushEvent(
      `FRONT BUSINESS REVENUE: +$${boosted.toLocaleString()} Clean Cash to the Bank${mult > 1 ? ` (supply boost +${Math.round((mult - 1) * 100)}%)` : ''}`,
      'success'
    );
  }

  // Unpaid Loan Shark Debt compounds each day
  if (state.loanSharkDebt > 0) {
    state.loanSharkDebt = debtTomorrow(state.loanSharkDebt);
    pushEvent(`UNPAID LOAN SHARK DEBT COMPOUNDED: $${state.loanSharkDebt.toLocaleString()}`, 'alert');
  }

  // Collect Daily Rent in Clean Cash (or add Loan Shark Debt—never hard-locks save!)
  const rent = state.dailyRent;
  const paidFrom = payClean(state, rent);
  if (paidFrom) {
    pushEvent(`DAY ${state.day} RENT PAID: -$${rent.toLocaleString()} Clean Cash (${paidFrom})`, 'gold');
  } else {
    const shortfall = rent - cleanFunds(state);
    state.bankCash = 0;
    state.cleanCash = 0;
    state.loanSharkDebt = Math.min(MOST, state.loanSharkDebt + Math.round(shortfall * 1.25));
    pushEvent(`RENT SHORTFALL! Added $${Math.round(shortfall * 1.25).toLocaleString()} to Loan Shark Debt.`, 'alert');
  }

  if (state.day >= 5) {
    const worth = netWorth(state, city);
    state.lastWeekSummary = `WEEK ${state.week} AUDIT COMPLETE — Net Worth: ${worth < 0 ? '-' : ''}$${Math.abs(worth).toLocaleString()} · Fronts: ${state.ownedFrontIds.length} · AI Fleet: ${state.aiFleetCount} · Debt: $${state.loanSharkDebt.toLocaleString()}`;
    pushEvent(state.lastWeekSummary, 'gold');
    state.week++;
    state.day = 1;
  } else {
    state.day++;
  }
  state.dayTimeSec = 0;
  state.dailyRent = WORK_WEEK_RENT[state.day] ?? 18000;

  // Hideout Raid tip-off (#45): the more the police can tie to you, the likelier they come for your hideout
  if (state.hideoutRaidAtSec === null && roll() < hideoutRaidChance(state)) {
    state.hideoutRaidAtSec = Math.round(state.dayLengthSec * RAID_AT_DAY_FRACTION);
    pushEvent('TIP-OFF: police will raid your hideout later today. Hide what you can, and move cash to the Hidden Safe.', 'alert');
  }
  saveCareerToStorage(state);
  pushEvent(`WEEK ${state.week} · DAY ${state.day}/5 BEGINS — Next Clean Rent: $${state.dailyRent.toLocaleString()}`, 'gold');
}

export const BELT_SLOTS = 3;
/** The tools taking up belt slots. The mask is worn and never takes one (#558). */
export function equippedTools(belt: Record<UtilityToolId, boolean>) {
  return (Object.keys(UTILITY_TOOL_SHOP) as UtilityToolId[]).filter(t => t !== 'mask' && belt[t]);
}

export function reservedHiddenSlots(c: CareerEconomyState) {
  return (c.moving ?? []).reduce((n, p) => n + p.hidden.length + p.gear.length, 0);
}

/** Only the moving day protects packed storage. Adding to an old load never renews protection. */
export function packedForMove(c: CareerEconomyState, is: (kind: ItemKind) => boolean): boolean {
  return (c.moving ?? []).some((load) => load.packedOn?.week === c.week && load.packedOn.day === c.day && load.furniture.some((i) => is(i.kind)));
}

// Pack before the purchase save so a reload can never duplicate a printer or lose a safe.
function packHome(c: CareerEconomyState) {
  const origin = c.activeHideoutId;
  if (!origin) return;
  const moving = c.moving ??= [];
  const bulky = (kind: typeof c.hiddenItems[number]['kind']) => isPrinter(kind) || kind === 'power_cooler' || kind === 'tool_locker' || kind === 'rat_pen';
  for (const kind of ['moving_box', 'moving_crate'] as const) {
    const large = kind === 'moving_crate';
    const furniture = c.placedHideoutItems.filter(i => bulky(i.kind) === large)
      .map(({ id, kind, value, printer, ratPen, trashCount }) => ({ id, kind, value, printer, ratPen, trashCount }));
    const hidden = c.hiddenItems.filter(i => bulky(i.kind) === large);
    const gear = large ? [] : c.storedGear.filter(g => g.hidden);
    const cash = large ? 0 : c.safeDirtyCash;
    if (!furniture.length && !hidden.length && !gear.length && !cash) continue;
    const existing = moving.find(p => p.origin === origin && p.kind === kind);
    if (existing) {
      existing.furniture.push(...furniture);
      existing.hidden.push(...hidden);
      existing.gear.push(...gear);
      existing.cash += cash;
    } else moving.push({ origin, kind, packedOn: { week: c.week, day: c.day }, furniture, hidden, gear, cash });
  }
  c.placedHideoutItems = [];
  c.hiddenItems = [];
  c.storedGear = c.storedGear.filter(g => !g.hidden);
  c.safeDirtyCash = 0;
}

export function hiddenCount(c: CareerEconomyState) {
  return c.hiddenItems.length + c.storedGear.filter(g => g.hidden).length;
}

export function buyFrontBusiness(state: CareerEconomyState, city: CityConfig, frontId: string, payWith?: 'clean' | 'dirty'): { ok: boolean; msg: string } {
  if (state.ownedFrontIds.includes(frontId)) return { ok: false, msg: 'Already owned.' };
  const fb = city.frontBusinesses.find((f) => f.id === frontId);
  if (!fb) return { ok: false, msg: 'Front not found.' };
  if (payWith === 'dirty') {
    return { ok: false, msg: 'Dirty Cash cannot be spent — clean it at the Casino or a Front first.' };
  }
  const paid = payClean(state, fb.costClean);
  if (!paid) {
    return {
      ok: false,
      msg: `Need $${fb.costClean.toLocaleString()} Clean Cash. Dirty Cash cannot be spent — clean it at the Casino or a Front.`,
    };
  }
  state.ownedFrontIds.push(fb.id);
  saveCareerToStorage(state);
  return { ok: true, msg: `Purchased ${fb.name} (paid from ${paid})! Launder Dirty Cash at ${Math.round(fb.launderRate * 100)}% efficiency.` };
}

/** Laundering rules agreed by the crew on #21 */
export { FRONT_DAILY_LAUNDER_CAP };
export const FIRST_FRONT_DIRTY_MULTIPLIER = 3;
export const FRONT_REFUSES_AT_HEAT = 3;

/**
 * Drop dirty cash on you at an owned front: it goes into the safe and turns into clean cash in the Bank bit by bit, at
 * the front's rate (frontSafe.ts), up to FRONT_DAILY_LAUNDER_CAP per front per day. At heat 3+ the front refuses ("cops are watching the place"); at
 * heat 1-2 each drop may bring a raid on that front (raidRiskPerDrop per heat level). `roll` is injectable for tests.
 */
export function launderAtFront(
  state: CareerEconomyState,
  city: CityConfig,
  frontId: string,
  roll: () => number = Math.random
): { ok: boolean; msg: string; raided?: boolean } {
  const front = city.frontBusinesses.find((f) => f.id === frontId);
  if (!front || !state.ownedFrontIds.includes(frontId)) return { ok: false, msg: 'You can only launder through a front you own.' };
  if (state.heat >= FRONT_REFUSES_AT_HEAT) return { ok: false, msg: `${front.name} won't take your cash at heat ${state.heat}: the cops are watching the place.` };
  const done = state.launderedTodayByFront[frontId] ?? 0;
  const room = FRONT_DAILY_LAUNDER_CAP - done;
  if (room <= 0) return { ok: false, msg: `${front.name} has taken its $${FRONT_DAILY_LAUNDER_CAP.toLocaleString()} for today. Come back tomorrow.` };
  const amount = Math.min(state.dirtyCash, room);
  if (amount <= 0) return { ok: false, msg: 'No dirty cash on you to drop.' };
  state.dirtyCash -= amount;
  const cleanOut = Math.round(amount * front.launderRate);
  putInFrontSafe(state, frontId, amount);
  state.launderedTodayByFront[frontId] = done + amount;
  let raided = false;
  if (state.heat > 0 && !state.activeRaid && roll() < front.raidRiskPerDrop * state.heat) {
    state.activeRaid = { frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: 55, active: true, fromDrop: true };
    raided = true;
  }
  saveCareerToStorage(state);
  const left = FRONT_DAILY_LAUNDER_CAP - state.launderedTodayByFront[frontId];
  return {
    ok: true,
    raided,
    msg: `$${amount.toLocaleString()} Dirty in the safe -> $${cleanOut.toLocaleString()} Clean to the Bank as it's laundered · all done in ${launderTimeLeft(launderSecLeft(state, frontId))} · $${left.toLocaleString()} left today${raided ? ` · THE COPS NOTICED: RAID INCOMING. Hold the front or lose the $${cashInFrontSafe(state, frontId).toLocaleString()} in the safe` : ''}`,
  };
}

/**
 * Purchase & relocate to a new hideout when visiting it (#217).
 * - Players cannot buy another player's hideout or another crew's starter bay.
 * - Players can own at most ONE hideout at a time: purchasing a new one replaces your previous HQ and moves your
 *   hidden items & stash over with you.
 */
export function purchaseHideout(
  state: CareerEconomyState,
  building: BuildingDef,
  claimedByOtherPlayerName?: string | null
): { ok: boolean; msg: string; listing?: HideoutListing } {
  const listing = getHideoutListing(building);
  if (!listing) return { ok: false, msg: 'This building is not a purchasable hideout.' };
  if (claimedByOtherPlayerName) {
    return { ok: false, listing, msg: `You can't buy ${listing.name} — it belongs to ${claimedByOtherPlayerName}.` };
  }
  if (building.garageBayNumber !== undefined && building.garageBayNumber !== state.bayIndex) {
    return { ok: false, listing, msg: `Bay ${building.garageBayNumber} is reserved for another crew.` };
  }
  if (state.activeHideoutId === building.id) {
    return { ok: true, listing, msg: `${listing.name} is already your active hideout.` };
  }
  const overflow = hiddenCount(state) + reservedHiddenSlots(state) - listing.hiddenSlots;
  if (overflow > 0) {
    return {
      ok: false,
      listing,
      msg: `Retrieve ${overflow} hidden item${overflow === 1 ? '' : 's'} before moving. This hideout has ${listing.hiddenSlots} hidden slots.`,
    };
  }
  const isOwnStarterBay = building.garageBayNumber !== undefined && building.garageBayNumber === state.bayIndex;
  const cost = isOwnStarterBay ? 0 : listing.costClean;
  const paid = cost === 0 ? 'starter bay' : payClean(state, cost);
  if (!paid) {
    return {
      ok: false,
      listing,
      msg: `Need $${cost.toLocaleString()} Clean Cash to move HQ to ${listing.name} (Tier ${listing.tier} · ${listing.storageLabel}).`,
    };
  }
  packHome(state);
  // Never downgrade paid realEstateTier or powerCapacity when relocating (#218 review).
  state.ownedHideoutIds = [building.id];
  state.activeHideoutId = building.id;
  state.realEstateTier = Math.max(state.realEstateTier, listing.tier) as 1 | 2 | 3;
  state.powerCapacity = Math.max(state.powerCapacity, listing.powerCap);
  saveCareerToStorage(state);
  return {
    ok: true,
    listing,
    msg: `Moved HQ to ${listing.name} for $${cost.toLocaleString()} (${paid})! Previous hideout released · Tier ${listing.tier} ${listing.storageLabel} (${listing.hiddenSlots} raid-proof slots, $${listing.hiddenCash.toLocaleString()} hidden cash).`,
  };
}

export function hireAiFleetTruck(state: CareerEconomyState): { ok: boolean; msg: string } {
  const tier = REAL_ESTATE_TIERS[state.realEstateTier];
  if (state.aiFleetCount >= tier.maxAiFleet) {
    return { ok: false, msg: `Your hideout holds ${tier.maxAiFleet} ${tier.maxAiFleet === 1 ? 'van' : 'vans'}. A bigger one holds more.` };
  }
  const cost = hirePrice(state.aiFleetCount);
  if (!payClean(state, cost)) return { ok: false, msg: `Not enough Clean Cash. A van costs $${cost.toLocaleString()}.` };
  state.aiFleetCount++;
  const slot = freeSlot(state.fleetContracts);
  state.fleetContracts.push({ ...newContract(), slot });
  saveCareerToStorage(state);
  return { ok: true, msg: `Hired van ${slot}. Its driver pays into your Bank after every load.` };
}

export function startNextFreightJob(
  state: CareerEconomyState,
  index: number,
  nextId: (prefix: string) => string = (prefix) => `${prefix}_${Date.now()}`,
  hour: number = gameHours(state)
): { ok: boolean; msg: string } {
  const tpl = FREIGHT_JOBS[index];
  if (!tpl || state.freightCompleted < tpl.unlock) return { ok: false, msg: 'Finish more freight runs to unlock this route.' };
  state.activeFreightJob = {
    id: nextId('freight'),
    offerIndex: index,
    kind: tpl.kind,
    title: tpl.title,
    pickupNodeId: tpl.pickupNodeId,
    dropoffNodeId: tpl.dropoffNodeId,
    payoutClean: tpl.payoutClean,
    pickedUp: false,
  };
  const quote = tpl.kind === 'pallet' ? deliveryPay(tpl.payoutClean, hour) : tpl.payoutClean;
  return { ok: true, msg: `ACCEPTED CONTRACT: ${tpl.title} (+$${quote.toLocaleString()} Clean)` };
}

/** What Loan Shark Debt gains each day it goes unpaid */
export const DEBT_DAILY_GROWTH = 0.15;
export const debtTomorrow = (debt: number): number => Math.min(MOST, Math.round(debt * (1 + DEBT_DAILY_GROWTH)));

/** Pay the loan shark in clean cash (Bank first, then Wallet): `amount`, or all of it. Never more than you owe or have. */
export function payLoanSharkDebt(state: CareerEconomyState, amount?: number): { ok: boolean; msg: string } {
  if (state.loanSharkDebt <= 0) return { ok: false, msg: 'No Loan Shark Debt owed.' };
  const pay = Math.min(amount ?? state.loanSharkDebt, state.loanSharkDebt, cleanFunds(state));
  if (!(pay > 0)) return { ok: false, msg: 'Need Clean Cash to pay Loan Shark Debt.' };
  payClean(state, pay);
  state.loanSharkDebt -= pay;
  saveCareerToStorage(state);
  return {
    ok: true,
    msg: state.loanSharkDebt === 0 ? `Paid off Loan Shark Debt (-$${pay.toLocaleString()} Clean)!` : `Paid $${pay.toLocaleString()} toward Loan Shark Debt ($${state.loanSharkDebt.toLocaleString()} left).`,
  };
}

/** In-world hour as a float in [0, 24): a full city day (dayLengthSec) runs 06:00 to 06:00. */
export function gameHours(state: Pick<CareerEconomyState, 'dayTimeSec' | 'dayLengthSec'>): number {
  const frac = Math.min(0.9999, Math.max(0, state.dayTimeSec / state.dayLengthSec));
  return (6 + frac * 24) % 24;
}

/** In-world 24h clock: a full city day (dayLengthSec) runs 06:00 to 06:00. */
export function formatGameClock(state: Pick<CareerEconomyState, 'dayTimeSec' | 'dayLengthSec'>): string {
  const frac = Math.min(0.9999, Math.max(0, state.dayTimeSec / state.dayLengthSec));
  const mins = Math.floor((6 * 60 + frac * 24 * 60) % (24 * 60));
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}
