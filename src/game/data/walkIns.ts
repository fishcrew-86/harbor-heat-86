import { housePlan } from './housePlans';
import { pieceProp, pieceUse, type Piece } from './furniture';
import { ALL_TOWER_STATIONS } from './towers';
import type { TowerStation } from './creditTower';
import type { BuildingDef, CityConfig, DoorSide, PropDef } from './types';

/**
 * Ordinary buildings with a ground floor you can walk into (#241): the outside stays as it was, with a street door and
 * windows let into it. Local metres round the building's centre, street door in the middle of the -z wall.
 */
export interface RoomLook { wall: number; floor: [string, string]; boards?: boolean; wood: number; trim: number; seat: number; top: number; light: number }
/** An inner wall along x or z, with gaps to walk through given as [from, to] */
export interface InnerWall { along: 'x' | 'z'; at: number; from: number; to: number; gaps?: [number, number][] }
export interface WalkIn {
  id: string;
  door: DoorSide;
  look: RoomLook;
  pieces: Piece[];
  walls: InnerWall[];
}

export const WALL_T = 0.3;
export const INNER_T = 0.16;
export const DOOR_W = 3.2;
export const DOOR_H = 2.8;
export const ceilingOf = (b: Pick<BuildingDef, 'height' | 'houseRoof'>) => Math.min(b.height - 0.5, b.houseRoof ? 3.3 : 3.9);

/** Quarter turns that bring local -z round to the door's side */
const TURNS: Record<DoorSide, 0 | 1 | 2 | 3> = { north: 0, west: 1, south: 2, east: 3 };

export function walkInFrame(door: DoorSide, b: Pick<BuildingDef, 'x' | 'z' | 'width' | 'depth'>) {
  const turn = TURNS[door];
  const side = turn % 2 === 1;
  const turned = (x: number, z: number): [number, number] => (turn === 0 ? [x, z] : turn === 1 ? [z, -x] : turn === 2 ? [-x, -z] : [-z, x]);
  const at = (x: number, z: number) => ({ x: b.x + turned(x, z)[0], z: b.z + turned(x, z)[1] });
  return { turn, side, W: side ? b.depth : b.width, D: side ? b.width : b.depth, at, turned, yaw: (turn * Math.PI) / 2 };
}

/** The solid runs of an inner wall, as [from, to] */
export function solidRuns(w: InnerWall): [number, number][] {
  const runs: [number, number][] = [];
  let at = w.from;
  for (const [a, b] of [...(w.gaps ?? [])].sort((p, q) => p[0] - q[0])) {
    if (a > at) runs.push([at, a]);
    at = b;
  }
  if (w.to > at) runs.push([at, w.to]);
  return runs;
}

const walkIns = new Map<string, WalkIn>();
export const walkInOf = (id: string): WalkIn | undefined => walkIns.get(id);
export const allWalkIns = (): WalkIn[] => [...walkIns.values()];

function furnish(spec: WalkIn, b: BuildingDef): { props: PropDef[]; stations: TowerStation[] } {
  const f = walkInFrame(spec.door, b);
  const props: PropDef[] = [];
  const stations: TowerStation[] = [];
  spec.walls.forEach((w, n) => solidRuns(w).forEach(([from, to], i) => {
    const alongX = w.along === 'x';
    const mid = (from + to) / 2;
    const flat = alongX !== f.side;
    props.push({
      id: `wi_${b.id}_wall_${n}_${i}`, kind: 'partition', ...(alongX ? f.at(mid, w.at) : f.at(w.at, mid)), baseY: b.baseY,
      width: flat ? to - from : INNER_T, depth: flat ? INNER_T : to - from, height: ceilingOf(b), yaw: 0, color: spec.look.wall, solid: true,
    });
  }));
  spec.pieces.forEach((p, i) => {
    const id = `wi_${b.id}_${p.kind}_${i}`;
    const turn = (p.turn ?? 0) + f.turn;
    const pos = f.at(p.x, p.z);
    props.push(pieceProp(id, p, pos.x, pos.z, b.baseY, turn));
    const use = pieceUse(p);
    if (use) stations.push({
      id, kind: use.kind, pos: { ...pos, y: b.baseY }, action: p.action ?? use.action,
      text: p.text ?? (use.kind === 'run' ? 'The machine hisses and fills a paper cup.' : undefined),
      ...(use.kind === 'sit' ? { yaw: (turn * Math.PI) / 2 } : {}), ...(use.kind === 'run' ? { runSec: 8 } : {}),
    });
  });
  return { props, stations };
}

export function addWalkIns(city: CityConfig): CityConfig {
  const props: PropDef[] = [];
  const buildings = city.buildings.map((b): BuildingDef => {
    if (b.interior || !b.houseRoof) return b;
    const f = walkInFrame(b.houseRoof.front, b);
    const spec: WalkIn = { id: b.id, door: b.houseRoof.front, ...housePlan(b.id, f.W / 2 - WALL_T, f.D / 2 - WALL_T) };
    walkIns.set(b.id, spec);
    const made = furnish(spec, b);
    props.push(...made.props);
    for (const s of made.stations) if (!ALL_TOWER_STATIONS.some(({ id }) => id === s.id)) ALL_TOWER_STATIONS.push(s);
    return { ...b, interior: { doorSide: spec.door, doorWidth: DOOR_W, doorHeight: DOOR_H, wallThickness: WALL_T, floorColor: 0x8b7355, role: 'front_shop', label: b.name.toUpperCase(), dressing: 'walk_in' } };
  });
  return { ...city, buildings, props: [...city.props, ...props] };
}
