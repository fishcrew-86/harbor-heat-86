import { LOAN_OFFICE } from './loanShark';
import { pawnShop } from './apexPawn';
import { pieceSize, type Piece, type PieceKind } from './furniture';
import type { DoorSide } from './types';
import type { RoomKind, RoomLook, WalkIn } from './walkIns';

/** Every other walk-in building (#241): shops, offices, flats, motels, workshops and the odd ones out, sized to fit. */
type Room = Pick<WalkIn, 'pieces' | 'walls' | 'lamps'>;
type Plan = (hw: number, hd: number, words: string) => Room;

const size = (kind: PieceKind, more: Partial<Piece>) => pieceSize({ kind, x: 0, z: 0, ...more });
const against = (hw: number, hd: number) => ({
  back: (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: hd - size(kind, more).depth / 2 - 0.06, turn: 2, ...more }),
  front: (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: -hd + size(kind, more).depth / 2 + 0.06, turn: 0, ...more }),
  left: (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: -hw + size(kind, more).depth / 2 + 0.06, z, turn: 1, ...more }),
  right: (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: hw - size(kind, more).depth / 2 - 0.06, z, turn: 3, ...more }),
});
/** Evenly spaced places from a to b, at least `step` apart */
const spread = (a: number, b: number, step: number): number[] => {
  if (b < a) return [];
  const n = Math.max(1, Math.floor((b - a) / step) + 1);
  return n === 1 ? [(a + b) / 2] : Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
};
const grid = (hw: number, z0: number, z1: number): [number, number][] =>
  spread(-hw + 3, hw - 3, 6.5).flatMap((x) => spread(z0 + 2, z1 - 2, 6.5).map((z): [number, number] => [x, z]));
const read = (text: string, action = 'Read the note') => ({ text, action });

/** A small shop: goods along the back and one side, the till on the other */
const shop = (goods: PieceKind, extra?: PieceKind): Plan => (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: [[-hw / 2, 0], [hw / 2, 0]],
    pieces: [
      { kind: 'counter', x: hw - 1.7, z: 0, turn: 3, len: Math.min(2.6, hd * 1.1) }, ...(hd > 2.7 ? [{ kind: 'stool', x: hw - 0.6, z: 0, turn: 3 } as Piece] : []),
      ...spread(-hw + 1.6, hw - 3.9, 2.7).map((x) => w.back(goods, x, { len: 2.3 })), w.left(goods, 0, { len: Math.min(2.4, hd) }),
      w.front('plant', hw - 0.7), w.front('nightstand', -hw + 0.7, read(words, 'Read the sign')), ...(extra ? [w.front(extra, -hw + 1.9, { turn: 0 })] : []),
    ],
  };
};

const cafe: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      { kind: 'bar', x: 0, z: hd - 2.4, turn: 2, len: hw * 1.2 }, ...spread(-hw * 0.5, hw * 0.5, 1.3).map((x): Piece => ({ kind: 'stool', x, z: hd - 3.2 })),
      ...(hw > 6 ? [-1, 1].flatMap((s) => spread(-hd + 2.6, hd - 6.6, 3).flatMap((z): Piece[] => [{ kind: 'cafe', x: s * 3, z }, { kind: 'stool', x: s * 3, z: z - 1 }, { kind: 'stool', x: s * 3, z: z + 1, turn: 2 }])) : []),
      w.back('coffee', -1.6), w.back('kitchen', 1.5, { len: 2.6 }), w.back('fridge', hw - 1.4), w.right('jukebox', hd - 2.8, read(words, 'Read the song list')),
      ...[-1, 1].flatMap((s): Piece[] => spread(-hd + 1.5, hd - 4.6, 2.4).flatMap((z): Piece[] => [
        { kind: 'cafe', x: s * (hw - 1.7), z }, { kind: 'stool', x: s * (hw - 0.6), z, turn: s > 0 ? 3 : 1 }, { kind: 'stool', x: s * (hw - 2.7), z, turn: s > 0 ? 1 : 3 }])),
    ],
  };
};

