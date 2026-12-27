import type { Piece } from './furniture';
import type { WalkIn } from './walkIns';

/**
 * Rustvale Chop & Salvage's drive-in bay (#668): a roll-up door in the wall to the right of the street door, and a
 * two-post lift behind it. Local metres, like the rest of a walk-in building (walkIns.ts).
 */
export const CHOP_ID = 'bldg_outskirts_chop';
/** Middle of the door along its wall, and its clear opening: a box truck fits with room to spare */
export const BAY_DOOR = { at: -6, width: 5, height: 3.4 };
/** Middle of the lift, and how far each post stands from it. The widest truck still gets between them */
export const LIFT = { x: 8.6, z: BAY_DOOR.at, post: 2.25 };
/** Floor kept clear from the door to the nose of a truck on the lift, and a step round the posts */
const CLEAR = { x: 4.2, z0: BAY_DOOR.at - 3.2, z1: BAY_DOOR.at + 3 };

/** The room with the bay cleared out of it and the lift put in */
export function withBay(spec: WalkIn, sizeOf: (p: Piece) => { width: number; depth: number }): WalkIn {
  const inBay = (p: Piece) => {
    const { width, depth } = sizeOf(p);
    const [w, d] = (p.turn ?? 0) % 2 ? [depth, width] : [width, depth];
    return p.x + w / 2 > CLEAR.x && p.z + d / 2 > CLEAR.z0 && p.z - d / 2 < CLEAR.z1;
  };
  const posts = [-1, 1].map((s): Piece => ({ kind: 'lift_post', x: LIFT.x, z: LIFT.z + s * LIFT.post, turn: s < 0 ? 0 : 2 }));
  return { ...spec, bay: { side: 'east', ...BAY_DOOR }, pieces: [...spec.pieces.filter((p) => !inBay(p)), ...posts] };
}
