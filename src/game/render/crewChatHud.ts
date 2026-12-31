import * as THREE from 'three';
import { CALLS, CALL_TEXT, CREW_SAY_MAX, PING_SEC, type CrewCall, type CrewLine, type CrewPing } from '../sim/crewChat';

/** How long the quick-call row waits for a pick before it closes by itself (s) */
const CALLS_OPEN_SEC = 5;
/** A ping fades over its last stretch (s) */
const PING_FADE_SEC = 1.5;
/** Chat lines stay under the box this long once it closes (s) */
const LINE_SHOW_SEC = 8;

const CALL_ICON: Record<CrewCall, string> = { here: '\u25BC', danger: '!', ride: '\u00BB' };
/** Each call's colour: none is the player's own cyan arrow on the map */
export const CALL_TINT: Record<CrewCall, string> = { here: '#ffffff', danger: '#ff5a6e', ride: '#ffd23f' };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Where a world point is on screen. Behind the camera or off the edge, it is pulled to the edge and `edge` is set. */
export function screenSpot(p: THREE.Vector3, camera: THREE.Camera, width: number, height: number, inset: number): { x: number; y: number; edge: boolean } {
  const v = p.clone().project(camera);
  let x = v.x, y = v.y;
  const behind = v.z > 1;
  if (behind) { x = -x; y = -y; }
  const lim = (n: number) => Math.max(Math.abs(n), 1e-6);
  const fx = 1 - (inset * 2) / width, fy = 1 - (inset * 2) / height;
  let edge = behind || Math.abs(x) > fx || Math.abs(y) > fy;
  if (edge) {
    // behind: push it right out to the edge
    const k = Math.min(fx / lim(x), fy / lim(y));
    if (behind || k < 1) { x *= k; y *= k; } else edge = false;
  }
  return { x: (x + 1) / 2 * width, y: (1 - y) / 2 * height, edge };
}

/**
 * The crew chat box ([Enter]), the quick-call row ([Y]), and friends' calls on screen at the spot they pinged (#760).
 * The calls are on the corner map too, drawn by gpsMinimap.ts. While the box has the keyboard, keys type, nothing else.
 */
export class CrewChatHud {
  readonly root = document.createElement('div');
  private readonly box = document.createElement('div');
  private readonly history = document.createElement('div');
  private readonly input = document.createElement('input');
  private readonly count = document.createElement('span');
  private readonly calls = document.createElement('div');
  private readonly marks: HTMLDivElement[] = [];
  private callsLeft = 0;
  private typing = false;
  private historyHtml = '';
  private readonly spot = new THREE.Vector3();

  constructor(container: HTMLElement, private readonly onSay: (text: string) => void, private readonly onClose: () => void) {
    this.root.className = 'cc-root';
    this.box.className = 'cc-box';
    this.box.hidden = true;
    this.history.className = 'cc-history';
    const row = document.createElement('div');
    row.className = 'cc-row';
    const label = document.createElement('span');
    label.className = 'cc-label';
    label.textContent = 'CREW';
    this.input.className = 'cc-input';
    this.input.maxLength = CREW_SAY_MAX;
    this.input.placeholder = 'Say something to your crew';
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';
    this.count.className = 'cc-count';
    row.append(label, this.input, this.count);
    const hint = document.createElement('div');
    hint.className = 'cc-hint';
    hint.innerHTML = '<span><kbd>Enter</kbd> Send</span><span><kbd>Esc</kbd> Close</span>';
    this.box.append(this.history, row, hint);
    this.calls.className = 'cc-calls';
    this.calls.hidden = true;
    this.calls.innerHTML = `<span class="cc-calls-title">Ping where you look</span>${CALLS.map((c, i) =>
      `<span class="cc-call" style="--tint:${CALL_TINT[c]}"><b>${i + 1}</b>${esc(CALL_TEXT[c])}</span>`).join('')}<span class="cc-calls-x"><b>Y</b>Cancel</span>`;
    this.root.append(this.box, this.calls);
    container.appendChild(this.root);

    this.input.addEventListener('input', () => this.recount());
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        const text = this.input.value;
        this.close();
        if (text.trim()) this.onSay(text);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    // clicking back into the game leaves the box: it must not keep the keyboard
    this.input.addEventListener('blur', () => this.close());
    injectStyle();
  }

  get isOpen(): boolean {
    return this.typing;
  }

  get callsOpen(): boolean {
    return !this.calls.hidden;
  }

