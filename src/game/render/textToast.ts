import './firstSession.css';
import { hasNewText, TEXT_SENDER, textStage, textThread } from '../sim/welcomeTexts';
import { RACER, RACER_BODY } from '../sim/racerTexts';
import { townHours } from '../sim/simClock';
import type { CityConfig } from '../data/types';
import type { SimSnapshot } from '../sim/simulation';

const SHOW_SEC = 15;

/** A new text on the phone (#563): the whole message for a while, then a small reminder until it is read */
export class TextToast {
  private readonly el = document.createElement('div');
  private shown = '';
  private since = 0;
  private html = '';

  /** Sits under the objective card, above the event feed */
  constructor(hud: HTMLElement, private readonly city: CityConfig, private readonly onArrive: () => void) {
    this.el.className = 'fs-toast';
    hud.querySelector('.sr-log')!.before(this.el);
  }

  update(snap: SimSnapshot, nowSec: number, phoneOpen: boolean): void {
    const c = snap.career;
    const stage = hasNewText(c) ? `welcome${textStage(c)}` : c.racerText === 'new' ? 'racer' : '';
    if (stage !== this.shown) {
      this.shown = stage;
      this.since = nowSec;
      if (stage) this.onArrive();
    }
    const hidden = !stage || phoneOpen;
    if (this.el.hidden !== hidden) this.el.hidden = hidden; // setting it at all costs the page a style pass, every frame
    if (hidden) return;
    const short = nowSec - this.since > SHOW_SEC;
    const [sender, body] = stage === 'racer' ? [RACER, RACER_BODY.street] : [TEXT_SENDER, textThread(c, this.city, townHours(snap.townClock)).at(-1)!.body];
    const html = short
      ? '<b>New text</b><kbd>P</kbd>'
      : `<header><b>${sender}</b>${body.includes('Press P') ? '' : '<kbd>P</kbd>'}</header><p>${body.replace('Press P', 'Press <kbd>P</kbd>')}</p>`;
    if (html === this.html) return;
    this.html = html;
    this.el.innerHTML = html;
    this.el.classList.toggle('fs-toast-short', short);
  }
}
