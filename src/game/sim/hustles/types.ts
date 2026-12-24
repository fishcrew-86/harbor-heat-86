export type HustleSpecialtyId =
  | 'chemistry'
  | 'hydroponics'
  | 'water_purity'
  | 'aquaculture'
  | 'cyber_cloning';

export type QualityTier = 'standard' | 'pure' | 'premium';

export type StationStatus = 'idle' | 'processing' | 'paused_no_power' | 'ready';

export interface HustleRecipe {
  id: string;
  label: string;
  inputLabel: string;
  outputLabel: string;
  durationSec: number;
  baseValue: number;
  /** True if output pays Dirty Cash; false if clean/legal product. */
  illicit: boolean;
}

export interface HustleStationDef {
  id: string;
  specialty: HustleSpecialtyId;
  name: string;
  powerDraw: number;
  costClean: number;
  recipes: readonly HustleRecipe[];
}

export interface HustleStationState {
  instanceId: string;
  stationId: string;
  status: StationStatus;
  activeRecipeId: string | null;
  progressSec: number;
  qualityTier: QualityTier;
  miniCheckApplied: boolean;
}

export interface HustleOutputCrate {
  stationId: string;
  recipeId: string;
  label: string;
  qualityTier: QualityTier;
  saleValue: number;
  illicit: boolean;
}

export interface StationStepResult {
  status: StationStatus;
  completedNow: boolean;
  progressRatio: number;
}
