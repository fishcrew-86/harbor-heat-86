import { HARBOR_CITY } from '../data/harborCity';
import { careerProfileForBay, saveCareerToStorage } from '../modes/economy';
import { GameSimulation } from '../sim/simulation';

/** Tabs playing different bays keep separate careers (#481). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Opens the game the way index.ts does for `?bay=` */
function openTab(bay?: number): GameSimulation {
  return new GameSimulation(`bay-tabs-${bay ?? 'none'}`, undefined, HARBOR_CITY, careerProfileForBay('bay-tabs', bay, HARBOR_CITY.garageBays), bay);
}

function withStorage(run: () => void): void {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map<string, string>();
  const memory = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memory });
  try {
    run();
  } finally {
    if (real) Object.defineProperty(globalThis, 'localStorage', real);
    else delete (globalThis as { localStorage?: Storage }).localStorage;
  }
}

export const bayCareerScenarios: { name: string; run: () => void }[] = [
  {
    name: 'bay careers: two tabs in different bays never overwrite each other (#481)',
    run: () => withStorage(() => {
      const a = openTab(1);
      const b = openTab(2);
      a.career.cleanCash = 42_500;
      saveCareerToStorage(a.career);
      b.career.cleanCash = 777;
      saveCareerToStorage(b.career);
      expect(openTab(1).career.cleanCash === 42_500, 'bay 1 lost its career');
      expect(openTab(2).career.cleanCash === 777, 'bay 2 lost its career');
    }),
  },
  {
    name: 'bay careers: a save from before stays with its owner (#481)',
    run: () => withStorage(() => {
      // before #481 every bay shared one save
      const old = new GameSimulation('bay-tabs-old', undefined, HARBOR_CITY, 'bay-tabs', 3);
      old.career.cleanCash = 31_000;
      saveCareerToStorage(old.career);
      expect(openTab(2).career.cleanCash !== 31_000, "bay 2 took bay 3's career");
      expect(openTab(3).career.cleanCash === 31_000, 'bay 3 lost its old career');
      expect(openTab().career.cleanCash === 31_000, 'opening without a bay lost the old career');
    }),
  },
  {
    name: 'bay careers: opening without a bay first still leaves the old save to its bay (#481)',
    run: () => withStorage(() => {
      const old = new GameSimulation('bay-tabs-old', undefined, HARBOR_CITY, 'bay-tabs', 3);
      old.career.cleanCash = 31_000;
      saveCareerToStorage(old.career);
      saveCareerToStorage(openTab().career); // plays on as bay 1
      expect(openTab(3).career.cleanCash === 31_000, 'bay 3 lost its old career');
    }),
  },
  {
    name: 'bay careers: a bay that does not exist plays on the bay 1 save (#481)',
    run: () => withStorage(() => {
      const a = openTab(1);
      a.career.cleanCash = 42_500;
      saveCareerToStorage(a.career);
      expect(openTab(99).career.cleanCash === 42_500, '?bay=99 plays in bay 1 but got its own save');
    }),
  },
];
