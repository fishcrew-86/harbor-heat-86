import * as THREE from 'three';

/**
 * What a material's shader changes do, in words `cityPack.ts` can follow. Anything that sets `onBeforeCompile` on scenery
 * can describe it here, straight after setting it. A change nobody described keeps its material out of the joined city.
 */
export interface SurfaceHint {
  /** The corners' red carries the art library's finish */
  marks?: boolean;
  /** The glow is multiplied by the corner's own colour */
  glowsOwn?: boolean;
  /** ...and held back on pale colours */
  soft?: boolean;
  /** Gives off this much of its own colour, day and night */
  fill?: number;
  /** Share of the street lamps' light it catches */
  lamps?: number;
  /** ...multiplied by its own colour once more, and held back like its glow */
  dimLamps?: boolean;
}
/**
 * Marks a see-through picture as paint on a surface: it lies flat on something solid and never overlaps another, so
 * it needs no sorting and `cityPack.ts` can join it with the rest.
 */
export function paintedOn<T extends THREE.Material>(m: T): T {
  m.userData.paintedOn = true;
  return m;
}

const hints = new WeakMap<THREE.Material, { made: THREE.Material['onBeforeCompile']; hint: SurfaceHint }>();
const PLAIN = THREE.Material.prototype.onBeforeCompile;

/** Adds to what is known about a material. `before` is the change this one calls first, if it had one. */
export function describeSurface(m: THREE.Material, hint: SurfaceHint, before: THREE.Material['onBeforeCompile'] = PLAIN): void {
  const known = hints.get(m);
  if (before !== PLAIN && known?.made !== before) return; // it wraps something nobody described
  hints.set(m, { made: m.onBeforeCompile, hint: before === PLAIN ? hint : { ...known!.hint, ...hint } });
}

/** The full description, empty for a plain material, or null if some change isn't described */
export function surfaceHints(m: THREE.Material): SurfaceHint | null {
  if (m.onBeforeCompile === PLAIN) return {};
  const known = hints.get(m);
  return known?.made === m.onBeforeCompile ? known.hint : null;
}
