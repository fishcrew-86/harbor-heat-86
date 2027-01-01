import type { AgentState, PlayerInput, Vec3 } from '../data/types';
import type { HeistRunState } from './heistEngine';
import type { JammedAlarm } from './jammer';
import { distXZ } from './math';

/**
 * The wires behind an alarm box's lid (#888), for every robbery that has one. Eight sockets along the top, each marked with
 * what it feeds; eight straight ends along the bottom, where the cutters reach. Between them the wires cross over each
 * other. Three of them have to be cut, in an order that is that building's own and never changes: it is in the Security
 * Panel Guidebook. Where the wires run comes from the robbery's own seed: the same for everyone, and another run whenever
 * the place is set out again. Opening the lid sets off a countdown.
 */
export const WIRES = 8;
/** How many times the wires can change places on their way down */
export const ROWS = 12;

export type Site = 'gem' | 'casino' | 'lockup';
export type Socket =
  | 'phone' | 'lamp' | 'battery' | 'clock' | 'door' | 'bell' | 'key' | 'fan'
  | 'spade' | 'heart' | 'diamond' | 'club' | 'dice' | 'chip' | 'seven' | 'crown'
  | 'badge' | 'cuffs' | 'radio' | 'siren' | 'bars' | 'file' | 'eye' | 'bolt';

/** Each building wires its own box: its own eight labels, its own five colours, and the three to cut, in order */
export const PANELS: Record<Site, { name: string; sockets: readonly Socket[]; order: readonly [Socket, Socket, Socket]; colors: readonly number[] }> = {
  gem: { name: 'Gem Exchange', sockets: ['phone', 'lamp', 'battery', 'clock', 'door', 'bell', 'key', 'fan'], order: ['bell', 'clock', 'phone'], colors: [0xe0402f, 0xf0c83c, 0x3f8fe0, 0xeee8d8, 0xa05ad8] },
  casino: { name: 'Pierlight Casino', sockets: ['spade', 'heart', 'diamond', 'club', 'dice', 'chip', 'seven', 'crown'], order: ['diamond', 'seven', 'spade'], colors: [0x1fae6e, 0xe0479a, 0xd9a520, 0x38c6d9, 0xf4efe2] },
  lockup: { name: 'Old Town Precinct', sockets: ['badge', 'cuffs', 'radio', 'siren', 'bars', 'file', 'eye', 'bolt'], order: ['radio', 'siren', 'badge'], colors: [0xf07a24, 0x9bd13a, 0x6f7ee8, 0x9a6a44, 0xc9ced6] },
};

export interface PanelLayout {
  /** What each place along the top feeds */
  sockets: Socket[];
  /** For each wire, named by its place at the top, the place it is in after each row; the last is where the cutters reach it */
  paths: number[][];
  /** Where wires cross: under which row, the left of the two places, and which wire is in front */
  crossings: { row: number; lane: number; front: number }[];
  /** Which of the building's five colours each wire has */
  colors: number[];
  /** Where along the bottom the three wires to cut come out, in the order to cut them */
  targets: number[];
}

/** What a robbery's alarm keeps of its box, sent to everyone with the rest */
export interface AlarmWires extends JammedAlarm {
  run: HeistRunState;
  cut: boolean;
  lid?: boolean;
  /** Places along the bottom that have been cut, in order */
  snips?: number[];
  /** Cuts at the wrong wire, or the right one too soon, and where the last one was */
  wrong?: number;
  miss?: number;
}

export const wrongSnips = (a: AlarmWires): number => a.wrong ?? 0;

/** From the lid opening to the call going out, unless all three are cut first */
export const LID_SEC = 20;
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

function tangle(seed: number, site: Site): PanelLayout {
  const roll = dice(seed);
  const sockets = shuffled(PANELS[site].sockets, roll), order = Array.from({ length: WIRES }, (_, i) => i);
  const paths = order.map((i) => [i]), crossings: PanelLayout['crossings'] = [];
  let last: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    // two or three pairs change places in each row, never one that just did
    const pairs: number[] = [];
    for (const lane of shuffled(order.slice(1).map((_, i) => i), roll)) {
      if (pairs.length < 3 && !last.includes(lane) && pairs.every((p) => Math.abs(p - lane) > 1)) pairs.push(lane);
    }
    for (const lane of pairs) {
      crossings.push({ row, lane, front: order[lane + roll(2)] });
      [order[lane], order[lane + 1]] = [order[lane + 1], order[lane]];
    }
    last = pairs;
    order.forEach((wire, lane) => { paths[wire][row + 1] = lane; });
  }
  const colors = shuffled([0, 0, 1, 1, 2, 2, 3, 4], roll);
  return { sockets, paths, crossings, colors, targets: PANELS[site].order.map((label) => paths[sockets.indexOf(label)][ROWS]) };
}

/**
 * Worth tracing: each of the three wires to cut moves at least five times and turns back twice, ends somewhere else than
 * under its socket and is crossed by one of its own colour. No two wires just wind round each other.
 */
