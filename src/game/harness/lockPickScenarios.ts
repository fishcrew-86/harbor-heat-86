import { CLERK_MOODS } from '../data/shopPeople';
import { findPlacement } from '../data/sites';
import type { AgentState, VehicleArchetypeId, VehicleState } from '../data/types';
import { CAR_ALARM_SEC, carLock, feel, isOpen, pinSet, SET_SEC, startLock, stepLock, TILL_LOCK, type LockGrade, type LockState } from '../sim/lockPick';
import { shopVisit } from '../sim/stickUp';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { deliverFixture } from './storeFixture';

/** Picking one real lock, for parked cars and shop tills (#885). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;
/** What a hand can tell, and nothing else: which pins are set, and whether this one is loose, stiff or level */
const hand = (s: LockState) => ({ on: s.on, pins: s.order.length, set: s.order.map((_, i) => pinSet(s, i)), feel: feel(s), up: s.lift > 0.2 });

/** Someone who tries each pin in turn and lifts the stiff one, seeing `lag` seconds late. Returns [dx, dy] in pixels. */
function picker({ lag = 0.2, push = 5, crawl = 1.1 } = {}) {
  let seen: ReturnType<typeof hand>[] = [], next = 0;
  return (s: LockState): [number, number] => {
    if (s.on !== next) {
      seen = [];
      return [Math.sign(next - s.on) * 12, 0];
    }
    seen.push(hand(s));
    const h = seen[Math.max(0, seen.length - 1 - Math.round(lag / DT))];
    if (h.set[h.on] || (h.feel.at === 'loose' && h.up)) next = (s.on + 1) % s.order.length;
    if (h.feel.at === 'level') return [0, 0];
    return [0, h.feel.at === 'stiff' && h.feel.near > 0 ? -crawl : -push];
  };
}
function pickLock(grade: LockGrade, seed: number, who: Parameters<typeof picker>[0] = {}): { opened: boolean; slips: number; sec: number } {
  const s = startLock('test', 'car', 'Test', grade, seed), move = picker(who);
  let slips = 0, sec = 0;
  for (; sec < 120; sec += DT) {
    const news = stepLock(s, ...move(s), DT);
    if (news === 'slip') slips++;
    if (news === 'open') return { opened: true, slips, sec };
  }
  return { opened: false, slips, sec };
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const tally = (grade: LockGrade, who?: Parameters<typeof picker>[0]) => {
  const runs = SEEDS.map((seed) => pickLock(grade, seed, who));
  return { opened: runs.filter((r) => r.opened).length, clean: runs.filter((r) => r.opened && !r.slips).length, sec: runs.reduce((a, r) => a + r.sec, 0) / runs.length };
};

/** Picks the lock in hand through the mouse, as a player does */
function pickInGame(h: AgentHarness, sec = 60, tick: (dt: number) => void = () => {}): void {
  const move = picker();
  for (let t = 0; t < sec && h.sim.locks.active; t += DT) {
    const [dx, dy] = move(h.sim.locks.active);
    h.hold({ mouseX: dx / DT, mouseY: dy / DT }, DT);
    tick(DT);
  }
}
const cars = (h: AgentHarness) => h.sim.vehicles.filter((v) => v.locked && !v.ownerId && v.id.startsWith('parked_'));
/** On foot beside a locked street car, with its lock in front of you */
function atCar(h: AgentHarness, car: VehicleState): AgentState {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('enter_exit');
  h.wait(0.2);
  me.utilityBelt.lockpick = true;
  h.cheatTeleport(car.pos.x + Math.cos(car.yaw) * 1.9, car.pos.z - Math.sin(car.yaw) * 1.9, car.pos.y, 0);
  h.press('interact');
  if (!h.sim.locks.active) h.press('enter_exit');
  expect(h.sim.locks.active?.id === car.id, `[E] at a locked ${car.label} starts on its lock: ${h.observe().prompt}`);
  return me;
}
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));

