import { ITEM_TEMPLATES, UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { FIRST_FRONT_DIRTY_MULTIPLIER } from '../modes/economy';
import { HARBOR_ASCII_BILLBOARDS } from '../render/asciiBillboard';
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
    name: 'item-screens (#648): fronts reject Dirty Cash purchase and require Clean Cash (#729)',
    run: (h) => {
      const first = h.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      h.cheatCash(25000, 30000);
      h.cheatStation(first.id);
      h.screen('buy', 'dirty');
      expect(
        !h.sim.career.ownedFrontIds.includes(first.id)
          && h.sim.career.cleanCash === 25000
          && h.sim.career.dirtyCash === 30000,
        `dirty buy must be rejected on first front (#729), got owned=${h.sim.career.ownedFrontIds.join(',')}`,
      );
      h.screen('buy', 'clean');
      expect(
        h.sim.career.ownedFrontIds.includes(first.id)
          && h.sim.career.cleanCash === 25000 - first.costClean,
        `clean buy should succeed on first front, got clean=${h.sim.career.cleanCash}`,
      );
      const second = h.sim.city.frontBusinesses.find((f) => f.id !== first.id)!;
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
  {
    name: 'item-screens (#648): trunk transfer loads and unloads specific slots and rejects bulk in a sedan',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      h.cheatStation('trunk');
      const v = h.sim.nearTrunkVehicle(me)!;
      expect(Boolean(v && h.observe().screen?.id === 'trunk'), 'expected trunk screen to open behind owned sedan');
      const crateId = h.cheatGiveItem('cyber_stash')!;
      const bulkId = h.cheatGiveItem('vault_duffel')!;
      me.activeSlot = 0; // keep pistol active so crateId is a non-active slot
      h.screen('load', crateId);
      expect(v.trunkSlots.includes(crateId) && !me.slots.includes(crateId), 'specific non-active crate should move into trunk');
      h.screen('load', bulkId);
      expect(!v.trunkSlots.includes(bulkId) && me.slots.includes(bulkId), 'bulk item must be rejected in sedan trunk');
      h.screen('unload', crateId);
      expect(!v.trunkSlots.includes(crateId) && me.slots.includes(crateId), 'unload should return specific crate to hands');
    },
  },
  {
    name: 'item-screens (#648): hidden safe hides a specific non-active slot while keeping the gun equipped',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      h.sim.wakeAtBed();
      h.cheatCash(0, 0);
      const crateId = h.cheatGiveItem('cyber_stash')!;
      me.activeSlot = 0; // sidearm active
      const gunId = me.slots[0];
      h.cheatStation('hidden_safe');
      h.screen('hide_item', crateId);
      expect(
        h.sim.career.hiddenItems.some((i) => i.kind === 'cyber_stash')
          && !me.slots.includes(crateId)
          && me.slots[0] === gunId,
        'expected specific non-active crate moved to Hidden Safe while pistol stays in slot 0',
      );
    },
  },
  {
    name: 'item-screens (#648): fence sells one clicked item at a time without clearing other goods',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      me.slots[0] = null; // free a slot alongside sidearm if needed
      const c1 = h.cheatGiveItem('lab_sample')!;
      const c2 = h.cheatGiveItem('cyber_stash')!;
      const v1 = h.sim.items.find((i) => i.id === c1)!.value;
      const before = h.sim.career.cleanCash;
      h.cheatStation('fence');
      h.screen('sell', c1);
      expect(
        h.sim.career.cleanCash === before + v1 && !me.slots.includes(c1) && me.slots.includes(c2),
        `expected only ${c1} sold (+$${v1} Clean Cash), got delta=${h.sim.career.cleanCash - before}, c2Held=${me.slots.includes(c2)}`,
      );
    },
  },
  {
    name: 'item-screens (#648): 1986 naming matches art, bank and shed names are unique, and Darkweb stays',
    run: (h) => {
      expect(UTILITY_TOOL_SHOP.mask.label === 'Ski Mask [X]', `mask label: ${UTILITY_TOOL_SHOP.mask.label}`);
      const shown = [
        ...Object.values(ITEM_TEMPLATES).flatMap((t) => [t.label, t.shortLabel ?? '']),
        ...Object.values(UTILITY_TOOL_SHOP).flatMap((t) => [t.label, t.description]),
        ...h.sim.agents.map((a) => a.name),
        ...HARBOR_ASCII_BILLBOARDS.flatMap((b) => [b.headline, b.subline]),
      ];
      const bad = shown.filter((s) => /cyber|neural/i.test(s));
      expect(bad.length === 0, `unexpected cyberpunk strings: ${bad.join(' | ')}`);
      const names = new Set(h.sim.city.buildings.map((b) => b.name));
      expect(names.has('Salvage Shed 1') && names.has('Cay Shed 1'), 'shed complexes must have distinct unit names');
      expect(names.has('Harbor Credit Bank'), 'Harbor Credit Bank missing');
      expect(h.sim.city.heistNodes.find((n) => n.id === 'heist_bank_vault')?.name === 'Harbor Credit Bank Vault', 'bank vault name mismatch');
    },
  },
];
