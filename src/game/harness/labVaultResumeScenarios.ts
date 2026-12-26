import { LAB_VAULT_DOOR } from '../data/synchemLab';
import { SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { withSavedCareer } from './saveFixture';

/** The SynChem vault after a reload in the middle of its lockdown. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function play(awaySec: number, check: (h: AgentHarness, open: number) => void): void {
  let clock = Date.UTC(1986, 5, 1);
  const open = () => {
    const h = new AgentHarness({ seed: 7 });
    const session = new SavedSession(h.sim, () => clock);
    return { h, session, resumed: session.start() };
  };
  const vault = (h: AgentHarness) => h.sim.doors.find(({ def }) => def.id === LAB_VAULT_DOOR)!.open;
  const first = open();
  const { sim } = first.h;
  const node = sim.city.heistNodes.find((n) => n.id === 'heist_synchem_lab')!;
  if (sim.getLocalVehicle()) first.h.press('enter_exit');
  first.h.cheatTeleport(node.x, node.z, node.baseY);
  first.h.cheatGiveTool('keycard');
  sim.getLocalAgent().masked = true;
  first.h.press('interact');
  first.h.wait(node.durationSec + 4);
  expect(vault(first.h) === 1, 'cracking the vault should open it');
  first.session.leave();
  first.h.dispose();
  clock += awaySec * 1000;
  const second = open();
  expect(second.resumed, 'the reload should resume the session');
  second.h.wait(4);
  check(second.h, vault(second.h));
  second.h.dispose();
}

export const labVaultResumeScenarios: { name: string; run: () => void }[] = [
  {
    name: 'resume (#565): the cracked lab vault is still open after a reload, and shuts when the lockdown ends',
    run: () => withSavedCareer(() => {
      play(3, (h, open) => {
        expect(open === 1, `the vault should be open again, it is ${open}`);
        h.cheatTeleport(0, 0);
        h.wait(45);
        expect(h.sim.doors.find(({ def }) => def.id === LAB_VAULT_DOOR)!.open === 0, 'and shut after the lockdown');
      });
    }),
  },
  {
    name: 'resume (#565): coming back long after the lab heist finds the vault shut',
    run: () => withSavedCareer(() => play(600, (_h, open) => expect(open === 0, `the vault should be shut, it is ${open}`))),
  },
];
