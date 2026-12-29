import {
  bagHeistLoot,
  completeHeistExtraction,
  createBigScoreHeist,
  jamHeistAlarm,
  stepHeistBreach,
  stepHeistEngine,
  triggerHeistDetection,
  type HeistRunState,
} from './heistEngine';

/**
 * Harborline Armored Transport replayable Big Score heist (#727).
 *
 * Built on docs/research/heist-replayability-anti-repetition.md and heistEngine.ts:
 * - Fixed compound macro-layout + seeded shifting micro-nodes (keycard holder, camera hub, blocked entry)
 * - 3-stage fail-forward escalation (quiet -> suspicion -> 12s alarm_delay jam window -> loud Search Zone)
 * - Stealth breach progress carries seamlessly into loud Plan B
 * - Greed curve: minBags=2 unlocks armored yard getaway while 4 extra vault bags remain available
 * - Clean ghost bonus (+20%) without penalizing loud assault
 */
export const DEPOT_HEIST_DEFAULTS = {
  siteId: 'bldg_armored_depot',
  minBags: 2,
  totalBags: 6,
  payPerBag: 5500,
  breachSec: 7.0,
} as const;

export function createDepotHeist(seed = 1986): HeistRunState {
  return createBigScoreHeist({
    siteId: DEPOT_HEIST_DEFAULTS.siteId,
    seed,
    breachSec: DEPOT_HEIST_DEFAULTS.breachSec,
    minBags: DEPOT_HEIST_DEFAULTS.minBags,
    totalBags: DEPOT_HEIST_DEFAULTS.totalBags,
    payPerBag: DEPOT_HEIST_DEFAULTS.payPerBag,
  });
}

export function stepDepotBreach(
  run: HeistRunState,
  dt: number,
  opts: { hasKeycard?: boolean; hasDrill?: boolean } = {}
) {
  return stepHeistBreach(run, dt, opts);
}

export function alertDepotHeist(run: HeistRunState, severity: 'suspicion' | 'spotted' | 'loud'): void {
  triggerHeistDetection(run, severity);
}

export function jamDepotAlarm(run: HeistRunState): boolean {
  return jamHeistAlarm(run);
}

export function stepDepotHeist(run: HeistRunState, dt: number) {
  return stepHeistEngine(run, dt);
}

export function grabDepotBag(run: HeistRunState) {
  return bagHeistLoot(run);
}

export function extractDepotHeist(run: HeistRunState) {
  return completeHeistExtraction(run);
}
