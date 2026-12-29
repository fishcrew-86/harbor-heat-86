import { clockText, type BustReport } from '../sim/bustPenalty';
import { CAB_FARE } from '../sim/quickCab';
import type { SimSnapshot } from '../sim/simulation';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const usd = (n: number) => `$${n.toLocaleString()}`;
/** The last moment with this little time blinks */
const HURRY_SEC = 60;
const FADE_MS = 1100;

/** The rows of the bust card: what is gone, what you can still get back, what you kept */
export function bustRows(r: BustReport, leftSec: number | null): { tone: 'lost' | 'back' | 'kept' | 'info'; head: string; text: string }[] {
  const lost = [...(r.dirtyTaken > 0 ? [`${usd(r.dirtyTaken)} Dirty Cash`] : []), ...r.lost];
  const kept = [...(r.dirtyBefore > r.dirtyTaken ? [`${usd(r.dirtyBefore - r.dirtyTaken)} Dirty Cash`] : []), ...(r.kept ? [r.kept] : [])];
  return [
    { tone: 'lost', head: 'Lost for good', text: lost.join(', ') || 'Nothing' },
    ...(r.recoverable && leftSec !== null ? [{ tone: 'back' as const, head: `Get back · ${clockText(leftSec)}`, text: `${r.recoverable}. In a duffel near where you were caught. It's on your map.` }] : []),
    ...(kept.length ? [{ tone: 'kept' as const, head: 'You keep', text: kept.join(', ') }] : []),
    { tone: 'info', head: 'Fine', text: r.fine.replace(/^Fine /, '') },
    { tone: 'info', head: 'Now', text: r.after },
    ...(r.cab ? [{ tone: 'info' as const, head: 'Quick cab', text: `Waiting at the kerb. ${usd(CAB_FARE)} back into town.` }] : []),
  ];
}

/** The bust card, the clock on seized goods, and the short fade of a cab ride (#804) */
export class BustHud {
  private readonly root = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly chip = document.createElement('div');
  private readonly fade = document.createElement('div');
  private html = '';
  private chipHtml = '';
  private rides = 0;

  constructor(container: HTMLElement) {
    this.root.className = 'sr-hud bh-root';
    this.card.className = 'bh-card';
    this.chip.className = 'bh-chip';
    this.fade.className = 'bh-fade';
    this.root.append(this.fade, this.card, this.chip);
    const style = document.createElement('style');
    style.textContent = `
      .bh-root { position: absolute; inset: 0; pointer-events: none; z-index: 6; }
      .bh-card { position: absolute; top: 124px; left: 50%; transform: translateX(-50%); width: min(430px, 88vw); box-sizing: border-box; padding: 12px 16px 13px; background: rgba(14, 12, 22, 0.93); border: 1px solid rgba(255, 90, 110, 0.6); border-top: 4px solid var(--hh-red); border-radius: 5px; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.5); }
      .bh-title { font: 900 25px/1 var(--hh-display); letter-spacing: 0.07em; color: var(--hh-red); margin-bottom: 9px; }
      .bh-row { display: grid; grid-template-columns: 116px 1fr; gap: 10px; padding: 4px 0; font: 600 13px/1.35 var(--hh-ui); color: var(--hh-ink); }
      .bh-row b { font: 700 11.5px/1.5 var(--hh-ui); letter-spacing: 0.03em; color: var(--hh-dim); }
      .bh-lost b { color: #ff8a98; }
      .bh-kept b { color: var(--hh-mint); }
      .bh-back { margin: 3px -8px; padding: 6px 8px; background: rgba(87, 214, 255, 0.13); border-left: 3px solid var(--hh-cyan); }
      .bh-back b { color: var(--hh-cyan); }
      .bh-chip { position: absolute; top: 122px; left: 50%; transform: translateX(-50%); display: flex; gap: 9px; align-items: center; padding: 5px 11px; background: rgba(12, 14, 20, 0.84); border: 1px solid rgba(87, 214, 255, 0.5); border-radius: 4px; font: 700 12.5px/1 var(--hh-ui); color: var(--hh-ink); white-space: nowrap; }
      .bh-chip b { color: var(--hh-cyan); font-size: 15px; }
      .bh-chip.bh-hurry { border-color: var(--hh-red); }
      .bh-chip.bh-hurry b { color: var(--hh-red); }
      .bh-chip span { color: var(--hh-dim); }
      .bh-fade { position: absolute; inset: 0; background: #07060c; opacity: 0; }
      .bh-root [hidden] { display: none; }
    `;
    container.append(style, this.root);
  }

  update(snap: SimSnapshot, visible: boolean): void {
    const [bag] = snap.seizedGoods;
    const { bust } = snap;
    const mine = snap.seizedGoods.find((g) => g.mine);
    this.card.hidden = !visible || !bust || Boolean(snap.screen);
    if (bust) {
      const html = `<div class="bh-title">BUSTED</div>${bustRows(bust, mine ? mine.leftSec : null).map((r) =>
        `<div class="bh-row bh-${r.tone}"><b>${esc(r.head)}</b><div>${esc(r.text)}</div></div>`).join('')}`;
      if (html !== this.html) this.card.innerHTML = this.html = html;
    }
    this.chip.hidden = !visible || !bag || !this.card.hidden || Boolean(snap.screen);
    if (bag) {
      const html = `${bag.mine ? 'Seized goods' : `${esc(bag.name)}'s seized goods`} <b>${clockText(bag.leftSec)}</b><span>${Math.round(bag.away)} m</span>`;
      if (html !== this.chipHtml) this.chip.innerHTML = this.chipHtml = html;
      this.chip.classList.toggle('bh-hurry', bag.leftSec < HURRY_SEC);
    }
    if (snap.cabRides !== this.rides) {
      this.rides = snap.cabRides;
      this.fade.animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: FADE_MS });
    }
  }
}
