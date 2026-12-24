import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, ElevatorDef, PropDef } from './types';

type SiteNode = Site['nodes'][string];

/**
 * Harbor Credit Tower (#240, #241): the first playable skyscraper. Local metres around the tower's centre (east = +x,
 * south = +z); the street doors face North Ring Street. Three floors are playable: the lobby, the executive floor in
 * the glass crown with a terrace round it, and the helipad on top. The elevator skips everything between.
 */
export const TOWER_ID = 'bldg_credit_tower';
export const TOWER_TOP_ID = 'bldg_credit_tower_top';
const CX = -74;
const CZ = -98;
const W = 30;
const D = 26;
/** The terrace and executive floor, and the helipad above it */
export const TOP_Y = 44;
export const ROOF_Y = 50;
export const CROWN_W = 22;
export const CROWN_D = 18;
export const LOBBY_CEILING = 5.2;
export const TOP_CEILING = 4.4;
/** The elevator's cab, in local metres; its doors face north */
export const CAB = { x: 0, z: 6.9, width: 2.8, depth: 2.4 };

const at = (lx: number, lz: number) => ({ x: CX + lx, z: CZ + lz });
const p3 = (lx: number, lz: number, y = 0) => ({ ...at(lx, lz), y });
const solid = (id: string, kind: PropDef['kind'], lx: number, lz: number, width: number, depth: number, height: number,
  color: number, baseY = 0): PropDef => ({ id: `ct_${id}`, kind, ...at(lx, lz), baseY, width, depth, height, yaw: 0, color, solid: true });

const MARBLE = 0xcfc6b4;
const WALNUT = 0x5a3825;
const BRASS = 0xa9884a;
const LEATHER = 0x5b2f2a;
const STONE = 0xb9b0a0;

/** The cab's walls at one stop, and the piers either side of its doors */
const shaft = (id: string, y: number, h: number): PropDef[] => {
  const front = CAB.z - CAB.depth / 2;
  return [
    solid(`${id}_cab_w`, 'partition', -1.5, CAB.z, 0.2, CAB.depth + 0.2, h, MARBLE, y),
    solid(`${id}_cab_e`, 'partition', 1.5, CAB.z, 0.2, CAB.depth + 0.2, h, MARBLE, y),
    solid(`${id}_cab_s`, 'partition', 0, CAB.z + CAB.depth / 2 + 0.1, 3.2, 0.2, h, MARBLE, y),
    solid(`${id}_pier_w`, 'partition', -1.2, front, 0.8, 0.2, h, MARBLE, y),
    solid(`${id}_pier_e`, 'partition', 1.2, front, 0.8, 0.2, h, MARBLE, y),
  ];
};

const lobby: PropDef[] = [
  ...shaft('f1', 0, LOBBY_CEILING),
  solid('core_w', 'partition', -4.3, 7.05, 5.4, 3.1, LOBBY_CEILING, MARBLE),
  solid('core_e', 'partition', 4.3, 7.05, 5.4, 3.1, LOBBY_CEILING, MARBLE),
  ...[-6.6, 6.6].flatMap((x) => [-8.6, -1.6].map((z, i) => solid(`column_${x < 0 ? 'w' : 'e'}${i}`, 'partition', x, z, 0.9, 0.9, LOBBY_CEILING, STONE))),
  solid('reception', 'counter', 10, -5, 1.1, 5.6, 1.12, WALNUT),
  solid('reception_back', 'counter', 13.9, -5, 0.6, 4.4, 2.1, WALNUT),
  // the turnstile line: four posts with three ways through, and rails to the walls
  ...[-3, -1, 1, 3].map((x, i) => solid(`turnstile_${i}`, 'counter', x, 1.6, 0.34, 1.5, 1.05, BRASS)),
  solid('rail_w', 'railing', -8.9, 1.6, 11.4, 0.12, 1.05, BRASS),
  solid('rail_e', 'railing', 8.9, 1.6, 11.4, 0.12, 1.05, BRASS),
  solid('directory', 'counter', -4.6, -3.2, 2.2, 0.36, 2.2, WALNUT),
  // the waiting lounge
  solid('sofa_lobby_w', 'counter', -13.2, -6, 1.1, 3.4, 0.82, LEATHER),
  solid('sofa_lobby_s', 'counter', -10.2, -2.7, 3.2, 1.1, 0.82, LEATHER),
  solid('lobby_table', 'table', -10.2, -6, 1.5, 1.5, 0.46, WALNUT),
  solid('lobby_plant_nw', 'counter', -13.5, -11.4, 1, 1, 0.8, STONE),
  solid('lobby_plant_ne', 'counter', 13.5, -11.4, 1, 1, 0.8, STONE),
  // behind the elevators: mail boxes and pay phones
  solid('mailboxes', 'counter', -7, 12.3, 6, 0.5, 2, BRASS),
  solid('phones', 'counter', 7, 12.3, 3.2, 0.5, 2.1, WALNUT),
];

