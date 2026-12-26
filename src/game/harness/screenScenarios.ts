import { saveCareerToStorage } from '../modes/economy';
import { SavedSession } from '../sim/savedSession';
import { PhoneMenu } from '../render/burnerPhone';
import { formatTownClock, townWeekday } from '../sim/simClock';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const reload = (h: AgentHarness): AgentHarness => {
  h.dispose();
  return new AgentHarness({ seed: 7 });
};

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'screen: the Town Clock survives a reload after time in the Outskirts, where the rent clock stops',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness({ seed: 7 });
      saveCareerToStorage(h.sim.career);
      const cash = h.sim.career.cleanCash;
      h.sim.townClock.day = 3;
      h.wait(25);
      expect(h.sim.career.dayTimeSec < 1, 'the rent clock should be stopped in the Outskirts');
      const time = formatTownClock(h.sim.townClock);
      h.sim.career.cleanCash += 1; // leaving the page saves the game as it stands (#565)
      const session = new SavedSession(h.sim);
      session.attach();
      saveCareerToStorage(h.sim.career);
      session.leave();
      const after = reload(h);
      expect(formatTownClock(after.sim.townClock) === time, `the clock went from ${time} to ${formatTownClock(after.sim.townClock)}`);
      expect(after.sim.townClock.day === 3 && townWeekday(after.sim.getSnapshot().townClock).weekday === 'WED', 'the day should be kept too');
      expect(after.sim.career.cleanCash === cash + 1, 'the money should be kept with it');
      after.dispose();
    }),
  },
  {
    name: 'screen: replacing a job in Jobly takes two taps, and the phone stays open for the second',
    run: (h) => {
      let closed = false;
      const menu = new PhoneMenu({
        onAcceptFreight: (index) => h.sim.hideoutAcceptFreightJob(index),
        onPayDebt: () => h.sim.payDebt(),
        onPhoneMap: () => {},
      }, () => { closed = true; });
      menu.select('Jobly');
      menu.accept();
      const first = h.sim.career.activeFreightJob?.id;
      expect(closed && first, 'a free courier takes the job at once');
      closed = false;
      menu.accept();
      expect(!closed && h.sim.career.activeFreightJob?.id === first, 'the first tap only asks, with the phone still open');
      menu.accept();
      expect(closed && h.sim.career.activeFreightJob?.id !== first, 'the second tap replaces the job and closes the phone');
    },
  },
  {
    name: 'screen: the Hideout prompt names the key that puts the held item down',
    run: (h) => {
      h.sim.wakeAtBed();
      h.cheatTeleport(-54, 150); // away from the bed, which has its own prompt
      h.cheatGiveItem('cyber_stash');
      h.wait(0.2);
      const prompt = h.observe().prompt ?? '';
      expect(prompt.includes('[G] Place on floor'), `prompt: ${prompt}`);
      h.press('drop');
      expect(h.sim.items.some((i) => i.kind === 'cyber_stash' && !i.holderId && !i.consumed) || h.sim.career.placedHideoutItems.some((p) => p.kind === 'cyber_stash'), '[G] should put it down');
    },
  },
];
