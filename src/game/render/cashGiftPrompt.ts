import type { CashPromptView } from '../sim/cashGifts';
import './cashGiftPrompt.css';

const usd = (n: number) => '$' + Math.floor(n).toLocaleString('en-US');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export type CashPromptAction = { kind: 'pick'; step: number } | { kind: 'dirty'; dirty: boolean } | { kind: 'give' } | { kind: 'close' };

/**
 * The small prompt [F] opens beside a friend with an empty hand (#778): pick an amount and Clean or Dirty, then [F] gives.
 * Keys only, so the mouse stays with the game; the sim owns what it says (sim/cashGifts.ts).
 */
export class CashGiftPromptUI {
  private readonly el: HTMLDivElement;
  private shown = '';
  private view: CashPromptView | null = null;

  constructor(parent: HTMLElement, private readonly onAction: (action: CashPromptAction) => void) {
    this.el = document.createElement('div');
    this.el.className = 'cg-prompt';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (!b || b.disabled) return;
      const [act, arg] = b.dataset.act!.split(':');
      if (act === 'pick') this.onAction({ kind: 'pick', step: Number(arg) });
      else if (act === 'dirty') this.onAction({ kind: 'dirty', dirty: arg === '1' });
      else if (act === 'give') this.onAction({ kind: 'give' });
    });
    parent.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.view !== null;
  }

  update(view: CashPromptView | null): void {
    this.view = view;
    const html = view ? body(view) : '';
    if (html === this.shown) return;
    this.shown = html;
    this.el.hidden = !view;
    this.el.innerHTML = html;
  }

  /** True when the key was the prompt's */
  key(code: string, repeat: boolean): boolean {
    const v = this.view;
    if (!v) return false;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      const step = Number(digit[1]) - 1;
      if (step < v.steps.length) this.onAction({ kind: 'pick', step });
    } else if (code === 'KeyC' || code === 'Tab') {
      if (!repeat) this.onAction({ kind: 'dirty', dirty: !v.dirty });
    } else if (code === 'KeyF' || code === 'Enter' || code === 'NumpadEnter') {
      if (!repeat) this.onAction({ kind: 'give' });
    } else if (code === 'Escape' || code === 'Backspace') {
      if (!repeat) this.onAction({ kind: 'close' });
    } else return false;
    return true;
  }
}

function body(v: CashPromptView): string {
  const amount = v.steps[v.step]?.amount ?? 0;
  const enough = v.steps[v.step]?.affordable ?? false;
  const kind = v.dirty ? 'Dirty' : 'Clean';
  const chips = v.steps.map((s, i) =>
    `<button data-act="pick:${i}" class="cg-amt${i === v.step ? ' is-on' : ''}${s.affordable ? '' : ' is-short'}"><kbd>${i + 1}</kbd>${s.all ? 'All' : usd(s.amount)}</button>`).join('');
  return `<div class="cg-card${v.dirty ? ' is-dirty' : ''}">
    <div class="cg-head"><span>GIVE CASH TO</span><b>${esc(v.friendName)}</b></div>
    <div class="cg-kind">
      <button data-act="dirty:0" class="cg-clean${v.dirty ? '' : ' is-on'}">CLEAN <b>${usd(v.clean)}</b></button>
      <button data-act="dirty:1" class="cg-dirty${v.dirty ? ' is-on' : ''}">DIRTY <b>${usd(v.dirtyCash)}</b></button>
    </div>
    <div class="cg-amts">${chips}</div>
    <button data-act="give" class="cg-give"${enough ? '' : ' disabled'}><kbd>F</kbd><span>${enough ? `Give ${usd(amount)} ${kind}` : `Not enough ${kind} Cash`}</span></button>
    <div class="cg-foot"><span><kbd>1</kbd>-<kbd>${v.steps.length}</kbd> Amount</span><span><kbd>C</kbd> Clean / Dirty</span><span><kbd>Esc</kbd> Cancel</span></div>
  </div>`;
}
