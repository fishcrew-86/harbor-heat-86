import { FRONT_RAID_RECONNECT_MS, saveCareerToStorage } from '../modes/economy';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** A courier with a front, cash on them and a raid that has been running for 10 s */
function raided(): AgentHarness {
  const h = new AgentHarness({ seed: 7 });
  const c = h.sim.career;
  const front = h.sim.city.frontBusinesses[0];
  c.ownedFrontIds = [front.id];
  c.dirtyCash = 6000;
  c.bankCash = 5000;
  c.activeRaid = { frontId: front.id, frontName: front.name, x: front.x, z: front.z, timeRemainingSec: 55, active: true, stakeClean: 1000 };
  h.wait(10);
  return h;
}

const reload = (h: AgentHarness): AgentHarness => {
  h.dispose();
  return new AgentHarness({ seed: 7 });
};

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'front raid (#503): a reload carries on with the raid instead of cancelling it',
    run: () => withSavedCareer(() => {
      const h = reload(raided());
      const raid = h.sim.career.activeRaid;
      expect(raid && raid.timeRemainingSec > 40 && raid.timeRemainingSec < 51, `the raid should still have about 45 s left (${raid?.timeRemainingSec})`);
      expect(h.sim.sandbox.eventLog.some((e) => e.text.startsWith('RAID STILL ON')), 'the player should be told');
      h.wait(52);
      expect(!h.sim.career.activeRaid && h.sim.career.dirtyCash === 1500 && h.sim.career.bankCash === 4000, 'an undefended raid costs the usual cash');
      h.dispose();
    }),
  },
  {
    name: 'front raid (#503): under 2 hours away the raid waits, over 2 hours it is lost once',
    run: () => withSavedCareer(() => {
      const leave = (ms: number) => {
        const h = raided();
        h.sim.career.activeRaid!.seenAt = Date.now() - ms;
        saveCareerToStorage(h.sim.career);
        return reload(h);
      };
      const soon = leave(FRONT_RAID_RECONNECT_MS - 60_000);
      expect(soon.sim.career.activeRaid && soon.sim.career.dirtyCash === 6000, 'the raid should wait for 2 hours');
      soon.dispose();
      let late = leave(FRONT_RAID_RECONNECT_MS + 60_000);
      const check = () => expect(!late.sim.career.activeRaid && late.sim.career.dirtyCash === 1500 && late.sim.career.bankCash === 4000,
        `the raid should be lost once (dirty ${late.sim.career.dirtyCash}, bank ${late.sim.career.bankCash})`);
      check();
      expect(late.sim.sandbox.eventLog.some((e) => e.text.startsWith('You were away over 2 hours')), 'the player should be told why');
      late = reload(late);
      check();
      late.dispose();
    }),
  },
  {
    name: 'front raid (#503): a raid you fought off stays over after a reload',
    run: () => withSavedCareer(() => {
      const h = raided();
      const { x, z } = h.sim.career.activeRaid!;
      h.cheatTeleport(x, z);
      h.wait(9);
      expect(!h.sim.career.activeRaid, 'holding the front should end the raid');
      const after = reload(h);
      expect(!after.sim.career.activeRaid && after.sim.career.dirtyCash === 6000, 'the raid should not come back');
      after.dispose();
    }),
  },
];
