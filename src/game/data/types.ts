import type { BenchSave } from '../modes/bench';
import type { PartId } from './benchParts';
import type { CaughtFish, FishId } from './fishConfig';
import type { RadioSetting } from './radioStations';
import type { RatPenState } from './ratPen';
import type { WinchState } from '../sim/winch';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Placeholder rival street gangs (names/colors in itemConfig GANGS) */
export type GangId = 'pier_rats' | 'scrapyard_kings' | 'chrome_alley_crew';

export type VehicleArchetypeId = 'van' | 'sedan' | 'coupe' | 'truck' | 'garbage_truck' | 'tow_truck' | 'police' | 'pickup' | 'muscle' | 'offroad' | 'exotic' | 'boat' | 'plane';

export type ItemCategory = 'compact' | 'bulk';

/** Money printers (ADR-019), placed in your hideout */
export type EssentialKind = 'bed_mattress' | 'bed_mid' | 'bed_top' | 'shoebox' | 'lockbox' | 'strongbox';
export type PrinterKind = 'printer_small' | 'printer_medium' | 'printer_huge';

/** The guns you can carry (gunConfig.ts); `sidearm` is the 9mm */
export type GunItemKind = 'sidearm' | 'smg' | 'bolt_rifle' | 'shotgun' | 'assault_rifle' | 'machine_gun';

export type ItemKind =
  | EssentialKind
  | PrinterKind
  | GunItemKind
  | 'cash_dirty'
  | 'cyber_stash'
  | 'vault_duffel'
  | 'jewelry_bag'
  | 'freight_pallet'
  | 'garbage_bag'
  | 'fleet_screen'
  | 'key_rack'
  | 'tool_locker'
  | 'corkboard'
  | 'security_manual'
  | 'laptop'
  | 'moving_box'
  | 'moving_crate'
  | 'power_cooler'
  | 'battery_bank'
  | 'vent_filter'
  | 'cyber_bench'
  | 'rat_pen'
  | 'smuggle_crate'
  | 'lab_sample'
  | 'organ_cooler'
  | 'bat'
  | 'street_package'
  /** What the police took off somebody, for a few minutes after the arrest (#804) */
  | 'seized_duffel'
  | 'order_parcel'
  | 'order_parcel_illicit'
  | LockedCrateKind;

/** Locked Smuggled Crates (#15): the Cracker opens one for a fee, for a seeded roll */
export type LockedCrateKind = 'crate_dockside' | 'crate_syndicate' | 'crate_vault';

export type UtilityToolId = 'mask' | 'lockpick' | 'keycard' | 'jammer' | 'drill' | 'rod' | 'cutters' | 'crowbar';

export type DoorSide = 'north' | 'south' | 'east' | 'west';

export interface InteriorDef {
  doorSide: DoorSide;
  secondaryDoorSide?: DoorSide;
  additionalDoorSides?: DoorSide[];
  /** Where a side's door sits along its wall, in metres from the wall's centre (+x on north/south walls, +z on
   *  east/west ones). Doors are centred when absent. */
  doorOffsets?: Partial<Record<DoorSide, number>>;
  /** A side's own door size, e.g. a truck-sized loading dock; other sides use doorWidth x doorHeight */
  doorSizes?: Partial<Record<DoorSide, { width: number; height: number }>>;
  /** Swing doors up on the roof, over a hatch */
  roofDoors?: IndoorDoorDef[];
  /** Push-through staff doors between rooms, in their own paint (#660) */
  innerDoors?: (IndoorDoorDef & { accent: number })[];
  /** A side whose opening is a loading dock: it gets a roll-up door that anyone can open with its button */
  dockSide?: DoorSide;
  detailedBank?: boolean;
  /** A hand-dressed hero interior (ADR-020): its roof is walkable decks and its detail comes from a dressing function */
  dressing?: 'jewelry_exchange' | 'art_gallery' | 'art_gallery_first' | 'art_gallery_second' | 'casino' | 'armored_depot' | 'evidence_lockup' | 'police_station' | 'city_hall' | 'prison' | 'laundromat' | 'fence' | 'synchem_lab' | 'credit_tower' | 'credit_tower_top' | 'tower' | 'tower_top' | 'walk_in';
  /** Another storey's building stands on this one and its stairs go on up into it, so the whole height is indoors */
  openAbove?: boolean;
  doorWidth: number;
  doorHeight: number;
  wallThickness: number;
  floorColor: number;
  role: 'hideout' | 'bank_vault' | 'fence' | 'lab' | 'front_shop' | 'quick_stop' | 'big_score' | 'hangar';
  label: string;
}

/** A door that is not in an outside wall: its centre at floor level, and the way it faces */
export interface IndoorDoorDef { id: string; x: number; z: number; baseY: number; nx: number; nz: number; width: number; height: number; wallThickness: number }

export interface BuildingDef {
  id: string;
  name: string;
  district: string;
  x: number;
  baseY: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: number;
  accentColor?: number;
  roofDriveable?: boolean;
  hasRoofDetails?: boolean;
  houseRoof?: { color: number; rise: number; axis: 'x' | 'z'; front: DoorSide };
  shopfront?: { trim: number; awning: number };
  paintedShopSign?: boolean;
  garageBayNumber?: number;
  hasHelipad?: boolean;
  crownHeight?: number;
  /** no red beacon on the roof: it's a walkable roof (#108) */
  noRoofBeacon?: boolean;
  /** no neon name sign on the facade (the name is on a door plate instead) */
  noNeonSign?: boolean;
  crownInset?: number;
  /** If defined, building has hollow navigable walls with an open doorway and FPS interior trigger */
  interior?: InteriorDef;
}