function tricky({ sockets, paths, crossings, colors }: PanelLayout, site: Site): boolean {
  const times = new Map<string, number>(), met = paths.map(() => new Set<number>());
  for (const { row, lane } of crossings) {
    const [a, b] = paths.flatMap((p, w) => (p[row] === lane || p[row] === lane + 1 ? [w] : [])), pair = `${a},${b}`;
    times.set(pair, (times.get(pair) ?? 0) + 1);
    met[a].add(b);
    met[b].add(a);
  }
  return Math.max(...times.values()) <= 2 && PANELS[site].order.every((label) => {
    const wire = sockets.indexOf(label), path = paths[wire];
    const ways = path.flatMap((lane, row) => (row && lane !== path[row - 1] ? [lane - path[row - 1]] : []));
    return path[ROWS] !== wire && ways.length >= 5 && ways.filter((way, i) => i && way !== ways[i - 1]).length >= 2
      && [...met[wire]].some((other) => colors[other] === colors[wire]);
  });
}

let last: { key: string; layout: PanelLayout } | null = null;
export function panelLayout(seed: number, site: Site): PanelLayout {
  const key = `${site}:${seed}`;
  if (last?.key === key) return last.layout;
  let layout = tangle(seed, site);
  for (let i = 1; i <= 4000 && !tricky(layout, site); i++) layout = tangle(seed + i * 7919, site);
  last = { key, layout };
  return layout;
}

/** What the prompt offers. Opened already, its clock has run. */
export const boxLabel = (alarm: AlarmWires, byHand: boolean): string =>
  (alarm.lid ? `Work on the alarm box${byHand ? ' (no Wire Cutters: slower)' : ''}` : `Open the alarm box · ${LID_SEC} s to disarm it${byHand ? ' (no Wire Cutters: slower)' : ''}`);

/** Host only: opens the box. That is noticed: from here the call goes out in LID_SEC, or later if the warning already had more left. */
export function openLid(alarm: AlarmWires, warn: () => void): boolean {
  const { run } = alarm;
  if (alarm.lid) return false;
  alarm.lid = true;
  if (alarm.cut || run.escalation === 'loud') return true;
  if (run.escalation === 'quiet') warn();
  run.alarmGraceSec = Math.max(run.alarmGraceSec, LID_SEC);
  return true;
}

/** How many of the three are cut. They only ever come apart in order. */
export const cutSoFar = (alarm: AlarmWires, targets: readonly number[]): number => targets.filter((place) => alarm.snips?.includes(place)).length;

/**
 * Host only: cuts one. 'step' is the next of the three, 'right' the last of them and the alarm is dead. 'wrong' costs
 * time: a wire that isn't one of the three comes apart, one that is but comes later holds. Null: nothing to cut.
 */
export function snipWire(alarm: AlarmWires, seed: number, site: Site, place: number, warn: () => void): 'step' | 'right' | 'wrong' | null {
  const { run } = alarm, snips = alarm.snips ??= [];
  if (alarm.cut || run.escalation === 'loud' || !(place >= 0 && place < WIRES) || snips.includes(place)) return null;
  const { targets } = panelLayout(seed, site), done = cutSoFar(alarm, targets);
  alarm.lid = true;
  if (place === targets[done]) {
    snips.push(place);
    if (done + 1 < targets.length) return 'step';
    alarm.cut = true;
    run.escalation = 'quiet';
    run.alarmGraceSec = 0;
    return 'right';
  }
  if (!targets.includes(place)) snips.push(place);
  alarm.wrong = (alarm.wrong ?? 0) + 1;
  alarm.miss = place;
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
  site: Site;
  /** No cutters: each wire has to be worked loose */
  byHand: boolean;
  alarm: () => AlarmWires;
  /** Still there, in reach and worth it */
  ok: () => boolean;
  snip: (place: number) => void;
}

const PLACE_PX = 50;
export const SNIP_SEC = 0.35;
export const PULL_SEC = 1.5;
/** A wrong wire's jolt: your hand comes off for this long */
const JOLT_SEC = 1.1;
/** You see it go dead before you step back */
const DONE_SEC = 0.9;
const REACH_M = 1.2;
const MIDDLE = Math.floor((WIRES - 1) / 2);

/** One player's hand in the box */
export class WirePanel {
  box: OpenBox | null = null;
  /** Along the bottom, from 0: where the cutters are */
  hand = MIDDLE;
  /** Seconds into the cut, or null */
  cutting: number | null = null;
  jolt = 0;
  private done = 0;
  private asked = -1;
  private wrongAtAsk = 0;
  private spot: Vec3 | null = null;
  private hurts = 0;
  /** They have let go of the movement keys since they opened it */
  private still = false;

  get place(): number { return Math.round(this.hand); }
  get cutSec(): number { return this.box?.byHand ? PULL_SEC : SNIP_SEC; }

  open(box: OpenBox, me: AgentState): void {
    this.box = box;
    this.hand = MIDDLE;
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
    const { alarm, seed, site } = this.box, { targets } = panelLayout(seed, site);
    return `Cut three wires in order (${cutSoFar(alarm(), targets)}/3) · Mouse: move · ${this.box.byHand ? 'Hold click: pull it out' : 'Click: cut it'} · [E] Step back`;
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
    if (this.asked >= 0) { // what the host made of it
      if (wrongSnips(alarm) > this.wrongAtAsk) {
        this.asked = -1;
        this.jolt = JOLT_SEC;
      } else if (alarm.snips?.includes(this.asked)) this.asked = -1;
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
    this.wrongAtAsk = wrongSnips(alarm);
    box.snip(this.place);
  }
}
