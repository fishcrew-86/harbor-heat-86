import { bankFrozen } from '../modes/economy';
import type { ScreenView } from '../sim/itemScreens';
import type { SimSnapshot } from '../sim/simulation';

/** The small pieces every item screen is built from (#542) */
export const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function btn(action: string, label: string, { key = '', cls = '', off = false }: { key?: string; cls?: string; off?: boolean } = {}): string {
  return `<button data-action="${action}" data-key="${esc(key)}" class="${cls}" ${off ? 'disabled' : ''}>${label}</button>`;
}

/** The screen's main action: the big button that [E] presses */
export function mainBtn({ main }: ScreenView): string {
  if (!main) return '';
  return btn(main.action, `<kbd>E</kbd><span>${esc(main.label)}${main.blocked ? `<small>${esc(main.blocked)}</small>` : ''}</span>`,
    { key: main.key, cls: 'is-main', off: !!main.blocked });
}

export const cashChips = ({ career: c }: SimSnapshot) =>
  `<div class="is-cash"><span class="is-clean">CLEAN <b data-cash="clean">${usd(c.cleanCash)}</b></span><span class="is-clean">${bankFrozen(c) ? 'BANK FROZEN' : 'BANK'} <b data-cash="bank">${usd(c.bankCash)}</b></span><span class="is-dirty">DIRTY <b data-cash="dirty">${usd(c.dirtyCash)}</b></span></div>`;