export interface DeckSlabDef {
  vehicleApron?: boolean;
  /** Built out over pavement and lots: it takes away the street furniture under it, and moves nothing else in the city (#642). 'lamps': pavements already stop for it, and only what still stands under it goes. */
  overStreet?: true | 'lamps';
  id: string;
  label: string;
  x: number;
  z: number;
  topY: number;
  thickness: number;
  width: number;
  depth: number;
  color: number;
}

export interface PillarDef {
  /** As on a deck */
  overStreet?: true;
  id: string;
  x: number;
  z: number;
  baseY: number;
  topY: number;
  width: number;
  depth: number;
  color: number;
}

export interface ParapetDef {
  id: string;
  x: number;
  z: number;
  baseY: number;
  height: number;
  width: number;
  depth: number;
  color: number;
}

/** What a makeshift ramp is knocked together from: drawn by render/makeshiftRamps.ts */
export type RampBuild = 'plywood' | 'plates' | 'drain' | 'dumpster' | 'trestle' | 'planks' | 'slabs' | 'dirt' | 'containers' | 'hauler';

/**
 * Parameterized experimental / structural ramp spec
 */
export interface RampDef {
  id: string;
  name: string;
  category: 'garage' | 'stunt' | 'return' | 'canal_stunt';
  x: number;
  z: number;
  baseY: number;
  topY: number;
  length: number;
  width: number;
  dirX: number;
  dirZ: number;
  solidBase: boolean;
  stairs?: boolean;
  /** Metres at the foot and at the top where the slope eases in and out, so a car isn't thrown by a sharp crest (#642) */
  ease?: number;
  /** It has walls down both sides, so nothing stands right beside it (parkingGarage.ts) */
  walled?: true;
  /** Set on every ramp but stairs and those into a car park: it is made of scrap, not built (#642) */
  build?: RampBuild;
  color: number;
  stripeColor: number;
  landingTargetId?: string;
  approachClearance: number;
}

export interface BridgeDef {
  id: string;
  name: string;
  kind: 'service' | 'city_exit';
  x: number;
  z: number;
  topY: number;
  thickness: number;
  /** Span along X */
  lengthX: number;
  /** Span along Z */
  widthZ: number;
  groundY: number;
  /** Support scaffold tower positions along primary span */
  stanchionXs: number[];
  fromSurfaceId: string;
  toSurfaceId: string;
  color: number;
  railColor: number;
  /** For city_exit bridges: skyline gantry status light position */
  gantryZ?: number;
}

export interface StreetGantryDef {
  id: string;
  /** The street or district, along the top of the board */
  label: string;
  /** Places it directs you to: data/gantrySigns.ts works out each arrow */
  to: { name: string; x: number; z: number }[];
  x: number;
  baseY: number;
  z: number;
  spanWidth: number;
  height: number;
  yaw: number;
  color: number;
}

export interface DistrictDef {
  isolatedIsland?: boolean;
  naturalGround?: boolean;
  /** Natural ground that is bare sand (#643) */
  sand?: boolean;
  id: string;
  name: string;
  zone: 'city' | 'outskirts';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  color: string;
}

export interface HeistNodeDef {
  id: string;
  name: string;
  district: string;
  tier: 1 | 2 | 3;
  kind: 'lab_vault' | 'bank_vault';
  x: number;
  baseY: number;
  z: number;
  requiredTool: UtilityToolId | null;
  jammerSupported: boolean;
  durationSec: number;
  rewardKind: 'vault_duffel' | 'cyber_stash';
  rewardValue: number;
  heatGain: number;
}

export interface FreightNodeDef {
  id: string;
  name: string;
  district: string;
  kind: 'pickup' | 'dropoff' | 'chop_shop' | 'recycling' | 'community_service' | 'taxi_stand';
  x: number;
  baseY: number;
  z: number;
  radius: number;
}

export interface FrontBusinessDef {
  id: string;
  name: string;
  kind: 'laundromat' | 'pawn_shop' | 'auto_respray';
  district: string;
  buildingId: string;
  x: number;
  baseY: number;
  z: number;
  costClean: number;
  launderRate: number; // e.g. 0.88 -> 88% return
  /** Chance per heat level that a drop at heat 1-2 brings a raid on this front (drops at heat 3+ are refused) */
  raidRiskPerDrop: number;
  dailyCleanRevenue: number;
}

export interface SecretTriggerDef {
  id: string;
  name: string;
  x: number;
  baseY: number;
  z: number;
  radius: number;
  rewardCash: number;
}

export type TrafficDirection = 'north' | 'south' | 'east' | 'west';
export interface RoadDef {
  id: string;
  name: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  orientation: 'ns' | 'ew';
  shape?: 'circle';
  surface?: 'dirt';
  /** Only reviewed through streets participate in the ambient network. */
  traffic?: {
    access?: 'both' | 'none' | TrafficDirection;
    forbiddenTurns?: { from: TrafficDirection; roadId: string; to: TrafficDirection }[];
  };
}

