import type { AgentState, CareerEconomyState, CityConfig, PlayerInput } from '../data/types';
import { CASINO_BETS, CASINO_GAMES, casinoBlocked, payCasinoWins, takeCasinoBets } from '../modes/casinoGamble';
import type { RouletteWire } from '../../../server/types';

/**
 * Roulette at the Pierlight Casino (#868). You lean over the table, lay chips on red, black or a number and send the ball
 * round. Friends at the same table bet on the same spin until the ball drops. The state is plain data, so the view, the
 * sounds and a friend's game all read the same spin. Drawn by render/rouletteRig.ts.
 */

/** The pockets in the order they go round a real double-zero wheel */
export const WHEEL = ['0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34', '15', '3', '24', '36', '13', '1',
  '00', '27', '10', '25', '29', '12', '8', '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2'] as const;
const REDS = new Set(['1', '3', '5', '7', '9', '12', '14', '16', '18', '19', '21', '23', '25', '27', '30', '32', '34', '36']);
export const colourOf = (pocket: string): 'red' | 'black' | 'green' => (pocket === '0' || pocket === '00' ? 'green' : REDS.has(pocket) ? 'red' : 'black');

/** Seconds from the ball leaving the hand: no more bets, off the rim, at rest in its pocket, winners paid, table cleared */
export const CLOSE_SEC = 6;
export const DROP_SEC = 7.2;
export const LAND_SEC = 9.2;
export const PAY_SEC = 11;
export const END_SEC = 13;
/** Most chips one player may have on the table */
export const MOST_CHIPS = 40;

/** The table's layout in metres from its middle: x along it with the wheel at -x, z towards the players */
export const TABLE = { wheelX: -0.82, wheelZ: -0.1, w: 2.8, d: 1.4 } as const;
export interface Spot { id: string; x: number; z: number; w: number; d: number }
const CELL_W = 0.112, CELL_D = 0.125, LEFT = -0.1, TOP = -0.2;
export const SPOTS: readonly Spot[] = [
  { id: '00', x: LEFT - 0.06, z: TOP + CELL_D * 0.75, w: 0.12, d: CELL_D * 1.5 },
  { id: '0', x: LEFT - 0.06, z: TOP + CELL_D * 2.25, w: 0.12, d: CELL_D * 1.5 },
  ...Array.from({ length: 36 }, (_, i) => ({ id: String(i + 1), x: LEFT + (Math.floor(i / 3) + 0.5) * CELL_W, z: TOP + (2.5 - (i % 3)) * CELL_D, w: CELL_W, d: CELL_D })),
  { id: 'red', x: LEFT + 3 * CELL_W, z: TOP + 3 * CELL_D + 0.085, w: 6 * CELL_W, d: 0.17 },
  { id: 'black', x: LEFT + 9 * CELL_W, z: TOP + 3 * CELL_D + 0.085, w: 6 * CELL_W, d: 0.17 },
];
/** Your own stacks on the rail side, one for each chip */
export const STACKS = CASINO_BETS.map((worth, i) => ({ worth, x: 0.42 + i * 0.13, z: 0.47 }));
/** Metres the hand moves for a pixel of mouse */
const HAND_M = 0.0011;
const REACH = { x0: -0.24, x1: 1.27, z0: -0.22, z1: 0.54 };
const LEAN_M = 1.5;

export function spotAt(x: number, z: number): Spot | undefined {
  return SPOTS.find((s) => Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2);
}
export const wins = (spot: string, pocket: string): boolean => spot === pocket || spot === colourOf(pocket);

/** When the ball hits a fret, in seconds after it leaves the rim */
export const FRET_HITS = [0.12, 0.34, 0.47, 0.78, 0.9, 1.16, 1.36, 1.5, 1.63, 1.73, 1.81];
/** How high the wheel sits over the table's foot */
export const ROTOR_Y = 0.922;
const soft = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** Where the ball is, measured on the turning wheel: its angle, how far out and how high. It always ends in its pocket. */
export function ballAt(pocket: string, sec: number): { angle: number; r: number; y: number } {
  const home = WHEEL.indexOf(pocket as (typeof WHEEL)[number]) * ((Math.PI * 2) / WHEEL.length);
  const left = Math.max(0, LAND_SEC - sec), fall = LAND_SEC - DROP_SEC;
  const slow = 1.15; // rad/s², while it hops from pocket to pocket
  const lapping = Math.max(0, left - fall), hop = Math.min(left, fall);
  const angle = home - (slow * hop * hop + 2 * slow * fall * lapping + 0.36 * lapping * lapping);
  if (sec < DROP_SEC) return { angle, r: 0.484 - 0.012 * soft((sec - DROP_SEC + 1.6) / 1.6), y: 0.978 };
  const t = sec - DROP_SEC;
  let y = 0;
  for (let i = 0; i < FRET_HITS.length - 1; i++) {
    const a = FRET_HITS[i], b = FRET_HITS[i + 1];
    if (t > a && t < b) y = 0.19 * (b - a) * Math.sin(((t - a) / (b - a)) * Math.PI);
  }
  const inwards = soft(t / 0.5);
  return { angle, r: 0.472 + (0.281 - 0.472) * inwards, y: 0.978 + (ROTOR_Y + 0.0275 - 0.978) * inwards + y };
}

