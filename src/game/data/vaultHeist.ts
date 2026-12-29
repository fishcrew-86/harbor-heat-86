import type { Walk } from './jewelryHeist';
import type { CityConfig, Vec3 } from './types';

/**
 * Robbing the Pierlight Casino's vault (#103) and the Old Town Precinct's evidence cage (#105): what each building holds,
 * where its loose pieces can turn up, how long each job takes and what it pays. sim/vaultHeist.ts plays both. Positions are
 * Site nodes, authored with the buildings (casino.ts, evidenceLockup.ts).
 */
export type VaultId = 'casino' | 'lockup';
export const VAULT_IDS: readonly VaultId[] = ['casino', 'lockup'];

export const VAULT = {
  /** The quiet jobs */
  cardSec: 1, liftSec: 1.5, openSec: 2, cutSec: 3, handCutSec: 8, chainSec: 3,
  /** The loud ones */
  fitSec: 1.5, drillSec: 50, fixSec: 3,
  lightSec: 1.5, heavySec: 3,
  /** How far off a guard hears the drill, and how near they must be to see it, or the open vault, for what it is */
  drillHeard: 14, drillSeen: 5.5, openSeen: 4,
  warningSec: 12, jammerSec: 30,
  /** Once the bell has rung and the vault stands open, its time lock shuts it after this long */
  timeLockSec: 75,
  /** Officers in each wave after the bell */
  officersSec: 18, nextOfficersSec: 35, waves: [2, 3, 4],
  pullSec: 4, seizeSec: 2,
  emptySec: 60, abandonedSec: 180, reopenSec: 600,
  cleanBonus: 1.2,
  /** Carrying a heavy bag, next to 0.78 for any other load that fills your hands */
  heavyPace: 0.68,
} as const;

export type WayIn = 'side' | 'back' | 'roof';
export const WAYS_IN: readonly WayIn[] = ['side', 'back', 'roof'];

export interface LootDef {
  name: string;
  value: number;
  heavy: boolean;
  /** The one everybody hopes to find */
  best?: boolean;
}

