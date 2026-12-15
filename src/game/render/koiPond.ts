import '../../vendor/ascii-koi/pond.js'; // sets globalThis.AsciiKoi

/**
 * The ASCII Koi pond (`pursurer/ascii-koi`, MIT) driven by game time, for the casino billboard (#282).
 * Has no three.js dependency, so scenarios can run the real engine headlessly.
 */

interface Koi {
  /** Head, as fractions of the pond. */
  nx: number;
  ny: number;
  /** Heading, radians. */
  a: number;
  /** Spine points as x, y pairs from the head, before KOI_SCALE. */
  nodes: Float32Array;
  /** 0 (not drawn) to 1. */
  seen: number;
  /** Above 0 while bolting from the paw. */
  flee: number;
}

interface PondEngine {
  size(w: number, h: number): void;
  reset(): void;
  /** Steps the pond forward to time T in fixed 1/60 s steps. */
  seek(T: number, draw: boolean): void;
  render(): void;
  feed(x: number, y: number): boolean;
  paw(x: number, y: number): boolean;
  readonly fish: Koi[];
}

declare global {
  var AsciiKoi: {
    createPond(opts: {
      canvas: HTMLCanvasElement;
      palette: () => { water: string; ink: string; accent: string; koiLight: string; koiDark: string; dark: boolean };
      dpr: () => number;
      most: number;
    }): PondEngine;
  };
}

/** Upstream's "black" water. */
export const KOI_WATER = '#0d1315';
const PALETTE = { water: KOI_WATER, ink: '#ebe6dc', accent: '#e8784f', koiLight: '#ece6da', koiDark: '#3a3632', dark: true };

/**
 * Koi in the pond, and its width in its own units. The engine draws three koi at this width, and any beyond that
 * would still swim and eat unseen, so the two go together. Wider means more koi and smaller characters, but 740
 * with four koi took over twice as long to draw (#282).
 */
export const KOI_COUNT = 3;
export const KOI_POND_WIDTH = 580;
/** How much the engine enlarges its koi at that width (`K` in pond.js). */
export const KOI_SCALE = 1.85 * 0.62;

/** Seconds between events: a feeding, then the cat paw, then a feeding… */
export const KOI_EVENT_SEC = 20;
/** The most the pond moves on in one update, so joining late or returning to a hidden tab never freezes the game. */
export const KOI_MAX_STEP_SEC = 0.25;

export interface KoiEvent {
  at: number;
  kind: 'feed' | 'paw';
  /** Where on the pond, as fractions of its width and height. */
  u: number;
  v: number;
}

const scatter = (n: number, salt: number): number => {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Events after `from`, up to and including `to` (pond seconds). */
export function koiEventsBetween(from: number, to: number): KoiEvent[] {
  const events: KoiEvent[] = [];
  for (let n = Math.floor(from / KOI_EVENT_SEC) + 1; n * KOI_EVENT_SEC <= to; n++) {
    events.push({ at: n * KOI_EVENT_SEC, kind: n % 2 ? 'feed' : 'paw', u: 0.2 + scatter(n, 1) * 0.6, v: 0.25 + scatter(n, 2) * 0.5 });
  }
  return events;
}

export class KoiPond {
  private readonly engine: PondEngine;
  private pondSec = 0;
  private lastElapsedSec: number | null = null;

  /** `width` x `height` are the pond's own units (they set the character size); `dpr` scales them to canvas pixels. */
  constructor(canvas: HTMLCanvasElement, private readonly width: number, private readonly height: number, dpr: number) {
    this.engine = globalThis.AsciiKoi.createPond({ canvas, palette: () => PALETTE, dpr: () => dpr, most: KOI_COUNT });
    this.engine.size(width, height);
    this.engine.reset();
    this.engine.render();
  }

  /** Seconds this pond has been swimming. */
  get time(): number {
    return this.pondSec;
  }

  /** Follow the game clock and redraw; returns the events that ran. Holds still while the clock is paused or goes back. */
  advanceTo(elapsedSec: number): KoiEvent[] {
    const step = Math.min(KOI_MAX_STEP_SEC, Math.max(0, elapsedSec - (this.lastElapsedSec ?? elapsedSec)));
    this.lastElapsedSec = elapsedSec;
    if (step === 0) return [];
    const events = koiEventsBetween(this.pondSec, this.pondSec + step);
    this.pondSec += step;
    for (const e of events) this.engine[e.kind](e.u * this.width, e.v * this.height);
    this.engine.seek(this.pondSec, false);
    this.keepInView();
    this.engine.render();
    return events;
  }

  /**
   * Left alone, koi spend almost half their time out of sight beyond the sides, or skimming the top and bottom edges.
   * Bring each one back in on the far side as soon as it has fully left, and ease it off those edges.
   */
  private keepInView(): void {
    const pad = 20 / this.width; // body half-width and fins
    for (const f of this.engine.fish) {
      let back = 0;
      let front = 0;
      for (let n = 0; n < f.nodes.length; n += 2) {
        const x = (f.nodes[n] * KOI_SCALE) / this.width;
        back = Math.min(back, x);
        front = Math.max(front, x);
      }
      const right = Math.cos(f.a) > 0;
      if (right && f.nx + back > 1 + pad) f.nx = -front - pad;
      else if (!right && f.nx + front < -pad) f.nx = 1 - back + pad;
      f.ny += (Math.min(0.8, Math.max(0.2, f.ny)) - f.ny) * 0.12;
    }
  }
}