/** A counter and rows of desks, with the manager's room at the back */
const office: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  const z = Math.min(hd - 3.4, hd * 0.35);
  const door: [number, number] = [-0.8, 0.8];
  const desks = spread(-hd + 3.4, z - 1.6, 2.9);
  return {
    walls: [{ along: 'x', at: z, from: -hw, to: hw, gaps: [door] }],
    lamps: [...grid(hw, -hd, z), [-hw / 2, (z + hd) / 2], [hw / 2, (z + hd) / 2]],
    pieces: [
      ...[-1, 1].flatMap((s) => spread(2.7, hw - 1.6, 3).flatMap((dx, c) => desks.flatMap((dz, i): Piece[] => [
        { kind: (i + c) % 2 ? 'desk' : 'terminal', x: s * dx, z: dz, turn: (i + c) % 2 ? 2 : 0 }, { kind: 'chair', x: s * dx, z: dz + 1, turn: 2 }]))),
      w.front('sofa', -hw + 1.9, { len: 2.4 }), w.front('plant', hw - 0.7),
      ...spread(-hw + 1.8, -2.4, 3.2).map((x) => w.back('bookcase', x, { len: 2.6 })), ...(hw > 8 ? [w.back('sofa', hw * 0.55)] : []),
      ...(hw > 8 && hd - z > 5 ? [-1, 1].flatMap((s): Piece[] => [
        { kind: 'desk', x: s * hw * 0.5, z: (z + hd) / 2 - 0.4, len: 3, dep: 1.2 }, ...[-1, 1].flatMap((q) => [-0.8, 0.8].map((x): Piece => ({ kind: 'chair', x: s * hw * 0.5 + x, z: (z + hd) / 2 - 0.4 + q * 1, turn: q > 0 ? 2 : 0 })))]) : []),
      { kind: 'desk', x: 0.8, z: hd - 1.7, turn: 2, ...read(words, 'Read the memo') }, { kind: 'chair', x: 0.8, z: hd - 0.7, turn: 2 },
      w.right('files', (z + hd) / 2, { len: 1.8 }), w.left('coffee', (z + hd) / 2 - 0.3),
    ],
  };
};

/** Letterboxes and a sitting area, and a row of small flats with their doors open */
const flats: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  const z = hd - Math.min(7, hd * 1.1);
  const n = Math.max(1, Math.floor((hw * 2) / 8));
  const wide = (hw * 2) / n;
  const homes = Array.from({ length: n }, (_, i) => -hw + wide * (i + 0.5));
  return {
    walls: [
      { along: 'x', at: z, from: -hw, to: hw, gaps: homes.map((x): [number, number] => [x - 0.8, x + 0.8]) },
      ...homes.slice(1).map((x) => ({ along: 'z' as const, at: x - wide / 2, from: z, to: hd })),
    ],
    lamps: [...grid(hw, -hd, z), ...homes.map((x): [number, number] => [x, (z + hd) / 2])],
    pieces: [
      ...spread(-hd + 1.4, z - 1.2, 2.3).map((p) => w.right('lockers', p, { len: 2 })),
      ...spread(-hd + 2, z - 1.8, 6).flatMap((p): Piece[] => [w.left('sofa', p, { len: 2.4 })]), { kind: 'nightstand', x: homes[n - 1] - 1.8, z: z - 0.35, turn: 2, ...read(words, 'Read the notice') },
      ...homes.map((x): Piece => ({ kind: 'plant', x: x + 1.7, z: z - 0.6 })),
      ...homes.flatMap((x, i): Piece[] => {
        const l = x - wide / 2 + 0.12, r = x + wide / 2 - 0.12;
        return [
          w.back(i % 2 ? 'sofa' : 'bed', l + (i % 2 ? 1.5 : 1.1), i % 2 ? { len: 2.4 } : {}), { kind: 'wardrobe', x: l + 0.36, z: z + 1.1, turn: 1, len: 1.4 }, w.back('kitchen', r - 1.4, { len: 2.4 }), w.back('tv', x + 0.35),
          { kind: 'cafe', x: r - 0.8, z: z + 1.6 }, { kind: 'chair', x: r - 1.8, z: z + 1.6, turn: 1 }, { kind: 'basin', x: r - 0.3, z: z + 3.4, turn: 3 },
        ];
      }),
    ],
  };
};

