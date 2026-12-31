/** Seconds each slow scenario took on GitHub. Only the balance depends on it, so it can go out of date safely: npm run test:scenarios:weigh */
export type Weights = Record<string, number>;
/** What a scenario too quick to be listed is taken to cost (s) */
const QUICK_SEC = 1.5;

/** `--shard=2/6` */
export function parseShard(arg: string): { index: number; count: number } {
  const m = /^--shard=(\d+)\/(\d+)$/.exec(arg);
  const index = Number(m?.[1]), count = Number(m?.[2]);
  if (!m || count < 1 || index < 1 || index > count) throw new Error(`Bad ${arg}: use --shard=<1..n>/<n>`);
  return { index, count };
}

/**
 * Which shard, from 1, each scenario runs in: slowest first, each to the shard with the least to do. Every machine works
 * out the same answer by itself, so together they run each scenario exactly once.
 */
export function assignShards(names: readonly string[], weights: Weights, count: number): number[] {
  const cost = names.map((n) => (Object.hasOwn(weights, n) ? weights[n] : QUICK_SEC));
  const load = new Array<number>(count).fill(0), shard = new Array<number>(names.length);
  for (const i of names.map((_, k) => k).sort((a, b) => cost[b] - cost[a] || a - b)) {
    const least = load.indexOf(Math.min(...load));
    load[least] += cost[i];
    shard[i] = least + 1;
  }
  return shard;
}
