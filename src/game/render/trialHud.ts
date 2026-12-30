import type { Medal, TrialCircuit } from '../data/timeTrials';
import type { CareerEconomyState } from '../data/types';
import { TRIAL_CIRCUITS } from '../data/timeTrials';
import { showValue, trialPay, type TrialView } from '../sim/timeTrials';

/** The clock, the gate count and the result of a time trial (#810), and its rows on the phone */

const NAME: Record<Medal, string> = { gold: 'GOLD', silver: 'SILVER', bronze: 'BRONZE' };
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const short = (c: TrialCircuit, value: number) => (c.kind === 'drift' ? Math.floor(value).toLocaleString('en-US') : showValue(c, value).replace(/\.00$/, ''));

/** −0.42 or +120, and whether that is better than your best run */
export function splitText(c: TrialCircuit, split: number): { text: string; good: boolean } {
  const drift = c.kind === 'drift';
  const size = drift ? Math.abs(Math.round(split)).toLocaleString('en-US') : Math.abs(split).toFixed(2);
  return { text: `${split < 0 ? '−' : '+'}${size}`, good: drift ? split >= 0 : split <= 0 };
}

export function trialRows(career: CareerEconomyState, day: number): string {
  return `<header><small>TIME TRIALS · ANY CAR</small></header>${TRIAL_CIRCUITS.map((c) => {
    const mine = career.trials?.[c.id];
    const left = trialPay(c, 'gold', mine, day);
    return `<button class="bp-load"${left ? '' : ' style="opacity:.6"'} data-action="trial-pin-${c.id}"><b>${c.name}</b><strong>${left ? `up to ${money(left)}` : 'Paid today'}</strong>
      <span>${mine?.best === undefined ? (c.kind === 'drift' ? 'Drift for points' : 'Beat the clock') : `Best ${short(c, mine.best)}${mine.medal ? ` · ${mine.medal}` : ''}`}</span><em>gold ${short(c, c.medals.gold)}${c.kind === 'drift' ? ' points' : ''}</em></button>`;
  }).join('')}<p>Tap one to pin its start line. Stop there and wait for the lights.</p>`;
}

