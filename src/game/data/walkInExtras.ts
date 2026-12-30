import { pieceSize, type Piece, type PieceKind } from './furniture';
import type { RoomKind, WalkIn } from './walkIns';

/**
 * Fills the bare walls and empty middles of the bigger walk-in rooms after their plans are laid out. A piece is added
 * only where a 1.4 m walkway stays clear all round it, and never near a door or in front of a window. The plan's own
 * pieces keep their places and their numbers.
 */
type Fill = [kind: PieceKind, len?: number];
const WALLS: Record<RoomKind, Fill[]> = {
  house: [['bookcase', 1.8], ['plant'], ['armchair'], ['nightstand'], ['globe']],
  flats: [['sofa', 2.4], ['plant'], ['bookcase', 2], ['armchair']],
  motel: [['sofa', 2.4], ['plant'], ['bookcase', 2.4], ['armchair'], ['flowers', 2]],
  shop: [['shelf', 2.4], ['bookcase', 2.4], ['tv'], ['rack'], ['shelf', 2.4], ['files', 1.6], ['jukebox']],
  pawn: [], // laid out in full by apexPawn.ts
  cafe: [['plant'], ['cabinet']],
  office: [['files', 1.8], ['bookcase', 2.4], ['plant'], ['drafting']],
  phone: [['files', 2], ['shelf', 2.4], ['lockers', 2.4], ['plant'], ['workbench']],
  works: [['shelf', 2.4], ['workbench'], ['lockers', 2.4], ['crates'], ['files', 1.6], ['lathe']],
  store: [['shelf', 2.4], ['crates'], ['workbench'], ['shelf', 2.4], ['lockers', 2.4], ['files', 1.6]],
  arcade: [['cabinet'], ['cabinet'], ['jukebox']],
  cinema: [['plant'], ['sofa', 2.4], ['cabinet']],
  bath: [['lockers', 2.4], ['plant'], ['lounger'], ['shelf', 1.8]],
  light: [['globe'], ['shelf', 1.6], ['plant'], ['nightstand']],
  club: [['sofa', 2.4], ['plant'], ['bookcase', 2.4], ['armchair']],
};
/** For open floor well clear of everything */
const MIDDLES: Partial<Record<RoomKind, Fill[]>> = {
  shop: [['rack'], ['shelf', 2.4], ['counter', 2.4], ['jukebox'], ['rack'], ['shelf', 2.4]],
  works: [['engine'], ['crates'], ['workbench']],
  store: [['crates']],
  phone: [['workbench']],
};

/** Things that stand together as an island in a big hall, laid out round their own middle. The walkway goes round the lot */
const two = (kind: PieceKind, z: number, len?: number): Piece[] => [{ kind, x: 0, z: -z, turn: 0, ...(len ? { len } : {}) }, { kind, x: 0, z, turn: 2, ...(len ? { len } : {}) }];
const across = (kind: PieceKind, x: number): Piece[] => [{ kind, x: -x, z: 0, turn: 1 }, { kind, x, z: 0, turn: 3 }];
const ISLANDS: Partial<Record<RoomKind, [most: number, pieces: Piece[]][]>> = {
  motel: [
    [3, [...two('sofa', 1.5, 2.4), { kind: 'table', x: 0, z: 0 }, ...across('plant', 1.75)]],
    [1, [{ kind: 'piano', x: 0, z: 0, turn: 1 }]],
    [2, [{ kind: 'flowers', x: 0, z: 0 }]],
    [4, [...across('armchair', 1), { kind: 'cafe', x: 0, z: 0 }]],
    [8, [{ kind: 'plant', x: 0, z: 0 }]],
  ],
  flats: [
    [3, [...across('sofa', 1.5), { kind: 'table', x: 0, z: 0, turn: 1 }]],
    [1, [{ kind: 'pool_table', x: 0, z: 0 }]],
    [4, [...across('armchair', 1), { kind: 'cafe', x: 0, z: 0 }]],
    [2, [{ kind: 'flowers', x: 0, z: 0 }]],
    [8, [{ kind: 'plant', x: 0, z: 0 }]],
  ],
};
/** Half the width times half the depth of a hall big enough for islands */
const HALL = 100;

interface Box { x0: number; x1: number; z0: number; z1: number }
const boxOf = (p: Piece, grow = 0): Box => {
  const { width, depth } = pieceSize(p);
  const [w, d] = (p.turn ?? 0) % 2 ? [depth, width] : [width, depth];
  return { x0: p.x - w / 2 - grow, x1: p.x + w / 2 + grow, z0: p.z - d / 2 - grow, z1: p.z + d / 2 + grow };
};
const meets = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const WALK = 1.4;

