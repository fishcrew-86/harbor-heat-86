import { registerIn } from '../data/shopRegisters';
import { CLERK_MOODS } from '../data/shopPeople';
import { findPlacement } from '../data/sites';
import type { AgentState, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { CAR_ALARM_SEC, carLock, carLockSpot, feel, isOpen, pinSet, SET_SEC, startLock, stepLock, TILL_LOCK, type LockGrade, type LockState } from '../sim/lockPick';
import { shopVisit } from '../sim/stickUp';
import type { AgentHarness } from './agentHarness';
import { readFileSync } from 'node:fs';
import { pedestrianCrossings } from '../data/streetLayout';
import { createPopulation, type Pedestrian } from '../sim/pedestrians';
import type { Bake } from '../sim/pedestrianNav';
import { navFile } from './bakeNav';
import { validateClientMessage } from '../../../server/validators';
import { coop } from './coopRoom';
import { TamperWatch } from '../sim/tamperWatch';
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
    if (news === 'scrape' || news === 'slip') slips++;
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
let bake: Bake | undefined;
const lockOf = (h: AgentHarness): LockState | null => h.sim.locks.active;
const heatOf = (h: AgentHarness): number => h.sim.career.heat;
/** Shoves the stiff pin up until the pick slips */
function slipOnce(h: AgentHarness): void {
  const before = h.sim.locks.slips;
  for (let i = 0; i < 300 && h.sim.locks.active && h.sim.locks.slips === before; i++) {
    const s = h.sim.locks.active, stiff = s.order[s.set];
    h.hold({ mouseX: Math.sign(stiff - s.on) * 600, mouseY: s.on === stiff ? -2400 : 0 }, DT);
  }
}
/** A crowd of `n` standing `away` metres out in the street behind you, looking at you or not. The rest are taken elsewhere. */
function bystanders(h: AgentHarness, at: Vec3, n: number, away: number, looking: boolean): Pedestrian[] {
  const { sim } = h;
  const pop = sim.population = createPopulation(bake ??= JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(sim.city), n);
  const me = sim.getLocalAgent(), back = me.yaw + Math.PI;
  pop.people.forEach((p, i) => {
    const a = back + (i - (n - 1) / 2) * 0.3;
    pop.place(p.id, { x: at.x + Math.sin(a) * away, y: at.y, z: at.z + Math.cos(a) * away }, 60);
    (p as { yaw: number }).yaw = a + (looking ? Math.PI : 0);
  });
  return [...pop.people];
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
      expect(till.sec > 2.5 && till.sec < 6 && sedan.sec < 6 && exotic.sec < 13, said);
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
    name: 'lock (#885): loose pins never slip, a pin sets only if held level, and the second slip costs every pin',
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
      const shove = () => {
        let news = null as ReturnType<typeof stepLock>;
        for (let i = 0; i < 120 && news !== 'scrape' && news !== 'slip'; i++) news = stepLock(s, 0, -40, DT);
        return news;
      };
      const setNext = () => { to(s.order[s.set]); lift(); for (let t = 0; t < SET_SEC + 0.1; t += DT) stepLock(s, 0, 0, DT); };
      setNext();
      to(s.order[2]);
      expect(Number(s.set) === 2 && shove() === 'scrape' && Number(s.set) === 1, `the first slip costs one pin: ${s.set} left`);
      for (let i = 0; i < 60; i++) stepLock(s, 0, 0, DT);
      to(s.order[1]);
      expect(shove() === 'slip' && Number(s.set) === 0 && s.slips === 0 && !isOpen(s), 'the second costs all of them');
    },
  },
  {
    name: 'lock (#885): picking a parked car open is silent and puts you in it; the second slip sets off its alarm',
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
      const inside = { order: [...h.sim.locks.active!.order], level: [...h.sim.locks.active!.level] };
      slipOnce(h);
      expect(lockOf(h)?.slips === 1 && !second.alarmSec && said(h, 'The pick skidded'), 'one slip is only a noise');
      h.press('interact');
      expect(!lockOf(h), 'you can step back');
      atCar(h, second);
      const again = lockOf(h)!;
      expect(again.order.join() === inside.order.join() && again.level.join() === inside.level.join(), 'it is the same lock inside');
      expect(Number(again.slips) === 1, 'and stepping back did not wipe the slip');
      slipOnce(h);
      expect(second.locked && (second.alarmSec ?? 0) > CAR_ALARM_SEC - 2 && !me.vehicleId, 'the second slip and its alarm goes, still locked');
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
      deliverFixture(h.sim, 'sidearm');
      me.masked = false;
      h.wait(6.5); // past the hint's own pause
      const hints = () => h.sim.sandbox.eventLog.filter((e) => e.text.includes('draw a weapon')).length, before = hints();
      h.hold({ aim: true, mouseX: 500 }, 0.5);
      expect(hints() === before, 'looking round is not reaching for a gun');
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
  {
    name: 'lock (#885): someone watching you pick a lock for three seconds phones it in; looking away, or stopping, saves you',
    run: (h) => {
      const me = atCar(h, cars(h)[0]);
      me.masked = false;
      h.sim.agents = h.sim.agents.filter((a) => !a.isPolice);
      let [w] = bystanders(h, me.pos, 1, 6, false);
      h.wait(5);
      expect(!w.call && h.sim.tamper.suspicion(w) === 0, 'with their back to you they see nothing');
      [w] = bystanders(h, me.pos, 1, 6, true);
      h.wait(2);
      expect(!w.call && Math.abs(h.sim.tamper.suspicion(w) - 2 / 3) < 0.05, `two seconds in they are not sure: ${h.sim.tamper.suspicion(w)}`);
      h.press('interact');
      h.wait(2.1);
      expect(!w.call && h.sim.tamper.suspicion(w) === 0, 'you stopped, and they forget it');
      const crowd = bystanders(h, me.pos, 2, 6, true);
      atCar(h, cars(h)[0]);
      crowd.forEach((p) => { (p as { yaw: number }).yaw = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); });
      h.wait(3.3);
      expect(crowd.every((p) => p.call?.identifies) && heatOf(h) === 0, 'three seconds and both go to phone');
      h.wait(13);
      expect(heatOf(h) === 1 && said(h, 'You were seen picking a lock'), `two callers, one crime: heat ${heatOf(h)}`);
    },
  },
  {
    name: 'lock (#885): a police officer who sees you at a lock acts without a call',
    run: (h) => {
      const me = atCar(h, cars(h)[0]);
      bystanders(h, me.pos, 0, 6, true);
      const cop = h.sim.agents.find((a) => a.isPolice)!;
      const back = me.yaw + Math.PI, pos = { x: me.pos.x + Math.sin(back) * 7, y: me.pos.y, z: me.pos.z + Math.cos(back) * 7 };
      const seen: (string | null)[] = [];
      const watch = new TamperWatch(), world = { agents: [], vehicles: [], colliders: [], ignoreAgentId: null };
      const officer = { ...cop, vehicleId: null, alive: true, pos, yaw: me.yaw };
      for (let t = 0; t < 2.9; t += DT) watch.step(DT, [{ who: null, pos: me.pos }], [officer], [], 12, world, (_w, _at, who) => seen.push(who));
      expect(seen.length === 0, 'not sure yet');
      for (let t = 0; t < 3; t += DT) watch.step(DT, [{ who: null, pos: me.pos }], [officer], [], 12, world, (_w, _at, who) => seen.push(who));
      expect(Number(seen.length) === 1, `sure once, and only once: ${seen.length}`);
      h.sim.perception.sighted(officer, { ...me.pos }, null, 'You were seen picking a lock');
      expect(h.sim.perception.zones.some((z) => z.level === 1), 'the police search at once');
    },
  },
  {
    name: 'lock (#885): the lock is in the front door on your side of the car, whichever way it is parked',
    run: () => {
      for (const yaw of [0, 0.7, 2, -2.5]) for (const side of [1, -1]) {
        const car = { pos: { x: 50, y: 2, z: -30 }, yaw }, out = { x: side * Math.cos(yaw), z: -side * Math.sin(yaw) }; // synthetic fixture
        const { at, into } = carLockSpot({ x: 50 + out.x * 2, y: 2, z: -30 + out.z * 2 }, car, 1.8, { y: 0.5, z: 0.85 }), ahead = { x: Math.sin(yaw), z: Math.cos(yaw) };
        expect(Math.hypot(at.x - 50 - out.x * 0.9 - ahead.x * 0.7, at.z + 30 - out.z * 0.9 - ahead.z * 0.7) < 1e-6 && Math.hypot(into.x + out.x, into.z + out.z) < 1e-6, `yaw ${yaw}, side ${side}`);
      }
    },
  },
  {
    name: 'lock (#885): every shop has a cash register within reach of its till, and the lock is in its side facing the clerk',
    run: (h) => {
      const { stickUps, city } = h.sim;
      expect(stickUps.shopIds.length > 10, `shops: ${stickUps.shopIds.length}`);
      for (const id of stickUps.shopIds) {
        expect(registerIn(id), `${id} needs a place for its register in shopRegisters.ts`);
        const { at, into } = stickUps.tillLock(id)!, till = stickUps.tillAt(id)!, clerk = city.sites!.find((s) => s.id === id)?.nodes.clerk;
        expect(Math.hypot(at.x - till.x, at.z - till.z) < 1.5, `${id}: its lock is ${Math.hypot(at.x - till.x, at.z - till.z).toFixed(1)} m from its till`);
        if (clerk) expect((at.x - till.x) * into.x + (at.z - till.z) * into.z < 0, `${id}: the lock should face the clerk`);
      }
    },
  },
  {
    name: 'lock (#885): an arrest in the middle of a lock ends it, and the cell has the choice, not the lock',
    run: (h) => {
      const me = atCar(h, cars(h)[0]);
      h.sim.career.heat = 2;
      (h.sim as unknown as { triggerBusted(a: AgentState): void }).triggerBusted(me);
      h.wait(0.2);
      expect(me.insideBuildingId === 'bldg_police_hq', `in ${me.insideBuildingId}`);
      expect(!h.sim.locks.active && !me.pickingLock, 'no lock in a cell');
      expect(!h.sim.getSnapshot().contextPrompt, `prompt: ${h.sim.getSnapshot().contextPrompt}`);
    },
  },
  {
    name: 'lock (#885): a skidding pick turns the heads of those near enough, and nobody phones that in',
    run: (h) => {
      const me = atCar(h, cars(h)[0]);
      const facing = (p: Pedestrian) => Math.cos(p.yaw - Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z));
      const [near] = bystanders(h, me.pos, 1, 6, false);
      slipOnce(h);
      expect(facing(near) > 0.9 && !near.call, `someone 6 m off turns: ${facing(near).toFixed(2)}`);
      const [far] = bystanders(h, me.pos, 1, 12, false);
      h.sim.locks.stop();
      atCar(h, cars(h)[1]);
      (far as { pos: Vec3 }).pos = { ...me.pos, x: me.pos.x + 12 };
      (far as { yaw: number }).yaw = Math.PI / 2;
      slipOnce(h);
      expect(facing(far) < 0, `someone 12 m off does not: ${facing(far).toFixed(2)}`);
    },
  },
  {
    name: 'lock (#885): a guest at a lock is seen by the host\'s people, and only the guest is wanted for it',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const guest = a.sim.roomSync.isHost ? b : a, host = guest === b ? a : b;
      for (const h of [host, guest]) h.sim.agents = h.sim.agents.filter((x) => !x.isPolice);
      const me = atCar(guest, cars(guest)[0]);
      room.tick(0.3);
      host.sim.getLocalAgent().yaw = me.yaw;
      let [w] = bystanders(host, me.pos, 1, 6, false);
      slipOnce(guest);
      room.tick(0.3);
      expect(Math.cos(w.yaw - Math.atan2(me.pos.x - w.pos.x, me.pos.z - w.pos.z)) > 0.9, 'they turn at the guest\'s pick skidding');
      [w] = bystanders(host, me.pos, 1, 6, true);
      room.tick(3.6);
      expect(w.call?.identifies, 'and phone it in');
      const saved = host.sim.perception.save(host.sim.population!.people);
      expect(saved.calls.length === 1 && !saved.calls[0].identifies, 'if the host reloads now, the call no longer names anyone');
      room.tick(13);
      expect(heatOf(guest) === 1 && heatOf(host) === 0, `guest ${heatOf(guest)}, host ${heatOf(host)}`);
      guest.sim.roomSync.sendSpotted(host.sim.roomSync.peerId, 5);
      room.tick(0.5);
      expect(heatOf(host) === 0, 'only the host may say who was seen');
      for (const bad of [{ type: 'lock_noise', kind: 'boom' }, { type: 'spotted', to: 'x', level: 9 }, { type: 'spotted', to: 'x', level: 1.5 }, { type: 'spotted', level: 1 }]) {
        expect(!validateClientMessage(bad).ok, `refused: ${JSON.stringify(bad)}`);
      }
    }),
  },
];
