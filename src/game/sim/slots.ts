import type { AgentState, CareerEconomyState, CityConfig, PlayerInput } from '../data/types';
import { CASINO_BETS, casinoBlocked, takeCasinoBets } from '../modes/casinoGamble';
import type { SlotsWire } from '../../../server/types';
import { seatedInput } from './roulette';

/**
 * The slot machines at the Pierlight Casino (#883). Walk up, choose a bet on the machine's buttons and pull the lever:
 * three reels of 20 pictures stop one after another. Every stop is as likely as the next, as on a real old machine, so
 * what you see on the reels is all there is to it. Bets are Dirty Cash and count towards the casino's daily limit; wins are
 * Clean Cash. The state is plain data, so the view and a friend's game show the same reels. Drawn by render/slotsRig.ts.
 */
export const SYMBOLS = ['seven', 'bar', 'bell', 'cherry', 'plum', 'lemon'] as const;
export type SlotSymbol = (typeof SYMBOLS)[number];
const strip = (s: string): SlotSymbol[] => [...s].map((c) => SYMBOLS['7bhcpl'.indexOf(c)]);
/** One 7, two bars, four bells, three cherries, five plums and five lemons on each reel, in an order of its own */
export const REELS: readonly (readonly SlotSymbol[])[] = [strip('7plhcplbhplcpllhpbch'), strip('lphcplb7plhpclhpbhlc'), strip('hlpcbpl7hplchplbplch')];
export const STOPS = 20;
/** What a win pays per $1 bet, the bet included */
export const LINE_PAYS: Record<SlotSymbol, number> = { seven: 100, bar: 50, bell: 15, cherry: 10, plum: 8, lemon: 4 };
/** Cherries pay without a full line, wherever they stop: one, and two */
export const CHERRY_PAYS = [0, 1, 3] as const;

export type Stops = readonly [number, number, number];
export const shows = (stops: Stops): SlotSymbol[] => stops.map((s, r) => REELS[r][s]);
export function slotPays(stops: Stops): number {
  const line = shows(stops);
  if (line.every((s) => s === line[0])) return LINE_PAYS[line[0]];
  return CHERRY_PAYS[line.filter((s) => s === 'cherry').length];
}
/** Which reels the win is on */
export const winsOn = (stops: Stops): boolean[] => {
  const line = shows(stops), full = line.every((s) => s === line[0]);
  return line.map((s) => full || s === 'cherry');
};

/** Seconds from the pull: the reels start to turn, each one stops */
export const SPIN_SEC = 0.35;
const STOP_SEC = [1.7, 2.4, 3.1];
/** Two big pictures in a row keep the last reel turning for longer */
const TEASE_SEC = 1.2;
const BIG = new Set<SlotSymbol>(['seven', 'bar', 'bell']);
export const teases = (stops: Stops): boolean => { const [a, b] = shows(stops); return a === b && BIG.has(a); };
export const stopSec = (stops: Stops, reel: number): number => STOP_SEC[reel] + (reel === 2 && teases(stops) ? TEASE_SEC : 0);
/** The coins drop, and the next pull may start */
export const paySec = (stops: Stops): number => stopSec(stops, 2) + 0.35;
/** The coins have been picked up and the lights are out */
export const endSec = (stops: Stops): number => { const pays = slotPays(stops); return paySec(stops) + (pays ? Math.min(6, 1.6 + Math.sqrt(pays) * 0.45) : 0); };

const TURN = 22; // pictures a second
const WIND = 0.25;
/** Which picture of a reel is on the line, between two of them while it turns. It ends on its stop, with a small bounce. */
export function reelAt(spin: Pick<SlotSpin, 'stops' | 'from' | 'sec'>, reel: number, sec = spin.sec): number {
  const from = spin.from[reel], to = spin.stops[reel], at = stopSec(spin.stops, reel), t = sec - SPIN_SEC;
  if (t <= 0) return from;
  if (sec >= at) return to + 0.2 * Math.exp((at - sec) * 13) * Math.sin((sec - at) * 36);
  const full = at - SPIN_SEC - WIND / 2, near = (((to - from) % STOPS) + STOPS) % STOPS;
  const way = near + STOPS * Math.max(1, Math.round((TURN * full - near) / STOPS)), speed = way / full;
  return from + speed * (t < WIND ? (t * t) / (2 * WIND) : t - WIND / 2);
}

