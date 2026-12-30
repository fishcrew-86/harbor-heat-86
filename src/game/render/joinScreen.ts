import './firstSession.css';
import { FIRST_CONTROLS } from '../data/controls';
import { cleanCode, cleanName, hasPlayed, NAME_MAX, NO_NAME, saveName, savedName } from '../modes/joining';
import { keycaps } from './keycaps';

/** What the card says when this garage is, or was, open in another tab (#574) */
const NOTICES = {
  taken: { title: 'Already open in another tab', body: 'If you play here, the other tab saves and stops. You keep your money and progress.', button: 'Play here instead' },
  moved: { title: 'Your game moved to another tab', body: 'You can close this tab. If you bring the game back, the other tab saves and stops. You keep your money and progress.', button: 'Bring it back here' },
};

/**
 * What you see before you spawn (#563). It is on screen before the game code loads, and nothing here moves by script,
 * so it keeps looking alive while the browser is busy building the town.
 */
export class JoinScreen {
  private readonly root = document.createElement('div');
  private readonly input: HTMLInputElement;
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLElement;
  /** Set once the town is ready */
  private enter: ((name: string) => void) | null = null;
  private readonly code: HTMLInputElement;
  private readonly codeRow: HTMLElement;
  private readonly startLabel: string;
  /** On a crew server: tries the typed code */
  private knock: (() => void) | null = null;
  /** Start was pressed before the town was ready */
  private waiting = false;
  /** Set while the card asks about another tab */
  private answered: (() => void) | null = null;

  constructor(host: HTMLElement) {
    const back = hasPlayed();
    const name = savedName();
    this.startLabel = `${back ? 'Keep playing' : 'Start'} <kbd>Enter</kbd>`;
    this.root.className = 'fs-join';
    this.root.innerHTML = `
      ${SCENE}
      <div class="fs-join-col">
        <h1 class="fs-logo"><span>HARBOR</span><span>HEAT <i>’86</i></span></h1>
        <form class="fs-join-card">
          <div class="fs-notice" role="alert"></div>
          <label for="fs-name">Your name</label>
          <input id="fs-name" maxlength="${NAME_MAX}" placeholder="${NO_NAME}" aria-describedby="fs-no-name" autocomplete="off" spellcheck="false">
          <p id="fs-no-name" class="fs-hint">Leave it empty and you’ll be called ${NO_NAME}.</p>
          <div class="fs-code" hidden>
            <label for="fs-code">Crew code</label>
            <input id="fs-code" maxlength="12" aria-describedby="fs-code-hint" autocomplete="off" autocapitalize="characters" spellcheck="false">
            <p id="fs-code-hint" class="fs-hint">Ask the friend who runs your town.</p>
          </div>
          <button type="submit" class="fs-start">${this.startLabel}</button>
          <p class="fs-status" role="status">Building Harbor City…</p>
          <div class="fs-bar"><i></i></div>
        </form>
      </div>
      <dl class="fs-first">${FIRST_CONTROLS.map((c) => `<div><dt>${keycaps(c.keys)}</dt><dd>${c.does}</dd></div>`).join('')}</dl>`;
    this.input = this.root.querySelector('#fs-name')!;
    this.code = this.root.querySelector('#fs-code')!;
    this.codeRow = this.root.querySelector('.fs-code')!;
    this.button = this.root.querySelector('button')!;
    this.status = this.root.querySelector('.fs-status')!;
    this.input.value = name;
    this.root.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.answered) {
        this.root.classList.remove('fs-moving');
        this.start();
        this.answered();
        this.answered = null;
      } else if (this.knock) {
        this.waiting = true;
        this.knock();
      } else this.start();
    });
    host.appendChild(this.root);
    // One key gets a returning player in; a new one can type a name first
    (back && name ? this.button : this.input).focus();
  }

  /**
   * This address has a crew server, so nobody gets in without the crew's code. Tries `known` at once; `join` throws with
   * a sentence for the player when it doesn't work. The town is only built after that, because the server picks your bay.
   */
  joinCrew<T>(known: string, join: (code: string, name: string) => Promise<T>): Promise<T> {
    this.codeRow.hidden = false;
    this.code.value = known;
    return new Promise((resolve) => {
      let busy = false;
      const ask = (message: string) => {
        this.waiting = false;
        this.code.disabled = this.button.disabled = false;
        this.button.innerHTML = this.startLabel;
        this.root.classList.add('fs-asking');
        this.status.textContent = message;
      };
      this.knock = () => {
        const code = cleanCode(this.code.value);
        if (busy) return;
        if (code.length < 4) {
          ask('Type your crew code to join.');
          this.code.focus();
          return;
        }
        busy = true;
        this.code.value = code;
        this.code.disabled = true;
        this.root.classList.remove('fs-asking');
        this.status.textContent = 'Joining your crew…';
        join(code, cleanName(this.input.value) || NO_NAME).then((joined) => {
          this.knock = null;
          this.codeRow.hidden = true;
          this.status.textContent = 'You’re in. Building Harbor City…';
          if (this.waiting) this.go();
          resolve(joined);
        }, (error: Error) => {
          busy = false;
          ask(error.message);
          this.code.focus();
          this.code.select();
        });
      };
      if (known) this.knock();
      else ask('Type your crew code to join.');
    });
  }

  /** How much of the town's models has arrived, 0 to 1 */
  loading(share: number): void {
    if (this.knock) return; // the line is about your crew code
    this.status.textContent = share < 1 ? `Loading Harbor City… ${Math.round(share * 100)}%` : 'Building Harbor City…';
  }

  /** The town is ready: `enter` runs on Start, at once if it was already pressed */
  ready(enter: (name: string) => void): void {
    this.enter = enter;
    this.root.classList.add('fs-ready');
    this.status.textContent = 'Harbor City is ready.';
    this.go();
  }

  /** Go in as soon as the town is ready */
  start(): void {
    this.waiting = true;
    this.go();
  }

  /** Swaps the name card for a notice, until the player presses its button (#574) */
  ask(notice: keyof typeof NOTICES): Promise<void> {
    const { title, body, button } = NOTICES[notice];
    this.waiting = this.button.disabled = this.input.disabled = false;
    this.root.querySelector('.fs-notice')!.innerHTML = `<h2>${title}</h2><p>${body}</p>`;
    this.button.innerHTML = `${button} <kbd>Enter</kbd>`;
    this.root.classList.add('fs-moving');
    this.button.focus();
    return new Promise((done) => { this.answered = done; });
  }

  close(): void {
    this.root.remove();
  }

  fail(message = 'The game could not start. Reload the page, or try another browser.'): void {
    this.root.classList.remove('fs-asking', 'fs-moving');
    this.root.classList.add('fs-failed');
    this.button.disabled = true;
    this.status.textContent = message;
  }

  private go(): void {
    if (!this.waiting) return;
    if (!this.enter) {
      this.button.disabled = this.input.disabled = true;
      this.button.textContent = 'Almost there…';
      return;
    }
    const name = cleanName(this.input.value);
    saveName(name);
    this.root.remove();
    this.enter(name || NO_NAME);
    this.enter = null;
  }
}

