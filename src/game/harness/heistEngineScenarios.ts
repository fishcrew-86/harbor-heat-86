import {
  bagHeistLoot,
  completeHeistExtraction,
  createBigScoreHeist,
  createQuickStopHeist,
  jamHeistAlarm,
  stepHeistBreach,
  stepHeistEngine,
  triggerHeistDetection,
  type HeistRunState,
} from '../sim/heistEngine';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const stageOf = (r: HeistRunState) => r.stage;
const escOf = (r: HeistRunState) => r.escalation;
const bagsOf = (r: HeistRunState) => r.bagsCollected;

export const heistEngineScenarios = [
  {
    name: 'heist engine: Big Score deterministic micro-nodes, stealth breach, greed curve & clean bonus',
    run: () => {
      const h1 = createBigScoreHeist({ siteId: 'bldg_clearing_bank', seed: 1986, minBags: 2, totalBags: 5, payPerBag: 5000 });
      const h2 = createBigScoreHeist({ siteId: 'bldg_clearing_bank', seed: 1986, minBags: 2, totalBags: 5, payPerBag: 5000 });
      expect(h1.microNodes.keycardNode === h2.microNodes.keycardNode && h1.microNodes.blockedEntry === h2.microNodes.blockedEntry, 'seeded micro-nodes deterministic');
      expect(stageOf(h1) === 'approach' && escOf(h1) === 'quiet', 'starts quiet in approach');

      // Quiet keycard breach (faster than loud drill)
      stepHeistBreach(h1, 2.0, { hasKeycard: true });
      expect(stageOf(h1) === 'vault' && h1.breachProgress >= 1, `keycard breach opened vault: ${stageOf(h1)}`);

      // Bag 1 -> cannot extract yet (minBags = 2)
      expect(bagHeistLoot(h1).ok && bagsOf(h1) === 1, 'bag 1');
      expect(!completeHeistExtraction(h1).ok, 'cannot extract below minBags');

      // Bag 2 -> minimum quota met, greed bags still available
      expect(bagHeistLoot(h1).ok && bagsOf(h1) === 2 && stageOf(h1) === 'getaway', 'minBags unlocks getaway');
      // Greed curve: grab 2 extra bags (4/5 total)
      expect(bagHeistLoot(h1).ok && bagHeistLoot(h1).ok && bagsOf(h1) === 4, 'greed extra bags');

      const payout = completeHeistExtraction(h1);
      // 4 * 5000 = 20000 + 20% ghost bonus = 24000
      expect(payout.ok && payout.payoutDirty === 24000 && payout.cleanBonus && stageOf(h1) === 'complete', `clean payout expected 24000, got ${payout.payoutDirty}`);
    },
  },
  {
    name: 'heist engine: 3-stage fail-forward escalation, alarm jam counterplay, and Search Zone on loud',
    run: () => {
      const h = createBigScoreHeist({ siteId: 'bldg_clearing_bank', seed: 7, minBags: 1, totalBags: 3, payPerBag: 4000 });
      // Partial stealth breach progress (50%) must survive going loud!
      stepHeistBreach(h, 3.0, { hasKeycard: false });
      const savedProgress = h.breachProgress;
      expect(savedProgress > 0 && savedProgress < 1, 'partial breach progress');

      // Stage 1: suspicion -> Stage 2: alarm_delay (12s grace) -> jam resets back to suspicion
      triggerHeistDetection(h, 'suspicion');
      expect(escOf(h) === 'suspicion', 'stage 1 suspicion');
      triggerHeistDetection(h, 'spotted');
      expect(escOf(h) === 'alarm_delay' && h.alarmGraceSec > 0, 'stage 2 alarm delay');
      expect(jamHeistAlarm(h) && escOf(h) === 'suspicion', 'jammed alarm before loud');

      // Trigger again and let grace expire -> Stage 3 loud opens Search Zone (not instant personal Heat, #365)
      triggerHeistDetection(h, 'spotted');
      const res = stepHeistEngine(h, 13.0);
      expect(escOf(h) === 'loud' && res.openedSearchZone && !res.addedPersonalHeat, 'loud opens Search Zone only');
      expect(h.breachProgress === savedProgress, 'fail-forward preserves breach progress');

      // Finish loud breach + 1 bag -> pays base 4000 (no clean bonus)
      stepHeistBreach(h, 5.0, { hasKeycard: false });
      expect(stageOf(h) === 'vault' && bagHeistLoot(h).ok, 'loud vault bag');
      const done = completeHeistExtraction(h);
      expect(done.ok && done.payoutDirty === 4000 && !done.cleanBonus, `loud payout expected 4000, got ${done.payoutDirty}`);
    },
  },
  {
    name: 'heist engine: lightweight Quick Stop template (Apt Breach / Shakedown)',
    run: () => {
      const qs = createQuickStopHeist({ siteId: 'qs_old_town_1', payDirty: 2500, grabSec: 2.0 });
      expect(qs.template === 'quick_stop' && qs.minBags === 1 && qs.totalBags === 1, 'quick stop defaults');
      stepHeistBreach(qs, 2.5, { hasKeycard: false });
      expect(stageOf(qs) === 'vault' && bagHeistLoot(qs).ok && stageOf(qs) === 'getaway', 'quick grab');
      const out = completeHeistExtraction(qs);
      expect(out.ok && out.payoutDirty === 3000 && out.cleanBonus, `quick stop clean payout expected 3000, got ${out.payoutDirty}`);
    },
  },
];
