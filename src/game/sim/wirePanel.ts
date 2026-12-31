import type { AgentState, PlayerInput, Vec3 } from '../data/types';
import type { HeistRunState } from './heistEngine';
import { distXZ } from './math';

/**
 * The wires behind an alarm box's lid (#888), for every robbery that has one. Five sockets along the top, each marked with
 * what it feeds; five straight ends along the bottom, where the cutters reach. Between them the wires cross over each
 * other. The one from the telephone socket carries the call to the police, so follow it down and cut that one. The layout
 * comes from the robbery's own seed: the same for everyone, and another one whenever the place is set out again.
 */
export const WIRES = 5;
/** How many times the wires can change places on their way down */
export const ROWS = 6;
export const SOCKETS = ['phone', 'lamp', 'battery', 'clock', 'door'] as const;
export type Socket = (typeof SOCKETS)[number];

export interface PanelLayout {
  /** What each place along the top feeds */
  sockets: Socket[];
  /** For each wire, named by its place at the top, the place it is in after each row; the last is where the cutters reach it */
  paths: number[][];
  /** Where wires cross: under which row, the left of the two places, and which wire is in front */
  crossings: { row: number; lane: number; front: number }[];
  /** Which of three colours each wire has. No colour is ever only the telephone's. */
  colors: number[];
  /** Where along the bottom the telephone's wire comes out */
  phone: number;
}

/** What a robbery's alarm keeps of its box, sent to everyone with the rest */
export interface AlarmWires {
  run: HeistRunState;
  cut: boolean;
  lid?: boolean;
  /** Places along the bottom that have been cut, in order */
  snips?: number[];
}

export const wrongSnips = (a: AlarmWires): number => (a.snips?.length ?? 0) - (a.cut ? 1 : 0);

/** Every wrong wire takes this off the time you have left; in a quiet place it starts the warning first */
export const WRONG_SEC = 6;

