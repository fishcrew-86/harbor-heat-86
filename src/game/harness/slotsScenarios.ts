import type { PlayerInput } from '../data/types';
import { CASINO_BETS, CASINO_DAILY_CAP, isHighRollerDay } from '../modes/casinoGamble';
import { migrateCareerSave } from '../modes/economy';
import { createEmptyPlayerInput } from '../sim/botAI';
import { endSec, paySec, reelAt, REELS, shows, slotPays, STOPS, stopSec, teases, type SlotsFriend, type Stops } from '../sim/slots';
import { validateClientMessage } from '../../../server/validators';
import { TICK_DT, type AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

/** Slot machines at the casino (#883), played with the same mouse and keys a player has. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const step = (h: AgentHarness, input: Partial<PlayerInput> = {}) => h.sim.step({ ...createEmptyPlayerInput(), ...input }, TICK_DT);
const open = (h: AgentHarness): number => h.sim.slots.machines.findIndex((m) => m.open);
function stand(h: AgentHarness, machine = open(h)): void {
  if (h.sim.getLocalVehicle()) { h.press('enter_exit'); h.wait(0.3); }
  const s = h.sim.slots.standAt(machine);
  h.cheatTeleport(s.x, s.z, s.y, s.yaw);
  step(h);
  step(h, { interact: true });
  expect(h.sim.slots.seat?.machine === machine, `[E] should put you at machine ${machine}: ${h.sim.getSnapshot().contextPrompt}`);
}
function stops(h: AgentHarness, at: Stops): void {
  const next = at.map((s) => (s + 0.5) / STOPS);
  h.sim.slots.roll = () => next.shift() ?? 0;
}
const pull = (h: AgentHarness) => { step(h, { fireSidearm: true }); step(h); };
function purse(h: AgentHarness, dirty: number): void {
  const c = h.sim.career;
  for (let day = 1; day <= 5; day++) if (!isHighRollerDay({ week: 1, day })) { Object.assign(c, { week: 1, day }); break; }
  c.dirtyCash = dirty; c.cleanCash = 0; c.casinoBets = undefined; c.casinoOwes = undefined;
}
const cash = (h: AgentHarness) => `${h.sim.career.dirtyCash}/${h.sim.career.cleanCash}`;
const every = (see: (s: Stops) => void) => { for (let a = 0; a < STOPS; a++) for (let b = 0; b < STOPS; b++) for (let c = 0; c < STOPS; c++) see([a, b, c]); };
const SEVENS: Stops = [REELS[0].indexOf('seven'), REELS[1].indexOf('seven'), REELS[2].indexOf('seven')];
const LEMONS: Stops = [REELS[0].indexOf('lemon'), REELS[1].indexOf('lemon'), REELS[2].indexOf('lemon')];
const NOTHING: Stops = [REELS[0].indexOf('seven'), REELS[1].indexOf('plum'), REELS[2].indexOf('lemon')];

export const slotsScenarios: { name: string; run: (h: AgentHarness) => void | Promise<void> }[] = [
  {
    name: "slots (#883): over every way the reels can stop, the real payout keeps a real machine's edge for the house",
    run: () => {
      for (const reel of REELS) expect(reel.length === STOPS && reel.filter((s) => s === 'seven').length === 1, 'twenty pictures on each reel, one of them a seven');
      let back = 0, hits = 0, jackpots = 0;
      every((s) => { const pays = slotPays(s); back += pays; if (pays) hits++; if (pays === 100) { jackpots++; expect(shows(s).join() === 'seven,seven,seven', 'only three sevens pay the jackpot'); } });
      expect(back === 7208, `8,000 pulls of $1 should pay back $7,208, not $${back}`);
      expect(hits > 8000 * 0.3 && hits < 8000 * 0.5, `a win of some kind about two pulls in five: ${hits}`);
      expect(jackpots === 1, `${jackpots} ways to the jackpot`);
    },
  },
  {
    name: 'slots (#883): the reels you watch stop one after another on the pictures that pay, before any money moves',
    run: () => every((s) => {
      if ((s[0] * 7 + s[1] * 3 + s[2]) % 23) return;
      const from: Stops = [(s[1] + 4) % STOPS, s[2], s[0]], end = endSec(s);
      for (let r = 0; r < 3; r++) {
        if (r) expect(stopSec(s, r) - stopSec(s, r - 1) > 0.5, 'one after another');
        expect(Math.abs(reelAt({ stops: s, from, sec: end }, r) - s[r]) < 0.01, `reel ${r} should rest on ${s[r]}`);
        expect(stopSec(s, r) < paySec(s), 'paid after the last one');
        let was = from[r];
        for (let t = 0; t < stopSec(s, r); t += 1 / 60) {
          const now = reelAt({ stops: s, from, sec: t }, r);
          expect(now >= was - 1e-9 && now - was < 1, `reel ${r} jumped from ${was} to ${now} at ${t.toFixed(2)} s`);
          was = now;
        }
        const last = reelAt({ stops: s, from, sec: stopSec(s, r) - 1e-6 }, r), off = ((last - s[r]) % STOPS + STOPS) % STOPS;
        expect(Math.min(off, STOPS - off) < 0.01, `reel ${r} should arrive at ${s[r]}, not ${last}`);
      }
      expect(teases(s) === (stopSec(s, 2) > 3.5), 'two big pictures keep the last reel turning');
    }),
  },
  {
    name: 'slots (#883): walk up, change the bet, pull the lever, and a win is Clean Cash once the reels have stopped',
    run: (h) => {
      purse(h, 5000);
      stand(h);
      const at = { ...h.sim.getLocalAgent().pos };
      expect(/Pull for \$250/.test(h.sim.getSnapshot().contextPrompt ?? ''), `${h.sim.getSnapshot().contextPrompt}`);
      step(h, { aim: true }); step(h, { aim: true }); step(h);
      expect(h.sim.slots.seat?.bet === 1, 'a right click is the next bet, once');
      stops(h, LEMONS);
      pull(h);
      expect(cash(h) === '4000/0', `the bet is taken with the pull: ${cash(h)}`);
      pull(h);
      expect(cash(h) === '4000/0', 'one pull at a time');
      h.wait(paySec(LEMONS) - 0.3);
      expect(cash(h) === '4000/0', 'nothing gives the result away while a reel turns');
      h.wait(0.4);
      expect(cash(h) === '4000/4000', `three lemons pay 4 for 1: ${cash(h)}`);
      step(h, { selectSlot: 2 });
      stops(h, NOTHING);
      pull(h); // the coins need not run out first
      h.wait(endSec(NOTHING) + 0.1);
      expect(cash(h) === '1500/4000', `a losing $2,500: ${cash(h)}`);
      const a = h.sim.getLocalAgent();
      expect(Math.hypot(a.pos.x - at.x, a.pos.z - at.z) < 0.05, 'you stay where you stand');
      pull(h);
      expect(cash(h) === '1500/4000' && !h.sim.slots.machines[h.sim.slots.seat!.machine].spin, 'no pull without the cash for it');
      step(h, { interact: true });
      expect(!h.sim.slots.seat, '[E] steps away');
    },
  },
  {
    name: 'slots (#883): closing the game mid-spin keeps a win and never gives a losing bet back, and walking off changes nothing',
    run: (h) => {
      purse(h, 1000);
      stand(h);
      const reload = () => migrateCareerSave(JSON.parse(JSON.stringify(h.sim.career)));
      stops(h, NOTHING); pull(h); h.wait(1);
      let saved = reload();
      expect(saved.dirtyCash === 750 && !saved.casinoOwes, 'the lost bet is gone from the save');
      h.wait(3);
      stops(h, SEVENS); pull(h); h.wait(1);
      saved = reload();
      expect(saved.dirtyCash === 500 && saved.cleanCash === 0 && saved.casinoOwes === 25_000, `the save remembers the jackpot: ${saved.casinoOwes}`);
      h.sim.slots.machines.forEach((m) => { m.spin = null; }); (h.sim.slots as unknown as { mine: null }).mine = null; // what a reload leaves
      step(h);
      expect(cash(h) === '500/25000', `and pays it: ${cash(h)}`);
      stops(h, LEMONS); pull(h); step(h, { throttle: 1 });
      expect(!h.sim.slots.seat, 'you walked off');
      h.wait(endSec(LEMONS));
      expect(cash(h) === '250/26000', `it still pays: ${cash(h)}`);
      // a ball and reels at once: each is paid when it has stopped, not with the other
      h.sim.career.casinoOwes = 700;
      stand(h); stops(h, LEMONS); pull(h);
      expect(h.sim.career.cleanCash === 26_700 && h.sim.career.casinoOwes === 1000, `only what is still in the air waits: ${cash(h)}`);
    },
  },
  {
    name: 'slots (#883): pulls count towards the same daily limit as the tables',
    run: (h) => {
      purse(h, 100_000);
      stand(h);
      step(h, { selectSlot: 2 });
      for (let i = 0; i < 6; i++) { stops(h, NOTHING); pull(h); h.wait(endSec(NOTHING) + 0.1); }
      expect(h.sim.career.dirtyCash === 100_000 - CASINO_DAILY_CAP, `it took $${100_000 - h.sim.career.dirtyCash}`);
      expect(h.sim.roulette.spare(h.sim.career) === 0, 'the roulette table takes nothing more either');
    },
  },
  {
    name: 'slots (#883): every bank has machines you can walk up to, and a machine nobody can stand at offers nothing',
    run: (h) => {
      const { slots } = h.sim;
      expect(slots.machines.length >= 50 && new Set(slots.machines.filter((m) => m.open).map((m) => `${m.z}`)).size >= 6, `${slots.machines.filter((m) => m.open).length} of ${slots.machines.length} can be played`);
      if (h.sim.getLocalVehicle()) { h.press('enter_exit'); h.wait(0.3); }
      purse(h, CASINO_BETS[0]);
      slots.machines.forEach((m, i) => {
        if (!m.open) return;
        const s = slots.standAt(i);
        h.cheatTeleport(s.x, s.z, s.y, s.yaw);
        h.wait(0.2);
        expect(h.sim.getSnapshot().contextPrompt === '[E] Play the slots', `machine ${i}: ${h.sim.getSnapshot().contextPrompt}`);
        step(h, { interact: true });
        h.wait(0.3);
        const a = h.sim.getLocalAgent().pos;
        expect((slots.seat as { machine: number } | null)?.machine === i && Math.hypot(a.x - s.x, a.z - s.z) < 0.15, `machine ${i}: you are pushed ${Math.hypot(a.x - s.x, a.z - s.z).toFixed(2)} m away from it`);
        step(h, { interact: true });
      });
    },
  },
  ...(['tabs', 'server'] as const).map((link) => ({
    name: `slots (#883): a friend standing by sees the same reels stop on the same pictures (${link})`,
    run: coop(link, (room, earned) => {
      const a = room.join('Alex', { delayMs: 40 }), b = room.join('Noor', { delayMs: 40 });
      room.tick(1);
      for (const h of [a, b]) { purse(h, 5000); room.recount(h); }
      const at = open(a), s = a.sim.slots.standAt(at);
      stand(a, at);
      if (b.sim.getLocalVehicle()) { b.press('enter_exit'); b.wait(0.3); }
      b.cheatTeleport(s.x, s.z, s.y, s.yaw);
      room.tick(0.5);
      expect(b.sim.getSnapshot().contextPrompt === 'Someone is playing this one', `one player to a machine: ${b.sim.getSnapshot().contextPrompt}`);
      step(b, { interact: true });
      expect(!b.sim.slots.seat, 'and [E] does not push in');
      stops(a, SEVENS);
      pull(a);
      room.tick(1);
      const seen = (h: AgentHarness) => h.sim.slots.machines[at];
      const [mine, theirs] = [seen(a).spin, seen(b).spin];
      expect(mine && theirs && mine.id === theirs.id && theirs.stops.join() === SEVENS.join() && Math.abs(mine.sec - theirs.sec) < 0.2, `one pull: ${JSON.stringify([mine, theirs])}`);
      room.tick(endSec(SEVENS));
      expect(!seen(a).spin && !seen(b).spin && seen(b).rest.join() === SEVENS.join(), 'the reels stay where they stopped, and it does not start again on old news');
      expect(a.sim.career.cleanCash === 25_000 && b.sim.career.cleanCash === 0, 'only the one who pulled is paid');
      earned(a, 25_000 - 250);
      step(a, { interact: true });
      room.tick(0.5);
      b.cheatTeleport(s.x, s.z, s.y, s.yaw);
      step(b); step(b, { interact: true });
      expect((b.sim.slots.seat as { machine: number } | null)?.machine === at, 'free again once they step away');
    }),
  })),
  {
    name: 'slots (#883): the lower id keeps a machine two walked up to at once, and critically injured you fall away from it',
    run: (h) => {
      purse(h, 5000);
      stand(h);
      const { slots } = h.sim, me = h.sim.getLocalAgent(), at = slots.seat!.machine;
      const tick = (peerId: string) => slots.step(me, 'm', h.sim.career, createEmptyPlayerInput(), TICK_DT, () => {}, [{ peerId, slots: { machine: at, bet: 0, here: true } } satisfies SlotsFriend]);
      tick('z');
      expect(slots.seat, 'a higher id steps back, not you');
      tick('a');
      expect(!slots.seat, 'a lower id keeps it');
      stand(h);
      h.cheatInjured('police');
      h.wait(0.1);
      expect(Boolean(h.sim.career.critical) && !slots.seat, 'you lie by the machine');
    },
  },
  {
    name: 'slots (#883): the crew server drops a machine it cannot make sense of and keeps the player',
    run: () => {
      const kept = (slots: unknown) => {
        const m = validateClientMessage({ type: 'state', payload: { name: 'A', archetype: 'sedan', bayIndex: 1, inVehicle: false, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, peerId: 'p1', slots } }) as { ok: boolean; msg?: { payload: { slots?: { spin?: unknown } } } };
        expect(m.ok, 'the player should be kept');
        return m.msg!.payload.slots;
      };
      const good = { machine: 12, bet: 2, here: true, spin: { id: 'p:1', stops: [0, 19, 7], sec: 3 } };
      expect(JSON.stringify(kept(good)) === JSON.stringify(good), `a real machine passes: ${JSON.stringify(kept(good))}`);
      for (const bad of [{ machine: -1, bet: 0 }, { machine: 1.5, bet: 0 }, { machine: 3, bet: 3 }, { machine: 999, bet: 0 }, 'x', null]) expect(kept(bad) === undefined, `should be dropped: ${JSON.stringify(bad)}`);
      for (const spin of [{ id: 'x', stops: [0, 1], sec: 1 }, { id: 'x', stops: [0, 1, 20], sec: 1 }, { id: 'x', stops: [0, 1, 2], sec: 99 }]) expect(!kept({ machine: 1, bet: 0, spin })?.spin, `so is a pull no machine makes: ${JSON.stringify(spin)}`);
    },
  },
];
