import type { CareerEconomyState } from '../data/types';

/**
 * Lightweight world memory (#735, ADR-031): crew notoriety records and short (~4.5 s)
 * reactive car radio dispatch stings triggered by emergent stunts, escapes, and scores.
 * Pure, deterministic, zero Three.js, zero Math.random().
 */

export interface DispatchEntry {
  id: number;
  text: string;
  day: number;
}

export interface NotorietyLog {
  bestJumpM: number;
  highestHeatEscaped: number;
  biggestScore: number;
  /** Most taken in one robbery with the alarm kept silent (#793). Missing until there is one, as in saves from before it was kept. */
  cleanGemTake?: number;
  cleanBankTake?: number;
  /** Return loads delivered one after another: the run you are on, and the longest */
  returnStreak?: number;
  bestReturnStreak?: number;
  seq: number;
  dispatches: DispatchEntry[];
}

export const MAX_DISPATCHES = 6;
export const RADIO_STING_SEC = 4.5;

export function emptyNotoriety(): NotorietyLog {
  return { bestJumpM: 0, highestHeatEscaped: 0, biggestScore: 0, seq: 0, dispatches: [] };
}

function pushDispatch(log: NotorietyLog | undefined, text: string, day: number): NotorietyLog {
  const base = log ?? emptyNotoriety();
  const seq = base.seq + 1;
  const dispatches = [...base.dispatches, { id: seq, text, day }].slice(-MAX_DISPATCHES);
  return { ...base, seq, dispatches };
}

export function recordStuntMemory(
  log: NotorietyLog | undefined,
  meters: number,
  clearedCanal: boolean,
  day: number
): { next: NotorietyLog; dispatch: string | null } {
  const m = Math.max(0, Math.round(meters));
  const base = log ?? emptyNotoriety();
  const newBest = m > base.bestJumpM;
  const bestJumpM = Math.max(base.bestJumpM, m);
  if (clearedCanal) {
    const dispatch = `SCANNER: Suspect vehicle just jumped the harbor canal (${m} m)!`;
    return { next: pushDispatch({ ...base, bestJumpM }, dispatch, day), dispatch };
  }
  if (newBest && m >= 25) {
    const dispatch = `SCANNER: Units report a ${m} m rooftop jump across town.`;
    return { next: pushDispatch({ ...base, bestJumpM }, dispatch, day), dispatch };
  }
  return { next: { ...base, bestJumpM }, dispatch: null };
}

export function recordHeatEscape(
  log: NotorietyLog | undefined,
  peakHeat: number,
  day: number
): { next: NotorietyLog; dispatch: string | null } {
  const base = log ?? emptyNotoriety();
  if (peakHeat < 2) return { next: base, dispatch: null };
  const highestHeatEscaped = Math.max(base.highestHeatEscaped, peakHeat);
  const dispatch = `SCANNER: Lost visual on Heat ${peakHeat} suspect — all units stand down.`;
  return { next: pushDispatch({ ...base, highestHeatEscaped }, dispatch, day), dispatch };
}

export function recordScoreMemory(
  log: NotorietyLog | undefined,
  take: number,
  place: string,
  day: number
): { next: NotorietyLog; dispatch: string | null } {
  const base = log ?? emptyNotoriety();
  const amount = Math.max(0, Math.round(take));
  if (amount < 2000) return { next: base, dispatch: null };
  const biggestScore = Math.max(base.biggestScore, amount);
  const dispatch = `SCANNER: Major robbery reported at ${place} ($${amount.toLocaleString()})!`;
  return { next: pushDispatch({ ...base, biggestScore }, dispatch, day), dispatch };
}

/** One robbery done without the alarm going out: keeps the biggest for each place (#793) */
export function recordCleanTake(log: NotorietyLog | undefined, place: 'gem' | 'bank', take: number): NotorietyLog {
  const base = log ?? emptyNotoriety();
  const key = place === 'gem' ? 'cleanGemTake' : 'cleanBankTake';
  return { ...base, [key]: Math.max(base[key] ?? 0, Math.round(take)) };
}

/** A freight job ended: a delivered return load makes the run longer, any other load or a dropped one ends it (#793) */
export function recordReturnLoad(log: NotorietyLog | undefined, delivered: boolean): NotorietyLog {
  const base = log ?? emptyNotoriety();
  const returnStreak = delivered ? (base.returnStreak ?? 0) + 1 : 0;
  return { ...base, returnStreak, bestReturnStreak: Math.max(base.bestReturnStreak ?? 0, returnStreak) };
}

export function formatNotorietyLines(
  career: Pick<CareerEconomyState, 'fishRecords' | 'freightCompleted' | 'taxiFares' | 'notoriety'>
): { label: string; value: string }[] {
  const n = career.notoriety ?? emptyNotoriety();
  const bestFish = Object.values(career.fishRecords ?? {}).reduce((best, lb) => Math.max(best, lb ?? 0), 0);
  return [
    { label: 'Best Jump', value: n.bestJumpM > 0 ? `${n.bestJumpM} m` : '—' },
    { label: 'Top Heat Escaped', value: n.highestHeatEscaped > 0 ? `Heat ${n.highestHeatEscaped}` : '—' },
    { label: 'Biggest Score', value: n.biggestScore > 0 ? `$${n.biggestScore.toLocaleString()}` : '—' },
    { label: 'Heaviest Catch', value: bestFish > 0 ? `${bestFish.toFixed(1)} lb` : '—' },
    { label: 'Freight Runs', value: String(career.freightCompleted ?? 0) },
    { label: 'Taxi Fares', value: String(career.taxiFares ?? 0) },
  ];
}
