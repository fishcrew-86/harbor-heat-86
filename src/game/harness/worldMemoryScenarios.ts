import { createInitialCareerState } from '../modes/economy';
import {
  formatNotorietyLines,
  MAX_DISPATCHES,
  recordHeatEscape,
  recordScoreMemory,
  recordStuntMemory,
} from '../sim/worldMemory';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const worldMemoryScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'world memory (#735): stunts, heat escapes, and big scores record dispatches and cap log at 6',
    run: () => {
      let log = recordStuntMemory(undefined, 32, false, 1).next;
      expect(log.bestJumpM === 32 && log.dispatches.length === 1, 'record jump >=25m should log dispatch');

      const canal = recordStuntMemory(log, 40, true, 1);
      log = canal.next;
      expect(canal.dispatch?.includes('canal') && log.bestJumpM === 40, 'canal jump should log scanner dispatch');

      const esc = recordHeatEscape(log, 3, 1);
      log = esc.next;
      expect(log.highestHeatEscaped === 3 && esc.dispatch !== null, 'Heat 3 escape should record');

      for (let i = 0; i < 6; i++) {
        log = recordScoreMemory(log, 5000 + i * 1000, 'Harbor Bank', 1).next;
      }
      expect(log.biggestScore === 10000, 'biggestScore should track max take');
      expect(log.dispatches.length === MAX_DISPATCHES, `dispatch log should cap at ${MAX_DISPATCHES}`);

      const c = createInitialCareerState(1);
      c.notoriety = log;
      c.fishRecords = { bass: 18.4 };
      c.freightCompleted = 4;
      c.taxiFares = 2;
      const lines = formatNotorietyLines(c);
      expect(lines.some((l) => l.label === 'Best Jump' && l.value === '40 m'), 'should format best jump');
      expect(lines.some((l) => l.label === 'Heaviest Catch' && l.value === '18.4 lb'), 'should format fish record');
    },
  },
  {
    name: 'world memory (#735): car radio shows reactive dispatch sting only when radio is on and before expiry',
    run: (h) => {
      const { sim } = h;
      const car = sim.vehicles.find((v) => v.ownerId === sim.getLocalAgent().id) ?? sim.vehicles[0]!;
      const me = sim.getLocalAgent();
      me.vehicleId = car.id;
      car.driverId = me.id;
      car.radio = 'synthwave';

      sim.carRadio.queueSting('SCANNER: Suspect vehicle just jumped the canal!', 2);
      expect(sim.carRadio.activeSting()?.includes('canal'), 'sting should be active while radio is on');

      car.radio = 'off';
      expect(sim.carRadio.activeSting() === null, 'sting should hide when radio is turned off');

      car.radio = 'synthwave';
      sim.elapsedSec += 3;
      expect(sim.carRadio.activeSting() === null, 'sting should expire after duration');
    },
  },
];
