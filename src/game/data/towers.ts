import { pieceProp, pieceUse, type Piece } from './furniture';
import type { Site } from './sites';
import type { BuildingDef, CityConfig, DoorSide, ElevatorDef, PropDef } from './types';
import { TOWER_STATIONS, type TowerStation } from './creditTower';

/**
 * The other five playable skyscrapers (#241). Every one has a street lobby, a glass top floor inside a terrace, and a
 * roof, joined by an elevator at the back; what fills them is each tower's own list of furniture. Local metres round
 * the tower's centre with the street doors at -z, turned to face the tower's own street.
 */
export interface TowerSpec {
  id: string;
  sign: string;
  /** Quarter turns that bring the street doors round: 0 north, 1 west, 2 south */
  turn: 0 | 1 | 2;
  /** The top floor's height. The roof is CROWN_H above it */
  topY: number;
  floors: number;
  topLabel: string;
  roofLabel: string;
  theme: 'auto' | 'neon' | 'reserve' | 'exchange' | 'apex';
  roofStyle: 'helipad' | 'deck';
  /** Turnstiles across the lobby */
  gate: boolean;
  approach: { roadNodeId: string; via: [number, number][] };
  lobby: Piece[];
  top: Piece[];
  roof: Piece[];
}
export const CROWN_H = 6;
export const LOBBY_H = 5.2;
export const TOP_H = 4.4;
/** How far the glass top floor stands in from the walls below */
export const TERRACE = 4;
export const CAB_W = 2.8;
export const CAB_D = 2.4;

const LOBBY_NOTE = (rows: string) => ({ action: 'Read the directory', text: `DIRECTORY: ${rows}` });