/** A chip on the table: where it lies and which one it is (CASINO_BETS) */
export type Chip = [spot: string, chip: number];
export const chipsWorth = (chips: readonly Chip[]): number => chips.reduce((n, [, c]) => n + CASINO_BETS[c], 0);
export const chipsWin = (chips: readonly Chip[], pocket: string): number => chips.reduce((n, [spot, c]) =>
  n + (wins(spot, pocket) ? CASINO_BETS[c] * CASINO_GAMES[spot === 'red' || spot === 'black' ? 'roulette_colour' : 'roulette_number'].winPays : 0), 0);

/** One throw of the ball. Its id starts with whoever threw it. */
export interface Spin { id: string; pocket: string; sec: number }
export interface RouletteTable { id: string; x: number; y: number; z: number; spin: Spin | null }
export interface Friend { peerId: string; inVehicle: boolean; roulette?: RouletteWire; lag?: number }
type Report = (text: string, tone?: 'info' | 'success' | 'alert' | 'gold') => void;

const TABLE_IDS = ['casino_roulette', 'casino_roulette_2'] as const;

export class Roulette {
  readonly tables: RouletteTable[];
  /** The table you lean over, and where your hand is on it */
  seat: { table: number; x: number; z: number; chip: number } | null = null;
  /** Your chips, on one table at a time, and whether the house has taken them */
  bets: { table: number; chips: Chip[]; taken: boolean } | null = null;
  /** Picks the pocket: 0 up to 1 */
  roll: () => number = Math.random;
  private spins = 0;
  private readonly over: string[] = [];
  private aimed = false;

  constructor(city: CityConfig) {
    this.tables = TABLE_IDS.flatMap((id) => {
      const place = city.placements[id];
      const prop = place && city.props.find((p) => p.id === `cas_${place.nodeId}`);
      return prop ? [{ id, x: prop.x, y: prop.baseY ?? 0, z: prop.z, spin: null }] : [];
    });
  }

  private near(a: AgentState, reach: number): number {
    if (!a.alive || a.vehicleId) return -1;
    return this.tables.findIndex((t) => Math.abs(a.pos.y - t.y) < 1.5
      && Math.hypot(Math.max(0, Math.abs(a.pos.x - t.x) - TABLE.w / 2), Math.max(0, Math.abs(a.pos.z - t.z) - TABLE.d / 2)) < reach);
  }
  private faces(a: AgentState, t: RouletteTable): boolean {
    return (t.x - a.pos.x) * Math.sin(a.yaw) + (t.z - a.pos.z) * Math.cos(a.yaw) > 0;
  }

  /** Chips may be laid: nobody has thrown yet, or the ball is still high on the rim */
  open(table: number): boolean {
    const { spin } = this.tables[table];
    return !spin || spin.sec < CLOSE_SEC;
  }
  /** Chips you have down that the house hasn't taken yet */
  private laid(): number { return this.bets && !this.bets.taken ? chipsWorth(this.bets.chips) : 0; }
  /** Why you can't lay this chip, or null */
  blocked(career: CareerEconomyState, chip: number): string | null { return casinoBlocked(career, CASINO_BETS[chip], this.laid()); }

  /** Null: nothing to do with roulette here. Empty: at the table with nothing to press. */
  prompt(a: AgentState): string | null {
    if (this.seat) {
      if (this.tables[this.seat.table].spin) return '';
      return this.bets?.chips.length ? '[E] Spin · [Right click] Take back' : '[E] Step away';
    }
    const i = this.near(a, 0.9);
    return i >= 0 && this.faces(a, this.tables[i]) ? '[E] Roulette' : null;
  }

  /** What the rest of the game may still do with the player's input while they lean over the table */
  steer(input: PlayerInput): PlayerInput {
    return { ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, lookDeltaX: 0, lookDeltaY: 0, wheel: 0, interact: false, drop: false, trade: false,
      fireSidearm: false, fireHeld: false, aim: false, selectSlot: null, toggleMask: false, maskHeld: false, toggleSuppressor: false, recover: false };
  }

  /** What friends hear about your table */
  news(): RouletteWire | undefined {
    const table = this.bets?.table ?? this.seat?.table;
    if (table === undefined) return undefined;
    const { spin } = this.tables[table];
    return { table, chips: (this.bets?.chips ?? []).map(([spot, c]) => [spot, c]), ...(spin ? { spin: { id: spin.id, pocket: spin.pocket, sec: Math.round(spin.sec * 100) / 100 } } : {}) };
  }

