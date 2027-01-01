import type { PlayerInput } from '../data/types';
import { migrateCareerSave } from '../modes/economy';
import { casinoCap, isHighRollerDay } from '../modes/casinoGamble';
import { CHOOSE_SEC, dealerHand, dealerHasBlackjack, endSec, LAST_BETS_SEC, MOST_CHIPS, openSec, paySec, paysBack, playHand, rankOf, resultOf, SEATS, shuffled, stackAt, total, type Friend, type Result } from '../sim/blackjack';
import { createEmptyPlayerInput } from '../sim/botAI';
import { validateClientMessage } from '../../../server/validators';
import { TICK_DT, type AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

/** Blackjack at the casino (#884), played with the same mouse and keys a player has. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const step = (h: AgentHarness, input: Partial<PlayerInput> = {}) => h.sim.step({ ...createEmptyPlayerInput(), ...input }, TICK_DT);
/** Sits down on the stool nearest `side` metres along the table */
function sit(h: AgentHarness, table = 0, side = -0.3): void {
  const t = h.sim.blackjack.tables[table];
  if (h.sim.getLocalVehicle()) { h.press('enter_exit'); h.wait(0.3); }
  h.cheatTeleport(t.x + t.side * side, t.z + t.side * 1.05, t.y, t.side > 0 ? Math.PI : 0);
  step(h);
  step(h, { interact: true });
  expect(h.sim.blackjack.seat?.table === table, `[E] at the table should sit you down: ${h.sim.getSnapshot().contextPrompt}`);
}
/** Bets a chip off one of your stacks */
function lay(h: AgentHarness, chip = 0): void {
  for (let i = 0; i < 8; i++) { const s = h.sim.blackjack.seat!, to = stackAt(s.seat, chip); step(h, { lookDeltaX: (to.x - s.x) / 0.0011, lookDeltaY: (to.z - s.z) / 0.0011 }); }
  step(h, { fireSidearm: true });
  step(h);
}
const hit = (h: AgentHarness) => { step(h, { fireSidearm: true }); step(h); };
const stand = (h: AgentHarness) => { step(h, { aim: true }); step(h); };
function purse(h: AgentHarness, dirty: number, clean = 0): void {
  const c = h.sim.career;
  for (let day = 1; day <= 5; day++) if (!isHighRollerDay({ week: 1, day })) { Object.assign(c, { week: 1, day }); break; }
  c.dirtyCash = dirty; c.cleanCash = clean; c.casinoBets = undefined; c.casinoOwes = undefined;
}
const dirty = (h: AgentHarness): number => h.sim.career.dirtyCash;
const clean = (h: AgentHarness): number => h.sim.career.cleanCash;
const round = (h: AgentHarness, table = 0) => h.sim.blackjack.tables[table].round;
const stacked = (h: AgentHarness, seed: number) => { h.sim.blackjack.roll = () => (seed + 0.5) / 2 ** 32; };
/** The first shuffle that deals this */
function shuffle(wanted: (seed: number) => boolean): number {
  for (let seed = 1; seed < 200_000; seed++) if (wanted(seed)) return seed;
  throw new Error('no such shuffle');
}
const until = (h: AgentHarness, done: () => boolean, most = 30): void => {
  for (let t = 0; t < most && !done(); t += TICK_DT) step(h);
  expect(done(), `waited ${most} s in vain: ${JSON.stringify(round(h))}`);
};
const turnOf = (h: AgentHarness) => until(h, () => h.sim.blackjack.choosing() !== null);
const over = (h: AgentHarness) => until(h, () => !round(h), 40);

/** What a careful player does, going by their cards and the one the dealer shows */
function sensible(seed: number, seat: number): string {
  if (dealerHasBlackjack(seed)) return '';
  const up = rankOf(dealerHand(seed)[0]) === 0 ? 11 : Math.min(10, rankOf(dealerHand(seed)[0]) + 1);
  let moves = '';
  for (;;) {
    const hand = playHand(seed, seat, moves);
    if (hand.ending) return moves;
    const { n, soft } = total(hand.cards), two = hand.cards.length === 2;
    const doubles = two && (soft ? up <= 6 && up >= (n >= 17 ? 3 : n >= 15 ? 4 : 5) && n <= 18 : (n === 11 && up < 11) || (n === 10 && up < 10) || (n === 9 && up >= 3 && up <= 6));
    const hits = soft ? n <= 17 || (n === 18 && up >= 9) : n <= 11 || (n === 12 && (up < 4 || up > 6)) || (n <= 16 && up > 6);
    moves += doubles ? 'd' : hits ? 'h' : 's';
  }
}

export const blackjackScenarios: { name: string; run: (h: AgentHarness) => void | Promise<void> }[] = [
  {
    name: "blackjack (#884): over many hands of sensible play the house stays ahead by a real casino's edge",
    run: () => {
      let bet = 0, back = 0;
      const ends: Record<Result, number> = { blackjack: 0, win: 0, push: 0, lose: 0 };
      const hands = 480_000;
      for (let r = 0, seed = 12345; r < hands / SEATS.length; r++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        for (let seat = 0; seat < SEATS.length; seat++) {
          const moves = sensible(seed, seat);
          bet += !dealerHasBlackjack(seed) && playHand(seed, seat, moves).doubled ? 2 : 1;
          back += paysBack(seed, seat, moves, 1);
          ends[resultOf(seed, seat, moves)]++;
        }
      }
      const edge = 1 - back / bet;
      expect(edge > 0.004 && edge < 0.016, `the house should keep about 1%, not ${(edge * 100).toFixed(2)}%`);
      const part = (r: Result) => ends[r] / hands;
      expect(Math.abs(part('blackjack') - 0.0453) < 0.002, `one hand in 22 is a blackjack: ${part('blackjack')}`);
      expect(part('lose') > part('win') + part('blackjack') && part('push') > 0.07 && part('push') < 0.1, `hands end as on a real table: ${JSON.stringify(ends)}`);
      // standing on everything, or always asking for more, is worse than that
      for (const always of ['s', 'hhhhhhhhhhhh']) {
        let paid = 0;
        for (let seed = 1; seed <= 20_000; seed++) paid += paysBack(seed * 7919, 0, always, 1);
        expect(paid / 20_000 < 0.9, `no good playing "${always[0]}" all the time: ${paid / 20_000}`);
      }
    },
  },
  {
    name: 'blackjack (#884): real cards, real totals, and a dealer who draws to 17 and stands on it',
    run: () => {
      const A = 0, K = 12;
      for (const [cards, n, soft] of [[[A, K], 21, true], [[A, 13], 12, true], [[A, 13, K], 12, false], [[A, 5], 17, true], [[9, 10, 11], 30, false], [[A, 13, 26, 39], 14, true]] as const)
        expect(total(cards).n === n && total(cards).soft === soft, `${cards} is ${JSON.stringify(total(cards))}, not ${n}`);
      const seen = new Map<number, number>();
      for (let seed = 0; seed < 5000; seed++) {
        const shoe = shuffled(seed * 104729), copies = new Map<number, number>();
        for (const c of shoe) { copies.set(c, (copies.get(c) ?? 0) + 1); seen.set(c, (seen.get(c) ?? 0) + 1); }
        expect([...copies.values()].every((n) => n <= 6), 'no more than six of any card in six decks');
        const dealer = dealerHand(seed * 104729);
        expect(total(dealer).n >= 17 && (dealer.length === 2 || total(dealer.slice(0, -1)).n < 17), `the dealer stopped on ${total(dealer).n}`);
      }
      const even = (5000 * (SEATS.length + 1) * 21) / 52;
      expect(seen.size === 52 && [...seen.values()].every((n) => Math.abs(n / even - 1) < 0.05), 'every card comes as often as the others');
    },
  },
  {
    name: 'blackjack (#884): bet with the mouse, hit, stand, and the dealer pays a win in Clean Cash',
    run: (h) => {
      const { blackjack } = h.sim;
      purse(h, 5000);
      sit(h);
      const at = { ...h.sim.getLocalAgent().pos }, yaw = h.sim.getLocalAgent().yaw, { seat } = blackjack.seat!;
      lay(h, 1); lay(h, 0); lay(h, 0);
      expect(blackjack.bets?.chips.join('') === '100', `one of $1,000 and two of $250: ${blackjack.bets?.chips}`);
      stand(h); // a right click takes the last chip back
      expect(blackjack.bets?.chips.join('') === '10' && blackjack.rail(h.sim.career).join() === '10,3,1' && dirty(h) === 5000, 'chips are yours until the cards come');
      stacked(h, shuffle((s) => resultOf(s, seat, 'hs') === 'win' && resultOf(s, seat, 's') === 'lose' && !playHand(s, seat, 'h').ending && !dealerHasBlackjack(s)));
      step(h, { interact: true });
      step(h);
      expect(dirty(h) === 3750 && clean(h) === 0, `the house takes the bet: ${dirty(h)}`);
      hit(h);
      expect(blackjack.bets!.moves === '', 'nothing to choose while the cards are still coming');
      turnOf(h);
      expect(h.sim.getSnapshot().contextPrompt === '[Click] Hit · [Right click] Stand · [E] Double', `what you can do: ${h.sim.getSnapshot().contextPrompt}`);
      hit(h);
      expect(blackjack.choosing()?.cards.length === 3 && !h.sim.getSnapshot().contextPrompt?.includes('Double'), 'a third card, and too late to double');
      stand(h);
      expect(!blackjack.choosing() && clean(h) === 0, 'nothing gives the result away before the dealer pays');
      until(h, () => round(h)!.sec >= paySec(round(h)!) + 0.05);
      expect(clean(h) === 2500, `$1,250 wins $1,250: $${clean(h)}`);
      over(h);
      expect(!blackjack.bets && blackjack.seat && clean(h) === 2500, 'the table is cleared for another go');
      const a = h.sim.getLocalAgent();
      expect(Math.hypot(a.pos.x - at.x, a.pos.z - at.z) < 0.05 && a.yaw === yaw, 'the mouse moves the hand, not the player');
      step(h, { interact: true });
      expect(!blackjack.seat, '[E] with no chips down steps away');
    },
  },
  {
    name: 'blackjack (#884): doubling, a blackjack, a push, a bust and the dealer\'s own blackjack pay what they should',
    run: (h) => {
      sit(h);
      const { blackjack } = h.sim, { seat } = blackjack.seat!;
      const play = (seed: number, moves: string, cash = 2000) => {
        purse(h, cash);
        lay(h, 1); stacked(h, seed); step(h, { interact: true }); step(h);
        for (const m of moves) { turnOf(h); if (m === 'd') { step(h, { interact: true }); step(h); } else if (m === 'h') hit(h); else stand(h); }
        const played = blackjack.bets!.moves;
        over(h);
        return { left: dirty(h), won: clean(h), played };
      };
      const is = (result: Result, moves: string) => (s: number) => resultOf(s, seat, moves) === result && !dealerHasBlackjack(s) && playHand(s, seat, moves).ending !== null && playHand(s, seat, '').ending === null;
      let got = play(shuffle(is('win', 'd')), 'd');
      expect(got.left === 0 && got.won === 4000, `a doubled $1,000 wins $2,000: ${JSON.stringify(got)}`);
      got = play(shuffle(is('lose', 'd')), 'd');
      expect(got.left === 0 && got.won === 0, `and loses both: ${JSON.stringify(got)}`);
      got = play(shuffle((s) => resultOf(s, seat, '') === 'blackjack'), '');
      expect(got.left === 1000 && got.won === 2500, `a blackjack pays 3 to 2: ${JSON.stringify(got)}`);
      got = play(shuffle(is('push', 's')), 's');
      expect(got.left === 1000 && got.won === 1000, `a push gives the bet back: ${JSON.stringify(got)}`);
      got = play(shuffle((s) => is('lose', 'h')(s) && playHand(s, seat, 'h').ending === 'bust'), 'h');
      expect(got.left === 1000 && got.won === 0, `over 21 loses: ${JSON.stringify(got)}`);
      got = play(shuffle((s) => dealerHasBlackjack(s) && playHand(s, seat, '').ending === null), '');
      expect(got.left === 1000 && got.won === 0 && got.played === '', `the dealer's blackjack ends it before you choose: ${JSON.stringify(got)}`);
      got = play(shuffle((s) => dealerHasBlackjack(s) && playHand(s, seat, '').ending === 'blackjack'), '');
      expect(got.won === 1000, `two blackjacks are a push: ${JSON.stringify(got)}`);
      // no cash for a second bet: [E] does nothing
      purse(h, 1000);
      lay(h, 1); stacked(h, shuffle(is('win', 's'))); step(h, { interact: true }); turnOf(h);
      step(h, { interact: true }); step(h);
      expect(blackjack.bets!.moves === '' && !blackjack.canDouble(h.sim.career), 'nobody doubles cash they do not have');
      stand(h); over(h);
      expect(clean(h) === 2000, 'the hand goes on as it was');
    },
  },
  {
    name: 'blackjack (#884): closing the game in the middle of a hand is the same as standing on it',
    run: (h) => {
      sit(h);
      const { blackjack } = h.sim, { seat } = blackjack.seat!;
      const closes = (seed: number, hits: number) => {
        purse(h, 1000);
        lay(h, 1); stacked(h, seed); step(h, { interact: true }); step(h);
        for (let i = 0; i < hits; i++) { turnOf(h); hit(h); }
        const saved = migrateCareerSave(JSON.parse(JSON.stringify(h.sim.career)));
        expect(saved.dirtyCash === 0 && saved.cleanCash === 0, `the bet is gone from the save: ${saved.dirtyCash}`);
        blackjack.bets = null; blackjack.tables[0].round = null; // what a reload leaves
        step(h);
        return clean(h);
      };
      const fair = (s: number) => !dealerHasBlackjack(s) && !playHand(s, seat, '').ending;
      expect(closes(shuffle((s) => fair(s) && resultOf(s, seat, '') === 'win'), 0) === 2000, 'a hand that wins as it lies is paid');
      expect(closes(shuffle((s) => fair(s) && resultOf(s, seat, '') === 'lose'), 0) === 0, 'a losing one stays lost');
      expect(closes(shuffle((s) => fair(s) && resultOf(s, seat, '') === 'win' && playHand(s, seat, 'h').ending === 'bust'), 1) === 0, 'so does one that went over 21');
      expect(closes(shuffle((s) => fair(s) && resultOf(s, seat, '') === 'lose' && resultOf(s, seat, 'h') === 'win'), 1) === 2000, 'and a card that turned it round counts');
    },
  },
  {
    name: 'blackjack (#884): every stool of every table can be walked up to, and its player faces the dealer',
    run: (h) => {
      const { blackjack } = h.sim, me = h.sim.getLocalAgent();
      expect(blackjack.tables.length === 3, 'three tables');
      purse(h, 5000);
      blackjack.tables.forEach((t, i) => SEATS.forEach((s, k) => {
        sit(h, i, s.x);
        expect(blackjack.seat!.seat === k, `table ${i}: the nearest stool is ${k}, not ${blackjack.seat!.seat}, from ${JSON.stringify(me.pos)}`);
        const to = { x: t.x - me.pos.x, z: t.z - me.pos.z }, far = Math.hypot(to.x, to.z);
        expect((to.x * Math.sin(me.yaw) + to.z * Math.cos(me.yaw)) / far > 0.9, `table ${i}, stool ${k} looks away from the table`);
        const at = { ...me.pos };
        h.wait(0.2);
        expect(Math.hypot(me.pos.x - at.x, me.pos.z - at.z) < 0.03, `table ${i}, stool ${k} is in something's way`);
        step(h, { interact: true });
        expect(!blackjack.seat, 'and up again');
      }));
    },
  },
  {
    name: 'blackjack (#884): someone who does not choose stands, and walking off leaves the hand to play out',
    run: (h) => {
      sit(h);
      const { blackjack } = h.sim, { seat } = blackjack.seat!;
      const wins = shuffle((s) => !dealerHasBlackjack(s) && !playHand(s, seat, '').ending && resultOf(s, seat, '') === 'win');
      purse(h, 1000);
      lay(h, 1); stacked(h, wins); step(h, { interact: true }); turnOf(h);
      h.wait(CHOOSE_SEC - 2);
      expect(blackjack.choosing() && /· [12]$/.test(h.sim.getSnapshot().contextPrompt ?? ''), `the last seconds are counted: ${h.sim.getSnapshot().contextPrompt}`);
      h.wait(3);
      expect(blackjack.bets?.moves === 's', 'then you stand');
      over(h);
      expect(clean(h) === 2000, 'and are paid');
      purse(h, 1000);
      lay(h, 1); stacked(h, wins); step(h, { interact: true }); turnOf(h);
      step(h, { throttle: 1 });
      expect(!blackjack.seat && blackjack.bets, 'the chips stay when you get up');
      over(h);
      expect(clean(h) === 2000 && dirty(h) === 0, 'and the dealer still pays them');
      // before the cards come, your chips come with you
      purse(h, 1000); sit(h); lay(h, 1); step(h, { throttle: 1 });
      expect(!blackjack.seat && !blackjack.bets && dirty(h) === 1000, 'nothing was bet');
      sit(h); h.cheatInjured('police'); h.wait(0.1);
      expect(Boolean(h.sim.career.critical) && !blackjack.seat, 'critically injured, you fall off the stool');
    },
  },
  {
    name: "blackjack (#884): bets count towards the casino's one daily limit, doubles too",
    run: (h) => {
      purse(h, 100_000);
      sit(h);
      const { blackjack, career } = h.sim, cap = casinoCap(career), { seat } = blackjack.seat!;
      for (let i = 0; i < 3; i++) lay(h, 2);
      stacked(h, shuffle((s) => !dealerHasBlackjack(s) && !playHand(s, seat, '').ending));
      step(h, { interact: true }); turnOf(h);
      expect(!blackjack.canDouble(career), 'a second $7,500 does not fit under $10,000');
      stand(h); over(h);
      expect(h.sim.roulette.spare(career) === cap - 7500, 'the roulette table takes only what is left');
      lay(h, 2); lay(h, 0);
      expect(blackjack.bets?.chips.join('') === '2' && blackjack.spare(career) === 0, `and so does this one: ${blackjack.bets?.chips}`);
      blackjack.bets = null;
      purse(h, 100_000);
      for (let i = 0; i < MOST_CHIPS + 5; i++) step(h, { selectSlot: 0 });
      expect((blackjack.bets as { chips: number[] } | null)?.chips.length === MOST_CHIPS, 'number keys bet too, up to a full circle');
    },
  },
  ...(['tabs', 'server'] as const).map((link) => ({
    name: `blackjack (#884): two friends play one round against the same dealer (${link})`,
    run: coop(link, (room, earned) => {
      const a = room.join('Alex', { delayMs: 40 }), b = room.join('Noor', { delayMs: 40 });
      room.tick(1);
      for (const [h, side] of [[a, -0.3], [b, 0.3]] as const) { purse(h, 5000); room.recount(h); sit(h, 0, side); room.tick(0.3); }
      const [seatA, seatB] = [a, b].map((h) => h.sim.blackjack.seat!.seat);
      expect(seatA !== seatB, 'each on a stool of their own');
      const seed = shuffle((s) => !dealerHasBlackjack(s) && !playHand(s, seatA, 'h').ending && !playHand(s, seatB, '').ending && resultOf(s, seatA, 'hs') === 'win' && resultOf(s, seatB, 's') === 'lose');
      for (const h of [a, b]) stacked(h, seed);
      lay(a, 1);
      step(a, { interact: true });
      room.tick(1);
      expect(round(b)?.id === round(a)?.id && round(a)!.sec < -LAST_BETS_SEC + 1.5, `the dealer waits for a friend with nothing down: ${JSON.stringify(round(b))}`);
      lay(b, 0); // still time
      room.tick(LAST_BETS_SEC + openSec(seed, 2));
      const hands = (h: AgentHarness) => JSON.stringify(h.sim.blackjack.hands(0).map(({ seat, chips }) => [seat, chips, playHand(round(h)!.seed, seat, '').cards]));
      expect(hands(a) === hands(b) && a.sim.blackjack.hands(0).length === 2, `both see the same two hands: ${hands(a)} and ${hands(b)}`);
      hit(a); stand(b);
      room.tick(1);
      expect(b.sim.blackjack.hands(0).find((x) => x.seat === seatA)?.moves === 'h', 'Noor sees the card Alex took');
      expect(round(a)!.turn === undefined && round(b)!.turn === undefined, 'and the dealer waits until Alex is done too');
      stand(a);
      room.tick(0.5);
      const [ra, rb] = [round(a)!, round(b)!];
      expect(ra.turn !== undefined && rb.turn !== undefined && ra.draws === rb.draws && Math.abs((ra.sec - ra.turn) - (rb.sec - rb.turn)) < 0.2, `one dealer, playing one hand: ${JSON.stringify([ra, rb])}`);
      room.tick(endSec(ra) - ra.sec + 0.5);
      expect(clean(a) === 2000 && clean(b) === 0 && dirty(a) === 4000 && dirty(b) === 4750, `each for their own bet: ${clean(a)} and ${clean(b)}`);
      earned(a, 1000); earned(b, -250);
      expect(!round(a) && !round(b), 'it does not start again on old news');
      // both ask for cards at once
      lay(a, 0); lay(b, 0); room.tick(0.3);
      step(a, { interact: true }); step(b, { interact: true });
      room.tick(1.5);
      expect(round(a)?.id && round(a)?.id === round(b)?.id && a.sim.blackjack.hands(0).length === 2, `two calls at once become one round: ${JSON.stringify([round(a), round(b)])}`);
      const before = [clean(a) + dirty(a), clean(b) + dirty(b)], won = [seatA, seatB].map((s) => paysBack(round(a)!.seed, s, '', 250));
      room.tick(CHOOSE_SEC + 25);
      expect(!round(a) && !round(b) && clean(a) + dirty(a) === before[0] + won[0] && clean(b) + dirty(b) === before[1] + won[1], 'nobody chose, so both stood');
      earned(a, won[0] - 250); earned(b, won[1] - 250);
    }),
  })),
  {
    name: 'blackjack (#884): four stools to a table, and a friend who leaves does not hold up the dealer',
    run: (h) => {
      purse(h, 5000);
      const { blackjack } = h.sim, me = h.sim.getLocalAgent();
      const tick = (friends: Friend[], input: Partial<PlayerInput> = {}) => blackjack.step(me, 'm', h.sim.career, { ...createEmptyPlayerInput(), ...input }, TICK_DT, () => {}, friends);
      const friend = (peerId: string, seat: number): Friend => ({ peerId, blackjack: { table: 0, seat, rail: [1, 1, 1], chips: [0] } });
      sit(h);
      const first = blackjack.seat!.seat;
      lay(h);
      tick([friend('z', first)]);
      expect(blackjack.seat!.seat === first, 'a higher id moves, not you');
      tick([friend('a', first)]);
      expect(blackjack.seat!.seat !== first && blackjack.bets?.seat === blackjack.seat!.seat, 'a lower id keeps the stool, and your chips move along with you');
      tick([], { throttle: 1 });
      const full = SEATS.map((_, i) => friend(`f${i}`, i));
      tick(full); tick(full, { interact: true });
      expect(!blackjack.seat && blackjack.prompt(me, h.sim.career) === 'Every seat is taken', 'no room for a fifth');
      tick(full.slice(0, 3), { interact: true });
      const at = blackjack.seat as { seat: number } | null;
      expect(at?.seat === 3, 'the one free stool is yours');
      tick([], { selectSlot: 0 });
      const seed = shuffle((s) => !dealerHasBlackjack(s) && [0, 3].every((k) => !playHand(s, k, '').ending));
      stacked(h, seed); tick([], { interact: true });
      const slow = (): Friend[] => [{ peerId: 'f0', blackjack: { table: 0, seat: 0, chips: [0], moves: '', round: { id: round(h)!.id, seed, sec: round(h)!.sec } } }];
      for (let t = 0; t < openSec(seed, 2) + 0.2; t += TICK_DT) tick(slow());
      tick(slow(), { aim: true });
      for (let t = 0; t < 2; t += TICK_DT) tick(slow());
      expect(round(h)!.turn === undefined, 'the dealer waits for them');
      tick([]);
      expect(round(h)!.turn !== undefined, 'but not once they are gone');
    },
  },
  {
    name: 'blackjack (#884): the crew server drops a hand it cannot make sense of and keeps the player',
    run: () => {
      const state = (blackjack: unknown) => validateClientMessage({ type: 'state', payload: { name: 'A', archetype: 'sedan', bayIndex: 1, inVehicle: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, peerId: 'p1', blackjack } });
      const kept = (b: unknown) => { const m = state(b) as { ok: boolean; msg?: { payload: { blackjack?: unknown } } }; expect(m.ok, `the player should be kept: ${JSON.stringify(m)}`); return m.msg!.payload.blackjack; };
      const good = { table: 2, seat: 3, rail: [10, 0, 2], chips: [2, 0, 1], moves: 'hhs', round: { id: 'p:1', seed: 4_294_967_295, sec: -3.5, turn: 9 } };
      expect(JSON.stringify(kept(good)) === JSON.stringify(good), `a real hand passes: ${JSON.stringify(kept(good))}`);
      for (const bad of [{ ...good, table: 3 }, { ...good, seat: 4 }, { ...good, chips: [3] }, { ...good, chips: Array(41).fill(0) }, { ...good, chips: 'x' }, 7, null]) expect(kept(bad) === undefined, `should be dropped: ${JSON.stringify(bad)}`);
      for (const [key, bad] of [['moves', 'hx'], ['moves', 'h'.repeat(99)], ['rail', [99, 0, 0]], ['round', { id: 'x', seed: 1.5, sec: 1 }], ['round', { id: 'x', seed: 1, sec: 9999 }]] as const)
        expect(!(key in (kept({ ...good, [key]: bad }) as object)), `${key} ${JSON.stringify(bad)} should be left out`);
    },
  },
];
