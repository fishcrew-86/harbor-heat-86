import { pieceSize, type Piece } from './furniture';
import { LOAN_DESK } from './loanShark';
import { ROOM_LOOKS } from './tradePlans';
import { FLATS_LIFT } from './apexPawn';
import { EXCHANGE_LIFT, liftWalls, type Shaft } from './liftShaft';
import { ALL_TOWER_STATIONS } from './towers';
import { ceilingOf, furnish, walkInFrame, WALL_T, type WalkIn } from './walkIns';
import type { BuildingDef, CityConfig, DeckSlabDef, ElevatorDef, PropDef } from './types';

/**
 * One storey upstairs in an ordinary walk-in building, reached by an elevator off its ground floor (#945). The outside
 * stays as it was. A storey is laid out like a walk-in of its own, in the same local metres as the building under it:
 * `x0` to `x1` is how much of the building it takes up, and it always runs the full depth.
 */
export interface UpperFloor {
  buildingId: string;
  name: string;
  y: number;
  /** What the elevator's counter calls it */
  floor: number;
  /** What the cab's prompt calls each stop */
  stops: [ground: string, up: string];
  x0: number;
  x1: number;
  lift: Shaft;
  room: Omit<WalkIn, 'id' | 'door'>;
  /** Plates on the walls: the middle of each, and the quarter turn it faces */
  plates: { text: string; x: number; y: number; z: number; turn: 0 | 1 | 2 | 3; width: number }[];
}
/** Floor to the top of the ceiling's void: 3.2 m of room, which clears the elevator's head */
const STOREY = 3.7;

const at = (kind: Piece['kind'], x: number, z: number, turn: Piece['turn'] = 0, more: Partial<Piece> = {}): Piece => ({ kind, x, z, turn, ...more });
/** Half a piece's depth and a finger's width, for standing it against a wall */
const off = (kind: Piece['kind'], more: Partial<Piece> = {}) => pieceSize({ kind, x: 0, z: 0, ...more }).depth / 2 + 0.06;

/** The sixth floor of Metro Telephone: a waiting room, and the loan shark's office over the street */
function loanOffice(): UpperFloor {
  const [hw, hd, wall] = [7.2, 10.2, -3.5];
  return {
    buildingId: 'link_metro_telephone', name: 'Harbor Loans', y: LOAN_DESK.y, floor: 6, stops: ['LOBBY', 'HARBOR LOANS'], x0: -7.5, x1: 7.5, lift: EXCHANGE_LIFT,
    room: {
      look: { ...ROOM_LOOKS.office, wall: 0x9d8f78, wood: 0x5a3825, trim: 0xc9a45c, seat: 0x6e2b30, light: 0xffdcae },
      walls: [{ along: 'x', at: wall, from: -hw, to: hw, gaps: [[-0.8, 0.8]] }, ...liftWalls(EXCHANGE_LIFT)],
      windows: { front: [[-6.3, -3.4, 1.05, 2.4], [3.4, 6.3, 1.05, 2.4]], rear: [[-6.3, -3, 1.05, 2.4], [3, 6.3, 1.05, 2.4]] },
      lamps: [[-4, -6.9], [4, -6.9], [-3.8, 0.4], [3.8, 0.4], [-3.8, 5.4], [3.8, 5.4], [0, 4]],
      pieces: [
        // the office: the desk with its back to the street, and the money behind it
        at('loan_desk', LOAN_DESK.x, LOAN_DESK.z), at('safe', 1.85, -hd + off('safe')), at('files', -1.65, -hd + off('files'), 0, { len: 1.5 }),
        at('bookcase', -hw + off('bookcase'), -7, 1, { len: 2.6 }), at('sofa', hw - off('sofa'), -7, 3, { len: 2.6 }),
        at('plant', -hw + 0.6, -4.3), at('floor_lamp', hw - 0.5, -4.2), at('globe', -4.2, -4.3),
        // the waiting room
        at('counter', -3.8, -1.3, 0, { len: 2.6, text: 'SIGN-IN BOOK: "Ray. Ray. Ray. Ray (last time). Ray."', action: 'Read the sign-in book' }), at('chair', -3.8, -2.4),
        at('files', 3.4, wall + 0.08 + off('files')), at('coffee', hw - off('coffee'), -1.4, 3),
        at('sofa', -hw + off('sofa'), 3, 1, { len: 2.8 }), at('table', -5, 3, 1, { len: 1.3, dep: 0.7 }),
        at('sofa', hw - off('sofa'), 3, 3, { len: 2.8 }), at('table', 5, 3, 1, { len: 1.3, dep: 0.7 }),
        at('plant', -hw + 0.6, hd - 0.7), at('plant', hw - 0.6, hd - 0.7), at('armchair', -3.6, 7.6, 2), at('armchair', 3.6, 7.6, 2),
      ],
    },
    plates: [{ text: 'HARBOR LOANS', x: 0, y: 2.62, z: wall + 0.1, turn: 0, width: 2.4 }],
  };
}

