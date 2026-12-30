import type { SimContext } from '../sim/featureModule';
import { createIdGen, createSimRng, createTownClock, formatTownClock, tickTownClock, townHours } from '../sim/simClock';
import { deliveryPay, curfewLight } from '../data/curfew';
import { tickPrinters } from '../modes/printers';
import { fitsHideout, blockPrinters } from '../sim/placement';
import { collectParcel, deliverFixture, loadParcel } from './storeFixture';
import { whyNotInTrunk } from '../sim/itemSystem';
import { actionRate, payRate } from '../data/essentials';
import { PhoneMenu } from '../render/burnerPhone';
import { chopPay } from '../sim/carTheft';
import { SWING_ANGLE } from '../sim/doors';
import type { Vec3 } from '../data/types';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { navFile, navHash } from './bakeNav';
import { audibleTraffic } from '../audio/trafficAudio';
import { TrafficFleet, trafficCount } from '../sim/traffic';
import { TrafficMeshes } from '../render/trafficMeshes';
import { createPopulation, crossingBusy, PedestrianPopulation } from '../sim/pedestrians';
import { canHear, canSee, Perception } from '../sim/perception';
import { navCoverage } from './navCoverage';
import { centre, gridProvider, type Bake } from '../sim/pedestrianNav';
import { findStreetLampPositions, isInsideRoad } from '../data/streetLamps';
import { findConnectedRoadPath } from '../sim/pathfinding';
import { CameraRig } from '../render/cameraRig';
import { PROP_ASSETS, propColliderBox, type PropAssetId, type PropInstance } from '../data/propLibrary';
import { RESPAWN_SEC } from '../sim/propCollision';
import { corners } from '../sim/propPhysics';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { LITTER_BAG } from '../data/litterConfig';
import { allCollectableLitter } from '../sim/garbageHustle';
import { SIDEWALK_W, streetLayout, pedestrianCrossings } from '../data/streetLayout';
import { PROP_PARTS } from '../render/propMeshes';
import { createCameraCollisionWorld, sightBlockedByCity } from '../render/cameraCollision';
import { buildShotFloorBoxes, castRay } from '../sim/ballistics';
import { createEmptyPlayerInput, roadRoute } from '../sim/botAI';
import { AgentHarness } from './agentHarness';
import { crewScenarios } from './crewScenarios';
import { civilianScenarios } from './civilianScenarios';
import { crewMapScenarios } from './crewMapScenarios';
import { gunScenarios } from './gunScenarios';
import { holdUpScenarios } from './holdUpScenarios';
import { onFootAIScenarios } from './onFootAIScenarios';
import { HARBOR_CITY } from '../data/harborCity';
import { purchaseHideout, tickCareerEconomy } from '../modes/economy';
import { SETTLE_SEC } from '../sim/itemScreens';
import { GameSimulation } from '../sim/simulation';
import { buildSolidColliders, querySupportSurface } from '../sim/math';
import { createNorthExchange } from '../data/northExchange';
import type { AgentState, BuildingDef, PlayerInput, PrinterKind } from '../data/types';
import { refundLegacyRacks } from '../modes/printers';
import { QUICK_STOP_LOTS } from '../data/quickStops';
import { FIRST_UNIT_BAY, HIDEOUT_AREAS } from '../data/hideoutAreas';
import { hiddenRoom, hideoutBackYaw, getHideoutListing, getHideoutKeypadWorldPos, getHideoutPlacementSlots, getHideoutStorageWorldPos } from '../data/hideoutCatalog';
import { coolerPowered } from '../modes/coolerPower';
import { FREIGHT_JOBS } from '../data/economyConfig';
import { tryPickupNearestItem, giveItemToAgent, loadOrUnloadVehicleTrunk, spillOneItemOnImpact } from '../sim/itemSystem';
import { stepAgentOnFoot, tryToggleEnterExitVehicle } from '../sim/agentPhysics';
import { isNavigableWater } from '../sim/boatPhysics';
import { resolveVehicleToVehicleCollisions, stepVehiclePhysics } from '../sim/vehiclePhysics';
import { validateCitySpatialInvariants } from '../sim/spatialValidator';
import { ITEM_TEMPLATES, PRINTER_CATALOG } from '../data/itemConfig';
import { gpsCurbPoint, gpsPlaces, gpsRoute, gpsZoomCenter, pickGpsPin } from '../render/gpsMinimap';
import { resolveCityPlacementVec3 } from '../data/sites';
import { findNearestRoadNode, findRoadPath } from '../sim/pathfinding';
import * as THREE from 'three';
import { createItem } from '../sim/itemSystem';
import { glowsAtNight } from '../render/atmosphere';
import { KOI_COUNT, KOI_POND_WIDTH, KOI_SCALE, KoiPond, koiEventsBetween } from '../render/koiPond';
import { batchStaticMeshes } from '../render/staticBatcher';
import { leaveCell } from './leaveCell';
import { SAVE_SCHEMA_VERSION, createInitialCareerState, markEphemeralCareer, migrateCareerSave, cleanFunds, BUST_FINE_PER_HEAT, buyFrontBusiness, raiseExposure, EXPOSURE_MAX, IMPOUND_FEE, FRONT_DAILY_LAUNDER_CAP, launderAtFront, loadCareerFromStorage, payClean, saveCareerToStorage } from '../modes/economy';

/**
 * Playable scenario tests: each one plays a real gameplay loop through the agent harness
 * (autopilot + button presses, same inputs as a human) and asserts the outcome.
 * Cheats are only used for setup that would otherwise take minutes of grinding.
 *
 *   npm run test:scenarios            # all scenarios
 *   npm run test:scenarios -- fence   # only scenarios whose name contains "fence"
 */

type Obs = ReturnType<AgentHarness['observe']>;

class AssertionFailed extends Error {}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

function arrived(h: AgentHarness, target: string, opts: Parameters<AgentHarness['goto']>[1] = {}): void {
  const r = h.goto(target, { timeoutSec: 150, ...opts });
  expect(r.status === 'arrived', `goto ${target} -> ${r.status} (${r.distanceRemaining}m left${r.note ? `, ${r.note}` : ''})`);
}

/** Walk to a pallet, then stand on its far side from the parked car: right beside the car, [E] means the car */
function reachPallet(h: AgentHarness, id: string): void {
  arrived(h, id, { radius: 2 });
  const pallet = h.sim.items.find((i) => i.id === id)!.pos;
  const car = h.sim.vehicles.reduce((a, b) => (Math.hypot(a.pos.x - pallet.x, a.pos.z - pallet.z) < Math.hypot(b.pos.x - pallet.x, b.pos.z - pallet.z) ? a : b)).pos;
  const d = Math.hypot(car.x - pallet.x, car.z - pallet.z) || 1;
  h.cheatTeleport(pallet.x + ((pallet.x - car.x) / d) * 1.2, pallet.z + ((pallet.z - car.z) / d) * 1.2, 0);
}

/** On foot in the middle of your own hideout, with the day clock's other goings-on left alone */
function rollClock(h: AgentHarness): void {
  const { sim } = h;
  const c = sim.career;
  if (c.hideoutRaidAtSec !== null) {
    c.dayTimeSec = c.hideoutRaidAtSec;
    h.wait(.05);
  }
  c.dayTimeSec = c.dayLengthSec - .01;
  tickCareerEconomy(c, sim.city, false, .02, sim.sandbox.pushEvent, sim.hideoutRaidRoll);
}

function enterHideout(h: AgentHarness): BuildingDef {
  if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
  const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId)!;
  h.cheatTeleport(home.x, home.z, home.baseY, 0);
  return home;
}

function placeEssential(h: AgentHarness, kind: string, slot = 'floor_3') {
  const home = enterHideout(h);
  h.sim.career.cleanCash += 8000;
  deliverFixture(h.sim, kind);
  const inv = h.sim.career.placeableInventory.at(-1)!;
  expect(inv?.kind === kind, `Could not buy ${kind}`);
  facePrinterSlot(h, home, slot);
  expect(h.sim.hideoutStartPlacementFromInventory(inv.id) && h.sim.hideoutConfirmPlacement(), `Could not place ${kind}`);
  return h.sim.career.placedHideoutItems.at(-1)!;
}

/** Buy a printer and place it on a floor slot, facing it from 2 m away. */
function placePrinter(h: AgentHarness, kind: PrinterKind, slotId: string) {
  const home = enterHideout(h);
  h.sim.career.cleanCash += PRINTER_CATALOG[kind].costDirty;
  const stored = h.sim.career.placeableInventory.length;
  deliverFixture(h.sim, `${kind}`);
  expect(h.sim.career.placeableInventory.length === stored + 1, `${kind} not bought: ${h.observe().events}`);
  facePrinterSlot(h, home, slotId);
  expect(h.sim.hideoutStartPlacementFromInventory(h.sim.career.placeableInventory.at(-1)!.id), 'placement should start');
  expect(h.sim.hideoutConfirmPlacement(), `${kind} could not be placed at ${slotId}: ${h.observe().events}`);
  h.wait(0.1);
  return h.sim.career.placedHideoutItems.at(-1)!;
}

function facePrinterSlot(h: AgentHarness, home: BuildingDef, slotId: string): void {
  const slot = getHideoutPlacementSlots(home).find((x) => x.id === slotId)!;
  h.cheatTeleport(slot.x, slot.z - 2.2, home.baseY, 0);
}

/** Opens the printer you're facing and takes it off its spot */
function pickUpPrinter(h: AgentHarness): void {
  h.press('interact');
  h.screen('pick_up');
}

/** Holds [E] down for this long, then lets go */
function holdInteract(h: AgentHarness, seconds: number): void {
  h.wait(1 / 60, { interact: true, interactHeld: true });
  h.wait(seconds, { interactHeld: true });
  h.wait(0.1);
}

/** Runs with an in-memory localStorage, so a second simulation really loads what the first one saved */
function withSaves(run: () => void): void {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
  });
  try {
    run();
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
}

/** A placed prop of this asset on the kerb of a north-south road, and the x direction from it toward the road */
function kerbProp(h: AgentHarness, asset: PropAssetId): { prop: PropInstance; dir: number } {
  for (const prop of streetLayout(h.sim.city).props) {
    if (prop.asset !== asset) continue;
    const road = h.sim.city.roads.find((r) => r.orientation === 'ns' && Math.abs(prop.x - r.x) > r.width / 2 && Math.abs(prop.x - r.x) < r.width / 2 + 3.5 && Math.abs(prop.z - r.z) < r.depth / 2 - 10);
    if (!road) continue;
    const dir = Math.sign(road.x - prop.x);
    // a clear run-up: nothing else solid in the 8 m of road and sidewalk in front of the prop
    const blocked = [...h.sim.staticColliders, ...h.sim.props.solid()].some((b) => b.id !== prop.id && b.maxZ > prop.z - 3 && b.minZ < prop.z + 3 && b.maxX > Math.min(prop.x, prop.x + dir * 8) && b.minX < Math.max(prop.x, prop.x + dir * 8));
    // and no traffic about (a passing patrol car would knock it over mid-test)
    if (!blocked && !h.sim.vehicles.some((c) => c.driverId !== h.sim.getLocalAgent().id && Math.hypot(c.pos.x - prop.x, c.pos.z - prop.z) < 30)) return { prop, dir };
  }
  throw new Error(`no ${asset} with a clear run-up on a north-south kerb`);
}

const nearestItem = (o: Obs, kind: string) => o.nearby.items.find((i) => i.kind === kind);

interface Scenario {
  name: string;
  /** World seed; defaults to 1337. Use the seed from an issue's repro to replay it. */
  seed?: number;
  city?: typeof createNorthExchange;
  run: (h: AgentHarness) => void | Promise<void>;
}

const scenarios: Scenario[] = [
  {
    name: 'freight (#27): walk to the free truck, load two steel pallets and drive home',
    run: h => {
      const truck = h.sim.vehicles.find(v => v.id === 'spawn_freight_truck')!;
      const before = h.sim.career.cleanCash;
      h.press('enter_exit');
      arrived(h, truck.id, { radius: 2.5, fast: true });
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle() === truck, 'free truck inaccessible');
      h.menu('freight:2');
      arrived(h, 'job', { radius: 5, fast: true });
      h.press('enter_exit');
      for (const item of h.sim.items.filter(i => i.freightJobId)) {
        arrived(h, item.id, { radius: 1.4 });
        h.press('interact');
        arrived(h, `rear:${truck.id}`, { radius: 1.2 });
        if (!truck.trunkOpen) h.press('interact');
        h.press('interact');
      }
      expect(truck.trunkSlots.length === 2, 'both pallets must fit in the truck');
      arrived(h, truck.id, { radius: 2.5 });
      h.press('enter_exit');
      h.wait(.2);
      const apron = resolveCityPlacementVec3(h.sim.city, 'freight_dock_bay');
      arrived(h, `${apron.x},${apron.z - 18}`, { radius: 3 });
      arrived(h, 'job', { radius: 4 });
      h.hold({ handbrake: true }, 1);
      expect(!h.sim.career.activeFreightJob && h.sim.career.cleanCash > before, 'truck delivery paid');
    },
  },
  {
    name: 'freight (#27): explain a refused hand delivery on the dock',
    run: h => {
      const s = h.sim;
      h.press('enter_exit');
      s.career.freightCompleted = 10;
      h.menu('freight:1');
      const job = s.career.activeFreightJob!;
      const drop = s.city.freightNodes.find(n => n.id === job.dropoffNodeId)!;
      const item = s.items.find(i => i.freightJobId === job.id)!;
      expect(giveItemToAgent(s.getLocalAgent(), item), 'lift pallet');
      h.cheatTeleport(drop.x, drop.z, drop.baseY);
      h.wait(.2);
      expect(!item.consumed && h.observe().prompt?.includes('van or truck'), 'explain required vehicle');
    },
  },
  ...FREIGHT_JOBS.filter((offer) => !offer.illegal).map((offer, index): Scenario => ({
    name: `freight (#27): ${offer.cargo} · vehicle fit, settlement and reputation`,
    run: h => {
      const s = h.sim, c = s.career, me = s.getLocalAgent();
      const truck = s.vehicles.find(v => v.id === 'spawn_freight_truck')!;
      expect(truck.ownerId === me.id && !truck.locked, 'starter truck must be usable');
      h.press('enter_exit');
      if (offer.unlock) {
        h.menu(`freight:${index}`);
        expect(!c.activeFreightJob, 'locked job accepted');
      }
      c.freightCompleted = offer.unlock;
      h.menu(`freight:${index}`);
      const job = c.activeFreightJob!;
      const cargo = s.items.filter(i => i.freightJobId === job.id);
      expect(cargo.length === (index === 2 ? 2 : 1), 'wrong consignment');
      const dest = s.city.freightNodes.find(n => n.id === job.dropoffNodeId)!;
      truck.trunkOpen = true;
      for (const item of cargo) {
        expect(giveItemToAgent(me, item), 'cannot lift pallet');
        me.activeSlot = me.slots.indexOf(item.id);
        if (index === 2) {
          const vanId = h.cheatGiveVehicle('van');
          const van = s.vehicles.find(v => v.id === vanId)!;
          van.trunkOpen = true;
          expect(!loadOrUnloadVehicleTrunk(me, van, s.items).ok, 'van accepted steel');
        }
        expect(loadOrUnloadVehicleTrunk(me, truck, s.items).ok, 'cannot load truck');
      }
      me.vehicleId = truck.id;
      truck.driverId = me.id;
      const source = s.city.freightNodes.find(n => n.id === job.pickupNodeId)!;
      h.cheatTeleport(source.x, source.z, source.baseY);
      expect(job.pickedUp, 'load not dispatched');
      if (index === 5) expect(c.heat > 0, 'bullion did not draw police attention');
      if (index === 1) cargo[0].freightIntegrity = 80;
      if (index === 3) job.transitSec = offer.deadline + 1;
      if (index === 4) cargo[0].freightIntegrity = 70;
      if (index === 0) job.traveled = offer.routeMeters + 1;
      if (index === 2) {
        cargo[1].inVehicleTrunkId = null;
        truck.trunkSlots.pop();
      }
      const before = c.cleanCash;
      h.cheatTeleport(dest.x, dest.z, dest.baseY);
      if (index === 2) {
        expect(c.cleanCash === before && c.activeFreightJob === job, 'partial load paid');
        cargo[1].inVehicleTrunkId = truck.id;
        truck.trunkSlots.push(cargo[1].id);
      }
      h.wait(.15);
      const expected = Math.round(offer.payoutClean * [.9, .6, 1, .5, .7, 1][index]);
      expect(c.cleanCash === before + expected, `expected ${expected} got ${c.cleanCash - before}`);
      expect(!c.activeFreightJob && c.freightCompleted === offer.unlock + 1 && cargo.every(i => i.consumed), 'settle once');
      if (index === 4) expect(c.heat > 0, 'damaged solvents must trigger Heat');
    },
  })),
  {
    name: 'freight (#27): replacement and reload only leave one active consignment',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'freight-save' });
      h.menu('freight:0');
      const first = h.sim.items.find(i => i.freightJobId)!;
      h.menu('freight:2');
      h.menu('freight:1');
      expect(!first.consumed, 'confirmation must match the offer');
      h.menu('freight:1');
      expect(first.consumed, 'abandoned pallet left in world');
      expect(!h.observe().events.some(e => e.includes('Press again within')), 'stale replacement prompt');
      const next = new AgentHarness({ roomId: 'freight-save' });
      const job = next.sim.career.activeFreightJob!;
      expect(job.offerIndex === 1 && !job.pickedUp && next.sim.items.filter(i => i.freightJobId === job.id).length === 1, 'reload cargo at depot');
      next.dispose();
      h.dispose();
    }),
  },
  {
    name: 'seam (#5): SimFeatureModule lifecycle, offline command rejection, live resetWorld getters, and taxi module',
    run: h => {
      const s = h.sim;
      let ticks = 0;
      let resets = 0;
      let lastPingPlayer = '';
      let capturedCtx: SimContext | undefined;
      s.registerModule({
        id: 'test_ping',
        tick(ctx) { ticks++; capturedCtx = ctx; },
        handleCommand(_ctx, playerId, cmd) {
          if (cmd.type !== 'ping') return false;
          lastPingPlayer = playerId;
          return true;
        },
        reset(ctx) { resets++; capturedCtx = ctx; },
      });
      h.wait(0.1);
      expect(ticks > 0 && capturedCtx !== undefined, 'module tick fired');
      expect(s.dispatchCommand('local', { type: 'ping' }) && lastPingPlayer === 'local', 'local command routed');
      expect(!s.dispatchCommand('ghost', { type: 'ping' }), 'unknown player rejected');
      const p2 = createInitialCareerState(2);
      s.registerPlayer({ playerId: 'p2', agentId: 'agent_p2', bayIndex: 2, career: p2, online: false });
      expect(!s.dispatchCommand('p2', { type: 'ping' }), 'offline player rejected');
      s.resetWorld();
      expect(resets === 1, `expected 1 reset, got ${resets}`);
      const liveCtx = capturedCtx as unknown as SimContext;
      expect(liveCtx.items === s.items && liveCtx.vehicles === s.vehicles && liveCtx.agents === s.agents, 'live getters after resetWorld');
      // Real consumer: taxi module rejects online non-local player, handles local buy
      s.career.cleanCash = 5000;
      const p2Online = createInitialCareerState(2);
      s.registerPlayer({ playerId: 'p2_online', agentId: 'agent_p2o', bayIndex: 2, career: p2Online, online: true });
      expect(!s.dispatchCommand('p2_online', { type: 'taxi', payload: 'buy' }) && !s.career.taxiMedallion, 'taxi must reject non-local online player');
      expect(s.dispatchCommand('local', { type: 'taxi', payload: 'buy' }) && s.career.taxiMedallion, 'taxi module handled buy');
    },
  },
  {
    name: 'seam (#4): TownClock drives shared world hours while Outskirts pauses personal dayTimeSec',
    run: h => {
      enterHideout(h);
      const t0 = h.sim.getSnapshot().townClock.timeSec;
      const p0 = h.sim.career.dayTimeSec;
      h.wait(5);
      const snap = h.sim.getSnapshot();
      expect(snap.townClock.timeSec >= t0 + 4.9, `expected townClock to advance: ${t0} -> ${snap.townClock.timeSec}`);
      expect(h.sim.career.dayTimeSec === p0, `expected personal dayTimeSec paused in Outskirts: ${p0} -> ${h.sim.career.dayTimeSec}`);
    },
  },
  {
    name: 'seam (#3): multi-player online/offline timers, TownClock independence, and reload ID non-collision',
    run: () => withSaves(() => {
      const simA = new GameSimulation('det-a', undefined, HARBOR_CITY, 'seam3-a', 1, 4242);
      const simB = new GameSimulation('det-b', undefined, HARBOR_CITY, 'seam3-b', 1, 4242);
      for (let i = 0; i < 5; i++) {
        expect(simA.rng.next() === simB.rng.next(), `seed rng mismatch at ${i}`);
        expect(simA.nextId('order') === simB.nextId('order'), `seed id mismatch at ${i}`);
      }
      // Reload ID non-collision via persisted nextIdSeq
      const p1Id = simA.nextId('placed');
      saveCareerToStorage(simA.career);
      const reloaded = new GameSimulation('det-a2', undefined, HARBOR_CITY, 'seam3-a', 1, 4242);
      const nextId = reloaded.nextId('placed');
      expect(nextId !== p1Id && reloaded.idGen.seq > Number(p1Id.split('_')[1]), `reload id collision: ${p1Id} vs ${nextId}`);
      // Multi-player session online/offline + TownClock independence
      const p2Career = createInitialCareerState(2);
      p2Career.cleanCash = 9999;
      simA.registerPlayer({ playerId: 'p2', agentId: 'agent_p2', bayIndex: 2, career: p2Career, online: false });
      const t0 = simA.townClock.timeSec;
      const p1Day0 = simA.career.dayTimeSec;
      const p2Day0 = p2Career.dayTimeSec;
      // Local agent starts in Outskirts; TownClock still advances, p1 & offline p2 stay paused
      const idle = createEmptyPlayerInput();
      for (let i = 0; i < 60; i++) simA.step(idle, 1 / 60);
      expect(simA.townClock.timeSec > t0 + 0.9, 'TownClock must advance in Outskirts');
      expect(simA.career.dayTimeSec === p1Day0 && p2Career.dayTimeSec === p2Day0, 'Outskirts/offline timers paused');
      // Bring p2 online (no agent in sim -> treated as in city), advance 1s: p2 ticks while p1 stays in Outskirts
      simA.setPlayerOnline('p2', true);
      for (let i = 0; i < 60; i++) simA.step(idle, 1 / 60);
      expect(p2Career.dayTimeSec > p2Day0 + 0.9, 'online p2 should tick personal timer');
      // Verify p2 never overwrote p1's saved career
      const checkP1 = loadCareerFromStorage(1, 'seam3-a');
      expect(checkP1.cleanCash !== 9999, 'p2 must never overwrite p1 localStorage');
    }),
  },
  {
    name: 'seam (#2): schema v2 lossless migration, future version preservation, and ephemeral save isolation',
    run: () => withSaves(() => {
      expect(SAVE_SCHEMA_VERSION === 2, 'schema version 2');
      const v1 = migrateCareerSave({ cleanCash: 100, heat: 3, bayIndex: 4 }, 1);
      expect(v1.schemaVersion === 2 && v1.cleanCash === 100 && v1.heat === 3 && v1.bayIndex === 4, 'lossless v1 migration');
      const v3 = migrateCareerSave({ schemaVersion: 3, cleanCash: 500, futureFlag: true } as Record<string, unknown>, 1) as unknown as Record<string, unknown>;
      expect(v3.schemaVersion === 3 && v3.cleanCash === 500 && v3.futureFlag === true, 'preserve v3 + unknown keys');
      const p1 = loadCareerFromStorage(1);
      p1.cleanCash = 7777;
      saveCareerToStorage(p1);
      const p2 = createInitialCareerState(2);
      p2.cleanCash = 1234;
      markEphemeralCareer(p2);
      saveCareerToStorage(p2);
      const reloaded = loadCareerFromStorage(1);
      expect(reloaded.cleanCash === 7777 && reloaded.schemaVersion === 2, `p2 overwrote p1 save: ${reloaded.cleanCash}`);
      const mkAgent = () => ({ id: 'a', pos: { x: 0, y: 0, z: 0 }, slots: ['it_1'] } as unknown as Parameters<typeof spillOneItemOnImpact>[0]);
      const itA = createItem('cash_dirty', { x: 0, y: 0, z: 0 }); itA.id = 'it_1';
      const itB = createItem('cash_dirty', { x: 0, y: 0, z: 0 }); itB.id = 'it_1';
      spillOneItemOnImpact(mkAgent(), [itA], () => 0.25);
      spillOneItemOnImpact(mkAgent(), [itB], () => 0.25);
      expect(itA.vel.x === itB.vel.x && itA.vel.z === itB.vel.z, 'deterministic spill');
    }),
  },
  {
    name: 'seam (#1): TownClock wrap, seeded SimRng determinism, and SimIdGen startSeq',
    run: () => {
      const clock = createTownClock(360, 359, 1);
      tickTownClock(clock, 2);
      expect(clock.timeSec === 1 && clock.day === 2, `wrap expected 1/day 2, got ${clock.timeSec}/${clock.day}`);
      expect(townHours({ timeSec: 0, dayLengthSec: 360 }) === 6, '6am epoch');
      expect(formatTownClock({ timeSec: 0, dayLengthSec: 360 }) === '06:00', 'format 06:00');
      const r1 = createSimRng(12345), r2 = createSimRng(12345);
      for (let i = 0; i < 10; i++) {
        const a = r1.next(), b = r2.next();
        expect(a === b && a >= 0 && a < 1, `rng mismatch at ${i}: ${a} vs ${b}`);
      }
      for (let i = 0; i < 20; i++) {
        const v = r1.int(10);
        expect(Number.isInteger(v) && v >= 0 && v < 10, `int out of range: ${v}`);
      }
      const gen = createIdGen(5);
      expect(gen.nextId('placed') === 'placed_6' && gen.nextId('pinv') === 'pinv_7' && gen.seq === 7, 'id gen');
    },
  },
  {
    name: 'curfew (#4): quote at acceptance and pay once at the handoff rate across shift changes',
    run: () => {
      for (const hour of [21.99, 22, 23.99, 0, 4.99, 5]) {
        expect(deliveryPay(100, hour) === ([21.99, 5].includes(hour) ? 100 : 140), 'wrong rate at ' + hour);
      }
      expect(curfewLight(22) === 0 && curfewLight(0) === 1 && curfewLight(4.875) === .5, 'light fade');
      for (const [accepted, delivered] of [[0, 270], [340, 345]]) {
        const trip = new AgentHarness({ seed: 7 });
        const s = trip.sim;
        s.career.dayTimeSec = accepted;
        s.townClock.timeSec = accepted;
        trip.menu('accept_freight');
        const job = s.career.activeFreightJob!;
        const quote = Math.round(job.payoutClean * (accepted === 0 ? 1 : 1.4)).toLocaleString();
        expect(s.sandbox.eventLog.some(e => e.text.includes(quote)), 'dispatch quote');
        const drop = s.city.freightNodes.find(n => n.id === job.dropoffNodeId)!;
        trip.press('enter_exit');
        trip.cheatTeleport(drop.x, drop.z, drop.baseY, 0);
        const pallet = s.items.find(i => i.kind === 'freight_pallet' && i.freightTargetNodeId === drop.id)!;
        expect(giveItemToAgent(s.getLocalAgent(), pallet), 'load failed');
        const cash = s.career.cleanCash;
        s.career.dayTimeSec = delivered;
        s.townClock.timeSec = delivered;
        trip.wait(.4);
        const expected = Math.round(job.payoutClean * (delivered === 270 ? 1.4 : 1));
        expect(pallet.consumed && s.career.cleanCash - cash === expected, 'wrong payout at ' + delivered);
      }
    },
  },
  {
    name: 'curfew (#4): night shift adds patrols and retires distant units',
    run: h => {
      const s = h.sim;
      const shift = () => s.vehicles.filter(v => v.id.startsWith('curfew_'));
      s.career.dayTimeSec = 240;
      s.townClock.timeSec = 240;
      const watcher = s.getLocalAgent();
      const posts = s.city.spawns.filter(p => p.kind === 'police_cruiser');
      const look = (yaw: number) => { watcher.yaw = yaw; const car = s.getLocalVehicle(); if (car) car.yaw = yaw; };
      look(Math.atan2(-(posts[0].x - watcher.pos.x), -(posts[0].z - watcher.pos.z)));
      h.wait(10);
      const units = shift();
      expect(units.length > 0 && units.length <= 2, 'night patrol count ' + units.length);
      const ids = units.map(v => v.driverId);
      s.career.dayTimeSec = 345;
      s.townClock.timeSec = 345;
      const me = s.getLocalAgent();
      for (const v of units) { v.pos.x = me.pos.x + 150; v.pos.z = me.pos.z; v.pos.y = me.pos.y; }
      look(Math.PI / 2);
      h.wait(1.2);
      expect(shift().length === units.length, 'patrol retired in view of the player');
      look(-Math.PI / 2);
      h.wait(1.2);
      expect(!shift().length && !s.agents.some(a => ids.includes(a.id)), 'off-duty patrol left behind');
    },
  },
  {
    name: 'curfew (#4): checkpoint stops require an observing officer at night',
    run: h => {
      const s = h.sim;
      const br = s.city.bridges.find(b => b.kind === 'city_exit')!;
      h.press('enter_exit');
      h.cheatTeleport(br.x, br.gantryZ! - 7, 0, 0);
      const me = s.getLocalAgent();
      me.slots.fill(null);
      s.career.dirtyCash = 0;
      const cop = s.agents.find(a => a.isPolice)!;
      cop.vehicleId = null;
      cop.isBot = false;
      cop.pos = { ...me.pos, z: me.pos.z - 5 };
      cop.yaw = 0;
      s.stopRoll = () => .5;
      h.wait(.4);
      expect(!s.policeStop, 'daytime checkpoint stop');
      s.career.dayTimeSec = 250;
      s.townClock.timeSec = 250;
      cop.yaw = Math.PI;
      h.wait(.4);
      expect(!s.policeStop, 'unseen checkpoint stop');
      cop.yaw = 0;
      h.wait(.4);
      expect(s.policeStop, 'no night inspection');
    },
  },
  {
    name: 'secret room (#222): owner access, threshold safety, live shared power and raid immunity',
    run: h => {
      const s = h.sim, c = s.career, me = s.getLocalAgent();
      const home = s.city.buildings.find(b => b.id === 'salvage_shed_unit_1')!;
      const room = hiddenRoom(home)!;
      const yaw = hideoutBackYaw(home.interior!.doorSide);
      const approach = (offset: number) => h.cheatTeleport(room.control.x + offset * Math.sin(yaw),
        room.control.z + offset * Math.cos(yaw), home.baseY, yaw);
      h.press('enter_exit');
      approach(-1);
      h.press('interact');
      h.wait(.8, { throttle: 1 });
      expect(!s.roomDoor.open && !room.contains(me.pos), 'visitor walked through the panel');
      const keypad = getHideoutKeypadWorldPos(home);
      h.cheatCash(50000, 0);
      h.cheatTeleport(keypad.x, keypad.z, home.baseY);
      h.use();
      expect(c.activeHideoutId === home.id && c.powerCapacity === 14, 'buy Tier 3');
      // Moving Day (#424) packs the starter laptop into a moving load when switching Hideouts.
      for (const load of s.items.filter(i => i.movingOwner === me.id && !i.consumed)) {
        h.cheatTeleport(load.pos.x, load.pos.z, home.baseY);
        h.press('interact');
        enterHideout(h);
        h.press('interact');
      }
      const desk = c.placeableInventory.find(i => i.kind === 'laptop');
      if (desk) {
        facePrinterSlot(h, home, 'floor_2');
        expect(s.hideoutStartPlacementFromInventory(desk.id) && s.hideoutConfirmPlacement(), 'place moved laptop');
      }
      const spot = getHideoutPlacementSlots(home).find(p => p.id === 'hidden_1')!;
      const crate = createItem('cyber_stash', { x: spot.x, y: spot.y, z: spot.z });
      s.items.push(crate);
      h.cheatTeleport(spot.x + 2.2 * Math.cos(yaw), spot.z - 2.2 * Math.sin(yaw), home.baseY, yaw);
      expect(room.contains(crate.pos) && !room.contains(me.pos), 'opposite sides of partition');
      expect(!s.getSnapshot().contextPrompt?.includes(crate.label), 'pickup prompt leaked through partition');
      h.press('interact');
      expect(!crate.holderId && !s.roomDoor.open, 'picked up through partition');
      h.cheatTeleport(spot.x, spot.z, home.baseY, yaw);
      h.press('interact');
      expect(crate.holderId === me.id, 'same-room pickup failed');
      me.slots[me.activeSlot] = null;
      crate.consumed = true;
      crate.holderId = null;
      approach(-1);
      h.press('interact');
      h.wait(.25);
      expect(s.roomDoor.open > 0 && s.roomDoor.open < 1, 'panel must slide');
      h.wait(.5);
      h.wait(.55, { throttle: 1 });
      expect(room.contains(me.pos), 'cannot walk inside');
      approach(0);
      h.wait(9.6);
      expect(s.roomDoor.open === 1, 'door closed on player');
      approach(1.3);
      h.wait(.8);
      expect(!s.roomDoor.open, 'door failed to close');
      h.press('interact');
      h.wait(.8);
      expect(s.roomDoor.open === 1, 'trapped inside');
      placePrinter(h, 'printer_huge', 'floor_1');
      placePrinter(h, 'printer_huge', 'floor_3');
      placePrinter(h, 'printer_huge', 'floor_4');
      const install = (slot: string) => {
        const p = getHideoutPlacementSlots(home).find(x => x.id === slot)!;
        c.cleanCash += 10000;
        deliverFixture(s, 'printer_medium');
        h.cheatTeleport(p.x + 2.2, p.z, home.baseY, -Math.PI / 2);
        expect(s.hideoutStartPlacementFromInventory(c.placeableInventory.at(-1)!.id) &&
          s.hideoutConfirmPlacement(), 'failed to place ' + slot);
        h.wait(.2);
        return c.placedHideoutItems.at(-1)!;
      };
      const live = install('hidden_1'), idle = install('hidden_2');
      expect((live.printer?.stored ?? 0) > 0 && idle.printer?.status === 'no_power', 'shared 14 power limit');
      expect(s.roomDoor.open > 0, 'test raid while open');
      c.hideoutRaidAtSec = c.dayTimeSec;
      h.wait(.5);
      expect(c.placedHideoutItems.includes(live) && c.placedHideoutItems.includes(idle) &&
        !c.placedHideoutItems.some(i => i.kind === 'printer_huge'), 'raid must spare only concealed printers');
      expect((idle.printer?.stored ?? 0) > 0, 'freed power should restart hidden equipment');
    },
  },
  {
    name: 'Moving Day (#221): physical packing, truck transport and safe recovery on login',
    run: () => withSaves(() => {
      const start = () => new AgentHarness({ roomId: 'moving-day' });
      const first = start();
      for (const b of first.sim.city.buildings.filter(b => getHideoutListing(b))) {
        const nodes = first.sim.city.sites.find(site => site.id === b.id)?.nodes;
        expect(nodes?.packing_box && nodes.packing_crate, `missing packing area at ${b.id}`);
      }
      const printer = placePrinter(first, 'printer_small', 'floor_3');
      printer.printer!.stored = 257;
      printer.printer!.printedToday = PRINTER_CATALOG.printer_small.dailyMax;
      const state = first.sim.career;
      const origin = state.activeHideoutId;
      state.safeDirtyCash = 725;
      state.hiddenItems.push({ kind: 'cyber_stash', value: 801 });
      state.cleanCash = 500000;
      const home = first.sim.city.buildings.find(b => b.id === 'motel_annex_unit_1')!;
      const pad = getHideoutKeypadWorldPos(home);
      const funds = cleanFunds(state);
      first.cheatTeleport(pad.x, pad.z, home.baseY);
      first.use();
      expect(state.activeHideoutId === home.id && cleanFunds(state) === funds - getHideoutListing(home)!.costClean, 'full move price');
      expect(!state.placedHideoutItems.length && !state.safeDirtyCash && !state.hiddenItems.length && state.moving?.length === 2, 'everything packed');
      expect(first.sim.items.filter(i => i.movingOrigin === origin).length === 2, 'old home staging');
      // Exercise the Key Rack save format without requiring #419 on this branch.
      const box = first.sim.items.find(i => i.kind === 'moving_box')!;
      Object.assign(state, { storedRoadCars: { spawn_freight_truck: [box] } });
      saveCareerToStorage(state);
      const parked = start();
      expect(!parked.sim.items.some(i => i.kind === 'moving_box') &&
        parked.sim.items.filter(i => i.kind === 'moving_crate').length === 1, 'stored cargo must not respawn outside');
      parked.dispose();
      Object.assign(state, { storedRoadCars: {} });
      saveCareerToStorage(state);
      const h = start(), sim = h.sim, c = sim.career;
      enterHideout(h);
      c.hideoutRaidAtSec = c.dayTimeSec;
      h.wait(.1);
      const agent = sim.getLocalAgent();
      const truck = sim.vehicles.find(v => v.archetype === 'truck')!;
      const trunk = () => loadOrUnloadVehicleTrunk(agent, truck, sim.items);
      truck.trunkOpen = true;
      for (const kind of ['moving_box', 'moving_crate']) {
        const item = sim.items.find(i => i.kind === kind && !i.consumed)!;
        expect(item?.movingOrigin === origin, 'cargo survives reload and raid');
        h.cheatTeleport(item.pos.x, item.pos.z, item.pos.y - .14);
        expect(!tryPickupNearestItem({ ...agent, id: 'other' }, [item]), 'owner only');
        h.press('interact');
        expect(item.holderId === agent.id, `pickup ${kind} ${h.observe().events}`);
        expect(trunk().ok && item.inVehicleTrunkId === truck.id, 'load truck');
      }
      for (let i = 0; i < 2; i++) {
        const outsider = { ...agent, id: 'other', slots: [...agent.slots] };
        expect(!loadOrUnloadVehicleTrunk(outsider, truck, sim.items).ok, 'owner-only trunk cargo');
        expect(trunk().ok, 'unload');
        enterHideout(h);
        expect(!sim.hideoutTogglePlacementMode(), 'cannot place the whole package as furniture');
        h.press('interact');
        expect(c.moving?.length === 1 - i, 'unpack one load at a time');
      }
      const saved = start().sim.career;
      expect(!saved.moving?.length && saved.safeDirtyCash === 725 && saved.hiddenItems[0]?.hideoutId === home.id &&
        saved.hiddenItems[0].value === 801, 'hidden cargo restored');
      expect(saved.placeableInventory.filter(i => i.kind === 'laptop').length === 1 &&
        saved.placeableInventory.some(i => i.printer?.stored === 257), `desk and printer restored exactly once ${JSON.stringify(saved.placeableInventory)}`);
    }),
  },
  {
    name: 'fleet screen (#312): buy, place, watch the vans the phone sends out, take a job and pack',
    run: h => {
      const s = h.sim, c = s.career, me = s.getLocalAgent();
      s.dispatchAction('job');
      expect(!s.career.activeFreightJob as boolean, 'the screen only works beside it');
      const home = enterHideout(h);
      const desk = s.laptopStatus().placed!;
      h.cheatTeleport(desk.x, desk.z, desk.y);
      c.cleanCash = 10000;
      s.placeOrder('fleet_screen');
      expect(c.order?.product === 'fleet_screen' && c.cleanCash === 9200, 'screen checkout');
      h.wait(16);
      collectParcel(h);
      const vanId = h.cheatGiveVehicle('van');
      loadParcel(h, s.vehicles.find((v) => v.id === vanId)!);
      me.vehicleId = vanId;
      s.getLocalVehicle()!.driverId = me.id;
      const bay = resolveCityPlacementVec3(s.city, 'hideout');
      h.cheatTeleport(bay.x, bay.z, bay.y);
      h.press('interact');
      const inv = c.placeableInventory.find(i => i.kind === 'fleet_screen');
      expect(inv, 'screen delivery');
      enterHideout(h);
      facePrinterSlot(h, home, 'floor_3');
      expect(s.hideoutStartPlacementFromInventory(inv.id) && s.hideoutConfirmPlacement(), 'screen placement');
      s.fleetRoll = () => 1;
      h.fleet({ do: 'hire', count: 0 });
      const van = s.fleetRuns[0];
      expect(van && s.dispatchStatus().vans[0].pos === van.van.pos, 'map must track the live vehicle');
      h.fleet({ do: 'route', slot: 1, to: 'pier' });
      s.dispatchAction('job');
      expect(c.activeFreightJob?.kind === 'pallet', 'take advertised job');
      h.cheatTeleport(99, 48, 0);
      h.wait(6);
      expect(van.route === 'pier', 'the yard ignored the orders');
      enterHideout(h);
      facePrinterSlot(h, home, 'floor_3');
      s.dispatchAction('pack');
      expect(!s.dispatchStatus().near && c.placeableInventory.some(i => i.kind === 'fleet_screen'), 'pack console');
    },
  },
  {
    name: 'key rack (#311): preserve local cargo, reject illicit and impounded vehicles, tow without cargo',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'rack' });
      const s = h.sim, c = s.career, car = s.getLocalVehicle()!;
      const home = enterHideout(h);
      facePrinterSlot(h, home, 'floor_3');
      expect(s.hideoutStartPlacementFromInventory('keys') && s.hideoutConfirmPlacement(), 'place free rack');
      expect(s.rackStatus().near && s.rackStatus().cars.length === 2, 'starter keys only');
      const load = createItem('freight_pallet', { ...car.pos });
      load.inVehicleTrunkId = car.id;
      car.trunkSlots.push(load.id);
      s.items.push(load);
      car.health = 57;
      s.rackAction(car.id);
      expect(!s.vehicles.includes(car) && !s.items.includes(load) && c.roadKey === null, 'hang and store');
      s.hideoutAcceptFreightJob(0);
      const freight = s.items.find(i => i.freightJobId === c.activeFreightJob?.id && i.kind === 'freight_pallet')!;
      c.storedRoadCars[car.id].push(freight);
      saveCareerToStorage(c);
      const saved = new AgentHarness({ roomId: 'rack' });
      c.storedRoadCars[car.id].pop();
      expect(saved.sim.items.filter(i => i.freightJobId === freight.freightJobId).length === 1, 'contract reloads at depot once');
      expect(!saved.sim.vehicles.some(v => v.id === car.id) && saved.sim.career.storedRoadCars[car.id]?.length === 1, 'reload storage');
      saved.dispose();
      const first = resolveCityPlacementVec3(s.city, 'hideout_vehicle_return');
      const second = resolveCityPlacementVec3(s.city, home.id + '_pickup_backup');
      const truck = s.vehicles.find(v => v.id === 'spawn_freight_truck')!;
      truck.pos = { ...first };
      const other = s.agents.find(a => a.isPolice)!;
      other.pos = { ...second };
      const cash = c.cleanCash + c.bankCash;
      s.rackAction(car.id);
      expect(!s.vehicles.includes(car) && cash === c.cleanCash + c.bankCash, 'blocked retrieval');
      other.pos = { ...first };
      s.rackAction(car.id);
      expect(s.vehicles.includes(car) && car.pos.x === second.x && car.health === 57 &&
        car.trunkSlots.includes(load.id) && s.items.includes(load), 'backup pickup with cargo and damage');
      car.impounded = true;
      s.rackAction(car.id);
      expect(s.vehicles.includes(car), 'impound bypass');
      car.impounded = false;
      const contraband = createItem('cyber_stash', { ...car.pos });
      contraband.inVehicleTrunkId = car.id;
      s.items.push(contraband);
      car.trunkSlots.push(contraband.id);
      s.rackAction(car.id);
      expect(s.vehicles.includes(car), 'stored contraband');
      car.trunkSlots.pop();
      contraband.inVehicleTrunkId = null;
      car.pos.z += 90;
      s.rackAction(car.id);
      expect(!s.vehicles.includes(car) && cash - c.cleanCash - c.bankCash === 250 &&
        !load.inVehicleTrunkId && load.pos.z === car.pos.z && !c.storedRoadCars[car.id].length, 'tow fee or stranded cargo');
      h.dispose();
    }),
  },
  {
    name: 'placement (#288): cooler range, power, rotation, collision and cycling',
    run: h => {
      const home = enterHideout(h);
      const sim = h.sim, c = sim.career;
      const p = placePrinter(h, 'printer_small', 'floor_3');
      const base = PRINTER_CATALOG.printer_small.dailyMax;
      const fan = { ...p, printer: undefined, kind: 'power_cooler' as const, id: 'fan', x: p.x + 3 };
      c.placedHideoutItems.push(fan, { ...fan, id: 'second', x: p.x - 2 });
      const output = (power: number, expected: number) => {
        c.powerCapacity = power;
        p.printer!.stored = p.printer!.printedToday = 0;
        tickPrinters(c, 360, () => {});
        expect(Math.abs(p.printer!.stored - expected) < .01, `expected ${expected}, got ${p.printer!.stored}`);
      };
      output(8, base * 1.25);
      c.placedHideoutItems.pop();
      output(8, base * 1.25);
      output(PRINTER_CATALOG.printer_small.power, base);
      fan.x += .1;
      output(8, base);
      const bench = getHideoutPlacementSlots(home).find(s => s.id === 'bench_2')!;
      facePrinterSlot(h, home, 'floor_3');
      c.placeableInventory.push({ kind: 'printer_huge', id: 'big', value: 1 }, { kind: 'power_cooler', id: 'next', value: 3200 });
      sim.hideoutStartPlacementFromInventory('big');
      if (sim.placementPreview!.snapEnabled) sim.hideoutTogglePlacementSnap();
      for (let i = 0; i < 16; i++) {
        const yaw = i * Math.PI / 8;
        expect(!fitsHideout(home, 'printer_huge', bench.x, home.baseY, bench.z, yaw), 'bench overlap');
        expect(!fitsHideout(home, 'printer_huge', home.x + home.width / 2 - .75, home.baseY, home.z, yaw), 'wall overlap');
        expect(!sim.placementPreview!.valid, 'occupied floor');
        sim.hideoutRotatePlacement();
      }
      c.placedHideoutItems.push({ ...p, id: 'stash', kind: 'strongbox', printer: undefined });
      c.hideoutDirtyCash = 6000;
      c.placeableInventory.splice(-1, 0, { id: 'small', kind: 'shoebox', value: 250 });
      expect(!sim.hideoutStartPlacementFromInventory('small'), 'undersized stash should be refused');
      sim.cyclePlacement(1);
      expect(sim.placementPreview!.sourceId === 'next', 'cycle forward');
      sim.cyclePlacement(-1);
      expect(String(sim.placementPreview!.sourceId) === 'big', 'cycle back');
      for (const kind of ['printer_medium', 'printer_huge'] as const) {
        const a = sim.getLocalAgent();
        a.pos.x = p.x;
        a.pos.z = p.z;
        blockPrinters(a, [{ ...p, kind, yaw: .7 }]);
        expect(Math.hypot(a.pos.x - p.x, a.pos.z - p.z) > .5, 'solid printer');
      }
    },
  },
  {
    name: 'phone (#172): open Jobly and accept the advertised dispatch contract',
    run: (h) => {
      let closed = false;
      const menu = new PhoneMenu({
        onAcceptFreight: () => h.sim.hideoutAcceptFreightJob(),
        onPhoneMap: () => { throw new Error('Jobly opened the map'); },
      }, () => { closed = true; });
      const offer = h.sim.getSnapshot().nextContract;
      menu.select('Jobly');
      expect(menu.app === 'Jobly' && !h.sim.career.activeFreightJob, 'opening Jobly should only preview a job');
      menu.accept();
      const job = h.sim.getSnapshot().career.activeFreightJob;
      expect(closed && job?.title === offer.title && job.payoutClean === offer.payoutClean, 'wrong contract');
      expect(!!h.sim.career.pinnedWaypoint, 'dispatch should pin the pickup');
    },
  },
  {
    name: 'vehicle contact (#375): cruisers meet at the bumpers, sides and corners and still take ram damage',
    run: (h) => {
      const pair = h.sim.vehicles.filter(v => v.archetype === 'police').slice(0, 2);
      const [a, b] = pair;
      const meet = (yaw: number, x: number, z: number, speed = 0) => {
        a.yaw = 0;
        b.yaw = yaw;
        a.pos = { x: 0, y: 0, z: 0 };
        b.pos = { x, y: 0, z };
        a.vel = { x: 0, y: 0, z: speed };
        b.vel = { x: 0, y: 0, z: 0 };
        a.hasRamBumper = b.hasRamBumper = true;
        const events = resolveVehicleToVehicleCollisions(pair);
        return { x: b.pos.x - a.pos.x, z: b.pos.z - a.pos.z, events };
      };
      const near = (n: number, target: number) => Math.abs(n - target) < 1e-6;
      expect(near(meet(Math.PI, 0, 4.9).z, 5), 'push bars should meet nose to nose');
      expect(near(meet(0, 0, 4.7).z, 4.855), 'rear bumper should stop a following car');
      expect(near(meet(0, 1.8, 0).x, 1.94), 'side panels should meet');
      expect(near(meet(0, 2.1, 0).x, 2.1), 'adjacent cars should pass freely');
      expect(near(meet(Math.PI / 2, 0, 3.3).z, 3.47), 'nose should meet the side panel');
      const health = a.health + b.health;
      const hit = meet(Math.PI, 0, 4.9, 14);
      expect(hit.events.length === 1 && near(hit.events[0].impactSpeed, 14), 'expected one ram at closing speed');
      expect(near(health - a.health - b.health, 21 * 1.15), 'ram damage or bumper protection changed');
    },
  },
  {
    name: 'alder point: the Wren Passage is walkable through the backyard and gate',
    run: (h) => {
      const city = h.sim.city;
      const pavement = (id: string) => city.decks.find((deck) => deck.id === id)!;
      const upper = pavement('alder_cut_through_upper');
      const turn = pavement('alder_cut_through_turn');
      const lower = pavement('alder_cut_through_lower');
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: upper.x - upper.width / 2 - 1, y: 0, z: upper.z };
      const input = { ...createEmptyPlayerInput(), throttle: 0.55 };
      const walk = (yaw: number, reached: () => boolean) => {
        foot.yaw = yaw;
        foot.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !reached(); i++) stepAgentOnFoot(foot, input, city, colliders, 1 / 60);
        expect(reached(), `pedestrian hit a shortcut obstruction at ${JSON.stringify(foot.pos)}`);
      };
      walk(Math.PI / 2, () => foot.pos.x >= turn.x);
      walk(Math.PI, () => foot.pos.z <= lower.z);
      walk(-Math.PI / 2, () => foot.pos.x <= lower.x - lower.width / 2);

      const footway = pavement('alder_court_footway');
      const courtGate = pavement('alder_court_side_gate');
      foot.pos = { x: footway.x, y: 0, z: footway.z + footway.depth / 2 + 1 };
      walk(Math.PI, () => foot.pos.z <= courtGate.z);
      walk(Math.PI / 2, () => foot.pos.x >= courtGate.x + courtGate.width / 2);
    },
  },
  {
    name: 'tideline boardwalk: cross the hotel roof and recover a short jump to the service lane',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const ramp = (id: string) => city.ramps.find((item) => item.id === id)!;
      const entrance = ramp('tideline_garage_ramp');
      const descent = ramp('tideline_roof_return');
      const jump = ramp('tideline_lower_yard_jump');
      const onGround = (p: { x: number; y: number; z: number }) => Math.abs(p.y - querySupportSurface(city, p.x, p.z, p.y).y) < 0.3;
      const serviceRoad = city.roads.find(({ id }) => id === 'tideline_service_lane')!;
      const car = h.sim.getLocalVehicle()!;
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const drive = (yaw: number, reached: () => boolean) => {
        car.yaw = yaw;
        car.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !reached(); i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        expect(reached(), `car stalled at ${JSON.stringify(car.pos)}`);
      };
      car.pos = { x: entrance.x + entrance.length / 2 + 4, y: entrance.baseY, z: entrance.z };
      drive(-Math.PI / 2, () => car.pos.x <= descent.x);
      expect(Math.abs(car.pos.y - entrance.topY) < 0.1, 'car should drive across the service bridge and onto the hotel');
      drive(Math.PI, () => car.pos.z <= serviceRoad.z + 1);
      expect(car.pos.y < 0.1, 'hotel descent should lead onto the service lane');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: entrance.x + entrance.length / 2 + 2, y: entrance.baseY, z: entrance.z };
      foot.yaw = -Math.PI / 2;
      const walkInput = { ...input, throttle: 1 };
      for (let i = 0; i < 1200 && foot.pos.x > descent.x; i++) stepAgentOnFoot(foot, walkInput, city, colliders, 1 / 60);
      expect(foot.pos.x <= descent.x && Math.abs(foot.pos.y - descent.topY) < 0.1, 'bridge should also be walkable');
      foot.yaw = Math.PI;
      foot.vel = { x: 0, y: 0, z: 0 };
      for (let i = 0; i < 1200 && foot.pos.z > serviceRoad.z + 1; i++) stepAgentOnFoot(foot, walkInput, city, colliders, 1 / 60);
      expect(foot.pos.z <= serviceRoad.z + 1 && foot.pos.y < 0.1, 'pedestrians should walk down to the service lane');

      car.pos = { x: jump.x, y: jump.baseY, z: jump.z + jump.length / 2 + 2 };
      let airborne = false;
      drive(Math.PI, () => {
        airborne ||= !car.grounded;
        return airborne && car.grounded && Math.abs(car.vel.y) < 0.3 && Math.abs(car.pitch) < 0.06;
      });
      expect(car.pos.z < jump.z - jump.length / 2 && onGround(car.pos) && car.pos.y < 2, `short jump should land in the lower yard (${JSON.stringify(car.pos)})`);
      drive(Math.PI, () => car.pos.z <= serviceRoad.z + 1);
    },
  },
  {
    name: 'alder point: the cul-de-sac is connected and street lamps clear all roads',
    run: (h) => {
      const exchange = h.sim.city;
      const arrival = exchange.roadGraph.find(({ id }) => id === 'exchange_0_0')!;
      const court = exchange.roadGraph.find(({ id }) => id === 'alder_court')!;
      const route = findConnectedRoadPath(exchange, { ...arrival, y: 0 }, { ...court, y: 0 });
      expect(route?.at(-1)?.id === court.id, 'Alder Court should be routable from North Exchange');
      for (let i = 1; i < route.length; i++) {
        const start = route[i - 1];
        const end = route[i];
        for (let sample = 0; sample <= 10; sample++) {
          const t = sample / 10;
          const x = start.x + (end.x - start.x) * t;
          const z = start.z + (end.z - start.z) * t;
          expect(exchange.roads.some((road) => isInsideRoad(road, x, z)), `route leaves the pavement between ${start.id} and ${end.id}`);
        }
      }
      for (const city of [h.sim.city, exchange]) {
        const lamps = findStreetLampPositions(city);
        expect(lamps.length > 30, 'the city should retain working street lighting');
        for (const lamp of lamps) {
          expect(!city.roads.some((road) => isInsideRoad(road, lamp.x, lamp.z, 0.55)), 'a generated street lamp overlaps a road');
        }
      }
      const lamps = findStreetLampPositions(exchange);
      expect(lamps.some((lamp) => Math.hypot(lamp.x - court.x, lamp.z - court.z) < 25), 'Alder Court should have curbside lighting');
      const apron = exchange.decks.find(({ id }) => id === 'exchange_print_loading')!;
      expect(lamps.every((lamp) =>
        Math.abs(lamp.x - apron.x) > apron.width / 2 + 0.55 || Math.abs(lamp.z - apron.z) > apron.depth / 2 + 0.55
      ), 'Union Press needs a clear loading apron');
      const obstructed = validateCitySpatialInvariants({
        ...exchange,
        props: [...exchange.props, {
          id: 'apron_test_lamp', kind: 'lamp', x: apron.x, z: apron.z, baseY: apron.topY,
          width: 0.4, depth: 0.4, height: 6.5, yaw: 0, color: 0, solid: false,
        }],
      });
      expect(obstructed.issues.some(({ code, entityId }) => code === 'LAMP_BLOCKS_ROAD' && entityId === 'apron_test_lamp'),
        'spatial validation should reject authored lamps on a loading apron');
    },
  },
  {
    name: 'north exchange: patrons can enter quick stops and leave through the stockroom',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const shops = city.sites.filter((site) => site.district === 'North Exchange' && site.tierHint === 'quick_stop');
      expect(shops.length === 4, 'North Exchange should have four walkable shops');
      for (const shop of shops) {
        const front = shop.nodes.front_entry;
        const rear = shop.nodes.back_entry;
        foot.yaw = front.yaw;
        foot.pos = { x: front.x, y: front.baseY, z: front.z + 1.5 };
        foot.vel = { x: 0, y: 0, z: 0 };
        let visited = false;
        for (let i = 0; i < 450 && foot.pos.z > rear.z - 1; i++) {
          stepAgentOnFoot(foot, input, city, colliders, 1 / 60);
          visited ||= foot.insideBuildingId === shop.id;
        }
        expect(visited && foot.pos.z <= rear.z - 1 && foot.insideBuildingId === null, `should walk through both doors of ${shop.id}`);
      }
    },
  },
  {
    name: 'driving (#135): take-off comes from ramp angle and speed; garage ramps keep cars planted; landings on the wheels',
    run: (h) => {
      const sim = h.sim;
      const city = sim.city;
      const car = sim.getLocalVehicle()!;
      const jump = (rampId: string, arch: keyof typeof VEHICLE_ARCHETYPES) => {
        const r = city.ramps.find(({ id }) => id === rampId)!;
        const spec = VEHICLE_ARCHETYPES[arch];
        car.archetype = arch;
        car.health = car.maxHealth = spec.maxHealth;
        car.disabled = false;
        const back = r.length / 2 + 15; // the sky ramp's run-up is a roof
        car.pos = { x: r.x - r.dirX * back, y: r.baseY, z: r.z - r.dirZ * back };
        car.yaw = Math.atan2(r.dirX, r.dirZ);
        car.vel = { x: r.dirX * spec.maxSpeed, y: 0, z: r.dirZ * spec.maxSpeed };
        car.grounded = true;
        car.airTime = 0;
        let launched = false;
        let air = 0;
        for (let i = 0; i < 600; i++) {
          sim.step({ ...createEmptyPlayerInput(), throttle: launched ? 0 : 1 }, 1 / 60);
          launched ||= !car.grounded;
          if (launched && !car.grounded) air += 1 / 60;
          if (launched && car.grounded && air > 0.05) break;
        }
        return { surface: querySupportSurface(city, car.pos.x, car.pos.z, car.pos.y).surfaceId, air, z: car.pos.z, hp: car.health / car.maxHealth };
      };
      // Today's ~17 deg stunt ramps give a coupe at full speed some air, and it lands on its wheels unhurt.
      // Big jumps come from the steeper kickers #168 builds.
      const sky = jump('ramp_rooftop_sky', 'coupe');
      expect(sky.air > 0.3, `a coupe at full speed should catch some air off the sky ramp (${sky.air.toFixed(2)} s)`);
      expect(sky.hp === 1, 'a level landing should do no damage');
      // A garage ramp (~14 deg) keeps a car planted over its crest at a normal speed, and only throws it at a high one.
      const garage = city.ramps.find(({ category }) => category === 'garage')!;
      const crest = (speed: number) => {
        car.archetype = 'coupe';
        const back = garage.length / 2 + 2;
        car.pos = { x: garage.x - garage.dirX * back, y: garage.baseY, z: garage.z - garage.dirZ * back };
        car.yaw = Math.atan2(garage.dirX, garage.dirZ);
        car.vel = { x: garage.dirX * speed, y: 0, z: garage.dirZ * speed };
        car.grounded = true;
        let air = 0;
        for (let i = 0; i < 120; i++) {
          sim.step({ ...createEmptyPlayerInput(), throttle: speed > 25 ? 1 : 0.15 }, 1 / 60);
          if (!car.grounded) air += 1 / 60;
        }
        return air;
      };
      expect(crest(14) < 0.05, `at 50 km/h a car should stay planted over a garage ramp's crest (${crest(14).toFixed(2)} s airborne)`);
      const top = VEHICLE_ARCHETYPES.coupe.maxSpeed;
      expect(crest(top) > 0.1, `flat out a car should catch some air off a garage ramp crest (${crest(top).toFixed(2)} s)`);
    },
  },
  {
    name: 'north exchange: streets and garage-to-rooftop route pass spatial checks',
    run: (h) => {
      const city = h.sim.city;
      const report = validateCitySpatialInvariants(city);
      expect(report.passed, report.issues.map((issue) => `${issue.entityId}: ${issue.message}`).join('\n'));
      const roof = city.sites.find(({ id }) => id === 'exchange_roof')!.nodes.terrace;
      expect(querySupportSurface(city, roof.x, roof.z, roof.baseY).surfaceId === 'exchange_roof', 'terrace needs driveable support');
      // a new career starts at home: in the sedan at starter bay 1, in the Outskirts (#176)
      const spawn = resolveCityPlacementVec3(city, 'starter_bay_1_parking');
      const preview = new GameSimulation('scenario-north-exchange', undefined, city);
      try {
        const spawned = preview.getLocalVehicle()?.pos;
        expect(spawned && Math.hypot(spawned.x - spawn.x, spawned.z - spawn.z) < 1, `a new career should start at starter bay 1 (${JSON.stringify(spawned)})`);
      } finally {
        preview.dispose();
      }

      const destination = resolveCityPlacementVec3(city, 'hideout');
      const garage = city.decks.find(({ id }) => id === 'exchange_garage_deck')!;
      const route = gpsRoute(city, { x: garage.x, y: garage.topY, z: garage.z }, destination, []);
      expect(route[0]?.z === roof.z && route[3]?.id === 'exchange_terrace_road', 'GPS should lead off the deck via the terrace descent');
      const car = h.sim.getLocalVehicle()!;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const ramp = city.ramps.find(({ id }) => id === 'exchange_garage_ramp')!;
      const drive = (yaw: number, done: () => boolean) => {
        car.yaw = yaw;
        car.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 600 && !done(); i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        expect(done(), `car stalled at ${JSON.stringify(car.pos)}`);
      };
      car.pos = { x: ramp.x, y: ramp.baseY, z: ramp.z + ramp.length / 2 + 4 };
      // at speed the car hops off the top of a ramp (real gravity, #135): check its height once it has touched down
      drive(Math.PI, () => car.pos.z <= roof.z && car.grounded);
      expect(Math.abs(car.pos.y - roof.baseY) < 0.1, 'car should climb from the street onto the garage deck');
      drive(Math.PI / 2, () => car.pos.x >= roof.x && car.grounded);
      expect(Math.abs(car.pos.y - roof.baseY) < 0.1, 'car should cross the connector onto the terrace');
      const descent = city.ramps.find(({ id }) => id === 'exchange_terrace_return')!;
      drive(0, () => car.pos.z > descent.z + descent.length / 2 + 1 && car.grounded);
      expect(car.pos.y < 0.15, 'car should return to street height');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: ramp.x, y: ramp.baseY, z: ramp.z + ramp.length / 2 + 2 };
      const walk = (yaw: number, done: () => boolean) => {
        foot.yaw = yaw;
        foot.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !done(); i++) {
          stepAgentOnFoot(foot, { ...input, throttle: 1 }, city, colliders, 1 / 60);
        }
        expect(done(), `pedestrian stalled at ${JSON.stringify(foot.pos)}`);
      };
      walk(Math.PI, () => foot.pos.z <= roof.z);
      walk(Math.PI / 2, () => foot.pos.x >= roof.x);
      expect(Math.abs(foot.pos.y - roof.baseY) < 0.1, 'pedestrian should reach the terrace');
      walk(0, () => foot.pos.z > descent.z + descent.length / 2 + 1);
      expect(foot.pos.y < 0.15, 'pedestrian should return to street height');

      const jump = city.ramps.find(({ id }) => id === 'exchange_drop_ramp')!;
      car.pos = { x: jump.x, y: jump.baseY, z: jump.z + jump.length / 2 + 2 };
      let launched = false;
      drive(Math.PI, () => {
        launched ||= !car.grounded;
        return launched && car.grounded && Math.abs(car.vel.y) < 0.3 && Math.abs(car.pitch) < 0.06;
      });
      expect(car.pos.z < jump.z - jump.length / 2 && car.pos.y < 0.3, 'short jump should land on the lower recovery lane');
      const northStreet = city.roads.find(({ id }) => id === 'exchange_cross_2')!;
      drive(Math.PI, () => car.pos.z <= northStreet.z);
      expect(car.grounded && car.pos.y < 0.3, 'short jump recovery should lead back to the street');

    },
  },
  {
    name: 'north exchange: a live lockdown reroutes the pinned hideout across an open bridge',
    run: (h) => {
      const { sim } = h;
      const garage = sim.city.decks.find(({ id }) => id === 'exchange_garage_deck')!;
      const from = { x: garage.x, y: garage.topY, z: garage.z };
      const hideout = resolveCityPlacementVec3(sim.city, 'hideout');
      sim.setPinnedWaypoint({ ...hideout, label: 'Your Hideout' });
      const waypoint = sim.career.pinnedWaypoint!;
      const route = () => gpsRoute(sim.city, from, waypoint, sim.career.blockedBridgeIds);
      const preferred = route().find((node) => node.bridgeId)?.bridgeId;
      expect(preferred, 'the initial route from the garage should cross a bridge');

      const exits = sim.city.bridges.filter((bridge) => bridge.kind === 'city_exit');
      const alternate = exits.findIndex((bridge) => bridge.id !== preferred);
      sim.career.dayTimeSec = ((alternate - sim.career.day % exits.length + exits.length) % exits.length) * 35;
      sim.townClock.timeSec = ((alternate - sim.townClock.day % exits.length + exits.length) % exits.length) * 35;
      sim.addHeat(3);

      expect(sim.career.blockedBridgeIds.includes(preferred), 'the live lockdown should close the preferred bridge');
      const detour = route();
      expect(detour.some((node) => node.bridgeId === exits[alternate].id), 'GPS should route over the open bridge');
      expect(detour.every((node) => !node.bridgeId || !sim.career.blockedBridgeIds.includes(node.bridgeId)), 'the detour should avoid all locked bridges');
      expect(detour[3]?.id === 'exchange_terrace_road', 'rerouting should keep the rooftop exit');
    },
  },
  {
    name: 'starter garages: every bay spawns, parks next to neighbors, and returns players to its own hideout',
    run: () => {
      const city = createNorthExchange();
      const starters = city.garageBays.filter(({ bayIndex }) => bayIndex < FIRST_UNIT_BAY);
      expect(starters.length === 8, 'preview should have eight personal starter bays');
      for (const bay of starters) {
        const sim = new GameSimulation(`scenario-starter-bay-${bay.bayIndex}`, undefined, city, undefined, bay.bayIndex);
        try {
          const car = sim.getLocalVehicle()!;
          const entry = resolveCityPlacementVec3(sim.city, 'hideout');
          const expectedBay = sim.city.placements.hideout.siteId;
          const garage = city.buildings.find(({ id }) => id === expectedBay)!;
          const highway = city.roadGraph.find(({ id }) => id === 'n_oc')!;
          expect(sim.career.bayIndex === bay.bayIndex && car.pos.x === bay.x && car.pos.z === bay.z, 'driver should spawn at the selected bay');
          expect(entry.x === bay.x && garage.interior?.role === 'hideout', 'the selected garage should have a walkable hideout');
          expect(gpsPlaces(sim.city).find(({ kind }) => kind === 'hideout')?.x === entry.x, 'GPS should pin the selected hideout');
          for (const neighbor of starters.filter((other) => Math.abs(other.bayIndex - bay.bayIndex) === 1)) {
            sim.vehicles.push({ ...car, id: `test_neighbor_${neighbor.bayIndex}`, driverId: null, ownerId: null,
              pos: { x: neighbor.x, y: car.pos.y, z: neighbor.z }, vel: { ...car.vel }, lastSafePos: { ...car.lastSafePos },
            });
          }
          const input = { ...createEmptyPlayerInput(), throttle: 0.5 };
          for (let tick = 0; tick < 360 && car.pos.z > highway.z; tick++) sim.step(input, 1 / 60);
          expect(car.pos.z <= highway.z && Math.abs(car.pos.x - bay.x) < 2, 'sedan should leave without hitting neighboring cars');

          car.yaw = 0;
          car.vel = { x: 0, y: 0, z: 0 };
          for (let tick = 0; tick < 480 && car.pos.z < garage.z; tick++) sim.step(input, 1 / 60);
          expect(car.pos.z >= garage.z && Math.abs(car.pos.x - bay.x) < 2, 'sedan should re-enter its garage');
          sim.step({ ...createEmptyPlayerInput(), enterExitVehicle: true }, 1 / 60);
          const local = sim.getLocalAgent();
          expect(local.vehicleId === null, 'driver should exit to test pedestrian return');
          local.pos = resolveCityPlacementVec3(sim.city, 'hideout_agent_return');
          sim.step(createEmptyPlayerInput(), 1 / 60);
          expect(local.insideBuildingId === expectedBay, 'return should be inside the selected hideout');
        } finally {
          sim.dispose();
        }
      }
    },
  },
  {
    name: 'hideout areas (#108, #196, #232, #109): drive through each gate into every unit, pick a unit as home, climb to the overwatch, walk the jetty, a boat at each island dock',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const car = h.sim.getLocalVehicle()!;
      const input = { ...createEmptyPlayerInput(), throttle: 0.45 };
      // drive straight at each point in turn until the car has passed it
      const driveThrough = (points: { x: number; z: number }[]) => {
        for (const p of points) {
          const [dx, dz] = [p.x - car.pos.x, p.z - car.pos.z];
          if (Math.hypot(dx, dz) < 0.5) continue;
          car.yaw = Math.atan2(dx, dz);
          car.vel = { x: 0, y: 0, z: 0 };
          let i = 0;
          for (; i < 900 && (p.x - car.pos.x) * dx + (p.z - car.pos.z) * dz > 0; i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
          expect(i < 900, `car stalled at ${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)} short of ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        }
      };
      const foot = h.sim.getLocalAgent();
      for (const area of HIDEOUT_AREAS) {
        const units = city.buildings.filter(({ id }) => id.startsWith(`${area.id}_unit_`));
        expect(units.length >= 3 && units.length <= 4 && units.every((u) => u.interior?.role === 'hideout'), `${area.id} should have three or four hideout units`);
        for (const unit of units) {
          const { front_entry: door, return_walkway: inside } = city.sites.find(({ id }) => id === unit.id)!.nodes;
          const [start, ...via] = door.approach!.via;
          car.pos = { x: start.x, y: 0, z: start.z };
          driveThrough([...via, door, inside]);
          const inUnit = Math.abs(car.pos.x - unit.x) < unit.width / 2 - 1 && Math.abs(car.pos.z - unit.z) < unit.depth / 2 - 1;
          expect(inUnit, `the car should end up inside ${unit.id} (at ${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)})`);
        }
        // an island compound is reached by boat: its dock keeps a speedboat moored, so you can always leave (#109)
        if (area.dock) {
          const mooring = city.sites.find(({ id }) => id === area.dock)!.nodes.mooring;
          expect(h.sim.vehicles.some((v) => VEHICLE_ARCHETYPES[v.archetype].water && Math.hypot(v.pos.x - mooring.x, v.pos.z - mooring.z) < 1),
            `${area.id}: a speedboat should be moored at its dock`);
        }
        // on foot: up the stair to the parapet over the gate, and out along a boathouse's jetty (#196)
        const { overwatch, jetty } = city.sites.find(({ id }) => id === area.id)!.nodes;
        expect(!area.jetty || !!jetty, `${area.id} should have a jetty`);
        for (const [what, goal] of [['overwatch on the roof', overwatch], ['end of the jetty', jetty]] as const) {
          if (!goal) continue;
          foot.vehicleId = null;
          const [first, ...steps] = goal.approach!.via;
          foot.pos = { x: first.x, y: 0, z: first.z };
          for (const p of [...steps, goal]) {
            for (let i = 0; i < 900 && Math.hypot(p.x - foot.pos.x, p.z - foot.pos.z) > 0.4; i++) {
              foot.yaw = Math.atan2(p.x - foot.pos.x, p.z - foot.pos.z);
              stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
            }
          }
          expect(Math.hypot(goal.x - foot.pos.x, goal.z - foot.pos.z) < 0.8 && Math.abs(foot.pos.y - goal.baseY) < 0.2,
            `${area.id}: the way should lead to the ${what} (at ${foot.pos.x.toFixed(1)}, ${foot.pos.y.toFixed(1)}, ${foot.pos.z.toFixed(1)})`);
        }
      }
      // every unit is its own home bay: picking one starts you there, with the GPS pin on it
      for (const bay of city.garageBays.filter(({ bayIndex }) => bayIndex >= FIRST_UNIT_BAY)) {
        const sim = new GameSimulation(`scenario-unit-bay-${bay.bayIndex}`, undefined, city, undefined, bay.bayIndex);
        try {
          const home = sim.city.placements.hideout.siteId;
          const spawned = sim.getLocalVehicle()!;
          expect(home.includes('_unit_') && spawned.pos.x === bay.x && spawned.pos.z === bay.z && spawned.pos.y === (bay.baseY ?? 0),
            `bay ${bay.bayIndex} should start at its unit, on its floor (${home})`);
        } finally {
          sim.dispose();
        }
      }
    },
  },
  {
    name: 'drivable boat (#233): board at Marsh Point, cross to Smugglers\' Cay and Rocky Island, step off at each dock, never beach',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const boat = h.sim.vehicles.find((v) => v.id === 'spawn_marsh_boathouse_boat_1');
      expect(boat && VEHICLE_ARCHETYPES[boat.archetype].water, 'Marsh Point should have a drivable speedboat at its first slip');
      const agent = h.sim.getLocalAgent();
      if (agent.vehicleId) tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
      // board from the slip beside it
      agent.pos = { x: boat!.pos.x - 2.2, y: 0.35, z: boat!.pos.z + 3.2 };
      const boarded = tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
      expect(boarded.action === 'entered' && boarded.vehicle === boat, `the player should board the boat from its slip (${boarded.action})`);
      const sail = (points: [number, number][]) => {
        for (const [x, z] of points) {
          const [dx, dz] = [x - boat!.pos.x, z - boat!.pos.z];
          boat!.yaw = Math.atan2(dx, dz);
          boat!.vel = { x: 0, y: 0, z: 0 };
          let i = 0;
          for (; i < 6000 && (x - boat!.pos.x) * dx + (z - boat!.pos.z) * dz > 0; i++) {
            stepVehiclePhysics(boat!, { ...createEmptyPlayerInput(), throttle: Math.hypot(x - boat!.pos.x, z - boat!.pos.z) < 12 ? 0.35 : 1 }, city, colliders, 1 / 60);
          }
          expect(i < 6000, `the boat stalled at ${boat!.pos.x.toFixed(1)}, ${boat!.pos.z.toFixed(1)} short of ${x}, ${z}`);
          expect(isNavigableWater(city, boat!.pos.x, boat!.pos.z), `the boat left the water at ${boat!.pos.x.toFixed(1)}, ${boat!.pos.z.toFixed(1)}`);
        }
      };
      const stepOff = (where: string, y: number) => {
        boat!.vel = { x: 0, y: 0, z: 0 };
        const res = tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
        expect(res.action === 'exited' && Math.abs(agent.pos.y - y) < 0.05, `the player should step off onto the ${where} dock (${res.action}, y ${agent.pos.y.toFixed(2)})`);
        const back = tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
        expect(back.action === 'entered', `the player should get back aboard at the ${where} dock (${back.action}; boat at ${boat!.pos.x.toFixed(1)}, ${boat!.pos.y.toFixed(2)}, ${boat!.pos.z.toFixed(1)})`);
      };
      // out to sea, then no stepping off in open water
      sail([[530, boat!.pos.z], [560, 445]]);
      expect(tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city).action === 'no_landing', 'there is nowhere to step off in open water');
      // Smugglers' Cay
      const { berth: cay, landing: cayDock } = city.sites.find(({ id }) => id === 'smugglers_cay_dock')!.nodes;
      sail([[cay.x, 445], [cay.x, cay.z]]);
      stepOff('Smugglers\' Cay', cayDock.baseY);
      // round the south of the mainland and up the west side to Rocky Island
      const { berth: rocky, landing: rockyDock } = city.sites.find(({ id }) => id === 'rocky_island_dock')!.nodes;
      sail([[cay.x, 445], [400, 410], [-530, 410], [-530, rocky.z], [rocky.x, rocky.z]]);
      stepOff('Rocky Island', rockyDock.baseY);
      // full throttle at a beach: the boat stops at the waterline instead of driving up it
      boat!.yaw = Math.PI / 2;
      for (let i = 0; i < 600; i++) stepVehiclePhysics(boat!, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
      boat!.yaw = -Math.PI / 2;
      for (let i = 0; i < 900; i++) stepVehiclePhysics(boat!, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
      expect(isNavigableWater(city, boat!.pos.x, boat!.pos.z), `the boat should stop at the shore, not beach (at ${boat!.pos.x.toFixed(1)}, ${boat!.pos.z.toFixed(1)})`);
    },
  },
  {
    name: 'private hangar lots (#234): taxi off the airstrip into each hangar, and walk to its office',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const car = h.sim.getLocalVehicle()!;
      const input = { ...createEmptyPlayerInput(), throttle: 0.45 };
      const hangars = city.buildings.filter(({ id }) => id.startsWith('private_hangar_'));
      expect(hangars.length === 3 && hangars.every((b) => b.interior?.role === 'hangar'), 'the airstrip should have three private hangars');
      for (const hangar of hangars) {
        const { hangar_door: door, hangar_floor: floor, office } = city.sites.find(({ id }) => id === hangar.id)!.nodes;
        const [start, ...via] = door.approach!.via;
        car.pos = { x: start.x, y: 0, z: start.z };
        for (const p of [...via, door, floor]) {
          const [dx, dz] = [p.x - car.pos.x, p.z - car.pos.z];
          if (Math.hypot(dx, dz) < 0.5) continue;
          car.yaw = Math.atan2(dx, dz);
          car.vel = { x: 0, y: 0, z: 0 };
          let i = 0;
          for (; i < 900 && (p.x - car.pos.x) * dx + (p.z - car.pos.z) * dz > 0; i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
          expect(i < 900, `car stalled at ${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)} short of ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        }
        const inside = Math.abs(car.pos.x - hangar.x) < hangar.width / 2 - 1 && Math.abs(car.pos.z - hangar.z) < hangar.depth / 2 - 1;
        expect(inside, `the car should end up inside ${hangar.id} (at ${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)})`);
        const foot = h.sim.getLocalAgent();
        foot.vehicleId = null;
        const [first, ...steps] = office.approach!.via;
        foot.pos = { x: first.x, y: 0, z: first.z };
        for (const p of [...steps, office]) {
          for (let i = 0; i < 900 && Math.hypot(p.x - foot.pos.x, p.z - foot.pos.z) > 0.4; i++) {
            foot.yaw = Math.atan2(p.x - foot.pos.x, p.z - foot.pos.z);
            stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
          }
        }
        expect(Math.hypot(office.x - foot.pos.x, office.z - foot.pos.z) < 0.8, `${hangar.id}: the way should lead into the office (at ${foot.pos.x.toFixed(1)}, ${foot.pos.z.toFixed(1)})`);
        expect(city.placements[`${hangar.id}_apron`]?.siteId === hangar.id, `${hangar.id} should have an apron placement`);
      }
    },
  },
  {
    name: 'bush plane (#255): taxi out of a private hangar, take off from the County Airstrip, fly to Lighthouse Island, land, climb out; crashes recover',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const planes = h.sim.vehicles.filter((v) => VEHICLE_ARCHETYPES[v.archetype].air);
      expect(planes.length === 3, `each private hangar should have a bush plane (${planes.length})`);
      const p = planes.find((v) => v.id === 'spawn_private_hangar_2_plane')!;
      const hangar = city.buildings.find(({ id }) => id === 'private_hangar_2')!;
      expect(Math.abs(p.pos.x - hangar.x) < hangar.width / 2 && Math.abs(p.pos.z - hangar.z) < hangar.depth / 2, 'the plane should be parked inside its hangar');
      const agent = h.sim.getLocalAgent();
      if (agent.vehicleId) tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
      agent.pos = { x: p.pos.x - 3, y: 0, z: p.pos.z + 2 };
      expect(tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city).vehicle === p, 'the pilot should climb in on the hangar floor');
      const crash = { count: 0 };
      const crashes = (): number => crash.count;
      const step = (inp: Partial<PlayerInput>) => stepVehiclePhysics(p, { ...createEmptyPlayerInput(), ...inp }, city, colliders, 1 / 60, false,
        { onPlaneCrash: () => { crash.count++; } });
      const angTo = (x: number, z: number) => {
        let d = Math.atan2(x - p.pos.x, z - p.pos.z) - p.yaw;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        return d;
      };
      const clamp1 = (n: number) => Math.max(-1, Math.min(1, n));
      // taxi slowly, braking for the turns
      const taxi = (x: number, z: number) => {
        let i = 0;
        for (; i < 3000 && Math.hypot(x - p.pos.x, z - p.pos.z) > 2; i++) {
          const d = angTo(x, z);
          const fast = p.speed > (Math.abs(d) > 0.3 ? 3 : 7);
          step({ throttle: fast ? -1 : (p.power ?? 0) < 0.35 ? 1 : 0, steer: clamp1(-d * 3), handbrake: fast });
        }
        expect(i < 3000 && p.grounded, `the plane should taxi to ${x}, ${z} (at ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
      };
      taxi(418, p.pos.z);
      taxi(436, p.pos.z);
      taxi(436, 192);
      for (let i = 0; i < 1500 && Math.abs(angTo(436, 330)) > 0.05; i++) {
        const fast = p.speed > 3;
        step({ throttle: fast ? -1 : (p.power ?? 0) < 0.3 ? 1 : 0, steer: clamp1(-angTo(436, 330) * 3), handbrake: fast });
      }
      // the take-off roll: full power, pull up past rotation speed
      let roll = 0;
      for (; roll < 1500 && p.grounded; roll++) step({ throttle: 1, steer: -angTo(436, 330) * 2, flightPitch: p.speed > 23 ? 1 : 0 });
      expect(!p.grounded && p.pos.z < 324, `the plane should lift off before the end of the strip (at z ${p.pos.z.toFixed(1)})`);
      const fly = (x: number, z: number, alt: number, near = 30) => {
        let i = 0;
        for (; i < 6000 && Math.hypot(x - p.pos.x, z - p.pos.z) > near; i++) {
          step({ throttle: (p.power ?? 0) < 0.65 ? 1 : -1, steer: clamp1(-angTo(x, z) * 2), flightPitch: clamp1((alt - p.pos.y) * 0.05) });
        }
        expect(i < 6000 && !p.grounded && crashes() === 0, `the plane should fly to ${x}, ${z} (at ${p.pos.x.toFixed(0)}, ${p.pos.y.toFixed(0)}, ${p.pos.z.toFixed(0)}; crash.count ${crash.count})`);
      };
      fly(436, 360, 50);
      // no climbing out in mid-air
      expect(tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city).action === 'no_landing', 'the pilot cannot climb out in flight');
      fly(624, 60, 40);
      fly(624, -20, 22, 12);
      // the approach: glide down the Lighthouse Island strip on low power, easing on at the bottom
      for (let i = 0; i < 4000 && !p.grounded; i++) {
        const target = Math.max(0, (p.pos.z + 205) * 0.12);
        step({ throttle: (p.power ?? 0) > 0.3 ? -1 : 0, steer: clamp1(-angTo(624, -300) * 2),
          flightPitch: p.pos.y < 4 ? -0.12 : clamp1((target - p.pos.y) * 0.1) });
      }
      for (let i = 0; i < 900 && p.speed > 0.3; i++) step({ throttle: -1, handbrake: true });
      const strip = city.landingStrips!.find(({ id }) => id === 'lighthouse_strip')!;
      expect(crashes() === 0 && p.grounded && Math.abs(p.pos.x - strip.x) < strip.width && Math.abs(p.pos.z - strip.z) < strip.depth / 2 + 8,
        `the plane should land and stop on the Lighthouse Island strip (at ${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)}; crash.count ${crash.count})`);
      const out = tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
      expect(out.action === 'exited' && Math.abs(agent.pos.y) < 0.5, 'the pilot should climb out on the island');
      // a nose-first dive into the ground is a crash that sets the plane back down on its last safe ground, damaged
      tryToggleEnterExitVehicle(agent, h.sim.vehicles, [], city);
      const safe = { ...p.lastSafePos };
      p.grounded = false;
      p.pos = { x: strip.x, y: 8, z: strip.z + 24 };
      p.speed = 40;
      p.pitch = 0.6;
      const before = p.health;
      for (let i = 0; i < 300 && crashes() === 0; i++) step({ flightPitch: -1 });
      expect(crashes() === 1 && p.grounded && p.health < before && Math.hypot(p.pos.x - safe.x, p.pos.z - safe.z) < 0.5,
        'a nose-first dive should crash and recover to the last safe ground');
      // and so is putting down on the water
      p.grounded = false;
      // out over the sea east of the island
      p.pos = { x: strip.x + 80, y: 3, z: strip.z };
      p.yaw = Math.PI / 2;
      p.speed = 30;
      p.pitch = 0;
      for (let i = 0; i < 600 && crashes() === 1; i++) step({ flightPitch: -0.2 });
      expect(crashes() === 2 && p.grounded && !isNavigableWater(city, p.pos.x, p.pos.z), 'ditching in the sea should crash and recover on dry ground');
    },
  },
  {
    name: 'smuggling run (#256): take a run at a hangar office, load the crates into the plane, fly to the island drop, carry them onto the pad for Clean Cash',
    run: (h) => {
      const sim = h.sim;
      const city = sim.city;
      const agent = sim.getLocalAgent();
      if (agent.vehicleId) h.press('enter_exit');
      const site = city.sites.find(({ id }) => id === 'private_hangar_2')!;
      const office = site.nodes.office;
      h.cheatTeleport(office.x, office.z, office.baseY);
      h.wait(0.2);
      expect(agent.insideBuildingId === 'private_hangar_2', `the pilot should be inside the hangar (${agent.insideBuildingId})`);
      sim.career.cleanCash = Math.max(sim.career.cleanCash, 10_000);
      const depositStart = sim.career.cleanCash;
      h.press('interact');
      const run = sim.career.activeSmuggleRun;
      expect(run && run.crates === 2 && run.delivered === 0, 'the hangar office should hand out a smuggling run');
      expect(sim.career.cleanCash === depositStart - 3500, `taking a smuggling run should charge $3,500 Clean deposit (charged ${depositStart - sim.career.cleanCash})`);
      const drop = city.sites.find(({ id }) => id === run!.dropSiteId)!.nodes.drop;
      expect(sim.career.pinnedWaypoint?.label.startsWith('AIR DROP'), 'the drop should be pinned on the GPS');
      const crates = sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.consumed);
      expect(crates.length === 2, `two crates should be waiting in the hangar (${crates.length})`);
      const plane = sim.vehicles.find(({ id }) => id === 'spawn_private_hangar_2_plane')!;
      const rearOf = () => {
        const back = VEHICLE_ARCHETYPES[plane.archetype].length * 0.5 + 1;
        return { x: plane.pos.x - Math.sin(plane.yaw) * back, z: plane.pos.z - Math.cos(plane.yaw) * back };
      };
      // carry each crate over and load it into the plane's hold at its tail
      for (const crate of crates) {
        h.cheatTeleport(crate.pos.x + 0.8, crate.pos.z, plane.pos.y);
        h.press('interact');
        expect(crate.holderId === agent.id, 'the pilot should pick up a crate');
        const rear = rearOf();
        h.cheatTeleport(rear.x, rear.z, plane.pos.y, plane.yaw);
        // the first press swings the hold open, the next one loads the crate (as with a van)
        if (!plane.trunkOpen) h.press('interact');
        h.press('interact');
        expect(crate.inVehicleTrunkId === plane.id, `the crate should go into the plane's hold (${crate.inVehicleTrunkId})`);
      }
      // the flight itself is covered by the bush plane scenario: set the loaded plane down on the drop's island
      const near = { x: drop.x - 12, z: drop.z };
      plane.pos = { x: near.x, y: 0, z: near.z };
      plane.yaw = 0;
      plane.speed = 0;
      plane.grounded = true;
      // unload each crate at the tail and carry it onto the pad
      const before = sim.career.cleanCash;
      for (let i = 0; i < 2; i++) {
        const rear = rearOf();
        h.cheatTeleport(rear.x, rear.z, 0, plane.yaw);
        h.press('interact');
        const held = sim.items.find((it) => it.kind === 'smuggle_crate' && it.holderId === agent.id && !it.consumed);
        expect(held, `the pilot should unload crate ${i + 1} from the hold`);
        h.cheatTeleport(drop.x, drop.z, drop.baseY);
        h.wait(0.1);
      }
      // 60% immediate on drop, 40% escrow held until safe touchdown at the County Airstrip
      const immTotal = 2 * Math.round(6000 * 0.6);
      const escTotal = 2 * (6000 - Math.round(6000 * 0.6));
      expect(sim.career.cleanCash === before + immTotal, `two delivered crates should pay $${immTotal} immediate Clean (got ${sim.career.cleanCash - before})`);
      const activeRun = () => sim.career.activeSmuggleRun;
      const clean = () => sim.career.cleanCash;
      expect(activeRun()?.delivered === 2 && activeRun()?.hazards?.escrowCleanCash === escTotal, 'remaining 40% should be held in escrow');
      expect(sim.career.pinnedWaypoint?.label.startsWith('AIRSTRIP ESCROW'), 'airstrip escrow should be pinned on the GPS');
      // land back at the County Airstrip with heat 0 to release escrow + $1,500 damage deposit
      const strip = city.roads.find((r) => r.id === 'public_airstrip')!;
      sim.career.heat = 0;
      h.cheatTeleport(strip.x, strip.z, 0);
      h.wait(0.2);
      expect(clean() === before + immTotal + escTotal + 1500, `airstrip return should release Clean escrow + $1,500 Clean damage deposit (clean ${clean() - before})`);
      expect(!sim.career.activeSmuggleRun && !sim.career.pinnedWaypoint, 'the run should be complete and the pin cleared');
      // the next run goes to a different island
      h.cheatTeleport(office.x, office.z, office.baseY);
      h.wait(0.2);
      h.press('interact');
      const next = (): { dropSiteId: string } | null | undefined => sim.career.activeSmuggleRun;
      expect(next()?.dropSiteId !== undefined && next()?.dropSiteId !== run!.dropSiteId, 'the next run should go to another island');
    },
  },
  {
    name: 'air-drops (#257): low and slow over the island drop, [G] kicks a crate out under a parachute; on the drop it pays, in the sea it is lost, too fast is refused',
    run: (h) => {
      const sim = h.sim;
      const city = sim.city;
      const agent = sim.getLocalAgent();
      if (agent.vehicleId) h.press('enter_exit');
      const office = city.sites.find(({ id }) => id === 'private_hangar_2')!.nodes.office;
      h.cheatTeleport(office.x, office.z, office.baseY);
      h.wait(0.2);
      sim.career.cleanCash = Math.max(sim.career.cleanCash, 10_000);
      h.press('interact');
      const run = sim.career.activeSmuggleRun!;
      expect(run, 'the hangar office should hand out a smuggling run');
      const drop = city.sites.find(({ id }) => id === run.dropSiteId)!.nodes.drop;
      const plane = sim.vehicles.find(({ id }) => id === 'spawn_private_hangar_2_plane')!;
      // load both crates straight into the hold (carrying them there is covered by the smuggling-run scenario)
      for (const crate of sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.consumed)) {
        crate.inVehicleTrunkId = plane.id;
        plane.trunkSlots.push(crate.id);
      }
      h.cheatTeleport(plane.pos.x, plane.pos.z + 1.5, plane.pos.y);
      h.press('enter_exit');
      expect(agent.vehicleId === plane.id, 'the pilot should board the plane');
      const inHold = (): number => plane.trunkSlots.length;
      const dropped = () => sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.inVehicleTrunkId && !it.consumed && !it.holderId);
      const fly = (seconds: number, release?: () => boolean) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          const inp = { ...createEmptyPlayerInput(), drop: release ? release() : false };
          sim.step(inp, 1 / 60);
          if (inp.drop) release = undefined;
        }
      };
      const airborne = (x: number, z: number, yaw: number, speed: number) => {
        plane.grounded = false;
        plane.pos = { x, y: 40, z };
        plane.yaw = yaw;
        plane.speed = speed;
        plane.pitch = 0;
        plane.roll = 0;
        plane.power = 0.45;
      };
      // too fast: refused, and the crate stays in the hold
      airborne(drop.x, drop.z + 160, Math.PI, 60);
      fly(0.2, () => true);
      expect(inHold() === 2, 'a drop at 60 m/s should be refused');
      // low and slow, heading straight for the drop: kick a crate out just upwind and it drifts onto the pad
      const before = sim.career.cleanCash;
      sim.career.dayTimeSec = 270; // Midnight. Only a successful landing earns the curfew bonus.
      sim.townClock.timeSec = 270;
      const nightPay = Math.round(run.payPerCrate * 1.4);
      const nightImm = Math.round(nightPay * 0.6);
      airborne(drop.x, drop.z + 120, Math.PI, 34);
      fly(14, () => plane.pos.z - drop.z <= 64);
      expect(inHold() === 1, 'one crate should have left the hold');
      expect(run.delivered === 1 && sim.career.cleanCash === before + nightImm,
        `the crate should land on the drop and pay 60% immediate (delivered ${run.delivered}; got ${sim.career.cleanCash - before}; expected ${nightImm}; landed at ${dropped()[0] ? `${dropped()[0].pos.x.toFixed(0)}, ${dropped()[0].pos.z.toFixed(0)}` : 'n/a'})`);
      // out over the sea: the second crate is lost and pays nothing
      airborne(drop.x + 400, drop.z, Math.PI / 2, 34);
      fly(14, () => true);
      const lost = sim.items.find((it) => it.kind === 'smuggle_crate' && it.consumed && !it.inVehicleTrunkId && it.pos.x > drop.x + 200);
      expect(lost && run.delivered === 1 && sim.career.cleanCash === before + nightImm, 'a crate dropped into the sea should be lost, unpaid');
    },
  },
  {
    name: 'smuggling run (#256): crates lost to a reload or a bust are restocked at the office, delivered ones never pay twice, and the run can still be finished',
    run: (h) => {
      // a reload reads the save, so give the headless run somewhere to keep it
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
      });
      try {
        const sim = h.sim;
        const agent = sim.getLocalAgent();
        if (agent.vehicleId) h.press('enter_exit');
        const office = sim.city.sites.find(({ id }) => id === 'private_hangar_2')!.nodes.office;
        const atOffice = () => {
          h.cheatTeleport(office.x, office.z, office.baseY);
          h.wait(0.2);
          h.press('interact');
        };
        const live = () => sim.items.filter((it) => it.kind === 'smuggle_crate' && !it.consumed);
        // a reload respawns the player (in a car) and drops everything not in the save
        const reload = () => {
          sim.resetWorld();
          if (sim.getLocalAgent().vehicleId) h.press('enter_exit');
        };
        const run = () => sim.career.activeSmuggleRun;
        const pickUp = () => {
          const crate = live().find((it) => !it.holderId && !it.inVehicleTrunkId)!;
          h.cheatTeleport(crate.pos.x + 0.8, crate.pos.z, crate.pos.y);
          h.press('interact');
          expect(crate.holderId === sim.getLocalAgent().id, 'the pilot should pick up a crate');
          return crate;
        };
        const deliver = () => {
          const drop = sim.city.sites.find(({ id }) => id === run()!.dropSiteId)!.nodes.drop;
          h.cheatTeleport(drop.x, drop.z, drop.baseY);
          h.wait(0.1);
        };
        sim.career.cleanCash = 20_000;
        atOffice();
        expect(run()?.delivered === 0 && live().length === 2, 'the office should hand out a run with two crates');
        const immEach = Math.round(6000 * 0.6);
        const escEach = 6000 - immEach;
        const startClean = sim.career.cleanCash;
        // reload at 0/2: the run is saved but the crates are not; the office sells both back ($1,000 Clean each)
        reload();
        expect(run()?.delivered === 0 && live().length === 0, `after a reload the run should still be on with no crates (${live().length})`);
        atOffice();
        expect(live().length === 2 && sim.career.cleanCash === startClean - 2000, `the office should re-buy both crates for $2,000 Clean (${live().length}, delta ${sim.career.cleanCash - startClean})`);
        // deliver one, then reload at 1/2: only the undelivered crate is re-bought
        pickUp();
        deliver();
        expect(run()?.delivered === 1 && sim.career.cleanCash === startClean - 2000 + immEach, 'one crate should be delivered and pay 60% immediate Clean');
        reload();
        atOffice();
        expect(live().length === 1 && run()?.delivered === 1, `after a reload at 1/2 only one crate should be re-bought (${live().length})`);
        expect(sim.career.cleanCash === startClean - 3000 + immEach, 'a reload and a re-buy should not pay the delivered crate again');
        // busted holding it: the crate is seized, and the office re-buys it for $1,000 Clean
        const seized = pickUp();
        (sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(sim.getLocalAgent());
        expect(seized.consumed && live().length === 0, 'a bust should seize the crate');
        leaveCell(h);
        atOffice();
        expect(live().length === 1, `the office should replace the seized crate (${live().length})`);
        // finish the run: a pin the player set since is left alone; escrow waits at County Airstrip
        sim.career.pinnedWaypoint = { label: 'MY PIN', x: 0, z: 0 };
        pickUp();
        const beforeLast = sim.career.cleanCash;
        deliver();
        expect(run()?.delivered === 2 && sim.career.cleanCash === beforeLast + immEach, `the last crate should pay $${immEach} immediate Clean (got ${sim.career.cleanCash - beforeLast})`);
        expect(run()?.hazards?.escrowCleanCash === 2 * escEach, 'both escrow halves should be held until airstrip return');
        expect(sim.career.pinnedWaypoint?.label === 'MY PIN', 'finishing the drops should not clear a pin the player set');
        // return to County Airstrip to settle Clean escrow + $1,500 Clean damage deposit
        const strip = sim.city.roads.find((r) => r.id === 'public_airstrip')!;
        sim.career.heat = 0;
        const preSettleClean = sim.career.cleanCash;
        h.cheatTeleport(strip.x, strip.z, 0);
        h.wait(0.2);
        expect(!run() && sim.career.cleanCash === preSettleClean + 2 * escEach + 1500, 'returning to airstrip should release Clean escrow + Clean damage deposit');
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  },
  {
    name: 'smuggle hazards (#6): deposit refusal, radar ceiling tag, airstrip-hot block, escrow settlement and cancel refund',
    run: (h) => {
      const sim = h.sim;
      const city = sim.city;
      const agent = sim.getLocalAgent();
      if (agent.vehicleId) h.press('enter_exit');
      const office = city.sites.find(({ id }) => id === 'private_hangar_2')!.nodes.office;
      const strip = city.roads.find((r) => r.id === 'public_airstrip')!;
      // insufficient Clean Cash (even with plenty of Dirty Cash): refused with helpful Clean Cash hint
      sim.career.dirtyCash = 10_000;
      sim.career.bankCash = 0;
      sim.career.cleanCash = 1000;
      h.cheatTeleport(office.x, office.z, office.baseY);
      h.wait(0.2);
      h.press('interact');
      expect(!sim.career.activeSmuggleRun && sim.career.cleanCash === 1000 && sim.career.dirtyCash === 10_000, 'should refuse run when Clean Cash is below $3,500 deposit');
      expect(h.observe().events.some((e) => e.includes('Clean Cash') && e.includes('freight')), 'refusal should explain how to earn Clean Cash');
      // fund deposit via Bank + Wallet (Bank first, then Wallet) and start run
      sim.career.bankCash = 2000;
      sim.career.cleanCash = 2000;
      h.press('interact');
      const run = sim.career.activeSmuggleRun!;
      expect(run && sim.career.bankCash === 0 && sim.career.cleanCash === 500 && run.hazards?.heldDeposit === 1500, 'should deduct $3,500 Clean (Bank first) and hold $1,500 damage deposit');
      const cleanNow = () => sim.career.cleanCash;
      const curRun = () => sim.career.activeSmuggleRun;
      // cancel refunds $1,500 damage deposit in Clean Cash and forfeits $2,000 crate deposit
      sim.cancelJob('smuggle');
      expect(!curRun() && cleanNow() === 2000, 'cancel should return $1,500 Clean damage deposit');
      // start another run and trigger radar ceiling above 65 m AGL with contraband
      sim.career.cleanCash = 5000;
      h.press('interact');
      const r2 = sim.career.activeSmuggleRun!;
      const plane = sim.vehicles.find(({ id }) => id === 'spawn_private_hangar_2_plane')!;
      const crate = sim.items.find((it) => it.kind === 'smuggle_crate' && !it.consumed)!;
      crate.inVehicleTrunkId = plane.id;
      plane.trunkSlots.push(crate.id);
      h.cheatTeleport(plane.pos.x, plane.pos.z + 1.5, plane.pos.y);
      h.press('enter_exit');
      sim.career.heat = 0;
      plane.grounded = false;
      plane.pos = { x: strip.x, y: 120, z: strip.z };
      plane.speed = 35;
      plane.pitch = 0;
      plane.roll = 0;
      // step >4 s to exhaust grace window and get radar-tagged
      for (let i = 0; i < 300; i++) {
        plane.pos.y = 120;
        sim.step(createEmptyPlayerInput(), 1 / 60);
      }
      expect(r2.hazards?.tailTagged && r2.hazards.airstripHot && sim.career.heat >= 1, 'staying above 65 m AGL with contraband should radar-tag and add Heat');
      // mark both crates delivered and verify hot airstrip blocks settlement until Heat == 0
      r2.delivered = r2.crates;
      r2.hazards!.escrowCleanCash = 4800;
      plane.grounded = true;
      plane.speed = 0;
      plane.pos = { x: strip.x, y: 0, z: strip.z };
      sim.step(createEmptyPlayerInput(), 1 / 60);
      expect(curRun() === r2, 'hot airstrip with Heat > 0 should block escrow settlement');
      sim.career.heat = 0;
      const beforeClean = cleanNow();
      sim.step(createEmptyPlayerInput(), 1 / 60);
      expect(!curRun() && cleanNow() === beforeClean + 4800 + 1500, 'clearing Heat at the airstrip should release Clean escrow + Clean damage deposit');
    },
  },
  {
    name: 'old town: the pawn shop and quick stops have working front and stockroom doors',
    run: (h) => {
      const city = h.sim.city;
      const shops = city.sites.filter((site) => site.district === 'Old Town' && site.tierHint === 'quick_stop');
      expect(shops.length === 4, 'foundry street should have four walkable quick stops');
      expect(city.placements.pawn_shop.siteId === 'old_town_pawn', 'pawn placement should resolve to the Old Town shop');
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      for (const shop of shops) {
        const front = shop.nodes.front_entry;
        const rear = shop.nodes.back_entry;
        foot.pos = { x: front.x, y: front.baseY, z: front.z + 1.5 };
        foot.vel = { x: 0, y: 0, z: 0 };
        foot.yaw = front.yaw;
        let entered = false;
        for (let tick = 0; tick < 480 && foot.pos.z > rear.z - 1; tick++) {
          stepAgentOnFoot(foot, input, city, colliders, 1 / 60);
          entered ||= foot.insideBuildingId === shop.id;
        }
        expect(entered && foot.pos.z <= rear.z - 1 && foot.insideBuildingId === null, `should be able to walk through ${shop.id}`);
      }
    },
  },
  {
    name: 'quick stops (#106): the financial core and Old Town have eight, and each counter is reachable from the front door',
    run: (h) => {
      const city = h.sim.city;
      const shops = city.sites.filter((site) => site.tierHint === 'quick_stop' && (site.district === 'North Exchange' || site.district === 'Old Town'));
      expect(shops.length === 8, `expected 8 Quick Stops in the financial core and Old Town, found ${shops.length}`);
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      for (const shop of shops) {
        for (const node of ['front_entry', 'back_entry', 'counter', 'back_room']) expect(!!shop.nodes[node], `${shop.id} needs a ${node} node`);
        const front = shop.nodes.front_entry;
        const counter = shop.nodes.counter;
        foot.pos = { x: front.x, y: front.baseY, z: front.z + 1.5 };
        foot.vel = { x: 0, y: 0, z: 0 };
        // walk in through the front door, then across the shop floor to the counter
        const waypoints = [{ x: front.x, z: counter.z }, { x: counter.x, z: counter.z }];
        let reached = false;
        for (const wp of waypoints) {
          for (let tick = 0; tick < 480; tick++) {
            const dx = wp.x - foot.pos.x;
            const dz = wp.z - foot.pos.z;
            if (Math.hypot(dx, dz) < 0.4) break;
            foot.yaw = Math.atan2(dx, dz);
            stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
          }
        }
        reached = Math.hypot(counter.x - foot.pos.x, counter.z - foot.pos.z) < 0.8 && foot.insideBuildingId === shop.id;
        expect(reached, `should reach the counter of ${shop.id} (stopped at ${foot.pos.x.toFixed(1)}, ${foot.pos.z.toFixed(1)})`);
      }
    },
  },
  {
    name: 'quick stops (#107): the waterfront, port and marsh have eight; each one walks front to back and reaches its counter',
    run: (h) => {
      const city = h.sim.city;
      const ids = new Set(QUICK_STOP_LOTS.map(({ id }) => id));
      const shops = city.sites.filter((site) => ids.has(site.id) && site.tierHint === 'quick_stop');
      expect(shops.length === 8, `expected 8 waterfront, port and marsh Quick Stops, found ${shops.length}`);
      expect(new Set(shops.map((shop) => shop.district)).size === 3, 'the Quick Stops should span the docks, the port and the marsh');
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      const walk = (points: { x: number; z: number }[]) => {
        for (const wp of points) {
          for (let tick = 0; tick < 600; tick++) {
            const dx = wp.x - foot.pos.x;
            const dz = wp.z - foot.pos.z;
            if (Math.hypot(dx, dz) < 0.4) break;
            foot.yaw = Math.atan2(dx, dz);
            stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: 1 }, city, colliders, 1 / 60);
          }
        }
      };
      const outside = (node: { x: number; z: number; yaw: number }, metres: number) =>
        ({ x: node.x - Math.sin(node.yaw) * metres, z: node.z - Math.cos(node.yaw) * metres });
      for (const shop of shops) {
        const { front_entry: front, back_entry: back, counter } = shop.nodes;
        const start = outside(front, 1.5);
        foot.pos = { x: start.x, y: 0, z: start.z };
        foot.vel = { x: 0, y: 0, z: 0 };
        let inside = false;
        walk([front, { x: front.x + (back.x - front.x) * 0.25, z: front.z + (back.z - front.z) * 0.25 }, counter]);
        inside = foot.insideBuildingId === shop.id;
        expect(inside && Math.hypot(counter.x - foot.pos.x, counter.z - foot.pos.z) < 0.8,
          `should reach the counter of ${shop.id} (stopped at ${foot.pos.x.toFixed(1)}, ${foot.pos.z.toFixed(1)})`);
        // then straight through the stockroom curtain and out of the back door
        const exit = outside(back, 1.5);
        walk([{ x: front.x + (back.x - front.x) * 0.25, z: front.z + (back.z - front.z) * 0.25 }, back, exit]);
        expect(Math.hypot(exit.x - foot.pos.x, exit.z - foot.pos.z) < 0.8 && foot.insideBuildingId === null,
          `should leave ${shop.id} by its back door (stopped at ${foot.pos.x.toFixed(1)}, ${foot.pos.z.toFixed(1)})`);
      }
    },
  },
  {
    name: 'old town: the Foundry route connects to the streets and its stunt drop has a drive-out',
    run: (h) => {
      const city = h.sim.city;
      const car = h.sim.getLocalVehicle()!;
      const ramp = (id: string) => city.ramps.find((candidate) => candidate.id === id)!;
      const entrance = ramp('old_town_garage_ramp');
      const descent = ramp('old_town_foundry_return');
      const jump = ramp('old_town_yard_drop');
      const onGround = (p: { x: number; y: number; z: number }) => Math.abs(p.y - querySupportSurface(city, p.x, p.z, p.y).y) < 0.3;
      const foundry = city.sites.find(({ id }) => id === 'old_town_foundry')!;
      const approach = foundry.nodes.garage_approach;
      const roof = foundry.nodes.roof;
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const colliders = buildSolidColliders(city);
      const drive = (yaw: number, done: () => boolean) => {
        car.yaw = yaw;
        car.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 900 && !done(); i++) stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        expect(done(), `car stalled at ${JSON.stringify(car.pos)}`);
      };

      car.pos = { x: approach.x, y: approach.baseY, z: approach.z };
      drive(approach.yaw, () => car.pos.x <= roof.x);
      expect(Math.abs(car.pos.y - entrance.topY) < 0.1, 'car should cross onto the foundry roof');
      const hideout = resolveCityPlacementVec3(city, 'hideout');
      const roofRoute = gpsRoute(city, car.pos, hideout, []);
      expect(roofRoute[1]?.id === 'old_town_foundry_exit', 'roof GPS should join the road at the foundry descent');
      drive(0, () => car.pos.z >= descent.z + descent.length / 2 + 1);
      expect(car.pos.y < 0.15, 'car should descend onto Foundry Street');

      car.pos = { x: jump.x, y: jump.baseY, z: jump.z + jump.length / 2 + 2 };
      let airborne = false;
      drive(Math.PI, () => {
        airborne ||= !car.grounded;
        return airborne && car.grounded && Math.abs(car.vel.y) < 0.3 && Math.abs(car.pitch) < 0.06;
      });
      expect(onGround(car.pos) && car.pos.y < 2 && car.pos.z < jump.z - jump.length / 2, `short jump should land in the lower yard (${JSON.stringify(car.pos)})`);
      const recoveryRoad = city.roadGraph.find(({ id }) => id === 'old_town_recovery')!;
      drive(Math.PI, () => car.pos.z <= recoveryRoad.z);
      const gate = city.roadGraph.find(({ id }) => id === 'old_town_yard_gate')!;
      drive(Math.PI / 2, () => car.pos.x >= gate.x);
      expect(car.grounded && car.pos.y < 0.15, 'yard lane should reach Casting Street');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: approach.x, y: approach.baseY, z: approach.z };
      const walk = (yaw: number, done: () => boolean) => {
        foot.yaw = yaw;
        foot.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 1500 && !done(); i++) {
          stepAgentOnFoot(foot, { ...input, throttle: 1 }, city, colliders, 1 / 60);
        }
        expect(done(), `pedestrian stalled at ${JSON.stringify(foot.pos)}`);
      };
      walk(approach.yaw, () => foot.pos.x <= roof.x);
      expect(Math.abs(foot.pos.y - roof.baseY) < 0.1, 'pedestrians should reach the foundry roof');
      walk(0, () => foot.pos.z >= descent.z + descent.length / 2 + 1);
      expect(foot.pos.y < 0.15, 'pedestrians should reach Foundry Street');
    },
  },
  {
    name: 'south marsh: drive the dirt track from highway to highway',
    run: (h) => {
      const { city } = h.sim;
      const path = city.roadGraph.filter((node) => node.id.startsWith('marsh_'));
      const roads = city.roads.filter((road) => road.id.startsWith('marsh_track_'));
      expect(path.length === roads.length + 1 && roads.every((road) => road.surface === 'dirt'), 'each track leg should have a dirt road');
      const first = path[0];
      const last = path.at(-1)!;
      const highway = city.roads.find((road) => road.id === 'county_highway_extension')!;
      expect(isInsideRoad(highway, first.x, first.z) && isInsideRoad(highway, last.x, last.z), 'both ends should connect to the highway');

      const car = h.sim.getLocalVehicle()!;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 0.35 };
      car.pos = { x: first.x, y: 0, z: first.z };
      for (let index = 1; index < path.length; index++) {
        const start = path[index - 1];
        const end = path[index];
        expect(start.neighbors.includes(end.id) && end.neighbors.includes(start.id), 'track links should work in both directions');
        const length = Math.hypot(end.x - start.x, end.z - start.z);
        for (let sample = 0; sample <= Math.ceil(length); sample++) {
          const t = sample / Math.ceil(length);
          const x = start.x + (end.x - start.x) * t;
          const z = start.z + (end.z - start.z) * t;
          expect(!querySupportSurface(city, x, z, 0).isWater, `track dips underwater between ${start.id} and ${end.id}`);
          expect(roads.some((road) => isInsideRoad(road, x, z)) || isInsideRoad(highway, x, z), 'the route should stay on the authored road');
        }

        const dx = (end.x - start.x) / length;
        const dz = (end.z - start.z) / length;
        const reached = () => (end.x - car.pos.x) * dx + (end.z - car.pos.z) * dz < 0.12;
        car.yaw = Math.atan2(dx, dz);
        car.vel = { x: 0, y: 0, z: 0 };
        for (let tick = 0; tick < 1800 && !reached(); tick++) {
          stepVehiclePhysics(car, input, city, colliders, 1 / 60);
        }
        expect(reached() && Math.hypot(car.pos.x - end.x, car.pos.z - end.z) < 2, `car missed ${end.id} at ${JSON.stringify(car.pos)}`);
      }
      expect(isInsideRoad(highway, car.pos.x, car.pos.z), 'the car should finish back on pavement');
    },
  },
  {
    name: 'harbor bank: walk every entrance, use the teller, and reach the vault through the roof hatch',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_clearing_bank')!;
      const { front_entry: front, side_entry: side, back_entry: rear, vault } = site.nodes;
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const walk = (yaw: number, reached: () => boolean, throttle = 1) => {
        local.yaw = yaw;
        local.vel = { x: 0, y: 0, z: 0 };
        for (let tick = 0; tick < 1500 && !reached(); tick++) stepAgentOnFoot(local, { ...input, throttle }, city, colliders, 1 / 60);
        expect(reached(), `pedestrian stalled at ${JSON.stringify(local.pos)}`);
      };

      local.pos = { x: front.x, y: front.baseY, z: front.z + 1.2 };
      walk(front.yaw, () => local.pos.z < front.z - 1.4);
      expect(local.insideBuildingId === site.id, 'front door should lead to the public lobby');
      walk(front.yaw, () => local.pos.z <= side.z);
      walk(-side.yaw, () => local.pos.x <= side.x - 1);
      expect(local.insideBuildingId === null, 'the west door should lead out of the bank');
      walk(side.yaw, () => local.pos.x >= front.x);
      walk(front.yaw, () => local.pos.z <= rear.z - 1);
      expect(local.insideBuildingId === null, 'the rear security door should lead out of the bank');
      walk(rear.yaw, () => local.pos.z >= vault.z - 0.1);
      expect(local.insideBuildingId === site.id, 'the rear door should lead back to the vault corridor');

      const counter = resolveCityPlacementVec3(city, 'bank_counter');
      local.pos = { ...counter };
      local.vel = { x: 0, y: 0, z: 0 };
      h.sim.career.cleanCash = 900;
      h.use();
      h.screen('close');
      expect(h.sim.career.bankCash === 900 && h.sim.career.cleanCash === 0, 'the new teller point should accept deposits');

      const lower = city.ramps.find(({ id }) => id === 'bank_stair_lower')!;
      const upper = city.ramps.find(({ id }) => id === 'bank_stair_upper')!;
      const roof = resolveCityPlacementVec3(city, 'bank_roof_entry');
      local.pos = { x: lower.x, y: lower.baseY, z: lower.z + lower.length / 2 + 1 };
      walk(Math.PI, () => local.pos.z <= lower.z - lower.length / 2 - 1);
      expect(Math.abs(local.pos.y - lower.topY) < 0.12, 'lower stair should reach the landing');
      walk(Math.PI / 2, () => local.pos.x >= upper.x);
      walk(0, () => local.pos.z >= upper.z + upper.length / 2 + 1);
      expect(Math.abs(local.pos.y - upper.topY) < 0.12, 'upper stair should reach the roof walkway');
      walk(-Math.PI / 2, () => local.pos.x <= site.nodes.roof_access.x);
      walk(Math.PI, () => local.pos.z <= roof.z);
      local.utilityBelt.drill = true;
      h.press('interact');
      expect(h.sim.activeHeist === null, 'the roof must not start a heist on the floor below');
      const hatchLanding = (level: number) => city.decks.find(({ id }) => id === `bank_hatch_landing_${level}`)!;
      const top = hatchLanding(1);
      const middle = hatchLanding(2);
      const bottom = hatchLanding(3);
      walk(Math.PI / 2, () => local.pos.x >= top.x, 0.4);
      const land = (topY: number) => {
        for (let tick = 0; tick < 180 && (Math.abs(local.pos.y - topY) > 0.1 || !local.grounded); tick++) {
          stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60);
        }
        expect(Math.abs(local.pos.y - topY) < 0.1 && local.grounded, `expected hatch landing at ${topY}`);
      };
      land(top.topY);
      walk(Math.PI, () => local.pos.z <= middle.z, 0.35);
      land(middle.topY);
      walk(0, () => local.pos.z >= bottom.z, 0.35);
      land(bottom.topY);
      walk(Math.PI, () => local.pos.z <= middle.z, 0.35);
      land(vault.baseY);
      expect(local.insideBuildingId === site.id, 'the hatch should lead into the security corridor');
      walk(-Math.PI / 2, () => local.pos.x <= vault.x);
      h.press('toggle_mask');
      h.press('interact');
      expect((h.sim.activeHeist as { nodeId: string } | null)?.nodeId === 'heist_bank_vault', 'vault remains playable after entering from the roof');
      const heist = city.heistNodes.find(({ id }) => id === 'heist_bank_vault')!;
      h.wait(heist.durationSec + 0.2);
      expect(local.slots.some((slot) => h.sim.items.some((item) => item.id === slot && item.kind === 'vault_duffel')),
        'the existing vault should still award its duffel after the drill finishes');
    },
  },
  {
    name: 'jewelry exchange (#101, #150): front, side, service and roof entries all reach the strongroom; a heavy bag goes out to the getaway',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_jewelry_exchange')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      // the building's own local metres (east +x, south +z), as authored in data/jewelryExchange.ts
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number, y = 0) => {
        local.pos = { ...L(lx, lz), y };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.3; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled at (${(local.pos.x - shell.x).toFixed(1)}, ${(local.pos.z - shell.z).toFixed(1)}, y ${local.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
        for (let tick = 0; tick < 120; tick++) stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60); // settle after any drop
      };
      const loot = site.nodes.vault;
      const atLoot = () => Math.hypot(local.pos.x - loot.x, local.pos.z - loot.z) < 0.5 && local.pos.y < 0.2;
      const keycardToVault: [number, number][] = [[-11.8, 0], [-11.8, -8.6], [9.2, -8.6], [9.2, -4.5], [9.2, 7.5]];

      // 1. Front door (loud): showroom, the keycard door behind the counter, the staff corridor, the strongroom
      place(-18, 0);
      walk('front', [[-12, 0]]);
      expect(local.insideBuildingId === site.id, 'the front door should lead into the showroom');
      walk('front', keycardToVault);
      expect(atLoot(), 'the front route should reach the strongroom loot');

      // 2. Service door (quiet): the alley, the staff corridor, the strongroom
      place(0, -16);
      walk('service', [[0, -12], [0, -9.2]]);
      expect(local.insideBuildingId === site.id, 'the alley door should lead into the staff corridor');
      walk('service', [[9.2, -8.6], [9.2, -4.5], [9.2, 7.5]]);
      expect(atLoot(), 'the service route should reach the strongroom loot');

      // 3. Roof (quiet): the fire escape, the hatch into the security room, then staff offices, the public
      //    gallery and balcony, the grand stair, and down through the showroom to the strongroom
      place(24, 12.5);
      walk('fire escape', [[16, 12.5], [16, 9.2], [16, -4.3], [16, -6], [17.9, -6], [17.9, -4.2], [17.9, 9.3], [17.2, 10], [7.2, 10], [7.2, -7.8]]);
      expect(Math.abs(local.pos.y - shell.height) < 0.15 && local.insideBuildingId === null, `the fire escape should reach the roof: y ${local.pos.y.toFixed(2)}`);
      walk('hatch', [[7.2, -9.5], [7.2, -10]]); // straight down the hatch ladder to the security office floor
      expect(Math.abs(local.pos.y - 4) < 0.15 && local.insideBuildingId === site.id, `the hatch should drop into the security room: y ${local.pos.y.toFixed(2)}`);
      walk('offices', [[7, -9], [-4.8, -9], [-4.8, -3.5], [-12.5, -3.5], [-12.5, 9.2], [-11.1, 9.2]]);
      expect(Math.abs(local.pos.y - 4) < 0.15, `the gallery and balcony are on the upper floor: y ${local.pos.y.toFixed(2)}`);
      walk('grand stair', [[1.2, 9.2], [3, 9.2], [3, 0]]);
      expect(local.pos.y < 0.15, `the grand stair should come down to the showroom: y ${local.pos.y.toFixed(2)}`);
      walk('roof route', keycardToVault);
      expect(atLoot(), 'the roof route should reach the strongroom loot');

      // 4. Side door (#150): the private door on the harbor face, by the foot of the grand stair, then the
      //    showroom and the keycard door to the strongroom
      place(2.9, 16);
      walk('side door', [[2.9, 12], [2.9, 9.2]]);
      expect(local.insideBuildingId === site.id, 'the side door should lead into the showroom');
      walk('side door', [[3, 0], ...keycardToVault]);
      expect(atLoot(), 'the side-door route should reach the strongroom loot');

      // 5. Carry-out: a heavy bag from the strongroom to the van spot in the alley
      const bagId = h.cheatGiveItem('vault_duffel');
      expect(bagId !== null, 'the bag should go into your hands');
      walk('carry-out', [[9.2, -4.5], [9.2, -8.6], [0, -8.6], [0, -12], [0, -16]]);
      const getaway = resolveCityPlacementVec3(city, 'jewelry_getaway');
      expect(local.slots.includes(bagId!) && Math.hypot(local.pos.x - getaway.x, local.pos.z - getaway.z) < 0.5,
        'the bag should reach the getaway spot still in your hands');
    },
  },
  {
    name: 'art gallery (#102, #150): front, harbor, service and roof entries all reach the vault; a heavy bag goes straight out to the van bay',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_art_gallery')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number, y = 0) => {
        local.pos = { ...L(lx, lz), y };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.3; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled at (${(local.pos.x - shell.x).toFixed(1)}, ${(local.pos.z - shell.z).toFixed(1)}, y ${local.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
        for (let tick = 0; tick < 120; tick++) stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60);
      };
      const loot = site.nodes.vault;
      const atLoot = () => Math.hypot(local.pos.x - loot.x, local.pos.z - loot.z) < 0.5 && local.pos.y < 0.2;
      const hallToVault: [number, number][] = [[3, -4.8], [7, -4.8], [14.2, -4.8], [14.2, 0], [9, 0], [8, 4.5]];

      // 1. Front door (loud): the hall, the keycard door into the workshop, the corridor, the vault
      place(0, -11);
      walk('front', [[0, -6]]);
      expect(local.insideBuildingId === site.id, 'the front door should lead into the exhibition hall');
      walk('front', hallToVault);
      expect(atLoot(), 'the front route should reach the vault');

      // 2. Service door (quiet): the yard, straight down the corridor to the vault door
      place(25, 0);
      walk('service', [[18, 0], [15, 0]]);
      expect(local.insideBuildingId === site.id, 'the service door should lead into the staff corridor');
      walk('service', [[9, 0], [8, 4.5]]);
      expect(atLoot(), 'the service route should reach the vault');

      // 3. Roof (quiet): the fire escape from the promenade, the hatch into the security office, the north
      //    balcony through the upstairs keycard door, the west balcony, the grand stair, the hall, the vault
      place(-20, -10);
      walk('fire escape', [[-20, -6.3], [-20, 6.3], [-20, 7.8], [-23.5, 7.8], [-23.5, 6.3], [-23.5, -6.3], [-22, -7], [-16, -7], [10, -2.6], [14.25, -2.6]]);
      expect(Math.abs(local.pos.y - shell.height) < 0.15 && local.insideBuildingId === null, `the fire escape should reach the roof: y ${local.pos.y.toFixed(2)}`);
      walk('hatch', [[14.25, -5.25], [14.25, -7]]);
      expect(Math.abs(local.pos.y - 4) < 0.15 && local.insideBuildingId === site.id, `the hatch should drop into the security office: y ${local.pos.y.toFixed(2)}`);
      walk('balconies', [[7, -6.5], [3, -6.5], [-15.5, -6.8], [-15.5, 6.4], [-14.3, 6.4]]);
      expect(Math.abs(local.pos.y - 4) < 0.15, `the balconies are on the upper floor: y ${local.pos.y.toFixed(2)}`);
      walk('grand stair', [[-1.9, 6.4], [2, 6.4], [2, -1]]);
      expect(local.pos.y < 0.15, `the grand stair should come down to the hall: y ${local.pos.y.toFixed(2)}`);
      walk('roof route', hallToVault);
      expect(atLoot(), 'the roof route should reach the vault');

      // 4. Harbor door (#150): the promenade, the harbor walk under the fire escape, in by the foot of the
      //    grand stair, then the hall and the keycard door to the vault
      place(-27, -1, 0.12);
      walk('harbor walk', [[-27, 11], [0, 11], [0, 9]]);
      walk('harbor door', [[0, 5], [2, -1]]);
      expect(local.insideBuildingId === site.id, 'the harbor door should lead into the exhibition hall');
      walk('harbor door', hallToVault);
      expect(atLoot(), 'the harbor-door route should reach the vault');

      // 5. Carry-out: a heavy bag out of the vault, straight down the corridor to the van bay
      const bagId = h.cheatGiveItem('vault_duffel');
      expect(bagId !== null, 'the bag should go into your hands');
      walk('carry-out', [[9, 0], [17.5, 0], [25, 0]]);
      const getaway = resolveCityPlacementVec3(city, 'gallery_getaway');
      expect(local.slots.includes(bagId!) && Math.hypot(local.pos.x - getaway.x, local.pos.z - getaway.z) < 0.5,
        'the bag should reach the van bay still in your hands');
    },
  },
  {
    name: 'armored-car depot (#104): front, side, dock and roof entries all reach the vault; a heavy bag goes out the dock to the yard',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_armored_depot')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      // the building's own local metres (east +x, south +z), as authored in data/armoredDepot.ts
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number, y = 0) => {
        local.pos = { ...L(lx, lz), y };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.3; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled at (${(local.pos.x - shell.x).toFixed(1)}, ${(local.pos.z - shell.z).toFixed(1)}, y ${local.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
        for (let tick = 0; tick < 120; tick++) stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60);
      };
      const loot = site.nodes.vault;
      const atLoot = () => Math.hypot(local.pos.x - loot.x, local.pos.z - loot.z) < 0.5 && local.pos.y < 0.2;
      // across the truck bay, through the staff keycard door, along the corridor and through the blast door
      const bayToVault: [number, number][] = [[-5, -6], [-5, 0], [-12.8, 0], [-12.8, 7]];

      // 1. Front door (loud): the dispatch lobby, the keycard door at the counter's north end, the truck bay
      place(24, 0);
      walk('front', [[15, 0]]);
      expect(local.insideBuildingId === site.id, 'the front door should lead into the dispatch lobby');
      walk('front', [[15, -9.1], [10.5, -9.1], [10.5, -6], ...bayToVault]);
      expect(atLoot(), 'the front route should reach the vault');

      // 2. Side door (quiet): the west alley straight into the staff corridor
      place(-24, 0);
      walk('side', [[-16, 0]]);
      expect(local.insideBuildingId === site.id, 'the side door should lead into the staff corridor');
      walk('side', [[-12.8, 0], [-12.8, 7]]);
      expect(atLoot(), 'the side route should reach the vault');

      // 3. Loading dock (loud): through the yard gate, up to the roll-up door, across the bay
      place(0, 42);
      walk('dock', [[0, 34], [0, 16], [0, 9]]);
      expect(local.insideBuildingId === site.id, 'the loading dock should lead into the truck bay');
      walk('dock', [[0, 6], [-5, 6], ...bayToVault.slice(1)]);
      expect(atLoot(), 'the dock route should reach the vault');

      // 4. Roof (quiet): the north fire stair, the hatch into the security room, its keycard door, the bay stair down
      place(-15.5, -15);
      walk('fire stair', [[-12.1, -15], [0.1, -15], [1.5, -15], [1.5, -18.5], [0.1, -18.5], [-12.1, -18.5], [-13, -17], [-13, -10.5]]);
      expect(Math.abs(local.pos.y - shell.height) < 0.15 && local.insideBuildingId === null, `the fire stair should reach the roof: y ${local.pos.y.toFixed(2)}`);
      walk('roof', [[11, -10.5], [11, -5.5], [14, -5.5]]);
      walk('hatch', [[14, -7], [14, -8]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15 && local.insideBuildingId === site.id, `the hatch should drop into the security room: y ${local.pos.y.toFixed(2)}`);
      walk('upstairs', [[14, -5.2], [10.5, -5.2], [10.5, 10.3], [-6, 10.3], [-12, 0], [-6, 10.3], [10.5, 10.3], [10.5, -10.2], [9.6, -10.2]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15, `the catwalk and the crew floor are upstairs: y ${local.pos.y.toFixed(2)}`);
      walk('bay stair', [[-3.6, -10.2], [-5, -8]]);
      expect(local.pos.y < 0.15, `the bay stair should come down to the truck bay: y ${local.pos.y.toFixed(2)}`);
      walk('roof route', bayToVault);
      expect(atLoot(), 'the roof route should reach the vault');

      // 5. Carry-out: a heavy bag back along the corridor, across the bay and out the loading dock to the van spot
      const bagId = h.cheatGiveItem('vault_duffel');
      expect(bagId !== null, 'the bag should go into your hands');
      walk('carry-out', [[-12.8, 0], [-5, 0], [-5, 6], [0, 6], [0, 16], [0, 22]]);
      const getaway = resolveCityPlacementVec3(city, 'depot_getaway');
      expect(local.slots.includes(bagId!) && Math.hypot(local.pos.x - getaway.x, local.pos.z - getaway.z) < 0.5,
        'the bag should reach the van spot still in your hands');
    },
  },
  {
    name: 'casino (#103): front, side, service and roof entries all reach the vault; a heavy bag goes out to the van bay',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_pierlight_casino')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      expect(!city.buildings.some(({ id }) => id === 'tideline_ballroom'), 'the casino takes over the ballroom lot');
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      // the building's own local metres (east +x, south +z), as authored in data/casino.ts
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number, y = 0) => {
        local.pos = { ...L(lx, lz), y };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.3; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled at (${(local.pos.x - shell.x).toFixed(1)}, ${(local.pos.z - shell.z).toFixed(1)}, y ${local.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
        for (let tick = 0; tick < 120; tick++) stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60);
      };
      const loot = site.nodes.vault;
      const atLoot = () => Math.hypot(local.pos.x - loot.x, local.pos.z - loot.z) < 0.5 && local.pos.y < 0.2;
      // across the casino floor, through the cage's keycard door, the count room and the blast door
      const floorToVault: [number, number][] = [[-1, 0], [-1, -8.8], [-8, -8.8], [-8, -2.8], [-14.5, -2.8], [-14.5, 3], [-12, 5]];

      // 1. Front door (loud): Marina Way, the casino floor, the cage, the count room, the vault
      place(21, 0);
      walk('front', [[15, 0]]);
      expect(local.insideBuildingId === site.id, 'the front door should lead onto the casino floor');
      walk('front', floorToVault);
      expect(atLoot(), 'the front route should reach the vault');

      // 2. Side door (the hotel guests' entrance, south): onto the floor east of the grand stair
      place(14.6, 16);
      walk('side', [[14.6, 12], [14.6, 8]]);
      expect(local.insideBuildingId === site.id, 'the side door should lead onto the casino floor');
      walk('side', [[14.6, 0], ...floorToVault]);
      expect(atLoot(), 'the side route should reach the vault');

      // 3. Service door (quiet): the yard, through the deliveries vestibule around the screen wall to the blast door
      place(-14.5, -16);
      walk('service', [[-14.5, -12], [-14.5, -8.5]]);
      expect(local.insideBuildingId === site.id, 'the service door should lead into the deliveries vestibule');
      walk('service', [[-12.9, -5.2], [-15.1, -2.0], [-14.5, 3], [-12, 5]]);
      expect(atLoot(), 'the service route should reach the vault');

      // 4. Roof (quiet): the west fire stair, the hatch into the security hub, the keycard door onto the mezzanine,
      //    the west gallery and the grand stair down to the floor, then the cage route
      place(-20, -14);
      walk('fire stair', [[-20, -6.3], [-20, 6.3], [-20, 7.8], [-23.5, 7.8], [-23.5, 6.3], [-23.5, -6.3], [-22, -7], [-16, -7], [-9.75, -6.3]]);
      expect(Math.abs(local.pos.y - shell.height) < 0.15 && local.insideBuildingId === null, `the fire stair should reach the roof: y ${local.pos.y.toFixed(2)}`);
      walk('hatch', [[-9.75, -7.5], [-9.75, -8.25]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15 && local.insideBuildingId === site.id, `the hatch should drop into the security hub: y ${local.pos.y.toFixed(2)}`);
      walk('upstairs', [[-7.5, -9.5], [-4.25, -9.5], [-4.25, 9.2], [-2.6, 9.2]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15, `the mezzanine and the west gallery are upstairs: y ${local.pos.y.toFixed(2)}`);
      walk('grand stair', [[9.8, 9.2], [14.2, 9.2], [14.2, 0]]);
      expect(local.pos.y < 0.15, `the grand stair should come down to the floor: y ${local.pos.y.toFixed(2)}`);
      walk('roof route', floorToVault);
      expect(atLoot(), 'the roof route should reach the vault');

      // 5. Carry-out: a heavy bag through the blast door and the count room, out to the van bay in the yard
      const bagId = h.cheatGiveItem('vault_duffel');
      expect(bagId !== null, 'the bag should go into your hands');
      walk('carry-out', [[-14.5, 3], [-15.1, -2.0], [-12.9, -5.2], [-14.5, -8.5], [-14.5, -12], [-14.5, -18], [-6, -18]]);
      const getaway = resolveCityPlacementVec3(city, 'casino_getaway');
      expect(local.slots.includes(bagId!) && Math.hypot(local.pos.x - getaway.x, local.pos.z - getaway.z) < 0.5,
        'the bag should reach the van bay still in your hands');
    },
  },
  {
    name: 'evidence lockup (#105): front, side, back and roof entries all reach the evidence cage; a heavy bag goes out to the sally port',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_evidence_lockup')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      // the building's own local metres (east +x, south +z), as authored in data/evidenceLockup.ts
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number, y = 0) => {
        local.pos = { ...L(lx, lz), y };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.3; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled at (${(local.pos.x - shell.x).toFixed(1)}, ${(local.pos.z - shell.z).toFixed(1)}, y ${local.pos.y.toFixed(2)}) heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
        for (let tick = 0; tick < 120; tick++) stepAgentOnFoot(local, createEmptyPlayerInput(), city, colliders, 1 / 60);
      };
      const loot = site.nodes.vault;
      const atLoot = () => Math.hypot(local.pos.x - loot.x, local.pos.z - loot.z) < 0.5 && local.pos.y < 0.2;
      // across the squad room and through the evidence cage's door
      const squadToCage: [number, number][] = [[-3, -7.8], [-8, -7.8], [-11.5, -6.8]];

      // 1. Front door (loud): the public lobby, the keycard gate beside the front desk, the squad room
      place(0, 17);
      walk('front', [[0, 11]]);
      expect(local.insideBuildingId === site.id, 'the front door should lead into the lobby');
      walk('front', [[4.8, 9], [4.8, 1], [-3, 1], ...squadToCage]);
      expect(atLoot(), 'the front route should reach the evidence cage');

      // 2. Side door (quiet): the alley, the records office, the squad room
      place(-22, 1.9);
      walk('side', [[-14, 1.9]]);
      expect(local.insideBuildingId === site.id, 'the side door should lead into the records office');
      walk('side', [[-5, 0], [-3, 0], ...squadToCage]);
      expect(atLoot(), 'the side route should reach the evidence cage');

      // 3. Back door: the alley, the sally port's gate, the back door straight into the squad room
      place(-26, -28);
      walk('back', [[-22, -28], [-17, -28], [0, -20], [0, -15], [0, -11]]);
      expect(local.insideBuildingId === site.id, 'the back door should lead into the squad room');
      walk('back', [[-3, -9], ...squadToCage]);
      expect(atLoot(), 'the back route should reach the evidence cage');

      // 4. Roof (quiet): the east fire stair, the hatch into the security room, the locker room, the walkway and the
      //    squad-room stair down, then the cage
      place(26, -10);
      walk('fire stair', [[19, -10], [19, -6.3], [19, 6.3], [19, 7.8], [22.5, 7.8], [22.5, 6.3], [22.5, -6.3], [21, -7], [15, -7], [14, -9.2], [-11, -9.2]]);
      expect(Math.abs(local.pos.y - shell.height) < 0.15 && local.insideBuildingId === null, `the fire stair should reach the roof: y ${local.pos.y.toFixed(2)}`);
      walk('hatch', [[-11, -8], [-11, -7]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15 && local.insideBuildingId === site.id, `the hatch should drop into the security room: y ${local.pos.y.toFixed(2)}`);
      walk('upstairs', [[-9, -4], [-9, 3], [-9, -4], [-9, -11.6], [-5, -11.6], [14.2, -11.6], [14.2, -10.7]]);
      expect(Math.abs(local.pos.y - 4.5) < 0.15, `the locker room and the walkway are upstairs: y ${local.pos.y.toFixed(2)}`);
      walk('stair', [[14.2, 1.6], [10, 3.5]]);
      expect(local.pos.y < 0.15, `the stair should come down to the squad room: y ${local.pos.y.toFixed(2)}`);
      walk('roof route', [[4.8, 1], [-3, 1], ...squadToCage]);
      expect(atLoot(), 'the roof route should reach the evidence cage');

      // 5. Carry-out: a heavy bag back across the squad room, out the back door to the van in the sally port
      const bagId = h.cheatGiveItem('vault_duffel');
      expect(bagId !== null, 'the bag should go into your hands');
      walk('carry-out', [[-8, -7.8], [-3, -7.8], [-3, -9], [0, -11], [0, -15], [0, -20], [-8, -26]]);
      const getaway = resolveCityPlacementVec3(city, 'lockup_getaway');
      expect(local.slots.includes(bagId!) && Math.hypot(local.pos.x - getaway.x, local.pos.z - getaway.z) < 0.5,
        'the bag should reach the van in the sally port still in your hands');
    },
  },
  {
    name: 'cash-out sites: the van has clear parking and the port has a clear patrol lane',
    run: (h) => {
      const city = h.sim.city;
      const lamps = findStreetLampPositions(city);
      for (const id of ['foundry', 'exchange', 'tideline']) {
        const feature = `fence_van_stop_${id}`;
        const position = resolveCityPlacementVec3(city, feature);
        const apron = city.decks.find((deck) => deck.id === `fence_van_${id}_apron`)!;
        expect(apron.vehicleApron && position.x === apron.x && position.z === apron.z, `parking should resolve to the ${id} apron`);
        const support = querySupportSurface(city, position.x, position.z, position.y);
        expect(support.surfaceId === apron.id, `${id} parking should have solid support, got ${support.surfaceId}`);
        expect(lamps.every((lamp) =>
          Math.abs(lamp.x - apron.x) > apron.width / 2 + 0.55 || Math.abs(lamp.z - apron.z) > apron.depth / 2 + 0.55
        ), 'lamps should remain clear of the van apron');
      }
      const berth = city.sites.find(({ id }) => id === 'port_buyer_berth')!;
      for (const key of ['guard_post', 'searchlight_mount']) {
        const node = berth.nodes[key];
        expect(querySupportSurface(city, node.x, node.z, node.baseY).surfaceId === berth.id, `${key} should sit on the berth`);
      }
      const { patrol_west: west, patrol_east: east } = berth.nodes;
      for (let x = west.x; x <= east.x; x++) {
        expect(querySupportSurface(city, x, west.z, west.baseY).isWater, 'the patrol lane should stay in open water');
      }
    },
  },
  {
    name: 'expanded harbor: the lighthouse causeway stays dry and shore recovery stays on that island',
    run: (h) => {
      const city = h.sim.city;
      const shore = city.roadGraph.find((node) => node.id === 'lighthouse_shore')!;
      const island = city.roadGraph.find((node) => node.id === 'lighthouse_strip_junction')!;
      const route = gpsRoute(city, { ...shore, y: 0 }, island, []);
      expect(route.length === 2 && route[1].id === island.id, 'GPS should connect the causeway to the island');
      for (let x = shore.x; x <= island.x; x++) {
        for (const dz of [-5, 0, 5]) {
          const surf = querySupportSurface(city, x, shore.z + dz, 0);
          expect(!surf.isWater, 'the causeway should have continuous support');
          expect(Math.abs(surf.y) <= 0.05, `causeway road at (${x}, ${shore.z + dz}) should stay level at y=0, got ${surf.y.toFixed(2)}`);
        }
      }
      expect(city.landingStrips?.length === 4, 'expect the public airstrip and three island strips');
      const dry = { ...island, y: 0 };
      const car = h.sim.getLocalVehicle()!;
      car.lastSafePos = dry;
      car.lastSafeYaw = Math.PI;
      const strip = city.landingStrips.find((item) => item.id === 'lighthouse_strip')!;
      car.pos = { x: strip.x, y: city.waterY, z: strip.z + strip.depth };
      expect(querySupportSurface(city, car.pos.x, car.pos.z, car.pos.y).isWater, 'fixture should be offshore');
      stepVehiclePhysics(car, createEmptyPlayerInput(), city, buildSolidColliders(city), 1 / 60);
      expect(car.pos.x === dry.x && car.pos.z === dry.z && car.yaw === Math.PI, 'a splash should recover to the last safe point on the island');
    },
  },
  {
    name: 'expanded harbor: drive the port catwalk and descend to the yard',
    run: (h) => {
      const city = h.sim.city;
      const car = h.sim.getLocalVehicle()!;
      const entrance = city.ramps.find((ramp) => ramp.id === 'port_crane_entry')!;
      const exit = city.ramps.find((ramp) => ramp.id === 'port_crane_return')!;
      const input = { ...createEmptyPlayerInput(), throttle: 0.4 };
      const colliders = buildSolidColliders(city);
      car.pos = { x: entrance.x - entrance.length / 2 - 3, y: entrance.baseY, z: entrance.z };
      car.yaw = Math.PI / 2;
      for (let i = 0; i < 900 && car.pos.x < (entrance.x + exit.x) / 2; i++) {
        stepVehiclePhysics(car, input, city, colliders, 1 / 60);
      }
      expect(Math.abs(car.pos.y - entrance.topY) < 0.1, 'car should reach the elevated catwalk');
      for (let i = 0; i < 900 && car.pos.x < exit.x + exit.length / 2 + 1; i++) {
        stepVehiclePhysics(car, input, city, colliders, 1 / 60);
      }
      expect(car.pos.x >= exit.x + exit.length / 2 + 1 && car.pos.y < 0.3, `car should return to the yard (${JSON.stringify(car.pos)})`);
    },
  },
  {
    name: 'terrain: support follows both mesh triangles and treats water separately',
    run: () => {
      const terrain = { minX: 0, minZ: 0, cellSize: 4, columns: 2, rows: 2, heights: [0, 4, 4, 0] };
      const city = { ...HARBOR_CITY, terrain, waterY: 0.5, bridges: [], decks: [], ramps: [], buildings: [] };
      const lower = querySupportSurface(city, 1, 1, 5);
      const upper = querySupportSurface(city, 3, 3, 5);
      expect(lower.y === 2 && lower.normal.x < 0 && lower.normal.z < 0, 'first triangle supports at its own slope');
      expect(upper.y === 2 && upper.normal.x > 0 && upper.normal.z > 0, 'second triangle supports at its own slope');
      expect(querySupportSurface(city, 0, 0, 5).isWater, 'submerged terrain should return water');
      expect(querySupportSurface(city, 5, 5, 5).isWater, 'outside the heightfield should return water');
      const invalid = validateCitySpatialInvariants({ ...city, terrain: { ...terrain, heights: [0] } });
      expect(invalid.issues.some((issue) => issue.code === 'INVALID_HEIGHTFIELD'), 'incomplete heightfield should fail spatial verification');
    },
  },
  {
    name: 'gps: the directory pins scores at public counters and covers airfields, cab stands and local stops',
    run: (h) => {
      const city = h.sim.city;
      const places = gpsPlaces(city);
      for (const id of ['jewelry', 'gallery', 'casino', 'depot', 'lockup']) {
        const { x, z } = resolveCityPlacementVec3(city, id + '_counter');
        const place = places.find(p => p.kind === 'heist' && p.x === x && p.z === z);
        expect(!!place && pickGpsPin(city, places, x, z, 1, 1)?.label === place.label, id + ' counter should be selectable');
      }
      for (const strip of city.landingStrips ?? []) {
        expect(places.some(p => p.kind === 'air' && p.label === strip.name), strip.name + ' missing from GPS');
      }
      expect(places.filter(p => p.kind === 'taxi').length === city.freightNodes.filter(n => n.kind === 'taxi_stand').length, 'missing taxi stops');
      for (const label of ['Sunrise Diner', 'Ring Street Kicker', 'Marsh Point Boathouses', 'High Score Arcade']) {
        expect(places.some(p => p.label === label), label + ' missing from GPS');
      }
    },
  },
  {
    name: 'gps: cursor zoom keeps the same world point after panning and zooming back out',
    run: () => {
      const center = { x: 0, z: 0 };
      const offset = { x: 240, z: -135 }; // synthetic fixture: screen pixels relative to the map center
      const first = gpsZoomCenter(center, offset, 0.5, 1);
      expect(first.x === 240 && first.z === -135, 'first zoom should stay under the cursor');
      const panned = { x: first.x + 73, z: first.z - 52 };
      const zoomedIn = gpsZoomCenter(panned, offset, 1, 2);
      const zoomedOut = gpsZoomCenter(zoomedIn, offset, 2, 1);
      expect(zoomedOut.x === panned.x && zoomedOut.z === panned.z, 'zooming back out should preserve the panned view');
    },
  },
  {
    name: 'gps: a zoomed-in click between intersections pins the visible road',
    run: (h) => {
      const city = h.sim.city;
      const causeway = city.roads.find(({ id }) => id === 'lighthouse_causeway')!;
      const places = gpsPlaces(city);
      const pin = pickGpsPin(city, places, causeway.x, causeway.z, 5, 9);
      expect(pin?.x === causeway.x && pin.z === causeway.z, 'clicking the middle of the causeway should pin that exact point');
      expect(pickGpsPin(city, places, causeway.x, causeway.z + causeway.depth, 5, 9) === null,
        'clicking nearby open water should leave the pin alone');
    },
  },
  {
    name: 'gps: the route follows the roads to the pin and detours around a barricaded bridge',
    run: (h) => {
      const city = h.sim.city;
      const places = gpsPlaces(city);
      const bank = places.find((p) => p.kind === 'heist' && p.label.includes('Bank'));
      expect(bank, `bank vault missing from the GPS places: ${places.map((p) => p.label)}`);
      expect(places.some((p) => p.kind === 'hideout'), 'your hideout should be on the map');
      const from = resolveCityPlacementVec3(city, 'hideout');
      const linked = (route: { id: string; neighbors: string[] }[]) => route.every((n, i) => i === 0 || route[i - 1].neighbors.includes(n.id));

      const route = gpsRoute(city, from, bank, []);
      expect(route.length > 1 && linked(route), `route should be a chain of connected road nodes: ${route.map((n) => n.id)}`);
      const end = route.at(-1)!;
      const bankRoad = findNearestRoadNode(city, { x: bank.x, y: 0, z: bank.z });
      expect(end.id === bankRoad.id, `route should end at the bank's road node ${bankRoad.id}, ends at ${end.id}`);
      // the last leg runs along the road beside the bank, not across a block
      const curb = gpsCurbPoint(city, bank);
      expect(city.roads.some((r) => Math.abs(curb.x - r.x) <= r.width / 2 && Math.abs(curb.z - r.z) <= r.depth / 2), `curb point ${JSON.stringify(curb)} should be on a road`);
      const crossed = route.find((n) => n.bridgeId)?.bridgeId;
      expect(crossed, 'hideout to bank should cross the canal on a bridge');

      // the bridge it took is barricaded: the route goes round by another bridge
      const detour = gpsRoute(city, from, bank, [crossed]);
      expect(detour.length > 1 && linked(detour) && !detour.some((n) => n.bridgeId === crossed), `detour should avoid ${crossed}: ${detour.map((n) => n.id)}`);
      // every bridge closed: no route at all, rather than a line through the canal
      expect(gpsRoute(city, from, bank, city.bridges.map((b) => b.id)).length === 0, 'no bridge open should mean no route');

      // clicks: near a named place pins it by name; near only a road pins the road; open water pins nothing
      expect(pickGpsPin(city, places, bank.x + 3, bank.z - 2, 14, 24)?.label === bank.label, 'a click beside the bank should pin the bank by name');
      const quiet = city.roadGraph.find((n) => places.every((p) => Math.hypot(p.x - n.x, p.z - n.z) > 40))!;
      const roadPin = pickGpsPin(city, places, quiet.x + 2, quiet.z, 14, 24);
      expect(roadPin?.label.startsWith('GPS PIN') && roadPin.x === quiet.x, `a click by a road should pin that road: ${JSON.stringify(roadPin)}`);
      expect(pickGpsPin(city, places, city.worldHalfX + 300, 0, 14, 24) === null, 'a click off the map should pin nothing');
    },
  },
  {
    name: 'doors (#273): garage doors open for their owner, take [E] from others, block while shut and never close on anything',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      const own = sim.doors.find((d) => d.def.buildingId === sim.career.activeHideoutId)!;
      const other = sim.doors.find((d) => d.def.kind === 'rollup' && d !== own)!;
      const hangar = sim.doors.find((d) => d.def.kind === 'slide')!;
      expect(own && other && hangar, 'hideouts and hangars should have doors');
      const open = (d: typeof own) => d.open; // read fresh: expect() narrows plain property reads
      /** On foot, `out` metres in front of a door (negative: inside), facing it */
      const stand = ({ def }: typeof own, out: number) => {
        me.vehicleId = null;
        me.pos = { x: def.x + def.nx * out, y: def.baseY, z: def.z + def.nz * out };
        me.vel = { x: 0, y: 0, z: 0 };
        me.yaw = Math.atan2(-def.nx * Math.sign(out), -def.nz * Math.sign(out));
      };
      const depth = ({ def }: typeof own) => (me.pos.x - def.x) * def.nx + (me.pos.z - def.z) * def.nz;
      const car = h.sim.getLocalVehicle();
      if (car) car.driverId = null;

      // 1. your own door rolls up as you arrive, lets you through and shuts behind you
      stand(own, 12);
      h.wait(8);
      expect(open(own) === 0, 'a door with nobody near should be shut');
      stand(own, 4);
      h.wait(2);
      expect(open(own) === 1, `the owner's door should open by itself, open ${open(own)}`);
      h.hold({ throttle: 1 }, 2.5);
      expect(depth(own) < -1, `the owner should walk in, ${depth(own).toFixed(1)} m`);
      stand(own, -8);
      h.wait(5);
      expect(open(own) === 0, 'it should shut behind you');

      for (const door of [other, hangar]) {
        const name = door.def.id;
        // 2. anyone else's stays shut and solid until [E]
        stand(door, 3);
        h.wait(2);
        expect(open(door) === 0, `${name} should not open by itself for someone else`);
        h.hold({ throttle: 1 }, 2);
        expect(depth(door) > 0.2, `${name} should block while shut, ${depth(door).toFixed(1)} m`);
        stand(door, 3);
        expect(h.observe().prompt?.startsWith('[E] Open the') ?? false, `${name} should offer [E]: ${h.observe().prompt}`);
        h.press('interact');
        h.wait(3.2);
        expect(open(door) === 1, `${name} should open on [E], open ${open(door)}`);
        // 3. it won't close on someone standing in the way, or on something left there
        stand(door, 0.3);
        h.wait(12);
        expect(open(door) > 0.9, `${name} should not close on a person, open ${open(door)}`);
        h.cheatGiveItem('cyber_stash');
        const crate = sim.items.at(-1)!;
        me.slots = me.slots.map((id) => (id === crate.id ? null : id)) as typeof me.slots;
        Object.assign(crate, { holderId: null, grounded: true, pos: { x: door.def.x, y: door.def.baseY + 0.3, z: door.def.z }, vel: { x: 0, y: 0, z: 0 } });
        stand(door, 14);
        h.wait(12);
        expect(open(door) > 0.9, `${name} should not close on a crate, open ${open(door)}`);
        crate.consumed = true;
        h.wait(8);
        expect(open(door) === 0, `${name} should close once the way is clear, open ${open(door)}`);
        // 4. nobody is ever shut in
        stand(door, -2.5);
        h.wait(3.5);
        expect(open(door) === 1, `${name} should open for someone leaving, open ${open(door)}`);
      }
    },
  },
  {
    name: 'shop doors (#280): stay shut until touched, swing away from whoever walks in, never slow them down, and fall shut',
    run: (h) => {
      const { sim } = h;
      const me = sim.getLocalAgent();
      const car = sim.getLocalVehicle();
      if (car) car.driverId = null;
      me.vehicleId = null;
      const doors = sim.doors.filter((d) => d.def.kind === 'swing');
      const roles = new Set(['quick_stop', 'front_shop', 'lab']);
      const open = new Set(['bldg_jewelry_exchange', 'bldg_pierlight_casino', 'bldg_evidence_lockup']);
      for (const b of sim.city.buildings.filter((x) => x.interior)) {
        expect(doors.some((d) => d.def.buildingId === b.id) === (roles.has(b.interior!.role) || open.has(b.id)), `${b.id}: only shops, public buildings, the lab, the jeweller, the casino and the precinct have swing doors`);
      }
      // the casino and the precinct last, so the other doors keep the side they have room on
      const late = (d: (typeof doors)[number]) => Number(/casino|lockup/.test(d.def.buildingId));
      [...doors].sort((a, b) => late(a) - late(b)).forEach((door, i) => {
        const { def } = door;
        const from = i % 2 ? -1 : 1; // in from the street at one door, out at the next
        const depth = () => ((me.pos.x - def.x) * def.nx + (me.pos.z - def.z) * def.nz) * from;
        const stand = (out: number) => {
          me.pos = { x: def.x + def.nx * out, y: def.baseY, z: def.z + def.nz * out };
          me.vel = { x: 0, y: 0, z: 0 };
          me.yaw = Math.atan2(-def.nx * from, -def.nz * from);
        };
        stand(3 * from);
        h.wait(0.5);
        expect(Math.abs(depth() - 3) < 0.1, `${def.id} should have room to stand 3 m away, pushed to ${depth().toFixed(1)} m`);
        expect(door.open === 0, `${def.id} should stay shut with nobody walking, open ${door.open}`);
        expect(!(h.observe().prompt ?? '').includes('Open the'), `${def.id} should need no button`);
        let widest = 0;
        let early = 0;
        let clipped = 0;
        for (let sec = 0; sec < 3 && depth() > -1.4; sec += 1 / 60) {
          h.hold({ throttle: 1 }, 1 / 60);
          if (Math.abs(door.open) > Math.abs(widest)) widest = door.open;
          if (depth() > 0.75) early = Math.max(early, Math.abs(door.open));
          // the leaf in front of the walker's shoulder must stay ahead of their hands until its edge has swung clear of them
          const angle = Math.max(0, -door.open * from) * SWING_ANGLE;
          const leaf = def.width / 2 - 0.1;
          if (leaf * (1 - Math.cos(angle)) < 0.25) clipped = Math.max(clipped, 0.4 - depth() - (leaf - 0.25) * Math.tan(angle));
        }
        expect(depth() <= -1.4, `${def.id} should let you through, got ${(-depth()).toFixed(1)} m past it`);
        expect(widest * from < -0.9, `${def.id} should swing away from the walker, swung ${widest.toFixed(2)} from side ${from}`);
        expect(early === 0, `${def.id} should stay shut until it is touched, open ${early.toFixed(2)} before that`);
        expect(clipped <= 0, `${def.id} should keep ahead of the walker, cut ${clipped.toFixed(2)} m into them`);
        // stopping just outside: it waits, open, for the camera behind the player (indoors the view is first person), then shuts once they walk on
        const passed = -2.6 * from;
        me.pos = { x: def.x + def.nx * passed, y: def.baseY, z: def.z + def.nz * passed };
        me.vel = { x: 0, y: 0, z: 0 };
        h.wait(1.5);
        if (from < 0 && !me.insideBuildingId) expect(Math.abs(door.open) > 0.9, `${def.id} should not close across the camera, open ${door.open}`);
        stand(9); // out in the street: 9 m inside can be the far doorway
        h.wait(3.2);
        expect(door.open === 0 && door.moving === 0, `${def.id} should settle shut, open ${door.open}`);
      });
    },
  },
  {
    name: 'doors: no swing door cuts through a wall or a piece of furniture, shut or open',
    run: (h) => {
      const { city } = h.sim;
      const cuts = new Set<string>();
      for (const { def: d } of h.sim.doors.filter((x) => x.def.kind === 'swing')) {
        const near = city.props.filter((p) => p.solid && p.baseY < d.baseY + 1.5 && p.baseY + p.height > d.baseY + 0.3
          && Math.hypot(p.x - d.x, p.z - d.z) < d.width + Math.max(p.width, p.depth));
        for (const hinge of [-1, 1]) for (let open = -1; open <= 1; open += 0.05) for (let r = 0.3; r < d.width / 2; r += 0.1) {
          const angle = open * SWING_ANGLE;
          const along = hinge * (d.width / 2 - r * Math.cos(angle)), out = r * Math.sin(angle);
          const x = d.x + d.nx * out - d.nz * along, z = d.z + d.nz * out + d.nx * along;
          for (const p of near) {
            const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
            if (Math.abs(dx * c - dz * s) < p.width / 2 && Math.abs(dx * s + dz * c) < p.depth / 2) cuts.add(`${d.id} through ${p.id}`);
          }
        }
      }
      expect(!cuts.size, `doors cut through things: ${[...cuts].join(', ')}`);
    },
  },
  {
    name: 'placements: spatial validation rejects blocked and disconnected entries',
    run: (h) => {
      const city = h.sim.city;
      const blocked = validateCitySpatialInvariants({
        ...city,
        props: [...city.props, {
          id: 'fence_approach_obstruction', kind: 'crate', width: 2, depth: 2, height: 2, color: 0, solid: true,
          ...city.sites.find((site) => site.id === city.placements.fence.siteId)!.nodes.front_entry,
        }],
      });
      expect(blocked.issues.some(({ code }) => code === 'SITE_ENTRY_BLOCKED'), 'should reject a crate in the entrance');
      const disconnected = validateCitySpatialInvariants({
        ...city,
        roadGraph: city.roadGraph.map((node) => ({ ...node, neighbors: [] })),
      });
      expect(disconnected.issues.some(({ code }) => code === 'SITE_ENTRY_UNREACHABLE'), 'should reject a disconnected entrance');
    },
  },
  {
    name: 'placements: spatial validation rejects missing Sites and nodes',
    run: (h) => {
      const city = h.sim.city;
      const report = validateCitySpatialInvariants({
        ...city,
        placements: {
          ...city.placements,
          fence: { ...city.placements.fence, nodeId: 'missing_node' },
          spawn_police_1: { ...city.placements.spawn_police_1, siteId: 'missing_site' },
        },
      });
      expect(!report.passed, 'invalid placements should fail spatial validation');
      const invalidFeatures = report.issues.filter((issue) => issue.code === 'INVALID_PLACEMENT').map((issue) => issue.entityId);
      expect(invalidFeatures.includes('fence') && invalidFeatures.includes('spawn_police_1'), 'report should identify both invalid placements');
    },
  },
  {
    name: 'placements: the simulation resolves features against the running map',
    run: () => {
      const base = HARBOR_CITY;
      const source = base.sites.find((site) => site.id === base.placements.fleet_outskirts.siteId)!.nodes[base.placements.fleet_outskirts.nodeId];
      const moved = { ...source, x: source.x + 3, z: source.z - 2 };
      const city = {
        ...base,
        sites: [...base.sites, { id: 'scenario_fleet_site', district: 'Scenario', tierHint: 'exterior' as const, nodes: { spot: moved } }],
        placements: { ...base.placements, fleet_outskirts: { siteId: 'scenario_fleet_site', nodeId: 'spot' } },
      };
      const sim = new GameSimulation('scenario-running-map', undefined, city);
      sim.career.cleanCash = 50000;
      sim.hideoutHireAiFleet();
      const at = (p: { x: number; z: number }) => sim.vehicles.some((v) => v.id.startsWith('fleet_') && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 0.01);
      expect(at(moved), 'fleet van should spawn at the running map\'s placement');
      expect(!at(source), 'fleet van should not fall back to the default Site');
    },
  },
  {
    name: 'city hall (#209): front and side entries reach the City Clerk counter and Harbor County Courtroom',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_city_hall')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      expect(Boolean(site && shell), 'City Hall building and Site should exist');
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number) => {
        local.pos = { ...L(lx, lz), y: 0 };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.35; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
      };
      // 1. North portico entrance -> rotunda lobby -> City Clerk counter -> central archway -> Courtroom
      place(0, -16);
      walk('front to clerk', [[0, -12], [0, -7.8], [-5.2, -5.8]]);
      expect(local.insideBuildingId === site.id, 'front portico should lead inside City Hall');
      walk('clerk to courtroom', [[0, -5.8], [0, -1.5], [0, 2.0]]);
      const court = site.nodes.courtroom;
      expect(Math.hypot(local.pos.x - court.x, local.pos.z - court.z) < 0.6, 'should reach Harbor County Courtroom');
      // 2. East side entrance -> courtroom
      const doorZ = site.nodes.side.z - shell.z;
      for (const dz of [-1.3, 0, 1.3]) {
        place(17.5, doorZ + dz);
        walk(`side door, ${dz} m from its middle`, [[13.4, doorZ + dz]]);
        expect(local.insideBuildingId === site.id, 'east side entrance should lead inside City Hall');
      }
      walk('side to courtroom', [[12, doorZ], [4, -6], [0, -5.8], [0, 2.0]]);
    },
  },
  {
    name: 'police station (#211): east and north entries reach booking desk, holding cells, and dispatch while preserving impound',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_police_hq')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      expect(Boolean(site && shell && shell.interior), 'Metro Police Precinct should have a playable interior');
      expect(Boolean(site.nodes.impound_counter && site.nodes.impound_lot), 'existing impound nodes must remain intact');
      const local = h.sim.getLocalAgent();
      const car = h.sim.getLocalVehicle()!;
      car.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const L = (lx: number, lz: number) => ({ x: shell.x + lx, z: shell.z + lz });
      const place = (lx: number, lz: number) => {
        local.pos = { ...L(lx, lz), y: 0 };
        local.vel = { x: 0, y: 0, z: 0 };
      };
      const walk = (label: string, path: [number, number][]) => {
        for (const [lx, lz] of path) {
          const to = L(lx, lz);
          let tick = 0;
          for (; tick < 1500 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.35; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(tick < 1500, `${label}: stalled heading for (${lx}, ${lz})`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
      };
      // 1. East main entrance -> booking desk -> dispatch -> holding cells
      place(18, 0);
      walk('east to booking', [[12, 0], [7.5, 1.5]]);
      expect(local.insideBuildingId === site.id, 'east entrance should lead inside Metro Police Precinct');
      walk('booking to dispatch', [[7.5, -4.5], [-7.5, -4.5]]);
      walk('dispatch to cells', [[0, -4.5], [0, 3.6], [-4.0, 3.6]]);
      // 2. North staff/booking entrance -> dispatch
      place(0, -15);
      walk('north to dispatch', [[0, -9.5], [-7.5, -4.5]]);
      expect(local.insideBuildingId === site.id, 'north entrance should lead inside Metro Police Precinct');
    },
  },
  {
    name: 'laundromat (#267): the street door reaches the machines, service desk and back office, and the purchase spot stays put',
    run: (h) => {
      const city = h.sim.city;
      const site = city.sites.find(({ id }) => id === 'bldg_front_laundromat')!;
      const shell = city.buildings.find(({ id }) => id === site.id)!;
      const front = city.frontBusinesses.find(({ id }) => id === 'front_laundromat')!;
      expect(front.x === -89.4 && front.z === -17.8, `the purchase spot should sit inside at the service desk, got ${front.x},${front.z}`);
      const local = h.sim.getLocalAgent();
      h.sim.getLocalVehicle()!.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const walk = (path: [number, number][], blocked = false) => {
        for (const [lx, lz] of path) {
          const to = { x: shell.x + lx, z: shell.z + lz };
          let tick = 0;
          for (; tick < 600 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.35; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(blocked === (tick === 600), `(${lx}, ${lz}) should be ${blocked ? 'blocked' : 'reachable'}`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
      };
      local.pos = { x: shell.x + 11, y: 0, z: shell.z };
      local.vel = { x: 0, y: 0, z: 0 };
      walk([[6.5, 0]]);
      expect(local.insideBuildingId === site.id, 'the street door should lead inside the laundromat');
      walk([[6.2, -5.2], [0, -5.2], [-0.8, -2], [-0.8, 4.9], [5.8, 4.9], [-0.8, 4.9]]);
      walk([[-5.6, 4.5], [-5.8, 2.6]]);
      // the partition is solid: no walking straight from the office to the service desk
      walk([[-1.4, 1.5]], true);
    },
  },
  {
    name: 'fence (#271): goods sell only in the back room, and the repair shop is the only way in',
    run: (h) => {
      const city = h.sim.city;
      const shell = city.buildings.find(({ id }) => id === 'bldg_fence')!;
      const local = h.sim.getLocalAgent();
      h.sim.getLocalVehicle()!.driverId = null;
      local.vehicleId = null;
      const colliders = buildSolidColliders(city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const walk = (path: [number, number][], blocked = false) => {
        for (const [lx, lz] of path) {
          const to = { x: shell.x + lx, z: shell.z + lz };
          let tick = 0;
          for (; tick < 600 && Math.hypot(to.x - local.pos.x, to.z - local.pos.z) > 0.35; tick++) {
            local.yaw = Math.atan2(to.x - local.pos.x, to.z - local.pos.z);
            stepAgentOnFoot(local, input, city, colliders, 1 / 60);
          }
          expect(blocked === (tick === 600), `(${lx}, ${lz}) should be ${blocked ? 'blocked' : 'reachable'}`);
          local.vel = { x: 0, y: 0, z: 0 };
        }
      };
      local.pos = { x: shell.x - 11.5, y: 0, z: shell.z };
      local.vel = { x: 0, y: 0, z: 0 };
      const cash = () => h.sim.career.cleanCash;
      // the repair shop: Al won't buy over the counter
      walk([[-6.5, 0], [-4.8, -1.8]]);
      expect(local.insideBuildingId === shell.id, 'the shop door should lead inside');
      h.cheatGiveItem('cyber_stash');
      const before = cash();
      expect(h.observe().prompt?.includes('Stockroom') ?? false, `the shop should send you to the stockroom: ${h.observe().prompt}`);
      h.press('interact');
      expect(cash() === before, 'nothing should sell in the shop');
      walk([[0, -1.8]], true); // the back wall is solid
      // round the parts shelf, through the hidden doorway
      walk([[-5, 0], [-5, 6.5], [0, 6.5], [-0.2, 0]]);
      if (!local.slots.some(Boolean)) h.cheatGiveItem('cyber_stash');
      h.use();
      h.screen('close');
      expect(cash() > before, `the back room should buy: ${h.observe().events}`);
      walk([[5, 1.6]]);
      walk([[11.5, 1.6]], true); // no back door onto the street
      walk([[-0.2, 1.6], [0, 6.5], [-5, 6.5], [-6.5, 0], [-11.5, 0]]);
      expect(local.insideBuildingId === null, 'the way out should be back through the shop');
    },
  },
  {
    name: 'spatial coverage (#111): validator catches bad crossings, jump landings, and overlapping hideout bays',
    run: () => {
      const base = HARBOR_CITY;
      expect(validateCitySpatialInvariants(base).passed, 'Harbor City should pass all #111 spatial coverage checks');
      // 1. Road over open water should fail ROAD_OVER_WATER
      const offshoreX = base.worldHalfX - 100;
      const offshoreZ = base.canalMinZ;
      const wetRoad = {
        ...base,
        roads: [...base.roads, { id: 'bad_wet_road', name: 'Bad Wet Road', x: offshoreX, z: offshoreZ, width: 40, depth: 10, orientation: 'ew' as const }],
      };
      expect(validateCitySpatialInvariants(wetRoad).issues.some((i) => i.code === 'ROAD_OVER_WATER'), 'expected ROAD_OVER_WATER for submerged road');
      // 2. Stunt ramp aimed into open water with no dry landing should fail RAMP_NO_SAFE_LANDING
      const badRamp = {
        ...base,
        ramps: [
          ...base.ramps,
          { id: 'bad_water_ramp', name: 'Bad Water Ramp', category: 'stunt' as const, x: offshoreX - 20, z: offshoreZ, baseY: 0, topY: 3, width: 5, length: 8, dirX: 1, dirZ: 0, approachClearance: 4, color: 0x888888, stripeColor: 0xff0000, solidBase: true },
        ],
      };
      expect(validateCitySpatialInvariants(badRamp).issues.some((i) => i.code === 'RAMP_NO_SAFE_LANDING'), 'expected RAMP_NO_SAFE_LANDING for ramp into open water');
      // 3. Overlapping starter hideout bays should fail HIDEOUT_BAY_OVERLAP
      const dupBay = {
        ...base,
        placements: { ...base.placements, starter_bay_2_entry: base.placements.starter_bay_1_entry },
      };
      expect(validateCitySpatialInvariants(dupBay).issues.some((i) => i.code === 'HIDEOUT_BAY_OVERLAP'), 'expected HIDEOUT_BAY_OVERLAP for duplicate starter bay entry');
    },
  },
  {
    name: 'save migration (#111): existing save loads on Harbor City with fronts, hideout, job, impound, hidden storage, and migrated waypoints',
    run: () => {
      const store = new Map<string, string>();
      const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
      (globalThis as { localStorage?: Storage }).localStorage = {
        get length() { return store.size; },
        clear: () => store.clear(),
        getItem: (k: string) => store.get(k) ?? null,
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        removeItem: (k: string) => { store.delete(k); },
        setItem: (k: string, v: string) => { store.set(k, v); },
      };
      try {
        const pickup = HARBOR_CITY.freightNodes.find((n) => n.id === 'freight_outskirts_yard')!;
        const dropoff = HARBOR_CITY.freightNodes.find((n) => n.id === 'freight_dock_bay')!;
        const legacySave = {
          week: 2,
          day: 3,
          cleanCash: 12000,
          bankCash: 25000,
          dirtyCash: 4000,
          hideoutDirtyCash: 98000,
          realEstateTier: 2,
          bayIndex: 2,
          ownedFrontIds: ['front_laundromat', 'front_deleted_legacy'],
          launderedTodayByFront: { front_laundromat: 3000, front_deleted_legacy: 1000 },
          hiddenItems: [{ kind: 'cyber_stash', value: 18000 }, { kind: 'nonexistent_item', value: 0 }],
          impoundedVehicleIds: ['spawn_player_sedan'],
          activeFreightJob: {
            id: 'job_legacy',
            title: 'Legacy Freight',
            pickupNodeId: pickup.id,
            dropoffNodeId: dropoff.id,
            rewardClean: 4800,
            pickedUp: false,
            palletItemId: null,
          },
          pinnedWaypoint: { label: `PICKUP: ${pickup.name}`, x: pickup.x - 120, z: pickup.z - 120 },
        };
        store.set('harbor_heat_save_v1:migrate-test', JSON.stringify(legacySave));
        const sim = new GameSimulation('scenario-migrate', undefined, HARBOR_CITY, 'migrate-test');
        expect(sim.career.ownedFrontIds.length === 1 && sim.career.ownedFrontIds[0] === 'front_laundromat', `expected valid owned fronts kept: ${sim.career.ownedFrontIds}`);
        expect(sim.career.launderedTodayByFront.front_deleted_legacy === undefined, 'stale front laundering entry should be pruned');
        sim.wakeAtBed();
        expect(sim.career.placedHideoutItems.some(p => p.kind === 'strongbox' && !p.value), 'legacy stash placed free');
        expect(sim.career.realEstateTier === 2 && sim.career.hideoutDirtyCash === 98000, 'hideout tier and stashed dirty cash should survive migration');
        expect(sim.career.hiddenItems.length === 1 && sim.career.hiddenItems[0].kind === 'cyber_stash', `hidden storage should keep valid items: ${JSON.stringify(sim.career.hiddenItems)}`);
        expect(sim.career.activeFreightJob?.pickupNodeId === pickup.id, 'valid active freight job should survive migration');
        expect(sim.career.impoundedVehicleIds.includes('spawn_player_sedan'), 'impounded vehicle id should survive migration');
        expect(sim.vehicles.find((v) => v.id === 'spawn_player_sedan')?.impounded === true, 'impounded vehicle should be placed in the precinct impound lot');
        expect(
          sim.career.pinnedWaypoint !== null &&
          Math.abs(sim.career.pinnedWaypoint.x - pickup.x) < 0.01 &&
          Math.abs(sim.career.pinnedWaypoint.z - pickup.z) < 0.01,
          `stale pickup waypoint should migrate to current map coordinates, got ${JSON.stringify(sim.career.pinnedWaypoint)}`
        );
      } finally {
        if (prevStorage === undefined) delete (globalThis as { localStorage?: Storage }).localStorage;
        else (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
      }
    },
  },
  {
    name: 'boot: fresh career, spatial OK, starter kit',
    run: (h) => {
      expect(h.sim.spatialReport.passed, 'spatial validation failed at boot');
      const o = h.observe();
      expect(o.player.mode === 'driving' && o.vehicle?.id === 'spawn_player_sedan', 'should start in the crew sedan');
      expect(o.wallet.dirty === 5000 && o.wallet.clean === 4500, `unexpected starting wallet ${JSON.stringify(o.wallet)}`);
      expect(o.player.hands[0].includes('Sidearm') && o.player.hands.slice(1).every((s) => s === 'empty'), `starter hands ${o.player.hands}`);
      expect(o.player.zone === 'outskirts' && o.heat === 0, 'should start safe in the Outskirts');
      const owned = h.sim.vehicles.filter((v) => v.isPersonalOwned && v.archetype !== 'truck').map((v) => v.archetype);
      expect(owned.length === 1 && owned[0] === 'sedan', `should start with only the sedan, got ${owned}`);
      const id = h.cheatGiveVehicle('van');
      expect(h.sim.vehicles.some((v) => v.id === id && v.archetype === 'van'), 'cheatGiveVehicle did not add a van');
      expect(!h.sim.career.fleetContracts.length, 'fleet starts empty');
      expect(/^\d\d:\d\d$/.test(h.observe().wallet.clock), 'observe should expose the in-game clock');
    },
  },
  {
    name: 'community service: drive to City Hall, walk in, grab a bag, fill it off the street and cash in for clean cash',
    run: (h) => {
      // No garbage bags spawn loose around the world — only City Hall issues them.
      expect(
        h.sim.items.every((i) => i.kind !== 'garbage_bag'),
        'garbage bags should only be issued at City Hall, not spawned loose around the world'
      );
      arrived(h, 'city_hall');
      expect(h.sim.getLocalAgent().insideBuildingId === 'bldg_city_hall' && !h.observe().player.mode.includes('driving'), 'on foot at the counter inside');
      h.press('interact'); // free garbage bag at City Hall
      let o = h.observe();
      const bagSlot = o.player.hands.findIndex((s) => s.includes('Community Service Bag'));
      expect(bagSlot >= 0, `no garbage bag in hands: ${o.player.hands}`);
      h.press(`slot_${bagSlot + 1}` as 'slot_1'); // free bag lands in an empty slot — make it the active hand
      const litter = streetLayout(h.sim.city).props.find((p) => p.asset === 'litter' && p.z > 100)
        ?? streetLayout(h.sim.city).props.find((p) => p.asset === 'litter');
      expect(litter, 'no visible street litter prop found');
      h.cheatTeleport(litter.x, litter.z);
      h.press('interact');
      o = h.observe();
      expect(o.events.some((e) => e.includes('Collected city litter')), `scoop failed: ${o.events}`);
      expect(h.sim.getSnapshot().collectedLitterIds.includes(litter.id), 'collected litter prop id should be recorded for hiding');
      const bag = h.sim.items.find((i) => i.kind === 'garbage_bag' && !i.consumed)!;
      for (const p of allCollectableLitter(h.sim.city)) {
        if (bag.trashCount === LITTER_BAG) break;
        h.cheatTeleport(p.x, p.z);
        if (h.observe().prompt?.includes('Scoop litter into bag')) h.press('interact');
      }
      expect(bag.trashCount === LITTER_BAG, `filled to ${bag.trashCount}/${LITTER_BAG}`);
      const front = resolveCityPlacementVec3(h.sim.city, 'city_hall_front');
      h.cheatTeleport(front.x, front.z);
      arrived(h, 'city_hall');
      const before = h.sim.career.cleanCash;
      h.press('interact');
      expect(h.sim.career.cleanCash === before + 600, `expected +$600 clean, got ${h.sim.career.cleanCash - before}`);
    },
  },
  {
    name: 'bulk crate: switching slots drops a held crate on the ground instead of floating',
    run: (h) => {
      h.press('interact'); // exit vehicle with unified [E]
      h.cheatGiveItem('freight_pallet');
      const o1 = h.observe();
      const crateSlot = o1.player.hands.findIndex((s) => s.includes('Freight') || s.includes('Crate') || s.includes('Pallet'));
      expect(crateSlot >= 0, `expected freight pallet in hands: ${o1.player.hands}`);
      h.press(`slot_${crateSlot + 1}` as 'slot_1');
      // Switch back to slot 1 (9mm sidearm) — should physically drop the bulk crate
      const otherSlot = crateSlot === 0 ? 2 : 1;
      h.press(`slot_${otherSlot}` as 'slot_1');
      const crate = h.sim.items.find((i) => i.kind === 'freight_pallet');
      expect(crate && crate.holderId === null, 'switching away from a bulk crate should drop it on the ground');
    },
  },
  {
    name: 'night-cab (#26): buy a medallion, drive to a hail, follow the GPS and earn clean cash',
    run: (h) => {
      const s = h.sim;
      const c = s.career;
      const start = c.cleanCash;
      s.taxiAction('start');
      expect(!c.activeFreightJob, 'unlicensed driver took a fare');
      s.taxiAction('buy');
      const paid = c.cleanCash;
      s.taxiAction('buy');
      expect(c.taxiMedallion && paid === start - 900 && c.cleanCash === paid, 'medallion charged incorrectly');
      s.taxiAction('start');
      const ride = s.taxi!;
      expect(c.pinnedWaypoint?.x === ride.pickup.x, 'no daytime pickup');
      arrived(h, 'job', { radius: 5 });
      h.hold({ handbrake: true }, 2);
      const drop = s.getSnapshot().career.pinnedWaypoint;
      expect(s.getSnapshot().career.activeFreightJob?.pickedUp && drop?.x === ride.destination.x &&
        drop.z === ride.destination.z, 'passenger should give their destination');
      // Rejoin the central causeway before asking the autopilot to turn towards the ferry.
      const road = s.city.roadGraph.find(n => n.id === 'n_oc')!;
      s.setPinnedWaypoint({ label: 'Bridge approach', x: road.x, z: road.z });
      arrived(h, 'waypoint', { radius: 3 });
      s.setPinnedWaypoint(drop);
      arrived(h, 'job', { radius: 5 });
      h.hold({ handbrake: true }, 2);
      expect(!s.taxi && c.cleanCash > paid && c.taxiFares === 1, 'fare must pay once');
    },
  },
  {
    name: 'night-cab (#26): truck refusal, decline, cancellation and timeouts',
    run: (h) => {
      const s = h.sim;
      const v = s.getLocalVehicle()!;
      s.taxiAction('buy');
      v.archetype = 'truck';
      s.taxiAction('start');
      expect(!s.career.activeFreightJob, 'truck took a fare');
      v.archetype = 'coupe';
      s.career.dayTimeSec = s.career.dayLengthSec * 0.65;
      s.townClock.timeSec = s.townClock.dayLengthSec * 0.65;
      s.taxiAction('wanted');
      const first = s.taxi!;
      expect(first.rider === 'Wanted', 'expected a night shift');
      s.taxiAction('skip');
      const next = s.taxi!;
      expect(next.pickup !== first.pickup && next.rider !== 'Wanted', 'declined fare persisted');
      next.patience = 0.01;
      h.wait(0.1);
      expect(!s.getSnapshot().taxi, 'expired rider stayed');
      s.taxiAction('start');
      const stand = s.taxi!.pickup;
      Object.assign(v.pos, { x: stand.x, y: stand.baseY, z: stand.z });
      h.wait(0.1);
      expect(s.getSnapshot().career.activeFreightJob?.pickedUp, 'coupe should board a rider');
      const cash = s.career.cleanCash;
      h.press('enter_exit');
      h.wait(6);
      expect(!s.taxi && !s.career.activeFreightJob && s.career.cleanCash === cash, 'passenger stayed after exit');
    },
  },
  {
    name: 'night-cab (#26): pre-existing damage is free, new damage costs tips and good work lowers Exposure',
    run: (h) => {
      const s = h.sim;
      const v = s.getLocalVehicle()!;
      s.taxiAction('buy');
      const drive = (health: number, damage: number) => {
        s.career.taxiFares = 0;
        s.career.exposure = 3;
        v.health = health;
        s.taxiAction('start');
        const ride = s.taxi!;
        const job = s.career.activeFreightJob!;
        const cash = s.career.cleanCash;
        Object.assign(v.pos, { x: ride.pickup.x, y: ride.pickup.baseY, z: ride.pickup.z });
        h.wait(0.1);
        expect(job.pickedUp, 'no passenger');
        v.health -= damage;
        Object.assign(v.pos, { x: ride.destination.x, y: ride.destination.baseY, z: ride.destination.z });
        h.wait(0.1);
        expect(s.career.exposure < 3 && !s.taxi, 'clean fare should lower Exposure');
        return s.career.cleanCash - cash - job.payoutClean;
      };
      const mint = drive(v.maxHealth, 0);
      const used = drive(65, 0);
      expect(mint > 0 && used > 0 && drive(65, 30) < 0, 'only damage during the ride should cost the tip');
    },
  },
  {
    name: 'fleet (#22): complete the original load, switch routes at the yard and save parked orders',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'fleet-save' });
      const s = h.sim, c = s.career;
      s.fleetRoll = () => 1;
      const cash = c.cleanCash, bank = c.bankCash;
      enterHideout(h);
      h.fleet({ do: 'hire', count: 0 });
      const run = s.fleetRuns[0];
      expect(c.cleanCash === cash - 3500 && !!run, 'first hire must fit the starting wallet');
      const remaining = run.seconds;
      h.wait(75);
      expect(c.clockPausedInOutskirts && c.bankCash === bank && !run.contract.deliveries &&
        run.seconds === remaining, 'Outskirts must pause fleet jobs and income');
      h.cheatTeleport(99, 48, 0);
      h.wait(4);
      h.fleet({ do: 'route', slot: 1, to: 'pier' });
      expect(run.route === 'east' && c.bankCash === bank, 'no payout or repricing en route');
      for (let t = 0; t < 60 && !run.contract.deliveries; t++) h.wait(1);
      expect(c.bankCash === bank + 700, 'East Freight net after upkeep');
      for (let t = 0; t < 60 && run.contract.deliveries < 2; t++) h.wait(1);
      expect(c.bankCash === bank + 2000, 'pier net after upkeep');
      h.fleet({ do: 'route', slot: 1, to: 'park' });
      h.wait(45);
      expect(run.status === 'Parked' && run.contract.deliveries === 2, 'park at yard without passive pay');
      const saved = new AgentHarness({ roomId: 'fleet-save' });
      const contract = saved.sim.fleetRuns[0].contract;
      expect(contract.assignment === 'park' && contract.earnings === 2000, 'restore orders and net income');
      saved.dispose();
      h.dispose();
    }),
  },
  {
    name: 'fishing (#394): rod order, true waterfront spots and a saved catch',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'angler' });
      const { career, fishing, city } = h.sim;
      const cash = career.cleanCash;
      if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const home = enterHideout(h);
      career.dirtyCash = 8000;
      h.cheatStation('laptop');
      h.screen('order', 'rod');
      expect(career.order && !career.order.illicit && career.dirtyCash === 8000, 'legal rod order');
      const drop = resolveCityPlacementVec3(city, 'drop_chrome');
      h.cheatTeleport(drop.x, drop.z, drop.y);
      h.wait(16);
      h.press('interact');
      h.cheatTeleport(home.x, home.z, home.baseY);
      h.press('interact');
      expect(career.utilityBelt.rod && career.cleanCash === cash - 600, 'rod uses Clean Cash');
      expect(gpsPlaces(city).filter(p => p.kind === 'fishing').length === 3, 'map fishing pins');
      const held = h.sim.getLocalAgent().slots[0];
      h.press('slot_2');
      expect(h.sim.getLocalAgent().slots[0] === held, 'preserve starter item');
      for (const point of fishing.spots) {
        h.cheatTeleport(point.x, point.z, point.y, point.direction > 0 ? 0 : Math.PI);
        for (const cast of ['interact', 'hold_interact'] as const) {
          h.press(cast);
          expect(fishing.line?.phase === 'wait', `dry ${cast} cast at ${point.id}`);
          fishing.line = null;
        }
      }
      career.catches = [{ fish: 'bass', lb: 9 }];
      career.fishRecords = { bass: 9 };
      saveCareerToStorage(career);
      const saved = new AgentHarness({ roomId: 'angler' });
      expect(saved.sim.career.catches[0]?.lb === 9 && saved.sim.career.fishRecords.bass === 9, 'restore the catch and records');
      saved.dispose();
      h.dispose();
    }),
  },
  {
    name: 'fleet (#22): theft returns empty, repairs deduct once and police delay hot vans',
    run: (h) => {
      const s = h.sim, c = s.career;
      s.hideoutHireAiFleet();
      const run = s.fleetRuns[0], bank = c.bankCash;
      h.cheatTeleport(99, 48, 0);
      s.fleetRoll = () => 0;
      h.wait(7);
      expect(String(run.status) === 'Return to yard' && c.bankCash === bank, 'stolen load paid out');
      s.fleetRoll = () => .05;
      for (let t = 0; t < 30 && run.stop !== 'Repair'; t++) h.wait(1);
      expect(run.contract.expenses === 250, 'breakdown fee');
      s.fleetRoll = () => .12;
      for (let t = 0; t < 45 && !run.contract.deliveries; t++) h.wait(1);
      expect(c.bankCash === bank + 450 && !run.contract.expenses, 'deduct one repair from net');
      for (let t = 0; t < 40 && run.status !== 'Inspection'; t++) {
        if (c.custody?.cell) leaveCell(h); // you may be caught while you wait
        c.heat = 3;
        h.wait(1);
      }
      expect(run.status === 'Inspection' && run.seconds > 6, 'heat should delay dispatch');
    },
  },
  {
    name: 'night-cab (#26): medallion survives reload without a phantom passenger',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'taxi-save' });
      h.sim.taxiAction('buy');
      h.sim.taxiAction('start');
      const c = new AgentHarness({ roomId: 'taxi-save' }).sim.career;
      expect(c.taxiMedallion && !c.activeFreightJob && !c.pinnedWaypoint, 'restored stale fare or lost licence');
    }),
  },
  {
    name: 'freight: van + trunk loading, drive the pallet to the docks, get paid',
    run: (h) => checkFreightDelivery(h, 'van'),
  },
  {
    name: 'north exchange: box truck hauls a pallet from the freight depot to the docks',
    run: (h) => checkFreightDelivery(h, 'truck'),
  },
  {
    name: 'freight (#72): park short of the dock and walk over: hint when too far, unload when the van is in reach',
    run: (h) => {
      h.press('enter_exit');
      const vanId = h.cheatGiveVehicle('van');
      arrived(h, vanId, { radius: 3 });
      h.press('enter_exit');
      h.menu('accept_freight');
      arrived(h, 'job', { fast: true }); // drive to pickup
      h.press('enter_exit');
      const pallet = nearestItem(h.observe(), 'freight_pallet');
      expect(pallet, 'pallet not spawned at pickup');
      reachPallet(h, pallet.id);
      h.press('interact');
      arrived(h, `rear:${vanId}`, { radius: 1.2 });
      if (!h.sim.vehicles.find((v) => v.id === vanId)!.trunkOpen) h.press('interact'); // opens the trunk if not auto-opened
      h.press('interact'); // loads the held pallet
      arrived(h, vanId, { radius: 2.5 });
      h.press('enter_exit');
      h.wait(0.2);
      expect(h.observe().job?.pickedUp, `pallet not registered as picked up: ${h.observe().events}`);
      const job = h.sim.career.activeFreightJob!;
      const dropoff = h.sim.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
      const van = () => h.sim.vehicles.find((v) => v.id === vanId)!;
      const before = h.sim.career.cleanCash;

      // 1. parked well away: walking into the ring explains what to do, and pays nothing
      arrived(h, 'job', { fast: true, timeoutSec: 240, radius: dropoff.radius + 25 });
      h.wait(2); // come to a stop
      h.press('enter_exit');
      arrived(h, 'job', { radius: 1 });
      const prompt = h.observe().prompt ?? '';
      expect(prompt.includes('still in your van'), `expected the left-in-van hint at the drop-off: ${prompt}`);
      expect(h.sim.career.cleanCash === before && van().trunkSlots.length === 1, 'nothing should unload with the van that far away');

      // 2. parked just short of the ring: walking in unloads the van and pays out
      arrived(h, vanId, { radius: 2.5 });
      h.press('enter_exit');
      arrived(h, 'job', { fast: true, timeoutSec: 120, radius: dropoff.radius + 5 });
      h.wait(2);
      expect(Math.hypot(van().pos.x - dropoff.x, van().pos.z - dropoff.z) > dropoff.radius + 2.5, 'the van should be parked outside the ring');
      h.press('enter_exit');
      // 3. someone else's van never unloads into your payout
      const me = h.sim.getLocalAgent().id;
      van().ownerId = 'crew_someone_else';
      arrived(h, 'job', { radius: 1 });
      h.wait(3);
      expect(h.sim.career.cleanCash === before && van().trunkSlots.length === 1, "someone else's parked van must not unload into your payout");
      van().ownerId = me; // your own van again: now it unloads
      h.wait(3);
      expect(van().trunkOpen && van().trunkSlots.length === 0, 'the parked van should open its doors and unload');
      expect(h.sim.career.cleanCash > before, 'no freight payout from the parked van');
      expect(h.sim.career.activeFreightJob === null, 'job should be complete');
    },
  },
  {
    name: 'render: static batching preserves linear diffuse colours across one draw',
    run: () => {
      const root = new THREE.Group();
      const paints = [0x3175a2, 0xe73a58].map(color => new THREE.MeshStandardMaterial({ color }));
      for (const [i, paint] of paints.entries()) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(), paint);
        box.position.x = 2 + i * 2;
        root.add(box);
      }
      batchStaticMeshes(root, []);
      const batch = root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      expect(root.children.length === 1 && batch.material.vertexColors && batch.material.color.getHex() === 0xffffff,
        'different paints should share one white vertex-colour material');
      const colors = batch.geometry.getAttribute('color');
      expect(colors.count === 72, 'every box vertex needs a colour');
      for (let i = 0; i < colors.count; i++) {
        const source = paints[Math.floor(i / 36)];
        const actual = new THREE.Color(colors.getX(i), colors.getY(i), colors.getZ(i));
        expect(!source.vertexColors && actual.getHex() === source.color.getHex(), 'retain source paint without modifying its material');
      }
    },
  },
  {
    name: 'render: static batching never merges materials that only differ after dark',
    run: () => {
      // three materials identical by day: two glow to different strengths at night, one never glows
      const look = () => new THREE.MeshStandardMaterial({ color: 0x8899aa, emissive: 0xffffff, flatShading: true });
      const windows = glowsAtNight(look(), 'emissiveIntensity', 0, 1.25);
      const brighter = glowsAtNight(look(), 'emissiveIntensity', 0, 2);
      const unlit = look();
      unlit.emissiveIntensity = 0;
      const root = new THREE.Group();
      for (const [i, mat] of [windows, windows, brighter, brighter, unlit, unlit].entries()) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
        mesh.position.set(i * 2, 0, 0); // synthetic fixture: all in one batching cell
        root.add(mesh);
      }
      const stats = batchStaticMeshes(root, []);
      const batches = root.children.filter((o) => o.name === 'static-batch') as THREE.Mesh[];
      expect(stats.batches === 3 && batches.length === 3, `expected 3 batches (one per night look), got ${stats.batches}`);
      const used = new Set(batches.map((b) => b.material));
      expect(used.has(windows) && used.has(brighter) && used.has(unlit), 'each batch should keep its own glow material');
    },
  },
  {
    name: 'hideout services: refill, repair and ram bumper only charge for real work on your own vehicle',
    run: (h) => {
      const cash = () => h.sim.career.cleanCash + h.sim.career.dirtyCash;
      const lastEvent = () => h.observe().events.at(-1) ?? '';
      const sedan = h.sim.getLocalVehicle()!;
      const pistol = h.sim.items.find((i) => i.kind === 'sidearm' && i.holderId === h.sim.getLocalAgent().id)!;

      // Pistol refill: a full magazine costs nothing; a partly empty one costs $350
      let before = cash();
      deliverFixture(h.sim, 'sidearm');
      expect(cash() === before && lastEvent().includes('already full'), `full magazine refill: charged $${before - cash()}, "${lastEvent()}"`);
      pistol.ammo = 5;
      deliverFixture(h.sim, 'sidearm');
      expect(cash() === before - 350 && pistol.ammo === 12, `refill should cost $350 and fill to 12, charged $${before - cash()}, ammo ${pistol.ammo}`);

      // Repair & Respray: free refusal at full health; otherwise the price follows the damage (min $50, $800 for a wreck)
      before = cash();
      const bay = h.sim.city.frontBusinesses.find((f) => f.kind === 'auto_respray')!;
      h.cheatTeleport(bay.x, bay.z, bay.baseY);
      expect(!h.sim.screens.stations(h.sim.getLocalAgent()).length, 'nothing to do in the bay for a car in perfect shape');
      sedan.health = sedan.maxHealth * 0.99; // one curb scrape
      h.use();
      expect(cash() === before - 50 && sedan.health === sedan.maxHealth, `a scrape should cost the $50 minimum, charged $${before - cash()}`);
      before = cash();
      sedan.health = sedan.maxHealth * 0.4;
      h.use();
      expect(cash() === before - 480 && sedan.health === sedan.maxHealth, `60% damage should cost $480, charged $${before - cash()}`);
      before = cash();
      sedan.health = 0;
      sedan.disabled = true;
      h.use();
      expect(cash() === before - 800 && !sedan.disabled, `a wreck should cost the full $800, charged $${before - cash()}`);

      // Ram bumper: your fleet's box truck is parked across the Outskirts at the freight yard, so sitting in the sedan fits nothing
      const freightTruck = h.sim.vehicles.find((v) => v.archetype === 'truck')!;
      before = cash();
      sedan.health--;
      h.wait(0.1);
      if (!h.sim.screens.open) h.press('interact');
      h.screen('bumper');
      expect(cash() === before && !freightTruck.hasRamBumper, `ram bumper went to someone else's truck (charged $${before - cash()})`);
      h.press('enter_exit');
      const vanId = h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.id === vanId)!;
      h.cheatStation(bay.id);
      h.screen('bumper');
      expect(van.hasRamBumper && cash() === before - 2500 && lastEvent().includes(van.label), `bumper should go on your parked ${van.label}: "${lastEvent()}"`);

      // On foot, far from every vehicle you own: nothing to repair, nothing charged
      sedan.health = 40;
      const me = h.sim.getLocalAgent();
      for (const v of [sedan, van]) v.pos.x += 60;
      before = cash();
      h.screen('repair');
      expect(cash() === before && sedan.health === 40, `repaired a car ${Math.round(Math.hypot(sedan.pos.x - me.pos.x, sedan.pos.z - me.pos.z))} m away`);
    },
  },
  {
    name: 'freight: a pallet in hand cannot ride in the sedan cabin',
    run: (h) => {
      // about the pallet, not the drive there: a patrol car met on the way can box the autopilot in
      for (const a of h.sim.agents.filter((a) => a.isPolice)) h.sim.vehicles.find((v) => v.id === a.vehicleId)!.disabled = true;
      h.menu('accept_freight');
      expect(h.observe().job?.kind === 'pallet', `expected pallet job, got ${JSON.stringify(h.observe().job)}`);
      arrived(h, 'job', { fast: true }); // drive the starter sedan to the pickup
      const sedanId = h.observe().vehicle!.id;
      h.press('enter_exit');
      const pallet = nearestItem(h.observe(), 'freight_pallet');
      expect(pallet, 'pallet not spawned at pickup');
      reachPallet(h, pallet.id);
      h.press('interact');
      let o = h.observe();
      expect(o.player.hands.some((s) => s.includes('Freight Pallet')), 'pallet not in hands');
      expect(o.events.some((e) => e.includes('PALLET IN HAND')) && !o.events.some((e) => e.includes('PALLET LOADED')), `pickup should not claim the pallet is loaded: ${o.events}`);
      // Step back to the driver's door: the spot you land on when you get out (agentPhysics, 2.2 m to the side).
      // This scenario is about the cabin refusing the pallet, not the walk. Walking there depends on where the
      // knocked-over street debris came to rest, which can box the autopilot in on some machines (#116 review).
      const sedan = h.sim.vehicles.find((v) => v.id === sedanId)!;
      h.cheatTeleport(sedan.pos.x - Math.cos(sedan.yaw) * 2.2, sedan.pos.z + Math.sin(sedan.yaw) * 2.2, sedan.pos.y);
      expect(Math.hypot(h.observe().player.pos.x - sedan.pos.x, h.observe().player.pos.z - sedan.pos.z) < 2.5, 'player should stand at the sedan door');
      h.press('enter_exit');
      o = h.observe();
      expect(o.player.mode === 'on_foot', 'should stay on foot while holding the pallet');
      expect(o.events.some((e) => e.includes('Load it in the trunk first')), `refusal message missing: ${o.events}`);
      expect(o.player.hands.some((s) => s.includes('Freight Pallet')), 'pallet should stay in hand');
      // Walking it all the way still delivers, but for less than a trunk run would pay
      const contract = h.sim.career.activeFreightJob!.payoutClean;
      const before = h.sim.career.cleanCash;
      arrived(h, 'job', { timeoutSec: 240 });
      h.wait(0.2);
      const paid = h.sim.career.cleanCash - before;
      expect(paid > 0 && paid < contract * 0.8, `hand delivery should pay under 80% of $${contract}, paid $${paid}`);
    },
  },
  {
    name: 'ram: a hard crash never knocks the pistol out of the player\'s hands',
    // issue #50: a gang car rams the crew sedan. Staged head-on, so it doesn't depend on traffic finding you.
    run: (h) => {
      expect(h.observe().player.hands.some((s) => s.includes('Sidearm')), 'should start holding the pistol');
      const sedan = h.sim.getLocalVehicle()!;
      const ram = h.sim.vehicles.find((v) => v.driverId && v.driverId !== h.sim.getLocalAgent().id)!;
      expect(ram, 'need a bot car to ram the sedan');
      const fwd = { x: Math.sin(sedan.yaw), z: Math.cos(sedan.yaw) };
      // Both vehicles approach, the gang car faster: it does the ramming, so the sedan takes the hard hit.
      sedan.vel = { x: fwd.x * 20, y: 0, z: fwd.z * 20 };
      ram.pos = { x: sedan.pos.x + fwd.x * 7, y: sedan.pos.y, z: sedan.pos.z + fwd.z * 7 };
      ram.yaw = sedan.yaw + Math.PI;
      ram.vel = { x: -fwd.x * 30, y: 0, z: -fwd.z * 30 };
      for (let i = 0; i < 40 && sedan.health >= 80; i++) h.wait(1 / 60);
      const o = h.observe();
      expect((o.vehicle?.health ?? 100) < 80, `repro needs a hard crash on the way (sedan health ${o.vehicle?.health})`);
      expect(o.player.hands.some((s) => s.includes('Sidearm')), `pistol should stay in hand: ${o.player.hands} ${o.events}`);
      expect(!o.events.some((e) => e.includes('RAM IMPACT') && e.includes('Runner')), `player should not drop anything: ${o.events}`);
    },
  },
  {
    name: 'chop shop: steal a burner, deliver it, cooldown blocks repeat',
    run: (h) => {
      // a patrol car that meets a walker carries them off on its bumper; keep police out of this long walk
      for (const a of h.sim.agents) if (a.isPolice) h.sim.vehicles.find((v) => v.id === a.vehicleId)!.disabled = true;
      h.press('enter_exit');
      arrived(h, 'spawn_burner_2', { radius: 3 });
      h.press('enter_exit');
      expect(h.observe().vehicle?.stolen, 'should be driving the stolen burner');
      arrived(h, 'chop_shop', { fast: true, timeoutSec: 200, radius: 2 }); // through the garage door, onto the lift (#668)
      const before = h.sim.career.cleanCash, pay = chopPay(h.sim.getLocalVehicle()!);
      h.press('interact');
      expect(pay > 0 && h.sim.career.cleanCash === before + pay, `chop payout ${h.sim.career.cleanCash - before}, expected ${pay}`);
      // Second delivery right away must be refused
      const burner = h.sim.vehicles.find((v) => v.id === 'spawn_burner_2')!;
      const chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      burner.pos = { x: chop.x, y: 0, z: chop.z };
      h.press('enter_exit');
      h.press('interact');
      expect(h.sim.career.cleanCash === before + pay, 'chop cooldown did not block a repeat delivery');
    },
  },
  {
    name: 'mask (#361): carried pistol stays concealed until masked',
    run: (h) => {
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      const gun = h.sim.items.find((i) => i.id === me.slots[me.activeSlot]);
      expect(gun && gun.ammo, 'missing loaded starter pistol');
      const ammo = gun.ammo;
      h.hold({ aim: true }, 0.2);
      expect(!me.aiming, 'aimed while unmasked');
      h.press('fire');
      expect(!h.sim.shotEvents.length && gun.ammo === ammo, 'fired while unmasked');
      h.press('toggle_mask');
      h.wait(0.2);
      expect(gun.ammo === ammo, 'civilian shot was buffered');
      h.press('fire');
      expect(gun.ammo === ammo - 1, 'could not fire after masking up');
    },
  },
  {
    name: 'mask (#361): civilian scouting, full alarm Heat, removal only at home',
    run: (h) => {
      const c = h.sim.career;
      const me = h.sim.getLocalAgent();
      h.cheatGiveTool('keycard');
      arrived(h, 'heist_synchem_lab', { fast: true, timeoutSec: 200 });
      h.press('interact');
      expect(!h.observe().heist && !me.masked, 'civilian started the lab heist');
      h.press('toggle_mask');
      h.press('toggle_mask');
      expect(me.masked, 'removed mask outside home');
      c.heat = 1;
      const exposure = c.exposure;
      h.press('interact');
      expect(h.observe().heist, 'masked lab heist did not start');
      h.wait(7.5);
      expect(c.heat === 3 && c.exposure === exposure, 'expected full alarm Heat without Exposure');
      enterHideout(h);
      h.wait(0.1);
      h.press('toggle_mask');
      expect(!me.masked, 'could not remove mask at home');
    },
  },
  {
    name: 'police stops (#362): zone discretion, clean release, confiscation and flight',
    run: () => {
      for (const outcome of ['clear', 'seize', 'run', 'tool', 'loot']) {
        const h = new AgentHarness({ seed: 7 });
        const sim = h.sim;
        h.press('enter_exit');
        h.cheatTeleport(99, 48, 0, 0);
        const me = sim.getLocalAgent();
        const cop = sim.agents.find(a => a.isPolice)!;
        cop.vehicleId = null;
        cop.isBot = false;
        cop.pos = { ...me.pos, z: me.pos.z - 5 };
        cop.yaw = 0;
        sim.career.dirtyCash = 0;
        if (outcome === 'clear' || outcome === 'tool') me.slots.fill(null);
        if (outcome === 'tool') h.cheatGiveTool('jammer');
        sim.stopRoll = () => outcome === 'loot' ? 1 : 0;
        h.wait(0.3);
        expect(!sim.policeStop, 'ordinary pedestrian stopped outside a zone');
        sim.perception.zones.push({ pos: { ...me.pos }, radius: 40, level: 1, quiet: 0 });
        h.wait(0.5);
        if (outcome === 'loot') {
          expect(!sim.policeStop, 'zone check should sometimes wave a civilian through');
          sim.perception.zones.length = 0;
          const duffel = createItem('vault_duffel', me.pos);
          duffel.holderId = me.id;
          me.slots[me.activeSlot] = duffel.id;
          sim.items.push(duffel);
          h.wait(0.5);
        }
        const current = () => sim.policeStop;
        expect(current()?.anchor, 'officer did not begin a visible zone search');
        if (outcome === 'run') {
          h.hold({ throttle: 1 }, 1);
          expect(!current() && sim.career.heat > 0 && !sim.career.exposure, 'flight should only raise Heat');
          continue;
        }
        h.wait(4);
        expect(current(), 'search completed too early');
        h.wait(1);
        expect(!current() && !sim.career.heat, 'search did not finish');
        if (outcome === 'clear') expect(!sim.career.exposure && h.observe().events.some(e => e.includes('Free to go')), 'clean search');
        else if (outcome === 'tool') expect(!me.utilityBelt.jammer && sim.career.exposure > 0, 'illegal tool went undetected');
        else expect(sim.career.exposure > 0 && me.slots.every(id => !id), 'weapon should be seized');
      }
    },
  },
  {
    name: 'police stops (#362): visible stolen sedan, a police impact and trunk seizure',
    run: (h) => {
      const sim = h.sim;
      const me = sim.getLocalAgent();
      const car = sim.getLocalVehicle()!;
      car.pos = { x: 99, y: 0, z: 48 }; // synthetic fixture: reproduce the patrol impact
      car.yaw = 0;
      car.isStolen = true;
      me.pos = { ...car.pos };
      const cop = sim.agents.find(a => a.isPolice)!;
      cop.vehicleId = null;
      cop.isBot = false;
      cop.pos = { ...me.pos, z: me.pos.z - 5 };
      cop.yaw = 0;
      me.slots.fill(null);
      const loot = createItem('vault_duffel', car.pos);
      loot.inVehicleTrunkId = car.id;
      car.trunkSlots.push(loot.id);
      sim.items.push(loot);
      h.wait(1);
      expect(sim.policeStop?.carId === car.id, 'stolen vehicle did not trigger a stop');
      sim.policeStop.rate = 0;
      const progress = sim.policeStop.progress;
      h.wait(0.25);
      expect(sim.policeStop.progress === progress, 'paused search advanced');
      sim.policeStop.rate = 1;
      h.wait(4.1);
      expect(!sim.policeStop && loot.consumed && sim.career.exposure >= 3, 'police impact interrupted the trunk search or the duffel escaped seizure');
    },
  },
  {
    name: 'exposure (#362): crimes alone never raise Exposure and the quiet day drop still applies',
    run: (h) => {
      const exp = () => h.sim.career.exposure;
      h.sim.hideoutRaidRoll = () => 1;
      h.sim.addCrimeHeat(3, 'Test alarm!');
      expect(exp() === 0, 'crime raised Exposure without confiscation');
      raiseExposure(h.sim.career, EXPOSURE_MAX + 2);
      expect(exp() === EXPOSURE_MAX, `Exposure is capped at ${EXPOSURE_MAX}: ${exp()}`);

      // the day police seized goods doesn't count as quiet
      rollClock(h);
      expect(exp() === EXPOSURE_MAX, `no drop on the day of a seizure: ${exp()}`);
      // a quiet day: down by 1, and the player is told
      rollClock(h);
      expect(exp() === EXPOSURE_MAX - 1, `a quiet day should lower Exposure by 1: ${exp()}`);
      expect(h.observe().events.some((e) => e.includes('Exposure down to 9/10')), 'the quiet-day drop should be announced');
      // masked crimes don't spoil a quiet day
      h.press('toggle_mask');
      h.sim.addCrimeHeat(2, 'Test alarm!');
      rollClock(h);
      expect(exp() === EXPOSURE_MAX - 2, `a masked crime shouldn't stop the daily drop: ${exp()}`);
    },
  },
  {
    name: 'heist -> fence: lab vault yields a crate that sells for dirty cash',
    run: (h) => {
      h.cheatGiveTool('keycard');
      h.cheatGiveTool('jammer');
      arrived(h, 'heist_synchem_lab', { fast: true, timeoutSec: 200 });
      h.press('toggle_mask');
      h.press('interact');
      expect(h.observe().heist, 'lab heist did not start');
      h.wait(7.5);
      let o = h.observe();
      expect(o.player.hands.some((s) => s.includes('Tech Stash')), `no stash crate: ${o.events}`);
      expect(o.heat >= 1, 'heist should raise heat');
      const before = h.sim.career.cleanCash;
      const r = h.goto('fence', { fast: true, timeoutSec: 200 });
      expect(r.status === 'arrived' || r.status === 'busted', `goto fence -> ${r.status}`);
      if (r.status === 'busted') return; // getting caught is a legitimate outcome
      h.use();
      o = h.observe();
      expect(h.sim.career.cleanCash === before + 16000, `fence paid ${h.sim.career.cleanCash - before}: ${o.events}`);
    },
  },
  {
    name: 'heat: roadblocks route around, outskirts cools heat to 0',
    run: (h) => {
      arrived(h, '0,40', { fast: true, timeoutSec: 120 }); // drive into the city (Waterfront Blvd)
      h.cheatHeat(3);
      let o = h.observe();
      expect(o.blockedBridges.length === 2, `expected 2 blocked bridges, got ${o.blockedBridges}`);
      arrived(h, 'bay_1', { fast: true, timeoutSec: 240 });
      o = h.observe();
      expect(o.player.zone === 'outskirts', 'did not reach the outskirts');
      h.wait(20);
      expect(h.sim.career.heat === 0, `heat should cool to 0 in outskirts, is ${h.sim.career.heat}`);
    },
  },
  {
    name: 'cash: deposit the Wallet at the bank, withdraw $1,000, and pay from the Bank first',
    run: (h) => {
      const c = h.sim.career;
      // read through functions: expect() narrows plain property reads to the value it just checked
      const W = () => c.cleanCash;
      const B = () => c.bankCash;
      const wallet = W();
      expect(wallet > 1000 && B() === 0, `new career should carry its cash: wallet ${wallet}, bank ${B()}`);
      const door = resolveCityPlacementVec3(h.sim.city, 'bank_counter');
      h.press('enter_exit');
      h.cheatTeleport(door.x, door.z + 1.5);
      expect(h.observe().prompt?.includes('Harbor Credit Bank'), `the teller should open the bank: ${h.observe().prompt}`);
      h.use();
      expect(W() === 0 && B() === wallet, `deposit: wallet ${W()}, bank ${B()}`);
      h.press('interact');
      expect(W() === 0, 'another [E] must not take the deposit back out');
      h.screen('withdraw', '1000');
      expect(W() === 1000 && B() === wallet - 1000, `withdraw: wallet ${W()}, bank ${B()}`);
      // clean payments come out of the Bank first, then the Wallet, and say so
      const bank = B();
      expect(payClean(c, 500) === 'Bank' && B() === bank - 500 && W() === 1000, 'a small payment should come from the Bank');
      expect(payClean(c, B() + 400) === 'Bank + Wallet' && B() === 0 && W() === 600, 'the rest should come from the Wallet');
      expect(payClean(c, 5000) === null && W() === 600, 'a payment you cannot cover changes nothing');
    },
  },
  {
    name: 'hidden storage (#45): the safe takes crates up to the tier limit, they survive a reload, and it gives them back',
    run: (h) => {
      const g = globalThis as { localStorage?: unknown };
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
      });
      try {
        const c = () => h.sim.career;
        const hands = () => h.observe().player.hands.join(' | ');
        h.press('enter_exit');
        arrived(h, 'hideout');
        h.cheatCash(undefined, 0);
        const crates = [h.cheatGiveItem('cyber_stash'), h.cheatGiveItem('cyber_stash')];
        const crateValue = h.sim.items.find((i) => i.id === crates[0])!.value;
        expect(h.observe().prompt?.includes('Take the Tech Crate to the'), `the room should point at the safe: ${h.observe().prompt}`);
        h.cheatStation('hidden_safe');
        h.use();
        h.use();
        expect(c().hiddenItems.length === 2 && !hands().includes('Tech Stash'), `both crates should be hidden: ${c().hiddenItems.length} hidden, hands ${hands()}`);
        expect(hands().includes('Sidearm'), `the pistol stays on you: ${hands()}`);

        // tier 1 holds 2: a third stays in your hands, and dirty cash still stashes past it
        h.cheatGiveItem('cyber_stash');
        expect(h.observe().screen?.main?.blocked?.includes('full'), `a full store should say so: ${JSON.stringify(h.observe().screen)}`);
        h.press('interact');
        expect(h.observe().events.at(-1)?.includes('Hidden storage is full'), `[E] says it's full: ${h.observe().events.at(-1)}`);
        placeEssential(h, 'lockbox');
        h.cheatCash(undefined, 12000);
        h.cheatStation('cash_stash');
        h.use();
        const msg = h.observe().events.at(-1) ?? '';
        expect(c().hiddenItems.length === 2 && c().hideoutDirtyCash === 12000 && c().dirtyCash === 0, `with storage full, [E] should still stash the cash: stash ${c().hideoutDirtyCash}`);
        expect(msg.includes('$12,000') && !c().safeDirtyCash, `all deposited cash should remain exposed: ${msg}`);

        // saved: a reload keeps what's hidden
        h.sim.resetWorld();
        expect(c().hiddenItems.length === 2 && c().hiddenItems.every((i) => i.kind === 'cyber_stash'), `hidden items should survive a reload: ${JSON.stringify(c().hiddenItems)}`);

        // the safe hands one back, with its value
        h.press('enter_exit');
        arrived(h, 'hideout');
        h.cheatStation('hidden_safe');
        h.screen('take_item', '0');
        h.screen('close');
        const back = h.sim.items.find((i) => i.kind === 'cyber_stash' && i.holderId === h.sim.getLocalAgent().id && !i.consumed);
        expect(back && back.value === crateValue && c().hiddenItems.length === 1, `the safe should give back a crate worth ${crateValue}: ${back?.value}, ${c().hiddenItems.length} left`);
        const player = h.sim.getLocalAgent();
        player.activeSlot = player.slots.indexOf(back!.id);
        h.press('drop');
        const placedId = back!.placedHideoutItemId;
        expect(!!placedId, 'drop should register a placement immediately');
        h.wait(3);
        const landed = { ...back!.pos };
        expect(back!.grounded, 'crate should settle before comparison');
        h.sim.resetWorld();
        const restored = h.sim.items.find((item) => item.placedHideoutItemId === placedId);
        expect(restored?.grounded && Math.hypot(restored.pos.x - landed.x, restored.pos.y - landed.y,
          restored.pos.z - landed.z) < 0.001, 'reload should restore the actual landing position');
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete g.localStorage;
      }
    },
  },
  {
    name: 'hideout raid (#45): Exposure brings a tip-off, then police take what is not hidden',
    run: (h) => {
      const sim = h.sim;
      const c = () => sim.career;
      const me = () => sim.getLocalAgent();
      const events = () => h.observe().events.join(' | ');

      // no Exposure, no raid; with Exposure the dice decide (6% a point, counted after the quiet-day drop: 5 -> 4 = 24%)
      sim.hideoutRaidRoll = () => 0.2;
      rollClock(h);
      expect(c().hideoutRaidAtSec === null, 'no Exposure should mean no raid');
      c().exposure = 5;
      rollClock(h);
      expect(c().hideoutRaidAtSec !== null && events().includes('TIP-OFF'), `4 Exposure (24%) and a 20% roll should bring a tip-off: ${events()}`);

      // at home: one crate hidden, one left on the floor, one in the sedan's trunk, $12,000 stashed
      h.press('enter_exit');
      arrived(h, 'hideout');
      h.cheatCash(undefined, 0);
      h.cheatGiveItem('cyber_stash');
      h.cheatStation('hidden_safe');
      h.use();
      h.screen('close');
      expect(c().hiddenItems.length === 1, 'one crate hidden');
      arrived(h, 'hideout');
      const floorId = h.cheatGiveItem('cyber_stash');
      const floor = sim.items.find((i) => i.id === floorId)!;
      me().activeSlot = me().slots.indexOf(floorId);
      h.press('drop');
      expect(!floor.holderId, 'one crate left on the floor');
      const sedan = sim.vehicles.find((v) => v.isPersonalOwned && v.archetype === 'sedan' && v.ownerId === me().id)!;
      const bootId = h.cheatGiveItem('vault_duffel');
      const boot = sim.items.find((i) => i.id === bootId)!;
      me().slots[me().slots.indexOf(boot.id)] = null; // synthetic fixture: a duffel left in the parked sedan's trunk
      boot.holderId = null;
      boot.inVehicleTrunkId = sedan.id;
      sedan.trunkSlots.push(boot.id);
      const [homeBay, nextBay] = sim.city.garageBays;
      const neighborId = h.cheatGiveItem('cyber_stash');
      const neighbor = sim.items.find((i) => i.id === neighborId)!;
      me().slots[me().slots.indexOf(neighbor.id)] = null;
      neighbor.holderId = null;
      // Just across the bay boundary while still within the raid radius.
      neighbor.pos = {
        ...floor.pos,
        x: homeBay.x + (nextBay.x - homeBay.x) * 0.55,
        z: homeBay.z + (nextBay.z - homeBay.z) * 0.55,
      };
      c().safeDirtyCash = 10000;
      c().hideoutDirtyCash = 2000;

      // the raid lands when the day clock gets there
      c().dayTimeSec = c().hideoutRaidAtSec!;
      h.wait(0.1);
      const msg = events();
      expect(c().hideoutRaidAtSec === null && msg.includes('HIDEOUT RAIDED'), `the raid should land: ${msg}`);
      expect(floor.consumed && boot.consumed && !sedan.trunkSlots.includes(boot.id), 'the floor crate and the duffel in the parked car should be seized');
      expect(!neighbor.consumed, 'the neighboring bay floor crate should survive the raid');
      expect(c().hiddenItems.length === 1 && c().hideoutDirtyCash === 0 && c().safeDirtyCash === 10000, `hidden storage is untouched: ${c().hiddenItems.length} items, stash $${c().hideoutDirtyCash}`);
      expect(me().slots.some((id) => sim.items.find((i) => i.id === id)?.kind === 'sidearm'), 'what you carry is not part of a hideout raid');
      expect(msg.includes('$2,000 dirty') && msg.includes('Gold Duffel') && msg.includes('Hidden storage untouched'), `the raid message lists the losses: ${msg}`);
      expect(c().exposure === 1, `a raid eases Exposure by 3 (4 -> 1): ${c().exposure}`);

      // clock rollover on a tipped-off day: the raid comes in the night, before the new day
      sim.hideoutRaidRoll = () => 0;
      c().exposure = 5;
      rollClock(h);
      expect(c().hideoutRaidAtSec !== null, 'tipped off again');
      c().hideoutDirtyCash = 11000;
      rollClock(h);
      expect(c().hideoutDirtyCash === 0 && c().safeDirtyCash === 10000 && events().includes('HIDEOUT RAIDED'), `a pending raid should land overnight: stash ${c().hideoutDirtyCash}`);
    },
  },
  {
    name: 'bed (#308): login, healing, timing and job bonuses leave the economy alone',
    run: (h) => {
      const sim = h.sim;
      sim.wakeAtBed();
      const c = sim.career;
      const local = sim.getLocalAgent();
      expect(!local.vehicleId && sim.nearEssential(true), 'wake at the starter mattress');
      local.health = 40;
      c.launderedTodayByFront.front_laundromat = 123;
      const before = [c.day, c.dayTimeSec, c.cleanCash, c.bankCash, c.dailyRent];
      sim.essentialAction('sleep', '');
      h.wait(2);
      expect(sim.getLocalAgent().health === 40 && !c.restedSec, 'rest must take time');
      h.wait(1.2);
      expect(sim.getLocalAgent().health === 120 && c.restedSec > 599 && c.restedTier === 1, 'mattress heals and grants Well Rested');
      expect(before.join() === [c.day, c.dayTimeSec, c.cleanCash, c.bankCash, c.dailyRent].join() &&
        c.launderedTodayByFront.front_laundromat === 123, 'rest must not roll the clock, rent or laundering');
      for (const kind of ['bed_mid', 'bed_top']) {
        placeEssential(h, kind);
        sim.essentialAction('sleep', '');
        h.wait(3.2);
        expect(actionRate(c) === 1.25 && payRate(c) === (kind === 'bed_top' ? 1.1 : 1), 'upgraded perks');
      }
      c.restedSec = .05;
      h.wait(.1);
      expect(sim.getLocalAgent().health === 100 && actionRate(c) === 1 && payRate(c) === 1, 'all temporary perks expire');
      sim.essentialAction('sleep', '');
      h.wait(1);
      const bed = c.placedHideoutItems.find(p => p.kind === 'bed_top')!;
      sim.essentialAction('pack', bed.id);
      h.wait(3);
      sim.wakeAtBed();
      expect(!c.restedSec && !sim.nearEssential(true), 'packing interrupts rest and keeps the spare mattress packed');
    },
  },
  {
    name: 'stash (#308): capacity, packing, swaps and the separate Hidden Safe',
    run: (h) => {
      const sim = h.sim;
      const c = sim.career;
      const home = enterHideout(h);
      c.dirtyCash = 17500;
      h.press('interact');
      expect(!c.hideoutDirtyCash && Number(sim.career.dirtyCash) === 17500, 'no stash, no deposit');
      const box = placeEssential(h, 'shoebox');
      h.cheatStation('cash_stash');
      h.use();
      expect(Number(sim.career.hideoutDirtyCash) === 5000 && Number(sim.career.dirtyCash) === 12500, 'excess stays on player');
      sim.essentialAction('pack', box.id);
      expect(c.placedHideoutItems.includes(box), 'cannot pack a full stash');
      placeEssential(h, 'lockbox');
      expect(!c.placedHideoutItems.includes(box) && Number(sim.career.hideoutDirtyCash) === 5000, 'direct upgrade keeps balance');
      c.hideoutDirtyCash++;
      expect(!sim.hideoutStartPlacementFromInventory(box.id), 'a too-small swap must leave the lockbox in place');
      c.hideoutDirtyCash--;
      const paid = c.cleanCash;
      sim.essentialAction('sell', box.id);
      expect(c.cleanCash === paid + 125 && !c.placeableInventory.some(i => i.id === box.id), 'sell spare for half the original payment');
      const safe = getHideoutStorageWorldPos(home);
      h.cheatTeleport(safe.x, safe.z, home.baseY, 0);
      sim.essentialAction('hide', '');
      expect(c.safeDirtyCash === 10000 && Number(sim.career.dirtyCash) === 2500, 'safe only takes what fits');
      c.hideoutRaidAtSec = c.dayTimeSec;
      h.wait(.1);
      expect(sim.career.hideoutDirtyCash === 0 && c.safeDirtyCash === 10000, 'raid empties stash and spares safe');
      sim.essentialAction('recover', '');
      expect(!c.safeDirtyCash && Number(sim.career.dirtyCash) === 12500, 'recover protected cash');
    },
  },
  {
    name: 'cash: dirty cash stashed at the hideout survives a bust; the police take a share of what is on you',
    run: (h) => {
      const c = h.sim.career;
      h.press('enter_exit');
      arrived(h, 'hideout');
      placeEssential(h, 'lockbox');
      const carried = c.dirtyCash;
      h.wait(0.1);
      expect(h.observe().prompt?.includes('[E] Lockbox'), `the lockbox should be usable: ${h.observe().prompt}`);
      h.use();
      expect(c.dirtyCash === 0 && c.hideoutDirtyCash === carried, `stash: on you ${c.dirtyCash}, stashed ${c.hideoutDirtyCash}`);
      // another [E] must not undo it: taking cash out is its own button
      h.press('interact');
      expect(c.dirtyCash === 0 && c.hideoutDirtyCash === carried, `a second [E] should leave the stash alone: on you ${c.dirtyCash}, stashed ${c.hideoutDirtyCash}`);
      h.screen('take');
      expect(c.dirtyCash === carried && c.hideoutDirtyCash === 0, `take-out: on you ${c.dirtyCash}, stashed ${c.hideoutDirtyCash}`);
      h.press('interact');
      expect(c.hideoutDirtyCash === carried, 'restash before the bust');
      h.cheatCash(undefined, 700); // fresh dirty cash on you, e.g. from a heist
      const cop = h.sim.agents.find((a) => a.isPolice && a.alive);
      expect(cop, 'no police on patrol');
      h.cheatHeat(1);
      for (let i = 0; i < 12 && Number(c.dirtyCash) === 700; i++) {
        h.cheatTeleport(cop.pos.x + 2, cop.pos.z); // stand beside the cop until the box-in completes
        h.wait(0.5);
      }
      expect(h.observe().events.some((e) => e.includes('BUSTED')), `expected a bust: ${h.observe().events}`);
      expect(c.dirtyCash === 0, `the police should take all of the $700, ${c.dirtyCash} left`);
      expect(c.hideoutDirtyCash === carried, `the stash should survive the bust: ${c.hideoutDirtyCash} of ${carried}`);
    },
  },
  {
    name: 'bust (#44): police seize illicit goods only; legit freight stays and the bond comes out of the Wallet, then the Bank',
    run: (h) => {
      const c = h.sim.career;
      const item = (id: string) => h.sim.items.find((i) => i.id === id)!;
      h.press('enter_exit');
      const bag = h.cheatGiveItem('garbage_bag');
      const gun = h.sim.getLocalAgent().slots.find((id) => id && item(id).kind === 'sidearm');
      expect(bag && gun, 'should hold an e-waste bag and the starter sidearm');

      // a freight job underway: pallet in the van's hold, plus a heist crate riding along
      h.menu('accept_freight');
      const job = c.activeFreightJob!;
      const vanId = h.cheatGiveVehicle('van');
      const van = h.sim.vehicles.find((v) => v.id === vanId)!;
      for (const it of h.sim.items) if (it.kind === 'freight_pallet') it.consumed = true; // the one at the pickup
      const load = (kind: 'freight_pallet' | 'cyber_stash') => {
        const it = createItem(kind, van.pos);
        it.inVehicleTrunkId = van.id;
        if (kind === 'freight_pallet') it.freightTargetNodeId = job.dropoffNodeId;
        h.sim.items.push(it);
        van.trunkSlots.push(it.id);
        return it.id;
      };
      const pallet = load('freight_pallet');
      const crate = load('cyber_stash');
      job.pickedUp = true;
      arrived(h, vanId, { radius: 2.5 });
      h.press('enter_exit');
      expect(h.sim.getLocalVehicle()?.id === vanId, 'should be driving the van');

      h.cheatCash(0, 900);
      c.bankCash = 1000;
      const debtBefore = c.loanSharkDebt;
      h.cheatHeat(2);
      const bond = 2 * BUST_FINE_PER_HEAT + (ITEM_TEMPLATES.cyber_stash.bustFine ?? 0) + (ITEM_TEMPLATES.sidearm.bustFine ?? 0);
      // the box-in itself is covered by the stash scenario; patrol cars ramming the van would add heat here
      (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(h.sim.getLocalAgent());
      const bust = h.observe().events.find((e) => e.includes('BUSTED'));
      expect(bust, `expected a bust: ${h.observe().events}`);

      expect(item(crate).consumed && !van.trunkSlots.includes(crate), 'the heist crate should be seized');
      expect(item(gun!).consumed, 'the street sidearm should be seized');
      expect(c.dirtyCash === 0, `all the dirty cash should be seized (#804), $${c.dirtyCash} is left`);
      expect(!item(pallet).consumed && van.trunkSlots.includes(pallet), 'the freight pallet should stay in the van');
      expect(!item(bag!).consumed && h.sim.getLocalAgent().slots.includes(bag!), 'the e-waste bag should stay in hand');
      expect(c.activeFreightJob === job, 'the freight job should carry on');
      expect(van.impounded === true, 'the van should be at the impound lot (#44 acceptance)');
      expect(bust.includes(`Bond: $${bond.toLocaleString()}`) && bust.includes('Kept: Service Bag, Freight Pallet'), `the bust message should state the bond and what was kept: ${bust}`);
      h.wait(1);
      h.press('interact');
      expect(c.custody?.cell && Number(c.bankCash) === 1000, 'not enough for bond: still in the cell, and nothing taken');
      c.cleanCash = bond - 600;
      h.press('interact');
      expect(!c.custody && Number(c.cleanCash) === 0 && Number(c.bankCash) === 400 && c.loanSharkDebt === debtBefore, `bond $${bond}: wallet ${c.cleanCash}, bank ${c.bankCash}, debt +${c.loanSharkDebt - debtBefore}`);
    },
  },
  {
    name: 'impound (#44): busted in your car, it waits in the precinct lot as it was until you pay the fee',
    run: checkImpound,
  },
  {
    name: 'north exchange: impound (#44) uses the precinct desk and free lot bays on the preview',
    run: checkImpound,
  },
  {
    name: 'impound (#82): a car in the impound lot is still there after a reload, until you pay the fee',
    run: (h) => {
      const g = globalThis as { localStorage?: unknown };
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
      });
      try {
        const sim = h.sim;
        const sedanId = sim.getLocalVehicle()!.id;
        const sedan = () => sim.vehicles.find((v) => v.id === sedanId)!;
        const lot = resolveCityPlacementVec3(sim.city, 'impound_lot');
        const inLot = () => Math.hypot(sedan().pos.x - lot.x, sedan().pos.z - lot.z) < 24;
        sim.career.heat = 1;
        (sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(sim.getLocalAgent());
        expect(sedan().impounded && sim.career.impoundedVehicleIds.includes(sedanId), 'busted in the sedan: it should be impounded and saved as impounded');

        sim.resetWorld(); // reload from the save
        expect(sedan().impounded && inLot(), `after a reload the sedan should still be in the lot, at ${sedan().pos.x.toFixed(1)},${sedan().pos.z.toFixed(1)}`);
        expect(!sim.getLocalAgent().vehicleId && sedan().driverId === null, 'you should start on foot, not inside the impounded car');

        // pay at the desk, reload: it stays released
        leaveCell(h);
        const desk = resolveCityPlacementVec3(sim.city, 'impound_counter');
        sim.career.bankCash = IMPOUND_FEE;
        h.cheatTeleport(desk.x, desk.z);
        h.use();
        expect(!sedan().impounded && sim.career.impoundedVehicleIds.length === 0, `paying the fee should clear the saved impound: ${JSON.stringify(sim.career.impoundedVehicleIds)}`);
        sim.resetWorld();
        expect(!sedan().impounded && sim.getLocalVehicle()?.id === sedanId, 'after paying and reloading, the sedan is yours again at the hideout');

        // an old save without the field loads with nothing impounded
        store.set([...store.keys()][0], JSON.stringify({ cleanCash: 100 }));
        sim.resetWorld();
        expect(Array.isArray(sim.career.impoundedVehicleIds) && sim.career.impoundedVehicleIds.length === 0 && !sedan().impounded, 'an old save should load with no impounded cars');
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete g.localStorage;
      }
    },
  },
  {
    name: 'cash: an old save loads with its cash on you and an empty Bank and stash',
    run: () => {
      const g = globalThis as { localStorage?: unknown };
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (k: string) => (k.includes('legacy') ? null : JSON.stringify({ cleanCash: 9000, dirtyCash: 1200, week: 2 })), setItem: () => {} },
      });
      try {
        const loaded = loadCareerFromStorage(1);
        expect(loaded.cleanCash === 9000 && loaded.dirtyCash === 1200 && loaded.week === 2, `old balances should carry over: ${JSON.stringify(loaded).slice(0, 120)}`);
        expect(loaded.bankCash === 0 && loaded.hideoutDirtyCash === 0, `new pockets should start empty: bank ${loaded.bankCash}, stash ${loaded.hideoutDirtyCash}`);
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete g.localStorage;
      }
    },
  },
  {
    name: 'north exchange: preview progress uses a separate career save',
    run: () => {
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const saved = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) },
      });
      try {
        const regular = loadCareerFromStorage();
        regular.cleanCash = 9000;
        saveCareerToStorage(regular);
        const preview = loadCareerFromStorage(1, 'north-exchange');
        expect(preview.cleanCash !== regular.cleanCash, 'the preview should start with a fresh career');
        preview.cleanCash = 1000;
        preview.ownedFrontIds = ['front_laundromat'];
        preview.hideoutDirtyCash = 2345;
        preview.pinnedWaypoint = { ...resolveCityPlacementVec3(HARBOR_CITY, 'hideout'), label: 'Your Hideout' };
        saveCareerToStorage(preview);
        const bayEight = new GameSimulation('scenario-old-preview-save', undefined, createNorthExchange(), 'north-exchange', 8);
        try {
          expect(bayEight.career.bayIndex === 8, 'the current bay selection should take precedence over the old save bay');
          expect(bayEight.career.cleanCash === 1000 && bayEight.career.hideoutDirtyCash === 2345, 'the existing save should keep both balances');
          expect(bayEight.career.ownedFrontIds.includes('front_laundromat'), 'the existing save should keep front ownership');
          const hideout = resolveCityPlacementVec3(bayEight.city, 'hideout');
          expect(bayEight.career.pinnedWaypoint?.x === hideout.x && bayEight.career.pinnedWaypoint.z === hideout.z, 'a saved hideout pin should follow the selected bay');
        } finally {
          bayEight.dispose();
        }
        expect(loadCareerFromStorage(1, 'north-exchange').cleanCash === 1000, 'preview progress should reload');
        expect(loadCareerFromStorage().cleanCash === 9000, 'preview progress should leave the regular career intact');
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete (globalThis as { localStorage?: unknown }).localStorage;
      }
    },
  },
  {
    name: 'launder: fronts require clean cash (#729), then drops at its counter go in the safe, capped per day',
    run: (h) => {
      const c = h.sim.career;
      const dirty = () => c.dirtyCash;
      const bank = () => c.bankCash;
      const front = h.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      h.cheatCash(0, front.costClean * 3 + 7500);
      h.press('enter_exit');
      h.cheatTeleport(front.x, front.z + 1);
      // Dirty cash cannot buy fronts anymore (#729)
      expect(!buyFrontBusiness(c, h.sim.city, front.id).ok, 'dirty cash must not buy a front');
      h.cheatCash(front.costClean, 7500);
      h.use();
      expect(c.ownedFrontIds.includes(front.id) && dirty() === 7500, `first front should be bought with clean cash, dirty left ${dirty()}`);
      // a second front can't be bought dirty
      const pawn = h.sim.city.frontBusinesses.find((f) => f.id === 'front_pawn')!;
      expect(!buyFrontBusiness({ ...c, dirtyCash: 10 ** 6, cleanCash: 0, bankCash: 0 }, h.sim.city, pawn.id).ok, 'fronts cannot be bought with dirty cash');

      expect(h.observe().screen?.main?.label === 'Launder $7,500', `the Front should offer to launder: ${JSON.stringify(h.observe().screen)}`);
      h.wait(SETTLE_SEC); // a press right after buying counts as a double press
      h.press('interact');
      expect(dirty() === 0 && bank() === 0 && c.frontSafes[front.id].dirty === 7500, `the drop should sit in the safe first: bank ${bank()}`);
      // the daily cap: only what's left of $10,000 goes through, then the counter refuses
      h.cheatCash(undefined, 5000);
      h.press('interact');
      expect(dirty() === 5000 - (FRONT_DAILY_LAUNDER_CAP - 7500), `only $${FRONT_DAILY_LAUNDER_CAP - 7500} more should wash today, dirty left ${dirty()}`);
      const before = bank();
      h.press('interact');
      expect(bank() === before && h.observe().events.at(-1)?.includes('Come back tomorrow'), `cap reached: ${h.observe().events.at(-1)}`);
      // a new day resets the cap
      rollClock(h);
      expect((c.launderedTodayByFront[front.id] ?? 0) === 0, 'the cap should reset each day');
    },
  },
  {
    name: 'launder: fronts refuse drops at heat 3+, and a drop at heat 1-2 can bring a raid',
    run: (h) => {
      const c: typeof h.sim.career = { ...h.sim.career, ownedFrontIds: ['front_laundromat'], launderedTodayByFront: {}, frontSafes: {}, activeRaid: null, dirtyCash: 4000, bankCash: 0 };
      const city = h.sim.city;
      expect(!launderAtFront({ ...c, heat: 3 }, city, 'front_laundromat').ok, 'heat 3 should be refused');
      expect(!launderAtFront({ ...c, heat: 0 }, city, 'front_pawn').ok, 'a front you do not own should refuse');
      const cool: typeof c = { ...c, heat: 0 };
      expect(launderAtFront(cool, city, 'front_laundromat', () => 0).raided === false && cool.activeRaid === null, 'no heat, no raid');
      const warm: typeof c = { ...c, heat: 2 };
      expect(launderAtFront(warm, city, 'front_laundromat', () => 0.2).raided === true && warm.activeRaid?.frontId === 'front_laundromat', 'heat 2 at 12% per level: a 0.2 roll should bring a raid');
      const lucky = { ...c, heat: 1 };
      expect(launderAtFront(lucky, city, 'front_laundromat', () => 0.2).raided === false, 'heat 1 at 12%: a 0.2 roll should pass');
      // a raid nobody holds empties the safe and shuts the counter; what's already in the Bank is safe
      const live = h.sim.career;
      Object.assign(live, { ownedFrontIds: ['front_laundromat'], launderedTodayByFront: {}, frontSafes: {}, activeRaid: null, dirtyCash: 4000, bankCash: 700, heat: 2 });
      const drop = launderAtFront(live, city, 'front_laundromat', () => 0);
      expect(drop.raided === true && live.frontSafes.front_laundromat.dirty === 4000, 'forced raid on a $4,000 drop');
      h.wait(220); // far from the front (at the hideout): the officers drive there, walk in and open the safe (#517)
      const bankAfter = () => live.bankCash;
      expect(live.activeRaid === null && !live.frontSafes.front_laundromat && bankAfter() === 700, `an unheld raid should empty the safe and leave the Bank alone, bank ${bankAfter()}`);
      expect(live.launderedTodayByFront.front_laundromat === FRONT_DAILY_LAUNDER_CAP, 'the counter should be shut for the day');
    },
  },
  {
    name: 'hideout: dirty cash stacks carried into Bay 1 go into the stash',
    run: (h) => {
      h.press('enter_exit');
      h.cheatGiveItem('cash_dirty');
      arrived(h, 'hideout');
      placeEssential(h, 'lockbox');
      const onYou = h.sim.career.dirtyCash;
      const stash = h.sim.career.hideoutDirtyCash;
      h.cheatStation('cash_stash');
      h.use();
      expect(h.sim.career.hideoutDirtyCash === stash + 5000 + onYou && h.sim.career.dirtyCash === 0, `stash +${h.sim.career.hideoutDirtyCash - stash}, on you +${h.sim.career.dirtyCash - onYou}`);
    },
  },
  {
    name: 'contracts: replacing an active job needs a second press',
    run: (h) => {
      h.menu('accept_freight');
      const first = h.sim.career.activeFreightJob!;
      h.menu('accept_freight');
      expect(h.sim.career.activeFreightJob === first, 'one press should not replace the active job');
      expect(h.observe().events.some((e) => e.includes('Press again within')), `should ask to confirm: ${h.observe().events}`);
      h.menu('accept_freight');
      const second = h.sim.career.activeFreightJob!;
      expect(second !== first, 'the confirming press should replace the job');
      // The confirmation expires: a later single press asks again
      h.wait(10);
      h.menu('accept_freight');
      expect(h.sim.career.activeFreightJob === second, 'an expired confirmation should not replace the job');
    },
  },
  {
    name: 'hand-off: never offered to a hostile driver',
    run: (h) => {
      h.press('enter_exit');
      const gangCar = h.sim.vehicles.find((v) => v.driverId && h.sim.agents.find((a) => a.id === v.driverId && a.isBot && !a.isPolice))!;
      const driver = h.sim.agents.find((a) => a.id === gangCar.driverId)!;
      const handOffPrompt = () => {
        h.cheatTeleport(gangCar.pos.x + 3, gangCar.pos.z);
        return h.observe().prompt ?? '';
      };
      expect(handOffPrompt().includes(`Hand off`), `a friendly driver should be offered the hand-off, prompt "${handOffPrompt()}"`);
      driver.botHostileToLocal = true;
      expect(!handOffPrompt().includes('Hand off'), `hostile driver still offered a hand-off: "${handOffPrompt()}"`);
      h.press('hand_off');
      expect(h.observe().player.hands.some((s) => s.includes('Sidearm')), 'the pistol should not go to a hostile driver');
    },
  },
  {
    name: 'on foot: D strafes right, movement eases in, Space jumps and lands',
    run: (h) => {
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5); // step clear of the sedan
      h.wait(0.5);
      const me = h.sim.getLocalAgent();
      // Easing: one tick of W is well short of full walking speed.
      h.hold({ throttle: 1 }, 1 / 60);
      const v1 = Math.hypot(me.vel.x, me.vel.z);
      expect(v1 > 0.1 && v1 < 2, `first-tick speed should ease in, got ${v1.toFixed(2)} m/s`);
      h.wait(0.5);
      // D = +strafe = the player's right-hand side, (-cos yaw, sin yaw) for forward (sin yaw, cos yaw).
      const start = { ...me.pos };
      h.hold({ strafe: 1 }, 0.6);
      const moved = (me.pos.x - start.x) * -Math.cos(me.yaw) + (me.pos.z - start.z) * Math.sin(me.yaw);
      expect(moved > 1.5, `D should strafe right, moved ${moved.toFixed(2)} m along the right-hand side`);
      h.wait(0.5);
      const ground = me.pos.y;
      const grounded = () => me.grounded; // read fresh: the sim changes it between checks
      h.press('jump'); // 1 tick + 0.1 s
      expect(me.pos.y > ground + 0.4 && grounded() === false, `Space should jump (y ${me.pos.y.toFixed(2)} vs ground ${ground.toFixed(2)})`);
      h.wait(1.2);
      expect(Math.abs(me.pos.y - ground) < 0.06 && grounded() === true, `should land again (y ${me.pos.y.toFixed(2)})`);
    },
  },
  {
    name: 'pistol: hits the target under the crosshair, walls stop bullets, click draws the gun',
    run: (h) => {
      const s = h.sim;
      h.press('toggle_mask');
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5);
      h.wait(0.5);
      const me = s.getLocalAgent();
      const fwd = { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
      // Setup: pull a bot out of traffic and stand it 10 m in front of the player.
      const bot = s.agents.find((a) => a.isBot && !a.isPolice && a.alive);
      expect(bot, 'no bot to use as a target');
      const car = s.vehicles.find((v) => v.driverId === bot.id);
      if (car) car.driverId = null;
      bot.vehicleId = null;
      bot.pos = { x: me.pos.x + fwd.x * 10, y: me.pos.y, z: me.pos.z + fwd.z * 10 };
      bot.health = 100;
      const gun = s.items.find((i) => i.kind === 'sidearm' && i.holderId === me.id);
      expect(gun, 'player should hold the starter sidearm');
      const lastShot = () => s.shotEvents[s.shotEvents.length - 1];

      // 1. Crosshair aim: a camera ray from behind/above the player's shoulder onto the bot's chest.
      // Right-hand side of forward (fx, fz) is (-fz, fx), like the aim camera's right shoulder.
      const cam = { x: me.pos.x - fwd.x * 2.5 - fwd.z * 0.85, y: me.pos.y + 1.8, z: me.pos.z - fwd.z * 2.5 + fwd.x * 0.85 };
      const chest = { x: bot.pos.x, y: bot.pos.y + 1.2, z: bot.pos.z };
      const d = { x: chest.x - cam.x, y: chest.y - cam.y, z: chest.z - cam.z };
      const n = Math.hypot(d.x, d.y, d.z);
      const ammo = gun.ammo ?? 0;
      s.step({ ...createEmptyPlayerInput(), fireSidearm: true, aimOrigin: cam, aimDir: { x: d.x / n, y: d.y / n, z: d.z / n } }, 1 / 60);
      h.wait(0.1);
      expect(lastShot()?.kind === 'shot' && lastShot().hit === 'agent' && lastShot().targetId === bot.id, `aimed shot should hit the bot: ${JSON.stringify(lastShot())}`);
      expect(bot.health === 62 && gun.ammo === ammo - 1, `bot health ${bot.health}, ammo ${gun.ammo}`);

      // 2. A miss: aiming 90 degrees away hits nothing near the bot.
      h.wait(0.4);
      h.hold({ turnDeg: 90 }, 0.3);
      h.press('fire');
      expect(lastShot().hit !== 'agent' && bot.health === 62, `shot to the side must not hit the bot (${lastShot().hit})`);

      // 3. Walls stop bullets: player and bot on opposite sides of a building.
      const wall = s.staticColliders
        .filter((b) => !b.isBarricade && b.maxY > 4 && b.minY < 0.5 && b.maxX - b.minX > 6 && b.id.endsWith('_wn')) // a north wall without a door, however thin
        .sort((a, b) => Math.hypot((a.minX + a.maxX) / 2 - me.pos.x, (a.minZ + a.maxZ) / 2 - me.pos.z) - Math.hypot((b.minX + b.maxX) / 2 - me.pos.x, (b.minZ + b.maxZ) / 2 - me.pos.z))[0];
      expect(wall, 'no building to test against');
      const cx = (wall.minX + wall.maxX) / 2;
      me.pos = { x: cx, y: 0, z: wall.minZ - 3 };
      me.vel = { x: 0, y: 0, z: 0 };
      me.yaw = 0; // facing +Z, into the building
      me.pitch = 0;
      bot.pos = { x: cx, y: 0, z: wall.maxZ + 3 };
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().hit === 'world' && bot.health === 62, `the wall should stop the bullet (hit ${lastShot().hit}, bot ${bot.health} HP)`);

      // 3b. Pressed flat against that wall (the muzzle is inside it): still blocked, no shooting around it.
      me.pos = { x: cx, y: 0, z: wall.minZ - 0.5 };
      me.vel = { x: 0, y: 0, z: 0 };
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().hit === 'world' && bot.health === 62, `a wall the player is pressed against should stop the bullet (hit ${lastShot().hit}, bot ${bot.health} HP)`);

      // 3c. Point-blank: a target 0.9 m and 0.3 m in front (inside the muzzle reach) still takes the hit.
      me.pos = { x: cx, y: 0, z: wall.minZ - 12 };
      for (const gap of [0.9, 0.3]) {
        bot.pos = { x: cx, y: 0, z: me.pos.z + gap };
        const hp: number = bot.health;
        h.wait(0.4);
        h.press('fire');
        expect(lastShot().hit === 'agent' && bot.health === Math.max(0, hp - 38), `point-blank shot at ${gap} m should hit (hit ${lastShot().hit}, bot ${bot.health} HP)`);
      }

      // 4. Clicking with empty hands draws the pistol instead of firing.
      h.wait(0.4);
      h.press('slot_2');
      const shots = s.shotEvents.length;
      const ammoBefore = gun.ammo;
      h.press('fire');
      expect(me.activeSlot === 0 && gun.ammo === ammoBefore && s.shotEvents.length === shots, 'fire with an empty hand should draw the pistol, not shoot');

      // 5. Empty magazine: a dry click, no shot.
      gun.ammo = 0;
      h.wait(0.4);
      h.press('fire');
      expect(lastShot().kind === 'dry', 'empty pistol should dry-fire');
    },
  },
  {
    name: 'pistol: raised decks and bridges stop bullets fired down through them',
    run: (h) => {
      const s = h.sim;
      h.press('toggle_mask');
      h.press('enter_exit');
      const me = s.getLocalAgent();
      const bot = s.agents.find((a) => a.isBot && a.alive);
      expect(bot, 'no bot to use as a target');
      const car = s.vehicles.find((v) => v.driverId === bot.id);
      if (car) car.driverId = null;
      bot.vehicleId = null;
      // Player on the deck, the target on the street below it. Control: pick a spot where, without floor
      // slabs, the line of fire reaches the bot (no wall, pillar or parked car in the way), so the deck
      // floor is the only thing left to stop the real shot.
      me.vel = { x: 0, y: 0, z: 0 };
      bot.health = 100;
      let eye = { x: 0, y: 0, z: 0 };
      let dir = { x: 0, y: -1, z: 0 };
      let deck: (typeof s.city.decks)[number] | null = null;
      search: for (const dk of s.city.decks.filter((d) => d.topY > 2)) {
        for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
          if (Math.abs(ox) > dk.width / 2 - 0.5 || Math.abs(oz) > dk.depth / 2 - 0.5) continue;
          me.pos = { x: dk.x, y: dk.topY, z: dk.z };
          bot.pos = { x: dk.x + ox, y: 0, z: dk.z + oz };
          eye = { x: me.pos.x, y: me.pos.y + 1.55, z: me.pos.z };
          const d = { x: bot.pos.x - eye.x, y: 1.2 - eye.y, z: bot.pos.z - eye.z };
          const n = Math.hypot(d.x, d.y, d.z);
          dir = { x: d.x / n, y: d.y / n, z: d.z / n };
          const open = castRay({ colliders: s.staticColliders, vehicles: s.vehicles, agents: s.agents, ignoreAgentId: me.id }, eye, dir, 90);
          if (open.kind === 'agent' && open.agent?.id === bot.id) {
            deck = dk;
            break search;
          }
        }
      }
      expect(deck, 'no raised deck with a clear line of fire to the street for the control ray');
      expect(buildShotFloorBoxes(s.city).length >= s.city.decks.length, 'every deck needs a floor slab');
      s.step({ ...createEmptyPlayerInput(), fireSidearm: true, aimOrigin: eye, aimDir: dir }, 1 / 60);
      h.wait(0.1);
      const shot = s.shotEvents[s.shotEvents.length - 1];
      expect(shot.hit === 'world' && bot.health === 100, `the deck floor should stop the bullet (hit ${shot.hit}, bot ${bot.health} HP)`);
      expect(Math.abs(shot.to.y - deck.topY) < 0.05, `impact should be on the deck surface (y ${shot.to.y.toFixed(2)} vs ${deck.topY})`);
    },
  },
  {
    name: 'autopilot (#474): walking out of and into a building works in short slices, as the video recorder calls it',
    run: (h) => {
      const s = h.sim;
      if (s.getLocalVehicle()) h.press('enter_exit');
      const me = s.getLocalAgent();
      const home = s.city.buildings.find((b) => b.id === s.career.activeHideoutId)!;
      const inSlices = (target: string, radius?: number) => {
        let status = '';
        for (let i = 0; i < 400 && status !== 'arrived'; i++) ({ status } = h.goto(target, { timeoutSec: 0.15, radius }));
        return status;
      };
      me.pos = { x: home.x - 4, y: me.pos.y, z: home.z };
      h.wait(0.2);
      expect(me.insideBuildingId === home.id, 'should start inside the hideout');
      const van = h.cheatGiveVehicle('van');
      const parked = s.vehicles.find((v) => v.id === van)!;
      const out = h.listPOIs().find((p) => p.id === home.id)!.doorway!;
      parked.pos = { x: out.x + (out.x - home.x) * 0.8, y: 0, z: out.z + (out.z - home.z) * 0.8 };
      expect(inSlices(van, 3) === 'arrived', `should walk out to the van, stuck at (${me.pos.x.toFixed(1)}, ${me.pos.z.toFixed(1)})`);
      expect(inSlices(home.id) === 'arrived' && me.insideBuildingId === home.id, `should walk back in, stuck at (${me.pos.x.toFixed(1)}, ${me.pos.z.toFixed(1)})`);
    },
  },
  {
    name: 'on foot: a running jump cannot clear a bridge lockdown barricade',
    run: (h) => {
      const s = h.sim;
      h.press('enter_exit');
      const me = s.getLocalAgent();
      const br = s.city.bridges.find((b) => b.id === 'bridge_exit_central');
      expect(br, 'central exit bridge missing');
      s.career.blockedBridgeIds = [br.id];
      const front = (br.gantryZ ?? br.z) - 0.8; // barricade face toward the player
      me.pos = { x: br.x, y: br.topY, z: front - 3.2 };
      me.vel = { x: 0, y: 0, z: 0 };
      me.yaw = 0; // facing +Z, at the barricade
      h.wait(0.3);
      h.hold({ throttle: 1, sprint: true }, 0.25);
      h.press('jump');
      h.hold({ throttle: 1, sprint: true }, 1.5);
      expect(me.pos.z < front, `jumped through the roadblock: z ${me.pos.z.toFixed(2)} past ${front.toFixed(2)}`);
      expect(s.career.blockedBridgeIds.includes(br.id), 'bridge should still be blocked');
    },
  },
  {
    name: 'camera: walking stays near center and aiming rides the right shoulder',
    run: (h) => {
      const rig = new CameraRig(16 / 9);
      const me = { ...h.sim.getLocalAgent(), pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0 };
      for (const yaw of [0, Math.PI, 1.1]) {
        for (const aiming of [false, true]) {
          const agent = { ...me, yaw, aiming };
          for (let i = 0; i < 120; i++) rig.update(agent, null, h.sim.vehicles[0], 1 / 60);
          const c = rig.camera.position;
          const right = -c.x * Math.cos(yaw) + c.z * Math.sin(yaw); // lens offset along the player's right-hand side
          expect(aiming ? right > 0.5 : right > 0 && right < 0.5, `yaw ${yaw.toFixed(1)} aiming=${aiming}: unexpected lens offset ${right.toFixed(2)} m`);
        }
      }
    },
  },
  {
    name: 'pistol: steep shots from above hit through the top of the head; straight-down shots too',
    run: (h) => {
      const bot = { ...h.sim.agents.find((a) => a.isBot)!, id: 'cap_test_bot', alive: true, vehicleId: null, pos: { x: 2.5, y: 0, z: 0 } }; // synthetic fixture
      const world = { colliders: [], vehicles: [], agents: [bot], ignoreAgentId: null };
      // From a deck 10 m up, 2.5 m out: the ray meets the body's side only above head height, so it must
      // enter through the top cap.
      const from = { x: 0, y: 10, z: 0 };
      const d = { x: 2.5, y: 1.6 - 10, z: 0 }; // synthetic fixture
      const n = Math.hypot(d.x, d.y, d.z);
      const hit = castRay(world, from, { x: d.x / n, y: d.y / n, z: d.z / n }, 50);
      expect(hit.kind === 'agent' && Math.abs(hit.point.y - 1.8) < 0.01, `steep shot should enter the top of the head (hit ${hit.kind} at y ${hit.point.y.toFixed(2)})`);
      const down = castRay(world, { x: 2.5, y: 10, z: 0 }, { x: 0, y: -1, z: 0 }, 50); // synthetic fixture
      expect(down.kind === 'agent', `straight-down shot onto the head should hit (hit ${down.kind})`);
    },
  },
  {
    name: 'pistol: a bystander touching the shooter never takes the shot meant for the target',
    run: (h) => {
      const s = h.sim;
      h.press('toggle_mask');
      h.press('enter_exit');
      h.hold({ throttle: 1 }, 1.5);
      h.wait(0.5);
      const me = s.getLocalAgent();
      const fwd = { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
      const right = { x: -Math.cos(me.yaw), z: Math.sin(me.yaw) };
      const bots = s.agents.filter((a) => a.isBot && a.alive).slice(0, 3);
      expect(bots.length === 3, 'need three bots');
      for (const b of bots) {
        const car = s.vehicles.find((v) => v.driverId === b.id);
        if (car) car.driverId = null;
        b.vehicleId = null;
        b.health = 100;
      }
      const [target, behind, beside] = bots;
      target.pos = { x: me.pos.x + fwd.x * 15, y: me.pos.y, z: me.pos.z + fwd.z * 15 };
      behind.pos = { x: me.pos.x - fwd.x * 0.3, y: me.pos.y, z: me.pos.z - fwd.z * 0.3 };
      beside.pos = { x: me.pos.x + right.x * 0.3, y: me.pos.y, z: me.pos.z + right.z * 0.3 };
      h.press('fire');
      const shot = s.shotEvents[s.shotEvents.length - 1];
      expect(shot.hit === 'agent' && shot.targetId === target.id, `the target ahead should take the shot (hit ${shot.hit} ${shot.targetId})`);
      expect(behind.health === 100 && beside.health === 100, `bystanders touching the shooter must be unhurt (behind ${behind.health}, beside ${beside.health})`);
    },
  },
  {
    name: 'pistol: a level shot into the tall back of a ramp stops at the ramp',
    run: (h) => {
      const ramp = h.sim.city.ramps.find((r) => r.id === 'ramp_plaza');
      expect(ramp, 'ramp_plaza missing');
      const half = ramp.length / 2;
      // The tall end is at +dir; shoot level at chest height from 6 m behind it toward a bot past the low end.
      const from = { x: ramp.x + ramp.dirX * (half + 6), y: 1.4, z: ramp.z + ramp.dirZ * (half + 6) };
      const bot = { ...h.sim.agents.find((a) => a.isBot)!, id: 'ramp_test_bot', alive: true, vehicleId: null, pos: { x: ramp.x - ramp.dirX * (half + 2), y: 0, z: ramp.z - ramp.dirZ * (half + 2) } };
      const dir = { x: -ramp.dirX, y: 0, z: -ramp.dirZ };
      // Control: with no ramp in the world, the line reaches the bot.
      const open = castRay({ colliders: [], vehicles: [], agents: [bot], ignoreAgentId: null }, from, dir, 60);
      expect(open.kind === 'agent', `control ray should reach the bot (hit ${open.kind})`);
      const hit = castRay({ colliders: [], ramps: [ramp], vehicles: [], agents: [bot], ignoreAgentId: null }, from, dir, 60);
      expect(hit.kind === 'world' && Math.abs(hit.t - 6) < 0.2, `the ramp's back face should stop the bullet about 6 m out (hit ${hit.kind} at ${hit.t.toFixed(2)} m)`);
    },
  },
  {
    name: 'camera: approaching a parked car stays behind the player and aiming returns to the right shoulder',
    run: (h) => {
      const base = h.sim.vehicles[0];
      const vehicles: typeof h.sim.vehicles = [];
      const world = { getColliders: () => [], getVehicles: () => vehicles, groundAt: () => 0 };
      const me = { ...h.sim.getLocalAgent(), pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0, yaw: Math.PI };
      // Facing -Z, the right-hand side is +X. A sedan parks 1.9 m to the right, alongside.
      const car = { ...base, id: 'cam_test_car', driverId: null, pos: { x: 1.9, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0 }; // synthetic fixture
      const settle = (rig: CameraRig, agent: typeof me, frames: number) => {
        for (let i = 0; i < frames; i++) rig.update(agent, null, base, 1 / 60);
      };
      const lensRight = (rig: CameraRig) => rig.camera.position.x; // +X is the player's right here

      const free = new CameraRig(16 / 9);
      free.setCollisionWorld(world);
      settle(free, { ...me, aiming: false }, 60);
      const normalPosition = free.camera.position.clone();
      const normalRotation = free.camera.quaternion.clone();
      const truck = { ...car, archetype: 'truck' as const, ownerId: me.id, yaw: Math.PI };
      vehicles.push({ ...truck, trunkOpen: true, pos: { x: 0, y: 0, z: -7 } }); // synthetic fixture
      settle(free, { ...me, aiming: false }, 120);
      expect(free.camera.position.distanceTo(normalPosition) < 0.2 && free.camera.quaternion.angleTo(normalRotation) < 0.03, 'an open truck ahead should preserve the walking view until the player reaches it');
      vehicles[0] = { ...truck, trunkOpen: false, pos: { x: 0, y: 0, z: -4.45 } }; // synthetic fixture
      settle(free, { ...me, aiming: false }, 120);
      expect(free.camera.position.distanceTo(normalPosition) < 0.2, 'a closed truck should preserve the walking view up close');
      expect(!free.occludingVehicleIds.has(car.id), 'the truck ahead should stay visible');

      vehicles[0] = car;
      settle(free, { ...me, aiming: false }, 120);
      expect(lensRight(free) >= 0 && lensRight(free) < 0.5, `walking beside a car should stay near center (x ${lensRight(free).toFixed(2)})`);
      settle(free, { ...me, aiming: true }, 120);
      expect(lensRight(free) > 0.5, `aiming should move the lens back over the right shoulder (x ${lensRight(free).toFixed(2)})`);

      // Aiming: start aiming in the open over the right shoulder, then the car is there; the lens stays right.
      vehicles.length = 0;
      const aim = new CameraRig(16 / 9);
      aim.setCollisionWorld(world);
      settle(aim, { ...me, aiming: true }, 60);
      expect(lensRight(aim) > 0.5, `aim lens should start on the right shoulder (x ${lensRight(aim).toFixed(2)})`);
      vehicles.push(car);
      settle(aim, { ...me, aiming: true }, 120);
      expect(lensRight(aim) > 0.5, `aim lens jumped shoulders beside a car (x ${lensRight(aim).toFixed(2)})`);
    },
  },
  {
    name: 'camera (#30): driving under a garage deck keeps the chase lens below the slab with the car in view',
    run: (h) => {
      const sim = h.sim;
      const world = createCameraCollisionWorld(sim.city, sim.staticColliders, () => [], () => []);
      const base = sim.vehicles[0];
      const me = { ...sim.getLocalAgent(), vehicleId: base.id, insideBuildingId: null };
      const deck = (id: string) => sim.city.decks.find((d) => d.id === id)!;
      // ground floor under Deck 1, and Deck 1 under Deck 2, at the same spot
      const cases = [
        { label: 'ground floor', y: 0, ceiling: deck('garage_d1_east').topY - deck('garage_d1_east').thickness },
        { label: 'deck 1', y: deck('garage_d1_east').topY, ceiling: deck('garage_d2_west').topY - deck('garage_d2_west').thickness },
      ];
      for (const archetype of ['sedan', 'van'] as const) {
        for (const c of cases) {
          const car = { ...base, archetype, id: 'cam_garage_car', pos: { x: 31.5, y: c.y, z: -84 }, vel: { x: 0, y: 0, z: 0 }, yaw: Math.PI, speed: 0 }; // synthetic fixture: facing -Z, deeper into the garage
          const rig = new CameraRig(16 / 9);
          rig.setCollisionWorld(world);
          for (let i = 0; i < 120; i++) rig.update(me, car, base, 1 / 60);
          const lens = rig.camera.position;
          const at = `${archetype} on the ${c.label}: lens y ${lens.y.toFixed(2)} under a ceiling at ${c.ceiling.toFixed(2)}`;
          expect(lens.y < c.ceiling - 0.2 && lens.y > c.y + 0.5, `the lens should stay under the deck above (${at})`);
          expect(!sightBlockedByCity(world, lens, { x: car.pos.x, y: car.pos.y + 1, z: car.pos.z }), `the car should be in view (${at})`);
        }
      }
    },
  },
  {
    name: 'terrain: support follows both mesh triangles and treats water separately',
    run: (h) => {
      const terrain = { minX: 0, minZ: 0, cellSize: 4, columns: 2, rows: 2, heights: [0, 4, 4, 0] };
      const city = { ...HARBOR_CITY, terrain, waterY: 0.5, bridges: [], decks: [], ramps: [], buildings: [] };
      const lower = querySupportSurface(city, 1, 1, 5);
      const upper = querySupportSurface(city, 3, 3, 5);
      expect(lower.y === 2 && lower.normal.x < 0 && lower.normal.z < 0, 'first triangle supports at its own slope');
      expect(upper.y === 2 && upper.normal.x > 0 && upper.normal.z > 0, 'second triangle supports at its own slope');
      expect(querySupportSurface(city, 0, 0, 5).isWater, 'submerged terrain should return water');
      expect(querySupportSurface(city, 5, 5, 5).isWater, 'outside the heightfield should return water');
      const invalid = validateCitySpatialInvariants({ ...city, terrain: { ...terrain, heights: [0] } });
      expect(invalid.issues.some((issue) => issue.code === 'INVALID_HEIGHTFIELD'), 'incomplete heightfield should fail spatial verification');

      const car = h.sim.getLocalVehicle()!;
      const dry = { x: 1, y: lower.y, z: 1 };
      car.lastSafePos = dry;
      car.lastSafeYaw = Math.PI / 2;
      car.pos = { x: 0, y: city.waterY, z: 0 };
      stepVehiclePhysics(car, createEmptyPlayerInput(), city, [], 1 / 60);
      expect(car.pos.x === dry.x && car.pos.z === dry.z && car.yaw === car.lastSafeYaw, 'a splash should return to the last dry support');

      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      foot.pos = { x: 1, y: 1, z: 0 };
      foot.yaw = -Math.PI / 2;
      for (let tick = 0; tick < 120; tick++) {
        stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: 1 }, city, [], 1 / 60);
      }
      expect(foot.pos.x < 1 && !querySupportSurface(city, foot.pos.x, foot.pos.z, foot.pos.y).isWater,
        'a pedestrian reaching water should stop on the shore they approached');

    },
  },
  {
    name: 'prop library (#121, #128): no street prop stands on a validated route, no lamp blocks a door or leaves its kerb',
    run: (h) => {
      for (const city of [h.sim.city]) {
        const layout = streetLayout(city);
        const boxes = layout.props.map(propColliderBox).filter((box) => box !== null);
        for (const site of city.sites) {
          for (const [nodeId, node] of Object.entries(site.nodes)) {
            if (!node.approach) continue;
            const road = city.roadGraph.find(({ id }) => id === node.approach!.roadNodeId);
            if (!road) continue;
            const pts = [{ x: road.x, y: 0, z: road.z }, ...node.approach.via, { x: node.x, y: node.baseY, z: node.z }];
            for (let i = 1; i < pts.length; i++) {
              const a = pts[i - 1];
              const b = pts[i];
              const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
              for (let s = 0; s <= steps; s++) {
                const t = s / steps;
                const x = a.x + (b.x - a.x) * t;
                const y = a.y + (b.y - a.y) * t;
                const z = a.z + (b.z - a.z) * t;
                const hit = boxes.find((bx) => y + 1.8 > bx.minY && y + 0.05 < bx.maxY &&
                  x >= bx.minX - 0.3 && x <= bx.maxX + 0.3 && z >= bx.minZ - 0.3 && z <= bx.maxZ + 0.3);
                expect(!hit, `${city.name}: ${hit?.id} stands on the validated route to ${site.id}.${nodeId}`);
              }
            }
          }
        }
        const lampAtDoor = layout.props.find((p) => p.asset === 'street_lamp' && layout.doorways.some((d) => Math.hypot(p.x - d.x, p.z - d.z) < d.r));
        expect(!lampAtDoor, `${city.name}: ${lampAtDoor?.id} stands in front of a door`);
        // every lamp stays on a kerb line (0.7 m off a road edge, or 1.25 m where lamps come from streetLamps.ts) and along
        // that road's run, which the lamp rows overhang by up to half their 26 m spacing; ring lamps stay on their ring (#128)
        const onLine = (d: number, half: number) => [0.7, 1.25].some((o) => Math.abs(d - (half + o)) < 0.01);
        const offKerb = layout.props.find((p) => p.asset === 'street_lamp' && !city.roads.some((r) => r.shape === 'circle'
          ? Math.abs(Math.hypot(p.x - r.x, p.z - r.z) - (r.width / 2 + 1.25)) < 0.01
          : r.orientation === 'ns'
            ? onLine(Math.abs(p.x - r.x), r.width / 2) && Math.abs(p.z - r.z) <= r.depth / 2 + 13
            : onLine(Math.abs(p.z - r.z), r.depth / 2) && Math.abs(p.x - r.x) <= r.width / 2 + 13));
        expect(!offKerb, `${city.name}: ${offKerb?.id} at ${offKerb?.x},${offKerb?.z} has left its kerb`);
      }
    },
  },
  {
    name: 'pedestrians (#251): yield to approaching cars, then pass oncoming people and the player',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const nav = gridProvider(data), crossings = pedestrianCrossings(h.sim.city);
      const index = crossings.findIndex((c) => c.from.x === c.to.x);
      const crossing = crossings[index], { strip } = crossing;
      const x = (strip.x0 + strip.x1) / 2, z = (strip.z0 + strip.z1) / 2;
      const start = nav.nearestWalkable({ x, z: crossing.from.z - 2, y: 0 }, 1)!;
      const end = nav.nearestWalkable({ x, z: crossing.to.z + 2, y: 0 }, 1)!;
      const forced = { ...nav, randomReachablePoint: (p: Vec3) => p.z < z ? end : start };
      const speed = 10, secondsToCrossing = 1.5;
      const car = { pos: { x: x - speed * secondsToCrossing, z, y: 0 }, vel: { x: speed, y: 0, z: 0 }, radius: 2 };
      expect(crossingBusy(crossing, [car], 0), 'approaching traffic should reserve the crossing');
      // The kerb and the road can share a navigation cell.
      const kerb = { ...start, x, z: strip.z0 - 0.2 };
      const late = new PedestrianPopulation({ ...forced, crossingAt: () => index + 1 }, crossings, [kerb]);
      const walker = late.people[0];
      for (let i = 0; i < 150; i++) late.step(1 / 60, [kerb], [], [car]);
      expect(walker.state === 'waiting' && walker.pos.z < strip.z0, 'recheck approaching cars at the paint edge');
      for (let i = 0; i < 1200 && walker.pos.z < strip.z1; i++) late.step(1 / 60, [kerb], [], []);
      expect(walker.pos.z >= strip.z1, 'leave the kerb and finish crossing once clear');
      const solo = new PedestrianPopulation(forced, crossings, [start]);
      const person = solo.people[0];
      for (let i = 0; i < 150; i++) solo.step(1 / 60, [start], [], [car]);
      expect(person.state === 'waiting' && person.pos.z < strip.z0, 'wait on the pavement');
      const player = { x: start.x, z: strip.z0 + 3, y: start.y };
      for (let i = 0; i < 1200 && person.pos.z < strip.z1; i++) {
        solo.step(1 / 60, [start], [player], []);
        expect(Math.hypot(player.x - person.pos.x, player.z - person.pos.z) >= 0.84, 'player overlap');
      }
      expect(person.pos.z >= strip.z1, 'resume after the car passes and sidestep the player');
      const pair = new PedestrianPopulation(forced, crossings, [start, end]);
      const [a, b] = pair.people;
      for (let i = 0; i < 1200 && a.pos.z < b.pos.z + 1; i++) {
        pair.step(1 / 60, [start], [], []);
        expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) >= 0.74, 'pedestrian overlap');
      }
      expect(a.pos.z > b.pos.z, 'oncoming pedestrians must pass each other');
    },
  },
  {
    name: 'pedestrians (#251): stable population wanders for five minutes on the baked grid',
    run: (h) => {
      const city = h.sim.city;
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(city), nav = gridProvider(data);
      const pop = h.sim.population = createPopulation(data, crossings);
      const people = h.sim.getSnapshot().pedestrians;
      expect(people.length === 50 && new Set(people.map((p) => p.id)).size === 50, 'expected 50 stable people');
      const starts = people.map((p) => ({ ...p.pos }));
      const origin = starts[0], travel = people.map(() => 0);
      const last = people.map((p) => p.pos);
      const anchors = people.map((p) => p.pos);
      const since = people.map(() => 0);
      let changes = 0;
      for (let tick = 0; tick < 5 * 60 * 60; tick++) {
        const near = people[0].near;
        pop.step(1 / 60, tick % 1200 < 600 ? [origin] : [], [], []);
        if (near !== people[0].near) changes++;
        for (const [i, person] of people.entries()) {
          if (Math.hypot(anchors[i].x - person.pos.x, anchors[i].z - person.pos.z) > 0.6) {
            anchors[i] = person.pos;
            since[i] = tick;
          }
          // everyone asks for a first route at once and they are planned in turn, so the first move may take longer
          if (tick - since[i] >= (since[i] ? 6 : 12) * 60) throw new Error(
            `pedestrian ${i} stalled at tick ${tick}, state ${person.state}, position ${JSON.stringify(person.pos)}`);
          if (last[i] === person.pos) continue;
          const { x, z } = person.pos;
          const delta = Math.hypot(last[i].x - x, last[i].z - z);
          expect(delta < (person.near ? 0.04 : 0.5) && person.id === i && nav.isWalkable(x, z),
            'teleport, ID change or invalid step');
          travel[i] += delta;
          last[i] = person.pos;
        }
      }
      expect(changes > 1 && pop.people.length === 50, 'population should survive tier changes');
      expect(Math.min(...travel) > 100, `shortest trip total: ${Math.min(...travel)}`);
      const before = people.map((p) => p.pos);
      h.wait(1);
      expect(h.sim.getSnapshot().pedestrians.some((p) => p.pos !== before[p.id]), 'host tick must advance the crowd');
    },
  },
  {
    name: 'traffic (#344, #764): the same default solo and shared, and explicit overrides',
    run: () => {
      const count = (query = '') => trafficCount(new URLSearchParams(query));
      expect(count() === 15 && count('hour=12') === 15, 'default traffic in solo play');
      expect(count('room=crew') === 15 && count('ws=relay') === 15, 'a shared town has traffic too: one game runs it (#764)');
      for (const n of [0, 5, 15, 25]) expect(count('traffic='+n) === n, 'density override');
      expect(count('traffic=40') === 0 && count('room=crew&traffic=5') === 5, 'explicit counts');
    },
  },
  {
    name: 'traffic (#296): bumpers match speed, sides slide, reversing and overpasses stay free',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, [], 1);
      const car = fleet.cars[0], player = h.sim.getLocalVehicle()!;
      car.yaw = player.yaw = 0;
      const cruisingSpeed = 4;
      car.vel.z = cruisingSpeed;
      const place = (x: number, y: number, z: number, vx: number, vz: number) => {
        Object.assign(player.pos, { x: car.pos.x+x, y, z: car.pos.z+z });
        Object.assign(player.vel, { x: vx, z: vz });
        fleet.resolveContact(player);
      };
      place(0, 0, -3, 1, 15);
      expect(player.pos.z < car.pos.z-3 && player.speed === cruisingSpeed && Math.abs(player.vel.x-1) < 1e-6, 'rear contact');
      place(0, 0, -3, 0, -5);
      expect(Math.abs(player.vel.z+5) < 1e-6, 'allow reversing out');
      place(1.4, 0, 0, -3, 10);
      expect(player.pos.x > car.pos.x+1.4 && player.vel.x === 0 && player.vel.z === 10, 'slide');
      place(0, 5, -3, 0, 15);
      expect(Math.abs(player.vel.z-15) < 1e-6 && player.pos.z === car.pos.z-3, 'bridge clearance');
    },
  },
  {
    name: 'traffic (#346): only submit visible cars and restore all batches on a camera reversal',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), 40);
      const view = new TrafficMeshes(fleet.cars.length);
      const camera = new THREE.PerspectiveCamera(60, 16/9, 0.1, 1000);
      const { x, z } = fleet.cars[0].pos;
      camera.position.set(x, 20, z);
      const batches = view.root.children.filter(o => o instanceof THREE.InstancedMesh);
      try {
        camera.lookAt(x, 40, z);
        view.update(fleet.cars, 1, 0, 12, camera);
        expect(batches.every(b => b.count === 0 && !b.visible), 'no vehicles in the sky');
        camera.lookAt(x, 0, z);
        view.update(fleet.cars, 1, 0, 12, camera);
        const count = batches.find(b => b.geometry instanceof THREE.PlaneGeometry)!.count;
        expect(count > 0 && count < fleet.cars.length, 'submit only cars near the camera');
        expect(batches.filter(b => b.visible && b.geometry instanceof THREE.CylinderGeometry &&
          b.count === 4*count).length === 2, 'restore tyres and hubs with the visible cars');
      } finally { view.dispose(); }
    },
  },
  {
    name: 'traffic (#238): a car close by shows its cabin and one driver through clear glass, and a far one neither',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), 2);
      const part = (name: string, material: string) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), Object.assign(new THREE.MeshStandardMaterial(), { name: material }));
        return Object.assign(new THREE.Group(), { name }).add(mesh);
      };
      const scene = new THREE.Group().add(part('body', 'skin'), part('glass', 'glass'), part('cabin', 'vinyl'));
      const load = () => ({ then: (use: (m: THREE.Group) => void) => (use(scene), Promise.resolve()) }) as unknown as Promise<THREE.Group>;
      const [seats, clothes, clear] = [0, 1, 2].map(() => new THREE.MeshStandardMaterial());
      const view = new TrafficMeshes(2, load, { range: 28, drivers: () => [new THREE.BoxGeometry(), new THREE.BoxGeometry()], driverMaterial: () => clothes, material: () => seats, glass: () => clear });
      const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
      const shown = (want: (m: THREE.Material) => boolean) => view.root.children.reduce((n, o) => n + (o instanceof THREE.InstancedMesh && want(o.material) ? o.count : 0), 0);
      const dark = (m: THREE.Material) => m instanceof THREE.MeshStandardMaterial && m.color.getHex() === 0x22323f;
      try {
        const [near, far] = fleet.cars;
        for (const [car, z] of [[near, -10], [far, -60]] as const) {
          Object.assign(car.pos, { x: 0, y: 0, z });
          car.previous = { ...car.previous, x: 0, z };
        }
        camera.position.set(0, 1.5, 0);
        view.update(fleet.cars, 1, 0, 12, camera);
        expect(shown((m) => m === clear) === 1 && shown((m) => m === seats) === 1 && shown((m) => m === clothes) === 1, 'the near car needs clear glass, seats and one driver');
        expect(shown(dark) === 1, `the far car alone should have dark glass, not ${shown(dark)}`);
        camera.translateZ(60); // backs away from both
        view.update(fleet.cars, 1, 0, 12, camera);
        expect(!shown((m) => m === clear || m === seats || m === clothes) && shown(dark) === 2, 'from afar both should be dark');
      } finally { view.dispose(); }
    },
  },
  {
    name: 'traffic (#292): car instances interpolate between fixed steps and keep four wheels per driver',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), 25);
      const view = new TrafficMeshes(fleet.cars.length);
      try {
        for (let tick = 0; tick < 480; tick++) fleet.step(1/60, []);
        view.update(fleet.cars, 0.5, 8, 23);
        const batches = view.root.children.filter(o => o instanceof THREE.InstancedMesh);
        expect(batches.length < 30, 'draw count should scale with materials, not traffic count');
        expect(batches.filter(b => b.count === 100).length === 2, 'every tyre should have a hub');
        const shadows = batches.find(b => b.count === 25)!;
        const matrix = new THREE.Matrix4();
        for (const car of fleet.cars) {
          shadows.getMatrixAt(car.id, matrix);
          const centre = new THREE.Vector3().setFromMatrixPosition(matrix);
          expect(Math.abs(centre.x - (car.previous.x + car.pos.x)/2) < 0.0001 &&
            Math.abs(centre.z - (car.previous.z + car.pos.z)/2) < 0.0001, 'shadows follow the interpolated pose');
        }
      } finally {
        view.dispose();
      }
      expect(!view.root.children.length, 'traffic batches released on unmount');
    },
  },
  {
    name: 'traffic (#302): pass parked cars only with a clear adjacent lane and space before the crossing',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), 1);
      const car = fleet.cars[0], lane = data.lanes[car.lane], next = lane.adjacent!;
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const vehicle = (index: number, s: number, speed = 0) => {
        const { x, z } = data.lanes[index].start;
        return { pos: { x: x+s*fx, y: 0, z: z+s*fz }, radius: 2.6,
          vel: { x: speed*fx, y: 0, z: speed*fz }, vehicle: { yaw: car.yaw, width: 2 } };
      };
      const dt = 1/60;
      car.s = lane.stops[0].distance - 10;
      fleet.step(dt, []);
      fleet.step(dt, [], [vehicle(car.lane, car.s+24)]);
      expect(!car.change, 'do not merge across a crossing');
      car.s = 18;
      car.speed = 6;
      fleet.step(dt, []);
      const parked = vehicle(car.lane, car.s+24);
      for (const adjacent of [vehicle(next, car.s+5), vehicle(next, car.s-12, 14)]) {
        fleet.step(dt, [], [parked, adjacent]);
        expect(!car.change, 'yield to adjacent and closing vehicles');
      }
      let signalled = false;
      for (let i = 0; i < 240; i++) {
        const { x, z } = car.pos;
        fleet.step(dt, [], [parked]);
        signalled ||= Boolean(fleet.cars[0].change?.signal);
        expect(Math.hypot(car.pos.x-x, car.pos.z-z) < 0.25, 'no lateral teleport');
        expect(Math.hypot(car.pos.x-parked.pos.x, car.pos.z-parked.pos.z) > 3, 'clear the parked vehicle');
      }
      expect(signalled && car.lane === next && car.s > 45 && !car.change, 'complete a signalled pass');
      expect(data.lanes[next].exits.some(e => e.next === car.path.next), 'follow a legal exit');
    },
  },
  {
    name: 'traffic (#290): crosswalk priority, blocked exits and queue recovery',
    run: () => {
      const lanes: Bake['lanes'] = [0, 1].map(i => ({
        roadId: 'test', heading: 'east', index: 0, junction: 'shared',
        start: { x: 0, z: i*4 }, end: { x: 40, z: i*4 }, // synthetic fixture: incoming lane
        stops: [{ crossing: 1, distance: 26 }],
        exits: [{ next: i+2, control: { x: 50, z: i*4 } }], // synthetic fixture: straight through
      }));
      for (const i of [0, 1]) lanes.push({ ...lanes[i], junction: 'next', stops: [],
        start: { x: 60, z: i*4 }, end: { x: 660, z: i*4 } }); // synthetic fixture: outgoing lane
      const strip = { x0: 28, x1: 30, z0: -2, z1: 10 }; // synthetic fixture on the two test lanes
      const x = (strip.x0 + strip.x1) / 2;
      const fleet = new TrafficFleet(lanes, [{
        roadId: 'test', strip, from: { x, z: strip.z0 }, to: { x, z: strip.z1 },
      }], 4);
      const [a, b] = fleet.cars.filter(car => car.lane < 2);
      const pedestrian = { x, y: 0, z: (strip.z0 + strip.z1) / 2 };
      for (let i = 0; i < 300; i++) fleet.step(1/60, [pedestrian]);
      expect(a.speed === 0 && a.s === 26 && b.s === 26, 'both cars should wait upstream of the crossing');
      const parked = { pos: { ...lanes[a.path.next].start, y: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 1 };
      for (let i = 0; i < 240; i++) fleet.step(1/60, [], [parked]);
      expect(a.s <= 37 && b.s > 40, 'blocked exit must yield the shared junction');
      for (let i = 0; i < 900; i++) fleet.step(1/60, []);
      expect(a.trips > 0 && b.trips > 0, 'both cars should continue after the blockage clears');

      // Move the crossing to the junction line. A walker yielding 20 cm
      // outside the paint must not keep both approaches blocked indefinitely.
      const line = { ...strip, x0: 37, x1: 39 };
      const centre = (line.x0 + line.x1) / 2;
      const crossing = { roadId: 'test', strip: line, from: { x: centre, z: line.z0 }, to: { x: centre, z: line.z1 } };
      const queue = new TrafficFleet(lanes.map(l => ({
        ...l, stops: l.stops.map(stop => ({ ...stop, distance: 34 })),
      })), [crossing], 4);
      const waiting = queue.cars.filter(c => c.lane < 2);
      const kerb = { x: centre, z: line.z0 - 0.2, y: 0 };
      const walking = { ...kerb, z: line.z0 + 0.1 };
      for (let i = 0; i < 660; i++) queue.step(1/60, [kerb, walking]);
      expect(waiting.every(c => c.s === 34 && c.reserved === crossing), 'keep waiting for the walker on the paint');
      for (let i = 0; i < 120; i++) queue.step(1/60, [kerb]);
      expect(waiting.filter(c => c.s > 34).length === 1, 'release one approach while the next walker yields');
    },
  },
  {
    name: 'patrols (#350): leave the starting block, stay local and break off for pursuits',
    run: (h) => {
      const sim = h.sim, data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(sim.city);
      sim.population = createPopulation(data, crossings);
      sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
      const bots = sim.agents.filter(a => a.isBot && !a.isFleetDriver && a.vehicleId);
      const patrols = bots.map(a => sim.vehicles.find(v => v.id === a.vehicleId)!);
      const starts = patrols.map(v => ({ ...v.pos }));
      const ranges = patrols.map(() => 0);
      expect(patrols.length === 5, 'expected two police units and three gang patrols');
      for (let i = 0; i < 60; i++) {
        h.hold({}, 1);
        patrols.forEach((v,j) => {
          const range = Math.hypot(v.pos.x-starts[j].x, v.pos.z-starts[j].z);
          ranges[j] = Math.max(ranges[j], range);
          if (bots[j].gang) expect(range < 165, v.id + ' left its district');
        });
      }
      expect(ranges.every(r => r > 60), 'patrol circling near spawn: ' + ranges);
      expect(sim.traffic.cars.length === 15, 'no duplicate civilian meshes for patrols');
      const gang = bots.find(a => a.gang)!;
      const police = bots.filter(a => a.isPolice);
      // well away from every car, or an officer is out on foot before the chase has begun
      const room = (p: { x: number; z: number }) => Math.min(...patrols.map(v => Math.hypot(v.pos.x - p.x, v.pos.z - p.z)));
      const quiet = starts.reduce((a, c) => (room(c) > room(a) ? c : a));
      h.cheatTeleport(quiet.x, quiet.z);
      sim.career.heat = 2;
      gang.botHostileToLocal = true;
      h.hold({}, 0.1);
      expect(police.every(a => a.botState === 'police_pursuit'), 'both police units must pursue');
      expect(gang.botState === 'chase', 'hostile gang driver must pursue');
      sim.career.activeRaid = { active: true, frontId: 'test', frontName: 'Test',
        x: quiet.x, z: quiet.z, timeRemainingSec: 30 };
      h.hold({}, 1/60);
      expect(police.every(a => a.botState === 'raid'), 'a raid takes priority over pursuit');
      sim.career.activeRaid = null;
      sim.career.heat = 0;
      gang.botHostileToLocal = false;
      h.hold({}, 0.1);
      expect(bots.every(a => a.botState === 'patrol'), 'resume patrol after pursuit');
      // step out of the gang car's way: bumping into it would rightly start the chase again
      h.cheatTeleport(quiet.x + 40, quiet.z);
      // a cruiser caught mid-turn finishes it before it takes its place in a lane
      for (let i = 0; i < 20 && !patrols.every(v => sim.traffic!.patrolBody(v)); i++) h.hold({}, 0.5);
      expect(patrols.every(v => sim.traffic!.patrolBody(v)), 'rejoin lane traffic after pursuit');
    },
  },
  {
    name: 'police driving (#371): a route never turns back for the junction the car just left',
    run: (h) => {
      const city = h.sim.city, nodes = new Map(city.roadGraph.map(n => [n.id, n]));
      const high = (n: { baseY?: number }) => n.baseY ?? 0; // some of the roads are in the tunnels (#643)
      let checked = 0;
      for (const a of city.roadGraph) for (const id of a.neighbors) {
        const b = nodes.get(id)!;
        for (const goal of city.roadGraph.filter(n => !n.footOnly)) { // no car goes to the stairs
          if (findRoadPath(city, { ...a, y: high(a) }, { ...goal, y: high(goal) }, [],
            { avoidTunnels: a.zone !== 'tunnel' && goal.zone !== 'tunnel' })[1] !== b) continue; // as a patrol does
          for (const t of [0.2, 0.45, 0.55, 0.8]) {
            const car = { x: a.x + (b.x-a.x)*t, y: high(a) + (high(b)-high(a))*t, z: a.z + (b.z-a.z)*t };
            const next = roadRoute(city, car, { ...goal, y: high(goal) })[1];
            expect(Math.hypot(next.x-b.x, next.z-b.z) < 0.01, `from ${a.id} past ${t} of the way to ${id}, heading for ${goal.id}`);
            checked++;
          }
        }
      }
      expect(checked > 1000, 'covers the whole road network');
    },
  },
  {
    name: 'police driving (#371): cruisers reach a chased player several blocks away without driving through traffic',
    run: () => {
      // The last one is round the corner of a building that used to trap them.
      for (const [x, z] of [[0, -60], [-330, -40], [0, -230], [84, -182]]) {
        const h = new AgentHarness({ seed: 7 });
        const sim = h.sim, player = sim.getLocalAgent();
        if (sim.getLocalVehicle()) h.press('enter_exit');
        const data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(sim.city);
        sim.population = createPopulation(data, crossings);
        const fleet = sim.traffic = new TrafficFleet(data.lanes, crossings, 25);
        const police = sim.agents.filter(a => a.isPolice);
        const gap = (a: { pos: { x: number; z: number } }) => Math.hypot(a.pos.x-x, a.pos.z-z);
        expect(police.every(a => gap(a) > 100), 'start several blocks away');
        const arrived = new Set<string>();
        for (let i = 0; i < 400 && arrived.size < police.length; i++) {
          h.cheatTeleport(x, z);
          player.health = 100;
          sim.career.heat = 2;
          sim.career.bustedTimer = 0;
          h.hold({}, 0.1);
          for (const a of police) {
            if (gap(a) < 12) arrived.add(a.id);
            // two cars side by side are 1.9 m apart, middle to middle
            expect(fleet.cars.every(c => Math.hypot(c.pos.x-a.pos.x, c.pos.z-a.pos.z) > 1.7), `${a.id} drove through a traffic car`);
          }
        }
        expect(arrived.size === police.length, `${arrived.size} of ${police.length} reached ${x},${z}: ${police.map(a => Math.round(gap(a)))} m away`);
      }
    },
  },
  {
    name: 'bot driving (#371): a freight van nose to nose with a traffic car backs off instead of waiting it out',
    run: (h) => {
      const sim = h.sim, data: Bake = JSON.parse(readFileSync(navFile, 'utf8')), crossings = pedestrianCrossings(sim.city);
      if (sim.getLocalVehicle()) h.press('enter_exit');
      h.wait(0.3);
      sim.population = createPopulation(data, crossings);
      sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
      h.wait(5);
      sim.fleetRoll = () => 1;
      sim.hideoutHireAiFleet();
      const van = sim.vehicles.find(v => v.driverId === sim.agents.find(a => a.isFleetDriver)!.id)!;
      h.cheatTeleport(99, 48, 0);
      let stopped = 0, longest = 0;
      for (let i = 0; i < 60; i++) {
        const { x, z } = van.pos;
        h.wait(1);
        stopped = Math.hypot(van.pos.x-x, van.pos.z-z) < 0.3 ? stopped+1 : 0;
        longest = Math.max(longest, stopped);
      }
      expect(longest < 10, `the van stood still for ${longest} s`);
    },
  },
  {
    name: 'patrols (#350): patrol with civilian density zero and release disabled cars',
    run: (h) => {
      const sim = h.sim, data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(sim.city);
      sim.population = createPopulation(data, crossings);
      const fleet = sim.patrolFleet = new TrafficFleet(data.lanes, crossings, 0);
      h.hold({}, 1);
      const cars = sim.vehicles.filter(v => fleet.patrolBody(v));
      expect(cars.length === 5 && !fleet.cars.length, 'independent patrols without civilians');
      cars[0].disabled = true;
      h.hold({}, 1/60);
      expect(!fleet.patrolBody(cars[0]), 'disabled vehicle should release its lane');
    },
  },
  {
    name: 'traffic (#290, #348, #352): ten minutes of shared crossings with 25 drivers at six pedestrian densities',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(h.sim.city);
      // At 37 walkers, pedestrian 31 enters driver 15's exit crossing during a turn.
      // 41, 43 and 56 walkers each held a driver for over 30 seconds.
      for (const count of [37, 39, 41, 43, 50, 56]) {
        const population = createPopulation(data, crossings, count);
        const fleet = new TrafficFleet(data.lanes, crossings, 25);
        const waits = fleet.cars.map(() => 0);
        const observer = { x: 0, y: 0, z: -200 }; // synthetic fixture matching the review run
        let stopped = 0, obstructed = 0;
        for (let tick = 0; tick < 600*60; tick++) {
          const speeds = fleet.cars.map(c => c.speed);
          fleet.step(1/60, population.people.map(p => p.pos));
          population.step(1/60, [observer], [], fleet.cars);
          for (const car of fleet.cars) {
            const { x, z } = car.pos;
            expect(speeds[car.id] - car.speed <= 1, 'no sudden stop in one tick');
            if (car.speed < 0.1) {
              if (++waits[car.id] >= 30*60) throw new Error(`Driver ${car.id} waited 30 seconds at (${x}, ${z}) with ${count} walkers on tick ${tick}`);
              stopped++;
              if (crossings.some(({ strip: r }) => x > r.x0-car.radius && x < r.x1+car.radius &&
                  z > r.z0-car.radius && z < r.z1+car.radius)) obstructed++;
            } else waits[car.id] = 0;
            for (const { pos } of population.people) {
              const dx = pos.x-x, dz = pos.z-z;
              expect(dx*dx + dz*dz > car.radius*car.radius, 'keep pedestrians outside car footprints');
            }
          }
        }
        expect(obstructed < stopped*0.01, 'less than 1% of stopped time overlaps a crossing');
      }
    },
  },
  {
    name: 'traffic (#290): five minutes of stable IDs, safe queues and exclusive junctions at 5, 15 and 25 cars',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      for (const count of [5, 15, 25]) {
        const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), count);
        const original = [...fleet.cars];
        for (let tick = 0; tick < 300*60; tick++) {
          fleet.step(1/60, []);
          const occupied = new Set<string>();
          for (const car of fleet.cars) {
            const junction = data.lanes[car.lane].junction;
            if (car.s > car.path.length) {
              expect(!occupied.has(junction), 'conflicting junction reservations');
              occupied.add(junction);
            }
            for (const other of fleet.cars) if (car.lane === other.lane && car.id < other.id)
              expect(Math.abs(car.s-other.s) >= 5.99, 'maintain six metres in a queue');
          }
        }
        expect(original.every((c,i) => fleet.cars[i] === c && c.trips > 10), 'every driver must continue making progress');
      }
    },
  },
  {
    name: 'traffic (#304): nearby stereo voices and sustained vehicle obstruction only',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, pedestrianCrossings(h.sim.city), 1);
      const car = fleet.cars[0];
      const listener = { position: car.pos, rightX: 1, rightZ: 0 };
      const samples = [-60, -24, 12, 5, -3, 2, 30].map((x,id) =>
        ({ ...car, id, pos: { ...car.pos, x: car.pos.x+x }, vel: { ...car.vel, x: 10 } }));
      const mix = audibleTraffic(samples, listener);
      expect(mix.length === 5 && mix[0].car.id === 5 && mix[0].level > mix[4].level, 'cap and attenuate voices');
      expect(mix[1].pan < 0 && mix[1].doppler > 1 && mix[0].pan > 0 && mix[0].doppler < 1, 'stereo pass');
      expect(!audibleTraffic(samples.slice(0,1), listener).length, 'distant traffic silent');
      const pos = { ...car.pos, x: car.pos.x+6*Math.sin(car.yaw), z: car.pos.z+6*Math.cos(car.yaw) };
      const body = { pos, radius: 2.7, vel: { x: 0, y: 0, z: 0 } };
      for (let i=0; i<300; i++) fleet.step(1/60, [], [body]);
      expect(!car.obstructed, 'no horn for non-vehicle stops');
      const parked = { ...body, vehicle: { yaw: car.yaw, width: 2 } };
      for (let i=0; i<245; i++) fleet.step(1/60, [], [parked]);
      expect(car.obstructed >= 4, 'prolonged vehicle obstruction permits a horn');
      fleet.step(1/60, []);
      expect(!car.obstructed, 'reset after clearance');
    },
  },
  {
    name: 'traffic (#298): wait for short blocks, then take a clear legal exit without losing queue priority',
    run: () => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const fleet = new TrafficFleet(data.lanes, [], 1);
      const car = fleet.cars[0], original = car.path;
      const exits = data.lanes[car.lane].exits;
      const blockers = exits.map(({ next }) => ({
        pos: { ...data.lanes[next].start, y: 0 }, vel: { x: 0, y: 0, z: 0 }, radius: 1,
      }));
      const advance = (steps: number, obstacles: typeof blockers) => {
        for (let i = 0; i < steps; i++) fleet.step(1/60, [], obstacles);
      };
      const blocked = blockers.filter((_, i) => exits[i].next === original.next);
      car.s = original.length - 10;
      advance(180, blocked);
      advance(120, blocked);
      const ticket = car.ticket;
      expect(car.path === original && car.speed === 0, 'wait out a momentary block');
      advance(180, blockers);
      expect(car.path === original && car.speed === 0, 'never force a blocked exit');
      advance(1, blocked);
      const chosen = car.path.next;
      expect(chosen !== original.next && exits.some(e => e.next === chosen) && car.ticket === ticket,
        'select an open turn with the original ticket');
      advance(360, blocked);
      expect(car.trips > 0 && car.lane === chosen, 'clear the junction while the obstruction remains');
    },
  },
  {
    name: 'traffic (#165): connected right-hand lanes, junction paths and pedestrian stop lines',
    run: (h) => {
      const { lanes }: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(h.sim.city);
      expect(lanes.length >= 100 && lanes.some(l => l.stops.length), 'expected both downtown grids and stops');
      for (const [i, lane] of lanes.entries()) {
        const road = h.sim.city.roads.find(r => r.id === lane.roadId)!;
        const { start: a, end: b } = lane;
        const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
        expect(dx*(a.z-road.z) - dz*(a.x-road.x) > 0, 'lane must keep right');
        for (const { next, control: c } of lane.exits) {
          const { start: q, end: r } = lanes[next];
          expect((c.x-b.x)*dx + (c.z-b.z)*dz > 0 && (q.x-c.x)*(r.x-q.x) + (q.z-c.z)*(r.z-q.z) > 0,
            'each turn must enter and leave the junction going forward');
        }
        for (const stop of lane.stops) {
          const { strip, roadId } = crossings[stop.crossing - 1];
          const x = a.x + dx*stop.distance/len, z = a.z + dz*stop.distance/len;
          expect(roadId === road.id && (dx ? (x-strip.x0)*dx <= 0 && (x-strip.x1)*dx <= 0
            : (z-strip.z0)*dz <= 0 && (z-strip.z1)*dz <= 0), 'stop before the crossing');
        }
        const reached = new Set([i]);
        for (const id of reached) {
          const { adjacent, exits } = lanes[id];
          if (adjacent !== undefined) reached.add(adjacent);
          for (const exit of exits) reached.add(exit.next);
        }
        expect(reached.size === lanes.length, `lane ${i} trapped in a component of ${reached.size}`);
      }
    },
  },
  {
    name: 'pedestrians (#248): mainland districts, bridge shoulders and road clearance',
    run: (h) => {
      const city = h.sim.city;
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const { fraction, missing, islands, main } = navCoverage(city, data);
      expect(fraction >= 0.95 && !missing.length, `coverage ${fraction}, missing ${missing}`);
      expect(islands.map((d) => d.id).sort().join() === 'rocky_island,smugglers_cay', 'only offshore islands excluded');
      const { keep } = streetLayout(city);
      const crossings = pedestrianCrossings(city);
      const bridges = city.bridges.filter((b) => b.kind === 'city_exit');
      for (const [id, length, region, crossing, , cm] of data.runs) {
        for (let i = 0; i < length; i++) {
          const { x, z } = centre(data.width, id + i);
          if (keep.inRoad(x, z)) {
            const strip = crossings[crossing - 1]?.strip;
            expect(strip && x >= strip.x0 && x <= strip.x1 && z >= strip.z0 && z <= strip.z1,
              `road cell outside crossing at ${x}, ${z}`);
          }
          if (keep.inCanal(z, 0)) {
            expect(region === main[0] && bridges.some((b) => Math.abs(z - b.z) <= b.widthZ / 2 &&
              Math.abs(Math.abs(x - b.x) - (b.lengthX / 2 - 1.75)) < 0.8 && cm === b.topY * 100),
              `unsupported or isolated canal cell at ${x}, ${z}`);
          }
        }
      }
      const nav = gridProvider(data);
      for (const b of bridges) for (const side of [-1, 1]) {
        const x = b.x + side * (b.lengthX / 2 - 1.75);
        const trip = nav.requestPath({ x, y: b.topY, z: city.canalMinZ - 1 }, { x, y: b.topY, z: city.canalMaxZ + 1 });
        let result = trip.next();
        while (!result.done) result = trip.next();
        expect(result.value && result.value.every((p) => Math.abs(p.x - x) < 1), `broken shoulder at ${b.id}`);
      }
    },
  },
  {
    name: 'pedestrians (#244): baked paths stay on crossings, reject disconnected trips and detect stale maps',
    run: (h) => {
      const city = h.sim.city;
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const nav = gridProvider(data);
      const path = (a: Vec3, b: Vec3) => {
        const query = nav.requestPath(a, b);
        let result = query.next();
        while (!result.done) result = query.next();
        return result.value;
      };
      const crossings = pedestrianCrossings(city);
      for (const { from, to, roadId } of crossings) {
        const a = nav.nearestWalkable({ ...from, y: 0 }, 0.6)!;
        const b = nav.nearestWalkable({ ...to, y: 0 }, 0.6)!;
        const route = a && b && path(a, b);
        expect(route && route.length > 1, `no path across ${roadId}`);
        let crossed = false;
        for (let j = 1; j < route!.length; j++) {
          const p = route![j - 1], q = route![j];
          const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) * 8);
          for (let k = 0; k <= n; k++) {
            const x = p.x + (q.x - p.x) * k / n, z = p.z + (q.z - p.z) * k / n;
            expect(nav.isWalkable(x, z), `route leaves walkable cells at ${roadId}`);
            if (streetLayout(city).keep.inRoad(x, z)) {
              const strip = crossings[(nav.crossingAt(x, z) ?? 0) - 1]?.strip;
              expect(strip && x >= strip.x0 && x <= strip.x1 && z >= strip.z0 && z <= strip.z1,
                `jaywalking at ${roadId} (${x}, ${z})`);
              crossed = true;
            }
          }
        }
        expect(crossed, `missing crossing on ${roadId}`);
      }
      const start = centre(data.width, data.runs[0][0]);
      const isolated = data.runs.find((run) => run[2] !== data.runs[0][2]);
      if (isolated) expect(!path(start, centre(data.width, isolated[0])), 'cannot route between islands');
      const goal = nav.randomReachablePoint(start, 0, Infinity, () => 0);
      expect(goal && path(start, goal), 'wandering must choose a reachable goal');
      expect(navHash({ ...city, roads: city.roads.slice(1) }) !== data.hash, 'removing a road must invalidate the bake');
    },
  },
  {
    name: 'pedestrians (#162): crossings join dry sidewalk ends across one paved road, with clear landings',
    run: (h) => {
      const city = h.sim.city;
      const { crosswalks, sidewalkRuns, keep, props } = streetLayout(city);
      expect(crosswalks.length > 0, 'Harbor City needs crossings');
      expect(JSON.stringify(crosswalks) === JSON.stringify(streetLayout({ ...city, buildings: [...city.buildings] }).crosswalks),
        'rebuilding the same city should produce the same crossings');
      const ends = sidewalkRuns.flatMap(({ road, side, a, b }) => {
        const ns = road.orientation === 'ns';
        const offset = side * ((ns ? road.width : road.depth) + SIDEWALK_W) / 2;
        return [a, b].map((t) => ({ x: road.x + (ns ? offset : t), z: road.z + (ns ? t : offset) }));
      });
      const axes = new Set<string>();
      const solids = props.map(propColliderBox);
      for (const { roadId, from, to, strip } of crosswalks) {
        const road = city.roads.find((r) => r.id === roadId)!;
        axes.add(road.orientation);
        expect(road.surface !== 'dirt' && road.shape !== 'circle' && !city.landingStrips?.some((r) => r.id === roadId),
          `invalid crossing road ${roadId}`);
        for (const p of [from, to]) {
          expect(!keep.inRoad(p.x, p.z) && ends.some((e) => e.x === p.x && e.z === p.z),
            `missing sidewalk landing at ${roadId}`);
        }
        expect(road.orientation === 'ns'
          ? from.x < strip.x0 && to.x > strip.x1 && strip.x1 - strip.x0 === road.width
          : from.z < strip.z0 && to.z > strip.z1 && strip.z1 - strip.z0 === road.depth,
          `crossing must span the full road at ${roadId}`);
        const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) * 2);
        for (let i = 0; i <= steps; i++) {
          const x = from.x + (to.x - from.x) * i / steps;
          const z = from.z + (to.z - from.z) * i / steps;
          expect(!querySupportSurface(city, x, z, 0).isWater, `wet crossing at ${roadId}`);
          expect(!city.roads.some((r) => r !== road && isInsideRoad(r, x, z)), `second road at ${roadId}`);
          expect(!solids.some((box) => box && x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ),
            `street furniture blocks ${roadId}`);
        }
      }
      expect(axes.has('ns') && axes.has('ew'), 'crossings must serve both road orientations');
    },
  },
  {
    name: 'prop library: the street layout is deterministic, every solid prop can be drawn, none stands in a road or building',
    run: (h) => {
      const city = h.sim.city;
      const props = streetLayout(city).props;
      expect(props.length > 100, `expected a dressed town, got ${props.length} props`);
      // a fresh copy of the city lays out the same props (same ids, same spots) for every player
      // (the layout cache is keyed on the buildings array, so that has to be a copy too)
      const again = streetLayout({ ...city, buildings: [...city.buildings] });
      expect(again.props.length === props.length && again.props.every((p, i) => p.id === props[i].id && p.x === props[i].x && p.z === props[i].z), 'the street layout should be identical on every build');
      for (const p of props) {
        const asset = PROP_ASSETS[p.asset];
        const drawn = p.asset === 'street_lamp' || p.asset === 'litter' || Boolean(PROP_PARTS[p.asset]?.length);
        expect(drawn, `${p.id}: asset ${p.asset} has no parts to draw it`);
        const box = propColliderBox(p);
        expect(Boolean(box) === Boolean(asset.collider), `${p.id}: collider box should exist exactly when the asset has a collider`);
        if (!box || p.asset === 'street_lamp') continue; // lamps stand at the kerb edge by design
        const cx = (box.minX + box.maxX) / 2;
        const cz = (box.minZ + box.maxZ) / 2;
        const inRoad = city.roads.some((r) => Math.abs(cx - r.x) < r.width / 2 && Math.abs(cz - r.z) < r.depth / 2);
        const inBuilding = city.buildings.some((b) => Math.abs(cx - b.x) < b.width / 2 && Math.abs(cz - b.z) < b.depth / 2);
        expect(!inRoad && !inBuilding, `${p.id} (${p.asset}) stands in a ${inRoad ? 'road' : 'building'} at ${cx.toFixed(1)},${cz.toFixed(1)}`);
      }
      // no solid prop in front of a door: once props collide, that would block the entrance
      const doorways = streetLayout(city).doorways;
      expect(doorways.some((d) => city.buildings.find((b) => b.id === d.buildingId)?.interior), 'walk-in buildings should have doorways too');
      for (const d of doorways) {
        const blocking = props.find((p) => p.asset !== 'street_lamp' && PROP_ASSETS[p.asset].collider && Math.hypot(p.x - d.x, p.z - d.z) < d.r);
        expect(!blocking, `${blocking?.id} (${blocking?.asset}) stands in front of the door of ${d.buildingId}`);
      }
    },
  },
  {
    name: 'prop physics: a car breaks a street lamp loose, it topples and comes to rest lying on the ground, and stands back up later',
    run: (h) => {
      const { prop, dir } = kerbProp(h, 'street_lamp');
      const body = h.sim.props.bodies.find((b) => b.id === prop.id)!;
      const v = h.sim.getLocalVehicle()!;
      v.pos = { x: prop.x + dir * 7, y: 0, z: prop.z };
      v.yaw = Math.atan2(-dir, 0);
      v.vel = { x: -dir * 12, y: 0, z: 0 };
      let before = 12;
      let after = 0;
      for (let t = 0; t < 60 && !body.knockedUntil; t++) {
        before = Math.hypot(v.vel.x, v.vel.z);
        h.wait(1 / 60);
        after = Math.hypot(v.vel.x, v.vel.z);
      }
      expect(body.knockedUntil > 0, `the car should knock ${prop.id} over`);
      expect(after >= before * 0.88, `knocking a lamp should cost little speed (${before.toFixed(1)} -> ${after.toFixed(1)} m/s)`);
      expect(!h.sim.props.solid().includes(body.box), 'a knocked-over lamp should not block anything');
      // it flies as a rigid body: topples, lands and settles lying down, never through the ground
      let deepest = 0;
      for (let t = 0; t < 8 * 60 && !body.rigid!.asleep; t++) {
        h.wait(1 / 60);
        for (const c of corners(body.rigid!)) deepest = Math.max(deepest, querySupportSurface(h.sim.city, c.x, c.z, c.y).y - c.y);
      }
      const lamp = body.rigid!;
      expect(lamp.asleep, 'the lamp should come to rest within 8 s');
      expect(lamp.pos.y < 1, `the lamp should end up lying down (its middle is ${lamp.pos.y.toFixed(2)} m up)`);
      expect(deepest < 0.05, `the lamp sank ${deepest.toFixed(2)} m into the ground`);
      const away = h.sim.city.spawns[0];
      h.cheatTeleport(away.x, away.z, away.baseY);
      h.wait(RESPAWN_SEC + 1);
      expect(body.knockedUntil === 0 && h.sim.props.solid().includes(body.box), 'the lamp should stand back up once its time is up');
    },
  },
  {
    name: 'prop collision: a rotated car still clips a booth beyond half its length',
    run: (h) => {
      const field = h.sim.props;
      const booth = field.bodies.find(b => b.asset === 'phone_booth')!;
      field.bodies.splice(0, field.bodies.length, booth);
      const { minX, minZ, maxZ, minY } = booth.box;
      // At this angle the front right corner extends sqrt(5) metres along X.
      const car = {
        width: 2, length: 4, height: 1.5, mass: 1, yaw: Math.atan2(2, 1),
        pos: { x: minX - 2.2, z: (minZ + maxZ) / 2, y: minY },
        vel: { x: 1, y: 0, z: 0 },
      };
      field.blockVehicles([car]);
      expect(Math.abs(car.pos.x - (minX - Math.sqrt(5))) < 1e-6, 'resolve the rotated corner exactly');
    },
  },
  {
    name: 'prop collision: a phone booth stops a car (rigid props are never knocked over)',
    run: (h) => {
      const { prop, dir } = kerbProp(h, 'phone_booth');
      const body = h.sim.props.bodies.find((b) => b.id === prop.id)!;
      const v = h.sim.getLocalVehicle()!;
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      v.pos = { x: prop.x + dir * 6, y: 0, z: prop.z };
      v.yaw = Math.atan2(-dir, 0);
      v.vel = { x: -dir * 5, y: 0, z: 0 };
      h.hold({ throttle: 0.4 }, 3);
      const gap = Math.abs(v.pos.x - prop.x) - (spec.length / 2 + (body.box.maxX - body.box.minX) / 2);
      expect(body.knockedUntil === 0, 'a phone booth should never be knocked over');
      expect(gap > -0.1, `the car should stop at the booth, not drive into it (overlap ${(-gap).toFixed(2)} m)`);
    },
  },
  {
    name: 'prop collision: a bench blocks the player on foot',
    run: (h) => {
      h.press('enter_exit');
      const { prop, dir } = kerbProp(h, 'bench');
      const body = h.sim.props.bodies.find((b) => b.id === prop.id)!;
      // walk along the sidewalk (out of the traffic) into the end of the bench
      h.cheatTeleport(prop.x, body.box.minZ - 3, prop.y);
      const me = h.sim.getLocalAgent();
      me.yaw = 0;
      h.hold({ throttle: 1 }, 2);
      const into = me.pos.z - body.box.minZ;
      expect(into < 0, `the player should stop at the bench, not walk through it (${into.toFixed(2)} m in)`);
    },
  },
  {
    name: 'hideout systems (#217): visit-to-purchase Tier 3 hideout, place items persistently, store & retrieve in Secret Hidden Room',
    run: (h) => {
      const shed = h.sim.city.buildings.find((b) => b.id === 'salvage_shed_unit_1');
      expect(shed?.interior?.role === 'hideout', 'Tier 3 salvage_shed_unit_1 hideout missing');
      h.press('enter_exit'); // step out on foot
      // Away from the doorway keypad inside an unowned hideout, [E] must NOT accidentally buy it
      h.cheatCash(50000, 0);
      h.cheatTeleport(shed!.x, shed!.z, 0);
      h.wait(0.1);
      expect(h.observe().player.inside === shed!.id, `expected inside ${shed!.id}, got ${h.observe().player.inside}`);
      h.press('interact');
      expect(!h.sim.career.ownedHideoutIds.includes(shed!.id), 'pressing [E] away from doorway keypad must not buy hideout');

      // Step to the doorway For Sale Keypad: [E] opens the listing; [E] again buys
      const keypadPos = getHideoutKeypadWorldPos(shed!);
      h.cheatCash(1000, 0);
      h.cheatTeleport(keypadPos.x, keypadPos.z, 0);
      h.wait(0.1);
      const buyPrompt = h.observe().prompt ?? '';
      expect(
        buyPrompt.includes('For sale') && buyPrompt.includes('$42,000'),
        `expected a For Sale Keypad prompt, got "${buyPrompt}"`
      );
      // 1st [E] opens the listing (does not purchase yet), and a double tap doesn't buy either
      h.press('interact');
      expect(!h.sim.career.ownedHideoutIds.includes(shed!.id), '1st [E] should only open the listing');
      expect(h.sim.getSnapshot().screen?.listing?.tier === 3, 'the listing should show the tier');
      // [E] without enough Clean Cash -> purchase refused
      h.use();
      expect(!h.sim.career.ownedHideoutIds.includes(shed!.id), 'should not own hideout without funds');
      // With the Clean Cash, [E] completes the purchase (single-hideout rule) and unlocks Tier 3
      h.cheatCash(50000, 0);
      h.use();
      expect(
        h.sim.career.ownedHideoutIds.length === 1 && h.sim.career.ownedHideoutIds[0] === shed!.id,
        `expected single-hideout ownership [${shed!.id}], got ${JSON.stringify(h.sim.career.ownedHideoutIds)}`
      );
      expect(h.sim.career.realEstateTier === 3, `expected Tier 3, got ${h.sim.career.realEstateTier}`);
      expect(h.sim.career.activeHideoutId === shed!.id, 'activeHideoutId should switch to purchased hideout');

      // Cannot purchase another player's starter bay or a hideout claimed by a remote peer
      const otherBay = h.sim.city.buildings.find((b) => b.garageBayNumber === 2);
      expect(otherBay, 'Bay 2 missing');
      const otherBayKp = getHideoutKeypadWorldPos(otherBay!);
      h.cheatTeleport(otherBayKp.x, otherBayKp.z, 0);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('owned by'), `expected other crew bay prompt, got "${h.observe().prompt}"`);
      h.use();
      h.screen('close');
      expect(h.sim.career.activeHideoutId === shed!.id, 'must not be able to purchase another crew bay');

      const peerHideout = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      h.sim.roomSync.peers.set('peer_alex', {
        peerId: 'peer_alex',
        name: 'Alex',
        archetype: 'sedan',
        bayIndex: 2,
        activeHideoutId: peerHideout.id,
        inVehicle: false,
        pos: { x: peerHideout.x, y: 0, z: peerHideout.z },
        yaw: 0,
        pitch: 0,
        roll: 0,
        speed: 0,
        heldItemLabel: null,
        heat: 0,
        ts: Date.now(),
      });
      const peerKp = getHideoutKeypadWorldPos(peerHideout);
      h.cheatTeleport(peerKp.x, peerKp.z, 0);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('owned by Alex'), `expected peer-owned prompt, got "${h.observe().prompt}"`);
      h.use();
      h.screen('close');
      expect(h.sim.career.activeHideoutId === shed!.id, 'must not be able to purchase a remote peer hideout');
      h.sim.roomSync.peers.delete('peer_alex');

      // Return to our owned Tier 3 hideout to test item placement & Secret Hidden Room storage
      h.cheatTeleport(shed!.x, shed!.z, 0);
      h.wait(0.1);

      // Place a physical item inside the owned hideout via [Q] -> persists in career.placedHideoutItems
      const me = h.sim.getLocalAgent();
      const stashCrate = createItem('cyber_stash', { ...me.pos });
      expect(giveItemToAgent(me, stashCrate), 'failed to give cyber_stash to player');
      h.sim.items.push(stashCrate);
      me.activeSlot = me.slots.indexOf(stashCrate.id);
      h.press('drop');
      expect(
        h.sim.career.placedHideoutItems.some((p) => p.hideoutId === shed!.id && p.kind === 'cyber_stash'),
        `expected placedHideoutItems to persist cyber_stash in ${shed!.id}`
      );
      // Pick the placed item back up -> removed from placedHideoutItems
      h.cheatTeleport(stashCrate.pos.x, stashCrate.pos.z, 0);
      h.wait(0.1);
      h.press('interact');
      expect(h.sim.career.placedHideoutItems.every(i => i.kind === 'laptop'), 'picking up placed item should clear it from placedHideoutItems');

      // Store an illicit item in the Tier 3 Secret Hidden Room -> raid-proof, then take it back out there
      const hiddenBefore = h.sim.career.hiddenItems.length;
      const roomPos = getHideoutStorageWorldPos(shed!);
      h.cheatTeleport(roomPos.x, roomPos.z, 0);
      h.wait(0.1);
      h.use();
      expect(
        h.sim.career.hiddenItems.length === hiddenBefore + 1 && h.sim.career.hiddenItems.at(-1)?.hideoutId === shed!.id,
        'expected cyber_stash stored in Tier 3 Secret Hidden Room'
      );
      h.press('interact');
      expect(h.sim.career.hiddenItems.length === hiddenBefore + 1, 'another [E] must not take it straight back out');
      h.screen('take_item', String(hiddenBefore));
      h.screen('close');
      expect(h.sim.career.hiddenItems.length === hiddenBefore, 'the Secret Hidden Room should give the item back');

      const career = h.sim.career;
      const starter = h.sim.city.buildings.find((b) => b.garageBayNumber === career.bayIndex)!;
      career.hiddenItems = Array.from({ length: 3 }, () => ({
        kind: 'cyber_stash' as const, value: 9500, hideoutId: shed!.id,
      }));
      const before = JSON.stringify(career);
      const blocked = purchaseHideout(career, starter);
      expect(!blocked.ok && blocked.msg.includes('Retrieve 1 hidden item') && JSON.stringify(career) === before,
        'an over-capacity move must leave ownership, cash and storage unchanged');
      career.hiddenItems.pop();
      expect(purchaseHideout(career, starter).ok && career.moving?.some(p => p.hidden.length === 2),
        'a move at exact capacity should pack both items');
      // Regression (#218 review): moving to a lower-tier hideout never lowers paid realEstateTier
      expect(career.realEstateTier === 3, `expected realEstateTier to stay 3 after moving back, got ${career.realEstateTier}`);

      // Regression (#218 review): own starter bay keypad is never offered For Sale after moving away
      const motel1 = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
      career.cleanCash += 50000;
      expect(purchaseHideout(career, motel1).ok, 'should be able to buy motel_annex_unit_1');
      expect(career.realEstateTier === 3, 'buying Tier 2 motel while at Tier 3 must keep Tier 3');
      const starterKp = getHideoutKeypadWorldPos(starter);
      h.cheatTeleport(starterKp.x, starterKp.z, 0);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('not for sale'), `own starter bay must not be offered For Sale, got "${h.observe().prompt}"`);

      // Regression (#218 review): a remote peer on hideout-area bay 9 (motel_annex_unit_1) blocks buying even without activeHideoutId
      const motel2 = h.sim.city.buildings.find((b) => b.id === 'motel_annex_unit_2')!;
      h.sim.roomSync.peers.set('peer_bay10', {
        peerId: 'peer_bay10',
        name: 'BayTenPeer',
        archetype: 'sedan',
        bayIndex: 10,
        inVehicle: false,
        pos: { x: motel2.x, y: 0, z: motel2.z },
        yaw: 0, pitch: 0, roll: 0, speed: 0,
        heldItemLabel: null, heat: 0, ts: Date.now(),
      });
      const motel2Kp = getHideoutKeypadWorldPos(motel2);
      h.cheatTeleport(motel2Kp.x, motel2Kp.z, 0);
      h.wait(0.1);
      expect(h.observe().prompt?.includes('owned by BayTenPeer'), `expected bay-10 home unit reserved for peer, got "${h.observe().prompt}"`);
      h.sim.roomSync.peers.delete('peer_bay10');

      // Regression (#218 review): dropping the starter sidearm inside your hideout must not duplicate it on reload
      h.cheatTeleport(motel1.x, motel1.z, 0);
      h.wait(0.1);
      const agent = h.sim.getLocalAgent();
      const pistol = h.sim.items.find((i) => i.kind === 'sidearm' && i.holderId === agent.id);
      if (pistol) {
        agent.activeSlot = agent.slots.indexOf(pistol.id);
        h.press('drop');
        expect(
          !h.sim.career.placedHideoutItems.some((p) => p.kind === 'sidearm'),
          'sidearm must not be persisted in placedHideoutItems'
        );
        h.sim.resetWorld();
        const pistolCount = h.sim.items.filter((i) => i.kind === 'sidearm' && !i.consumed).length;
        expect(pistolCount === 1, `expected exactly 1 starter sidearm after reload, got ${pistolCount}`);
      }

      // Regression (#218 review): saved Bay 1 profile reloaded with preferredBay=3 must honor Bay 3
      const g = globalThis as { localStorage?: Storage };
      const realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const mem = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => mem.get(k) ?? null,
          setItem: (k: string, v: string) => { mem.set(k, v); },
          removeItem: (k: string) => { mem.delete(k); },
          clear: () => { mem.clear(); },
          key: (i: number) => Array.from(mem.keys())[i] ?? null,
          get length() { return mem.size; },
        },
      });
      try {
        const sim1 = new GameSimulation('bay-picker-test', undefined, HARBOR_CITY, 'bay_picker_prof', 1);
        expect(sim1.career.activeHideoutId === 'bldg_hideout_bay1', 'bay 1 save should own bldg_hideout_bay1');
        sim1.dispose();
        const sim3 = new GameSimulation('bay-picker-test', undefined, HARBOR_CITY, 'bay_picker_prof', 3);
        expect(
          sim3.career.bayIndex === 3 &&
          sim3.career.activeHideoutId === 'bldg_hideout_bay3' &&
          sim3.city.placements.hideout?.siteId === 'bldg_hideout_bay3',
          `preferredBay=3 should own bldg_hideout_bay3, got bay=${sim3.career.bayIndex}, active=${sim3.career.activeHideoutId}, placement=${sim3.city.placements.hideout?.siteId}`
        );
        sim3.dispose();
      } finally {
        if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
        else delete g.localStorage;
      }
    },
  },
  {
    name: 'hideout placement mode (#220): stow equipment to Placeable Inventory (reject illicit loot), snap/rotate ghost with 3m cooler ring, confirm & block non-owner',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      const home = h.sim.city.buildings.find((b) => b.id === h.sim.career.activeHideoutId);
      const preview = () => h.sim.placementPreview;
      const pinv = () => h.sim.career.placeableInventory;
      expect(!!home && home.interior?.role === 'hideout', 'starter hideout missing');

      // Step out on foot inside owned starter hideout
      h.press('enter_exit');
      h.cheatTeleport(home!.x, home!.z, home!.baseY, 0);
      h.wait(0.1);

      // Illicit loot (e.g. cyber_stash) must NOT be stowable in Placeable Inventory (cannot bypass Hidden Storage)
      const illicitId = h.cheatGiveItem('cyber_stash');
      expect(!!illicitId, 'failed to give cyber_stash');
      me.activeSlot = me.slots.indexOf(illicitId);
      expect(!h.sim.hideoutStowHeldItem(), 'illicit loot must be rejected from Placeable Inventory');
      expect(pinv().length === 0, 'placeableInventory must remain empty after rejecting illicit loot');
      // Drop the illicit crate to free slot, then stow a Power Cooler (allowed equipment)
      h.press('drop');

      // Give a Power Cooler, stow it into Placeable Inventory
      const coolerId = h.cheatGiveItem('power_cooler');
      expect(!!coolerId, 'failed to give power_cooler');
      me.activeSlot = me.slots.indexOf(coolerId);
      expect(h.sim.hideoutStowHeldItem(), 'stow should succeed inside owned hideout');
      expect(pinv().length === 1 && pinv()[0].kind === 'power_cooler', 'cooler should be in placeableInventory');

      // Enter Placement Mode from Placeable Inventory -> 3m cooler range ring + soft snap active
      expect(h.sim.hideoutTogglePlacementMode(), 'placement mode should start from placeableInventory');
      expect(preview()?.active === true && preview()?.rangeRadiusM === 3.0, 'Power Cooler preview must show 3m range ring');

      // Rotate 45 deg with [R] (recover) and toggle snap with [G] (drop)
      const yawBefore = preview()!.yaw;
      h.press('recover');
      expect(Math.abs(preview()!.yaw - yawBefore) > 0.5, '[R] should rotate placement preview by 45 deg');
      expect(preview()!.snapEnabled === true, 'soft snap should default to ON');
      h.press('drop');
      expect(preview()!.snapEnabled === false, '[G] should toggle to FREE placement');
      h.press('drop');
      expect(preview()!.snapEnabled === true, '[G] again should re-enable SNAP');

      // Confirm placement with [E] -> item leaves placeableInventory, lands in placedHideoutItems & world
      h.press('interact');
      expect(preview() === null, 'placement preview should close after confirming');
      expect(pinv().length === 0, 'placeableInventory should be empty after placing');
      expect(
        h.sim.career.placedHideoutItems.some((p) => p.hideoutId === home!.id && p.kind === 'power_cooler'),
        'placed Power Cooler must persist in placedHideoutItems'
      );

      // Non-owner guard: stepping into an unowned hideout blocks Placement Mode
      const other = h.sim.city.buildings.find((b) => b.interior?.role === 'hideout' && b.id !== home!.id);
      expect(!!other, 'expected another hideout building on map');
      h.cheatTeleport(other!.x, other!.z, other!.baseY, 0);
      h.wait(0.1);
      h.sim.career.placeableInventory.push({ id: 'pinv_test_guard', kind: 'power_cooler', value: 3200 });
      expect(!h.sim.hideoutTogglePlacementMode(), 'Placement Mode must be blocked inside unowned hideouts');
      expect(h.sim.placementPreview === null, 'preview must remain null inside unowned hideout');
    },
  },
  {
    name: 'Power Cooler (#427): only installed fans with spare power run',
    run: h => {
      const c = h.sim.career;
      const printer = placePrinter(h, 'printer_medium', 'floor_3');
      c.placedHideoutItems.push({ ...printer, printer: undefined, id: 'fan', kind: 'power_cooler' });
      c.powerCapacity = 2;
      expect(!coolerPowered(c, 'fan'), 'no power after printer');
      c.powerCapacity = 1;
      expect(coolerPowered(c, 'fan'), 'skip oversize printer');
      expect(!coolerPowered(c, null) && !coolerPowered(c, 'missing'), 'loose or removed cooler');
    },
  },
  {
    name: 'printers: buy, place, print to the Daily Max, and again after day rollover',
    run: (h) => {
      const c = h.sim.career;
      const hideout = enterHideout(h);
      c.bankCash = 0;
      c.cleanCash = 100;
      deliverFixture(h.sim, `printer_small`);
      expect(c.placeableInventory.length === 0 && c.cleanCash === 100, 'a printer you cannot afford must not be sold');
      const placed = placePrinter(h, 'printer_small', 'floor_3');
      expect(c.cleanCash === 100, `a Small should cost exactly $1,500, left ${c.cleanCash}`);
      const clock = c.dayTimeSec;
      h.wait(180);
      expect(c.dayTimeSec === clock, 'the day clock should stay stopped at the hideout');
      expect(Math.abs(placed.printer!.stored - 500) < 5, `half a day should print about $500, got ${placed.printer!.stored}`);
      h.wait(185);
      expect(Math.round(placed.printer!.stored) === 1000 && placed.printer!.status === 'daily_max', `should stop at $1,000: ${JSON.stringify(placed.printer)}`);
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('Daily Max')), 'the Daily Max should be announced');
      rollClock(h);
      h.wait(5);
      expect(Math.round(placed.printer!.stored) === 1000, 'uncollected cash blocks more printing after rollover');
      facePrinterSlot(h, hideout, 'floor_3');
      h.use();
      h.wait(36);
      expect(placed.printer!.stored > 90 && placed.printer!.stored < 115, `should print again once emptied on a new day, got ${placed.printer!.stored}`);
      // away from your own hideout the shop is shut
      h.cheatTeleport(hideout.x, hideout.z + 60, 0);
      c.cleanCash = 50000;
      h.sim.placeOrder('printer_small');
      h.wait(0.1);
      expect(!c.order && c.placeableInventory.length === 0 && c.cleanCash === 50000, 'printers must only sell inside your own hideout');
    },
  },
  {
    name: 'printers: over the Power Limit stays off until power frees up, and Medium and Huge stay off the bench',
    run: (h) => {
      placePrinter(h, 'printer_medium', 'floor_1');
      const second = placePrinter(h, 'printer_medium', 'floor_3');
      const small = placePrinter(h, 'printer_small', 'floor_4');
      h.wait(10);
      expect(h.sim.career.powerUsed === 4 && small.printer!.status !== 'printing' && small.printer!.stored === 0, `4/4 power is taken: ${JSON.stringify(small.printer)}`);
      expect(second.printer!.stored > 0, 'the second Medium fits and should print');
      facePrinterSlot(h, enterHideout(h), 'floor_3');
      pickUpPrinter(h);
      h.wait(10);
      const after = small.printer!.status as string;
      expect(after === 'printing' && small.printer!.stored > 0, 'the Small should start once a Medium is picked up');
      // a floor-only printer never snaps onto the workbench
      const home = enterHideout(h);
      const bench = getHideoutPlacementSlots(home).find((x) => x.id === 'bench_2')!;
      h.sim.career.cleanCash = 40000;
      deliverFixture(h.sim, `printer_huge`);
      h.cheatTeleport(bench.x - 2.2, bench.z, home.baseY, Math.PI / 2);
      h.sim.hideoutStartPlacementFromInventory(h.sim.career.placeableInventory.at(-1)!.id);
      expect(!h.sim.placementPreview!.snappedSlotLabel?.includes('Workbench'), 'a Huge printer must not snap to the workbench');
    },
  },
  {
    name: 'printers: [E] opens it and [E] again collects; picking it up is its own button',
    run: (h) => {
      const c = h.sim.career;
      const dirty = () => c.dirtyCash;
      const home = enterHideout(h);
      const placed = placePrinter(h, 'printer_small', 'floor_3');
      c.dirtyCash = 0;
      placed.printer!.stored = 600.5;
      placed.printer!.printedToday = 1000; // stopped, so the numbers hold still
      h.wait(0.1);
      expect(h.sim.getSnapshot().printerCard?.stored === 600, `card should show $600: ${JSON.stringify(h.sim.getSnapshot().printerCard)}`);
      h.press('interact');
      expect(h.observe().screen?.main?.label === 'Collect $600' && dirty() === 0, `opening it takes nothing: ${JSON.stringify(h.observe().screen)}`);
      h.use();
      expect(dirty() === 600 && c.placedHideoutItems.includes(placed), `[E] should collect $600 and leave it placed, got ${c.dirtyCash}`);

      const held = () => h.sim.items.find((i) => i.kind === 'printer_small' && i.holderId === h.sim.getLocalAgent().id);
      // turning away closes it, and [E] with your back to it never grabs it
      placed.printer!.stored = 400;
      h.sim.getLocalAgent().yaw = Math.PI;
      h.wait(0.1);
      expect(!h.observe().screen, 'turning away should close the screen');
      h.press('interact');
      expect(!held() && dirty() === 600 && placed.printer!.stored === 400, 'nothing happens while facing away');

      // holding [E] is just a press
      facePrinterSlot(h, home, 'floor_3');
      holdInteract(h, 1.5);
      expect(h.observe().screen?.id === 'printer' && !held() && placed.printer!.stored === 400, 'holding [E] only opens it');

      // full hands: it stays put
      c.dirtyCash = 0;
      const me = h.sim.getLocalAgent();
      while (me.slots.includes(null)) h.cheatGiveItem('garbage_bag');
      h.screen('pick_up');
      expect(!held() && placed.printer!.stored === 400 && c.dirtyCash === 0, 'full hands should leave the printer and its cash alone');
      for (const id of me.slots) h.sim.items.find((i) => i.id === id)!.consumed = true;
      me.slots = [null, null, null];

      h.screen('pick_up');
      expect(held()?.printer?.stored === 400 && c.dirtyCash === 0, 'it should come along with its cash inside');
      expect(!c.placedHideoutItems.includes(placed) && !h.observe().screen, 'a carried printer is no longer placed, and its screen is gone');
    },
  },
  {
    name: 'printers: [E] uses the one you are aiming at, not the closest one nearby',
    run: (h) => {
      const c = h.sim.career;
      placePrinter(h, 'printer_small', 'floor_3');
      const aimed = c.placedHideoutItems.at(-1)!;
      // a second one nearer to you, 1 m to the side and 1.5 m ahead
      const me = h.sim.getLocalAgent();
      const at = { x: me.pos.x, z: me.pos.z };
      placePrinter(h, 'printer_small', 'floor_4');
      const beside = c.placedHideoutItems.at(-1)!;
      const besideItem = h.sim.items.find((i) => i.placedHideoutItemId === beside.id)!;
      const stored = () => [aimed, beside].map((p) => p.printer!.stored).join();
      for (const side of [1, -1]) {
        beside.x = besideItem.pos.x = at.x + side;
        beside.z = besideItem.pos.z = at.z + 1.5;
        for (const p of [aimed, beside]) Object.assign(p.printer!, { stored: 300, printedToday: 1000 });
        h.cheatTeleport(at.x, at.z, me.pos.y, 0);
        h.use();
        h.screen('close');
        expect(stored() === '0,300', `[E] should empty the one straight ahead (side ${side}): ${stored()}`);
        // turning to the other one picks that one instead
        h.cheatTeleport(at.x, at.z, me.pos.y, Math.atan2(side, 1.5));
        h.use();
        h.screen('close');
        expect(stored() === '0,0', `turning towards the nearer one should use it (side ${side})`);
      }
      // in one line of sight, the nearer wins
      beside.x = besideItem.pos.x = at.x;
      beside.z = besideItem.pos.z = at.z + 1.4;
      for (const p of [aimed, beside]) p.printer!.stored = 300;
      h.cheatTeleport(at.x, at.z, me.pos.y, 0);
      h.use();
      h.screen('close');
      expect(stored() === '300,0', 'with both dead ahead, the nearer one should be used');
      beside.x = besideItem.pos.x = at.x + 1;
      beside.z = besideItem.pos.z = at.z + 1.5;
      h.cheatTeleport(at.x, at.z, me.pos.y, 0);
      pickUpPrinter(h);
      expect(!c.placedHideoutItems.includes(aimed) && c.placedHideoutItems.includes(beside), 'it should pick up the one straight ahead');
    },
  },
  {
    name: 'printers: machines cannot overlap at any rotation, and can stand side by side',
    run: (h) => {
      const c = h.sim.career;
      const home = enterHideout(h);
      const first = placePrinter(h, 'printer_huge', 'floor_3');
      c.cleanCash = 50000;
      deliverFixture(h.sim, `printer_huge`);
      const inv = c.placeableInventory.at(-1)!.id;
      // `across` and `along` are metres from the first machine's centre, sideways and front to back
      const tryAt = (across: number, along: number, turns: number, snap: boolean) => {
        const x = first.x + across * Math.cos(first.yaw) + along * Math.sin(first.yaw);
        const z = first.z - across * Math.sin(first.yaw) + along * Math.cos(first.yaw);
        h.cheatTeleport(x - 2.2 * Math.sin(first.yaw), z - 2.2 * Math.cos(first.yaw), home.baseY, first.yaw);
        expect(h.sim.hideoutStartPlacementFromInventory(inv), 'placement should start');
        if (h.sim.placementPreview!.snapEnabled !== snap) h.sim.hideoutTogglePlacementSnap();
        for (let i = 0; i < turns; i++) h.sim.hideoutRotatePlacement();
        return h.sim.placementPreview!;
      };
      expect(!tryAt(1, 0, 0, false).valid, 'two Huge printers 1 m apart side by side must be blocked');
      expect(!h.sim.hideoutConfirmPlacement() && c.placedHideoutItems.every((p) => !p.printer || p === first), 'a blocked spot must not place it');
      expect(!tryAt(2, 0, 0, false).valid, 'still overlapping at 2 m');
      expect(tryAt(0, 1.3, 0, false).valid, 'back to back with clearance should fit');
      expect(!tryAt(0, 1.3, 2, false).valid, 'turned a quarter, the same spot overlaps');
      expect(!tryAt(0, 1.3, 1, false).valid, 'turned an eighth, the same spot overlaps');
      const snapped = tryAt(0, 0.2, 0, true);
      expect(snapped.snappedSlotLabel === null && !snapped.valid, `the slot under the first machine must not be offered: ${snapped.snappedSlotLabel}`);
      tryAt(0, 1.3, 0, false);
      expect(h.sim.hideoutConfirmPlacement() && c.placedHideoutItems.some((p) => p.printer && p !== first), 'back to back should place');
      // small ones only need their own width: shoulder to shoulder is fine, closer is not
      const spare = new AgentHarness({});
      const s = spare.sim.career;
      const bay = enterHideout(spare);
      const one = placePrinter(spare, 'printer_small', 'floor_3');
      s.cleanCash = 5000;
      deliverFixture(spare.sim, `printer_small`);
      for (const [gap, ok] of [[0.5, false], [0.7, true]] as const) {
        spare.cheatTeleport(one.x + gap * Math.cos(one.yaw) - 2.2 * Math.sin(one.yaw), one.z - gap * Math.sin(one.yaw) - 2.2 * Math.cos(one.yaw), bay.baseY, one.yaw);
        spare.sim.hideoutStartPlacementFromInventory(s.placeableInventory.at(-1)!.id);
        if (spare.sim.placementPreview!.snapEnabled) spare.sim.hideoutTogglePlacementSnap();
        expect(spare.sim.placementPreview!.valid === ok, `Small printers ${gap} m apart should ${ok ? 'fit' : 'be blocked'}`);
      }
    },
  },
  {
    name: 'storefront (#310): laptop only, delayed pickup, then unpack the tool at home',
    run: (h) => {
      const sim = h.sim, c = sim.career;
      c.cleanCash = 12000;
      sim.placeOrder('drill');
      expect(!c.order && c.cleanCash === 12000, 'cannot order while driving');
      const home = enterHideout(h);
      sim.placeOrder('drill');
      expect(!c.order && c.cleanCash === 12000, 'cannot order across the room');
      h.cheatStation('laptop');
      h.screen('order', 'drill');
      const order = () => sim.career.order;
      expect(order()?.product === 'drill' && Number(c.cleanCash) === 5500 && !c.utilityBelt.drill, 'pay once without instant gear');
      h.screen('order', 'jammer');
      expect(order()?.product === 'drill' && Number(c.cleanCash) === 5500, 'no double spending');
      const drop = resolveCityPlacementVec3(sim.city, 'drop_chrome');
      expect(c.pinnedWaypoint?.x === drop.x && c.pinnedWaypoint.z === drop.z, 'GPS should lead to the alley');
      h.cheatTeleport(drop.x, drop.z, drop.y);
      h.press('interact');
      expect(!order()?.carrier, 'cannot collect early');
      h.wait(16);
      h.press('interact');
      expect(order()?.carrier === sim.getLocalAgent().id && !c.utilityBelt.drill, 'parcel should travel with the player');
      h.cheatTeleport(home.x, home.z, home.baseY);
      h.press('interact');
      expect(!order() && c.utilityBelt.drill && !c.pinnedWaypoint, 'unpack once at home');
    },
  },
  {
    name: 'storefront (#310): carry flat-packed printers home to both dock-only compounds',
    run: h => {
      const sim = h.sim, c = sim.career;
      const desk = sim.laptopStatus().placed!;
      c.cleanCash = 50000;
      for (const id of ['cay_sheds_unit_1', 'rocky_bunkers_unit_1']) {
        c.activeHideoutId = desk.hideoutId = id;
        const home = enterHideout(h);
        Object.assign(desk, { x: home.x, z: home.z, y: home.baseY });
        h.cheatStation('laptop');
        h.screen('order', 'printer_small');
        expect(c.order && !c.order.bulky, 'island order requires a truck');
        const drop = resolveCityPlacementVec3(sim.city, 'drop_chrome');
        h.cheatTeleport(drop.x, drop.z, drop.y);
        h.wait(16);
        h.press('interact');
        expect(c.order?.carrier === sim.getLocalAgent().id, 'parcel must travel with buyer');
        const before = c.placeableInventory.length;
        enterHideout(h);
        h.press('interact');
        expect(!c.order && c.placeableInventory.length === before + 1, 'island delivery stuck');
      }
    },
  },
  {
    name: 'storefront (#310): a sedan cannot carry a printer and another vehicle cannot finish delivery',
    run: (h) => {
      const sim = h.sim, c = sim.career, me = sim.getLocalAgent();
      const sedan = sim.getLocalVehicle()!;
      const home = enterHideout(h);
      h.cheatStation('laptop');
      h.screen('pack');
      expect(!h.observe().screen, 'packing the laptop should close it');
      sim.placeOrder('printer_small');
      expect(!c.order, 'packed laptop cannot take orders');
      facePrinterSlot(h, home, 'floor_3');
      expect(sim.hideoutStartPlacementFromInventory('desk') && sim.hideoutConfirmPlacement(), 'redeploy laptop');
      h.cheatStation('laptop');
      h.screen('order', 'printer_small');
      h.wait(16);
      const drop = resolveCityPlacementVec3(sim.city, 'drop_chrome');
      const order = () => sim.career.order;
      me.vehicleId = sedan.id;
      sedan.driverId = me.id;
      h.cheatTeleport(drop.x, drop.z, drop.y);
      expect(h.observe().prompt?.includes('van'), 'a sedan should be told to come back with a van');
      h.press('interact');
      expect(order() && !order()?.carrier && !me.vehicleId, 'from the wheel [E] only gets you out');
      sedan.driverId = null;
      me.vehicleId = null;
      collectParcel(h);
      sedan.trunkOpen = true;
      expect(whyNotInTrunk(sim.storeParcel.item()!, sedan), 'the printer should not fit the sedan');
      const vanId = h.cheatGiveVehicle('van');
      const van = sim.vehicles.find(v => v.id === vanId)!;
      loadParcel(h, van);
      me.vehicleId = vanId;
      van.driverId = me.id;
      me.vehicleId = sedan.id;
      expect(!sim.interactOrder(), 'another car cannot claim the parcel');
      me.vehicleId = vanId;
      const bay = resolveCityPlacementVec3(sim.city, 'hideout');
      h.cheatTeleport(bay.x, bay.z, bay.y);
      h.press('interact');
      expect(!order() && c.placeableInventory.some(i => i.kind === 'printer_small'), 'unloaded printer should be placeable');
    },
  },
  {
    name: 'storefront (#310): persist checkout and recover a stranded van load without another charge',
    run: () => withSaves(() => {
      const h = new AgentHarness({ roomId: 'store-save' });
      const sim = h.sim;
      enterHideout(h);
      h.cheatStation('laptop');
      h.screen('order', 'tool_locker');
      h.wait(4);
      const paid = sim.career.cleanCash + sim.career.bankCash;
      sim.resetWorld();
      const c = sim.career;
      expect(c.order?.product === 'tool_locker' && c.order.remaining < 12, 'paid order and elapsed time saved');
      expect(c.placedHideoutItems.filter(p => p.kind === 'laptop').length === 1, 'only one starter desk after reload');
      h.wait(13);
      const me = sim.getLocalAgent();
      sim.getLocalVehicle()!.driverId = null;
      const truck = sim.vehicles.find(v => v.archetype === 'truck')!;
      me.vehicleId = null;
      collectParcel(h);
      loadParcel(h, truck);
      truck.disabled = true;
      h.wait(.1);
      expect(!c.order.carrier && !c.order.remaining && c.cleanCash + c.bankCash === paid, 'parcel returns to drop at no charge');
      h.dispose();
    }),
  },
  {
    name: 'storefront (#310): a bust seizes a carried illicit order',
    run: (h) => {
      const sim = h.sim;
      enterHideout(h);
      h.cheatStation('laptop');
      h.screen('order', 'jammer');
      h.wait(16);
      const drop = resolveCityPlacementVec3(sim.city, 'drop_chrome');
      h.cheatTeleport(drop.x, drop.z, drop.y);
      h.press('interact');
      expect(sim.career.order?.carrier, 'jammer must be in transit');
      const cop = sim.agents.find(a => a.isPolice && a.alive)!;
      h.cheatHeat(1);
      for (let i = 0; i < 12 && sim.career.order; i++) {
        h.cheatTeleport(cop.pos.x + 2, cop.pos.z);
        h.wait(.5);
      }
      expect(!sim.career.order && !sim.career.utilityBelt.jammer, 'confiscated order cannot be redeemed');
      expect(h.observe().events.some(e => e.includes('BUSTED') && e.includes('Jammer')), 'bust receipt names seized order');
    },
  },
  {
    name: 'locker (#309): reject a fourth tool before charging, then swap at a placed locker',
    run: (h) => {
      const sim = h.sim, c = sim.career, me = sim.getLocalAgent();
      c.cleanCash = 20000;
      sim.placeOrder('tool_locker');
      expect(!c.placeableInventory.length, 'bought locker outside home');
      enterHideout(h);
      h.wait(0.1);
      me.utilityBelt.keycard = true;
      deliverFixture(sim, 'jammer');
      const before = c.cleanCash;
      deliverFixture(sim, 'drill');
      expect(c.cleanCash === before && !me.utilityBelt.drill, 'charged without locker');
      deliverFixture(sim, 'tool_locker');
      expect(sim.hideoutStartPlacementFromInventory('locker'), 'missing locker');
      h.press('interact');
      expect(sim.lockerStatus().near, 'locker not in reach');
      deliverFixture(sim, 'drill');
      const paid = c.cleanCash;
      deliverFixture(sim, 'drill');
      expect(paid < before && paid === c.cleanCash && c.storedGear.length === 1, 'purchase or duplicate charge');
      sim.lockerAction('take', '0');
      expect(!me.utilityBelt.drill, 'exceeded belt capacity');
      sim.lockerAction('store', 'jammer');
      sim.lockerAction('take', '0');
      expect(me.utilityBelt.drill && !me.utilityBelt.jammer, 'swap failed');
      (sim as unknown as { triggerBusted(a: typeof me): void }).triggerBusted(me);
      expect(!me.utilityBelt.drill && me.utilityBelt.mask && me.utilityBelt.lockpick, 'bust should take only the drill');
    },
  },
  {
    name: 'locker (#309): raid takes exposed gear, then a protected pistol survives a reload',
    run: () => withSaves(() => {
      const h = new AgentHarness(), sim = h.sim, c = sim.career, me = sim.getLocalAgent();
      enterHideout(h);
      h.wait(0.1);
      deliverFixture(sim, 'tool_locker');
      sim.hideoutStartPlacementFromInventory('locker');
      h.press('interact');
      h.cheatGiveTool('jammer');
      const pistol = sim.items.find(i => i.id === me.slots[0])!;
      pistol.ammo = 3;
      pistol.suppressor = 'off';
      sim.lockerAction('store', pistol.id);
      sim.lockerAction('protect', '0');
      sim.lockerAction('store', 'jammer');
      sim.lockerAction('store', 'mask');
      sim.lockerAction('store', 'lockpick');
      expect(me.utilityBelt.mask, 'the mask is worn, so it stays out of the locker');
      expect(c.storedGear.length === 3 && !c.guns?.length, 'stored gear duplicated or lost');
      const raid = () => (sim as unknown as { runHideoutRaid(): void }).runHideoutRaid();
      raid();
      expect(c.storedGear.map(g => 'tool' in g ? g.tool : g.gun.kind).join() === 'sidearm,lockpick', 'wrong seizure');
      sim.resetWorld();
      enterHideout(h);
      h.wait(0.1);
      sim.lockerAction('take', '0');
      const gun = sim.items.find(i => i.kind === 'sidearm' && !i.consumed);
      expect(gun && gun.ammo === 3 && gun.suppressor === 'off', 'lost gun state');
      sim.lockerAction('store', gun.id);
      raid();
      expect(sim.career.storedGear.every(g => 'tool' in g) && sim.career.storedGear.length === 1, 'raid left pistol or took legal tools');
    }),
  },
  {
    name: 'locker (#309): surplus legacy tools survive repeated saves in the reserve',
    run: () => withSaves(() => {
      localStorage.setItem('harbor_heat_save_v1', JSON.stringify({ utilityBelt: { keycard: true, drill: true, jammer: true } }));
      const sim = new AgentHarness().sim;
      sim.resetWorld();
      const carried = Object.entries(sim.career.utilityBelt).filter(([, yes]) => yes).map(([t]) => t);
      const stored = sim.career.storedGear.map(g => 'tool' in g ? g.tool : '');
      expect(carried.length === 4 && stored.length === 1 && new Set([...carried, ...stored]).size === 5, 'migration lost or duplicated tools');
    }),
  },
  {
    name: 'career (#315): old saves keep starter tools and purchased tools survive a reload',
    run: () => withSaves(() => {
      localStorage.setItem('harbor_heat_save_v1', JSON.stringify({ cleanCash: 7000 }));
      const first = new AgentHarness({ roomId: 'tool-save' }).sim;
      const belt = first.getLocalAgent().utilityBelt;
      expect(belt.mask && belt.lockpick && !belt.drill, 'legacy save should receive starter tools');
      deliverFixture(first, 'drill');
      const next = new AgentHarness({ roomId: 'tool-save' }).sim;
      expect(next.getLocalAgent().utilityBelt.drill && next.career.cleanCash === 500, 'reload should keep drill and cost');
    }),
  },
  {
    name: 'career (#315): damage and bumpers follow individual fleet vehicles across reloads',
    run: () => withSaves(() => {
      localStorage.setItem('harbor_heat_save_v1', JSON.stringify({ aiFleetCount: 2 }));
      const first = new AgentHarness({ roomId: 'fleet-save' }).sim;
      const vans = first.vehicles.filter(v => v.id.startsWith('fleet_van_'));
      vans[1].health = 42;
      const sedan = first.vehicles.find(v => v.id === 'spawn_player_sedan')!;
      sedan.health = 10;
      sedan.hasRamBumper = true;
      first.vehicles.find(v => v.id === 'spawn_freight_truck')!.health = 0;
      first.step(createEmptyPlayerInput(), 1 / 60);
      const next = new AgentHarness({ roomId: 'fleet-save' }).sim;
      const restored = next.vehicles.filter(v => v.id.startsWith('fleet_van_'));
      expect(restored[0].health === restored[0].maxHealth && restored[1].health === 42, 'hired vans swapped damage');
      const car = next.vehicles.find(v => v.id === sedan.id)!;
      const truck = next.vehicles.find(v => v.id === 'spawn_freight_truck')!;
      expect(car.health === 10 && car.hasRamBumper && !car.disabled, 'sedan lost its damage or bumper');
      expect(truck.health === 0 && truck.disabled && !truck.hasRamBumper, 'wreck should stay disabled without a bumper');
    }),
  },
  {
    name: 'printers: placed, stowed, carried and hidden survive a reload with their cash',
    run: () => withSaves(() => {
      const first = new AgentHarness({ roomId: 'printer-save' });
      const home = enterHideout(first);
      const c = first.sim.career;
      const fill = (cash: number, slot: string) => {
        const placed = placePrinter(first, 'printer_small', slot);
        placed.printer!.stored = cash;
        placed.printer!.printedToday = 1000;
        facePrinterSlot(first, home, slot);
      };
      const toHands = (slot: string) => {
        facePrinterSlot(first, home, slot);
        pickUpPrinter(first);
      };
      fill(100, 'floor_1');
      fill(200, 'floor_3');
      toHands('floor_3');
      expect(first.sim.hideoutStowHeldItem(), 'a printer should be stowable');
      fill(300, 'floor_3');
      toHands('floor_3');
      c.dirtyCash = 0;
      first.press('interact');
      expect(c.hiddenItems.length === 0, 'away from the safe, [E] must not hide a held printer');
      const safe = getHideoutStorageWorldPos(home);
      first.cheatTeleport(safe.x + 1, safe.z - 2, home.baseY, Math.PI);
      first.use();
      first.screen('close');
      expect(c.hiddenItems.at(-1)?.printer?.stored === 300, `the safe should keep the printer and its cash: ${first.observe().events}`);
      fill(400, 'floor_3');
      toHands('floor_3');
      first.wait(0.1);
      first.dispose();

      const again = new AgentHarness({ roomId: 'printer-save' });
      const saved = again.sim.career;
      const cash = (list: { printer?: { stored: number } }[]) => list.filter((x) => x.printer).map((x) => Math.round(x.printer!.stored)).sort().join();
      expect(cash(saved.placedHideoutItems) === '100', `placed: ${cash(saved.placedHideoutItems)}`);
      expect(cash(saved.placeableInventory) === '200,400', `stowed and carried: ${cash(saved.placeableInventory)}`);
      expect(cash(saved.hiddenItems) === '300', `hidden: ${cash(saved.hiddenItems)}`);
      const world = again.sim.items.find((i) => i.placedHideoutItemId === saved.placedHideoutItems.find(i => i.printer)!.id);
      expect(world?.printer === saved.placedHideoutItems.find(i => i.printer)!.printer, 'the world item and the save must share one printer state');
      again.dispose();
    }),
  },
  {
    name: 'printers: a raid takes placed and stowed ones, not hidden ones',
    run: (h) => {
      const c = h.sim.career;
      placePrinter(h, 'printer_small', 'floor_3');
      h.sim.career.dirtyCash = 1500;
      deliverFixture(h.sim, `printer_small`);
      c.placeableInventory.push({ id: 'legit', kind: 'power_cooler', value: 3200 });
      c.hiddenItems.push({ kind: 'printer_small', value: 1500, hideoutId: c.activeHideoutId!, printer: { stored: 50, printedToday: 50, status: 'printing' } });
      c.hideoutRaidAtSec = 0;
      h.wait(0.2);
      expect(c.placedHideoutItems.every(i => i.kind === 'laptop'), 'the placed printer should be seized');
      expect(c.placeableInventory.map((x) => x.kind).join() === 'power_cooler', 'the stowed printer should be seized and the cooler left');
      expect(c.hiddenItems.length === 1 && c.hiddenItems[0].printer?.stored === 50, 'the hidden printer should be safe');
      expect(h.sim.sandbox.eventLog.some((e) => e.text.includes('2× Small Printer')), 'the raid should list both printers');
    },
  },
  {
    name: 'printers: dropping one or moving hideout keeps its cash',
    run: (h) => {
      const c = h.sim.career;
      const placed = placePrinter(h, 'printer_small', 'floor_3');
      placed.printer!.stored = 250;
      placed.printer!.printedToday = 1000;
      facePrinterSlot(h, enterHideout(h), 'floor_3');
      pickUpPrinter(h);
      h.press('drop');
      h.wait(1.5);
      expect(c.placedHideoutItems.filter(i => i.printer).length === 1 && c.placedHideoutItems.find(i => i.printer)?.printer?.stored === 250, 'a dropped printer should stay yours with its cash');
      c.cleanCash = 500000;
      const next = h.sim.city.buildings.find((b) => b.id.startsWith('motel_annex_'))!;
      const keypad = getHideoutKeypadWorldPos(next);
      h.cheatTeleport(keypad.x, keypad.z, next.baseY);
      h.use();
      expect(c.activeHideoutId === next.id, `should have moved: ${h.observe().events}`);
      expect(!c.placedHideoutItems.some((p) => p.printer) && c.moving?.some(p => p.furniture.some(i => i.printer?.stored === 250)) === true, 'a printer should come along packed, with its cash');
      expect(h.sim.items.every((i) => !i.printer || i.consumed), 'no second copy may stay behind');
    },
  },
  {
    name: 'printers: old racks are refunded once',
    run: (h) => {
      const c = h.sim.career as typeof h.sim.career & { racks?: unknown };
      c.racks = [
        { kind: 'money_printer', outputReady: 2 },
        { kind: 'cyber_bench', outputReady: 1 },
        { kind: 'power_cooler', outputReady: 0 },
      ];
      expect(refundLegacyRacks(c) === 25400 && c.hideoutDirtyCash === 25400, `refund should be $25,400, stash ${c.hideoutDirtyCash}`);
      expect(refundLegacyRacks(c) === 0 && c.hideoutDirtyCash === 25400, 'a second load must not refund again');
    },
  },
  {
    name: 'harbor county prison (#213): walk from sally port through intake, cellblocks, and out to exercise yard',
    run: (h) => {
      const shell = h.sim.city.buildings.find((b) => b.id === 'bldg_harbor_prison');
      expect(shell?.interior?.dressing === 'prison', 'Harbor County Prison building/dressing missing');
      const front = resolveCityPlacementVec3(h.sim.city, 'prison_front');
      const intake = resolveCityPlacementVec3(h.sim.city, 'prison_intake');
      const control = resolveCityPlacementVec3(h.sim.city, 'prison_control_booth');
      const blockA = resolveCityPlacementVec3(h.sim.city, 'prison_cellblock_a');
      const blockB = resolveCityPlacementVec3(h.sim.city, 'prison_cellblock_b');
      const yard = resolveCityPlacementVec3(h.sim.city, 'prison_yard');
      h.press('enter_exit');
      h.cheatTeleport(front.x, front.z, 0);
      arrived(h, `${intake.x}, ${intake.z}`, { radius: 1.8 });
      expect(h.observe().player.inside === shell!.id, `expected inside ${shell!.id}, got ${h.observe().player.inside}`);
      arrived(h, `${control.x}, ${control.z}`, { radius: 1.8 });
      arrived(h, `${blockA.x}, ${control.z}`, { radius: 1.8 });
      arrived(h, `${blockA.x}, ${blockA.z}`, { radius: 2.0 });
      expect(h.observe().player.inside === shell!.id, 'should remain inside at Cell Block A');
      arrived(h, `${blockA.x}, ${control.z}`, { radius: 1.8 });
      arrived(h, `${blockB.x}, ${control.z}`, { radius: 1.8 });
      arrived(h, `${blockB.x}, ${blockB.z}`, { radius: 2.0 });
      expect(h.observe().player.inside === shell!.id, 'should remain inside at Cell Block B');
      arrived(h, `${control.x}, ${blockB.z - 5}`, { radius: 2.0 });
      arrived(h, `${yard.x}, ${yard.z}`, { radius: 2.5 });
      expect(h.observe().player.inside === null, `expected outside in exercise yard, got ${h.observe().player.inside}`);
    },
  },
  {
    name: 'casino koi billboard (#282): the pond keeps game time, never races to catch up, and alternates feeding and paw',
    run: () => {
      expect(koiEventsBetween(0, 20).map((e) => e.kind).join() === 'feed', 'first event is a feeding at 20 s');
      expect(koiEventsBetween(20, 40).map((e) => e.kind).join() === 'paw', 'an event on the boundary fires once, then the paw');
      expect(koiEventsBetween(0, 80).every((e) => e.u >= 0.2 && e.u <= 0.8 && e.v >= 0.25 && e.v <= 0.75), 'events land well inside the board');
      // a canvas whose drawing calls do nothing: the pond engine itself is the real one
      const noop = () => new Proxy({} as Record<PropertyKey, unknown>, { get: (o, k) => o[k] ?? (() => undefined), set: (o, k, v) => { o[k] = v; return true; } });
      const ctx = noop();
      const g = globalThis as { Path2D?: unknown };
      const { Path2D } = g;
      const { createPond } = globalThis.AsciiKoi;
      try {
        g.Path2D = function () { return noop(); }; // browser-only; the paw is drawn with it
        let engine!: ReturnType<typeof createPond>;
        globalThis.AsciiKoi.createPond = (opts) => (engine = createPond(opts));
        const [w, height] = [KOI_POND_WIDTH, KOI_POND_WIDTH * (480 / 1160)];
        const pond = new KoiPond({ width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement, w, height, 1);
        pond.advanceTo(5000); // the first call only sets the baseline
        expect(pond.time === 0, 'joining late does not fast-forward');
        pond.advanceTo(5000.1);
        expect(Math.abs(pond.time - 0.1) < 1e-6, 'follows game time');
        pond.advanceTo(5600);
        expect(Math.abs(pond.time - 0.35) < 1e-6, 'a long gap moves it on by at most 0.25 s');
        pond.advanceTo(5600);
        pond.advanceTo(10);
        expect(Math.abs(pond.time - 0.35) < 1e-6, 'a pause or a clock reset holds it still');

        const seen: string[] = [];
        let sparse = 0;
        let scared = 0;
        let calm = 0;
        const frames = 12 * 300; // five minutes
        for (let i = 1; i <= frames; i++) {
          const events = pond.advanceTo(10 + i / 12);
          if (i <= 12 * 41) seen.push(...events.map((e) => e.kind));
          // how many koi's worth of body is on the board
          const onBoard = engine.fish.reduce((sum, f) => {
            let inside = 0;
            for (let n = 0; n < f.nodes.length; n += 2) {
              const x = f.nx + (f.nodes[n] * KOI_SCALE) / w;
              const y = f.ny + (f.nodes[n + 1] * KOI_SCALE) / height;
              if (x > 0 && x < 1 && y > 0 && y < 1) inside++;
            }
            return sum + inside / (f.nodes.length / 2);
          }, 0);
          if (onBoard < 1) sparse++;
          const paw = events.find((e) => e.kind === 'paw');
          if (paw) {
            for (let k = 0; k < 4; k++) pond.advanceTo(10 + (i += 1) / 12); // let the paw land
            for (const f of engine.fish) {
              if (Math.hypot((f.nx - paw.u) * w, (f.ny - paw.v) * height) > 100) continue;
              if (f.flee > 0) scared++;
              else calm++;
            }
          }
        }
        expect(seen.join() === 'feed,paw', `expected feed,paw, got ${seen.join()}`);
        expect(engine.fish.length === KOI_COUNT && engine.fish.every((f) => f.seen === 1), `every koi in the pond is drawn, so none eats unseen (${engine.fish.map((f) => f.seen).join()})`);
        expect(scared > 0 && calm === 0, `every koi near the paw bolts: ${scared} did, ${calm} did not`);
        expect(sparse / frames < 0.02, `the board should rarely show less than one koi, was ${((100 * sparse) / frames).toFixed(1)}% of five minutes`);
      } finally {
        g.Path2D = Path2D;
        globalThis.AsciiKoi.createPond = createPond;
      }
    },
  },
  ...crewScenarios,
  ...civilianScenarios,
  {
    name: 'perception (#358): sight respects walls, facing, observer range and night',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const [person] = createPopulation(data, pedestrianCrossings(h.sim.city), 1).people;
      const cop = h.sim.agents.find(a => a.isPolice)!;
      const origin = person.pos;
      const ahead = (metres: number) => ({ ...origin, z: origin.z + metres, y: origin.y + 1.6 });
      const clear = { colliders: [], agents: [], vehicles: [], ignoreAgentId: null };
      const wall = { id: 'wall', minX: origin.x-2, maxX: origin.x+2, minZ: origin.z+3, maxZ: origin.z+4,
        minY: origin.y, maxY: origin.y+3 };
      const officer = { ...cop, pos: origin, yaw: 0, vehicleId: null };
      person.yaw = 0;
      for (const witness of [person, officer]) {
        expect(canSee(witness, ahead(8), 12, clear), 'clear view ahead');
        expect(!canSee(witness, ahead(-1), 12, clear), 'never see directly behind');
        expect(!canSee(witness, ahead(8), 12, { ...clear, colliders: [wall] }), 'wall blocks sight');
        expect(canSee(witness, ahead(8), 12, { ...clear, colliders: [{ ...wall, maxY: origin.y+1 }] }), 'see over low cover');
      }
      expect(canSee(person, ahead(20), 12, clear) && !canSee(person, ahead(21), 12, clear), 'civilian range');
      expect(canSee(officer, ahead(35), 12, clear) && !canSee(officer, ahead(36), 12, clear), 'police range');
      expect(!canSee(person, ahead(18), 23, clear) && !canSee(officer, ahead(30), 3, clear), 'shorter sight at night');
      person.yaw = Math.PI;
      expect(canSee(person, ahead(-5), 12, clear), 'view turns with witness');
    },
  },
  {
    name: 'perception (#358): suspicion fills and drains independently, hearing ignores facing',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const [w] = createPopulation(data, pedestrianCrossings(h.sim.city), 1).people;
      const cop = { ...h.sim.agents.find(a => a.isPolice)!, pos: w.pos, yaw: Math.PI };
      w.yaw = 0;
      const sense = new Perception();
      const step = (dt: number) => sense.step(dt, [cop], [w], 12, {
        colliders: [], agents: [], vehicles: [], ignoreAgentId: null,
      });
      const ahead = { ...w.pos, z: w.pos.z+4, y: w.pos.y+1.5 };
      for (let i = 0; i < 60; i++) {
        sense.notice('mask', ahead);
        step(1/60);
      }
      expect(Math.abs(sense.suspicion(w)-0.5) < 1e-6 && !sense.suspicion(cop), 'only the facing witness notices');
      step(0.5);
      expect(Math.abs(sense.suspicion(w)-0.25) < 1e-6, 'partial suspicion drains');
      sense.notice('mask', ahead);
      step(1.5);
      expect(sense.suspicion(w) === 1, 'two seconds to fill');
      step(2);
      expect(!sense.suspicion(w), 'drain to zero');
      sense.notice('body', ahead);
      sense.notice('mask', ahead);
      step(0.5);
      expect(sense.suspicion(w) === 0.5, 'the fastest visible cue sets the rate without stacking');
      sense.notice('crime', ahead);
      step(1/60);
      expect(sense.suspicion(w) === 1 && !sense.suspicion(cop), 'immediate crime in plain view');
      w.state = 'down';
      sense.notice('glass', ahead);
      step(1/60);
      expect(!sense.suspicion(w) && sense.suspicion(cop) === 1, 'officer hears behind, downed walker cannot notice');
      const at = (distance: number) => ({ ...w.pos, x: w.pos.x + distance });
      expect(canHear(w.pos, 'glass', at(25)) && !canHear(w.pos, 'glass', at(26)), 'glass radius');
      expect(canHear(w.pos, 'shot', at(80)) && !canHear(w.pos, 'shot', at(81)), 'gunshot radius');
      expect(!canHear(w.pos, 'suppressed', w.pos), 'even a point-blank suppressed shot is silent');
    },
  },
  {
    name: 'perception (#358): only the host builds and drains suspicion of a masked player',
    run: (h) => {
      const sim = h.sim;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const player = sim.getLocalAgent();
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const pop = sim.population = createPopulation(data, pedestrianCrossings(sim.city), 1);
      const witness = pop.people[0];
      pop.place(witness.id, { ...player.pos, x: player.pos.x + 2 }, 10);
      witness.yaw = -Math.PI/2;
      player.masked = true;
      const peerId = '!earlier-host';
      sim.roomSync.peers.set(peerId, {
        peerId, name: 'Host', bayIndex: 2, archetype: 'sedan', inVehicle: false, pos: { ...player.pos, z: player.pos.z + 30 },
        yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: Infinity, // peers time out by the real clock, which a busy computer outruns
      });
      h.wait(0.5);
      expect(!sim.roomSync.isHost && !sim.perception.suspicion(witness), 'client must not simulate witnesses');
      sim.roomSync.peers.delete(peerId);
      h.wait(1);
      expect(Math.abs(sim.perception.suspicion(witness)-0.5) < 1e-6, 'host sees the mask for one second');
      player.masked = false;
      h.wait(1);
      expect(!sim.perception.suspicion(witness), 'removing the mask drains suspicion');
    },
  },
  {
    name: 'reports (#359): interrupting a civilian call prevents a zone, a completed call reports the original find',
    run: (h) => {
      const sim = h.sim;
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const pop = createPopulation(data, pedestrianCrossings(sim.city), 1);
      const w = pop.people[0], start = { ...w.pos };
      const sense = new Perception();
      const tick = (frames: number) => {
        for (let i=0; i<frames; i++) {
          pop.step(1/60, [start], [], []);
          sense.step(1/60, [], pop.people, 12, { agents: [], vehicles: [], colliders: [], ignoreAgentId: null });
        }
      };
      sense.notice('shot', start);
      tick(120);
      expect(w.call?.run === 0 && w.call.remaining > 9, 'run, then begin a ten-second call');
      expect(Math.hypot(w.pos.x-start.x, w.pos.z-start.z) > 1, 'caller runs along a path');
      const impact = pop.hit(w.id, { sourceId: 'test', byPlayer: true, point: w.pos,
        dv: { x: 0, y: 1, z: 1 }, damage: 1, knockdown: true });
      expect(impact === 'down', 'knock the caller off their feet');
      tick(720);
      expect(!w.call && !sense.zones.length, 'no report after an interrupted call');
      const fresh = createPopulation(data, pedestrianCrossings(sim.city), 2);
      for (const person of fresh.people) fresh.place(person.id, start, 1);
      const world = { agents: [], vehicles: [], colliders: [], ignoreAgentId: null };
      sense.notice('shot', start);
      for (let i=0; i<690; i++) sense.step(1/60, [], fresh.people, 12, world);
      expect(!sense.zones.length, 'no early report');
      sense.step(1/60, [], fresh.people, 12, world);
      expect(sense.zones.length === 1 && sense.zones[0].level === 1, 'two calls about one shot count once');
      expect(sense.zones[0].pos.x === start.x && sense.zones[0].radius === 60, 'search the original scene');
    },
  },
  {
    name: 'reports (#359): officers search a reported scene without personal Heat, raise the zone and stand down',
    run: (h) => {
      const sim = h.sim, sense = sim.perception;
      const officer = sim.agents.find(a => a.isPolice)!;
      const source = { ...officer.pos };
      const heat = sim.career.heat;
      sense.notice('glass', source);
      h.wait(1/60);
      const zone = sense.zones[0];
      const matches = (level: number, radius: number) => zone?.level === level && zone.radius === radius;
      expect(matches(1, 60), 'officer immediately reports the aftermath');
      h.wait(0.1);
      expect(officer.botState === 'search' && sim.career.heat === heat, 'investigate without pursuing the player');
      for (let i=0; i<6; i++) {
        sense.notice('shot', source);
        h.wait(0.1);
      }
      expect(matches(5, 120) && sim.career.heat === heat, 'level and radius cap');
      h.wait(30);
      expect(matches(4, 105), 'lose one level every quiet thirty seconds');
      h.wait(120);
      expect(!sense.zones.length && sim.agents.filter(a => a.isPolice).every(a => a.botState === 'patrol'), 'expire and return to patrol');
    },
  },
  {
    name: 'escape (#360): last sight, losing Heat outside the zone and changing cars unseen',
    run: (h) => {
      const sim = h.sim, sense = sim.perception, me = sim.getLocalAgent();
      clearBots(h, (a) => !a.isPolice); // a passing car can push the player out of the officer's sight
      const cops = sim.agents.filter(a => a.isPolice);
      const [cop] = cops;
      for (const a of [me, ...cops]) {
        const car = sim.vehicles.find(v => v.id === a.vehicleId);
        if (car) car.driverId = null;
        a.vehicleId = null;
        if (a.isPolice) a.alive = a === cop;
      }
      const heat = () => sim.career.heat;
      me.pos = { ...cop.pos };
      cop.pos = { ...me.pos, z: me.pos.z - 10 };
      cop.yaw = Math.PI;
      me.masked = true;
      h.wait(2.2);
      expect(!heat(), 'no identification behind an officer');
      cop.yaw = 0;
      h.wait(2.2);
      expect(heat() === 1, 'visible mask identifies the player');
      me.masked = false;
      for (let i=0; i<2; i++) {
        sense.notice('crime', { ...me.pos, y: me.pos.y + 1.2 });
        h.wait(0.1);
      }
      expect(heat() === 3 && sim.career.blockedBridgeIds.length > 0, 'zone level sets Heat and locks bridges');
      me.pos.x += 2;
      h.wait(16);
      expect(heat() === 3 && sense.tracked?.pos.x === me.pos.x, 'visible player keeps Heat and updates last sighting');
      // Keep traffic from pushing the player back into view during the cooldown.
      const last = { ...me.pos };
      cop.yaw = Math.PI;
      cop.pos = { ...last, z: last.z - 100 };
      h.wait(16);
      expect(heat() === 3, 'hiding inside the zone does not cool Heat');
      me.pos.x += 150;
      h.wait(14.9);
      expect(heat() === 3 && sense.tracked?.pos.x === last.x && sense.tracked.pos.z === last.z, 'lost sight freezes the search center');
      h.wait(0.2);
      expect(heat() === 2 && !sim.career.blockedBridgeIds.length, 'one step after 15 seconds reopens bridges');
      const world = { colliders: [], agents: [], vehicles: [], ignoreAgentId: null };
      const change = (vehicleId: string | null) => {
        me.vehicleId = vehicleId;
        sense.step(1/60, cops, [], 12, world);
        return sense.track(1/60, me, cops, 12, world, 2, false);
      };
      change('first');
      change(null);
      expect(change('first') === 2, 'reentering the same car gives no benefit');
      expect(change('second') === 1, 'different car unseen drops one');
      cop.pos = { ...me.pos, z: me.pos.z - 10 };
      cop.yaw = 0;
      expect(change('third') === 2, 'a witnessed switch does not help');
    },
  },
  {
    name: 'escape (#360): a caller can identify the shooter after an officer only heard the shot',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const [w] = createPopulation(data, pedestrianCrossings(h.sim.city), 1).people;
      const cop = { ...h.sim.agents.find(a => a.isPolice)!, pos: w.pos, yaw: Math.PI };
      w.yaw = 0;
      const player = { ...h.sim.getLocalAgent(), pos: { ...w.pos, z: w.pos.z + 5 } };
      const sense = new Perception();
      const world = { colliders: [], agents: [], vehicles: [], ignoreAgentId: null };
      const tick = (dt: number) => {
        sense.step(dt, [cop], [w], 12, world);
        return sense.track(dt, player, [cop], 12, world, 0, false);
      };
      sense.notice('shot', { ...player.pos, y: player.pos.y + 1.2 });
      expect(!tick(1/60) && sense.zones.length === 1, 'hearing starts only a search');
      player.pos.x += 100;
      expect(!tick(1.5) && !tick(9.9), 'no identification while calling');
      expect(tick(0.1) === 1 && sense.tracked?.pos.x === w.pos.x, 'one report identifies at original scene');
    },
  },
  {
    name: 'reports (#359): one-frame gaps do not turn a continuous mask sighting into new finds',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const [w] = createPopulation(data, pedestrianCrossings(h.sim.city), 1).people;
      w.yaw = 0;
      const cop = { ...h.sim.agents.find(a => a.isPolice)!, pos: w.pos, yaw: 0 };
      const target = { ...w.pos, z: w.pos.z+4, y: w.pos.y+1.5 };
      for (const civilian of [false, true]) {
        const sense = new Perception();
        const tick = (visible: boolean) => {
          if (visible) sense.notice('mask', target);
          sense.step(1/60, civilian ? [] : [cop], civilian ? [w] : [], 12, {
            colliders: [], agents: [], vehicles: [], ignoreAgentId: null,
          });
        };
        for (let i=1; i<=27*60; i++) tick(i%121 !== 0);
        const level = () => sense.zones[0]?.level;
        expect(level() === 1 && !w.call, 'brief gaps must not repeat reports');
        for (let i=0; i<125; i++) tick(false);
        for (let i=0; i<125; i++) tick(true);
        expect(civilian ? !!w.call : level() === 2, 'full drain permits a new sighting');
      }
    },
  },
  {
    name: 'reports (#359): a cruiser enters the zone of a shot heard down the street',
    run: (h) => {
      const sim = h.sim, data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const crossings = pedestrianCrossings(sim.city);
      sim.population = createPopulation(data, crossings, 50);
      sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
      const police = sim.agents.filter(a => a.isPolice);
      const [unit] = police;
      const scene = { ...unit.pos, x: unit.pos.x + 78*Math.sin(unit.yaw), z: unit.pos.z + 78*Math.cos(unit.yaw) };
      const distance = () => Math.min(...police.map(a => Math.hypot(a.pos.x-scene.x, a.pos.z-scene.z)));
      expect(distance() > 60, 'both cruisers must begin outside the search area');
      sim.perception.notice('shot', scene);
      h.wait(0.1);
      const zone = sim.perception.zones[0];
      expect(zone?.radius === 60, 'officer heard the shot');
      let closest = distance();
      for (let i=0; i<290 && closest > zone.radius; i++) {
        h.wait(0.1);
        closest = Math.min(closest, distance());
      }
      expect(closest <= zone.radius && !sim.career.heat, 'expected entry before expiry, closest ' + closest);
    },
  },
  {
    name: 'reports (#359): both cruisers enter distant and off-road search zones',
    run: () => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      for (const [x, z] of [[150, -140], [-190, 110], [-330, -40], [0, -60], [360, 120], [0, -230]]) {
        const h = new AgentHarness({ seed: 7 }), sim = h.sim;
        h.cheatTeleport(0, 330);
        const crossings = pedestrianCrossings(sim.city);
        sim.population = createPopulation(data, crossings, 50);
        sim.traffic = new TrafficFleet(data.lanes, crossings, 15);
        const zone = { pos: { x, y: 0, z }, radius: 60, level: 1, quiet: 0 };
        sim.perception.zones.push(zone);
        const police = sim.agents.filter(a => a.isPolice);
        const arrivals = new Map<string, number>();
        for (let i=1; i<=1200 && arrivals.size<police.length; i++) {
          zone.quiet = 0;
          h.hold({}, 0.1);
          for (const a of police) if (!arrivals.has(a.id) && Math.hypot(a.pos.x-x, a.pos.z-z) <= zone.radius) arrivals.set(a.id,i/10);
        }
        expect(arrivals.size === 2, `zone ${x},${z} missed by ${police.filter(a => !arrivals.has(a.id)).map(a => a.id)}`);
      }
    },
  },
  {
    name: 'body discovery (#363): walls hide a body and each visible find raises the zone once',
    run: (h) => {
      const data: Bake = JSON.parse(readFileSync(navFile, 'utf8'));
      const [w, first, second] = createPopulation(data, pedestrianCrossings(h.sim.city), 3).people;
      const origin = w.pos;
      w.yaw = 0;
      first.state = 'down';
      second.state = 'dead';
      first.pos = { ...origin, z: origin.z+8 };
      second.pos = { ...origin, z: origin.z-8 };
      const police = h.sim.agents.filter(a => a.isPolice).map(a => ({ ...a, pos: origin, yaw: 0 }));
      const wall = { id: 'wall', minX: origin.x-2, maxX: origin.x+2, minZ: origin.z+3, maxZ: origin.z+4,
        minY: origin.y, maxY: origin.y+3 };
      const sense = h.sim.perception;
      const tick = (frames: number, blocked = false) => {
        for (let i=0; i<frames; i++) {
          const people = [w, first, second];
          sense.noticeBodies(people);
          sense.step(1/60, police, people, 12, {
            colliders: blocked ? [wall] : [], agents: [], vehicles: [], ignoreAgentId: null,
          });
        }
      };
      const level = () => sense.zones[0]?.level;
      tick(120, true);
      expect(!level() && !w.call && !sense.suspicion(w), 'no sight through a wall or behind the observer');
      tick(59);
      expect(!level() && sense.suspicion(w) > 0.9, 'one second needed to recognize a body');
      tick(1);
      expect(level() === 1 && !!w.call, 'officers report immediately and civilian begins calling');
      tick(720);
      expect(level() === 1 && !w.call, 'duplicate reports do not escalate the same find');
      second.pos.z = origin.z+10;
      police.length = 0;
      tick(60);
      expect(!!w.call && level() === 1, 'civilian must finish the call');
      tick(690);
      expect(level() === 2 && !h.sim.career.heat, 'a second body raises the zone without personal Heat');
    },
  },
  ...crewMapScenarios,
  ...gunScenarios,
  ...holdUpScenarios,
  ...onFootAIScenarios,
];

/** Takes bot drivers and their cars off the streets, so that a chance meeting with one doesn't decide a test about something else */
function clearBots(h: AgentHarness, which: (bot: AgentState) => boolean): void {
  const { sim } = h;
  const gone = sim.agents.filter((a) => a.isBot && a.vehicleId && which(a));
  sim.vehicles = sim.vehicles.filter((v) => !gone.some((a) => a.vehicleId === v.id));
  for (const a of gone) {
    a.vehicleId = null;
    a.alive = false;
  }
}

function checkFreightDelivery(h: AgentHarness, archetype: 'van' | 'truck'): void {
  clearBots(h, (a) => a.isPolice); // the autopilot can turn into a patrol car, which is a crime
  // Sedans can't carry bulk freight; a new career has to get a freight vehicle (cheat = stand-in for buying/borrowing one)
  // the autopilot doesn't look out for patrol cars, and ramming one ends the run in an arrest
  for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
  h.press('enter_exit');
  const vehicleId = h.cheatGiveVehicle(archetype);
  arrived(h, vehicleId, { radius: 3 });
  h.press('enter_exit');
  expect(h.observe().vehicle?.id === vehicleId, 'did not get into the freight vehicle');
  h.sim.career.exposure = 3;
  h.menu('accept_freight');
  let o = h.observe();
  expect(o.job?.kind === 'pallet', `expected pallet job, got ${JSON.stringify(o.job)}`);
  arrived(h, 'job', { fast: true }); // drive to pickup
  h.press('enter_exit');
  o = h.observe();
  const pallet = nearestItem(o, 'freight_pallet');
  expect(pallet, 'pallet not spawned at pickup');
  reachPallet(h, pallet.id);
  h.press('interact');
  expect(h.observe().player.hands.some((s) => s.includes('Freight Pallet')), 'pallet not in hands');
  arrived(h, `rear:${vehicleId}`, { radius: 1.2 });
  if (!h.sim.vehicles.find((v) => v.id === vehicleId)!.trunkOpen) h.press('interact'); // opens the trunk if not auto-opened
  h.press('interact'); // loads the held pallet
  expect(h.sim.vehicles.find((v) => v.id === vehicleId)!.trunkSlots.length === 1, `pallet not loaded in trunk: ${h.observe().events}`);
  arrived(h, vehicleId, { radius: 2.5 });
  h.press('enter_exit');
  h.wait(0.2);
  expect(h.observe().job?.pickedUp, `pallet not registered as picked up: ${h.observe().events}`);
  const before = h.sim.career.cleanCash;
  if (archetype === 'truck') {
    const apron = resolveCityPlacementVec3(h.sim.city, 'freight_dock_bay');
    arrived(h, `${apron.x}, ${apron.z - 18}`, { radius: 3, timeoutSec: 240 });
  }
  arrived(h, 'job', { radius: 3, timeoutSec: 240 });
  // Stop polling at delivery so subsequent traffic does not hide the unload state.
  for (let i = 0; i < 30 && h.sim.career.activeFreightJob; i++) {
    h.hold({ handbrake: true }, 0.1);
  }
  expect(h.sim.vehicles.find((v) => v.id === vehicleId)!.trunkOpen, 'rear doors should open to unload');
  expect(h.sim.career.cleanCash > before, 'no freight payout');
  expect(h.sim.career.bankCash === 0, 'a job pays into the Wallet, not the Bank');
  expect(h.sim.career.activeFreightJob === null, 'job should be complete');
  const expected = 2;
  expect(h.sim.career.exposure === expected, `legit work should lower Exposure by 1: ${h.sim.career.exposure} (expected ${expected})`);
}

function checkImpound(h: AgentHarness): void {
  const c = h.sim.career;
  const me = () => h.sim.getLocalAgent();
  const car = h.sim.getLocalVehicle()!;
  expect(car?.isPersonalOwned, 'should start in the crew sedan');
  car.health = Math.round(car.maxHealth * 0.6);
  const dented = car.health;
  h.cheatCash(0, 0);
  c.bankCash = 0;
  c.heat = 1;
  (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(me());

  const lot = resolveCityPlacementVec3(h.sim.city, 'impound_lot');
  const desk = resolveCityPlacementVec3(h.sim.city, 'impound_counter');
  expect(car.impounded && Math.hypot(car.pos.x - lot.x, car.pos.z - lot.z) < 0.5, `the car should be in the impound lot, at ${car.pos.x},${car.pos.z}`);
  expect(car.health === dented, `no free repair: ${car.health} of ${car.maxHealth}`);
  expect(!me().vehicleId && car.driverId === null && me().insideBuildingId === 'bldg_police_hq' && c.custody?.cell, 'you should be in a cell');
  expect(h.observe().events.at(-1)?.includes('impounded'), `the bust message should mention the impound: ${h.observe().events.at(-1)}`);

  // the car won't open while it's impounded
  leaveCell(h);
  h.cheatTeleport(desk.x, desk.z);
  arrived(h, car.id, { radius: 2.5 });
  h.press('enter_exit');
  expect(!me().vehicleId && h.observe().events.at(-1)?.includes('impounded'), 'an impounded car should not open');

  // the fee is clean cash at the desk; with none, nothing happens
  h.cheatTeleport(desk.x, desk.z);
  expect(h.observe().prompt?.includes('Impound window'), `desk prompt: ${h.observe().prompt}`);
  h.use();
  expect(car.impounded, 'no money, no release');
  c.bankCash = IMPOUND_FEE + 100;
  h.use();
  expect(!car.impounded && c.bankCash === 100, `fee paid from the Bank: bank ${c.bankCash}`);

  arrived(h, car.id, { radius: 2.5 });
  h.press('enter_exit');
  expect(h.sim.getLocalVehicle()?.id === car.id, 'a released car can be driven away');

  // #78 review: a second impounded car never lands on a car already standing in the lot
  const gap = (a: { pos: { x: number; z: number } }, b: { pos: { x: number; z: number } }) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  const bust = () => (h.sim as unknown as { triggerBusted(a: unknown): void }).triggerBusted(me());
  h.press('enter_exit'); // the released sedan stays in its bay, uncollected
  const vanId = h.cheatGiveVehicle('van');
  const van = h.sim.vehicles.find((v) => v.id === vanId)!;
  arrived(h, van.id, { radius: 2.5 });
  h.press('enter_exit');
  c.heat = 1;
  bust();
  expect(van.impounded && gap(van, car) > 5, `the van should take a free bay, ${gap(van, car).toFixed(1)} m from the sedan`);
  leaveCell(h);
  h.cheatTeleport(desk.x, desk.z);
  // drive the sedan off, get busted in it again: it must not land on the van
  arrived(h, car.id, { radius: 2.5 });
  h.press('enter_exit');
  h.cheatTeleport(desk.x + 40, desk.z);
  c.heat = 1;
  bust();
  expect(car.impounded && van.impounded && gap(car, van) > 5, `two impounded cars should not share a bay: ${gap(car, van).toFixed(1)} m apart`);
}

interface ScenarioResult {
  ok: boolean;
  output: string;
  ms: number;
}

async function runSingleScenario(sc: Scenario): Promise<ScenarioResult> {
  const roomId = `scenario-${sc.name.length}`;
  const sim = sc.city ? new GameSimulation(roomId, undefined, sc.city()) : undefined;
  const h = new AgentHarness({ seed: sc.seed ?? 1337, roomId, sim });
  const t0 = Date.now();
  try {
    await sc.run(h);
    const ms = Date.now() - t0;
    return { ok: true, output: `PASS  ${sc.name}  (${Math.round(h.sim.elapsedSec)}s sim, ${ms}ms)`, ms };
  } catch (err) {
    const ms = Date.now() - t0;
    const o = h.observe();
    const lines = [
      `FAIL  ${sc.name}`,
      `      ${err instanceof Error ? err.message : String(err)}`,
      `      at ${JSON.stringify(o.player.pos)} ${o.player.mode} inside=${o.player.inside} heat=${o.heat}`,
      `      recent events: ${h.sim.sandbox.eventLog.slice(0, 4).map((e) => e.text).join(' | ')}`,
    ];
    return { ok: false, output: lines.join('\n'), ms };
  } finally {
    h.dispose();
  }
}

const TIMINGS_FILE = path.join(os.tmpdir(), 'harbor-heat-scenario-timings.json');
const HEAVY_HINTS = ['printers:', 'hideout', 'starter garages', 'prop physics', 'prison', 'shakedown', 'big score', 'freight', 'night-cab', 'plane', 'npc'];

function estimateWeight(name: string, cached: Record<string, number>): number {
  if (typeof cached[name] === 'number') return cached[name];
  const lower = name.toLowerCase();
  const idx = HEAVY_HINTS.findIndex((h) => lower.includes(h));
  return idx >= 0 ? 50000 - idx * 2000 : 100;
}

const STATIC_SCENARIO_FILES = new Set([
  'crewScenarios.ts',
  'civilianScenarios.ts',
  'crewMapScenarios.ts',
  'gunScenarios.ts',
  'holdUpScenarios.ts',
]);
const harnessDir = path.dirname(fileURLToPath(import.meta.url));
const discoveredFiles = readdirSync(harnessDir)
  .filter((f) => f.endsWith('Scenarios.ts') && !STATIC_SCENARIO_FILES.has(f))
  .sort();
for (const file of discoveredFiles) {
  const mod = (await import(pathToFileURL(path.join(harnessDir, file)).href)) as Record<string, unknown>;
  for (const exp of Object.values(mod)) {
    if (
      Array.isArray(exp) &&
      exp.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof (item as Scenario).name === 'string' &&
          typeof (item as Scenario).run === 'function',
      )
    ) {
      scenarios.push(...(exp as Scenario[]));
    }
  }
}

if (!isMainThread && parentPort) {
  parentPort.on('message', async (msg: { type: string; index?: number }) => {
    if (msg.type === 'run' && typeof msg.index === 'number') {
      const res = await runSingleScenario(scenarios[msg.index]);
      parentPort!.postMessage({ type: 'done', index: msg.index, ...res });
    } else if (msg.type === 'exit') {
      process.exit(0);
    }
  });
} else {
  const rawArgs = process.argv.slice(2);
  const serial = rawArgs.includes('--serial');
  const filter = rawArgs.filter((a) => a !== '--serial').join(' ').toLowerCase();
  const selected = scenarios
    .map((sc, index) => ({ sc, index }))
    .filter(({ sc }) => !filter || sc.name.toLowerCase().includes(filter));

  if (serial || selected.length <= 2) {
    let failed = 0;
    for (const { sc } of selected) {
      const res = await runSingleScenario(sc);
      console.log(res.output);
      if (!res.ok) failed++;
    }
    console.log(failed ? `\n${failed} scenario(s) failed.` : '\nAll scenarios passed.');
    process.exit(failed ? 1 : 0);
  } else {
    let cachedTimings: Record<string, number> = {};
    try {
      if (existsSync(TIMINGS_FILE)) cachedTimings = JSON.parse(readFileSync(TIMINGS_FILE, 'utf8'));
    } catch {
      cachedTimings = {};
    }

    // LPT (Longest-Processing-Time-first) so heavy sim scenarios start immediately on separate workers
    const queue = [...selected].sort((a, b) => estimateWeight(b.sc.name, cachedTimings) - estimateWeight(a.sc.name, cachedTimings));
    const maxWorkers = Number(process.env.SCENARIO_WORKERS) || Math.max(2, (os.availableParallelism?.() ?? os.cpus().length) - 1);
    const workerCount = Math.min(queue.length, Math.max(1, Math.min(maxWorkers, 12)));
    const entryFile = fileURLToPath(import.meta.url);

    process.exitCode = 1; // only finish() may report success
    const tAll = Date.now();
    let failed = 0;
    let remaining = queue.length;
    let nextPos = 0;
    const newTimings: Record<string, number> = { ...cachedTimings };

    const finish = () => {
      try {
        writeFileSync(TIMINGS_FILE, JSON.stringify(newTimings));
      } catch {
        /* non-fatal */
      }
      console.log(failed ? `\n${failed} scenario(s) failed (${((Date.now() - tAll) / 1000).toFixed(1)}s).` : `\nAll ${selected.length} scenarios passed (${((Date.now() - tAll) / 1000).toFixed(1)}s, ${workerCount} workers).`);
      process.exit(failed ? 1 : 0);
    };

    const workers: Worker[] = [];
    const startWorker = () => {
      const w = new Worker(entryFile);
      workers.push(w);
      let current: string | null = null; // the scenario this worker is running
      const dispatchNext = () => {
        if (nextPos < queue.length) {
          const next = queue[nextPos++];
          current = next.sc.name;
          w.postMessage({ type: 'run', index: next.index });
        } else {
          w.postMessage({ type: 'exit' });
        }
      };
      w.on('message', (msg: { type: string; index: number; ok: boolean; output: string; ms: number }) => {
        if (msg.type !== 'done') return;
        current = null;
        console.log(msg.output);
        if (!msg.ok) failed++;
        newTimings[scenarios[msg.index].name] = msg.ms;
        remaining--;
        if (remaining === 0) {
          for (const wk of workers) wk.terminate();
          finish();
        } else {
          dispatchNext();
        }
      });
      w.on('error', (err) => console.error(`Worker error: ${err.message}`));
      // 'exit' also follows every 'error': fail the scenario the worker died on and let a new worker take the rest
      w.on('exit', () => {
        if (current === null) return;
        console.log(`FAIL  ${current}\n      its worker crashed`);
        failed++;
        remaining--;
        if (remaining === 0) finish();
        else if (nextPos < queue.length) startWorker();
      });
      dispatchNext();
    };
    for (let i = 0; i < workerCount; i++) startWorker();
  }
}