/** A reception with two made-up rooms behind it, each with its own bathroom corner */
const motel: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  const z = hd - 6.4;
  return {
    walls: [{ along: 'x', at: z, from: -hw, to: hw, gaps: [[-hw / 2 - 0.8, -hw / 2 + 0.8], [hw / 2 - 0.8, hw / 2 + 0.8]] }, { along: 'z', at: 0, from: z, to: hd }],
    lamps: [...grid(hw, -hd, z), [-hw / 2, z + 3], [hw / 2, z + 3]],
    pieces: [
      { kind: 'counter', x: 0, z: z - 1.9, turn: 2, len: 3.6 }, { kind: 'files', x: 0, z: z - 0.42, turn: 2, len: 2 },
      w.left('sofa', (-hd + z) / 2, { len: 2.8 }), w.right('sofa', (-hd + z) / 2, { len: 2.8 }), w.front('plant', hw - 0.7), w.front('directory', -hw + 1.7, read(words, 'Read the board')),
      ...[-1, 1].flatMap((s) => spread(4, hw - 4, 4.6).flatMap((x) => spread(-hd + 3.6, z - 4.4, 5).flatMap((p): Piece[] => [
        { kind: 'table', x: s * x, z: p, len: 1.4, dep: 1 }, { kind: 'armchair', x: s * x - 1.4, z: p, turn: 1 }, { kind: 'armchair', x: s * x + 1.4, z: p, turn: 3 }, { kind: 'plant', x: s * x, z: p + 1.5 }]))),
      ...[-1, 1].flatMap((s): Piece[] => [
        ...(hw > 8 ? [w.back('sofa', s * hw * 0.5 - 3, { len: 2.4 }), w.back('desk', s * hw * 0.5 + 3.2), { kind: 'chair', x: s * hw * 0.5 + 3.2, z: hd - 1.6 } as Piece] : []),
        w.back('bed', s * hw * 0.5), w.back('nightstand', s * hw * 0.5 + 1.3), { kind: 'tv', x: s * 0.42, z: z + 3.4, turn: s > 0 ? 1 : 3 },
        s > 0 ? w.right('wardrobe', z + 1.2) : w.left('wardrobe', z + 1.2), s > 0 ? w.right('basin', z + 3.2) : w.left('basin', z + 3.2)]),
    ],
  };
};

const arcade: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      ...spread(-hd + 1.2, hd - 1.4, 1.15).flatMap((z, i): Piece[] => [w.left('cabinet', z, { color: [0xc83a5a, 0x2f86a8, 0xd89a2e, 0x6a4aa8][i % 4] }), w.right('cabinet', z, { color: [0x2f9a7a, 0xc8622e, 0x4a5ab8, 0xb83a8a][i % 4] })]),
      ...[-1, 1].flatMap((s) => spread(-hd + 4, hd - 4.6, 1.15).map((z, i): Piece => ({ kind: 'cabinet', x: s * 1.9, z, turn: s > 0 ? 1 : 3, color: [0xd89a2e, 0x6a4aa8, 0xc83a5a][i % 3] }))),
      w.back('counter', 0, { len: 3.4, ...read(words, 'Read the high scores') }), w.back('jukebox', 3.2),
    ],
  };
};

/** A foyer with a sweet counter, and the screen itself through either door */
const cinema: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  const z = -hd + 6;
  return {
    walls: [{ along: 'x', at: z, from: -hw, to: hw, gaps: [[-hw + 1, -hw + 2.6], [hw - 2.6, hw - 1]] }],
    lamps: [[-hw / 2, -hd + 3], [0, -hd + 3], [hw / 2, -hd + 3], [-hw / 2, z + 5], [hw / 2, z + 5]],
    pieces: [
      { kind: 'counter', x: 0, z: z - 1.7, turn: 2, len: 5, ...read(words, 'Read the programme') }, { kind: 'coffee', x: 3.6, z: z - 0.45, turn: 2 }, w.front('sofa', -hw + 2.4), w.front('sofa', hw - 2.4), w.front('plant', -hw + 5), w.front('plant', hw - 5),
      w.back('screen', 0, { len: Math.min(12, hw * 1.3) }),
      ...spread(z + 1.8, hd - 4.4, 1.6).flatMap((sz): Piece[] => [-1, 1].map((s): Piece => ({ kind: 'seats', x: s * (hw * 0.36 + 0.5), z: sz, len: Math.round(hw * 0.62) }))),
    ],
  };
};