/** The third floor over Apex Pawn: a landing along the south wall, and two flats with their doors open */
function techFlats(): UpperFloor {
  const [left, land, right, hd, split] = [-1.5, 8.05, 9.7, 8.7, 1.2];
  const bed = -FLATS_LIFT.width / 2 - 0.1;
  const beds = FLATS_LIFT.z - bed; // the bedroom's wall carries on from the elevator's
  const against = land - 0.08;
  return {
    buildingId: 'bldg_front_pawn', name: 'Tech Flats', y: 7, floor: 3, stops: ['STREET', 'TECH FLATS'], x0: left - WALL_T, x1: 10, lift: FLATS_LIFT,
    room: {
      look: ROOM_LOOKS.flats,
      walls: [
        ...liftWalls(FLATS_LIFT),
        { along: 'z', at: land, from: -hd, to: FLATS_LIFT.z + bed },
        { along: 'z', at: land, from: beds, to: hd, gaps: [[-1.7, -0.3], [3.2, 4.6]] },
        { along: 'x', at: split, from: left, to: land },
        { along: 'x', at: beds, from: left, to: FLATS_LIFT.x - FLATS_LIFT.depth / 2 - 0.1, gaps: [[3.9, 5.2]] },
      ],
      windows: { front: [[0.9, 2.5, 1.05, 2.4]], rear: [[-0.6, 1, 1.4, 2.4], [1.4, 3, 1.4, 2.4]], right: [[-3.4, -2, 1.05, 2.4], [1.6, 3, 1.05, 2.4], [5.4, 6.8, 1.05, 2.4]] },
      lamps: [[1.6, -6.3], [2, -1.5], [5.8, -1.5], [1.2, 4.9], [5.4, 4.9], [8.87, -5.4], [8.87, 0.2], [8.87, 6]],
      pieces: [
        // 3A: somebody's tidy home
        at('bed', -0.4, -hd + off('bed')), at('nightstand', 1, -hd + off('nightstand')), at('wardrobe', left + off('wardrobe'), -5.2, 1),
        at('bookcase', 4.2, -hd + off('bookcase'), 0, { len: 2 }),
        at('sofa', left + off('sofa'), -2.3, 1, { len: 2.2 }), at('table', 0.8, -2.3, 1, { len: 1.2, dep: 0.7 }), at('tv', against - off('tv'), -2.9, 3),
        at('kitchen', 0, split - 0.08 - off('kitchen'), 2), at('fridge', 1.9, split - 0.08 - off('fridge'), 2),
        at('cafe', 4.6, -0.9), at('chair', 3.7, -0.9, 1), at('chair', 5.5, -0.9, 3),
        // 3B: whoever the building is named after
        at('bed', left + 1.11, 2.6, 1), at('workbench', left + off('workbench'), 5.9, 1, { len: 2 }),
        at('terminal', 0.2, hd - off('terminal'), 2, { text: 'SCREEN: "DIALING BANK... BUSY. DIALING BANK... BUSY."', action: 'Read the screen' }), at('chair', 0.2, hd - 1.6),
        at('terminal', 2.1, hd - off('terminal'), 2), at('chair', 2.1, hd - 1.6), at('mainframe', 4.3, hd - off('mainframe'), 2), at('mainframe', 6, hd - off('mainframe'), 2),
        at('kitchen', 4, split + 0.08 + off('kitchen'), 0, { len: 2.4 }), at('fridge', 5.8, split + 0.08 + off('fridge')), at('sofa', against - off('sofa'), 6.1, 3, { len: 2 }),
        // the landing
        at('nightstand', right - off('nightstand'), 0.3, 3, { text: 'NOTICE: "Whoever keeps tripping the breakers: we know, 3B."', action: 'Read the notice' }), at('plant', right - 0.55, hd - 0.6),
      ],
    },
    plates: [
      { text: '3A', x: land + 0.1, y: 1.75, z: -1.98, turn: 1, width: 0.34 }, { text: '3B', x: land + 0.1, y: 1.75, z: 2.92, turn: 1, width: 0.34 },
    ],
  };
}