/** One pull. Its id starts with whoever pulled. `from`: where the reels stood. */
export interface SlotSpin { id: string; stops: Stops; from: Stops; bet: number; sec: number }
export interface SlotMachine {
  x: number; y: number; z: number;
  /** Which way its front faces */
  yaw: number;
  /** There is room to stand in front of it */
  open: boolean;
  rest: Stops;
  spin: SlotSpin | null;
}
export interface SlotsFriend { peerId: string; slots?: SlotsWire; lag?: number }
type Report = (text: string, tone?: 'info' | 'success' | 'alert' | 'gold') => void;

/** The bank's half depth, and how far off it you stand */
export const DEEP = 0.45;
const STAND = DEEP + 0.45;
const REACH = 1.1;

/** Every machine in the casino: back to back on each bank, a metre each */
export function slotMachines(city: CityConfig): SlotMachine[] {
  const out: SlotMachine[] = [];
  for (const [id, { nodeId }] of Object.entries(city.placements)) {
    if (!id.startsWith('casino_slots_')) continue;
    const bank = city.props.find((p) => p.id === `cas_${nodeId}`);
    if (!bank) continue;
    const y = bank.baseY ?? 0, n = Math.round(bank.width);
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const x = bank.x + ((i - (n - 1) / 2) * bank.width) / n, k = out.length;
        // you, and the view over your shoulder
        const clear = [STAND, DEEP + 1.2].every((d) => !city.props.some((p) => p.solid && p.id !== bank.id && Math.abs((p.baseY ?? 0) - y) < 1
          && Math.abs(p.x - x) < p.width / 2 + 0.25 && Math.abs(p.z - (bank.z + side * d)) < p.depth / 2 + 0.2));
        out.push({ x, y, z: bank.z, yaw: side > 0 ? 0 : Math.PI, open: clear, rest: [(k * 7 + 3) % STOPS, (k * 11 + 5) % STOPS, (k * 3 + 9) % STOPS], spin: null });
      }
    }
  }
  return out;
}

export class Slots {
  readonly machines: SlotMachine[];
  /** The machine you stand at, and the bet its buttons are set to (CASINO_BETS) */
  seat: { machine: number; bet: number } | null = null;
  /** Your last pull until it has paid: it counts even when you walk off */
  private mine: { win: number; left: number } | null = null;
  /** Picks a stop: 0 up to 1 */
  roll: () => number = Math.random;
  private bet = 0;
  private pulls = 0;
  private at = -1;
  private aimed = false;
  private readonly over: string[] = [];
  private taken = new Set<number>();

  constructor(city: CityConfig) {
    this.machines = slotMachines(city);
  }

  /** Where you stand at a machine, facing it */
  standAt(machine: number): { x: number; y: number; z: number; yaw: number } {
    const m = this.machines[machine];
    return { x: m.x + Math.sin(m.yaw) * STAND, y: m.y, z: m.z + Math.cos(m.yaw) * STAND, yaw: m.yaw + Math.PI };
  }
  private near(a: AgentState): number {
    if (!a.alive || a.vehicleId) return -1;
    let best = -1, far = REACH;
    this.machines.forEach((m, i) => {
      if (!m.open || Math.abs(a.pos.y - m.y) > 1.5) return;
      const s = this.standAt(i), d = Math.hypot(a.pos.x - s.x, a.pos.z - s.z);
      if (d < far && Math.sin(a.yaw) * (m.x - a.pos.x) + Math.cos(a.yaw) * (m.z - a.pos.z) > 0.45) { best = i; far = d; }
    });
    return best;
  }

  /** What your last pull won, until it is paid: nobody may see it in their wallet before the reels have stopped */
  get inAir(): number { return this.mine?.win ?? 0; }

  prompt(a: AgentState): string | null {
    if (this.seat) {
      const bet = `$${CASINO_BETS[this.seat.bet].toLocaleString('en-US')}`;
      return this.mine ? '' : `[Click] Pull for ${bet} · [Right click] Change bet · [E] Step away`;
    }
    const i = this.near(a);
    return i < 0 ? null : this.taken.has(i) ? 'Someone is playing this one' : '[E] Play the slots';
  }

