import { CREW_LOOKS, crewLookIndex } from '../render/crewLooks';

/** Crew character scenarios (#341): looks, model files and poses. Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const crewScenarios: { name: string; run: () => void }[] = [
  {
    name: 'crew: every starter bay has its own look',
    run: () => {
      const seen = [1, 2, 3, 4, 5, 6, 7, 8].map((b) => JSON.stringify(CREW_LOOKS[crewLookIndex(b)]));
      expect(new Set(seen).size === 8, 'bays 1 to 8 must all look different');
      expect(new Set(CREW_LOOKS.slice(0, 6).map((l) => l.model)).size === 6, 'the first six use six bodies');
    },
  },
  {
    name: 'crew: odd bay numbers still get a look',
    run: () => {
      expect(crewLookIndex(9) === 0 && crewLookIndex(16) === 7, 'bays past 8 repeat');
      for (const bad of [0, -3, NaN, 2.5]) expect(CREW_LOOKS[crewLookIndex(bad)], `bay ${bad} needs a look`);
    },
  },
];
