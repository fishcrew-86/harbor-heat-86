import { partCode, partOf, PART_IDS, PARTS } from '../data/benchParts';
import { bench, buildPart, fitPart, losePart, newBench, stockLeft, takePart, townWeek } from '../modes/bench';
import { createInitialCareerState } from '../modes/economy';
import { mendCareer } from '../modes/saveGuard';
import type { AgentHarness } from './agentHarness';

/** The Cyber Bench (#24): parts for the vault drill and the alarm jammer */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const cyberBenchScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'cyber bench (#24): parts are built, fitted, swapped and taken out',
    run: (h) => {
      const c = h.sim.career, b = (c.bench = newBench());
      b.scrap = 3;
      expect(!buildPart(c, 'drill_quiet_2') && b.scrap === 3, '3 scrap builds nothing');
      b.scrap = 4;
      expect(buildPart(c, 'drill_quiet_2') && b.scrap === 0 && b.parts.join() === 'drill_quiet_2', `4 scrap builds it: ${JSON.stringify(b)}`);
      b.scrap = 9;
      expect(!buildPart(c, 'drill_fast_1') && b.scrap === 9, 'a Tier 1 part is bought or found, never built');
      expect(fitPart(c, 'drill_quiet_2') && b.fitted.drill === 'drill_quiet_2' && !b.parts.length, 'fitted');
      expect(!fitPart(c, 'drill_fast_1'), 'a part you do not have');
      b.parts.push('drill_fast_1', 'jam_long_1');
      expect(fitPart(c, 'drill_fast_1') && fitPart(c, 'jam_long_1'), 'one part in each tool');
      expect(JSON.stringify(b.fitted) === '{"drill":"drill_fast_1","jammer":"jam_long_1"}' && b.parts.join() === 'drill_quiet_2', `the old one comes out whole: ${JSON.stringify(b)}`);
      expect(takePart(c, 'drill') && !b.fitted.drill && b.parts.length === 2 && !takePart(c, 'drill'), 'taken out once');
      expect(losePart(c, 'jammer') === 'jam_long_1' && !b.fitted.jammer && b.parts.length === 2, 'lost with its tool');
      expect(townWeek(1) === 0 && townWeek(7) === 0 && townWeek(8) === 1, 'a week is 7 town days');
      b.stock = { week: 1, sold: ['drill_fast_1'] };
      expect(stockLeft(c, 'drill_fast_1', 1) === 0 && stockLeft(c, 'drill_quiet_1', 1) === 1 && stockLeft(c, 'drill_fast_1', 2) === 1 && stockLeft(c, 'drill_fast_2', 1) === 0, 'one of each Tier 1 part a week');
      for (const id of PART_IDS) expect(partOf(partCode(id), PARTS[id].tool) === id && !partOf(partCode(id), PARTS[id].tool === 'drill' ? 'jammer' : 'drill'), `${id} over the wire`);
      expect(!partOf(0, 'drill') && !partOf(99, 'drill') && !partOf(undefined, 'jammer') && partCode() === 0, 'a stock tool, or a part from a newer game');
    },
  },
  {
    name: 'cyber bench (#24): a damaged or newer save keeps what it can',
    run: () => {
      const fresh = createInitialCareerState(1), mend = (b: unknown) => mendCareer({ ...structuredClone(fresh), cleanCash: 777, bench: b } as never, fresh) as unknown as typeof fresh;
      const odd = mend({ fitted: { drill: 'jam_long_1', jammer: 'nope' }, parts: ['drill_fast_1', 'nope'], scrap: -3, stock: 4 });
      const b = bench(odd);
      expect(odd.cleanCash === 777 && !b.fitted.drill && !b.fitted.jammer && b.parts.join() === 'drill_fast_1' && b.scrap === 0 && !b.stock.sold.length, `mended: ${JSON.stringify(b)}`);
      const good = { fitted: { drill: 'drill_fast_2' }, parts: ['jam_long_1'], scrap: 6, stock: { week: 2, sold: ['jam_long_1'] }, searched: { week: 2, ids: ['a'] } };
      expect(JSON.stringify(mend(good).bench) === JSON.stringify(good), `a sound one is left alone: ${JSON.stringify(mend(good).bench)}`);
      expect(bench(mend(undefined)).scrap === 0, 'a save from before the bench');
    },
  },
];
