import type { AgentState, CareerEconomyState, CityConfig, PlayerInput } from '../data/types';
import { CASINO_BETS, CASINO_GAMES, casinoBlocked, casinoRoomLeft, takeCasinoBets } from '../modes/casinoGamble';
import type { RouletteWire } from '../../../server/types';

/**
 * Roulette at the Pierlight Casino (#868). You take a seat, pick up a stack of chips, put it down on any bet a real
 * table has and send the ball round. Up to four friends sit at one table and bet on the same spin until the ball drops, each with piles
 * of their own. The state is plain data, so the view, the sounds and a friend's game all read the same
 * spin. Drawn by render/rouletteRig.ts.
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
/** Most chips one player may have on the table: a whole High Roller day in the smallest chip */
export const MOST_CHIPS = 100;
/** Chips in one of your stacks on the rail */
export const STACK = 10;

/** The table's layout in metres from its middle: x along it with the wheel at -x, z towards the players */
export const TABLE = { wheelX: -0.82, wheelZ: -0.1, w: 2.8, d: 1.4 } as const;
/** Somewhere a chip can lie: the pockets it wins on, and which of the casino's bets that makes it */
export interface Spot { id: string; x: number; z: number; w: number; d: number; covers: readonly string[]; game: keyof typeof CASINO_GAMES }
const CELL_W = 0.104, CELL_D = 0.125, LEFT = -0.1, TOP = -0.25;
/** The numbers' front edge */
const EDGE = TOP + 3 * CELL_D;
/** How near a line counts as on it */
const LINE = 0.036;
const GAMES: Record<number, Spot['game']> = { 1: 'roulette_number', 2: 'roulette_split', 3: 'roulette_street', 4: 'roulette_corner', 5: 'roulette_five', 6: 'roulette_line', 12: 'roulette_dozen', 18: 'roulette_even_money' };
const spot = (id: string, x: number, z: number, w: number, d: number, covers: readonly string[] = id.split('-')): Spot => ({ id, x, z, w, d, covers, game: GAMES[covers.length] });
const numbers = (test: (n: number) => boolean): string[] => Array.from({ length: 36 }, (_, i) => i + 1).filter(test).map(String);

/** Chips on the lines between numbers cover all the numbers they touch */
function lineSpots(): Spot[] {
  const out: Spot[] = [], along = CELL_W - LINE, across = CELL_D - LINE;
  for (let c = 0; c < 12; c++) {
    const mid = LEFT + (c + 0.5) * CELL_W, right = LEFT + (c + 1) * CELL_W, n = c * 3 + 1;
    for (let k = 0; k < 3; k++) {
      const z = TOP + (2.5 - k) * CELL_D, up = TOP + (2 - k) * CELL_D, a = n + k;
      if (c < 11) out.push(spot(`${a}-${a + 3}`, right, z, LINE, across));
      if (k < 2) out.push(spot(`${a}-${a + 1}`, mid, up, along, LINE));
      if (c < 11 && k < 2) out.push(spot(`${a}-${a + 1}-${a + 3}-${a + 4}`, right, up, LINE, LINE));
    }
    out.push(spot(`${n}-${n + 1}-${n + 2}`, mid, EDGE, along, LINE));
    if (c < 11) out.push(spot(numbers((m) => m >= n && m < n + 6).join('-'), right, EDGE, LINE, LINE));
  }
  // round the zeros
  out.push(spot('0-00', LEFT - 0.07, TOP + 1.5 * CELL_D, 0.09, LINE), spot('0-1', LEFT, TOP + 2.5 * CELL_D, LINE, across), spot('00-3', LEFT, TOP + 0.5 * CELL_D, LINE, across),
    spot('0-1-2', LEFT, TOP + 2 * CELL_D, LINE, LINE), spot('0-00-2', LEFT, TOP + 1.5 * CELL_D, LINE, LINE), spot('00-2-3', LEFT, TOP + CELL_D, LINE, LINE),
    spot('0-00-1-2-3', LEFT, EDGE, LINE, LINE));
  return out;
}
const HALVES: [string, (n: number) => boolean][] = [['low', (n) => n <= 18], ['even', (n) => n % 2 === 0], ['red', (n) => REDS.has(String(n))],
  ['black', (n) => !REDS.has(String(n))], ['odd', (n) => n % 2 === 1], ['high', (n) => n > 18]];
