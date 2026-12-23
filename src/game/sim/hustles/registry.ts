import type { HustleSpecialtyId, HustleStationDef } from './types';

/**
 * Self-contained registry for M2/M3 Play-Your-Way hustle stations.
 * Each station operates independently (`input -> process/mini-check -> output crate -> sell`)
 * with zero forced dependency chains across specialties.
 */
export class HustleRegistry {
  private readonly defs = new Map<string, HustleStationDef>();

  public register(def: HustleStationDef): { ok: true } | { ok: false; reason: 'duplicate_id' } {
    if (this.defs.has(def.id)) {
      return { ok: false, reason: 'duplicate_id' };
    }
    this.defs.set(def.id, def);
    return { ok: true };
  }

  public get(id: string): HustleStationDef | undefined {
    return this.defs.get(id);
  }

  public listIds(): string[] {
    return Array.from(this.defs.keys());
  }

  public listBySpecialty(specialty: HustleSpecialtyId): HustleStationDef[] {
    return Array.from(this.defs.values()).filter((d) => d.specialty === specialty);
  }
}

export const DEFAULT_HUSTLE_STATIONS: readonly HustleStationDef[] = [
  {
    id: 'chem_purifier',
    specialty: 'chemistry',
    name: 'Synth-Chem Purifier',
    powerDraw: 2,
    costClean: 4800,
    recipes: [
      {
        id: 'stim_batch',
        label: 'Purify Stim Batch',
        inputLabel: 'Raw Reagent',
        outputLabel: 'Purified Stim Crate',
        durationSec: 45,
        baseValue: 3200,
        illicit: true,
      },
    ],
  },
  {
    id: 'hydro_tray',
    specialty: 'hydroponics',
    name: 'Hydroponic Grow Tray',
    powerDraw: 1,
    costClean: 3600,
    recipes: [
      {
        id: 'harbor_herb',
        label: 'Cultivate Harbor Strain',
        inputLabel: 'Seed Pod',
        outputLabel: 'Cured Botanical Crate',
        durationSec: 60,
        baseValue: 2600,
        illicit: true,
      },
    ],
  },
  {
    id: 'water_filter',
    specialty: 'water_purity',
    name: 'Reverse-Osmosis Rig',
    powerDraw: 1,
    costClean: 2900,
    recipes: [
      {
        id: 'distill_water',
        label: 'Distill Harbor Water',
        inputLabel: 'Raw Brine',
        outputLabel: 'Pure Water Drum',
        durationSec: 30,
        baseValue: 1400,
        illicit: false,
      },
    ],
  },
  {
    id: 'aqua_tank',
    specialty: 'aquaculture',
    name: 'Aquaculture Tank',
    powerDraw: 2,
    costClean: 5200,
    recipes: [
      {
        id: 'raise_koi',
        label: 'Raise Exotic Koi',
        inputLabel: 'Fry Stock',
        outputLabel: 'Exotic Fish Crate',
        durationSec: 75,
        baseValue: 3800,
        illicit: false,
      },
    ],
  },
  {
    id: 'keycard_cloner',
    specialty: 'cyber_cloning',
    name: 'Cyber Keycard Bench',
    powerDraw: 1,
    costClean: 4200,
    recipes: [
      {
        id: 'clone_card',
        label: 'Clone Access Card',
        inputLabel: 'Blank Card',
        outputLabel: 'Cloned Keycard Pack',
        durationSec: 40,
        baseValue: 3500,
        illicit: true,
      },
    ],
  },
];

export function createDefaultHustleRegistry(): HustleRegistry {
  const reg = new HustleRegistry();
  for (const def of DEFAULT_HUSTLE_STATIONS) {
    reg.register(def);
  }
  return reg;
}
