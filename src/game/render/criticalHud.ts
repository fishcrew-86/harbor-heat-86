import { HOSPITAL_BILL } from '../sim/hospital';
import { CRITICAL, type CriticalEnd, type CriticalView } from '../sim/critical';

const ENDS: Record<CriticalEnd, string> = {
  bust: 'the police arrest you',
  hospital: `you wake at the hospital with a $${HOSPITAL_BILL} bill`,
  free: 'you wake at the hospital, with no bill',
};

/** What you see while you lie critically injured (#47): red closing in, how long you have, and the officer's cuffs going on */
export class CriticalHud {
  private readonly root = document.createElement('div');
  private readonly title: HTMLElement;
  private readonly left: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly note: HTMLElement;

  constructor(overlayRoot: HTMLElement) {
    this.root.className = 'hh-critical';
    this.root.innerHTML = '<div class="hh-cr-card"><strong></strong><b></b><div class="hh-cr-bar"><i></i></div><span></span></div>';
    this.title = this.root.querySelector('strong')!;
    this.left = this.root.querySelector('b')!;
    this.bar = this.root.querySelector('i')!;
    this.note = this.root.querySelector('span')!;
    const style = document.createElement('style');
    style.textContent = `
      .hh-critical { position: absolute; inset: 0; pointer-events: none; z-index: 5; display: none; background: radial-gradient(ellipse at center, transparent 60%, rgba(150,8,16,0.42) 100%); }
      .hh-cr-card { position: absolute; left: 50%; top: 158px; transform: translateX(-50%); width: 320px; box-sizing: border-box; padding: 10px 16px 12px; text-align: center; color: #fff7e6; background: rgba(18,12,20,0.86); border: 1px solid rgba(255,90,90,0.55); border-radius: 8px; font: 600 14px/1.35 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', sans-serif; }
      .hh-cr-card strong { display: block; font-size: 17px; letter-spacing: 0.08em; color: #ff7b7b; }
      .hh-cr-card b { display: block; font-size: 30px; line-height: 1.15; font-variant-numeric: tabular-nums; }
      .hh-cr-bar { height: 7px; margin: 4px 0 8px; border-radius: 4px; background: rgba(255,247,230,0.2); overflow: hidden; }
      .hh-cr-bar i { display: block; height: 100%; background: #ff5a5a; }
      .hh-critical.hh-cr-cuffs .hh-cr-card { border-color: #6fb1ff; }
      .hh-critical.hh-cr-cuffs .hh-cr-card strong { color: #9ccbff; }
      .hh-critical.hh-cr-cuffs .hh-cr-bar i { background: #6fb1ff; }
      .hh-cr-card span { display: block; }
      .hh-cr-card span[hidden] { display: none; }
      .hh-cr-card:has(span[hidden]) .hh-cr-bar { margin-bottom: 0; }
    `;
    overlayRoot.append(style, this.root);
  }

  /** Every frame; null when you're not critical. `friends`: someone is there to help. */
  update(c: CriticalView | null, friends: boolean): void {
    this.root.style.display = c ? 'block' : 'none';
    if (!c) return;
    const cuffed = c.cuffs !== null;
    this.root.classList.toggle('hh-cr-cuffs', cuffed);
    const set = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    set(this.title, cuffed ? 'BEING CUFFED' : 'CRITICALLY INJURED');
    set(this.left, `${Math.ceil(cuffed ? Math.min(c.left, (1 - c.cuffs!) * CRITICAL.cuffSec) : c.left)}s`);
    this.bar.style.width = `${((cuffed ? c.cuffs! : c.part) * 100).toFixed(1)}%`;
    this.note.hidden = !cuffed; // lying there, the title and the clock say enough
    set(this.note, friends ? `A friend can help you up. If nobody does, ${ENDS[c.end]}.` : `When time runs out, ${ENDS[c.end]}.`);
  }
}
