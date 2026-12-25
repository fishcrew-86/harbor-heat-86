import { ITEM_TEMPLATES, handLabel } from '../data/itemConfig';

export const handLabelScenarios: { name: string; run: () => void }[] = [{
  name: 'hand slots: long item names use their short form, and cash amounts and bag counts stay',
  run: () => {
    const is = (got: string, want: string) => { if (got !== want) throw new Error(`expected "${want}", got "${got}"`); };
    for (const kind of ['cyber_stash', 'lab_sample', 'vault_duffel', 'freight_pallet', 'smuggle_crate'] as const) {
      const { label, shortLabel } = ITEM_TEMPLATES[kind];
      is(handLabel({ kind, label }), shortLabel!);
    }
    is(handLabel({ kind: 'cash_dirty', label: ITEM_TEMPLATES.cash_dirty.label }), ITEM_TEMPLATES.cash_dirty.label);
    is(handLabel({ kind: 'cash_dirty', label: '$1,250 Dirty Cash' }), '$1,250 Dirty Cash');
    is(handLabel({ kind: 'garbage_bag', label: 'Community Service Bag (3/5)' }), 'Service Bag (3/5)');
    is(handLabel({ kind: 'moving_box', label: 'Moving Box' }), 'Moving Box');
  },
}];