/** The game stopped for a reason a reload can fix, such as playing on in another tab */
export function showEnded(host: HTMLElement, message: string): void {
  const root = document.createElement('div');
  root.className = 'fs-join fs-ready';
  root.innerHTML = `
    ${SCENE}
    <div class="fs-join-col">
      <h1 class="fs-logo"><span>HARBOR</span><span>HEAT <i>’86</i></span></h1>
      <form class="fs-join-card">
        <p class="fs-status" role="alert"></p>
        <button type="submit" class="fs-start">Play here <kbd>Enter</kbd></button>
      </form>
    </div>`;
  root.querySelector('.fs-status')!.textContent = message;
  root.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    window.location.reload();
  });
  host.appendChild(root);
  root.querySelector('button')!.focus();
}

/** Windows lit at dusk: a fixed pattern, so the skyline is the same every time */
const tower = (x: number, w: number, h: number, seed: number): string => {
  const top = 520 - h;
  let lit = '';
  for (let row = 0; row * 16 < h - 26; row++) {
    for (let col = 0; col * 13 < w - 16; col++) {
      if ((row * 7 + col * 13 + seed * 5 + row * col) % 5 < 2) lit += `M${x + 8 + col * 13} ${top + 12 + row * 16}h6v7h-6z`;
    }
  }
  return `<path fill="#1d0f35" d="M${x} ${top}h${w}v${h}h${-w}z"/><path fill="${seed % 3 ? '#ffc56b' : '#7de8ff'}" opacity=".8" d="${lit}"/>`;
};

const crane = (x: number, s: number): string =>
  `<g transform="translate(${x} 520) scale(${s})" fill="none" stroke="#150a28" stroke-width="7"><path d="M0 0L14 -150H74L88 0M7 -75H81M14 -150L81 -75M74 -150L7 -75M-120 -150H150M44 -150V-215L-112 -152M44 -215L146 -152"/><path stroke-width="3" d="M-86 -147V-84"/><path fill="#c2385f" stroke="none" d="M-108 -84h44v20h-44z"/></g>`;

const SCENE = `<svg class="fs-scene" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="fs-sky" x2="0" y2="1"><stop stop-color="#170a33"/><stop offset=".42" stop-color="#5a1c6e"/><stop offset=".72" stop-color="#e0457d"/><stop offset="1" stop-color="#ffae5c"/></linearGradient>
    <linearGradient id="fs-sun" x2="0" y2="1"><stop stop-color="#fff0a3"/><stop offset=".5" stop-color="#ffb04f"/><stop offset="1" stop-color="#ff4f8f"/></linearGradient>
    <linearGradient id="fs-sea" x2="0" y2="1"><stop stop-color="#a83a72"/><stop offset=".35" stop-color="#4a1c62"/><stop offset="1" stop-color="#12082a"/></linearGradient>
    <mask id="fs-cut"><path fill="#fff" d="M0 0h1280v720H0z"/><path d="M600 392h480v5H600zM600 418h480v8H600zM600 446h480v11H600zM600 476h480v14H600z"/></mask>
  </defs>
  <path fill="url(#fs-sky)" d="M0 0h1280v522H0z"/>
  <circle cx="850" cy="370" r="172" fill="url(#fs-sun)" mask="url(#fs-cut)"/>
  ${[[0, 70, 120, 1], [64, 92, 176, 2], [150, 60, 132, 3], [206, 110, 214, 4], [310, 74, 150, 5], [378, 96, 100, 7], [470, 62, 168, 8], [528, 100, 92, 3], [1042, 66, 128, 2], [1100, 98, 226, 5], [1190, 96, 158, 6]].map(([x, w, h, seed]) => tower(x, w, h, seed)).join('')}
  ${crane(700, 0.86)}${crane(960, 1.05)}
  <path fill="#150a28" d="M0 512h1280v10H0z"/>
  <path fill="url(#fs-sea)" d="M0 520h1280v200H0z"/>
  <g class="fs-glint" fill="#ffb86b"><path opacity=".75" d="M716 532h268v4H716zM742 550h216v4H742zM700 570h290v4H700z"/><path opacity=".5" d="M760 592h186v5H760zM724 618h250v5H724zM776 648h160v6H776z"/></g>
</svg>`;
