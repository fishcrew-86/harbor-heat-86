import { createEmptyCrewSave } from '../../../server/diskStore';
import { TOWN_DAY_SEC } from '../../../server/townTime';
import { resolveCityPlacementVec3 } from '../data/sites';
import { createInitialCareerState, saveCareerToStorage } from '../modes/economy';
import { createEmptyPlayerInput } from '../sim/botAI';
import { formatTownClock } from '../sim/simClock';
import { GameSimulation } from '../sim/simulation';
import { streetOrderQuote } from '../sim/streetOrders';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom, type Link } from './coopRoom';

/** One time for everyone in town (ADR-025), whoever's save says what. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const LINKS: Link[] = ['tabs', 'relay', 'server'];
const DAY = createInitialCareerState().dayLengthSec;
/** Seconds since the first day in town began */
const at = (h: AgentHarness) => h.sim.townClock.day * DAY + h.sim.townClock.timeSec;
const shown = (h: AgentHarness) => `day ${h.sim.townClock.day} ${formatTownClock(h.sim.townClock)}`;
/** What this player's own save says, before their first step in town */
const ownTime = (h: AgentHarness, day: number, hour: number) => {
  h.sim.townClock.day = day;
  h.sim.townClock.timeSec = (((hour + 18) % 24) / 24) * DAY;
};
const same = (a: AgentHarness, b: AgentHarness, when: string) => expect(Math.abs(at(a) - at(b)) < 0.5, `${when}: ${shown(a)} and ${shown(b)}`);
const near = (h: AgentHarness, sec: number, when: string) => expect(Math.abs(at(h) - sec) < 1.5, `${when}: ${shown(h)}, ${(at(h) - sec).toFixed(1)} s off`);
const on = (links: Link[], name: string, run: (room: CoopRoom, link: Link) => void) =>
  links.map((link) => ({ name: `town time (ADR-025): ${name} [${link}]`, run: coop(link, (room) => run(room, link)) as () => void }));

/** A town the server ran before, where it is `hour` on `day` */
function serverTown(room: CoopRoom, day: number, hour: number): void {
  room.stopServer();
  room.store.save({ ...createEmptyCrewSave('HARBOR-86', 0), dayNumber: day, townClockSec: hour * 3600 });
  room.startServer();
}

