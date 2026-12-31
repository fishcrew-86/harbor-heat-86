import { looseEnd, tunnelStretches } from '../render/gpsTunnels';
import { gpsPlaces, gpsRoute } from '../render/gpsMinimap';
import { findShortcuts, FOUND_WITHIN_M, namedShortcuts, nodeFound, waysInFound } from '../sim/shortcutDiscovery';
import { AgentHarness } from './agentHarness';

/** Secret shortcuts stay off the map until found (#803). Discovered and run by scenarios.ts. */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const ids = (h: AgentHarness) => h.sim.career.foundShortcutIds ?? [];

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'shortcuts (#803): a new career knows none, passing within 25 m puts one on the map for good, once',
    run: (h) => {
      const { city } = h.sim, all = namedShortcuts(city);
      expect(all.length === 6 && ids(h).length === 0, `five ways into the tunnels and the canal jump, none known: ${ids(h)}`);
      const hidden = gpsPlaces(city, new Set());
      expect(!hidden.some((p) => all.some((s) => s.name === p.label)), 'the map gives a shortcut away');
      expect(gpsPlaces(city).length - hidden.length === all.length + 1, 'the map hides something that is no secret'); // and the Cracker (#15)

      for (const s of all) {
        h.cheatTeleport(s.x + FOUND_WITHIN_M + 6, s.z, 0);
        const before = ids(h).length;
        h.wait(0.5);
        if (ids(h).includes(s.id)) continue; // two that lie close together
        expect(ids(h).length === before, `${s.name}: found another from ${FOUND_WITHIN_M + 6} m`);
        h.cheatTeleport(s.x + FOUND_WITHIN_M - 4, s.z, 0);
        h.wait(0.5);
        expect(ids(h).includes(s.id), `${s.name} was not found from ${FOUND_WITHIN_M - 4} m`);
        expect(gpsPlaces(city, new Set(ids(h))).some((p) => p.label === s.name), `${s.name} is not on the map`);
        expect(h.sim.sandbox.eventLog.filter((e) => e.text.includes(s.name)).length === 1, `${s.name}: one line should say so`);
      }
      expect(new Set(ids(h)).size === ids(h).length, 'saved twice');
      expect(waysInFound(city, new Set(ids(h))).found === 5, 'every way in should be found by now');
    },
  },
  {
    name: 'shortcuts (#803): in a car at speed too, but not from a plane overhead',
    run: (h) => {
      const canal = namedShortcuts(h.sim.city).find((s) => s.id === 'ramp_canal_stunt')!;
      expect(!findShortcuts(h.sim.city, [], [{ x: canal.x, y: 40, z: canal.z }]).length, 'spotted from the air');
      const id = h.cheatGiveVehicle('coupe'), car = h.sim.vehicles.find((v) => v.id === id)!, me = h.sim.getLocalAgent();
      car.driverId = me.id;
      me.vehicleId = id;
      h.cheatTeleport(canal.x, canal.z - 46, 0, 0);
      h.wait(0.3);
      expect(!ids(h).includes(canal.id), 'found too soon');
      for (let i = 0; i < 240 && !ids(h).includes(canal.id); i++) h.hold({ throttle: 1 }, 1 / 60);
      expect(ids(h).includes(canal.id), 'driving at it should find it');
    },
  },
  {
    name: 'shortcuts (#803): the tunnels are drawn stretch by stretch, and the GPS keeps quiet about ones you do not know',
    run: (h) => {
      const { city } = h.sim, found = new Set<string>();
      const shown = () => tunnelStretches(city).filter(({ a, b }) => nodeFound(city, found, a.id) || nodeFound(city, found, b.id)).length;
      expect(shown() === 0, 'a tunnel shows before any is found');
      const works = city.tunnels![0].exits.find((e) => e.id.endsWith('_works'))!, port = city.tunnels![0].exits.find((e) => e.id.endsWith('_port'))!;
      found.add(works.id);
      expect(shown() >= 1 && shown() <= 2, `one way in should show only its own stretch, not ${shown()}`);

      const from = { x: works.x, y: 0, z: works.z }, under = (f?: ReadonlySet<string>) => gpsRoute(city, from, port, [], false, f).some((n) => n.zone === 'tunnel');
      expect(under(), 'the tunnel should be the short way when you know it');
      expect(!under(found) && gpsRoute(city, from, port, [], false, found).length > 0, 'the GPS should go by the streets');
      const nodes = city.roadGraph.filter((n) => n.zone === 'tunnel');
      expect(!findShortcuts(city, [works.id], [{ x: nodes[4].x, y: 0, z: nodes[4].z }]).some((s) => s.id === nodes[4].id), 'the street above gave a tunnel away');
      for (const n of nodes) for (const s of findShortcuts(city, [...found], [{ x: n.x, y: n.baseY ?? 0, z: n.z }])) found.add(s.id);
      for (const exit of city.tunnels![0].exits) found.add(exit.id);
      expect(shown() === tunnelStretches(city).length && under(found), 'all of it should show, and be on the route, once you have been everywhere');
      const loose = () => tunnelStretches(city).filter(({ a, b }) => nodeFound(city, found, a.id) !== nodeFound(city, found, b.id));
      expect(loose().length === 0, `question marks left with everything found: ${loose().map(({ a, b }) => `${a.id}-${b.id}`)}`);
      // every way in on its own has one stretch that goes on into the unknown, the drain with its basin too
      for (const exit of city.tunnels![0].exits) {
        const alone = new Set([exit.id]);
        const on = tunnelStretches(city).filter(({ a, b }) => nodeFound(city, alone, a.id) !== nodeFound(city, alone, b.id));
        expect(on.length === 1, `${exit.name}: ${on.length} stretches lead on`);
      }
      for (const px of [4, 7, 16, 20, 24, 40, 400]) {
        const { part, marked } = looseEnd(px);
        expect(part <= 1 && px * part <= px && (!marked || px * part >= 18), `a loose end of a ${px} px stretch goes past it: ${part}`);
      }
      // lost down there, it does show the way out
      const deep = nodes.find((n) => !n.footOnly && n.id.endsWith('_ne'))!;
      expect(gpsRoute(city, { x: deep.x, y: deep.baseY!, z: deep.z }, port, [], false, new Set()).length > 1, 'no way out for somebody lost');
    },
  },
  {
    name: 'shortcuts (#803): a friend who gets close, or pins one, puts it on your map as well',
    run: (h) => {
      const friend = new AgentHarness();
      try {
        const net = friend.sim.roomSync;
        net.broadcastState = (packet) => { h.sim.roomSync.peers.set('a', { ...packet, peerId: 'a', ts: Date.now() }); };
        const step = () => { friend.wait(0.3); h.wait(0.3); };
        const [first, second] = namedShortcuts(h.sim.city);
        step();
        expect(ids(h).length === 0, 'nothing yet');
        friend.cheatTeleport(first.x + 10, first.z, 0);
        step();
        expect(ids(h).includes(first.id), 'their walk past it should count for you');
        expect(!ids(h).includes(second.id), 'and only that one');
        friend.sim.pinOnMap({ label: 'here', x: second.x + 1, z: second.z });
        step();
        expect(ids(h).includes(second.id), 'their pin on it should count for you');
      } finally {
        friend.dispose();
      }
    },
  },
];
