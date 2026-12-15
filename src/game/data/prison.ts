import type { Site } from './sites';
import type { BuildingDef, CityConfig, DeckSlabDef, ParapetDef, PropDef } from './types';

const CX = 340;
const CZ = -268;
const W = 38;
const D = 24;
const H = 11.5;

const shell: BuildingDef = {
  id: 'bldg_harbor_prison',
  name: 'Harbor County Prison',
  district: 'North Coast',
  x: CX,
  baseY: 0,
  z: CZ,
  width: W,
  depth: D,
  height: H,
  color: 0x7a8086,
  accentColor: 0xe67e22,
  noRoofBeacon: true,
  interior: {
    doorSide: 'south',
    secondaryDoorSide: 'north',
    doorWidth: 4.2,
    doorHeight: 3.4,
    wallThickness: 0.45,
    floorColor: 0x62686e,
    role: 'front_shop',
    dressing: 'prison',
    label: 'CELLBLOCK & INTAKE',
  },
};

const prop = (
  id: string,
  kind: PropDef['kind'],
  lx: number,
  lz: number,
  width: number,
  depth: number,
  height: number,
  color: number
): PropDef => ({
  id: `prison_${id}`,
  kind,
  x: CX + lx,
  z: CZ + lz,
  baseY: 0,
  width,
  depth,
  height,
  yaw: 0,
  color,
  solid: true,
});

const props: PropDef[] = [
  // Intake & Visitation counters flanking the south entrance
  prop('intake_counter', 'counter', 6.8, 7.5, 5.4, 1.2, 1.15, 0x3b424c),
  prop('visitation_counter', 'counter', -6.8, 7.5, 5.4, 1.2, 1.15, 0x3b424c),
  // Central raised guard control booth desk (aligned with Cell Blocks A & B center)
  prop('control_booth', 'counter', 0, -1.8, 4.6, 3.4, 1.15, 0x2f3640),
  // Dayroom steel mess tables (north side)
  prop('dayroom_table_w', 'table', -6.5, -7.5, 3.2, 1.2, 0.85, 0x5c6670),
  prop('dayroom_table_e', 'table', 6.5, -7.5, 3.2, 1.2, 0.85, 0x5c6670),
  // Cell Block A (west) solid north/south end walls, concrete cell dividers, barred-front collider & bunks (#230)
  prop('cell_a_end_n', 'partition', -14.95, -10.0, 7.35, 0.32, 5.6, 0x767d85),
  prop('cell_a_end_s', 'partition', -14.95, 6.4, 7.35, 0.32, 5.6, 0x767d85),
  prop('cell_a_div_1', 'partition', -14.95, -6.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_a_div_2', 'partition', -14.95, -2.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_a_div_3', 'partition', -14.95, 2.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_a_bunk_1', 'table', -17.3, -8.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_a_bunk_2', 'table', -17.3, -4.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_a_bunk_3', 'table', -17.3, 0.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_a_bunk_4', 'table', -17.3, 4.0, 0.85, 2.1, 0.55, 0x4b5563),
  // Cell Block B (east) solid north/south end walls, concrete cell dividers & bunks (#230)
  prop('cell_b_end_n', 'partition', 14.95, -10.0, 7.35, 0.32, 5.6, 0x767d85),
  prop('cell_b_end_s', 'partition', 14.95, 6.4, 7.35, 0.32, 5.6, 0x767d85),
  prop('cell_b_div_1', 'partition', 14.95, -6.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_b_div_2', 'partition', 14.95, -2.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_b_div_3', 'partition', 14.95, 2.0, 7.35, 0.28, 3.6, 0x7f868d),
  prop('cell_b_bunk_1', 'table', 17.3, -8.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_b_bunk_2', 'table', 17.3, -4.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_b_bunk_3', 'table', 17.3, 0.0, 0.85, 2.1, 0.55, 0x4b5563),
  prop('cell_b_bunk_4', 'table', 17.3, 4.0, 0.85, 2.1, 0.55, 0x4b5563),
  // Exercise yard benches (north compound, sitting on prison_yard_slab topY=0.04)
  { ...prop('yard_bench_w', 'table', -12.0, -24.0, 3.2, 0.75, 0.55, 0x6b7280), baseY: 0.04 },
  { ...prop('yard_bench_e', 'table', 12.0, -24.0, 3.2, 0.75, 0.55, 0x6b7280), baseY: 0.04 },
];

const decks: DeckSlabDef[] = [
  { id: 'prison_forecourt', label: 'Prison Intake Forecourt', x: CX, z: CZ + 22, topY: 0.04, thickness: 0.04, width: 56, depth: 20, color: 0x8e9399 },
  { id: 'prison_yard_slab', label: 'Prison Exercise Yard', x: CX, z: CZ - 24, topY: 0.04, thickness: 0.04, width: 56, depth: 24, color: 0x84898f },
  { id: 'prison_roof_deck', label: 'Harbor County Prison Roof', x: CX, z: CZ, topY: H, thickness: 0.4, width: W, depth: D, color: 0x6a7076 },
];

const parapets: ParapetDef[] = [
  { id: 'prison_parapet_n', x: CX, z: CZ - D / 2 + 0.25, baseY: H, height: 0.9, width: W, depth: 0.5, color: 0x5c6268 },
  { id: 'prison_parapet_s', x: CX, z: CZ + D / 2 - 0.25, baseY: H, height: 0.9, width: W, depth: 0.5, color: 0x5c6268 },
  { id: 'prison_parapet_w', x: CX - W / 2 + 0.25, z: CZ, baseY: H, height: 0.9, width: 0.5, depth: D, color: 0x5c6268 },
  { id: 'prison_parapet_e', x: CX + W / 2 - 0.25, z: CZ, baseY: H, height: 0.9, width: 0.5, depth: D, color: 0x5c6268 },
];

const site: Site = {
  id: shell.id,
  district: shell.district,
  tierHint: 'full_interior',
  nodes: {
    front: {
      x: CX,
      z: CZ + 34,
      baseY: 0,
      yaw: Math.PI,
      approach: { roadNodeId: 'exchange_coast_junction', via: [{ x: CX, y: 0, z: -224 }] },
    },
    intake: { x: CX, z: CZ + 9.2, baseY: 0, yaw: Math.PI },
    control_booth: { x: CX, z: CZ + 2.5, baseY: 0, yaw: Math.PI },
    cellblock_a: { x: CX - 9.2, z: CZ - 1.5, baseY: 0, yaw: -Math.PI / 2 },
    cellblock_b: { x: CX + 9.2, z: CZ - 1.5, baseY: 0, yaw: Math.PI / 2 },
    yard: { x: CX, z: CZ - 22, baseY: 0, yaw: 0 },
  },
};

export function addPrison(city: CityConfig): CityConfig {
  return {
    ...city,
    buildings: [...city.buildings, shell],
    props: [...city.props, ...props],
    decks: [...city.decks, ...decks],
    parapets: [...city.parapets, ...parapets],
    sites: [...city.sites, site],
    placements: {
      ...city.placements,
      prison_front: { siteId: site.id, nodeId: 'front' },
      prison_intake: { siteId: site.id, nodeId: 'intake' },
      prison_control_booth: { siteId: site.id, nodeId: 'control_booth' },
      prison_cellblock_a: { siteId: site.id, nodeId: 'cellblock_a' },
      prison_cellblock_b: { siteId: site.id, nodeId: 'cellblock_b' },
      prison_yard: { siteId: site.id, nodeId: 'yard' },
    },
  };
}