  open(): void {
    this.toggleCalls(false);
    this.typing = true;
    this.box.hidden = false;
    this.box.classList.remove('cc-box-idle');
    this.input.value = '';
    this.recount();
    this.input.focus();
  }

  close(): void {
    if (!this.typing) return;
    this.typing = false;
    this.box.classList.add('cc-box-idle');
    this.input.blur();
    this.onClose();
  }

  /** Types into the box, for captures */
  type(text: string): void {
    this.input.value = text.slice(0, CREW_SAY_MAX);
    this.recount();
  }

  toggleCalls(open = this.calls.hidden): void {
    this.calls.hidden = !open;
    this.callsLeft = open ? CALLS_OPEN_SEC : 0;
  }

  /** A key while the quick-call row is up: the call it picks, or null. Y and Esc close it. */
  callKey(code: string): CrewCall | 'close' | null {
    if (this.calls.hidden) return null;
    const pick = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    const call = pick ? CALLS[Number(pick[1]) - 1] : undefined;
    if (call || code === 'KeyY' || code === 'Escape') {
      this.toggleCalls(false);
      return call ?? 'close';
    }
    return null;
  }

  private recount(): void {
    const left = CREW_SAY_MAX - this.input.value.length;
    this.count.textContent = String(left);
    this.count.classList.toggle('cc-count-low', left <= 15);
  }

  update(dt: number, lines: readonly CrewLine[], pings: readonly CrewPing[], camera: THREE.Camera, me: { x: number; z: number }, visible: boolean): void {
    this.root.style.display = visible ? '' : 'none';
    if (!visible) return;
    if (this.callsLeft > 0 && (this.callsLeft -= dt) <= 0) this.toggleCalls(false);

    // the last few lines, in each sender's colour; once the box closes they stay a little while
    const shown = lines.filter((l) => this.isOpen || l.age < LINE_SHOW_SEC).slice(-5);
    const html = shown.map((l) =>
      `<div class="cc-line" style="border-left-color:${l.color}"><b style="color:${l.color}">${esc(l.label)}</b> ${esc(l.text)}</div>`).join('');
    if (html !== this.historyHtml) this.history.innerHTML = this.historyHtml = html;
    this.history.hidden = !shown.length;
    this.box.classList.toggle('cc-box-idle', !this.typing);
    this.box.hidden = !this.typing && !shown.length;

    const width = this.root.clientWidth || window.innerWidth, height = this.root.clientHeight || window.innerHeight;
    while (this.marks.length < pings.length) {
      const el = document.createElement('div');
      el.className = 'cc-ping';
      this.root.appendChild(el);
      this.marks.push(el);
    }
    this.marks.forEach((el, i) => {
      const p = pings[i];
      el.hidden = !p;
      if (!p) return;
      this.spot.set(p.at.x, p.at.y + 1.2, p.at.z);
      const at = screenSpot(this.spot, camera, width, height, 46);
      const range = Math.round(Math.hypot(p.at.x - me.x, p.at.z - me.z));
      const look = `${p.peerId}|${p.call}|${p.label}|${range}|${at.edge}`;
      if (el.dataset.look !== look) {
        el.dataset.look = look;
        el.innerHTML = `<div class="cc-ping-tag" style="--who:${p.color};--tint:${CALL_TINT[p.call]}">` +
          `<span class="cc-ping-icon">${CALL_ICON[p.call]}</span><span class="cc-ping-text"><b>${esc(p.label.toUpperCase())}</b>` +
          `<span>${esc(CALL_TEXT[p.call].toUpperCase())} \u00b7 ${range} m</span></span></div><div class="cc-ping-tip" style="--tint:${CALL_TINT[p.call]}"></div>`;
      }
      el.classList.toggle('cc-ping-edge', at.edge);
      el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      el.style.opacity = Math.max(0, Math.min(1, (PING_SEC - p.age) / PING_FADE_SEC)).toFixed(2);
    });
  }
}