export const TOWERS: TowerSpec[] = [
  {
    id: 'bldg_auto_tower', sign: 'CHROME AUTO TOWER', turn: 0, topY: 46, floors: 11, topLabel: 'DESIGN STUDIO', roofLabel: 'HELIPAD',
    theme: 'auto', roofStyle: 'helipad', gate: false, approach: { roadNodeId: 'n_ne', via: [[160, -132]] },
    lobby: [
      { kind: 'show_car', x: -8.4, z: -7.6, color: 0xc23a3a }, { kind: 'show_car', x: 8.4, z: -7.6, color: 0x2f7f8c },
      { kind: 'engine', x: -11.6, z: 1.4, text: 'PLAQUE: "Chrome Auto V8, 1961. Still starts. Please do not start it."', action: 'Read the plaque' },
      { kind: 'engine', x: -7.6, z: 1.4 },
      { kind: 'counter', x: 9.2, z: 2.2, turn: 2, len: 5 }, { kind: 'terminal', x: 9.2, z: 4.6, turn: 0 },
      { kind: 'sofa', x: 13.4, z: -1.6, turn: 3, len: 2.8 }, { kind: 'table', x: 10.9, z: -1.6, len: 0.9, dep: 1.5 },
      { kind: 'directory', x: -4.4, z: -1.6, turn: 2, ...LOBBY_NOTE('1 Showroom · 2-10 Chrome Auto, staff only · 11 Design Studio and Terrace · R Helipad') },
      { kind: 'plant', x: -13.8, z: -13.6 }, { kind: 'plant', x: 13.8, z: -13.6 }, { kind: 'plant', x: -13.8, z: 5.2 },
      { kind: 'files', x: -8, z: 14.1, turn: 2, len: 5 }, { kind: 'coffee', x: 7, z: 14.1, turn: 2 }, { kind: 'cafe', x: 10.6, z: 13 }, { kind: 'stool', x: 11.7, z: 13, turn: 3 },
    ],
    top: [
      { kind: 'clay', x: -6.6, z: -4.2, text: 'CLAY TAG: "1988 coupe, study 14. The boss wants it lower."', action: 'Read the tag' },
      { kind: 'drafting', x: 4.4, z: -7.6 }, { kind: 'drafting', x: 7.4, z: -7.6 }, { kind: 'stool', x: 4.4, z: -6.3, turn: 2 }, { kind: 'stool', x: 7.4, z: -6.3, turn: 2 },
      { kind: 'drafting', x: 4.4, z: -3.4 }, { kind: 'drafting', x: 7.4, z: -3.4 }, { kind: 'stool', x: 4.4, z: -2.1, turn: 2 }, { kind: 'stool', x: 7.4, z: -2.1, turn: 2 },
      { kind: 'desk', x: 7, z: 4.6, turn: 2, text: 'MEMO: "No more fins. I mean it this time."', action: 'Read the memo' }, { kind: 'chair', x: 7, z: 6, turn: 2 },
      { kind: 'armchair', x: 5.6, z: 2.4 }, { kind: 'armchair', x: 8.4, z: 2.4 }, { kind: 'floor_lamp', x: 9.9, z: 6 }, { kind: 'table', x: -4.6, z: 1.6, len: 2.6, dep: 1.3 }, { kind: 'floor_lamp', x: -3, z: -7.6 }, { kind: 'files', x: -7.6, z: 10.1, turn: 2, len: 3 },
      { kind: 'bookcase', x: 7, z: 10.2, turn: 2, len: 5 }, { kind: 'engine', x: -9.2, z: 2.2 }, { kind: 'bench', x: -6.8, z: 5.4, turn: 2, len: 4 },
      { kind: 'coffee', x: -4, z: 10.1, turn: 2 }, { kind: 'plant', x: -10.1, z: -10.1 }, { kind: 'plant', x: 10.1, z: -10.1 },
    ],
    roof: [{ kind: 'scope', x: -9.8, z: -9.8, turn: 3 }, { kind: 'ac', x: 6.5, z: 9.2, turn: 2 }, { kind: 'ac', x: -6.5, z: 9.2, turn: 2 }],
  },
  {
    id: 'bldg_lab_spire', sign: 'NEON SYSTEMS', turn: 1, topY: 38, floors: 9, topLabel: 'COMPUTER FLOOR', roofLabel: 'ANTENNA DECK',
    theme: 'neon', roofStyle: 'deck', gate: true, approach: { roadNodeId: 'n_mc', via: [[0, 14]] },
    lobby: [
      { kind: 'screens', x: -11.2, z: -5.2, turn: 1, len: 6 }, { kind: 'sofa', x: -7.6, z: -5.2, turn: 3, len: 3.4, color: 0x2f5f78 },
      { kind: 'counter', x: 8.2, z: -4.4, turn: 3, len: 4.4 }, { kind: 'terminal', x: 10.4, z: -4.4, turn: 1 },
      { kind: 'mainframe', x: 10.6, z: 5.4, turn: 3 }, { kind: 'mainframe', x: 10.6, z: 7.1, turn: 3 }, { kind: 'mainframe', x: 10.6, z: 8.8, turn: 3 },
      { kind: 'directory', x: -3.9, z: -3.4, turn: 2, ...LOBBY_NOTE('1 Reception · 2-8 Neon Systems, badge only · 9 Computer Floor and Terrace · R Antenna Deck') },
      { kind: 'plant', x: -10.6, z: -11.4 }, { kind: 'plant', x: 10.6, z: -11.4 },
      { kind: 'coffee', x: -6, z: 12.1, turn: 2 }, { kind: 'cafe', x: -9, z: 11.4 }, { kind: 'jukebox', x: 6, z: 12.1, turn: 2 },
    ],
    top: [
      { kind: 'mainframe', x: -7, z: -6.6, turn: 1 }, { kind: 'mainframe', x: -7, z: -4.9, turn: 1 }, { kind: 'mainframe', x: -7, z: -3.2, turn: 1 }, { kind: 'mainframe', x: -7, z: -1.5, turn: 1 },
      { kind: 'mainframe', x: -4.2, z: -6.6, turn: 1 }, { kind: 'mainframe', x: -4.2, z: -4.9, turn: 1 }, { kind: 'mainframe', x: -4.2, z: -3.2, turn: 1 },
      { kind: 'terminal', x: -6.4, z: 1.6, turn: 2, text: 'SCREEN: "BACKUP RUNNING. 4,113 DISKETTES REMAIN."', action: 'Read the screen' }, { kind: 'chair', x: -6.4, z: 3, turn: 2 },
      { kind: 'bench', x: 6.9, z: -5.4, turn: 3, len: 4.4 }, { kind: 'stool', x: 5.7, z: -6.2, turn: 1 }, { kind: 'stool', x: 5.7, z: -4.6, turn: 1 },
      { kind: 'bench', x: 6.9, z: 0.4, turn: 3, len: 3.6 }, { kind: 'stool', x: 5.7, z: 0.4, turn: 1 },
      { kind: 'desk', x: 5.4, z: 4.8, turn: 2, len: 2.4, text: 'NOTE: "It asked me what I dream about. Unplugged it. Monday problem."', action: 'Read the note' }, { kind: 'chair', x: 5.4, z: 6.2, turn: 2 },
      { kind: 'coffee', x: -4, z: 8.1, turn: 2 }, { kind: 'plant', x: 7.1, z: -8.1 }, { kind: 'files', x: -7.3, z: 6, turn: 1, len: 3 }, { kind: 'terminal', x: -3.6, z: 1.6, turn: 2 }, { kind: 'chair', x: -3.6, z: 3, turn: 2 }, { kind: 'floor_lamp', x: 3, z: -7.8 }, { kind: 'bench', x: 3.6, z: -2.4, turn: 3, len: 3 },
    ],
    roof: [{ kind: 'dish', x: -5, z: -5.6 }, { kind: 'dish', x: 5, z: -5.6 }, { kind: 'dish', x: -5.4, z: 0.6 }, { kind: 'ac', x: 5.6, z: 1.6, turn: 3 }, { kind: 'scope', x: 0, z: -7.8, turn: 2 }],
  },
  {
    id: 'bldg_north_west', sign: 'FEDERAL RESERVE ANNEX', turn: 2, topY: 28, floors: 8, topLabel: "GOVERNOR'S FLOOR", roofLabel: 'ROOF GARDEN',
    theme: 'reserve', roofStyle: 'deck', gate: true, approach: { roadNodeId: 'n_nc', via: [[-56, -132]] },
    lobby: [
      { kind: 'counter', x: -11.6, z: -2.6, turn: 1, len: 7 }, { kind: 'counter', x: 11.6, z: -2.6, turn: 3, len: 7 },
      { kind: 'terminal', x: -14, z: -4.4, turn: 3 }, { kind: 'terminal', x: -14, z: -1, turn: 3 }, { kind: 'terminal', x: 14, z: -4.4, turn: 1 }, { kind: 'terminal', x: 14, z: -1, turn: 1 },
      { kind: 'statue', x: -4.6, z: -5.4, text: 'PLINTH: "The Scales, 1913. They have never balanced."', action: 'Read the plinth' }, { kind: 'booth', x: 4.6, z: -7.2, turn: 2 },
      { kind: 'flag', x: -16.6, z: -9.6 }, { kind: 'flag', x: 16.6, z: -9.6 }, { kind: 'vault', x: -13, z: 9.9, turn: 2 }, { kind: 'safe', x: -9.4, z: 9.8, turn: 2 },
      { kind: 'files', x: 12.4, z: 10, turn: 2, len: 6 }, { kind: 'sofa', x: 9.6, z: -8.9, turn: 0, len: 3 }, { kind: 'sofa', x: -9.6, z: -8.9, turn: 0, len: 3 },
      { kind: 'directory', x: 4.4, z: -2.6, turn: 2, ...LOBBY_NOTE("1 Cash Hall · 2-7 Federal staff only · 8 Governor's Floor and Terrace · R Roof Garden") },
    ],
    top: [
      { kind: 'desk', x: 9.4, z: 2.2, turn: 2, len: 3, text: 'LETTER: "We counted it twice. It is still more than we printed."', action: 'Read the letter' }, { kind: 'chair', x: 9.4, z: 3.7, turn: 2 },
      { kind: 'armchair', x: 8.2, z: 0.1, turn: 0 }, { kind: 'armchair', x: 10.8, z: 0.1, turn: 0 }, { kind: 'bookcase', x: 9.4, z: 6.1, turn: 2, len: 6 },
      { kind: 'flag', x: 12.8, z: 4.4 }, { kind: 'globe', x: 5.6, z: 4 }, { kind: 'sofa', x: 4.8, z: -0.7, turn: 2, len: 3 }, { kind: 'floor_lamp', x: 8.8, z: -5.6 }, { kind: 'floor_lamp', x: -4, z: -5.8 }, { kind: 'safe', x: -13, z: 2, turn: 1 }, { kind: 'armchair', x: -7.4, z: 3, turn: 0 }, { kind: 'armchair', x: -4.6, z: 3, turn: 0 }, { kind: 'sofa', x: 6, z: -5.6, turn: 0, len: 3.2 }, { kind: 'table', x: 6, z: -3 },
      { kind: 'table', x: -8.4, z: -2.6, len: 5.6, dep: 1.7 }, { kind: 'chair', x: -10.4, z: -4.2, turn: 0 }, { kind: 'chair', x: -8.4, z: -4.2, turn: 0 }, { kind: 'chair', x: -6.4, z: -4.2, turn: 0 },
      { kind: 'chair', x: -10.4, z: -1, turn: 2 }, { kind: 'chair', x: -8.4, z: -1, turn: 2 }, { kind: 'chair', x: -6.4, z: -1, turn: 2 },
      { kind: 'files', x: -9.4, z: 6, turn: 2, len: 6 }, { kind: 'coffee', x: -4.2, z: 6, turn: 2 }, { kind: 'plant', x: -13.1, z: -6.1 }, { kind: 'plant', x: 13.1, z: -6.1 },
    ],
    roof: [
      { kind: 'planter', x: -8, z: -4.8, len: 6 }, { kind: 'planter', x: 8, z: -4.8, len: 6 }, { kind: 'planter', x: -8, z: 0.8, len: 6 }, { kind: 'planter', x: 8, z: 0.8, len: 6 },
      { kind: 'sofa', x: -8, z: -2.9, turn: 0, len: 2.4, color: 0x7a5a3c }, { kind: 'sofa', x: 8, z: -2.9, turn: 0, len: 2.4, color: 0x7a5a3c }, { kind: 'scope', x: 0, z: -5.9, turn: 2 }, { kind: 'ac', x: 9, z: 5, turn: 2 },
    ],
  },
  {
    id: 'link_western_exchange', sign: 'WESTERN EXCHANGE', turn: 0, topY: 27, floors: 7, topLabel: 'TRADING FLOOR', roofLabel: 'ROOF',
    theme: 'exchange', roofStyle: 'deck', gate: false, approach: { roadNodeId: 'exchange_loading_east', via: [[-72, -228]] },
    lobby: [
      { kind: 'terminal', x: -11, z: -7.4 }, { kind: 'chair', x: -11, z: -6.1, turn: 2 }, { kind: 'terminal', x: -7.6, z: -7.4 }, { kind: 'chair', x: -7.6, z: -6.1, turn: 2 },
      { kind: 'terminal', x: -11, z: -3 }, { kind: 'chair', x: -11, z: -1.7, turn: 2 }, { kind: 'terminal', x: -7.6, z: -3 }, { kind: 'chair', x: -7.6, z: -1.7, turn: 2 },
      { kind: 'counter', x: 9.6, z: -2, turn: 3, len: 5 }, { kind: 'files', x: 13.6, z: -2, turn: 3, len: 4 }, { kind: 'sofa', x: 8.4, z: -10.4, turn: 0, len: 3.2 }, { kind: 'table', x: 8.4, z: -8.4 },
      { kind: 'directory', x: -4.3, z: -1.8, turn: 2, ...LOBBY_NOTE('1 Brokers · 2-6 Members only · 7 Trading Floor and Terrace · R Roof') },
      { kind: 'plant', x: -13.4, z: -11.2 }, { kind: 'plant', x: 13.4, z: -11.2 }, { kind: 'safe', x: -9, z: 11.4, turn: 2 }, { kind: 'coffee', x: 7, z: 11.5, turn: 2 },
    ],
    top: [
      { kind: 'terminal', x: -8, z: -5.4 }, { kind: 'terminal', x: -5, z: -5.4 }, { kind: 'chair', x: -8, z: -4.1, turn: 2 }, { kind: 'chair', x: -5, z: -4.1, turn: 2 },
      { kind: 'terminal', x: -8, z: -1.4 }, { kind: 'terminal', x: -5, z: -1.4 }, { kind: 'chair', x: -8, z: -0.1, turn: 2 }, { kind: 'chair', x: -5, z: -0.1, turn: 2 },
      { kind: 'terminal', x: 8, z: -5.4 }, { kind: 'terminal', x: 5, z: -5.4 }, { kind: 'chair', x: 8, z: -4.1, turn: 2 }, { kind: 'chair', x: 5, z: -4.1, turn: 2 },
      { kind: 'terminal', x: 8, z: -1.4, text: 'SCREEN: "SELL. SELL. SELL. BUY LUNCH."', action: 'Read the screen' }, { kind: 'terminal', x: 5, z: -1.4 }, { kind: 'chair', x: 8, z: -0.1, turn: 2 }, { kind: 'chair', x: 5, z: -0.1, turn: 2 },
      { kind: 'counter', x: -6.6, z: 3.2, turn: 2, len: 4.4 }, { kind: 'floor_lamp', x: 9.6, z: 3 }, { kind: 'desk', x: 7, z: 4.2, turn: 2, len: 2.6 }, { kind: 'chair', x: 7, z: 5.6, turn: 2 }, { kind: 'coffee', x: -4, z: 7.6, turn: 2 }, { kind: 'files', x: -7.6, z: 7.6, turn: 2 }, { kind: 'plant', x: -9.6, z: -7.6 }, { kind: 'plant', x: 9.6, z: -7.6 },
    ],
    roof: [{ kind: 'tank', x: 6.4, z: -3.4 }, { kind: 'ac', x: -6.6, z: -5.2 }, { kind: 'ac', x: -6.6, z: 5.8, turn: 2 }, { kind: 'scope', x: 0, z: -7.4, turn: 2 }],
  },
  {
    id: 'bldg_north_east', sign: 'APEX TOWER', turn: 2, topY: 24, floors: 6, topLabel: 'SKY LOUNGE', roofLabel: 'POOL DECK',
    theme: 'apex', roofStyle: 'deck', gate: false, approach: { roadNodeId: 'n_nc', via: [[58, -132]] },
    lobby: [
      { kind: 'counter', x: 9.4, z: -3.4, turn: 3, len: 4.6 }, { kind: 'terminal', x: 12, z: -3.4, turn: 1 },
      { kind: 'coffee', x: -14.6, z: -5.6, turn: 1 }, { kind: 'coffee', x: -14.6, z: -2.4, turn: 1 }, { kind: 'counter', x: -12.4, z: -4, turn: 1, len: 5 },
      { kind: 'cafe', x: -8.6, z: -7.4 }, { kind: 'stool', x: -9.8, z: -7.4, turn: 1 }, { kind: 'stool', x: -7.4, z: -7.4, turn: 3 }, { kind: 'cafe', x: -8.6, z: -2.4 }, { kind: 'stool', x: -9.8, z: -2.4, turn: 1 }, { kind: 'stool', x: -7.4, z: -2.4, turn: 3 },
      { kind: 'sofa', x: 7.4, z: -8.7, turn: 0, len: 3.2, color: 0x5d4a86 }, { kind: 'table', x: 7.4, z: -6.8 }, { kind: 'sculpture', x: 5.8, z: 1 },
      { kind: 'directory', x: -4.4, z: 0, turn: 2, ...LOBBY_NOTE('1 Lobby and Cafe · 2-5 Offices · 6 Sky Lounge and Terrace · R Pool Deck') },
      { kind: 'plant', x: -14.8, z: -9.6 }, { kind: 'plant', x: 14.8, z: -9.6 }, { kind: 'files', x: 9, z: 10, turn: 2, len: 4 }, { kind: 'jukebox', x: -8, z: 10, turn: 2 },
    ],
    top: [
      { kind: 'bar', x: -8.6, z: 2, turn: 2, len: 5 }, { kind: 'stool', x: -10.2, z: 0.9, turn: 0 }, { kind: 'stool', x: -8.6, z: 0.9, turn: 0 }, { kind: 'stool', x: -7, z: 0.9, turn: 0 }, { kind: 'bookcase', x: -8.6, z: 4.6, turn: 2, len: 5 },
      { kind: 'piano', x: -9.4, z: -4.6, turn: 1, text: 'SHEET MUSIC: "Harbor Lights, in C. Play it like the rent is due."', action: 'Read the sheet music' },
      { kind: 'sofa', x: 6.4, z: -5.4, turn: 0, len: 3.6, color: 0x5d4a86 }, { kind: 'sofa', x: 10.6, z: -2.6, turn: 3, len: 3, color: 0x5d4a86 }, { kind: 'table', x: 7, z: -2.8 },
      { kind: 'jukebox', x: 10.8, z: 5.9, turn: 2 }, { kind: 'sofa', x: 3.4, z: -2.8, turn: 1, len: 2.6, color: 0x5d4a86 }, { kind: 'floor_lamp', x: 3.4, z: -5.6 }, { kind: 'cafe', x: -4.2, z: -4.6 }, { kind: 'stool', x: -5.4, z: -4.6, turn: 1 }, { kind: 'stool', x: -3, z: -4.6, turn: 3 }, { kind: 'floor_lamp', x: -11, z: 3.4 }, { kind: 'cafe', x: 6, z: 3 }, { kind: 'stool', x: 4.8, z: 3, turn: 1 }, { kind: 'stool', x: 7.2, z: 3, turn: 3 }, { kind: 'plant', x: -11.1, z: 0 }, { kind: 'plant', x: 11.1, z: -6.1 },
    ],
    roof: [
      { kind: 'pool', x: 6.4, z: -3.4, len: 7, dep: 4 }, { kind: 'lounger', x: -4.4, z: -4.6 }, { kind: 'lounger', x: -6.4, z: -4.6 }, { kind: 'lounger', x: -8.4, z: -4.6 },
      { kind: 'planter', x: -7, z: 0.6, len: 5 }, { kind: 'bar', x: 7.4, z: 3, turn: 2, len: 3.4 }, { kind: 'scope', x: 0, z: -5.9, turn: 2 }, { kind: 'ac', x: -7.4, z: 5, turn: 2 },
    ],
  },
];

