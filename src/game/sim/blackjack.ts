import type { AgentState, CareerEconomyState, CityConfig, PlayerInput } from '../data/types';
import { CASINO_BETS, casinoBlocked, casinoRoomLeft, reviseCasinoWins, takeCasinoBets } from '../modes/casinoGamble';
import { seatedInput, STACK } from './roulette';
import { findPlacement } from '../data/sites';
import type { BlackjackWire } from '../../../server/types';

/**
 * Blackjack at the Pierlight Casino (#884). Up to four friends sit at one table, each with a hand of their own against
 * the same dealer. Six decks, shuffled for every round; the dealer stands on every 17, a blackjack pays 3 to 2, and two
 * cards can be doubled. Everyone plays at once: each seat has its own stretch of the shoe, so a round's seed and the
 * moves made are all it takes for every game to see the same cards. Drawn by render/blackjackRig.ts.
 */

/** 0 to 51: ace, 2 to 10, jack, queen, king of spades, then hearts, clubs and diamonds */
export type Card = number;
export const rankOf = (c: Card): number => c % 13;
const worth = (c: Card): number => Math.min(10, rankOf(c) + 1);

/** The best total that is not over 21, and whether an ace still counts as 11 in it */
export function total(cards: readonly Card[]): { n: number; soft: boolean } {
  const low = cards.reduce((n, c) => n + worth(c), 0);
  const soft = low <= 11 && cards.some((c) => worth(c) === 1);
  return { n: soft ? low + 10 : low, soft };
}
const natural = (cards: readonly Card[]): boolean => cards.length === 2 && total(cards).n === 21;

const DECKS = 6;
/** Cards kept for each hand: more than can ever be drawn to 21 from six decks is 21, and nobody gets near it */
const STRETCH = 21;
/** Where the map lets a body stand at the table's edge */
const STAND_Z = 1.14;
/**
 * The table's seats, from the dealer's right, in metres from its middle: where a player's body fits, the stool drawn for them (tucked in
 * closer), which way it faces, the betting circle, the hand and the stacks */
export const SEATS = [-0.96, -0.33, 0.33, 0.96].map((x) => {
  const outer = Math.abs(x) > 0.5, side = Math.sign(x);
  return {
    x: x * (outer ? 1.06 : 1.1), z: STAND_Z, stoolZ: outer ? 0.93 : 1.08, yaw: Math.PI + side * (outer ? 0.5 : 0.15),
    circle: { x: side * (outer ? 0.86 : 0.3), z: outer ? 0.13 : 0.24 },
    cards: { x: side * (outer ? 0.76 : 0.27), z: outer ? -0.06 : 0.055 },
    rail: { x: side * (outer ? 0.9 : 0.31), z: outer ? 0.27 : 0.395 },
  };
});
/** Where a seat's own stacks stand, one for each chip */
export const stackAt = (seat: number, chip: number): { x: number; z: number } => ({ x: SEATS[seat].rail.x + (chip - 1) * 0.085, z: SEATS[seat].rail.z });
export const TABLE = { w: 2.6, d: 1.3 } as const;

