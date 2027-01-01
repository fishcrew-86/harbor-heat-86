import { HOLD_UP } from '../data/civilianConfig';
import { CLERK_MOODS, STICK_UP } from '../data/shopPeople';
import { findPlacement } from '../data/sites';
import type { AgentState, ItemEntity, PlayerInput } from '../data/types';
import type { RoomSyncMessage } from '../net/roomSync';
import type { Pedestrian } from '../sim/pedestrians';
import { AGENT_RADIUS } from '../sim/agentPhysics';
import { resolveHorizontalCollisions } from '../sim/math';
import { handsBusy } from '../sim/maskUp';
import { CALL_GAP, setJam } from '../sim/jammer';
import { shopVisit, type ShopVisit } from '../sim/stickUp';
import { journal } from '../render/burnerPhone';
import { validateClientMessage } from '../../../server/validators';
import { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';
import { withSavedCareer } from './saveFixture';
import { deliverFixture } from './storeFixture';

/** Quick Stop stick-ups (#564): the same robbery in every shop. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const AIM: Partial<PlayerInput> = { aim: true };
const shopsOf = (h: AgentHarness): string[] => h.sim.city.buildings.filter((b) => b.interior?.role === 'quick_stop').map((b) => b.id);
const node = (h: AgentHarness, shop: string, nodeId: string) => findPlacement(h.sim.city.sites, { siteId: shop, nodeId })!.node;
const me = (h: AgentHarness): AgentState => h.sim.getLocalAgent();
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const cashIn = (h: AgentHarness): ItemEntity[] => h.sim.items.filter((i) => i.kind === 'cash_dirty' && !i.consumed && i.holderId === me(h).id);
const till = (h: AgentHarness, shop: string) => h.sim.career.tills?.[shop];
/** Read fresh each time: the simulation changes it between checks */
const heatOf = (h: AgentHarness): number => h.sim.career.heat;
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));

/** On foot with the 9mm in hand and the mask on, and no Heat */
function armed(h: AgentHarness): AgentState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const a = me(h);
  for (const it of h.sim.items) if (it.holderId === a.id) it.consumed = true;
  a.slots = [null, null, null];
  a.pitch = 0;
  h.sim.career.dirtyCash = 100_000;
  deliverFixture(h.sim, 'sidearm');
  a.activeSlot = a.slots.findIndex((id) => h.sim.items.find((i) => i.id === id)?.kind === 'sidearm');
  a.masked = true;
  h.sim.career.heat = 0;
  return a;
}

/** The first visit at this shop that is like this, set as the one it is on */
function visitLike(h: AgentHarness, shop: string, like: (v: ShopVisit) => boolean): ShopVisit {
  const index = shopsOf(h).indexOf(shop);
  for (let visit = 0; visit < 400; visit++) {
    const v = shopVisit(index, visit);
    if (!like(v)) continue;
    (h.sim.career.tills ??= {})[shop] = { readyIn: 0, visit };
    h.sim.stickUps.reset();
    return v;
  }
  throw new Error(`no such visit at ${shop}`);
}

/** Beside the clerk, where you can reach the till */
function staffSpot(h: AgentHarness, shop: string): { x: number; y: number; z: number } {
  const t = node(h, shop, 'till'), { yaw } = node(h, shop, 'counter');
  const at = (right: number) => ({ x: t.x + 1.4 * Math.sin(yaw) - right * Math.cos(yaw), y: t.baseY, z: t.z + 1.4 * Math.cos(yaw) + right * Math.sin(yaw) });
  const spot = [1, -1].map(at).find((p) => free(h, p));
  expect(spot, `${shop}: there should be room beside the clerk`);
  return spot;
}
const free = (h: AgentHarness, p: { x: number; y: number; z: number }, solids = h.sim.staticColliders): boolean =>
  !resolveHorizontalCollisions({ ...p }, AGENT_RADIUS, 1.75, solids).hit;
function standBehind(h: AgentHarness, shop: string): void {
  const { x, y, z } = staffSpot(h, shop);
  h.cheatTeleport(x, z, y);
}

