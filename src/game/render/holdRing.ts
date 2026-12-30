/** What a press-and-hold shows while it runs */
export interface HoldView {
  /** 0..1 */
  progress: number;
  /** Seconds left, shown in the middle. Left out for [E] holds, whose middle belongs to the crosshair. */
  leftSec?: number;
  label: string;
}

const RING = 2 * Math.PI * 27;

/** The ring round the middle of the screen for every press-and-hold (#869): it fills as you hold. */
export class HoldRing {
  private readonly ring = document.createElement('div');
  private readonly arc: SVGCircleElement;
  private readonly left: HTMLElement;
  private readonly label: HTMLElement;

  constructor(overlayRoot: HTMLElement) {
    this.ring.className = 'hh-hold';
    this.ring.innerHTML = '<svg viewBox="0 0 64 64"><circle class="hh-hold-back" cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="27"/><circle class="hh-hold-arc" cx="32" cy="32" r="27"/></svg><b></b><span></span>';
    this.arc = this.ring.querySelector('.hh-hold-arc')!;
    this.left = this.ring.querySelector('b')!;
    this.label = this.ring.querySelector('span')!;
    const style = document.createElement('style');
    style.textContent = `
      .hh-hold { position: absolute; left: 50%; top: 50%; width: 72px; height: 72px; margin: -36px 0 0 -36px; pointer-events: none; z-index: 31; display: none; color: #fff7e6; text-align: center; font: 700 15px/72px 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', sans-serif; text-shadow: 0 0 2px #000, 0 0 4px #000, 0 0 6px rgba(0,0,0,0.7), 0 1px 2px #000; will-change: transform; } /* a layer of its own: it changes every frame, the HUD does not */
      .hh-hold svg { position: absolute; inset: 0; transform: rotate(-90deg); }
      .hh-hold circle { fill: none; stroke: rgba(255,247,230,0.25); stroke-width: 4; }
      .hh-hold .hh-hold-back { stroke: rgba(0,0,0,0.35); stroke-width: 7; }
      .hh-hold .hh-hold-arc { stroke: #fff7e6; stroke-dasharray: ${RING}; }
      .hh-hold b { position: relative; font-variant-numeric: tabular-nums; }
      .hh-hold span { position: absolute; top: 80px; left: 50%; transform: translateX(-50%); font-size: 14px; line-height: 1; letter-spacing: 0.08em; white-space: nowrap; }
    `;
    overlayRoot.append(style, this.ring);
  }

  /** Null hides it */
  public show(hold: HoldView | null): void {
    this.ring.style.display = hold ? 'block' : 'none';
    if (!hold) return;
    this.arc.style.strokeDashoffset = String(RING * (1 - hold.progress));
    const left = hold.leftSec === undefined ? '' : Math.max(0, hold.leftSec).toFixed(1);
    if (this.left.textContent !== left) this.left.textContent = left;
    if (this.label.textContent !== hold.label) this.label.textContent = hold.label;
  }
}