export interface PropDef {
  id: string;
  kind: 'container' | 'crate' | 'bollard' | 'lamp' | 'table' | 'dumpster' | 'rack_pad' | 'planter' | 'partition' | 'counter' | 'tree' | 'parasol' | 'reeds' | 'railing';
  x: number;
  baseY: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  yaw: number;
  color: number;
  solid: boolean;
}

export interface SpawnPointDef {
  id: string;
  kind: 'vehicle' | 'agent' | 'bot_vehicle' | 'street_car' | 'police_cruiser' | 'ai_freight';
  archetype: VehicleArchetypeId;
  /** Rival gang that owns this bot vehicle */
  gang?: GangId;
  x: number;
  baseY: number;
  z: number;
  yaw: number;
  label: string;
  /** Paint and stripe colours; the kind of spawn picks them when absent */
  color?: number;
  accentColor?: number;
}

export interface RoadGraphNode {
  id: string;
  x: number;
  z: number;
  zone: 'city' | 'outskirts' | 'bridge' | 'tunnel';
  bridgeId?: string;
  /** The road's height here, for a node down in a tunnel (street level when absent) */
  baseY?: number;
  /** A way for people only: a stair, a narrow passage */
  footOnly?: true;
  neighbors: string[];
  /** On the road network, but not a stop on anyone's patrol round */
  offPatrol?: boolean;
}

/** A sliding keycard door inside a building. Its normal points at the less secure side; leaving is always free. */
export interface SecurityDoorDef {
  id: string;
  buildingId: string;
  label: string;
  x: number;
  z: number;
  baseY: number;
  nx: number;
  nz: number;
  width: number;
  height: number;
  /** Opens only when its heist cracks it, not for a keycard */
  vault: boolean;
  /** A barred cell door: it opens for nobody but the player the police let out (#804) */
  cell?: boolean;
  /** Drawn with its heist instead of with the other doors */
  drawnBy?: 'vaultHeistFx';
  /** A vault door that a keycard opens too */
  card?: boolean;
}

/** An OTIS elevator (ADR-023): one shaft with a cab at each stop, all at the same x and z */
export interface ElevatorDef {
  id: string;
  buildingId: string;
  label: string;
  /** Middle of the cab */
  x: number;
  z: number;
  /** Which way out through the doors */
  nx: number;
  nz: number;
  width: number;
  /** From the doors to the back wall */
  depth: number;
  /** Lowest first. `floor` is what the counter runs through on the way */
  stops: { id: string; label: string; short: string; floor: number; y: number }[];
}

export interface CityConfig {
  elevators?: ElevatorDef[];
  securityDoors?: SecurityDoorDef[];
  gpsExits?: Record<string, { roadNodeId: string; via: Vec3[] }>;
  wayfindingSigns?: { label: string; sublabel: string; pos: Vec3; baseY: number; yaw: number; width: number; color: string }[];
  initialDrivePlacementId?: string;
  groundDressingHalfX?: number;
  groundDressingHalfZ?: number;
  northSkyline?: { x: number; z: number; width: number; depth: number; height: number; color: number; capHeight?: number; windowless?: boolean }[];
  terrain?: import('./terrain').Heightfield;
  landingStrips?: RoadDef[];
  sites: import('./sites').Site[];
  placements: Record<string, import('./placements').Placement>;
  name: string;
  worldHalfX: number;
  worldHalfZ: number;
  /** Canal water channel Z bounds separating City (z < canalMinZ) from Outskirts (z > canalMaxZ) */
  canalMinZ: number;
  canalMaxZ: number;
  waterY: number;
  districts: DistrictDef[];
  roads: RoadDef[];
  gantries: StreetGantryDef[];
  buildings: BuildingDef[];
  decks: DeckSlabDef[];
  pillars: PillarDef[];
  parapets: ParapetDef[];
  ramps: RampDef[];
  bridges: BridgeDef[];
  heistNodes: HeistNodeDef[];
  freightNodes: FreightNodeDef[];
  frontBusinesses: FrontBusinessDef[];
  secretTriggers: SecretTriggerDef[];
  props: PropDef[];
  /** Solid boxes that aren't a prop, wall or pillar: beams and girders up in the air (#643) */
  solids?: import('../sim/math').SolidBox[];
  /** Openings in a kerb-side fence: lamps and street furniture slide along the kerb to clear them (#643) */
  kerbGates?: { axis: 'x' | 'z'; at: number; from: number; to: number }[];
  spawns: SpawnPointDef[];
  roadGraph: RoadGraphNode[];
  /** What lies below the street (#643) */
  tunnels?: import('./tunnels').TunnelDef[];
  /** baseY: the bay's floor, for one up on a raised deck (#196) */
  garageBays: { bayIndex: number; x: number; z: number; yaw: number; baseY?: number }[];
}

export interface VehicleArchetypeSpec {
  id: VehicleArchetypeId;
  name: string;
  length: number;
  width: number;
  height: number;
  radius: number;
  maxSpeed: number;
  accelForce: number;
  mass: number;
  maxHealth: number;
  trunkCapacity: number;
  /** Rated payload capacity in kg for cargo weight physics (#7) */
  maxCargoKg?: number;
  canHoldBulk: boolean;
  canEquipRamBumper: boolean;
  costClean: number;
  /** A boat (#233): it floats on the sea and the canal, and can't drive onto land */
  water?: boolean;
  /** A plane (#255): it taxis on the ground and flies */
  air?: boolean;
  /** A plane's wingspan, for its model; `width` stays the fuselage, which is what people bump into and shoot */
  span?: number;
}

