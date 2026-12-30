/**
 * How menus answer the player: a short sound and a little movement when they open, turn a page, press a button, move
 * money or say no. The rules (from "What Makes Intuitive, Juicy UI Feel So Lovely"):
 *  - a menu takes input from its first frame, and closes at once: only the way in is animated;
 *  - moving the selection is silent and still, because it happens all the time;
 *  - the strongest answer is for a result (money moved, action refused), not for every press.
 * The way in is CSS (menuFeel.css). Audio comes in through `play`, so headless tests can load this file.
 */
export type MenuSound = 'ui_open' | 'ui_close' | 'ui_tap' | 'ui_deny' | 'ui_paid';

const feel = { sounds: true, motion: true, play: (_id: MenuSound, _volume: number): void => {} };

export function setMenuFeel(next: Partial<typeof feel>): void {
  Object.assign(feel, next);
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('hh-still', !feel.motion);
}

const wantsStill = () => !feel.motion || (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
const VOLUME: Record<MenuSound, number> = { ui_open: 0.5, ui_close: 0.45, ui_tap: 0.4, ui_deny: 0.55, ui_paid: 0.5 };
const say = (id: MenuSound) => { if (feel.sounds) feel.play(id, VOLUME[id]); };

let closing: ReturnType<typeof setTimeout> | undefined;
export function menuOpened(): void {
  clearTimeout(closing);
  closing = undefined;
  say('ui_open');
}
/** Waits a moment: going from one menu to the next is one sound, not two */
export function menuClosed(): void {
  clearTimeout(closing);
  closing = setTimeout(() => say('ui_close'), 40);
}

/** A page inside a menu: deeper comes in from the right, back from the left */
export function pageTurned(page: Element | null, deeper: boolean): void {
  page?.animate?.(wantsStill()
    ? [{ opacity: 0.3 }, { opacity: 1 }]
    : [{ opacity: 0.2, translate: `${deeper ? 14 : -14}px 0` }, { opacity: 1, translate: '0 0' }],
  { duration: 130, easing: 'cubic-bezier(0, 0, 0.2, 1)' });
}

const PRESS_MS = 120, REFUSE_MS = 200;
let pressed = { action: '', key: '', at: -Infinity, refused: false };
const remember = (button: HTMLElement, no: boolean) => {
  pressed = { action: button.dataset.action ?? '', key: button.dataset.key ?? '', at: performance.now(), refused: no };
};

function sink(button: Element, from = 0): void {
  if (wantsStill()) return;
  const move = button.animate?.([{ translate: '0 3px' }, { translate: '0 3px', offset: 0.35 }, { translate: '0 0' }], { duration: PRESS_MS, easing: 'ease-out' });
  if (move) move.currentTime = from;
}

function shake(button: Element, from = 0): void {
  const move = button.animate?.(wantsStill()
    ? [{ opacity: 0.5 }, { opacity: 1 }]
    : [{ translate: '0 0' }, { translate: '-5px 0' }, { translate: '4px 0' }, { translate: '-2px 0' }, { translate: '0 0' }],
  { duration: REFUSE_MS, easing: 'ease-out' });
  if (move) move.currentTime = from;
}

/** The answer to a press that can't work */
export function refused(button: HTMLElement | null): void {
  say('ui_deny');
  if (!button) return;
  remember(button, true);
  shake(button);
}

/** A key pressed this button. The mouse gets the same from :active. */
export function keyPressed(button: HTMLElement | null | undefined): void {
  if (!button) return;
  remember(button, false);
  say('ui_tap');
  sink(button);
}

/** Most presses redraw the menu, which throws the pressed button away: carry on with the one that took its place */
export function carryPress(root: Element): void {
  const age = performance.now() - pressed.at;
  if (age >= (pressed.refused ? REFUSE_MS : PRESS_MS)) return;
  const same = Array.from(root.querySelectorAll<HTMLElement>('button[data-action]'))
    .find((b) => b.dataset.action === pressed.action && (b.dataset.key ?? '') === pressed.key);
  if (same) (pressed.refused ? shake : sink)(same, age);
}

/** Mouse presses anywhere inside `root` sound on the way down, so they never feel late */
export function listenForPresses(root: HTMLElement): void {
  root.addEventListener('pointerdown', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!button || e.button !== 0) return;
    if (button.disabled) refused(button);
    else say('ui_tap');
  });
}

export type Purse = { clean: number; dirty: number; bank: number };
/** Which way each amount went, for the ones that moved */
export function purseMoves(before: Purse, now: Purse): [keyof Purse, 'up' | 'down'][] {
  return (['clean', 'dirty', 'bank'] as const).filter((k) => now[k] !== before[k]).map((k) => [k, now[k] > before[k] ? 'up' : 'down']);
}

/** Paid out, not just moved: a deposit takes Clean Cash off you but costs nothing */
export const costMoney = (before: Purse, now: Purse): boolean => now.clean + now.dirty + now.bank < before.clean + before.dirty + before.bank;

/** An amount changed: more lights up and swells, less blinks red */
export function amountMoved(el: Element | null, way: 'up' | 'down'): void {
  if (!el?.animate) return;
  if (way === 'down') {
    el.animate([{ color: '#ff7989' }, { color: '#ff7989', offset: 0.45 }, {}], { duration: 520, easing: 'ease-out' });
    return;
  }
  el.animate(wantsStill()
    ? [{ filter: 'brightness(1.7)' }, { filter: 'brightness(1)' }]
    : [{ filter: 'brightness(1.7)', scale: '1.16' }, { filter: 'brightness(1)', scale: '1' }], { duration: 420, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
}

/** Money moved while a menu was open. Paying gets its own sound; being paid already has the cash register (feedbackFx.ts). */
export function purseMoved(root: Element, before: Purse, now: Purse): void {
  const paid = costMoney(before, now);
  for (const [k, way] of purseMoves(before, now)) {
    if (way === 'up' || paid) root.querySelectorAll(`[data-cash=${k}]`).forEach((el) => amountMoved(el, way));
  }
  if (paid) say('ui_paid');
}