export interface VaultDef {
  id: VaultId;
  buildingId: string;
  name: string;
  /** The room with the money, as in "the vault" */
  room: string;
  guard: string;
  /** Guards in police uniform */
  cops?: true;
  doorId: string;
  /** Where the keycard can lie, next to a guard's belt */
  cards: { node: string; where: string }[];
  alarms: { node: string; where: string }[];
  chains: Record<WayIn, { doorId: string | null; name: string }>;
  walks: string[];
  /** Rounds each of the two guards can be on tonight */
  rounds: [string[], string[]][];
  loot: LootDef[];
  shelves: number;
  officersFrom: string[];
  sweep: string;
  /** Where visitors may go, in metres from the building's centre: the rest inside is for staff */
  open: { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }[];
  /** The yard with the getaway spot: a bag set down there is still everyone's */
  yard: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const bags = (n: number, name: string, value: number): LootDef[] => Array.from({ length: n }, () => ({ name, value, heavy: false }));
/** A round is a list of stops; `a b c` walks there and back */
const rounds = (a: string[], b: string[]): [string[], string[]][] => a.flatMap((x) => b.map((y): [string[], string[]] => [x.split(' '), y.split(' ')]));

export const VAULTS: Record<VaultId, VaultDef> = {
  casino: {
    id: 'casino', buildingId: 'bldg_pierlight_casino', name: 'Pierlight Casino', room: 'vault', guard: 'Casino Guard', doorId: 'cas_vault_door',
    cards: [{ node: 'card_cage', where: 'cashier cage' }, { node: 'card_security', where: 'security room upstairs' }, { node: 'card_suite', where: 'hotel suite upstairs' }],
    alarms: [{ node: 'alarm_security', where: 'security room upstairs' }, { node: 'alarm_back', where: 'deliveries room by the back door' }],
    chains: { side: { doorId: 'bldg_pierlight_casino_door_south', name: 'side door' }, back: { doorId: 'bldg_pierlight_casino_door_north', name: 'service door' }, roof: { doorId: null, name: 'roof hatch' } },
    walks: [
      'street front lobby aisle_e aisle_m aisle_w floor_nw cage_door cage_n cage_s count_door count_e count vault_front vault_in vault_m vault_s',
      'floor_nw floor_n floor_ne desk lobby side_in side_out', 'side_in stair_foot stair_top gallery mezz_w staff_door hub_n hub hub_w',
      'mezz_w mezz_m mezz_e', 'hub hub_s suite_n suite', 'count_e pass deliver service yard_s yard getaway', 'yard gate lane',
    ],
    rounds: rounds(
      ['lobby aisle_m aisle_w floor_nw floor_n desk', 'aisle_w lobby side_in stair_foot', 'floor_ne floor_nw aisle_w aisle_e'],
      ['cage_n cage_s count deliver', 'gallery hub_n hub_w suite', 'mezz_e gallery hub hub_s', 'cage_s count vault_front deliver yard_s'],
    ),
    loot: [...bags(3, 'Chip bag', 5000), { name: 'Gold bars', value: 6500, heavy: true }, { name: 'High roller gold', value: 8500, heavy: true, best: true }],
    shelves: 6, officersFrom: ['street', 'lane'], sweep: 'aisle_w',
    open: [{ minX: -6, maxX: 17, minZ: -11, maxZ: 11, maxY: 9 }],
    yard: { minX: -22, maxX: 17, minZ: -25, maxZ: -11 },
  },
  lockup: {
    id: 'lockup', buildingId: 'bldg_evidence_lockup', name: 'Old Town Precinct', room: 'evidence cage', guard: 'Desk Officer', cops: true, doorId: 'lck_cage_gate',
    cards: [{ node: 'card_desk', where: 'front desk' }, { node: 'card_records', where: 'records office' }, { node: 'card_security', where: 'security room upstairs' }],
    alarms: [{ node: 'alarm_security', where: 'security room upstairs' }, { node: 'alarm_back', where: 'squad room by the back door' }],
    chains: { side: { doorId: 'bldg_evidence_lockup_door_west', name: 'alley door' }, back: { doorId: 'bldg_evidence_lockup_door_north', name: 'back door' }, roof: { doorId: null, name: 'roof hatch' } },
    walks: [
      'street front lobby gate_s gate_n squad_s squad_se squad_e squad_ne squad_n squad_nw cage_front squad_w squad_sw records_e records side_in side_out',
      'gate_n behind_desk', 'gate_n stair_foot stair_top walkway walkway_w sec_gap sec_n sec sec_s sec_door lockers lockers_s', 'records records_s',
      'cage_front cage_in cage', 'squad_nw back_in back yard_s yard getaway gate alley', 'gate_n squad_sw',
    ],
    rounds: rounds(
      ['behind_desk gate_n squad_e squad_n', 'squad_sw squad_nw squad_ne gate_n', 'lobby gate_n squad_sw cage_front'],
      ['records records_s squad_w', 'walkway sec sec_s lockers_s', 'squad_nw back_in yard_s squad_w', 'records_s side_in squad_w squad_nw'],
    ),
    loot: [...bags(3, 'Seized cash', 4700), { name: 'Guns and gold', value: 5400, heavy: true }, { name: 'Drug bust gold', value: 6500, heavy: true, best: true }],
    shelves: 6, officersFrom: ['street', 'alley'], sweep: 'squad_w',
    open: [{ minX: -6, maxX: 6, minZ: 4.9, maxZ: 13, maxY: 3.5 }],
    yard: { minX: -22, maxX: 18, minZ: -40, maxZ: -13 },
  },
};

export type Spot = Vec3 & { yaw: number };
export interface VaultPlaces {
  center: Vec3;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  walk: Walk;
  cards: Spot[];
  alarms: Spot[];
  chains: Record<WayIn, Spot>;
  shelves: Spot[];
  /** In front of the vault door, facing whoever wants it open */
  lock: Spot;
  shownOut: Spot;
  getaway: Spot;
}

export function vaultPlaces(city: CityConfig, def: VaultDef): VaultPlaces | null {
  const site = city.sites.find(({ id }) => id === def.buildingId);
  const shell = city.buildings.find(({ id }) => id === def.buildingId);
  if (!site || !shell) return null;
  const at = (id: string): Spot => {
    const n = site.nodes[id];
    if (!n) throw new Error(`${def.name} has no node ${id}`);
    return { x: n.x, y: n.baseY ?? 0, z: n.z, yaw: n.yaw };
  };
  const walk: Walk = { nodes: {}, next: {} };
  for (const line of def.walks) line.split(' ').forEach((id, i, ids) => {
    walk.nodes[id] = at(`walk_${id}`);
    const next = walk.next[id] ??= [];
    for (const other of [ids[i - 1], ids[i + 1]]) if (other && !next.includes(other)) next.push(other);
  });
  return {
    center: { x: shell.x, y: shell.baseY, z: shell.z },
    bounds: { minX: shell.x - shell.width / 2, maxX: shell.x + shell.width / 2, minZ: shell.z - shell.depth / 2, maxZ: shell.z + shell.depth / 2 },
    walk,
    cards: def.cards.map(({ node }) => at(node)),
    alarms: def.alarms.map(({ node }) => at(node)),
    chains: { side: at('chain_side'), back: at('chain_back'), roof: at('chain_roof') },
    shelves: Array.from({ length: def.shelves }, (_, i) => at(`shelf_${i}`)),
    lock: at('vault_lock'),
    shownOut: at('shown_out'),
    getaway: at('getaway'),
  };
}

/** The casino's blast door turns on a hinge beside its opening: where that is, and how it lies along the count room's wall */
export const BLAST_DOOR = { hingeX: 1.35, hingeOut: 0.4, width: 2.4, open: 1.45, shut: Math.PI };
