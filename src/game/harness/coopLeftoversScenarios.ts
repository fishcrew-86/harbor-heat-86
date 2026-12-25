import type { AgentHarness } from './agentHarness';
import { coop, type Link } from './coopRoom';

/** Three friends and more, coming and going (#25) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const scenario = (name: string, run: Parameters<typeof coop>[1], link: Link = 'server') => ({ name: `playing together (#25): ${name}`, run: coop(link, run) as () => void });
const me = (h: AgentHarness) => h.sim.getLocalAgent();

function heistAt(h: AgentHarness, id: string) {
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  me(h).vehicleId = null;
  h.cheatTeleport(node.x, node.z, node.baseY);
  me(h).masked = true;
  return node;
}

export const coopLeftoversScenarios: { name: string; run: () => void }[] = [
  ...([20, 150] as const).map((delayMs) =>
    scenario(`three start one heist at once, and both others hear who really has it (whose line takes ${delayMs} ms)`, (room, earned) => {
      const c = room.join('c', { delayMs: 20 }), b = room.join('b', { delayMs: 20 }), a = room.join('a', { delayMs });
      room.tick(1);
      const names = [[a, 'Vinnie'], [b, 'Marisol'], [c, 'Dex']] as const;
      for (const [h, name] of names) h.sim.setPlayerName(name);
      room.tick(0.5);
      const node = heistAt(a, 'heist_apt_breach');
      heistAt(b, node.id);
      heistAt(c, node.id);
      room.together([[a, { interact: true }], [b, { interact: true }], [c, { interact: true }]]);
      expect([a, b, c].every((h) => h.sim.activeHeist), 'nobody can know of the others yet');
      room.tick(2);
      expect(a.sim.activeHeist && !b.sim.activeHeist && !c.sim.activeHeist, 'one of them has it');
      for (const h of [b, c]) {
        const told = h.sim.sandbox.eventLog.filter((e) => e.text.includes('got here first')).map((e) => e.text);
        expect(told.join() === 'Vinnie got here first.', `${me(h).name} is told "${told.join()}"`);
      }
      room.tick(node.durationSec);
      earned(a, node.rewardValue);
    })),
];
