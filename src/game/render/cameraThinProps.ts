import type { CityConfig } from '../data/types';
import { PROP_ASSETS } from '../data/propLibrary';
import { streetLayout } from '../data/streetLayout';

/**
 * Thin street props the on-foot camera keeps out of its sight line to the player (#30): street lamp poles,
 * tree trunks, parasol poles and wayfinding sign posts. They are too thin to be boom colliders (the lens would
 * pump in and out past every lamp), so instead the lens slides a little sideways until the pole no longer
 * cuts across the player's body.
 */
export interface ThinOccluder {
  id: string;
  x: number;
  z: number;
  /** pole radius (metres) */
  r: number;
  minY: number;
  maxY: number;
}

/** Radius (metres) used for a street-lamp pole (its collider is 0.3 m square). */
const LAMP_POLE_R = 0.15;
const SIGN_POST_R = 0.08;
const PARASOL_POLE_R = 0.06;

export function buildThinOccluders(city: CityConfig): ThinOccluder[] {
  const out: ThinOccluder[] = [];
  for (const p of streetLayout(city).props) {
    if (p.asset !== 'street_lamp') continue;
    out.push({ id: p.id, x: p.x, z: p.z, r: LAMP_POLE_R, minY: p.y, maxY: p.y + PROP_ASSETS.street_lamp.collider!.h });
  }
  for (const p of city.props) {
    if (p.kind === 'tree') out.push({ id: p.id, x: p.x, z: p.z, r: p.width / 2, minY: p.baseY, maxY: p.baseY + p.height });
    else if (p.kind === 'lamp') out.push({ id: p.id, x: p.x, z: p.z, r: 0.16, minY: p.baseY, maxY: p.baseY + p.height });
    else if (p.kind === 'parasol') out.push({ id: p.id, x: p.x, z: p.z, r: PARASOL_POLE_R, minY: p.baseY, maxY: p.baseY + p.height });
  }
  for (const [i, s] of (city.wayfindingSigns ?? []).entries()) {
    const postTop = s.pos.y - s.width / 3.4 / 4; // the posts end a little under the board's middle
    for (const side of [-1, 1]) {
      const along = side * s.width * 0.37;
      out.push({ id: `sign_${i}_${side}`, x: s.pos.x + Math.cos(s.yaw) * along, z: s.pos.z - Math.sin(s.yaw) * along, r: SIGN_POST_R, minY: s.baseY, maxY: postTop });
    }
  }
  return out;
}

/** Half-width (metres) of the player's body the pole must stay clear of, plus a little air. */
export const THIN_BODY_HALF = 0.55;
/** Poles this close to the player (fraction of the lens-to-player line) are ignored: no small nudge clears them. */
export const THIN_MAX_T = 0.8;

/**
 * Sideways lens shift (metres along `side`, a unit horizontal vector) that moves every pole between `lens`
 * and `target` off the player's body, or 0 when nothing cuts across. `prefer` (+1/-1) breaks ties for a pole
 * dead on the line, so the shift does not flip sides from frame to frame. Capped at `maxShift`.
 */
export function thinPropShift(
  occluders: readonly ThinOccluder[],
  lens: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  side: { x: number; z: number },
  prefer: number,
  maxShift: number,
  isGone?: (id: string) => boolean
): number {
  const dx = target.x - lens.x;
  const dz = target.z - lens.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.5) return 0;
  const minX = Math.min(lens.x, target.x) - 1;
  const maxX = Math.max(lens.x, target.x) + 1;
  const minZ = Math.min(lens.z, target.z) - 1;
  const maxZ = Math.max(lens.z, target.z) + 1;
  // the side vector's share across the sight line: a shift of s moves the line s * across at the lens
  const ux = dx / len;
  const uz = dz / len;
  const across = side.x * -uz + side.z * ux; // + when `side` points to the line's left
  if (Math.abs(across) < 0.3) return 0;
  let need = 0;
  for (const o of occluders) {
    if (o.x < minX || o.x > maxX || o.z < minZ || o.z > maxZ) continue;
    const px = o.x - lens.x;
    const pz = o.z - lens.z;
    const t = (px * ux + pz * uz) / len;
    if (t <= 0.02 || t >= THIN_MAX_T) continue;
    const y = lens.y + (target.y - lens.y) * t;
    if (y < o.minY || y > o.maxY) continue;
    if (isGone?.(o.id)) continue;
    const left = -px * uz + pz * ux; // signed offset of the pole from the line (+ = left)
    const clear = o.r + THIN_BODY_HALF * t; // the body's half-width seen at the pole's distance
    if (Math.abs(left) >= clear) continue;
    // Shift the lens away from the pole: the line then passes the pole on the other side.
    // dir: which way the lens moves across the line (+ = toward its left); a pole dead on the line uses `prefer`
    const dir = Math.abs(left) < o.r * 0.5 ? prefer * Math.sign(across) : left > 0 ? -1 : 1;
    const move = (clear - Math.abs(left) + 0.05) / (1 - t); // at the pole the line moves (1 - t) of the lens shift
    const s = (dir / across) * move; // along `side`
    if (Math.abs(s) > Math.abs(need)) need = s;
  }
  return Math.max(-maxShift, Math.min(maxShift, need));
}
