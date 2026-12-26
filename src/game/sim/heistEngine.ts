/**
 * Standalone Big Score & Quick Stop heist state machine (Queue 2 independent MVP engine).
 *
 * Grounded in ADR-020 (Site nodes: front_entry, side_entry, back_entry, roof_entry, security_office,
 * breach, vault, getaway, guard_*, camera_*) and docs/research/heist-replayability-anti-repetition.md:
 * - Fixed macro-geometry + seeded randomized micro-nodes (Pillar 1)
 * - 3-stage fail-forward escalation: quiet -> suspicion -> alarm_delay (12s jam window) -> loud (Step 3)
 * - Alarm opens a Search Zone instead of instant personal Heat (#365, ADR-027)
 * - Greed curve: minBags unlocks getaway while extra vault bags remain available (Pillar 6)
 * - Clean ghost bonus (+20%) without penalizing loud play (Step 6)
 */

export type HeistTemplate = 'big_score' | 'quick_stop';
export type HeistStage = 'approach' | 'vault' | 'getaway' | 'complete';
export type HeistEscalation = 'quiet' | 'suspicion' | 'alarm_delay' | 'loud';

export interface HeistMicroNodes {
  keycardNode: 'security_office' | 'counter' | 'guard';
  cameraHubNode: 'security_office' | 'back_entry';
  blockedEntry: 'none' | 'side_entry' | 'back_entry' | 'roof_entry';
}

export interface HeistRunState {
  siteId: string;
  template: HeistTemplate;
  seed: number;
  stage: HeistStage;
  escalation: HeistEscalation;
  microNodes: HeistMicroNodes;
  breachSec: number;
  breachProgress: number; // 0..1
  minBags: number;
  totalBags: number;
  bagsCollected: number;
  payPerBag: number;
  alarmGraceSec: number;
  searchZoneOpened: boolean;
}

export interface BigScoreConfig {
  siteId: string;
  seed?: number;
  breachSec?: number;
  minBags?: number;
  totalBags?: number;
  payPerBag?: number;
}

export interface QuickStopConfig {
  siteId: string;
  payDirty?: number;
  grabSec?: number;
}

const ALARM_GRACE_WINDOW_SEC = 12.0;
const CLEAN_GHOST_BONUS = 1.2;

export function seededPick<T>(seed: number, salt: number, items: readonly T[]): T {
  let x = ((seed ^ (salt * 0x9e3779b1)) >>> 0) + 0x6d2b79f5;
  x = Math.imul(x ^ (x >>> 15), 1 | x);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  const idx = ((x ^ (x >>> 14)) >>> 0) % items.length;
  return items[idx];
}

export function createBigScoreHeist(cfg: BigScoreConfig): HeistRunState {
  const seed = cfg.seed ?? 1986;
  const minBags = Math.max(1, cfg.minBags ?? 2);
  const totalBags = Math.max(minBags, cfg.totalBags ?? 5);
  return {
    siteId: cfg.siteId,
    template: 'big_score',
    seed,
    stage: 'approach',
    escalation: 'quiet',
    microNodes: {
      keycardNode: seededPick(seed, 1, ['security_office', 'counter', 'guard'] as const),
      cameraHubNode: seededPick(seed, 2, ['security_office', 'back_entry'] as const),
      blockedEntry: seededPick(seed, 3, ['none', 'side_entry', 'back_entry', 'roof_entry'] as const),
    },
    breachSec: cfg.breachSec ?? 6.0,
    breachProgress: 0,
    minBags,
    totalBags,
    bagsCollected: 0,
    payPerBag: cfg.payPerBag ?? 5000,
    alarmGraceSec: 0,
    searchZoneOpened: false,
  };
}

export function createQuickStopHeist(cfg: QuickStopConfig): HeistRunState {
  return {
    siteId: cfg.siteId,
    template: 'quick_stop',
    seed: 0,
    stage: 'approach',
    escalation: 'quiet',
    microNodes: {
      keycardNode: 'counter',
      cameraHubNode: 'back_entry',
      blockedEntry: 'none',
    },
    breachSec: cfg.grabSec ?? 2.5,
    breachProgress: 0,
    minBags: 1,
    totalBags: 1,
    bagsCollected: 0,
    payPerBag: cfg.payDirty ?? 2500,
    alarmGraceSec: 0,
    searchZoneOpened: false,
  };
}

