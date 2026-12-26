import { FIRST_FRONT_DIRTY_MULTIPLIER } from '../modes/economy';
import { printerEtaText, printerOfferSpecs } from '../render/itemScreenDetails';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'item-screens (#648): bank deposit respects an explicit amount and defaults to the whole wallet',
    run: (h) => {
      h.cheatCash(4500, 0);
      h.cheatStation('bank');
      h.screen('deposit', '500');
      expect(
        h.sim.career.cleanCash === 4000 && h.sim.career.bankCash === 500,
        `expected 4000 clean / 500 bank after depositing 500, got ${h.sim.career.cleanCash} / ${h.sim.career.bankCash}`,
      );
      h.screen('deposit', '');
      expect(
        Number(h.sim.career.cleanCash) === 0 && Number(h.sim.career.bankCash) === 4500,
        `expected 0 clean / 4500 bank after full deposit, got ${h.sim.career.cleanCash} / ${h.sim.career.bankCash}`,
      );
    },
  },
  {
    name: 'item-screens (#648): first front can be bought explicitly with Dirty Cash even when Clean Cash is enough',
    run: (h) => {
      const first = h.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      const second = h.sim.city.frontBusinesses.find((f) => f.id !== first.id)!;
      const dirtyPrice = first.costClean * FIRST_FRONT_DIRTY_MULTIPLIER;
      h.cheatCash(25000, 30000);
      h.cheatStation(first.id);
      h.screen('buy', 'dirty');
      expect(
        h.sim.career.ownedFrontIds.includes(first.id)
          && h.sim.career.cleanCash === 25000
          && h.sim.career.dirtyCash === 30000 - dirtyPrice,
        `expected dirty buy on first front (clean=25000, dirty=${30000 - dirtyPrice}), got clean=${h.sim.career.cleanCash}, dirty=${h.sim.career.dirtyCash}, owned=${h.sim.career.ownedFrontIds.join(',')}`,
      );
      h.cheatCash(25000, 50000);
      h.cheatStation(second.id);
      h.screen('buy', 'dirty');
      expect(
        !h.sim.career.ownedFrontIds.includes(second.id),
        'dirty buy must be rejected for a second front',
      );
    },
  },
  {
    name: 'item-screens (#648): printer ETA and Darkweb specs report exact power draw, Dirty output, and time to cap',
    run: () => {
      expect(printerEtaText(0, 0, 1000, 'printing') === '~6m 0s to cap', `uncooled 0/1000: ${printerEtaText(0, 0, 1000, 'printing')}`);
      expect(printerEtaText(625, 625, 1250, 'printing') === '~3m 0s to cap', `cooled half: ${printerEtaText(625, 625, 1250, 'printing')}`);
      expect(printerEtaText(900, 900, 1000, 'printing') === '~36s to cap', `short eta: ${printerEtaText(900, 900, 1000, 'printing')}`);
      expect(printerEtaText(1000, 1000, 1000, 'daily_max') === 'Daily cap reached — resets tomorrow', 'daily_max copy');
      expect(printerEtaText(500, 1000, 1000, 'full') === 'Tray full — collect cash to resume', 'full copy');
      expect(printerEtaText(0, 0, 1000, 'no_power') === 'Needs power — remove a printer or upgrade hideout', 'no_power copy');

      const s = printerOfferSpecs('printer_small');
      const m = printerOfferSpecs('printer_medium');
      const hg = printerOfferSpecs('printer_huge');
      expect(s.powerTag === '1 PWR' && s.rateText === '$1,000/day Dirty' && s.placementTag === 'BENCH', `small specs: ${JSON.stringify(s)}`);
      expect(m.powerTag === '2 PWR' && m.rateText === '$2,500/day Dirty' && m.placementTag === 'FLOOR', `medium specs: ${JSON.stringify(m)}`);
      expect(hg.powerTag === '4 PWR' && hg.rateText === '$6,000/day Dirty' && hg.placementTag === 'FLOOR', `huge specs: ${JSON.stringify(hg)}`);
    },
  },
];