let styled = false;
function injectStyle(): void {
  if (styled) return;
  styled = true;
  const style = document.createElement('style');
  style.textContent = `
    .cc-root { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
    .cc-box { position: absolute; left: 12px; bottom: 30%; width: min(380px, 40vw); pointer-events: auto; font: 600 13px/1.3 var(--hh-ui, system-ui, sans-serif); color: #fdf3e7; }
    .cc-box[hidden], .cc-calls[hidden], .cc-ping[hidden], .cc-history[hidden] { display: none; }
    .cc-box-idle { pointer-events: none; }
    .cc-box-idle .cc-row, .cc-box-idle .cc-hint { display: none; }
    .cc-history { display: flex; flex-direction: column; gap: 2px; margin-bottom: 4px; }
    .cc-line { padding: 4px 9px; background: #12222ad9; border-left: 3px solid #8bc8c566; border-radius: 3px 8px 8px 3px; color: #ebfffa; overflow-wrap: anywhere; }
    .cc-line b { font-weight: 800; margin-right: 4px; }
    .cc-row { display: flex; align-items: center; gap: 8px; padding: 6px; border: 3px solid #17161e; background: linear-gradient(115deg, #484653, #292734 50%, #393749); box-shadow: inset 0 2px #777587, inset 0 -3px #1d1c29, 0 8px 18px #05020a80; border-radius: 14px; }
    .cc-label { padding: 0 2px 0 7px; font: 700 12px/1 var(--hh-label, system-ui, sans-serif); letter-spacing: 0.1em; color: #66efd0; }
    .cc-input { flex: 1; min-width: 0; padding: 7px 9px; background: #12222a; border: 0; border-radius: 7px; outline: 0; box-shadow: inset 0 2px #0b1924; color: #ebfffa; font: inherit; font-size: 14px; }
    .cc-input::placeholder { color: #8fa9b1; }
    .cc-count { min-width: 24px; padding-right: 5px; text-align: right; font: 700 11px/1 var(--hh-mono, monospace); color: #b9cfd4; }
    .cc-count-low { color: #ff9fa5; }
    .cc-hint { display: flex; gap: 14px; width: max-content; margin: 5px 0 0 6px; padding: 4px 8px 5px; background: #12222ad9; border-radius: 7px; font: 600 12px/1 var(--hh-label, system-ui, sans-serif); color: #ebfffa; text-shadow: 0 1px 2px #000; }
    .cc-hint kbd { display: inline-block; padding: 1px 5px 2px; background: linear-gradient(#f4ead8, #cdbfa9); color: #1c1030; border-radius: 3px; box-shadow: 0 2px #6d5f79; font: 700 11px/1.1 var(--hh-label, system-ui, sans-serif); text-shadow: none; }
    .cc-calls { position: absolute; left: 50%; bottom: 96px; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px; border: 3px solid #17161e; background: linear-gradient(115deg, #484653, #292734 50%, #393749); box-shadow: inset 0 2px #777587, inset 0 -3px #1d1c29, 0 8px 18px #05020a80; border-radius: 14px; font: 700 13px/1 var(--hh-label, system-ui, sans-serif); color: #f2eff7; white-space: nowrap; }
    .cc-calls-title { padding: 0 6px; font: 700 13px/1 var(--hh-label, system-ui, sans-serif); color: #66efd0; }
    .cc-call, .cc-calls-x { display: inline-flex; align-items: center; gap: 7px; padding: 6px 9px 6px 6px; background: #2b4650; border-radius: 7px; }
    .cc-call b, .cc-calls-x b { min-width: 20px; padding: 3px 5px 4px; text-align: center; background: var(--tint, #cdbfa9); color: #141529; border-radius: 4px; box-shadow: 0 2px #0b1924; }
    .cc-calls-x { background: none; color: #b9cfd4; }
    .cc-calls-x b { background: #cdbfa9; }
    .cc-ping { position: absolute; left: 0; top: 0; width: 0; height: 0; transition: opacity 0.2s; }
    .cc-ping-tag { position: absolute; left: 0; bottom: 12px; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 4px 10px 4px 5px; background: #12222af0; border: 2px solid var(--tint); border-left: 6px solid var(--who); border-radius: 5px 9px 9px 5px; box-shadow: 0 2px 8px #05020a99; white-space: nowrap; }
    .cc-ping-icon { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--tint); color: #141127; font: 900 13px/1 system-ui, sans-serif; }
    .cc-ping-text { display: flex; flex-direction: column; gap: 1px; font: 700 11px/1.1 var(--hh-ui, system-ui, sans-serif); color: #ebfffa; }
    .cc-ping-text b { color: var(--who); font-weight: 800; font-size: 12px; letter-spacing: 0.04em; }
    .cc-ping-tip { position: absolute; left: -7px; top: -12px; width: 0; height: 0; border-left: 7px solid transparent; border-right: 7px solid transparent; border-top: 11px solid var(--tint); }
    .cc-ping-edge .cc-ping-tip { display: none; }
    .cc-ping-edge .cc-ping-tag { bottom: auto; top: 0; transform: translate(-50%, -50%); }
  `;
  document.head.appendChild(style);
}
