import { FISH, FISH_IDS } from '../data/fishConfig';
import type { CareerEconomyState } from '../data/types';

/** The five records on the Hideout's Corkboard (#793), straight from the save. A record nobody has set has no lines. */
export interface CorkNote {
  id: 'fish' | 'jump' | 'score' | 'heat' | 'freight';
  title: string;
  lines: { label: string; value: string }[];
  /** What to say while there is nothing to show */
  empty: string;
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`;

export function corkNotes(c: Pick<CareerEconomyState, 'fishRecords' | 'notoriety'>): CorkNote[] {
  const n = c.notoriety;
  const line = (label: string, value: number | undefined, show: (v: number) => string) => (value ? [{ label, value: show(value) }] : []);
  return [
    { id: 'fish', title: 'Heaviest fish', empty: 'Nothing caught yet. Bring a rod to the water.',
      lines: FISH_IDS.flatMap((id) => line(FISH[id].label, c.fishRecords?.[id], (lb) => `${lb.toFixed(1)} lb`)) },
    { id: 'jump', title: 'Longest jump', empty: 'No jump yet. Hit a ramp at speed.', lines: line('Off a ramp', n?.bestJumpM, (m) => `${m} m`) },
    { id: 'score', title: 'Cleanest take, no alarm', empty: 'None yet. Rob the Gem Exchange or the bank vault without setting off the alarm.',
      lines: [...line('Gem Exchange', n?.cleanGemTake, usd), ...line('Bank vault', n?.cleanBankTake, usd)] },
    { id: 'heat', title: 'Highest Heat escaped', empty: 'No big chase yet. Lose the police from Heat 2 or more.', lines: line('Got away from', n?.highestHeatEscaped, (h) => `Heat ${h}`) },
    { id: 'freight', title: 'Return load streak', empty: 'No streak yet. Take a return load when you drop off freight.', lines: line('In a row', n?.bestReturnStreak, (r) => `${r} load${r === 1 ? '' : 's'}`) },
  ];
}