export type PrinterStatus = 'printing' | 'full' | 'daily_max' | 'no_power';

/**
 * A money printer's cash and count (#287). The world item and its saved record (placed, stowed, hidden or loose)
 * share this one object, so they can never disagree.
 */
export interface PrinterState {
  /** Dirty cash waiting to be collected */
  stored: number;
  printedToday: number;
  status: PrinterStatus;
  cooled?: boolean;
}

export type StoredGear = ({ tool: UtilityToolId } | { gun: SavedGun }) & {
  hidden?: boolean;
};

export interface SavedGun {
  kind: GunItemKind;
  ammo: number;
  spareAmmo: number;
  suppressor?: 'fitted' | 'off';
}

/** One of the things in a seized duffel */
export interface SeizedGood {
  kind: ItemKind;
  label: string;
  value: number;
  ammo?: number;
  spareAmmo?: number;
  suppressor?: 'fitted' | 'off';
  /** A vault bag stays the bag it was: paid once, and worth more after a quiet run (#836) */
  heistLoot?: ItemEntity['heistLoot'];
}
/** The duffel left behind by an arrest (sim/bustPenalty.ts): goods only, never cash */
export interface SeizedBag {
  leftSec: number;
  /** The player who was arrested */
  by: string;
  byName: string;
  goods: SeizedGood[];
}

export interface ItemEntity {
  /** For a seized duffel: what is in it and how long it lies there */
  bag?: SeizedBag;
  movingOwner?: string;
  movingOrigin?: string;
  /** What it weighs, when that isn't up to its kind: a parcel is as heavy as what is in it */
  weightKg?: number;
  /** Whose laptop order is in this parcel (#672) */
  orderOwner?: string;
  id: string;
  kind: ItemKind;
  category: ItemCategory;
  label: string;
  value: number;
  /** If stowed in a vehicle trunk */
  inVehicleTrunkId: string | null;
  holderId: string | null;
  /** When physically placed inside an owned hideout, links back to CareerEconomyState.placedHideoutItems (#217) */
  placedHideoutItemId?: string;
  /** The secret stash this crate belongs to, until someone takes it (#476) */
  secretStashId?: string;
  /** For money printers (#287) */
  printer?: PrinterState;
  /** Guns: rounds in the magazine, rounds in spare magazines, and its suppressor if one was bought */
  ammo?: number;
  spareAmmo?: number;
  suppressor?: 'fitted' | 'off';
  /** For garbage bag: collected litter pieces (0..LITTER_BAG) */
  trashCount?: number;
  /** For freight pallet: destination freight node ID & integrity 0..100 */
  freightTargetNodeId?: string;
  freightIntegrity?: number;
  freightJobId?: string;
  needsTruck?: boolean;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  grounded: boolean;
  /** Falling under a parachute after being kicked out of a plane (#257) */
  chute?: boolean;
  /** True once the item is spent (sold, banked, delivered, confiscated); it leaves the world */
  consumed: boolean;
  /** Lies in the town for anybody: the crew server's name for it (sim/sharedLoot.ts). It isn't this player's. */
  townLootId?: string;
  /** A bag from a vault heist (sim/vaultHeist.ts): which robbery and shelf it is from, and whether that robbery's alarm went out */
  heistLoot?: import('../sim/vaultHeist').HeistLoot;
  /** Dropped for the town under this name, and the crew server hasn't answered. A reload asks again with the same name. */
  lootOffer?: string;
}

export interface VehicleState {
  id: string;
  archetype: VehicleArchetypeId;
  label: string;
  ownerId: string | null;
  isPersonalOwned: boolean;
  /** Held at the precinct impound lot after a bust until the fee is paid (#44) */
  impounded?: boolean;
  isStolen: boolean;
  hasRamBumper: boolean;
  /** A police scanner on the dashboard, and a hidden compartment in the trunk with the ids of what is in it (#954) */
  scanner?: boolean;
  hiddenSpace?: boolean;
  tucked?: string[];
  /** Burst tyres, one bit per wheel in the order of `wheelTravel` (flatTyres.ts, #47) */
  flats?: number;
  locked: boolean;
  /** Seconds remaining on flashing/honking car alarm (#723) */
  alarmSec?: number;
  trunkOpen: boolean;
  /** Municipal Garbage Truck load (0..8) and active hydraulic lifting arm timer (#725) */
  garbageLoad?: number;
  garbageArmSec?: number;
  garbageArmBinId?: string;
  /** The tow truck's winch, hook and wheel-lift (#865) */
  winch?: WinchState;
  /** A boat hauled out of the water (#865) */
  ashore?: boolean;
  trunkSlots: string[];
  /** Active stowed cargo mass in kg (#7), synced from trunkSlots */
  cargoMassKg?: number;
  color: number;
  accentColor: number;
  /** Matte, metallic or pearl paint (#949, data/carPaint.ts): left out for factory gloss */
  finish?: number;
  /** Paint being tried on at the Auto Bay, never saved */
  tryOn?: { color: number; accentColor: number; finish: number };
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  gear: number;
  rpm: number;
  /** Air control: the player's W/S nose tilt while airborne (radians, + = nose down); 0 on the ground (#135) */
  airTilt: number;
  /** The gas has been held since before take-off, so it doesn't tip the nose (#515) */
  gasHeld?: boolean;
  /** Bot drivers: seconds spent pushing against something without moving; below zero while backing away */
  wedged?: number;
  /** Seconds left of coming down from a jump, while the second axle follows the first (#515) */
  landing?: number;
  /** How fast the body is pitching, leaning and turning (radians a second, #515) */
  pitchVel: number;
  rollVel: number;
  yawVel: number;
  /** How far each wheel sits above (+) or hangs below its resting place in the body (m): front pair, then rear pair */
  wheelTravel: number[];
  drifting: boolean;
  /** How fast it slid along a wall or another car in the last step (m/s, #805); 0 when it touched nothing */
  rub?: number;
  grounded: boolean;
  health: number;
  maxHealth: number;
  disabled: boolean;
  driverId: string | null;
  sirenActive: boolean;
  airTime: number;
  lastLaunchPos: Vec3 | null;
  lastSafePos: Vec3;
  lastSafeYaw: number;
  impactFlash: number;
  /** A plane's engine power setting, 0..1, which the throttle keys raise and lower (#255) */
  power?: number;
  /** What its radio is tuned to; unset until someone gets in (#404) */
  radio?: RadioSetting;
}