export const lockPickScenarios: { name: string; run: (h: AgentHarness) => void | Promise<void> }[] = [
  {
    name: 'lock (#885): a careful hand opens every lock by feel alone, and harder ones take longer',
    run: () => {
      const till = tally(TILL_LOCK), sedan = tally(carLock('sedan')), muscle = tally(carLock('muscle')), exotic = tally(carLock('exotic'));
      const said = [till, sedan, muscle, exotic].map((t) => `${t.clean}/12 clean in ${t.sec.toFixed(1)} s`).join(' · ');
      expect([till, sedan, muscle].every((t) => t.clean === 12) && exotic.clean >= 10, said);
      expect(sedan.sec < muscle.sec && muscle.sec < exotic.sec, `harder locks should take longer: ${said}`);
      expect(till.sec > 3 && till.sec < 16 && exotic.sec < 40, said);
    },
  },
  {
    name: 'lock (#885): shoving the pins up fast slips, and every lock can be read before it does',
    run: () => {
      const rough = tally(carLock('sedan'), { push: 24, crawl: 24, lag: 0.25 });
      expect(rough.clean <= 2, `a rough hand got away with it ${rough.clean} times out of 12`);
      for (const kind of ['sedan', 'coupe', 'muscle', 'exotic'] as VehicleArchetypeId[]) for (const seed of SEEDS) {
        const s = startLock('test', 'car', 'Test', carLock(kind), seed);
        expect(new Set(s.order).size === carLock(kind).pins, 'every pin binds once');
        expect(s.level.every((l) => l + s.half < 0.95 && l - s.half > 0.25), `level heights ${s.level.join(', ')} leave room to feel them and to overshoot`);
      }
    },
  },
  {
    name: 'lock (#885): loose pins never slip, a pin sets only if held level, and a till drops its pins on a slip',
    run: () => {
      const s = startLock('test', 'till', 'Register', TILL_LOCK, 5);
      const to = (pin: number) => { for (let i = 0; i < 200 && s.on !== pin; i++) stepLock(s, Math.sign(pin - s.on) * 10, 0, DT); };
      const loose = s.order[1];
      to(loose);
      for (let i = 0; i < 90; i++) expect(stepLock(s, 0, -20, DT) === null, 'a loose pin goes all the way up without harm');
      expect(feel(s).at === 'loose' && s.set === 0, 'and sets nothing');
      const lift = () => { while (feel(s).at !== 'level') stepLock(s, 0, -2, DT); };
      to(s.order[0]);
      lift();
      for (let t = 0; t < SET_SEC * 0.5; t += DT) stepLock(s, 0, 0, DT);
      expect(s.set === 0, 'touching level is not enough');
      for (let i = 0; i < 40; i++) stepLock(s, 0, 4, DT);
      expect(feel(s).at !== 'level' && s.held === 0, 'letting it down starts it over');
      lift();
      for (let t = 0; t < SET_SEC + 0.1; t += DT) stepLock(s, 0, 0, DT);
      expect(Number(s.set) === 1 && pinSet(s, s.order[0]), 'held level, it sets');
      to(s.order[1]);
      let news = null as ReturnType<typeof stepLock>;
      for (let i = 0; i < 60 && news !== 'slip'; i++) news = stepLock(s, 0, -40, DT);
      expect(news === 'slip' && Number(s.set) === 0 && !isOpen(s), 'lifted too far, all of them drop');
    },
  },
  {
    name: 'lock (#885): picking a parked car open is silent and puts you in it; a slip sets off its alarm',
    run: (h) => {
      const [first, second] = cars(h);
      const me = atCar(h, first);
      expect(h.sim.holdView() === null && me.pickingLock && me.holdingUse, 'both hands are on the lock, and no ring is shown');
      expect(String(h.observe().prompt).includes('[G]'), `the loud way is still offered: ${h.observe().prompt}`);
      const at = { ...me.pos };
      pickInGame(h);
      expect(!first.locked && !first.alarmSec && me.vehicleId === first.id, `${first.label}: locked=${first.locked} alarm=${first.alarmSec} in=${me.vehicleId}`);
      expect(Math.hypot(me.pos.x - at.x, me.pos.z - at.z) < 4, 'you never walked off while working the pick');
      h.press('enter_exit');
      atCar(h, second);
      for (let i = 0; i < 300 && h.sim.locks.active; i++) {
        const s = h.sim.locks.active;
        h.hold({ mouseX: Math.sign(s.order[0] - s.on) * 600, mouseY: s.on === s.order[0] ? -2400 : 0 }, DT);
      }
      expect(second.locked && (second.alarmSec ?? 0) > CAR_ALARM_SEC - 2 && !me.vehicleId, 'one slip and its alarm goes, still locked');
      expect(String(h.observe().prompt).includes('Pick the lock'), `and you can try again: ${h.observe().prompt}`);
    },
  },
  {
    name: 'lock (#885): you can look round while the pick stays put, walk away, or give up and smash the window',
    run: (h) => {
      const car = cars(h)[0];
      const me = atCar(h, car);
      h.wait(0.6);
      const s = h.sim.locks.active!, yaw = me.yaw;
      h.hold({ mouseX: 0, mouseY: -120 }, 0.4);
      const lift = s.lift;
      expect(lift > 0.05 && Math.abs(me.yaw - yaw) < 0.01, `the mouse works the pick, not your head: lift ${lift.toFixed(2)}`);
      h.hold({ aim: true, mouseX: 500 }, 0.5);
      expect(Math.abs(me.yaw - yaw) > 0.3 && s.lift === lift && h.sim.locks.active === s, 'holding right click turns your head, and the pin stays where it was');
      h.hold({ throttle: 1 }, 0.4);
      expect(!h.sim.locks.active && car.locked && !car.alarmSec, 'walking off leaves the car as it was');
      atCar(h, car);
      h.press('drop');
      expect(!h.sim.locks.active && !car.locked && (car.alarmSec ?? 0) > 0, '[G] smashes the window, loud');
    },
  },
  {
    name: 'lock (#885): a dead clerk\'s till is picked in silence, or levered open with [G] and the alarm',
    run: (h) => {
      const a = h.sim.getLocalAgent(), { sim } = h;
      const shop = sim.stickUps.shopIds[0];
      const node = (id: string) => findPlacement(sim.city.sites, { siteId: shop, nodeId: id })!.node;
      const ready = (pick: boolean, crowbar: boolean) => {
        if (a.vehicleId) h.press('enter_exit');
        for (const it of sim.items) if (it.holderId === a.id) it.consumed = true;
        a.slots = [null, null, null];
        sim.career.dirtyCash = 100_000;
        deliverFixture(sim, 'sidearm');
        a.activeSlot = a.slots.findIndex((id) => sim.items.find((i) => i.id === id)?.kind === 'sidearm');
        a.masked = true;
        Object.assign(a.utilityBelt, { lockpick: pick, crowbar });
        let visit = 0;
        while (shopVisit(0, visit).customer) visit++;
        (sim.career.tills ??= {})[shop] = { readyIn: 0, visit };
        sim.stickUps.reset();
        const clerk = node('clerk'), till = node('till');
        h.cheatTeleport(till.x + (clerk.x - till.x) * 0.8, till.z + (clerk.z - till.z) * 0.8, clerk.baseY, 0);
        h.wait(0.2, { aim: true });
        const body = sim.stickUps.people().find((p) => Math.hypot(p.pos.x - clerk.x, p.pos.z - clerk.z) < 0.5)!;
        sim.stickUps.hitPerson(body.id, 999);
        sim.career.heat = 0;
        h.wait(0.1);
      };
      const cash = () => sim.items.filter((i) => i.kind === 'cash_dirty' && !i.consumed && i.holderId === a.id).length;
      ready(true, true);
      expect(String(h.observe().prompt).includes('Pick the register lock'), `prompt: ${h.observe().prompt}`);
      h.press('interact');
      expect(sim.locks.active?.kind === 'till', '[E] starts on the lock');
      h.wait(CLERK_MOODS.steady.tillSec + 4, { interactHeld: true });
      expect(sim.locks.active && cash() === 0, 'holding [E] no longer opens anything');
      pickInGame(h);
      h.wait(1);
      expect(cash() === 1 && !said(h, 'Crowbar pry'), `picked, it pays: ${cash()}`);

      ready(true, true);
      h.press('interact');
      h.press('drop');
      h.wait(2);
      expect(!sim.locks.active && cash() === 1 && said(h, 'Crowbar pry'), '[G] levers it open by itself, with the alarm');

      ready(false, false);
      h.press('interact');
      expect(!sim.locks.active, 'without a pick there is nothing to do');
    },
  },
  {
    name: 'lock (#885): a co-op guest can pick a lock, and friends see them bent over it',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const guest = a.sim.roomSync.isHost ? b : a, host = guest === b ? a : b;
      const car = cars(guest)[0];
      atCar(guest, car);
      room.tick(0.4);
      const seen = () => host.sim.roomSync.peers.get(guest.sim.roomSync.peerId)!;
      expect(seen().pickingLock === true && seen().holdingUse === true, 'the host sees the guest at a lock');
      pickInGame(guest);
      room.tick(0.4);
      expect(!car.locked && guest.sim.getLocalAgent().vehicleId === car.id, 'the guest gets in');
      expect(!seen().pickingLock, 'and is no longer seen at the lock');
    }),
  },
];
