/** Every one of these robberies has this many bags */
export const VAULT_BAGS = 5;

/** What decides between two states of the casino's or the precinct's robbery */
interface Ranked {
  epoch: number;
  visit: number;
  rev: number;
  /** Friends have been in this one together for a while */
  shared?: unknown;
  taken?: unknown;
  card?: unknown;
}

const far = ({ shared, taken, card }: Ranked) => [Number(Boolean(shared)), Array.isArray(taken) ? taken.filter(Boolean).length : 0, Number(Boolean(card))];

/**
 * More than 0 when `a` stands over `b`, 0 when they are the same word. Within one visit of one robbery the newer counts.
 * Otherwise the room's stands over a newcomer's own, then the later visit, and between two robberies the one further along.
 * The games and the crew server all ask this, so they pick the same one.
 */
export function compareVaults(a: Ranked, b: Ranked): number {
  if (a.epoch === b.epoch && a.visit === b.visit) return a.rev - b.rev;
  const [x, y] = [far(a), far(b)];
  return x[0] - y[0] || (a.epoch === b.epoch ? a.visit - b.visit : x[1] - y[1] || x[2] - y[2] || a.epoch - b.epoch);
}