export function createTrialHud(parent: HTMLElement) {
  const root = document.createElement('div');
  root.className = 'sr-hud tt-hud';
  const style = document.createElement('style');
  style.textContent = `
    .tt-hud { position: absolute; inset: 0; pointer-events: none; font-family: var(--hh-label); color: var(--hh-ink); }
    .tt-hud [hidden] { display: none !important; }
    .tt-clock { position: absolute; left: 50%; top: 122px; transform: translateX(-50%); display: grid; grid-template-columns: auto auto auto; align-items: center; column-gap: 16px; padding: 6px 16px 7px; background: var(--hh-panel); border-bottom: 4px solid var(--tt, var(--hh-cyan)); }
    .tt-clock b { min-width: 118px; text-align: center; font: 800 34px/1 var(--hh-label); font-variant-numeric: tabular-nums; }
    .tt-clock b small { display: block; margin-top: 3px; font: 700 12px/1 var(--hh-label); letter-spacing: 0.04em; }
    .tt-clock span { font: 700 14px/1.15 var(--hh-label); color: var(--hh-dim); text-align: center; }
    .tt-clock span i { display: block; font-style: normal; color: var(--hh-ink); font-size: 17px; font-variant-numeric: tabular-nums; }
    .tt-split { position: absolute; left: 50%; top: 186px; transform: translateX(-50%); padding: 3px 12px 4px; font: 800 22px/1.1 var(--hh-label); font-variant-numeric: tabular-nums; background: #1f7a4d; color: #fff; }
    .tt-split.is-behind { background: #a8322f; }
    .tt-count { position: absolute; left: 50%; top: 42%; transform: translateX(-50%); text-align: center; font: 800 92px/1 var(--hh-label); text-shadow: 0 4px 0 #0009; }
    .tt-count small { display: block; margin-top: 6px; font: 700 18px/1.2 var(--hh-label); }
    .tt-done { position: absolute; left: 50%; top: 40%; transform: translateX(-50%); min-width: 230px; padding: 11px 24px 12px; text-align: center; background: var(--hh-panel); border-top: 6px solid var(--tt, var(--hh-dim)); }
    .tt-done h3 { margin: 0; font: 800 17px/1.1 var(--hh-label); letter-spacing: 0.06em; color: var(--tt, var(--hh-dim)); }
    .tt-done strong { display: block; margin: 6px 0 4px; font: 800 36px/1 var(--hh-label); font-variant-numeric: tabular-nums; }
    .tt-done p { margin: 3px 0 0; font: 700 16px/1.25 var(--hh-label); }
    .tt-gold { --tt: #ffd23f; } .tt-silver { --tt: #cfd8de; } .tt-bronze { --tt: #d98a4b; }`;
  root.innerHTML = `<div class="tt-clock" hidden><span>GATE<i data-gate></i></span><b data-now></b><span data-aim></span></div>
    <div class="tt-split" hidden></div><div class="tt-count" hidden></div><div class="tt-done" hidden></div>`;
  parent.append(style, root);
  const find = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const [clock, split, count, done] = ['.tt-clock', '.tt-split', '.tt-count', '.tt-done'].map((q) => find(q));
  const [gate, now, aim] = ['[data-gate]', '[data-now]', '[data-aim]'].map((q) => find(q));
  const put = (el: HTMLElement, html: string) => { if (el.dataset.shown !== html) el.innerHTML = el.dataset.shown = html; };
  return {
    sync(t: TrialView | null, visible: boolean): void {
      const live = visible ? t : null, c = live?.circuit, r = live?.result ?? null;
      const starting = live?.stage === 'run' && live.sec < 0.9;
      clock.hidden = live?.stage !== 'run' || Boolean(starting);
      count.hidden = live?.stage !== 'count' && !starting;
      done.hidden = !r;
      const gap = live?.stage === 'run' && live.split !== null ? splitText(c!, live.split) : null;
      split.hidden = !gap;
      if (gap) {
        put(split, gap.text);
        split.classList.toggle('is-behind', !gap.good);
      }
      if (!live || !c) return;
      if (!count.hidden) put(count, starting ? 'GO!' : `${Math.ceil(live.countSec)}<small>${c.kind === 'drift' ? 'Slide through the corners: handbrake and steer' : `${c.gates.length * c.laps} gates against the clock`}</small>`);
      if (!clock.hidden) {
        put(gate, `${live.passed + 1}/${live.total}`);
        // tenths while driving: hundredths only flicker
        put(now, c.kind === 'drift' ? `${live.points.toLocaleString('en-US')}<small>DRIFT POINTS</small>` : showValue(c, live.sec).slice(0, -1));
        const left = Math.max(0, Math.ceil(c.limitSec - live.sec));
        clock.className = `tt-clock${live.medal ? ` tt-${live.medal}` : ''}`;
        put(aim, `${live.medal ? NAME[live.medal] : 'NO MEDAL'}<i>${live.medal ? short(c, c.medals[live.medal]) : '&nbsp;'}</i>${c.kind === 'drift' ? `${left}s left` : ''}`);
      }
      if (r) {
        done.className = `tt-done${r.medal ? ` tt-${r.medal}` : ''}`;
        put(done, r.value === null ? `<h3>${c.name.toUpperCase()}</h3><p>${r.why}</p>`
          : `<h3>${r.medal ? `${NAME[r.medal]} MEDAL` : 'NO MEDAL'}</h3><strong>${short(c, r.value)}</strong>
            ${r.record ? `<p>${r.previous === undefined ? 'First run' : `New best: ${splitText(c, r.value - r.previous).text}`}</p>` : `<p>Your best: ${short(c, live.best!)}</p>`}
            ${r.pay ? '' : r.medal ? '<p>Paid already today</p>' : `<p>Bronze: ${short(c, c.medals.bronze)}</p>`}`);
      }
    },
    dispose(): void { root.remove(); style.remove(); },
  };
}
