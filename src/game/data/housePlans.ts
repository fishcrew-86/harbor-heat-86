import { pieceSize, type Piece, type PieceKind } from './furniture';
import type { InnerWall, RoomLook, WalkIn } from './walkIns';

/** Alder Point's seventeen homes from four floor plans (#241), each in its own colours, some mirrored, sized to the house. */
const LOOKS: RoomLook[] = [
  { kind: 'house', wall: 0xd9c9a3, floor: ['#9a6b43', '#8a5d39'], boards: true, wood: 0x7a4f34, trim: 0xc9a45c, seat: 0x9a5a34, top: 0xe6dcc4, light: 0xffdfb0 },
  { kind: 'house', wall: 0xb9c7b0, floor: ['#a98258', '#99744c'], boards: true, wood: 0x8a6240, trim: 0xb98a4a, seat: 0x59714a, top: 0xe2ddca, light: 0xffe4bc },
  { kind: 'house', wall: 0xa9bcc6, floor: ['#7d5b40', '#6f4f37'], boards: true, wood: 0x5f4634, trim: 0xb8bcc0, seat: 0x3f6478, top: 0xe4e6e2, light: 0xfff0d6 },
  { kind: 'house', wall: 0xdcb9a4, floor: ['#a57748', '#96693d'], boards: true, wood: 0x6b3f2c, trim: 0xd0a868, seat: 0x8c4a48, top: 0xeee2d2, light: 0xffd9b0 },
  { kind: 'house', wall: 0xe0d6c2, floor: ['#6f5138', '#624630'], boards: true, wood: 0x4f3a2b, trim: 0xa8a294, seat: 0x6d5a7c, top: 0xdcd6c8, light: 0xffe8c8 },
];
const NOTES = [
  'NOTE: "Rent is on the fridge. Do not feed the gulls."', 'POSTCARD: "Weather is here. Wish you were lovely."', 'LIST: "Milk, bulbs, new lock, stronger lock."',
  'LETTER: "The council thanks you for your forty-first complaint."', 'NOTE: "Gone fishing. Not a figure of speech."', 'BILL: "FINAL NOTICE (third)."',
  'NOTE: "If the phone rings twice, it was not me."', 'FLYER: "LOST: one parrot. Knows too much."', 'RECIPE: "Aunt May\'s chowder. Step one: do not ask."',
  'NOTE: "Dad, stop taping over my shows."', 'CARD: "Happy retirement, Officer. We never found it either."', 'NOTE: "Piano lesson 4 pm. Bring earplugs."',
  'LETTER: "Your boat has been seen without you."', 'NOTE: "Whoever took the ladder: we live next door."', 'DIARY: "Day 12 without cable. I have met my family."',
  'NOTE: "Spare key is NOT under the mat any more."', 'TICKET: "Overdue since 1979. Rewind Video sends its love."',
];

type Room = Pick<WalkIn, 'pieces' | 'walls' | 'lamps'>;
/** Half the inside width and depth; the street door is at -hd */
type Plan = (hw: number, hd: number, note: string) => Room;

const dep = (kind: PieceKind) => pieceSize({ kind, x: 0, z: 0 }).depth;
const GAP = 0.05;
const wallHung = (hw: number, hd: number) => ({
  back: (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: hd - dep(kind) / 2 - GAP, turn: 2, ...more }),
  left: (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: -hw + dep(kind) / 2 + GAP, z, turn: 1, ...more }),
  right: (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: hw - dep(kind) / 2 - GAP, z, turn: 3, ...more }),
});
const dining = (x: number, z: number): Piece[] => [
  { kind: 'table', x, z, len: 1.5, dep: 1 }, { kind: 'chair', x, z: z - 0.95 }, { kind: 'chair', x, z: z + 0.95, turn: 2 },
];