export interface AgentState {
  id: string;
  name: string;
  isLocal: boolean;
  isBot: boolean;
  isPolice: boolean;
  isFleetDriver: boolean;
  freightGoal?: Vec3 | null;
  gang: GangId | null;
  suitColor: number;
  tieColor: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  vehicleId: string | null;
  /** 3 physical holdable slots [1][2][3] */
  slots: (string | null)[];
  packed?: import('../sim/inventory').Placement[];
  backpack?: boolean;
  activeSlot: number;
  /** Utility belt (Mask + contextual heist tools) */
  utilityBelt: Record<UtilityToolId, boolean>;
  masked: boolean;
  /** In the orange vest of community service (#804) */
  serviceVest?: boolean;
  /** Putting the mask on or taking it off right now (sim/maskUp.ts) */
  maskUp?: MaskUpState;
  /** Holding [E] on something, which takes both hands (#869) */
  holdingUse?: boolean;
  /** Bent over a lock with a pick in it (#885) */
  pickingLock?: boolean;
  /** Both hands in an alarm box (#888) */
  atWires?: boolean;
  insideBuildingId: string | null;
  health: number;
  alive: boolean;
  shootCooldown: number;
  /** The gun being reloaded and the seconds left */
  reload?: { gunId: string; sec: number };
  /** Holding aim (right mouse) on foot: tighter camera, slower walk, gun raised */
  aiming?: boolean;
  /** Standing on a surface (false mid-jump or falling) */
  grounded?: boolean;
  /** Feet height at the last moment the agent stood on something (take-off height of a jump or fall) */
  lastGroundY?: number;
  botState?: 'patrol' | 'search' | 'chase' | 'flee' | 'return_safe' | 'police_pursuit' | 'freight_route' | 'raid';
  botPath?: string[];
  /** Watching a way out of the tunnels: looks round, not only ahead */
  lookout?: boolean;
  botHostileToLocal?: boolean;
  walkPhase: number;
  /** A guard or officer in the Gem Exchange (#558): surrendered, tied up or shot down */
  pose?: 'handsUp' | 'tied' | 'down' | 'calling' | 'cuffing';
  /** Belongs to the Gem Exchange's crew (sim/storeCrew.ts), not to the street police */
  storeCrew?: 'guard' | 'officer';
  /** Seconds left of an arm swing at a pane of glass */
  swingSec?: number;
  /** Times this player has been shot, and from where, for the flash and sound */
  hurts?: number;
  hurtFrom?: Vec3;
}

export interface MaskUpState {
  /** true: putting it on; false: taking it off */
  to: boolean;
  /** Seconds since [X] went down */
  sec: number;
  /** The vehicle it began in, if any: getting in or out stops it */
  vehicleId?: string | null;
}

export interface ActiveHeistProgress {
  nodeId: string;
  label: string;
  progress: number; // 0..1
  durationSec: number;
  jammed: boolean;
}

export interface ActiveRaidState {
  frontId: string;
  frontName: string;
  x: number;
  z: number;
  /** Seconds an officer still needs at the safe (#517): it only runs while one is working on it */
  timeRemainingSec: number;
  active: boolean;
  /** Brought on by a laundering drop: if it succeeds, the counter also shuts for the day */
  fromDrop?: boolean;
  /** How far the police have got (#517): driving there, walking in, or at the safe */
  stage?: 'coming' | 'inside' | 'at_safe';
  /** An officer is at the safe right now, so the time is running */
  working?: boolean;
  /** The player emptied the safe first: getting away with the cash beats the raid */
  emptied?: boolean;
  /** About how many seconds the police still need to reach the safe, for the time the owner is out of the game */
  toSafeSec?: number;
  /** Officers still standing, when one is down */
  officersLeft?: number;
}

/** A smuggling run by air (#256): crates flown from a private hangar to an island drop, paid in Clean Cash per crate */
export interface SmuggleRunState {
  dropSiteId: string;
  dropName: string;
  crates: number;
  delivered: number;
  payPerCrate: number;
  /** Radar, spotlight, deposit and escrow hazard state (#6) */
  hazards?: import('../sim/smuggleHazards').SmuggleHazardState;
}

