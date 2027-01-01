import { isPart, PARTS, SHOP_PARTS, type BenchTool, type PartId } from '../data/benchParts';
import { WEEK_DAYS } from '../data/economyConfig';
import type { CareerEconomyState } from '../data/types';

/** The Cyber Bench in the career (#24): what is fitted, what lies in its drawer, and what this week has already given */
export interface BenchSave {
  fitted: Partial<Record<BenchTool, PartId>>;
  /** Loose parts */
  parts: PartId[];
  /** Scrap Electronics */
  scrap: number;
  /** Precision Parts, from heists */
  precision: number;
  /** Parts bought on the laptop this town week */
  stock: { week: number; sold: PartId[] };
  /** Dumpsters searched this town week */
  searched: { week: number; ids: string[] };
}
type Career = Pick<CareerEconomyState, 'bench'>;

export const newBench = (): BenchSave => ({ fitted: {}, parts: [], scrap: 0, precision: 0, stock: { week: 0, sold: [] }, searched: { week: 0, ids: [] } });
export const bench = (c: Career): BenchSave => (c.bench ??= newBench());
/** Counts weeks of the town's own days, which are the same for everyone */
export const townWeek = (day: number): number => Math.floor((Math.max(1, day) - 1) / WEEK_DAYS);

/** Fits a loose part. What was in the tool goes back in the drawer. */
export function fitPart(c: Career, id: PartId): boolean {
  const b = bench(c), at = b.parts.indexOf(id);
  if (at < 0) return false;
  b.parts.splice(at, 1);
  takePart(c, PARTS[id].tool);
  b.fitted[PARTS[id].tool] = id;
  return true;
}

export function takePart(c: Career, tool: BenchTool): boolean {
  const lost = losePart(c, tool);
  if (lost) bench(c).parts.push(lost);
  return lost !== null;
}

/** The tool is gone, and the part in it */
export function losePart(c: Career, tool: BenchTool): PartId | null {
  const { fitted } = bench(c), part = fitted[tool] ?? null;
  delete fitted[tool];
  return part;
}

export function buildPart(c: Career, id: PartId): boolean {
  const b = bench(c), { scrap, precision = 0 } = PARTS[id];
  if (scrap === undefined || b.scrap < scrap || b.precision < precision) return false;
  b.scrap -= scrap;
  b.precision -= precision;
  b.parts.push(id);
  return true;
}

/** How many of a part the laptop still has this week */
export function stockLeft(c: Career, id: PartId, week: number): number {
  const { stock } = bench(c);
  return SHOP_PARTS.includes(id) && !(stock.week === week && stock.sold.includes(id)) ? 1 : 0;
}

/** One sold: it is back next week */
export function sellPart(c: Career, id: PartId, week: number): void {
  const b = bench(c);
  b.stock = { week, sold: [...(b.stock.week === week ? b.stock.sold : []), id] };
}

/** Mends a saved bench. A part this version doesn't know is left out on its own. */
export function mendBench(raw: unknown): BenchSave {
  const v = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof BenchSave, unknown>>, out = newBench();
  const fitted = (v.fitted ?? {}) as Record<string, unknown>;
  for (const tool of ['drill', 'jammer'] as const) {
    const id = fitted[tool];
    if (isPart(id) && PARTS[id].tool === tool) out.fitted[tool] = id;
  }
  if (Array.isArray(v.parts)) out.parts = v.parts.filter(isPart);
  const whole = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 ? n as number : 0);
  out.scrap = Math.min(whole(v.scrap), 1e6);
  out.precision = Math.min(whole(v.precision), 1e6);
  const stock = (v.stock ?? {}) as { week?: unknown; sold?: unknown }, searched = (v.searched ?? {}) as { week?: unknown; ids?: unknown };
  out.stock = { week: whole(stock.week), sold: Array.isArray(stock.sold) ? stock.sold.filter(isPart) : [] };
  out.searched = { week: whole(searched.week), ids: Array.isArray(searched.ids) ? searched.ids.filter((id): id is string => typeof id === 'string') : [] };
  return out;
}