/** Benches and machines down the sides, the job in the middle of the floor */
const workshop = (job: PieceKind): Plan => (hw, hd, words) => {
  const w = against(hw, hd);
  const { width, depth } = size(job, {});
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      ...(hw > 6 ? spread(-hw / 2 + 0.6, hw / 2 - 0.6, width + 2.2) : [0]).filter(() => hd * 2 > depth + 6).map((x): Piece => ({ kind: job, x, z: 0.9, ...(job === 'engine' ? read(words, 'Read the tag') : {}) })),
      ...spread(-hd + 2, hd - 2.6, 3.4).flatMap((z, i): Piece[] => [w.left(i % 2 ? 'lathe' : 'workbench', z), w.right(i % 2 ? 'shelf' : 'lathe', z)]),
      // in the big shops the floor between the door and the jobs is stacked with work in hand
      ...(hw > 6 && hd > 7 ? [-1, 1].flatMap((s) => spread(3.2, hw - 4.6, 3.6).flatMap((x, i): Piece[] => [
        { kind: i % 2 ? 'crates' : 'workbench', x: s * x, z: -hd * 0.5 }, ...(hd > 9.5 && depth < 2 ? [{ kind: i % 2 ? 'lathe' : 'crates', x: s * x, z: hd * 0.52, turn: 2 } as Piece] : [])])) : []),
      w.back('lockers', -1.4, { len: 2.4 }), w.back('desk', 1.4, read(words, 'Read the job sheet')), w.front('crates', -hw + 2.4), w.front('crates', hw - 2.4),
    ],
  };
};

const warehouse: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      ...spread(-hw + 2.8, hw - 2.8, 3.8).filter((x) => Math.abs(x) > 2.4).flatMap((x) => spread(-hd + 2.4, hd - 2.8, 3.6).map((z): Piece => ({ kind: 'crates', x, z }))),
      w.back('desk', 0, read(words, 'Read the manifest')), { kind: 'chair', x: 0, z: hd - 1.7 }, ...(hw > 5 ? [w.back('files', 2.6, { len: 1.6 })] : []),
    ],
  };
};

const press: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      ...[-1, 1].flatMap((s) => spread(-hd + 3.4, hd - 4.4, 5.4).map((z): Piece => ({ kind: 'press', x: s * hw * 0.48, z, turn: s > 0 ? 3 : 1 }))),
      w.back('desk', -2.6, read(words, 'Read the proof')), w.back('shelf', 2.6), w.back('crates', hw - 1.6), w.back('lockers', -hw + 1.6), w.front('files', -hw + 2, { len: 2 }), { kind: 'chair', x: -2.6, z: hd - 1.8 },
    ],
  };
};

const exchange: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      ...[-1, 1].flatMap((s) => spread(-hd + 3, hd - 3.8, 2.6).flatMap((z): Piece[] => [{ kind: 'mainframe', x: s * (hw - 1.3), z, turn: s > 0 ? 3 : 1 }, { kind: 'mainframe', x: s * (hw * 0.46), z, turn: s > 0 ? 3 : 1 }])),
      w.back('terminal', -2.2, read(words, 'Read the switchboard log')), { kind: 'chair', x: -2.2, z: hd - 1.7 }, w.back('terminal', 1.6), { kind: 'chair', x: 1.6, z: hd - 1.7 }, w.back('coffee', 4.2), w.front('plant', hw - 0.7),
    ],
  };
};