export const towerOf = (buildingId: string): TowerSpec | undefined => TOWERS.find(({ id }) => buildingId === id || buildingId === `${id}_top`);

/** A tower's own frame: local -z is its street side */
export function towerFrame(spec: TowerSpec, b: Pick<BuildingDef, 'x' | 'z' | 'width' | 'depth'>) {
  const side = spec.turn === 1;
  const W = side ? b.depth : b.width;
  const D = side ? b.width : b.depth;
  const turned = (lx: number, lz: number) => (spec.turn === 0 ? [lx, lz] : spec.turn === 1 ? [lz, -lx] : [-lx, -lz]);
  const at = (lx: number, lz: number) => ({ x: b.x + turned(lx, lz)[0], z: b.z + turned(lx, lz)[1] });
  return { W, D, side, at, turned, cabZ: D / 2 - 6.1, yaw: (spec.turn * Math.PI) / 2 };
}

const MARBLE: Record<TowerSpec['theme'], number> = { auto: 0xcfd2d2, neon: 0x9fb0ba, reserve: 0xd8d0bf, exchange: 0xb9ae98, apex: 0xd5cad2 };
const SIDES: DoorSide[][] = [['north', 'east'], ['west', 'north'], ['south', 'west']];

function build(spec: TowerSpec, b: BuildingDef) {
  const f = towerFrame(spec, b);
  const { W, D, cabZ, at } = f;
  const roofY = spec.topY + CROWN_H;
  const cw = W - TERRACE * 2;
  const cd = D - TERRACE * 2;
  const props: PropDef[] = [];
  const stations: TowerStation[] = [];
  const short = `tw_${spec.theme}`;
  const wall = (id: string, lx: number, lz: number, w: number, d: number, h: number, y: number, color = MARBLE[spec.theme], kind: PropDef['kind'] = 'partition') =>
    props.push({ id: `${short}_${id}`, kind, ...at(lx, lz), baseY: y, width: f.side ? d : w, depth: f.side ? w : d, height: h, yaw: 0, color, solid: true });

  for (const [id, y, h] of [['f1', 0, LOBBY_H], ['top', spec.topY, CROWN_H - 0.4], ['roof', roofY, 3]] as const) {
    const front = cabZ - CAB_D / 2;
    for (const s of [-1, 1]) {
      wall(`${id}_cab_${s}`, s * 1.5, cabZ, 0.2, CAB_D + 0.2, h, y);
      wall(`${id}_pier_${s}`, s * 1.2, front, 0.8, 0.2, h, y);
    }
    wall(`${id}_cab_back`, 0, cabZ + CAB_D / 2 + 0.1, 3.2, 0.2, h, y);
  }
  for (const s of [-1, 1]) {
    wall(`core_${s}`, s * 4.3, cabZ + 0.15, 5.4, 3.1, LOBBY_H, 0);
    wall(`column_${s}`, s * 5.9, cabZ - 5.4 - (D - 22) / 4, 0.8, 0.8, LOBBY_H, 0);
  }
  for (const [id, w, d, y, t, h] of [['terrace', W, D, spec.topY, 0.4, 1.1], ['parapet', cw, cd, roofY, 0.3, 1.05]] as const) {
    for (const s of [-1, 1]) {
      wall(`${id}_z${s}`, 0, s * (d / 2 - t / 2), w, t, h, y);
      wall(`${id}_x${s}`, s * (w / 2 - t / 2), 0, t, d, h, y);
    }
  }
  const gate: Piece[] = !spec.gate ? [] : [
    ...[-3, -1, 1, 3].map((x): Piece => ({ kind: 'turnstile', x, z: cabZ - 3.4 })),
    ...[-1, 1].map((s): Piece => ({ kind: 'rail', x: s * (W / 2 - 0.4 + 3.2) / 2, z: cabZ - 3.4, len: W / 2 - 3.6 })),
  ];
  const terrace: Piece[] = [
    ...[-1, 1].map((s): Piece => ({ kind: 'planter', x: s * cw * 0.29, z: -D / 2 + 1.1, len: 4 })),
    { kind: 'scope', x: W / 2 - 1.8, z: -D / 2 + 1.8, turn: 2 },
  ];
  const pieces = { f1: [...spec.lobby, ...gate], top: [...spec.top, ...terrace], roof: spec.roof };
  for (const [floor, y] of [['f1', 0], ['top', spec.topY], ['roof', roofY]] as const) {
    pieces[floor].forEach((p, i) => {
      const id = `${short}_${floor}_${p.kind}_${i}`;
      const turn = (p.turn ?? 0) + spec.turn;
      const pos = at(p.x, p.z);
      props.push(pieceProp(id, p, pos.x, pos.z, y, turn));
      const use = pieceUse(p);
      if (!use) return;
      stations.push({
        id, kind: use.kind, pos: { ...pos, y }, action: p.action ?? use.action,
        text: p.text ?? (use.kind === 'run' ? 'The machine hisses and fills a paper cup.' : undefined),
        ...(use.kind === 'sit' ? { yaw: (turn * Math.PI) / 2 } : {}), ...(use.kind === 'run' ? { runSec: 8 } : {}),
      });
    });
  }

  const [nx, nz] = f.turned(0, -1);
  const elevator: ElevatorDef = {
    id: `lift_${spec.id}`, buildingId: spec.id, label: b.name, ...at(0, cabZ), nx, nz, width: CAB_W, depth: CAB_D,
    stops: [
      { id: 'f1', label: 'LOBBY', short: '1', floor: 1, y: 0 },
      { id: 'top', label: spec.topLabel, short: String(spec.floors), floor: spec.floors, y: spec.topY },
      { id: 'roof', label: spec.roofLabel, short: 'R', floor: spec.floors + 1, y: roofY },
    ],
  };
  const p3 = (lx: number, lz: number) => ({ ...at(lx, lz), y: 0 });
  const node = (lz: number, yaw: number, baseY = 0) => ({ ...at(0, lz), baseY, yaw: yaw + f.yaw });
  const road = { roadNodeId: spec.approach.roadNodeId, via: spec.approach.via.map(([x, z]) => ({ x, y: 0, z })) };
  const site: Site = {
    id: spec.id, district: b.district, tierHint: 'full_interior',
    nodes: {
      front: { ...node(-D / 2 - 3, 0), approach: road },
      elevator_f1: { ...node(cabZ - 2.2, 0), approach: { ...road, via: [...road.via, p3(0, -D / 2), p3(0, cabZ - 5.3)] } },
      elevator_top: node(cabZ - 2.2, Math.PI, spec.topY),
      elevator_roof: node(cabZ - 2.2, Math.PI, roofY),
    },
  };
  const [doorSide, secondaryDoorSide] = SIDES[spec.turn];
  const body: BuildingDef = {
    ...b, height: spec.topY, crownHeight: undefined, crownInset: undefined, hasHelipad: undefined, hasRoofDetails: undefined, noNeonSign: true,
    interior: { doorSide, doorWidth: 4.4, doorHeight: 3.4, wallThickness: 0.4, floorColor: 0xb8ad98, role: 'front_shop', label: b.name.toUpperCase(), dressing: 'tower' },
  };
  const crown: BuildingDef = {
    id: `${spec.id}_top`, name: `${b.name} ${spec.topLabel.toLowerCase()}`, district: b.district, x: b.x, z: b.z, baseY: spec.topY,
    width: f.side ? cd : cw, depth: f.side ? cw : cd, height: CROWN_H, color: b.color, accentColor: b.accentColor, noRoofBeacon: true, noNeonSign: true,
    interior: { doorSide, secondaryDoorSide, doorWidth: 3.2, doorHeight: 2.9, wallThickness: 0.3, floorColor: 0x9a7152, role: 'front_shop', label: spec.topLabel, dressing: 'tower_top' },
  };
  const deck = (id: string, w: number, d: number, topY: number) =>
    ({ id: `${short}_${id}`, label: `${b.name} ${id}`, x: b.x, z: b.z, width: f.side ? d : w, depth: f.side ? w : d, topY, thickness: 0.4, color: 0x8b867c });
  return { pieces, props, stations, elevator, site, body, crown, decks: [deck('terrace', W, D, spec.topY), deck('roof', cw, cd, roofY)] };
}