/** The way round the furniture on a 0.1 m grid, or null when there is none */
function wayTo(h: AgentHarness, shop: string, to: { x: number; z: number }): { x: number; z: number }[] | null {
  const b = h.sim.city.buildings.find((x) => x.id === shop)!, from = { ...me(h).pos }, G = 0.1;
  const at = (i: number, j: number) => ({ x: from.x + i * G, y: b.baseY, z: from.z + j * G });
  const near = h.sim.staticColliders.filter((s) => s.maxX > b.x - b.width && s.minX < b.x + b.width && s.maxZ > b.z - b.depth && s.minZ < b.z + b.depth);
  const back = new Map<string, string>([['0,0', '']]);
  for (const queue = [[0, 0]]; queue.length;) {
    const [i, j] = queue.shift()!;
    if (gap(at(i, j), to) < 0.1) {
      const way = [];
      for (let key = `${i},${j}`; key; key = back.get(key)!) { const [x, z] = key.split(',').map(Number); way.unshift(at(x, z)); }
      return way;
    }
    for (const [x, z] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const p = at(x, z), key = `${x},${z}`;
      if (back.has(key) || Math.abs(p.x - b.x) > b.width / 2 || Math.abs(p.z - b.z) > b.depth / 2 || !free(h, p, near)) continue;
      back.set(key, `${i},${j}`);
      queue.push([x, z]);
    }
  }
  return null;
}

function stand(h: AgentHarness, shop: string, nodeId: string): void {
  const { x, z, baseY } = node(h, shop, nodeId);
  h.cheatTeleport(x, z, baseY);
}

function face(h: AgentHarness, at: { x: number; z: number }): void {
  const a = me(h);
  a.yaw = Math.atan2(at.x - a.pos.x, at.z - a.pos.z);
}

/** Walks there in a straight line, gun up or not */
function walk(h: AgentHarness, to: { x: number; z: number }, input: Partial<PlayerInput> = {}): void {
  for (let t = 0; t < 12 && gap(me(h).pos, to) > 0.35; t += 1 / 60) {
    face(h, to);
    h.wait(1 / 60, { ...input, throttle: 1 });
  }
  expect(gap(me(h).pos, to) <= 0.35, `something is in the way: still ${gap(me(h).pos, to).toFixed(1)} m off`);
}

