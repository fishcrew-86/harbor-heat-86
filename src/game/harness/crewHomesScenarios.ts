import { getHideoutKeypadWorldPos, getHideoutListing } from '../data/hideoutCatalog';
import { HARBOR_CITY } from '../data/harborCity';
import { saveCareerToStorage } from '../modes/economy';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Homes the crew buys (#227), played through the crew server: taken is taken, also while the owner is away. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const scenario = (name: string, run: (room: CoopRoom) => void) => ({ name: `crew homes (#227): ${name}`, run: coop('server', run) as () => void });
const HOME = HARBOR_CITY.buildings.find((b) => b.id === 'motel_annex_unit_1')!;
const OTHER = HARBOR_CITY.buildings.find((b) => b.id === 'salvage_shed_unit_1')!;
const PRICE = getHideoutListing(HOME)!.costClean;
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const homeOf = (h: AgentHarness) => h.sim.career.activeHideoutId;
const taken = (room: CoopRoom) => room.server!.room.getSnapshot().hideoutReservations;

/** On foot at the home's keypad, with exactly `money` on them */
function atKeypad(room: CoopRoom, h: AgentHarness, home = HOME, money = 100_000): void {
  const a = h.sim.getLocalAgent();
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  a.vehicleId = null;
  h.sim.career.cleanCash = money;
  h.sim.career.bankCash = 0;
  const { x, z } = getHideoutKeypadWorldPos(home);
  h.cheatTeleport(x, z, 0);
  room.tick(0.3);
}

const pressBuy = (room: CoopRoom, h: AgentHarness, home = HOME) => room.click(h, (sim) => sim.buyHideoutHere(home.id));

function buy(room: CoopRoom, h: AgentHarness, home = HOME): void {
  atKeypad(room, h, home);
  pressBuy(room, h, home);
  room.tick(0.5);
  expect(homeOf(h) === home.id, `should live in ${home.id} now, lives in ${homeOf(h)}`);
  room.recount(h);
}

/** Someone who lives here from before the server kept homes */
function movedInLongAgo(room: CoopRoom, h: AgentHarness): void {
  room.click(h, (sim) => {
    sim.career.activeHideoutId = HOME.id;
    sim.career.ownedHideoutIds = [HOME.id];
    saveCareerToStorage(sim.career);
  });
}

export const crewHomesScenarios: { name: string; run: () => void }[] = [
  scenario("a friend's home stays theirs while they are away, and after the server restarts", (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    a.sim.setPlayerName('Vinnie');
    room.tick(0.3);
    buy(room, a);
    expect(a.sim.career.cleanCash === 100_000 - PRICE, `paid once: $${a.sim.career.cleanCash} left`);
    const storage = room.leave(a);
    for (const restart of [false, true]) {
      if (restart) {
        room.stopServer();
        room.tick(1);
        room.startServer();
        room.tick(5);
      }
      atKeypad(room, b);
      expect(b.observe().prompt?.includes('owned by Vinnie'), `the keypad says "${b.observe().prompt}"`);
      pressBuy(room, b);
      room.tick(0.5);
      expect(homeOf(b) !== HOME.id && b.sim.career.cleanCash === 100_000, 'b cannot buy it, and pays nothing');
    }
    room.recount(b);
    const back = room.join('a', { storage });
    room.tick(0.3);
    expect(homeOf(back) === HOME.id && taken(room)[HOME.id] === 'a', 'a still lives there');
  }),
  scenario('two friends buy the same home at the same moment: one gets it, the other keeps their money', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 120 }));
    for (const h of [a, b]) atKeypad(room, h);
    for (const h of [b, a]) pressBuy(room, h);
    room.tick(1);
    const [winner, loser] = homeOf(a) === HOME.id ? [a, b] : [b, a];
    expect(homeOf(winner) === HOME.id && winner.sim.career.cleanCash === 100_000 - PRICE, 'one should have it and have paid once');
    expect(homeOf(loser) !== HOME.id && loser.sim.career.cleanCash === 100_000, `the other lives in ${homeOf(loser)} with $${loser.sim.career.cleanCash}`);
    expect(said(loser, 'just bought this home'), 'and is told why');
    [a, b].forEach(room.recount);
  }),
  scenario('moving out puts the old home up for sale again', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    buy(room, a);
    buy(room, a, OTHER);
    room.tick(4);
    expect(JSON.stringify(taken(room)) === JSON.stringify({ [OTHER.id]: 'a' }), `the server has ${JSON.stringify(taken(room))}`);
    buy(room, b);
    expect(taken(room)[HOME.id] === 'b', 'b has it now');
  }),
  scenario('a home from before the server kept them is still yours, whoever else has it by now', (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    movedInLongAgo(room, a);
    room.recount(a);
    const storage = room.leave(a);
    room.tick(0.3);
    buy(room, b);
    const back = room.join('a', { delayMs: 40, storage });
    room.tick(8);
    expect(homeOf(back) === HOME.id && homeOf(b) === HOME.id && taken(room)[HOME.id] === 'b', 'both keep what they paid for');
    buy(room, b, OTHER);
    room.tick(8);
    expect(taken(room)[HOME.id] === 'a', "once b moves out it is only a's");
  }),
  scenario('no answer from the server: nothing is bought, and the home is not kept from the others', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    for (const h of [a, b]) atKeypad(room, h);
    pressBuy(room, a);
    room.tick(0.06); // the server has heard it, but its answer is lost
    room.drop(a);
    room.tick(4);
    expect(homeOf(a) !== HOME.id && a.sim.career.cleanCash === 100_000 && said(a, 'Nothing was bought'), 'a has not paid');
    pressBuy(room, a);
    expect(said(a, 'no connection to the crew server'), 'and cannot buy without the server');
    room.back(a);
    room.tick(6);
    expect(!taken(room)[HOME.id], `back in town, a lets go of it: ${JSON.stringify(taken(room))}`);
    [a, b].forEach(room.recount);
    buy(room, b);
  }),
  scenario('somebody without the money does not keep a home from the others', (room) => {
    const a = room.join('a', { delayMs: 40 });
    atKeypad(room, a, HOME, 5);
    pressBuy(room, a);
    room.tick(4);
    expect(homeOf(a) !== HOME.id && a.sim.career.cleanCash === 5 && !taken(room)[HOME.id], `the server has ${JSON.stringify(taken(room))}`);
    room.recount(a);
  }),
];
