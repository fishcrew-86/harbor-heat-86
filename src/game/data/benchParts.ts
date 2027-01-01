/**
 * Parts for the vault drill and the alarm jammer (#24), fitted at the Cyber Bench. Starting numbers, open to tuning.
 * The order of PART_IDS is what goes over the wire: only ever add at the end.
 */
export type BenchTool = 'drill' | 'jammer';
export const PART_IDS = ['drill_quiet_1', 'drill_quiet_2', 'drill_fast_1', 'drill_fast_2', 'jam_long_1', 'jam_long_2', 'jam_repeat_1', 'jam_repeat_2', 'drill_quiet_3', 'drill_fast_3', 'jam_long_3', 'jam_repeat_3'] as const;
export type PartId = (typeof PART_IDS)[number];

export interface DrillRates { /** Times as long as a stock drill */ time: number; /** Times as far off as a stock drill is heard */ heard: number; /** Tier 3: nobody hears it jam */ quietJam?: true; /** How hot it can be pushed before the heat can seize it, 0..1 (sim/drillPush.ts); a stock drill's if left out */ safe?: number; /** Tier 3: it stays as hot, and as fast, when it is let go of */ keepsHeat?: true }
export interface JammerRates { holdSec: number; /** Before it starts working */ warmSec: number; /** Times it can be switched on in one job */ holds: number; /** Tier 3: a warning that waits until the hold runs out is wiped */ wipes?: true; /** Tier 3: full again when it is picked up, once a job */ recharges?: true }
interface PartInfo { tier: 1 | 2 | 3; label: string; /** What it does, on its card */ about: string; /** Tier 1 is sold on the laptop */ price?: number; /** Scrap Electronics to build it */ scrap?: number; /** and Precision Parts, for Tier 3 */ precision?: number }
export type PartSpec = PartInfo & ({ tool: 'drill'; rates: DrillRates } | { tool: 'jammer'; rates: JammerRates });

const STOCK_DRILL: DrillRates = { time: 1, heard: 1 };
const STOCK_JAMMER: JammerRates = { holdSec: 30, warmSec: 0, holds: 1 };
/** As far as the police search at Heat 1 (sim/perception.ts) */
export const JAMMER_RADIUS = 60;

export const PARTS: Record<PartId, PartSpec> = {
  drill_quiet_1: { tool: 'drill', tier: 1, label: 'Felt Sleeve', about: 'Drill: a bit quieter, noticeably slower', price: 900, rates: { time: 1.25, heard: 0.7 } },
  drill_quiet_2: { tool: 'drill', tier: 2, label: 'Oil-Bath Housing', about: 'Drill: much quieter, slightly slower', scrap: 4, rates: { time: 1.1, heard: 0.4 } },
  drill_fast_1: { tool: 'drill', tier: 1, label: 'Hot-Wound Motor', about: 'Drill: a bit faster, noticeably louder, and takes a harder push', price: 900, rates: { time: 0.85, heard: 1.5, safe: 0.5 } },
  drill_fast_2: { tool: 'drill', tier: 2, label: 'Twin-Coil Motor', about: 'Drill: much faster, slightly louder, and takes a much harder push', scrap: 4, rates: { time: 0.65, heard: 1.2, safe: 0.65 } },
  jam_long_1: { tool: 'jammer', tier: 1, label: 'Spare Battery Pack', about: 'Jammer: holds 45 s, takes 6 s to start', price: 900, rates: { holdSec: 45, warmSec: 6, holds: 1 } },
  jam_long_2: { tool: 'jammer', tier: 2, label: 'Car Battery Rig', about: 'Jammer: holds 60 s, takes 3 s to start', scrap: 4, rates: { holdSec: 60, warmSec: 3, holds: 1 } },
  jam_repeat_1: { tool: 'jammer', tier: 1, label: 'Split Capacitor', about: 'Jammer: holds 18 s, twice', price: 900, rates: { holdSec: 18, warmSec: 0, holds: 2 } },
  jam_repeat_2: { tool: 'jammer', tier: 2, label: 'Capacitor Bank', about: 'Jammer: holds 25 s, twice', scrap: 4, rates: { holdSec: 25, warmSec: 0, holds: 2 } },
  drill_quiet_3: { tool: 'drill', tier: 3, label: 'Submarine Gearbox', about: 'Drill: near silent at full speed, and a jam makes no noise', scrap: 6, precision: 3, rates: { time: 1, heard: 0.2, quietJam: true } },
  drill_fast_3: { tool: 'drill', tier: 3, label: 'Air Turbine', about: 'Drill: twice as fast, no louder, and keeps its pushed speed when you let go', scrap: 6, precision: 3, rates: { time: 0.5, heard: 1, safe: 0.65, keepsHeat: true } },
  jam_long_3: { tool: 'jammer', tier: 3, label: 'Switchboard Tap', about: 'Jammer: holds 90 s, and wipes an alarm warning that waits until it runs out', scrap: 6, precision: 3, rates: { holdSec: 90, warmSec: 0, holds: 1, wipes: true } },
  jam_repeat_3: { tool: 'jammer', tier: 3, label: 'Hand Dynamo', about: 'Jammer: holds 25 s, three times, and picking it up recharges it once', scrap: 6, precision: 3, rates: { holdSec: 25, warmSec: 0, holds: 3, recharges: true } },
};

/** Precision Parts in the case that lies with each place's main loot */
export const CASE_PARTS = { casino: 3, lockup: 3, gem: 2 } as const;
/** How far off the guards hear a drill jam (m) */
export const JAM_HEARD = { vault: 18, gem: 12 } as const;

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