export interface FreightJobState {
  offerIndex?: number;
  transitSec?: number;
  traveled?: number;
  /** Return-load chain multiplier (+15% when accepted right at the previous drop-off) (#732) */
  returnLoadBonus?: number;
  id: string;
  kind: 'pallet' | 'taxi';
  title: string;
  pickupNodeId: string;
  dropoffNodeId: string;
  payoutClean: number;
  pickedUp: boolean;
}

export interface PlacedHideoutItem {
  id: string;
  hideoutId: string;
  kind: ItemKind;
  value: number;
  /** World-space position inside the hideout */
  x: number;
  y: number;
  z: number;
  yaw: number;
  printer?: PrinterState;
  /** For Rat Pens (#395) */
  ratPen?: RatPenState;
  /** Litter in a Community Service bag */
  trashCount?: number;
  /** Its breaker is switched off at the fuse box (#806) */
  powerOff?: true;
}

/** Owned item stored in a Hideout's Placeable Inventory, ready to place via Placement Mode (#220, ADR-022). */
export interface PlaceableInventoryItem {
  id: string;
  kind: ItemKind;
  value: number;
  printer?: PrinterState;
  ratPen?: RatPenState;
  /** Litter in a Community Service bag */
  trashCount?: number;
}

/** Live ghost preview state while the player is in Hideout Placement Mode (#220, ADR-022). */
export interface PlacementPreviewState {
  active: boolean;
  source: 'inventory' | 'hand';
  sourceId: string;
  kind: ItemKind;
  label: string;
  hideoutId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  valid: boolean;
  snappedSlotLabel: string | null;
  snapEnabled: boolean;
  /** Non-null when placing something that works on what's around it: the radius of its ring */
  rangeRadiusM: number | null;
}

export type StoreProduct = UtilityToolId | GunItemKind | PrinterKind | 'fleet_screen' | 'power_cooler' | 'battery_bank' | 'vent_filter' | 'cyber_bench' | 'tool_locker' | 'rat_pen' | 'corkboard' | 'security_manual' | PartId
  | Extract<ItemKind, 'bed_mid' | 'bed_top' | 'shoebox' | 'lockbox' | 'strongbox'> | `suppressor:${GunItemKind}`;

export interface StoreOrder {
  product: StoreProduct;
  label: string;
  refill: boolean;
  bulky: boolean;
  illicit: boolean;
  /** What was paid and in which cash, for a refund. Missing on orders saved before #478 */
  price?: number;
  dirty?: boolean;
  remaining: number;
  /** Null until collected, then who holds the parcel, the vehicle it is in, or 'ground' (sim/storeParcel.ts) */
  carrier: string | null;
  drop: string;
}

export type FleetRoute = 'east' | 'pier' | 'rats' | 'fronts';
export interface FleetContract {
  assignment: FleetRoute | 'park';
  /** Which van this is: letting one go leaves the others their numbers. Missing in older saves, which number them in order. */
  slot?: number;
  deliveries: number;
  earnings: number;
  expenses: number;
}

export interface MovingPackage {
  packedOn?: { week: number; day: number };
  origin: string;
  kind: 'moving_box' | 'moving_crate';
  furniture: PlaceableInventoryItem[];
  hidden: CareerEconomyState['hiddenItems'];
  gear: StoredGear[];
  cash: number;
}

/** Cash on its way to a friend: out of the wallet, not yet theirs (#778) */
export interface CashGiftOut {
  id: string;
  to: string;
  toName: string;
  amount: number;
  dirty: boolean;
  /** The crew code of the town it was asked in: no other server knows of it */
  town: string;
}