export const UPPER_FLOORS: UpperFloor[] = [loanOffice(), techFlats()];
export const upperFloorOf = (buildingId: string): UpperFloor | undefined => UPPER_FLOORS.find((u) => u.buildingId === buildingId);

/** The storey as a building of its own, for laying out and drawing it. It never joins the city's buildings. */
export function storeyOf(u: UpperFloor, b: BuildingDef): { body: BuildingDef; spec: WalkIn; shift: number } {
  const door = b.interior!.doorSide;
  const f = walkInFrame(door, b);
  const shift = (u.x0 + u.x1) / 2, W = u.x1 - u.x0;
  const body: BuildingDef = { ...b, id: `up_${b.id}`, name: u.name, ...f.at(shift, 0), baseY: b.baseY + u.y, width: f.side ? f.D : W, depth: f.side ? W : f.D, height: STOREY, roofDriveable: undefined, houseRoof: undefined };
  const { room } = u;
  return { body, shift, spec: {
    ...room, id: body.id, door, indoors: true,
    walls: room.walls.map((w) => (w.along === 'z' ? { ...w, at: w.at - shift } : { ...w, from: w.from - shift, to: w.to - shift, gaps: w.gaps?.map(([a, z]): [number, number] => [a - shift, z - shift]) })),
    windows: { ...room.windows, ...Object.fromEntries((['front', 'rear'] as const).map((k) => [k, room.windows?.[k]?.map(([a, z, s, h]) => [a - shift, z - shift, s, h])])) },
    pieces: room.pieces.map((p) => ({ ...p, x: p.x - shift })),
    lamps: room.lamps.map(([x, z]): [number, number] => [x - shift, z]),
  } };
}

export function addUpperFloors(city: CityConfig): CityConfig {
  const props: PropDef[] = [], decks: DeckSlabDef[] = [], elevators: ElevatorDef[] = [];
  for (const u of UPPER_FLOORS) {
    const b = city.buildings.find(({ id }) => id === u.buildingId)!;
    const { body, spec } = storeyOf(u, b);
    const f = walkInFrame(spec.door, b), g = walkInFrame(spec.door, body);
    decks.push({ id: `${b.id}_upper`, label: u.name, x: body.x, z: body.z, topY: body.baseY, thickness: 0.3, width: body.width - 0.3, depth: body.depth - 0.3, color: 0x8b867c });
    const made = furnish(spec, body, { ...city, decks: [...city.decks, ...decks] });
    props.push(...made.props);
    for (const s of made.stations) if (!ALL_TOWER_STATIONS.some(({ id }) => id === s.id)) ALL_TOWER_STATIONS.push(s);
    // the storey's own outer walls: where it stops short of the building's, nothing else would hold you in
    for (const s of [-1, 1]) for (const along of ['x', 'z'] as const) {
      const alongX = along === 'x', [w, d] = alongX ? [g.W, WALL_T] : [WALL_T, g.D];
      const mid = alongX ? g.at(0, s * (g.D - WALL_T) / 2) : g.at(s * (g.W - WALL_T) / 2, 0);
      props.push({ id: `${body.id}_shell_${along}${s}`, kind: 'partition', ...mid, baseY: body.baseY, width: g.side ? d : w, depth: g.side ? w : d, height: ceilingOf(body), yaw: 0, color: spec.look.wall, solid: true });
    }
    const [nx, nz] = f.turned(u.lift.nx, u.lift.nz);
    elevators.push({
      id: `lift_${b.id}`, buildingId: b.id, label: u.name, ...f.at(u.lift.x, u.lift.z), nx: nx || 0, nz: nz || 0, width: u.lift.width, depth: u.lift.depth,
      stops: [{ id: 'f1', label: u.stops[0], short: '1', floor: 1, y: b.baseY }, { id: 'up', label: u.stops[1], short: String(u.floor), floor: u.floor, y: body.baseY }],
    });
  }
  return { ...city, props: [...city.props, ...props], decks: [...city.decks, ...decks], elevators: [...(city.elevators ?? []), ...elevators] };
}
