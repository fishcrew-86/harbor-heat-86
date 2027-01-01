import './firstSession.css';
import { CONTROL_GROUPS, type ControlGroupId, type ControlRow } from '../data/controls';
import { keycaps } from './keycaps';
import { keyPressed, listenForPresses, menuClosed, menuOpened, pageTurned } from './menuFeel';

/** One line on the Settings page. Add a row here to add a setting: the menu reads and writes it live. */
export type SettingRow = { section: string; label: string; note?: string } & (
  | { kind: 'range'; min: number; max: number; step: number; get: () => number; set: (value: number) => void; show: (value: number) => string }
  | { kind: 'choice'; options: readonly { value: string; label: string }[]; get: () => string; set: (value: string) => void }
);

interface PauseMenuHost {
  settings: SettingRow[];
  /** Nobody else is in town, so the menu really stops the game */
  alone: () => boolean;
  /** Which controls to show first */
  using: () => ControlGroupId;
  /** The crew server has a newer game than this page (#932) */
  outdated?: () => boolean;
  /** The menu closed: back to the game */
  onResume: () => void;
}

type Page = 'home' | 'settings' | 'controls';
const TITLES: Record<Page, string> = { home: 'Menu', settings: 'Settings', controls: 'Controls' };
const STUNT_TIP = 'Too much Heat? Drive over a green bridge into the Outskirts, or take a fast Coupe off the Secret Canal Stunt Crossing (Neon Pier Docks, the star on your map).';
/** One press of Esc can arrive twice: once as the browser letting go of the mouse, once as the key */
const SAME_PRESS_MS = 250;

/** The Esc menu (#563). It looks like the Burner Phone, as every menu does (ADR-026). */
export class PauseMenu {
  private readonly root = document.createElement('div');
  private page: Page = 'home';
  private group: ControlGroupId = 'foot';
  /** Opened straight on a page ([H] does that): going back leaves the menu */
  private direct = false;
  private openedAt = 0;
  private wasAlone: boolean | null = null;
  private wasOutdated = false;