/** What stands on each floor, for the renderer: the spec's own pieces plus the turnstiles and terrace fittings */
export const towerPieces = (spec: TowerSpec, b: BuildingDef) => build(spec, b).pieces;

/** Everything [E] can use in any tower. Filled when the city is built */
export const ALL_TOWER_STATIONS: TowerStation[] = [...TOWER_STATIONS];

export function addTowers(city: CityConfig): CityConfig {
  const built = TOWERS.map((spec) => {
    const b = city.buildings.find(({ id }) => id === spec.id);
    if (!b) throw new Error(`no building ${spec.id}`);
    return build(spec, b);
  });
  for (const s of built.flatMap(({ stations }) => stations)) if (!ALL_TOWER_STATIONS.some(({ id }) => id === s.id)) ALL_TOWER_STATIONS.push(s);
  return {
    ...city,
    buildings: city.buildings.flatMap((b) => {
      const t = built.find(({ body }) => body.id === b.id);
      return t ? [t.body, t.crown] : [b];
    }),
    props: [...city.props, ...built.flatMap(({ props }) => props)],
    decks: [...city.decks, ...built.flatMap(({ decks }) => decks)],
    sites: [...city.sites, ...built.map(({ site }) => site)],
    elevators: [...(city.elevators ?? []), ...built.map(({ elevator }) => elevator)],
  };
}