export interface CareerEconomyState {
  /** The Gem Exchange robbery as it stood (#558), so a reload can't restock it, whether the drill on the safe is yours, and whether you took any of it (#793) */
  gemExchange?: { state: import('../sim/storeHeist').StoreState; drill: boolean; /** The jammer standing there is yours */ jammer?: boolean; took?: boolean };
  /** The casino and precinct robberies, and the bags from them already cashed in */
  vaultHeists?: import('../sim/vaultHeist').VaultSave;
  schemaVersion?: number;
  nextIdSeq?: number;
  /** What another version of the game saved and this one doesn't know, by where it was (modes/saveGuard.ts) */
  kept?: Record<string, unknown[]>;
  moving?: MovingPackage[];
  order?: StoreOrder;
  laptopGranted?: boolean;
  maskOn?: boolean;
  /** Dirty Cash bet at the casino on this work day, against its daily limit (#868) */
  casinoBets?: { week: number; day: number; dirty: number };
  /** Clean Cash won at the casino while the ball is still rolling (#868) */
  casinoOwes?: number;
  /** Lying at 0 health (#47), so a reload is no way out of it */
  critical?: import('../sim/critical').CriticalInjury;
  /** Carrying a free loaner rod from a bait shop's rack (#811) */
  loanerRod?: boolean;
  /** Secret stashes whose cash was paid, and whose crate was taken: each once per career (#476) */
  paidSecretIds?: string[];
  /** Secret ways found so far, which the map may show: tunnel ways in and bends, and the canal jump (#803); and the Cracker, once you've met him (#15) */
  foundShortcutIds?: string[];
  takenSecretCrateIds?: string[];
  /** Locked crate spots (#15) still waiting to restock: seconds of play left, by Placement id. Saved, so a reload can't restock them early. */
  lockedCrateWaitSec?: Record<string, number>;
  /** The work day each secret stash was last emptied, counted from the start of the career (#23) */
  secretEmptied?: Record<string, number>;
  /** Quick Stop tills you know were emptied, and how long until each can be robbed again (#564) */
  tills?: Record<string, { readyIn: number; visit: number; by?: string }>;
  week: number;
  day: number; // 1..5
  lastWeekSummary: string | null;
  dayTimeSec: number;
  dayLengthSec: number;
  /** The Town Clock when this was saved. Your own day clock above stops in the Outskirts, so it can't stand in for it. */
  townClock?: { timeSec: number; day: number };
  clockPausedInOutskirts: boolean;
  /** Wallet: clean cash on you (can be robbed) */
  cleanCash: number;
  /** Bank: clean cash kept safe from robbery, busts and raids */
  bankCash: number;
  /** Dirty cash on you (seized in a bust) */
  dirtyCash: number;
  /** Dirty cash left at your hideout */
  hideoutDirtyCash: number;
  /** Cash given to friends that the crew server hasn't answered yet, and the gifts received lately (#778) */
  cashGifts?: { out: CashGiftOut[]; got: string[] };
  safeDirtyCash: number;
  starterBedGranted: boolean;
  restedSec: number;
  restedTier: number;
  /** Dirty cash dropped at each owned front today (capped per front per day) */
  launderedTodayByFront: Record<string, number>;
  /** Dirty cash being laundered in each front's safe: what's left, time spent on the current load, and the clean cash paid out so far */
  frontSafes: Record<string, { dirty: number; loadSec: number; paid: number }>;
  /** What this player has done at the SynChem lab today: sample cases taken, the spare badge found */
  labVisit?: { day: number; taken: string[]; badge: boolean };
  loanSharkDebt: number;
  realEstateTier: 1 | 2 | 3; // 1=Outskirts Garage, 2=Waterfront Depot, 3=Hillside Estate
  /** IDs of `role: 'hideout'` buildings owned by this crew (#217) */
  ownedHideoutIds: string[];
  /** Currently active hideout building ID (#217) */
  activeHideoutId: string | null;
  /** Physical items placed inside owned hideouts, persisted across saves (#217) */
  placedHideoutItems: PlacedHideoutItem[];
  /** Owned items stored in the Hideout Placeable Inventory (not yet placed, #220, ADR-022) */
  placeableInventory: PlaceableInventoryItem[];
  /** Your printers in hands, in a trunk or on the ground: world items aren't saved, so these come back as stowed (#287) */
  /** Printers and Power Coolers you carry or left lying around: they come back stowed after a reload */
  loosePrinters: { kind: ItemKind; value: number; printer?: PrinterState }[];
  /** Your guns in hands, in a trunk or on the ground, so they come back after a reload; null until the first save (#354) */
  guns: SavedGun[] | null;
  /** Fish kept but not sold yet */
  catches: CaughtFish[];
  /** Heaviest of each species, in pounds */
  fishRecords: Partial<Record<FishId, number>>;
  storedGear: StoredGear[];
  /** The Cyber Bench (#24): parts in your tools, and what lies in its drawer */
  bench?: BenchSave;
  utilityBelt: Record<UtilityToolId, boolean>;
  storedRoadCars: Record<string, ItemEntity[]>;
  roadKey: string | null;
  vehicleCondition: Record<string, { health: number; hasRamBumper: boolean; flats?: number; scanner?: boolean; hiddenSpace?: boolean;
    /** Once resprayed (#949); a factory car keeps its own colours */
    paint?: { color: number; accentColor: number; finish: number } }>;
  /** What your own vehicles' radios are tuned to, by vehicle id (#404) */
  radioSettings?: Record<string, RadioSetting>;
  ownedFrontIds: string[];
  powerCapacity: number;
  powerUsed: number;
  aiFleetCount: number;
  fleetContracts: FleetContract[];
  /** Apps downloaded on the burner phone (#648) */
  phoneApps: string[];
  heat: number; // 0..5
  /** How much the police can tie crimes to you personally: seizures raise it (#362; decay and raids in #45) */
  exposure: number;
  /** Confiscation raised Exposure today, so it doesn't drop at the next day rollover (#45) */
  exposureRaisedToday: boolean;
  /** Illicit items in the hideout's Hidden Storage (#45, #217); saved, since world items aren't */
  hiddenItems: { kind: ItemKind; /** Only a crate prize's own name (#895) */ label?: string; value: number; hideoutId?: string; printer?: PrinterState }[];
  /** A tipped-off Hideout Raid lands when the day clock reaches this (#45); null when none is coming */
  hideoutRaidAtSec: number | null;
  heatClearTimer: number;
  bustedTimer: number;
  blockedBridgeIds: string[];
  activeRaid: ActiveRaidState | null;
  taxiMedallion?: boolean;
  taxiFares?: number;
  /** Good fares behind you, which is what VIPs go by (fareModes.ts) */
  taxiStanding?: number;
  /** The first-job texts on the phone (#563): phone opened yet, and the last one read. Missing means none are due. */
  welcome?: { opened: boolean; read: number };
  freightCompleted: number;
  activeFreightJob: FreightJobState | null;
  /** the smuggling run in progress, if any (#256) */
  activeSmuggleRun?: SmuggleRunState | null;
  /** Texts and open street orders on the burner phone (#3) */
  streetOrders?: import('../sim/streetOrders').StreetOrderInbox;
  /** Getaway driver (#810): tonight's jobs and the one you are on */
  getaway?: import('../sim/getaway').GetawayLog;
  /** Your records on the time trials, by circuit (#810) */
  trials?: import('../sim/timeTrials').TrialRecords;
  /** The text about the circuits (#810): missing until it has come */
  racerText?: import('../sim/racerTexts').RacerText;
  /** Motor Town-style daily stocked supply hubs (#732) */
  townSupply?: import('../sim/townSupply').TownSupplyState;
  /** Lightweight world memory & radio dispatch stings (#735) */
  notoriety?: import('../sim/worldMemory').NotorietyLog;
  /** which island drop the next smuggling run goes to, so runs keep taking turns across sessions (#256) */
  smuggleRunIdx?: number;
  /** Street litter already scooped today, so a reload doesn't put it back (#482) */
  scoopedLitter?: { week: number; day: number; ids: string[] };
  emptiedBins?: { week: number; day: number; ids: string[] };
  /** Under arrest, or working it off (#804). Missing when you're free. */
  custody?: CustodyState;
  /** Own vehicles driven while wanted, until the police lose you (#804) */
  crimeCarIds?: string[];
  pinnedWaypoint: { label: string; x: number; z: number } | null;
  bayIndex: number;
  /** Your cars held at the precinct impound lot (#44); saved so a reload doesn't release them for free (#82) */
  impoundedVehicleIds: string[];
}

