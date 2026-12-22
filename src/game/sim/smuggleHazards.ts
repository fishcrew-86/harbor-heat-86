/**
 * Standalone, deterministic rules for illegal bush-plane smuggling hazards
 * (locked spec: docs/superpowers/specs/2026-12-21-illegal-hustle-hazards-design.md).
 *
 * Pure logic: zero Math.random(), zero Date.now(), zero Three.js imports.
 * Ready to wire directly into simulation.ts, hud.ts, and boat spotlight visuals.
 */

export const SMUGGLE_DEPOSIT = 2000;
export const SMUGGLE_REBUY_CRATE_COST = 1000;
export const RADAR_CEILING_M = 65;
export const FORGED_MANIFEST_CEILING_M = 110;
export const RADAR_GRACE_SEC = 4.0;
export const RADAR_HEAT_COOLDOWN_SEC = 15.0;
export const DROP_IMMEDIATE_SHARE = 0.6;
export const DROP_ESCROW_SHARE = 0.4;
export const CRASH_RECOVERY_FINE = 1500;

export interface SmuggleHazardState {
  activeRun: boolean;
  radarLocked: boolean;
  radarGraceLeft: number;
  radarHeatCooldownLeft: number;
  tailTagged: boolean;
  airstripHot: boolean;
  escrowDirtyCash: number;
}

export interface CoastGuardBoatSample {
  dropSiteId: string;
  boatX: number;
  boatZ: number;
  beamDirX: number;
  beamDirZ: number;
  coneLengthM: number;
  halfAngleRad: number;
  inCurfew: boolean;
}

