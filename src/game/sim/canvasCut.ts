import type { AgentState, PlayerInput, Vec3 } from '../data/types';

/**
 * Cutting a painting out of its frame (#859, ADR-037). Pure and deterministic, and the state is plain data: the view, the
 * sounds, a save or a friend can all read the same cut.
 *
 * The blade goes round the four sides by itself, clockwise from the top left. The canvas pulls it about and the mouse
 * holds it to the edge. Too far in cuts paint. Too far out grinds on the wood, which is slow and can be heard.
 */
export type CanvasQuality = 'pristine' | 'scuffed' | 'slashed';
/** Share of the full price */
export const CANVAS_VALUE: Record<CanvasQuality, number> = { pristine: 1, scuffed: 0.7, slashed: 0.35 };

/** How far in from the wood the blade may go before it is cutting paint */
export const MARGIN_M = 0.02;
/** The wood stops the blade here, a little outside the edge */
const WOOD_M = -0.01;
const SPEED_MIN = 0.09;
const SPEED_MAX = 0.5;
/** Pressing against the wood goes at this share of the speed */
const GRIND = 0.15;
/** Metres the blade moves for a pixel of mouse */
const STEER_M = 0.0004;
/** Seconds from the gentlest push to the hardest */
const PUSH_SEC = 1.6;
export const RIP_SEC = 1;
/** Square metres of paint lost for each metre of edge: up to the first is pristine, up to the second scuffed */
const HARM_SCUFFED = 0.0003;
const HARM_SLASHED = 0.0035;
/** How far off a guard hears each */
export const HEARD_M = { cut: 0, scrape: 7, rip: 25 } as const;

export interface CanvasCutState {
  w: number;
  h: number;
  seed: number;
  /** Side and how far along it: 0 top left, 1 top right, 2 bottom right, 3 bottom left, 4 all the way round */
  along: number;
  /** Metres in from the edge; below 0 is towards the wood */
  off: number;
  /** How hard you push, 0 to 1 */
  push: number;
  /** Seconds of cutting */
  sec: number;
  /** Paint lost, in square metres */
  harm: number;
  /** Seconds the canvas has been pulled at */
  rip: number;
  ripped: boolean;
  done: boolean;
  cutting: boolean;
  scraping: boolean;
  /** Where the blade was when the canvas was ruined */
  slashed: { along: number; off: number } | null;
  /** The line cut so far, as pairs of along and off */
  line: number[];
}

export interface CanvasCutInput {
  cut: boolean;
  rip: boolean;
  /** Mouse, in pixels: right and down */
  steerX: number;
  steerY: number;
  /** 1 to push harder, -1 to ease off */
  push: number;
  /** A friend is holding the canvas taut */
  taut?: boolean;
}

export const startCanvasCut = (w: number, h: number, seed: number): CanvasCutState =>
  ({ w, h, seed, along: 0, off: 0, push: 0.3, sec: 0, harm: 0, rip: 0, ripped: false, done: false, cutting: false, scraping: false, slashed: null, line: [0, 0] });

export const cutProgress = (s: CanvasCutState): number => {
  const side = Math.floor(s.along), part = s.along - side;
  const lengths = [s.w, s.h, s.w, s.h];
  return (lengths.slice(0, side).reduce((a, b) => a + b, 0) + part * (lengths[side] ?? 0)) / (2 * (s.w + s.h));
};

export function canvasQuality(s: CanvasCutState): CanvasQuality {
  const harm = s.harm / (2 * (s.w + s.h));
  return s.ripped || harm > HARM_SLASHED ? 'slashed' : harm > HARM_SCUFFED ? 'scuffed' : 'pristine';
}

/** A point of the cut, in metres from the middle of the canvas: x right, y up, as you face it */
export function pointAt(s: Pick<CanvasCutState, 'w' | 'h'>, along: number, off: number): { x: number; y: number } {
  const x = s.w / 2 - off, y = s.h / 2 - off;
  const corners = [[-x, y], [x, y], [x, -y], [-x, -y], [-x, y]];
  const side = Math.min(3, Math.floor(along)), t = along - side;
  const [ax, ay] = corners[side], [bx, by] = corners[side + 1];
  return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
}
export const bladeAt = (s: CanvasCutState) => pointAt(s, s.along, s.off);