/** Advance breach/drill/grab progress. Keycards breach 3x faster; stealth progress carries into loud. */
export function stepHeistBreach(
  run: HeistRunState,
  dt: number,
  opts: { hasKeycard?: boolean; hasDrill?: boolean } = {}
): { opened: boolean } {
  if (run.stage !== 'approach' || dt <= 0) return { opened: false };
  const speed = opts.hasKeycard ? 3.0 : opts.hasDrill ? 1.5 : 1.0;
  run.breachProgress = Math.min(1, run.breachProgress + (dt * speed) / Math.max(0.25, run.breachSec));
  if (run.breachProgress >= 1) {
    run.stage = 'vault';
    return { opened: true };
  }
  return { opened: false };
}

/** 3-stage fail-forward escalation: quiet -> suspicion -> alarm_delay -> loud. */
export function triggerHeistDetection(run: HeistRunState, severity: 'suspicion' | 'spotted' | 'loud'): void {
  if (run.stage === 'complete' || run.escalation === 'loud') return;
  if (severity === 'loud') {
    run.escalation = 'loud';
    run.alarmGraceSec = 0;
    return;
  }
  if (severity === 'suspicion') {
    if (run.escalation === 'quiet') run.escalation = 'suspicion';
    return;
  }
  // 'spotted': enter alarm_delay with 12s grace window if not already counting down
  if (run.escalation !== 'alarm_delay') {
    run.escalation = 'alarm_delay';
    run.alarmGraceSec = ALARM_GRACE_WINDOW_SEC;
  }
}

/** Counterplay during Stage 2 (jammer / silencing witness): pulls alarm_delay back to suspicion. */
export function jamHeistAlarm(run: HeistRunState): boolean {
  if (run.escalation !== 'alarm_delay') return false;
  run.escalation = 'suspicion';
  run.alarmGraceSec = 0;
  return true;
}

/** Tick alarm grace timer; entering Stage 3 (loud) opens a Search Zone rather than instant personal Heat (#365). */
export function stepHeistEngine(
  run: HeistRunState,
  dt: number
): { openedSearchZone: boolean; addedPersonalHeat: boolean } {
  if (run.stage === 'complete' || dt <= 0) return { openedSearchZone: false, addedPersonalHeat: false };
  if (run.escalation === 'alarm_delay') {
    run.alarmGraceSec = Math.max(0, run.alarmGraceSec - dt);
    if (run.alarmGraceSec <= 0) {
      run.escalation = 'loud';
    }
  }
  if (run.escalation === 'loud' && !run.searchZoneOpened) {
    run.searchZoneOpened = true;
    return { openedSearchZone: true, addedPersonalHeat: false };
  }
  return { openedSearchZone: false, addedPersonalHeat: false };
}

/** Collect 1 loot bag from the vault. Reaching minBags unlocks getaway while extra greed bags remain collectable. */
export function bagHeistLoot(run: HeistRunState): { ok: boolean; bagsCollected: number; remaining: number } {
  if ((run.stage !== 'vault' && run.stage !== 'getaway') || run.bagsCollected >= run.totalBags) {
    return { ok: false, bagsCollected: run.bagsCollected, remaining: Math.max(0, run.totalBags - run.bagsCollected) };
  }
  run.bagsCollected += 1;
  if (run.bagsCollected >= run.minBags) run.stage = 'getaway';
  return { ok: true, bagsCollected: run.bagsCollected, remaining: run.totalBags - run.bagsCollected };
}

/** Extract at the getaway node once at least minBags are collected. */
export function completeHeistExtraction(run: HeistRunState): { ok: boolean; payoutDirty: number; cleanBonus: boolean } {
  if (run.stage !== 'getaway' || run.bagsCollected < run.minBags) {
    return { ok: false, payoutDirty: 0, cleanBonus: false };
  }
  const cleanBonus = run.escalation !== 'loud';
  const base = run.bagsCollected * run.payPerBag;
  const payoutDirty = cleanBonus ? Math.round(base * CLEAN_GHOST_BONUS) : base;
  run.stage = 'complete';
  return { ok: true, payoutDirty, cleanBonus };
}
