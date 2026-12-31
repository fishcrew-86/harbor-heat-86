import { circuitsOn, type TrialCircuit } from '../data/timeTrials';
import type { CareerEconomyState, CityConfig, Vec3 } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { SimFeatureModule } from './featureModule';
import { distXZ } from './math';
import type { GameSimulation } from './simulation';
import { gatePose } from './timeTrials';
import { hasNewText, leadingTexts } from './welcomeTexts';

/**
 * Revs Delgado paints the start lines and lives for cars. One text (#810) tells every career, old or new, that the
 * circuits are there. It waits until the freight office is done talking and nothing else is going on.
 */
export const RACER = 'Revs · Paint & Pistons';
export const RACER_BODY = {
  street: 'Revs here. I paint the start lines in this town. Three street circuits, you against my stopwatch. Stop on a line in any car and wait for the lights. Win a medal and I pay cash, every day.',
  drift: 'And if you like it sideways: Neon Slide, by the scrapyard. No clock to beat there. I score the smoke.',
} as const;

export type RacerText = 'new' | 'read' | 'gone';

/** Quiet seconds before it comes, so it never lands on top of loading in or another text */
export const RACER_WAIT = 25;

/** The start lines its buttons show: the nearest street circuit, and the drift event */
export function racerPins(city: CityConfig, from: Vec3): TrialCircuit[] {
  const all = circuitsOn(city), far = (c: TrialCircuit) => distXZ(gatePose(city, c, 0), from);
  const street = all.filter((c) => c.kind === 'street').sort((a, b) => far(a) - far(b))[0];
  return [street, all.find((c) => c.kind === 'drift')].filter((c): c is TrialCircuit => Boolean(c));
}

export function setRacerText(c: CareerEconomyState, to: RacerText): void {
  if (c.racerText === to) return;
  c.racerText = to;
  saveCareerToStorage(c);
}

export function createRacerTexts(sim: GameSimulation): SimFeatureModule {
  let quiet = 0;
  return {
    id: 'racer_texts',
    reset() { quiet = 0; },
    tick(_ctx, dt) {
      const c = sim.career;
      if (c.racerText) return;
      const busy = leadingTexts(c) || hasNewText(c) || c.heat > 0 || !sim.getLocalAgent().alive || sim.policeStop || sim.activeHeist || sim.trials.active;
      quiet = busy ? 0 : quiet + dt;
      if (quiet >= RACER_WAIT && racerPins(sim.city, sim.getLocalAgent().pos).length) setRacerText(c, 'new');
    },
  };
}