const PLANS: Plan[] = [
  // a living room across the front, bedroom and kitchen behind it
  (hw, hd, note) => {
    const w = wallHung(hw, hd), z = 0.4, mid = (z + hd) / 2;
    return {
      lamps: [[-hw / 2, (z - hd) / 2], [hw / 2, (z - hd) / 2], [-hw / 2, mid], [hw / 2, mid]],
      walls: [{ along: 'x', at: z, from: -hw, to: hw, gaps: [[-2.2, -0.8], [0.8, 2.2]] }, { along: 'z', at: 0, from: z, to: hd }],
      pieces: [
        w.left('sofa', -hd / 2), { kind: 'table', x: -hw + 2.2, z: -hd / 2, turn: 1, len: 1.3, dep: 0.7 }, w.right('tv', -hd / 2), w.right('bookcase', -0.45, { len: 1.4, turn: 2, x: hw - 0.8, z: z - 0.4 }),
        { kind: 'floor_lamp', x: -hw + 0.4, z: -hd + 0.4 }, { kind: 'plant', x: hw - 0.6, z: -hd + 0.6 },
        { kind: 'armchair', x: -hw + 2.4, z: -hd / 2 + 1.75, turn: 2 }, { kind: 'files', x: 0, z: z - 0.42, turn: 2, len: 1.4 }, { kind: 'nightstand', x: -hw + 0.4, z: -hd / 2 + 1.95, turn: 1 },
        w.back('bed', -hw + 1.4), w.left('wardrobe', z + 1.1, { len: 1.5 }), w.back('nightstand', -hw + 2.75, { text: note, action: 'Read the note' }),
        w.back('kitchen', hw - 1.7, { len: 2.4 }), w.right('fridge', mid - 0.9), ...dining(2.3, mid - 0.1),
      ],
    };
  },
  // kitchen diner open to the front room; bedroom and bathroom at the back
  (hw, hd, note) => {
    const w = wallHung(hw, hd), z = 0.9, bath = hw - 2.9;
    return {
      lamps: [[-hw / 2, (z - hd) / 2], [hw / 2, (z - hd) / 2], [(bath - hw) / 2, (z + hd) / 2], [(bath + hw) / 2, (z + hd) / 2]],
      walls: [{ along: 'x', at: z, from: -hw, to: hw, gaps: [[-1.4, 0], [bath + 0.5, bath + 1.9]] }, { along: 'z', at: bath, from: z, to: hd }],
      pieces: [
        w.left('sofa', -hd / 2 + 0.3, { len: 2.6 }), { kind: 'table', x: -hw + 2.1, z: -hd / 2 + 0.3, turn: 1, len: 1.2, dep: 0.7 }, { kind: 'tv', x: -hw + 1.4, z: -hd + 0.4 }, { kind: 'floor_lamp', x: -hw + 0.4, z: z - 0.6 },
        w.right('kitchen', -hd / 2 - 0.6, { len: 2.6 }), w.right('fridge', -hd / 2 + 1.3), ...dining(hw - 2.6, -hd / 2 + 0.7),
        { kind: 'bookcase', x: -hw + 2.2, z: z - 0.35, turn: 2, len: 2 }, { kind: 'plant', x: bath - 0.4, z: z - 0.6 },
        w.back('bed', -hw + 2.3), w.back('nightstand', -hw + 0.7, { text: note, action: 'Read the note' }), w.left('wardrobe', z + 1.1, { len: 1.5 }), { kind: 'armchair', x: bath - 0.7, z: hd - 0.7, turn: 2 },
        w.back('bath', hw - 1.45), w.right('toilet', z + 1.6), { kind: 'basin', x: bath + 0.4, z: z + 2.5, turn: 1 },
      ],
    };
  },
  // two bedrooms down one side, one long room down the other
  (hw, hd, note) => {
    const w = wallHung(hw, hd), x = -hw * 0.34;
    return {
      lamps: [[(x - hw) / 2, -hd / 2], [(x - hw) / 2, hd / 2], [(x + hw) / 2, -hd / 2], [(x + hw) / 2, hd / 2]],
      walls: [{ along: 'z', at: x, from: -hd, to: hd, gaps: [[-hd / 2 + 0.6, -hd / 2 + 2], [hd / 2 - 1.4, hd / 2]] }, { along: 'x', at: 0, from: -hw, to: x }],
      pieces: [
        { kind: 'bed', x: -hw + 0.95, z: -hd + 1.15 }, { kind: 'desk', x: x - 1, z: -hd + 0.55, len: 1.4, text: note, action: 'Read the note' },
        w.back('bed', -hw + 0.95), w.left('wardrobe', 0.95, { len: 1.5 }),
        w.right('sofa', -hd / 2 + 0.6), { kind: 'table', x: hw - 2.2, z: -hd / 2 + 0.6, turn: 1, len: 1.3, dep: 0.7 }, { kind: 'tv', x: x + 0.4, z: -hd / 2 - 0.5, turn: 1 }, { kind: 'plant', x: hw - 0.6, z: -hd + 0.6 },
        w.back('kitchen', hw - 1.8, { len: 2.6 }), w.back('fridge', hw - 3.65), ...dining(hw - 2, hd / 2 - 0.5), { kind: 'floor_lamp', x: hw - 0.4, z: 0.6 },
        { kind: 'bookcase', x: x + 0.35, z: 0.9, turn: 1, len: 2.2 }, { kind: 'armchair', x: hw - 2.4, z: -hd / 2 + 2.35, turn: 2 }, { kind: 'nightstand', x: -hw + 2.15, z: -hd + 0.3 },
        { kind: 'plant', x: x + 0.6, z: hd - 0.6 }, { kind: 'files', x: x + 0.38, z: -0.9, turn: 1, len: 1 },
      ],
    };
  },
  // one open room with a piano and a stove wall, a bedroom and a study cut out of the back corners
  (hw, hd, note) => {
    const w = wallHung(hw, hd), z = hd * 0.24, x = 1.5;
    return {
      lamps: [[-hw / 2, (z - hd) / 2], [hw / 2, (z - hd) / 2], [-(x + hw) / 2, (z + hd) / 2], [(x + hw) / 2, (z + hd) / 2], [0, z + 1]],
      walls: [
        { along: 'x', at: z, from: -hw, to: -x, gaps: [[-x - 1.7, -x - 0.3]] }, { along: 'z', at: -x, from: z, to: hd },
        { along: 'x', at: z, from: x, to: hw, gaps: [[x + 0.3, x + 1.7]] }, { along: 'z', at: x, from: z, to: hd },
      ],
      pieces: [
        w.left('piano', -hd / 2 + 0.3), { kind: 'stool', x: -hw + 2.5, z: -hd / 2 + 0.3, turn: 3 }, { kind: 'plant', x: -hw + 0.6, z: -hd + 0.6 }, { kind: 'floor_lamp', x: -hw + 0.4, z: z - 0.5 },
        w.right('sofa', -hd / 2 + 0.3, { len: 2.6 }), { kind: 'table', x: hw - 2.1, z: -hd / 2 + 0.3, turn: 1, len: 1.2, dep: 0.7 }, { kind: 'tv', x: hw - 1.4, z: -hd + 0.4 },
        w.back('kitchen', 0, { len: 2.4 }), { kind: 'armchair', x: hw - 2.3, z: -hd / 2 + 2, turn: 2 }, { kind: 'files', x: hw - 1.1, z: z - 0.42, turn: 2, len: 1.6 }, { kind: 'bookcase', x: -hw + 1.7, z: z - 0.35, turn: 2, len: 1.8 },
        w.back('bed', -hw + 1), w.back('nightstand', -hw + 2.25), w.left('wardrobe', z + 1, { len: 1.4 }),
        w.back('desk', hw - 1.4, { len: 1.8, text: note, action: 'Read the note' }), { kind: 'chair', x: hw - 1.4, z: hd - 1.5 }, w.right('bookcase', z + 1.1, { len: 1.6 }),
      ],
    };
  },
];

const mirror = ({ pieces, walls, lamps }: Room): Room => ({
  lamps: lamps.map(([x, z]) => [-x, z]),
  pieces: pieces.map((p) => ({ ...p, x: -p.x, turn: (p.turn ?? 0) % 2 ? ((4 - p.turn!) as 1 | 3) : p.turn })),
  walls: walls.map((w) => {
    const gaps = w.gaps?.map(([a, b]): [number, number] => [-b, -a]);
    return w.along === 'x' ? { ...w, from: -w.to, to: -w.from, gaps } : { ...w, at: -w.at };
  }),
});

export function housePlan(id: string, hw: number, hd: number): Omit<WalkIn, 'id' | 'door'> {
  const n = Number(id.split('_').pop()) - 1;
  const room = PLANS[n % PLANS.length](hw, hd, NOTES[n % NOTES.length]);
  return { look: LOOKS[n % LOOKS.length], ...(Math.floor(n / PLANS.length) % 2 ? mirror(room) : room) };
}
