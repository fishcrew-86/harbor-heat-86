import { HARBOR_CITY } from '../data/harborCity';
import { flightMinimapScale } from '../render/gpsMinimap';
import type { AgentHarness } from './agentHarness';

interface PlanePolishScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

export const planePolishScenarios: PlanePolishScenario[] = [
  {
    name: 'plane polish (#263): minimap zooms out smoothly with altitude when airborne',
    run: () => {
      const base = 0.85;
      const overview = 0.14;
      const onGround = flightMinimapScale(base, overview, 0, false);
      const lowAlt = flightMinimapScale(base, overview, 0, true);
      const midAlt = flightMinimapScale(base, overview, 45, true);
      const highAlt = flightMinimapScale(base, overview, 90, true);

      expect(onGround === base, `on-ground scale should equal base (${base}), got ${onGround}`);
      expect(lowAlt < base, `airborne low scale should start zooming out, got ${lowAlt}`);
      expect(midAlt < lowAlt, `mid-altitude scale (${midAlt}) should zoom out further than low (${lowAlt})`);
      expect(highAlt <= overview + 0.08, `high-altitude scale (${highAlt}) should approach overview (${overview})`);
    },
  },
  {
    name: 'plane polish (#263): air-drop signs are wide enough for readable island subtitles',
    run: () => {
      const airDropSigns = (HARBOR_CITY.wayfindingSigns ?? []).filter((s) => s.label === 'AIR DROP');
      expect(airDropSigns.length === 3, `expected 3 AIR DROP signs, got ${airDropSigns.length}`);
      for (const s of airDropSigns) {
        expect(s.width >= 3.2, `AIR DROP sign width (${s.width}m) should be >=3.2m for readable subtitles`);
      }
    },
  },
  {
    name: 'plane polish (#263): entering a bush plane replaces stale on-foot hints with flight controls',
    run: (h) => {
      const sim = h.sim;
      const local = sim.getLocalAgent();
      if (local.vehicleId) h.press('enter_exit');
      const plane = sim.vehicles.find((v) => v.archetype === 'plane')!;
      h.cheatTeleport(plane.pos.x + 1.5, plane.pos.z, plane.pos.y);
      h.press('enter_exit');
      expect(local.vehicleId === plane.id, 'pilot should board the bush plane');
      const events = h.observe().events;
      expect(
        events.some((e) => e.includes('throttle') && e.includes('air-drop')),
        `expected flight controls hint on boarding plane, got: ${events.join(' | ')}`,
      );
    },
  },
];