  constructor(container: HTMLElement, private readonly host: PauseMenuHost) {
    this.root.className = 'fs-pause';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Game menu');
    container.appendChild(this.root);
    listenForPresses(this.root);
    this.root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest('button');
      if (!button) return;
      if (e.detail === 0) keyPressed(button); // Enter or Space: the mouse already sounded on its way down
      this.press(button);
    });
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      const row = this.host.settings[Number(input.dataset.row)];
      if (row?.kind !== 'range') return;
      row.set(Number(input.value));
      input.nextElementSibling!.textContent = row.show(row.get());
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(page: Page = 'home'): void {
    const opening = !this.isOpen;
    if (opening) this.openedAt = performance.now();
    this.direct = page !== 'home';
    this.group = this.host.using();
    this.root.hidden = false;
    this.page = page;
    this.go(page);
    if (!opening) return;
    menuOpened();
    // on the way in only: the menu redraws itself for every setting
    this.root.firstElementChild?.classList.add('fs-panel-in');
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    menuClosed();
    this.host.onResume();
  }

  /** Friends can come and go while the menu is up, and the server can be updated */
  update(): void {
    if (this.isOpen && (this.host.alone() !== this.wasAlone || this.outdated !== this.wasOutdated)) this.draw();
  }

  /** Something outside the menu changed a setting (full screen) */
  refresh(): void {
    if (this.isOpen) this.draw();
  }

  key(e: KeyboardEvent): void {
    const slider = e.target instanceof HTMLInputElement;
    if (e.code === 'Escape' || (e.code === 'Backspace' && !slider)) {
      e.preventDefault();
      if (e.repeat || performance.now() - this.openedAt < SAME_PRESS_MS) return;
      if (this.page === 'home' || this.direct) this.close();
      else this.go('home');
    } else if (e.code === 'KeyH' && this.page === 'controls') {
      e.preventDefault();
      if (!e.repeat) this.close();
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || (!slider && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))) {
      e.preventDefault();
      const all = this.focusable();
      const at = all.findIndex((el) => el === document.activeElement);
      const step = e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1;
      all[Math.max(0, Math.min(all.length - 1, at + step))]?.focus();
    } else if (e.code === 'Tab') {
      // stay inside the menu
      e.preventDefault();
      const all = this.focusable();
      const at = all.findIndex((el) => el === document.activeElement);
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
    }
  }

  dispose(): void {
    this.root.remove();
  }

  private get outdated(): boolean {
    return this.host.outdated?.() ?? false;
  }

  private focusable(): HTMLElement[] {
    return Array.from(this.root.querySelectorAll<HTMLElement>('button, input'));
  }

  private go(page: Page): void {
    const turned = page !== this.page;
    this.page = page;
    this.draw();
    if (turned) pageTurned(this.root.querySelector('.bp-content'), page !== 'home');
    const first = page === 'controls' ? '[aria-pressed=true]' : '.bp-content button, .bp-content input';
    this.root.querySelector<HTMLElement>(first)?.focus();
  }

  private press(button: HTMLButtonElement): void {
    const { go, group, row, value } = button.dataset;
    if (go === 'resume') return this.close();
    if (go === 'reload') return window.location.reload();
    if (go) return this.go(go as Page);
    if (group) this.group = group as ControlGroupId;
    const setting = row === undefined ? undefined : this.host.settings[Number(row)];
    if (setting?.kind === 'choice') setting.set(value!);
    this.draw();
  }

  private draw(): void {
    const focus = this.focusable().findIndex((el) => el === document.activeElement);
    const alone = this.host.alone();
    this.wasAlone = alone;
    this.wasOutdated = this.outdated;
    const home = this.page === 'home', out = home || this.direct;
    this.root.innerHTML = `<div class="fs-panel ${this.page === 'controls' ? 'fs-wide' : ''}">
      <div class="bp-brand">HARBOR <b>86</b><i></i> VHF</div>
      <div class="bp-lcd">
        <div class="bp-title">${TITLES[this.page]}<span>${home ? (alone ? 'PAUSED' : 'LIVE') : ''}</span></div>
        <div class="bp-content">${home ? this.homePage(alone) : this.page === 'settings' ? this.settingsPage() : this.controlsPage()}</div>
      </div>
      <button class="bp-return" data-go="${out ? 'resume' : 'home'}">${out ? 'Back to the game' : '‹ Back'} <kbd>ESC</kbd></button>
    </div>`;
    if (focus >= 0) this.focusable()[focus]?.focus();
  }

  private homePage(alone: boolean): string {
    return `<button class="fs-big" data-go="resume">Resume</button>
      ${this.wasOutdated ? '<button class="fs-big fs-update" data-go="reload">Update the game<small>Reloads the page. You keep your garage, money and progress.</small></button>' : ''}
      <button class="fs-big" data-go="settings">Settings</button>
      <button class="fs-big" data-go="controls">Controls</button>
      <p>${alone ? 'The town waits for you.' : 'Friends are in town, so the game keeps going. Watch your back.'}</p>`;
  }

  private settingsPage(): string {
    let section = '';
    return this.host.settings.map((row, i) => {
      const head = row.section === section ? '' : `<h3>${row.section}</h3>`;
      section = row.section;
      const control = row.kind === 'range'
        ? `<input type="range" data-row="${i}" aria-label="${row.label}" min="${row.min}" max="${row.max}" step="${row.step}" value="${row.get()}"><output>${row.show(row.get())}</output>`
        : `<span class="fs-choice" role="group" aria-label="${row.label}">${row.options.map((o) => `<button data-row="${i}" data-value="${o.value}" aria-pressed="${o.value === row.get()}">${o.label}</button>`).join('')}</span>`;
      return `${head}<div class="fs-row"><span>${row.label}${row.note ? `<small>${row.note}</small>` : ''}</span>${control}</div>`;
    }).join('');
  }

  private controlsPage(): string {
    const group = CONTROL_GROUPS.find((g) => g.id === this.group)!;
    const always = CONTROL_GROUPS.find((g) => g.id === 'any')!;
    const keys = (rows: ControlRow[]) => rows.map((r) => `<div><dt>${keycaps(r.keys)}</dt><dd>${r.does}</dd></div>`).join('');
    return `<div class="fs-tabs">${CONTROL_GROUPS.filter((g) => g !== always).map((g) => `<button data-group="${g.id}" aria-pressed="${g === group}">${g.name}</button>`).join('')}</div>
      <div class="fs-both"><section><h3>${group.name}</h3><dl class="fs-keys">${keys(group.rows)}</dl></section>
      <section><h3>${always.name}</h3><dl class="fs-keys">${keys(always.rows)}</dl><p class="fs-tip">${STUNT_TIP}</p></section></div>`;
  }
}
