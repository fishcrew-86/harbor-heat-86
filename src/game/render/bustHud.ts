import { clockText, type BustReport } from '../sim/bustPenalty';
import { SERVICE_LITTER, type CustodyView } from '../sim/custody';
import type { SimSnapshot } from '../sim/simulation';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const usd = (n: number) => `$${n.toLocaleString()}`;
/** The last moment with this little time blinks */
const HURRY_SEC = 60;
const FADE_MS = 1100;

/** The rows of the bust card: what is gone, what you can still get back, what you kept */
export function bustRows(r: BustReport, leftSec: number | null): { tone: 'lost' | 'back' | 'kept' | 'info'; head: string; text: string }[] {
  const lost = [...(r.dirtyTaken > 0 ? [`All ${usd(r.dirtyTaken)} of your Dirty Cash`] : []), ...r.lost];
  return [
    { tone: 'lost', head: 'Lost for good', text: lost.join(', ') || 'Nothing' },
    ...(r.recoverable && leftSec !== null ? [{ tone: 'back' as const, head: `Get back · ${clockText(leftSec)}`, text: `${r.recoverable}. In a duffel near where you were caught. It's on your map.` }] : []),
    ...(r.kept ? [{ tone: 'kept' as const, head: 'You keep', text: r.kept }] : []),
    ...(r.car ? [{ tone: 'info' as const, head: 'Your car', text: r.car }] : []),
  ];
}

/** The third way out: friends in town can come and break the door open */
function crewOption({ crew, waiting, atDoor }: Extract<CustodyView, { stage: 'cell' }>): string {
  if (!crew.length) return '<section class="bh-opt bh-off"><strong>Wait for your crew</strong><i>Nobody from your crew is free to come.</i></section>';
  const who = esc(crew.join(' or '));
  if (atDoor) return `<section class="bh-opt bh-on"><strong>${esc(atDoor)} is at your door</strong>Sit tight. When it opens, run: you'll both be wanted.</section>`;
  if (waiting) return `<section class="bh-opt bh-on"><strong>Waiting for your crew</strong>${who} got your call. You can still take another way out.</section>`;
  return `<section class="bh-opt"><strong><kbd>F</kbd>Wait for your crew</strong>Call ${who} to break you out. No bond and no service, but you'll both be wanted.</section>`;
}

/** The bust card, the clock on seized goods, and the short fade of a cab ride (#804) */
export class BustHud {
  private readonly root = document.createElement('div');
  private readonly card = document.createElement('div');
  private readonly chips = document.createElement('div');
  private readonly chip = document.createElement('div');
  private readonly service = document.createElement('div');
  private readonly choice = document.createElement('div');
  private readonly fade = document.createElement('div');
  private html = '';
  private chipHtml = '';
  private serviceHtml = '';
  private choiceHtml = '';
  private rides = 0;