export interface CustodyState {
  /** Locked up until you pay the bond or choose community service */
  cell?: { n: number; bond: number; caughtAt: Vec3 };
  /** Vehicle keys and the Bank are held until the bag is full and in a bin */
  service?: { picked: number };
}

export interface SandboxHUDState {
  title: string;
  subtitle: string;
  eventLog: { id: number; text: string; tone: 'info' | 'gold' | 'alert' | 'success'; age: number }[];
}

export interface PlayerInput {
  throttle: number;
  steer: number;
  strafe: number;
  lookDeltaX: number;
  lookDeltaY: number;
  handbrake: boolean;
  sprint: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
  enterExitVehicle: boolean;
  interact: boolean;
  /** [E] is down: a printer is collected from on release and picked up after a hold (#287) */
  interactHeld: boolean;
  /** [J] is down: a hold sets the Alarm Jammer down (#24) */
  jam?: boolean;
  drop: boolean;
  /** [F] on foot: gives what you hold to someone close, or opens the give-cash prompt beside a friend with an empty hand (#778) */
  give: boolean;
  toggleMask: boolean;
  /** [X] is still down: the hold runs only while it is */
  maskHeld: boolean;
  /** One click of the trigger */
  fireSidearm: boolean;
  /** The trigger is down: automatic guns keep firing */
  fireHeld?: boolean;
  /** Fit or remove the held gun's suppressor */
  toggleSuppressor?: boolean; // [Q]: the suppressor, or the tension meter while a fish is on
  /** Jump on foot (Space) */
  jump: boolean;
  /** Aim on foot (hold right mouse) */
  aim: boolean;
  /**
   * Where the player is aiming: the camera position and its centre-of-screen direction (unit vector). Shots land
   * where the crosshair points. Null (headless harness) aims along the agent's yaw and pitch instead.
   */
  aimOrigin: Vec3 | null;
  aimDir: Vec3 | null;
  /** Mouse wheel notches since the last step: up is positive */
  wheel?: number;
  recover: boolean;
  lockCar: boolean;
  /** [F] held in a vehicle: the horn (#782) */
  horn?: boolean;
  /** Turn the radio's dial: -1 back, +1 on (#404) */
  tuneRadio?: number;
  /** At a tow truck's wheel, [Q] and [Z] held: 1 reels the winch in, -1 lets it out (#865) */
  winch?: -1 | 0 | 1;
  selectSlot: number | null;
  /** A plane's pitch (#255): +1 pulls the nose up, -1 pushes it down (mouse up/down, or R/F) */
  flightPitch?: number;
}

/** One shot (or dry-fire click) for the renderer to play back: tracer, muzzle flash, impact, sound. */
export interface ShotEvent {
  seq: number;
  shooterId: string;
  kind: 'shot' | 'dry';
  from: Vec3;
  to: Vec3;
  hit: 'agent' | 'vehicle' | 'world' | 'none';
  targetId: string | null;
  killed: boolean;
  gun: GunItemKind;
  suppressed: boolean;
  /** Where a shotgun's other pellets went */
  pellets?: { to: Vec3; hit: ShotEvent['hit'] }[];
  /** Fired in a friend's game, and when we heard of it (Date.now) */
  friendAtMs?: number;
}

export type DebugTargetId =
  | 'car'
  | 'garage_bridge'
  | 'plaza_ramp'
  | 'canal_stunt'
  | 'exit_bridges'
  | 'outskirts_bays'
  | 'rooftop_ramp'
  | 'city';

export type DebugAngleId = 'approach' | 'side' | 'ground' | 'overview';

export interface SpatialIssue {
  severity: 'error' | 'warning';
  code: string;
  entityId: string;
  message: string;
}

export interface SpatialValidationReport {
  passed: boolean;
  checkedBuildings: number;
  checkedInteriors: number;
  checkedDecks: number;
  checkedPillars: number;
  checkedRamps: number;
  checkedBridges: number;
  checkedGantries: number;
  checkedSpawns: number;
  checkedTunnels: number;
  issues: SpatialIssue[];
}
