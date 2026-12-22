import {
  SMUGGLE_DEPOSIT,
  RADAR_CEILING_M,
  FORGED_MANIFEST_CEILING_M,
  RADAR_GRACE_SEC,
  CRASH_RECOVERY_FINE,
  createSmuggleHazardState,
  chargeSmuggleDeposit,
  getRadarCeilingM,
  stepRadarCeiling,
  sampleCoastGuardBoat,
  isPointInSpotlightCone,
  evaluateDropSpotlight,
  splitSmugglePayout,
  recordDropEscrow,
  settleAirstripTouchdown,
  applySmuggleCrashPenalty,
} from '../sim/smuggleHazards';

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(msg);
};
const pt2 = (x: number, z: number) => ({ x, z });

export const smuggleHazardsScenarios: { name: string; run: () => string }[] = [
  {
    name: 'smuggle hazards: deposit prefers dirty cash, falls back to clean, and refuses when short',
    run: () => {
      const fromDirty = chargeSmuggleDeposit(3500, 1000);
      assert(fromDirty.ok && fromDirty.dirtySpent === SMUGGLE_DEPOSIT && fromDirty.cleanSpent === 0, 'Expected full deposit from Dirty Cash');
      assert(fromDirty.nextDirty === 1500 && fromDirty.nextClean === 1000, 'Unexpected balances after Dirty Cash deposit');

      const split = chargeSmuggleDeposit(800, 2000);
      assert(split.ok && split.dirtySpent === 800 && split.cleanSpent === 1200, 'Expected Dirty then Clean split deposit');
      assert(split.nextDirty === 0 && split.nextClean === 800, 'Unexpected balances after split deposit');

      const short = chargeSmuggleDeposit(500, 900);
      assert(!short.ok && short.dirtySpent === 0 && short.cleanSpent === 0, 'Expected refusal when total cash < deposit');
      return 'OK: deposit prefers Dirty Cash, splits cleanly to Clean, and refuses when short';
    },
  },
  {
    name: 'smuggle hazards: radar ceiling ignores legal flights, enforces 65m/4s grace, tags tail, and honors 110m Forged Manifest',
    run: () => {
      let s = createSmuggleHazardState(true);
      assert(getRadarCeilingM(false) === RADAR_CEILING_M && getRadarCeilingM(true) === FORGED_MANIFEST_CEILING_M, 'Wrong ceiling constants');

      // Legal cargo flight at 180 m never triggers radar lock
      const legal = stepRadarCeiling(s, 180, false, false, 10);
      assert(!legal.state.radarLocked && legal.heatAdded === 0 && !legal.state.tailTagged, 'Legal flight must never trigger radar lock');

      // Contraband at 80 m enters 4 s grace window
      const enter = stepRadarCeiling(s, 80, true, false, 1.5);
      assert(enter.state.radarLocked && enter.heatAdded === 0 && Math.abs(enter.state.radarGraceLeft - (RADAR_GRACE_SEC - 1.5)) < 1e-6, 'Grace window should tick down');

      // Diving below 65 m resets grace cleanly
      const dive = stepRadarCeiling(enter.state, 50, true, false, 0.5);
      assert(!dive.state.radarLocked && dive.state.radarGraceLeft === RADAR_GRACE_SEC, 'Diving under ceiling should clear radar lock');

      // Staying above 65 m past 4 s tags tail number & flags airstripHot
      s = stepRadarCeiling(dive.state, 90, true, false, 2.0).state;
      const tagged = stepRadarCeiling(s, 90, true, false, 2.1);
      assert(tagged.heatAdded === 1 && tagged.justTagged && tagged.state.tailTagged && tagged.state.airstripHot, 'Expected tail tag + Heat + airstripHot after 4 s');

      // Respects 15 s cooldown against Heat spam
      const spam = stepRadarCeiling(tagged.state, 95, true, false, 3.0);
      assert(spam.heatAdded === 0, 'Cooldown should suppress immediate repeat Heat');

      // Forged Manifest allows safe flight at 95 m
      const forged = stepRadarCeiling(createSmuggleHazardState(true), 95, true, true, 10);
      assert(!forged.state.radarLocked && forged.heatAdded === 0, 'Forged Manifest should clear 95 m flight');
      return 'OK: radar ceiling enforces 65m/4s grace, ignores legal flights, respects cooldown, and honors 110m Forged Manifest';
    },
  },
  {
    name: 'smuggle hazards: Coast Guard patrol boat spotlight sweeps tighter at night curfew and flags airstripHot on detection',
    run: () => {
      const pad = pt2(600, -240);
      const dayBoat = sampleCoastGuardBoat('smuggle_drop_lighthouse', pad, 12.0, false);
      const nightBoat = sampleCoastGuardBoat('smuggle_drop_lighthouse', pad, 12.0, true);
      assert(nightBoat.halfAngleRad > dayBoat.halfAngleRad && nightBoat.coneLengthM > dayBoat.coneLengthM, 'Curfew should tighten/widen spotlight coverage');

      // Point directly along beam inside cone length -> detected
      const insidePt = pt2(dayBoat.boatX + dayBoat.beamDirX * 25, dayBoat.boatZ + dayBoat.beamDirZ * 25);
      assert(isPointInSpotlightCone(insidePt, dayBoat), 'Point inside spotlight cone must register');

      const caught = evaluateDropSpotlight(createSmuggleHazardState(true), insidePt, dayBoat);
      assert(caught.spotted && caught.heatAdded === 1 && caught.exposureTick && caught.state.tailTagged && caught.state.airstripHot, 'Spotted drop should raise Heat, Exposure, tail tag, and airstripHot');

      // Point directly behind boat -> safe
      const behindPt = pt2(dayBoat.boatX - dayBoat.beamDirX * 25, dayBoat.boatZ - dayBoat.beamDirZ * 25);
      assert(!isPointInSpotlightCone(behindPt, dayBoat), 'Point behind boat must not register');
      const safe = evaluateDropSpotlight(createSmuggleHazardState(true), behindPt, dayBoat);
      assert(!safe.spotted && safe.heatAdded === 0, 'Unspotted drop should add zero Heat');
      return 'OK: Coast Guard boat spotlights behave deterministically and tighten at night curfew';
    },
  },
  {
    name: 'smuggle hazards: 60/40 escrow splits payout, releases on safe airstrip return, and forfeits + fines on crash',
    run: () => {
      const split = splitSmugglePayout(6000);
      assert(split.immediate === 3600 && split.escrow === 2400, 'Expected 60/40 split ($3,600 / $2,400)');

      let s = createSmuggleHazardState(true);
      const drop1 = recordDropEscrow(s, 6000);
      const drop2 = recordDropEscrow(drop1.state, 6000);
      assert(drop2.state.escrowDirtyCash === 4800, 'Expected $4,800 held escrow after 2 drops');

      // Safe touchdown releases full escrow
      const settled = settleAirstripTouchdown(drop2.state);
      assert(settled.releasedDirtyCash === 4800 && settled.state.escrowDirtyCash === 0 && !settled.state.activeRun, 'Expected full escrow release on airstrip return');

      // Crash forfeits escrow and applies $1,500 fine clamped at zero
      const crashed = applySmuggleCrashPenalty(drop2.state, 2000, 1000);
      assert(crashed.escrowForfeited === 4800 && crashed.finePaid === CRASH_RECOVERY_FINE, 'Expected forfeited escrow + full $1,500 fine');
      assert(crashed.nextClean === 0 && crashed.nextDirty === 1500 && !crashed.state.activeRun, 'Expected Clean spent first then Dirty');

      const brokeCrash = applySmuggleCrashPenalty(drop1.state, 300, 200);
      assert(brokeCrash.finePaid === 500 && brokeCrash.nextClean === 0 && brokeCrash.nextDirty === 0, 'Crash fine must never drive balances negative');
      return 'OK: 60/40 escrow releases safely on touchdown and forfeits + fines cleanly on crash';
    },
  },
];
