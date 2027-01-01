import { PARTS, type BenchTool, type PartId } from '../data/benchParts';
import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import type { AgentState, CareerEconomyState, PlayerInput, Vec3 } from '../data/types';
import { bench, buildPart, fitPart, takePart } from '../modes/bench';
import { Footing, handsBusyInput } from './closeUp';

/**
 * Working at the Cyber Bench (#24). Your tools lie on its mat and every part has its own place in the tray in front of them.
 * The mouse moves your hand; holding click for WORK_SEC fits the part under it, builds one that is missing, or takes the
 * part out of a tool. No menu and nothing to fail.
 */
export const WORK_SEC = 2;
export type BenchSpot = PartId | BenchTool;
/** Places on the worktop in the bench's own space: x to its right as you face it, z towards you */
export const SPOTS: Record<BenchSpot, { x: number; z: number }> = {
  drill: { x: -0.37, z: -0.03 }, jammer: { x: 0.33, z: -0.03 },
  // two rows: each path's Tier 3 has a double place in front of its own two
  ...Object.fromEntries((['drill_quiet', 'drill_fast', 'jam_long', 'jam_repeat'] as const).flatMap((path, i) => {
    const x = (i - 1.5) * 0.34;
    return [[`${path}_1`, { x: x - 0.085, z: 0.222 }], [`${path}_2`, { x: x + 0.085, z: 0.222 }], [`${path}_3`, { x, z: 0.347 }]];
  })),
} as Record<BenchSpot, { x: number; z: number }>;
const isTool = (spot: BenchSpot): spot is BenchTool => spot === 'drill' || spot === 'jammer';

export interface OpenBench {
  id: string;
  at: Vec3 & { yaw: number };
  career: Pick<CareerEconomyState, 'bench'>;
  /** Lying on the mat: on your belt or in the locker, and not at work in a robbery */
  has: (tool: BenchTool) => boolean;
  ok: () => boolean;
  /** Something changed hands */
  done: (text: string) => void;
  pack: () => void;
}
type Job = { kind: 'fit' | 'take' | 'build'; verb: string; text: string } | { kind: null; text: string };

const PX_PER_M = 520;
const EDGE = { x: 0.68, near: 0.38, far: -0.12 };

export class BenchHands {
  bench: OpenBench | null = null;
  /** Where the hand is, as SPOTS */
  hand = { x: 0, z: 0.15 };
  /** Seconds into the work at `pick`, or null */
  work: number | null = null;
  /** Counts finished jobs, so the view can show each one */
  finished = 0;
  private footing: Footing | null = null;
  /** The button has to come up between two jobs */
  private spent = true;

  open(on: OpenBench, me: AgentState): void {
    this.bench = on;
    this.hand = { x: 0, z: 0.15 };
    this.work = null;
    this.spent = true;
    this.footing = new Footing(me);
  }

  stop(): void {
    this.bench = this.footing = null;
    this.work = null;
  }

  /** What the hand is over */
  get pick(): BenchSpot {
    const away = (s: BenchSpot) => Math.hypot(SPOTS[s].x - this.hand.x, (SPOTS[s].z - this.hand.z) * (isTool(s) ? 0.8 : 1)) - (isTool(s) ? 0.1 : 0);
    return (Object.keys(SPOTS) as BenchSpot[]).reduce((a, b) => (away(b) < away(a) ? b : a));
  }

  get holding(): { sec: number; need: number; label: string } | null {
    const job = this.job();
    return this.work !== null && job?.kind ? { sec: this.work, need: WORK_SEC, label: job.verb } : null;
  }

  /** What holding click would do here */
  job(): Job | null {
    if (!this.bench) return null;
    const { pick } = this, { career, has } = this.bench, { fitted, parts, scrap } = bench(career);
    if (isTool(pick)) {
      const part = fitted[pick], { label } = UTILITY_TOOL_SHOP[pick];
      if (!has(pick)) return { kind: null, text: `No ${label} here` };
      return part ? { kind: 'take', verb: `Take out the ${PARTS[part].label}`, text: `${label} with ${PARTS[part].label}` } : { kind: null, text: `${label}: nothing fitted` };
    }
    const { tool, label, about, scrap: needs, precision = 0, price } = PARTS[pick], have = bench(career).precision;
    if (parts.includes(pick)) {
      return has(tool) ? { kind: 'fit', verb: `Fit the ${label}`, text: about } : { kind: null, text: `${label}: bring your ${UTILITY_TOOL_SHOP[tool].label} to fit it` };
    }
    if (fitted[tool] === pick) return { kind: null, text: `${label} is in your ${UTILITY_TOOL_SHOP[tool].label}` };
    if (needs === undefined) return { kind: null, text: `${label} · ${about} · on the laptop for $${price}, or in a dumpster` };
    const cost = `${needs} of your ${scrap} Scrap${precision ? ` and ${precision} of your ${have} Precision Parts` : ''}`;
    if (scrap >= needs && have >= precision) return { kind: 'build', verb: `Build ${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label}`, text: `${cost} · ${about.slice(about.indexOf(':') + 2)}` };
    return { kind: null, text: precision ? `${label} · ${about} · needs ${needs} Scrap and ${precision} Precision Parts, you have ${scrap} and ${have}` : `${label} · ${about} · needs ${needs} Scrap, you have ${scrap}` };
  }

  prompt(): string | null {
    const job = this.job();
    return job && `${job.kind ? `Hold click: ${job.verb} · ` : ''}${job.text} · [E] Step back · [G] Pack up`;
  }

  steer(input: PlayerInput): PlayerInput { return handsBusyInput(input); }

  /** Call only while at a bench */
  step(me: AgentState, input: PlayerInput, dt: number): void {
    const on = this.bench!, footing = this.footing!;
    if (footing.left(me, input) || !on.ok()) return this.stop();
    if (input.drop) {
      this.stop();
      return on.pack();
    }
    footing.face(me, on.at, dt);
    const held = Boolean(input.fireHeld || input.fireSidearm);
    if (!held) {
      this.spent = false;
      this.work = null;
    }
    if (this.work === null) {
      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      this.hand = { x: clamp(this.hand.x + input.lookDeltaX / PX_PER_M, -EDGE.x, EDGE.x), z: clamp(this.hand.z + input.lookDeltaY / PX_PER_M, EDGE.far, EDGE.near) };
      if (!held || this.spent || !this.job()?.kind) return;
      this.work = 0;
    }
    if ((this.work += dt) < WORK_SEC) return;
    const { pick } = this, job = this.job();
    this.work = null;
    this.spent = true;
    if (!job?.kind) return;
    if (isTool(pick)) takePart(on.career, pick);
    else if (job.kind === 'fit') fitPart(on.career, pick);
    else buildPart(on.career, pick);
    this.finished++;
    on.done(job.kind === 'build' ? `Built: ${PARTS[pick as PartId].label}` : job.kind === 'fit' ? `Fitted: ${PARTS[pick as PartId].label}` : `${job.verb.replace('Take', 'Took')}`);
  }
}
