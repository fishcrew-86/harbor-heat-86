import { createShadowSync, shouldUpdateShadowMap } from '../render/shadowSync';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const frameBudgetScenarios = [
  {
    name: 'shadow sync: updates on init, sim ticks, texel shifts, and forced redraws; skips unchanged interpolated frames',
    run: () => {
      const state = createShadowSync();
      // First frame must always render shadows
      expect(shouldUpdateShadowMap(state, 0, 10, 20), 'initial frame should update shadows');
      // Interpolated frame with same sun target and 0 sim steps skips shadow pass
      expect(!shouldUpdateShadowMap(state, 0, 10, 20), 'unchanged interpolated frame should skip shadows');
      // Sim step triggers shadow update even at same sun target
      expect(shouldUpdateShadowMap(state, 1, 10, 20), 'sim step should trigger shadow update');
      // Subsequent interpolated frame skips again
      expect(!shouldUpdateShadowMap(state, 0, 10, 20), 'interpolated frame after sim step should skip');
      // Sun target shifting across a texel boundary triggers update even with 0 sim steps
      expect(shouldUpdateShadowMap(state, 0, 10.5, 20), 'sun target shift should trigger shadow update');
      // Forced redraw (renderOnce / hour change / quality change) always updates
      expect(shouldUpdateShadowMap(state, 0, 10.5, 20, true), 'forced redraw should trigger shadow update');
    },
  },
];
