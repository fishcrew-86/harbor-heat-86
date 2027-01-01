import { isGuest } from './winch';
import { fits, spaces } from './inventory';
import { CRACKER_FEE } from '../data/cracker';
import { ALL_FLAT } from './flatTyres';
import { FISH } from '../data/fishConfig';
import { GARBAGE_TRUCK_CAPACITY } from '../data/garbageRoute';
import type { FishingLine } from './fishing';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { ITEM_TEMPLATES } from '../data/itemConfig';
import { LAB_VAULT_DOOR } from '../data/synchemLab';
import type { ActiveHeistProgress, AgentState, ItemEntity, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { migrateCareerForCity, readSuspendedSave, replacedSave, saveCareerToStorage, storedSave, writeSessionWith } from '../modes/economy';
import { cancelSmuggleRun } from './smuggleHazards';
import { isSoundSession, takeKnownGoods } from '../modes/saveGuard';
import { AGENT_RADIUS, bodyFits, liftAshore, nearestDryGround, PITCH_LIMIT } from './agentPhysics';
import { pressDoor } from './doors';
import { isRaidCrew } from './frontRaidTeam';
import { toggleTuck, tuckedIn } from './hiddenSpace';
import { createItem, fillTrashBag } from './itemSystem';
import { clamp, footprintsOverlap, getContainingInteriorBuilding, querySupportSurface, resolveHorizontalCollisions } from './math';
import type { Perception } from './perception';
import type { GameSimulation, PoliceStop } from './simulation';
import type { TaxiShift } from './taxi';

/**
 * Coming back (#565, ADR-025): reloading within two real hours puts the player back where they were, with what they
 * carried and the jobs they had. A Front Raid doesn't wait for them, however long they are away (frontRaidTeam.ts catchUp).
 *
 * The session is written inside the career save, by every save, never on its own. So a save always holds goods and money
 * from the same moment: whichever save a reload finds, nothing in it exists twice and nothing was paid for twice.
 * Private parts of the simulation are reached with sim['name'], so this stays out of simulation.ts.
 */
export const RESUME_WITHIN_MS = 2 * 60 * 60 * 1000;
/** With nothing else to save, the session is still written this often */
export const SESSION_SAVE_SEC = 5;
const VERSION = 1;
/** Losing a career is worth reading twice: the line stays up this much longer than others */
const NOTICE_EXTRA_SEC = 14;

interface SavedCar extends Pick<VehicleState, 'id' | 'archetype' | 'label' | 'ownerId' | 'isPersonalOwned' | 'isStolen' | 'hasRamBumper' | 'locked'
  | 'trunkOpen' | 'trunkSlots' | 'color' | 'accentColor' | 'health' | 'disabled' | 'pos' | 'yaw' | 'grounded' | 'lastSafePos' | 'lastSafeYaw' | 'flats' | 'tucked'> {
  /** The hire slot of an AI van: its id changes from one login to the next */
  hire?: string;
  garbageLoad?: number;
  /** Impounded cars and AI vans at work only keep their cargo; login puts them where they belong */
  parked: boolean;
}
type SavedBot = Pick<AgentState, 'id' | 'pos' | 'yaw' | 'vehicleId' | 'alive' | 'health' | 'botState' | 'botHostileToLocal'>;

interface Session {
  v: number;
  /** Real time (ms) */
  at: number;
  /** The browser tab that wrote it */
  tab: string;
  /** An older build keeps this session but moves the career on; then the two clocks differ and the session is void */
  clock: { timeSec: number; day: number } | null;
  me: Pick<AgentState, 'pos' | 'yaw' | 'pitch' | 'health' | 'slots' | 'packed' | 'backpack' | 'activeSlot' | 'vehicleId'>;
  /** The friend whose passenger they were. Older saves only say that there was one. */
  riding: string | boolean;
  cars: SavedCar[];
  bots: SavedBot[];
  items: ItemEntity[];
  airDropped: string[];
  search: ReturnType<Perception['save']>;
  policeStop: PoliceStop | null;
  policeRespawn: [string, number][];
  heist: ActiveHeistProgress | null;
  heistCooldowns: ReturnType<GameSimulation['sharedHeists']['saved']>;
  /** Seconds left on what was done to cameras (#801) */
  cctv?: [string, number][];
  lootGot?: string[];
  chopCooldown: number;
  /** Civilians who already gave up their wallet */
  robbed: number[];
  /** A line waiting for a bite. A fight doesn't survive a reload. */
  cast: (Omit<FishingLine, 'spot' | 'fight' | 'phase'> & { spot: string }) | null;
  taxi: (Omit<TaxiShift, 'pickup' | 'destination'> & { pickup: string; destination: string }) | null;
}

const hireSlot = (sim: GameSimulation, car: VehicleState) =>
  [...sim['savedFleet']].find(([key, v]) => v === car && key.startsWith('hire_'))?.[0];

function saveCars(sim: GameSimulation, bots: AgentState[]): SavedCar[] {
  const me = sim.getLocalAgent();
  return sim.vehicles.flatMap((car) => {
    if (isGuest(car)) return []; // a friend's, and their game keeps it
    const hire = hireSlot(sim, car);
    const mine = me.vehicleId === car.id;
    // a Front Raid under way brings its own crew back (#517)
    if (car.id === sim.frontRaid.carId && !mine) return [];
    const spawn = sim.city.spawns.find((s) => s.id === car.id);
    const moved = !spawn || Math.hypot(car.pos.x - spawn.x, car.pos.z - spawn.z) > 1;
    const wanted = mine || car.trunkSlots.length > 0 || car.id === sim.career.order?.carrier
      || (!hire && (moved || car.isPersonalOwned || bots.some((b) => b.vehicleId === car.id)));
    if (!wanted) return [];
    const { id, archetype, label, ownerId, isPersonalOwned, isStolen, hasRamBumper, locked, trunkOpen, trunkSlots, color, accentColor,
      health, disabled, pos, yaw, grounded, lastSafePos, lastSafeYaw, flats } = car, tucked = tuckedIn(car);
    return [{ id, archetype, label, ownerId, isPersonalOwned, isStolen, hasRamBumper, locked, trunkOpen, trunkSlots, color, accentColor,
      health, disabled, pos, yaw, grounded, lastSafePos, lastSafeYaw, flats, ...(tucked.length && { tucked }), garbageLoad: car.garbageLoad, hire, parked: !car.impounded && (!hire || mine) }];
  });
}

function save(sim: GameSimulation, at: number, tab: string, robbedBefore: number[]): Session {
  const me = sim.getLocalAgent();
  // Resume dismounted crews in their own car so the pursuit can continue after reload.
  const bots = sim.agents.filter((a) => a.isBot && !a.isFleetDriver && !isRaidCrew(a.id)).map((bot) => {
    const carId = sim['crewOnFoot'].members.get(bot.id)?.carId;
    return carId && bot.alive && !bot.vehicleId && sim.vehicles.some(v => v.id === carId && !v.driverId)
      ? { ...bot, vehicleId: carId } : bot;
  });
  const cast = sim.fishing.line?.phase === 'wait' ? sim.fishing.line : null;
  const { taxi } = sim;
  return {
    v: VERSION, at, tab,
    clock: sim.career.townClock ?? null,
    me: { pos: me.pos, yaw: me.yaw, pitch: me.pitch, health: me.health, slots: me.slots, packed: me.packed, backpack: me.backpack, activeSlot: me.activeSlot, vehicleId: me.vehicleId },
    riding: sim.rideAlong.ride?.driverId ?? false,
    cars: saveCars(sim, bots),
    bots: bots.map(({ id, pos, yaw, vehicleId, alive, health, botState, botHostileToLocal }) =>
      ({ id, pos, yaw, vehicleId, alive, health, botState, botHostileToLocal })),
    // things set down in the Hideout are in the career already
    items: sim.items.filter((i) => !i.consumed && !i.townLootId && !i.placedHideoutItemId && (!i.holderId || i.holderId === me.id)),
    airDropped: [...sim['airDroppedCrates']],
    search: sim.perception.save(sim.population?.people),
    policeStop: sim.policeStop,
    policeRespawn: [...sim['policeRespawnTimers']],
    heist: sim.activeHeist,
    heistCooldowns: sim.sharedHeists.saved(),
    cctv: sim.cameras.saved(),
    lootGot: sim.sharedLoot.saved(),
    chopCooldown: sim['chopShopCooldownSec'],
    robbed: [...robbedBefore, ...(sim.population?.people.filter((w) => w.robbed).map((w) => w.id) ?? [])],
    cast: cast && (({ spot, fight: _fight, phase: _phase, ...line }) => ({ spot: spot.id, ...line }))(cast),
    taxi: taxi && { ...taxi, pickup: taxi.pickup.id, destination: taxi.destination.id },
  };
}

const num = (n: unknown): number => {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error('unreadable session');
  return n;
};
const vec = (v: Vec3): Vec3 => ({ x: num(v.x), y: num(v.y), z: num(v.z) });

/** Where to stand: the same spot if there is still room, straight down if it was in the air, else the closest dry ground */
function standAt(sim: GameSimulation, pos: Vec3): Vec3 {
  const walls = [...sim['solidColliders'], ...sim.props.solid()];
  const surface = querySupportSurface(sim.city, pos.x, pos.z, pos.y);
  const spot = { x: pos.x, y: surface.y, z: pos.z };
  if (!surface.isWater && bodyFits(spot, AGENT_RADIUS, walls)) return spot;
  // at sea: the mainland, because there may be no boat on the nearest island
  const swimmer = { ...sim.getLocalAgent() };
  if (surface.isWater && liftAshore(swimmer, { pos } as VehicleState, sim.city, walls)) return swimmer.pos;
  const dry = nearestDryGround(sim.city, spot, walls);
  if (!dry) throw new Error('nowhere to stand');
  return dry;
}

/** Where to leave a car: where it stood, where it last stood safely, else close by. Null leaves it where login put it. */
function parkingSpot(sim: GameSimulation, car: VehicleState, saved: SavedCar, others: VehicleState[]): { pos: Vec3; yaw: number } | null {
  const { width, length, height, water } = VEHICLE_ARCHETYPES[car.archetype];
  const safe = vec(saved.lastSafePos);
  const fits = (p: Vec3, yaw: number): Vec3 | null => {
    const s = querySupportSurface(sim.city, p.x, p.z, p.y);
    if (s.isWater !== Boolean(water) || (!water && Math.abs(s.y - p.y) > 1)) return null;
    const pos = { x: p.x, y: water ? p.y : s.y, z: p.z };
    // a little smaller than the car, so one parked against a wall or another bumper counts as fine
    for (const along of [0, length / 2 - width / 2, width / 2 - length / 2]) {
      const c = { x: pos.x + Math.sin(yaw) * along, y: pos.y, z: pos.z + Math.cos(yaw) * along };
      if (resolveHorizontalCollisions(c, width * 0.4, height, sim.staticColliders).hit) return null;
    }
    const taken = others.some((v) => Math.abs(v.pos.y - pos.y) < 2 && footprintsOverlap({ ...pos, yaw, w: width * 0.8, d: length * 0.8 },
      { ...v.pos, yaw: v.yaw, w: VEHICLE_ARCHETYPES[v.archetype].width * 0.8, d: VEHICLE_ARCHETYPES[v.archetype].length * 0.8 }));
    return taken ? null : pos;
  };
  const here = (saved.grounded || water) && fits(vec(saved.pos), num(saved.yaw));
  if (here) return { pos: here, yaw: saved.yaw };
  const yaw = num(saved.lastSafeYaw);
  for (let r = 0; r <= 40; r += 2) {
    const n = Math.max(1, r * 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const pos = fits({ x: safe.x + Math.sin(a) * r, y: safe.y, z: safe.z + Math.cos(a) * r }, yaw);
      if (pos) return { pos, yaw };
    }
  }
  return null;
}

/** The car in this world that a saved one was, spawned again if login doesn't make it (a night cruiser, say) */
function findCar(sim: GameSimulation, saved: SavedCar): VehicleState | undefined {
  const known = saved.hire ? sim['savedFleet'].get(saved.hire) : sim.vehicles.find((v) => v.id === saved.id);
  if (known || saved.hire || !VEHICLE_ARCHETYPES[saved.archetype]) return known;
  const spawn = sim.city.spawns.find((s) => s.id === saved.id.replace(/^curfew_/, '').replace(/~\d+$/, ''));
  if (spawn) sim['spawnVehicle']({ ...spawn, id: saved.id });
  else sim.spawnPlayerVehicle(saved.archetype, saved.pos).id = saved.id;
  return sim.vehicles[sim.vehicles.length - 1];
}

function restoreCars(sim: GameSimulation, session: Session): Map<string, VehicleState> {
  const me = sim.getLocalAgent();
  // the player's own car gets its place first
  const saved = [...session.cars].sort((a, b) => Number(b.id === session.me.vehicleId) - Number(a.id === session.me.vehicleId));
  const cars = new Map<string, VehicleState>();
  for (const s of saved) {
    const car = findCar(sim, s);
    if (car && sim.vehicles.includes(car)) cars.set(s.id, car);
  }
  const waiting = new Set(cars.values());
  for (const s of saved) {
    const car = cars.get(s.id);
    if (!car) continue;
    waiting.delete(car);
    if (car.archetype === 'garbage_truck') {
      car.garbageLoad = clamp(Math.floor(num(s.garbageLoad ?? 0)), 0, GARBAGE_TRUCK_CAPACITY);
    }
    const { label, ownerId, isPersonalOwned, isStolen, hasRamBumper, locked, trunkOpen, color, accentColor, disabled } = s;
    car.trunkSlots = [];
    car.tucked = undefined;
    if (!s.parked || car.impounded) continue;
    Object.assign(car, { label, ownerId, isPersonalOwned, isStolen, hasRamBumper, locked, trunkOpen, color, accentColor, disabled });
    car.health = clamp(num(s.health), 0, car.maxHealth);
    car.flats = num(s.flats ?? 0) & ALL_FLAT;
    const spot = parkingSpot(sim, car, s, sim.vehicles.filter((v) => v !== car && !waiting.has(v)));
    if (!spot) continue;
    Object.assign(car, { pos: spot.pos, yaw: spot.yaw, lastSafePos: { ...spot.pos }, lastSafeYaw: spot.yaw, grounded: true,
      vel: { x: 0, y: 0, z: 0 }, speed: 0, pitch: 0, roll: 0, steerAngle: 0, airTime: 0, airTilt: 0 });
  }
  for (const car of cars.values()) if (car.driverId === me.id) car.driverId = null;
  me.vehicleId = null;
  return cars;
}

function restoreBots(sim: GameSimulation, session: Session, cars: Map<string, VehicleState>): void {
  const known = session.bots.flatMap((s) => {
    if (!sim.agents.some((a) => a.id === s.id) && s.id.startsWith('driver_curfew_')) {
      const spawnId = s.id.slice('driver_'.length);
      const name = sim.vehicles.find((v) => v.id === spawnId)?.label;
      if (name) sim['spawnDriver']({ spawnId, id: s.id, name, gang: null, police: true });
    }
    const bot = sim.agents.find((a) => a.id === s.id);
    return bot ? [{ s, bot }] : [];
  });
  // everyone out first: who drives what may have changed since login
  for (const { bot } of known) {
    const car = sim.vehicles.find((v) => v.driverId === bot.id);
    if (car) car.driverId = null;
    bot.vehicleId = null;
  }
  for (const { s, bot } of known) {
    Object.assign(bot, { pos: vec(s.pos), yaw: num(s.yaw), vel: { x: 0, y: 0, z: 0 }, alive: s.alive === true, health: num(s.health),
      botState: s.botState, botHostileToLocal: s.botHostileToLocal });
    const car = s.vehicleId ? cars.get(s.vehicleId) : undefined;
    if (!car) continue;
    car.driverId = car.ownerId = bot.id;
    bot.vehicleId = car.id;
    bot.pos = { ...car.pos };
    if (bot.isPolice) sim['policeFleet'].assign(bot.id, car.id);
  }
}

/** Every item gets a new id, because login numbers them from the start. Returns the ids they had. */
function restoreItems(sim: GameSimulation, session: Session, cars: Map<string, VehicleState>): Map<string, ItemEntity> {
  const me = sim.getLocalAgent();
  const { career } = sim;
  const byOldId = new Map<string, ItemEntity>();
  for (const s of session.items) {
    if (!ITEM_TEMPLATES[s.kind] || byOldId.has(s.id)) continue;
    if (s.secretStashId && career.takenSecretCrateIds?.includes(s.secretStashId)) continue;
    const item = createItem(s.kind, vec(s.pos));
    byOldId.set(s.id, Object.assign(item, { ...s, id: item.id, pos: item.pos, vel: vec(s.vel), value: num(s.value), holderId: null, inVehicleTrunkId: null }));
    fillTrashBag(item, item.trashCount); // a bag saved when five pieces filled it says so on its label
  }
  // set down in the Hideout: login made these from its own copy of the career
  const placed = sim.items.filter((item) => {
    const record = career.placedHideoutItems.find((p) => p.id === item.placedHideoutItemId);
    if (record) record.printer = item.printer = record.printer ?? item.printer;
    return record;
  });
  sim.items = [...placed, ...byOldId.values()];

  const free = new Set(byOldId.values());
  const take = (id: string | null): ItemEntity | null => {
    const item = id === null ? undefined : byOldId.get(id);
    return item && free.delete(item) ? item : null;
  };
  me.slots = [0, 1, 2].map((slot) => {
    const item = take(session.me.slots[slot] ?? null);
    if (item) Object.assign(item, { holderId: me.id, grounded: false });
    return item?.id ?? null;
  });
  me.backpack = session.me.backpack === true;
  me.packed = [];
  for (const p of session.me.packed ?? []) {
    const item = byOldId.get(p.id);
    if (!item || !free.has(item) || !Object.hasOwn(spaces, p.space) || !fits(me, sim.items, item, p)) continue;
    free.delete(item);
    Object.assign(item, { holderId: me.id, grounded: false });
    me.packed.push({ ...p, id: item.id });
  }
  me.activeSlot = clamp(Math.round(num(session.me.activeSlot)), 0, 2);
  for (const s of session.cars) {
    const car = cars.get(s.id);
    for (const id of car ? s.trunkSlots : []) {
      const item = take(id);
      if (!item) continue;
      item.inVehicleTrunkId = car!.id;
      car!.trunkSlots.push(item.id);
      if (s.tucked?.includes(id)) toggleTuck(car!, item);
    }
  }
  return byOldId;
}

/** Cargo that got lost goes back to its depot or packing area, as it does at login; the rest stays as it was */
function recoverLostCargo(sim: GameSimulation): void {
  sim['stageMovingCargo'](sim.getLocalAgent());
  const job = sim.career.activeFreightJob;
  if (job?.kind !== 'pallet') return;
  const out = sim.items.filter((i) => i.freightJobId === job.id && !i.consumed);
  const racked = Object.values(sim.career.storedRoadCars).flat().filter((i) => i.freightJobId === job.id);
  if (out.length + racked.length === (FREIGHT_JOBS[job.offerIndex ?? 0].cargo === 'heavy' ? 2 : 1)) return;
  for (const item of out) sim['removeFreight'](item);
  sim['spawnContractCargo']();
}

function restoreFare(sim: GameSimulation, session: Session, cars: Map<string, VehicleState>): boolean {
  const stand = (id: string) => sim.city.freightNodes.find((n) => n.id === id);
  const { taxi } = session;
  const car = taxi && cars.get(taxi.carId);
  const pickup = taxi && stand(taxi.pickup);
  const destination = taxi && stand(taxi.destination);
  if (!car || !pickup || !destination || sim.getLocalAgent().vehicleId !== car.id) return false;
  // the cab comes back at a standstill: that is not hard braking
  sim.taxi = { ...taxi, pickup, destination, carId: car.id, lastHealth: car.health, lastVel: undefined, push: 0 };
  return true;
}

function restore(sim: GameSimulation, saved: NonNullable<ReturnType<typeof readSuspendedSave>>, session: Session, away: number): void {
  const { career } = saved;
  const { activeFreightJob: job, pinnedWaypoint: pin } = career;
  migrateCareerForCity(career, sim.city); // takes a cab fare off you, which restoreFare can give back
  career.heat = clamp(num(career.heat), 0, 5);
  // ?bay= can put login in another home than the one you left
  if (career.activeHideoutId !== sim.career.activeHideoutId) throw new Error('another home');
  sim.career = career;
  const me = sim.getLocalAgent();
  me.utilityBelt = career.utilityBelt;
  me.masked = career.maskOn === true;

  const cars = restoreCars(sim, session);
  restoreBots(sim, session, cars);
  const items = restoreItems(sim, session, cars);
  const carId = (id: string | null | undefined) => (id ? cars.get(id)?.id ?? null : null);
  if (career.order?.bulky && career.order.carrier) career.order.carrier = carId(career.order.carrier) ?? career.order.carrier;

  const car = session.me.vehicleId ? cars.get(session.me.vehicleId) : undefined;
  if (car && !car.driverId && !car.impounded) {
    car.driverId = me.id;
    me.vehicleId = car.id;
  }
  me.pos = me.vehicleId ? { ...car!.pos } : standAt(sim, vec(session.me.pos));
  me.yaw = me.vehicleId ? car!.yaw : num(session.me.yaw);
  Object.assign(me, { vel: { x: 0, y: 0, z: 0 }, pitch: clamp(num(session.me.pitch), -PITCH_LIMIT, PITCH_LIMIT), grounded: true, lastGroundY: me.pos.y,
    health: clamp(num(session.me.health), 1, 120), insideBuildingId: getContainingInteriorBuilding(sim.city, me.pos)?.id ?? null });
  for (const id of [...me.slots, ...(me.packed ?? []).map(p => p.id)]) {
    const item = sim.items.find((i) => i.id === id);
    if (item) item.pos = { ...me.pos };
  }
  recoverLostCargo(sim);
  sim.lockedCrates.relink();
  sim.storeParcel.recover(true); // saved before parcels were things you carry

  sim['airDroppedCrates'] = new Set(session.airDropped.flatMap((id) => items.get(id)?.id ?? []));
  sim.sharedHeists.restore(session.heistCooldowns.map(([id, sec, own]) => [id, num(sec), own]), away);
  sim.cameras.restore(session.cctv, away);
  sim.sharedLoot.restore(session.lootGot);
  sim['policeRespawnTimers'] = new Map(session.policeRespawn.map(([id, sec]) => [id, num(sec)]));
  sim['chopShopCooldownSec'] = num(session.chopCooldown);
  sim.activeHeist = session.heist;
  const { policeStop, cast } = session;
  sim.policeStop = policeStop && { ...policeStop, carId: carId(policeStop.carId), anchor: policeStop.anchor && { ...me.pos } };
  const spot = sim.fishing.spots.find((s) => s.id === cast?.spot);
  sim.fishing.line = cast && spot ? {
    phase: 'wait', spot, age: num(cast.age), charge: num(cast.charge), from: vec(cast.from), yaw: num(cast.yaw), distance: num(cast.distance),
    fish: cast.fish && FISH[cast.fish.fish] ? { fish: cast.fish.fish, lb: num(cast.fish.lb) } : null,
    nibbles: cast.nibbles.map(num), take: num(cast.take), fight: null, record: false,
  } : null;
  const { search } = session;
  sim.perception.restore({
    ...search,
    calls: search.calls.map((c) => ({ source: vec(c.source), identifies: c.identifies === true, remaining: num(c.remaining) })),
    zones: search.zones.map((z) => ({ pos: vec(z.pos), level: num(z.level), radius: num(z.radius), quiet: num(z.quiet) })),
    unseen: num(search.unseen),
    lastCar: carId(search.lastCar) ?? undefined,
    usedCars: search.usedCars.flatMap((id) => carId(id) ?? []),
  });

  const say = sim.sandbox.pushEvent;
  sim.sandbox.eventLog = [];
  const flying = car && me.vehicleId === car.id && VEHICLE_ARCHETYPES[car.archetype].air && !session.cars.find((c) => c.id === session.me.vehicleId)?.grounded;
  say(flying ? "Welcome back. You were in the air, so your plane is back where it last stood." : "Welcome back. You're where you left off.", 'gold');
  if (session.riding) {
    const beside = me.pos;
    me.pos = vec(session.me.pos); // a boat's seat is not on dry ground
    if (!sim.rideAlong.resume(String(session.riding), me, sim.vehicles, sim.items, sim['solidColliders'])) {
      me.pos = beside;
      say('Your ride moved on without you.', 'info');
    }
  }
  if (job?.kind === 'taxi') {
    if (restoreFare(sim, session, cars)) Object.assign(career, { activeFreightJob: job, pinnedWaypoint: pin });
    else say('Your cab fare was cancelled.', 'info');
  }
}

/** The cracked vault stays open for as long as the lab is locked down, or its sample cases would be shut in until the next heist */
function reopenLabVault(sim: GameSimulation, session: Session, away: number): void {
  const left = (session.heistCooldowns.find(([id]) => id === 'heist_synchem_lab')?.[1] ?? 0) - away;
  const vault = sim.doors.find(({ def }) => def.id === LAB_VAULT_DOOR);
  if (vault && left > 0) pressDoor(vault, left);
}

/**
 * Decrypter Keys opened locked crates before the Cracker did (#15). The save guard set them aside as goods this version
 * doesn't know, wherever they were: each comes back as the $1,000 Clean one opening costs, and an order as what was paid.
 */
function refundDecrypterKeys(sim: GameSimulation): void {
  const { career } = sim, KEY = 'decrypter_key';
  let clean = 0, dirty = 0;
  for (const [place, things] of Object.entries(career.kept ?? {})) {
    const left = (things as { kind?: unknown; product?: unknown; price?: unknown; dirty?: unknown }[]).filter((x) => {
      if (x.kind !== KEY && x.product !== KEY) return true;
      const paid = typeof x.price === 'number' && x.price > 0 && x.price <= 1200 ? x.price : CRACKER_FEE;
      if (x.product === KEY && x.dirty === true) dirty += paid;
      else clean += x.product === KEY ? paid : CRACKER_FEE;
      return false;
    });
    if (left.length) career.kept![place] = left;
    else delete career.kept![place];
  }
  if (!clean && !dirty) return;
  career.cleanCash += clean;
  career.dirtyCash += dirty;
  const back = [clean && `$${clean.toLocaleString()} Clean`, dirty && `$${dirty.toLocaleString()} Dirty`].filter(Boolean).join(' and ');
  sim.sandbox.pushEvent(`Decrypter Keys are gone: you got ${back} back. Somebody in town opens crates now.`, 'gold');
}

export class SavedSession {
  private readonly tab = `${Date.now()}-${Math.random()}`;
  private inStep = false;
  private due = false;
  private lastSave = 0;
  private lastHeat = 0;
  private raidOn = false;
  private unsaved = false;
  /** From the resumed session, until the civilians have loaded */
  private robbed: number[] = [];

  /** `now` is the real time in ms */
  constructor(private readonly sim: GameSimulation, private readonly now: () => number = Date.now) {}

  /** Logging in: back where you were, or in your bed. True when the session was resumed. */
  start(): boolean {
    const away = this.awaySec(); // asked first: a session that can't be resumed is gone after trying
    const resumed = this.resume();
    if (!resumed) this.sim.wakeAtBed();
    this.sim.resumeCritical(resumed);
    // resumed or not, leaving the game doesn't stop a Front Raid (#517)
    this.sim.frontRaid.catchUp(this.sim.city, this.sim.career, away, (text, tone) => this.sim.sandbox.pushEvent(text, tone));
    this.returnGoods();
    refundDecrypterKeys(this.sim);
    this.attach();
    this.write();
    return resumed;
  }

  /** Goods another version saved and this one knows: on the floor in front of you. In a car they wait for a next time. */
  private returnGoods(): void {
    const { sim } = this;
    const me = sim.getLocalAgent();
    if (me.vehicleId) return;
    const goods = takeKnownGoods(sim.career);
    for (const saved of goods) {
      const item = createItem(saved.kind, me.pos);
      sim.items.push(Object.assign(item, saved, { id: item.id, pos: { ...me.pos, y: me.pos.y + 0.5 }, vel: { x: 0, y: 0, z: 0 },
        holderId: null, inVehicleTrunkId: null, grounded: false }));
    }
    if (goods.length) sim.sandbox.pushEvent(`At your feet, kept from another version of the game: ${goods.map((g) => g.label).join(', ')}.`, 'gold');
  }

  /** The player is in the town, past the join screen: what they have to know about the save they started from */
  entered(): void {
    const replaced = replacedSave(this.sim.career);
    if (!replaced) return;
    const { sandbox } = this.sim;
    sandbox.pushEvent(`Your saved game couldn't be read, so you're starting a new one. ${replaced.kept ? 'The old save was kept, not deleted.' : "There was no room to keep the old save."}`, 'alert');
    sandbox.eventLog[0].age = -NOTICE_EXTRA_SEC;
  }

  /** From here on every save of this career has the session in it. Needed again after the world is reset. */
  attach(): void {
    this.sim.session = this;
    this.lastHeat = this.sim.career.heat;
    this.raidOn = Boolean(this.sim.career.activeRaid);
    writeSessionWith(this.sim.career, {
      hold: () => {
        // The rest of a step may still move the goods that were just paid for, so saves wait for its end. A save from a
        // menu is written at once, and again after the next step for the same reason.
        this.due = true;
        return this.inStep;
      },
      capture: () => {
        try {
          return save(this.sim, this.now(), this.tab, this.robbed);
        } catch (error) {
          console.error('Could not save the session', error); // the career still gets saved
          return undefined;
        }
      },
    });
  }

  /** Real seconds since the save was written. 0 when that's unknown (no session, or an older build played on without it) or the clock was set back. */
  private awaySec(): number {
    const saved = readSuspendedSave(this.sim.career);
    const session = saved?.session as Partial<Session> | null | undefined;
    const clock = saved?.career.townClock;
    if (typeof session?.at !== 'number' || session.clock?.timeSec !== clock?.timeSec || session.clock?.day !== clock?.day) return 0;
    return Math.max(0, this.now() - session.at) / 1000;
  }

  private resume(): boolean {
    try {
      const saved = readSuspendedSave(this.sim.career);
      if (!saved) return false;
      const session = saved.session as Session;
      const { townClock } = saved.career;
      if (session.v !== VERSION || !(Math.abs(this.now() - session.at) < RESUME_WITHIN_MS)
        || session.clock?.timeSec !== townClock?.timeSec || session.clock?.day !== townClock?.day) {
        if (Math.abs(this.now() - session.at) >= RESUME_WITHIN_MS && this.sim.career.activeSmuggleRun) {
          const run = this.sim.career.activeSmuggleRun;
          if (run.hazards) {
            const c = cancelSmuggleRun(run.hazards);
            this.sim.career.cleanCash += c.returnedDeposit;
          }
          this.sim.career.activeSmuggleRun = null;
          saveCareerToStorage(this.sim.career);
        }
        return false;
      }
      if (!isSoundSession(session)) throw new Error('unreadable session');
      const robbed = session.robbed.map(num);
      restore(this.sim, saved, session, Math.max(0, this.now() - session.at) / 1000);
      this.robbed = robbed;
      reopenLabVault(this.sim, session, Math.max(0, this.now() - session.at) / 1000);
      return true;
    } catch (error) {
      console.warn('Could not resume the session', error);
      this.sim.resetWorld(); // whatever was half restored is gone; login already saved a career without the session
      return false;
    }
  }

  beginStep(): void {
    this.inStep = true;
    if (!this.robbed.length || !this.sim.population) return;
    for (const w of this.sim.population.people) if (this.robbed.includes(w.id)) w.robbed = true;
    this.robbed = [];
  }

  endStep(): void {
    this.inStep = false;
    const { elapsedSec, career } = this.sim;
    // new Heat and a new Front Raid are saved at once, so killing the tab doesn't shake the police off either
    const save = this.due || career.heat > this.lastHeat || (Boolean(career.activeRaid) && !this.raidOn) || (elapsedSec - this.lastSave >= SESSION_SAVE_SEC && this.ownsSave());
    this.lastHeat = career.heat;
    this.raidOn = Boolean(career.activeRaid);
    if (save) this.write();
    else if (elapsedSec - this.lastSave >= SESSION_SAVE_SEC) this.lastSave = elapsedSec;
  }

  /** Leaving or hiding the page */
  leave(): void {
    this.inStep = false;
    if (this.ownsSave()) this.write();
  }

  private write(): void {
    const saved = saveCareerToStorage(this.sim.career);
    if (!saved && !this.unsaved) this.sim.sandbox.pushEvent("Your game isn't being saved: this browser's storage is full or blocked.", 'alert');
    this.unsaved = !saved;
    this.due = false;
    this.lastSave = this.sim.elapsedSec;
  }

  /** False when another tab has written this career since, or it was erased: an old tab must not put its own game back */
  private ownsSave(): boolean {
    return storedSave(this.sim.career)?.includes(`"tab":"${this.tab}"`) ?? false;
  }
}