const top: PropDef[] = [
  ...shaft('f10', TOP_Y, ROOF_Y - TOP_Y - 0.4),
  solid('boardroom_table', 'table', -6.9, -3.2, 1.7, 5.6, 0.78, WALNUT, TOP_Y),
  solid('coffee_bar', 'counter', -4.4, 7.7, 4.4, 1, 1.05, WALNUT, TOP_Y),
  solid('sofa_top', 'counter', 5.4, -5.9, 3.4, 1.1, 0.82, LEATHER, TOP_Y),
  solid('lounge_table', 'table', 5.4, -3.6, 1.6, 0.9, 0.42, WALNUT, TOP_Y),
  solid('desk', 'counter', 7.2, 3.6, 3, 1.2, 0.8, WALNUT, TOP_Y),
  solid('desk_chair', 'counter', 7.2, 5.5, 0.9, 0.9, 1.15, LEATHER, TOP_Y),
  solid('bookcase', 'counter', 5.2, 8.2, 5, 0.6, 2.3, WALNUT, TOP_Y),
  solid('visitor_w', 'counter', 5.6, 1.95, 0.75, 0.75, 0.95, LEATHER, TOP_Y),
  solid('visitor_e', 'counter', 8.8, 1.95, 0.75, 0.75, 0.95, LEATHER, TOP_Y),
  solid('credenza', 'counter', 10.1, 5.2, 0.6, 2.6, 0.85, WALNUT, TOP_Y),
  solid('globe', 'counter', 9.6, 7.6, 0.7, 0.7, 1.3, WALNUT, TOP_Y),
  solid('floor_lamp', 'counter', 3.4, 5.9, 0.3, 0.3, 1.9, BRASS, TOP_Y),
  solid('top_plant_nw', 'counter', -9.9, -7.9, 0.8, 0.8, 0.7, STONE, TOP_Y),
  solid('top_plant_ne', 'counter', 9.9, -7.9, 0.8, 0.8, 0.7, STONE, TOP_Y),
  // the terrace
  solid('terrace_wall_n', 'partition', 0, -D / 2 + 0.2, W, 0.4, 1.1, STONE, TOP_Y),
  solid('terrace_wall_s', 'partition', 0, D / 2 - 0.2, W, 0.4, 1.1, STONE, TOP_Y),
  solid('terrace_wall_w', 'partition', -W / 2 + 0.2, 0, 0.4, D, 1.1, STONE, TOP_Y),
  solid('terrace_wall_e', 'partition', W / 2 - 0.2, 0, 0.4, D, 1.1, STONE, TOP_Y),
  solid('terrace_planter_w', 'planter', -6, -11.9, 4, 1, 0.9, STONE, TOP_Y),
  solid('terrace_planter_e', 'planter', 6, -11.9, 4, 1, 0.9, STONE, TOP_Y),
  solid('terrace_scope', 'counter', 13.2, -11.2, 0.4, 0.4, 1.1, BRASS, TOP_Y),
  solid('terrace_ac_1', 'counter', -5, 10.9, 3, 1.8, 1.6, 0x8d9392, TOP_Y),
  solid('terrace_ac_2', 'counter', 5, 10.9, 3, 1.8, 1.6, 0x8d9392, TOP_Y),
];

const roof: PropDef[] = [
  ...shaft('roof', ROOF_Y, 3),
  solid('roof_wall_n', 'partition', 0, -CROWN_D / 2 + 0.15, CROWN_W, 0.3, 1.05, STONE, ROOF_Y),
  solid('roof_wall_s', 'partition', 0, CROWN_D / 2 - 0.15, CROWN_W, 0.3, 1.05, STONE, ROOF_Y),
  solid('roof_wall_w', 'partition', -CROWN_W / 2 + 0.15, 0, 0.3, CROWN_D, 1.05, STONE, ROOF_Y),
  solid('roof_wall_e', 'partition', CROWN_W / 2 - 0.15, 0, 0.3, CROWN_D, 1.05, STONE, ROOF_Y),
  solid('roof_scope', 'counter', -9.8, -7.8, 0.4, 0.4, 1.1, BRASS, ROOF_Y),
  solid('roof_unit', 'counter', 6.5, 7.2, 3, 1.8, 1.4, 0x8d9392, ROOF_Y),
  solid('roof_locker', 'counter', -5, 7.7, 2.4, 0.9, 1.2, 0xb8402f, ROOF_Y),
];

const deck = (id: string, label: string, width: number, depth: number, topY: number, thickness = 0.4): DeckSlabDef =>
  ({ id: `ct_${id}`, label, ...at(0, 0), width, depth, topY, thickness, color: 0x8b867c });

