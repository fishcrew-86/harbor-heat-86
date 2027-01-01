import { flatCount, needsRepair, newTyres, TYRE_COST } from './flatTyres';
import { fixSolids, joinSolids } from './nearby';
import { createIdGen, createSimRng, createTownClock, restoreTownClock, townHours, type SimIdGen, type SimRng, type TownClock } from './simClock';
import { BAT_COOLDOWN, BAT_DAMAGE, BAT_RANGE, inBatCone, isBat } from './meleeBat';
import { VEHICLE_PASSENGER_SEATS } from './passengerSeats';
import { CAR_ALARM_SEC, carLock, carLockSpot, LockPicking, SCRAPE_HEARD_M, TILL_LOCK, type LockState } from './lockPick';
import { TownTime } from './townTime';
import type { BotBulletWire, CopHitWire, LockNoise, OfficerHitWire, ShotWire } from '../../../server/types';
import { RACK_CARS, wreckedCarPrompt } from './wreckedCar';
import { parkOwnTowTruck, pressWreckerYard, wreckerYardPrompt } from './wreckerYard';
import { HOOK_REACH, Towing } from './towing';
import type { PlayerSession } from './playerSession';
import type { SavedSession } from './savedSession';
import type { SimCommand, SimContext, SimFeatureModule } from './featureModule';
import { deliveryPay, inCurfew } from '../data/curfew';
import { placementSize } from '../data/placementSize';
import { fitsHideout, blockPrinters } from './placement';
import { freightQuote } from './freight';
import { findReturnLoadOffer, recordFreightSupply, RETURN_LOAD_BONUS, RETURN_LOAD_WINDOW_SEC, supplyMultiplier } from './townSupply';
import { isParcel, StoreParcel } from './storeParcel';
import { checkout, homeDock, isDockHome, DROP_LABEL, furnishings, offers } from './storefront';
import { laptopSlot } from '../data/hideoutCatalog';
import { FleetRun } from './fleet';
import { createFleetAppModule } from './fleetApp';
import { fleetBay, fleetDriver, freeSlot } from '../data/fleetConfig';
import type { FleetContract } from '../data/types';
import { dropOverSide, floatingInReach } from './afloat';
import { CanvasCutting } from './canvasCut';
import { DumpsterSearch } from './dumpsters';
import { jamOn, JammerHand } from './jammer';
import { BenchHands } from './cyberBench';
import { WirePanel } from './wirePanel';
import { Fishing } from './fishing';
import { Roulette } from './roulette';
import { ESSENTIALS, actionRate, activeEssential, isBed, isEssential, payRate, stashRoom } from '../data/essentials';
import { StreetOrderRuns } from './streetOrderRuns';
import type { StreetOrder } from './streetOrders';
import { prizeOf, spokenName } from './lockedCrates';
import { LockedCratesModule, OPENING_LABEL } from './lockedCratesModule';
import { GetawayRuns, isGetawayCar, type GetawayView } from './getaway';
import { TimeTrials, type TrialView } from './timeTrials';
import { CabBoard, type CabCall } from './cabBoard';
import { cabStandPrompt, createTaxiModule, pressCabStand, type TaxiAction, type TaxiShift } from './taxi';
import { createWelcomeModule } from './welcomeTexts';
import { createRacerTexts } from './racerTexts';
import { FREIGHT_JOBS as dispatchJobs } from '../data/economyConfig';
import { HEAT, POLICE_TACTICS } from '../data/heatRules';
import { HOST_GRACE_SEC, PropField, VEHICLE_KG } from './propCollision';
import { findPlacement, resolveCityPlacementVec3 } from '../data/sites';
import { KnockMeter, knockedCondition, LOWEST_CONDITION } from './organRun';
import { SPOTTER_PIN_PREFIX, stabilizeCargoLoss, stabilizePalletDamage } from './passengerSupport';
import { inFenceBackRoom } from '../data/fenceShop';
import { LAB_ID, LAB_VAULT_DOOR } from '../data/synchemLab';
import { HEIST_LOCKDOWN_SEC, SharedHeists } from './sharedHeists';
import { SharedElevators } from './sharedElevators';
import { SharedLoot } from './sharedLoot';
import { BUST_CARD_SEC, bustLine, canRecover, clockText, DUFFEL_GOODS, DUFFEL_PIN, DUFFEL_SEC, duffelSpot, goodsText, packDuffel, stepDuffels, toolToSeize, unpackDuffel, type BustReport } from './bustPenalty';
import { QuickCab, type WaitingCab } from './quickCab';
import { bondFor, CustodyDesk, type CustodyView } from './custody';
import { CashGifts } from './cashGifts';
import { SharedCrowd } from './sharedCrowd';
import { SharedTraffic } from './sharedTraffic';
import { CrewHomes } from './crewHomes';
import { FriendCars } from './friendCars';
import { FriendTows } from './friendTows';
import { isGuest } from './winch';
import { bulletDamage, shootCars, tellHealth } from './carBullets';
import { botBulletOnCar, botBulletOnDriver, botBulletOnTraffic, botBulletOnYours } from './botBullets';
import { driverAt } from './driverHit';
import { TownCars } from './townCars';
import { driverAfter, FriendCarDamage, type CarHurt } from './friendCarDamage';
import { CarNoise } from './carNoise';
import { NEAR_MISS_REACH, NearMiss, type PassedCar } from './nearMiss';
import { FriendPoses } from './friendPoses';
import { applyCopHit, FriendCruisers } from './friendCruisers';
import { applyOfficerHit, FriendOfficers, SharedOfficers } from './friendOfficers';
import { friendInReach, handOver, handOverPrompt } from './friendHandOver';
import { Elevators, type ElevatorEvent } from './elevators';
import { TowerStations } from './towerStations';
import { freightPin, pinRunInTheAir } from './jobCard';
import { LabStations, labVisit } from './labStations';
import { starterBayPlacementIds } from '../data/starterGarages';
import { HARBOR_CITY } from '../data/harborCity';
import {
  getHideoutKeypadWorldPos,
  getHideoutListing,
  getHideoutPlacementSlots,
  hiddenRoom,
  hideoutFixtures,
  getHideoutStorageWorldPos,
  isPointInsideHideoutPlacementBounds,
} from '../data/hideoutCatalog';
import { beaconFootBoxes } from '../data/wayfindingPosts';
import { streetLayout } from '../data/streetLayout';
import {
  allCollectableLitter,
  findNearestGarbageBin,
  GARBAGE_ARM_DURATION_SEC,
  GARBAGE_TRUCK_CAPACITY,
  GARBAGE_TRUCK_COST_CLEAN,
  garbageDumpPayout,
  stepGarbageTrucks,
} from './garbageHustle';
import { GUNS, isGun, spareRounds, SUPPRESSED_DAMAGE } from '../data/gunConfig';
import { GANGS, ITEM_TEMPLATES, isPrinter, PLAYER_CREW_COLORS, PRINTER_CATALOG, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type {
  ActiveHeistProgress,
  AgentState,
  BuildingDef,
  ShotEvent,
  CareerEconomyState,
  CityConfig,
  GangId,
  GunItemKind,
  ItemEntity,
  ItemKind,
  PlaceableInventoryItem,
  PlacementPreviewState,
  SandboxHUDState,
  PlayerInput,
  PrinterKind,
  PrinterStatus,
  Vec3,
  SpatialValidationReport,
  StoreOrder,
  UtilityToolId,
  VehicleArchetypeId,
  VehicleState,
  HeistNodeDef,
} from '../data/types';
import { CIVILIAN_TUNING, HOLD_UP, walletCash } from '../data/civilianConfig';
import { BotBodies, type BotBody } from './botBodies';
import { strikeCivilians } from './civilianHits';
import { SharedPlaced } from './sharedPlaced';
import { fallenPose, onTheGround, PlayerKnockdown, type Knockdown } from './playerKnockdown';
import { downedFriendInReach, HelpUpHold, takeHelpUp } from './helpUp';
import { StickUps, readTills, type Gunman, type Tills } from './stickUp';
import { type CivilianEvent, type CivilianHit, type Pedestrian, type PedestrianPopulation, type TrafficBody } from './pedestrians';
import type { RagdollWorld } from './ragdoll';
import { isHauler, VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { cashInFrontSafe, launderSecLeft, launderTimeLeft } from '../modes/frontSafe';
import {
  hiddenCashCap,
  buyFrontBusiness,
  bustFine,
  IMPOUND_FEE,
  IMPOUND_WHERE,
  isIllicit,
  payImpoundFee,
  hiddenSlotCap,
  BELT_SLOTS,
  equippedTools,
  reservedHiddenSlots, hiddenCount,
  stashInTheOpen,
  RAID_EXPOSURE_RELIEF,
  raiseExposure,
  lowerExposure,
  EXPOSURE_MAX,
  hireAiFleetTruck,
  FRONT_DAILY_LAUNDER_CAP,
  FRONT_REFUSES_AT_HEAT,
  launderAtFront,
  loadCareerFromStorage,
  markEphemeralCareer,
  migrateCareerForCity,
  cleanFunds,
  payClean,
  packedForMove,
  purchaseHideout,
  saveCareerToStorage,
  startNextFreightJob,
  tickCareerEconomy,
  stashDirtyCash,
  takeFromStash,
} from '../modes/economy';
import { printerCash, refundLegacyRacks } from '../modes/printers';
import { recordStuntJump, SandboxSession } from '../modes/sandbox';
import { RoomSyncAdapter, type PeerStatePacket, type RoomTransport } from '../net/roomSync';
import {
  findNearestVehicleRearTrunk,
  stepAgentOnFoot,
  pushAgentOutOfVehicles,
  type CarBody,
  tryToggleEnterExitVehicle,
  findBoatLanding,
  liftAshore,
} from './agentPhysics';
import { buildShotFloorBoxes, castRay, strayed, type RayHit, type RayWorld } from './ballistics';
import { eyeView, spotInView, type ViewPose } from './patrolSightline';
import { carWalledOff, walledOff } from './walls';
import { BridgeLockdown } from './bridgeLockdown';
import { canSee, Perception } from './perception';
import { TamperWatch, type Picking } from './tamperWatch';
import { TunnelHunt } from './tunnelHunt';
import { CarRadio, type RadioNow } from './carRadio';
import { tellPaint } from '../data/carPaint';
import { PaintShop } from './paintShop';
import { HIDDEN_SPACE, toggleTuck, tuckedIn } from './hiddenSpace';
import type { Destination } from './inventory';
import { PoliceScanner, SCANNER, patrolsNear, type Patrol, type ScannerLine } from './policeScanner';
import { coopDeliverySplit, nearbyFishingBuddies, passengersAboard } from './coopLoops';
import { recordCleanTake, recordHeatEscape, recordReturnLoad, recordScoreMemory, recordStuntMemory } from './worldMemory';
import { isPart, JAMMER_RADIUS, PARTS } from '../data/benchParts';
import { bench, losePart, sellPart, townWeek } from '../modes/bench';
import { GEAR_RANGE, isPowerGear } from '../data/powerGear';
import { isWallItem, passesOver, wallSpot } from './wallPlacement';
import { handsBusy, startMaskUp, stepMaskUp } from './maskUp';
import { RideAlong } from './rideAlong';
import { CrewChat } from './crewChat';
import { CAR_THEFT, CHOP_PIN, carsToTow, chopPay, chopPinDone, civilianCarName, isTrafficTheft, stolenCarId, trafficInReach } from './carTheft';
import { trafficKind, trafficPaint } from './traffic';
import { liveSmuggleCrates, returnSmuggleCrates, slideOffRoof } from './smuggleCrates';
import {
  applySmuggleCrashPenalty,
  cancelSmuggleRun,
  createSmuggleHazardState,
  DAMAGE_DEPOSIT,
  evaluateDropSpotlight,
  getRadarCeilingM,
  recordDropEscrow,
  settleAirstripTouchdown,
  SMUGGLE_DEPOSIT,
  SMUGGLE_REBUY_CRATE_COST,
  stepRadarCeiling,
} from './smuggleHazards';
import { createPatrolClock, patrolPose, patrolRoute, stepPatrolClock, type PatrolClock } from './coastGuardPatrol';
import { openShopFronts, ShopGlass } from './shopGlass';
import { LITTER_BAG, LITTER_BAG_PAY } from '../data/litterConfig';
import { isBagFull, litterBagHint, pressServiceDesk, serviceDeskPrompt } from './litter';
import { SecurityCameras } from './securityCameras';
import { StoreRobbery } from './storeRobbery';
import { VaultRobberies, type HeistStep } from './vaultRobbery';
import type { StoreState } from './storeHeist';
import type { RobberyWorld } from './robberyBase';
import { OffRoad, WayBack } from './offRoad';
import { computeBotVehicleInput, driveToLane, inspectionChance, unwedge } from './botAI';
import { closedTo, closedToCars, PoliceFleet, type PoliceWorld } from './policeFleet';
import { FrontRaidTeam, isRaidCrew, type RaidWorld } from './frontRaidTeam';
import { SharedPolice } from './sharedPolice';
import {
  cashInCarriedItems,
  createItem,
  dropActiveItem,
  fillTrashBag,
  getActiveItem,
  giveItemToAgent,
  handOffActiveItem,
  loadItemIntoVehicleTrunk,
  loadOrUnloadVehicleTrunk,
  cabinRefusal,
  cargoOwner,
  whyNotInTrunk,
  spillOneItemOnImpact,
  stepWorldItems,
  tryPickupNearestItem,
  UsedItems,
  unloadItemFromVehicleTrunk,
} from './itemSystem';
import {
  buildBridgeBarricadeColliders,
  buildSolidColliders,
  distXZ,
  footprintsOverlap,
  getContainingInteriorBuilding,
  getDistrictAt,
  isInOutskirts,
  type SolidBox,
  querySupportSurface,
  solidsNear,
} from './math';
import { isBelowGround, sameLevel } from './belowGround';
import { CHOP_ID } from '../data/chopShop';
import { ChopLift } from './chopLift';
import { buildDoorColliders, buildGarageDoors, buildSecurityDoors, buildSwingDoors, doorInReach, lockedDoorAhead, pressDoor, reachAhead, stepDoors, takesCard, type DoorBody, type DoorState, type DoorUser } from './doors';
import { cashAdvice, LootAdvice } from './lootAdvice';
import { emptyStash, restock, stashTips } from './secretStash';
import { findShortcuts } from './shortcutDiscovery';
import { ItemScreens, type ScreenView, type Station } from './itemScreens';
import { isWreckedPlane, towPlaneHome, wreckedPlanePrompt } from './planeTow';
import { CRASH_DAMAGE } from './planePhysics';
import { validateCitySpatialInvariants } from './spatialValidator';
import { CrewOnFoot, aimShot, type CrewContext } from './crewOnFoot';
import { PoliceResponse, heatLadderAlert } from './policeResponse';
import { PoliceHelicopter, streetStops, underCover } from './policeHelicopter';
import { FriendHelicopters, friendRoadblocks, ladderNews } from './sharedLadder';
import { hospitalReport, takeHospitalLosses } from './hospital';
import { BleedOut, criticalPrompt, endOf, fallAway, FriendsInTrouble, mayGiveUp, savedInjury, type CriticalCause, type CriticalView } from './critical';
import {
  recoverVehicle,
  resolveVehicleToVehicleCollisions,
  stepVehiclePhysics,
} from './vehiclePhysics';
import { computeCargoMassKg } from './cargoWeight';
import { canVehicleSleep, isVehicleMoving } from './vehicleSleep';

export interface PrinterCard {
  name: string;
  status: PrinterStatus;
  printedToday: number;
  dailyMax: number;
  /** Whole dollars waiting inside */
  stored: number;
}

export interface PoliceStop {
  carId: string | null;
  anchor: Vec3 | null;
  pullOverSec: number;
  pushed?: boolean;
  progress: number;
  rate: number;
}

export type LockerAction = 'pack' | 'store' | 'take' | 'protect';
const SEEN_PICKING = 'You were seen picking a lock';

export interface SimSnapshot {
  /** An arrest a moment ago */
  bust: BustReport | null;
  /** In a cell, or doing community service */
  custody: CustodyView | null;
  quickCab: WaitingCab | null;
  cabRides: number;
  /** Duffels with seized goods in town, yours first */
  seizedGoods: { mine: boolean; name: string; leftSec: number; pos: Vec3; away: number }[];
  dispatch: ReturnType<GameSimulation['dispatchStatus']>;
  laptop: ReturnType<GameSimulation['laptopStatus']>;
  fleetRuns: readonly FleetRun[];
  keyRack: ReturnType<GameSimulation['rackStatus']>;
  locker: ReturnType<GameSimulation['lockerStatus']>;
  pedestrians: readonly Pedestrian[];
  civilianEvents: readonly CivilianEvent[];
  /** Killed officers, gang members and guards (#676) */
  botBodies: readonly BotBody[];
  /** What friends placed in their Hideouts (#721): only to be seen */
  friendPlaced: readonly ItemEntity[];
  /** You, thrown off your feet (#719) */
  knockdown: Knockdown | null;
  /** You, bleeding out at 0 health (#47) */
  critical: CriticalView | null;
  vehicles: VehicleState[];
  agents: AgentState[];
  items: ItemEntity[];
  peers: PeerStatePacket[];
  localAgent: AgentState;
  localVehicle: VehicleState | null;
  /** The radio of the vehicle you sit in (#404); null on foot */
  radio: RadioNow | null;
  /** Reactive scanner/DJ sting on the car radio (#735) */
  radioSting: string | null;
  /** The police scanner you can hear, and the call on it (#954) */
  scannerOn: boolean;
  scannerLine: ScannerLine | null;
  hud: SandboxHUDState;
  career: CareerEconomyState;
  townClock: TownClock;
  taxi: TaxiShift | null;
  /** The getaway job you are on (#810) */
  getaway: GetawayView | null;
  /** The time trial you are in, or how the last one just went (#810) */
  trial: TrialView | null;
  /** People waiting for a cab */
  cabCalls: readonly CabCall[];
  /** The street order the job card shows (#3) */
  streetOrder: StreetOrder | null;
  nextContract: typeof dispatchJobs[number];
  /** The run on offer as a return load at the bay you're at (index in FREIGHT_JOBS) */
  returnLoadIndex: number | null;
  /** What it would pay right now, curfew bonus included */
  nextContractPay: number;
  policeStop: PoliceStop | null;
  activeHeist: ActiveHeistProgress | null;
  currentDistrict: string;
  inOutskirts: boolean;
  contextPrompt: string | null;
  /** The money printer you're looking at (#287) */
  printerCard: PrinterCard | null;
  /** The item screen that's open (#542) */
  screen: ScreenView | null;
  /** 0..1 while [E] is held to take a held-up person's wallet (#380); null otherwise */
  /** The Gem Exchange robbery (#558), its warning's countdown when you are near, and whether your drill is on the safe */
  store: StoreState;
  storeAlarmSec: number | null;
  drillOut: boolean;
  /** At the casino or the precinct: the clock that matters most, and the next thing to do */
  heistTimer: { label: string; sec: number } | null;
  heistStep: HeistStep | null;
  /** The lock being picked (#885) */
  lock: LockState | null;
  roomId: string;
  peerCount: number;
  /** A smuggling run is on, but all its crates are lost */
  smuggleCratesGone: boolean;
  /** Live smuggling radar/spotlight/escrow state (#6) */
  smuggleHazard: {
    radarLocked: boolean;
    radarGraceLeft: number;
    ceilingM: number;
    airstripHot: boolean;
    escrowCleanCash: number;
    heldDeposit: number;
  } | null;
  isHost: boolean;
  wsConnected: boolean;
  shotEvents: ShotEvent[];
  collectedLitterIds: string[];
  collectedBinIds: string[];
}

const LOCAL_AGENT_ID = 'local_runner';
/** What a friend's hand slot says when they hold a gun */
const GUN_LABELS: ReadonlySet<string> = new Set(Object.values(GUNS).map((g) => g.label));
/** How close you stand to use a printer, measured to its middle */
const PRINTER_REACH: Record<PrinterKind, number> = { printer_small: 2.5, printer_medium: 2.7, printer_huge: 3.3 };
const PRINTER_SAVE_SEC = 5;
/** How long a rest at your bed takes */
const REST_SEC = 3;
const GUN_SAVE_SEC = 2;
/** The bust card stays up this long */
/** An arrest looks this far around you for a car you used */
const SEARCH_M = 24;
const TOWN_BERTHS = 'Marsh Point Boathouses';
const KEYS_HELD = 'The police have your keys until your community service is done';
/** A Hideout Raid (#45) searches the ground and parked cars this close to your hideout */
const HIDEOUT_RAID_RADIUS = 24;
/** Metres between parking bays in the precinct impound lot (#44); the lot strip holds about four cars */
const IMPOUND_BAY_SPACING = 6;
/** Seconds a second Accept press has to confirm replacing the active contract */
const REPLACE_CONTRACT_CONFIRM_SEC = 8;
/** Integrity (percentage points) a freight pallet loses per metre carried on foot, so a van or truck trunk always pays better. */
const PALLET_HAND_CARRY_LOSS_PER_M = 0.12;
/** Loose e-waste scattered around the city and Outskirts; scoop with a Community Service bag from City Hall. */

/** Repair & Respray: a wreck (disabled) costs the full price; otherwise the price follows the damage, rounded to $10. */
export const REPAIR_FULL_COST = 800;
export const REPAIR_MIN_COST = 50;
export const RAM_BUMPER_COST = 2500;
export function repairCost(v: { health: number; maxHealth: number; disabled: boolean; flats?: number }): number {
  if (v.disabled) return REPAIR_FULL_COST;
  const damage = Math.max(0, Math.min(1, (v.maxHealth - v.health) / v.maxHealth));
  return Math.max(REPAIR_MIN_COST, Math.min(REPAIR_FULL_COST, Math.round((REPAIR_FULL_COST * damage) / 10) * 10 + flatCount(v) * TYRE_COST));
}

/** Metres the on-foot camera sits behind the player (cameraRig.ts FOOT_BOOM_BACK) */
const CHASE_CAMERA_BACK = 4.4;

/** A smuggling run (#256): crates per run, the Dirty Cash each pays, and how close to the drop's pad counts */
const SMUGGLE_CRATES = 2;
const SMUGGLE_PAY_PER_CRATE = 6000;
const SMUGGLE_DROP_RADIUS = 3.4;
/** Air-drops (#257): how low and slow the plane must fly to kick a crate out, and how close it must land to count */
const AIR_DROP_MAX_ALT = 90;
const AIR_DROP_MAX_SPEED = 42;
const AIR_DROP_ZONE = 14;
const SMUGGLE_DROP_NAMES: Record<string, string> = {
  smuggle_drop_lighthouse: 'Lighthouse Island drop',
  smuggle_drop_cay: "Smugglers' Cay drop",
  smuggle_drop_rocky: 'Rocky Island drop',
};

/** Cached immutable static colliders per city geometry (survives shallow city clones in GameSimulation). */
interface CachedCityColliders {
  pillars: CityConfig['pillars'];
  parapets: CityConfig['parapets'];
  decks: CityConfig['decks'];
  bridges: CityConfig['bridges'];
  props: CityConfig['props'];
  tunnels: CityConfig['tunnels'];
  staticColliders: SolidBox[];
  shotColliders: SolidBox[];
  bulletColliders: SolidBox[];
}
const cityCollidersCache = new WeakMap<CityConfig['buildings'], CachedCityColliders>();

function getCityColliders(city: CityConfig): Pick<CachedCityColliders, 'staticColliders' | 'shotColliders' | 'bulletColliders'> {
  const hit = cityCollidersCache.get(city.buildings);
  if (
    hit &&
    hit.pillars === city.pillars &&
    hit.parapets === city.parapets &&
    hit.decks === city.decks &&
    hit.bridges === city.bridges &&
    hit.props === city.props &&
    hit.tunnels === city.tunnels
  ) {
    return hit;
  }
  const staticColliders = fixSolids(buildSolidColliders(city));
  const shotColliders = [...staticColliders, ...buildShotFloorBoxes(city)];
  const entry: CachedCityColliders = {
    pillars: city.pillars,
    parapets: city.parapets,
    decks: city.decks,
    bridges: city.bridges,
    props: city.props,
    tunnels: city.tunnels,
    staticColliders,
    shotColliders,
    bulletColliders: openShopFronts(city, shotColliders),
  };
  cityCollidersCache.set(city.buildings, entry);
  return entry;
}

/** Friends shooting friends (#720). Metres. */
const FRIEND_FIRE = {
  /** How far from where their game last put them a shot may start, and past the gun's reach it may still land */
  fromSlack: 4,
  /** How far from you a bullet that hit you in their game may land in yours: they see you a moment late */
  hitSlack: 3,
  /** The last bullet's shove, in civilians' shot pushes */
  downPush: 1.5,
} as const;

export class GameSimulation {
  public readonly fishing: Fishing;
  public readonly roulette: Roulette;
  /** Paintings that can be cut out of their frames (#859) */
  public readonly canvases = new CanvasCutting();
  /** The local player's hand in an alarm box (#888) */
  public readonly wires = new WirePanel();
  public readonly benchHands = new BenchHands();
  private dumpsters!: DumpsterSearch;
  private readonly jammerHand = new JammerHand((text) => this.sandbox.pushEvent(text, 'info'));
  public readonly city: CityConfig;
  public elevators: Elevators;
  public readonly tower = new TowerStations(() => this.solidColliders);
  public readonly staticColliders: SolidBox[];
  /** Prop-library props: rigid ones block, light ones get knocked over by fast vehicles */
  public readonly props: PropField;
  /** Static colliders plus deck and bridge floor slabs: everything a bullet can hit that never moves */
  /** The Gem Exchange robbery (#558) */
  public readonly robbery: StoreRobbery;
  public readonly cameras: SecurityCameras;
  /** The casino's vault and the precinct's evidence cage */
  public readonly vaults: VaultRobberies;
  private readonly shotColliders: SolidBox[];
  /** `shotColliders` with the see-through shop windows open: what stops a bullet, not what blocks sight (#514) */
  private readonly bulletColliders: SolidBox[];
  private _spatialReport: SpatialValidationReport | undefined;
  /** Lazy spatial validation report so scenario runs don't re-raycast the static city 85+ times (#269). */
  public get spatialReport(): SpatialValidationReport {
    return (this._spatialReport ??= validateCitySpatialInvariants(this.city));
  }
  /** Working doors: garages and hangars (#273), shops and public buildings (#280). And what they block right now (a new array whenever that changes) */
  public readonly doors: DoorState[];
  public doorColliders: SolidBox[];
  /** The SynChem lab's machines, drawers and freezers */
  public readonly lab = new LabStations();
  /** The static colliders and the doors together, rebuilt only when a door moves */
  private solidColliders: SolidBox[];
  private readonly beaconBoxes: SolidBox[];
  public readonly sandbox = new SandboxSession();
  public readonly roomSync: RoomSyncAdapter;
  /** Riding as a passenger with a friend (#238) */
  public readonly rideAlong: RideAlong;
  /** Crew chat and quick calls (#760) */
  public readonly crewChat: CrewChat;
  public readonly carRadio = new CarRadio(this);
  public readonly scanner = new PoliceScanner();
  private readonly bridgeLockdown = new BridgeLockdown();
  public readonly localPlayerId = 'local';
  public readonly players = new Map<string, PlayerSession>();
  public readonly rng: SimRng;
  public idGen: SimIdGen;
  public townClock: TownClock;
  /** Keeps `townClock` the same for everyone in town */
  public readonly townTime: TownTime;

  public get career(): CareerEconomyState {
    return this.players.get(this.localPlayerId)!.career;
  }

  public set career(next: CareerEconomyState) {
    const existing = this.players.get(this.localPlayerId);
    if (existing) {
      existing.career = next;
      existing.bayIndex = next.bayIndex;
    } else {
      this.players.set(this.localPlayerId, {
        playerId: this.localPlayerId,
        agentId: LOCAL_AGENT_ID,
        bayIndex: next.bayIndex,
        career: next,
        online: true,
      });
    }
  }

  public getPlayer(playerId: string): PlayerSession | undefined {
    return this.players.get(playerId);
  }

  public getPlayerAgent(playerId: string): AgentState | undefined {
    const session = this.players.get(playerId);
    if (!session) return undefined;
    return this.agents.find((a) => a.id === session.agentId);
  }

  public registerPlayer(session: PlayerSession): void {
    if (session.playerId !== this.localPlayerId) markEphemeralCareer(session.career);
    this.players.set(session.playerId, session);
  }

  public setPlayerOnline(playerId: string, online: boolean): void {
    const session = this.players.get(playerId);
    if (session) session.online = online;
  }

  public nextId(prefix: string): string {
    const id = this.idGen.nextId(prefix);
    const localSession = this.players.get(this.localPlayerId);
    if (localSession) localSession.career.nextIdSeq = this.idGen.seq;
    return id;
  }

  private readonly modules: SimFeatureModule[] = [];
  /** Locked Smuggled Crates (#15): spawns, cracking and the reel's result */
  public readonly lockedCrates = new LockedCratesModule(this);
  private moduleContext?: SimContext;

  private getModuleContext(): SimContext {
    if (!this.moduleContext) {
      const sim = this;
      this.moduleContext = {
        get city() { return sim.city; },
        get townClock() { return sim.townClock; },
        get rng() { return sim.rng; },
        nextId: (prefix: string) => sim.nextId(prefix),
        getPlayer: (playerId: string) => sim.getPlayer(playerId),
        getPlayerAgent: (playerId: string) => sim.getPlayerAgent(playerId),
        pushEvent: (playerId: string, text: string, tone: 'info' | 'gold' | 'alert' | 'success' = 'info') => {
          if (playerId === sim.localPlayerId) sim.sandbox.pushEvent(text, tone);
        },
        get items() { return sim.items; },
        get vehicles() { return sim.vehicles; },
        get agents() { return sim.agents; },
      };
    }
    return this.moduleContext;
  }

  public registerModule(mod: SimFeatureModule): void {
    if (this.modules.some((m) => m.id === mod.id)) return;
    this.modules.push(mod);
  }

  public dispatchCommand(playerId: string, cmd: SimCommand): boolean {
    const session = this.players.get(playerId);
    if (!session || !session.online) return false;
    const ctx = this.getModuleContext();
    for (const mod of this.modules) {
      if (mod.handleCommand?.(ctx, playerId, cmd)) return true;
    }
    return false;
  }

  public vehicles: VehicleState[] = [];
  private readonly savedFleet = new Map<string, VehicleState>();

  private trackVehicle(car: VehicleState, key: string): void {
    const saved = this.career.vehicleCondition[key];
    if (saved && Number.isFinite(saved.health)) {
      car.health = Math.max(0, Math.min(car.maxHealth, saved.health));
      car.disabled = car.health === 0;
    }
    car.hasRamBumper = saved?.hasRamBumper === true;
    car.scanner = saved?.scanner === true;
    car.hiddenSpace = saved?.hiddenSpace === true;
    car.flats = saved?.flats ?? 0;
    if (saved?.paint) Object.assign(car, saved.paint);
    this.savedFleet.set(key, car);
  }

  private syncVehicleCondition(): boolean {
    let changed = false;
    for (const [id, { health, hasRamBumper, flats = 0, scanner = false, hiddenSpace = false }] of this.savedFleet) {
      const saved = this.career.vehicleCondition[id];
      if (saved?.health === health && saved.hasRamBumper === hasRamBumper && (saved.flats ?? 0) === flats
        && (saved.scanner ?? false) === scanner && (saved.hiddenSpace ?? false) === hiddenSpace) continue;
      this.career.vehicleCondition[id] = { ...(saved?.paint && { paint: saved.paint }), health, hasRamBumper, ...(flats && { flats }), ...(scanner && { scanner }), ...(hiddenSpace && { hiddenSpace }) };
      changed = true;
    }
    return changed;
  }
  public agents: AgentState[] = [];
  public population?: PedestrianPopulation;
  public readonly botBodies = new BotBodies();
  /** What friends placed in their Hideouts (#721) */
  public readonly sharedPlaced = new SharedPlaced();
  /** The tow truck's winch and what is on it (#865) */
  public readonly towing: Towing = new Towing(() => this.props, {
    cars: () => this.friendCars.cars,
    taken: (what) => this.friendTows.holder(what) !== null,
    adopt: (car) => {
      const owner = car.ownerId && this.roomSync.peers.get(car.ownerId);
      return owner && owner.parked?.id ? this.friendTows.adopt(car, owner.peerId, owner.parked.id, owner.name, this.vehicles) : null;
    },
  });
  /** Friends' tow trucks, and friends' cars on yours */
  public readonly friendTows: FriendTows = new FriendTows(this.towing, () => this.city, (id) => this.townCars.known(id));
  /** Thrown off your feet by a vehicle (#719) */
  public readonly knockdown = new PlayerKnockdown();
  /** Holding [E] over a friend on the ground (#753) */
  readonly helpUp = new HelpUpHold();
  /** Cars the local player is driving, or jumped out of and that haven't stopped since */
  private setRolling = new Set<string>();
  /** Structures by area, for the many ground lookups of falling people */
  public policeStop: PoliceStop | null = null;
  /** Injectable for repeatable discretionary Search Zone checks. */
  public stopRoll: () => number;
  private nextStopCheck = 0;
  private zoneRollAt = 0;
  private ramUntil = 0;
  /** another car just shoved yours: where that throws you is not your doing */
  private shovedUntil = 0;
  public readonly perception = new Perception();
  private readonly tunnelHunt = new TunnelHunt();
  public readonly glass: ShopGlass;
  public traffic?: import('./traffic').TrafficFleet;
  public patrolFleet?: import('./traffic').TrafficFleet;
  private readonly initializedPatrols = new WeakSet<VehicleState>();
  public items: ItemEntity[] = [];
  private policeRamCooldownSec = 0;
  public activeHeist: ActiveHeistProgress | null = null;
  /** The lock being picked: a parked car's or a shop till's (#885) */
  public readonly locks = new LockPicking();
  /** Who has seen someone at a lock (#885) */
  readonly tamper = new TamperWatch();
  /** Live ghost preview while the player is in Hideout Placement Mode (#220, ADR-022) */
  public placementPreview: PlacementPreviewState | null = null;
  private placementYawOffset = 0;
  private placementSnapEnabled = true;
  public elapsedSec = 0;
  private burstReportedSec = -Infinity;
  /** Recent pistol shots (newest last, capped) for the renderer: tracer, muzzle flash, impact, sound */
  public shotEvents: ShotEvent[] = [];
  private shotSeq = 0;
  /** Seconds until fired rounds are saved; null when nothing is waiting */
  private gunSaveSec: number | null = null;
  /** A click that lands during the pistol's cooldown still fires once the cooldown ends (seconds left) */
  private fireBufferSec = 0;
  private fireBufferInput: { origin: PlayerInput['aimOrigin']; dir: PlayerInput['aimDir'] } | null = null;

  /** the run is still on, but none of its crates are: lost at sea, seized, or left behind by a reload */
  private smuggleCratesGone = false;
  /** ensures the "airstrip hot" alert fires once per wait */
  private smuggleHotNotified = false;
  /** shared Coast Guard patrol clock so visuals and spotlight detection stay frame-identical (#6) */
  public readonly patrolClock: PatrolClock = createPatrolClock();
  /** holding the throttle at the edge of the map says so once, not every bounce */
  private mapEdgeQuietUntil = 0;
  /** crates kicked out of a plane and still falling, or just landed (#257) */
  private airDroppedCrates = new Set<string>();
  private readonly usedItems = new UsedItems();
  private collectedLitterIds: Set<string> = new Set();
  private collectedBinIds: Set<string> = new Set();
  private lastLitterResetDay = 1;
  readonly sharedHeists: SharedHeists;
  /** Who owns the elevators' rides in town (#779) */
  readonly sharedLifts = new SharedElevators();
  readonly sharedLoot: SharedLoot;
  /** The last arrest, for the bust card, and the cab that waits after it (#804) */
  public bust: BustReport | null = null;
  public readonly quickCab = new QuickCab();
  public readonly custody = new CustodyDesk(this);
  /** Cash friends hand each other (#778) */
  readonly cashGifts: CashGifts;
  readonly crewHomes: CrewHomes;
  readonly friendCars = new FriendCars();
  /** Friends' cars shot and rammed (#750) */
  private readonly friendCarHits = new FriendCarDamage();
  /** The parked cars that belong to nobody, as hurt here as in friends' games (#750) */
  private readonly townCars: TownCars;
  /** The horn, tyres and crashes of the vehicle the player drives (#782) */
  readonly carNoise = new CarNoise();
  readonly nearMiss = new NearMiss();
  private readonly friendPoses = new FriendPoses();
  /** The police chasing friends, solid here (#763) */
  readonly friendCruisers = new FriendCruisers();
  /** And their officers on foot (#768) */
  readonly friendOfficers = new FriendOfficers();
  private readonly sharedOfficers = new SharedOfficers();
  private policeRespawnTimers: Map<string, number> = new Map();
  /** Police and gang drivers out of their cars on foot (#461) */
  private crewOnFoot = new CrewOnFoot();
  /** The heat ladder on the road: PIT, blockades, spike strips, cruisers shooting (#47) */
  public readonly policeResponse = new PoliceResponse();
  /** The police helicopter from Heat 4 (#47) */
  public readonly helicopter = new PoliceHelicopter();
  /** The ones after your friends */
  public readonly friendHelicopters = new FriendHelicopters();
  /** Lying at 0 health (#47); the state itself is career.critical, so a reload keeps it */
  private readonly bleedOut = new BleedOut();
  private readonly friendsInTrouble = new FriendsInTrouble();
  private readonly policeFleet = new PoliceFleet();
  private readonly sharedPolice = new SharedPolice();
  private noCarBoxes?: SolidBox[];
  /** The ways over open ground to whoever the police are after (#940) */
  private readonly offRoad = new OffRoad();
  private readonly wayBack = new WayBack();
  /** The police who come for a Front's safe (#517) */
  public readonly frontRaid = new FrontRaidTeam();
  private peakHeat = 0;
  /** Stash tips already texted (#23) */
  private knownTips: string[] = [];
  private chopShopCooldownSec = 0;
  /** The car the chop shop is working on (#668) */
  public readonly chopLift = new ChopLift();
  public get chopBusySec(): number { return this.chopShopCooldownSec; }
  private carsStolen = 0;
  /** Vehicle ID whose trunk was just manually closed with [E]; skips auto-open until leaving rear reach */
  private suppressedAutoOpenTrunkId: string | null = null;
  /** Sim time until which a second Accept replaces the active contract (asked to confirm first) */
  private replaceContractUntil = 0;
  /** The screens that usable items open with [E] (#542) */
  public readonly screens = new ItemScreens(this);
  public taxi: TaxiShift | null = null;
  public readonly cabBoard = new CabBoard(() => this.city);
  /** Customers texting the burner phone (#3) */
  public readonly streetOrders = new StreetOrderRuns(this);
  /** Marked cars to move at night (#810) */
  public readonly getaway = new GetawayRuns(this);
  public readonly trials = new TimeTrials(this);
  /** The parcel of the laptop order, from the Dead-Drop to your home (#672) */
  public readonly storeParcel = new StoreParcel(this);

  public taxiAction(action: TaxiAction) {
    this.dispatchCommand(this.localPlayerId, { type: 'taxi', payload: action });
  }

  private replacementOffer = -1;

  private readonly starterBayIndex?: number;
  private readonly homeBayByBuildingId: Map<string, number> = new Map();

  constructor(
    roomId = 'harbor-heat-01',
    /** A relay's address, or the crew server that let this player in: then it also gave them their bay */
    link?: string | (RoomTransport & { readonly bayIndex: number }),
    city = HARBOR_CITY,
    private readonly careerProfile?: string,
    preferredBay?: number,
    seed?: number,
  ) {
    const crew = typeof link === 'object' ? link : undefined;
    if (crew) preferredBay = crew.bayIndex;
    this.rng = createSimRng(seed);
    this.idGen = createIdGen(0);
    this.townClock = createTownClock(360, 0, 1);
    this.stopRoll = () => this.rng.next();
    this.fleetRoll = () => this.rng.next();
    this.hideoutRaidRoll = () => this.rng.next();
    const selectedBay = city.garageBays.find((bay) => bay.bayIndex === preferredBay)?.bayIndex ?? 1;
    const ids = starterBayPlacementIds(selectedBay);
    this.starterBayIndex = city.placements[ids.entry] ? selectedBay : undefined;
    for (const [key, placement] of Object.entries(city.placements)) {
      const m = /^starter_bay_(\d+)_entry$/.exec(key);
      if (m) this.homeBayByBuildingId.set(placement.siteId, Number(m[1]));
    }
    for (const b of city.buildings) {
      if (b.garageBayNumber !== undefined) this.homeBayByBuildingId.set(b.id, b.garageBayNumber);
    }
    this.city = this.starterBayIndex ? {
      ...city,
      initialDrivePlacementId: preferredBay === selectedBay ? undefined : city.initialDrivePlacementId,
      placements: {
        ...city.placements,
        hideout: city.placements[ids.entry],
        hideout_vehicle_return: city.placements[ids.parking],
        hideout_agent_return: city.placements[ids.returnWalkway],
      },
    } : { ...city, placements: { ...city.placements } };
    this.fishing = new Fishing(this.city);
    this.roulette = new Roulette(this.city);
    this.fishing.roll = () => this.rng.next();
    const cachedColliders = getCityColliders(this.city);
    this.staticColliders = cachedColliders.staticColliders;
    this.props = new PropField(this.city);
    this.shotColliders = cachedColliders.shotColliders;
    this.bulletColliders = cachedColliders.bulletColliders;
    this.doors = [...buildGarageDoors(this.city), ...buildSwingDoors(this.city), ...buildSecurityDoors(this.city)].map((def) => ({ def, open: 0, hold: 0, moving: 0 }));
    this.glass = new ShopGlass(this.city, this.doors, pane => {
      this.perception.notice('glass', pane);
      this.roomSync.sendGlassBreak([pane.id]);
    });
    this.beaconBoxes = beaconFootBoxes(this.city);
    this.doorColliders = buildDoorColliders(this.doors);
    this.elevators = new Elevators(this.city);
    this.solidColliders = joinSolids(this.staticColliders, this.doorColliders, this.elevators.colliders());

    this.roomSync = new RoomSyncAdapter(
      roomId,
      {
        onRemoteEvent: (text) => this.sandbox.pushEvent(text, 'info'),
        brokenPanes: () => this.glass.broken.keys(),
        onGlass: (ids, historical) => this.glass.receive(ids, historical),
        onTownTime: (days) => this.townTime.hear(days),
        store: () => this.robbery.state,
        onStore: (state) => this.robbery.onState(state),
        onStoreAct: (from, act) => this.robbery.onAct(from, act),
        vaults: () => this.vaults.states(),
        onVault: (state) => this.vaults.onState(state),
        onVaultAct: (from, heist, act) => this.vaults.onAct(from, heist, act),
        onHostWorldSync: (blockedBridgeIds) => {
          this.bridgeLockdown.acceptHostList(this.career, this.roomSync, blockedBridgeIds);
        },
        knockedProps: (onlyMine) => this.props.snapshot(this.elapsedSec, onlyMine),
        onProps: (props, first, historical) => this.props.receive(props, this.elapsedSec, first, historical),
        onPropsUp: (ids) => this.props.standUp(ids, this.elapsedSec),
        onLoot: (msg) => this.sharedLoot.hear(msg),
        onCash: (msg) => this.cashGifts.hear(msg),
        onHome: (msg) => this.crewHomes.hear(msg),
        onShot: (peerId, shot) => this.hearFriendShot(peerId, shot),
        onBotBullet: (_peerId, bullet) => this.takeBotBullet(bullet),
        onCarRam: (peerId, ram) => this.carHurt(peerId, 'rammed', this.friendCarHits.ram(this.roomSync.peers.get(peerId), ram, this.ownCar(), this.drivingOwnCar(), this.elapsedSec)),
        onCrowd: (peerId, crowd) => this.population && this.sharedCrowd.hear(this.population, this.roomSync.peerId, peerId, crowd),
        onCrowdHit: (peerId, hit) => this.population && this.sharedCrowd.applyHit(this.population, peerId, this.roomSync.peers.get(peerId)?.pos, hit),
        onCrowdAct: (peerId, act) => this.population && this.sharedCrowd.applyAct(this.population, this.roomSync.peers.get(peerId)?.pos, act),
        onCopHit: (peerId, hit) => this.copHitByFriend(peerId, hit),
        onOfficerHit: (peerId, hit) => this.officerHitByFriend(peerId, hit),
        onElevators: (peerId, lifts) => this.sharedLifts.hear(this.elevators, this.roomSync.peerId, peerId, lifts),
        onElevatorCall: (peerId, call) => this.sharedLifts.call(this.elevators, this.roomSync.peers.get(peerId), call),
        onTraffic: (peerId, wire) => this.traffic && this.sharedTraffic.hear(this.traffic, this.roomSync.peerId, peerId, wire),
        onTrafficBump: (peerId, bump) => this.traffic && this.sharedTraffic.applyBump(this.traffic, this.roomSync.peers.get(peerId)?.pos, bump),
        onBridgeSmashed: (bridgeId) => this.bridgeLockdown.smash(this.career, bridgeId),
        onDoorPressed: (doorId, holdSec) => {
          // a crewmate picking a floor: whoever shares the cab goes too
          const lift = /^(lift_\w+)-(\d+)-(\d+)$/.exec(doorId);
          if (lift && !this.sharedLifts.following) this.elevators.start(lift[1], Number(lift[2]), Number(lift[3]));
          const door = this.doors.find(({ def }) => def.id === doorId);
          if (door) pressDoor(door, holdSec);
        },
        tills: () => this.tills,
        onTills: (tills) => this.stickUps.merge(this.tills, tills),
        onTillClaim: (shopId, visit, peerId) => this.stickUps.grant(this.tills, shopId, visit, peerId),
        onRadioTuned: (peerId, setting) => this.carRadio.tunedBy(peerId, setting),
        onPlaced: (peerId, items) => this.sharedPlaced.hear(peerId, items),
        onCrewSay: (peerId, text, n) => this.crewChat.hearSay(peerId, text, n),
        onCrewPing: (peerId, call, at, n) => this.crewChat.hearPing(peerId, call, at, n),
        onCoopDrop: (peerId) => {
          const aboard = this.roomSync.peers.get(peerId)?.riding?.driverId === this.roomSync.peerId;
          const me = this.getLocalAgent();
          const lv = this.getLocalVehicle();
          if (aboard && lv && VEHICLE_ARCHETYPES[lv.archetype].air && !lv.grounded) this.tryKickOutCrate(me, lv);
        },
        onCoopPayout: (peerId, amount, currency, label) => {
          if (this.rideAlong.ride?.driverId !== peerId) return;
          if (currency !== 'clean' && currency !== 'dirty') return;
          if (currency === 'dirty') this.career.dirtyCash += amount;
          else this.career.cleanCash += amount;
          saveCareerToStorage(this.career);
          this.sandbox.pushEvent(`CREW ASSIST PAYOUT: +$${amount.toLocaleString()} ${currency === 'dirty' ? 'Dirty' : 'Clean'} Cash (${label})!`, 'gold');
        },
        onBreakOut: (peerId) => this.custody.takeBreakOut(this.roomSync.peers.get(peerId)),
        onLitterHelp: (peerId, litter) => this.custody.takeHelp(this.roomSync.peers.get(peerId), litter),
        onHelpUp: (peerId) => {
          const helper = this.roomSync.peers.get(peerId);
          if (!takeHelpUp(this.knockdown, this.getLocalAgent(), helper)) return;
          this.career.critical = undefined;
          saveCareerToStorage(this.career);
          this.sandbox.pushEvent(`${helper!.name} helped you up. (${Math.round(this.getLocalAgent().health)} HP)`, 'success');
        },
        onLockNoise: (peerId, kind) => {
          const at = this.roomSync.isHost && this.roomSync.peers.get(peerId)?.pos;
          if (at) this.hearLock(at, kind);
        },
        onSpotted: (level) => {
          const me = this.getLocalAgent();
          if (me.alive && !this.career.critical && !isInOutskirts(this.city, me.pos.z) && level > this.career.heat) this.addHeat(level - this.career.heat, SEEN_PICKING);
        },
      },
      typeof link === 'string' ? link : undefined,
      crew
    );
    this.sharedHeists = new SharedHeists(this.roomSync);
    this.sharedLoot = new SharedLoot(this.roomSync, (item) => this.receiveLoot(item), (text) => this.sandbox.pushEvent(text, 'info'),
      () => saveCareerToStorage(this.career));
    this.cashGifts = new CashGifts(this.roomSync, () => this.career, (text, tone) => this.sandbox.pushEvent(text, tone), () => saveCareerToStorage(this.career));
    this.townCars = new TownCars(this.city);
    this.crewHomes = new CrewHomes(this.roomSync, (id) => this.buyHideout(id), (text) => this.sandbox.pushEvent(text, 'info'));
    const dice = createSimRng(seed); // its own, so a robbery never changes what the rest of the town rolls
    const world: RobberyWorld = {
      city: this.city, net: () => this.roomSync, agents: () => this.agents, items: () => this.items, career: () => this.career,
      doors: this.doors, shotBoxes: this.shotColliders, walls: this.staticColliders, doorBoxes: () => this.doorColliders,
      random: () => dice.next(), say: (text, tone) => this.sandbox.pushEvent(text, tone), armed: (a) => this.armedOnFoot(a),
      bell: (at) => this.perception.alarm(at), seen: () => this.addHeat(1, 'You were seen robbing the store'),
      shotDown: (a, from) => this.injure(a, 'police', { from }), arrested: (a) => this.triggerBusted(a), shot: (e) => this.storeCrewShot(e), drillInUse: () => this.robbery.drillOut || this.vaults.drillOut, panel: this.wires,
      clock: () => ({ hour: townHours(this.townClock), day: this.townClock.day }),
    };
    this.robbery = new StoreRobbery(world);
    const vaultDice = createSimRng(seed);
    this.vaults = new VaultRobberies({ ...world, random: () => vaultDice.next(), seen: () => this.addHeat(1, 'You were seen robbing the place') });
    this.perception.onReport = (at) => this.vaults.policeCalled(at);
    this.dumpsters = new DumpsterSearch({
      city: this.city, day: () => this.townClock.day, career: () => this.career, friends: () => this.roomSync.peers.values(),
      propAt: (id) => { const b = this.props.bodies.find((p) => p.id === id); return b ? { ...(b.rigid?.pos ?? b.rest), y: b.rest.y } : null; },
      say: (text, tone) => this.sandbox.pushEvent(text, tone), save: () => saveCareerToStorage(this.career),
    });
    this.perception.jammed = (at) => this.callBlocked(at);
    this.cameras = new SecurityCameras({
      city: this.city, walls: this.shotColliders, solids: this.staticColliders, doors: () => this.doorColliders, clock: () => this.townClock,
      friends: () => this.roomSync.peers.values(), armed: (a) => this.armedOnFoot(a),
      busy: (a) => Boolean(doorInReach(this.doors, this.localDoorUser(a)) || this.nearestLoose(a)),
      evidence: (at, radius) => this.heistEvidence(at, radius), alarm: (at) => this.perception.alarm(at),
      jammed: (at) => this.callBlocked(at),
      noise: (at) => { if (this.roomSync.isHost) this.perception.notice('glass', at); }, say: (text, tone) => this.sandbox.pushEvent(text, tone),
    });
    this.stickUps = new StickUps(this.city, {
      peerId: () => this.roomSync.peerId,
      isHost: () => this.roomSync.isHost,
      claim: (shopId, visit) => this.roomSync.sendTillClaim(shopId, visit),
      share: (tills) => this.roomSync.sendTills(tills),
      pay: (cash) => this.takeTillCash(cash),
      heat: (amount, reason) => this.addCrimeHeat(amount, reason),
      jammed: (at) => this.callBlocked(at),
      say: (text, tone) => this.sandbox.pushEvent(text, tone),
    });
    this.rideAlong = new RideAlong(this.roomSync, this.city, (text, tone) => this.sandbox.pushEvent(text, tone));
    this.townTime = new TownTime(this.roomSync);

    this.career = loadCareerFromStorage(this.starterBayIndex ?? this.roomSync.assignedBayIndex, this.careerProfile);
    this.rideAlong.canReach = (from, to) => !walledOff(from, to, this.solidColliders);
    migrateCareerForCity(this.career, this.city);
    this.idGen = createIdGen(this.career.nextIdSeq ?? 0);
    this.townClock = restoreTownClock(this.career);
    this.registerModule(createTaxiModule(this));
    this.registerModule(this.lockedCrates);
    this.registerModule(createFleetAppModule(this));
    this.registerModule(this.streetOrders);
    this.registerModule(this.getaway);
    this.registerModule(this.trials);
    this.registerModule(createWelcomeModule(this));
    this.registerModule(createRacerTexts(this));
    this.registerModule(this.crewChat = new CrewChat(() => this.roomSync, () => this.career.bayIndex, (text, tone) => this.sandbox.pushEvent(text, tone)));
    this.resetWorld();
    this.roomSync.open();
  }

  private playerName = '';

  /** The name friends see (#563); '' keeps the default one */
  public setPlayerName(name: string): void {
    this.playerName = name;
    if (name) this.getLocalAgent().name = name;
  }

  public getLocalAgent(): AgentState {
    return this.agents[0];
  }

  public getLocalVehicle(): VehicleState | null {
    const local = this.getLocalAgent();
    if (!local.vehicleId) return null;
    return this.vehicles.find((v) => v.id === local.vehicleId) ?? null;
  }

  /** Metres along the ground, or endless when the street lies between them (#643) */
  private apart(a: Vec3, b: Vec3): number {
    return sameLevel(this.city, a, b) ? distXZ(a, b) : Infinity;
  }

  /**
   * The vehicle a hideout or garage service applies to: the one the player is driving, otherwise the nearest
   * vehicle they own within 30 m that nobody else is driving. Never someone else's car across the map.
   */
  public getServiceVehicle(accepts: (v: VehicleState) => boolean = () => true): VehicleState | null {
    const local = this.getLocalAgent();
    const driving = this.getLocalVehicle();
    if (driving) return accepts(driving) ? driving : null;
    let best: VehicleState | null = null;
    let bestDist = 30;
    for (const v of this.vehicles) {
      if (v.ownerId !== local.id || (v.driverId && v.driverId !== local.id) || !accepts(v)) continue;
      const d = this.apart(local.pos, v.pos);
      if (d < bestDist) {
        bestDist = d;
        best = v;
      }
    }
    return best;
  }

  /** The car the auto shop works on: the one just done, one that needs a repair, one a bumper still fits, then the nearest */
  public shopCar(): VehicleState | null {
    const done = this.screens.open?.carId;
    const towed = this.towedForRepair();
    if (towed && (done ? towed.id === done : needsRepair(towed))) return towed;
    return (done ? this.getServiceVehicle((v) => v.id === done) : null)
      ?? this.getServiceVehicle(needsRepair)
      ?? this.getServiceVehicle((v) => this.takesBumper(v) && !v.hasRamBumper) ?? this.getServiceVehicle();
  }

  /** Your own car up on the lift of the tow truck you are driving (#865) */
  public towedForRepair(): VehicleState | null {
    const truck = this.getLocalVehicle();
    const car = truck?.winch?.mode === 'lifted' && truck.driverId === LOCAL_AGENT_ID ? this.towing.load(truck, this.vehicles)?.car : null;
    return car?.isPersonalOwned && car.ownerId === LOCAL_AGENT_ID ? car : null;
  }

  /** The hand slot with a litter bag from City Hall in it, or -1: they give you one at a time */
  private serviceBagSlot(a: AgentState): number {
    return a.slots.findIndex((id) => id !== null && this.items.some((i) => i.id === id && i.kind === 'garbage_bag'));
  }

  /** Reload the career save and respawn every world entity */
  public resetWorld(): void {
    this.sandbox.reset();
    this.fishing.line = null;
    this.chopLift.car = null;
    this.chopShopCooldownSec = 0;
    this.smuggleCratesGone = false;
    this.smuggleHotNotified = false;
    const freshClock = createPatrolClock();
    this.patrolClock.patrolAngle = freshClock.patrolAngle;
    this.patrolClock.sweepAngle = freshClock.sweepAngle;
    this.patrolClock.alert = freshClock.alert;
    this.sleepRemaining = 0;
    this.screens.close();
    this.taxi = null;
    this.stickUps.reset();
    this.cameras.reset();
    this.policeStop = null;
    this.bust = this.quickCab.cab = null;
    this.custody.reset();
    this.lastOwnCarId = null;
    this.nextStopCheck = this.zoneRollAt = this.ramUntil = this.shovedUntil = 0;
    this.activeHeist = null;
    this.freightLastIntegrity.clear();
    this.palletsWorn.clear();
    this.peakHeat = 0;
    this.suppressedAutoOpenTrunkId = null;
    this.pendingReturnLoad = null;
    this.players.clear();
    const loaded = loadCareerFromStorage(this.starterBayIndex ?? this.roomSync.assignedBayIndex, this.careerProfile);
    migrateCareerForCity(loaded, this.city);
    if (loaded.tills) loaded.tills = readTills(loaded.tills);
    this.career = loaded;
    this.idGen = createIdGen(this.career.nextIdSeq ?? 0);
    this.townClock = restoreTownClock(this.career);
    if (this.starterBayIndex && this.career.pinnedWaypoint?.label === 'Your Hideout') {
      const { x, z } = resolveCityPlacementVec3(this.city, 'hideout');
      this.career.pinnedWaypoint = { label: 'Your Hideout', x, z };
    }
    this.spawnWorldEntities();
    this.wires.stop();
    this.benchHands.stop();
    this.robbery.reset();
    this.vaults.reset();
    const ctx = this.getModuleContext();
    for (const mod of this.modules) mod.reset?.(ctx);
  }

  public provokeBotChase(): void {
    this.addHeat(3, 'Police are on your tail!');
    for (const a of this.agents) {
      if (a.isBot && !a.isFleetDriver) a.botHostileToLocal = true;
    }
  }

  /** Raise Heat. `reason` is player-facing text; omit it (e.g. for test/cheat setup) to log just the level. */
  public addHeat(amount: number, reason?: string): void {
    const prev = this.career.heat;
    this.career.heat = Math.min(HEAT.max, this.career.heat + amount);
    if (this.career.heat !== prev) {
      this.syncBridges();
      this.sandbox.pushEvent(reason ? `HEAT ${this.career.heat}/5 — ${reason}` : `HEAT ${this.career.heat}/5`, 'alert');
      const lockdown = heatLadderAlert(prev, this.career.heat, this.career.blockedBridgeIds.length, this.city.bridges.filter((b) => b.kind === 'city_exit').length);
      if (lockdown) this.sandbox.pushEvent(lockdown, 'alert');
    }
  }

  /** Heat goes down for something good you did */
  public coolDown(amount: number): void {
    this.career.heat = Math.max(0, this.career.heat - amount);
    if (this.career.heat === 0) this.peakHeat = 0;
    this.syncBridges();
  }

  private syncBridges(): void {
    this.bridgeLockdown.sync(this.career, this.city, this.townClock, this.roomSync);
  }

  /**
   * Alarm Heat is unchanged and witnessed crimes still need a report.
   */
  public addCrimeHeat(amount: number, reason: string, response: 'alarm' | 'witness' = 'alarm'): void {
    if (this.roomSync.isHost) {
      const pos = this.getLocalAgent().pos;
      this.perception.notice('crime', { ...pos, y: pos.y + 1.2 }, response === 'witness' ? reason : undefined);
    }
    if (response === 'alarm') this.addHeat(amount, reason);
  }

  /** A finished legit job (freight, cab fare) makes you look like a working stiff: Exposure -1 (#45). Returns event text. */
  private legitWorkLowersExposure(): string {
    return lowerExposure(this.career, 1) > 0 ? ` · Legit work: Exposure ${this.career.exposure}/${EXPOSURE_MAX}` : '';
  }

  // === BURNER-DECK & ITEM SCREEN ACTIONS ===
  public rackStatus() {
    const c = this.career, me = this.getLocalAgent();
    const inside = me.alive && !me.vehicleId && this.isOwnedHideout(me.insideBuildingId);
    const rack = c.placedHideoutItems.find(p => p.kind === 'key_rack' && p.hideoutId === c.activeHideoutId);
    const near = !!(inside && rack && distXZ(me.pos, rack) < 3 && Math.abs(me.pos.y - rack.y) < 2);
    const cars = [];
    if (near) {
      for (const id of RACK_CARS) {
        const car = this.savedFleet.get(id);
        if (!car || car.ownerId !== me.id) continue;
        const stored = Object.hasOwn(c.storedRoadCars, id);
        cars.push({ id, label: car.label, stored, ...(stored ? { tow: false, repair: 0, fee: 0 } : this.recoveryFee(car)),
          impounded: !!car.impounded || c.impoundedVehicleIds.includes(id) });
      }
    }
    return { inside, near, placed: !!rack, cars: cars.map((row) => {
      const slots = row.stored ? [] : this.savedFleet.get(row.id)!.trunkSlots;
      const load = this.items.filter((i) => !i.consumed && slots.includes(i.id));
      return { ...row, cargo: load.length > 0, illicit: load.some((i) => isIllicit(i.kind)) };
    }) };
  }

  /** What the Key Rack charges to get a car that is out in town back on its hook */
  private recoveryFee(car: VehicleState) {
    const tow = distXZ(car.pos, resolveCityPlacementVec3(this.city, 'hideout_vehicle_return')) > 25;
    const repair = car.disabled ? repairCost(car) : 0;
    return { tow, repair, fee: (tow ? 250 : 0) + repair };
  }

  private pickupSpot(car: VehicleState) {
    const spec = VEHICLE_ARCHETYPES[car.archetype];
    const home = this.career.activeHideoutId;
    for (const key of ['hideout_vehicle_return', home + '_pickup_backup']) {
      const placement = this.city.placements[key];
      if (!placement || placement.siteId !== home) continue;
      const n = findPlacement(this.city.sites, placement)?.node;
      if (!n) continue;
      const sin = Math.abs(Math.sin(n.yaw)), cos = Math.abs(Math.cos(n.yaw));
      const x = (spec.width * cos + spec.length * sin) / 2 + .3;
      const z = (spec.length * cos + spec.width * sin) / 2 + .3;
      const blocked = (p: Vec3, radius: number) =>
        Math.abs(p.x - n.x) < x + radius && Math.abs(p.z - n.z) < z + radius && sameLevel(this.city, p, { x: n.x, y: n.baseY, z: n.z });
      if ([...this.solidColliders, ...this.props.solid()].some(b => b.minY < n.baseY + spec.height &&
          b.maxY > n.baseY + .1 && b.minX < n.x + x && b.maxX > n.x - x && b.minZ < n.z + z && b.maxZ > n.z - z)) continue;
      if (this.vehicles.some(v => {
        const other = VEHICLE_ARCHETYPES[v.archetype];
        return blocked(v.pos, Math.hypot(other.width, other.length) / 2);
      }) || this.agents.some(a => blocked(a.pos, .6)) ||
        [...this.roomSync.peers.values()].some(p => blocked(p.pos, p.inVehicle ? 4 : .6)) ||
        this.traffic?.cars.some(v => blocked(v.pos, 3.5)) ||
        this.population?.people.some(p => blocked(p.pos, .6))) continue;
      return n;
    }
    return null;
  }

  public rackAction(id: string): void {
    const state = this.rackStatus(), c = this.career;
    const warn = (msg: string) => this.sandbox.pushEvent(msg, 'info');
    if (!state.near) return warn('Stand within 3 m of your Key Rack.');
    if (id === 'pack') {
      const rack = c.placedHideoutItems.find(p => p.kind === 'key_rack')!;
      this.items = this.items.filter(i => i.placedHideoutItemId !== rack.id);
      c.placedHideoutItems = c.placedHideoutItems.filter(p => p !== rack);
      c.placeableInventory.push({ id: 'keys', kind: 'key_rack', value: 0 });
      saveCareerToStorage(c);
      return;
    }
    const entry = state.cars.find(row => row.id === id);
    const car = this.savedFleet.get(id);
    if (!entry || !car) return;
    if (entry.impounded) return warn('Release this vehicle at the impound first.');
    if (entry.stored) {
      // the key of an impounded car can't be hung, so it doesn't keep your other one on the rack
      if (c.roadKey && !c.impoundedVehicleIds.includes(c.roadKey)) return warn('Hang your current key first.');
      const node = this.pickupSpot(car);
      if (!node) return warn('Both pickup spaces blocked. Vehicle remains stored.');
      car.pos = { x: node.x, y: node.baseY, z: node.z };
      car.lastSafePos = { ...car.pos };
      car.yaw = car.lastSafeYaw = node.yaw;
      car.vel = { x: 0, y: 0, z: 0 };
      car.speed = car.pitch = car.roll = car.steerAngle = car.airTime = 0;
      car.grounded = true;
      car.locked = false;
      car.trunkSlots = [];
      for (const item of c.storedRoadCars[id]) {
        // Live item IDs restart on login, so a stored one could match an item made now or later: always take a new one.
        item.id = createItem(item.kind, car.pos).id;
        item.pos = { ...car.pos };
        item.inVehicleTrunkId = id;
        this.items.push(item);
        car.trunkSlots.push(item.id);
      }
      delete c.storedRoadCars[id];
      this.vehicles.push(car);
      c.roadKey = id;
      this.sandbox.pushEvent(entry.label + ' parked outside.', 'success');
    } else {
      if (car.driverId || Math.abs(car.speed) > .5) return warn('Wait for an empty, stopped vehicle.');
      const cargo = this.items.filter(i => !i.consumed && car.trunkSlots.includes(i.id));
      if (cargo.some(i => isIllicit(i.kind))) return warn(entry.tow ? 'Unload the illicit goods before a tow.' : 'Unload illicit goods before hanging the key.');
      if (entry.fee && !payClean(c, entry.fee)) return warn('Not enough Clean Cash for recovery.');
      if (entry.repair) {
        car.health = car.maxHealth;
        car.disabled = false;
        newTyres(car);
      }
      if (entry.tow) {
        for (const item of cargo) {
          item.inVehicleTrunkId = null;
          item.pos = { ...car.pos };
          item.grounded = true;
        }
      } else this.items = this.items.filter(i => !cargo.includes(i));
      car.trunkSlots = [];
      car.trunkOpen = false;
      this.vehicles = this.vehicles.filter(v => v !== car);
      c.storedRoadCars[id] = entry.tow ? [] : cargo;
      if (c.roadKey === id) c.roadKey = null;
      this.sandbox.pushEvent(entry.label + (entry.tow ? ` towed.${cargo.length ? ' Its cargo is on the ground where it stood.' : ''}` : ' stored.'), 'success');
    }
    this.syncVehicleCondition();
    saveCareerToStorage(c);
  }

  public lockerStatus() {
    const me = this.getLocalAgent();
    const home = this.currentHideoutBuilding(me);
    const inside = home && this.isOwnedHideout(home.id) && !me.vehicleId;
    const placed = this.career.placedHideoutItems.find(p => p.kind === 'tool_locker' && p.hideoutId === home?.id);
    const near = !!(inside && placed && this.sameRoom(me, placed) && distXZ(me.pos, placed) <= 3 && Math.abs(me.pos.y - placed.y) < 2);
    const capacity = Math.max(hiddenSlotCap(this.career), home ? getHideoutListing(home)?.hiddenSlots ?? 0 : 0);
    return { inside: !!inside, placed, near, capacity };
  }

  public lockerAction(action: LockerAction, key = ''): void {
    const c = this.career, me = this.getLocalAgent();
    const { inside, near, placed, capacity } = this.lockerStatus();
    const warn = (msg: string) => { this.sandbox.pushEvent(msg, 'info'); };
    if (!inside || this.placementPreview) return;
    if (!near || !placed) return warn('Stand within 3 m of your Tool Locker.');
    const gear = c.storedGear;
    if (action === 'pack') {
      if (gear.some(g => !g.hidden)) return warn('Empty the locker before packing it.');
      const item = this.items.find(i => i.placedHideoutItemId === placed.id);
      if (!item) return;
      this.items.splice(this.items.indexOf(item), 1);
      c.placedHideoutItems.splice(c.placedHideoutItems.indexOf(placed), 1);
      c.placeableInventory.push({ id: 'locker', kind: 'tool_locker', value: placed.value });
    } else if (action === 'store') {
      const tool = equippedTools(me.utilityBelt).find(t => t === key);
      if (tool) {
        me.utilityBelt[tool] = false;
        gear.push({ tool });
      } else {
        const gun = this.items.find(i => i.id === key && !i.consumed && me.slots.includes(i.id));
        if (!gun || !isGun(gun.kind)) return;
        gear.push({ gun: { kind: gun.kind, ammo: gun.ammo ?? 0, spareAmmo: gun.spareAmmo ?? 0, suppressor: gun.suppressor } });
        me.slots[me.slots.indexOf(key)] = null;
        if (me.reload?.gunId === key) me.reload = undefined;
        this.items.splice(this.items.indexOf(gun), 1);
      }
    } else {
      const entry = gear[Number(key)];
      if (!entry) return;
      if (action === 'protect') {
        if (!entry.hidden && hiddenCount(c) + reservedHiddenSlots(c) >= capacity) return warn('Hidden Storage is full.');
        entry.hidden = !entry.hidden;
      } else {
        if ('tool' in entry) {
          if (equippedTools(me.utilityBelt).length >= BELT_SLOTS) return warn('Store a tool to free a belt slot.');
          me.utilityBelt[entry.tool] = true;
        } else {
          const gun = Object.assign(createItem(entry.gun.kind, me.pos), entry.gun);
          if (!giveItemToAgent(me, gun)) return warn('Free a hand slot first.');
          this.items.push(gun);
        }
        gear.splice(Number(key), 1);
      }
    }
    this.saveGuns();
  }

  public laptopStatus() {
    const me = this.getLocalAgent();
    const placed = this.career.placedHideoutItems.find(i => i.kind === 'laptop' && i.hideoutId === this.career.activeHideoutId);
    const near = !!placed && me.alive && !me.vehicleId && me.insideBuildingId === placed.hideoutId &&
      distXZ(me.pos, placed) <= 2.5 && Math.abs(me.pos.y - placed.y) < 2;
    return { near, placed };
  }

  public packLaptop(): void {
    const { placed, near } = this.laptopStatus();
    if (!placed || !near || this.placementPreview) return;
    const c = this.career;
    c.placedHideoutItems = c.placedHideoutItems.filter(p => p.id !== placed.id);
    this.items = this.items.filter(i => i.placedHideoutItemId !== placed.id);
    c.placeableInventory.push({ id: 'desk', kind: 'laptop', value: 0 });
    saveCareerToStorage(c);
  }

  public placeOrder(product: string): void {
    const c = this.career, me = this.getLocalAgent();
    const warn = (text: string) => this.sandbox.pushEvent(text, 'info');
    if (!this.laptopStatus().near || this.placementPreview) return warn('Use the laptop in your own hideout.');
    const held = this.items.filter(i => !i.consumed && me.slots.includes(i.id));
    const offer = offers(c, held, !!this.lockerStatus().placed, townWeek(this.townClock.day)).find(row => row.product === product);
    if (!offer) return warn(product.startsWith('suppressor:') ? 'Carry the matching gun to order that.' : 'The darkweb does not sell that.');
    const problem = checkout(c, offer);
    if (problem) return warn(problem);
    if (isPart(product)) sellPart(c, product, townWeek(this.townClock.day));
    this.routeOrder();
    this.sandbox.pushEvent(`Ordered ${offer.label} · ${DROP_LABEL} in ${c.order!.remaining}s`, 'success');
  }

  public routeOrder(): void {
    this.storeParcel.route();
  }

  public interactOrder(): boolean {
    return this.storeParcel.interact();
  }

  /** The gun an ammo or suppressor order is for */
  private orderGun(o: StoreOrder): GunItemKind | null {
    if (o.product.startsWith('suppressor:')) return o.product.slice(11) as GunItemKind;
    return o.refill ? (o.product as GunItemKind) : null;
  }

  /** Why a parcel can't be unpacked at home yet, or null when it can */
  private unpackBlocked(o: StoreOrder, me: AgentState): string | null {
    if (Object.hasOwn(UTILITY_TOOL_SHOP, o.product)) {
      return o.product !== 'mask' && equippedTools(me.utilityBelt).length >= BELT_SLOTS && !this.lockerStatus().placed ? 'Place your Tool Locker to unpack this tool.' : null;
    }
    const kind = this.orderGun(o);
    if (!kind && (isGun(o.product as ItemKind) || o.product === 'security_manual') && !me.slots.some((id) => !id || this.items.some((i) => i.id === id && isParcel(i)))) return `Free a hand to unpack the ${o.label}.`;
    if (!kind || this.carriedGun(me, kind)) return null;
    const owned = this.career.guns?.some((g) => g.kind === kind) || this.career.storedGear.some((g) => 'gun' in g && g.gun.kind === kind);
    return owned ? `Carry your ${GUNS[kind].shortLabel} to unpack this order.` : null; // a lost gun gets a refund
  }

  private unpackDelivery(): void {
    const c = this.career, me = this.getLocalAgent(), order = c.order!;
    const { product, label } = order;
    this.storeParcel.remove(); // what comes out of it may need the hand
    let where = ' · [B] place from inventory';
    const furniture = furnishings.find(item => item.kind === product);
    if (furniture) {
      const id = product === 'tool_locker' ? 'locker' : this.nextId('order');
      c.placeableInventory.push({ id, kind: furniture.kind, value: furniture.value });
    } else if (Object.hasOwn(UTILITY_TOOL_SHOP, product)) {
      const tool = product as UtilityToolId;
      const full = tool !== 'mask' && equippedTools(me.utilityBelt).length >= BELT_SLOTS;
      if (full) c.storedGear.push({ tool });
      else me.utilityBelt[tool] = true;
      where = full ? ' · belt full, it went in your Tool Locker' : '';
    } else if (isPart(product)) {
      bench(c).parts.push(product);
      where = c.placedHideoutItems.some((p) => p.kind === 'cyber_bench') ? ' · it is in the tray of your Workbench' : ' · you need a Workbench to fit it';
    } else if (Object.hasOwn(PRINTER_CATALOG, product)) {
      this.stowPrinter(createItem(product as PrinterKind, me.pos));
    } else if (product === 'security_manual') {
      const book = createItem(product, me.pos);
      this.items.push(book);
      giveItemToAgent(me, book); // unpackBlocked sees to a free hand
      where = ' · hold it and press [E] to read';
    } else {
      where = '';
      const forGun = this.orderGun(order);
      const accessory = !!forGun && !order.refill;
      const kind = forGun ?? (product as GunItemKind);
      if (forGun) {
        const gun = this.carriedGun(me, kind);
        if (!gun) {
          // The gun is gone, so this is no use to you: send it back, or it blocks the shop for good (#478)
          const refund = order.price ?? (accessory ? GUNS[kind].suppressorCost ?? 0 : GUNS[kind].ammoCost);
          if (order.dirty ?? true) c.dirtyCash += refund;
          else c.cleanCash += refund;
          this.storeParcel.clear();
          saveCareerToStorage(c);
          this.sandbox.pushEvent(`Sent back ${label}: you no longer own a ${GUNS[kind].shortLabel}. Refunded $${refund.toLocaleString()}.`, 'success');
          return;
        }
        if (accessory) gun.suppressor = 'fitted';
        else {
          gun.ammo = GUNS[kind].magazine;
          gun.spareAmmo = spareRounds(kind);
        }
      } else {
        const gun = createItem(kind, me.pos);
        this.items.push(gun);
        giveItemToAgent(me, gun); // unpackBlocked sees to a free hand
      }
      this.syncGuns();
    }
    this.storeParcel.clear();
    saveCareerToStorage(c);
    this.sandbox.pushEvent(`Delivered ${label}${where}`, 'success');
  }

  private carriedGun(local: AgentState, kind: GunItemKind): ItemEntity | undefined {
    return this.items.find((i) => i.kind === kind && !i.consumed && local.slots.includes(i.id));
  }

  /** Keeps the save's list of your guns. Returns 'guns' when one came or went, 'ammo' when only their state changed. */
  private syncGuns(): 'guns' | 'ammo' | null {
    const before = this.career.guns;
    const now = this.items.flatMap(({ kind, ammo = 0, spareAmmo = 0, suppressor, consumed, holderId, townLootId }) =>
      isGun(kind) && !consumed && !townLootId && (!holderId || holderId === LOCAL_AGENT_ID) ? [{ kind, ammo, spareAmmo, suppressor }] : []);
    this.career.guns = now;
    if (before?.length !== now.length) return 'guns';
    return now.some((g, i) => g.kind !== before[i].kind || g.ammo !== before[i].ammo || g.spareAmmo !== before[i].spareAmmo || g.suppressor !== before[i].suppressor) ? 'ammo' : null;
  }

  private saveGuns(): void {
    this.syncGuns();
    this.gunSaveSec = null;
    saveCareerToStorage(this.career);
  }

  /** Gun changes are saved at once, shots at most every couple of seconds */
  private stepGunSave(dt: number): void {
    const change = this.syncGuns();
    if (change === 'guns') this.saveGuns();
    else if (change) this.gunSaveSec ??= GUN_SAVE_SEC;
    if (this.gunSaveSec === null) return;
    this.gunSaveSec -= dt;
    if (this.gunSaveSec <= 0) this.saveGuns();
  }

  private stowPrinter(item: Pick<ItemEntity, 'kind' | 'value' | 'printer'>): void {
    const id = this.nextId('pinv');
    this.career.placeableInventory.push({ id, kind: item.kind, value: item.value, printer: item.printer });
  }

  /** Keeps the save's list of printers and coolers that are yours but not placed, stowed or hidden; true when it changed */
  private syncLoosePrinters(): boolean {
    const before = this.career.loosePrinters;
    this.career.loosePrinters = this.items.flatMap(({ kind, value, printer, consumed, placedHideoutItemId, holderId }) =>
      (printer || isPowerGear(kind)) && !consumed && !placedHideoutItemId && (!holderId || holderId === LOCAL_AGENT_ID) ? [{ kind, value, printer }] : []);
    return before.length !== this.career.loosePrinters.length || before.some((x, i) => x.printer !== this.career.loosePrinters[i].printer);
  }

  private savePrinters(): void {
    this.syncLoosePrinters();
    saveCareerToStorage(this.career);
  }

  private printerSaveSec = 0;
  /** [E] held on someone you are holding up (#380) */
  private robHold: { id: number; sec: number } | null = null;
  /** Those this player is holding up: a friend's are theirs to let go */
  private readonly holdingUp = new Set<number>();
  /** One crowd for the whole town (#663) */
  public readonly sharedCrowd = new SharedCrowd();
  /** Quick Stop stick-ups (#564) */
  public readonly stickUps: StickUps;
  /** One traffic for the whole town (#764) */
  public readonly sharedTraffic = new SharedTraffic();
  private maskHintSec = -Infinity;

  /** The placed printer you're looking most directly at, close enough to use; the nearer of two in line. World items in your hideout are only ever yours. */
  public printerInSight(local: AgentState): ItemEntity | null {
    if (local.vehicleId || !this.isOwnedHideout(local.insideBuildingId)) return null;
    let best: ItemEntity | null = null;
    let bestD = Infinity;
    let bestAim = -Infinity;
    for (const item of this.items) {
      if (!isPrinter(item.kind) || !item.placedHideoutItemId || item.consumed) continue;
      const dx = item.pos.x - local.pos.x;
      const dz = item.pos.z - local.pos.z;
      const d = Math.hypot(dx, dz);
      if (!this.sameRoom(local, item.pos) || d > PRINTER_REACH[item.kind] || Math.abs(item.pos.y - local.pos.y) > 2) continue;
      const aim = (dx * Math.sin(local.yaw) + dz * Math.cos(local.yaw)) / Math.max(d, 0.01);
      if (d > 0.5 && aim < 0.75) continue;
      // within 0.01 counts as the same line of sight
      if (aim < bestAim - 0.01 || (aim <= bestAim + 0.01 && d >= bestD)) continue;
      best = item;
      bestD = d;
      bestAim = aim;
    }
    return best;
  }

  /** Holding a gun out on foot, which is what a hold-up needs besides the mask */
  private armedOnFoot(local: AgentState): boolean {
    const gun = getActiveItem(local, this.items);
    return local.alive && !local.vehicleId && Boolean(gun && isGun(gun.kind));
  }

  private holdingBat(local: AgentState): boolean {
    const active = getActiveItem(local, this.items);
    return local.alive && !local.vehicleId && isBat(active?.kind);
  }

  /** Free spare Baseball Bat from the Hideout Tool Locker so players are never helpless after confiscation (#726) */
  public takeSpareBat(local: AgentState): void {
    const hasBat = this.items.some(i => i.holderId === local.id && !i.consumed && i.kind === 'bat');
    if (hasBat) {
      this.sandbox.pushEvent('You already have a Baseball Bat.', 'info');
      return;
    }
    const bat = createItem('bat', { ...local.pos });
    if (!giveItemToAgent(local, bat)) {
      this.sandbox.pushEvent('Your hands are full. Put something down first.', 'info');
      return;
    }
    this.items.push(bat);
    this.sandbox.pushEvent('Took spare Baseball Bat from Tool Locker.', 'success');
  }

  /** Picking a lock (#885): what a slip costs and what opening it gives depend on whose lock it is */
  private stepLock(local: AgentState, input: PlayerInput, dt: number): void {
    const { id, kind } = this.locks.active!;
    const car = kind === 'car' ? this.vehicles.find((v) => v.id === id && v.locked) : undefined;
    const till = kind === 'till' && this.stickUps.lockedTill(this.gunmen(local), this.tills, 0.4) === id;
    if (!(car || till) || !local.alive || local.vehicleId) {
      this.locks.stop();
      return;
    }
    if (input.drop && car) {
      this.smashLockedCarWindow(local, car);
      return;
    }
    if (input.drop && local.utilityBelt.crowbar) {
      this.locks.stop();
      this.stickUps.pry(this.gunmen(local), this.tills);
      return;
    }
    local.yaw = this.locks.turn(local.pos, local.yaw, dt);
    const news = this.locks.step(local.pos, input, dt);
    if (news === 'scrape') {
      this.sandbox.pushEvent('The pick skidded. Someone may have heard that.', 'alert');
      this.lockNoise(local, 'scrape');
    } else if (news === 'slip' && car) {
      this.sandbox.pushEvent('Lifted too far: the pick slipped.', 'alert');
      this.locks.stop();
      this.triggerCarAlarm(car);
    } else if (news === 'slip') {
      this.sandbox.pushEvent('Lifted too far: the pins dropped. Start again.', 'alert');
      this.lockNoise(local, 'clatter');
    } else if (news === 'open' && car) {
      car.locked = false;
      this.sandbox.pushEvent(`Unlocked ${car.label} silently!`, 'success');
      this.exitOrEnter(local);
    } else if (news === 'open') {
      this.stickUps.unlock(this.gunmen(local), this.tills);
    }
  }

  /** Only the host's game has people to hear it */
  private lockNoise(local: AgentState, kind: LockNoise): void {
    if (this.roomSync.isHost) this.hearLock(local.pos, kind);
    else this.roomSync.sendLockNoise(kind);
  }

  /** A scrape turns heads. A till's pins clattering down carries as far as breaking glass, and is phoned in like it. */
  private hearLock(at: Vec3, kind: LockNoise): void {
    if (kind === 'scrape') this.population?.glance(at, SCRAPE_HEARD_M, 2.5);
    else this.perception.notice('glass', at);
  }

  /** The host's witnesses watch for anyone at a lock, friends too, and tell those friends when the police know them */
  private watchLocks(picking: readonly Picking[], hour: number, world: RayWorld, dt: number): void {
    this.tamper.step(dt, picking, this.agents, this.population?.people ?? [], hour, world, (w, at, who) => this.perception.sighted(w, at, who, SEEN_PICKING));
  }

  private triggerCarAlarm(v: VehicleState): void {
    v.alarmSec = CAR_ALARM_SEC;
    this.perception.notice('glass', v.pos);
    this.addCrimeHeat(1, `Car alarm triggered on ${v.label}!`);
    this.sandbox.pushEvent(`CAR ALARM! ${v.label} alarm will sound for ${CAR_ALARM_SEC}s!`, 'alert');
  }

  private smashLockedCarWindow(local: AgentState, v: VehicleState): void {
    v.locked = false;
    this.locks.stop();
    this.glass.shoot({ x: local.pos.x, y: local.pos.y + 1.3, z: local.pos.z }, v.pos);
    this.triggerCarAlarm(v);
    if (!local.vehicleId) {
      this.exitOrEnter(local);
    }
  }

  private handleSwingBat(local: AgentState): void {
    local.swingSec = 0.4;
    local.shootCooldown = BAT_COOLDOWN;
    const fx = Math.sin(local.yaw);
    const fz = Math.cos(local.yaw);
    const eye = { x: local.pos.x, y: local.pos.y + 1.3, z: local.pos.z };
    const tip = { x: eye.x + fx * BAT_RANGE, y: eye.y, z: eye.z + fz * BAT_RANGE };
    // Smash shop glass right in front of the player
    this.glass.shoot(eye, tip);
    // Smash locked parked car window if swinging next to one (#723)
    // Aim at the nearest window in the swing arc, allowing for the car's width.
    let lockedCar: VehicleState | undefined;
    let reach = 3;
    for (const car of this.vehicles) {
      if (!car.locked || car.ownerId || !inBatCone(local.pos, local.yaw, car.pos, reach)) continue;
      lockedCar = car;
      reach = distXZ(local.pos, car.pos);
    }
    if (lockedCar) this.smashLockedCarWindow(local, lockedCar);
    // Hit street pedestrians in melee cone
    if (this.population) {
      for (const p of this.population.people) {
        if (p.state === 'dead' || !inBatCone(local.pos, local.yaw, p.pos)) continue;
        const blow: CivilianHit = {
          sourceId: `bat_${local.id}_${this.shotSeq++}`,
          byPlayer: true,
          point: { ...p.pos },
          damage: BAT_DAMAGE,
          knockdown: true,
          dv: { x: fx * 5.5, y: 0, z: fz * 5.5 },
        };
        if (this.population.hit(p.id, blow) !== 'ignored') this.toldCrowd(p.id, blow);
        this.addCrimeHeat(1, 'Assaulted a pedestrian with a bat!');
        break;
      }
    }
    // Hit hostile/police agents in melee cone
    for (const a of [...this.agents, ...this.friendOfficers.people]) {
      if (a.id === local.id || !a.alive || !inBatCone(local.pos, local.yaw, a.pos)) continue;
      // a friend's officer: their game applies it
      if (this.friendOfficers.has(a)) for (const hit of this.friendOfficers.shot([{ t: 0, point: { ...a.pos }, kind: 'agent', agent: a, vehicle: null }], BAT_DAMAGE)) this.roomSync.sendOfficerHit(hit);
      else this.shootAgent(a, BAT_DAMAGE);
      if (a.isPolice) this.addCrimeHeat(2, 'Assaulted an officer with a bat!');
      break;
    }
  }

  /** The pedestrian your aim is on: in range, in the cone in front of you, nothing between (#380) */
  private aimedPedestrian(local: AgentState): Pedestrian | null {
    const pop = this.population;
    if (!pop) return null;
    const fx = Math.sin(local.yaw), fz = Math.cos(local.yaw);
    const eye = { x: local.pos.x, y: local.pos.y + 1.4, z: local.pos.z };
    const rays = { colliders: this.staticColliders, tunnels: this.city.tunnels, vehicles: this.vehicles, agents: [], ignoreAgentId: null };
    let best: Pedestrian | null = null, bestAim: number = HOLD_UP.aimCos;
    for (const p of pop.people) {
      const dx = p.pos.x - local.pos.x, dz = p.pos.z - local.pos.z, d = Math.hypot(dx, dz);
      if (d > HOLD_UP.range || d < 0.3 || Math.abs(p.pos.y - local.pos.y) > 2 || !pop.canHoldUp(p.id)) continue;
      const aim = (dx * fx + dz * fz) / d;
      if (aim <= bestAim) continue;
      const to = { x: p.pos.x, y: p.pos.y + 1.2, z: p.pos.z };
      const dy = to.y - eye.y, far = Math.hypot(dx, dy, dz);
      if (castRay(rays, eye, { x: dx / far, y: dy / far, z: dz / far }, far).kind !== 'none') continue;
      best = p;
      bestAim = aim;
    }
    return best;
  }

  /** Someone you are holding up, close enough to take from */
  private victimInReach(local: AgentState): Pedestrian | null {
    if ((!this.armedOnFoot(local) && !this.holdingBat(local)) || !local.masked) return null;
    return this.population?.people.find((p) => p.state === 'heldUp' && this.apart(p.pos, local.pos) <= HOLD_UP.reach) ?? null;
  }

  /** How hot the drill in front of you is, for the same ring (#798) */
  public drillGauge(): ReturnType<VaultRobberies['gauge']> {
    const me = this.getLocalAgent();
    return this.robbery.gauge(me) ?? this.vaults.gauge(me);
  }

  /** The [E] hold under way, for the ring: a wallet, a till, a camera, a store or vault heist's job, litter or a friend you are helping up */
  public holdView(): { part: number; left: number; label: string } | null {
    const rob = this.robHold && { sec: this.robHold.sec, need: HOLD_UP.takeSec, label: 'Taking the wallet' };
    const hold = rob || this.benchHands.holding || this.jammerHand.holding || this.dumpsters.holding || this.robbery.holding || this.vaults.holding || this.cameras.holding || this.stickUps.holding;
    return hold ? { part: Math.min(1, hold.sec / hold.need), left: hold.need - hold.sec, label: hold.label.toUpperCase() } : this.helpUp.view() ?? this.custody.holdView();
  }

  /**
   * Street hold-ups (#380). Masked, with a gun or bat out, aiming at someone holds them up. Standing over them
   * keeps them covered, and [E] held takes their wallet. Walk off and they run.
   */
  private stepHoldUp(local: AgentState, interactHeld: boolean, dt: number): void {
    const pop = this.population;
    if (!pop) return;
    const armed = this.armedOnFoot(local) || this.holdingBat(local);
    const target = armed && local.aiming ? this.aimedPedestrian(local) : null;
    if (target && local.masked) this.crowdAct('hold', target.id, local.pos);
    for (const p of pop.people) {
      if (p.state !== 'heldUp' || !this.holdingUp.has(p.id)) continue;
      const d = this.apart(p.pos, local.pos);
      if (d > HOLD_UP.releaseRange) this.crowdAct('release', p.id, local.pos);
      else if (armed && local.masked && d <= HOLD_UP.reach) this.crowdAct('hold', p.id, local.pos);
    }
    for (const id of this.holdingUp) if (pop.people.find((p) => p.id === id)?.state !== 'heldUp') this.holdingUp.delete(id);
    const hold = this.robHold;
    if (!hold) return;
    const victim = pop.people.find((p) => p.id === hold.id);
    if (!interactHeld || !victim || victim.state !== 'heldUp' || !armed || this.apart(victim.pos, local.pos) > HOLD_UP.reach + 0.5) {
      this.robHold = null;
      return;
    }
    if ((hold.sec += dt) < HOLD_UP.takeSec) return;
    this.robHold = null;
    const at = { ...victim.pos };
    if (!this.crowdAct('rob', victim.id, local.pos)) return;
    // the wallet lands between you, clear of their feet as they run
    const cash = walletCash(victim.id);
    this.career.cleanCash += cash;
    this.sandbox.pushEvent(`They handed over their wallet: $${cash.toLocaleString()} Clean Cash.`, 'gold');
    this.addCrimeHeat(HOLD_UP.heat, 'Armed robbery!');
  }

  /** Holds someone up, lets them go or robs them here, and tells the friend whose game runs the crowd (#663) */
  private crowdAct(act: 'hold' | 'release' | 'rob', id: number, from: Vec3): boolean {
    const pop = this.population!;
    const held = act === 'hold' ? pop.holdUp(id, from) : null;
    const done = held ? held === 'heldUp' : act === 'rob' ? pop.rob(id, from) : (pop.release(id), true);
    if (act === 'hold' && done) this.holdingUp.add(id);
    else this.holdingUp.delete(id);
    const wire = done || held === 'fled' ? this.sharedCrowd.actWire(act, id, from) : null;
    if (wire) this.roomSync.sendCrowdAct(wire);
    return done;
  }

  /** A hit this player made on someone, for the friend whose game runs the crowd */
  private toldCrowd(id: number, hit: CivilianHit): void {
    const wire = this.population && this.sharedCrowd.hitWire(this.population, id, hit);
    if (wire) this.roomSync.sendCrowdHit(wire);
  }

  private get tills(): Tills {
    return this.career.tills ??= {};
  }

  /** Everyone masked with a gun out: you, and any friend you can see holding one */
  private gunmen(local: AgentState): Gunman[] {
    const out: Gunman[] = [...this.roomSync.peers.values()]
      .filter((p) => p.masked && !p.inVehicle && !p.riding && (p.aiming || GUN_LABELS.has(p.heldItemLabel ?? '')))
      .map((p) => ({ pos: p.pos, yaw: p.yaw, aiming: Boolean(p.aiming), isLocal: false }));
    if (local.masked && this.armedOnFoot(local)) out.push({ pos: local.pos, yaw: local.yaw, aiming: Boolean(local.aiming), isLocal: true });
    return out;
  }

  /** The till's cash goes into your hands, with the gun still up, or at your feet if they are full */
  private takeTillCash(value: number): void {
    const local = this.getLocalAgent(), gun = local.activeSlot;
    const cash = createItem('cash_dirty', { ...local.pos, y: local.pos.y + 0.6 });
    cash.value = value;
    cash.label = `$${value.toLocaleString()} Dirty Cash`;
    this.items.push(cash);
    this.sharedLoot.claim(cash);
    const held = this.mergeHeldCash(local, cash) || giveItemToAgent(local, cash);
    local.activeSlot = gun;
    this.sandbox.pushEvent(held ? `Till emptied: $${value.toLocaleString()} Dirty Cash in your hands. ${cashAdvice(this.career)}.`
      : `$${value.toLocaleString()} Dirty Cash is at your feet. Free a hand [G], then pick it up [E]`, 'gold');
    saveCareerToStorage(this.career);
  }

  public collectFromPrinter(item: ItemEntity): void {
    const printer = item.printer!;
    const cash = printerCash(printer);
    if (cash <= 0) {
      this.sandbox.pushEvent(printer.status === 'no_power' ? 'No power: nothing to collect.' : 'Nothing to collect yet.', 'info');
      return;
    }
    printer.stored = Math.max(0, printer.stored - cash);
    this.career.dirtyCash += cash;
    this.savePrinters();
    this.sandbox.pushEvent(`Collected $${cash.toLocaleString()} Dirty Cash`, 'gold');
  }

  public pickUpPrinter(local: AgentState, item: ItemEntity): void {
    if (!giveItemToAgent(local, item)) {
      this.sandbox.pushEvent('Your hands are full. Put something down first.', 'info');
      return;
    }
    local.activeSlot = local.slots.indexOf(item.id);
    this.career.placedHideoutItems = this.career.placedHideoutItems.filter((p) => p.id !== item.placedHideoutItemId);
    item.placedHideoutItemId = undefined;
    this.savePrinters();
    this.sandbox.pushEvent(`Picked up the ${spokenName(item)}`, 'gold');
  }

  public printerInfo(item: ItemEntity): PrinterCard | null {
    if (!item.printer || !isPrinter(item.kind)) return null;
    const { status, printedToday, cooled } = item.printer;
    const spec = PRINTER_CATALOG[item.kind];
    return {
      name: spec.label + (cooled ? ' +25%' : ''), status, printedToday: Math.floor(printedToday + 1e-6),
      dailyMax: spec.dailyMax * (cooled ? 1.25 : 1), stored: printerCash(item.printer),
    };
  }

  /** The glance card while you look at a printer; its screen takes over once you open it */
  private printerCard(local: AgentState): PrinterCard | null {
    if (this.screens.open || this.placementPreview?.active || doorInReach(this.doors, this.localDoorUser(local))) return null;
    const item = this.printerInSight(local);
    return item && this.printerInfo(item);
  }

  /** Takes the Corkboard off the wall; its screen only offers this beside it (#793) */
  public packCorkboard(id: string): void {
    const c = this.career, placed = c.placedHideoutItems.find((p) => p.id === id && p.kind === 'corkboard');
    if (!placed) return;
    this.items = this.items.filter((i) => i.placedHideoutItemId !== id);
    c.placedHideoutItems = c.placedHideoutItems.filter((p) => p !== placed);
    c.placeableInventory.push({ id, kind: placed.kind, value: placed.value });
    saveCareerToStorage(c);
  }

  public dispatchStatus() {
    const me = this.getLocalAgent(), c = this.career;
    const panel = c.placedHideoutItems.find(p => p.kind === 'fleet_screen' && p.hideoutId === c.activeHideoutId);
    const near = !!panel && me.alive && !me.vehicleId && me.insideBuildingId === panel.hideoutId &&
      distXZ(me.pos, panel) <= 2.8 && Math.abs(me.pos.y - panel.y) < 2;
    return { near, panel, vans: near ? this.fleetRuns.map(r => ({ slot: r.slot, pos: r.van.pos })) : [] };
  }

  /** What the Fleet Screen itself does. Hiring and routes are in the phone's Fleet app (fleetApp.ts). */
  public dispatchAction(action: 'job' | 'pack'): void {
    const { near, panel } = this.dispatchStatus();
    if (!near || !panel) return;
    if (action === 'job') {
      this.hideoutAcceptFreightJob();
      return;
    }
    const c = this.career;
    this.items = this.items.filter(i => i.placedHideoutItemId !== panel.id);
    c.placedHideoutItems = c.placedHideoutItems.filter(p => p !== panel);
    c.placeableInventory.push({ id: panel.id, kind: panel.kind, value: panel.value });
    saveCareerToStorage(c);
  }

  public hideoutHireAiFleet(): void {
    const res = hireAiFleetTruck(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
    if (res.ok) this.spawnAiFleetVan(this.career.fleetContracts.at(-1)!);
  }

  public readonly fleetRuns: FleetRun[] = [];
  public fleetRoll: () => number;

  public assignFleet(slot: number, assignment: FleetContract['assignment']): void {
    const run = this.fleetRuns.find((r) => r.slot === slot);
    if (!run) return;
    run.contract.assignment = assignment;
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(assignment === 'park' ? `Van ${slot} · recalled. It finishes its load, then parks at the yard.` : `Van ${slot} · new orders apply at the yard.`, 'info');
  }

  /** Lets a driver go, and the van with them. The other vans keep their numbers and drive on. */
  public dismissFleet(run: FleetRun): void {
    const c = this.career, key = 'hire_' + run.slot;
    c.fleetContracts = c.fleetContracts.filter((k) => k !== run.contract);
    c.aiFleetCount = c.fleetContracts.length;
    c.impoundedVehicleIds = c.impoundedVehicleIds.filter((id) => id !== run.van.id);
    this.fleetRuns.splice(this.fleetRuns.indexOf(run), 1);
    this.vehicles = this.vehicles.filter((v) => v !== run.van);
    this.agents = this.agents.filter((a) => a !== run.driver);
    this.savedFleet.delete(key);
    delete c.vehicleCondition[key];
    saveCareerToStorage(c);
    this.sandbox.pushEvent(`${fleetDriver(run.slot).name} is gone, with van ${run.slot}. You have room for another.`, 'info');
  }

  /** Test/dev helper: add a player-owned vehicle of any archetype next to a position. */
  public spawnPlayerVehicle(archetype: VehicleArchetypeId, pos: { x: number; z: number }, yaw = Math.PI): VehicleState {
    const spec = VEHICLE_ARCHETYPES[archetype];
    const id = `cheat_${archetype}_${this.vehicles.length + 1}`;
    const car: VehicleState = {
      id,
      archetype,
      label: `Crew ${spec.name}`,
      ownerId: LOCAL_AGENT_ID,
      isPersonalOwned: true,
      isStolen: false,
      hasRamBumper: false,
      locked: false,
      alarmSec: 0,
      trunkOpen: false,
      trunkSlots: [],
      color: 0xc8c2b4,
      accentColor: 0x38bdf8,
      pos: { x: pos.x, y: 0, z: pos.z },
      vel: { x: 0, y: 0, z: 0 },
      yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      pitchVel: 0,
      rollVel: 0,
      yawVel: 0,
      wheelTravel: [0, 0, 0, 0],
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: null,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: { x: pos.x, y: 0, z: pos.z },
      lastSafeYaw: yaw,
      impactFlash: 0,
    };
    this.vehicles.push(car);
    return car;
  }

  /**
   * A smuggling run (#256): at a private hangar's office, take a run to one of the island air drops. Crates appear
   * on the hangar floor beside the plane; load them into its hold, fly out, land, and carry each one onto the drop's
   * pad for Dirty Cash. The drops take turns, so runs go to all three islands.
   */
  /**
   * Air-drops (#257): flying low and slow on a smuggling run, [G] kicks a crate out of the hold. It falls under a
   * parachute: onto the drop it pays like a carried crate, onto dry ground it waits to be picked up and carried to
   * the pad, and into the sea it is lost.
   */
  private tryKickOutCrate(local: AgentState, plane: VehicleState): void {
    const run = this.career.activeSmuggleRun;
    const crateId = plane.trunkSlots.find((id) => this.items.some((it) => it.id === id && it.kind === 'smuggle_crate' && !it.consumed));
    if (!run || !crateId) {
      this.sandbox.pushEvent(run ? 'The hold is empty: no crates left to drop.' : 'No smuggling run: take one at a hangar office.', 'info');
      return;
    }
    if (plane.grounded) {
      this.sandbox.pushEvent('On the ground, unload crates at the tail [E] and carry them onto the pad.', 'info');
      return;
    }
    const ground = querySupportSurface(this.city, plane.pos.x, plane.pos.z, plane.pos.y).y;
    if (plane.pos.y - ground > AIR_DROP_MAX_ALT || plane.speed > AIR_DROP_MAX_SPEED) {
      this.sandbox.pushEvent(`Too ${plane.speed > AIR_DROP_MAX_SPEED ? 'fast' : 'high'} to drop: get under ${AIR_DROP_MAX_ALT} m and ${Math.round(AIR_DROP_MAX_SPEED * 3.6)} km/h.`, 'alert');
      return;
    }
    const crate = this.items.find((it) => it.id === crateId)!;
    plane.trunkSlots.splice(plane.trunkSlots.indexOf(crateId), 1);
    const back = VEHICLE_ARCHETYPES[plane.archetype].length * 0.5 + 0.8;
    crate.inVehicleTrunkId = null;
    crate.holderId = null;
    crate.grounded = false;
    crate.chute = true;
    crate.pos = { x: plane.pos.x - Math.sin(plane.yaw) * back, y: plane.pos.y + 0.4, z: plane.pos.z - Math.cos(plane.yaw) * back };
    crate.vel = { x: plane.vel.x * 0.7, y: -1, z: plane.vel.z * 0.7 };
    this.airDroppedCrates.add(crate.id);
    this.sandbox.pushEvent(`CRATE AWAY! ${plane.trunkSlots.filter((id) => this.items.some((it) => it.id === id && it.kind === 'smuggle_crate')).length} left in the hold.`, 'gold');
  }

  private tickAirDrops(): void {
    if (!this.airDroppedCrates.size) return;
    const run = this.career.activeSmuggleRun;
    const drop = run && this.city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
    for (const id of [...this.airDroppedCrates]) {
      const crate = this.items.find((it) => it.id === id);
      if (!crate || crate.consumed) {
        this.airDroppedCrates.delete(id);
        continue;
      }
      if (!crate.grounded) continue;
      this.airDroppedCrates.delete(id);
      const surf = querySupportSurface(this.city, crate.pos.x, crate.pos.z, crate.pos.y);
      if (surf.isWater) {
        crate.consumed = true;
        this.sandbox.pushEvent('The crate went into the sea: lost.', 'alert');
        continue;
      }
      const slid = slideOffRoof(crate, this.city, this.staticColliders);
      if (run && drop && this.apart(crate.pos, { x: drop.x, y: 0, z: drop.z }) <= AIR_DROP_ZONE) {
        crate.consumed = true;
        run.delivered++;
        const pay = deliveryPay(run.payPerCrate, townHours(this.townClock));
        run.hazards ??= createSmuggleHazardState(true);
        const split = recordDropEscrow(run.hazards, pay);
        run.hazards = split.state;
        const immediate = this.payWithCrew(split.immediate, 'clean', run.dropName);
        this.career.cleanCash += immediate;
        this.sandbox.pushEvent(
          `AIR-DROPPED ONTO THE DROP (${run.delivered}/${run.crates}): +$${immediate.toLocaleString()} Clean now ($${split.escrow.toLocaleString()} held in escrow).`,
          'gold'
        );
        if (run.delivered >= run.crates) {
          this.pinAirstripEscrow(run.hazards.escrowCleanCash);
          this.sandbox.pushEvent(
            `ALL ${run.crates} CRATES LANDED! Return to the County Airstrip to collect $${run.hazards.escrowCleanCash.toLocaleString()} Clean escrow + damage deposit.`,
            'success'
          );
        }
        saveCareerToStorage(this.career);
      } else {
        this.sandbox.pushEvent(`The crate ${slid ? 'slid off a roof' : 'landed off the drop'}: land, pick it up and carry it onto the pad.`, 'info');
      }
    }
  }

  /** The private hangar whose office desk you are standing at */
  private hangarOfficeAt(local: AgentState) {
    if (local.vehicleId) return undefined;
    const hangar = this.city.buildings.find((b) => b.id === local.insideBuildingId && b.interior?.role === 'hangar');
    const office = hangar && this.city.sites.find(({ id }) => id === hangar.id)?.nodes.office;
    return office && distXZ(local.pos, { x: office.x, y: 0, z: office.z }) <= 3.5 ? hangar : undefined;
  }

  private missingSmuggleCrates(run: { crates: number; delivered: number }): number {
    const live = liveSmuggleCrates(this.career, this.items, this.getLocalAgent().id, this.city, this.staticColliders);
    return Math.max(0, run.crates - run.delivered - live);
  }

  private pinAirstripEscrow(escrow: number): void {
    const strip = this.city.roads.find((r) => r.id === 'public_airstrip');
    if (strip && (!this.career.pinnedWaypoint || this.career.pinnedWaypoint.label.startsWith('AIR DROP'))) {
      this.career.pinnedWaypoint = { label: `AIRSTRIP ESCROW: $${escrow.toLocaleString()}`, x: strip.x, z: strip.z };
    }
  }

  private hangarOfficePrompt(): string {
    const run = this.career.activeSmuggleRun;
    if (!run) {
      const pay = SMUGGLE_CRATES * deliveryPay(SMUGGLE_PAY_PER_CRATE, townHours(this.townClock));
      return `[E] Take a smuggling run · ${SMUGGLE_CRATES} crates · $${pay.toLocaleString()} Clean ($${(SMUGGLE_DEPOSIT + DAMAGE_DEPOSIT).toLocaleString()} Clean deposit)`;
    }
    if (run.delivered >= run.crates) {
      return `Return to the County Airstrip to collect $${(run.hazards?.escrowCleanCash ?? 0).toLocaleString()} Clean escrow`;
    }
    const missing = this.missingSmuggleCrates(run);
    if (missing > 0) return `[E] Re-buy ${missing} lost crate${missing > 1 ? 's' : ''} · $${(missing * SMUGGLE_REBUY_CRATE_COST).toLocaleString()} Clean`;
    return `Smuggling run · ${run.delivered}/${run.crates} delivered to the ${run.dropName}`;
  }

  /** Inside a private hangar, on foot or in the parked plane, with no run yet: where the work comes from (#648) */
  private hangarHint(local: AgentState): string | null {
    if (this.career.activeSmuggleRun) return null;
    const plane = local.vehicleId ? this.getLocalVehicle() : null;
    if (local.vehicleId && !(plane && VEHICLE_ARCHETYPES[plane.archetype].air && Math.abs(plane.speed) < 1)) return null;
    const at = plane?.pos ?? local.pos;
    const inside = this.city.buildings.find((b) => b.interior?.role === 'hangar'
      && Math.abs(at.x - b.x) < b.width / 2 && Math.abs(at.z - b.z) < b.depth / 2 && Math.abs(at.y - b.baseY) < 2);
    if (!inside) return null;
    const office = this.city.sites.some((s) => s.id === inside.id && s.nodes.office);
    return `Smuggling flights · Take a run at ${office ? 'the office in the back corner' : 'a County Airstrip hangar office'}${plane ? ' first' : ''}`;
  }

  private tryTakeSmuggleRun(local: AgentState): boolean {
    const hangar = this.hangarOfficeAt(local);
    if (!hangar) return false;
    const stand = this.city.sites.find(({ id }) => id === hangar.id)?.nodes.plane_stand;
    const base = stand ?? { x: hangar.x, z: hangar.z };
    const stock = (count: number) => {
      for (let i = 0; i < count; i++) {
        // stacked behind the plane's tail (clear of its hold's [E] reach), ready to carry over and load
        this.items.push(createItem('smuggle_crate', { x: base.x - 9, y: hangar.baseY + 0.14, z: base.z - 2 + i * 1.6 }));
      }
    };
    const run = this.career.activeSmuggleRun;
    if (run) {
      if (run.delivered >= run.crates) {
        this.sandbox.pushEvent(`All crates delivered! Land at the County Airstrip to collect $${(run.hazards?.escrowCleanCash ?? 0).toLocaleString()} Clean escrow.`, 'info');
        return true;
      }
      const missing = this.missingSmuggleCrates(run);
      if (missing > 0) {
        const affordable = Math.min(missing, Math.floor(cleanFunds(this.career) / SMUGGLE_REBUY_CRATE_COST));
        const cost = affordable * SMUGGLE_REBUY_CRATE_COST;
        const paidFrom = affordable > 0 ? payClean(this.career, cost) : null;
        if (!paidFrom) {
          this.sandbox.pushEvent(
            `Need $${SMUGGLE_REBUY_CRATE_COST.toLocaleString()} Clean Cash to re-buy a lost crate (earn via freight, night-cab, fishing, or laundering), or cancel in Jobly [P] to recover your $${DAMAGE_DEPOSIT.toLocaleString()} Clean damage deposit.`,
            'alert'
          );
          return true;
        }
        stock(affordable);
        const drop = this.city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
        if (drop) this.career.pinnedWaypoint = { label: `AIR DROP: ${run.dropName}`, x: drop.x, z: drop.z };
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`Bought ${affordable} replacement crate${affordable > 1 ? 's' : ''} for $${cost.toLocaleString()} Clean (${paidFrom}; ${run.delivered}/${run.crates} delivered).`, 'gold');
      } else {
        this.sandbox.pushEvent(`Smuggling run in progress: ${run.delivered}/${run.crates} crates delivered to the ${run.dropName}.`, 'info');
      }
      return true;
    }
    const drops = this.city.sites.filter(({ id }) => id.startsWith('smuggle_drop_'));
    if (!drops.length) return false;
    const depositCost = SMUGGLE_DEPOSIT + DAMAGE_DEPOSIT;
    const paidFrom = payClean(this.career, depositCost);
    if (!paidFrom) {
      this.sandbox.pushEvent(
        `Need $${depositCost.toLocaleString()} Clean Cash up front for a smuggling run. Earn Clean Cash with freight, night-cab, fishing, or launder Dirty Cash at a Front.`,
        'alert'
      );
      return true;
    }
    const idx = this.career.smuggleRunIdx ?? 0;
    this.career.smuggleRunIdx = idx + 1;
    const drop = drops[idx % drops.length];
    const dropNode = drop.nodes.drop;
    const dropName = SMUGGLE_DROP_NAMES[drop.id] ?? 'island drop';
    // a crate still out there from an earlier run is used first
    stock(this.missingSmuggleCrates({ crates: SMUGGLE_CRATES, delivered: 0 }));
    this.smuggleHotNotified = false;
    this.career.activeSmuggleRun = {
      dropSiteId: drop.id,
      dropName,
      crates: SMUGGLE_CRATES,
      delivered: 0,
      payPerCrate: SMUGGLE_PAY_PER_CRATE,
      hazards: createSmuggleHazardState(true, DAMAGE_DEPOSIT),
    };
    this.career.pinnedWaypoint = { label: `AIR DROP: ${dropName}`, x: dropNode.x, z: dropNode.z };
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(
      `SMUGGLING RUN ($${depositCost.toLocaleString()} Clean deposit from ${paidFrom}): load ${SMUGGLE_CRATES} crates [E at tail], fly low (<65m) to the ${dropName}. 60% on drop, 40% Clean escrow at County Airstrip.`,
      'gold'
    );
    return true;
  }

  /** With no crates left to fly, says so and points the run's own pin at the nearest hangar office for new ones */
  private watchSmuggleCrates(local: AgentState): void {
    const run = this.career.activeSmuggleRun;
    const gone = !!run && this.missingSmuggleCrates(run) >= run.crates - run.delivered;
    if (gone === this.smuggleCratesGone) return;
    this.smuggleCratesGone = gone;
    if (!run || !gone) return;
    this.sandbox.pushEvent('No crates left for your smuggling run: pick up new ones at a hangar office.', 'alert');
    if (!this.career.pinnedWaypoint?.label.startsWith('AIR DROP')) return;
    const [office] = this.city.buildings.filter((b) => b.interior?.role === 'hangar')
      .flatMap((b) => this.city.sites.find(({ id }) => id === b.id)?.nodes.office ?? [])
      .sort((a, b) => Math.hypot(a.x - local.pos.x, a.z - local.pos.z) - Math.hypot(b.x - local.pos.x, b.z - local.pos.z));
    if (office) this.career.pinnedWaypoint = { label: 'AIR DROP CRATES: hangar office', x: office.x, z: office.z };
  }

  private tickSmuggleRun(local: AgentState): void {
    this.watchSmuggleCrates(local);
    const run = this.career.activeSmuggleRun;
    if (!run || local.vehicleId) return;
    const drop = this.city.sites.find(({ id }) => id === run.dropSiteId)?.nodes.drop;
    if (!drop || this.apart(local.pos, { x: drop.x, y: 0, z: drop.z }) > SMUGGLE_DROP_RADIUS) return;
    let landed = false;
    for (let slot = 0; slot < local.slots.length && run.delivered < run.crates; slot++) {
      const crate = this.items.find((it) => it.id === local.slots[slot] && it.kind === 'smuggle_crate' && !it.consumed);
      if (!crate) continue;
      local.slots[slot] = null;
      crate.holderId = null;
      crate.consumed = true;
      run.delivered++;
      landed = true;
      const pay = deliveryPay(run.payPerCrate, townHours(this.townClock));
      run.hazards ??= createSmuggleHazardState(true);
      const split = recordDropEscrow(run.hazards, pay);
      run.hazards = split.state;
      const immediate = this.payWithCrew(split.immediate, 'clean', run.dropName);
      this.career.cleanCash += immediate;
      this.sandbox.pushEvent(
        `AIR CRATE DELIVERED (${run.delivered}/${run.crates}): +$${immediate.toLocaleString()} Clean now ($${split.escrow.toLocaleString()} held in escrow).`,
        'gold'
      );
    }
    if (!landed) return;
    if (run.delivered >= run.crates) {
      const escrow = run.hazards?.escrowCleanCash ?? 0;
      this.pinAirstripEscrow(escrow);
      this.sandbox.pushEvent(
        `ALL ${run.crates} CRATES DELIVERED! Return to the County Airstrip to collect $${escrow.toLocaleString()} Clean escrow + damage deposit.`,
        'success'
      );
    }
    saveCareerToStorage(this.career);
  }

  private tickSmuggleHazards(local: AgentState, dt: number): void {
    stepPatrolClock(this.patrolClock, dt, inCurfew(townHours(this.townClock)));
    const run = this.career.activeSmuggleRun;
    if (!run) return;
    run.hazards ??= createSmuggleHazardState(true);

    // 1. Radar ceiling while airborne with contraband
    const veh = this.getLocalVehicle();
    const planeContraband = Boolean(
      veh &&
      VEHICLE_ARCHETYPES[veh.archetype].air &&
      !veh.grounded &&
      veh.trunkSlots.some((id) => this.items.some((it) => it.id === id && it.kind === 'smuggle_crate' && !it.consumed))
    );
    const altAgl = planeContraband ? Math.max(0, veh!.pos.y - querySupportSurface(this.city, veh!.pos.x, veh!.pos.z, veh!.pos.y).y) : 0;
    const radar = stepRadarCeiling(run.hazards, altAgl, planeContraband, false, dt);
    run.hazards = radar.state;
    if (radar.heatAdded > 0) {
      this.addHeat(radar.heatAdded, 'RADAR TAGGED! Police alerted at the County Airstrip.');
      saveCareerToStorage(this.career);
    }

    // 2. Coast Guard searchlight sweep near the active drop island
    const route = patrolRoute(this.city, run.dropSiteId);
    if (route) {
      const pose = patrolPose(route, this.patrolClock);
      const carryingCrate =
        local.slots.some((id) => id !== null && this.items.some((it) => it.id === id && it.kind === 'smuggle_crate' && !it.consumed)) ||
        (!!veh && veh.trunkSlots.some((id) => this.items.some((it) => it.id === id && it.kind === 'smuggle_crate' && !it.consumed)));
      let checkPos: { x: number; z: number } | null = carryingCrate ? local.pos : null;
      if (!checkPos && this.airDroppedCrates.size) {
        const falling = this.items.find((it) => this.airDroppedCrates.has(it.id) && !it.consumed);
        if (falling) checkPos = falling.pos;
      }
      const spot = evaluateDropSpotlight(run.hazards, checkPos ?? { x: pose.lightX + 10_000, z: pose.lightZ }, pose, dt);
      run.hazards = spot.state;
      if (spot.heatAdded > 0) {
        this.addHeat(spot.heatAdded, 'COAST GUARD SPOTLIGHT! Tail tagged — airstrip is hot.');
        if (spot.exposureTick) raiseExposure(this.career, 1);
        saveCareerToStorage(this.career);
      }
    }

    // 3. Settle escrow & damage deposit upon safe touchdown at the County Airstrip
    if (run.delivered >= run.crates) {
      const strip = this.city.roads.find((r) => r.id === 'public_airstrip');
      const onStrip =
        !!strip &&
        Math.abs(local.pos.x - strip.x) <= strip.width * 0.5 + 15 &&
        Math.abs(local.pos.z - strip.z) <= strip.depth * 0.5 + 15 &&
        (!veh || (veh.grounded && Math.abs(veh.speed) < 4));
      if (onStrip) {
        const res = settleAirstripTouchdown(run.hazards, this.career.heat);
        if (res.settled) {
          this.career.cleanCash += res.releasedCleanCash + res.returnedDeposit;
          this.career.activeSmuggleRun = null;
          this.smuggleHotNotified = false;
          if (this.career.pinnedWaypoint?.label.startsWith('AIRSTRIP ESCROW') || this.career.pinnedWaypoint?.label.startsWith('AIR DROP')) {
            this.career.pinnedWaypoint = freightPin(this.city, this.career);
          }
          const refund = res.returnedDeposit;
          this.sandbox.pushEvent(
            `SMUGGLING RUN COMPLETE! +$${res.releasedCleanCash.toLocaleString()} Clean escrow released${refund > 0 ? ` + $${refund.toLocaleString()} Clean damage deposit returned` : ''}.`,
            'success'
          );
          saveCareerToStorage(this.career);
        } else if (!this.smuggleHotNotified) {
          this.smuggleHotNotified = true;
          this.sandbox.pushEvent('AIRSTRIP HOT! Shake your Heat before settling escrow.', 'alert');
        }
      }
    }
  }

  /** False when the contract wasn't taken, including the first of the two presses that replace a job */
  public hideoutAcceptFreightJob(index = 0): boolean {
    const offer = dispatchJobs[index];
    if (!offer || this.career.freightCompleted < offer.unlock) {
      this.sandbox.pushEvent('Complete more loads to unlock this contract.', 'info');
      return false;
    }
    if (this.taxi) {
      this.sandbox.pushEvent('Go off taxi duty in the phone before taking freight.', 'info');
      return false;
    }
    if (this.getaway.run) {
      this.sandbox.pushEvent('Finish your getaway job first, or cancel it in the phone.', 'info');
      return false;
    }
    const current = this.career.activeFreightJob;
    this.sandbox.eventLog = this.sandbox.eventLog.filter(e => !e.text.startsWith('Drop current job '));
    if (current && (this.replacementOffer !== index || this.elapsedSec > this.replaceContractUntil)) {
      this.replacementOffer = index;
      this.replaceContractUntil = this.elapsedSec + REPLACE_CONTRACT_CONFIRM_SEC;
      this.sandbox.pushEvent(
        `Drop current job "${current.title}"? Press again within ${REPLACE_CONTRACT_CONFIRM_SEC}s to replace it.`,
        'alert'
      );
      return false;
    }
    if (current) this.dropFreightContract();
    this.replacementOffer = -1;
    // the run on offer at this bay pays its return bonus however you take it: [E] on foot, or Jobly from the driver's seat
    const chained = this.returnLoadHere(this.getLocalAgent())?.offerIndex === index;
    this.pendingReturnLoad = null;
    const res = startNextFreightJob(this.career, index, (prefix) => this.nextId(prefix), townHours(this.townClock), chained ? RETURN_LOAD_BONUS : undefined);
    this.sandbox.pushEvent(chained ? `RETURN LOAD (+15%): ${res.msg}` : res.msg, chained ? 'gold' : 'success');
    this.spawnContractCargo();
    saveCareerToStorage(this.career);
    return true;
  }

  private dropFreightContract(why = 'Dropped contract'): void {
    const job = this.career.activeFreightJob;
    if (!job) return;
    for (const item of this.items) {
      if (item.freightJobId === job.id && !item.consumed) this.removeFreight(item);
    }
    this.clearFreightPin();
    this.career.activeFreightJob = null;
    this.career.notoriety = recordReturnLoad(this.career.notoriety, false);
    this.sandbox.pushEvent(`${why}: ${job.title}`, 'info');
  }

  /** Clears the pin only if it points at this job's depots, never one you set yourself */
  private clearFreightPin(): void {
    const job = this.career.activeFreightJob;
    const pin = this.career.pinnedWaypoint;
    if (!job || !pin) return;
    const depots = this.city.freightNodes.filter((n) => n.id === job.pickupNodeId || n.id === job.dropoffNodeId);
    if (depots.some((n) => distXZ({ x: pin.x, y: 0, z: pin.z }, { x: n.x, y: 0, z: n.z }) < 1)) this.career.pinnedWaypoint = null;
  }

  /** Cancel an accepted freight contract or smuggling run from the phone's Journal (#482) */
  public cancelJob(kind: 'freight' | 'smuggle'): void {
    const run = this.career.activeSmuggleRun;
    if (kind === 'freight' && this.career.activeFreightJob?.kind === 'pallet') {
      this.dropFreightContract();
      this.spawnContractCargo(); // clears its pallets out of stored cars too
    } else if (kind === 'smuggle' && run) {
      returnSmuggleCrates(this.career, this.items, (it) => this.removeFreight(it));
      const c = run.hazards ? cancelSmuggleRun(run.hazards) : { returnedDeposit: 0, escrowForfeited: 0 };
      this.career.cleanCash += c.returnedDeposit;
      this.career.activeSmuggleRun = null;
      this.smuggleHotNotified = false;
      if (this.career.pinnedWaypoint?.label.startsWith('AIR DROP') || this.career.pinnedWaypoint?.label.startsWith('AIRSTRIP ESCROW')) {
        this.career.pinnedWaypoint = freightPin(this.city, this.career);
      }
      const back = c.returnedDeposit;
      this.sandbox.pushEvent(
        `Smuggling run to the ${run.dropName} cancelled.${back > 0 ? ` $${back.toLocaleString()} Clean damage deposit returned;` : ''}${c.escrowForfeited > 0 ? ` $${c.escrowForfeited.toLocaleString()} Clean escrow forfeited.` : ' Crate deposit forfeited.'}`,
        'info'
      );
    } else return;
    saveCareerToStorage(this.career);
  }

  public removeFreight(item: ItemEntity) {
    const holder = this.agents.find(a => a.id === item.holderId);
    if (holder) {
      holder.slots = holder.slots.map(id => id === item.id ? null : id);
      holder.packed = holder.packed?.filter(p => p.id !== item.id);
    }
    const van = this.vehicles.find(v => v.id === item.inVehicleTrunkId);
    if (van) van.trunkSlots = van.trunkSlots.filter(id => id !== item.id);
    item.holderId = item.inVehicleTrunkId = null;
    item.consumed = true;
  }

  // Pallets are world entities. On reload the whole load returns to its original depot.
  private spawnContractCargo() {
    // The depot replaces all contract pallets on reload or replacement, including stored loads.
    for (const [id, cargo] of Object.entries(this.career.storedRoadCars)) {
      this.career.storedRoadCars[id] = cargo.filter(item => !item.freightJobId || isParcel(item));
    }
    const job = this.career.activeFreightJob;
    if (!job || job.kind !== 'pallet') return;
    const pickup = this.city.freightNodes.find(n => n.id === job.pickupNodeId);
    if (!pickup) return;
    const offer = dispatchJobs[job.offerIndex ?? 0];
    const heavy = offer.cargo === 'heavy';
    job.pickedUp = false;
    job.transitSec = job.traveled = 0;
    this.career.pinnedWaypoint = { label: `PICKUP: ${pickup.name}`, x: pickup.x, z: pickup.z };
    for (const offset of heavy ? [-1.4, 1.4] : [0]) {
      const pallet = createItem(offer.cargo === 'organ' ? 'organ_cooler' : 'freight_pallet', { x: pickup.x + offset, y: pickup.baseY + .35, z: pickup.z });
      pallet.freightTargetNodeId = job.dropoffNodeId;
      pallet.freightJobId = job.id;
      pallet.needsTruck = heavy;
      this.items.push(pallet);
    }
  }

  public hideoutRepairAndRespray(): void {
    const v = this.shopCar();
    if (!v) {
      this.sandbox.pushEvent('Bring your vehicle here (or sit in it) to Repair & Respray.', 'info');
      return;
    }
    if (!needsRepair(v)) {
      this.sandbox.pushEvent(`${v.label} is already in perfect shape.`, 'info');
      return;
    }
    const cost = repairCost(v);
    const paid = payClean(this.career, cost);
    if (!paid) {
      this.sandbox.pushEvent(`Need $${cost} Clean Cash to repair & respray ${v.label}.`, 'info');
      return;
    }
    v.health = v.maxHealth;
    v.disabled = false;
    newTyres(v);
    this.screens.workedOn(v);
    this.syncVehicleCondition();
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`${v.label} repaired & resprayed for $${cost} (${paid})!`, 'success');
  }

  public currentHideoutBuilding(local: AgentState): BuildingDef | null {
    if (!local.insideBuildingId) return null;
    const b = this.city.buildings.find((x) => x.id === local.insideBuildingId);
    return b?.interior?.role === 'hideout' ? b : null;
  }

  /** Out from between the lift's posts, facing the car as it goes up (#668) */
  private standBack(me: AgentState): void {
    const spot = findPlacement(this.city.sites, this.city.placements.chop_seller)?.node;
    if (!spot) return;
    me.pos = { x: spot.x, y: spot.baseY, z: spot.z };
    me.vel = { x: 0, y: 0, z: 0 };
    me.yaw = spot.yaw;
  }

  private localDoorUser(local: AgentState): DoorUser {
    const lv = this.getLocalVehicle();
    return { pos: local.pos, yaw: lv?.yaw ?? local.yaw, speed: lv?.speed ?? 0, driving: lv !== null, expectedAt: lv?.isStolen ? CHOP_ID : null,
      ownsBuildingId: this.career.activeHideoutId ?? this.city.placements.hideout?.siteId ?? null,
      hasAccess: (id) => this.career.utilityBelt.keycard || (id === LAB_ID && labVisit(this.career).badge) };
  }

  /** Open doors for whoever they sense, close them behind, and never on a person, a vehicle or an item (#273) */
  private stepWorldDoors(local: AgentState, dt: number): void {
    const peers = [...this.roomSync.peers.values()];
    const bots = this.vehicles.filter((v) => v.driverId && v.driverId !== local.id);
    const users: DoorUser[] = [
      this.localDoorUser(local),
      ...peers.map((p) => ({ pos: p.pos, yaw: p.yaw, speed: p.speed, driving: p.inVehicle, ownsBuildingId: p.activeHideoutId ?? null,
        hasAccess: (id: string) => Boolean(p.keycard || (id === LAB_ID && p.labBadge)) })),
      ...bots.map((v) => ({ pos: v.pos, yaw: v.yaw, speed: v.speed, driving: true, ownsBuildingId: null })),
    ];
    const bodies: DoorBody[] = [
      ...[...this.agents, ...this.friendOfficers.people].filter((a) => a.alive && !a.vehicleId).map((a) => ({ pos: a.pos, radius: 0.5, vel: a.vel })),
      ...[...this.vehicles, ...this.friendCars.cars].map((v) => ({ pos: v.pos, radius: VEHICLE_ARCHETYPES[v.archetype].length / 2, vel: v.vel })),
      ...peers.map((p) => ({ pos: p.pos, radius: p.inVehicle ? VEHICLE_ARCHETYPES[p.archetype].length / 2 : 0.5,
        vel: { x: Math.sin(p.yaw) * p.speed, z: Math.cos(p.yaw) * p.speed } })),
      ...this.items.filter((i) => !i.holderId && !i.inVehicleTrunkId && !i.consumed).map((i) => ({ pos: i.pos, radius: 0.5 })),
    ];
    // out on the street an open swing door also waits for the chase camera: it must not close across it, or between it
    // and the player (indoors the view is first person)
    if (!local.vehicleId && !local.insideBuildingId) {
      for (const k of [0.25, 0.5, 0.75, 1]) {
        const back = CHASE_CAMERA_BACK * k;
        bodies.push({ pos: { x: local.pos.x - Math.sin(local.yaw) * back, y: local.pos.y, z: local.pos.z - Math.cos(local.yaw) * back }, radius: 0.9, camera: true });
      }
    }
    // a friend's raid officers push the shop door open here too, as they do in the friend's game (#517)
    for (const p of this.friendOfficers.people) if (p.alive) reachAhead(this.doors, p.pos, p.vel, dt);
    const doorsMoved = stepDoors(this.doors, users, bodies, dt);
    const shared = this.sharedLifts.step(this.elevators, local, this.career.heat, this.roomSync.peers, dt);
    if (shared.send) this.roomSync.sendElevators(shared.send);
    const lifts = this.elevators.step(local, users.filter((u) => !u.driving), dt);
    for (const e of [...shared.events, ...lifts.events]) this.onElevator?.(e);
    const grilles = this.vaults.solidsMoved;
    if (!doorsMoved && !lifts.moved && !grilles) return;
    if (doorsMoved || grilles) this.doorColliders = [...buildDoorColliders(this.doors), ...this.vaults.solids()];
    this.solidColliders = joinSolids(this.staticColliders, this.doorColliders, this.elevators.colliders());
  }

  public isOwnedHideout(buildingId: string | null): boolean {
    if (!buildingId) return false;
    const active = this.career.activeHideoutId ?? this.city.placements.hideout?.siteId ?? null;
    return buildingId === active;
  }

  /** Set by the browser, for the elevator's sounds */
  public onElevator: ((e: ElevatorEvent) => void) | null = null;

  /** [E] in an elevator's cab, or at a tower's seats, telescopes and papers */
  private useTower(local: AgentState): boolean {
    const ride = this.elevators.press(local, this.career.heat);
    if (ride) {
      if ('refused' in ride) {
        if (ride.refused) this.sandbox.pushEvent(ride.refused, 'alert');
      } else {
        const call = this.sharedLifts.pressed(ride);
        if (call) this.roomSync.sendElevatorCall(call);
      }
      return true;
    }
    const used = this.tower.use(local, this.elapsedSec);
    if (used?.say) this.sandbox.pushEvent(used.say, 'info');
    return used !== null;
  }

  /** [E] at one of the SynChem lab's stations */
  private useLabStation(local: AgentState): boolean {
    const res = this.lab.use(local, this.career, this.elapsedSec);
    if (!res) return false;
    if (res.sample) {
      const sample = createItem('lab_sample', { ...local.pos });
      if (!giveItemToAgent(local, sample)) {
        this.sandbox.pushEvent('Your hands are full. Put something down first.', 'info');
        return true;
      }
      this.items.push(sample);
      local.activeSlot = local.slots.indexOf(sample.id);
      this.lab.take(local, this.career);
      if (res.firstTheft) this.addCrimeHeat(1, 'SynChem reported a theft!');
    }
    if (res.releaseSec) {
      for (const d of this.doors) {
        if (d.def.kind !== 'security' || d.def.buildingId !== LAB_ID || d.def.vault) continue;
        pressDoor(d, res.releaseSec);
        this.roomSync.sendDoorPressed(d.def.id, res.releaseSec);
      }
    }
    if (res.sample || res.saved) saveCareerToStorage(this.career);
    this.sandbox.pushEvent(res.text, res.tone);
    return true;
  }

  /** Returns the owning crew/player name if another player owns this hideout (cannot be purchased). */
  private hideoutOwnerOtherThanLocal(b: BuildingDef): string | null {
    const homeBay = b.garageBayNumber ?? this.homeBayByBuildingId.get(b.id);
    for (const peer of this.roomSync.peers.values()) {
      if (peer.activeHideoutId && peer.activeHideoutId === b.id) return peer.name;
      if (homeBay !== undefined && peer.bayIndex === homeBay) return peer.name;
    }
    const away = this.crewHomes.ownerOf(b.id);
    if (away) return away;
    if (b.garageBayNumber !== undefined && b.garageBayNumber !== this.career.bayIndex) {
      return `Crew Bay ${b.garageBayNumber}`;
    }
    return null;
  }

  public readonly roomDoor = { home: '', open: 0, until: 0, travel: 0 };

  private atRoomPanel(local: AgentState): boolean {
    if (!local.alive || local.vehicleId || this.roomDoor.until > this.elapsedSec) return false;
    const home = this.currentHideoutBuilding(local);
    const room = home && this.isOwnedHideout(home.id) && hiddenRoom(home);
    return !!room && distXZ(local.pos, room.control) < 1.8;
  }

  private stepRoomDoor(dt: number) {
    const door = this.roomDoor;
    const id = this.career.activeHideoutId ?? '';
    if (door.home !== id) Object.assign(door, { home: id, open: 0, until: 0, travel: 0 });
    const opening = this.elapsedSec < door.until;
    if (!opening && !door.travel) return;
    const home = this.city.buildings.find(b => b.id === id);
    const room = home && hiddenRoom(home);
    if (!room) return;
    const t = room.threshold;
    // Reopen if somebody is crossing the threshold as the timer expires.
    const occupied = !opening && this.agents.some(a => !a.vehicleId && a.alive &&
      a.pos.y >= t.minY - .2 && a.pos.y < t.maxY &&
      a.pos.x > t.minX - .45 && a.pos.x < t.maxX + .45 && a.pos.z > t.minZ - .45 && a.pos.z < t.maxZ + .45);
    door.travel = Math.max(0, Math.min(1, door.travel + (opening || occupied ? dt : -dt) / .65));
    door.open = door.travel * door.travel * (3 - 2 * door.travel);
  }

  public sameRoom(local: AgentState, p: { x: number; z: number }): boolean {
    const home = this.currentHideoutBuilding(local);
    const room = home && hiddenRoom(home);
    return !room || room.contains(local.pos) === room.contains(p);
  }

  public nearHideoutHiddenStorage(local: AgentState, b: BuildingDef): boolean {
    const room = hiddenRoom(b);
    if (room) return room.contains(local.pos);
    return distXZ(local.pos, getHideoutStorageWorldPos(b)) < 4.8;
  }

  public nearHideoutKeypad(local: AgentState, b: BuildingDef): boolean {
    return distXZ(local.pos, getHideoutKeypadWorldPos(b)) < 3.6;
  }

  private ensureStarterHideoutOwned(): void {
    const starterId = this.city.placements.hideout?.siteId ?? null;
    const savedId = this.career.activeHideoutId;
    const savedBldg = savedId ? this.city.buildings.find((b) => b.id === savedId) : undefined;
    const isOtherStarterBay = savedBldg?.garageBayNumber !== undefined && savedBldg.garageBayNumber !== this.career.bayIndex;
    if (!savedId || !savedBldg || isOtherStarterBay) {
      if (starterId) this.career.activeHideoutId = starterId;
    }
    // Enforce single-hideout ownership & align tier/power with the active home building (#217 review)
    if (this.career.activeHideoutId) {
      this.career.ownedHideoutIds = [this.career.activeHideoutId];
      const activeBldg = this.city.buildings.find((b) => b.id === this.career.activeHideoutId);
      const listing = activeBldg ? getHideoutListing(activeBldg) : null;
      if (listing) {
        this.career.realEstateTier = Math.max(this.career.realEstateTier, listing.tier) as 1 | 2 | 3;
        this.career.powerCapacity = Math.max(this.career.powerCapacity, listing.powerCap);
      }
      if (this.career.activeHideoutId !== this.city.placements.hideout?.siteId) {
        this.syncActiveHideoutPlacement(this.career.activeHideoutId);
      }
    }
  }

  private syncActiveHideoutPlacement(buildingId: string): void {
    const site = this.city.sites.find((s) => s.id === buildingId);
    if (!site?.nodes.front_entry) return;
    this.city.placements.hideout = { siteId: buildingId, nodeId: 'front_entry' };
    if (site.nodes.return_parking) this.city.placements.hideout_vehicle_return = { siteId: buildingId, nodeId: 'return_parking' };
    if (site.nodes.return_walkway) this.city.placements.hideout_agent_return = { siteId: buildingId, nodeId: 'return_walkway' };
  }

  private relocateEssential(placed: typeof this.career.placedHideoutItems[number], home: BuildingDef): void {
    const slot = getHideoutPlacementSlots(home).find(p => p.id === (isBed(placed.kind) ? 'floor_1' : 'bench_2'));
    if (!slot) return;
    const { x, y, z, yaw } = slot;
    Object.assign(placed, { hideoutId: home.id, x, y, z, yaw });
  }

  private sleepRemaining = 0;

  /** Browser login. The headless driving harness can also explicitly exercise this spawn. */
  public wakeAtBed(): void {
    const c = this.career;
    const home = this.city.buildings.find(b => b.id === c.activeHideoutId);
    if (!home) return;
    const firstLogin = !c.starterBedGranted;
    if (firstLogin) {
      c.placeableInventory.push({ id: 'starter_bed', kind: 'bed_mattress', value: 0 });
      c.starterBedGranted = true;
    }
    for (const id of firstLogin ? ['legacy_stash', 'starter_bed'] : []) {
      const inv = c.placeableInventory.find(i => i.id === id);
      if (!inv || activeEssential(c, isBed(inv.kind))) continue;
      const slot = getHideoutPlacementSlots(home).find(p =>
        (isBed(inv.kind) ? p.id.startsWith('floor') : p.id.startsWith('bench')) &&
        !c.placedHideoutItems.some(other => distXZ(other, p) < (isBed(inv.kind) ? 1.65 : .95)));
      if (!slot) continue;
      const { x, y, z, yaw } = slot;
      c.placedHideoutItems.push({ ...inv, x, y, z, yaw, hideoutId: home.id });
      c.placeableInventory.splice(c.placeableInventory.indexOf(inv), 1);
      const item = createItem(inv.kind, { x, y, z });
      Object.assign(item, { placedHideoutItemId: id, yaw, value: 0, grounded: true });
      this.items.push(item);
    }
    saveCareerToStorage(c);
    const local = this.getLocalAgent();
    if (c.restedSec > 0) local.health = 120;
    const bed = activeEssential(c, true);
    const car = this.vehicles.find(v => v.id === local.vehicleId);
    if (car) car.driverId = null;
    local.vehicleId = null;
    if (!bed) {
      // The bed is packed or sold. You're still at home, not in the car at the garage you started in.
      local.pos = resolveCityPlacementVec3(this.city, 'hideout_agent_return');
      local.yaw = findPlacement(this.city.sites, this.city.placements.hideout_agent_return)?.node.yaw ?? local.yaw;
      local.insideBuildingId = getContainingInteriorBuilding(this.city, local.pos)?.id ?? null;
      return;
    }
    local.insideBuildingId = home.id;
    // Stand beside the mattress, including when the player places it against a wall.
    const sides = [1, -1].map(sign => ({
      x: bed.x + Math.cos(bed.yaw) * sign,
      y: home.baseY,
      z: bed.z - Math.sin(bed.yaw) * sign,
    }));
    local.pos = sides.find(p => isPointInsideHideoutPlacementBounds(home, p.x, p.z, .45) &&
      !c.placedHideoutItems.some(other => other !== bed && distXZ(other, p) < .8))
      ?? sides.find(p => isPointInsideHideoutPlacementBounds(home, p.x, p.z, .45)) ?? sides[0];
    local.yaw = Math.atan2(bed.x - local.pos.x, bed.z - local.pos.z);
  }

  public nearEssential(bed: boolean): boolean {
    const local = this.getLocalAgent();
    const placed = activeEssential(this.career, bed);
    return !!placed && local.alive && !local.vehicleId && local.insideBuildingId === placed.hideoutId &&
      this.sameRoom(local, placed) && distXZ(local.pos, placed) <= 2.6;
  }

  public essentialAction(action: string, id: string): void {
    const local = this.getLocalAgent();
    const home = this.currentHideoutBuilding(local);
    if (!home || !local.alive || local.vehicleId || home.id !== this.career.activeHideoutId) return;
    const c = this.career;
    const info = (text: string) => this.sandbox.pushEvent(text, 'info');
    const inv = c.placeableInventory.find(i => i.id === id);
    if (action === 'sell') {
      if (!inv || !isEssential(inv.kind) || !inv.value) return;
      // Moving Day packs the Cash Stash with your cash still in it: keep a box the cash fits in
      const cash = c.hideoutDirtyCash;
      if (cash && !isBed(inv.kind) && ESSENTIALS[inv.kind].capacity >= cash && !activeEssential(c, false) &&
          ![...c.placeableInventory, ...(c.moving ?? []).flatMap(p => p.furniture)].some(i =>
            i.id !== inv.id && isEssential(i.kind) && ESSENTIALS[i.kind].capacity >= cash)) {
        return info(`Your $${cash.toLocaleString()} is in the ${ESSENTIALS[inv.kind].label}. Place it and take the cash out first.`);
      }
      c.cleanCash += Math.floor(inv.value / 2);
      c.placeableInventory.splice(c.placeableInventory.indexOf(inv), 1);
      this.sandbox.pushEvent(`Sold ${ESSENTIALS[inv.kind].label} for $${Math.floor(inv.value / 2).toLocaleString()} Clean Cash`, 'success');
    } else if (action === 'hide' || action === 'recover') {
      if (!this.nearHideoutHiddenStorage(local, home)) return info('Stand beside Hidden Storage.');
      const amount = action === 'hide' ? Math.min(c.dirtyCash, Math.max(0, hiddenCashCap(c) - c.safeDirtyCash - (c.moving ?? []).reduce((n, p) => n + p.cash, 0))) : -c.safeDirtyCash;
      c.safeDirtyCash += amount;
      c.dirtyCash -= amount;
      info(`Hidden Safe · $${c.safeDirtyCash.toLocaleString()} protected`);
    } else if (action === 'sleep') {
      if (!this.nearEssential(true)) return info('Stand by your bed.');
      this.sleepRemaining = REST_SEC;
      return info('Resting · stay by the bed for 3 seconds.');
    } else if (action === 'pack') {
      const placed = c.placedHideoutItems.find(p => p.id === id);
      if (!placed || !isEssential(placed.kind) || !this.nearEssential(isBed(placed.kind))) return info('Move closer to pack.');
      if (!isBed(placed.kind) && c.hideoutDirtyCash) return info('Empty the stash first.');
      this.packEssential(placed.id);
    } else return;
    saveCareerToStorage(c);
  }

  private packEssential(id: string): void {
    const c = this.career;
    const index = c.placedHideoutItems.findIndex(p => p.id === id && p.hideoutId === c.activeHideoutId);
    if (index < 0) return;
    const [placed] = c.placedHideoutItems.splice(index, 1);
    c.placeableInventory.push({ id: placed.id, kind: placed.kind, value: placed.value });
    this.items = this.items.filter(i => i.placedHideoutItemId !== id);
    if (isBed(placed.kind)) this.sleepRemaining = 0;
  }

  private stepRest(local: AgentState, dt: number): void {
    const c = this.career;
    if (c.restedSec > 0) {
      const prev = c.restedSec;
      c.restedSec = Math.max(0, prev - dt);
      if (!c.restedSec) {
        local.health = Math.min(local.health, 100);
        c.restedTier = 0;
      }
      if (!c.restedSec || Math.floor(prev / 10) !== Math.floor(c.restedSec / 10)) saveCareerToStorage(c);
    }
    if (!this.sleepRemaining) return;
    if (!this.nearEssential(true)) {
      this.sleepRemaining = 0;
      this.sandbox.pushEvent('Rest interrupted.', 'info');
      return;
    }
    this.sleepRemaining = Math.max(0, this.sleepRemaining - dt);
    if (this.sleepRemaining) return;
    const bed = activeEssential(c, true);
    if (!bed || !isEssential(bed.kind)) return;
    c.restedTier = ESSENTIALS[bed.kind].tier;
    c.restedSec = 600;
    local.health = 120;
    this.sandbox.pushEvent('Well Rested · 120 HP for 10 minutes', 'success');
    saveCareerToStorage(c);
  }

  public hideoutTakeStash(): void {
    if (!this.nearEssential(false)) {
      this.sandbox.pushEvent('Stand beside your Cash Stash.', 'info');
      return;
    }
    const res = takeFromStash(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  /**
   * The illicit item in your hands that Hidden Storage would take (#45): the one in the active slot if it
   * qualifies, else the first that does. Dirty cash has its own stash, and guns stay on you.
   */
  public hideableInHands(local: AgentState): ItemEntity | null {
    const held = local.slots
      .map((id) => (id ? this.items.find((i) => i.id === id) : undefined))
      .filter((i): i is ItemEntity => !!i && isIllicit(i.kind) && i.kind !== 'cash_dirty' && !isGun(i.kind) && !i.freightJobId);
    const active = local.slots[local.activeSlot];
    return held.find((i) => i.id === active) ?? held[0] ?? null;
  }

  public hiddenSlotsFree(): number {
    const home = this.currentHideoutBuilding(this.getLocalAgent());
    const cap = Math.max(hiddenSlotCap(this.career), (home && getHideoutListing(home)?.hiddenSlots) ?? 0);
    return cap - hiddenCount(this.career) - reservedHiddenSlots(this.career);
  }

  /** Puts an illicit item in your hands (or a specific carried `itemId`) into Hidden Storage (#45, #217, #648). */
  public hideHeldItem(itemId?: string): boolean {
    const local = this.getLocalAgent(), c = this.career;
    const home = this.currentHideoutBuilding(local);
    const hide = itemId
      ? (() => {
          if (!local.slots.includes(itemId)) return null;
          const it = this.items.find((i) => i.id === itemId && !i.consumed);
          return it && isIllicit(it.kind) && it.kind !== 'cash_dirty' && !isGun(it.kind) && !it.freightJobId ? it : null;
        })()
      : this.hideableInHands(local);
    if (!home || !hide || !this.isOwnedHideout(home.id) || !this.nearHideoutHiddenStorage(local, home)) return false;
    const storageLabel = getHideoutListing(home)?.storageLabel ?? 'hidden storage';
    if (this.hiddenSlotsFree() <= 0) {
      this.sandbox.pushEvent(`Hidden storage is full (${storageLabel}). A higher-tier hideout has more room.`, 'alert');
      return false;
    }
    local.slots[local.slots.indexOf(hide.id)] = null;
    hide.holderId = null;
    hide.consumed = true;
    c.hiddenItems.push({ kind: hide.kind, ...(prizeOf(hide) ? { label: hide.label } : {}), value: hide.value, hideoutId: home.id, printer: hide.printer });
    saveCareerToStorage(c);
    this.sandbox.pushEvent(`Stored ${spokenName(hide)} in ${storageLabel}. A raid won't find it.`, 'success');
    return true;
  }

  /** Dirty Cash in your pockets and hands goes into the Cash Stash; what doesn't fit stays on you */
  public stashCashOnYou(): void {
    if (!this.nearEssential(false)) return this.sandbox.pushEvent('Stand beside your Cash Stash.', 'info');
    if (stashRoom(this.career)) this.career.dirtyCash += cashInCarriedItems(this.getLocalAgent(), this.items, ['cash_dirty']).total;
    else return this.sandbox.pushEvent('Cash Stash full.', 'info');
    const res = stashDirtyCash(this.career);
    this.sandbox.pushEvent(res.msg, res.ok ? 'success' : 'info');
  }

  /** 0..1 through a rest at your bed, or null when you aren't resting */
  public restProgress(): number | null {
    return this.sleepRemaining ? 1 - this.sleepRemaining / REST_SEC : null;
  }

  /** Take a hidden item back into your hands: the last one unless you pick another (#45, #217) */
  public hideoutTakeHidden(index = this.career.hiddenItems.length - 1): void {
    const local = this.getLocalAgent();
    if (!this.isOwnedHideout(local.insideBuildingId)) {
      this.sandbox.pushEvent('Hidden storage is at your hideout.', 'info');
      return;
    }
    const b = this.currentHideoutBuilding(local);
    const storageLabel = (b && getHideoutListing(b)?.storageLabel) ?? 'hidden storage';
    if (!b || !this.nearHideoutHiddenStorage(local, b)) return this.sandbox.pushEvent('Stand beside Hidden Storage.', 'info');
    const last = this.career.hiddenItems[index];
    if (!last) {
      this.sandbox.pushEvent(`${storageLabel} is empty.`, 'info');
      return;
    }
    const item = createItem(last.kind as keyof typeof ITEM_TEMPLATES, { ...local.pos });
    item.value = last.value;
    if (prizeOf(last)) item.label = last.label!;
    item.printer = last.printer ?? item.printer;
    if (!giveItemToAgent(local, item)) {
      this.sandbox.pushEvent('Your hands are full. Put something down first.', 'info');
      return;
    }
    this.items.push(item);
    this.career.hiddenItems.splice(index, 1);
    this.savePrinters();
    this.sandbox.pushEvent(`Took the ${spokenName(item)} out of ${storageLabel}.`, 'success');
  }

  /** Only Hideout furniture & equipment (never illicit loot crates/duffels) may be stowed in Placeable Inventory (#220 review). */
  private isPlaceableEquipment(kind: ItemKind): boolean {
    return isPowerGear(kind) || isPrinter(kind);
  }

  /** Stow the active held Hideout equipment item into the Hideout's Placeable Inventory (#220, ADR-022). */
  public hideoutStowHeldItem(): boolean {
    const local = this.getLocalAgent();
    const hideout = this.currentHideoutBuilding(local);
    if (!hideout || !this.isOwnedHideout(hideout.id)) {
      this.sandbox.pushEvent('You can only stow items into your own hideout.', 'info');
      return false;
    }
    const activeId = local.slots[local.activeSlot];
    const item = activeId ? this.items.find((i) => i.id === activeId && !i.consumed) : null;
    if (!item || !this.isPlaceableEquipment(item.kind)) {
      this.sandbox.pushEvent(
        'Placeable Inventory only stores Hideout equipment (Power Coolers, printers, benches). Use Hidden Storage [E] for illicit loot.',
        'info'
      );
      return false;
    }
    local.slots[local.activeSlot] = null;
    item.holderId = null;
    item.consumed = true;
    const invId = this.nextId('pinv');
    this.career.placeableInventory.push({ id: invId, kind: item.kind, value: item.value, printer: item.printer });
    this.savePrinters();
    this.sandbox.pushEvent(`Stowed ${ITEM_TEMPLATES[item.kind]?.shortLabel ?? item.label} in Placeable Inventory.`, 'success');
    return true;
  }

  /** Toggle Hideout Placement Mode ([B]): places the active held item, or the first Placeable Inventory item (#220). */
  public cyclePlacement(direction: number) {
    const p = this.placementPreview;
    const inventory = this.career.placeableInventory;
    if (!p?.active || !inventory.length) return;
    const index = inventory.findIndex(i => i.id === p.sourceId);
    const step = direction > 0 ? 1 : -1;
    let next = index < 0 && step < 0 ? 0 : index;
    for (let count = 0; count < inventory.length; count++) {
      next = (next + step + inventory.length) % inventory.length;
      if (next === index) break;
      if (this.hideoutStartPlacementFromInventory(inventory[next].id, true)) break;
    }
  }

  public hideoutTogglePlacementMode(): boolean {
    if (this.placementPreview?.active) {
      this.hideoutCancelPlacement();
      return false;
    }
    const local = this.getLocalAgent();
    const hideout = this.currentHideoutBuilding(local);
    if (!hideout || !this.isOwnedHideout(hideout.id) || local.vehicleId) {
      this.sandbox.pushEvent('You can only enter Placement Mode on foot inside your own hideout.', 'info');
      return false;
    }
    const activeId = local.slots[local.activeSlot];
    const held = activeId ? this.items.find((i) => i.id === activeId && !i.consumed) : null;
    if (held?.movingOwner || isParcel(held)) {
      this.sandbox.pushEvent('Press [E] to unpack before placing items.', 'info');
      return false;
    }
    if (held?.freightJobId) {
      this.sandbox.pushEvent('That pallet belongs to your freight job. Press [G] to set it down.', 'info');
      return false;
    }
    if (held && !isGun(held.kind) && held.kind !== 'cash_dirty') {
      return this.beginPlacement('hand', held.id, held.kind, hideout);
    }
    const firstInv = this.career.placeableInventory[0];
    if (firstInv) {
      return this.beginPlacement('inventory', firstInv.id, firstInv.kind, hideout);
    }
    this.sandbox.pushEvent('No placeable item in hands or Placeable Inventory.', 'info');
    return false;
  }

  /** Enter Placement Mode for a specific item from the Hideout Placeable Inventory (#220, ADR-022). */
  public hideoutStartPlacementFromInventory(invId: string, cycling = false): boolean {
    const local = this.getLocalAgent();
    const hideout = this.currentHideoutBuilding(local);
    if (!hideout || !this.isOwnedHideout(hideout.id) || local.vehicleId) {
      this.sandbox.pushEvent('Step inside your own hideout on foot to place items.', 'info');
      return false;
    }
    if (invId === 'keys' && !this.rackStatus().placed && !this.career.placeableInventory.some(i => i.kind === 'key_rack')) {
      this.career.placeableInventory.push({ id: 'keys', kind: 'key_rack', value: 0 });
    }
    const inv = this.career.placeableInventory.find((x) => x.id === invId);
    if (!inv) return false;
    if (isEssential(inv.kind) && !isBed(inv.kind) && activeEssential(this.career, false) &&
        this.career.hideoutDirtyCash > ESSENTIALS[inv.kind].capacity) {
      if (!cycling) this.sandbox.pushEvent('Withdraw cash first. The replacement cannot hold the balance and incoming deliveries.', 'info');
      return false;
    }
    return this.beginPlacement('inventory', inv.id, inv.kind, hideout);
  }

  private beginPlacement(source: 'inventory' | 'hand', sourceId: string, kind: ItemKind, hideout: BuildingDef): boolean {
    const local = this.getLocalAgent();
    if (kind === 'key_rack' && this.rackStatus().placed) return false;
    if (kind === 'tool_locker' && this.lockerStatus().placed) return false;
    const spec = ITEM_TEMPLATES[kind];
    this.placementYawOffset = 0;
    this.placementPreview = {
      active: true,
      source,
      sourceId,
      kind,
      label: spec?.shortLabel ?? spec?.label ?? kind,
      hideoutId: hideout.id,
      x: local.pos.x,
      y: hideout.baseY + 0.02,
      z: local.pos.z,
      yaw: local.yaw,
      valid: true,
      snappedSlotLabel: null,
      snapEnabled: this.placementSnapEnabled,
      rangeRadiusM: GEAR_RANGE[kind] ?? null,
    };
    this.updatePlacementPreview(local);
    return true;
  }

  public hideoutCancelPlacement(): void {
    this.placementPreview = null;
  }

  public hideoutRotatePlacement(): void {
    if (!this.placementPreview?.active) return;
    this.placementYawOffset = (this.placementYawOffset + Math.PI / 4) % (Math.PI * 2);
    this.updatePlacementPreview(this.getLocalAgent());
  }

  public hideoutTogglePlacementSnap(): void {
    if (!this.placementPreview?.active) return;
    this.placementSnapEnabled = !this.placementSnapEnabled;
    this.placementPreview.snapEnabled = this.placementSnapEnabled;
    this.updatePlacementPreview(this.getLocalAgent());
  }

  public hideoutConfirmPlacement(): boolean {
    const p = this.placementPreview;
    if (!p?.active) return false;
    const local = this.getLocalAgent();
    this.updatePlacementPreview(local);
    if (!p.valid) {
      this.sandbox.pushEvent('Blocked — move or rotate to a clear spot inside your hideout.', 'alert');
      return false;
    }
    const hideout = this.city.buildings.find((b) => b.id === p.hideoutId);
    if (!hideout || !this.isOwnedHideout(hideout.id)) {
      this.placementPreview = null;
      return false;
    }
    const pid = this.nextId('placed');
    let placedValue = ITEM_TEMPLATES[p.kind]?.value ?? 0;
    let printer: ItemEntity['printer'];
    let ratPen: PlaceableInventoryItem['ratPen'];
    let trashCount: number | undefined;

    if (p.source === 'inventory') {
      const idx = this.career.placeableInventory.findIndex((x) => x.id === p.sourceId);
      if (idx < 0) {
        this.placementPreview = null;
        return false;
      }
      const [inv] = this.career.placeableInventory.splice(idx, 1);
      placedValue = inv.value;
      ratPen = inv.ratPen;
      const entity = createItem(p.kind, { x: p.x, y: p.y, z: p.z });
      entity.value = placedValue;
      if (p.kind === 'cash_dirty') entity.label = `$${placedValue.toLocaleString()} Dirty Cash`;
      printer = entity.printer = inv.printer ?? entity.printer;
      fillTrashBag(entity, inv.trashCount);
      trashCount = entity.trashCount;
      entity.yaw = p.yaw;
      entity.placedHideoutItemId = pid;
      this.items.push(entity);
    } else {
      const entity = this.items.find((i) => i.id === p.sourceId && i.holderId === local.id && !i.consumed);
      if (!entity) {
        this.placementPreview = null;
        return false;
      }
      const slotIdx = local.slots.indexOf(entity.id);
      if (slotIdx >= 0) local.slots[slotIdx] = null;
      entity.holderId = null;
      entity.pos = { x: p.x, y: p.y, z: p.z };
      entity.vel = { x: 0, y: 0, z: 0 };
      entity.yaw = p.yaw;
      entity.grounded = true;
      entity.placedHideoutItemId = pid;
      placedValue = entity.value;
      printer = entity.printer;
      trashCount = entity.trashCount;
    }

    const previous = isEssential(p.kind) ? activeEssential(this.career, isBed(p.kind)) : undefined;
    if (previous) this.packEssential(previous.id);
    this.career.placedHideoutItems.push({
      id: pid,
      hideoutId: hideout.id,
      kind: p.kind,
      value: placedValue,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      printer,
      ratPen,
      trashCount,
    });
    this.savePrinters();
    this.sandbox.pushEvent(
      `Placed ${p.label}${p.snappedSlotLabel ? ` on ${p.snappedSlotLabel}` : ''} in ${hideout.name}.${
        previous && isEssential(previous.kind) ? ` Your ${ESSENTIALS[previous.kind].label} is packed away: find it on the Laptop, under Hideout.` : ''}`,
      'success'
    );
    this.placementPreview = null;
    return true;
  }

  private placementTaken(p: Pick<PlacementPreviewState, 'kind' | 'hideoutId' | 'y'>, x: number, z: number, yaw: number): boolean {
    const [w, , d] = placementSize(p.kind);
    return this.career.placedHideoutItems.some(other => {
      if (other.hideoutId !== p.hideoutId) return false;
      if (isEssential(p.kind) && isEssential(other.kind) && isBed(p.kind) === isBed(other.kind)) return false;
      if (passesOver(p, other)) return false;
      const [width, , depth] = placementSize(other.kind);
      return footprintsOverlap({ x, z, yaw, w, d }, { ...other, w: width, d: depth }, .05);
    });
  }

  private updatePlacementPreview(local: AgentState): void {
    const p = this.placementPreview;
    if (!p?.active) return;
    const hideout = this.currentHideoutBuilding(local);
    if (!hideout || hideout.id !== p.hideoutId || !this.isOwnedHideout(hideout.id) || local.vehicleId) {
      this.placementPreview = null;
      return;
    }
    const aimDist = 2.2;
    let tx = local.pos.x + Math.sin(local.yaw) * aimDist;
    let tz = local.pos.z + Math.cos(local.yaw) * aimDist;
    let ty = hideout.baseY + 0.02;
    let yaw = local.yaw + Math.PI + this.placementYawOffset; // its front faces you
    let snappedLabel: string | null = null;

    const wall = isWallItem(p.kind) ? wallSpot(hideout, p.kind, local, this.placementSnapEnabled, (s) => this.placementTaken({ ...p, y: s.y }, s.x, s.z, s.yaw)) : null;
    if (wall) {
      ({ x: tx, y: ty, z: tz, yaw } = wall);
      if (this.placementSnapEnabled && wall.clear) snappedLabel = 'the wall';
    } else if (this.placementSnapEnabled) {
      const slots = getHideoutPlacementSlots(hideout);
      let bestDist = 1.35;
      const floorOnly = p.kind === 'fleet_screen' || p.kind === 'key_rack' || isBed(p.kind) || p.kind === 'laptop' || p.kind === 'tool_locker' || p.kind === 'rat_pen' || p.kind === 'battery_bank' || p.kind === 'cyber_bench' || isPrinter(p.kind) && PRINTER_CATALOG[p.kind].floorOnly;
      for (const s of slots) {
        if (floorOnly && s.id.startsWith('bench')) continue;
        if (this.placementTaken(p, s.x, s.z, s.yaw + this.placementYawOffset)) continue;
        const d = Math.hypot(s.x - tx, s.z - tz);
        if (d < bestDist) {
          bestDist = d;
          tx = s.x;
          ty = s.y;
          tz = s.z;
          yaw = s.yaw + this.placementYawOffset;
          snappedLabel = s.label;
        }
      }
    }

    const inBounds = (!wall || wall.clear) && fitsHideout(hideout, p.kind, tx, ty, tz, yaw);
    p.x = tx;
    p.y = ty;
    p.z = tz;
    p.yaw = yaw;
    p.snappedSlotLabel = snappedLabel;
    p.snapEnabled = this.placementSnapEnabled;
    const fits = !isEssential(p.kind) || isBed(p.kind) ||
      ESSENTIALS[p.kind].capacity >= this.career.hideoutDirtyCash ||
      (!activeEssential(this.career, false) && p.sourceId === 'legacy_stash');
    const room = hiddenRoom(hideout);
    const clear = !room || (this.sameRoom(local, p) && ![...room.walls, room.threshold].some(w =>
      tx > w.minX - .45 && tx < w.maxX + .45 && tz > w.minZ - .45 && tz < w.maxZ + .45));
    p.valid = clear && fits && inBounds && !this.placementTaken(p, tx, tz, yaw);
  }

  public takesBumper(v: VehicleState): boolean {
    return isHauler(v.archetype) || v.archetype === 'offroad';
  }

  public hideoutEquipRamBumper(): void {
    const shown = this.shopCar();
    const van = shown && this.takesBumper(shown) ? shown : this.getServiceVehicle((v) => this.takesBumper(v));
    if (!van) {
      this.sandbox.pushEvent('Bring your own pickup, 4x4, van or box truck here (or sit in it) to fit an Armored Ram Bumper.', 'info');
      return;
    }
    if (van.hasRamBumper) {
      this.sandbox.pushEvent(`Armored Ram Bumper already installed on ${van.label}!`, 'info');
      return;
    }
    if (!payClean(this.career, RAM_BUMPER_COST)) {
      this.sandbox.pushEvent('Need $2,500 Clean Cash for Armored Ram Bumper.', 'info');
      return;
    }
    van.hasRamBumper = true;
    this.screens.workedOn(van);
    this.syncVehicleCondition();
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`Armored Ram Bumper installed on ${van.label}—can smash 1 Bridge Roadblock!`, 'gold');
  }

  /** What is fitted here besides the bumper goes in any car or truck (#954) */
  public takesCarKit(v: VehicleState): boolean {
    const { air, water } = VEHICLE_ARCHETYPES[v.archetype];
    return !air && !water;
  }

  /** Fits a police scanner or a hidden trunk compartment to the car the auto shop is showing (#954) */
  public fitCarKit(part: 'scanner' | 'hiddenSpace'): void {
    const car = this.shopCar(), what = part === 'scanner' ? 'Police Scanner' : 'Hidden Trunk Space';
    const cost = part === 'scanner' ? SCANNER.cost : HIDDEN_SPACE.cost;
    if (!car || !this.takesCarKit(car)) return this.sandbox.pushEvent('Park your own car outside first.', 'info');
    if (car[part]) return this.sandbox.pushEvent(`${car.label} already has one.`, 'info');
    if (!payClean(this.career, cost)) return this.sandbox.pushEvent(`Need $${cost.toLocaleString()} Clean Cash for the ${what}.`, 'info');
    car[part] = true;
    this.screens.workedOn(car);
    this.syncVehicleCondition();
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`${what} fitted to ${car.label}.`, 'gold');
  }

  /** What can be resprayed here (#949): your own cars and trucks. The City's garbage truck keeps its livery. */
  public takesPaint(v: VehicleState): boolean {
    return this.takesCarKit(v) && v.archetype !== 'garbage_truck' && v.archetype !== 'police' && v.ownerId === LOCAL_AGENT_ID && v.isPersonalOwned;
  }

  public readonly paintShop = new PaintShop();

  /** Pays for the paint being tried on and keeps it */
  public buyPaint(): void {
    const car = this.vehicles.find((v) => v.id === this.paintShop.view()?.carId), price = this.paintShop.view()?.price;
    if (!car || !price) return;
    const key = [...this.savedFleet].find(([, v]) => v === car)?.[0];
    const cost = this.paintShop.buy((c) => Boolean(payClean(this.career, c)));
    if (cost === null) return this.sandbox.pushEvent(`Need $${price.toLocaleString()} Clean Cash for this paint.`, 'info');
    this.syncVehicleCondition();
    const { color, accentColor, finish = 0 } = car;
    if (key) this.career.vehicleCondition[key].paint = { color, accentColor, finish };
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`${car.label} resprayed for $${cost.toLocaleString()}.`, 'gold');
  }

  /** Hides something in the open trunk, or takes it back out (#954) */
  public tuckTrunkItem(vehicleId: string, itemId: string): boolean {
    const car = this.nearTrunkVehicle(this.getLocalAgent(), vehicleId), item = this.items.find((i) => i.id === itemId && !i.consumed);
    return Boolean(car && item && toggleTuck(car, item));
  }

  /** The scanner you can hear: of the car you drive, or the one a friend drives you in (#954) */
  public get scannerOn(): boolean {
    const car = this.getLocalVehicle(), ride = this.rideAlong.ride;
    return car ? Boolean(car.scanner && !car.disabled) : Boolean(ride && this.roomSync.peers.get(ride.driverId)?.car?.scanner);
  }

  /** The police it picks up, for the corner map */
  public get scannedPatrols(): Patrol[] {
    return this.scannerOn ? patrolsNear((this.getLocalVehicle() ?? this.getLocalAgent()).pos, this.vehicles, this.friendCruisers.cars, this.agents) : [];
  }

  private stepScanner(dt: number): void {
    const car = this.getLocalVehicle(), ride = this.rideAlong.ride, raid = this.career.activeRaid;
    this.scanner.step({
      car, heat: this.career.heat, zones: this.perception.zones, bridgesShut: this.career.blockedBridgeIds.length, helicopterUp: this.helicopter.active,
      raidAt: raid?.active ? raid : null, me: (car ?? this.getLocalAgent()).pos, patrols: car ? this.scannedPatrols : [],
    }, dt);
    const theirs = !car && ride ? this.roomSync.peers.get(ride.driverId)?.car?.scanner : undefined;
    if (theirs) this.scanner.hear(ride!.driverId, theirs);
    else this.scanner.hush();
  }

  /** Dice for Hideout Raid tip-offs (#45); scenarios swap in a fixed roll */
  public hideoutRaidRoll: () => number;

  /**
   * Hideout Raid (#45): police search your hideout. They take illicit goods lying there or in your cars parked
   * there, and all cash in the stash. Hidden Storage, and anything on you, is untouched.
   */
  private runHideoutRaid(): void {
    this.career.hideoutRaidAtSec = null;
    const home = resolveCityPlacementVec3(this.city, 'hideout');
    const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const bays = this.city.garageBays;
    const homeBay = bays.reduce<(typeof bays)[number] | undefined>(
      (closest, bay) => !closest || distance(home, bay) < distance(home, closest) ? bay : closest,
      undefined,
    );
    const building = this.city.buildings.find(b => b.id === this.career.activeHideoutId);
    const room = building && hiddenRoom(building);
    const locker = this.career.placedHideoutItems.find(p => p.hideoutId === building?.id && p.kind === 'tool_locker');
    const lockerProtected = locker ? room?.contains(locker) : packedForMove(this.career, (kind) => kind === 'tool_locker');
    const inRaidArea = (pos: { x: number; z: number }) => {
      if (room?.contains(pos) || distance(pos, home) > HIDEOUT_RAID_RADIUS) return false;
      if (!homeBay) return true;
      // The radius can overlap the next bay. Leave shared boundaries out of the raid.
      const distanceToHomeBay = distance(pos, homeBay);
      return !bays.some((bay) => bay !== homeBay && distance(pos, bay) <= distanceToHomeBay);
    };
    const local = this.getLocalAgent();
    const took: ItemKind[] = [];
    const lostTools: string[] = [];
    let parcelTaken = false;
    const seize = (item: ItemEntity | undefined) => {
      if (!item || item.consumed || !isIllicit(item.kind)) return false;
      item.consumed = true;
      item.holderId = null;
      item.inVehicleTrunkId = null;
      if (item.placedHideoutItemId) {
        this.career.placedHideoutItems = this.career.placedHideoutItems.filter((p) => p.id !== item.placedHideoutItemId);
      }
      if (isParcel(item)) {
        parcelTaken = true;
        lostTools.push(item.label);
      } else took.push(item.kind);
      return true;
    };
    for (const item of this.items) if (!item.holderId && !item.inVehicleTrunkId && inRaidArea(item.pos)) seize(item);
    for (const v of this.vehicles) {
      if (v.ownerId !== local.id || v.driverId || !inRaidArea(v.pos)) continue;
      v.trunkSlots = v.trunkSlots.filter((id) => !seize(this.items.find((i) => i.id === id)));
    }
    // stowed printers are only boxed up, not hidden (#287)
    this.career.placeableInventory = this.career.placeableInventory.filter((x) => {
      if (!isIllicit(x.kind)) return true;
      took.push(x.kind);
      return false;
    });
    if (parcelTaken) this.storeParcel.clear();
    this.career.storedGear = this.career.storedGear.filter(g => {
      if (lockerProtected || g.hidden) return true;
      if ('tool' in g) {
        if (g.tool === 'lockpick' || g.tool === 'cutters') return true;
        lostTools.push(UTILITY_TOOL_SHOP[g.tool].label);
        this.loseFitted(g.tool);
      } else took.push(g.gun.kind);
      return false;
    });
    const cash = stashInTheOpen(this.career, this.city);
    this.career.hideoutDirtyCash -= cash;
    this.career.exposure = Math.max(0, this.career.exposure - RAID_EXPOSURE_RELIEF);
    saveCareerToStorage(this.career);

    const names = [...new Set(took)].map((k) => {
      const n = took.filter((x) => x === k).length;
      return `${n > 1 ? `${n}× ` : ''}${ITEM_TEMPLATES[k]?.shortLabel ?? ITEM_TEMPLATES[k]?.label ?? k}`;
    });
    const lost = [...lostTools, ...names, ...(cash > 0 ? [`$${cash.toLocaleString()} dirty from the stash`] : [])];
    const kept = hiddenCount(this.career) > 0 || this.career.safeDirtyCash > 0 ? ' · Hidden storage untouched' : '';
    const onYou = this.career.dirtyCash > 0 ? ' · The cash on you is safe' : '';
    this.sandbox.pushEvent(`HIDEOUT RAIDED · ${lost.length > 0 ? `Seized: ${lost.join(', ')}` : 'They found nothing'}${kept}${onYou}`, 'alert');
  }

  public setPinnedWaypoint(wp: { label: string; x: number; z: number } | null): void {
    this.career.pinnedWaypoint = wp;
    if (wp) this.sandbox.pushEvent(`MAP PINNED: ${wp.label}`, 'info');
  }

  /** The pin you put on the map yourself. Friends see it until you clear it or a job moves your waypoint. */
  private crewPin: { label: string; x: number; z: number } | null = null;

  public pinOnMap(wp: { label: string; x: number; z: number } | null): void {
    this.setPinnedWaypoint(wp);
    this.crewPin = wp;
  }

  private spawnAiFleetVan(contract: FleetContract): void {
    const slot = contract.slot ??= freeSlot(this.career.fleetContracts);
    // by hire slot: the number of cars in town goes down again, and two vans must never share an id
    const id = `fleet_van_${slot}`;
    const spec = VEHICLE_ARCHETYPES.van;
    const car: VehicleState = {
      id,
      archetype: 'van',
      label: `Bayline AI Fleet Van #${slot}`,
      ownerId: LOCAL_AGENT_ID,
      isPersonalOwned: true,
      isStolen: false,
      hasRamBumper: false,
      locked: true,
      trunkOpen: false,
      trunkSlots: [],
      color: 0xe2e8f0,
      accentColor: 0x22c55e,
      pos: resolveCityPlacementVec3(this.city, fleetBay(slot)),
      vel: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      pitchVel: 0,
      rollVel: 0,
      yawVel: 0,
      wheelTravel: [0, 0, 0, 0],
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: `${id}_drv`,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: resolveCityPlacementVec3(this.city, fleetBay(slot)),
      lastSafeYaw: Math.PI,
      impactFlash: 0,
    };
    // Runtime IDs depend on other spawns. Hire order survives reloads.
    this.trackVehicle(car, 'hire_' + slot);
    this.vehicles.push(car);
    const driver: AgentState = {
      id: `${id}_drv`,
      name: `AI Freight Driver #${slot}`,
      isLocal: false,
      isBot: true,
      isPolice: false,
      isFleetDriver: true,
      gang: null,
      suitColor: fleetDriver(slot).suit,
      tieColor: fleetDriver(slot).tie,
      pos: { ...car.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: car.yaw,
      pitch: 0,
      vehicleId: car.id,
      slots: [null, null, null],
      activeSlot: 0,
      utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
      masked: false,
      insideBuildingId: null,
      health: 100,
      alive: true,
      shootCooldown: 0,
      botState: 'freight_route',
      walkPhase: 0,
    };
    this.agents.push(driver);
    this.fleetRuns.push(new FleetRun(slot, car, driver, contract, this.city));
  }

  private spawnVehicle(sp: CityConfig['spawns'][number]) {
    const spec = VEHICLE_ARCHETYPES[sp.archetype];
    const gang = sp.gang ? GANGS[sp.gang] : null;
    const carColor = sp.color ?? (
      sp.archetype === 'police'
        ? 0xf8fafc
        : sp.archetype === 'van'
          ? 0xd6d3cd
          : sp.archetype === 'truck'
            ? 0xcbd5e1
            : sp.kind === 'street_car'
              ? 0x8d95a0
              : sp.kind === 'vehicle'
                ? 0xc8c2b4
                : sp.gang === 'pier_rats'
                  ? 0xa4383d
                  : sp.gang === 'scrapyard_kings'
                    ? 0x3b7d8e
                    : 0x5c6b7c);

    const isPlayerFleet = sp.id.startsWith('spawn_player_') || sp.id === 'spawn_freight_truck';
    this.vehicles.push({
      id: sp.id,
      archetype: sp.archetype,
      label: sp.label,
      ownerId: isPlayerFleet ? LOCAL_AGENT_ID : null,
      isPersonalOwned: isPlayerFleet,
      isStolen: sp.id.startsWith('spawn_burner_'),
      hasRamBumper: sp.archetype === 'police',
      locked: sp.id.startsWith('parked_') || sp.id.startsWith('alder_'),
      alarmSec: 0,
      trunkOpen: false,
      trunkSlots: [],
      color: carColor,
      accentColor: sp.accentColor ?? (sp.archetype === 'police' ? 0x1d4ed8 : (gang?.primary ?? PLAYER_CREW_COLORS.primary)),
      pos: { x: sp.x, y: sp.baseY, z: sp.z },
      vel: { x: 0, y: 0, z: 0 },
      yaw: sp.yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      pitchVel: 0,
      rollVel: 0,
      yawVel: 0,
      wheelTravel: [0, 0, 0, 0],
      drifting: false,
      grounded: true,
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: null,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: { x: sp.x, y: sp.baseY, z: sp.z },
      lastSafeYaw: sp.yaw,
      impactFlash: 0,
    });
    if (isPlayerFleet) this.trackVehicle(this.vehicles[this.vehicles.length - 1], sp.id);
  }

  private spawnDriver(bd: { spawnId: string; id: string; name: string; gang: GangId | null; police?: boolean }) {
    const car = this.vehicles.find((v) => v.id === bd.spawnId);
    if (!car) return;
    const look = bd.gang ? GANGS[bd.gang] : PLAYER_CREW_COLORS;
    const bot: AgentState = {
      id: bd.id,
      name: bd.name,
      isLocal: false,
      isBot: true,
      isPolice: Boolean(bd.police),
      isFleetDriver: false,
      gang: bd.gang,
      suitColor: bd.police ? 0x1e3a8a : look.suit,
      tieColor: bd.police ? 0x93c5fd : look.tie,
      pos: { ...car.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: car.yaw,
      pitch: 0,
      vehicleId: car.id,
      slots: [null, null, null],
      activeSlot: 0,
      utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
      masked: false,
      insideBuildingId: null,
      health: 100,
      alive: true,
      shootCooldown: 0,
      botState: 'patrol',
      botHostileToLocal: false,
      walkPhase: 0,
    };
    car.driverId = bot.id;
    car.ownerId = bot.id;
    this.agents.push(bot);
    if (bot.isPolice) this.policeFleet.assign(bot.id, car.id);
  }

  private nextShiftCheck = 0;

  /**
   * The render camera's pose, set by the game (#435): the free-look chase camera can look where the player's car
   * doesn't point. Headless runs leave it null and judge from the player's eyes.
   */
  public viewProbe: (() => ViewPose | null) | null = null;

  /** True when a car at the point would be on screen (#435), so spawning or retiring it there would pop. */
  public inPlayerView(local: AgentState, point: Vec3): boolean {
    const world: RayWorld = {
      colliders: [...this.shotColliders, ...this.doorColliders],
      ramps: this.city.ramps, tunnels: this.city.tunnels, vehicles: [], agents: [], ignoreAgentId: null,
    };
    return spotInView(world, this.viewProbe?.() ?? eyeView(local), point);
  }

  private policeWorld(local: AgentState): PoliceWorld {
    return {
      city: this.city, local, agents: this.agents, vehicles: this.vehicles, zones: this.perception.zones,
      inView: (p) => this.inPlayerView(local, p),
      spawnCruiser: (spawnId, id) => {
        this.spawnVehicle({ ...this.city.spawns.find((s) => s.id === spawnId)!, id });
        return this.vehicles[this.vehicles.length - 1];
      },
      removeCruiser: (car) => this.removeCruiser(car),
    };
  }

  /** What the Front Raid team (#517) needs from the world */
  private raidWorld(local: AgentState, colliders: SolidBox[]): RaidWorld {
    return {
      city: this.city, career: this.career, local, agents: this.agents, vehicles: this.vehicles, colliders, doors: this.doors,
      inView: (p) => this.inPlayerView(local, p),
      friendSees: this.friendSees(),
      tellFriends: (text) => { if (this.roomSync.peers.size) this.roomSync.sendNews(text); },
      spawnCruiser: (id, at) => {
        const sp = this.city.spawns.find((s) => s.archetype === 'police')!;
        this.spawnVehicle({ ...sp, id, label: 'Raid Cruiser', x: at.x, baseY: at.y, z: at.z, yaw: at.yaw });
        return this.vehicles[this.vehicles.length - 1];
      },
      removeVehicle: (v) => this.removeCruiser(v),
      addAgent: (a) => void this.agents.push(a),
      removeAgent: (a) => { this.agents = this.agents.filter((x) => x !== a); },
      push: (text, tone) => this.sandbox.pushEvent(text, tone),
      addHeat: (amount, reason) => this.addHeat(amount, reason),
    };
  }

  private removeCruiser(car: VehicleState): void {
    (this.traffic ?? this.patrolFleet)?.releasePatrol(car);
    this.vehicles = this.vehicles.filter((v) => v !== car);
  }

  /** Reuse the two police dispatch points. Never replace a car in view or end an active pursuit. */
  private updateCurfewPatrols(local: AgentState) {
    if (this.elapsedSec < this.nextShiftCheck) return;
    this.nextShiftCheck = this.elapsedSec + 1;
    // only the host has a night shift: for who becomes a guest it is over
    const night = this.roomSync.isHost && inCurfew(townHours(this.townClock));
    for (const sp of this.city.spawns) {
      if (sp.kind !== 'police_cruiser') continue;
      const spawnId = `curfew_${sp.id}`;
      const id = `driver_${spawnId}`;
      const car = this.vehicles.find(v => v.id === spawnId);
      const cop = this.agents.find(a => a.id === id);
      if (night && !car && !cop) {
        const point = { x: sp.x, y: sp.baseY, z: sp.z };
        if (distXZ(local.pos, point) < 85 || this.inPlayerView(local, point) ||
            this.vehicles.some(v => distXZ(v.pos, point) < 10) ||
            this.traffic?.cars.some(v => distXZ(v.pos, point) < 10) ||
            this.population?.people.some(p => distXZ(p.pos, point) < 5) ||
            this.agents.some(a => distXZ(a.pos, point) < 5)) continue;
        const name = `Night Watch · ${sp.label}`;
        this.spawnVehicle({ ...sp, id: spawnId, label: name });
        this.spawnDriver({ spawnId, id, name, gang: null, police: true });
      } else if (!night && (cop || car) && !this.career.heat && !this.policeStop && !this.perception.zones.length) {
        // The shift is over for the officer and the cruiser, also when they got separated (#485)
        const gone = (p: Vec3) => distXZ(local.pos, p) > 100 && !this.inPlayerView(local, p);
        for (const ride of this.vehicles.filter(v => v === car || (cop && v.id === cop.vehicleId))) {
          if ((!ride.driverId || ride.driverId === id) && !ride.trunkSlots.length && !ride.impounded && gone(ride.pos)) this.removeCruiser(ride);
        }
        if (cop && gone(cop.pos) && !this.vehicles.some(v => v.driverId === id)) {
          this.agents = this.agents.filter(a => a !== cop);
          this.policeRespawnTimers.delete(id);
          this.policeFleet.forget(id);
        }
      }
    }
  }

  private spawnWorldEntities(): void {
    this.nextShiftCheck = 0;
    this.frontRaid.clear();
    this.crewOnFoot.clear();
    this.policeResponse.reset();
    this.helicopter.reset();
    this.bleedOut.clear();
    this.botBodies.clear();
    this.knockdown.clear();
    this.friendCarHits.clear();
    this.helpUp.clear();
    this.policeFleet.clear();
    this.policeRespawnTimers.clear();
    this.vehicles = [];
    this.savedFleet.clear();
    this.fleetRuns.length = 0;
    this.agents = [];
    this.items = [];

    for (const sp of this.city.spawns) this.spawnVehicle(sp);
    parkOwnTowTruck(this);

    // Local player spawned inside their sedan at assigned Outskirts Garage Bay
    const playerCar = this.vehicles[0];
    const bay = this.city.garageBays[(this.career.bayIndex - 1) % this.city.garageBays.length];
    const startId = this.city.initialDrivePlacementId;
    const placement = startId && this.city.placements[startId];
    const startingNode = placement ? findPlacement(this.city.sites, placement)?.node : undefined;
    if (startingNode) {
      playerCar.pos = { x: startingNode.x, y: startingNode.baseY, z: startingNode.z };
      playerCar.yaw = startingNode.yaw;
      playerCar.lastSafePos = { ...playerCar.pos };
      playerCar.lastSafeYaw = playerCar.yaw;
    } else if (bay) {
      playerCar.pos = { x: bay.x, y: bay.baseY ?? 0, z: bay.z };
      playerCar.yaw = bay.yaw;
      playerCar.lastSafePos = { ...playerCar.pos };
      playerCar.lastSafeYaw = playerCar.yaw;
    }

    const localAgent: AgentState = {
      id: LOCAL_AGENT_ID,
      name: this.playerName || `Runner-01 (Bay ${this.career.bayIndex})`,
      isLocal: true,
      isBot: false,
      isPolice: false,
      isFleetDriver: false,
      gang: null,
      suitColor: PLAYER_CREW_COLORS.suit,
      tieColor: PLAYER_CREW_COLORS.tie,
      pos: { ...playerCar.pos },
      vel: { x: 0, y: 0, z: 0 },
      yaw: playerCar.yaw,
      pitch: 0,
      vehicleId: playerCar.id,
      slots: [null, null, null],
      activeSlot: 0,
      utilityBelt: this.career.utilityBelt,
      masked: this.career.maskOn === true,
      insideBuildingId: null,
      health: 100,
      alive: true,
      shootCooldown: 0,
      walkPhase: 0,
    };
    playerCar.driverId = localAgent.id;
    this.agents.push(localAgent);

    for (const id of Object.keys(this.career.storedRoadCars)) {
      if (!RACK_CARS.includes(id)) continue;
      const stored = this.savedFleet.get(id);
      if (!stored || this.career.impoundedVehicleIds.includes(id)) continue;
      if (localAgent.vehicleId === id) {
        localAgent.vehicleId = null;
        stored.driverId = null;
        localAgent.pos = resolveCityPlacementVec3(this.city, 'hideout_agent_return');
      }
      this.vehicles = this.vehicles.filter(v => v !== stored);
    }

    // Spawn Cyber-Precinct Police & Rival Gang Traffic Bots
    const botDefs: { spawnId: string; id: string; name: string; gang: GangId | null; police?: boolean }[] = [
      { spawnId: 'spawn_bot_pier_rats', id: 'bot_pier_rats', name: 'Pier Rats Driver', gang: 'pier_rats' },
      { spawnId: 'spawn_bot_scrapyard_kings', id: 'bot_scrapyard_kings', name: 'Scrapyard Kings Driver', gang: 'scrapyard_kings' },
      { spawnId: 'spawn_bot_chrome_alley', id: 'bot_chrome_alley', name: 'Chrome Alley Crew Driver', gang: 'chrome_alley_crew' },
      { spawnId: 'spawn_police_1', id: 'bot_police_1', name: 'Metro Police Unit 01', gang: null, police: true },
      { spawnId: 'spawn_police_2', id: 'bot_police_2', name: 'Metro Police Unit 02', gang: null, police: true },
    ];

    for (const bd of botDefs) this.spawnDriver(bd);

    this.spawnContractCargo();
    // Spawn any previously hired AI Freight Fleet Vans
    for (const contract of this.career.fleetContracts) {
      this.spawnAiFleetVan(contract);
    }
    this.syncVehicleCondition();

    // Cars still in the impound lot when the game was saved wait there again (#82). Ids that no longer
    // spawn (e.g. a dev cheat car) are dropped, so the save never holds a car you can't get back.
    this.career.impoundedVehicleIds = this.career.impoundedVehicleIds.filter((id) => {
      const car = this.vehicles.find((v) => v.id === id && v.ownerId === LOCAL_AGENT_ID);
      if (!car || !this.city.placements.impound_lot) return false;
      if (localAgent.vehicleId === car.id) {
        // you start the session on foot at your bay instead of in a car that's still at the precinct
        localAgent.vehicleId = null;
        car.driverId = null;
      }
      this.parkInImpoundLot(car);
      return true;
    });

    // Ensure starter hideout is owned and restore any physically placed hideout items (#217)
    this.ensureStarterHideoutOwned();
    this.stageMovingCargo(localAgent);
    const home = this.city.buildings.find(b => b.id === this.career.activeHideoutId);
    if (home && !this.career.laptopGranted) {
      this.career.placedHideoutItems.push({ id: 'desk', hideoutId: home.id, kind: 'laptop', value: 0, ...laptopSlot(home) });
      this.career.laptopGranted = true;
    }
    // Moving cargo comes back from career.moving. Older saves also listed it here, which left empty boxes (#477).
    // The same goes for freight pallets: the depot puts a job's load out again.
    this.career.placedHideoutItems = this.career.placedHideoutItems.filter((p) => p.kind !== 'moving_box' && p.kind !== 'moving_crate' && p.kind !== 'freight_pallet');
    this.career.placeableInventory = this.career.placeableInventory.filter((p) => p.kind !== 'freight_pallet');
    for (const placed of this.career.placedHideoutItems) {
      if (home && placed.hideoutId !== home.id && isEssential(placed.kind)) this.relocateEssential(placed, home);
      if (isGun(placed.kind)) continue;
      if (placed.kind === 'laptop' && home && placed.hideoutId !== home.id) {
        Object.assign(placed, laptopSlot(home), { hideoutId: home.id });
      }
      if (!this.city.buildings.some((b) => b.id === placed.hideoutId)) continue;
      const item = createItem(placed.kind, { x: placed.x, y: placed.y, z: placed.z });
      item.value = placed.value;
      if (placed.kind === 'cash_dirty') item.label = `$${placed.value.toLocaleString()} Dirty Cash`;
      item.yaw = placed.yaw;
      item.placedHideoutItemId = placed.id;
      placed.printer = item.printer = placed.printer ?? item.printer;
      fillTrashBag(item, placed.trashCount);
      this.items.push(item);
    }

    // Printers and coolers you were carrying or had left lying around come back stowed; old racks are paid out (#287)
    for (const loose of this.career.loosePrinters) this.stowPrinter(loose);
    this.career.loosePrinters = [];
    const refund = refundLegacyRacks(this.career);
    saveCareerToStorage(this.career);

    // Your guns come back in your hands, any past three at your feet (#354). A new career starts with the 9mm
    // (starter $5k Dirty Cash lives in the wallet only — no duplicate cash item).
    for (const saved of this.career.guns ?? [{ kind: 'sidearm' as const }]) {
      const gun = Object.assign(createItem(saved.kind, localAgent.pos), saved);
      this.items.push(gun);
      giveItemToAgent(localAgent, gun);
    }
    this.storeParcel.recover(false);
    const scooped = this.career.scoopedLitter;
    const bins = this.career.emptiedBins;
    this.collectedBinIds = new Set(bins?.week === this.career.week && bins.day === this.career.day ? bins.ids : []);
    this.collectedLitterIds = new Set(scooped?.week === this.career.week && scooped.day === this.career.day ? scooped.ids : []);
    this.lastLitterResetDay = this.career.day;

    // Rooftop & Mezzanine Secret Stash Items
    restock(this.career, this.city, this.items);
    this.knownTips = stashTips(this.career, this.city).map((t) => t.id);
    for (const id of this.career.paidSecretIds ?? []) this.sandbox.stunts.discoveredSecrets.add(id);

    this.sandbox.pushEvent('Welcome to Harbor City, 1986. Check your phone [P] for work.', 'gold');
    if (refund > 0) this.sandbox.pushEvent(`Your old hideout racks were bought back: $${refund.toLocaleString()} Dirty Cash is in your stash. Buy money printers on your laptop.`, 'gold');
  }

  /** Writes the running game into its save (savedSession.ts); only the browser and its tests have one */
  public session?: SavedSession;

  /** Opt-in sub-phase CPU profiler for step() (null = zero overhead). */
  public stepProfile: Record<string, number> | null = null;
  public step(input: PlayerInput, dt: number): void {
    const _prof = this.stepProfile;
    let _t0 = _prof ? performance.now() : 0;
    const _mark = (key: string) => {
      if (!_prof) return;
      const now = performance.now();
      _prof[key] = (_prof[key] ?? 0) + (now - _t0);
      _t0 = now;
    };
    this.session?.beginStep();
    this.elapsedSec += dt;
    this.sandbox.tick(dt);

    const local = this.getLocalAgent();
    this.friendPoses.step(this.roomSync.peers, dt, this.city);
    if (local.vehicleId || this.rideAlong.ride) this.knockdown.stand(local); // put in a seat
    if (this.career.critical) {
      this.stepCritical(local, input.interact, dt);
      input = onTheGround(input); // also on the step it ends: that [E] is used up
    }
    if (this.knockdown.down) {
      this.wires.stop();
      this.benchHands.stop();
      input = onTheGround(input);
      this.tower.pose = null;
      this.locks.stop();
      this.canvases.stepAway();
      if (this.fishing.line) this.fishing.letGo(this.sandbox.pushEvent);
      if (this.policeStop) this.policeStop.pushed = true; // thrown out of a stop isn't running from it
    }
    // before anything below lists the cars: a Key Rack adds and removes them
    this.screens.step(local);
    input = this.custody.step(local, input, dt);
    this.noteCrimeCar();
    if (input.interact && this.screens.open) {
      this.screens.pressMain();
      input = { ...input, interact: false };
    }
    const inOutskirts = isInOutskirts(this.city, local.pos.z);

    this.updateCurfewPatrols(local);
    this.syncBridges();
    this.policeResponse.friends = friendRoadblocks(this.roomSync.peers.values());
    // Combine static colliders with dynamic Bridge Roadblock Barricades
    const barricadeColliders = [...buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds), ...this.policeResponse.colliders()];
    // Prop-library props: stand knocked ones back up, then knock over what fast vehicles are about to hit
    // In a room only the host stands knocked props back up, so they rise together for everyone (#141)
    this.roomSync.sendPropsUp(this.props.respawn(this.elapsedSec - (this.roomSync.isHost ? 0 : HOST_GRACE_SEC),
      [...this.vehicles, ...this.agents.filter((a) => !a.vehicleId), ...this.friendCruisers.cars,
        ...[...this.roomSync.peers.values()].flatMap((p) => (p.parked ? [p, p.parked] : [p]))]));
    // friends see the host's bots' hits and the cruisers after you (sharedPolice.ts); a guest's other bots are in no other game
    const unshared = new Set(this.roomSync.isHost ? [] : this.agents.filter((a) => a.isBot).map((a) => a.id));
    const carBody = (v: VehicleState) => {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      return { pos: v.pos, vel: v.vel, yaw: v.yaw, width: spec.width, length: spec.length, height: spec.height, mass: spec.mass * VEHICLE_KG,
        unshared: !!v.driverId && unshared.has(v.driverId) && !this.sharedPolice.chasing(v.id) };
    };
    const movingCars = this.vehicles.filter((v) => !v.impounded && isVehicleMoving(v));
    if (movingCars.length > 0) {
      this.props.knockByVehicles(movingCars.map(carBody), this.elapsedSec, dt);
    }
    // vehicles meet props through their footprint (blockVehicles below); people on foot hit every standing prop
    this.stepWorldDoors(local, dt);
    const activeColliders = barricadeColliders.length > 0 ? joinSolids(this.solidColliders, barricadeColliders) : this.solidColliders;
    this.stepRoomDoor(dt);
    const footColliders = joinSolids(activeColliders, this.props.solid(), this.beaconBoxes);
    const interior = this.currentHideoutBuilding(local);
    const room = interior && hiddenRoom(interior);
    if (interior) footColliders.push(...hideoutFixtures(interior));
    if (room) footColliders.push(...room.walls, room.panel(this.roomDoor.home === interior.id ? this.roomDoor.open : 0));

    // 1. Discrete local player actions
    if (input.selectSlot !== null && input.selectSlot >= 0 && input.selectSlot <= 2) {
      if (input.selectSlot !== local.activeSlot) {
        const current = getActiveItem(local, this.items);
        if (current && current.category === 'bulk') this.setDownHeld(local, 'Set down', 1.5);
      }
      local.activeSlot = input.selectSlot;
    }

    if (input.tuneRadio) this.carRadio.tune(input.tuneRadio);
    if (input.toggleMask && local.utilityBelt.mask) {
      if (local.masked && (local.vehicleId || !this.isOwnedHideout(local.insideBuildingId))) {
        this.sandbox.pushEvent('Remove your mask inside your own hideout.', 'info');
      } else {
        startMaskUp(local);
      }
    }
    const mayMask = local.utilityBelt.mask && (!local.masked || (!local.vehicleId && this.isOwnedHideout(local.insideBuildingId)));
    if (stepMaskUp(local, input.maskHeld, mayMask, dt)) {
      local.masked = !local.masked;
      this.career.maskOn = local.masked;
      saveCareerToStorage(this.career);
      this.sandbox.pushEvent(
        local.masked ? 'MASK ON · Weapons unlocked · Remove at your hideout' : 'MASK OFF · Weapons concealed',
        local.masked ? 'gold' : 'info'
      );
    }
    if (handsBusy(local)) local.reload = undefined;
    if (!local.masked && !local.maskUp && !this.roulette.seat && !local.atWires && (input.aim || input.fireSidearm) && this.armedOnFoot(local)
        && !this.placementPreview?.active && !this.locks.active && this.elapsedSec - this.maskHintSec > 6) {
      this.maskHintSec = this.elapsedSec;
      this.sandbox.pushEvent('Hold [X] to put on your mask and draw a weapon.', 'info');
    }

    if (this.career.day !== this.lastLitterResetDay) {
      this.collectedLitterIds.clear();
      this.collectedBinIds.clear();
      this.lastLitterResetDay = this.career.day;
      this.textStashTips();
    }
    stepGarbageTrucks(this.vehicles, dt);

    if (input.enterExitVehicle) {
      this.toggleLocalEnterExit(local);
    }

    if (input.lockCar) {
      const v = this.getLocalVehicle();
      if (v) {
        if (v.isPersonalOwned && v.ownerId === local.id) {
          v.locked = !v.locked;
          this.sandbox.pushEvent(`${v.label} ${v.locked ? 'LOCKED' : 'UNLOCKED'}`, 'info');
        } else if (v.locked) {
          v.locked = false;
          this.sandbox.pushEvent(`${v.label} UNLOCKED`, 'info');
        } else {
          this.sandbox.pushEvent(`Cannot lock ${v.label} — you do not hold the key`, 'info');
        }
      }
    }

    if (this.placementPreview?.active) {
      if (input.recover) this.hideoutRotatePlacement();
      if (input.drop) this.hideoutTogglePlacementSnap();
      if (input.interact || input.fireSidearm) this.hideoutConfirmPlacement();
    } else {
      if (input.recover && local.masked && !local.vehicleId && !handsBusy(local)) this.startReload(local);
      if (input.recover && this.wreckedBoat()) this.liftFromWreck(local);
      if (input.recover) this.towWreckedPlane();
      const flying = local.vehicleId ? this.vehicles.find((v) => v.id === local.vehicleId && VEHICLE_ARCHETYPES[v.archetype].air) : undefined;
      const onScreen = this.screens.open !== null;
      const friendFirst = !this.roulette.seat && !this.canvases.active && this.downedFriend(local) !== null;
      const down = this.knockdown.down || Boolean(this.career.critical); // off the stool, as if you had walked away
      const atRoulette = this.roulette.step(local, this.roomSync.peerId, this.career, down ? { ...input, throttle: 1 } : onScreen || friendFirst ? this.roulette.steer(input) : input, dt, this.sandbox.pushEvent, this.roomSync.peers.values());
      if (atRoulette) input = this.roulette.steer(input);
      const cutting = this.canvases.step(local, onScreen || friendFirst ? this.canvases.steer(input) : input, dt, this.sandbox.pushEvent, this.roomSync.peers.values());
      if (cutting) input = this.canvases.steer(input);
      if (this.locks.active) {
        const seen = input;
        input = this.locks.steer(input);
        this.stepLock(local, onScreen || friendFirst ? input : seen, dt);
      }
      if (this.wires.box) {
        const seen = input;
        input = this.wires.steer(input);
        this.wires.step(local, onScreen ? input : seen, dt);
      }
      if (this.benchHands.bench) {
        const seen = input;
        input = this.benchHands.steer(input);
        this.benchHands.step(local, onScreen ? input : seen, dt);
      }
      const fishing = this.fishing.step(local, this.career, townHours(this.townClock), dt, onScreen ? { ...input, interact: false } : input, this.sandbox.pushEvent, nearbyFishingBuddies(this.roomSync.peers, local.pos));
      if (fishing) input = this.fishing.steer(local, input);
      const letGo = input.drop && !fishing ? this.towing.drop(local, this.vehicles) : null;
      if (letGo) this.sandbox.pushEvent(letGo.text, letGo.tone);
      else if (input.drop && flying) {
        // in a plane, [G] kicks a smuggling crate out of the hold (#257)
        this.tryKickOutCrate(local, flying);
      } else if (input.drop && this.rideAlong.ride && this.rideAlong.car && VEHICLE_ARCHETYPES[this.rideAlong.car.archetype].air && !this.rideAlong.car.grounded) {
        if (this.roomSync.peers.get(this.rideAlong.ride.driverId)?.car?.hasCrate) {
          this.roomSync.sendCoopDrop(this.rideAlong.ride.driverId);
          this.sandbox.pushEvent('DROPPING CRATE! Signalled the pilot to release cargo.', 'gold');
        } else {
          this.sandbox.pushEvent('The hold is empty: no crates left to drop.', 'info');
        }
      } else if (input.drop && !fishing) {
        this.setDownHeld(local, 'Dropped');
      }

      if (input.interact && !onScreen && !fishing && this.towing.carrying(local, this.vehicles)) this.workWinch(local);
      else if (input.interact && !onScreen && !fishing && !this.streetOrders.interact(local) && !this.interactOrder()) {
        const victim = this.victimInReach(local);
        if (this.helpUp.press(this.downedFriend(local))) { /* helping a friend up */ }
        else if (this.robbery.press(local) || this.vaults.press(local) || this.cameras.press(local)) { /* a store, camera or vault took it */ }
        else {
          const lockedTill = local.utilityBelt.lockpick ? this.stickUps.lockedTill(this.gunmen(local), this.tills) : null;
          if (lockedTill) this.locks.start(lockedTill, 'till', 'Register', TILL_LOCK, local.pos, this.stickUps.tillAt(lockedTill)!, this.stickUps.tillLock(lockedTill)!);
          const atTill = lockedTill !== null || this.stickUps.press(this.gunmen(local), this.tills, { hasLockpick: local.utilityBelt.lockpick, hasCrowbar: local.utilityBelt.crowbar });
          if (victim && !atTill) this.robHold = { id: victim.id, sec: 0 };
          else if (atTill) this.robHold = null;
          else if (this.atRoomPanel(local)) this.roomDoor.until = this.elapsedSec + 10;
          else if (this.atDumpster(local) && this.dumpsters.press(local)) { /* hands in the trash */ }
          else this.handleLocalInteract(local);
        }
      }
      this.dumpsters.step(local, input.interactHeld && !onScreen, dt);
      this.jammerHand.step(local, Boolean(input.jam) && !onScreen, dt, [this.robbery, ...this.vaults.all]);
      this.stepHoldUp(local, input.interactHeld, dt);
      const helped = this.helpUp.step(this.downedFriend(local), input.interactHeld, dt);
      if (helped) {
        this.roomSync.sendHelpUp(helped.peerId);
        this.sandbox.pushEvent(`You helped ${helped.name} up.`, 'success');
      }
      this.stepAutoOpenTrunk(local);
      this.stickUps.step(dt, { pos: local.pos, gunmen: this.gunmen(local), interactHeld: input.interactHeld, walls: this.staticColliders, tills: this.tills, tools: { hasLockpick: local.utilityBelt.lockpick, hasCrowbar: local.utilityBelt.crowbar } });
    }

    local.pickingLock = this.locks.active !== null || undefined;
    local.atWires = this.wires.box !== null || this.benchHands.bench !== null || undefined;
    local.holdingUse = this.holdView() !== null || this.robbery.pushing || this.vaults.pushing || local.pickingLock || local.atWires || this.towing.carrying(local, this.vehicles) !== null || undefined;

    if (input.give && !this.towing.prompt(local, this.vehicles, false)) this.handleGive(local);

    // Step car alarm countdowns (#723)
    for (const v of this.vehicles) {
      if (v.alarmSec && v.alarmSec > 0) v.alarmSec = Math.max(0, v.alarmSec - dt);
    }
    if (input.toggleSuppressor && local.masked && !local.vehicleId && !handsBusy(local)) this.toggleSuppressor(local);
    this.stepReload(local, dt);
    const inHand = getActiveItem(local, this.items);
    if (input.fireSidearm && inHand && isBat(inHand.kind) && !local.vehicleId && !this.placementPreview?.active && local.shootCooldown <= 0) {
      this.handleSwingBat(local);
    }
    if (input.fireSidearm && inHand?.kind === 'security_manual' && !local.vehicleId && !this.placementPreview?.active && !handsBusy(local) && !this.screens.open) this.screens.openBook(local);
    const holdingFire = Boolean(input.fireHeld && inHand?.ammo && isGun(inHand.kind) && GUNS[inHand.kind].fire === 'auto');
    if (!local.masked || handsBusy(local) || local.vehicleId || this.placementPreview?.active || local.reload) {
      this.fireBufferSec = 0;
    } else if (input.fireSidearm || holdingFire) {
      // a click is remembered for a moment; a held trigger stops with the button
      this.fireBufferSec = input.fireSidearm ? 0.18 : dt;
      this.fireBufferInput = { origin: input.aimOrigin, dir: input.aimDir };
    }
    if (this.fireBufferSec > 0 && local.shootCooldown <= 0 && this.fireBufferInput) {
      this.fireBufferSec = 0;
      this.handleFireGun(local, this.fireBufferInput.origin, this.fireBufferInput.dir);
    }
    this.fireBufferSec = Math.max(0, this.fireBufferSec - dt);
    if (local.shootCooldown > 0) local.shootCooldown = Math.max(0, local.shootCooldown - dt);

    // 1b. Police and gang drivers step out of their cars when you're close, and back in when you're gone (#461)
    // Everyone's own police go after them on foot (#47), but only the host's gangs do; one who is out must get back in
    {
      const crews = this.roomSync.isHost ? this.agents : this.agents.filter((a) => a.isPolice || this.crewOnFoot.isOut(a.id));
      for (const ev of this.crewOnFoot.updateSeats(crews, this.vehicles, this.crewContext(local), dt)) {
        this.armCrew(ev.agentId);
        this.sandbox.pushEvent(ev.text, 'alert');
      }
    }
    this.stepHeatLadder(local, dt);

    // 2. Step all vehicles
    _mark('prepAndInput');
    const canFreeRecover = this.career.heat === 0;
    // Economy ticks later in the frame. Use the same zone snapshot for dispatch.
    this.career.clockPausedInOutskirts = inOutskirts;
    for (const run of this.fleetRuns) {
      run.driver.freightGoal = run.step(this.career, dt, this.fleetRoll, this.sandbox.pushEvent);
    }
    const fleet = this.traffic ?? this.patrolFleet;
    // Bots steer round each other's cars as well as the traffic, or two that meet nose to nose push for ever
    const bots = this.vehicles.filter((v) => v.driverId && v.driverId !== local.id && this.agents.some((a) => a.id === v.driverId && a.isBot))
      .map((v) => ({ id: v.id, pos: v.pos, vel: v.vel, radius: VEHICLE_ARCHETYPES[v.archetype].length / 2 }));
    const solo = this.population && this.roomSync.isHost && !this.roomSync.peers.size;
    const walkers = fleet && this.population ? this.population.people.map(p => p.pos) : [];
    this.friendTows.step(this.roomSync.peers.values(), { id: this.roomSync.peerId, agent: local }, this.vehicles, this.props, this.elapsedSec, dt);
    this.towing.before(this.vehicles);
    for (const v of this.vehicles) {
      if (this.friendTows.holds(v)) continue; // on a friend's hook
      const callbacks = {
        onStuntLanding: (ev: { vehicleId: string; distanceMeters: number; airTime: number; surfaceId: string; clearedCanal: boolean }) => {
          if (ev.vehicleId === local.vehicleId) {
            recordStuntJump(this.sandbox.stunts, ev.distanceMeters, ev.surfaceId, this.sandbox.pushEvent);
            const mem = recordStuntMemory(this.career.notoriety, ev.distanceMeters, ev.clearedCanal, this.career.day);
            this.career.notoriety = mem.next;
            if (mem.dispatch) this.carRadio.queueSting(mem.dispatch);
            if (ev.clearedCanal) {
              this.sandbox.pushEvent('SECRET CANAL STUNT CROSSING CLEARED! Escaped into Outskirts!', 'success');
            }
          }
        },
        onBarricadeSmash: (veh: VehicleState, bridgeId: string) => {
          this.bridgeLockdown.smash(this.career, bridgeId);
          this.roomSync.sendBridgeSmashed(bridgeId);
          const bridgeName = this.city.bridges.find((b) => b.id === bridgeId)?.name ?? 'BRIDGE';
          this.sandbox.pushEvent(`ARMORED RAM BUMPER SMASHED THE ${bridgeName.toUpperCase()} ROADBLOCK! (-42 Armor)`, 'gold');
          if (veh.health <= 15) this.sandbox.pushEvent(`${veh.label} armor critically damaged—repair it at Quick-Spray Auto Bay!`, 'alert');
        },
        onCanalSplash: (veh: VehicleState) => {
          if (veh.id === local.vehicleId) {
            this.sandbox.pushEvent(`SPLASH! The ${veh.label} is back on dry land.`, 'alert');
          }
        },
        onMapEdge: (veh: VehicleState) => {
          if (veh.id !== local.vehicleId || this.elapsedSec < this.mapEdgeQuietUntil) return;
          this.mapEdgeQuietUntil = this.elapsedSec + 10;
          this.sandbox.pushEvent('Edge of the map: nothing but open sea out there. Head back.', 'info');
        },
        onPlaneCrash: (veh: VehicleState, why: string) => {
          if (veh.id === local.vehicleId) {
            this.sandbox.pushEvent(`CRASHED: the ${veh.label} ${why}. Back at your last safe ground (-${Math.round((CRASH_DAMAGE / veh.maxHealth) * 100)}% armor).`, 'alert');
            if (veh.health <= 0) {
              this.sandbox.pushEvent(`${veh.label} is wrecked. Press [R] for a tow home.`, 'alert');
              const run = this.career.activeSmuggleRun;
              if (run) {
                const pen = applySmuggleCrashPenalty(run.hazards ?? createSmuggleHazardState(true));
                this.career.activeSmuggleRun = null;
                this.smuggleHotNotified = false;
                if (this.career.pinnedWaypoint?.label.startsWith('AIR DROP') || this.career.pinnedWaypoint?.label.startsWith('AIRSTRIP ESCROW')) {
                  this.career.pinnedWaypoint = freightPin(this.city, this.career);
                }
                this.sandbox.pushEvent(
                  `RECOVERY FINE: $${pen.finePaid.toLocaleString()} Clean damage deposit taken${pen.escrowForfeited > 0 ? ` and $${pen.escrowForfeited.toLocaleString()} Clean escrow forfeited` : ''}.`,
                  'alert'
                );
                saveCareerToStorage(this.career);
              }
            }
          }
        },
      };

      const driver = v.driverId && this.agents.find(a => a.id === v.driverId);
      const patrol = solo && driver && driver.alive && driver.isBot && !driver.isFleetDriver &&
        !v.disabled && !v.impounded ? fleet : undefined;
      if (!patrol) fleet?.releasePatrol(v);
      const tow = this.towing.role(v, this.vehicles);
      const sleeping = !tow && canVehicleSleep(v);
      // everyone's own cars break windows, but only the host's traffic does: friends can't see yours
      if (!sleeping && (this.roomSync.isHost || !(driver && driver.isBot)) && !v.impounded) this.glass.ram(v, dt);
      v.cargoMassKg = v.trunkSlots.length > 0 ? computeCargoMassKg(v, this.items) : 0;
      if (tow === 'lifted') {
        // it rides on the truck, which moves it below
      } else if (v.driverId === local.id) {
        stepVehiclePhysics(v, input, this.city, activeColliders, dt, canFreeRecover, callbacks);
      } else if (v.driverId) {
        const bot = driver;
        if (bot && bot.isBot) {
          this.noCarBoxes ??= closedToCars(this.city);
          const noCars = this.noCarBoxes;
          const country = { field: this.offRoad, back: this.wayBack, walls: () => [...this.besideRoad(), ...noCars], nowSec: this.elapsedSec };
          const hunt = this.tunnelHunt.goal(this.city, bot, this.agents, this.perception.tracked?.pos, this.elapsedSec);
          bot.lookout = !!hunt?.wait && distXZ(v.pos, hunt.pos) < 16;
          let cmd: ReturnType<typeof computeBotVehicleInput> | undefined = this.frontRaid.drive(this.city, v) ?? computeBotVehicleInput(
            bot,
            v,
            local,
            this.city,
            this.career.heat,
            this.career.blockedBridgeIds,
            this.elapsedSec,
            this.career.activeRaid,
            !!patrol,
            [...(fleet?.cars ?? []), ...bots.filter((b) => b.id !== v.id)],
            this.perception.zones,
            (hunt ? null : this.policeResponse.pursuitGoal(v, this.getLocalVehicle(), this.career.heat, this.elapsedSec)) ?? this.perception.tracked?.pos, // no PIT while they hunt you in the tunnels
            Math.abs(this.getLocalVehicle()?.speed ?? Math.hypot(local.vel.x, local.vel.z)),
            hunt,
            (way) => this.policeResponse.wayRound(v, way, () => this.besideRoad(), this.city.terrain),
            country
          );
          if (patrol && bot.botState === 'patrol') {
            const home = bot.gang ? this.city.spawns.find(s => s.id === v.id) : undefined;
            const target = patrol.patrol(v, home, local.pos, this.vehicles, walkers,
              !this.initializedPatrols.has(v));
            this.initializedPatrols.add(v);
            cmd = target && driveToLane(this.city, v, target, country);
          } else if (patrol) {
            this.initializedPatrols.add(v);
            patrol.releasePatrol(v);
          }
          // a cruiser boxing the player in keeps pushing; anywhere else a wedged bot backs out
          if (cmd && this.apart(v.pos, local.pos) > 10) cmd = unwedge(v, cmd, dt);
            const extraWalls = bot.isFleetDriver ? [] : closedTo(v, noCars);
            const walls = extraWalls.length > 0 ? joinSolids(activeColliders, extraWalls) : activeColliders;
            if (cmd) stepVehiclePhysics(v, bot.botState === 'police_pursuit' || (bot.isPolice && this.policeResponse.isPassing(v.id)) ? cmd : this.policeResponse.holdShort(v, cmd), this.city, walls, dt, false);
        }
      } else if (!sleeping) {
        stepVehiclePhysics(
          v,
          // an empty plane shuts its engine down: its power otherwise stays where the pilot left it
          { throttle: VEHICLE_ARCHETYPES[v.archetype].air ? -1 : 0, steer: 0, handbrake: tow !== 'hooked', towed: tow === 'hooked', shiftUp: false, shiftDown: false, recover: false },
          this.city,
          activeColliders,
          dt,
          false
        );
      }
      this.policeResponse.afterVehicleStep(v, dt);
      // Rear doors latch shut once a driven vehicle pulls away (nobody drives with the cargo doors swinging).
      if (v.trunkOpen && v.driverId && Math.abs(v.speed) > 2.5) v.trunkOpen = false;
    }

    const winch = this.towing.step(local, input, this.vehicles, this.city, activeColliders, dt,
      (car) => this.agents.some((a) => a.id === car.driverId && a.isBot && a.alive)); // they stand on the brakes
    if (winch) this.sandbox.pushEvent(winch.text, winch.tone);

    this.props.blockVehicles(this.vehicles.map(carBody));
    this.props.stepDebris(this.city, activeColliders, dt);
    this.roomSync.sendProps(this.props.takeOutgoing(this.elapsedSec));

    // 3. Vehicle-to-vehicle collisions (ram damage, item spill, freight integrity)
    _mark('vehicles');
    const carHits = resolveVehicleToVehicleCollisions(this.vehicles, this.towing.joined);
    for (const ram of this.friendCarHits.rams(this.getLocalVehicle(), this.friendCarTargets(), this.elapsedSec)) this.roomSync.sendCarRam(ram);
    this.friendCars.block(this.getLocalVehicle(), input.throttle, dt);
    for (const { hit, news } of this.friendCruisers.ram(this.getLocalVehicle())) {
      this.roomSync.sendCopHit(news);
      carHits.push(hit); // your freight, and a police stop you are pushed out of, count as in any crash
    }
    for (const hit of carHits) {
      const attackerCar = this.vehicles.find((v) => v.id === hit.attackerId);
      const victimCar = this.vehicles.find((v) => v.id === hit.victimId);
      const attacker = attackerCar?.driverId ? this.agents.find((a) => a.id === attackerCar.driverId) : null;
      const victim = victimCar?.driverId ? this.agents.find((a) => a.id === victimCar.driverId) : null;
      if (attackerCar && victimCar && this.policeResponse.onCarHit(attackerCar, victimCar, this.getLocalVehicle(), this.agents, this.career.heat, this.elapsedSec)) {
        this.sandbox.pushEvent('PIT MANOEUVRE! A cruiser spun you out.', 'alert');
      }

      // Damage Freight Pallets in trunk on hard crash!
      for (const car of [attackerCar, victimCar]) {
        if (!car || hit.impactSpeed < 8.5) continue;
        const rawDmg = Math.round(hit.impactSpeed * 1.4);
        const dmg = car.driverId === local.id ? stabilizePalletDamage(rawDmg, this.rideAlong.passengerCount()) : rawDmg;
        let damagedPallet = false;
        for (const tid of car.trunkSlots) {
          const it = this.items.find((i) => i.id === tid);
          if (it && it.kind === 'freight_pallet' && it.freightIntegrity !== undefined) {
            it.freightIntegrity = Math.max(25, it.freightIntegrity - dmg);
            damagedPallet = true;
          }
        }
        if (damagedPallet && car.driverId === local.id) this.pendingSfx.push('cargo_thud');
      }

      // Collision impulses can push a stopped driver. Use speed before the impulse for police attribution.
      if (victim?.isLocal && hit.impactSpeed > 4) this.shovedUntil = this.elapsedSec + 1;
      const ram = attacker?.isLocal && attackerCar && Math.abs(attackerCar.speed) > 4 && hit.impactSpeed > 7.5
        && this.elapsedSec >= this.shovedUntil;
      const stop = this.policeStop;
      if (stop?.anchor && stop.carId && (stop.carId === hit.attackerId || stop.carId === hit.victimId) && !ram) {
        stop.pushed = true;
      }
      if (ram) this.ramUntil = this.elapsedSec + 1;
      if (attacker && victim && hit.impactSpeed > 7.5) {
        if (attacker.isLocal && victim.isBot) {
          if (victim.isPolice) {
            if (ram) this.addCrimeHeat(1, 'You were seen ramming a police cruiser', 'witness');
          } else if (!victim.isFleetDriver) {
            victim.botHostileToLocal = true;
          }
        }
        // A hard ram shakes loot loose from bot drivers only; players never lose what's in their hands to a ram
        if (hit.impactSpeed > 10.0 && victim.isBot) {
          const spilled = spillOneItemOnImpact(victim, this.items, () => this.rng.next());
          if (spilled) this.sandbox.pushEvent(`RAM IMPACT! ${victim.name} dropped ${spilled.label}!`, 'gold');
        }
      }
    }

    this.strikeLocal(local, dt);

    // 4. Sync agent positions / step on-foot WASD + Mouse-Look (update insideBuildingId even when driving into Hideout Bay 1!)
    _mark('carCollisions');
    const holdingBulk = local.slots.some((sid) => sid && this.items.find((i) => i.id === sid)?.category === 'bulk');
    for (const a of this.agents) {
      if (a.vehicleId) {
        const v = this.vehicles.find((c) => c.id === a.vehicleId);
        if (v) {
          a.pos = { ...v.pos };
          a.vel = { ...v.vel };
          a.yaw = v.yaw;
          if (a.isLocal) {
            const inside = getContainingInteriorBuilding(this.city, a.pos);
            a.insideBuildingId = inside ? inside.id : null;
          }
        }
      } else if (this.crewOnFoot.isOut(a.id)) {
        this.stepCrewOnFoot(a, local, footColliders, dt);
      } else if (a.isLocal && this.knockdown.down) {
        if (this.knockdown.step(a, this.ragdollWorld(footColliders), dt)) this.sandbox.pushEvent(`Back on your feet. (${Math.round(a.health)} HP)`, 'info');
      } else if (a.isLocal) {
        const before = { ...a.pos };
        stepAgentOnFoot(a, input, this.city, footColliders, dt, holdingBulk ? this.vaults.pace(a) ?? 0.78 : 1.0);
        a.insideBuildingId ??= this.elevators.cabOf(a)?.e.def.buildingId ?? null; // a rooftop cab stands outside its building
        this.tower.step(a, input);
        if (a.insideBuildingId) blockPrinters(a, [...this.career.placedHideoutItems, ...this.sharedPlaced.placed()]);
        this.policeRamCooldownSec = Math.max(0, this.policeRamCooldownSec - dt);
        pushAgentOutOfVehicles(a, [...this.solidCars(), ...this.friendCars.cars, ...this.friendTows.cars, ...this.friendCruisers.cars], footColliders, car => {
          if (car.archetype !== 'police') return;
          const cruiser = this.vehicles.find(v => v === car);
          if (cruiser) this.policeRam(a, cruiser);
        });
        this.friendOfficers.block(a, footColliders);
        if (holdingBulk) {
          const carried = distXZ(before, a.pos);
          for (const sid of a.slots) {
            const it = sid ? this.items.find((i) => i.id === sid) : undefined;
            if (it?.kind === 'freight_pallet' && it.freightIntegrity !== undefined) {
              it.freightIntegrity = Math.max(25, it.freightIntegrity - carried * PALLET_HAND_CARRY_LOSS_PER_M);
              if (it.freightIntegrity < 99 && !this.palletsWorn.has(it.id)) {
                this.palletsWorn.add(it.id);
                this.sandbox.pushEvent('Carrying it by hand wears the cargo · Park closer', 'info');
              }
            }
          }
        }
      }
    }
    this.frontRaid.step(this.raidWorld(local, footColliders), dt);
    this.rideAlong.step(local, dt, this.solidColliders);
    this.stepSpotterPin(local);
    this.friendCars.step(this.roomSync.peers.values(), this.vehicles, (peerId, carId) => this.friendTows.tows(peerId, carId));
    for (const car of this.friendCars.cars) if (car.archetype === 'tow_truck') car.winch = this.friendTows.of(car.ownerId!, this.props)?.winch;
    this.lockedCrates.hear(this.roomSync.peers.values());
    this.townCars.learn(this.roomSync.peers.values(), this.vehicles);
    this.friendCruisers.step(this.roomSync.peers.values(), dt, this.city);
    this.friendOfficers.step(this.roomSync.peers.values(), dt);
    this.friendHelicopters.step(this.roomSync.peers.values(), dt);
    this.friendsInTrouble.step(this.roomSync.peers.values(), (text) => this.sandbox.pushEvent(text, 'alert'));
    this.updatePlacementPreview(local);

    // Tick heist cooldowns & dead police unit respawns
    const beaten = this.sharedHeists.step(dt, this.activeHeist?.nodeId);
    if (beaten) {
      if (beaten.by) this.sandbox.pushEvent(beaten.done ? `${beaten.by} already cleaned this place out.` : `${beaten.by} got here first.`, 'alert');
      if (beaten.stop) this.activeHeist = null;
    }
    for (const [copId, rem] of this.policeRespawnTimers) {
      if (rem <= dt) {
        this.policeRespawnTimers.delete(copId);
        const cop = this.agents.find((a) => a.id === copId);
        if (cop) this.policeFleet.returnToDuty(cop, this.policeWorld(local));
      } else {
        this.policeRespawnTimers.set(copId, rem - dt);
      }
    }
    this.policeFleet.step(dt, this.policeWorld(local));

    // 5. Step world items
    _mark('agents');
    this.items = this.usedItems.sweep(this.items, dt);
    stepWorldItems(this.items, this.agents, this.city, dt);
    this.stepSeizedGoods(local, dt);
    this.sharedLoot.step(this.items, local.id, dt);
    this.cashGifts.step((id) => {
      const friend = this.roomSync.peers.get(id);
      return Boolean(friend) && this.freeToGiveCash(local) && friendInReach(local, [friend!], (p) => this.sameRoom(local, p.pos)) !== null;
    }, dt);
    this.crewHomes.step(this.boughtHome(), dt);
    // one game runs the people and the others show them as it tells them (#663)
    if (this.population) {
      const peers = [...this.roomSync.peers.values()];
      const observers = [local.pos, ...peers.map((p) => p.pos)];
      const bodies = [...this.agents, ...this.friendOfficers.people].filter((a) => a.alive && !a.vehicleId).map((a) => a.pos);
      bodies.push(...peers.filter((p) => !p.inVehicle && !p.riding).map((p) => p.pos));
      const cars: TrafficBody[] = [...this.vehicles, ...this.friendCars.cars, ...this.friendCruisers.cars].filter((v) => !v.impounded).map((v) => ({
        vehicle: { yaw: v.yaw, width: VEHICLE_ARCHETYPES[v.archetype].width },
        parked: !v.driverId && Math.hypot(v.vel.x, v.vel.z) < 0.3,
        pos: v.pos, vel: v.vel, radius: VEHICLE_ARCHETYPES[v.archetype].length / 2 + 0.35,
      }));
      for (const p of peers) if (p.inVehicle) cars.push({
        vehicle: { yaw: p.yaw, width: VEHICLE_ARCHETYPES[p.archetype].width },
        pos: p.pos, radius: VEHICLE_ARCHETYPES[p.archetype].length / 2 + 0.35,
        vel: { x: Math.sin(p.yaw) * p.speed, y: 0, z: Math.cos(p.yaw) * p.speed },
      });
      if (fleet) {
        // anyone off their feet in the road is something to stop for; a body on the pavement is not, nor is it waiting to cross
        const people = this.population.people.filter((p) => !p.ragdoll || !this.population!.onPavement(p.pos.x, p.pos.z));
        const fallen = people.filter((p) => p.ragdoll || p.state === 'returning' || p.state === 'stumbling')
          .map((p) => ({ pos: p.pos, vel: { x: 0, y: 0, z: 0 }, radius: p.ragdoll ? 0.9 : 0.4 }))
          .concat(this.botBodies.bodies.filter((b) => !this.population!.onPavement(b.pos.x, b.pos.z)).map((b) => ({ pos: b.pos, vel: { x: 0, y: 0, z: 0 }, radius: 0.9 })));
        // one game runs the traffic and the others show it as it tells them (#764)
        if (fleet === this.traffic && this.sharedTraffic.following) this.traffic.stepFollowing(dt);
        else fleet.step(dt, people.map((p) => p.pos).concat(bodies), cars.concat(fallen, bodies.map(pos => ({
          pos, vel: { x: 0, y: 0, z: 0 }, radius: 0.4,
        })), this.policeResponse.trafficBodies()));
        if (this.traffic && !this.sharedTraffic.following) {
          const near = local.vehicleId ? 120 : 30, friendSees = this.friendSees();
          this.traffic.clearJams(dt, [...cars.map((c) => c.pos), ...people.map((p) => p.pos), ...bodies],
            (p) => observers.some((o) => distXZ(o, p) < near) || this.inPlayerView(local, p) || friendSees(p));
        }
        // Lane motion runs after normal physics. Publish final poses and
        // exit-crossing reservations before pedestrians make their decisions.
        for (const v of this.vehicles) {
          const body = fleet.patrolBody(v);
          if (!body) continue;
          const driver = this.agents.find(a => a.id === v.driverId);
          if (driver) {
            driver.pos = { ...v.pos };
            driver.vel = { ...v.vel };
            driver.yaw = v.yaw;
          }
          const obstacle = cars.find(c => c.pos === v.pos);
          if (obstacle) {
            obstacle.reserved = body.reserved;
            obstacle.alsoReserved = body.alsoReserved;
            if (obstacle.vehicle) obstacle.vehicle.yaw = v.yaw;
          }
        }
        for (const v of this.vehicles) {
          if (!v.driverId || v.impounded || fleet.patrolBody(v)) continue;
          const contacts = fleet.resolveContact(v);
          if (v.driverId === local.id) for (const bump of this.sharedTraffic.bumpWires(contacts, v.pos)) this.roomSync.sendTrafficBump(bump);
        }
        cars.push(...fleet.cars);
      }
      this.stepCivilians(local, observers, bodies, cars, footColliders, dt);
    }
    this.botBodies.step(dt, [...this.agents, ...this.friendOfficers.people, ...this.cameras.people], () => this.ragdollWorld(footColliders), this.seenFrom([local.pos, ...[...this.roomSync.peers.values()].map((p) => p.pos)]));

    // 6. Step active timed Heist (Lockpick / Keycard / Bank Vault Drill)
    _mark('items');
    this.stepActiveHeist(local, dt);
    this.robbery.step(local, input.interactHeld, dt);
    this.cameras.step(local, input.interactHeld, dt);
    this.vaults.step(local, this.vehicles, input.interactHeld, dt);

    {
      // Only the host's witnesses and patrols look for crimes. Everyone's own Heat still cools, and a stop they are in still ends.
      const { isHost } = this.roomSync;
      if (isHost && local.alive && local.masked) this.perception.notice('mask', { ...local.pos, y: local.pos.y + 1.5 });
      if (isHost) this.perception.noticeBodies(this.population?.people ?? []);
      const picking: Picking[] = [];
      if (isHost && local.pickingLock) picking.push({ who: null, pos: local.pos });
      if (isHost) for (const p of this.roomSync.peers.values()) if (p.pickingLock && !p.inVehicle) picking.push({ who: p.peerId, pos: p.pos });
      const hour = townHours(this.townClock);
      // a passenger can't pull over, so police deal with the driver (#532 review)
      const checkStop = isHost && !this.policeStop && !this.rideAlong.ride && !local.masked && !inOutskirts && local.alive && !this.career.heat && !this.career.critical
        && this.elapsedSec >= this.nextStopCheck;
      const world = {
        colliders: checkStop || picking.length > 0 || this.perception.needsSight || this.career.heat || this.population?.people.some(p => p.call?.identifies)
          ? [...this.shotColliders, ...this.doorColliders, ...barricadeColliders] : [],
        ramps: this.city.ramps, tunnels: this.city.tunnels, agents: [], vehicles: [], ignoreAgentId: null,
      };
      // Movement updates indoor cover this frame. Read it before the helicopter can aim through a roof.
      const covered = !!local.insideBuildingId || !!this.elevators.cabOf(local) || (this.career.heat >= HEAT.helicopter && underCover(this.city, local.pos, this.shotColliders));
      this.helicopter.step(this.career.heat, { pos: local.pos, covered }, resolveCityPlacementVec3(this.city, 'police_helipad'), streetStops(this.city), {
        zone: this.perception.tracked,
        block: (from, to) => {
          const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
          const hit = castRay(world, from, { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d }, d);
          return hit.kind === 'none' ? null : hit.point;
        },
        roof: (x, z, r) => this.shotColliders.reduce((top, b) => (b.maxY > top && x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r ? b.maxY : top), 0),
        ground: (x, z) => querySupportSurface(this.city, x, z, 60).y,
        // of two crews' helicopters, the one whose player's id comes later flies above
        others: [...this.friendHelicopters.flying].filter(([id]) => id < this.roomSync.peerId).map(([, h]) => h),
      }, dt);
      if (isHost) this.watchLocks(picking, hour, world, dt);
      this.perception.step(dt, isHost ? this.agents : [], isHost ? this.population?.people ?? [] : [], hour, world);
      // nobody takes a call in this game: it must not wait here until this player hosts
      if (!isHost) for (const p of this.population?.people ?? []) p.call = undefined;
      for (const { who, level } of this.perception.takeSpotted()) this.roomSync.sendSpotted(who, level);
      const heat = this.perception.track(dt, local, this.agents, hour, world, this.career.heat, inOutskirts, this.helicopter.spotting);
      if (heat > this.career.heat) this.addHeat(heat - this.career.heat, this.perception.seenDoing);
      else if (heat < this.career.heat && !this.career.critical) { // they are standing over you
        this.career.heat = heat;
        this.syncBridges();
      }
      if (checkStop && !this.career.heat) {
        this.nextStopCheck = this.elapsedSec + 0.25;
        const car = this.getLocalVehicle();
        const held = getActiveItem(local, this.items);
        const racing = this.trials.active; // on a marked circuit they let your speed be (#810)
        const offence = car && !VEHICLE_ARCHETYPES[car.archetype].air && (car.isStolen || this.getaway.spotted || (!racing && Math.abs(car.speed) > 22) || this.ramUntil > this.elapsedSec);
        const loot = !car && held && isIllicit(held.kind) && !isParcel(held) && // a taped box: only a search finds what's in it
          !isGun(held.kind) && held.kind !== 'cash_dirty';
        const chance = !racing && this.elapsedSec >= this.zoneRollAt && (!car || !VEHICLE_ARCHETYPES[car.archetype].air)
          ? inspectionChance(this.city, local.pos, hour, this.perception.zones.some(z => distXZ(local.pos, z.pos) <= z.radius))
          : 0;
        const target = { ...local.pos, y: local.pos.y + 1.2 };
        if ((offence || loot || chance > 0) && this.agents.some(a => a.alive && a.isPolice && canSee(a, target, hour, world))) {
          if (offence || loot || this.stopRoll() < chance) {
            this.policeStop = { carId: local.vehicleId, anchor: null, pullOverSec: 4, progress: 0, rate: 1 };
          } else this.zoneRollAt = this.elapsedSec + 10;
        }
      }
      const stop = this.policeStop;
      if (stop) {
        if (input.throttle || input.recover) stop.pushed = false;
        if (stop.pushed) stop.anchor = { ...local.pos };
        this.advanceStop(local, dt);
      }
    }

    // 7. Chop shop cooldown
    _mark('perception');
    this.chopLift.step(dt, this.chopShopCooldownSec);
    if (this.chopShopCooldownSec > 0) this.chopShopCooldownSec = Math.max(0, this.chopShopCooldownSec - dt);

    // 8. Check police box-in inside City Limits
    this.stepPoliceDetectionAndBust(local, inOutskirts, dt);

    // 9. Tick Sandbox Economy (Shared Town Clock + per-player online timers)
    this.townTime.step(this.townClock, dt);
    this.career.townClock = { timeSec: this.townClock.timeSec, day: this.townClock.day };
    this.stepRest(local, dt);
    for (const session of this.players.values()) {
      if (!session.online) continue;
      const isLocal = session.playerId === this.localPlayerId;
      const sessionAgent = isLocal ? local : this.getPlayerAgent(session.playerId);
      const sessionInOutskirts = isLocal
        ? inOutskirts
        : (sessionAgent ? isInOutskirts(this.city, sessionAgent.pos.z) : false);
      const push = isLocal ? this.sandbox.pushEvent : () => {};
      tickCareerEconomy(session.career, this.city, sessionInOutskirts, dt, push, this.hideoutRaidRoll);
    }
    if (this.career.hideoutRaidAtSec !== null && this.career.dayTimeSec >= this.career.hideoutRaidAtSec) this.runHideoutRaid();
    this.printerSaveSec += dt;
    const printing = this.printerSaveSec >= PRINTER_SAVE_SEC && this.career.placedHideoutItems.some((p) => p.printer?.status === 'printing' || p.ratPen?.status === 'breeding');
    this.storeParcel.step(dt);
    this.stepGunSave(dt);
    const fleetChanged = this.syncVehicleCondition();
    if (this.syncLoosePrinters() || printing || fleetChanged) {
      this.printerSaveSec = 0;
      saveCareerToStorage(this.career);
    }

    // 10. Safe Zones, Secrets, Freight/Taxi Drops & Feature Modules
    const modCtx = this.getModuleContext();
    for (const mod of this.modules) mod.tick?.(modCtx, dt);
    this.checkZonesAndDeliveries(local, dt);
    this.lootAdvice.step(local, this.items, (text) => this.sandbox.pushEvent(text, 'info'));

    this.carRadio.step();
    this.stepScanner(dt);
    // 11. Broadcast state via Host-Authority RoomSync
    if (this.population) {
      const crowd = this.sharedCrowd.step(this.population, new Set(this.roomSync.peers.keys()), this.roomSync.lootLine !== 'lost', dt);
      if (crowd) this.roomSync.sendCrowd(crowd);
    }
    if (this.traffic) {
      const traffic = this.sharedTraffic.step(this.traffic, new Set(this.roomSync.peers.keys()), this.roomSync.lootLine !== 'lost', dt);
      if (traffic) this.roomSync.sendTraffic(traffic);
    }
    const activeItem = getActiveItem(local, this.items);
    const lv = this.getLocalVehicle();
    const knocks = this.carNoise.bumps;
    this.carNoise.step(lv, input ?? null, dt);
    this.stepNearMiss(lv, this.carNoise.scrape > 0 || this.carNoise.bumps !== knocks, dt);
    // a gun stays under the coat until the mask is on, and a crate's prize is a secret until it has floated down to you
    const shown = activeItem && activeItem.label !== OPENING_LABEL && (local.masked || !isGun(activeItem.kind)) ? activeItem : null;
    this.sharedPlaced.keep(this.roomSync.peers.keys());
    if (!this.roomSync.canSend) this.sharedPlaced.lineLost();
    const placed = this.roomSync.peers.size && this.roomSync.canSend ? this.sharedPlaced.news(this.career.placedHideoutItems, this.roomSync.peers.keys(), dt) : null;
    if (placed) this.roomSync.sendPlaced(placed);
    const hasCrate = Boolean(
      lv &&
        VEHICLE_ARCHETYPES[lv.archetype].air &&
        this.career.activeSmuggleRun &&
        lv.trunkSlots.some((id) => this.items.some((it) => it.id === id && it.kind === 'smuggle_crate' && !it.consumed))
    );
    this.roomSync.broadcastState(
      {
        name: local.name,
        bayIndex: this.career.bayIndex,
        activeHideoutId: this.career.activeHideoutId,
        archetype: lv?.archetype ?? 'sedan',
        inVehicle: lv !== null,
        pos: { ...local.pos },
        yaw: local.yaw,
        pitch: lv?.pitch ?? local.pitch,
        roll: lv?.roll ?? 0,
        speed: lv?.speed ?? Math.hypot(local.vel.x, local.vel.z),
        heldItemLabel: shown?.label ?? null,
        heat: this.career.heat,
        masked: local.masked,
        maskUp: local.maskUp && { ...local.maskUp },
        roulette: this.roulette.news(this.career),
        holdingUse: local.holdingUse,
        pickingLock: local.pickingLock,
        atWires: local.atWires,
        aiming: Boolean(!lv && input?.aim && shown && isGun(shown.kind) && !handsBusy(local)),
        carryingBulk: Boolean(!lv && activeItem && activeItem.category === 'bulk'),
        heldKind: (!lv && shown?.kind) || undefined,
        heldSuppressed: (!lv && shown?.suppressor === 'fitted') || undefined,
        keycard: this.career.utilityBelt.keycard,
        labBadge: labVisit(this.career).badge,
        ...this.custody.news,
        pin: this.crewPin && this.crewPin === this.career.pinnedWaypoint ? { x: this.crewPin.x, z: this.crewPin.z } : undefined,
        parked: this.friendCars.news(local, this.vehicles, (car) => this.carRadio.playingIn(car)),
        tow: this.friendTows.news(lv ?? this.vehicles.find((v) => v.id === this.friendCars.left) ?? null, this.vehicles, this.props),
        riding: this.rideAlong.ride ?? undefined,
        crack: this.lockedCrates.news(),
        ...this.townCars.news(this.vehicles),
        ...this.sharedHeists.news(this.activeHeist?.nodeId),
        ...this.cameras.news(),
        ...this.dumpsters.news(),
        ...this.sharedPolice.news(local, this.agents, this.vehicles, this.elapsedSec, (id) => this.crewOnFoot.leftCar(id) || id === this.frontRaid.carId),
        ...this.sharedOfficers.news(local, this.agents, this.elapsedSec, (id) => this.crewOnFoot.isOut(id) || isRaidCrew(id)),
        ...ladderNews(this.policeResponse.roadblocks, this.helicopter),
        car: lv ? { ...tellPaint(lv), ram: lv.hasRamBumper, steer: Math.round(lv.steerAngle * 100) / 100, damaged: false, ...tellHealth(lv), ...(lv.flats ? { flats: lv.flats } : {}), ...(hasCrate ? { hasCrate: true } : {}), ...(lv.scanner && this.scanner.news ? { scanner: this.scanner.news } : {}), ...this.carNoise.news(lv) } : undefined,
        radio: lv ? this.carRadio.now() ?? undefined : undefined,
        town: this.townTime.news(this.townClock),
        fallen: this.knockdown.state && !this.knockdown.state.rise ? fallenPose(this.knockdown.state.ragdoll, local.pos) : undefined,
        ...this.bleedOut.news(this.career.critical),
      },
      this.career.blockedBridgeIds,
      dt
    );
    _mark('tailAndNet');
    this.session?.endStep();
    this.sharedLoot.confirm();
    this.cashGifts.confirm();
  }

  /** [R] on foot: swaps in rounds from the spare magazines. Putting the gun away or getting in a car stops it. */
  private startReload(local: AgentState): void {
    const gun = getActiveItem(local, this.items);
    if (!gun || !isGun(gun.kind) || local.reload) return;
    const spec = GUNS[gun.kind];
    if ((gun.ammo ?? 0) >= spec.magazine) return;
    if (!gun.spareAmmo) {
      this.sandbox.pushEvent(`No spare ${spec.shortLabel} ammo. Order more on your laptop.`, 'info');
      return;
    }
    local.reload = { gunId: gun.id, sec: spec.reloadSec };
  }

  private stepReload(local: AgentState, dt: number): void {
    if (!local.reload) return;
    const gun = getActiveItem(local, this.items);
    if (!gun || !isGun(gun.kind) || gun.id !== local.reload.gunId || local.vehicleId) {
      local.reload = undefined;
      return;
    }
    local.reload.sec -= dt * actionRate(this.career);
    if (local.reload.sec > 0) return;
    local.reload = undefined;
    const rounds = Math.min(GUNS[gun.kind].magazine - (gun.ammo ?? 0), gun.spareAmmo ?? 0);
    gun.ammo = (gun.ammo ?? 0) + rounds;
    gun.spareAmmo = (gun.spareAmmo ?? 0) - rounds;
  }

  private toggleSuppressor(local: AgentState): void {
    const gun = getActiveItem(local, this.items);
    if (!gun || !isGun(gun.kind)) return;
    const { suppressorCost, shortLabel } = GUNS[gun.kind];
    if (!gun.suppressor) {
      this.sandbox.pushEvent(suppressorCost ? `No suppressor for the ${shortLabel}. Order one on your laptop.` : `The ${shortLabel} takes no suppressor.`, 'info');
      return;
    }
    gun.suppressor = gun.suppressor === 'fitted' ? 'off' : 'fitted';
    this.sandbox.pushEvent(gun.suppressor === 'fitted' ? 'Suppressor fitted: silent shots.' : 'Suppressor removed: shots are loud.', 'info');
  }

  /**
   * One shot of the gun in hand. The aim ray (camera through the crosshair, or the agent's own yaw/pitch for the
   * headless harness) finds the point under the crosshair; the bullet then flies from the shooter to that point, so
   * a wall or car between the gun and the target still stops it. A click with no gun in hand does not draw one:
   * it does only what the held thing does (#946).
   */
  private handleFireGun(local: AgentState, aimOrigin: PlayerInput['aimOrigin'], aimDir: PlayerInput['aimDir']): void {
    const held = getActiveItem(local, this.items);
    if (!held || !isGun(held.kind)) return;
    if (local.shootCooldown > 0 || local.reload) return;

    const gun = held.kind;
    const spec = GUNS[gun];
    const suppressed = held.suppressor === 'fitted';
    const fx = Math.sin(local.yaw);
    const fz = Math.cos(local.yaw);
    // Gun hand: in front of the right shoulder (right-hand side is (-cos yaw, sin yaw), see stepAgentOnFoot)
    const muzzle = { x: local.pos.x + fx * 0.62 - Math.cos(local.yaw) * 0.22, y: local.pos.y + 1.42, z: local.pos.z + fz * 0.62 + Math.sin(local.yaw) * 0.22 };

    if ((held.ammo ?? 0) <= 0) {
      local.shootCooldown = 0.3;
      this.sandbox.pushEvent(held.spareAmmo ? 'Click! Empty. Press [R] to reload.' : `Click! Out of ${spec.shortLabel} ammo. Order more on your laptop.`, 'alert');
      this.pushShotEvent({ shooterId: local.id, kind: 'dry', from: muzzle, to: muzzle, hit: 'none', targetId: null, killed: false, gun, suppressed });
      return;
    }

    held.ammo = (held.ammo ?? 1) - 1;
    local.shootCooldown = spec.interval;

    const barricades = buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds);
    const friendCars = this.friendCarTargets();
    const rayWorld: RayWorld = {
      colliders: [...this.bulletColliders, ...this.doorColliders, ...barricades],
      ramps: this.city.ramps, tunnels: this.city.tunnels,
      vehicles: [...this.vehicles, ...friendCars, ...this.friendCruisers.cars],
      agents: [...this.agents, ...this.friendOfficers.people, ...this.cameras.people],
      ignoreAgentId: local.id,
      civilians: [...(this.population?.people ?? []), ...this.stickUps.people()],
      friends: this.friendTargets(),
      traffic: this.traffic?.bodies(),
    };

    let origin = aimOrigin;
    let dir = aimDir;
    let minDist = 0;
    if (!origin || !dir || !Number.isFinite(dir.x + dir.y + dir.z + origin.x + origin.y + origin.z)) {
      const cp = Math.cos(local.pitch);
      origin = { x: local.pos.x, y: local.pos.y + 1.55, z: local.pos.z };
      dir = { x: fx * cp, y: Math.sin(local.pitch), z: fz * cp };
    } else {
      const n = Math.hypot(dir.x, dir.y, dir.z) || 1;
      dir = { x: dir.x / n, y: dir.y / n, z: dir.z / n };
      // The camera sits behind the player: ignore anything between the lens and the player's body.
      minDist = Math.max(0, (local.pos.x - origin.x) * dir.x + (local.pos.y + 1.4 - origin.y) * dir.y + (local.pos.z - origin.z) * dir.z);
    }

    const spread = local.aiming && spec.pellets === 1 ? spec.spread / 2 : spec.spread;
    const hits: RayHit[] = [];
    const damage = new Map<AgentState, number>();
    const wounds = new Map<number, { damage: number; point: Vec3 }>();
    for (let i = 0; i < spec.pellets; i++) {
      const hit = this.castBullet(rayWorld, local, origin, strayed(dir, spread, i, spec.pellets, this.shotSeq), minDist, spec.range);
      hits.push(hit);
      if (hit.kind === 'agent' && hit.agent) {
        if (!this.friendOfficers.has(hit.agent)) damage.set(hit.agent, (damage.get(hit.agent) ?? 0) + spec.damage * (suppressed ? SUPPRESSED_DAMAGE : 1) * (hit.driver ?? 1));
        this.botBodies.struck(hit.agent.id, hit.point, dir);
      }
      if (hit.civilian) {
        const wound = wounds.get(hit.civilian.id) ?? { damage: 0, point: hit.point };
        wound.damage += spec.damage * (suppressed ? SUPPRESSED_DAMAGE : 1);
        wounds.set(hit.civilian.id, wound);
      }
    }
    let killed = false;
    // Each shot is its own source, so automatic fire isn't held to one wound a second as a car is
    for (const [id, wound] of wounds) {
      if (this.stickUps.isShopPerson(id)) {
        killed = this.stickUps.hitPerson(id, wound.damage) || killed;
      } else {
        const knockdown = wound.damage >= CIVILIAN_TUNING.shotKnockdown;
        const push = knockdown ? CIVILIAN_TUNING.shotKnockdownPush : CIVILIAN_TUNING.pedestrianShotPush;
        const lift = knockdown ? CIVILIAN_TUNING.shotKnockdownLift : 0;
        const blow: CivilianHit = {
          sourceId: `shot_${local.id}_${this.shotSeq}`, byPlayer: true, point: wound.point, damage: wound.damage,
          knockdown,
          radius: CIVILIAN_TUNING.shotPushRadius,
          dv: { x: dir.x * push, y: lift, z: dir.z * push },
        };
        const result = this.population!.hit(id, blow);
        if (result !== 'ignored') this.toldCrowd(id, blow);
        killed = result === 'killed' || killed;
      }
    }
    for (const [target, hp] of damage) killed = this.shootAgent(target, hp) || killed;
    shootCars(hits, bulletDamage(gun, suppressed), this.vehicles, this.sharedTraffic.following ? null : this.traffic ?? null);
    for (const hit of this.friendCruisers.shot(hits, spec.damage * (suppressed ? SUPPRESSED_DAMAGE : 1))) this.roomSync.sendCopHit(hit);
    for (const hit of this.friendOfficers.shot(hits, spec.damage * (suppressed ? SUPPRESSED_DAMAGE : 1))) this.roomSync.sendOfficerHit(hit);

    // the bullet that found somebody leads, for the hit marker
    const main = hits.find((h) => h.kind === 'agent') ?? hits[0];
    this.pushShotEvent({
      shooterId: local.id,
      kind: 'shot',
      from: muzzle,
      to: main.point,
      hit: main.kind,
      targetId: main.agent?.id ?? main.vehicle?.id ?? (main.traffic === undefined ? null : `traffic_${main.traffic}`),
      killed,
      gun,
      suppressed,
      pellets: hits.length > 1 ? hits.filter((h) => h !== main).map((h) => ({ to: h.point, hit: h.kind })) : undefined,
    });
    const whose = (h: RayHit) => (h.friend ? { peer: h.friend } : h.vehicle?.ownerId && friendCars.includes(h.vehicle) ? { peer: h.vehicle.ownerId, car: true, ...(h.driver ? { driver: h.driver } : {}) }
      : h.traffic !== undefined ? { traffic: h.traffic } : h.vehicle && this.townCars.has(h.vehicle) ? { town: h.vehicle.id } : {});
    this.roomSync.sendShot({ gun, suppressed, from: muzzle, hits: hits.map((h) => ({ to: h.point, solid: h.kind === 'world', ...whose(h) })) });

    // One audible find per second of automatic fire, independent of projectile damage.
    if (this.roomSync.isHost) {
      const burst = spec.fire === 'auto' && !suppressed;
      if (!burst || this.elapsedSec - this.burstReportedSec >= 1 - 1e-9) {
        if (burst) this.burstReportedSec = this.elapsedSec;
        this.perception.notice(suppressed ? 'suppressed' : 'shot', muzzle);
      }
    }
    for (const hit of hits) this.glass.shoot(muzzle, hit.point);
    this.robbery.fired(muzzle, hits.map((h) => h.point), suppressed);
    this.cameras.fired(muzzle, hits.map((h) => h.point));
    this.vaults.fired(muzzle, suppressed);
  }

  private castBullet(world: RayWorld, local: AgentState, origin: Vec3, dir: Vec3, minDist: number, maxRange: number): RayHit {
    // 1. What is under the crosshair?
    const aimHit = castRay(world, origin, dir, maxRange + minDist, minDist);

    // 2. The bullet: from the shooter's chest (inside their own body, so never already inside a wall they are
    // pressed against, nor past a target standing point-blank) to the aim point. An aim point at or behind the
    // chest along the aim (something between the lens and the player, e.g. a target at point-blank range) fires
    // along the aim direction itself, at full range.
    const chest = { x: local.pos.x, y: local.pos.y + 1.4, z: local.pos.z };
    let bx = aimHit.point.x - chest.x;
    let by = aimHit.point.y - chest.y;
    let bz = aimHit.point.z - chest.z;
    let range = maxRange;
    if (bx * dir.x + by * dir.y + bz * dir.z < 0.2) {
      bx = dir.x;
      by = dir.y;
      bz = dir.z;
    } else if (aimHit.kind !== 'none') {
      range = Math.min(maxRange, Math.hypot(bx, by, bz) + 0.05);
    }
    const blen = Math.hypot(bx, by, bz) || 1;
    return castRay(world, chest, { x: bx / blen, y: by / blen, z: bz / blen }, range);
  }

  private crewContext(local: AgentState): CrewContext {
    return { local, localCar: this.getLocalVehicle() ?? this.rideAlong.car, heat: this.career.heat, inOutskirts: isInOutskirts(this.city, local.pos.z),
      down: this.career.critical ? { bust: endOf(this.career.critical) === 'bust', officer: this.bleedOut.walker } : null };
  }

  /** A crew member stepping out carries a pistol in hand (and drops it if downed) */
  private armCrew(agentId: string): void {
    const bot = this.agents.find((a) => a.id === agentId);
    if (!bot || bot.slots.some((id) => id && this.items.some((i) => i.id === id && isGun(i.kind)))) return;
    const gun = createItem('sidearm', bot.pos);
    gun.holderId = bot.id;
    this.items.push(gun);
    const slot = Math.max(0, bot.slots.indexOf(null));
    bot.slots[slot] = gun.id;
    bot.activeSlot = slot;
  }

  /** What stands beside the road for a car to hit: walls, and the lamps and bins still up */
  private besideRoad(): SolidBox[] {
    return [...this.staticColliders, ...this.props.solid()];
  }

  /** The cars that stop somebody on foot, the traffic included */
  private solidCars(): CarBody[] {
    return this.traffic ? [...this.vehicles, ...this.traffic.bodies()] : this.vehicles;
  }

  /** Move a police or gang member who is out of their car, and fire if their brain says so (#461) */
  private stepCrewOnFoot(bot: AgentState, local: AgentState, colliders: SolidBox[], dt: number): void {
    const sight: RayWorld = {
      colliders: [...this.shotColliders, ...this.doorColliders],
      ramps: this.city.ramps, vehicles: this.vehicles, agents: [], ignoreAgentId: null,
    };
    const { input, decision } = this.crewOnFoot.step(bot, this.vehicles, this.crewContext(local), townHours(this.townClock), this.perception.zones, sight, dt);
    stepAgentOnFoot(bot, input, this.city, colliders, dt);
    pushAgentOutOfVehicles(bot, this.solidCars(), colliders);
    if (decision.fireAt && decision.damage > 0 && (this.roomSync.isHost || bot.isPolice)) this.crewShot(bot, local, decision.damage);
  }

  private crewShot(bot: AgentState, local: AgentState, damage: number): void {
    const from = { x: bot.pos.x, y: bot.pos.y + 1.4, z: bot.pos.z };
    // Deterministic roll per shot, so replays and tests agree
    const roll = (((this.shotSeq + 1) * 2654435761 + bot.id.charCodeAt(bot.id.length - 1) * 40503) >>> 0) % 1000 / 1000;
    const mine = this.getLocalVehicle(), seat = mine && driverAt(mine);
    const shot = aimShot(from, seat ? { ...seat, y: seat.y - 1.2 } : local.pos, roll); // at a driver, not the middle of their car
    const hit = castRay(this.botRays(bot.id), from, shot.dir, shot.range);
    // they are after a player: another driver in the way isn't hurt by them
    if (hit.vehicle) Object.assign(hit, { kind: 'vehicle', agent: null });
    this.pushShotEvent({
      shooterId: bot.id, kind: 'shot', from, to: hit.point, hit: hit.kind,
      targetId: hit.agent?.id ?? hit.vehicle?.id ?? (hit.traffic === undefined ? null : `traffic_${hit.traffic}`), killed: false, gun: 'sidearm', suppressed: false,
    });
    this.botBulletHit(hit, from, damage);
    if (hit.kind === 'agent' && hit.agent === local) this.hurtLocal(local, damage, bot);
    else if (mine && hit.vehicle === mine && hit.driver) this.hurtLocal(local, damage * hit.driver, bot);
  }

  /** What a police or gang bullet can hit: every car, whoever runs it (#750) */
  private botRays(shooterId: string): RayWorld {
    const ride = this.rideAlong.car;
    return {
      colliders: [...this.shotColliders, ...this.doorColliders, ...buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds)],
      ramps: this.city.ramps, agents: this.agents, ignoreAgentId: shooterId, traffic: this.traffic?.bodies(),
      vehicles: [...this.vehicles, ...this.friendCarTargets(), ...(ride ? [ride] : []), ...this.friendCruisers.cars],
    };
  }

  /** `damage`: what it costs a person */
  private botBulletHit(hit: RayHit, from: Vec3, damage: number): void {
    const news = botBulletOnCar(hit, from, damage, { vehicles: this.vehicles, traffic: this.sharedTraffic.following ? null : this.traffic ?? null }, this.friendCruisers);
    if (news) this.roomSync.sendBotBullet(news);
    else if (hit.vehicle && hit.vehicle === this.ownCar()) this.sayCarShot(hit.vehicle);
  }

  /** The Gem Exchange's guards and officers: the dice say whether they hit a player (storeCrew.ts), but a car in the bullet's way takes it too */
  private storeCrewShot(shot: Omit<ShotEvent, 'seq'>): void {
    this.pushShotEvent(shot);
    if (!this.roomSync.isHost) return; // the host's game runs them
    const { from, to } = shot, far = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    if (far > 0.1) this.botBulletHit(castRay(this.botRays(shot.shooterId), from, { x: (to.x - from.x) / far, y: (to.y - from.y) / far, z: (to.z - from.z) / far }, far), from, 0); // the dice have said whom it hurts
  }

  /** A police or gang bullet of a friend's game hit a car (#750): it counts here if this game runs that car */
  private takeBotBullet(bullet: BotBulletWire): void {
    const ok = (p?: Vec3) => Boolean(p && [p.x, p.y, p.z].every(Number.isFinite));
    if (!ok(bullet.from) || !ok(bullet.to)) return; // tabs and relays pass on what any game says
    const players = [this.getLocalAgent().pos, ...[...this.roomSync.peers.values()].map((p) => p.pos)];
    if (bullet.traffic !== undefined) {
      if (this.traffic && !this.sharedTraffic.following) botBulletOnTraffic(bullet, players, this.traffic);
      return;
    }
    if (bullet.peer !== this.roomSync.peerId) return;
    if (bullet.cop !== undefined) {
      botBulletOnYours(bullet, players, this.vehicles.find((v) => v.id === bullet.cop && v.archetype === 'police' && this.sharedPolice.chasing(v.id)));
      return;
    }
    const car = this.ownCar();
    if (!car || !botBulletOnYours(bullet, players, car)) return;
    this.sayCarShot(car);
    if (this.drivingOwnCar()) this.hurtInSeat(botBulletOnDriver(bullet), bullet.from);
  }

  private sayCarShot(car: VehicleState): void {
    this.sandbox.pushEvent(`Your ${car.label} was shot! (${this.howHurt(car)})`, 'alert');
  }

  private howHurt(car: VehicleState): string {
    return car.disabled ? 'wrecked' : `${Math.round((car.health / car.maxHealth) * 100)}%`;
  }

  /** You were shot by a police or gang member (#461, #47) */
  private hurtLocal(local: AgentState, damage: number, shooter: AgentState): void {
    if (this.career.critical || !local.alive) return;
    local.health = Math.max(0, local.health - damage);
    if (local.health > 0) {
      this.sandbox.pushEvent(`HIT by ${shooter.name}! (${Math.round(local.health)} HP)`, 'alert');
      return;
    }
    this.injure(local, shooter.gang ? 'gang' : 'police', { gang: shooter.gang ? GANGS[shooter.gang].name : undefined, from: shooter.pos });
    // They got what they came for: stand down and head back to the car
    for (const a of this.agents) {
      if (shooter.isPolice ? a.isPolice : a.gang === shooter.gang) a.botHostileToLocal = false;
    }
  }

  /** 0 health, whatever did it (#47, ADR-032): you lie there bleeding out until a friend helps or it ends (critical.ts) */
  public injure(local: AgentState, cause: CriticalCause, { gang, from, by }: { gang?: string; from?: Vec3; by?: string } = {}): void {
    if (this.career.critical) return; // whatever put you there counts, not what hits you next
    const car = this.getLocalVehicle();
    if (local.vehicleId) this.pullOut(local);
    local.health = 0;
    if (!this.knockdown.state?.out) this.knockdown.knock(local, { ...local.pos, y: local.pos.y + 1.2 }, fallAway(local.pos, from ?? null, 2), true);
    this.bleedOut.clear();
    this.career.critical = { cause, heat: this.career.heat, sec: 0, ...(gang ? { gang } : {}), ...(car ? { carId: car.id } : {}) };
    this.career.bustedTimer = 0;
    this.policeStop = null;
    this.activeHeist = null;
    this.sleepRemaining = 0;
    this.screens.close();
    saveCareerToStorage(this.career); // or a reload would get you off
    this.sandbox.pushEvent(by || gang ? `${by ?? gang} put you down! You are critically injured.` : 'YOU ARE CRITICALLY INJURED!', 'alert');
  }

  /** Out of the seat and onto the ground beside it, or the nearest dry ground from the air or the water */
  private pullOut(local: AgentState): void {
    const car = this.getLocalVehicle();
    const walls = [...this.solidColliders, ...buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds)];
    if (this.rideAlong.ride) return this.rideAlong.putOut(local, walls);
    if (car && tryToggleEnterExitVehicle(local, [car], [], this.city, walls).action !== 'exited') liftAshore(local, car, this.city, walls);
    if (car?.driverId === local.id) car.driverId = null;
    local.vehicleId = null;
  }

  /** While you lie there: the officer with the cuffs, the time running out, and [E] to give up */
  private stepCritical(local: AgentState, giveUp: boolean, dt: number): void {
    const c = this.career.critical!;
    if (!this.knockdown.state?.out) { // on your feet some other way
      this.career.critical = undefined;
      return;
    }
    const cops = isInOutskirts(this.city, local.pos.z) ? [] : this.agents.filter((a) => a.isPolice && a.alive && !a.vehicleId && this.crewOnFoot.isOut(a.id));
    const over = this.bleedOut.step(c, local, cops, (cop) => this.canReach(cop, local), dt);
    if (over || (giveUp && mayGiveUp(c))) this.endCritical(local);
  }

  /** Nobody helped, or you gave up: what put you there decides (ADR-032) */
  private endCritical(local: AgentState): void {
    const c = this.career.critical!, end = endOf(c);
    this.career.critical = undefined;
    this.bleedOut.clear();
    if (end !== 'bust') return this.wakeAtHospital(local, c.gang ?? null, end === 'free');
    this.career.heat = Math.max(this.career.heat, c.heat);
    // shot at the wheel is caught at the wheel: the car goes the way it does in any arrest
    const car = this.vehicles.find((v) => v.id === c.carId && !v.driverId && !v.impounded);
    if (car && this.apart(local.pos, car.pos) <= 24) {
      car.driverId = local.id;
      local.vehicleId = car.id;
    }
    this.triggerBusted(local);
    local.health = 100;
  }

  /** After logging in: still lying where you were, or, with no session to come back to, however it would have ended */
  public resumeCritical(resumed: boolean): void {
    const c = savedInjury(this.career.critical);
    this.career.critical = c ?? undefined;
    if (!c) return;
    const local = this.getLocalAgent();
    if (!resumed) return this.endCritical(local);
    if (local.vehicleId) this.pullOut(local);
    local.health = 0;
    this.knockdown.knock(local, { ...local.pos, y: local.pos.y + 1.2 }, fallAway(local.pos, null, 0), true);
  }

  /**
   * Wake at the hospital (ADR-015): lose the Illicit Goods and dirty cash on you, pay the bill, Heat is gone.
   * `free`: a friend did it, so there is no bill and you keep everything.
   */
  public wakeAtHospital(local: AgentState, gang: string | null, free = false): void {
    const tools = free ? [] : this.illegalTools(local);
    const carried = [...local.slots, ...(local.packed ?? []).map(p => p.id)];
    const bill = free ? null : takeHospitalLosses(this.career, carried, this.items, gang);
    local.slots = carried.slice(0, local.slots.length);
    local.packed = local.packed?.filter(p => carried.includes(p.id));
    for (const tool of tools) {
      local.utilityBelt[tool] = false;
      this.loseFitted(tool);
    }
    this.knockdown.stand(local); // or the body on the road would pull you back to it
    local.health = 100;
    local.pos = resolveCityPlacementVec3(this.city, 'hospital_dropoff');
    local.yaw = findPlacement(this.city.sites, this.city.placements.hospital_dropoff)?.node.yaw ?? 0;
    local.vel = { x: 0, y: 0, z: 0 };
    local.insideBuildingId = null;
    local.masked = false;
    local.maskUp = undefined;
    local.reload = undefined;
    this.career.maskOn = false;
    this.career.heat = 0;
    this.peakHeat = 0; // no escape to boast about
    this.career.bustedTimer = 0;
    this.activeHeist = null;
    this.syncBridges();
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(hospitalReport(bill && { ...bill, items: bill.items + tools.length }, gang), free ? 'info' : 'alert');
  }

  /**
   * The heat ladder each step (#47): roadblocks and spike strips, and cruisers shooting on sight at
   * Citywide Heat. Every wanted player's own game does this, host or not, and friends are told (sharedLadder.ts).
   */
  private stepHeatLadder(local: AgentState, dt: number): void {
    const car = this.getLocalVehicle();
    // roadblocks go down ahead of you on the street, not above you while you drive the tunnels
    const onStreet = car && !isBelowGround(this.city, car.pos) ? car : null;
    const others = [...((this.traffic ?? this.patrolFleet)?.cars ?? []), ...this.friendCruisers.cars, ...[...this.roomSync.peers.values()].flatMap((p) => (p.parked ? [p, p.parked] : [p]))];
    for (const ev of this.policeResponse.step(this.city, this.career.heat, onStreet, this.vehicles, this.elapsedSec, others, () => this.besideRoad())) this.sandbox.pushEvent(ev.text, ev.tone);
    for (const run of this.fleetRuns) newTyres(run.van); // your AI vans carry spares
    if (this.career.heat < HEAT.citywide || this.career.critical || isInOutskirts(this.city, local.pos.z)) return;
    const hour = townHours(this.townClock);
    const sight: RayWorld = { colliders: [...this.shotColliders, ...this.doorColliders], ramps: this.city.ramps, vehicles: [], agents: [], ignoreAgentId: null };
    const target = { ...local.pos, y: local.pos.y + 1.2 };
    for (const cop of this.policeResponse.cruiserShooters(this.vehicles, this.agents, local, this.career.heat, this.elapsedSec, (c) => canSee(c, target, hour, sight))) {
      this.crewShot(cop, local, POLICE_TACTICS.cruiserShotDamage);
    }
  }

  /** A friend rammed or shot one of the cruisers after this player (#763) */
  private copHitByFriend(peerId: string, hit: CopHitWire): void {
    this.friendShot(peerId, applyCopHit(hit, this.roomSync.peers.get(peerId)?.pos, this.vehicles, this.agents, (id) => this.sharedPolice.chasing(id)));
  }

  /** A friend shot one of the officers on foot after this player (#768) */
  private officerHitByFriend(peerId: string, hit: OfficerHitWire): void {
    this.friendShot(peerId, applyOfficerHit(hit, this.roomSync.peers.get(peerId)?.pos, this.agents, (id) => this.sharedOfficers.sharing(id)));
  }

  private friendShot(peerId: string, shot: { officer: AgentState; damage: number } | null): void {
    if (shot && this.shootAgent(shot.officer, shot.damage)) this.frontRaid.creditFriend(shot.officer.id, this.roomSync.peers.get(peerId)?.name || 'A friend');
  }

  /** Returns true when it kills them */
  /** What a camera calls in besides a mask (#801): a drill at work, and anyone tied up or on the floor */
  private heistEvidence(at: Vec3, radius: number): Vec3[] {
    const down = this.agents.filter((a) => (a.pose === 'tied' || a.pose === 'down' || !a.alive) && !a.vehicleId && distXZ(a.pos, at) < radius);
    const drill = this.activeHeist && this.city.heistNodes.find((n) => n.id === this.activeHeist!.nodeId && n.requiredTool === 'drill');
    const points = down.map((a) => ({ ...a.pos, y: a.pos.y + 0.6 }));
    if (drill && distXZ({ x: drill.x, y: 0, z: drill.z }, at) < radius) points.push({ x: drill.x, y: drill.baseY + 1, z: drill.z });
    for (const vault of this.vaults.all) {
      const running = vault.state.drill;
      if (!running || running.jammed) continue;
      const lock = vault.store.places?.locks[running.on];
      if (lock && distXZ(lock, at) < radius) points.push({ x: lock.x, y: lock.y + 1, z: lock.z });
    }
    return points;
  }

  private shootAgent(target: AgentState, damage: number): boolean {
    const operator = this.cameras.hurt(target, damage);
    if (operator !== null) return operator;
    if (target.storeCrew) return this.robbery.hurtCrew(target, damage) || this.vaults.hurtCrew(target, damage);
    target.health = Math.max(0, target.health - damage);
    target.botHostileToLocal = true;
    if (target.health > 0) {
      this.sandbox.pushEvent(`SHOT HIT ${target.name} (${Math.round(target.health)} HP)`, 'gold');
      return false;
    }
    target.alive = false;
    // Detach dead driver from their vehicle so it doesn't permanently lock!
    if (target.vehicleId) {
      const deadCar = this.vehicles.find((v) => v.id === target.vehicleId);
      if (deadCar && deadCar.driverId === target.id) deadCar.driverId = null;
      target.vehicleId = null;
    }
    if (target.isPolice && !isRaidCrew(target.id)) this.policeRespawnTimers.set(target.id, 25);
    spillOneItemOnImpact(target, this.items, () => this.rng.next());
    this.sandbox.pushEvent(`SHOT HIT! Neutralized ${target.name}!`, 'alert');
    return true;
  }

  /** Vehicles against civilians, then everyone's next step, and the Heat for any death a player caused */
  private stepCivilians(local: AgentState, observers: Vec3[], bodies: Vec3[], cars: TrafficBody[], boxes: SolidBox[], dt: number): void {
    const pop = this.population!;
    // only what a player does hurts people: their car, also when they have jumped out and it rolls on
    for (const v of this.vehicles) {
      if (v.driverId === local.id) this.setRolling.add(v.id);
      else if (v.driverId || Math.hypot(v.vel.x, v.vel.z) < 0.3) this.setRolling.delete(v.id);
    }
    const world = this.ragdollWorld(boxes);
    const strikers = this.carBodies().map((c) => ({ ...c, byPlayer: this.setRolling.has(c.id) })).filter((c) => c.byPlayer);
    strikeCivilians(pop, strikers, dt, (id, hit) => this.toldCrowd(id, hit));
    if (this.sharedCrowd.following) pop.stepFollowing(dt, observers, bodies, cars, world);
    else pop.step(dt, observers, bodies, cars, world, this.seenFrom(observers));
    for (const { byPlayer } of pop.takeDeaths()) if (byPlayer) this.addCrimeHeat(1, 'Civilian killed!');
  }

  private carBodies() {
    return this.vehicles.filter((v) => !v.impounded).map((v) => {
      const spec = VEHICLE_ARCHETYPES[v.archetype];
      return { id: v.id, pos: v.pos, vel: v.vel, yaw: v.yaw, width: spec.width, length: spec.length, height: spec.height, mass: spec.mass * VEHICLE_KG };
    });
  }

  /** Every vehicle moving near you on foot, friends' included, may knock you down (#719) */
  private strikeLocal(local: AgentState, dt: number): void {
    if (local.vehicleId || this.rideAlong.ride) return;
    // as long as the car that keeps you out of it (solidCars), or a longer one would push you along instead
    const traffic = this.traffic?.cars.map((c) => {
      const { width, length, height, mass } = VEHICLE_ARCHETYPES[trafficKind(c.id)];
      return { id: `traffic_${c.id}`, pos: c.pos, vel: c.vel, yaw: c.yaw, width, length, height, mass: mass * VEHICLE_KG };
    }) ?? [];
    const friends = [...this.roomSync.peers.values()].filter((p) => p.inVehicle && !p.riding && Math.abs(p.speed) > 1).map((p) => {
      const spec = VEHICLE_ARCHETYPES[p.archetype], { pos, yaw } = this.friendPoses.of(p); // where you see it
      return { id: `friend_${p.peerId}`, pos, vel: { x: Math.sin(yaw) * p.speed, y: 0, z: Math.cos(yaw) * p.speed }, yaw,
        width: spec.width, length: spec.length, height: spec.height, mass: spec.mass * VEHICLE_KG };
    });
    const hit = this.knockdown.strike(local, [...this.carBodies(), ...traffic, ...friends], dt);
    if (!hit || this.career.critical) return; // lying critically injured, it only shoves you
    const peer = hit.by.startsWith('friend_') ? this.roomSync.peers.get(hit.by.slice(7)) : undefined;
    const who = peer ? `${peer.name}'s car` : this.vehicles.find((v) => v.id === hit.by)?.label ?? 'a car';
    if (local.health <= 0) {
      const cop = this.agents.find((a) => a.isPolice && a.vehicleId === hit.by);
      this.injure(local, peer ? 'friend' : cop && this.career.heat >= HEAT.chase ? 'police' : 'accident', { by: who[0].toUpperCase() + who.slice(1) });
    } else this.sandbox.pushEvent(`HIT by ${who}! (${Math.round(local.health)} HP)`, 'alert');
    local.hurts = (local.hurts ?? 0) + 1;
    local.hurtFrom = hit.from;
  }

  /** What a limp body falls on and is hit by */
  private ragdollWorld(boxes: SolidBox[]): RagdollWorld {
    const traffic = this.traffic?.cars.map((c) => ({ pos: c.pos, vel: c.vel, yaw: c.yaw, width: 1.9, length: 4.4, height: 1.4, mass: VEHICLE_KG })) ?? [];
    return {
      // the 0.9 keeps a body beside a deck from popping up onto it; the pavement stands a little above the street
      groundAt: (x, z, y) => {
        const { y: base, isWater } = querySupportSurface(this.city, x, z, y - 0.9);
        const pavement = this.population?.pavementAt(x, z, y);
        return pavement !== undefined && pavement > base && pavement <= y + 0.35 ? { y: pavement, isWater: false } : { y: base, isWater };
      },
      boxes: this.city.tunnels ? boxes.filter((b) => !b.ceiling) : boxes,
      cars: [...this.carBodies(), ...traffic],
    };
  }

  /** Whether any of these people could see a spot */
  private seenFrom(observers: Vec3[]): (p: Vec3) => boolean {
    const rays = { colliders: this.staticColliders, tunnels: this.city.tunnels, vehicles: [], agents: [], ignoreAgentId: null };
    return (p) => observers.some((o) => {
      const eye = { x: o.x, y: o.y + 1.6, z: o.z };
      const dx = p.x - eye.x, dy = p.y + 0.5 - eye.y, dz = p.z - eye.z, far = Math.hypot(dx, dy, dz);
      if (far > CIVILIAN_TUNING.sightRange) return false;
      return far < 1 || castRay(rays, eye, { x: dx / far, y: dy / far, z: dz / far }, far).kind === 'none';
    });
  }

  /** Whether a friend would see a traffic car come or go at a spot (#764) */
  private friendSees(): (p: Vec3) => boolean {
    const friends = [...this.roomSync.peers.values()].map((p) => p.pos), inSight = this.seenFrom(friends);
    return (p) => friends.some((o) => distXZ(o, p) < 30) || inSight(p);
  }

  /** Where a tossed item comes to rest. The live item keeps its own trajectory. */
  private landingSpot(item: ItemEntity): Vec3 {
    const landing = { ...item, pos: { ...item.pos }, vel: { ...item.vel } };
    for (let tick = 0; tick < 180 && !landing.grounded; tick++) stepWorldItems([landing], [], this.city, 1 / 60);
    return landing.pos;
  }

  /** Thrown at a wall or a shut door it would fly through, often out of reach for good: it lands at your feet instead */
  private keepThisSideOfWalls(local: AgentState, dropped: ItemEntity): void {
    const spot = this.landingSpot(dropped);
    const reach = distXZ(local.pos, spot);
    if (reach < 0.01) return;
    const chest = { x: local.pos.x, y: local.pos.y + 1.2, z: local.pos.z };
    const world: RayWorld = { colliders: this.solidColliders, ramps: [], vehicles: [], agents: [], ignoreAgentId: null };
    const ahead = { x: (spot.x - local.pos.x) / reach, y: 0, z: (spot.z - local.pos.z) / reach };
    if (castRay(world, chest, ahead, reach + 0.2).kind === 'none') return;
    dropped.pos = { ...local.pos, y: local.pos.y + 0.5 };
    dropped.vel = { x: 0, y: 0, z: 0 };
  }

  /** Inventory drops go through the same wall, boat and hideout checks as [G]. */
  public dropInventoryItem(id: string): void {
    const me = this.getLocalAgent();
    if (!me.alive || me.vehicleId || me.health <= 0) return;
    this.setDownHeld(me, 'Dropped', 0, id);
  }

  private setDownHeld(local: AgentState, verb: 'Dropped' | 'Set down', tossSpeed?: number, itemId?: string): void {
    const dropped = dropActiveItem(local, this.items, tossSpeed, itemId);
    if (!dropped) return;
    this.keepThisSideOfWalls(local, dropped);
    const hideout = this.currentHideoutBuilding(local);
    dropOverSide(this.getLocalVehicle(), dropped);
    if (!hideout || !this.isOwnedHideout(hideout.id) || isGun(dropped.kind) || dropped.movingOwner || dropped.freightJobId) {
      this.sandbox.pushEvent(`${verb} ${dropped.label}`, 'info');
      return;
    }
    // Save the landing even if the player quits mid-toss
    let spot = this.landingSpot(dropped);
    const inside = Math.abs(spot.x - hideout.x) < hideout.width / 2 - 0.6 && Math.abs(spot.z - hideout.z) < hideout.depth / 2 - 0.6;
    if (!inside || !this.sameRoom(local, spot)) {
      // It would fly out through a wall or door, where nobody can reach it: it lands at your feet instead
      dropped.pos = { ...local.pos, y: local.pos.y + 0.5 };
      dropped.vel = { x: 0, y: 0, z: 0 };
      spot = this.landingSpot(dropped);
    }
    const listing = getHideoutListing(hideout);
    const id = this.nextId('placed');
    dropped.placedHideoutItemId = id;
    this.career.placedHideoutItems.push({
      id, hideoutId: hideout.id, kind: dropped.kind, value: dropped.value, ...spot, yaw: dropped.yaw, printer: dropped.printer,
      trashCount: dropped.trashCount,
    });
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(
      `Placed ${dropped.label} in ${hideout.name} (saved${listing ? ` · store in ${listing.storageLabel} to hide from raids` : ''}).`,
      'success'
    );
  }

  /** An item picked up in the Hideout is no longer saved as lying there, or a reload would bring back a copy (#477) */
  private forgetPlacement(item: ItemEntity): void {
    if (!item.placedHideoutItemId) return;
    this.career.placedHideoutItems = this.career.placedHideoutItems.filter((p) => p.id !== item.placedHideoutItemId);
    item.placedHideoutItemId = undefined;
    saveCareerToStorage(this.career);
  }

  /** A new work day: text any stash tip you haven't had (#23) */
  private textStashTips(): void {
    const tips = stashTips(this.career, this.city);
    for (const t of tips) if (!this.knownTips.includes(t.id)) this.sandbox.pushEvent(`TEXT, no number: "${t.text}" Saved in your Journal [P]`, 'gold');
    this.knownTips = tips.map((t) => t.id);
  }

  /** Whether a secret stash has anything left for you: its glowing ring shows only then */
  public stashWaiting(id: string): boolean {
    return !this.career.paidSecretIds?.includes(id) || this.items.some((i) => i.secretStashId === id && !i.consumed);
  }

  /** Dirty cash you pick up goes onto the bundle already in your hands, so a few wallets don't fill every slot */
  private mergeHeldCash(local: AgentState, picked: ItemEntity): boolean {
    const bundle = local.slots
      .map((id) => this.items.find((i) => i.id === id))
      .find((i) => i && i !== picked && i.kind === 'cash_dirty' && !i.consumed);
    if (!bundle) return false;
    bundle.value += picked.value;
    bundle.label = `$${bundle.value.toLocaleString()} Dirty Cash`;
    const slot = local.slots.indexOf(picked.id);
    if (slot >= 0) local.slots[slot] = null;
    picked.holderId = null;
    picked.consumed = true;
    this.forgetPlacement(picked);
    local.activeSlot = local.slots.indexOf(bundle.id);
    this.sandbox.pushEvent(`Picked up $${picked.value.toLocaleString()} · holding ${bundle.label}`, 'gold');
    return true;
  }

  /** The crew server says this is yours now */
  private receiveLoot(item: ItemEntity): void {
    const local = this.getLocalAgent();
    if (item.bag) return this.openDuffel(local, item);
    if (!this.items.includes(item)) this.items.push(item);
    if (item.kind === 'cash_dirty' && this.mergeHeldCash(local, item)) return;
    if (local.alive && !(local.vehicleId && item.category === 'bulk') && giveItemToAgent(local, item)) {
      local.activeSlot = local.slots.indexOf(item.id);
      this.sandbox.pushEvent(`Picked up ${item.label}`, 'gold');
      return;
    }
    // no hand free any more: down it goes again, for whoever comes by
    Object.assign(item, { pos: { ...local.pos, y: local.pos.y + 0.6 }, vel: { x: 0, y: 0, z: 0 }, grounded: false });
  }

  /** Only seen and heard: it hits nobody here. Anything a relay or a newer game sends that we can't use is left out. */
  private hearFriendShot(shooterId: string, shot: ShotWire): void {
    const ok = (p?: Vec3) => Boolean(p && [p.x, p.y, p.z].every(Number.isFinite));
    if (!shot || !isGun(shot.gun as ItemKind) || !ok(shot.from) || !Array.isArray(shot.hits) || !shot.hits.length || !shot.hits.every((h) => ok(h?.to))) return;
    const [main, ...pellets] = shot.hits.map((h) => ({ to: h.to, hit: h.solid ? 'world' as const : 'none' as const }));
    this.pushShotEvent({
      shooterId, kind: 'shot', from: shot.from, ...main, targetId: null, killed: false, gun: shot.gun as GunItemKind,
      suppressed: Boolean(shot.suppressed), pellets, friendAtMs: Date.now(),
    });
    this.takeFriendFire(shooterId, shot);
    const shooter = this.roomSync.peers.get(shooterId);
    if (this.traffic) this.sharedTraffic.applyShot(this.traffic, shooter, shot);
    this.townCars.shot(shooter, shot, this.vehicles);
    this.carHurt(shooterId, 'shot', this.friendCarHits.shot(this.roomSync.peers.get(shooterId), shot, this.roomSync.peerId, this.ownCar(), this.drivingOwnCar()));
  }

  /** Friends' cars your bullets and bumper can hit (#750) */
  private friendCarTargets(): VehicleState[] {
    return this.friendCarHits.targets(this.roomSync.peers.values(), this.friendCars.cars, this.rideAlong.ride?.driverId ?? null, this.friendPoses);
  }

  /** Your car as friends see it: the one you drive, or the one you got out of */
  private ownCar(): VehicleState | null {
    return this.getLocalVehicle() ?? this.vehicles.find((v) => v.id === this.friendCars.left && !v.driverId && !v.impounded) ?? null;
  }

  private drivingOwnCar(): boolean {
    return Boolean(this.getLocalVehicle());
  }

  /** A friend's bullets or bumper hurt your car (#750), and you a little if you sit in it */
  private carHurt(peerId: string, how: 'shot' | 'rammed', hurt: CarHurt | null): void {
    const friend = this.roomSync.peers.get(peerId);
    if (!hurt || !friend) return;
    this.sandbox.pushEvent(`${friend.name} ${how} your ${hurt.car.label}! (${this.howHurt(hurt.car)})`, 'alert');
    this.hurtInSeat(hurt.driverDamage, friend.pos);
  }

  /** Hurt at the wheel by a friend, or by a bullet meant for one: never knocked out by it */
  private hurtInSeat(damage: number, from: Vec3): void {
    if (!(damage > 0)) return;
    const me = this.getLocalAgent();
    me.health = driverAfter(me.health, damage);
    me.hurts = (me.hurts ?? 0) + 1;
    me.hurtFrom = { ...from };
  }

  /** Friends on foot a bullet can hit (#720), where you see them */
  private friendTargets(): { id: string; pos: Vec3 }[] {
    return [...this.roomSync.peers.values()].filter((p) => !p.inVehicle && !p.riding && !p.fallen).map((p) => ({ id: p.peerId, pos: this.friendPoses.of(p).pos }));
  }

  /**
   * A friend's shot that their game says hit you (#720). Friendly fire is always on. How much it hurts comes from the
   * gun, and it only counts from where they stand, within the gun's reach, and landing on you, with room for the delay.
   * At 0 HP you are critically injured, and what follows is not your loss (critical.ts).
   */
  private takeFriendFire(shooterId: string, shot: ShotWire): void {
    const me = this.getLocalAgent(), shooter = this.roomSync.peers.get(shooterId);
    if (!shooter || me.vehicleId || this.rideAlong.ride || this.knockdown.down || !me.alive) return;
    const spec = GUNS[shot.gun as GunItemKind];
    if (distXZ(shot.from, shooter.pos) > FRIEND_FIRE.fromSlack || distXZ(shot.from, me.pos) > spec.range + FRIEND_FIRE.fromSlack) return;
    const struck = shot.hits.slice(0, spec.pellets).filter((h) =>
      h.peer === this.roomSync.peerId && !h.car && distXZ(h.to, me.pos) < FRIEND_FIRE.hitSlack && h.to.y > me.pos.y - 0.5 && h.to.y < me.pos.y + 2.5);
    if (!struck.length) return;
    me.health = Math.max(0, me.health - struck.length * spec.damage * (shot.suppressed ? SUPPRESSED_DAMAGE : 1));
    me.hurts = (me.hurts ?? 0) + 1;
    me.hurtFrom = { ...shot.from };
    if (me.health > 0) {
      this.sandbox.pushEvent(`HIT by ${shooter.name}! (${Math.round(me.health)} HP)`, 'alert');
      return;
    }
    const to = struck[0].to, far = Math.hypot(to.x - shot.from.x, to.z - shot.from.z) || 1;
    const push = CIVILIAN_TUNING.shotPush * FRIEND_FIRE.downPush;
    this.knockdown.knock(me, to, { x: ((to.x - shot.from.x) / far) * push, y: 0.5, z: ((to.z - shot.from.z) / far) * push }, true);
    this.injure(me, 'friend', { by: shooter.name });
  }

  private pushShotEvent(ev: Omit<ShotEvent, 'seq'>): void {
    this.shotEvents.push({ ...ev, seq: ++this.shotSeq });
    if (this.shotEvents.length > 16) this.shotEvents.shift();
  }

  // Vehicles and loose props reset on login. Undelivered cargo returns to its original packing area.
  private stageMovingCargo(owner: AgentState) {
    // Key Rack (#419) saves legal cargo outside the live item list.
    const career: typeof this.career & { storedRoadCars?: Record<string, ItemEntity[]> } = this.career;
    const stored = Object.values(career.storedRoadCars ?? {}).flat();
    for (const parcel of career.moving ?? []) {
      const present = (i: ItemEntity) => !i.consumed && i.movingOrigin === parcel.origin && i.kind === parcel.kind;
      if (this.items.some(present) || stored.some(present)) continue;
      const nodeId = parcel.kind === 'moving_box' ? 'packing_box' : 'packing_crate';
      const spot = findPlacement(this.city.sites, { siteId: parcel.origin, nodeId })?.node;
      if (!spot) continue;
      const item = createItem(parcel.kind, { x: spot.x, y: spot.baseY + .14, z: spot.z });
      // Like storefront deliveries, island cargo must fit aboard the speedboat.
      if (isDockHome(this.career) || isDockHome({ activeHideoutId: parcel.origin })) item.category = 'compact';
      item.movingOwner = owner.id;
      item.movingOrigin = parcel.origin;
      item.yaw = spot.yaw;
      this.items.push(item);
      this.career.pinnedWaypoint = { label: 'MOVING DAY', x: spot.x, z: spot.z };
    }
  }

  // The old garage door and keypad can also be in reach at the packing area.
  private movingInReach(local: AgentState) {
    if (local.vehicleId || !this.career.moving?.length) return null;
    return this.items.filter(i => i.movingOwner === local.id && !i.consumed && !i.holderId &&
      !i.inVehicleTrunkId && Math.abs(i.pos.y - local.pos.y) < 1.6 && distXZ(i.pos, local.pos) < 1.6)
      .sort((a, b) => distXZ(a.pos, local.pos) - distXZ(b.pos, local.pos))[0];
  }

  /** The usable item or counter [E] opens right now. Loot at your feet, a car you face and a heist spot come first. */
  private usableStation(local: AgentState): Station | null {
    const [station] = this.screens.stations(local);
    if (!station || this.lootAtFeet(local)) return null;
    // the book in your hand never comes before loot to pick up or a car to take
    if (station.id === 'security_manual' && (this.looseLoot(local) || this.trafficToSteal(local))) return null;
    if (station.id === 'fence' && !this.isHoldingKind(local, 'cyber_stash') && !this.isHoldingKind(local, 'lab_sample') && this.looseLoot(local)) return null;
    // these counters take no goods from your hands, so loot by the desk always comes first
    if ((station.id === 'loan_shark' || station.id === 'bait_shop' || station.id === 'cracker') && this.looseLoot(local)) return null;
    const car = (findNearestVehicleRearTrunk(local, this.carsInReach(local)) ?? this.nearVehicleCabDoor(local))?.pos
      ?? (this.nearFriendsDoor(local) ? this.rideAlong.offer(local, this.carsInReach(local)) : null);
    // at home a car is often parked right beside the furniture: whatever you look at wins
    if (car && !(station.home && station.aim > 0.75 && station.d < distXZ(local.pos, car))) return null;
    const heist = !this.activeHeist && !this.looseLoot(local) && this.city.heistNodes.some((hn) => this.atHeist(local, hn));
    return heist ? null : station;
  }

  /** Close enough to rob it, and not with a wall in between */
  private atHeist(local: AgentState, hn: HeistNodeDef): boolean {
    return Math.abs(local.pos.y - hn.baseY) < 2 && distXZ(local.pos, { x: hn.x, y: hn.baseY, z: hn.z }) < 4.5 && !walledOff(local.pos, hn, this.solidColliders);
  }

  /** Why the home at this For Sale Keypad can't be bought, or null when it can */
  public whyNotForSale(buildingId: string): string | null {
    const b = this.city.buildings.find((x) => x.id === buildingId);
    if (!b) return 'Not for sale';
    if (b.garageBayNumber === this.career.bayIndex) return `${b.name} · your starter bay, not for sale`;
    const owner = this.hideoutOwnerOtherThanLocal(b);
    if (owner) return `${b.name} · owned by ${owner}`;
    return this.crewHomes.unsure ? `${b.name} · no connection to the crew server` : null;
  }

  /** The home this player paid for, or null in a starter bay */
  private boughtHome(): string | null {
    const home = this.city.buildings.find((b) => b.id === this.career.activeHideoutId);
    return home && home.garageBayNumber === undefined ? home.id : null;
  }

  /** Buy the home you stand in at its For Sale Keypad (#217, ADR-022). It replaces your current one. */
  public buyHideoutHere(buildingId: string): void {
    const local = this.getLocalAgent();
    const home = this.currentHideoutBuilding(local);
    if (!home || home.id !== buildingId || this.isOwnedHideout(home.id) || !this.nearHideoutKeypad(local, home)) return;
    const no = this.whyNotForSale(home.id);
    if (no) return this.sandbox.pushEvent(`${no}.`, 'alert');
    if (!this.crewHomes.ask(home.id)) this.buyHideout(home.id);
  }

  private buyHideout(buildingId: string): void {
    const local = this.getLocalAgent();
    const home = this.city.buildings.find((b) => b.id === buildingId);
    if (!home) return;
    const previous = this.career.activeHideoutId;
    const packed = new Set(this.career.placedHideoutItems.map((p) => p.id));
    const res = purchaseHideout(this.career, home, null);
    if (res.ok) {
      this.syncActiveHideoutPlacement(home.id);
      if (previous !== home.id) {
        this.hideoutCancelPlacement();
        for (const entity of this.items) {
          if (entity.placedHideoutItemId && packed.has(entity.placedHideoutItemId)) entity.consumed = true;
        }
        this.stageMovingCargo(local);
        if (this.career.moving?.length) res.msg = 'Moving Day · Collect your boxes outside the old Hideout. Bring them over, then [E] inside your new home to unpack.';
      }
      saveCareerToStorage(this.career);
    }
    this.sandbox.pushEvent(res.msg, res.ok ? 'gold' : 'alert');
  }

  private handleLocalInteract(local: AgentState): void {
    if (this.sharedLoot.asking) return; // a hand is already out for something
    if (this.rideAlong.ride) {
      this.pressRide(local);
      return;
    }
    if (this.quickCab.inReach(local)) return this.takeCab(local);
    const cargo = getActiveItem(local, this.items);
    const c = this.career;
    if (cargo?.movingOwner === local.id && !local.vehicleId && local.insideBuildingId && local.insideBuildingId === c.activeHideoutId) {
      const parcel = c.moving?.find(p => p.kind === cargo.kind && p.origin === cargo.movingOrigin);
      if (!parcel) return;
      c.placeableInventory.push(...parcel.furniture);
      for (const item of parcel.hidden) c.hiddenItems.push({ ...item, hideoutId: local.insideBuildingId });
      c.storedGear.push(...parcel.gear);
      c.safeDirtyCash += parcel.cash;
      c.moving = c.moving!.filter(p => p !== parcel);
      local.slots[local.activeSlot] = null;
      cargo.holderId = null;
      cargo.consumed = true;
      if (!c.moving.length && c.pinnedWaypoint?.label === 'MOVING DAY') c.pinnedWaypoint = null;
      saveCareerToStorage(c);
      this.sandbox.pushEvent(`Unpacked ${cargo.label} · ${parcel.furniture.length} furnishings · ${c.moving.length} loads left`, 'gold');
      return;
    }
    const parcel = this.movingInReach(local);
    if (parcel) {
      const picked = tryPickupNearestItem(local, [parcel], 1.6);
      this.sandbox.pushEvent(picked ? `${picked.label} · Load it into ${picked.category === 'bulk' ? 'a pickup, van or truck' : 'any car or boat'}, or carry it to your new Hideout` : 'Free a hand slot first.', 'info');
      return;
    }
    const door = doorInReach(this.doors, this.localDoorUser(local));
    if (door) {
      pressDoor(door);
      this.roomSync.sendDoorPressed(door.def.id);
      return;
    }
    if (this.useTower(local) || this.useLabStation(local)) return;
    if (!local.vehicleId && this.workWinch(local)) return;
    // the bait shop's counter comes before litter lying within reach through its wall (#648)
    const counter = this.usableStation(local);
    if (counter?.id === 'bait_shop') return this.screens.openStation(counter);
    // 1. Outskirts Chop Shop Carjacking Delivery (eject player AT Outskirts BEFORE relocating burner!)
    const lv = this.getLocalVehicle();
    if (lv) {
      const sold = this.forChopShop(local);
      if (sold) {
        if (this.chopShopCooldownSec > 0) {
          this.sandbox.pushEvent(`Chop shop is busy stripping the last car—come back in ${Math.ceil(this.chopShopCooldownSec)}s.`, 'info');
          return;
        }
        if (this.career.heat >= CAR_THEFT.refusesAtHeat) {
          this.sandbox.pushEvent('Chop shop: "Not with the cops behind you." Lose them first.', 'info');
          return;
        }
        const pay = chopPay(sold);
        this.chopShopCooldownSec = CAR_THEFT.cooldownSec;
        this.chopLift.take(sold);
        this.career.cleanCash += pay;
        // Eject player right here at Outskirts Chop Shop FIRST
        if (sold === lv) {
          this.exitOrEnter(local);
          this.standBack(local);
        } else this.towing.free(sold, this.vehicles);
        const unloaded = this.unloadOntoGround(sold);
        if (isTrafficTheft(sold)) this.vehicles = this.vehicles.filter((v) => v !== sold);
        // A marked burner goes back to where it started, still stolen (repeatable, gated by the cooldown)
        const start = this.city.spawns.find((s) => s.id === sold.id);
        sold.pos = start ? { x: start.x, y: start.baseY, z: start.z } : resolveCityPlacementVec3(this.city, 'spawn_burner_1');
        if (start) sold.yaw = start.yaw;
        sold.vel = { x: 0, y: 0, z: 0 };
        sold.health = sold.maxHealth;
        sold.disabled = false;
        newTyres(sold);
        sold.isStolen = sold.id.startsWith('spawn_burner_');
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`CHOP SHOP: ${sold.label} for +$${pay.toLocaleString()} Clean Cash.`, 'success');
        // a line of its own: the screen shows a sale as the payout, not as text
        if (unloaded) this.sandbox.pushEvent('They left your trunk loot on the ground.', 'info');
        return;
      }

      // Drive-in repairs and bumpers
      const [bay] = this.screens.stations(local);
      if (bay) {
        this.screens.openStation(bay);
        return;
      }

      const afloat = floatingInReach(lv, this.items, this.city, local.id);
      if (afloat && this.liftAboard(local, afloat)) return;
      if (pressCabStand(this, local)) return;

      // Municipal Garbage Truck (#725): dump at Recycling Plant or run hydraulic lifter arm at city bins
      if (lv.archetype === 'garbage_truck') {
        const plantBay = this.city.freightNodes.find((n) => n.id === 'recycling_plant');
        if (plantBay && this.apart(lv.pos, { x: plantBay.x, y: 0, z: plantBay.z }) < plantBay.radius + 2.5 && (lv.garbageLoad ?? 0) > 0) {
          const load = lv.garbageLoad ?? 0;
          const { total, bonus } = garbageDumpPayout(load);
          lv.garbageLoad = 0;
          this.career.cleanCash += total;
          saveCareerToStorage(this.career);
          this.sandbox.pushEvent(
            `RECYCLING PLANT: Dumped ${load}/${GARBAGE_TRUCK_CAPACITY} load for +$${total.toLocaleString()} Clean Cash${bonus ? ' (FULL LOAD BONUS!)' : ''}!`,
            'success'
          );
          return;
        }
        const speed = Math.hypot(lv.vel.x, lv.vel.z);
        if (speed < 4.5 && (lv.garbageArmSec ?? 0) <= 0 && (lv.garbageLoad ?? 0) < GARBAGE_TRUCK_CAPACITY) {
          const bin = findNearestGarbageBin(lv.pos, this.collectedBinIds, 6.5);
          if (bin) {
            this.collectedBinIds.add(bin.id);
            this.career.emptiedBins = { week: this.career.week, day: this.career.day, ids: [...this.collectedBinIds] };
            lv.garbageArmSec = GARBAGE_ARM_DURATION_SEC;
            lv.garbageArmBinId = bin.id;
            lv.garbageLoad = Math.min(GARBAGE_TRUCK_CAPACITY, (lv.garbageLoad ?? 0) + bin.fillValue);
            this.sandbox.pushEvent(
              `Emptying ${bin.name}… Load ${lv.garbageLoad}/${GARBAGE_TRUCK_CAPACITY}.${lv.garbageLoad >= GARBAGE_TRUCK_CAPACITY ? ' Full: dump it at the Recycling Plant.' : ''}`,
              'success'
            );
            return;
          }
        }
      }

      // Unified [E] interact: exit vehicle when not at a drive-in station
      this.toggleLocalEnterExit(local);
      return;
    }

    // 1b. A private hangar's office takes smuggling runs by air (#256)
    if (!local.vehicleId && this.tryTakeSmuggleRun(local)) return;

    // 1c. Harbor Recycling Plant truck purchase kiosk (#725)
    if (!local.vehicleId && this.city.placements.recycling_plant_kiosk) {
      const kiosk = resolveCityPlacementVec3(this.city, 'recycling_plant_kiosk');
      if (this.apart(local.pos, kiosk) < 3.6) {
        this.buyGarbageTruck();
        return;
      }
    }

    // 1d. The tow truck counter (#865)
    if (pressWreckerYard(this, local)) return;

    // 3. Community Service counter in City Hall (#648)
    if (!this.looseLoot(local) && pressServiceDesk(this, local)) return;

    // 3b. Scoop any visible ground litter (street + construction site) into a Garbage Bag (#725).
    //     Active garbage_bag scooping runs immediately; auto-bagging with empty/other hands yields
    //     to nearby vehicles, friends' cars, trunks, and loose loot so [E] boarding/pickup stays intact.
    if (!local.vehicleId) {
      const heldNow = getActiveItem(local, this.items);
      const holdingBag = heldNow?.kind === 'garbage_bag';
      const busyWithWorld =
        Boolean(this.lootAtFeet(local)) ||
        Boolean(this.looseLoot(local)) ||
        Boolean(findNearestVehicleRearTrunk(local, this.carsInReach(local))) ||
        Boolean(this.nearFriendsDoor(local)) ||
        Boolean(this.nearVehicleCabDoor(local)) ||
        Boolean(this.rideAlong.offer(local, this.carsInReach(local)));
      const nearLitter = (holdingBag || !busyWithWorld)
        ? allCollectableLitter(this.city).find(
            (p) => !this.collectedLitterIds.has(p.id) && this.apart(local.pos, { x: p.x, y: 0, z: p.z }) < 3.6
          )
        : undefined;
      if (nearLitter) {
        let bag = heldNow;
        if (!bag || bag.kind !== 'garbage_bag') {
          const slotIdx = this.serviceBagSlot(local);
          if (slotIdx >= 0) {
            local.activeSlot = slotIdx;
            bag = getActiveItem(local, this.items);
          } else if (local.slots.includes(null)) {
            const newBag = createItem('garbage_bag', local.pos);
            newBag.trashCount = 0;
            this.items.push(newBag);
            giveItemToAgent(local, newBag);
            local.activeSlot = local.slots.indexOf(newBag.id);
            bag = newBag;
          }
        }
        if (bag && bag.kind === 'garbage_bag' && !isBagFull(bag)) {
          this.collectedLitterIds.add(nearLitter.id);
          this.career.scoopedLitter = { week: this.career.week, day: this.career.day, ids: [...this.collectedLitterIds] };
          saveCareerToStorage(this.career);
          bag.trashCount = (bag.trashCount ?? 0) + 1;
          bag.label = `${ITEM_TEMPLATES.garbage_bag.label} (${bag.trashCount}/${LITTER_BAG})`;
          this.sandbox.pushEvent(`Collected city litter! Bag now ${bag.trashCount}/${LITTER_BAG}${isBagFull(bag) ? ` · Take it to Community Service in City Hall for $${LITTER_BAG_PAY} Clean` : ''}`, 'success');
          return;
        }
      }
      // On-foot player holding a filled garbage bag can toss a full one into a nearby Garbage Truck hopper.
      const heldBag = getActiveItem(local, this.items);
      if (heldBag?.kind === 'garbage_bag' && isBagFull(heldBag)) {
        const truck = this.vehicles.find(
          (v) => v.archetype === 'garbage_truck' && (v.garbageLoad ?? 0) < GARBAGE_TRUCK_CAPACITY && this.apart(local.pos, v.pos) < 5.0
        );
        if (truck) {
          local.slots[local.activeSlot] = null;
          heldBag.consumed = true;
          truck.garbageLoad = Math.min(GARBAGE_TRUCK_CAPACITY, (truck.garbageLoad ?? 0) + 1);
          this.sandbox.pushEvent(`Tossed garbage bag into hopper! Truck load ${truck.garbageLoad}/${GARBAGE_TRUCK_CAPACITY}.`, 'success');
          return;
        }
      }
    }

    // 3c. Usable items and counters open their own screen (#542)
    const station = this.usableStation(local);
    if (station) {
      if (station.id === 'cyber_bench') this.openBench(local, station.ref);
      else this.screens.openStation(station);
      return;
    }

    // 4. Rear-Bumper Hinged Trunk Loading/Unloading (on foot!). Loot at your feet comes first (#483).
    if (!local.vehicleId && !this.lootAtFeet(local)) {
      const trunkCar = findNearestVehicleRearTrunk(local, this.carsInReach(local));
      if (trunkCar?.impounded) {
        this.sandbox.pushEvent(`${trunkCar.label} is impounded: the trunk stays shut until you pay the fee.`, 'alert');
        return;
      }
      if (trunkCar) {
        // Step to the middle of the doors and turn to face the open bay: the player loads into the doorway,
        // not with their back to it or the load pushed into a swung-open door.
        const back = VEHICLE_ARCHETYPES[trunkCar.archetype].length * 0.5;
        const doorX = trunkCar.pos.x - Math.sin(trunkCar.yaw) * back;
        const doorZ = trunkCar.pos.z - Math.cos(trunkCar.yaw) * back;
        const lat = (local.pos.x - doorX) * Math.cos(trunkCar.yaw) - (local.pos.z - doorZ) * Math.sin(trunkCar.yaw);
        const behind = -((local.pos.x - doorX) * Math.sin(trunkCar.yaw) + (local.pos.z - doorZ) * Math.cos(trunkCar.yaw));
        if (behind > 0.2 && Math.abs(lat) < 1.6) {
          const stand = Math.max(0.6, Math.min(1.1, behind));
          local.pos.x = doorX - Math.sin(trunkCar.yaw) * stand;
          local.pos.z = doorZ - Math.cos(trunkCar.yaw) * stand;
        }
        if (Math.hypot(doorX - local.pos.x, doorZ - local.pos.z) > 0.3) local.yaw = Math.atan2(doorX - local.pos.x, doorZ - local.pos.z);
        if (trunkCar.trunkOpen) {
          const inHand = getActiveItem(local, this.items);
          if (!inHand && trunkCar.trunkSlots.length === 0 && local.slots.some((s) => s !== null)) {
            this.screens.openTrunk(trunkCar);
            return;
          }
        }
        const wasOpen = trunkCar.trunkOpen;
        const res = loadOrUnloadVehicleTrunk(local, trunkCar, this.items);
        if (wasOpen && !trunkCar.trunkOpen) this.suppressedAutoOpenTrunkId = trunkCar.id;
        else if (trunkCar.trunkOpen && this.suppressedAutoOpenTrunkId === trunkCar.id) this.suppressedAutoOpenTrunkId = null;
        this.sandbox.pushEvent(res.message, res.ok ? 'gold' : 'alert');
        return;
      }
    }

    // A friend's car follows the same order as your own (#532 review)
    if (this.nearFriendsDoor(local) && this.pressRide(local)) return;

    // 4b. Cab/driver-door priority: when on foot beside a vehicle's cab (facing it or closest to it, not behind the trunk),
    // let unified [E] enter the vehicle win over nearby heist nodes or loose items (#202 review).
    if (!local.vehicleId && this.nearVehicleCabDoor(local)) {
      this.toggleLocalEnterExit(local);
      return;
    }

    if (this.stealFromTraffic(local)) return;

    // 5. Start Tiered Heist / Street Hustle Node (Lockpick / Extort / Keycard / Timed Bank Drill)
    // Loot you can carry comes first, or the heist spot would keep it out of reach (#483)
    if (!local.vehicleId && !this.activeHeist && !this.looseLoot(local)) {
      for (const hn of this.city.heistNodes) {
        if (this.atHeist(local, hn)) {
          if (!local.masked) {
            this.sandbox.pushEvent('Hold [X] to put on your mask and start a heist.', 'info');
            return;
          }
          const robber = this.sharedHeists.robber(hn.id);
          if (robber) {
            this.sandbox.pushEvent(`${robber} is already robbing ${hn.name}.`, 'info');
            return;
          }
          const cd = this.sharedHeists.lockdown(hn.id);
          if (cd > 0) {
            this.sandbox.pushEvent(`${hn.name} recently hit—security lockdown (${Math.ceil(cd)}s remaining).`, 'info');
            return;
          }
          if (hn.requiredTool && !local.utilityBelt[hn.requiredTool]) {
            const stored = this.career.storedGear.some((g) => 'tool' in g && g.tool === hn.requiredTool);
            this.sandbox.pushEvent(`You need a ${UTILITY_TOOL_SHOP[hn.requiredTool].label} for this. ${stored ? 'Yours is in your Tool Locker.' : 'Order one on your laptop.'}`, 'alert');
            return;
          }
          const jammed = hn.jammerSupported && local.utilityBelt.jammer;
          this.activeHeist = {
            nodeId: hn.id,
            label: hn.name,
            progress: 0,
            durationSec: hn.durationSec,
            jammed,
          };
          this.sandbox.pushEvent(
            `STARTED ${hn.name.toUpperCase()} (${hn.durationSec}s)${jammed ? ' — ALARM JAMMED!' : ' — STAY CLOSE!'}`,
            'gold'
          );
          return;
        }
      }
    }

    // 7. Pick Up Nearest Loose Physical Item (on foot only!)
    // A loose wallet goes onto the dirty cash already in your hands, also when no slot is free (#380)
    const skipPickup = (i: ItemEntity) => this.skipPickup(local, i) || walledOff(local.pos, i.pos, this.solidColliders);
    const nearestLoose = this.nearestLoose(local);
    if (nearestLoose?.townLootId && this.looseLoot(local)) {
      this.sharedLoot.take(nearestLoose);
      return;
    }
    if (nearestLoose?.kind === 'cash_dirty' && this.mergeHeldCash(local, nearestLoose)) {
      if (emptyStash(this.career, nearestLoose)) saveCareerToStorage(this.career);
      return;
    }
    const picked = tryPickupNearestItem(local, this.items, 3.6, skipPickup);
    if (picked) {
      if (picked.bag) return this.openDuffel(local, picked);
      this.forgetPlacement(picked);
      this.sandbox.pushEvent(`Picked up ${picked.label}`, 'gold');
      if (emptyStash(this.career, picked)) saveCareerToStorage(this.career);
      return;
    }

    if (nearestLoose && !this.rideAlong.offer(local, this.carsInReach(local)) && !this.carsInReach(local).some((v) => !v.driverId && this.apart(local.pos, v.pos) < 4.2)) {
      this.sandbox.pushEvent(`Your hands are full. Drop something [G] to pick up the ${nearestLoose.label}.`, 'info');
      return;
    }

    // 7b. Chain a return freight load at the drop-off bay once not beside a vehicle (#732)
    const ret = this.returnLoadHere(local);
    if (ret && !this.nearBoardableVehicle(local)) {
      this.hideoutAcceptFreightJob(ret.offerIndex);
      return;
    }

    // 8. Unified [E] interact: enter nearby vehicle when on foot
    this.toggleLocalEnterExit(local);
  }

  /** Items in another room and hideout furniture that is set down can't be picked up with [E] */
  /** Takes something floating beside your boat into your hands. False with no hand free. */
  private liftAboard(local: AgentState, item: ItemEntity): boolean {
    if (item.kind === 'cash_dirty' && this.mergeHeldCash(local, item)) return true;
    if (!giveItemToAgent(local, item)) return false;
    local.activeSlot = local.slots.indexOf(item.id);
    this.sandbox.pushEvent(`Pulled ${item.label} out of the water`, 'success');
    return true;
  }

  private skipPickup(local: AgentState, i: ItemEntity): boolean {
    return !this.sameRoom(local, i.pos) || this.sharedLoot.busy(i) || Boolean((i.kind === 'laptop' || i.kind === 'cyber_bench' || i.printer || isEssential(i.kind) || i.kind === 'fleet_screen' || i.kind === 'tool_locker' || i.kind === 'key_rack' || i.kind === 'rat_pen' || isWallItem(i.kind)) && i.placedHideoutItemId);
  }

  private nearestLoose(local: AgentState, reach = 3.6): ItemEntity | undefined {
    if (local.vehicleId) return undefined;
    return this.items
      .filter((i) => !i.holderId && !i.inVehicleTrunkId && !i.consumed && (!cargoOwner(i) || cargoOwner(i) === local.id) && !this.skipPickup(local, i) && distXZ(local.pos, i.pos) < reach && Math.abs(local.pos.y - i.pos.y) < 2.2 && !walledOff(local.pos, i.pos, this.solidColliders))
      .sort((a, b) => distXZ(local.pos, a.pos) - distXZ(local.pos, b.pos))[0];
  }

  /** The nearest loose item, if you have a hand for it. Loose cash also joins cash you already hold. */
  private looseLoot(local: AgentState, reach?: number): ItemEntity | undefined {
    const item = this.nearestLoose(local, reach);
    const canHold = local.slots.includes(null) || (item?.kind === 'cash_dirty' && this.isHoldingKind(local, 'cash_dirty'));
    return canHold ? item : undefined;
  }

  /** Loot right in front of you with your hand empty: picked up before a trunk is opened or unloaded */
  private lootAtFeet(local: AgentState): ItemEntity | undefined {
    return getActiveItem(local, this.items) ? undefined : this.looseLoot(local, 1.6);
  }

  /** Leaves a car's trunk load on the ground where it stands. Returns how many items. */
  public unloadOntoGround(car: VehicleState): number {
    const load = this.items.filter((i) => i.inVehicleTrunkId === car.id && !i.consumed);
    load.forEach((item, n) => {
      const along = (n - (load.length - 1) / 2) * 0.9;
      item.inVehicleTrunkId = null;
      item.grounded = false;
      item.vel = { x: 0, y: 0, z: 0 };
      item.pos = { x: car.pos.x + Math.sin(car.yaw) * along, y: car.pos.y + 0.4, z: car.pos.z + Math.cos(car.yaw) * along };
    });
    car.trunkSlots = [];
    car.trunkOpen = false;
    return load.length;
  }

  /** The vehicles without a wall or a shut door in between. In one, nothing is in the way of getting out. */
  private carsInReach(local: AgentState): VehicleState[] {
    if (local.vehicleId) return this.vehicles;
    return this.vehicles.filter((v) => distXZ(local.pos, v.pos) < 12 && this.theirsToTake(v) && !carWalledOff(local.pos, v, this.solidColliders));
  }

  /** Not a friend's car on your hook, nor on a friend's hook unless it is your own */
  private theirsToTake(v: VehicleState): boolean {
    return !isGuest(v) && (!this.friendTows.holds(v) || v.ownerId === LOCAL_AGENT_ID);
  }

  private nearVehicleCabDoor(local: AgentState): VehicleState | null {
    if (local.vehicleId) return null;
    if (this.items.some((it) => it.category === 'bulk' && local.slots.includes(it.id))) return null;
    if (findNearestVehicleRearTrunk(local, this.carsInReach(local))) return null;
    let best: VehicleState | null = null;
    let bestD = 3.8;
    for (const v of this.carsInReach(local)) {
      if (v.driverId || v.impounded) continue;
      const d = this.apart(local.pos, v.pos);
      if (d < bestD && this.besideCab(local, v.pos)) {
        best = v;
        bestD = d;
      }
    }
    return best && !this.lootCloserThan(local, bestD) ? best : null;
  }

  private besideCab(local: AgentState, pos: { x: number; z: number }): boolean {
    const dx = pos.x - local.pos.x;
    const dz = pos.z - local.pos.z;
    const d = Math.hypot(dx, dz);
    const facing = d > 0.01 ? (dx * Math.sin(local.yaw) + dz * Math.cos(local.yaw)) / d : 1;
    return d < 2.6 || (d < 3.8 && facing > 0.35);
  }

  /** If a loose item is strictly closer than the car (and the player isn't right up against the cab), let pickup win. */
  private lootCloserThan(local: AgentState, carDistance: number): boolean {
    return this.items.some((it) => {
      if (it.holderId || it.inVehicleTrunkId || it.consumed) return false;
      const d = distXZ(local.pos, it.pos);
      return d < 2.2 && d + 0.4 < carDistance && Math.abs(local.pos.y - it.pos.y) < 2.0 && !walledOff(local.pos, it.pos, this.solidColliders);
    });
  }

  /** nearVehicleCabDoor, for a car a friend waits in. [F] reaches further. */
  private nearFriendsDoor(local: AgentState): boolean {
    const pos = this.rideAlong.offer(local, this.carsInReach(local));
    return !!pos && !this.items.some((it) => it.category === 'bulk' && local.slots.includes(it.id))
      && !findNearestVehicleRearTrunk(local, this.carsInReach(local)) && this.besideCab(local, pos) && !this.lootCloserThan(local, distXZ(local.pos, pos));
  }

  public exitOrEnter(local: AgentState) {
    const walls = [...this.solidColliders, ...buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds)];
    const cars = local.vehicleId ? this.carsInReach(local) : this.carsInReach(local).filter((v) => !this.custody.held(v, local));
    return tryToggleEnterExitVehicle(local, cars, this.items, this.city, walls);
  }

  /** [E] at a friend's vehicle takes a passenger seat; while riding it gets you out (#238) */
  private pressRide(local: AgentState): boolean {
    const walls = [...this.solidColliders, ...buildBridgeBarricadeColliders(this.city, this.career.blockedBridgeIds)];
    return this.rideAlong.press(local, this.carsInReach(local), this.items, walls);
  }

  /** A car in traffic you could take right now (#397). Freight in your arms rules it out, as with any cab. */
  private trafficToSteal(local: AgentState) {
    // only the game that runs the traffic can take a car out of it, for now (#764)
    if (!this.traffic || this.sharedTraffic.following || this.items.some((it) => it.category === 'bulk' && local.slots.includes(it.id))) return null;
    return trafficInReach(local, this.traffic.cars.filter((c) => c.health !== 0)); // not one shot until it stopped (#750)
  }

  /** Pull the driver out and take the wheel. Whoever sees it phones it in, and so does the driver once clear. */
  private stealFromTraffic(local: AgentState): boolean {
    const car = this.trafficToSteal(local), stolen = car && this.outOfTraffic(local, car);
    if (!stolen) return false;
    stolen.driverId = local.id;
    this.addCrimeHeat(1, 'You were seen stealing a car', 'witness');
    Object.assign(local, { vehicleId: stolen.id, insideBuildingId: null, pos: { ...stolen.pos }, yaw: stolen.yaw, aiming: false });
    const way = this.pinChopShop() ? 'pinned on your map' : 'way there: phone [P], Journal';
    this.sandbox.pushEvent(`You took the ${civilianCarName(stolen.archetype)}. The chop shop in the Outskirts pays $${chopPay(stolen).toLocaleString()} Clean Cash for it · ${way}`, 'gold');
    return true;
  }

  /** A slow car in traffic whose front or back the tow hook in your hands reaches (#865) */
  private trafficToHook(local: AgentState) {
    const car = this.towing.carrying(local, this.vehicles) && !this.towing.target(local, this.vehicles) && this.trafficToSteal(local);
    if (!car) return null;
    const half = VEHICLE_ARCHETYPES[trafficKind(car.id)].length / 2;
    const ends = [half, -half].map((m) => ({ x: car.pos.x + Math.sin(car.yaw) * m, z: car.pos.z + Math.cos(car.yaw) * m }));
    return ends.some((e) => Math.hypot(e.x - local.pos.x, e.z - local.pos.z) < HOOK_REACH) ? car : null;
  }

  /** Makes a car in traffic a real one that is yours by theft, with its driver out on the street */
  private outOfTraffic(local: AgentState, car: import('./traffic').TrafficFleet['cars'][number]): VehicleState | null {
    const kind = trafficKind(car.id), pos = { ...car.pos }, { yaw, health } = car;
    const people = this.population?.people.map((p) => p.pos) ?? [];
    const seen = (p: Vec3) => this.inPlayerView(local, p), friendSees = this.friendSees();
    if (!this.traffic!.replace(car, pos, [...this.vehicles.map((v) => v.pos), ...people], (p) => seen(p) || friendSees(p))) return null;
    const towed = carsToTow(this.vehicles.filter((v) => !this.towing.towedBy(v, this.vehicles)), this.items, local.pos, seen);
    this.vehicles = this.vehicles.filter((v) => !towed.includes(v));
    // a resumed session (#565) can bring back stolen cars from before the count started
    do this.carsStolen++; while (this.vehicles.some((v) => v.id === stolenCarId(this.carsStolen)));
    this.spawnVehicle({ id: stolenCarId(this.carsStolen), kind: 'street_car', archetype: kind, x: pos.x, z: pos.z, baseY: pos.y, yaw, label: `Stolen ${civilianCarName(kind)}` });
    const stolen = this.vehicles[this.vehicles.length - 1];
    Object.assign(stolen, { color: trafficPaint(car.id), isStolen: true, ownerId: local.id, health: health ?? stolen.maxHealth });
    // the driver's door is on the car's left, which is +x
    this.population?.throwOut({ x: pos.x + Math.cos(yaw) * 1.6, y: pos.y, z: pos.z - Math.sin(yaw) * 1.6 }, pos);
    return stolen;
  }

  /** Any non-personal (or stolen) road vehicle can be stripped at the chop shop */
  private canChop(v: VehicleState): boolean {
    const spec = VEHICLE_ARCHETYPES[v.archetype];
    return (v.isStolen || !v.isPersonalOwned) && !spec.air && !spec.water && !isGetawayCar(v);
  }

  /** Points the way to the chop shop, unless a job's pin or one of your own is up */
  private pinChopShop(): boolean {
    const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
    if (chop) this.career.pinnedWaypoint ??= { label: CHOP_PIN, x: chop.x, z: chop.z };
    return this.career.pinnedWaypoint?.label === CHOP_PIN;
  }

  public toggleLocalEnterExit(local: AgentState): void {
    if (this.pressRide(local)) return;
    const mine = this.nearVehicleCabDoor(local);
    if (mine && this.custody.held(mine, local)) {
      this.sandbox.pushEvent(`${KEYS_HELD}.`, 'alert');
      return;
    }
    const res = this.exitOrEnter(local);
    if (res.action === 'none' && this.stealFromTraffic(local)) return;
    if (res.action === 'entered' && res.vehicle) {
      if (this.savedFleet.get(res.vehicle.id) === res.vehicle) this.career.roadKey = res.vehicle.id;
      if (VEHICLE_ARCHETYPES[res.vehicle.archetype].air) {
        this.sandbox.pushEvent('Bush Plane — [W/S] throttle, [A/D] bank, [↑/↓]/Mouse pitch, [G] air-drop', 'info');
      } else {
        const hot = res.vehicle.isStolen && !isTrafficTheft(res.vehicle);
        this.sandbox.pushEvent(`Entered ${res.vehicle.label}${hot ? `. The chop shop in the Outskirts pays $${chopPay(res.vehicle).toLocaleString()} Clean Cash for it` : ''}`, 'info');
        if (res.vehicle.isStolen) this.pinChopShop();
      }
    } else if (res.action === 'exited') {
      this.sandbox.pushEvent('On foot — [E] interact/car/trunk/heist, [G] drop, hold [X] mask', 'info');
    } else if (res.action === 'locked') {
      const car = res.vehicle;
      if (car && !car.ownerId) {
        if (local.utilityBelt.lockpick) {
          this.locks.start(car.id, 'car', car.label, carLock(car.archetype), local.pos, car.pos, carLockSpot(local.pos, car, VEHICLE_ARCHETYPES[car.archetype].width, VEHICLE_PASSENGER_SEATS[car.archetype][0]?.localOffset ?? { y: 0.6, z: 0 }));
        } else {
          this.sandbox.pushEvent(`${car.label} is locked — get a Lockpick or smash the window with a Baseball Bat.`, 'alert');
        }
      } else {
        this.sandbox.pushEvent('Vehicle is locked!', 'alert');
      }
    } else if (res.action === 'impounded' && res.vehicle) {
      this.sandbox.pushEvent(`${res.vehicle.label} is impounded. Pay $${IMPOUND_FEE.toLocaleString()} ${IMPOUND_WHERE} to get it back.`, 'alert');
    } else if (res.action === 'no_landing' && this.wreckedBoat()) {
      this.liftFromWreck(local);
    } else if (res.action === 'no_landing') {
      this.sandbox.pushEvent(res.vehicle && VEHICLE_ARCHETYPES[res.vehicle.archetype].air
        ? 'Land first: you can only climb out on the ground.' : 'Pull up alongside a dock or the shore to step off.', 'info');
    } else if (res.action === 'bulk' && res.item) {
      this.sandbox.pushEvent(cabinRefusal(res.item, res.vehicle), 'alert');
    } else if (res.action === 'none') {
      const theirs = this.friendCars.prompt(local, this.roomSync.peers);
      if (theirs) this.sandbox.pushEvent(`${theirs}.`, 'info');
    }
  }

  /** [E] at a tow truck's winch or with its hook in hand. Someone else's car on the hook is a stolen one (#865). */
  private workWinch(local: AgentState): boolean {
    const inTraffic = this.trafficToHook(local);
    if (inTraffic && this.outOfTraffic(local, inTraffic)) {
      this.addCrimeHeat(1, 'You were seen hooking up someone else’s car', 'witness');
      this.pinChopShop();
    }
    const did = this.towing.press(local, this.vehicles, this.handsFull(local));
    if (!did) return false;
    if (did.news) this.sandbox.pushEvent(did.news.text, did.news.tone);
    if (this.towing.carrying(local, this.vehicles) && local.slots.includes(null)) local.activeSlot = local.slots.indexOf(null);
    const car = did.hooked;
    if (!car || car.isPersonalOwned || car.isStolen || car.ownerId === local.id || isGetawayCar(car)) return true;
    this.addCrimeHeat(1, 'You were seen hooking up someone else’s car', 'witness');
    if (car.driverId || car.archetype === 'police') return true;
    Object.assign(car, { isStolen: true, ownerId: local.id });
    if (this.canChop(car)) this.pinChopShop();
    return true;
  }

  /** No hand for the tow hook. A gun under your jacket doesn't count, nor does what you can put away. */
  private handsFull(a: AgentState): boolean {
    const held = getActiveItem(a, this.items);
    return (held !== null && !a.slots.includes(null) && !(isGun(held.kind) && !a.masked)) || handsBusy(a)
      || this.items.some((it) => it.category === 'bulk' && a.slots.includes(it.id));
  }

  /** The car the Chop Shop would take off you here: the one you drive, or the one on your tow truck */
  private forChopShop(local: AgentState): VehicleState | null {
    const lv = this.getLocalVehicle();
    const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
    if (!lv || !chop || lv.driverId !== local.id) return null;
    const near = (v: VehicleState) => this.apart(v.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2;
    const load = this.towing.load(lv, this.vehicles)?.car;
    if (load && !load.driverId && this.canChop(load) && (near(load) || near(lv))) return load;
    return this.canChop(lv) && near(lv) ? lv : null;
  }

  /** The boat you're sitting in, if it's wrecked: it can't sail, recover or reach a landing (#480) */
  private wreckedBoat(): VehicleState | null {
    const v = this.getLocalVehicle();
    return v?.disabled && VEHICLE_ARCHETYPES[v.archetype].water ? v : null;
  }

  private liftFromWreck(local: AgentState): void {
    const boat = this.wreckedBoat();
    if (boat && liftAshore(local, boat, this.city, this.solidColliders)) {
      this.sandbox.pushEvent(`A passing fisherman takes you ashore. ${boat.label} is wrecked.`, 'info');
    }
  }

  private towWreckedPlane(): void {
    const plane = this.getLocalVehicle();
    if (!plane || !isWreckedPlane(plane)) return;
    const { msg, repaired } = towPlaneHome(this.city, plane, REPAIR_FULL_COST, () => payClean(this.career, REPAIR_FULL_COST) !== null);
    this.sandbox.pushEvent(msg, repaired ? 'success' : 'alert');
    if (repaired) saveCareerToStorage(this.career);
  }

  private stepActiveHeist(local: AgentState, dt: number): void {
    if (!this.activeHeist) return;
    const node = this.city.heistNodes.find((n) => n.id === this.activeHeist!.nodeId);
    if (!node || local.vehicleId || Math.abs(local.pos.y - node.baseY) >= 2 || distXZ(local.pos, { x: node.x, y: node.baseY, z: node.z }) > 6.0) {
      this.sandbox.pushEvent('Heist interrupted—moved too far from target!', 'alert');
      this.activeHeist = null;
      return;
    }

    this.activeHeist.progress += dt / this.activeHeist.durationSec;
    if (this.activeHeist.progress < 1) return;

    // Heist Complete! Spawn physical loot!
    const freeHand = local.slots.indexOf(null);
    if (node.rewardKind === 'vault_duffel') {
      const duffel = createItem('vault_duffel', { x: node.x, y: node.baseY + 0.5, z: node.z });
      duffel.value = node.rewardValue;
      this.items.push(duffel);
      this.sharedLoot.claim(duffel);
      if (!giveItemToAgent(local, duffel)) duffel.pos = { x: local.pos.x, y: 0.4, z: local.pos.z };
      this.sandbox.pushEvent(duffel.holderId
        ? 'BANK VAULT CRACKED! Grabbed HEAVY BULK Gold Duffel—load it into a pickup, van or truck!'
        : 'BANK VAULT CRACKED! Your hands are full: the Gold Duffel is at your feet.', 'success');
    } else {
      const crate = createItem('cyber_stash', { x: node.x, y: node.baseY + 0.5, z: node.z });
      crate.value = node.rewardValue;
      this.items.push(crate);
      this.sharedLoot.claim(crate);
      const carried = giveItemToAgent(local, crate);
      if (!carried) crate.pos = { x: local.pos.x, y: 0.4, z: local.pos.z };
      const vaultDoor = this.doors.find((d) => d.def.id === LAB_VAULT_DOOR);
      if (vaultDoor && node.id === 'heist_synchem_lab') {
        pressDoor(vaultDoor, HEIST_LOCKDOWN_SEC);
        this.roomSync.sendDoorPressed(LAB_VAULT_DOOR, HEIST_LOCKDOWN_SEC);
      }
      this.sandbox.pushEvent(carried
        ? 'LAB VAULT BREACHED! Acquired high-value Tech Stash Crate!'
        : 'LAB VAULT BREACHED! Your hands are full: the Tech Stash Crate is at your feet.', 'success');
    }

    // The loot is what you hold now, like anything you pick up: [E] at a trunk must load it, not your gun
    if (freeHand >= 0) local.activeSlot = freeHand;
    else this.items[this.items.length - 1].grounded = false; // no hand for it: it falls to the floor
    const heatAdd = this.activeHeist.jammed ? Math.max(1, node.heatGain - 1) : node.heatGain;
    const mem = recordScoreMemory(this.career.notoriety, node.rewardValue, node.name, this.career.day);
    this.career.notoriety = this.activeHeist.jammed && node.id === 'heist_bank_vault' ? recordCleanTake(mem.next, 'bank', node.rewardValue) : mem.next;
    if (mem.dispatch) this.carRadio.queueSting(mem.dispatch);
    this.addCrimeHeat(heatAdd, this.activeHeist.jammed ? `${node.name} hit, alarm jammed` : `${node.name} alarm triggered!`);
    this.sharedHeists.finish(node.id);
    saveCareerToStorage(this.career);
    this.activeHeist = null;
  }

  // Use the actual chassis contact before separation moves the player beyond the bumper.
  private policeRam(local: AgentState, v: VehicleState): void {
    const speed = Math.abs(v.speed);
    if (this.policeRamCooldownSec > 0 || this.career.heat < HEAT.chase || !v.driverId || v.disabled || speed <= 5.5) return;
    const d = distXZ(v.pos, local.pos);
    const nx = d > 1e-4 ? (local.pos.x - v.pos.x) / d : Math.sin(v.yaw);
    const nz = d > 1e-4 ? (local.pos.z - v.pos.z) / d : Math.cos(v.yaw);
    const push = Math.min(14, 6 + speed * 0.6);
    local.vel.x = nx * push;
    local.vel.z = nz * push;
    local.vel.y = 4.2;
    local.grounded = false;
    const dmg = Math.round(Math.min(22, Math.max(12, speed * 1.1)));
    local.health = Math.max(0, local.health - dmg);
    this.policeRamCooldownSec = 1.4;
    this.sandbox.pushEvent(`RAMMED BY POLICE (-${dmg} HP)`, 'alert');
    if (local.health <= 0) this.injure(local, 'police', { from: v.pos });
  }

  private stepPoliceDetectionAndBust(local: AgentState, inOutskirts: boolean, dt: number): void {
    if (this.career.heat > this.peakHeat) this.peakHeat = this.career.heat;
    else if (this.career.heat === 0) {
      if (this.peakHeat >= 2) {
        const mem = recordHeatEscape(this.career.notoriety, this.peakHeat, this.career.day);
        this.career.notoriety = mem.next;
        if (mem.dispatch) this.carRadio.queueSting(mem.dispatch);
        saveCareerToStorage(this.career);
      }
      this.peakHeat = 0;
    }
    if (inOutskirts || this.career.critical) { // on the ground only the cuffs count (critical.ts)
      this.career.bustedTimer = 0;
      return;
    }

    const policeUnits = this.agents.filter((a) => a.isPolice && a.alive);
    let closeCop = false;

    if (this.career.heat >= HEAT.chase) {
      closeCop = policeUnits.some((cop) => distXZ(local.pos, cop.pos) < 7.2 && this.canReach(cop, local));
    }

    const lv = this.getLocalVehicle();
    const speed = lv ? Math.abs(lv.speed) : Math.hypot(local.vel.x, local.vel.z);

    if (this.career.heat >= HEAT.chase && closeCop && speed < 3.5) {
      this.career.bustedTimer += dt;
      if (this.career.bustedTimer >= 3.5) {
        this.triggerBusted(local);
      }
    } else {
      this.career.bustedTimer = Math.max(0, this.career.bustedTimer - dt * 1.5);
    }
  }

  /** Nothing else here wants [E] more than the trash does */
  private atDumpster(local: AgentState): boolean {
    return this.dumpsters.near(local) !== null && !this.screens.open && !this.knockdown.down && !this.custody.locked && !this.career.critical && this.promptBesideTrash(local) === null;
  }

  /** A jammer keeps calls from here off the air (#24) */
  private callBlocked(at: Vec3): boolean {
    return [this.robbery, ...this.vaults.all].filter((v) => v.blockCall(at)).length > 0;
  }

  /** What blocks a look across town: buildings, ramps, floors and shut doors */
  public sightWorld(): RayWorld {
    return { colliders: [...this.shotColliders, ...this.doorColliders], ramps: this.city.ramps, tunnels: this.city.tunnels, vehicles: [], agents: [], ignoreAgentId: null };
  }

  /** No wall, floor or closed door between an officer and you, so an arrest can't happen through one (#485) */
  private canReach(cop: AgentState, local: AgentState): boolean {
    const from = { x: cop.pos.x, y: cop.pos.y + 1.2, z: cop.pos.z };
    const d = { x: local.pos.x - from.x, y: local.pos.y + 1.2 - from.y, z: local.pos.z - from.z };
    const dist = Math.hypot(d.x, d.y, d.z);
    if (dist < 0.5) return true;
    return castRay(this.sightWorld(), from, { x: d.x / dist, y: d.y / dist, z: d.z / dist }, dist).kind === 'none';
  }

  /** The jammer holding nearest to you, for the map */
  public get jamZone(): { x: number; z: number; radius: number } | null {
    const me = this.getLocalAgent().pos;
    const on = [this.robbery, ...this.vaults.all].flatMap(({ state: { alarm } }) => (alarm.jam && jamOn(alarm) ? [alarm.jam.pos] : []));
    const [at] = on.sort((a, b) => distXZ(a, me) - distXZ(b, me));
    return at ? { x: at.x, z: at.z, radius: JAMMER_RADIUS } : null;
  }

  /** Your Cyber Bench, while you are in the room with it */
  public get benchNear(): CareerEconomyState['placedHideoutItems'][number] | undefined {
    const me = this.getLocalAgent();
    return this.career.placedHideoutItems.find((p) => p.kind === 'cyber_bench' && p.hideoutId === me.insideBuildingId && distXZ(me.pos, p) < 20);
  }

  private openBench(me: AgentState, id: string): void {
    const c = this.career, placed = c.placedHideoutItems.find((p) => p.id === id);
    if (!placed) return;
    this.benchHands.open({
      id, at: placed, career: c,
      has: (tool) => (me.utilityBelt[tool] || c.storedGear.some((g) => 'tool' in g && g.tool === tool)) && !(tool === 'drill' && (this.robbery.drillOut || this.vaults.drillOut)),
      ok: () => c.placedHideoutItems.includes(placed) && !me.vehicleId,
      done: (text) => {
        this.sandbox.pushEvent(text, 'success');
        saveCareerToStorage(c);
      },
      pack: () => {
        this.items = this.items.filter((i) => i.placedHideoutItemId !== id);
        c.placedHideoutItems = c.placedHideoutItems.filter((p) => p !== placed);
        c.placeableInventory.push({ id, kind: placed.kind, value: placed.value });
        saveCareerToStorage(c);
        this.sandbox.pushEvent('Workbench packed up. Place it again from your laptop.', 'info');
      },
    }, me);
  }

  /** A part goes with the tool it is fitted in (#24) */
  private loseFitted(tool: UtilityToolId): void {
    const part = (tool === 'drill' || tool === 'jammer') && losePart(this.career, tool);
    if (part) this.sandbox.pushEvent(`The ${PARTS[part].label} in your ${UTILITY_TOOL_SHOP[tool].label} went with it.`, 'alert');
  }

  private illegalTools(local: AgentState) {
    return (['keycard', 'jammer', 'drill'] as const).filter(tool => local.utilityBelt[tool]);
  }

  private advanceStop(local: AgentState, dt: number): void {
    const stop = this.policeStop!;
    if (this.career.heat || !local.alive) {
      this.policeStop = null;
      return;
    }
    const car = this.getLocalVehicle();
    const speed = car ? Math.abs(car.speed) : Math.hypot(local.vel.x, local.vel.z);
    if (!stop.anchor && speed <= 0.8) stop.anchor = { ...local.pos };
    // No busts in the Outskirts, also when the stop began just outside: whoever pulls over there is let go.
    // Driving on is still running from the police (#639).
    if (stop.anchor && isInOutskirts(this.city, local.pos.z)) {
      this.policeStop = null;
      return;
    }
    if (!stop.anchor) stop.pullOverSec -= dt;
    const ran = stop.anchor ? distXZ(local.pos, stop.anchor) > 2 || Math.abs(local.pos.y - stop.anchor.y) > 2
      : stop.pullOverSec <= 0;
    if (ran || local.masked || local.vehicleId !== stop.carId) {
      this.policeStop = null;
      this.addHeat(1, 'Fled a police stop!');
      return;
    }
    if (!stop.anchor) return;
    stop.progress += dt * stop.rate / 5;
    if (stop.progress < 1 - 1e-8) return;
    this.policeStop = null;
    this.nextStopCheck = this.elapsedSec + 20;
    const ids = [...local.slots, ...(local.packed ?? []).map(p => p.id), ...(car?.trunkSlots ?? [])];
    const illicit = this.items.filter(i => ids.includes(i.id) && !i.consumed && isIllicit(i.kind));
    const tucked = car ? tuckedIn(car) : [];
    const hidden = illicit.filter(i => tucked.includes(i.id));
    // whatever lies in the open has them search the whole car, hidden space and all (#954)
    if (this.career.dirtyCash > 0 || this.illegalTools(local).length || illicit.length > hidden.length) this.triggerBusted(local);
    else if (!hidden.length) this.sandbox.pushEvent('Search clear. Free to go.', 'success');
    else if (this.stopRoll() < HIDDEN_SPACE.found) this.triggerBusted(local);
    else this.sandbox.pushEvent('They missed the hidden space. Free to go.', 'success');
  }

  private triggerBusted(local: AgentState): void {
    if (this.custody.locked) { // already behind bars
      local.health = 100;
      return;
    }
    let parcel: string | null = null;
    this.policeStop = null;
    this.nextStopCheck = this.elapsedSec + 60; // they have only just searched you
    const caughtAt = { ...local.pos };
    this.career.critical = undefined;
    this.knockdown.stand(local); // or the body on the road would pull you back to it (#719)
    // #44 (ADR-015): confiscate only Illicit Goods on you and in your car; legit job cargo stays and the job carries on
    const seized: ItemKind[] = [];
    const salvage: ItemEntity[] = [];
    const jobCargo: ItemKind[] = [];
    let seizedBundles = 0;
    const seize = (id: string | null): boolean => {
      const it = id ? this.items.find((x) => x.id === id) : undefined;
      if (!it || !isIllicit(it.kind)) return false;
      it.consumed = true;
      it.holderId = null;
      it.inVehicleTrunkId = null;
      if (isParcel(it)) {
        parcel = it.label;
        return true;
      }
      seized.push(it.kind);
      if (it.kind === 'cash_dirty') seizedBundles += it.value;
      else if (canRecover(it) && salvage.length < DUFFEL_GOODS) salvage.push(it);
      else jobCargo.push(it.kind);
      return true;
    };
    const kept: ItemKind[] = [];
    const keep = (id: string | null) => {
      const it = id ? this.items.find((x) => x.id === id) : undefined;
      if (it) kept.push(it.kind);
    };
    const car: string[] = [];
    const searchTrunk = (v: VehicleState): void => {
      if (this.items.some((i) => tuckedIn(v).includes(i.id) && !i.consumed && isIllicit(i.kind))) car.push(`${v.label}: they found the hidden space.`);
      v.trunkSlots = v.trunkSlots.filter((tid) => !seize(tid));
      v.trunkSlots.forEach(keep);
    };
    for (let i = 0; i < local.slots.length; i++) {
      if (seize(local.slots[i])) local.slots[i] = null;
      else keep(local.slots[i]);
    }
    const lv = this.getLocalVehicle();
    local.packed = local.packed?.filter(p => {
      if (seize(p.id)) return false;
      keep(p.id);
      return true;
    });
    const own = (v: VehicleState) => v.isPersonalOwned && v.ownerId === local.id && !v.isStolen;
    // yours is impounded when you were in it, or left it within reach of where you were caught after driving it while
    // wanted. Any other car of yours stays where it is, and nobody looks in its trunk.
    const impounded = this.vehicles.filter((v) => own(v) && !v.impounded
      && (v === lv || (this.career.crimeCarIds?.includes(v.id) && distXZ(caughtAt, v.pos) <= SEARCH_M)));
    if (lv) {
      if (!impounded.includes(lv)) searchTrunk(lv);
      Object.assign(lv, { driverId: null, vel: { x: 0, y: 0, z: 0 }, speed: 0, trunkOpen: false });
      if (!own(lv)) {
        car.push(`${lv.label}: not yours, so the police took it.`);
        this.policeTake(lv);
      }
    }
    for (const v of impounded) {
      searchTrunk(v);
      this.parkInImpoundLot(v);
      if (!this.career.impoundedVehicleIds.includes(v.id)) this.career.impoundedVehicleIds.push(v.id);
      car.push(`${v.label}: impounded. Get it back for $${IMPOUND_FEE.toLocaleString()} at the window outside this precinct.`);
    }
    this.career.crimeCarIds = [];
    local.vehicleId = null; // a passenger is taken out of the friend's car (#238)
    // the one you drove last, if they left it alone
    const boat = this.dockBoatToTown();
    const left = this.vehicles.filter((v) => own(v) && !v.impounded && v !== boat && (v.id === this.lastOwnCarId || distXZ(caughtAt, v.pos) <= SEARCH_M))
      .sort((a, b) => Number(b.id === this.lastOwnCarId) - Number(a.id === this.lastOwnCarId) || distXZ(caughtAt, a.pos) - distXZ(caughtAt, b.pos))[0];
    if (left) car.push(`${left.label}: left where you parked it.`);
    if (boat) car.push(`${boat.label}: waiting for you at the ${TOWN_BERTHS}.`);

    if (parcel) this.storeParcel.clear(); // seized with what was in it
    const dirtyTaken = this.career.dirtyCash + seizedBundles; // all of it, bundles too
    this.career.dirtyCash = 0;
    const tool = toolToSeize(this.illegalTools(local));
    if (tool) {
      local.utilityBelt[tool] = false;
      this.loseFitted(tool);
    }
    const exposure = seized.reduce((sum, kind) =>
      sum + Math.max(1, Math.ceil((ITEM_TEMPLATES[kind].bustFine ?? 0) / 1000)), (tool ? 1 : 0) + (dirtyTaken > 0 && !seizedBundles ? 1 : 0));
    if (exposure) raiseExposure(this.career, exposure);
    const bond = bondFor(bustFine(this.career.heat, seized));
    this.career.heat = 0;
    this.peakHeat = 0;
    this.career.bustedTimer = 0;
    this.syncBridges();
    local.masked = false;
    local.maskUp = undefined;
    local.reload = undefined;
    local.aiming = false;
    this.activeHeist = null;
    this.career.maskOn = false;

    const ground = { city: this.city, colliders: this.solidColliders, vehicles: this.vehicles };
    if (impounded.length) {
      const { x, z } = resolveCityPlacementVec3(this.city, 'impound_counter');
      this.setPinnedWaypoint({ label: `IMPOUND · Pay $${IMPOUND_FEE.toLocaleString()} for ${impounded[0].label}`, x, z });
    }
    if (salvage.length) this.leaveDuffel(local, salvage, duffelSpot(ground, caughtAt));
    if (left && !this.career.pinnedWaypoint) this.setPinnedWaypoint({ label: left.label, x: left.pos.x, z: left.pos.z });
    this.quickCab.cab = null;
    this.custody.arrest(local, bond, caughtAt);
    // cash, goods, the duffel and the cell change in one save
    saveCareerToStorage(this.career);

    this.bust = {
      seq: (this.bust?.seq ?? 0) + 1, atSec: this.elapsedSec, dirtyTaken, bond,
      lost: [...(tool ? [UTILITY_TOOL_SHOP[tool].label] : []), ...(parcel ? [parcel] : []), ...(jobCargo.length ? [goodsText(jobCargo)] : [])],
      recoverable: goodsText(salvage.map((i) => i.kind)), kept: goodsText(kept), car: car.join(' ') || null,
    };
    this.sandbox.pushEvent(bustLine(this.bust), 'alert');
  }

  private leaveDuffel(local: AgentState, goods: ItemEntity[], pos: Vec3): void {
    const duffel = packDuffel(goods, pos, { id: this.roomSync.peerId, name: local.name });
    this.items.push(duffel);
    this.sharedLoot.claim(duffel);
    if (!this.career.pinnedWaypoint) this.setPinnedWaypoint({ label: DUFFEL_PIN, x: pos.x, z: pos.z });
    if (this.roomSync.lootLine === 'open') this.roomSync.sendNews(`${local.name} got busted. Their goods are in a duffel on your map for ${clockText(DUFFEL_SEC)}.`);
  }

  /** On the crew server's ground the name says whose it was; anything else in this game is yours */
  private ownsDuffel(item: ItemEntity): boolean {
    return !item.townLootId || item.bag?.by === this.roomSync.peerId;
  }

  private seizedGoods(local: AgentState): SimSnapshot['seizedGoods'] {
    return this.items.flatMap((i) => (i.bag && !i.consumed
      ? [{ mine: this.ownsDuffel(i), name: i.bag.byName, leftSec: i.bag.leftSec, pos: i.pos, away: distXZ(i.pos, local.pos) }] : []))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || a.leftSec - b.leftSec);
  }

  private stepSeizedGoods(local: AgentState, dt: number): void {
    this.quickCab.step(dt, local);
    for (const item of stepDuffels(this.items, dt, (i) => this.sharedLoot.busy(i))) {
      if (this.ownsDuffel(item)) this.sandbox.pushEvent('Too late: the police came back for your seized goods.', 'alert');
    }
    const pin = this.career.pinnedWaypoint;
    if (pin?.label === DUFFEL_PIN && !this.items.some((i) => i.bag && !i.consumed && distXZ(i.pos, { x: pin.x, y: 0, z: pin.z }) < 3)) this.career.pinnedWaypoint = null;
  }

  private openDuffel(local: AgentState, item: ItemEntity): void {
    const mine = item.bag?.by === this.roomSync.peerId || !item.townLootId && this.roomSync.lootLine === null;
    const { inHand, atFeet } = unpackDuffel(item, local, this.items, (i) => this.sharedLoot.claim(i));
    // in one save: the duffel is gone and the goods are yours
    saveCareerToStorage(this.career);
    this.sandbox.pushEvent(`${mine ? 'Got your goods back' : `Saved ${item.bag?.byName}'s goods`}: ${goodsText([...inHand, ...atFeet])}${atFeet.length ? ` · Hands full, at your feet: ${goodsText(atFeet)}` : ''}`, 'gold');
  }

  private cabPrompt(local: AgentState): string | null {
    const held = getActiveItem(local, this.items);
    if (!this.quickCab.inReach(local)) return null;
    return held?.category === 'bulk' ? `The ${ITEM_TEMPLATES[held.kind].shortLabel ?? held.label} won't fit in the cab` : this.quickCab.prompt(local, this.career.heat, cleanFunds(this.career));
  }

  private takeCab(local: AgentState): void {
    if (!this.cabPrompt(local)?.startsWith('[E]')) return;
    const fare = this.quickCab.ride(local, this.career);
    if (fare === null) return;
    saveCareerToStorage(this.career);
    const where = getDistrictAt(this.city, local.pos.x, local.pos.z);
    this.sandbox.pushEvent(`Cab to ${where}: ${fare ? `$${fare} Clean` : 'the driver let you off the fare'}. You were caught close by.`, 'success');
  }

  private downedFriend(local: AgentState): PeerStatePacket | null {
    return downedFriendInReach(local, this.roomSync.peers.values(), (p) => this.sameRoom(local, p.pos));
  }

  private friendBeside(local: AgentState): PeerStatePacket | null {
    return friendInReach(local, this.roomSync.peers.values(), (p) => this.sameRoom(local, p.pos));
  }

  /** You wake up in town. If your island's own boat is wrecked or still over there, it comes to the boathouses, fit to sail, or you had no way home. */
  private dockBoatToTown(): VehicleState | null {
    const spawnId = `spawn_${homeDock(this.career)}_boat`;
    const boat = this.vehicles.find((v) => v.id === spawnId);
    const mooring = this.city.spawns.find((s) => s.id === spawnId);
    if (!boat || !mooring || boat.driverId || boat.impounded || (!boat.disabled && distXZ(boat.pos, { x: mooring.x, y: 0, z: mooring.z }) >= 12)) return null;
    this.berthInTown(boat);
    return boat;
  }

  /** A boat can't sail out of the impound lot: once its fee is paid it lies at a berth */
  public floatReleasedBoat(boat: VehicleState): void {
    if (!VEHICLE_ARCHETYPES[boat.archetype].water) return;
    this.berthInTown(boat);
    this.sandbox.pushEvent(`${boat.label} is at the ${TOWN_BERTHS}.`, 'info');
  }

  private berthInTown(boat: VehicleState): void {
    const site = this.city.sites.find((s) => s.id === this.city.placements.marsh_boathouse_boat_1.siteId)!;
    const berths = Object.entries(site.nodes).filter(([id]) => id.startsWith('boat_berth_')).map(([, n]) => n);
    const spot = berths.find((n) => !this.vehicles.some((v) => v !== boat && Math.hypot(v.pos.x - n.x, v.pos.z - n.z) < 6)) ?? berths[0];
    const pos = { x: spot.x, y: this.city.waterY, z: spot.z };
    Object.assign(boat, {
      pos, vel: { x: 0, y: 0, z: 0 }, yaw: spot.yaw, speed: 0, lastSafePos: { ...pos }, lastSafeYaw: spot.yaw,
      health: boat.disabled ? boat.maxHealth : boat.health, disabled: false,
    });
  }

  /** A car that isn't yours: one out of traffic is gone, any other stands where it started. What was in it is left on the ground. */
  private policeTake(car: VehicleState): void {
    this.unloadOntoGround(car);
    const start = this.city.spawns.find((s) => s.id === car.id);
    if (isTrafficTheft(car)) this.vehicles = this.vehicles.filter((v) => v !== car);
    else if (start && !this.vehicles.some((v) => v !== car && Math.hypot(v.pos.x - start.x, v.pos.z - start.z) < 5)) {
      Object.assign(car, { pos: { x: start.x, y: start.baseY, z: start.z }, yaw: start.yaw });
    }
  }

  private lastOwnCarId: string | null = null;
  /** Remembers which of your cars you drove last, and which you drove while the police were after you */
  private noteCrimeCar(): void {
    const { career } = this;
    const wanted = career.heat > 0 || this.activeHeist !== null;
    if (!wanted && career.crimeCarIds?.length) career.crimeCarIds = [];
    const car = this.getLocalVehicle();
    if (!car?.isPersonalOwned || car.isStolen) return;
    this.lastOwnCarId = car.id;
    if (wanted && !career.crimeCarIds?.includes(car.id)) career.crimeCarIds = [...(career.crimeCarIds ?? []), car.id];
  }

  /** On your feet with nothing in the hand you use: only then is [F] for cash (#778) */
  private freeToGiveCash(local: AgentState): boolean {
    return !local.vehicleId && !this.rideAlong.ride && !this.knockdown.down && !getActiveItem(local, this.items);
  }

  /** [F]: what you hold goes to whoever is close; with an empty hand beside a friend it opens the cash prompt (#778) */
  private handleGive(local: AgentState): void {
    if (local.vehicleId || this.rideAlong.ride) return;
    // a friend comes first: what a gang's driver is given is gone for good
    const friend = this.friendBeside(local);
    if (friend && !friend.inVehicle && !friend.riding && this.freeToGiveCash(local)) return this.cashGifts.open(friend);
    if (friend) {
      const { text, given, news } = handOver(local, friend, this.items, this.sharedLoot);
      if (news) this.roomSync.sendNews(news);
      this.sandbox.pushEvent(text, given ? 'gold' : 'info');
      return;
    }
    let nearest: AgentState | null = null;
    let bestD = 6.2;
    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver || a.botHostileToLocal) continue;
      const d = distXZ(local.pos, a.pos);
      if (d < bestD && Math.abs(local.pos.y - a.pos.y) < 2.5) {
        bestD = d;
        nearest = a;
      }
    }

    if (!nearest) {
      this.sandbox.pushEvent('Move closer to an agent to hand off an item.', 'info');
      return;
    }

    const res = handOffActiveItem(local, nearest, this.items);
    if (res.ok && res.item) {
      this.sandbox.pushEvent(`Handed ${res.item.label} to ${nearest.name}`, 'gold');
    } else if (res.reason) {
      this.sandbox.pushEvent(res.reason, 'info');
    }
  }

  private shortcutLookSec = 0;
  /** Secret shortcuts go on your map when you, or a friend in town, get close; a friend's pin on one does it too (#803) */
  private tickShortcuts(local: AgentState): void {
    if (this.elapsedSec < this.shortcutLookSec) return;
    this.shortcutLookSec = this.elapsedSec + 0.2;
    const peers = [...this.roomSync.peers.values()];
    const found = findShortcuts(this.city, this.career.foundShortcutIds ?? [], [local.pos, ...peers.map((p) => p.pos)], peers.flatMap((p) => p.pin ?? []));
    if (!found.length) return;
    (this.career.foundShortcutIds ??= []).push(...found.map((s) => s.id));
    saveCareerToStorage(this.career);
    const named = found.filter((s) => s.name);
    for (const s of named) this.sandbox.pushEvent(`SHORTCUT FOUND: ${s.name} is on your map`, 'gold');
    if (named.length) this.pendingSfx.push('smooth_chime');
  }

  private checkZonesAndDeliveries(local: AgentState, dt: number): void {
    restock(this.career, this.city, this.items); // also after a resumed session (#565), which doesn't bring drops back
    // Secret rooftop triggers
    for (const st of this.city.secretTriggers) {
      if (this.career.paidSecretIds?.includes(st.id)) continue;
      if (distXZ(local.pos, { x: st.x, y: st.baseY, z: st.z }) < st.radius && Math.abs(local.pos.y - st.baseY) < 2.2) {
        (this.career.paidSecretIds ??= []).push(st.id);
        this.sandbox.stunts.discoveredSecrets.add(st.id);
        this.career.dirtyCash += st.rewardCash;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`SECRET ROUTE DISCOVERED: ${st.name}! +$${st.rewardCash.toLocaleString()} Dirty Cash!`, 'gold');
      }
    }

    this.tickShortcuts(local);

    // A smuggling run (#256): each crate carried onto the island drop's pad is paid in Dirty Cash
    const plane = this.getLocalVehicle();
    if (plane && !plane.grounded && VEHICLE_ARCHETYPES[plane.archetype].air) pinRunInTheAir(this.city, this.career);
    this.tickSmuggleRun(local);
    this.tickAirDrops();
    this.tickSmuggleHazards(local, dt);

    this.stepFreight(local, dt);
    if (chopPinDone(this.career.pinnedWaypoint, local, this.vehicles)) this.career.pinnedWaypoint = null;

    // Bank Vault / Outskirts Hideout Bulk Gold Duffel dropoff!
    const atHome = local.insideBuildingId !== null && this.isOwnedHideout(local.insideBuildingId);
    if (atHome || local.insideBuildingId === this.city.placements.hideout?.siteId) {
      const lv = this.getLocalVehicle();
      const paysHere = (it?: ItemEntity) => it?.heistLoot ? true : it?.kind === 'vault_duffel' ? local.insideBuildingId === this.city.placements.hideout?.siteId : it?.kind === 'jewelry_bag' && atHome;
      const loot = (it: ItemEntity) => (it.heistLoot ? it.label.split(' · ')[0].toUpperCase() : it.kind === 'jewelry_bag' ? 'JEWELRY BAG' : 'BANK VAULT DUFFEL');
      const duffelsInHand = local.slots.filter((sid) => sid && paysHere(this.items.find((i) => i.id === sid)));
      for (const sid of duffelsInHand) {
        const it = this.items.find((i) => i.id === sid)!;
        local.slots[local.slots.indexOf(sid)] = null;
        it.consumed = true;
        const { value, note } = this.vaults.cashIn(it) ?? { value: it.value, note: '' };
        this.career.dirtyCash += value;
        saveCareerToStorage(this.career);
        this.sandbox.pushEvent(`EXTRACTED ${loot(it)} TO HIDEOUT! +$${value.toLocaleString()} Dirty Cash!${note}`, 'success');
      }
      if (lv) {
        for (let i = lv.trunkSlots.length - 1; i >= 0; i--) {
          const it = this.items.find((x) => x.id === lv.trunkSlots[i]);
          if (it && paysHere(it)) {
            lv.trunkSlots.splice(i, 1);
            it.consumed = true;
            const { value, note } = this.vaults.cashIn(it) ?? { value: it.value, note: '' };
            this.career.dirtyCash += value;
            saveCareerToStorage(this.career);
            this.sandbox.pushEvent(`UNLOADED ${loot(it)} AT HIDEOUT! +$${value.toLocaleString()} Dirty Cash!${note}`, 'success');
          }
        }
      }
    }
  }

  /** How far from the drop-off ring a parked van can stand and still be unloaded on foot (#72) */
  private static readonly UNLOAD_REACH = 8;

  private readonly coolerKnocks = new KnockMeter();
  private readonly lootAdvice = new LootAdvice();
  private pendingReturnLoad: { offerIndex: number; dropNodeId: string; expiresAtSec: number } | null = null;

  /** The return load on offer while you're still at the bay you delivered to, on foot or at the wheel */
  private returnLoadHere(local: AgentState): { offerIndex: number; dropNodeId: string; expiresAtSec: number } | null {
    if (!this.pendingReturnLoad || this.career.activeFreightJob) return null;
    if (this.elapsedSec > this.pendingReturnLoad.expiresAtSec) return null;
    const node = this.city.freightNodes.find((n) => n.id === this.pendingReturnLoad!.dropNodeId);
    if (!node || this.apart(local.pos, { x: node.x, y: node.baseY, z: node.z }) >= node.radius + 14) return null;
    return this.pendingReturnLoad;
  }

  private nearBoardableVehicle(local: AgentState): boolean {
    if (local.vehicleId) return true;
    return Boolean(
      findNearestVehicleRearTrunk(local, this.carsInReach(local)) ||
      this.nearVehicleCabDoor(local) ||
      this.nearFriendsDoor(local) ||
      this.rideAlong.offer(local, this.carsInReach(local)) ||
      this.carsInReach(local).some((v) => !v.driverId && this.apart(local.pos, v.pos) < 4.4)
    );
  }

  private pendingSfx: string[] = [];
  private freightLastIntegrity: Map<string, number> = new Map();
  /** Pallets the player was told about: carried by hand, they wear */
  private palletsWorn = new Set<string>();
  private lastSpotterPinKey = '';

  /** Queues a one-shot sound for a job module, such as a taxi fare or a street order (#792) */
  public cue(id: string): void {
    this.pendingSfx.push(id);
  }

  /** The rush past traffic, parked cars, friends and posts, for the driver and for who rides along (#805) */
  private stepNearMiss(own: VehicleState | null | undefined, touching: boolean, dt: number): void {
    const { ride, car } = this.rideAlong, v = own ?? (ride ? car : null);
    if (!v || Math.abs(v.speed) < 8) return this.nearMiss.step(null, [], [], touching, dt); // nothing comes past that fast
    const cars: PassedCar[] = [];
    const near = (c: PassedCar) => { if (Math.abs(c.pos.x - v.pos.x) < NEAR_MISS_REACH && Math.abs(c.pos.z - v.pos.z) < NEAR_MISS_REACH) cars.push(c); };
    for (const c of this.traffic?.cars ?? []) near({ pos: c.pos, vel: c.vel, yaw: c.yaw, archetype: trafficKind(c.id) });
    for (const c of this.vehicles) if (c !== v && !this.towing.joined(c, v)) near(c);
    for (const p of this.roomSync.peers.values()) {
      if (p.inVehicle && p.peerId !== ride?.driverId) near({ pos: p.pos, vel: { x: Math.sin(p.yaw) * p.speed, y: 0, z: Math.cos(p.yaw) * p.speed }, yaw: p.yaw, archetype: p.archetype });
    }
    this.nearMiss.step(v, cars, solidsNear(this.solidColliders, v.pos.x, v.pos.z, NEAR_MISS_REACH), touching, dt);
  }

  /** Drain one-shot SFX ids queued during simulation steps (played by the render loop). */
  public drainSfx(): string[] {
    if (!this.pendingSfx.length) return [];
    const out = this.pendingSfx;
    this.pendingSfx = [];
    return out;
  }

  /** Syncs a riding passenger's active map pin onto the driver's GPS without clobbering job pins. */
  private stepSpotterPin(local: AgentState): void {
    const wp = this.career.pinnedWaypoint;
    const isSpotterWp = Boolean(wp?.label.startsWith(SPOTTER_PIN_PREFIX));
    const driving = Boolean(local.vehicleId && local.vehicleId !== this.rideAlong.car?.id);
    const pin = driving ? this.rideAlong.spotterPin() : null;
    if (!pin) {
      if (isSpotterWp) this.career.pinnedWaypoint = null;
      this.lastSpotterPinKey = '';
      return;
    }
    const key = `${pin.peerId}:${Math.round(pin.x)},${Math.round(pin.z)}`;
    if (key === this.lastSpotterPinKey) return;
    this.lastSpotterPinKey = key;
    if (!wp || isSpotterWp) {
      this.career.pinnedWaypoint = { label: `${SPOTTER_PIN_PREFIX}${pin.name})`, x: pin.x, z: pin.z };
      this.sandbox.pushEvent(`${pin.name} pinned a spotter waypoint on your GPS`, 'info');
    }
  }

  private stepFreight(local: AgentState, dt: number) {
    const job = this.career.activeFreightJob;
    if (!job || job.kind !== 'pallet') return;
    const offer = dispatchJobs[job.offerIndex ?? 0];
    const drop = this.city.freightNodes.find(n => n.id === job.dropoffNodeId);
    if (!drop) return;
    const cargo = this.items.filter(i => i.freightJobId === job.id && !i.consumed);
    if (offer.illegal && !cargo.length) {
      this.dropFreightContract('The police have the cooler. Contract lost'); // nobody else can take it
      saveCareerToStorage(this.career);
      return;
    }
    if (cargo.length !== (offer.cargo === 'heavy' ? 2 : 1)) return;
    const vehicle = this.getLocalVehicle();
    const inHand = cargo.length === 1 && cargo[0].holderId === local.id;
    const loaded = vehicle && cargo.every(i => i.inVehicleTrunkId === vehicle.id);
    if (!job.pickedUp) {
      if (offer.cargo === 'heavy' ? !loaded || vehicle?.archetype !== 'truck' : !inHand && !loaded) return;
      job.pickedUp = true;
      this.career.pinnedWaypoint = { label: `DELIVER: ${drop.name}`, x: drop.x, z: drop.z };
      if (offer.cargo === 'valuable') this.addHeat(1, 'Police are tracking this bullion shipment.');
      if (offer.illegal) {
        this.sandbox.pushEvent(`${inHand && !vehicle ? 'COOLER IN HAND' : 'COOLER ABOARD'}! ${offer.deadline}s before it warms up. Drive gently, and keep away from the police.`, 'success');
        return;
      }
      this.sandbox.pushEvent(inHand ? 'PALLET IN HAND! Load at the rear doors [E].' : `FREIGHT PALLET LOADED! Drive to ${drop.name}.`, 'success');
      return;
    }
    job.transitSec = (job.transitSec ?? 0) + dt;
    if (offer.illegal) {
      const rawKnock = this.coolerKnocks.step(loaded || (inHand && vehicle) ? vehicle : null, dt);
      if (rawKnock) {
        const passengers = this.rideAlong.passengerCount();
        const knock = stabilizeCargoLoss(rawKnock, passengers);
        const before = cargo[0].freightIntegrity ?? 100, left = knockedCondition(before, knock);
        cargo[0].freightIntegrity = left;
        const worst = left > LOWEST_CONDITION ? '' : '. More knocks won\'t cut the pay';
        const steady = passengers > 0 ? ' (passenger steadied)' : '';
        if (left < before) {
          this.pendingSfx.push('glass_rattle');
          this.sandbox.pushEvent(`The cooler took a knock · ${Math.round(left)}% intact${steady}${worst}`, 'alert');
        }
      }
    } else if (offer.cargo === 'fragile' || offer.cargo === 'hazard') {
      for (const item of cargo) {
        const integrity = Math.round(item.freightIntegrity ?? 100);
        const prev = this.freightLastIntegrity.get(item.id) ?? 100;
        if (integrity < prev) {
          this.freightLastIntegrity.set(item.id, integrity);
          this.sandbox.pushEvent(
            offer.cargo === 'fragile'
              ? `GLASS RATTLED! ${integrity}% intact — fragile cargo takes double damage.`
              : `SOLVENTS SLOSHED! ${integrity}% intact${integrity < 75 ? ' — below 75% adds +1 Heat on delivery!' : ''}.`,
            'alert'
          );
        }
      }
    }
    if (loaded) job.traveled = (job.traveled ?? 0) + Math.abs(vehicle.speed) * dt;
    if (this.apart(local.pos, { x: drop.x, y: drop.baseY, z: drop.z }) >= drop.radius + 2.5) return;
    const van = loaded ? vehicle : !vehicle && !inHand ? this.parkedFreightNearDropoff(local, drop)?.vehicle : null;
    const seat = vehicle ?? this.rideAlong.car; // yours, or a friend's you ride in
    if (inHand && seat && Math.abs(seat.speed) >= 1.2) return;
    if (!inHand && (!van || Math.abs(van.speed) >= 1.2 || !cargo.every(i => i.inVehicleTrunkId === van.id))) return;
    if (offer.cargo !== 'supply' && !offer.illegal && !isHauler(van?.archetype)) return;
    if (offer.cargo === 'heavy' && van?.archetype !== 'truck') return;
    const quote = freightQuote(job, cargo);
    const chainMult = offer.illegal ? 1 : job.returnLoadBonus ?? 1;
    const supplyMult = offer.illegal ? 1 : supplyMultiplier(this.career.townSupply, this.career.day, 'freight');
    const pay = this.payWithCrew(
      deliveryPay(quote.amount * payRate(this.career) * chainMult * supplyMult, townHours(this.townClock)),
      'clean',
      drop.name
    );
    for (const item of cargo) this.removeFreight(item);
    if (van) van.trunkOpen = true;
    this.career.cleanCash += pay;
    this.career.freightCompleted++;
    this.career.notoriety = recordReturnLoad(this.career.notoriety, chainMult > 1);
    this.clearFreightPin();
    this.career.activeFreightJob = null;
    if (quote.spill) this.addHeat(1, 'Solvent spill reported at the depot.');
    if (quote.condition >= 95 && !quote.late) this.pendingSfx.push('smooth_chime');
    const legit = offer.illegal ? '' : this.legitWorkLowersExposure();
    const sup = offer.illegal ? null : recordFreightSupply(this.career.townSupply, drop.id, this.career.day);
    if (sup) this.career.townSupply = sup.next;
    saveCareerToStorage(this.career);
    if (offer.illegal) {
      this.sandbox.pushEvent(`ORGAN COOLER DELIVERED! +$${pay.toLocaleString()} Clean Cash (${Math.round(quote.condition)}% intact${quote.late ? ' · warm' : ''})!`, 'success');
      return;
    }
    const note = (quote.late ? ' · late' : '') + (quote.detour ? ' · detour' : '') + (chainMult > 1 ? ' · return +15%' : '') + (supplyMult > 1 ? ' · supply boost' : '');
    this.sandbox.pushEvent(`FREIGHT PALLET DELIVERED! +$${pay.toLocaleString()} Clean Cash (${Math.round(quote.condition)}% cargo integrity${note})!${legit}`, 'success');
    if (sup?.newlyStocked && sup.message) this.sandbox.pushEvent(sup.message, 'gold');
    const hauler = van?.archetype;
    const returnIdx = findReturnLoadOffer(drop.id, this.career.freightCompleted, (cargo) =>
      cargo === 'heavy' ? hauler === 'truck' : cargo === 'supply' || isHauler(hauler));
    if (returnIdx !== null) {
      this.pendingReturnLoad = { offerIndex: returnIdx, dropNodeId: drop.id, expiresAtSec: this.elapsedSec + RETURN_LOAD_WINDOW_SEC };
      this.sandbox.pushEvent(`RETURN LOAD READY (+15%): ${dispatchJobs[returnIdx].title}. Take it on your phone [P], or get out and press [E]. ${RETURN_LOAD_WINDOW_SEC} seconds.`, 'gold');
    }
  }

  /** This job's pallet (bound for this drop-off) in the hold of your own vehicle, stopped within reach of it (#72) */
  private parkedFreightNearDropoff(local: AgentState, dropoff: { id: string; x: number; z: number; radius: number }): { pallet: ItemEntity; vehicle: VehicleState } | null {
    for (const it of this.items) {
      if (!this.isJobPalletInVan(it, dropoff.id)) continue;
      const v = this.vehicles.find((veh) => veh.id === it.inVehicleTrunkId);
      // your own van or a connected friend's parked van can unload at the drop-off (#733)
      if (!v || (v.ownerId !== local.id && !(v.ownerId && this.roomSync.peers.has(v.ownerId))) || v.driverId || Math.abs(v.speed) >= 1.2) continue;
      if (this.apart(v.pos, { x: dropoff.x, y: 0, z: dropoff.z }) < dropoff.radius + GameSimulation.UNLOAD_REACH) return { pallet: it, vehicle: v };
    }
    return null;
  }

  /** A live freight pallet in a vehicle hold, bound for this drop-off (not one left over from a dropped contract) */
  private isJobPalletInVan(it: ItemEntity, dropoffId: string): boolean {
    return it.freightJobId === this.career.activeFreightJob?.id && !it.consumed && !!it.inVehicleTrunkId && it.freightTargetNodeId === dropoffId;
  }

  /** On foot at the drop-off while the job's pallet is still in a van too far away to unload (#72) */
  private freightLeftInVan(local: AgentState): string | null {
    const fj = this.career.activeFreightJob;
    if (!fj || fj.kind !== 'pallet' || !fj.pickedUp || local.vehicleId) return null;
    const dropoff = this.city.freightNodes.find((n) => n.id === fj.dropoffNodeId);
    if (!dropoff || this.apart(local.pos, { x: dropoff.x, y: 0, z: dropoff.z }) >= dropoff.radius + 2.5) return null;
    const { cargo, illegal } = dispatchJobs[fj.offerIndex ?? 0];
    const needsVan = cargo !== 'supply' && !illegal;
    if (this.items.some((it) => it.kind === 'freight_pallet' && !it.consumed && it.holderId === local.id)) {
      return needsVan ? 'Load the pallet into a van or truck and park on the dock to deliver' : null;
    }
    const mine = (it: ItemEntity) => this.vehicles.some((v) => v.id === it.inVehicleTrunkId && v.ownerId === local.id);
    if (!this.items.some((it) => this.isJobPalletInVan(it, dropoff.id) && mine(it))) return null;
    if (needsVan) return 'Drive the loaded van or truck onto the dock to deliver';
    if (illegal) return 'The cooler is still in your car · drive it onto the dock, or carry it here from the trunk [E]';
    return 'The pallet is still in your van · drive it onto the dock, or carry it here from the rear doors [E]';
  }

  /** Park a car in the first impound bay no other car is standing in (impounded, or released but not yet collected) */
  private parkInImpoundLot(car: VehicleState): void {
    const lot = resolveCityPlacementVec3(this.city, 'impound_lot');
    const bayZ = (bay: number) => lot.z + bay * IMPOUND_BAY_SPACING;
    let bay = 0;
    while (this.vehicles.some((v) => v !== car && Math.hypot(v.pos.x - lot.x, v.pos.z - bayZ(bay)) < IMPOUND_BAY_SPACING / 2)) bay++;
    car.pos = { x: lot.x, y: lot.y, z: bayZ(bay) };
    car.vel = { x: 0, y: 0, z: 0 };
    car.speed = 0;
    car.trunkOpen = false;
    car.driverId = null;
    car.yaw = findPlacement(this.city.sites, this.city.placements.impound_lot)?.node.yaw ?? 0;
    car.impounded = true;
  }

  /** What [E] does at a car's door: get in, or pick its lock first */
  private enterPrompt(local: AgentState, v: VehicleState): string {
    if (!v.locked || v.ownerId) return `[E] Enter ${v.label}`;
    return local.utilityBelt.lockpick ? `[E] Pick the lock · ${v.label}` : `${v.label} is locked`;
  }

  private computeContextPrompt(local: AgentState): string | null {
    return this.promptBesideTrash(local) ?? (this.atDumpster(local) ? this.dumpsters.prompt(local) : null);
  }

  private promptBesideTrash(local: AgentState): string | null {
    if (this.career.critical) return criticalPrompt(this.career.critical, this.bleedOut.view(this.career.critical).cuffs !== null);
    if (this.screens.open || this.knockdown.down) return null;
    const cargo = getActiveItem(local, this.items);
    if (cargo?.movingOwner === local.id && !local.vehicleId && local.insideBuildingId && local.insideBuildingId === this.career.activeHideoutId) {
      return `[E] Unpack ${cargo.label} into Placeable Inventory and Hidden Storage`;
    }
    if (this.placementPreview?.active) {
      const p = this.placementPreview;
      const snapTxt = p.snapEnabled ? (p.snappedSlotLabel ? `SNAP: ${p.snappedSlotLabel}` : 'SNAP ON') : 'FREE';
      return `PLACEMENT MODE: ${p.label} [${snapTxt}]${p.valid ? '' : ' · BLOCKED'} · [E]/Click Place${isWallItem(p.kind) ? '' : ' · [R] Rotate'} · [G] Snap · [ / ] Cycle · [B]/Esc Cancel`;
    }

    if (this.custody.locked) return null; // the choice has its own panel
    const special = this.cabPrompt(local) ?? this.custody.prompt(local);
    if (special) return special;
    const street = this.streetOrders.prompt(local) ?? this.storeParcel.handsFull(local);
    if (!street || street.startsWith('[E]')) return street ?? this.promptBesideOrders(local);
    // no free hand for the package: [E] still does whatever else is here, so say that first
    const other = this.promptBesideOrders(local);
    return other?.startsWith('[E]') ? `${other} · ${street}` : street;
  }

  private stepAutoOpenTrunk(local: AgentState): void {
    const rearCar = local.alive && !local.vehicleId ? findNearestVehicleRearTrunk(local, this.carsInReach(local)) : null;
    if (this.suppressedAutoOpenTrunkId && rearCar?.id !== this.suppressedAutoOpenTrunkId) {
      this.suppressedAutoOpenTrunkId = null;
    }
    if (!rearCar || rearCar.id === this.suppressedAutoOpenTrunkId || this.placementPreview?.active || this.lootAtFeet(local)) return;
    if (rearCar.trunkOpen || rearCar.impounded || rearCar.locked || rearCar.driverId || Math.abs(rearCar.speed) >= 0.5) return;
    const active = getActiveItem(local, this.items);
    const carrying = Boolean(active && !isGun(active.kind));
    const moving = Math.hypot(local.vel.x, local.vel.z) > 0.25;
    if (carrying || moving) rearCar.trunkOpen = true;
  }

  public nearTrunkVehicle(local: AgentState, vehicleId?: string): VehicleState | null {
    const v = findNearestVehicleRearTrunk(local, this.vehicles);
    if (!v || v.impounded) return null;
    if (vehicleId && v.id !== vehicleId) return null;
    return v;
  }

  public openNearestTrunkScreen(): boolean {
    const local = this.getLocalAgent();
    if (!local.alive || local.vehicleId || this.placementPreview?.active) return false;
    const v = this.nearTrunkVehicle(local);
    if (!v) return false;
    v.trunkOpen = true;
    if (this.suppressedAutoOpenTrunkId === v.id) this.suppressedAutoOpenTrunkId = null;
    this.screens.openTrunk(v);
    return true;
  }

  public transferTrunkItem(vehicleId: string, dir: 'load' | 'unload', itemId: string, to?: Destination): boolean {
    const local = this.getLocalAgent();
    const v = this.nearTrunkVehicle(local, vehicleId);
    if (!v) return false;
    const res = dir === 'load'
      ? loadItemIntoVehicleTrunk(local, v, this.items, itemId)
      : unloadItemFromVehicleTrunk(local, v, this.items, itemId, to);
    this.sandbox.pushEvent(res.message, res.ok ? 'success' : 'info');
    return res.ok;
  }

  private promptBesideOrders(local: AgentState): string | null {
    const delivery = this.storeParcel.prompt(local);
    if (delivery && !delivery.blocked) return delivery.prompt;
    const ride = this.rideAlong.prompt(local, this.carsInReach(local), this.items);
    if (this.rideAlong.ride) return ride;
    const crack = this.lockedCrates.reelPrompt();
    if (crack) return crack;
    const parcel = this.movingInReach(local);
    if (parcel) return `[E] Pick up ${parcel.label} · Take to your new Hideout`;

    if (this.activeHeist) {
      return `EXECUTING ${this.activeHeist.label}: ${Math.round(this.activeHeist.progress * 100)}%${this.activeHeist.jammed ? ' [JAMMED]' : ''}`;
    }

    const lock = this.locks.prompt(this.locks.active?.kind === 'car' ? 'Smash window' : local.utilityBelt.crowbar ? 'Pry open, loud' : null);
    if (lock) return lock;
    const wires = this.wires.prompt() ?? this.benchHands.prompt();
    if (wires) return wires;
    const canvas = this.canvases.prompt(local);
    if (canvas && this.canvases.active) return canvas;
    const helping = this.helpUp.prompt(this.downedFriend(local));
    if (helping && !this.roulette.seat) return helping;
    const roulette = this.roulette.prompt(local);
    if (roulette !== null) return roulette;
    if (canvas) return canvas;
    const fishing = this.fishing.prompt(local, this.career, nearbyFishingBuddies(this.roomSync.peers, local.pos));
    if (fishing) return fishing;
    const till = this.stickUps.prompt(this.gunmen(local), this.tills, Boolean(this.nearestLoose(local)), { hasLockpick: local.utilityBelt.lockpick, hasCrowbar: local.utilityBelt.crowbar });
    if (till) return till;
    if (this.victimInReach(local)) return this.robHold ? 'Taking the wallet… keep holding [E]' : '[E] Hold to take their wallet';
    if (this.population?.people.some((p) => p.state === 'heldUp' && this.holdingUp.has(p.id) && this.apart(p.pos, local.pos) <= HOLD_UP.releaseRange)) return 'Keep them covered · get close and hold [E] for the wallet';

    const store = this.robbery.prompt(local) ?? this.vaults.prompt(local) ?? this.cameras.prompt(local);
    if (store) return store;
    const door = doorInReach(this.doors, this.localDoorUser(local));
    if (door) return `[E] Open the ${door.def.label}`;
    const tower = this.elevators.prompt(local, this.career.heat) ?? this.tower.prompt(local, this.elapsedSec);
    if (tower) return tower;
    const lab = this.lab.prompt(local, this.career, this.elapsedSec);
    if (lab) return lab;
    const locked = lockedDoorAhead(this.doors, this.localDoorUser(local));
    if (locked && takesCard(locked.def)) return `LOCKED: the ${locked.def.label} needs a staff badge or a Cloned Keycard, sold on your laptop`;

    const inTraffic = this.trafficToHook(local);
    if (inTraffic) return `[E] Hook the ${civilianCarName(trafficKind(inTraffic.id))} · the driver is inside`;
    const winch = this.towing.prompt(local, this.vehicles, this.handsFull(local));
    if (winch && !local.vehicleId) return winch;
    if (this.atRoomPanel(local)) return '[E] Open secret panel · closes in 10s';
    const station = !local.vehicleId && this.usableStation(local);
    if (station) return this.screens.prompt(station);

    const leftInVan = this.freightLeftInVan(local);
    if (leftInVan) return leftInVan;

    const hideoutBldg = this.currentHideoutBuilding(local);
    // Loot, a car or a heist spot in reach is what [E] does: say that instead of describing the room
    const busy = this.lootAtFeet(local) ?? this.looseLoot(local) ?? findNearestVehicleRearTrunk(local, this.carsInReach(local)) ?? this.nearVehicleCabDoor(local);
    if (hideoutBldg && this.isOwnedHideout(hideoutBldg.id) && !local.vehicleId) {
      const storageLabel = getHideoutListing(hideoutBldg)?.storageLabel ?? 'hidden storage';
      const heldPrinter = getActiveItem(local, this.items);
      if (heldPrinter?.printer) return `[B] Place the ${ITEM_TEMPLATES[heldPrinter.kind].shortLabel} · Take it to the ${storageLabel} to hide it`;
      if (delivery?.blocked) return delivery.blocked;
      const hide = this.hideableInHands(local);
      if (hide) return `Take the ${spokenName(hide)} to the ${storageLabel} to hide it · [G] Place on floor`;
      if (!busy) return `${hideoutBldg.name.toUpperCase()} (${storageLabel}) · [B] Place items`;
    }

    if (this.hangarOfficeAt(local)) return this.hangarOfficePrompt();

    if (local.insideBuildingId === this.city.placements.fence?.siteId && !inFenceBackRoom(this.city, local.insideBuildingId, local.pos.x)
      && (this.isHoldingKind(local, 'cyber_stash') || this.isHoldingKind(local, 'lab_sample'))) return 'AL: "Not out here! Stockroom, behind the parts shelf."';
    const lv = this.getLocalVehicle();
    if (lv) {
      if (isWreckedPlane(lv)) return wreckedPlanePrompt(this.city, lv, REPAIR_FULL_COST, cleanFunds(this.career));
      if (this.wreckedBoat()) {
        return findBoatLanding(this.city, lv)
          ? `${lv.label} is wrecked · [E] Step off · [R] Get a lift to the mainland`
          : `${lv.label} is wrecked · [E] Get a lift to the mainland`;
      }
      const chop = this.city.freightNodes.find((n) => n.kind === 'chop_shop');
      const sold = this.forChopShop(local);
      if (sold) {
        return this.chopShopCooldownSec > 0
          ? `Chop shop busy (${Math.ceil(this.chopShopCooldownSec)}s)`
          : this.career.heat >= CAR_THEFT.refusesAtHeat ? 'Chop shop: too hot. Lose the cops first'
            : `[E] Sell ${sold.label} to the Chop Shop (+$${chopPay(sold).toLocaleString()} Clean Cash)`;
      }
      const [bay] = this.screens.stations(local);
      if (bay) return this.screens.prompt(bay);
      const afloat = floatingInReach(lv, this.items, this.city, local.id);
      if (afloat) return local.slots.includes(null) ? `[E] Pull ${afloat.label} aboard` : `Hands full · no room to pull the ${afloat.label} aboard`;
      if (lv.disabled && !VEHICLE_ARCHETYPES[lv.archetype].air) {
        const mine = RACK_CARS.includes(lv.id) && lv.ownerId === local.id;
        return wreckedCarPrompt(mine ? this.recoveryFee(lv).fee : null, this.rackStatus().placed);
      }
      if (chop && distXZ(lv.pos, { x: chop.x, y: 0, z: chop.z }) < chop.radius + 2 && Math.abs(lv.speed) < 2) {
        return 'Chop shop: "Stolen cars only." · [E] Get out';
      }
      if (lv.archetype === 'garbage_truck') {
        const plantBay = this.city.freightNodes.find((n) => n.id === 'recycling_plant');
        if (plantBay && this.apart(lv.pos, { x: plantBay.x, y: 0, z: plantBay.z }) < plantBay.radius + 2.5 && (lv.garbageLoad ?? 0) > 0) {
          const { total, bonus } = garbageDumpPayout(lv.garbageLoad ?? 0);
          return `[E] Dump Garbage Load ${lv.garbageLoad}/${GARBAGE_TRUCK_CAPACITY} (+$${total.toLocaleString()} Clean${bonus ? ' + BONUS' : ''})`;
        }
        if ((lv.garbageArmSec ?? 0) > 0) {
          return `Hydraulic arm emptying bin… (${lv.garbageLoad ?? 0}/${GARBAGE_TRUCK_CAPACITY})`;
        }
        if (Math.hypot(lv.vel.x, lv.vel.z) < 4.5 && (lv.garbageLoad ?? 0) < GARBAGE_TRUCK_CAPACITY) {
          const bin = findNearestGarbageBin(lv.pos, this.collectedBinIds, 6.5);
          if (bin) {
            return `[E] Empty ${bin.name} (+${bin.fillValue} · ${lv.garbageLoad ?? 0}/${GARBAGE_TRUCK_CAPACITY})`;
          }
        }
      }
      const cab = cabStandPrompt(this, local) ?? winch;
      if (cab) return cab;
    }

    const yard = wreckerYardPrompt(this, local);
    if (yard) return yard;
    const desk = !this.looseLoot(local) && serviceDeskPrompt(this, local, this.collectedLitterIds);
    if (desk) return desk;

    if (!local.vehicleId) {
      const atFeet = this.lootAtFeet(local);
      const trunkCar = findNearestVehicleRearTrunk(local, this.carsInReach(local));
      if (trunkCar && atFeet) return `[E] Pick up ${atFeet.label}`;
      if (trunkCar?.impounded) return `${trunkCar.label}: IMPOUNDED · pay $${IMPOUND_FEE.toLocaleString()} ${IMPOUND_WHERE}`;
      if (trunkCar) {
        const spec = VEHICLE_ARCHETYPES[trunkCar.archetype];
        // name the action [E] will actually do: load what is in hand, take the last load out, or open the doors
        const inHand = getActiveItem(local, this.items);
        const refused = trunkCar.trunkOpen && inHand ? whyNotInTrunk(inHand, trunkCar) : null;
        if (refused) return refused;
        const action = !trunkCar.trunkOpen
          ? `Open ${trunkCar.label} Trunk`
          : inHand
            ? `Load ${inHand.label.replace(/\s*\(.*?\)/g, '')}`
            : trunkCar.trunkSlots.length > 0
              ? 'Unload'
              : `Close ${trunkCar.label} Trunk`;
        const holdWord = spec.air || trunkCar.archetype === 'boat' ? 'Cargo' : 'Trunk';
        if (trunkCar.trunkOpen && !inHand && trunkCar.trunkSlots.length === 0 && local.slots.some((s) => s !== null))
          return `[E] ${holdWord} (${trunkCar.trunkSlots.length}/${spec.trunkCapacity})`;
        // loaded and hands free: step to the cab to drive, or press [E] at the rear doors to unload
        if (!inHand && trunkCar.trunkOpen && trunkCar.trunkSlots.length > 0 && !trunkCar.driverId)
          return `[E] Unload (${trunkCar.trunkSlots.length}/${spec.trunkCapacity}) · step to cab [E] to drive`;
        return `[E] ${action} (${trunkCar.trunkSlots.length}/${spec.trunkCapacity})`;
      }
      if (this.nearFriendsDoor(local)) return ride;
      const cabCar = this.nearVehicleCabDoor(local);
      if (cabCar) return this.custody.held(cabCar, local) ? KEYS_HELD : this.enterPrompt(local, cabCar);
      const target = this.trafficToSteal(local);
      if (target) return `[E] Steal the ${civilianCarName(trafficKind(target.id))} · the driver is inside`;
      const heldBag = getActiveItem(local, this.items);
      const loot = this.looseLoot(local);
      if (heldBag?.kind === 'garbage_bag' && !isBagFull(heldBag)) {
        const nearLitter = allCollectableLitter(this.city).some(
          (p) => !this.collectedLitterIds.has(p.id) && this.apart(local.pos, { x: p.x, y: 0, z: p.z }) < 3.6
        );
        if (nearLitter) return `[E] Scoop litter into bag (${heldBag.trashCount ?? 0}/${LITTER_BAG})`;
      }
      if (heldBag?.kind === 'garbage_bag' && isBagFull(heldBag)) {
        const nearTruck = this.vehicles.find(
          (v) => v.archetype === 'garbage_truck' && (v.garbageLoad ?? 0) < GARBAGE_TRUCK_CAPACITY && this.apart(local.pos, v.pos) < 5.0
        );
        if (nearTruck) return `[E] Toss bag into Garbage Truck (${nearTruck.garbageLoad ?? 0}/${GARBAGE_TRUCK_CAPACITY}) · City Hall pays $${LITTER_BAG_PAY} for it`;
      }
      if (this.city.placements.recycling_plant_kiosk) {
        const kiosk = resolveCityPlacementVec3(this.city, 'recycling_plant_kiosk');
        if (this.apart(local.pos, kiosk) < 3.6) {
          return `[E] Buy Municipal Garbage Truck ($${GARBAGE_TRUCK_COST_CLEAN.toLocaleString()} Clean)`;
        }
      }
      if (loot) return loot.bag ? `[E] Take ${this.ownsDuffel(loot) ? 'back your' : `${loot.bag.byName}'s`} ${goodsText(loot.bag.goods.map((g) => g.kind))} · ${clockText(loot.bag.leftSec)} left` : `[E] Pick up ${loot.label}`;
      if (!ride && !this.carsInReach(local).some((v) => !v.driverId && this.apart(local.pos, v.pos) < 4.2)) {
        const nearLitter = allCollectableLitter(this.city).some(
          (p) => !this.collectedLitterIds.has(p.id) && this.apart(local.pos, { x: p.x, y: 0, z: p.z }) < 3.6
        );
        const bag = this.items.find((i) => i.id === local.slots[this.serviceBagSlot(local)]);
        if (nearLitter && (bag ? !isBagFull(bag) : local.slots.includes(null))) {
          return '[E] Scoop litter (auto-bags)';
        }
      }
      for (const hn of this.city.heistNodes) {
        if (!this.activeHeist && this.atHeist(local, hn)) {
          const robber = this.sharedHeists.robber(hn.id);
          if (robber) return `${robber} is robbing ${hn.name}`;
          const cd = this.sharedHeists.lockdown(hn.id);
          if (cd > 0) return `${hn.name} · security lockdown (${Math.ceil(cd)}s)`;
          if (!local.masked) return `Hold [X] Mask up to start ${hn.name}`;
          return `[E] Start ${hn.name} (Tier ${hn.tier}${hn.requiredTool ? ` · Needs ${UTILITY_TOOL_SHOP[hn.requiredTool].label}` : ''})`;
        }
      }
      if (ride) return ride;
      // [E] enter is refused while any bulk cargo is carried (agentPhysics), so never offer it then
      const carryingBulk = this.items.some((it) => it.category === 'bulk' && local.slots.includes(it.id));
      for (const v of this.carsInReach(local)) {
        if (v.driverId || this.apart(local.pos, v.pos) >= 4.2) continue;
        if (carryingBulk) {
          return VEHICLE_ARCHETYPES[v.archetype]?.canHoldBulk
            ? `Too big for the cabin · [E] Load it at the ${v.label} rear doors`
            : `Too big for the cabin · load it into a pickup, van or truck`;
        }
        return this.enterPrompt(local, v);
      }
      const tooMany = this.nearestLoose(local);
      if (tooMany) return `Hands full · drop something [G] to pick up the ${tooMany.label}`;
      const ret = this.returnLoadHere(local);
      if (ret && !this.nearBoardableVehicle(local)) {
        return `[E] Take Return Load (+15%): ${dispatchJobs[ret.offerIndex].title}`;
      }
      const gunSlot = local.slots.findIndex((id) => this.items.some((i) => i.id === id && isGun(i.kind))) + 1;
      const tillHint = this.stickUps.hint({ pos: local.pos, masked: local.masked, hasMask: local.utilityBelt.mask, gunOut: this.armedOnFoot(local), gunSlot }, this.tills);
      if (tillHint) return tillHint;
    }

    const friend = this.friendBeside(local);
    if (friend) {
      const cash = !this.cashGifts.prompt && this.freeToGiveCash(local) && !friend.inVehicle && !friend.riding && this.roomSync.lootLine ? this.cashGifts.hint(friend.name) : null;
      return handOverPrompt(local, friend, this.items, this.sharedLoot) ?? this.friendCars.prompt(local, this.roomSync.peers) ?? cash;
    }

    for (const a of this.agents) {
      if (a.id === local.id || !a.alive || a.isPolice || a.isFleetDriver || a.botHostileToLocal) continue;
      if (this.apart(local.pos, a.pos) < 6.0) {
        const held = getActiveItem(local, this.items);
        if (held && !cargoOwner(held) && !local.vehicleId) return `[F] Hand off ${held.label} to ${a.name}`;
      }
    }

    return this.friendCars.prompt(local, this.roomSync.peers) ?? this.idleHint(local);
  }

  /** Nothing here for [E]: what this place, or what you hold, is for (#648) */
  private idleHint(local: AgentState): string | null {
    const held = getActiveItem(local, this.items);
    if (held?.kind === 'garbage_bag' && !local.vehicleId) return litterBagHint(this.city, held, local.pos, this.collectedLitterIds);
    return this.hangarHint(local) ?? cabStandPrompt(this, local) ?? this.lockedCrates.hint(local);
  }

  /** Pays riding friends a crew assist bonus while keeping the driver's full delivery payout (#733) */
  private payWithCrew(basePay: number, currency: 'clean' | 'dirty', label: string): number {
    const crew = passengersAboard(this.roomSync.peers, this.roomSync.peerId);
    const split = coopDeliverySplit(basePay, crew.length);
    for (const p of crew) {
      this.roomSync.sendCoopPayout(p.peerId, split.crewEachPay, currency, label);
    }
    return split.driverPay;
  }

  private isHoldingKind(agent: AgentState, kind: ItemEntity['kind']): boolean {
    return agent.slots.some((sid) => sid !== null && this.items.find((i) => i.id === sid)?.kind === kind);
  }

  public getSnapshot(): SimSnapshot {
    const local = this.getLocalAgent();
    return {
      pedestrians: [...(this.population?.people ?? []), ...this.stickUps.people()],
      civilianEvents: this.population?.events ?? [],
      botBodies: this.botBodies.bodies,
      friendPlaced: this.sharedPlaced.items(),
      knockdown: this.knockdown.state,
      critical: this.career.critical ? this.bleedOut.view(this.career.critical) : null,
      vehicles: this.vehicles,
      agents: this.agents,
      items: this.items,
      peers: Array.from(this.roomSync.peers.values()),
      localAgent: local,
      localVehicle: this.getLocalVehicle(),
      hud: this.sandbox.buildHUDState(),
      career: this.career,
      townClock: { ...this.townClock },
      taxi: this.taxi,
      cabCalls: this.cabBoard.list(),
      streetOrder: this.streetOrders.current(),
      getaway: this.getaway.view(),
      trial: this.trials.view(),
      nextContract: dispatchJobs[0],
      returnLoadIndex: this.returnLoadHere(local)?.offerIndex ?? null,
      nextContractPay: deliveryPay(dispatchJobs[0].payoutClean, townHours(this.townClock)),
      policeStop: this.policeStop,
      bust: this.bust && (this.custody.locked || this.elapsedSec - this.bust.atSec < BUST_CARD_SEC) ? this.bust : null,
      custody: this.custody.view(local),
      quickCab: this.quickCab.cab,
      cabRides: this.quickCab.rides,
      seizedGoods: this.seizedGoods(local),
      radio: this.carRadio.now(),
      radioSting: this.carRadio.activeSting(),
      scannerLine: this.scannerOn ? this.scanner.line(this.city) : null,
      scannerOn: this.scannerOn,
      dispatch: this.dispatchStatus(),
      laptop: this.laptopStatus(),
      fleetRuns: this.fleetRuns,
      keyRack: this.rackStatus(),
      locker: this.lockerStatus(),
      activeHeist: this.activeHeist,
      currentDistrict: getDistrictAt(this.city, local.pos.x, local.pos.z),
      inOutskirts: isInOutskirts(this.city, local.pos.z),
      contextPrompt: this.computeContextPrompt(local),
      store: this.robbery.state,
      storeAlarmSec: this.robbery.countdown(local),
      drillOut: this.robbery.drillOut || this.vaults.drillOut,
      heistTimer: this.vaults.timer(local),
      heistStep: this.vaults.objective(local),
      lock: this.locks.active,
      printerCard: this.printerCard(local),
      screen: this.screens.view(),
      roomId: this.roomSync.roomId,
      peerCount: this.roomSync.peers.size + 1,
      smuggleCratesGone: this.smuggleCratesGone,
      smuggleHazard: this.career.activeSmuggleRun?.hazards
        ? {
            radarLocked: this.career.activeSmuggleRun.hazards.radarLocked,
            radarGraceLeft: this.career.activeSmuggleRun.hazards.radarGraceLeft,
            ceilingM: getRadarCeilingM(false),
            airstripHot: this.career.activeSmuggleRun.hazards.airstripHot,
            escrowCleanCash: this.career.activeSmuggleRun.hazards.escrowCleanCash,
            heldDeposit: this.career.activeSmuggleRun.hazards.heldDeposit,
          }
        : null,
      isHost: this.roomSync.isHost,
      wsConnected: this.roomSync.wsConnected,
      shotEvents: this.shotEvents,
      collectedLitterIds: [...this.collectedLitterIds],
      collectedBinIds: [...this.collectedBinIds],
    };
  }

  /** Purchase a personal Municipal Garbage Truck at Harbor Recycling Plant (#725). */
  public buyGarbageTruck(): { ok: boolean; msg: string; vehicle?: VehicleState } {
    const local = this.getLocalAgent();
    if (this.career.cleanCash < GARBAGE_TRUCK_COST_CLEAN) {
      const msg = `Need $${GARBAGE_TRUCK_COST_CLEAN.toLocaleString()} Clean Cash to buy a Garbage Truck.`;
      this.sandbox.pushEvent(msg, 'info');
      return { ok: false, msg };
    }
    const existing = this.vehicles.find((v) => v.archetype === 'garbage_truck' && v.isPersonalOwned && v.ownerId === local.id);
    if (existing) {
      const msg = 'You already own a Municipal Garbage Truck.';
      this.sandbox.pushEvent(msg, 'info');
      return { ok: false, msg, vehicle: existing };
    }
    this.career.cleanCash -= GARBAGE_TRUCK_COST_CLEAN;
    saveCareerToStorage(this.career);
    const spawnPos = this.city.placements.recycling_plant_spawn
      ? resolveCityPlacementVec3(this.city, 'recycling_plant_spawn')
      : { x: local.pos.x + 4, y: local.pos.y, z: local.pos.z };
    const spec = VEHICLE_ARCHETYPES.garbage_truck;
    const truck: VehicleState = {
      id: `garbage_truck_${local.id}`,
      label: spec.name,
      archetype: 'garbage_truck',
      color: 0x5c7a3d,
      accentColor: 0xe8e6dc,
      pos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
      yaw: 0,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      gear: 1,
      rpm: 0.2,
      airTilt: 0,
      pitchVel: 0,
      rollVel: 0,
      yawVel: 0,
      wheelTravel: [0, 0, 0, 0],
      drifting: false,
      grounded: true,
      vel: { x: 0, y: 0, z: 0 },
      health: spec.maxHealth,
      maxHealth: spec.maxHealth,
      disabled: false,
      driverId: null,
      sirenActive: false,
      airTime: 0,
      lastLaunchPos: null,
      lastSafePos: { x: spawnPos.x, y: spawnPos.y, z: spawnPos.z },
      lastSafeYaw: 0,
      impactFlash: 0,
      trunkOpen: false,
      trunkSlots: [],
      hasRamBumper: false,
      isStolen: false,
      isPersonalOwned: true,
      ownerId: local.id,
      locked: false,
      garbageLoad: 0,
      garbageArmSec: 0,
    };
    this.vehicles.push(truck);
    const msg = `Purchased ${spec.name} for $${GARBAGE_TRUCK_COST_CLEAN.toLocaleString()} Clean Cash!`;
    this.sandbox.pushEvent(msg, 'success');
    return { ok: true, msg, vehicle: truck };
  }

  public dispose(): void {
    this.roomSync.dispose();
  }
}