export const townTimeScenarios: { name: string; run: () => void }[] = [
  ...on(LINKS, 'who joins gets the time in town, also when they become the host', (room, link) => {
    if (link === 'server') serverTown(room, 7, 22);
    const m = room.join('m');
    ownTime(m, 7, 22);
    const hers = m.sim.career.dayTimeSec;
    room.tick(5);
    const before = at(m);
    const a = room.join('a', { delayMs: 40 }); // a lower id: from now on theirs is the game that hosts
    ownTime(a, 2, 9);
    const mine = a.sim.career.dayTimeSec;
    room.tick(2);
    expect(a.sim.roomSync.isHost && !m.sim.roomSync.isHost, 'the newcomer hosts');
    same(a, m, 'after joining');
    near(m, before + 2, 'nothing changed for who was there');
    const z = room.join('z');
    ownTime(z, 40, 14);
    room.tick(2);
    same(z, m, 'a third player');
    near(m, before + 4, 'still their town');
    for (const [h, was] of [[m, hers], [a, mine]] as const) expect(h.sim.career.dayTimeSec - was < 10 && h.sim.career.day === 1, 'your day runs on your own clock');
  }),
  ...on(LINKS, 'the host leaves and time goes on; alone at home it carries on from there', (room, link) => {
    if (link === 'server') serverTown(room, 3, 20);
    const a = room.join('a');
    ownTime(a, 3, 20);
    room.tick(3);
    const b = room.join('b');
    ownTime(b, 9, 10);
    room.tick(3);
    same(a, b, 'together');
    let expected = at(a);
    room.leave(a);
    room.tick(8);
    near(b, expected + 8, 'after the host left');
    expect(b.sim.roomSync.isHost, 'the friend took over');
    const c = room.join('c');
    ownTime(c, 1, 6);
    room.tick(2);
    same(b, c, 'who comes later');
    expected = at(c);
    room.click(c, (sim) => {
      saveCareerToStorage(sim.career);
      const alone = new GameSimulation('home', undefined, undefined, `coop-bay${sim.career.bayIndex}`, sim.career.bayIndex);
      const { day, timeSec } = alone.townClock;
      expect(Math.abs(day * DAY + timeSec - expected) < 0.5, `playing alone later starts on day ${day}, ${timeSec} s`);
      for (let i = 0; i < 60; i++) alone.step(createEmptyPlayerInput(), 1 / 60);
      expect(Math.abs(alone.townClock.timeSec - timeSec - 1) < 0.01, 'and their own clock ticks');
      alone.dispose();
    });
  }),
  ...on(['tabs', 'relay'], 'a host whose page slept takes over the time that went on without them', (room) => {
    const a = room.join('a');
    const b = room.join('b');
    room.tick(5);
    room.player(a).asleep = true;
    room.tick(60);
    const before = at(b);
    room.player(a).asleep = false;
    room.tick(2);
    same(a, b, 'back');
    near(b, before + 2, 'nobody was thrown back');
  }),
  ...on(LINKS, 'a clock that drifted is put right without a jump', (room) => {
    const a = room.join('a');
    const b = room.join('b', { delayMs: 30 });
    room.tick(5);
    for (const drift of [3, -3]) {
      b.sim.townClock.timeSec += drift;
      let was = at(b);
      for (let i = 0; i < 10 * 60; i++) {
        room.tick(1 / 60);
        const step = at(b) - was;
        expect(step > 0 && step < 2.1 / 60, `the light would jump: ${step} s in one step`);
        was = at(b);
      }
      same(a, b, 'ten seconds later');
    }
  }),
  ...on(LINKS, 'a street order taken at home lives through joining and pays once', (room, link) => {
    if (link === 'server') serverTown(room, 5, 23);
    const m = room.join('m');
    ownTime(m, 5, 23);
    room.tick(3);
    const b = room.join('b');
    ownTime(b, 30, 12);
    const { inbox } = b.sim.streetOrders;
    inbox.nextTextSec = 0;
    room.click(b, (sim) => sim.streetOrders.tick(sim['getModuleContext'](), 1 / 60));
    b.menu('text:accept');
    const [order] = inbox.offers;
    expect(order?.status === 'accepted', 'the order is taken');
    const left = order.remainingSec;
    const clean = b.sim.career.cleanCash;
    room.tick(3);
    same(m, b, 'joined');
    expect(inbox.offers.includes(order) && Math.abs(left - order.remainingSec - 3) < 0.2, `the deadline moved: ${left} to ${order.remainingSec}`);
    for (const drop of [order.supplierId, order.dropId]) {
      const { x, y, z } = resolveCityPlacementVec3(b.sim.city, drop);
      b.sim.getLocalAgent().vehicleId = null;
      b.cheatTeleport(x, z, y);
      b.press('interact');
      b.press('interact');
    }
    const pay = streetOrderQuote(order, 23.5);
    expect(pay > order.basePayDirty, 'curfew pays more');
    expect(!inbox.offers.includes(order) && b.sim.career.cleanCash === clean + pay, `paid once, by the town's clock: ${b.sim.career.cleanCash - clean} of ${pay}`);
    room.recount(b);
    room.tick(2);
  }),
  ...on(['server'], 'the server runs the clock with nobody there, and through a restart', (room) => {
    expect(TOWN_DAY_SEC === DAY, 'a day is as long on the server as in the games');
    serverTown(room, 2, 5.9);
    room.tick(20);
    const a = room.join('a');
    room.tick(1);
    expect(a.sim.townClock.day === 3, `the day began at 06:00 with nobody there: ${shown(a)}`);
    const expected = at(a);
    room.stopServer();
    room.tick(15);
    room.startServer();
    let was = at(a);
    for (let i = 0; i < 80; i++) {
      room.tick(0.1);
      expect(at(a) > was && at(a) - was < 0.3, `jumped from the restart: ${at(a) - was} s`);
      was = at(a);
    }
    near(a, expected + 23, 'as if nothing happened');
    const b = room.join('b');
    room.tick(1);
    same(a, b, 'who joins after it');
  }),
  ...on(['server'], 'a town left off for long goes on where it was, and damaged or old files still open', (room) => {
    const open = (save: object) => {
      room.stopServer();
      room.store.save({ ...createEmptyCrewSave('HARBOR-86', 0), ...save } as never);
      room.startServer();
      const { dayNumber, townClockSec } = room.server!.room.getSnapshot();
      return `${dayNumber} ${Math.round(townClockSec / 3600)}`;
    };
    expect(open({ dayNumber: 4, townClockSec: 21 * 3600 }) === '4 21', 'the town stood still with its server');
    expect(open({}) === '1 12', 'a file from before the clock ran');
    expect(open({ dayNumber: null, townClockSec: 'noon' }) === '1 12', 'a damaged one');
  }),
  ...on(['server'], 'the menu stops the clock for someone alone, and not with a friend in town', (room) => {
    const a = room.join('a');
    room.tick(2);
    const pause = (yes: boolean) => {
      room.click(a, (sim) => sim.townTime.pause(yes));
      room.player(a).asleep = yes; // the page stops the game itself
    };
    const before = at(a);
    pause(true);
    room.tick(100);
    pause(false);
    room.tick(3);
    near(a, before + 3, 'alone');
    pause(true);
    room.tick(50);
    const b = room.join('b');
    room.tick(1);
    pause(false); // a friend came, so the town starts again
    room.tick(3);
    same(a, b, 'a friend came in');
    near(a, before + 7, 'it had stood still until then');
  }),
];