  steer(input: PlayerInput): PlayerInput { return seatedInput(input); }

  /** What friends hear about your machine */
  news(): SlotsWire | undefined {
    const at = this.seat?.machine ?? this.at, m = this.machines[at];
    if (!m || (!this.seat && !m.spin)) return undefined;
    const { spin } = m;
    return { machine: at, bet: this.seat?.bet ?? this.bet, ...(this.seat ? { here: true } : {}),
      ...(spin ? { spin: { id: spin.id, stops: [...spin.stops], sec: Math.round(spin.sec * 100) / 100 } } : {}) };
  }

  private hear(friends: readonly SlotsFriend[]): void {
    this.taken = new Set();
    for (const { slots: s, lag } of friends) {
      const m = s && this.machines[s.machine];
      if (!m) continue;
      if (s.here) this.taken.add(s.machine);
      if (!s.spin || m.spin?.id === s.spin.id || this.over.includes(s.spin.id)) continue;
      if (m.spin) this.end(m);
      m.spin = { id: s.spin.id, stops: s.spin.stops, from: m.rest, bet: s.bet, sec: s.spin.sec + Math.max(0, lag ?? 0) };
    }
  }
  private end(m: SlotMachine): void {
    m.rest = m.spin!.stops;
    this.over.push(m.spin!.id);
    if (this.over.length > 24) this.over.shift();
    m.spin = null;
  }

  /** True while standing at a machine has a use for the player's input */
  step(a: AgentState, me: string, career: CareerEconomyState, input: PlayerInput, dt: number, report: Report, friends: Iterable<SlotsFriend> = []): boolean {
    const others = [...friends];
    this.hear(others);
    for (const m of this.machines) if (m.spin && (m.spin.sec += dt) >= endSec(m.spin.stops)) this.end(m);
    if (this.mine && (this.mine.left -= dt) <= 0) this.mine = null;
    const right = input.aim && !this.aimed;
    this.aimed = input.aim;
    const { seat } = this;
    if (!seat) {
      const i = input.interact ? this.near(a) : -1;
      if (i < 0 || this.taken.has(i)) return false;
      const { x, z, yaw } = this.standAt(i);
      a.pos.x = x; a.pos.z = z; a.yaw = yaw;
      a.vel.x = a.vel.z = 0;
      this.seat = { machine: i, bet: this.bet };
      return true;
    }
    const s = this.standAt(seat.machine), m = this.machines[seat.machine];
    const walks = Math.abs(input.throttle) > 0.5 || Math.abs(input.strafe) > 0.5 || input.jump;
    const gone = !a.alive || Boolean(a.vehicleId) || Math.hypot(a.pos.x - s.x, a.pos.z - s.z) > 1 || Math.abs(a.pos.y - s.y) > 1.5;
    // two walked up to one machine at the same moment: the lower peer id keeps it
    const beaten = others.some(({ peerId, slots: o }) => o?.here && o.machine === seat.machine && peerId < me);
    if (gone || walks || beaten || input.interact) {
      if (beaten && !gone && !walks) report('Someone is playing this one', 'info');
      this.seat = null;
      return !gone && !walks;
    }
    if (input.selectSlot !== null && CASINO_BETS[input.selectSlot]) this.bet = seat.bet = input.selectSlot;
    else if (right) this.bet = seat.bet = (seat.bet + 1) % CASINO_BETS.length;
    if (input.fireSidearm && !this.mine && (!m.spin || m.spin.sec >= paySec(m.spin.stops))) this.pull(seat.machine, me, career, report);
    return true;
  }

  private pull(machine: number, me: string, career: CareerEconomyState, report: Report): void {
    const m = this.machines[machine], bet = CASINO_BETS[this.bet];
    const no = casinoBlocked(career, bet);
    if (no) return report(no, 'alert');
    const pick = () => Math.min(STOPS - 1, Math.floor(this.roll() * STOPS));
    const stops: Stops = [pick(), pick(), pick()], win = bet * slotPays(stops);
    if (!takeCasinoBets(career, bet, win)) return;
    if (m.spin) this.end(m);
    m.spin = { id: `${me}:${Date.now().toString(36)}s${++this.pulls}`, stops, from: m.rest, bet: this.bet, sec: 0 };
    this.mine = { win, left: paySec(stops) };
    this.at = machine;
  }
}
