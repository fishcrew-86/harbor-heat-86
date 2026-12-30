import { validateClientMessage } from '../../../server/validators';
import { MAX_CASH_GIFT } from '../../../server/types';
import { HARBOR_CITY } from '../data/harborCity';
import { GIFT_ALL, GIFT_STEPS } from '../sim/cashGifts';
import { migrateCareerSave } from '../modes/economy';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { SavedSession } from '../sim/savedSession';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom, type Link } from './coopRoom';

/** Handing a friend cash (#778), through the crew server. `coop` counts both players' money at the end. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Earned = (h: AgentHarness, money: number, goods?: string[]) => void;
const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const wallet = (h: AgentHarness) => ({ clean: h.sim.career.cleanCash, dirty: h.sim.career.dirtyCash });
const cashSent = (room: CoopRoom, from: string) => room.sent.filter((m) => m.from === from && m.msg.type === 'cash_give');
const onServer = (room: CoopRoom) => room.server!.room.getSnapshot().cash!;

/** Friends with their sessions saved, as in the browser, side by side in the street with empty hands and some cash */
class Crew {
  private readonly sessions = new Map<AgentHarness, SavedSession>();
  constructor(readonly room: CoopRoom) {}

  open(name: string, storage?: Map<string, string>): AgentHarness {
    const h = this.room.join(name, { delayMs: 40, storage });
    const session = this.room.click(h, (sim) => new SavedSession(sim));
    this.room.click(h, () => session.start());
    this.sessions.set(h, session);
    if (storage) return h;
    this.room.click(h, (sim) => sim.setPlayerName(name));
    this.room.tick(0.3);
    const a = me(h);
    const car = h.sim.getLocalVehicle();
    if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
    a.vehicleId = null;
    h.cheatTeleport(STREET.x + this.sessions.size * 1.2, STREET.z - 14, 0, 0);
    for (const i of h.sim.items) if (a.slots.includes(i.id)) i.consumed = true;
    a.slots = [null, null, null];
    a.activeSlot = 0;
    Object.assign(h.sim.career, { cleanCash: 2000, dirtyCash: 3000 });
    this.room.tick(0.3);
    this.room.recount(h);
    return h;
  }

  /** `crashed`: the page never got to save or to say goodbye. Money already counted stays counted. */
  reload(h: AgentHarness, crashed: boolean): AgentHarness {
    const { name } = this.room.player(h);
    if (!crashed) this.room.click(h, () => this.sessions.get(h)!.leave());
    const storage = crashed ? this.room.crash(h) : this.room.leave(h);
    this.room.tick(3);
    const again = this.open(name, storage);
    return again;
  }

  /** [F] beside the friend, then the prompt's own keys: an amount, Clean or Dirty, and [F] again */
  give(h: AgentHarness, step: number, dirty: boolean): boolean {
    h.press('give');
    expect(h.sim.cashGifts.prompt, `[F] should open the cash prompt: "${h.sim.sandbox.eventLog[0]?.text}"`);
    return this.room.click(h, (sim) => {
      sim.cashGifts.pick(step);
      sim.cashGifts.setDirty(dirty);
      return sim.cashGifts.give();
    });
  }
}

const scenario = (name: string, run: (c: Crew, earned: Earned) => void, link: Link = 'server') => ({
  name: `cash gifts (#778): ${name}`,
  run: coop(link, (room, earned) => run(new Crew(room), earned)) as () => void,
});

