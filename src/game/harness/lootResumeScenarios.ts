import { HARBOR_CITY } from '../data/harborCity';
import type { ItemEntity } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { SavedSession } from '../sim/savedSession';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Shared loot (#25) when a player's page closes or crashes and resumes where it was (#565). There is one of each thing. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const crates = (h: AgentHarness) => h.sim.items.filter((i) => i.kind === 'cyber_stash' && !i.consumed && !i.secretStashId);
/** Crates in this player's hands or only in their own game, and those on the ground for the whole town */
const own = (h: AgentHarness) => crates(h).filter((i) => !i.townLootId).length;
const town = (h: AgentHarness) => crates(h).filter((i) => i.townLootId).length;

/** Two friends with their sessions saved, as in the browser, on foot in the street with empty hands */
class Friends {
  private readonly sessions = new Map<AgentHarness, SavedSession>();
  constructor(readonly room: CoopRoom) {}

  open(name: 'a' | 'b', storage?: Map<string, string>): AgentHarness {
    const h = this.room.join(name, { delayMs: 40, storage });
    const session = this.room.click(h, (sim) => new SavedSession(sim));
    expect(this.room.click(h, () => session.start()) === Boolean(storage), 'the session should be resumed after a reload, and only then');
    this.sessions.set(h, session);
    if (storage) return h;
    this.room.tick(0.3);
    const a = me(h);
    a.vehicleId = null;
    h.cheatTeleport(STREET.x + (name === 'a' ? 0 : 1.2), STREET.z - 6, 0, 0);
    for (const i of h.sim.items) if (a.slots.includes(i.id)) i.consumed = true;
    a.slots = [null, null, null];
    a.activeSlot = 0;
    return h;
  }

  /** `crashed`: the page never got to save or to say goodbye */
  reload(h: AgentHarness, crashed: boolean): AgentHarness {
    const { name } = this.room.player(h);
    if (!crashed) this.room.click(h, () => this.sessions.get(h)!.leave());
    this.room.recount(h);
    const storage = crashed ? this.room.crash(h) : this.room.leave(h);
    this.room.tick(3);
    const again = this.open(name as 'a' | 'b', storage);
    this.room.tick(2);
    this.room.recount(again);
    return again;
  }

  give(h: AgentHarness): ItemEntity {
    const crate = createItem('cyber_stash', me(h).pos);
    expect(giveItemToAgent(me(h), crate), 'needs a free hand');
    me(h).activeSlot = me(h).slots.indexOf(crate.id);
    h.sim.items.push(crate);
    this.room.tick(6); // long enough to be saved in hand
    return crate;
  }

  /** Walks up to the crate on the ground and presses [E] */
  grab(h: AgentHarness, waitSec: number): void {
    const crate = crates(h).find((i) => i.townLootId)!;
    h.cheatTeleport(crate.pos.x + 0.6, crate.pos.z, 0, 0);
    this.room.tick(0.1);
    h.press('interact');
    this.room.tick(waitSec);
  }
}

const scenario = (name: string, run: (f: Friends, a: AgentHarness, b: AgentHarness) => void) => ({
  name: `shared loot (#25) + resume (#565): ${name}`,
  run: coop('server', (room) => {
    const f = new Friends(room);
    run(f, f.open('a'), f.open('b'));
    room.players.forEach((p) => room.recount(p.h));
  }) as () => void,
});

export const lootResumeScenarios: { name: string; run: () => void }[] = [
  scenario('a crash just after a friend took what you dropped does not give you a second one', (f, a, b) => {
    f.give(a);
    a.press('drop');
    f.room.tick(0.7);
    f.grab(b, 0.5);
    expect(own(b) === 1 && own(a) + town(a) === 0, 'b has the crate');
    a = f.reload(a, true);
    expect(own(a) + town(a) === 0 && own(b) === 1, `one crate, but a has ${own(a) + town(a)} and b has ${own(b)}`);
  }),
  scenario('reloading before the server has answered a drop leaves one on the ground', (f, a, b) => {
    f.give(a);
    f.room.player(a).delayMs = 400;
    a.press('drop');
    f.room.tick(0.5);
    expect(town(b) === 1 && own(a) === 1, 'b sees it, and a has not heard back yet');
    a = f.reload(a, false);
    expect(town(a) === 1 && own(a) === 0, `a should see the town's crate only, not ${town(a)} and ${own(a)} of their own`);
    f.grab(a, 0.5);
    expect(own(a) === 1 && town(a) + town(b) + own(b) === 0, 'and picking it up takes it from the town');
  }),
  scenario('a crash just after picking something up does not lose it', (f, a, b) => {
    f.give(a);
    a.press('drop');
    f.room.tick(6);
    f.grab(b, 0.5);
    expect(own(b) === 1, 'b has the crate');
    b = f.reload(b, true);
    expect(own(b) === 1 && town(a) + own(a) === 0, `b should still have the crate, not ${own(b)}`);
  }),
  scenario('reloading before the server has answered [E] still gets it, once', (f, a, b) => {
    f.give(a);
    a.press('drop');
    f.room.tick(1);
    f.room.player(b).delayMs = 400;
    f.grab(b, 0.5);
    expect(own(b) === 0 && town(a) === 0, 'the server gave it to b, who has not heard');
    b = f.reload(b, false);
    expect(own(b) === 1 && town(a) + town(b) === 0, `b should have the crate, not ${own(b)}`);
    b = f.reload(b, true);
    expect(own(b) === 1, `and only one after another reload, not ${own(b)}`);
  }),
  scenario('a crash before the server hears that you have it does not give it twice', (f, a, b) => {
    f.give(a);
    a.press('drop');
    f.room.tick(1);
    f.room.player(b).delayMs = 400;
    f.grab(b, 0.5);
    for (let i = 0; i < 60 && own(b) === 0; i++) f.room.tick(1 / 60);
    f.room.tick(1 / 60);
    expect(own(b) === 1 && f.room.server!.room.getSnapshot().loot!.hands.length === 1, 'b has it, and the server has not heard so');
    b = f.reload(b, true);
    expect(own(b) === 1, `one crate, not ${own(b)}`);
  }),
];
