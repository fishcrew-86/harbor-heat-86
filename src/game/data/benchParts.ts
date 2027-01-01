/**
 * Parts for the vault drill and the alarm jammer (#24), fitted at the Cyber Bench. Starting numbers, open to tuning.
 * The order of PART_IDS is what goes over the wire: only ever add at the end.
 */
export type BenchTool = 'drill' | 'jammer';
export const PART_IDS = ['drill_quiet_1', 'drill_quiet_2', 'drill_fast_1', 'drill_fast_2', 'jam_long_1', 'jam_long_2', 'jam_repeat_1', 'jam_repeat_2'] as const;
export type PartId = (typeof PART_IDS)[number];

export interface DrillRates { /** Times as long as a stock drill */ time: number; /** Times as far off as a stock drill is heard */ heard: number }
export interface JammerRates { holdSec: number; /** Before it starts working */ warmSec: number; /** Times it can be switched on in one job */ holds: number }
interface PartInfo { tier: 1 | 2; label: string; /** What it does, on its card */ about: string; /** Tier 1 is sold on the laptop */ price?: number; /** Scrap Electronics to build it */ scrap?: number }
export type PartSpec = PartInfo & ({ tool: 'drill'; rates: DrillRates } | { tool: 'jammer'; rates: JammerRates });

const STOCK_DRILL: DrillRates = { time: 1, heard: 1 };
const STOCK_JAMMER: JammerRates = { holdSec: 30, warmSec: 0, holds: 1 };
/** As far as the police search at Heat 1 (sim/perception.ts) */
export const JAMMER_RADIUS = 60;

export const PARTS: Record<PartId, PartSpec> = {
  drill_quiet_1: { tool: 'drill', tier: 1, label: 'Felt Sleeve', about: 'Drill: a bit quieter, noticeably slower', price: 900, rates: { time: 1.25, heard: 0.7 } },
  drill_quiet_2: { tool: 'drill', tier: 2, label: 'Oil-Bath Housing', about: 'Drill: much quieter, slightly slower', scrap: 4, rates: { time: 1.1, heard: 0.4 } },
  drill_fast_1: { tool: 'drill', tier: 1, label: 'Hot-Wound Motor', about: 'Drill: a bit faster, noticeably louder', price: 900, rates: { time: 0.85, heard: 1.5 } },
  drill_fast_2: { tool: 'drill', tier: 2, label: 'Twin-Coil Motor', about: 'Drill: much faster, slightly louder', scrap: 4, rates: { time: 0.65, heard: 1.2 } },
  jam_long_1: { tool: 'jammer', tier: 1, label: 'Spare Battery Pack', about: 'Jammer: holds 45 s, takes 6 s to start', price: 900, rates: { holdSec: 45, warmSec: 6, holds: 1 } },
  jam_long_2: { tool: 'jammer', tier: 2, label: 'Car Battery Rig', about: 'Jammer: holds 60 s, takes 3 s to start', scrap: 4, rates: { holdSec: 60, warmSec: 3, holds: 1 } },
  jam_repeat_1: { tool: 'jammer', tier: 1, label: 'Split Capacitor', about: 'Jammer: holds 18 s, twice', price: 900, rates: { holdSec: 18, warmSec: 0, holds: 2 } },
  jam_repeat_2: { tool: 'jammer', tier: 2, label: 'Capacitor Bank', about: 'Jammer: holds 25 s, twice', scrap: 4, rates: { holdSec: 25, warmSec: 0, holds: 2 } },
};

/** What the town's dumpsters hold each week: the odds of scrap and how many pieces, and of a whole Tier 1 part */
export const FINDS = {
  any: { scrap: 0.55, pieces: [1, 2], part: 0.1 },
  electronics: { scrap: 0.85, pieces: [2, 3], part: 0.1 },
} as const;
/** Buildings whose trash is mostly electronics */
export const ELECTRONICS_SHOPS: readonly string[] = ['link_metro_telephone', 'exchange_arcade', 'exchange_telegraph'];

/** Parts the laptop sells, one of each a week */
export const SHOP_PARTS = PART_IDS.filter((id) => PARTS[id].price !== undefined);
export const isPart = (id: unknown): id is PartId => PART_IDS.includes(id as PartId);

/** A part as a number, which the crew server passes on with a job: 0 is a stock tool */
export const partCode = (id?: PartId): number => (id ? PART_IDS.indexOf(id) + 1 : 0);
/** The part a number stands for. Nothing for a stock tool, another tool's part, or one only a newer game knows. */
export function partOf(code: unknown, tool: BenchTool): PartId | undefined {
  const id = typeof code === 'number' ? PART_IDS[code - 1] : undefined;
  return id && PARTS[id].tool === tool ? id : undefined;
}

export function drillRates(part?: PartId): DrillRates {
  const spec = part && PARTS[part];
  return spec?.tool === 'drill' ? spec.rates : STOCK_DRILL;
}
export function jammerRates(part?: PartId): JammerRates {
  const spec = part && PARTS[part];
  return spec?.tool === 'jammer' ? spec.rates : STOCK_JAMMER;
}
