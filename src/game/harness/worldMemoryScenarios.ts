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
  {
    name: 'world memory (#735): Heat 2+ bust clears peakHeat and does not record escape or getaway sting',
    run: (h) => {
      const { sim } = h;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const sp = sim.city.spawns.find((s) => s.id === 'spawn_police_1')!;
      h.cheatTeleport(sp.x, sp.z, sp.baseY, sp.yaw ?? 0);
      const copId = h.cheatSummonCrew('police');
      expect(copId !== null, 'police crew should spawn nearby');

      const heat = () => sim.career.heat;
      h.cheatHeat(2);
      h.wait(0.2);
      expect(heat() === 2, `heat should be 2 before bust, got ${heat()}`);

      let busted = false;
      for (let t = 0; t < 15; t += 0.1) {
        h.wait(0.1);
        if (heat() === 0) {
          busted = true;
          break;
        }
      }
      expect(busted, 'standing still next to police at Heat 2 should end in a bust');
      expect(sim.sandbox.eventLog.some((e) => e.text.includes('BUSTED')), 'BUSTED event should be logged');

      // Step past the following ticks where the stale peakHeat bug previously triggered an escape.
      h.wait(0.5);
      const car = sim.vehicles.find((v) => !v.impounded) ?? sim.vehicles[0]!;
      const me = sim.getLocalAgent();
      me.vehicleId = car.id;
      car.driverId = me.id;
      car.radio = 'synthwave';

      expect((sim.career.notoriety?.highestHeatEscaped ?? 0) === 0, 'bust must not award highestHeatEscaped');
      expect((sim.career.notoriety?.dispatches ?? []).length === 0, 'bust must not log getaway scanner dispatch');
      expect(sim.carRadio.activeSting() === null, 'bust must not queue getaway radio sting');
    },
  },
  {
    name: 'world memory (#735): genuine Heat 2+ escape records highestHeatEscaped and queues getaway sting',
    run: (h) => {
      const { sim } = h;
      const car = sim.getLocalVehicle() ?? sim.vehicles[0]!;
      const me = sim.getLocalAgent();
      me.vehicleId = car.id;
      car.driverId = me.id;
      car.radio = 'synthwave';

      expect(h.observe().player.zone === 'outskirts', 'player should start in outskirts');
      const outskirtsPos = { ...car.pos };

      const heat = () => sim.career.heat;
      const sp = sim.city.spawns.find((s) => s.id === 'spawn_police_1')!;
      h.cheatTeleport(sp.x, sp.z, sp.baseY);
      h.cheatHeat(3);
      h.wait(0.2);
      expect(heat() === 3, `heat should be 3 in city, got ${heat()}`);
      expect((sim.career.notoriety?.highestHeatEscaped ?? 0) === 0, 'escape should not record while still wanted');

      h.cheatTeleport(outskirtsPos.x, outskirtsPos.z, outskirtsPos.y);
      let escaped = false;
      for (let t = 0; t < 20; t += 0.25) {
        h.wait(0.25);
        if (heat() === 0) {
          escaped = true;
          break;
        }
      }
      expect(escaped, `heat should cool to 0 in outskirts, left at ${heat()}`);
      h.wait(0.1);

      expect(sim.career.notoriety?.highestHeatEscaped === 3, `expected highestHeatEscaped=3, got ${sim.career.notoriety?.highestHeatEscaped}`);
      expect(
        sim.career.notoriety?.dispatches.some((d) => d.text.includes('Heat 3') && d.text.includes('stand down')),
        'genuine escape should record scanner stand-down dispatch'
      );
      expect(sim.carRadio.activeSting()?.includes('Heat 3'), 'genuine escape should queue getaway radio sting');
    },
  },
];
