import '../../vendor/ascii-koi/pond.js'; // sets globalThis.AsciiKoi

/**
 * The ASCII Koi pond (`pursurer/ascii-koi`, MIT) driven by game time, for the casino billboard (#282).
 * Has no three.js dependency, so scenarios can run the real engine headlessly.
 */

interface PondEngine {
  size(w: number, h: number): void;
  reset(): void;
  /** Steps the pond forward to time T in fixed 1/60 s steps. */
  seek(T: number, draw: boolean): void;
  render(): void;
  feed(x: number, y: number): boolean;
  paw(x: number, y: number): boolean;
  readonly fish: { nx: number; ny: number; seen: number }[];
}

declare global {
  var AsciiKoi: {
    createPond(opts: {
      canvas: HTMLCanvasElement;
      palette: () => { water: string; ink: string; accent: string; koiLight: string; koiDark: string; dark: boolean };
      dpr: () => number;
    }): PondEngine;
  };
}

/** Upstream's "black" water. */
export const KOI_WATER = '#0d1315';
const PALETTE = { water: KOI_WATER, ink: '#ebe6dc', accent: '#e8784f', koiLight: '#ece6da', koiDark: '#3a3632', dark: true };

/** Koi in the pond. The engine would pick three for a board this size, which often leaves it empty. */
export const KOI_COUNT = 5;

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
    this.engine = globalThis.AsciiKoi.createPond({ canvas, palette: () => PALETTE, dpr: () => dpr });
    this.engine.size(width, height);
    this.engine.reset();
    this.draw();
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
    this.draw();
    return events;
  }

  private draw(): void {
    // the engine fades out koi beyond its own count on every step, so bring ours back before drawing
    for (const f of this.engine.fish.slice(0, KOI_COUNT)) f.seen = 1;
    this.engine.render();
  }
}