export function fillOut(room: Pick<WalkIn, 'look' | 'pieces' | 'walls'>, hw: number, hd: number): Piece[] {
  const { kind } = room.look;
  const house = kind === 'house';
  const added: Piece[] = [];
  // the street door and the way in from it, and both sides of every inner doorway
  const doors: Box[] = [{ x0: -2.6, x1: 2.6, z0: -hd, z1: -hd + 2.6 }, { x0: -1.7, x1: 1.7, z0: -hd, z1: Math.min(hd - 2.4, -hd + 7) }];
  for (const w of room.walls) for (const [a, b] of w.gaps ?? []) doors.push(w.along === 'x' ? { x0: a - 0.5, x1: b + 0.5, z0: w.at - 1.6, z1: w.at + 1.6 } : { z0: a - 0.5, z1: b + 0.5, x0: w.at - 1.6, x1: w.at + 1.6 });
  const inner: Box[] = room.walls.map((w) => (w.along === 'x' ? { x0: w.from, x1: w.to, z0: w.at - 0.14, z1: w.at + 0.14 } : { z0: w.from, z1: w.to, x0: w.at - 0.14, x1: w.at + 0.14 }));
  const fits = (p: Piece, side: number) => {
    const b = boxOf(p);
    if (b.x0 < -hw + 0.04 || b.x1 > hw - 0.04 || b.z0 < -hd + 0.04 || b.z1 > hd - 0.04 || [...doors, ...inner].some((d) => meets(b, d))) return false;
    if (side < 0 && inner.some((d) => meets(boxOf(p, WALK), d))) return false;
    return ![...room.pieces, ...added].some((q) => {
      const c = boxOf(q);
      // neighbours on the same wall may stand closer: nobody walks between them
      const level = side >= 0 && (q.turn ?? 0) === side && (side % 2 ? Math.abs(p.x - q.x) < 0.7 : Math.abs(p.z - q.z) < 0.7);
      return meets(boxOf(p, level ? 0.7 : WALK), c);
    });
  };
  const fills = WALLS[kind];
  let n = 0;
  const limit = Math.max(2, Math.round((hw * hd * 4) / (house ? 70 : 34)));
  // round the outer walls, back to the wall; the front is left to its windows
  const sides: [turn: 1 | 2 | 3, half: number][] = [[2, hw], [1, hd], [3, hd]];
  for (const [turn, half] of sides) for (let q = -half + 1; q < half - 0.6 && added.length < limit; q += 0.5) for (let t = 0; t < fills.length; t++) {
    const [k, len] = fills[(n + t) % fills.length];
    if (kind === 'cinema' && k === 'cabinet' && (turn === 2 || q > -hd * 0.3)) continue; // by the doors, not beside the screen or on its wall
    const p: Piece = { kind: k, x: 0, z: 0, turn, ...(len ? { len } : {}) };
    const { depth, width, height } = pieceSize(p);
    if (house && height > 1) { // under a house window only low things
      const count = Math.max(1, Math.floor(((turn === 2 ? hw : hd) * 2 + 0.6) / 5.5));
      const span = half * 2 + 0.6;
      if (Array.from({ length: count }, (_, i) => ((i + 0.5) / count - 0.5) * span).some((mid) => Math.abs(q - mid) < 1.2 + width / 2)) continue;
    }
    if (turn === 2) [p.x, p.z] = [q, hd - depth / 2 - 0.06];
    else [p.x, p.z] = [turn === 1 ? -hw + depth / 2 + 0.06 : hw - depth / 2 - 0.06, q];
    if (!fits(p, turn)) continue;
    added.push(p);
    n += t + 1;
    break;
  }
  const middles = MIDDLES[kind];
  let m = 0;
  if (middles) for (let z = -hd + 3; z < hd - 2 && m < limit; z += 0.5) for (const x of [-0.72, -0.4, 0.4, 0.72].map((k) => k * hw)) {
    const [k, len] = middles[m % middles.length];
    const p: Piece = { kind: k, x, z, turn: 2, ...(len ? { len } : {}) };
    if (fits(p, -1)) { added.push(p); m++; }
  }
  const islands = hw * hd > HALL ? ISLANDS[kind] ?? [] : [];
  // in the hall itself, not the bedrooms behind it: the biggest first, then whatever still goes in the gaps; one kind never stands within a few metres of its double
  const back = Math.min(hd, ...room.walls.filter((w) => w.along === 'x').map((w) => w.at));
  islands.forEach(([most, island]) => {
    const mids: { x: number; z: number }[] = [];
    for (let z = -hd + 2; z < back - 1; z += 0.25) for (let i = 0; i * 0.25 < hw - 1; i++) for (const x of i ? [i * 0.25, -i * 0.25] : [0]) {
      if (mids.length === most || mids.some((m) => Math.hypot(m.x - x, m.z - z) < 7)) continue;
      const set = island.map((p) => ({ ...p, x: p.x + x, z: p.z + z }));
      if (set.every((p) => fits(p, -1))) { added.push(...set); mids.push({ x, z }); }
    }
  });
  return added;
}
