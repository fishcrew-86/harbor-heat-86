import { pieceSize, type Piece, type PieceKind } from './furniture';
import { liftWalls, type Shaft } from './liftShaft';
import type { WalkIn } from './walkIns';

/** The elevator up to Tech Flats (data/upperFloors.ts), behind the residents' own street door on the side wall (#945) */
export const FLATS_LIFT: Shaft = { x: 7.1, z: -5.45, nx: 1, nz: 0, width: 2.6, depth: 1.9 };
/** That door: where it is along the side wall, and its clear opening */
export const FLATS_DOOR = { at: FLATS_LIFT.z, width: 1.5, height: 2.3 };

/**
 * Apex Pawn (#661): the second front you can buy. In the walk-in frame (street door in the middle of the -z wall): the till
 * and its glass cases down the right, televisions and computers down the left, guitars and the repair bench along the
 * back. The purchase spot (`counter` in sites.ts) is the customer's side of the till.
 */
export function pawnShop(hw: number, hd: number, words: string): Pick<WalkIn, 'pieces' | 'walls' | 'lamps' | 'sideDoor'> {
  const deep = (kind: PieceKind, more: Partial<Piece>) => pieceSize({ kind, x: 0, z: 0, ...more }).depth / 2 + 0.06;
  const back = (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: hd - deep(kind, more), turn: 2, ...more });
  const left = (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: -hw + deep(kind, more), z, turn: 1, ...more });
  const right = (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: hw - deep(kind, more), z, turn: 3, ...more });
  /** In the window, facing the street */
  const shown = (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: -hd + deep(kind, more), turn: 2, ...more });
  return {
    // the residents' lobby is shut off from the shop: a wall either side of it, from the elevator to the street
    walls: [...liftWalls(FLATS_LIFT), ...[-1, 1].map((s) => ({ along: 'x' as const, at: FLATS_LIFT.z + s * (FLATS_LIFT.width / 2 + 0.1), from: FLATS_LIFT.x + FLATS_LIFT.depth / 2, to: hw }))],
    sideDoor: FLATS_DOOR,
    lamps: [[-5.4, -4.6], [5.4, -4.6], [-5.4, 2.4], [5.4, 2.4], [0, hd - 2], [8.85, FLATS_LIFT.z]],
    pieces: [
      // the till, with a case either side of it and the staff side behind
      { kind: 'pawn_till', x: 6.6, z: 0, turn: 3 },
      { kind: 'showcase', x: 6.6, z: -2.62, turn: 3, text: words, action: 'Read the sign' }, { kind: 'showcase', x: 6.6, z: 2.66, turn: 3 },
      { kind: 'stool', x: 7.55, z: 0.9, turn: 3 }, right('electronics', 0, { len: 4.8 }), right('safe', 3.6),
      // televisions down the left wall, computers and cases on the floor
      left('electronics', -3.4, { len: 4.8 }), left('electronics', 2, { len: 4.8 }),
      { kind: 'showcase', x: -4.02, z: -3, turn: 1 }, { kind: 'showcase', x: -4.78, z: -3, turn: 3 },
      ...[-1, 1].flatMap((s): Piece[] => [1.2, 2.76].map((z): Piece => ({ kind: 'terminal', x: -4.4 + s * 0.44, z, turn: s > 0 ? 1 : 3 }))),
      // the back wall
      back('safe', 1.85), back('files', -1.65, { len: 1.5 }), { kind: 'showcase', x: 0.4, z: 5.6, turn: 2, len: 2.4 },
      back('workbench', -4.7, { action: 'Look at the repairs', text: 'A stripped-down video recorder. The ticket says "Ready Tuesday". No year.' }), back('lockers', -7.8, { len: 2.4 }),
      back('amps', 5.2, { len: 3.6 }), back('keyboard', 8.3),
      shown('showcase', -5.4, { len: 3 }), shown('keyboard', -8.2), shown('bicycle', 4.6), shown('amps', 7.8, { len: 1.7, dep: 0.5 }),
      // and what won't fit anywhere else
      { kind: 'rack', x: 5.4, z: 6.2, turn: 2 }, left('cabinet', 5.8), { kind: 'showcase', x: 4.2, z: -5.3, turn: 2, len: 2 },
    ],
  };
}