export interface TowerStation {
  id: string;
  kind: 'sit' | 'scope' | 'run' | 'read';
  /** Where you look to use it */
  pos: { x: number; y: number; z: number };
  action: string;
  text?: string;
  /** Which way a seat faces */
  yaw?: number;
  runSec?: number;
}
const N = Math.PI;
const E = Math.PI / 2;
export const TOWER_STATIONS: TowerStation[] = [
  { id: 'directory', kind: 'read', pos: p3(-4.6, -3.4), action: 'Read the directory',
    text: 'DIRECTORY: 1 Lobby · 2-9 Harbor Credit, staff only · 10 Executive Floor and Terrace · R Helipad' },
  { id: 'guest_book', kind: 'read', pos: p3(9.5, -5), action: 'Read the guest book',
    text: 'GUEST BOOK: "The Commissioner, again. Did not sign out."' },
  { id: 'sofa_lobby_w', kind: 'sit', pos: p3(-12.7, -6), action: 'Sit down', yaw: E },
  { id: 'sofa_lobby_s', kind: 'sit', pos: p3(-10.2, -3.2), action: 'Sit down', yaw: N },
  { id: 'coffee', kind: 'run', pos: p3(-5.4, 7.3, TOP_Y), action: 'Make a coffee', runSec: 8,
    text: 'The machine hisses. Somebody up here pays for the good beans.' },
  { id: 'sofa_top', kind: 'sit', pos: p3(5.4, -5.5, TOP_Y), action: 'Sit down', yaw: 0 },
  { id: 'desk_chair', kind: 'sit', pos: p3(7.2, 5.1, TOP_Y), action: "Sit in the chairman's chair", yaw: N },
  { id: 'desk_papers', kind: 'read', pos: p3(7.2, 3.2, TOP_Y), action: 'Read the papers',
    text: 'MEMO: "If anyone asks about the ninth floor, there is no ninth floor."' },
  { id: 'terrace_scope', kind: 'scope', pos: p3(13.2, -11.2, TOP_Y), action: 'Look through the telescope' },
  { id: 'roof_scope', kind: 'scope', pos: p3(-9.8, -7.8, ROOF_Y), action: 'Look through the telescope' },
];

export const CREDIT_ELEVATOR: ElevatorDef = {
  id: 'lift_credit_tower', buildingId: TOWER_ID, label: 'Harbor Credit Tower', ...at(CAB.x, CAB.z), nx: 0, nz: -1,
  width: CAB.width, depth: CAB.depth,
  stops: [
    { id: 'f1', label: 'LOBBY', short: '1', floor: 1, y: 0 },
    { id: 'f10', label: 'EXECUTIVE FLOOR', short: '10', floor: 10, y: TOP_Y },
    { id: 'roof', label: 'HELIPAD', short: 'R', floor: 11, y: ROOF_Y },
  ],
};

export function addCreditTower(city: CityConfig): CityConfig {
  const node = (lx: number, lz: number, yaw: number, baseY = 0): SiteNode => ({ ...at(lx, lz), baseY, yaw });
  const street = { roadNodeId: 'n_nw', via: [p3(0, -34)] };
  const site: Site = {
    id: TOWER_ID,
    district: 'Harbor Credit Row',
    tierHint: 'full_interior',
    nodes: {
      front: { ...node(0, -16, 0), approach: street },
      elevator_f1: { ...node(CAB.x, CAB.z - 2.2, 0), approach: { ...street, via: [...street.via, p3(0, -13), p3(0, 1.6)] } },
      elevator_f10: node(CAB.x, CAB.z - 2.2, N, TOP_Y),
      elevator_roof: node(CAB.x, CAB.z - 2.2, N, ROOF_Y),
    },
  };
  const crown = (b: BuildingDef): BuildingDef => ({
    id: TOWER_TOP_ID, name: 'Harbor Credit Executive Floor', district: b.district, ...at(0, 0), baseY: TOP_Y,
    width: CROWN_W, depth: CROWN_D, height: ROOF_Y - TOP_Y, color: b.color, accentColor: b.accentColor, noRoofBeacon: true, noNeonSign: true,
    interior: {
      doorSide: 'north', secondaryDoorSide: 'east', doorWidth: 3.2, doorHeight: 2.9, wallThickness: 0.3, floorColor: 0x9a7152,
      role: 'front_shop', label: 'EXECUTIVE FLOOR', dressing: 'credit_tower_top',
    },
  });
  return {
    ...city,
    buildings: city.buildings.flatMap((b) => b.id !== TOWER_ID ? [b] : [{
      ...b, crownHeight: undefined, crownInset: undefined, hasHelipad: undefined,
      interior: {
        doorSide: 'north' as const, doorWidth: 4.4, doorHeight: 3.4, wallThickness: 0.4, floorColor: 0xb8ad98,
        role: 'front_shop' as const, label: 'HARBOR CREDIT TOWER', dressing: 'credit_tower' as const,
      },
    }, crown(b)]),
    props: [...city.props, ...lobby, ...top, ...roof],
    decks: [...city.decks, deck('terrace', 'Harbor Credit Tower terrace', W, D, TOP_Y), deck('roof', 'Harbor Credit Tower helipad', CROWN_W, CROWN_D, ROOF_Y)],
    sites: [...city.sites, site],
    elevators: [...(city.elevators ?? []), CREDIT_ELEVATOR],
  };
}
