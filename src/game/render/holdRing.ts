/** What a press-and-hold shows while the key is down */
export interface HoldView {
  /** 0..1 */
  part: number;
  /** Seconds still to hold */
  left: number;
  label: string;
}

const RING = 2 * Math.PI * 27;

/** The ring in the middle of the screen that fills while a key is held: masking up (#545), helping a friend up (#753). One for all of them, so they look the same. */
export class HoldRing {
  private readonly ring = document.createElement('div');
  private readonly arc: SVGCircleElement;
  private readonly left: HTMLElement;
  private readonly label: HTMLElement;

  constructor(overlayRoot: HTMLElement) {
    this.ring.className = 'hh-holdring';
    this.ring.innerHTML = '<svg viewBox="0 0 64 64"><circle class="hh-hr-back" cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="27"/><circle class="hh-hr-arc" cx="32" cy="32" r="27"/></svg><b></b><span></span>';
    this.arc = this.ring.querySelector('.hh-hr-arc')!;
    this.left = this.ring.querySelector('b')!;
    this.label = this.ring.querySelector('span')!;
    const style = document.createElement('style');
    style.textContent = `
      .hh-holdring { position: absolute; left: 50%; top: 50%; width: 72px; height: 72px; margin: -36px 0 0 -36px; pointer-events: none; z-index: 31; display: none; color: #fff7e6; text-align: center; font: 700 15px/72px 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', sans-serif; text-shadow: 0 0 3px #000, 0 1px 2px #000; will-change: transform; } /* a layer of its own: it changes every frame, the HUD does not */
      .hh-holdring svg { position: absolute; inset: 0; transform: rotate(-90deg); }
      .hh-holdring circle { fill: none; stroke: rgba(255,247,230,0.25); stroke-width: 4; }
      .hh-holdring .hh-hr-back { stroke: rgba(0,0,0,0.35); stroke-width: 7; }
      .hh-holdring .hh-hr-arc { stroke: #fff7e6; stroke-dasharray: ${RING}; }
      .hh-holdring b { position: relative; font-variant-numeric: tabular-nums; }
      .hh-holdring span { position: absolute; top: 80px; left: 50%; transform: translateX(-50%); font-size: 14px; line-height: 1; letter-spacing: 0.08em; white-space: nowrap; }
    `;
    overlayRoot.append(style, this.ring);
  }

  /** Every frame; null when nothing is held */
  update(hold: HoldView | null): void {
    this.ring.style.display = hold ? 'block' : 'none';
    if (!hold) return;
    this.arc.style.strokeDashoffset = String(RING * (1 - hold.part));
    const left = Math.max(0, hold.left).toFixed(1);
    if (this.left.textContent !== left) this.left.textContent = left;
    if (this.label.textContent !== hold.label) this.label.textContent = hold.label;
  }
}
