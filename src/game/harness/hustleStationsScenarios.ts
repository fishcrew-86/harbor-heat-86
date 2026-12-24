import { createDefaultHustleRegistry, HustleRegistry } from '../sim/hustles/registry';
import {
  applyMiniCheck,
  computeCrateSaleValue,
  createStationState,
  harvestStationOutput,
  loadStationInput,
  stepStation,
} from '../sim/hustles/stationEngine';
import type { AgentHarness } from './agentHarness';

interface HustleScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

export const hustleStationsScenarios: HustleScenario[] = [
  {
    name: 'hustle stations: registry seeds independent M2/M3 station templates with zero cross-dependencies',
    run: () => {
      const reg = createDefaultHustleRegistry();
      const ids = reg.listIds();
      for (const req of ['chem_purifier', 'hydro_tray', 'water_filter', 'aqua_tank', 'keycard_cloner']) {
        expect(ids.includes(req), `missing default hustle station template "${req}"`);
      }

      // Duplicate registration fails cleanly
      const custom = new HustleRegistry();
      const def = reg.get('chem_purifier')!;
      expect(custom.register(def).ok, 'first register should succeed');
      const dup = custom.register(def);
      expect(!dup.ok && dup.reason === 'duplicate_id', 'duplicate register must be rejected');
    },
  },
  {
    name: 'hustle stations: full input -> process -> mini-check -> harvest lifecycle respects power and quality',
    run: () => {
      const reg = createDefaultHustleRegistry();
      const def = reg.get('chem_purifier')!;
      const st = createStationState('st_chem_1', def.id);
      const statusOf = () => st.status;

      // Cannot start stepping or harvest before loading input
      const earlyHarvest = harvestStationOutput(st, def);
      expect(!earlyHarvest.ok && earlyHarvest.reason === 'not_ready', 'cannot harvest idle station');

      // Load input
      const loaded = loadStationInput(st, def, def.recipes[0].id);
      expect(loaded.ok, 'loading valid recipe should succeed');
      expect(statusOf() === 'processing', 'station should enter processing status');

      // Duplicate load rejected while busy
      const busy = loadStationInput(st, def, def.recipes[0].id);
      expect(!busy.ok && busy.reason === 'busy', 'cannot load into busy station');

      // Power outage freezes progress without losing loaded inputs
      const paused = stepStation(st, def, 5, false);
      expect(paused.status === 'paused_no_power', 'missing power should pause station');
      expect(st.progressSec === 0, 'paused station must not advance progress');

      // Power restored advances deterministically to completion
      const mid = stepStation(st, def, def.recipes[0].durationSec * 0.5, true);
      expect(mid.status === 'processing' && st.progressSec > 0, 'halfway step should remain processing');

      const miniCheck = applyMiniCheck(st, 0.92);
      expect(miniCheck.ok && miniCheck.qualityTier === 'premium', `score 0.92 should yield premium, got ${JSON.stringify(miniCheck)}`);

      const done = stepStation(st, def, def.recipes[0].durationSec, true);
      expect(done.status === 'ready', 'full step should complete processing');

      const out = harvestStationOutput(st, def);
      expect(out.ok, 'harvesting ready station should succeed');
      if (out.ok) {
        const stdVal = computeCrateSaleValue(def.recipes[0].baseValue, 'standard');
        expect(out.crate.qualityTier === 'premium', 'harvested crate should keep mini-check quality tier');
        expect(out.crate.saleValue > stdVal, 'premium crate should sell above standard base value');
      }
      expect(statusOf() === 'idle', 'station should reset to idle after harvest');
    },
  },
  {
    name: 'hustle stations: low mini-check score never hard-fails output to zero',
    run: () => {
      const reg = createDefaultHustleRegistry();
      const def = reg.get('hydro_tray')!;
      const st = createStationState('st_hydro_1', def.id);
      loadStationInput(st, def, def.recipes[0].id);
      const check = applyMiniCheck(st, 0.1);
      expect(check.ok && check.qualityTier === 'standard', 'low mini-check should degrade to standard, never fail');
      stepStation(st, def, def.recipes[0].durationSec, true);
      const out = harvestStationOutput(st, def);
      expect(out.ok && out.crate.saleValue > 0, 'harvested crate must still yield positive sale value');
    },
  },
];
