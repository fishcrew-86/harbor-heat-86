import type {
  HustleOutputCrate,
  HustleStationDef,
  HustleStationState,
  QualityTier,
  StationStepResult,
} from './types';

const QUALITY_MULTIPLIERS: Record<QualityTier, number> = {
  standard: 1.0,
  pure: 1.35,
  premium: 1.75,
};

export function createStationState(instanceId: string, stationId: string): HustleStationState {
  return {
    instanceId,
    stationId,
    status: 'idle',
    activeRecipeId: null,
    progressSec: 0,
    qualityTier: 'standard',
    miniCheckApplied: false,
  };
}

export function scoreToQualityTier(score01: number): QualityTier {
  const s = Number.isFinite(score01) ? Math.max(0, Math.min(1, score01)) : 0;
  if (s >= 0.85) return 'premium';
  if (s >= 0.55) return 'pure';
  return 'standard';
}

export function computeCrateSaleValue(baseValue: number, tier: QualityTier): number {
  return Math.round(Math.max(0, baseValue) * QUALITY_MULTIPLIERS[tier]);
}

export function loadStationInput(
  state: HustleStationState,
  def: HustleStationDef,
  recipeId: string,
): { ok: true } | { ok: false; reason: 'busy' | 'unknown_recipe' } {
  if (state.status !== 'idle') {
    return { ok: false, reason: 'busy' };
  }
  const recipe = def.recipes.find((r) => r.id === recipeId);
  if (!recipe) {
    return { ok: false, reason: 'unknown_recipe' };
  }
  state.activeRecipeId = recipe.id;
  state.progressSec = 0;
  state.qualityTier = 'standard';
  state.miniCheckApplied = false;
  state.status = 'processing';
  return { ok: true };
}

/**
 * Deterministic fixed-timestep station processor (uses `dt`, never Date.now() or Math.random()).
 * Pauses cleanly without losing loaded inputs when power is unavailable.
 */
export function stepStation(
  state: HustleStationState,
  def: HustleStationDef,
  dt: number,
  hasPower: boolean,
): StationStepResult {
  if (state.status === 'idle' || state.status === 'ready') {
    return {
      status: state.status,
      completedNow: false,
      progressRatio: state.status === 'ready' ? 1 : 0,
    };
  }
  const recipe = def.recipes.find((r) => r.id === state.activeRecipeId);
  if (!recipe) {
    state.status = 'idle';
    state.activeRecipeId = null;
    state.progressSec = 0;
    return { status: 'idle', completedNow: false, progressRatio: 0 };
  }

  if (!hasPower) {
    state.status = 'paused_no_power';
    return {
      status: 'paused_no_power',
      completedNow: false,
      progressRatio: Math.min(1, state.progressSec / Math.max(0.01, recipe.durationSec)),
    };
  }

  state.status = 'processing';
  state.progressSec = Math.min(recipe.durationSec, state.progressSec + Math.max(0, dt));
  const done = state.progressSec >= recipe.durationSec;
  if (done) {
    state.status = 'ready';
  }
  return {
    status: state.status,
    completedNow: done,
    progressRatio: Math.min(1, state.progressSec / Math.max(0.01, recipe.durationSec)),
  };
}

/**
 * Optional skill/mini-check boost applied during processing.
 * Never hard-fails a batch to zero: low scores simply stay at `standard` tier.
 */
export function applyMiniCheck(
  state: HustleStationState,
  score01: number,
): { ok: true; qualityTier: QualityTier } | { ok: false; reason: 'not_processing' | 'already_checked' } {
  if (state.status !== 'processing') {
    return { ok: false, reason: 'not_processing' };
  }
  if (state.miniCheckApplied) {
    return { ok: false, reason: 'already_checked' };
  }
  const tier = scoreToQualityTier(score01);
  state.qualityTier = tier;
  state.miniCheckApplied = true;
  return { ok: true, qualityTier: tier };
}

export function harvestStationOutput(
  state: HustleStationState,
  def: HustleStationDef,
): { ok: true; crate: HustleOutputCrate } | { ok: false; reason: 'not_ready' | 'unknown_recipe' } {
  if (state.status !== 'ready' || !state.activeRecipeId) {
    return { ok: false, reason: 'not_ready' };
  }
  const recipe = def.recipes.find((r) => r.id === state.activeRecipeId);
  if (!recipe) {
    return { ok: false, reason: 'unknown_recipe' };
  }
  const crate: HustleOutputCrate = {
    stationId: def.id,
    recipeId: recipe.id,
    label: `${recipe.outputLabel} (${state.qualityTier.toUpperCase()})`,
    qualityTier: state.qualityTier,
    saleValue: computeCrateSaleValue(recipe.baseValue, state.qualityTier),
    illicit: recipe.illicit,
  };
  state.status = 'idle';
  state.activeRecipeId = null;
  state.progressSec = 0;
  state.qualityTier = 'standard';
  state.miniCheckApplied = false;
  return { ok: true, crate };
}
