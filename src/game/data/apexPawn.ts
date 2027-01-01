import { pieceSize, type Piece, type PieceKind } from './furniture';
import type { WalkIn } from './walkIns';

/**
 * Apex Pawn (#661): the second front you can buy. In the walk-in frame (street door in the middle of the -z wall): the till
 * and its glass cases down the right, televisions and computers down the left, guitars and the repair bench along the
 * back, either side of the loan shark's office. The purchase spot (`counter` in sites.ts) is the customer's side of the till.
 */
/** Half the loan shark's office's width, and how far its side walls come out from the back wall (#317) */
export const LOAN_OFFICE = { half: 2.6, deep: 3.4 };

/**
 * The flats' stairwell, boxed off behind their street door on the side wall so it doesn't open into the showroom (#945):
 * how far it comes into the shop, and where it runs from and to along that wall.
 */
export const FLATS_STAIR = { deep: 1.1, from: -5.7, to: -3.1 };

export function pawnShop(hw: number, hd: number, words: string): Pick<WalkIn, 'pieces' | 'walls' | 'lamps'> {
  const deep = (kind: PieceKind, more: Partial<Piece>) => pieceSize({ kind, x: 0, z: 0, ...more }).depth / 2 + 0.06;
  const back = (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: hd - deep(kind, more), turn: 2, ...more });
  const left = (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: -hw + deep(kind, more), z, turn: 1, ...more });
  const right = (kind: PieceKind, z: number, more: Partial<Piece> = {}): Piece => ({ kind, x: hw - deep(kind, more), z, turn: 3, ...more });
  /** In the window, facing the street */
  const shown = (kind: PieceKind, x: number, more: Partial<Piece> = {}): Piece => ({ kind, x, z: -hd + deep(kind, more), turn: 2, ...more });
  const office = LOAN_OFFICE.half;
  return {
    walls: [
      ...[-office, office].map((at) => ({ along: 'z' as const, at, from: hd - LOAN_OFFICE.deep, to: hd })),
      { along: 'z', at: hw - FLATS_STAIR.deep, from: FLATS_STAIR.from, to: FLATS_STAIR.to },
      ...[FLATS_STAIR.from, FLATS_STAIR.to].map((at) => ({ along: 'x' as const, at, from: hw - FLATS_STAIR.deep, to: hw })),
    ],
    lamps: [[-5.4, -4.6], [5.4, -4.6], [-5.4, 2.4], [5.4, 2.4], [0, hd - 3.4]],
    pieces: [
      // the till, with a case either side of it and the staff side behind
      { kind: 'pawn_till', x: 6.6, z: 0, turn: 3 },
      { kind: 'showcase', x: 6.6, z: -2.66, turn: 3, text: words, action: 'Read the sign' }, { kind: 'showcase', x: 6.6, z: 2.66, turn: 3 },
      { kind: 'stool', x: 7.55, z: 0.9, turn: 3 }, right('electronics', 0, { len: 4.8 }), right('safe', 3.6), right('files', -6.9, { len: 1.6 }),
      // televisions down the left wall, computers and cases on the floor
      left('electronics', -3.4, { len: 4.8 }), left('electronics', 2, { len: 4.8 }),
      { kind: 'showcase', x: -4.02, z: -3, turn: 1 }, { kind: 'showcase', x: -4.78, z: -3, turn: 3 },
      ...[-1, 1].flatMap((s): Piece[] => [1.2, 2.76].map((z): Piece => ({ kind: 'terminal', x: -4.4 + s * 0.44, z, turn: s > 0 ? 1 : 3 }))),
      // the back wall
      { kind: 'loan_desk', x: 0, z: hd - 2.3, turn: 2 }, back('safe', 1.85), back('files', -1.65, { len: 1.5 }),
      back('workbench', -4.7, { action: 'Look at the repairs', text: 'A stripped-down video recorder. The ticket says "Ready Tuesday". No year.' }), back('lockers', -7.8, { len: 2.4 }),
      back('amps', 5.2, { len: 3.6 }), back('keyboard', 8.3),
      shown('showcase', -5.4, { len: 3 }), shown('keyboard', -8.2), shown('bicycle', 4.6), shown('amps', 7.8, { len: 1.7, dep: 0.5 }),
      // and what won't fit anywhere else
      { kind: 'rack', x: 5.4, z: 5.5, turn: 2 }, left('cabinet', 5.8), { kind: 'showcase', x: 4.7, z: -5.3, turn: 2, len: 2 },
    ],
  };
}
