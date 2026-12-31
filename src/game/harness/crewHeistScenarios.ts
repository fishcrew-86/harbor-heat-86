import { SavedSession } from '../sim/savedSession';
import { HEIST_LOCKDOWN_SEC } from '../sim/sharedHeists';
import type { AgentHarness } from './agentHarness';
import { coop, lend, type CoopRoom } from './coopRoom';

/** How long a robbed place stays shut when friends reload, sleep or join late (#25) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function standAt(h: AgentHarness, id: string) {
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  const me = h.sim.getLocalAgent();
  me.vehicleId = null;
  me.masked = true;
  if (node.requiredTool) lend(h, node.requiredTool);
  h.cheatTeleport(node.x, node.z, node.baseY);
  return node;
}

function rob(room: CoopRoom, h: AgentHarness, id: string) {
  const node = standAt(h, id);
  room.tick(0.1);
  h.press('interact');
  expect(h.sim.activeHeist, `the heist should start: ${h.observe().prompt}`);
  while (h.sim.activeHeist) room.tick(0.1);
  h.sim.career.heat = 0;
  expect(h.sim.sharedHeists.lockdown(id) > HEIST_LOCKDOWN_SEC - 1, 'it should be done, and shut');
  return node;
}

const left = (h: AgentHarness, id: string) => h.sim.sharedHeists.lockdown(id);

export const crewHeistScenarios: { name: string; run: () => void }[] = [
  {
    name: 'crew heists (#25): a robber who reloads still tells a newcomer the place is shut, and for how long',
    run: coop('server', (room, earned) => {
      const a = room.join('a', { delayMs: 40 });
      const session = room.click(a, (sim) => new SavedSession(sim));
      room.click(a, () => session.start());
      room.recount(a);
      const node = rob(room, a, 'heist_synchem_lab');
      earned(a, 0, ['cyber_stash']);
      room.click(a, () => session.leave());
      const storage = room.leave(a);
      room.tick(10);
      const again = room.join('a', { delayMs: 40, storage });
      expect(room.click(again, (sim) => new SavedSession(sim).start()), 'the session should resume');
      room.recount(again);
      const c = room.join('c', { delayMs: 40 });
      room.tick(0.5);
      standAt(c, node.id);
      room.tick(0.1);
      c.press('interact');
      expect(!c.sim.activeHeist, 'the newcomer robbed it again at once');
      for (const h of [again, c]) expect(Math.abs(left(h, node.id) - (HEIST_LOCKDOWN_SEC - 11)) < 2, `shut for ${left(h, node.id).toFixed(1)} s more, 11 s after the heist`);
      room.tick(HEIST_LOCKDOWN_SEC - 9);
      expect(!left(again, node.id) && !left(c, node.id), 'and it opens again');
    }),
  },
  {
    name: 'crew heists (#25): friends agree when a place opens again after tabs slept or a line dropped',
    run: coop('server', (room, earned) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 }), c = room.join('c', { delayMs: 40 });
      room.tick(0.3);
      const node = rob(room, a, 'heist_synchem_lab');
      earned(a, 0, ['cyber_stash']);
      room.tick(0.5);
      const same = (when: string) => {
        const all = [a, b, c].map((h) => left(h, node.id));
        expect(Math.max(...all) - Math.min(...all) < 1, `${when}: shut for ${all.map((s) => s.toFixed(1)).join(', ')} s`);
      };
      same('at first');
      for (const [h, who] of [[a, 'the robber'], [b, 'a friend']] as const) {
        room.player(h).asleep = true;
        room.tick(8);
        room.player(h).asleep = false;
        room.tick(0.5);
        same(`${who} slept`);
      }
      room.drop(a);
      room.tick(8);
      room.back(a);
      room.tick(5);
      same('the robber was offline');
    }),
  },
];