  constructor(container: HTMLElement) {
    this.root.className = 'sr-hud bh-root';
    this.card.className = 'bh-card';
    this.chips.className = 'bh-chips';
    this.chip.className = 'bh-chip';
    this.service.className = 'bh-chip bh-service';
    this.choice.className = 'bh-choice';
    this.chips.append(this.chip, this.service);
    this.fade.className = 'bh-fade';
    this.root.append(this.fade, this.card, this.chips, this.choice);
    const style = document.createElement('style');
    style.textContent = `
      .bh-root { position: absolute; inset: 0; pointer-events: none; z-index: 6; }
      .bh-card { position: absolute; top: 172px; right: 12px; width: min(372px, 88vw); box-sizing: border-box; padding: 12px 16px 13px; background: rgba(14, 12, 22, 0.93); border: 1px solid rgba(255, 90, 110, 0.6); border-top: 4px solid var(--hh-red); border-radius: 5px; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.5); }
      .bh-title { font: 900 25px/1 var(--hh-display); letter-spacing: 0.07em; color: var(--hh-red); margin-bottom: 9px; }
      .bh-row { display: grid; grid-template-columns: 104px 1fr; gap: 10px; padding: 4px 0; font: 600 13px/1.35 var(--hh-ui); color: var(--hh-ink); }
      .bh-row b { font: 700 11.5px/1.5 var(--hh-ui); letter-spacing: 0.03em; color: var(--hh-dim); }
      .bh-lost b { color: #ff8a98; }
      .bh-kept b { color: var(--hh-mint); }
      .bh-back { margin: 3px -8px; padding: 6px 8px; background: rgba(87, 214, 255, 0.13); border-left: 3px solid var(--hh-cyan); }
      .bh-back b { color: var(--hh-cyan); }
      .bh-chips { position: absolute; top: 122px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .bh-chip { display: flex; gap: 9px; align-items: center; padding: 5px 11px; background: rgba(12, 14, 20, 0.84); border: 1px solid rgba(87, 214, 255, 0.5); border-radius: 4px; font: 700 12.5px/1 var(--hh-ui); color: var(--hh-ink); white-space: nowrap; }
      .bh-chip b { color: var(--hh-cyan); font-size: 15px; }
      .bh-chip.bh-hurry { border-color: var(--hh-red); }
      .bh-chip.bh-hurry b { color: var(--hh-red); }
      .bh-chip span { color: var(--hh-dim); }
      .bh-service { border-color: rgba(143, 209, 138, 0.65); }
      .bh-service b { color: var(--hh-mint); }
      .bh-choice { position: absolute; bottom: 64px; left: 50%; transform: translateX(-50%); width: min(820px, 94vw); box-sizing: border-box; padding: 13px 16px 14px; background: rgba(14, 12, 22, 0.93); border: 1px solid rgba(255, 209, 91, 0.5); border-top: 4px solid var(--hh-gold, #ffd15b); border-radius: 5px; box-shadow: 0 8px 26px rgba(0, 0, 0, 0.5); }
      .bh-choice h3 { margin: 0 0 9px; font: 800 17px/1.1 var(--hh-display); letter-spacing: 0.06em; color: #ffd15b; }
      .bh-choice div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
      .bh-opt.bh-on { background: rgba(255, 209, 91, 0.14); box-shadow: inset 0 0 0 1px rgba(255, 209, 91, 0.6); }
      .bh-opt { padding: 9px 11px; background: rgba(255, 255, 255, 0.07); border-radius: 4px; font: 600 12.5px/1.4 var(--hh-ui); color: var(--hh-dim); }
      .bh-opt strong { display: block; margin-bottom: 4px; font: 700 15px/1.25 var(--hh-ui); color: var(--hh-ink); }
      .bh-opt kbd { margin-right: 6px; }
      .bh-opt.bh-off { opacity: 0.62; }
      .bh-opt.bh-off strong { color: var(--hh-dim); }
      .bh-opt i { font-style: normal; color: #ff8a98; }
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
    const { custody } = snap;
    this.service.hidden = !visible || custody?.stage !== 'service' || Boolean(snap.screen);
    if (custody?.stage === 'service') {
      const next = custody.bin ? `Bag full: drop it in a bin <b>${Math.round(custody.bin.away)} m</b>` : `Community service <b>${custody.picked}/${custody.needed}</b> litter found`;
      const html = `${next}<span>Vehicle keys and Bank frozen until done</span>`;
      if (html !== this.serviceHtml) this.service.innerHTML = this.serviceHtml = html;
    }
    this.choice.hidden = !visible || custody?.stage !== 'cell' || Boolean(snap.screen);
    if (custody?.stage === 'cell') {
      const have = `you have ${usd(custody.wallet)} on you${custody.frozen ? '. Your Bank is frozen' : ` and ${usd(custody.bank)} in the Bank`}`;
      const html = `<h3>HOW DO YOU WANT OUT?</h3><div>
        <section class="bh-opt${custody.canPay ? '' : ' bh-off'}"><strong>${custody.canPay ? '<kbd>E</kbd>' : ''}Pay bond ${usd(custody.bond)}</strong>${custody.canPay
          ? `Walk out now: ${have}.` : `<i>Not enough: ${have}.</i>`}</section>
        <section class="bh-opt"><strong><kbd>G</kbd>Community service</strong>Find ${SERVICE_LITTER} pieces of litter in the streets and bin them. Friends can help. Your vehicle keys and Bank are frozen until it's done.</section>
        ${crewOption(custody)}</div>`;
      if (html !== this.choiceHtml) this.choice.innerHTML = this.choiceHtml = html;
    }
    if (snap.cabRides !== this.rides) {
      this.rides = snap.cabRides;
      this.fade.animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: FADE_MS });
    }
  }
}