/** Everything on the layout. The lines come first, because they lie over the numbers' edges. */
export const SPOTS: readonly Spot[] = [
  ...lineSpots(),
  spot('00', LEFT - 0.06, TOP + CELL_D * 0.75, 0.12, CELL_D * 1.5),
  spot('0', LEFT - 0.06, TOP + CELL_D * 2.25, 0.12, CELL_D * 1.5),
  ...Array.from({ length: 36 }, (_, i) => spot(String(i + 1), LEFT + (Math.floor(i / 3) + 0.5) * CELL_W, TOP + (2.5 - (i % 3)) * CELL_D, CELL_W, CELL_D)),
  ...[1, 2, 3].map((k) => spot(`column${k}`, LEFT + 12 * CELL_W + 0.05, TOP + (3.5 - k) * CELL_D, 0.1, CELL_D, numbers((n) => (n - k) % 3 === 0))),
  ...[1, 2, 3].map((k) => spot(`dozen${k}`, LEFT + (k * 4 - 2) * CELL_W, EDGE + 0.055, 4 * CELL_W, 0.11, numbers((n) => Math.ceil(n / 12) === k))),
  ...HALVES.map(([id, test], i) => spot(id, LEFT + (i * 2 + 1) * CELL_W, EDGE + 0.175, 2 * CELL_W, 0.13, numbers(test))),
];
export const SPOT: ReadonlyMap<string, Spot> = new Map(SPOTS.map((s) => [s.id, s]));
/** A chip here lies on a line, between the numbers it covers */
export const onLine = (s: Spot): boolean => s.id.includes('-');
/** The stools along the players' side, and where the stacks of whoever sits there stand on the rail */
export const SEATS = [-0.42, 0.13, 0.68, 1.23].map((x) => ({ x, z: 1.12, railX: Math.min(x, 1.1) }));
export const RAIL_Z = 0.5;
/** Where a seat's own stacks stand, one for each chip */
export const stackX = (seat: number, chip: number): number => SEATS[seat].railX + (chip - 1) * 0.12;
/** Metres the hand moves for a pixel of mouse */
const HAND_M = 0.0011;
const REACH = { x0: -0.58, x1: 1.27, z0: -0.22, z1: 0.56 };
const LEAN_M = 1.5;

export function spotAt(x: number, z: number): Spot | undefined {
  return SPOTS.find((s) => Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2);
}
export const wins = (spot: string, pocket: string): boolean => SPOT.get(spot)?.covers.includes(pocket) ?? false;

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
  n + (wins(spot, pocket) ? CASINO_BETS[c] * CASINO_GAMES[SPOT.get(spot)!.game].winPays : 0), 0);

/** Chips on the wire and back: the same chip laid on the same spot in a row is one entry */
export function packChips(chips: readonly Chip[]): RouletteWire['chips'] {
  const out: RouletteWire['chips'] = [];
  for (const [spot, c] of chips) {
    const last = out[out.length - 1];
    if (last?.[0] === spot && last[1] === c) last[2]++;
    else out.push([spot, c, 1]);
  }
  return out;
}
/** A spot this table doesn't have is left out */
export const unpackChips = (wire: RouletteWire['chips']): Chip[] => wire.filter(([spot]) => SPOT.has(spot)).flatMap(([spot, c, n]) => Array.from({ length: n }, (): Chip => [spot, c]));

/** One throw of the ball. Its id starts with whoever threw it. */
export interface Spin { id: string; pocket: string; sec: number }
export interface RouletteTable { id: string; x: number; y: number; z: number; spin: Spin | null }
export interface Friend { peerId: string; inVehicle: boolean; bayIndex?: number; roulette?: RouletteWire; lag?: number }
type Report = (text: string, tone?: 'info' | 'success' | 'alert' | 'gold') => void;

/** What the rest of the game may still do with the player's input while they play at the casino */
export const seatedInput = (input: PlayerInput): PlayerInput => ({ ...input, throttle: 0, steer: 0, strafe: 0, sprint: false, jump: false, lookDeltaX: 0, lookDeltaY: 0, wheel: 0, interact: false, interactHeld: false, drop: false, give: false,
  fireSidearm: false, fireHeld: false, aim: false, selectSlot: null, toggleMask: false, maskHeld: false, toggleSuppressor: false, recover: false });

const TABLE_IDS = ['casino_roulette', 'casino_roulette_2'] as const;