const hangar: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      { kind: 'plane', x: 0, z: 1.4, turn: 2 }, w.back('workbench', -hw + 2.4), w.back('lockers', hw - 2), w.left('desk', -hd + 2, read(words, 'Read the flight log')), { kind: 'chair', x: -hw + 1.9, z: -hd + 2, turn: 3 },
      w.right('crates', -hd + 2), w.back('shelf', -hw + 5.6),
    ],
  };
};

const bathhouse: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      { kind: 'pool', x: 0, z: 1.6, len: hw * 0.95, dep: hd * 0.8 }, ...spread(-1.5, hd - 2.4, 1.7).flatMap((z): Piece[] => [w.left('lounger', z, { turn: 1, x: -hw + 1.05 }), w.right('lounger', z, { turn: 3, x: hw - 1.05 })]),
      w.front('counter', -hw + 2.8, read(words, 'Read the rules')), w.front('lockers', hw - 2.8, { len: 3.4 }), w.back('plant', -hw + 0.8), w.back('plant', hw - 0.8), w.back('flowers', 0),
    ],
  };
};

const lighthouse: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: [[0, -1], [0, 2.4]],
    pieces: [
      { kind: 'lens', x: 0, z: 0.9, ...read('PLATE: "First order lens, 1871. Keep your sleeves clear."', 'Read the plate') }, w.back('bed', -hw + 1.2), w.back('kitchen', hw - 1.7, { len: 2.4 }),
      w.left('desk', -1.6, read(words, 'Read the log')), { kind: 'chair', x: -hw + 1.9, z: -1.6, turn: 3 }, w.right('bookcase', -1.2, { len: 2.2 }), w.front('files', hw - 1.6, { len: 1.6 }),
    ],
  };
};

/** Members' rooms under the driveable roofs: a bar, sofas, something to play */
const lounge: Plan = (hw, hd, words) => {
  const w = against(hw, hd);
  return {
    walls: [], lamps: grid(hw, -hd, hd),
    pieces: [
      { kind: 'bar', x: 0, z: hd - 2, turn: 2, len: Math.min(6, hw * 1.1) }, ...spread(-1.8, 1.8, 1.2).map((x): Piece => ({ kind: 'stool', x, z: hd - 2.8 })), w.back('shelf', 0, { len: 3 }),
      ...spread(-hd + 2.2, hd - 4.6, 3.8).flatMap((z): Piece[] => [w.left('sofa', z, { len: 2.6 }), { kind: 'table', x: -hw + 2.1, z, turn: 1, len: 1.2, dep: 0.7 }]),
      w.right('jukebox', hd - 1.2, read(words, 'Read the song list')), ...spread(-hd + 3.4, hd - 4.8, 4.4).map((z): Piece => ({ kind: 'pool_table', x: hw * 0.56, z, turn: 1 })), w.front('plant', hw - 0.7),
      ...spread(-hd + 5, hd - 5.2, 3.4).flatMap((z): Piece[] => [{ kind: 'cafe', x: -0.8, z }, { kind: 'stool', x: -0.8, z: z - 1 }, { kind: 'stool', x: -0.8, z: z + 1, turn: 2 }]),
    ],
  };
};

/** The members' lounge with the loan shark's office walled off where the bar would stand (#945) */
const sharkLounge: Plan = (hw, hd, words) => {
  const room = lounge(hw, hd, words);
  const { half, deep } = LOAN_OFFICE;
  const side = (kind: 'safe' | 'files', x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: hd - pieceSize({ kind, x: 0, z: 0, ...more }).depth / 2 - 0.06, turn: 2, ...more });
  return {
    walls: [-half, half].map((at) => ({ along: 'z' as const, at, from: hd - deep, to: hd })),
    lamps: [...room.lamps, [0, hd - deep]],
    pieces: [
      ...room.pieces.filter((p) => p.kind !== 'bar' && p.kind !== 'shelf' && !(p.kind === 'stool' && p.z > hd - deep)),
      { kind: 'loan_desk', x: 0, z: hd - 2.3, turn: 2 }, side('safe', 1.85), side('files', -1.65, { len: 1.5 }),
    ],
  };
};

