/** What decides between two states of the Gem Exchange robbery (#558) */
interface Ranked {
  epoch: number;
  visit: number;
  rev: number;
  /** Friends have been in this one together for a while */
  shared?: unknown;
  cases?: unknown;
  safe?: unknown;
}

/** Glass broken, pieces and trays gone, and the safe */
function taken(s: Ranked): number {
  const cases = (Array.isArray(s.cases) ? s.cases : []) as ({ broken?: unknown; small?: unknown; tray?: unknown } | null)[];
  const safe = s.safe as { open?: unknown; loot?: unknown } | null | undefined;
  return cases.reduce((n, c) => n + (c?.broken ? 1 : 0) + (c?.small ? 0 : 1) + (c?.tray ? 0 : 1), 0) + (safe?.open ? 1 : 0) + (safe?.loot ? 0 : 1);
}

/**
 * More than 0 when `a` stands over `b`, 0 when they are the same word. Within one visit of one robbery the newer counts.
 * Otherwise the room's stands over a newcomer's own, then the later visit, and between two robberies the one further along.
 * The games and the crew server all ask this, so they pick the same one.
 */
export function compareStores(a: Ranked, b: Ranked): number {
  if (a.epoch === b.epoch && a.visit === b.visit) return a.rev - b.rev;
  const room = Number(Boolean(a.shared)) - Number(Boolean(b.shared));
  return room || (a.epoch === b.epoch ? a.visit - b.visit : taken(a) - taken(b) || a.epoch - b.epoch);
}