export class Roulette {
  readonly tables: RouletteTable[];
  /** The table and stool you sit at, where your hand is over the felt, and the chips in it */
  seat: { table: number; seat: number; x: number; z: number; hand: number[] } | null = null;
  /** Your chips, on one table at a time, and whether the house has taken them */
  bets: { table: number; seat: number; chips: Chip[]; taken: boolean } | null = null;
  /** Picks the pocket: 0 up to 1 */
  roll: () => number = Math.random;
  private spins = 0;
  private readonly over: string[] = [];
  private aimed = false;
  /** Seats friends have, at each table */
  private theirs: Set<number>[] = [];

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
  /** The table you could sit down at from here, on the players' side of it */
  private atTable(a: AgentState): number {
    const i = this.near(a, 0.9), t = this.tables[i];
    return t && a.pos.z > t.z + TABLE.d / 2 - 0.2 && (t.x - a.pos.x) * Math.sin(a.yaw) + (t.z - a.pos.z) * Math.cos(a.yaw) > 0 ? i : -1;
  }
  /** The nearest stool nobody has, or the one your chips are down from. -1 when the table is full. */
  private freeSeat(table: number, x: number): number {
    if (this.bets?.table === table) return this.bets.seat;
    const off = (i: number) => Math.abs(this.tables[table].x + SEATS[i].x - x);
    return SEATS.map((_, i) => i).filter((i) => !this.theirs[table]?.has(i)).sort((i, k) => off(i) - off(k))[0] ?? -1;
  }
  /** Where someone in this seat is in the world, facing the table */
  seatAt(table: number, seat: number): { x: number; y: number; z: number; yaw: number } {
    const t = this.tables[table];
    return { x: t.x + SEATS[seat].x, y: t.y, z: t.z + SEATS[seat].z, yaw: Math.PI };
  }

  /** Chips may be laid: nobody has thrown yet, or the ball is still high on the rim */
  open(table: number): boolean {
    const { spin } = this.tables[table];
    return !spin || spin.sec < CLOSE_SEC;
  }
  /** What your chips on the table and in your hand are worth, until the house has taken them */
  private out(): number {
    return (this.bets && !this.bets.taken ? chipsWorth(this.bets.chips) : 0) + (this.seat?.hand.reduce((n, c) => n + CASINO_BETS[c], 0) ?? 0);
  }
  /** What you can still pick up: your Dirty Cash or what's left of today's limit, whichever is less */
  spare(career: CareerEconomyState): number { return Math.min(casinoRoomLeft(career), career.dirtyCash) - this.out(); }
  /** How many chips stand in each of your stacks. The ones in your hand came out of them. */
  rail(career: CareerEconomyState): number[] {
    const spare = this.spare(career);
    return CASINO_BETS.map((worth, c) => Math.max(0, Math.min(STACK - (this.seat?.hand.filter((h) => h === c).length ?? 0), Math.floor(spare / worth))));
  }
  /** The stack of yours under your hand */
  stackUnder(): number {
    const { seat } = this;
    return seat && Math.abs(seat.z - RAIL_Z) < 0.07 ? CASINO_BETS.findIndex((_, c) => Math.abs(seat.x - stackX(seat.seat, c)) < 0.06) : -1;
  }

  /** Null: nothing to do with roulette here. Empty: at the table with nothing to press. */
  prompt(a: AgentState): string | null {
    if (this.seat) {
      const place = this.seat.hand.length && this.open(this.seat.table) ? '[Click] Place all · [Right click] Place one' : '';
      if (this.tables[this.seat.table].spin) return place;
      if (this.bets?.chips.length) return place ? `${place} · [E] Spin` : '[E] Spin';
      return place || '[Click] Pick up a stack · [E] Step away';
    }
    const i = this.atTable(a);
    return i < 0 ? null : this.freeSeat(i, a.pos.x) < 0 ? 'Every seat is taken' : '[E] Roulette';
  }

  steer(input: PlayerInput): PlayerInput { return seatedInput(input); }

  /** What your chips won, from the moment the house takes them until everyone has seen where the ball stopped */
  get inAir(): number {
    const { bets } = this, spin = bets?.taken ? this.tables[bets.table].spin : null;
    return spin && spin.sec < PAY_SEC ? chipsWin(bets!.chips, spin.pocket) : 0;
  }

  /** What friends hear about your table */
  news(career: CareerEconomyState): RouletteWire | undefined {
    const at = this.seat ?? this.bets;
    if (!at) return undefined;
    const { spin } = this.tables[at.table];
    return { table: at.table, seat: at.seat, ...(this.seat ? { rail: this.rail(career) } : {}), chips: packChips(this.bets?.chips ?? []),
      ...(spin ? { spin: { id: spin.id, pocket: spin.pocket, sec: Math.round(spin.sec * 100) / 100 } } : {}) };
  }

  /** Friends' seats. When two sit down on one stool at the same moment, the lower peer id keeps it and the other moves along. */
  private seatFriends(a: AgentState, me: string, friends: readonly Friend[]): void {
    this.theirs = this.tables.map((_, i) => new Set(friends.flatMap(({ roulette: r }) => (r?.table === i ? [r.seat] : []))));
    const at = this.seat ?? this.bets;
    if (!at || !friends.some(({ peerId, roulette: r }) => r?.table === at.table && r.seat === at.seat && peerId < me)) return;
    const { bets } = this;
    this.bets = null;
    const seat = this.freeSeat(at.table, this.tables[at.table].x + SEATS[at.seat].x);
    // a fifth player who was too late gets up, but chips the house has taken still play
    this.bets = bets && (seat >= 0 || bets.taken) ? { ...bets, seat: Math.max(0, seat) } : null;
    if (!this.seat) return;
    if (seat < 0) this.seat = null;
    else this.sitDown(a, at.table, seat);
  }
  private sitDown(a: AgentState, table: number, seat: number): void {
    const { x, z, yaw } = this.seatAt(table, seat);
    a.pos.x = x; a.pos.z = z; a.yaw = yaw;
    a.vel.x = a.vel.z = 0;
    this.seat = { table, seat, x: SEATS[seat].railX, z: 0.42, hand: this.seat?.hand ?? [] };
  }

