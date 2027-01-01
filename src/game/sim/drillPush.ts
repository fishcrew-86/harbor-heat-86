import { drillRates, type PartId } from '../data/benchParts';

/**
 * Holding [E] on a running drill pushes it (#798). It heats up, and the heat is everything: the hotter, the faster it cuts,
 * the further off it is heard and the likelier it is to seize. Letting go cools it. Held in the middle it gains time;
 * held flat out it sooner or later costs some.
 */
export const OVERDRIVE = {
  /** At full heat, next to a drill left alone */
  speed: 1.8, heard: 1.8,
  heatSec: 6, coolSec: 4,
  /** Below this it never seizes from heat; at full heat it does this often a second */
  safe: 0.35, jamsPerSec: 0.12,
  /** What is left of the heat once it has been freed */
  freed: 0.3,
} as const;

/** `heat` 0..1, left out while it is cold; `push`: somebody is leaning on it */
export interface RunningDrill { jammed: boolean; part?: PartId; push?: true; heat?: number }

/** Seconds of drilling it does in a second */
export const drillSpeed = (d: RunningDrill) => (1 + (OVERDRIVE.speed - 1) * (d.heat ?? 0)) / drillRates(d.part).time;
/** Times as far off as a stock drill is heard */
export const drillHeard = (d: RunningDrill) => drillRates(d.part).heard * (1 + (OVERDRIVE.heard - 1) * (d.heat ?? 0));
/** The chance a second that it seizes */
export const jamRisk = (heat: number) => OVERDRIVE.jamsPerSec * (Math.max(0, heat - OVERDRIVE.safe) / (1 - OVERDRIVE.safe)) ** 2;

/** Its temperature, which every game runs for itself */
export function warmDrill(d: RunningDrill, dt: number): void {
  const heat = d.push && !d.jammed ? Math.min(1, (d.heat ?? 0) + dt / OVERDRIVE.heatSec) : Math.max(0, (d.heat ?? 0) - dt / OVERDRIVE.coolSec);
  if (heat) d.heat = heat;
  else delete d.heat;
}

/** What the host keeps for itself: who pushes has to keep saying so, so nobody who drops out leaves it running hot */
export class DrillPush {
  /** How often a player says so, and how long one time lasts */
  static readonly SAY_SEC = 0.25;
  private static readonly HOLDS_SEC = 0.8;
  private sec = 0;

  /** True if that changed anything */
  ask(d: RunningDrill | null, on: boolean): boolean {
    if (!d || d.jammed) return false;
    this.sec = on ? DrillPush.HOLDS_SEC : 0;
    return this.set(d, on);
  }

  private set(d: RunningDrill, on: boolean): boolean {
    if (Boolean(d.push) === on) return false;
    if (on) d.push = true;
    else delete d.push;
    return true;
  }

  /** True if something changed: it was let go of, or it has seized. `jams`: the ones this door still has in store. A drill that
   *  jams only once (an Air Turbine, #24) uses them all up, and then no heat seizes it either. */
  step(d: RunningDrill, dt: number, random: () => number, jams: number[] = []): boolean {
    if (d.jammed) return this.set(d, false);
    const { oneJam } = drillRates(d.part), risk = oneJam && !jams.length ? 0 : jamRisk(d.heat ?? 0);
    if (risk > 0 && random() < risk * dt) {
      d.jammed = true;
      if (oneJam) jams.length = 0;
      this.set(d, false);
      return true;
    }
    return (this.sec -= dt) <= 0 && this.set(d, false);
  }
}

/** Freed by hand, and a little cooler for it */
export function freeDrill(d: RunningDrill): void {
  d.jammed = false;
  if (d.heat) d.heat = Math.min(d.heat, OVERDRIVE.freed);
}

/** The gauge in the middle of the screen */
export function drillGauge(d: RunningDrill): { part: number; left: number; label: string; text: string; risk: number } | null {
  const heat = d.heat ?? 0;
  if (d.jammed || (!d.push && heat < 0.02)) return null;
  const label = !d.push ? 'COOLING' : heat < OVERDRIVE.safe ? 'PUSHING THE DRILL' : heat < 0.7 ? 'RUNNING HOT' : 'ABOUT TO JAM';
  return { part: heat, left: 0, label, text: `${(1 + (OVERDRIVE.speed - 1) * heat).toFixed(1)}×`, risk: OVERDRIVE.safe };
}
