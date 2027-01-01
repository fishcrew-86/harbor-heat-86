import { FINDS } from '../data/benchParts';
import { HARBOR_CITY } from '../data/harborCity';
import { bench, newBench, townWeek } from '../modes/bench';
import { dumpsterFind, dumpsters, SEARCH_SEC, type Dumpster } from '../sim/dumpsters';
import type { GameSimulation } from '../sim/simulation';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { room } from './vaultHeistScenarios';

/** Scrap Electronics from the town's dumpsters (#24) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Beside it, on whichever side there is room, facing it */
function beside(sim: GameSimulation, d: { x: number; y: number; z: number }, settle: () => void): boolean {
  const me = sim.getLocalAgent();
  me.vehicleId = null;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    Object.assign(me, { pos: { x: d.x + Math.sin(a) * 2, y: d.y, z: d.z + Math.cos(a) * 2 }, vel: { x: 0, y: 0, z: 0 }, yaw: a + Math.PI });
    settle();
    if (sim.getSnapshot().contextPrompt?.includes('umpster')) return true;
  }
  return false;
}
const withScrap = (week: number): Dumpster => dumpsters(HARBOR_CITY).find((d) => d.prop && dumpsterFind(d, week).scrap > 0)!;

export const dumpsterScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'dumpsters (#24): every one in town can be reached and searched, and each has its own name',
    run: (h) => {
      const all = dumpsters(HARBOR_CITY);
      expect(all.length > 30 && new Set(all.map((d) => d.id)).size === all.length, `${all.length} dumpsters, each its own`);
      expect(all.filter((d) => d.electronics).length === 3, `three behind electronics shops: ${all.filter((d) => d.electronics).map((d) => d.id)}`);
      const missed = all.filter((d) => !beside(h.sim, d, () => h.wait(0.05)));
      // those on islands and in fenced yards count too
      expect(!missed.length, `out of reach: ${missed.map((d) => `${d.id} (${h.sim.getSnapshot().contextPrompt})`).join(', ')}`);
    },
  },
  {
    name: 'dumpsters (#24): over many weeks they give what the odds say, and more behind electronics shops',
    run: () => {
      const count = (electronics: boolean) => {
        let scrap = 0, parts = 0, pieces = 0;
        for (let w = 0; w < 200; w++) for (let i = 0; i < 20; i++) {
          const f = dumpsterFind({ id: `dump_${i * 37}_${i * 11}`, electronics }, w);
          if (f.scrap) { scrap++; pieces += f.scrap; }
          if (f.part) parts++;
        }
        return { scrap: scrap / 4000, parts: parts / 4000, pieces: pieces / scrap };
      };
      for (const [kind, odds] of [[false, FINDS.any], [true, FINDS.electronics]] as const) {
        const got = count(kind);
        expect(Math.abs(got.scrap - odds.scrap) < 0.04 && Math.abs(got.parts - odds.part) < 0.03 && Math.abs(got.pieces - (odds.pieces[0] + odds.pieces[1]) / 2) < 0.1, `${kind}: ${JSON.stringify(got)}`);
      }
    },
  },
  {
    name: 'dumpsters (#24): a hold finds this week’s scrap once, and it is full again the next week',
    run: (h) => {
      const { sim } = h, week = townWeek(sim.townClock.day), d = withScrap(week), b = (sim.career.bench = newBench());
      expect(beside(sim, d, () => h.wait(0.05)), 'at the dumpster');
      h.wait(1 / 60, { interact: true, interactHeld: true });
      h.wait(1, { interactHeld: true });
      h.wait(0.2);
      expect(!b.scrap && !b.searched.ids.length, 'letting go finds nothing');
      const search = () => { h.wait(1 / 60, { interact: true, interactHeld: true }); h.wait(SEARCH_SEC + 0.1, { interactHeld: true }); h.wait(0.1); };
      search();
      const { scrap } = dumpsterFind(d, week);
      expect(b.scrap === scrap && b.searched.ids.join() === d.id, `found ${b.scrap}, not ${scrap}: ${sim.getSnapshot().contextPrompt}`);
      expect(sim.getSnapshot().contextPrompt?.includes('picked clean'), 'and it says so');
      search();
      expect(b.scrap === scrap, 'only once');
      sim.townClock.day += 7;
      h.wait(0.1);
      expect(sim.getSnapshot().contextPrompt?.includes('Hold to search'), 'full again a week later');
    },
  },
  {
    name: 'dumpsters (#24): a knocked over one is searched where it lies now',
    run: (h) => {
      const { sim } = h, d = withScrap(townWeek(sim.townClock.day)), body = sim.props.bodies.find((p) => p.id === d.prop)!;
      expect(body, 'it is a street prop');
      const moved = { x: d.x + 6, y: d.y, z: d.z };
      sim.props.setHooked(body.id, true, 0);
      body.rigid = { ...body.rigid!, pos: { ...moved, y: 0.6 } } as never;
      const me = sim.getLocalAgent();
      me.vehicleId = null;
      const at = (p: { x: number; z: number }) => { Object.assign(me, { pos: { x: p.x, y: d.y, z: p.z + 2 }, yaw: Math.PI }); return (sim as unknown as { dumpsters: { near(a: typeof me): Dumpster | null } }).dumpsters.near(me)?.id; };
      expect(at(moved) === d.id && at(d) !== d.id, 'there, and not where it stood');
    },
  },
  {
    name: 'dumpsters (#24): a friend’s search empties it for you, also after they leave; an older crew server just keeps finds apart',
    run: () => room((add, run) => {
      const a = add('a_host'), b = add('b_guest');
      run(0.5);
      const week = townWeek(a.townClock.day), d = withScrap(week);
      b.townClock.day = a.townClock.day;
      bench(a.career).searched = { week, ids: [d.id, 'dump_made_up'] };
      run(1);
      expect(bench(b.career).searched.ids.join() === d.id && !bench(b.career).scrap, `heard: ${JSON.stringify(bench(b.career).searched)}`);
      const packet = structuredClone([...b.roomSync.peers.values()].find((p) => p.peerId === 'a_host')!);
      const seen = validateClientMessage({ type: 'state', payload: packet });
      expect(seen.ok && seen.msg.type === 'state' && seen.msg.payload.searched?.ids.includes(d.id), 'the server passes it on');
      const bad = validateClientMessage({ type: 'state', payload: { ...packet, searched: { week: 'x', ids: 4 } } });
      expect(bad.ok && bad.msg.type === 'state' && !bad.msg.payload.searched, 'and drops a bad one without losing the player');
    }),
  },
];
