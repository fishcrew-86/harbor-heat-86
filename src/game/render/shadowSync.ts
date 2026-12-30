/**
 * Keeps directional shadow-map updates aligned with the 60 Hz simulation clock instead of re-rendering
 * the entire 2048x2048 PCFSoft shadow pass on every high-refresh frame.
 *
 * Returns true (and marks the shadow map dirty) when:
 * - at least one simulation step ran (`simSteps > 0`),
 * - an explicit redraw was requested (`force === true`), or
 * - the texel-snapped shadow target `(fx, fz)` moved since the previous shadow render.
 */
export interface ShadowSyncState {
  initialized: boolean;
  lastFx: number;
  lastFz: number;
}

export function createShadowSync(): ShadowSyncState {
  return { initialized: false, lastFx: Number.NaN, lastFz: Number.NaN };
}

export function shouldUpdateShadowMap(
  state: ShadowSyncState,
  simSteps: number,
  fx: number,
  fz: number,
  force = false,
): boolean {
  const targetMoved = fx !== state.lastFx || fz !== state.lastFz;
  const needed = !state.initialized || force || simSteps > 0 || targetMoved;
  if (needed) {
    state.initialized = true;
    state.lastFx = fx;
    state.lastFz = fz;
  }
  return needed;
}
