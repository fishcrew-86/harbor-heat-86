import { HARBOR_CITY } from '../data/harborCity';
import { isOverCanalWater, querySupportSurface } from '../sim/math';
import { createPatrolClock, isInPatrolLight, patrolPose, patrolRoute, PATROL_SITE_IDS, stepPatrolClock } from '../sim/coastGuardPatrol';
import {
  SMUGGLE_DEPOSIT,
  DAMAGE_DEPOSIT,
  RADAR_CEILING_M,
  FORGED_MANIFEST_CEILING_M,
  RADAR_GRACE_SEC,
  SPOTLIGHT_HEAT_COOLDOWN_SEC,
  createSmuggleHazardState,
  chargeSmuggleDeposit,
  getRadarCeilingM,
  stepRadarCeiling,
  evaluateDropSpotlight,
  splitSmugglePayout,
  recordDropEscrow,
  settleAirstripTouchdown,
  cancelSmuggleRun,
  applySmuggleCrashPenalty,
} from '../sim/smuggleHazards';

const assert = (cond: boolean, msg: string): void => {
  if (!cond) throw new Error(msg);
};
const routes = () => PATROL_SITE_IDS.map((id) => {
  const route = patrolRoute(HARBOR_CITY, id);
  if (!route) throw new Error(`no patrol route for ${id}`);
  return route;
});
const TICK = 1 / 60;