/** Where the blade skidded across the picture and slashed it: a line of points, or null while it can still pass as scuffed */
export function slashOf(s: CanvasCutState): { x: number; y: number }[] | null {
  if (!s.slashed) return null;
  const from = pointAt(s, s.slashed.along, s.slashed.off), side = Math.min(3, Math.floor(s.slashed.along));
  const [ix, iy] = [[0, -1], [-1, 0], [0, 1], [1, 0]][side], [tx, ty] = [[1, 0], [0, -1], [-1, 0], [0, 1]][side];
  // onwards and into the picture, but back towards the middle from near a corner
  const on = (from.x * tx) / s.w + (from.y * ty) / s.h > 0.1 ? -1 : 1, long = Math.min(s.w, s.h) * 0.62;
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => ({ x: from.x + (ix * 0.8 * t + tx * on * (0.35 * t + 0.4 * t * t)) * long, y: from.y + (iy * 0.8 * t + ty * on * (0.35 * t + 0.4 * t * t)) * long }));
}

/** A steady number from 0 to 1 for this cut and place in it */
const chance = (seed: number, n: number): number => {
  const v = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Which way the canvas is pulling the blade, in metres a second: a slow pull that keeps changing sides, and a tremble */
export function pull(s: CanvasCutState, taut = false): number {
  const beat = s.sec / 1.3, n = Math.floor(beat), t = beat - n, ease = t * t * (3 - 2 * t);
  const way = (i: number) => chance(s.seed, i) * 2 - 1;
  const slow = way(n) + (way(n + 1) - way(n)) * ease;
  const tremble = Math.sin(s.sec * 11 + s.seed) * 0.6 + Math.sin(s.sec * 17.3 + s.seed * 2) * 0.4;
  const hard = Math.pow(s.push, 1.3);
  return (slow * (0.03 + 0.115 * hard) + tremble * 0.07 * hard) * (taut ? 0.65 : 1);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function stepCanvasCut(s: CanvasCutState, input: CanvasCutInput, dt: number): void {
  s.cutting = s.scraping = false;
  if (s.done) return;
  s.push = clamp(s.push + (input.push * dt) / PUSH_SEC, 0, 1);
  if (input.rip) {
    s.rip += dt;
    if (s.rip >= RIP_SEC - 1e-6) s.done = s.ripped = true;
    return;
  }
  s.rip = 0;
  if (!input.cut) return;

  s.cutting = true;
  s.sec += dt;
  const side = Math.min(3, Math.floor(s.along));
  // the way into the picture from this side, on screen
  const inward = [input.steerY, -input.steerX, -input.steerY, input.steerX][side];
  const off = s.off + pull(s, input.taut) * dt + inward * STEER_M;
  s.scraping = off <= WOOD_M;
  s.off = clamp(off, WOOD_M, Math.min(s.w, s.h) * 0.3);
  const metres = (SPEED_MIN + (SPEED_MAX - SPEED_MIN) * s.push) * (s.scraping ? GRIND : 1) * dt;
  s.harm += Math.max(0, s.off - MARGIN_M) * metres;
  s.along = Math.min(4, Math.min(side + 1, s.along + metres / (side % 2 ? s.h : s.w)));
  const last = s.line.length - 2;
  if (s.along === 4 || s.along - s.line[last] > 0.008 || Math.floor(s.along) !== Math.floor(s.line[last])) s.line.push(s.along, s.off);
  if (!s.slashed && canvasQuality(s) === 'slashed') s.slashed = { along: s.along, off: s.off };
  s.done = s.along >= 4;
}

/** A painting on a wall: the middle of the canvas, and the way it faces */
export interface CanvasFrame extends Vec3 {
  id: string;
  yaw: number;
  w: number;
  h: number;
}
/** How close you stand to cut */
export const FRAME_REACH_M = 1.7;
/** How long you look at what you took */
export const SHOW_SEC = 2.4;

type Report = (text: string, tone: 'info' | 'success' | 'alert') => void;
interface Friend { pos: Vec3; inVehicle?: unknown }
const RESULT: Record<CanvasQuality, [string, 'success' | 'info' | 'alert']> = {
  pristine: ['Pristine: not a mark on it', 'success'],
  scuffed: ['Scuffed: it will sell for less', 'info'],
  slashed: ['Slashed: worth a third of the price', 'alert'],
};

/** Every painting that can be cut out, and the one being cut. A Big Score hangs its own. */
export class CanvasCutting {
  readonly frames: CanvasFrame[] = [];
  active: { frame: CanvasFrame; cut: CanvasCutState; taut: boolean; shown: number } | null = null;
  /** What has been cut out, for whoever hung it to hand over as loot */
  readonly taken: { id: string; quality: CanvasQuality }[] = [];
  private cuts = new Map<string, CanvasCutState>();

  hang(frame: CanvasFrame): void { this.frames.push(frame); }
  cutOf(id: string): CanvasCutState | undefined { return this.cuts.get(id); }

  /** Out from the wall and along it, seen from the front */
  private stand(f: CanvasFrame, p: Vec3) {
    const dx = p.x - f.x, dz = p.z - f.z, sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
    return { out: dx * sin + dz * cos, side: dx * cos - dz * sin, up: f.y - p.y };
  }
  private within(f: CanvasFrame, p: Vec3, reach: number) {
    const { out, side, up } = this.stand(f, p);
    return out > 0.1 && out < reach && Math.abs(side) < f.w / 2 + 0.7 && up > 0 && up < 3;
  }
  private near(a: AgentState): CanvasFrame | undefined {
    if (!a.alive || a.vehicleId) return undefined;
    return this.frames.find((f) => !this.cuts.get(f.id)?.done && this.within(f, a.pos, FRAME_REACH_M));
  }

  /** A friend standing at the picture holds it taut */
  held(f: CanvasFrame, friends: Iterable<Friend>): boolean {
    for (const p of friends) if (!p.inVehicle && this.within(f, p.pos, FRAME_REACH_M)) return true;
    return false;
  }

  prompt(a: AgentState): string | null {
    if (this.active) return this.active.cut.done ? 'Rolling it up' : 'Hold click to cut · Mouse steers · [W] [S] Speed · [E] Step away';
    const f = this.near(a);
    if (!f) return null;
    const cut = this.cuts.get(f.id);
    return cut ? `[E] Carry on cutting · ${Math.round(cutProgress(cut) * 100)}% round` : '[E] Cut the canvas out';
  }

  /** What the rest of the game may still do with the player's input while they cut */
  steer(input: PlayerInput): PlayerInput {
    return { ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, lookDeltaX: 0, lookDeltaY: 0, interact: false, drop: false, trade: false, fireSidearm: false, fireHeld: false, aim: false };
  }

  /** Off the painting. The cut so far stays in it. */
  stepAway(): void {
    if (this.active) Object.assign(this.active.cut, { cutting: false, scraping: false, rip: 0 });
    this.active = null;
  }

  /** True while cutting has a use for the player's input */
  step(a: AgentState, input: PlayerInput, dt: number, report: Report, friends: Iterable<Friend> = []): boolean {
    const now = this.active;
    if (!now) {
      const f = input.interact ? this.near(a) : undefined;
      if (!f) return false;
      const cut = this.cuts.get(f.id) ?? startCanvasCut(f.w, f.h, f.id.length + f.x * 7 + f.z * 13);
      this.cuts.set(f.id, cut);
      this.active = { frame: f, cut, taut: false, shown: 0 };
      return true;
    }
    const { cut, frame } = now;
    const gone = !a.alive || a.vehicleId !== null || !this.within(frame, a.pos, FRAME_REACH_M + 0.4);
    if (cut.done) {
      now.shown += dt;
      if (gone || now.shown > SHOW_SEC || (now.shown > 0.6 && input.interact)) this.active = null;
      return true;
    }
    if (gone || input.interact) {
      this.stepAway();
      return !gone;
    }
    now.taut = this.held(frame, friends);
    stepCanvasCut(cut, { cut: Boolean(input.fireHeld), rip: input.aim, steerX: input.lookDeltaX, steerY: input.lookDeltaY, push: Math.sign(input.throttle), taut: now.taut }, dt);
    if (cut.done) {
      const quality = canvasQuality(cut);
      this.taken.push({ id: frame.id, quality });
      report(...RESULT[quality]);
    }
    return true;
  }
}