  /** Two balls thrown at the same moment: every game keeps the one whose id sorts first */
  private hear(friends: Iterable<Friend>): void {
    for (const { roulette: r, lag } of friends) {
      const t = r && this.tables[r.table];
      if (!t || !r.spin || this.over.includes(r.spin.id) || t.spin?.id === r.spin.id) continue;
      if (t.spin && (t.spin.sec >= CLOSE_SEC || t.spin.id < r.spin.id)) continue;
      t.spin = { id: r.spin.id, pocket: r.spin.pocket, sec: r.spin.sec + Math.max(0, lag ?? 0) };
    }
  }

  private turn(career: CareerEconomyState, dt: number): void {
    this.tables.forEach((t, i) => {
      if (!t.spin) return;
      t.spin.sec += dt;
      const { sec, pocket, id } = t.spin;
      const mine = this.bets?.table === i ? this.bets : null;
      if (mine && !mine.taken && sec >= CLOSE_SEC) {
        if (takeCasinoBets(career, chipsWorth(mine.chips), chipsWin(mine.chips, pocket))) mine.taken = true;
        else this.bets = null; // the cash went somewhere else, or a new day's limit is lower
      }
      if (sec < END_SEC) return;
      this.over.push(id);
      if (this.over.length > 8) this.over.shift();
      t.spin = null;
      if (mine?.taken) this.bets = null;
    });
    // paid once everyone has seen where the ball stopped, or straight away after closing the game on it
    const rolling = this.bets?.taken && (this.tables[this.bets.table].spin?.sec ?? END_SEC) < PAY_SEC;
    if (career.casinoOwes && !rolling) payCasinoWins(career);
  }

  /** True while leaning over a table has a use for the player's input */
  step(a: AgentState, me: string, career: CareerEconomyState, input: PlayerInput, dt: number, report: Report, friends: Iterable<Friend> = []): boolean {
    this.hear(friends);
    this.turn(career, dt);
    const click = input.fireSidearm, back = input.aim && !this.aimed;
    this.aimed = input.aim;
    if (!this.seat) {
      const i = input.interact ? this.near(a, 0.9) : -1;
      if (i < 0 || !this.faces(a, this.tables[i]) || (this.bets && this.bets.table !== i)) return false;
      this.seat = { table: i, x: STACKS[0].x, z: 0.3, chip: 0 };
      return true;
    }
    const { seat } = this;
    const { spin } = this.tables[seat.table];
    const walks = Math.abs(input.throttle) > 0.5 || Math.abs(input.strafe) > 0.5 || input.jump;
    const gone = this.near(a, LEAN_M) !== seat.table;
    if (gone || walks || (input.interact && !spin && !this.bets?.chips.length)) {
      this.seat = null;
      if (!spin) this.bets = null; // pick your chips back up
      return !gone && !walks;
    }
    seat.x = Math.max(REACH.x0, Math.min(REACH.x1, seat.x + input.lookDeltaX * HAND_M));
    seat.z = Math.max(REACH.z0, Math.min(REACH.z1, seat.z + input.lookDeltaY * HAND_M));
    if (input.selectSlot !== null && CASINO_BETS[input.selectSlot]) seat.chip = input.selectSlot;
    if (input.wheel) seat.chip = Math.max(0, Math.min(CASINO_BETS.length - 1, seat.chip + Math.sign(input.wheel)));
    if (this.open(seat.table)) {
      if (click) this.lay(career, report);
      if (back && this.bets) {
        this.bets.chips.pop();
        if (!this.bets.chips.length) this.bets = null;
      }
    }
    if (input.interact && !spin && this.bets?.chips.length) {
      const pocket = WHEEL[Math.min(WHEEL.length - 1, Math.floor(this.roll() * WHEEL.length))];
      this.tables[seat.table].spin = { id: `${me}:${Date.now().toString(36)}${++this.spins}`, pocket, sec: 0 };
    }
    return true;
  }

  private lay(career: CareerEconomyState, report: Report): void {
    const seat = this.seat!;
    const stack = STACKS.findIndex((s) => Math.hypot(seat.x - s.x, seat.z - s.z) < 0.06);
    if (stack >= 0) { seat.chip = stack; return; }
    const spot = spotAt(seat.x, seat.z);
    if (!spot) return;
    const no = this.blocked(career, seat.chip);
    if (no) return report(no, 'alert');
    if ((this.bets?.chips.length ?? 0) >= MOST_CHIPS) return;
    (this.bets ??= { table: seat.table, chips: [], taken: false }).chips.push([spot.id, seat.chip]);
  }
}