export const smuggleHazardsScenarios: { name: string; run: () => string }[] = [
  {
    name: 'smuggle hazards: a run takes crate and damage deposits, Dirty Cash first, and refuses when short',
    run: () => {
      const total = SMUGGLE_DEPOSIT + DAMAGE_DEPOSIT;
      const fromDirty = chargeSmuggleDeposit(5000, 1000);
      assert(fromDirty.ok && fromDirty.dirtySpent === total && fromDirty.cleanSpent === 0, 'Expected both deposits from Dirty Cash');
      assert(fromDirty.nextDirty === 1500 && fromDirty.nextClean === 1000 && fromDirty.heldDirty === DAMAGE_DEPOSIT, 'Unexpected balances after a Dirty Cash deposit');

      const split = chargeSmuggleDeposit(2800, 1000);
      assert(split.ok && split.dirtySpent === 2800 && split.cleanSpent === 700, 'Expected Dirty then Clean split deposit');
      assert(split.heldDirty === 800 && split.heldClean === 700, 'The damage deposit must come back in the money it was paid with');

      const short = chargeSmuggleDeposit(2000, total - 2001);
      assert(!short.ok && short.dirtySpent === 0 && short.cleanSpent === 0 && short.heldDirty + short.heldClean === 0, 'Expected refusal when total cash < both deposits');
      return 'OK';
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
    name: 'smuggle hazards: patrol boats stay on water and never jump when curfew starts or ends',
    run: () => {
      const clock = createPatrolClock();
      let last: ReturnType<typeof patrolPose>[] | null = null;
      for (let i = 0; i < 60 * 240; i++) {
        stepPatrolClock(clock, TICK, i >= 60 * 80 && i < 60 * 160);
        const poses = routes().map((r) => patrolPose(r, clock));
        poses.forEach((p, n) => {
          if (i % 15 === 0) {
            const wet = HARBOR_CITY.terrain ? querySupportSurface(HARBOR_CITY, p.boatX, p.boatZ, 0).isWater : isOverCanalWater(HARBOR_CITY, p.boatX, p.boatZ);
            assert(wet, `the ${PATROL_SITE_IDS[n]} boat is on land at ${(i * TICK).toFixed(0)} s`);
          }
          if (last) {
            assert(Math.hypot(p.boatX - last[n].boatX, p.boatZ - last[n].boatZ) < 0.4, `a boat jumped at ${(i * TICK).toFixed(1)} s`);
            assert(Math.abs(p.lightX - last[n].lightX) < 0.6, `a light jumped at ${(i * TICK).toFixed(1)} s`);
          }
        });
        last = poses;
      }
      return 'OK';
    },
  },
  {
    name: 'smuggle hazards: the light leaves the pad dark for most of a day patrol, and less in curfew',
    run: () => {
      const report: string[] = [];
      for (const route of routes()) {
        const dark = [false, true].map((curfew) => {
          const clock = createPatrolClock();
          let total = 0, gap = 0, longest = 0;
          for (let i = 0; i < 60 * 600; i++) {
            stepPatrolClock(clock, TICK, curfew);
            const lit = isInPatrolLight({ x: route.padX, z: route.padZ }, patrolPose(route, clock));
            gap = lit ? 0 : gap + TICK;
            longest = Math.max(longest, gap);
            if (!lit) total += TICK;
          }
          return { share: total / 600, longest };
        });
        const [day, night] = dark;
        assert(day.share > 0.55 && day.longest > 5, `${route.siteId}: too little time to drop by day`);
        assert(night.share > 0.3 && night.longest > 2.5, `${route.siteId}: too little time to drop in curfew`);
        assert(night.share < day.share && night.longest < day.longest, `${route.siteId}: curfew should be harder`);
        report.push(`${route.siteId} day ${(day.share * 100).toFixed(0)}%/${day.longest.toFixed(1)}s curfew ${(night.share * 100).toFixed(0)}%/${night.longest.toFixed(1)}s`);
      }
      return report.join(', ');
    },
  },
  {
    name: 'smuggle hazards: being caught in the light adds Heat once per pass, not every tick',
    run: () => {
      const route = routes()[0];
      const clock = createPatrolClock();
      stepPatrolClock(clock, 12, false);
      const boat = patrolPose(route, clock);
      const lit = { x: boat.lightX, z: boat.lightZ };
      let s = createSmuggleHazardState(true);
      let heat = 0, exposure = 0;
      const hold = (sec: number) => {
        for (let i = 0; i < sec * 60; i++) {
          const r = evaluateDropSpotlight(s, lit, boat, TICK);
          s = r.state;
          heat += r.heatAdded;
          exposure += r.exposureTick ? 1 : 0;
        }
      };
      hold(SPOTLIGHT_HEAT_COOLDOWN_SEC - 1);
      assert(heat === 1 && exposure === 1 && s.tailTagged && s.airstripHot, `one pass of the light added ${heat} Heat`);
      hold(2);
      assert(heat === 2, 'staying in the light past the cooldown should add Heat again');
      const safe = evaluateDropSpotlight(createSmuggleHazardState(true), { x: boat.lightX + 40, z: boat.lightZ }, boat, TICK);
      assert(!safe.spotted && safe.heatAdded === 0 && !safe.state.airstripHot, 'Outside the light nothing should happen');
      return 'OK';
    },
  },
  {
    name: 'smuggle hazards: escrow and the damage deposit come back on a safe landing, and a crash takes both without debt',
    run: () => {
      const split = splitSmugglePayout(6000);
      assert(split.immediate === 3600 && split.escrow === 2400, 'Expected 60/40 split ($3,600 / $2,400)');

      const s = createSmuggleHazardState(true, chargeSmuggleDeposit(2800, 1000));
      const flown = recordDropEscrow(recordDropEscrow(s, 6000).state, 6000).state;
      assert(flown.escrowDirtyCash === 4800, 'Expected $4,800 held escrow after 2 drops');

      const landed = settleAirstripTouchdown(flown, 2);
      assert(landed.settled && landed.releasedDirtyCash === 4800 && !landed.state.activeRun, 'Heat from elsewhere should not hold a clean run');
      assert(landed.returnedDirty === 800 && landed.returnedClean === 700, 'Expected the damage deposit back');

      const hot = { ...flown, airstripHot: true };
      const waiting = settleAirstripTouchdown(hot, 1);
      assert(!waiting.settled && waiting.releasedDirtyCash === 0 && waiting.state.activeRun, 'With police waiting, nothing is paid until the Heat is gone');
      assert(settleAirstripTouchdown(waiting.state, 0).releasedDirtyCash === 4800, 'Expected the escrow once the Heat is gone');

      const cancelled = cancelSmuggleRun(flown);
      assert(cancelled.escrowForfeited === 4800 && cancelled.returnedDirty + cancelled.returnedClean === DAMAGE_DEPOSIT, 'Cancelling returns only the damage deposit');

      const crashed = applySmuggleCrashPenalty(flown);
      assert(crashed.finePaid === DAMAGE_DEPOSIT && crashed.escrowForfeited === 4800, 'A crash takes the damage deposit and the escrow');
      assert(!crashed.state.activeRun && crashed.state.heldDirty + crashed.state.heldClean === 0, 'Nothing is left to return after a crash');
      return 'OK';
    },
  },
];