const look = (kind: RoomKind, wall: number, floor: [string, string], wood: number, trim: number, seat: number, light = 0xffe4bc, boards = false): RoomLook => ({ kind, wall, floor, wood, trim, seat, top: 0xe4dccb, light, boards });
const L = {
  shop: look('shop', 0xe3d3b0, ['#a97d50', '#9a7046'], 0x7a4f34, 0xc9a45c, 0x9a4a3a, 0xffe0b0, true),
  pawn: look('pawn', 0x7d9a8a, ['#9a6d42', '#8a5f38'], 0x6a4028, 0xd0a448, 0x7a2f3a, 0xffe0b0, true),
  cafe: look('cafe', 0xd6c3a0, ['#e8dfcc', '#a84a3e'], 0x6b3f2c, 0xc8ccd0, 0xa83c38),
  office: look('office', 0xc4c0ae, ['#8d948c', '#858c84'], 0x7a5a3e, 0xa8a294, 0x4d6a72, 0xf6f0dc),
  flats: look('flats', 0xb8a98c, ['#c9bda4', '#7d5d4a'], 0x5f4030, 0xb98a4a, 0x6b4a5c),
  motel: look('motel', 0xd8b99c, ['#a06a52', '#96614a'], 0x6e4630, 0xd0a868, 0x3f7a78),
  arcade: look('arcade', 0x4a3c6a, ['#3a2f56', '#2c2444'], 0x2f2838, 0xd05aa8, 0x3fa0b0, 0xe8b0ff),
  cinema: look('cinema', 0x8c3a3c, ['#6a2630', '#7a2e36'], 0x4a2a22, 0xd9b364, 0x9c2f38, 0xffd9a8),
  works: look('works', 0x9aa09a, ['#84827a', '#7c7a72'], 0x6a5540, 0xd0a030, 0x3f5a6a, 0xfff0d6),
  store: look('store', 0xa89a80, ['#8c867a', '#837d71'], 0x8a6a44, 0xc8882e, 0x4a5a4a, 0xfff0d6),
  phone: look('phone', 0xaab4b4, ['#b4b8b0', '#8e9a98'], 0x55616a, 0x9fb4bc, 0x3f6a7a, 0xeef4ff),
  bath: look('bath', 0xb6d4d0, ['#dfeae6', '#8fbfc0'], 0x8a6240, 0xd8dcd8, 0x3f8f98, 0xf4fbf0),
  light: look('light', 0xe6e2d4, ['#8a5d39', '#7d5333'], 0x6b4630, 0xc9a45c, 0x2f4f6a, 0xffe4bc, true),
  club: look('club', 0x5c4a3e, ['#7d5b40', '#6f4f37'], 0x4f3426, 0xd0a868, 0x7a2f3a, 0xffd2a0, true),
};

