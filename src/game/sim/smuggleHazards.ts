import { isInPatrolLight, type PatrolPose } from './coastGuardPatrol';

/**
 * Standalone, deterministic rules for illegal bush-plane smuggling hazards
 * (spec: docs/superpowers/specs/2026-12-21-illegal-hustle-hazards-design.md).
 *
 * Pure logic: zero Math.random(), zero Date.now(), zero Three.js imports.
 */

/** The cost of a run's crates, not returned */
export const SMUGGLE_DEPOSIT = 2000;
/** Comes back unless the plane crashes; a crash's recovery fine takes exactly this, so it never becomes debt */
export const DAMAGE_DEPOSIT = 1500;
export const SMUGGLE_REBUY_CRATE_COST = 1000;
export const RADAR_CEILING_M = 65;
export const FORGED_MANIFEST_CEILING_M = 110;
export const RADAR_GRACE_SEC = 4.0;
export const RADAR_HEAT_COOLDOWN_SEC = 15.0;
export const DROP_IMMEDIATE_SHARE = 0.6;
export const DROP_ESCROW_SHARE = 0.4;
/** One pass of the light adds Heat once, however many ticks it lasts */
export const SPOTLIGHT_HEAT_COOLDOWN_SEC = 15.0;

export interface SmuggleHazardState {
  activeRun: boolean;
  radarLocked: boolean;
  radarGraceLeft: number;
  radarHeatCooldownLeft: number;
  tailTagged: boolean;
  airstripHot: boolean;
  escrowDirtyCash: number;
  spotlightHeatCooldownLeft: number;
  /** Damage deposit being held, in the money it was paid with */
  heldDirty: number;
  heldClean: number;
}

export interface DepositResult {
  ok: boolean;
  dirtySpent: number;
  cleanSpent: number;
  nextDirty: number;
  nextClean: number;
  /** The part of the payment that is the damage deposit; pass it to createSmuggleHazardState */
  heldDirty: number;
  heldClean: number;
  reason?: string;
}

export interface RadarStepResult {
  state: SmuggleHazardState;
  ceilingM: number;
  heatAdded: number;
  justTagged: boolean;
}

export interface SpotlightEvalResult {
  state: SmuggleHazardState;
  spotted: boolean;
  heatAdded: number;
  exposureTick: boolean;
}

export function createSmuggleHazardState(activeRun = false, held = { heldDirty: 0, heldClean: 0 }): SmuggleHazardState {
  return {
    activeRun,
    radarLocked: false,
    radarGraceLeft: RADAR_GRACE_SEC,
    radarHeatCooldownLeft: 0,
    tailTagged: false,
    airstripHot: false,
    escrowDirtyCash: 0,
    spotlightHeatCooldownLeft: 0,
    heldDirty: held.heldDirty,
    heldClean: held.heldClean,
  };
}

/** Charges the crate and damage deposits together. Dirty Cash first; Clean Cash covers any shortfall. */
export function chargeSmuggleDeposit(dirtyCash: number, cleanCash: number): DepositResult {
  const dirty = Math.max(0, dirtyCash);
  const clean = Math.max(0, cleanCash);
  const total = SMUGGLE_DEPOSIT + DAMAGE_DEPOSIT;
  if (dirty + clean < total) {
    return {
      ok: false, dirtySpent: 0, cleanSpent: 0, nextDirty: dirty, nextClean: clean, heldDirty: 0, heldClean: 0,
      reason: `Need $${total.toLocaleString()} up front to take a smuggling run.`,
    };
  }
  const dirtySpent = Math.min(dirty, total);
  const cleanSpent = total - dirtySpent;
  const heldClean = Math.min(cleanSpent, DAMAGE_DEPOSIT);
  return {
    ok: true, dirtySpent, cleanSpent, nextDirty: dirty - dirtySpent, nextClean: clean - cleanSpent,
    heldDirty: DAMAGE_DEPOSIT - heldClean, heldClean,
  };
}

/** Legal cargo flights have no radar ceiling; contraband uses 65 m (110 m with Forged Manifest). */
export function getRadarCeilingM(hasForgedManifest: boolean): number {
  return hasForgedManifest ? FORGED_MANIFEST_CEILING_M : RADAR_CEILING_M;
}