export interface DepositResult {
  ok: boolean;
  dirtySpent: number;
  cleanSpent: number;
  nextDirty: number;
  nextClean: number;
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

export function createSmuggleHazardState(activeRun = false): SmuggleHazardState {
  return {
    activeRun,
    radarLocked: false,
    radarGraceLeft: RADAR_GRACE_SEC,
    radarHeatCooldownLeft: 0,
    tailTagged: false,
    airstripHot: false,
    escrowDirtyCash: 0,
  };
}

/** Dirty Cash preferred; Clean Cash covers any shortfall. */
export function chargeSmuggleDeposit(dirtyCash: number, cleanCash: number): DepositResult {
  const dirty = Math.max(0, dirtyCash);
  const clean = Math.max(0, cleanCash);
  if (dirty + clean < SMUGGLE_DEPOSIT) {
    return {
      ok: false,
      dirtySpent: 0,
      cleanSpent: 0,
      nextDirty: dirty,
      nextClean: clean,
      reason: `Need $${SMUGGLE_DEPOSIT} deposit to accept a smuggling run.`,
    };
  }
  const dirtySpent = Math.min(dirty, SMUGGLE_DEPOSIT);
  const cleanSpent = SMUGGLE_DEPOSIT - dirtySpent;
  return {
    ok: true,
    dirtySpent,
    cleanSpent,
    nextDirty: dirty - dirtySpent,
    nextClean: clean - cleanSpent,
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

function hashSitePhase(dropSiteId: string): number {
  let h = 0;
  for (let i = 0; i < dropSiteId.length; i++) {
    h = (h * 31 + dropSiteId.charCodeAt(i)) >>> 0;
  }
  return (h % 360) * (Math.PI / 180);
}

/**
 * Deterministic offshore Coast Guard patrol boat & sweeping spotlight around a drop pad.
 * - Daytime: ~36 s orbit with narrower cone (~25 s safe window per loop).
 * - Night curfew: ~20 s orbit with wider cone (~12 s safe window per loop).
 */
export function sampleCoastGuardBoat(
  dropSiteId: string,
  dropCenter: { x: number; z: number },
  elapsedSec: number,
  inCurfew: boolean,
): CoastGuardBoatSample {
  const orbitRadius = inCurfew ? 52 : 68;
  const angularSpeed = inCurfew ? (Math.PI * 2) / 20 : (Math.PI * 2) / 36;
  const phase = hashSitePhase(dropSiteId) + elapsedSec * angularSpeed;
  const boatX = dropCenter.x + Math.cos(phase) * orbitRadius;
  const boatZ = dropCenter.z + Math.sin(phase) * orbitRadius;

  // Spotlight aims roughly inward toward the pad while sweeping smoothly side-to-side.
  const toPadAngle = Math.atan2(dropCenter.z - boatZ, dropCenter.x - boatX);
  const sweepAmp = inCurfew ? 0.58 : 0.78;
  const sweepRate = inCurfew ? 0.85 : 0.52;
  const beamAngle = toPadAngle + Math.sin(elapsedSec * sweepRate + hashSitePhase(dropSiteId)) * sweepAmp;

  return {
    dropSiteId,
    boatX,
    boatZ,
    beamDirX: Math.cos(beamAngle),
    beamDirZ: Math.sin(beamAngle),
    coneLengthM: inCurfew ? 88 : 80,
    halfAngleRad: inCurfew ? 0.34 : 0.24,
    inCurfew,
  };
}

/** Exact 2D spotlight cone hit test against a boat sample. */
export function isPointInSpotlightCone(
  pos: { x: number; z: number },
  boat: CoastGuardBoatSample,
): boolean {
  const dx = pos.x - boat.boatX;
  const dz = pos.z - boat.boatZ;
  const dist = Math.hypot(dx, dz);
  if (dist > boat.coneLengthM) return false;
  if (dist < 1e-6) return true;
  const dot = (dx * boat.beamDirX + dz * boat.beamDirZ) / dist;
  return dot >= Math.cos(boat.halfAngleRad);
}

/** Evaluates whether dropping/carrying cargo gets caught in the boat spotlight. */
export function evaluateDropSpotlight(
  state: SmuggleHazardState,
  dropPos: { x: number; z: number },
  boat: CoastGuardBoatSample,
): SpotlightEvalResult {
  if (!isPointInSpotlightCone(dropPos, boat)) {
    return { state, spotted: false, heatAdded: 0, exposureTick: false };
  }
  return {
    state: {
      ...state,
      tailTagged: true,
      airstripHot: true,
    },
    spotted: true,
    heatAdded: 1,
    exposureTick: true,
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

/** Releases held escrow on safe touchdown at the County Airstrip. */
export function settleAirstripTouchdown(
  state: SmuggleHazardState,
): { state: SmuggleHazardState; releasedDirtyCash: number } {
  const releasedDirtyCash = state.escrowDirtyCash;
  return {
    state: {
      ...state,
      activeRun: false,
      escrowDirtyCash: 0,
      radarLocked: false,
      radarGraceLeft: RADAR_GRACE_SEC,
    },
    releasedDirtyCash,
  };
}

/**
 * Applies the $1,500 Coast Guard / tow crash fine (Clean Cash first, then Dirty, clamped at 0)
 * and forfeits all held escrow so crashes hurt without ever soft-locking the player.
 */
export function applySmuggleCrashPenalty(
  state: SmuggleHazardState,
  dirtyCash: number,
  cleanCash: number,
): {
  state: SmuggleHazardState;
  finePaid: number;
  escrowForfeited: number;
  nextDirty: number;
  nextClean: number;
} {
  const clean = Math.max(0, cleanCash);
  const dirty = Math.max(0, dirtyCash);
  const cleanSpent = Math.min(clean, CRASH_RECOVERY_FINE);
  const dirtySpent = Math.min(dirty, CRASH_RECOVERY_FINE - cleanSpent);
  const escrowForfeited = state.escrowDirtyCash;
  return {
    state: {
      ...state,
      activeRun: false,
      escrowDirtyCash: 0,
      radarLocked: false,
      radarGraceLeft: RADAR_GRACE_SEC,
    },
    finePaid: cleanSpent + dirtySpent,
    escrowForfeited,
    nextClean: clean - cleanSpent,
    nextDirty: dirty - dirtySpent,
  };
}
