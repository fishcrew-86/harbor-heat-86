import type { AgentHarness } from './agentHarness';
import { assignShards, parseShard } from './scenarioShards';

/** GitHub splits the suite over several machines: nothing may be left out, or run twice. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const scenarioShardScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'harness: shards run every scenario exactly once, two with the same name too, and share the slow ones out',
    run: () => {
      const names = ['slow a', 'slow b', 'slow c', 'twin', 'twin', ...Array.from({ length: 40 }, (_, i) => `quick ${i}`)];
      const weights = { 'slow a': 60, 'slow b': 60, 'slow c': 60, 'gone since': 500 };
      const shard = assignShards(names, weights, 3);
      expect(shard.length === names.length && shard.every((s) => s >= 1 && s <= 3), `all placed: ${shard.join()}`);
      expect(new Set(shard.slice(0, 3)).size === 3, 'the slow ones go to different shards');
      expect(shard.join() === assignShards(names, weights, 3).join(), 'every machine works out the same split');
      expect(assignShards(names, {}, 1).every((s) => s === 1), 'one shard has them all');
      expect(parseShard('--shard=2/6').index === 2 && parseShard('--shard=2/6').count === 6, 'reads --shard=2/6');
      for (const bad of ['--shard=0/6', '--shard=7/6', '--shard=2', '--shard=a/b']) {
        let refused = false;
        try { parseShard(bad); } catch { refused = true; }
        expect(refused, `${bad} would silently skip scenarios`);
      }
    },
  },
];