/** Steps the radar ceiling lock & 4 s dive-under grace window. */
export function stepRadarCeiling(
  state: SmuggleHazardState,
  altAglM: number,
  carryingContraband: boolean,
  hasForgedManifest: boolean,
  dt: number,
): RadarStepResult {
  const ceilingM = getRadarCeilingM(hasForgedManifest);
  const nextCooldown = Math.max(0, state.radarHeatCooldownLeft - Math.max(0, dt));

  // Legal flights require zero manifests or clearance and never trigger radar lock.
  if (!carryingContraband || altAglM <= ceilingM) {
    return {
      state: {
        ...state,
        radarLocked: false,
        radarGraceLeft: RADAR_GRACE_SEC,
        radarHeatCooldownLeft: nextCooldown,
      },
      ceilingM,
      heatAdded: 0,
      justTagged: false,
    };
  }

  const nextGrace = Math.max(0, state.radarGraceLeft - Math.max(0, dt));
  if (nextGrace > 0 || nextCooldown > 0) {
    return {
      state: {
        ...state,
        radarLocked: true,
        radarGraceLeft: nextGrace,
        radarHeatCooldownLeft: nextCooldown,
      },
      ceilingM,
      heatAdded: 0,
      justTagged: false,
    };
  }

  // Exceeded grace window past cooldown -> tag tail number, add Heat, stage cops at airstrip.
  const justTagged = !state.tailTagged;
  return {
    state: {
      ...state,
      radarLocked: true,
      radarGraceLeft: 0,
      radarHeatCooldownLeft: RADAR_HEAT_COOLDOWN_SEC,
      tailTagged: true,
      airstripHot: true,
    },
    ceilingM,
    heatAdded: 1,
    justTagged,
  };
}

/** Whether cargo being dropped or carried is caught in a patrol boat's light. Call every tick with the time since the last. */
export function evaluateDropSpotlight(
  state: SmuggleHazardState,
  dropPos: { x: number; z: number },
  boat: PatrolPose,
  dt: number,
): SpotlightEvalResult {
  const cooldown = Math.max(0, state.spotlightHeatCooldownLeft - Math.max(0, dt));
  if (!isInPatrolLight(dropPos, boat)) {
    return { state: { ...state, spotlightHeatCooldownLeft: cooldown }, spotted: false, heatAdded: 0, exposureTick: false };
  }
  const fresh = cooldown === 0;
  return {
    state: { ...state, tailTagged: true, airstripHot: true, spotlightHeatCooldownLeft: fresh ? SPOTLIGHT_HEAT_COOLDOWN_SEC : cooldown },
    spotted: true,
    heatAdded: fresh ? 1 : 0,
    exposureTick: fresh,
  };
}

/** Splits crate payout into 60% immediate on drop + 40% escrow until safe airstrip return. */
export function splitSmugglePayout(basePay: number): { immediate: number; escrow: number } {
  const safePay = Math.max(0, Math.round(basePay));
  const immediate = Math.round(safePay * DROP_IMMEDIATE_SHARE);
  return { immediate, escrow: safePay - immediate };
}

/** Records a delivered drop into escrow and returns the immediate cash payout. */
export function recordDropEscrow(
  state: SmuggleHazardState,
  basePay: number,
): { state: SmuggleHazardState; immediate: number; escrow: number } {
  const { immediate, escrow } = splitSmugglePayout(basePay);
  return {
    state: { ...state, escrowDirtyCash: state.escrowDirtyCash + escrow },
    immediate,
    escrow,
  };
}

/**
 * Safe touchdown at the County Airstrip: pays the escrow and gives the damage deposit back. With police waiting there,
 * the run stays open until the pilot has shaken their Heat; call it again then.
 */
export function settleAirstripTouchdown(
  state: SmuggleHazardState,
  heat: number,
): { state: SmuggleHazardState; settled: boolean; releasedDirtyCash: number; returnedDirty: number; returnedClean: number } {
  if (state.airstripHot && heat > 0) return { state, settled: false, releasedDirtyCash: 0, returnedDirty: 0, returnedClean: 0 };
  return {
    state: createSmuggleHazardState(),
    settled: true,
    releasedDirtyCash: state.escrowDirtyCash,
    returnedDirty: state.heldDirty,
    returnedClean: state.heldClean,
  };
}

/** Abandoning a run, or being away two hours or more: the crate deposit and escrow are lost, the damage deposit comes back. */
export function cancelSmuggleRun(
  state: SmuggleHazardState,
): { state: SmuggleHazardState; escrowForfeited: number; returnedDirty: number; returnedClean: number } {
  return {
    state: createSmuggleHazardState(),
    escrowForfeited: state.escrowDirtyCash,
    returnedDirty: state.heldDirty,
    returnedClean: state.heldClean,
  };
}

/** A crash: the recovery fine takes the damage deposit and the escrow is lost. Never touches the wallet or adds debt. */
export function applySmuggleCrashPenalty(
  state: SmuggleHazardState,
): { state: SmuggleHazardState; finePaid: number; escrowForfeited: number } {
  return { state: createSmuggleHazardState(), finePaid: state.heldDirty + state.heldClean, escrowForfeited: state.escrowDirtyCash };
}