/** The first cards of six decks shuffled by this seed, as many as every hand could use */
export function shuffled(seed: number): Card[] {
  const shoe = Array.from({ length: DECKS * 52 }, (_, i) => i % 52);
  let s = seed >>> 0;
  const dice = () => { // mulberry32
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const need = (SEATS.length + 1) * STRETCH;
  for (let i = 0; i < need; i++) {
    const j = i + Math.floor(dice() * (shoe.length - i));
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe.slice(0, need);
}
let last: { seed: number; shoe: Card[] } | null = null;
const shoeOf = (seed: number): Card[] => (last?.seed === seed ? last : (last = { seed, shoe: shuffled(seed) })).shoe;
const stretch = (seed: number, hand: number): Card[] => shoeOf(seed).slice(hand * STRETCH, (hand + 1) * STRETCH);

export type Ending = 'blackjack' | 'bust' | '21' | 'stands' | 'doubled';
export interface Hand { cards: Card[]; doubled: boolean; /** Null: still to choose */ ending: Ending | null }
/** A seat's hand after these moves: h for another card, d for one more at twice the bet, s to stand */
export function playHand(seed: number, seat: number, moves: string): Hand {
  const from = stretch(seed, seat);
  const cards = from.slice(0, 2);
  if (natural(cards)) return { cards, doubled: false, ending: 'blackjack' };
  for (const move of moves) {
    if (move === 's') return { cards, doubled: false, ending: 'stands' };
    const doubled = move === 'd' && cards.length === 2;
    cards.push(from[cards.length]);
    const { n } = total(cards);
    if (n > 21) return { cards, doubled, ending: 'bust' };
    if (doubled) return { cards, doubled, ending: 'doubled' };
    if (n === 21) return { cards, doubled, ending: '21' };
  }
  return { cards, doubled: false, ending: null };
}
/** All the dealer's cards if they play their hand out. The second lies face down until then. */
export function dealerHand(seed: number): Card[] {
  const from = stretch(seed, SEATS.length);
  const cards = from.slice(0, 2);
  while (total(cards).n < 17) cards.push(from[cards.length]);
  return cards;
}
export const dealerHasBlackjack = (seed: number): boolean => natural(stretch(seed, SEATS.length).slice(0, 2));
/** With an ace or a ten showing, the dealer looks at the other card first */
export const dealerPeeks = (seed: number): boolean => [1, 10].includes(worth(stretch(seed, SEATS.length)[0]));

export type Result = 'blackjack' | 'win' | 'push' | 'lose';
/** How a hand ends. One that is not finished counts as it lies. */
export function resultOf(seed: number, seat: number, moves: string): Result {
  const { cards, ending } = playHand(seed, seat, moves);
  if (dealerHasBlackjack(seed)) return ending === 'blackjack' ? 'push' : 'lose';
  if (ending === 'blackjack') return 'blackjack';
  if (ending === 'bust') return 'lose';
  const mine = total(cards).n, theirs = total(dealerHand(seed)).n;
  return theirs > 21 || mine > theirs ? 'win' : mine === theirs ? 'push' : 'lose';
}
/** Clean Cash back for a bet, the bet included */
export function paysBack(seed: number, seat: number, moves: string, bet: number): number {
  const doubled = !dealerHasBlackjack(seed) && playHand(seed, seat, moves).doubled;
  return bet * (doubled ? 2 : 1) * { blackjack: 2.5, win: 2, push: 1, lose: 0 }[resultOf(seed, seat, moves)];
}

/** Seconds from one card to the next: in the deal, and when the dealer draws */
export const DEAL_GAP = 0.52;
export const DRAW_GAP = 0.85;
/** How long a card takes from the shoe to its place */
export const CARD_SEC = 0.36;
const PEEK_SEC = 1.2;
/** With friends at the table the dealer calls for last bets: longer while one of them has none down */
export const LAST_BETS_SEC = 5;
const CALL_SEC = 1;
/** Someone who does not choose stands after this long */
export const CHOOSE_SEC = 20;
/** And nobody holds up the table for longer than this */
const LONGEST_SEC = 90;
const REVEAL_SEC = 0.5;
const CLEAR_SEC = 3.6;
/** Most chips in one circle: a whole High Roller day is more, but not in one hand */
export const MOST_CHIPS = 40;

/** One round. `sec` runs from the first card, and is below 0 while the last bets go down. Its id starts with whoever asked for it. */
export interface Round {
  id: string;
  seed: number;
  sec: number;
  /** When every hand was played, and how many cards the dealer then draws */
  turn?: number;
  draws: number;
}
/** `side`: 1 with the players to the south of it, -1 when it is turned round and they sit to the north */
export interface BlackjackTable { id: string; x: number; y: number; z: number; side: 1 | -1; round: Round | null }
export interface Friend { peerId: string; bayIndex?: number; blackjack?: BlackjackWire; lag?: number }
/** A hand in the round on a table */
export interface Seated { who: string; seat: number; chips: readonly number[]; moves: string }
type Report = (text: string, tone?: 'info' | 'success' | 'alert' | 'gold') => void;

export const chipsWorth = (chips: readonly number[]): number => chips.reduce((n, c) => n + CASINO_BETS[c], 0);
/** When card `k` of the two leaves the shoe for the `i`th of `n` hands. The dealer's come last, as hand `n`. */
export const dealtAt = (i: number, k: number, n: number): number => (k * (n + 1) + i) * DEAL_GAP;
/** From here on the players choose */
export const openSec = (seed: number, n: number): number => dealtAt(n, 1, n) + CARD_SEC + 0.1 + (dealerPeeks(seed) ? PEEK_SEC : 0);
/** When the dealer's card `k` leaves the shoe, once every hand is played */
export const drawnAt = (turn: number, k: number): number => turn + REVEAL_SEC + (k - 1) * DRAW_GAP;
export const paySec = ({ turn, draws }: Round): number => (turn === undefined ? Infinity : turn + REVEAL_SEC + 0.7 + draws * DRAW_GAP);
export const endSec = (r: Round): number => paySec(r) + CLEAR_SEC;
/** When the dealer turns over the card that lies face down */
export const revealSec = ({ turn }: Round): number => (turn === undefined ? Infinity : turn + 0.15);

const TABLE_IDS = ['casino_blackjack_0', 'casino_blackjack_1', 'casino_blackjack_2'] as const;
/** Metres the hand moves for a pixel of mouse */
const HAND_M = 0.0011;
const LEAN_M = 1.5;
const HAND_REACH = 0.3;

export class Blackjack {
  readonly tables: BlackjackTable[];
  /** The table and stool you sit at, and where your hand is over the felt */
  seat: { table: number; seat: number; x: number; z: number } | null = null;
  /** Your chips, on one table at a time, whether the house has them, and what you did with the hand they bought */
  bets: { table: number; seat: number; chips: number[]; taken: boolean; moves: string } | null = null;
  /** Shuffles the cards: 0 up to 1 */
  roll: () => number = Math.random;
  private rounds = 0;
  private readonly over: string[] = [];
  private aimed = false;
  /** Seconds you have had to choose */
  private idle = 0;
  private friends: readonly Friend[] = [];

  constructor(city: CityConfig) {
    this.tables = TABLE_IDS.flatMap((id) => {
      const place = city.placements[id];
      const prop = place && city.props.find((p) => p.id === `cas_${place.nodeId}`);
      const node = place && findPlacement(city.sites, place)?.node;
      return prop && node ? [{ id, x: prop.x, y: prop.baseY ?? 0, z: prop.z, side: node.z > prop.z ? 1 : -1, round: null }] : [];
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
    return t && (a.pos.z - t.z) * t.side > TABLE.d / 2 - 0.2 && (t.x - a.pos.x) * Math.sin(a.yaw) + (t.z - a.pos.z) * Math.cos(a.yaw) > 0 ? i : -1;
  }
  private at(table: number): readonly (Friend & { blackjack: BlackjackWire })[] {
    return this.friends.filter((f): f is Friend & { blackjack: BlackjackWire } => f.blackjack?.table === table);
  }
  /** The nearest stool nobody has, or the one your chips are down from. -1 when the table is full. */
  private freeSeat(table: number, x: number): number {
    if (this.bets?.table === table) return this.bets.seat;
    const off = (i: number) => Math.abs(this.tables[table].x + this.tables[table].side * SEATS[i].x - x);
    const taken = new Set(this.at(table).map((f) => f.blackjack.seat));
    return SEATS.map((_, i) => i).filter((i) => !taken.has(i)).sort((i, k) => off(i) - off(k))[0] ?? -1;
  }
  seatAt(table: number, seat: number): { x: number; y: number; z: number; yaw: number } {
    const t = this.tables[table];
    return { x: t.x + t.side * SEATS[seat].x, y: t.y, z: t.z + t.side * SEATS[seat].z, yaw: SEATS[seat].yaw + (t.side > 0 ? 0 : Math.PI) };
  }

  /** Every hand in a table's round, in the order of the seats */
  hands(table: number): Seated[] {
    const { round } = this.tables[table];
    if (!round) return [];
    const mine = this.bets?.table === table && this.bets.taken ? [{ who: 'me', seat: this.bets.seat, chips: this.bets.chips, moves: this.bets.moves }] : [];
    return [...mine, ...this.at(table).flatMap(({ peerId, blackjack: b }) => (b.moves !== undefined && b.round?.id === round.id ? [{ who: peerId, seat: b.seat, chips: b.chips, moves: b.moves }] : []))]
      .sort((a, b) => a.seat - b.seat);
  }
  /** Chips may be laid: nobody has asked for cards yet, or the last bets are going down */
  open(table: number): boolean { return (this.tables[table].round?.sec ?? -1) < 0; }
  /** Your hand, while it is yours to play */
  choosing(): Hand | null {
    const { bets } = this, round = bets?.taken ? this.tables[bets.table].round : null;
    if (!round || round.turn !== undefined || dealerHasBlackjack(round.seed) || round.sec < openSec(round.seed, this.hands(bets!.table).length)) return null;
    const hand = playHand(round.seed, bets!.seat, bets!.moves);
    return hand.ending ? null : hand;
  }
  /** What you can still bet: your Dirty Cash or what's left of today's limit, whichever is less */
  spare(career: CareerEconomyState): number {
    return Math.min(casinoRoomLeft(career), career.dirtyCash) - (this.bets && !this.bets.taken ? chipsWorth(this.bets.chips) : 0);
  }
  canDouble(career: CareerEconomyState): boolean {
    return this.choosing()?.cards.length === 2 && this.spare(career) >= chipsWorth(this.bets!.chips);
  }
  /** How many chips stand in each of your stacks */
  rail(career: CareerEconomyState): number[] {
    const spare = this.spare(career);
    return CASINO_BETS.map((chip) => Math.max(0, Math.min(STACK, Math.floor(spare / chip))));
  }
  /** The stack of yours under your hand, or -1 */
  stackUnder(): number {
    const { seat } = this;
    return seat ? CASINO_BETS.findIndex((_, c) => { const s = stackAt(seat.seat, c); return Math.abs(seat.x - s.x) < 0.043 && Math.abs(seat.z - s.z) < 0.06; }) : -1;
  }

  /** Null: nothing to do with blackjack here. Empty: at the table with nothing to press. */
  prompt(a: AgentState, career: CareerEconomyState): string | null {
    if (this.seat) {
      if (this.choosing()) {
        const left = Math.ceil(CHOOSE_SEC - this.idle);
        return `[Click] Hit · [Right click] Stand${this.canDouble(career) ? ' · [E] Double' : ''}${left <= 5 ? ` · ${left}` : ''}`;
      }
      if (!this.open(this.seat.table)) return '';
      const some = Boolean(this.bets?.chips.length);
      if (this.tables[this.seat.table].round) return some ? '' : '[Click] Bet a chip';
      return some ? '[E] Deal · [Click] Add a chip · [Right click] Take one back' : '[Click] Bet a chip · [E] Step away';
    }
    const i = this.atTable(a);
    return i < 0 ? null : this.freeSeat(i, a.pos.x) < 0 ? 'Every seat is taken' : '[E] Blackjack';
  }

  steer(input: PlayerInput): PlayerInput { return seatedInput(input); }

  /** What your hand has won, from the moment the house takes the bet until the dealer pays it */
  get inAir(): number {
    const { bets } = this, round = bets?.taken ? this.tables[bets.table].round : null;
    return round && round.sec < paySec(round) ? paysBack(round.seed, bets!.seat, bets!.moves, chipsWorth(bets!.chips)) : 0;
  }

  /** What friends hear about your table */
  news(career: CareerEconomyState): BlackjackWire | undefined {
    const at = this.seat ?? this.bets;
    if (!at) return undefined;
    const { round } = this.tables[at.table];
    return { table: at.table, seat: at.seat, ...(this.seat ? { rail: this.rail(career) } : {}), chips: [...this.bets?.chips ?? []], ...(this.bets?.taken ? { moves: this.bets.moves } : {}),
      ...(round ? { round: { id: round.id, seed: round.seed, sec: Math.round(round.sec * 100) / 100, ...(round.turn === undefined ? {} : { turn: Math.round(round.turn * 100) / 100 }) } } : {}) };
  }

  private sitDown(a: AgentState, table: number, seat: number): void {
    const { x, z, yaw } = this.seatAt(table, seat);
    a.pos.x = x; a.pos.z = z; a.yaw = yaw;
    a.vel.x = a.vel.z = 0;
    this.seat = { table, seat, ...stackAt(seat, 1) };
  }
  /** When two sit down on one stool at the same moment, the lower peer id keeps it and the other moves along */
  private share(a: AgentState, me: string): void {
    const at = this.seat ?? this.bets;
    if (!at || this.bets?.taken || !this.at(at.table).some(({ peerId, blackjack: b }) => b.seat === at.seat && (peerId < me || b.moves !== undefined))) return;
    const { bets } = this;
    this.bets = null;
    const seat = this.freeSeat(at.table, this.seatAt(at.table, at.seat).x);
    if (bets && seat >= 0) this.bets = { ...bets, seat };
    if (!this.seat) return;
    if (seat < 0) this.seat = null;
    else this.sitDown(a, at.table, seat);
  }

  /** Two players asking for cards at the same moment: every game keeps the round whose id sorts first */
  private hear(): void {
    this.tables.forEach((t, i) => {
      for (const { blackjack: { round: r }, lag } of this.at(i)) {
        if (!r || this.over.includes(r.id)) continue;
        const { round } = t;
        if (round?.id === r.id) {
          // they saw the last hand finish before we did
          if (round.turn === undefined && r.turn !== undefined && !this.choosing()) this.dealerPlays(i, r.turn);
        } else if (!round || (round.sec < 0 && r.id < round.id)) {
          t.round = { id: r.id, seed: r.seed, sec: r.sec + Math.max(0, lag ?? 0), draws: 0 };
          if (r.turn !== undefined) this.dealerPlays(i, r.turn);
        }
      }
    });
  }

  private dealerPlays(table: number, turn: number): void {
    const round = this.tables[table].round!;
    round.turn = turn;
    const plays = !dealerHasBlackjack(round.seed) && this.hands(table).some(({ seat, moves }) => !['bust', 'blackjack'].includes(playHand(round.seed, seat, moves).ending ?? ''));
    round.draws = plays ? dealerHand(round.seed).length - 2 : 0;
  }

  private turn(career: CareerEconomyState, dt: number): void {
    this.tables.forEach((t, i) => {
      const { round } = t;
      if (!round) return;
      round.sec += dt;
      if (round.sec < 0) return;
      const mine = this.bets?.table === i ? this.bets : null;
      // chips laid as a round began that we only heard of later wait for the next one
      if (mine && !mine.taken && round.sec < 0.6) {
        if (takeCasinoBets(career, chipsWorth(mine.chips), paysBack(round.seed, mine.seat, '', chipsWorth(mine.chips)))) { mine.taken = true; this.idle = 0; }
        else this.bets = null; // the cash went somewhere else, or a new day's limit is lower
      }
      const hands = this.hands(i), opens = openSec(round.seed, hands.length);
      if (mine?.taken && this.choosing()) {
        this.idle += dt;
        if (this.idle >= CHOOSE_SEC || this.seat?.table !== i || round.sec > opens + LONGEST_SEC - 5) this.move(career, 's');
      }
      if (round.turn === undefined && round.sec >= opens && (dealerHasBlackjack(round.seed) || round.sec > opens + LONGEST_SEC || this.hands(i).every((h) => playHand(round.seed, h.seat, h.moves).ending))) this.dealerPlays(i, round.sec);
      if (round.sec < endSec(round)) return;
      this.over.push(round.id);
      if (this.over.length > 8) this.over.shift();
      t.round = null;
      if (mine?.taken) this.bets = null;
    });
  }

  /** Plays your hand on. What it wins as it now lies is written down at once, so closing the game here is the same as standing. */
  private move(career: CareerEconomyState, move: 'h' | 's' | 'd'): void {
    const bets = this.bets!, { seed } = this.tables[bets.table].round!, bet = chipsWorth(bets.chips);
    const was = paysBack(seed, bets.seat, bets.moves, bet);
    if (move === 'd' && !takeCasinoBets(career, bet, 0)) return;
    bets.moves += move;
    this.idle = 0;
    reviseCasinoWins(career, was, paysBack(seed, bets.seat, bets.moves, bet));
  }

  /** True while sitting at a table has a use for the player's input */
  step(a: AgentState, me: string, career: CareerEconomyState, input: PlayerInput, dt: number, report: Report, friends: Iterable<Friend> = []): boolean {
    this.friends = [...friends];
    this.hear();
    this.share(a, me);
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
    const { seat } = this, t = this.tables[seat.table];
    const walks = Math.abs(input.throttle) > 0.5 || Math.abs(input.strafe) > 0.5 || input.jump;
    const gone = this.near(a, LEAN_M) !== seat.table;
    if (gone || walks || (input.interact && !t.round && !this.bets?.chips.length)) {
      this.seat = null;
      if (!gone) a.pos.z += t.side * 0.25; // back off the stool
      if (!this.bets?.taken) this.bets = null; // pick your chips back up
      return !gone && !walks;
    }
    const { rail } = SEATS[seat.seat];
    seat.x = Math.max(rail.x - HAND_REACH, Math.min(rail.x + HAND_REACH, seat.x + input.lookDeltaX * HAND_M));
    seat.z = Math.max(rail.z - HAND_REACH, Math.min(rail.z + 0.08, seat.z + input.lookDeltaY * HAND_M));
    if (this.choosing()) {
      if (click) this.move(career, 'h');
      else if (right) this.move(career, 's');
      else if (input.interact && this.canDouble(career)) this.move(career, 'd');
      return true;
    }
    if (!this.open(seat.table)) return true;
    if (this.bets && this.spare(career) < 0) this.bets = null; // the cash went somewhere else, or a new day's limit is lower
    const circle = SEATS[seat.seat].circle;
    const key = input.selectSlot !== null && CASINO_BETS[input.selectSlot] ? input.selectSlot : -1;
    // a click on a stack bets a chip of it, one on the circle another like the last
    const chip = key >= 0 ? key : !click ? -1 : this.stackUnder() >= 0 ? this.stackUnder()
      : Math.hypot(seat.x - circle.x, seat.z - circle.z) < 0.1 ? this.bets?.chips.at(-1) ?? -1 : -1;
    if (chip >= 0) this.lay(career, chip, report);
    else if (right && this.bets) {
      this.bets.chips.pop();
      if (!this.bets.chips.length) this.bets = null;
    }
    if (input.interact && !t.round && this.bets?.chips.length) {
      const others = this.at(seat.table).filter((f) => f.blackjack.rail);
      const wait = others.some((f) => !f.blackjack.chips.length) ? LAST_BETS_SEC : others.length ? CALL_SEC : 0;
      t.round = { id: `${me}:${Date.now().toString(36)}${++this.rounds}`, seed: Math.floor(this.roll() * 2 ** 32), sec: -wait, draws: 0 };
    }
    return true;
  }

  private lay(career: CareerEconomyState, chip: number, report: Report): void {
    const chips = this.bets?.chips ?? [];
    if (chips.length >= MOST_CHIPS) return;
    if (this.spare(career) < CASINO_BETS[chip]) {
      const no = casinoBlocked(career, CASINO_BETS[chip], chipsWorth(chips));
      if (no) report(no, 'alert');
      return;
    }
    this.bets ??= { table: this.seat!.table, seat: this.seat!.seat, chips, taken: false, moves: '' };
    chips.push(chip);
  }
}