/** Sidesteps along the way with the gun on the clerk */
function edge(h: AgentHarness, shop: string, way: { x: number; z: number }[]): void {
  for (const to of way) {
    for (let t = 0; t < 4 && gap(me(h).pos, to) > 0.15; t += 1 / 60) {
      face(h, node(h, shop, 'clerk'));
      const { pos, yaw } = me(h), dx = to.x - pos.x, dz = to.z - pos.z, far = Math.hypot(dx, dz) || 1;
      h.wait(1 / 60, { ...AIM, throttle: (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / far, strafe: (dz * Math.sin(yaw) - dx * Math.cos(yaw)) / far });
    }
    expect(gap(me(h).pos, to) <= 0.15, `${shop}: something is in the way behind the counter`);
  }
}

/** The people of the shop you are in: the clerk, then a customer if there is one */
const people = (h: AgentHarness, shop: string): Pedestrian[] => {
  const clerk = node(h, shop, 'clerk'), customer = node(h, shop, 'customer');
  const all = h.sim.stickUps.people();
  return [clerk, customer].flatMap((n) => all.filter((p) => gap(p.pos, n) < 0.1));
};
const clerkOf = (h: AgentHarness, shop: string): Pedestrian => people(h, shop)[0];

/** Hands up, then [E] held at the till for `sec` */
function holdTill(h: AgentHarness, shop: string, sec: number): void {
  face(h, node(h, shop, 'clerk'));
  h.wait(0.1, AIM);
  h.wait(1 / 60, { ...AIM, interact: true, interactHeld: true });
  h.wait(sec, { ...AIM, interactHeld: true });
}

/** Two friends in one room: everything one sends reaches the other */
function room(...names: string[]): AgentHarness[] {
  const hs = names.map(() => new AgentHarness());
  hs.forEach((h, i) => {
    Object.defineProperty(h.sim.roomSync, 'peerId', { value: names[i] });
    const wire = h.sim.roomSync as unknown as { transmit(m: RoomSyncMessage): void };
    wire.transmit = (m) => hs.forEach((o) => {
      if (o !== h) (o.sim.roomSync as unknown as { handleIncoming(m: RoomSyncMessage): void }).handleIncoming(structuredClone(m));
    });
  });
  return hs;
}

export const stickUpScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'stick-ups (#564): every Quick Stop shop can be robbed from the front door to the street',
    run: (h) => {
      armed(h);
      const shops = shopsOf(h);
      expect(shops.length === 16, `16 Quick Stops, found ${shops.length}`);
      const moods = new Set<string>(), takes = new Set<number>();
      for (const [index, shop] of shops.entries()) {
        const v = shopVisit(index, 0);
        moods.add(v.mood);
        takes.add(v.cash);
        h.sim.career.heat = 0;
        h.sim.sandbox.eventLog.length = 0;
        const before = cashIn(h)[0]?.value ?? 0;

        const door = node(h, shop, 'front_entry'), counter = node(h, shop, 'counter');
        h.cheatTeleport(door.x - Math.sin(door.yaw), door.z - Math.cos(door.yaw), door.baseY, door.yaw);
        walk(h, { x: door.x + Math.sin(door.yaw), z: door.z + Math.cos(door.yaw) });
        face(h, node(h, shop, 'clerk'));
        h.wait(0.2, AIM);
        const clerk = clerkOf(h, shop);
        expect(clerk?.state === 'heldUp', `${shop}: aiming from the door should put the clerk's hands up, but they are ${clerk?.state}`);
        expect(h.observe().prompt?.includes('get behind the counter'), `${shop}: the prompt should send you behind the counter: ${h.observe().prompt}`);
        walk(h, counter);
        holdTill(h, shop, 0.3);
        expect(h.sim.holdView() === null && h.observe().prompt?.includes('get behind the counter'), `${shop}: nothing starts across the counter, got ${h.observe().prompt}`);
        const way = wayTo(h, shop, staffSpot(h, shop));
        expect(way, `${shop}: there is no way round the counter`);
        edge(h, shop, way);
        expect(h.observe().prompt === '[E] Hold to empty the till', `${shop}: the till prompt, got ${h.observe().prompt}`);
        holdTill(h, shop, CLERK_MOODS[v.mood].tillSec + 0.1);

        const got = (cashIn(h)[0]?.value ?? 0) - before;
        expect(got === v.cash, `${shop}: the till holds $${v.cash}, got $${got}`);
        expect(heatOf(h) === STICK_UP.heat, `${shop}: covered all along it costs ${STICK_UP.heat} Heat, got ${h.sim.career.heat}`);
        expect((till(h, shop)?.readyIn ?? 0) > STICK_UP.refillSec - 2, `${shop}: the till should need a day to fill up`);
        for (const p of [...way].reverse()) walk(h, p);
        walk(h, door);
      }
      expect(moods.size === 3 && takes.size > 5, `the shops should differ: ${[...moods]} ${[...takes]}`);
      expect(cashIn(h).length === 1, 'sixteen tills are still one bundle in one hand');
    },
  },
  {
    name: 'stick-ups (#564): a till pays once a day, and more than a wallet but less than any heist',
    run: (h) => {
      armed(h);
      const shop = shopsOf(h)[0];
      const first = visitLike(h, shop, (v) => !v.customer);
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS[first.mood].tillSec + 0.1);
      expect(cashIn(h)[0]?.value === first.cash, 'the first time pays');
      const visit = till(h, shop)!.visit;

      holdTill(h, shop, 8);
      expect(cashIn(h)[0].value === first.cash, 'an empty till pays nothing');
      expect(h.observe().prompt?.includes('empty'), `the prompt should say it is empty: ${h.observe().prompt}`);

      // waiting inside doesn't refill it in front of you
      till(h, shop)!.readyIn = 0.5;
      h.wait(1);
      holdTill(h, shop, 8);
      expect(cashIn(h)[0].value === first.cash, 'you have to leave and come back');

      stand(h, shopsOf(h)[4], 'front_entry');
      h.wait(0.1);
      standBehind(h, shop);
      const next = shopVisit(0, visit);
      holdTill(h, shop, CLERK_MOODS[next.mood].tillSec + 0.1);
      expect(cashIn(h)[0].value === first.cash + next.cash, 'a full till pays again');

      const cheapest = Math.min(...h.sim.city.heistNodes.map((n) => n.rewardValue));
      for (let i = 0; i < 16; i++) for (let n = 0; n < 40; n++) {
        const { cash } = shopVisit(i, n);
        expect(cash >= STICK_UP.tillMin && cash <= STICK_UP.fatTill && cash < cheapest, `$${cash} is out of range`);
      }
    },
  },
  {
    name: 'stick-ups (#564): letting go, putting the gun away or walking off takes nothing',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, (v) => v.mood === 'steady' && !v.customer);
      const nearlySec = CLERK_MOODS.steady.tillSec - 0.5;
      const gun = a.activeSlot;
      const nothing = (why: string) => {
        h.wait(1, { ...AIM, interactHeld: true });
        expect(!cashIn(h).length && !(till(h, shop)!.readyIn > 0) && heatOf(h) === 0, why);
      };
      standBehind(h, shop);
      expect(h.sim.holdView() === null, 'no ring before the hold (#869)');
      holdTill(h, shop, nearlySec);
      const ring = h.sim.holdView();
      expect(ring?.label === 'EMPTYING THE TILL'
        && Math.abs(ring.part - nearlySec / CLERK_MOODS.steady.tillSec) < 0.05, `the ring should show the till nearly empty: ${JSON.stringify(ring)}`);
      h.wait(0.1, { ...AIM, interactHeld: true, fireSidearm: true });
      const bang = h.sim.shotEvents.length;
      expect(handsBusy(a) && !a.aiming && !bang, `the gun is away while you hold [E]: aiming=${a.aiming}, shots=${bang}`);
      expect(a.activeSlot === gun, 'and it stays the item you had out');
      h.wait(0.1, AIM);
      expect(h.sim.holdView() === null, 'letting go should hide the ring');
      expect(!handsBusy(a) && a.aiming, 'and the gun is back up at once');
      nothing('letting go of [E] should start over');
      holdTill(h, shop, nearlySec);
      a.activeSlot = a.slots.indexOf(null);
      h.wait(0.1, { interactHeld: true });
      a.activeSlot = gun;
      nothing('putting the gun away should start over');
      holdTill(h, shop, nearlySec);
      stand(h, shop, 'customer');
      face(h, node(h, shop, 'clerk'));
      nothing('walking off should start over');
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS.steady.tillSec + 0.1);
      expect(cashIn(h).length === 1, 'and the full hold pays');
    },
  },
  {
    name: 'stick-ups (#564): with no mask or no gun out the clerk just stands there',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, () => true);
      a.masked = false;
      stand(h, shop, 'counter');
      const calm = (why: string) => {
        holdTill(h, shop, 8);
        expect(clerkOf(h, shop).state === 'idle' && !cashIn(h).length && heatOf(h) === 0, why);
      };
      calm('no mask, no robbery');
      a.activeSlot = a.slots.indexOf(null);
      a.masked = true;
      calm('no gun in hand, no robbery');
    },
  },
  {
    name: 'stick-ups (#564): at the till you are told what a robbery still needs, and nowhere else',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, () => true);
      const gun = a.activeSlot, prompt = () => String(h.sim.getSnapshot().contextPrompt ?? '');
      const at = (nodeId: string) => { stand(h, shop, nodeId); h.wait(0.1); };
      a.masked = false;
      at('customer');
      expect(!prompt().includes('till'), `no hint while you just look round the shop: ${prompt()}`);
      at('counter');
      expect(prompt() === 'Hold [X] Mask up to rob the till', `gun in hand, no mask: ${prompt()}`);
      a.activeSlot = a.slots.indexOf(null);
      expect(prompt() === 'Hold [X] Mask up to rob the till', `neither: the mask comes first: ${prompt()}`);
      h.press('toggle_mask');
      expect(prompt() === `[${gun + 1}] Take out your gun to rob the till`, `mask on, gun put away: ${prompt()}`);
      h.press(`slot_${gun + 1}` as 'slot_1');
      h.wait(0.1);
      expect(prompt().includes('get behind the counter'), `then round the counter: ${prompt()}`);
      standBehind(h, shop);
      h.wait(0.1);
      expect(prompt() === '[E] Hold to empty the till', `doing what the hints say should get you there: ${prompt()}`);
      const id = a.slots[gun];
      a.slots[gun] = null;
      expect(prompt() === 'This till can be robbed with a mask and a gun', `no gun on you: ${prompt()}`);
      a.slots[gun] = id;
      a.masked = false;
      h.sim.career.tills![shop].readyIn = 60;
      expect(!prompt().includes('till'), `an empty till is no use to you: ${prompt()}`);
    },
  },
  {
    name: 'stick-ups (#564): with the cash in your hands you are told where to take it, until it is there',
    run: (h) => {
      armed(h);
      const shop = shopsOf(h)[0], v = visitLike(h, shop, (x) => !x.customer);
      const entry = () => journal(h.sim.getSnapshot(), h.sim.city).find((e) => e.title === 'Dirty Cash');
      expect(!entry(), 'nothing to stash yet');
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS[v.mood].tillSec + 0.1);
      expect(said(h, 'Cash Stash at home'), `the message should say what to do with it: ${h.sim.sandbox.eventLog[0].text}`);
      expect(entry()?.detail.includes(`$${v.cash.toLocaleString()}`) && entry()?.point, `and the Journal keeps it: ${entry()?.detail}`);
      cashIn(h)[0].consumed = true;
      expect(!entry(), 'gone once the cash is');
    },
  },
  {
    name: 'alarm jammer (#24): a clerk in its circle keeps trying, and it is heard each time it stops them',
    run: (h) => {
      const a = armed(h), shop = shopsOf(h)[0], { alarm } = h.sim.vaults.all[0].state;
      visitLike(h, shop, (v) => v.mood === 'steady' && !v.customer);
      stand(h, shop, 'customer');
      face(h, node(h, shop, 'clerk'));
      h.wait(0.2, AIM);
      a.yaw = node(h, shop, 'customer').yaw;
      const warnings = () => h.sim.sandbox.eventLog.filter((e) => e.text.includes('going for the alarm')).length, before = warnings();
      expect(setJam(alarm, h.sim.roomSync.peerId, { ...a.pos }), 'it stands here');
      h.wait(HOLD_UP.coverSec + CLERK_MOODS.steady.alarmSec + CALL_GAP + 2);
      const calls = h.sim.vaults.all[0].state.alarm.jam?.calls ?? 0;
      const told = warnings() - before;
      expect(heatOf(h) === 0 && !said(h, 'silent alarm') && told === 1, `no alarm, and you are warned once: ${told}`);
      expect(calls >= 2 && calls <= 5, `it spoke up now and then, not all the time: ${calls}`);
    },
  },
  {
    name: 'stick-ups (#564): a clerk you stop covering hits the silent alarm once, and the till still opens',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, (v) => v.mood === 'steady' && !v.customer);
      stand(h, shop, 'customer');
      const away = () => { a.yaw = node(h, shop, 'customer').yaw; };
      face(h, node(h, shop, 'clerk'));
      h.wait(0.2, AIM);
      away();
      h.wait(HOLD_UP.coverSec + CLERK_MOODS.steady.alarmSec - 0.5);
      expect(clerkOf(h, shop).call && heatOf(h) === 0 && said(h, 'going for the alarm'), 'the clerk should be going for the alarm, and you are told');
      face(h, node(h, shop, 'clerk'));
      h.wait(0.2, AIM);
      expect(clerkOf(h, shop).state === 'heldUp' && !clerkOf(h, shop).call, 'covering them again should stop it');
      away();
      h.wait(HOLD_UP.coverSec + CLERK_MOODS.steady.alarmSec + 0.2);
      expect(heatOf(h) === STICK_UP.alarmHeat && said(h, 'silent alarm'), `the alarm costs Heat once: ${h.sim.career.heat}`);
      h.wait(3);
      expect(heatOf(h) === STICK_UP.alarmHeat, 'the alarm only rings once');

      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS.steady.tillSec + 0.1);
      expect(cashIn(h).length === 1 && heatOf(h) === STICK_UP.alarmHeat + STICK_UP.heat, `the till still pays, for more Heat: ${h.sim.career.heat}`);
    },
  },
  {
    name: 'stick-ups (#564): a customer you ignore calls the police, and one you cover does not',
    run: (h) => {
      armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, (v) => v.customer);
      stand(h, shop, 'counter');
      face(h, node(h, shop, 'clerk'));
      h.wait(0.2, AIM);
      expect(people(h, shop).length > 1, 'there should be a customer');
      h.wait(STICK_UP.customerSec - 1);
      expect(people(h, shop)[1].call && clerkOf(h, shop).state === 'heldUp' && said(h, 'calling the police'), 'the customer is on the phone while the clerk is covered, and you are told');
      face(h, node(h, shop, 'customer'));
      h.wait(0.2, AIM);
      expect(people(h, shop)[1].state === 'heldUp' && !people(h, shop)[1].call, 'aiming at the customer should stop the call');
      h.wait(HOLD_UP.coverSec + STICK_UP.customerSec + 0.2);
      expect(heatOf(h) === STICK_UP.alarmHeat && said(h, 'customer called'), 'left alone they get through');
      h.wait(0.1);
      expect(people(h, shop)[1].state === 'heldUp', 'after that they stand with their hands up while a gun is about');
    },
  },
  {
    name: 'stick-ups (#564): with full hands the cash lands at your feet',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      const v = visitLike(h, shop, (x) => !x.customer);
      a.slots = a.slots.map((id) => {
        if (id) return id;
        const junk: ItemEntity = { ...h.sim.items.find((i) => i.id === a.slots[a.activeSlot])!, id: `junk_${h.sim.items.length}`, kind: 'cyber_stash', holderId: a.id };
        h.sim.items.push(junk);
        return junk.id;
      }) as AgentState['slots'];
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS[v.mood].tillSec + 0.1);
      h.wait(1);
      const loose = h.sim.items.find((i) => i.kind === 'cash_dirty' && !i.consumed && !i.holderId);
      expect(loose?.value === v.cash && gap(loose.pos, a.pos) < 1, 'the cash should lie at your feet');
      const prompt = String(h.sim.getSnapshot().contextPrompt);
      expect(prompt.includes('Hands full') && prompt.includes(loose.label), `the prompt should be about the cash, not "${prompt}"`);
      a.slots[a.slots.findIndex((_, i) => i !== a.activeSlot)] = null;
      h.press('interact');
      expect(cashIn(h)[0]?.value === v.cash, 'with a hand free you can pick it up');
    },
  },
  {
    name: 'stick-ups (#564): two friends at one till are paid once, and a friend can keep the clerk covered',
    run: () => {
      const [a, b] = room('a_host', 'b_friend');
      const both = (sec: number, input: Partial<PlayerInput>) => {
        for (let t = 0; t < sec; t += 1 / 60) [a, b].forEach((h) => h.wait(1 / 60, input));
      };
      const shop = shopsOf(a)[0];
      [a, b].forEach(armed);
      const v = visitLike(a, shop, (x) => x.mood === 'steady' && !x.customer);
      visitLike(b, shop, (x) => x.mood === 'steady' && !x.customer);
      [b, a].forEach((h) => { standBehind(h, shop); face(h, node(h, shop, 'clerk')); });
      both(0.3, AIM);
      expect(a.sim.roomSync.isHost && !b.sim.roomSync.isHost, 'one host');
      both(1 / 60, { ...AIM, interact: true, interactHeld: true });
      both(CLERK_MOODS.steady.tillSec + 1, { ...AIM, interactHeld: true });
      const paid = [a, b].map((h) => cashIn(h)[0]?.value ?? 0);
      expect(paid[0] + paid[1] === v.cash, `one till, one payout: ${paid}`);
      expect([a, b].every((h) => till(h, shop)!.readyIn > 300), 'it is empty for both');

      // the friend who isn't host robs the next one while the host aims at the clerk from across the shop
      const next = shopsOf(a)[4];
      const w = visitLike(a, next, (x) => x.mood === 'brave' && !x.customer);
      visitLike(b, next, (x) => x.mood === 'brave' && !x.customer);
      const before = cashIn(b)[0]?.value ?? 0;
      stand(a, next, 'customer');
      stand(b, next, 'front_entry');
      [a, b].forEach((h) => { h.sim.career.heat = 0; face(h, node(h, next, 'clerk')); });
      both(0.3, AIM);
      b.sim.getLocalAgent().yaw += Math.PI;
      for (let t = 0; t < HOLD_UP.coverSec + CLERK_MOODS.brave.alarmSec + 1; t += 1 / 60) { a.wait(1 / 60, AIM); b.wait(1 / 60); }
      expect([a, b].every((h) => heatOf(h) === 0 && clerkOf(h, next).state === 'heldUp'), 'one friend covering the clerk is enough for both');
      standBehind(b, next);
      face(b, node(b, next, 'clerk'));
      both(0.2, AIM);
      both(1 / 60, { ...AIM, interact: true, interactHeld: true });
      both(CLERK_MOODS.brave.tillSec + 1, { ...AIM, interactHeld: true });
      expect(((cashIn(b)[0]?.value ?? 0) - before) + ((cashIn(a)[0]?.value ?? 0) - paid[0]) === w.cash, 'paid once');
      expect((cashIn(b)[0]?.value ?? 0) - before === w.cash, 'to the friend at the till');

      [a, b].forEach((h) => h.dispose());
    },
  },
  {
    name: 'stick-ups (#564): through the crew server a till pays once, and is empty for everyone, latecomers too (#25)',
    run: coop('server', (room) => {
      const b = room.join('b', { delayMs: 40 }), c = room.join('c', { delayMs: 40 });
      room.tick(0.4);
      const shop = shopsOf(c)[0];
      armed(c);
      const v = visitLike(c, shop, (x) => !x.customer);
      visitLike(b, shop, (x) => !x.customer);
      standBehind(c, shop);
      expect(b.sim.roomSync.isHost && !c.sim.roomSync.isHost, 'the robber is not the host');
      holdTill(c, shop, CLERK_MOODS[v.mood].tillSec + 0.1);
      room.tick(1);
      expect(cashIn(c)[0]?.value === v.cash, `c should have $${v.cash}, has $${cashIn(c)[0]?.value ?? 0}`);
      expect(!cashIn(b).length, 'and b nothing');
      expect(till(b, shop)!.readyIn > 300 && till(b, shop)!.by === 'c', 'b knows it is empty, and who did it');
      const a = room.join('a', { delayMs: 40 });
      room.tick(0.6);
      expect(a.sim.roomSync.isHost && (till(a, shop)?.readyIn ?? 0) > 300, 'a latecomer who becomes host knows too');
      [b, c].forEach(room.recount);

      const passes = (tills: unknown) => validateClientMessage({ type: 'tills', tills }).ok;
      expect(passes({ [shop]: { readyIn: 5, visit: 1, by: 'c' } }), 'the server passes real tills on');
      for (const bad of [null, [], 'x', { [shop]: null }, { [shop]: { readyIn: -1, visit: 1 } }, { [shop]: { readyIn: 5, visit: 0.5 } }, { '<b>': { readyIn: 5, visit: 1 } }]) {
        expect(!passes(bad), `the server let through ${JSON.stringify(bad)}`);
      }
      expect(!validateClientMessage({ type: 'till_claim', shopId: shop, visit: -1 }).ok, 'and no claim that makes no sense');
    }),
  },
  {
    name: 'stick-ups (#564): someone who joins later, even as host, knows which tills are empty',
    run: () => {
      const [a, z] = room('a_newcomer', 'z_first');
      const shop = shopsOf(z)[0];
      armed(z);
      const v = visitLike(z, shop, (x) => !x.customer);
      standBehind(z, shop);
      holdTill(z, shop, CLERK_MOODS[v.mood].tillSec + 0.1);
      expect(till(z, shop)!.readyIn > 300, 'robbed before they join');
      a.wait(0.2);
      z.wait(0.2);
      expect(a.sim.roomSync.isHost, 'the newcomer becomes host');
      expect(till(a, shop)!.readyIn > 300, 'and knows the till is empty');
      expect(a.sim.stickUps.people().length === 0, 'nobody is drawn for a shop far away');
      // bad data from the network changes nothing
      const packet = { shop: 1, [shop]: { readyIn: 'x', visit: -1 }, nowhere: { readyIn: 5, visit: 1 } };
      a.sim.stickUps.merge(a.sim.career.tills!, packet);
      a.sim.stickUps.merge(a.sim.career.tills!, null);
      expect(Object.keys(a.sim.career.tills!).join() === shop, 'unknown shops are left out');
      [a, z].forEach((h) => h.dispose());
    },
  },
  {
    name: 'stick-ups (#564): reloading does not refill a till, and older saves load',
    run: () => withSavedCareer(() => {
      const h = new AgentHarness();
      const shop = shopsOf(h)[0];
      armed(h);
      const v = visitLike(h, shop, (x) => !x.customer);
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS[v.mood].tillSec + 0.1);
      h.dispose();
      const again = new AgentHarness();
      expect((till(again, shop)?.readyIn ?? 0) > 300, 'the till is still empty after a reload');
      again.sim.career.tills = undefined;
      again.sim.stickUps.reset();
      stand(again, shop, 'counter');
      expect(clerkOf(again, shop), 'a save from before stick-ups has a clerk at work');
      again.dispose();
    }),
  },
  {
    name: 'stick-ups (#882): a till opens only from behind the counter, with the clerk alive or dead, and leaning back across it stops you',
    run: (h) => {
      const a = armed(h);
      const shop = shopsOf(h)[0];
      visitLike(h, shop, (v) => v.mood === 'steady' && !v.customer);
      const prompt = () => String(h.observe().prompt ?? '');
      const nothing = (why: string) => expect(!cashIn(h).length && !((till(h, shop)?.readyIn ?? 0) > 0), why);
      stand(h, shop, 'counter');
      holdTill(h, shop, CLERK_MOODS.steady.tillSec + 1);
      nothing('across the counter nothing opens');
      standBehind(h, shop);
      holdTill(h, shop, CLERK_MOODS.steady.tillSec - 0.5);
      stand(h, shop, 'counter');
      h.wait(1.5, { ...AIM, interactHeld: true });
      nothing('going back to the front stops it');

      h.sim.stickUps.hitPerson(clerkOf(h, shop).id, 999);
      a.utilityBelt.lockpick = false;
      a.utilityBelt.crowbar = true;
      h.wait(0.1, AIM);
      expect(prompt().includes('get behind the counter'), `a dead clerk changes nothing at the front: ${prompt()}`);
      holdTill(h, shop, 8);
      nothing('nor can you force it from there');
      standBehind(h, shop);
      h.wait(0.1, AIM);
      expect(prompt().includes('Crowbar'), `behind the counter you can: ${prompt()}`);
      holdTill(h, shop, 4);
      expect(cashIn(h).length === 1, 'and it pays');
    },
  },
];