const dice = (seed: number) => {
  let x = (Math.imul(seed ^ 0x2f6b1d, 0x9e3779b1) >>> 0) || 1;
  return (n: number) => {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    return x % n;
  };
};
const shuffled = <T>(items: readonly T[], roll: (n: number) => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = roll(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function tangle(seed: number): PanelLayout {
  const roll = dice(seed);
  const sockets = shuffled(SOCKETS, roll), order = Array.from({ length: WIRES }, (_, i) => i);
  const paths = order.map((i) => [i]), crossings: PanelLayout['crossings'] = [];
  let last = -1;
  for (let row = 0; row < ROWS; row++) {
    // one or two pairs change places in each row, never the pair that just did
    const pairs = [[0, 2], [0, 3], [1, 3], [1], [2]][roll(5)].filter((lane) => lane !== last || row === 0);
    for (const lane of pairs) {
      crossings.push({ row, lane, front: order[lane + roll(2)] });
      [order[lane], order[lane + 1]] = [order[lane + 1], order[lane]];
    }
    last = pairs[pairs.length - 1] ?? -1;
    order.forEach((wire, lane) => { paths[wire][row + 1] = lane; });
  }
  const colors = shuffled([0, 0, 1, 1, 2], roll);
  return { sockets, paths, crossings, colors, phone: paths[sockets.indexOf('phone')][ROWS] };
}

/** Worth tracing: the telephone's wire crosses three different ones, doesn't end under its socket and isn't the odd colour, and no two wires just wind round each other */
export function panelLayout(seed: number): PanelLayout {
  for (let i = 0; ; i++) {
    const p = tangle(seed + i * 7919), wire = p.sockets.indexOf('phone');
    const met = p.crossings.map(({ row, lane }) => p.paths.flatMap((path, w) => (path[row] === lane || path[row] === lane + 1 ? [w] : [])).join());
    const twisted = met.some((pair) => met.filter((other) => other === pair).length > 2);
    const others = new Set(met.filter((pair) => pair.includes(String(wire))));
    if (i > 400 || others.size >= 3 && !twisted && p.phone !== wire && p.colors[wire] !== 2) return p;
  }
}

/** Host only: cuts one. 'right' stops the alarm for good, 'wrong' costs time; null when there was nothing to cut. */
export function snipWire(alarm: AlarmWires, seed: number, place: number, warn: () => void): 'right' | 'wrong' | null {
  const { run } = alarm, snips = alarm.snips ??= [];
  if (alarm.cut || run.escalation === 'loud' || !(place >= 0 && place < WIRES) || snips.includes(place)) return null;
  snips.push(place);
  alarm.lid = true;
  if (place === panelLayout(seed).phone) {
    alarm.cut = true;
    run.escalation = 'quiet';
    run.alarmGraceSec = 0;
    return 'right';
  }
  if (run.escalation === 'quiet') warn();
  run.alarmGraceSec = Math.max(0.05, run.alarmGraceSec - WRONG_SEC);
  return 'wrong';
}

/** The box a player has open, and how it is asked to change */
export interface OpenBox {
  /** Which box, and which robbery of it */
  key: string;
  at: Vec3 & { yaw: number };
  seed: number;
  /** No cutters: each wire has to be worked loose */
  byHand: boolean;
  alarm: () => AlarmWires;
  /** Still there, in reach and worth it */
  ok: () => boolean;
  snip: (place: number) => void;
}

const PLACE_PX = 70;
export const SNIP_SEC = 0.35;
export const PULL_SEC = 2.6;
/** A wrong wire's jolt: your hand comes off for this long */
const JOLT_SEC = 1.1;
/** You see it go dead before you step back */
const DONE_SEC = 0.9;
const REACH_M = 1.2;

/** One player's hand in the box */
export class WirePanel {
  box: OpenBox | null = null;
  /** Along the bottom, 0 to 4: where the cutters are */
  hand = 2;
  /** Seconds into the cut, or null */
  cutting: number | null = null;
  jolt = 0;
  private done = 0;
  private asked = -1;
  private spot: Vec3 | null = null;
  private hurts = 0;
  /** They have let go of the movement keys since they opened it */
  private still = false;

  get place(): number { return Math.round(this.hand); }
  get cutSec(): number { return this.box?.byHand ? PULL_SEC : SNIP_SEC; }

  open(box: OpenBox, me: AgentState): void {
    this.box = box;
    this.hand = 2;
    this.cutting = null;
    this.jolt = this.done = 0;
    this.asked = -1;
    this.spot = { ...me.pos };
    this.hurts = me.hurts ?? 0;
    this.still = false;
  }

  stop(): void { this.box = this.spot = this.cutting = null; }

  prompt(): string | null {
    if (!this.box) return null;
    if (this.box.alarm().cut) return 'The line is dead';
    if (this.jolt > 0) return 'Wrong wire';
    return `Follow the telephone's wire down · Mouse: move · ${this.box.byHand ? 'Hold click: pull it out' : 'Click: cut it'} · [E] Step back`;
  }

  /** What the rest of the game may still do with the player's input */
  steer(input: PlayerInput): PlayerInput {
    return {
      ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, interact: false, interactHeld: false, drop: false, give: false,
      fireSidearm: false, fireHeld: false, aim: false, lookDeltaX: 0, lookDeltaY: 0, wheel: 0,
    };
  }

  /** Call only while a box is open */
  step(me: AgentState, input: PlayerInput, dt: number): void {
    const box = this.box!, alarm = box.alarm();
    const walking = Boolean(input.throttle || input.strafe || input.jump);
    if (!walking) this.still = true;
    if (input.interact || (walking && this.still) || !me.alive || (me.hurts ?? 0) > this.hurts || distXZ(me.pos, this.spot!) > REACH_M) return this.stop();
    const turn = Math.atan2(box.at.x - me.pos.x, box.at.z - me.pos.z) - me.yaw;
    me.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
    me.pitch *= Math.max(0, 1 - dt * 8);
    if (alarm.cut) {
      this.cutting = null;
      if ((this.done += dt) > DONE_SEC) this.stop();
      return;
    }
    if (!box.ok()) return this.stop();
    if (this.asked >= 0 && alarm.snips?.includes(this.asked)) { // the host cut it, and it wasn't the one
      this.asked = -1;
      this.jolt = JOLT_SEC;
    }
    if (this.jolt > 0) {
      this.jolt = Math.max(0, this.jolt - dt);
      return;
    }
    if (this.cutting === null) {
      this.hand = Math.min(WIRES - 1, Math.max(0, this.hand + input.lookDeltaX / PLACE_PX));
      if ((input.fireSidearm || box.byHand && input.fireHeld) && this.asked < 0 && !alarm.snips?.includes(this.place)) this.cutting = 0;
      return;
    }
    if (box.byHand && !input.fireHeld && !input.fireSidearm) {
      this.cutting = null;
      return;
    }
    this.hand += (this.place - this.hand) * Math.min(1, dt * 20);
    if ((this.cutting += dt) < this.cutSec) return;
    this.cutting = null;
    this.asked = this.place;
    box.snip(this.place);
  }
}