  /** Two balls thrown at the same moment: every game keeps the one whose id sorts first */
  private hear(friends: readonly Friend[]): void {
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
  }

  /** True while sitting at a table has a use for the player's input */
  step(a: AgentState, me: string, career: CareerEconomyState, input: PlayerInput, dt: number, report: Report, friends: Iterable<Friend> = []): boolean {
    const others = [...friends];
    this.hear(others);
    this.seatFriends(a, me, others);
    this.turn(career, dt);
    const click = input.fireSidearm, right = input.aim && !this.aimed;
    this.aimed = input.aim;
    if (!this.seat) {
      const i = input.interact ? this.atTable(a) : -1;
      const free = i >= 0 && (!this.bets || this.bets.table === i) ? this.freeSeat(i, a.pos.x) : -1;
      if (free < 0) return false;
      this.sitDown(a, i, free);
      return true;
    }
    const { seat } = this;
    const { spin } = this.tables[seat.table];
    const walks = Math.abs(input.throttle) > 0.5 || Math.abs(input.strafe) > 0.5 || input.jump;
    const gone = this.near(a, LEAN_M) !== seat.table;
    if (gone || walks || (input.interact && !spin && !this.bets?.chips.length)) {
      this.seat = null;
      if (!gone) a.pos.z += 0.4; // back off the stool
      if (!spin) this.bets = null; // pick your chips back up
      return !gone && !walks;
    }
    seat.x = Math.max(REACH.x0, Math.min(REACH.x1, seat.x + input.lookDeltaX * HAND_M));
    seat.z = Math.max(REACH.z0, Math.min(REACH.z1, seat.z + input.lookDeltaY * HAND_M));
    if (this.spare(career) < 0) seat.hand = []; // the cash went somewhere else, or a new day's limit is lower
    if (this.open(seat.table)) {
      if (input.selectSlot !== null && CASINO_BETS[input.selectSlot]) this.grab(career, input.selectSlot, true, report);
      if (click || right) this.use(career, click, report);
    }
    if (input.interact && !spin && this.bets?.chips.length) {
      const pocket = WHEEL[Math.min(WHEEL.length - 1, Math.floor(this.roll() * WHEEL.length))];
      this.tables[seat.table].spin = { id: `${me}:${Date.now().toString(36)}${++this.spins}`, pocket, sec: 0 };
    }
    return true;
  }

  /** The hand at work: a left click moves all of a stack, a right click one chip of it */
  private use(career: CareerEconomyState, all: boolean, report: Report): void {
    const seat = this.seat!, stack = this.stackUnder();
    if (stack >= 0) return this.grab(career, stack, all, report);
    const spot = spotAt(seat.x, seat.z)?.id;
    if (!spot) return;
    if (seat.hand.length) {
      const chips = this.bets?.chips ?? [];
      const down = seat.hand.splice(all ? 0 : -1).slice(0, MOST_CHIPS - chips.length);
      this.bets ??= { table: seat.table, seat: seat.seat, chips, taken: false };
      chips.push(...down.map((c): Chip => [spot, c]));
    } else if (this.bets) {
      // an empty hand takes its own chips back off the spot
      const { chips } = this.bets, here = chips.flatMap(([id], i) => (id === spot ? [i] : []));
      const up = new Set(all ? here : here.slice(-1));
      seat.hand = [...up].map((i) => chips[i][1]);
      this.bets.chips = chips.filter((_, i) => !up.has(i));
    }
    if (!this.bets?.chips.length) this.bets = null;
  }

  /** Takes a stack off the rail, or one chip of it. Clicking the stack your chips came from puts them back. */
  private grab(career: CareerEconomyState, chip: number, all: boolean, report: Report): void {
    const seat = this.seat!, had = seat.hand;
    if (all) {
      seat.hand = [];
      if (had.length && had.every((c) => c === chip)) return;
    }
    if (this.spare(career) < CASINO_BETS[chip]) {
      const no = casinoBlocked(career, CASINO_BETS[chip], this.out());
      seat.hand = had;
      if (no) report(no, 'alert');
      return;
    }
    if (all) seat.hand = Array(this.rail(career)[chip]).fill(chip);
    else if (had.length < MOST_CHIPS) had.push(chip);
  }
}
