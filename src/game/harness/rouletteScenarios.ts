import type { PlayerInput } from '../data/types';
import { createInitialCareerState, migrateCareerSave } from '../modes/economy';
import { CASINO_BETS, CASINO_DAILY_CAP, CASINO_GAMES, casinoCap, casinoReturn, casinoRoomLeft, HIGH_ROLLER_CAP, isHighRollerDay, takeCasinoBets } from '../modes/casinoGamble';
import { createEmptyPlayerInput } from '../sim/botAI';
import { ballAt, chipsWin, CLOSE_SEC, colourOf, END_SEC, LAND_SEC, PAY_SEC, SPOTS, spotAt, STACKS, WHEEL, type Chip } from '../sim/roulette';
import { validateClientMessage } from '../../../server/validators';
import { TICK_DT, type AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

/** Roulette at the casino (#868), played with the same mouse and keys a player has. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const step = (h: AgentHarness, input: Partial<PlayerInput> = {}) => h.sim.step({ ...createEmptyPlayerInput(), ...input }, TICK_DT);
function sit(h: AgentHarness, table = 0): void {
  const t = h.sim.roulette.tables[table];
  if (h.sim.getLocalVehicle()) { h.press('enter_exit'); h.wait(0.3); }
  h.cheatTeleport(t.x + 0.5, t.z + 1.15, t.y, Math.PI);
  step(h);
  step(h, { interact: true });
  expect(h.sim.roulette.seat?.table === table, `[E] at the table should lean over it: ${h.sim.getSnapshot().contextPrompt}`);
}
/** Moves the hand there with the mouse and clicks */
function click(h: AgentHarness, x: number, z: number): void {
  for (let i = 0; i < 8; i++) { const s = h.sim.roulette.seat!; step(h, { lookDeltaX: (x - s.x) / 0.0011, lookDeltaY: (z - s.z) / 0.0011 }); }
  step(h, { fireSidearm: true });
}
const lay = (h: AgentHarness, id: string) => { const s = SPOTS.find((x) => x.id === id)!; click(h, s.x, s.z); };
const pick = (h: AgentHarness, chip: number) => click(h, STACKS[chip].x, STACKS[chip].z);
const lands = (h: AgentHarness, pocket: string) => { h.sim.roulette.roll = () => (WHEEL.indexOf(pocket as (typeof WHEEL)[number]) + 0.5) / WHEEL.length; };
function purse(h: AgentHarness, dirty: number, clean = 0): void {
  const c = h.sim.career;
  c.dirtyCash = dirty; c.cleanCash = clean; c.casinoBets = undefined; c.casinoOwes = undefined;
}
const dirty = (h: AgentHarness) => h.sim.career.dirtyCash;
const clean = (h: AgentHarness): number => h.sim.career.cleanCash;
const ball = (h: AgentHarness) => h.sim.roulette.tables[0].spin;
/** The first work day of this kind */
function dayThatIs(high: boolean): { week: number; day: number } {
  for (let day = 1; day <= 5; day++) if (isHighRollerDay({ week: 1, day }) === high) return { week: 1, day };
  throw new Error('no such day');
}

export const rouletteScenarios: { name: string; run: (h: AgentHarness) => void | Promise<void> }[] = [
  {
    name: "roulette (#868): a real double-zero wheel, and the house wins over time by a real casino's edge",
    run: () => {
      expect(WHEEL.length === 38 && new Set(WHEEL).size === 38, '38 different pockets');
      for (const c of ['red', 'black'] as const) expect(WHEEL.filter((p) => colourOf(p) === c).length === 18, `18 ${c} pockets`);
      WHEEL.forEach((p, i) => { const next = WHEEL[(i + 1) % 38]; expect(colourOf(p) !== colourOf(next), `${p} and ${next} are neighbours of one colour`); });
      for (const [id, game] of Object.entries(CASINO_GAMES)) {
        const back = casinoReturn(game);
        expect(back >= 0.85 && back < 1, `${id} should keep a real house edge, up to 15%: it returns ${back} per $1`);
      }
      // one $1,000 chip on every kind of bet, once for each pocket
      for (const spot of ['red', 'black', '0', '00', '17']) {
        const chips: Chip[] = [[spot, 1]];
        const back = WHEEL.reduce((n, p) => n + chipsWin(chips, p), 0);
        expect(back === 36_000, `38 spins at $1,000 on ${spot} should pay back $36,000, not $${back}`);
      }
      for (const s of SPOTS) expect(spotAt(s.x, s.z)?.id === s.id, `${s.id} should be under its own middle`);
    },
  },
  {
    name: 'roulette (#868): the ball you watch always comes to rest in the pocket that pays',
    run: () => {
      const turn = Math.PI * 2;
      WHEEL.forEach((p, i) => {
        const rest = ballAt(p, LAND_SEC), pocket = Math.round((((rest.angle % turn) + turn) % turn) / (turn / 38)) % 38;
        expect(pocket === i, `${p} came to rest in ${WHEEL[pocket]}`);
      });
      let was = ballAt('17', 0);
      for (let t = 1 / 60; t < END_SEC; t += 1 / 60) {
        const now = ballAt('17', t);
        expect(now.angle >= was.angle - 1e-9 && now.angle - was.angle < 0.25, `the ball jumps at ${t.toFixed(2)} s`);
        expect(Math.abs(now.r - was.r) < 0.02 && Math.abs(now.y - was.y) < 0.02, `the ball leaps at ${t.toFixed(2)} s`);
        was = now;
      }
    },
  },
  {
    name: 'roulette (#868): lay chips with the mouse, spin with [E], and win Clean Cash when the ball lands',
    run: (h) => {
      Object.assign(h.sim.career, dayThatIs(false));
      purse(h, 5000);
      sit(h);
      const at = { ...h.sim.getLocalAgent().pos }, yaw = h.sim.getLocalAgent().yaw;
      pick(h, 1); lay(h, 'red');
      pick(h, 0); lay(h, '7'); lay(h, '8');
      step(h, { aim: true }); step(h); // right click takes the last one back
      expect(JSON.stringify(h.sim.roulette.bets?.chips) === '[["red",1],["7",0]]', `chips: ${JSON.stringify(h.sim.roulette.bets?.chips)}`);
      expect(dirty(h) === 5000, 'chips are yours until the betting closes');
      lands(h, '7');
      step(h, { interact: true });
      h.wait(CLOSE_SEC + 0.1);
      expect(dirty(h) === 3750 && clean(h) === 0, 'the house takes the bets when the ball is about to drop');
      lay(h, 'black');
      expect(h.sim.roulette.bets?.chips.length === 2, 'no more bets');
      h.wait(LAND_SEC - CLOSE_SEC);
      expect(clean(h) === 0, 'nothing gives the result away before the dealer pays');
      h.wait(PAY_SEC - LAND_SEC);
      expect(clean(h) === 2000 + 9000, `red and 7 should pay $11,000, not $${clean(h)}`);
      h.wait(END_SEC - PAY_SEC + 0.2);
      expect(!h.sim.roulette.bets && !h.sim.roulette.tables[0].spin && h.sim.roulette.seat, 'the table is cleared for another go');
      const a = h.sim.getLocalAgent();
      expect(Math.hypot(a.pos.x - at.x, a.pos.z - at.z) < 0.05 && a.yaw === yaw, 'the mouse moves the hand, not the player');
      step(h, { interact: true });
      expect(!h.sim.roulette.seat, '[E] with no chips down steps away');
    },
  },
  {
    name: 'roulette (#868): a losing chip is gone, and closing the game on a rolling ball changes nothing',
    run: (h) => {
      Object.assign(h.sim.career, dayThatIs(false));
      purse(h, 1000);
      sit(h);
      lay(h, 'black'); lands(h, '0'); step(h, { interact: true });
      h.wait(END_SEC + 0.2);
      expect(dirty(h) === 750 && clean(h) === 0, 'zero beats black');
      lay(h, 'red'); lands(h, '1'); step(h, { interact: true });
      h.wait(CLOSE_SEC + 0.2);
      const saved = migrateCareerSave(JSON.parse(JSON.stringify(h.sim.career)));
      expect(saved.dirtyCash === 500 && saved.cleanCash === 0 && saved.casinoOwes === 500, `the save remembers the win: ${saved.casinoOwes}`);
      h.sim.roulette.bets = null; h.sim.roulette.tables[0].spin = null; // what a reload leaves
      step(h);
      expect(clean(h) === 500 && !h.sim.career.casinoOwes, 'and pays it');
      // stepping away before the spin picks the chips back up; walking off during one leaves them in play
      lay(h, 'red'); step(h, { throttle: 1 });
      expect(!h.sim.roulette.seat && !h.sim.roulette.bets && dirty(h) === 500, 'your chips come with you');
      sit(h); lay(h, 'red'); lands(h, '3'); step(h, { interact: true }); step(h, { throttle: 1 });
      h.wait(END_SEC);
      expect(dirty(h) === 250 && clean(h) === 1000, 'the bet still counts after you walk off');
    },
  },
  {
    name: 'roulette (#868): the casino takes so much a day, more on two High Roller days a week, and starts over each day',
    run: (h) => {
      const sevens = Array.from({ length: 60 }, (_, w) => Array.from({ length: 7 }, (_, d) => w * 7 + d)
        .map((n) => isHighRollerDay({ week: 1 + Math.floor(n / 5), day: 1 + (n % 5) })));
      sevens.forEach((days, w) => expect(days.filter(Boolean).length === 2, `seven-day week ${w + 1} has ${days.filter(Boolean).length} High Roller days`));
      expect(new Set(sevens.map((days) => days.join())).size > 3, 'they should not be the same days every week');
      const c = createInitialCareerState();
      Object.assign(c, dayThatIs(true));
      expect(casinoCap(c) === HIGH_ROLLER_CAP && HIGH_ROLLER_CAP > CASINO_DAILY_CAP, 'a High Roller day takes more');
      Object.assign(c, dayThatIs(false));
      c.dirtyCash = 100_000;
      while (takeCasinoBets(c, Math.max(...CASINO_BETS), 0));
      expect(c.dirtyCash === 100_000 - CASINO_DAILY_CAP && !takeCasinoBets(c, 1, 0), `it took $${100_000 - c.dirtyCash}`);
      expect(casinoRoomLeft(migrateCareerSave(JSON.parse(JSON.stringify(c)))) === 0, 'a reload does not reset it');
      const { week, day } = c;
      c.day = day === 5 ? 1 : day + 1;
      expect(casinoRoomLeft(c) === casinoCap(c), 'the next day it starts over');
      Object.assign(c, { week: week + 5 * 4, day });
      expect(casinoRoomLeft(c) === casinoCap(c), 'so does the same weekday in another week');
      // chips on the felt count before they are taken
      Object.assign(h.sim.career, dayThatIs(false));
      purse(h, 100_000);
      sit(h); pick(h, 2);
      for (let i = 0; i < 6; i++) lay(h, 'red');
      expect(h.sim.roulette.bets?.chips.length === CASINO_DAILY_CAP / 2500, `${h.sim.roulette.bets?.chips.length} chips of $2,500 fit under the limit`);
      purse(h, 600); h.sim.roulette.bets = null; pick(h, 0);
      for (let i = 0; i < 4; i++) lay(h, 'red');
      expect((h.sim.roulette.bets as { chips: Chip[] } | null)?.chips.length === 2, 'nobody bets cash they do not have');
    },
  },
  ...(['tabs', 'server'] as const).map((link) => ({
    name: `roulette (#868): friends at one table bet on the same spin and see it land together (${link})`,
    run: coop(link, (room, earned) => {
      const a = room.join('Alex', { delayMs: 40 }), b = room.join('Noor', { delayMs: 40 });
      room.tick(1);
      for (const h of [a, b]) { Object.assign(h.sim.career, dayThatIs(false)); purse(h, 5000); room.recount(h); sit(h); }
      lay(a, 'red'); lay(b, 'black');
      room.tick(0.5);
      const seen = [...b.sim.roomSync.peers.values()][0]?.roulette;
      expect(seen?.table === 0 && JSON.stringify(seen.chips) === '[["red",0]]', `Noor should see Alex's chip: ${JSON.stringify(seen)}`);
      lands(a, '5'); lands(b, '6');
      step(a, { interact: true });
      room.tick(1);
      const [mine, theirs] = [ball(a), ball(b)];
      expect(mine && theirs && mine.id === theirs.id && Math.abs(mine.sec - theirs.sec) < 0.2, `one ball: ${JSON.stringify([mine, theirs])}`);
      lay(b, '5'); // still time
      room.tick(PAY_SEC);
      expect(a.sim.career.cleanCash === 500 && b.sim.career.cleanCash === 9000, `paid $${a.sim.career.cleanCash} and $${b.sim.career.cleanCash}`);
      earned(a, 250);
      earned(b, 9000 - 500);
      room.tick(END_SEC - PAY_SEC + 0.5);
      expect(!ball(a) && !ball(b), 'it does not start again on old news');
      // both throw at once: every game keeps the same ball
      lay(a, 'red'); lay(b, 'red');
      step(a, { interact: true }); step(b, { interact: true });
      room.tick(1);
      expect(ball(a)?.id === ball(b)?.id, 'two throws at once become one');
    }),
  })),
  {
    name: 'roulette (#868): the crew server drops a table it cannot make sense of and keeps the player',
    run: () => {
      const state = (roulette: unknown) => validateClientMessage({ type: 'state', payload: { name: 'A', archetype: 'sedan', bayIndex: 1, inVehicle: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, peerId: 'p1', roulette } });
      const kept = (r: unknown) => { const m = state(r) as { ok: boolean; msg?: { payload: { roulette?: unknown } } }; expect(m.ok, `the player should be kept: ${JSON.stringify(m)}`); return m.msg!.payload.roulette; };
      const good = { table: 1, chips: [['red', 2], ['00', 0], ['36', 1]], spin: { id: 'p:1', pocket: '17', sec: 3 } };
      expect(JSON.stringify(kept(good)) === JSON.stringify(good), `a real table passes: ${JSON.stringify(kept(good))}`);
      for (const bad of [{ table: 2, chips: [] }, { table: 0, chips: [['37', 0]] }, { table: 0, chips: [['red', 3]] }, { table: 0, chips: Array(41).fill(['red', 0]) }, 'red']) expect(kept(bad) === undefined, `should be dropped: ${JSON.stringify(bad).slice(0, 60)}`);
      expect(!(kept({ table: 0, chips: [], spin: { id: 'x', pocket: '99', sec: 1 } }) as { spin?: unknown }).spin, 'so is a pocket no wheel has');
    },
  },
];