export const cashGiftScenarios: { name: string; run: () => void }[] = [
  scenario('[F] beside a friend gives them Clean Cash, and both of you are told', (c, earned) => {
    const [a, b] = [c.open('a'), c.open('b')];
    expect(a.observe().prompt?.includes('[F] Give cash to'), `the prompt says "${a.observe().prompt}"`);
    expect(c.give(a, 1, false), 'it should leave the wallet');
    expect(wallet(a).clean === 2000 - GIFT_STEPS[1] && !a.sim.cashGifts.prompt, 'out of a\'s wallet at once, and the prompt shuts');
    c.room.tick(1);
    expect(wallet(b).clean === 2000 + GIFT_STEPS[1] && wallet(b).dirty === 3000, `b should have $${2000 + GIFT_STEPS[1]} Clean, has ${JSON.stringify(wallet(b))}`);
    expect(said(a, `You gave b $500 Clean Cash`) && said(b, 'a gave you $500 Clean Cash'), 'both see a line');
    expect(a.sim.cashGifts.inFlight === 0 && onServer(c.room).hands.length === 0, 'nothing left on the way');
    earned(a, -500);
    earned(b, 500);
  }),
  scenario('Dirty Cash arrives dirty: friends are no laundry', (c, earned) => {
    const [a, b] = [c.open('a'), c.open('b')];
    expect(c.give(a, 2, true), 'it should leave the wallet');
    c.room.tick(1);
    expect(wallet(a).dirty === 2000 && wallet(a).clean === 2000, `a: ${JSON.stringify(wallet(a))}`);
    expect(wallet(b).dirty === 4000 && wallet(b).clean === 2000, `b's Dirty Cash should grow, not the Wallet: ${JSON.stringify(wallet(b))}`);
    expect(said(b, 'a gave you $1,000 Dirty Cash'), `b is told it is dirty: ${b.sim.sandbox.eventLog.map((e) => e.text).join(' | ')}`);
    earned(a, -1000);
    earned(b, 1000);
  }),
  scenario('no limit: all you have goes in one gift, in whole dollars, and nothing is no gift', (c, earned) => {
    const [a, b] = [c.open('a'), c.open('b')];
    a.sim.career.cleanCash = 80_000.25;
    a.press('give');
    a.sim.cashGifts.pick(GIFT_ALL);
    const all = a.sim.cashGifts.view()!.steps[GIFT_ALL];
    expect(all.all && all.amount === 80_000 && all.affordable, `the prompt offers ${JSON.stringify(all)}`);
    a.sim.cashGifts.close();
    expect(c.give(a, GIFT_ALL, false), 'it should leave the wallet');
    c.room.tick(1);
    expect(wallet(a).clean === 0.25 && wallet(b).clean === 82_000, `a ${wallet(a).clean}, b ${wallet(b).clean}`);
    expect(said(b, 'a gave you $80,000 Clean Cash'), 'b is told');
    expect(!c.give(a, GIFT_ALL, false) && said(a, 'You have no Clean Cash to give'), 'under a dollar is nothing');
    earned(a, -2000);
    earned(b, 80_000);
  }),
  scenario('not enough money, or a bad amount, is refused before anything is sent', (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    expect(!c.give(a, 3, false), '$5,000 is more than a has');
    expect(said(a, 'Not enough Clean Cash'), 'a is told why');
    for (const bad of [0, -100, 2.5, MAX_CASH_GIFT + 1, Number.NaN]) {
      expect(!c.room.click(a, (sim) => sim.cashGifts.give(bad)), `$${bad} should not go`);
    }
    c.room.tick(1);
    expect(cashSent(c.room, 'a').length === 0, 'nothing went to the server');
    expect(wallet(a).clean === 2000 && wallet(b).clean === 2000, 'nobody\'s money moved');
  }),
  scenario('the server refuses a friend too far away, or gone, and the cash comes back', (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    // a's game still thinks b is beside them: the server knows better
    a.press('give');
    const prompt = { ...a.sim.cashGifts.prompt! };
    b.cheatTeleport(me(a).pos.x + 30, me(a).pos.z, 0, 0);
    c.room.tick(0.5);
    a.sim.cashGifts.prompt = { ...prompt };
    expect(c.room.click(a, (sim) => sim.cashGifts.give()), 'it leaves the wallet while the server decides');
    c.room.tick(1);
    expect(wallet(a).clean === 2000 && wallet(b).clean === 2000, `a should have it back: ${JSON.stringify(wallet(a))}, b ${JSON.stringify(wallet(b))}`);
    expect(said(a, "b wasn't close enough"), `a is told why: ${a.sim.sandbox.eventLog.map((e) => e.text).join(' | ')}`);
    c.room.leave(b);
    c.room.tick(1);
    a.sim.cashGifts.prompt = { ...prompt };
    expect(c.room.click(a, (sim) => sim.cashGifts.give()), 'sent');
    c.room.tick(1);
    expect(wallet(a).clean === 2000 && said(a, "b isn't in town"), 'nobody to give it to');
  }),
  scenario('the server checks every gift message strictly', (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    const ok = { id: 'a-x-1', to: 'b', amount: 100, dirty: false };
    expect(validateClientMessage({ type: 'cash_give', gift: ok }).ok, 'a good gift passes');
    for (const gift of [
      { ...ok, amount: -100 }, { ...ok, amount: 0 }, { ...ok, amount: 10.5 }, { ...ok, amount: MAX_CASH_GIFT + 1 }, { ...ok, amount: '100' },
      { ...ok, dirty: 'yes' }, { ...ok, to: '../b' }, { ...ok, id: '' }, null, 'cash',
    ]) expect(!validateClientMessage({ type: 'cash_give', gift }).ok, `should be refused: ${JSON.stringify(gift)}`);
    expect(!validateClientMessage({ type: 'cash_got', id: 7 }).ok, 'a bad receipt is refused');
    // straight to the server, past the game's own checks
    c.room.click(a, (sim) => sim.roomSync.sendCash({ type: 'cash_give', gift: { ...ok, amount: -5000 } }));
    c.room.click(a, (sim) => sim.roomSync.sendCash({ type: 'cash_give', gift: { ...ok, id: 'a-x-2', to: 'a' } }));
    c.room.tick(1);
    expect(wallet(b).clean === 2000 && wallet(a).clean === 2000 && onServer(c.room).hands.length === 0, 'nobody got anything');
  }),
  scenario('a gift message heard twice is still one gift', (c, earned) => {
    const [a, b] = [c.open('a'), c.open('b')];
    c.give(a, 0, false);
    c.room.tick(1);
    const [ask] = cashSent(c.room, 'a');
    // the giver's game asks again, as after a lost connection, and the friend hears the gift again
    c.room.click(a, (sim) => sim.roomSync.sendCash(structuredClone(ask.msg) as never));
    c.room.tick(1);
    const gift = { id: (ask.msg as unknown as { gift: { id: string } }).gift.id, from: 'a', fromName: 'a', amount: 100, dirty: false };
    c.room.click(b, (sim) => sim.cashGifts.hear({ type: 'cash_gift', gift }));
    c.room.tick(1);
    expect(wallet(b).clean === 2100 && wallet(a).clean === 1900, `one $100 gift: a ${wallet(a).clean}, b ${wallet(b).clean}`);
    earned(a, -100);
    earned(b, 100);
  }),
  scenario('the friend crashes as the gift goes out: they get it once when they come back', (c, earned) => {
    const a = c.open('a');
    let b = c.open('b');
    c.give(a, 1, true);
    c.room.tick(1 / 60); // sent at the end of a's step, before b's game heard of it
    b = c.reload(b, true);
    c.room.tick(2);
    expect(wallet(b).dirty === 3500, `b should have it, once: ${JSON.stringify(wallet(b))}`);
    expect(onServer(c.room).hands.length === 0, 'and the server let go of it');
    earned(a, -500);
    earned(b, 500);
    b = c.reload(b, true);
    c.room.tick(2);
    expect(wallet(b).dirty === 3500, `still once after another reload: ${JSON.stringify(wallet(b))}`);
  }),
  scenario('the giver crashes before the server answers: one gift, and no refund', (c, earned) => {
    let a = c.open('a');
    const b = c.open('b');
    c.room.player(a).delayMs = 400;
    c.give(a, 1, false);
    c.room.tick(0.6); // the server has it; a has not heard back
    expect(a.sim.cashGifts.inFlight === 500, 'a waits for the answer');
    earned(a, -500);
    a = c.reload(a, true);
    c.room.tick(2);
    expect(wallet(a).clean === 1500 && a.sim.cashGifts.inFlight === 0, `a should not get it back: ${JSON.stringify(wallet(a))}, ${a.sim.cashGifts.inFlight} in flight`);
    expect(wallet(b).clean === 2500, `b has it once: ${JSON.stringify(wallet(b))}`);
    earned(b, 500);
  }),
  scenario('the giver comes back in another crew\'s town: that server is not asked, so nothing is given twice', (c, earned) => {
    let a = c.open('a');
    const b = c.open('b');
    c.room.player(a).delayMs = 400;
    c.give(a, 1, false);
    c.room.tick(0.6); // the server gave it to b; a has not heard back
    earned(a, -500);
    earned(b, 500);
    c.room.stopServer();
    c.room.startServer('OTHER-86');
    a = c.reload(a, true);
    c.room.tick(8);
    expect(wallet(b).clean === 2500, `b has it: ${wallet(b).clean}`);
    expect(wallet(a).clean === 1500 && a.sim.cashGifts.inFlight === 500, `no refund here: a has ${wallet(a).clean}, ${a.sim.cashGifts.inFlight} in flight`);
    c.room.stopServer();
    c.room.startServer();
    a = c.reload(a, true);
    c.room.tick(8);
    expect(wallet(a).clean === 1500 && a.sim.cashGifts.inFlight === 0 && wallet(b).clean === 2500, 'back in the first town it gets its answer, once');
  }),
  scenario('the giver crashes before it was sent: it goes when they are back', (c, earned) => {
    let a = c.open('a');
    const b = c.open('b');
    expect(c.give(a, 0, false), 'out of the wallet');
    earned(a, -100);
    a = c.reload(a, true); // the page died before its next step said a word
    c.room.tick(2);
    expect(wallet(a).clean === 1900 && wallet(b).clean === 2100, `a ${wallet(a).clean}, b ${wallet(b).clean}`);
    earned(b, 100);
  }),
  scenario('one key: [F] gives what you hold, and with an empty hand it is for cash', (c) => {
    const [a] = [c.open('a'), c.open('b')];
    const crate = createItem('cyber_stash', me(a).pos);
    giveItemToAgent(me(a), crate);
    a.sim.items.push(crate);
    const slot = me(a).slots.indexOf(crate.id), free = me(a).slots.indexOf(null);
    me(a).activeSlot = slot;
    c.room.tick(0.1);
    expect(a.observe().prompt === `[F] Give ${crate.label} to b`, `holding it, the prompt says "${a.observe().prompt}"`);
    // the other hand is empty: the cash is one slot key away
    me(a).activeSlot = free;
    expect(a.observe().prompt === '[F] Give cash to b', `with an empty hand it says "${a.observe().prompt}"`);
    a.press('give');
    expect(a.sim.cashGifts.prompt && me(a).slots[slot] === crate.id, 'the cash prompt, and the crate stays');
    expect(!a.observe().prompt?.includes('[F]'), `the cash prompt says what [F] does now, not "${a.observe().prompt}"`);
    me(a).activeSlot = slot;
    c.room.tick(0.1);
    expect(!a.sim.cashGifts.prompt, 'something in your hand shuts the cash prompt: [F] is for that now');
    a.press('give');
    expect(!a.sim.cashGifts.prompt && !me(a).slots.includes(crate.id), 'the crate goes, and no cash prompt opens');
    c.room.tick(1);
    c.room.players.forEach((p) => c.room.recount(p.h));
  }),
  scenario('[F] gives nothing from a car, or lying on the ground', (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    const hold = (h: AgentHarness) => {
      const crate = createItem('cyber_stash', me(h).pos);
      giveItemToAgent(me(h), crate);
      h.sim.items.push(crate);
      me(h).activeSlot = me(h).slots.indexOf(crate.id);
      return crate;
    };
    const mine = hold(a), theirs = hold(b);
    a.sim.knockdown.knock(me(a), { ...me(a).pos, y: me(a).pos.y + 1 }, { x: 0, y: 0.3, z: 0 }, true);
    a.press('give');
    expect(a.sim.knockdown.down && mine.holderId === me(a).id, 'nobody hands anything over while knocked out');
    // b at the wheel, with a driver of their own game close by and no friend in reach
    b.cheatTeleport(me(b).pos.x + 40, me(b).pos.z, 0, 0);
    const mate = { ...structuredClone(me(b)), id: 'cg_mate', name: 'Mate', isBot: true, slots: [null, null, null] };
    b.sim.agents.push(mate);
    expect(b.observe().prompt?.includes('[F] Hand off'), `on foot the prompt says "${b.observe().prompt}"`);
    const car = b.sim.vehicles.find((v) => !v.driverId && !v.impounded)!;
    Object.assign(car, { driverId: me(b).id, pos: { ...me(b).pos } });
    me(b).vehicleId = car.id;
    expect(!b.observe().prompt?.includes('[F]'), `at the wheel it says "${b.observe().prompt}"`);
    b.press('give');
    expect(theirs.holderId === me(b).id, '[F] is not for giving at the wheel');
    c.room.players.forEach((p) => c.room.recount(p.h));
  }),
  scenario('three friends together: the prompt stays when the third steps closer', (c) => {
    const [a, b, d] = [c.open('a'), c.open('b'), c.open('d')];
    d.cheatTeleport(me(a).pos.x + 4, me(a).pos.z, 0, 0);
    c.room.tick(0.5);
    a.press('give');
    expect(a.sim.cashGifts.prompt?.friendId === 'b', `the prompt is for b, not ${a.sim.cashGifts.prompt?.friendId}`);
    d.cheatTeleport(me(a).pos.x + 0.6, me(a).pos.z, 0, 0);
    c.room.tick(0.5);
    expect(a.sim.cashGifts.prompt?.friendId === 'b', 'b is still within reach, so the prompt stays theirs');
    b.cheatTeleport(me(a).pos.x + 30, me(a).pos.z, 0, 0);
    c.room.tick(0.5);
    expect(!a.sim.cashGifts.prompt, 'and shuts when b walks off');
  }),
  scenario('the line drops and is back while the giver sits in the menu: the gift still gets its answer', (c, earned) => {
    const [a, b] = [c.open('a'), c.open('b')];
    c.give(a, 1, false);
    c.room.tick(1 / 60); // it goes out
    c.room.drop(a); // and never arrives
    for (let i = 0; i < 30; i++) c.room.idle(a);
    c.room.back(a);
    for (let i = 0; i < 60 * 5; i++) c.room.idle(a);
    expect(a.sim.roomSync.lootLine === 'open', 'connected again without one step of the game');
    c.room.tick(8);
    expect(a.sim.cashGifts.inFlight === 0, `$${a.sim.cashGifts.inFlight} is in nobody's wallet`);
    expect(wallet(a).clean === 1500 && wallet(b).clean === 2500, `a ${wallet(a).clean}, b ${wallet(b).clean}`);
    earned(a, -500);
    earned(b, 500);
  }),
  ...(['tabs', 'relay'] as const).map((link) => scenario(`${link}: a gift message that no crew server sent is ignored`, (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    for (const amount of [5000, Number.NaN]) {
      const gift = { id: `a-x-${amount}`, from: 'a', fromName: 'a', amount, dirty: false };
      c.room.click(a, (sim) => sim.roomSync['transmit']({ type: 'cash_gift', gift }));
    }
    c.room.tick(1);
    expect(wallet(b).clean === 2000 && wallet(b).dirty === 3000, `b's money moved: ${JSON.stringify(wallet(b))}`);
  }, link)),
  {
    name: 'cash gifts (#778): a damaged list of gifts in the save is mended, and a sound one kept',
    run: () => {
      const gift = { id: 'a-x-1', to: 'b', toName: 'b', amount: 500, dirty: true, town: 'HARBOR-86' };
      const load = (cashGifts: unknown) => migrateCareerSave({ cleanCash: 100, cashGifts }).cashGifts;
      expect(JSON.stringify(load({ out: [gift], got: ['b-y-1'] })) === JSON.stringify({ out: [gift], got: ['b-y-1'] }), 'a sound list is kept');
      for (const bad of [{}, { out: 5, got: null }, { out: [null, 'x', { ...gift, amount: -500 }, { ...gift, amount: 1e12 }], got: [7] }]) {
        const book = load(bad)!;
        expect(Array.isArray(book.out) && Array.isArray(book.got) && book.got.length === 0, `not a list: ${JSON.stringify(book)}`);
        expect(book.out.length === 0, `money out of nothing: ${JSON.stringify(book.out)}`);
      }
      expect(load('x') === undefined, 'no book at all is a new one');
    },
  },
  scenario('without a crew server nobody gives anybody cash', (c) => {
    const [a, b] = [c.open('a'), c.open('b')];
    a.press('give');
    expect(!a.sim.cashGifts.prompt && said(a, "crew server's town"), `a is told why: "${a.sim.sandbox.eventLog[0]?.text}"`);
    expect(wallet(a).clean === 2000 && wallet(b).clean === 2000, 'nothing moved');
  }, 'tabs'),
];
