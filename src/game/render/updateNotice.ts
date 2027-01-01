import './firstSession.css';

const SHOW_SEC = 15;

/** Tells a player once that the crew server has a newer game than their page (#932). The Esc menu keeps the way to reload. */
export class UpdateNotice {
  private el: HTMLElement | null = null;
  private left = SHOW_SEC;

  constructor(private readonly hud: HTMLElement, private readonly outdated: () => boolean) {}

  /** `menu`: the Esc menu is open, and says it itself */
  update(dt: number, menu: boolean): void {
    if (this.left <= 0 || !this.outdated()) return;
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.className = 'fs-toast';
      this.el.setAttribute('role', 'status');
      this.el.innerHTML = '<header><b>The game was updated</b></header><p>When you have a moment, press <kbd>Esc</kbd> to get the new version.</p>';
      this.hud.querySelector('.sr-log')!.before(this.el);
    }
    this.left = menu ? 0 : this.left - dt;
    if (this.left > 0) return;
    this.el.remove();
    this.el = null;
  }
}