export const TRADES: Record<string, [door: DoorSide, look: RoomLook, plan: Plan, words: string]> = {
  link_needle_and_thread: ['south', L.shop, shop('rack'), 'SIGN: "Alterations while you wait. Questions while you leave."'],
  link_newsstand: ['south', L.shop, shop('shelf'), 'HEADLINE: "MAYOR DENIES EVERYTHING, IN ORDER."'],
  link_camera_shop: ['south', L.shop, shop('shelf'), 'SIGN: "One hour photo. We do look at them."'],
  link_plant_shop: ['south', { ...L.shop, wall: 0xb9c7a4 }, shop('flowers', 'coffee'), 'SIGN: "Funeral wreaths: ask about our regulars\' discount."'],
  bldg_front_pawn: ['east', L.pawn, pawnShop, 'SIGN: "No refunds. No receipts. No eye contact."'],
  tideline_cafe: ['south', L.cafe, cafe, 'SONG LIST: "B4 is broken. B4 is always broken."'],
  exchange_telegraph: ['south', L.office, office, 'MEMO: "We sell news. We do not become it. See me, Dale."'],
  exchange_annex: ['north', L.office, office, 'MEMO: "Obituaries needs a volunteer. Not like that."'],
  exchange_courtyard: ['north', L.office, office, 'MEMO: "The fountain is not a wishing well. Payroll found out."'],
  exchange_garage_office: ['west', L.office, office, 'NOTE: "Level 2 smells of money again."'],
  bldg_outskirts_freight: ['north', L.office, office, 'BOARD: "Trucks out: 6. Trucks back: 5. Ask Ray."'],
  link_rail_office: ['east', L.office, office, 'TIMETABLE: "The 9:15 is now a state of mind."'],
  link_dispatch_office: ['south', L.office, office, 'LOG: "Car 12 says it is lost. Car 12 is parked outside."'],
  old_town_ironworks_office: ['north', L.office, office, 'LETTER: "Dear investors, the furnace is a feature."'],
  bldg_alley_west: ['east', L.flats, flats, 'NOTICE: "Whoever is running a printer in 3B: we can hear it."'],
  link_linden_flats: ['north', L.flats, flats, 'NOTICE: "Lift out of order. We do not have a lift. Beware."'],
  tideline_hotel: ['south', L.motel, motel, 'BOARD: "Checkout 11 am. Sea view. Bring binoculars."'],
  bldg_saltway_motor_inn: ['north', L.motel, motel, 'BOARD: "Rooms by the hour, week or alibi."'],
  exchange_arcade: ['east', L.arcade, arcade, 'HIGH SCORES: "1. MOM 999,990  2. AAA  3. AAA"'],
  exchange_cinema: ['north', L.cinema, cinema, 'TONIGHT: "HARBOR HEAT. Two hours. One boat. No refunds."'],
  bldg_front_respray: ['south', L.works, workshop('show_car'), 'JOB SHEET: "Red to black. Customer in a hurry. Customers always are."'],
  bldg_outskirts_chop: ['north', L.works, workshop('show_car'), 'JOB SHEET: "If it has an owner, it is not ready yet."'],
  exchange_maintenance: ['south', L.works, workshop('engine'), 'JOB SHEET: "Pump 2 leaks. Pump 3 leaks more. Close pump 2."'],
  old_town_foundry: ['east', L.works, workshop('engine'), 'TAG: "Pour date 6/3. Hot. Yes, still."'],
  old_town_engine_house: ['south', L.works, workshop('engine'), 'TAG: "She runs. Nobody knows what she runs."'],
  old_town_pattern_shop: ['south', L.works, workshop('engine'), 'TAG: "Measure twice. Then ask Lou."'],
  bldg_east_freight: ['south', L.store, warehouse, 'MANIFEST: "40 crates of lamps. 41 delivered. Do not open 41."'],
  bldg_scrapyard_annex: ['west', L.store, warehouse, 'MANIFEST: "Scrap, mixed. Very mixed."'],
  link_press_warehouse: ['south', L.store, warehouse, 'MANIFEST: "Paper, 24 lb, green tint. Who ordered green?"'],
  link_union_press: ['west', L.works, press, 'PROOF: "HARBOR CITY TIMSE. Hold the front page."'],
  link_metro_telephone: ['north', L.phone, exchange, 'LOG: "Line 6 breathing again. Billed it."'],
  public_airstrip_hangar_1: ['west', L.store, hangar, 'LOG: "Left with fuel. Returned with sand."'],
  public_airstrip_hangar_2: ['west', L.store, hangar, 'LOG: "Crop dusting, midnight, no crops."'],
  public_airstrip_hangar_3: ['west', L.store, hangar, 'LOG: "Altimeter sticks at 400. So do we."'],
  tideline_bathhouse: ['south', L.bath, bathhouse, 'RULES: "No diving. No business in the shallow end."'],
  lighthouse_tower: ['east', L.light, lighthouse, 'LOG: "3 am. Boat, no lights. Waved. It waved back."'],
  bldg_credit_mezzanine: ['south', L.club, sharkLounge, 'SONG LIST: "Members may request silence for 25 cents."'],
  bldg_lab_terrace: ['north', L.club, lounge, 'SONG LIST: "If a car lands on the roof, finish your drink."'],
  exchange_roof: ['east', L.club, lounge, 'SONG LIST: "All slow ones. The ceiling shakes."'],
};
