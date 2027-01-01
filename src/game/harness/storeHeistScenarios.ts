import { cutWires, disarmBox } from './alarmBox';
import { UTILITY_TOOL_SHOP } from '../data/itemConfig';
import { GEM_ID } from '../data/jewelryHeist';
import type { UtilityToolId } from '../data/types';
import { equippedTools, migrateCareerSave } from '../modes/economy';
import { createEmptyPlayerInput } from '../sim/botAI';
import { createItem } from '../sim/itemSystem';
import { GameSimulation } from '../sim/simulation';
import { member } from '../sim/storeCrew';
import { newStore, type StoreAct, type StoreState } from '../sim/storeHeist';
import { CrewRoom } from '../../../server/crewRoom';
import type { ServerMessage } from '../../../server/types';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { CoopRoom, type Link } from './coopRoom';
import { deliverFixture } from './storeFixture';

/** Robbing the Harbor Gem Exchange (#558) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const storeHeistScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'jewelry robbery (#558): the mask takes no belt slot, so drill, jammer and wire cutters fit beside it',
    run: (h: AgentHarness) => {
      const c = h.sim.career, me = h.sim.getLocalAgent();
      c.cleanCash = 50_000;
      me.utilityBelt.lockpick = false;
      for (const tool of ['drill', 'jammer', 'cutters']) deliverFixture(h.sim, tool);
      expect(me.utilityBelt.mask && equippedTools(me.utilityBelt).join() === 'jammer,drill,cutters', `belt: ${equippedTools(me.utilityBelt)}`);
      expect(c.cleanCash === 50_000 - UTILITY_TOOL_SHOP.drill.costClean - UTILITY_TOOL_SHOP.jammer.costClean - UTILITY_TOOL_SHOP.cutters.costClean, `paid: ${50_000 - c.cleanCash}`);
      deliverFixture(h.sim, 'keycard');
      expect(!me.utilityBelt.keycard, 'a fourth tool still needs a Tool Locker');
      me.utilityBelt.mask = false;
      deliverFixture(h.sim, 'mask');
      expect(me.utilityBelt.mask, 'a full belt should not stop you buying a mask');
    },
  },
  {
    name: 'jewelry robbery (#558): old saves load without cutters, and a mask in the locker goes back on you',
    run: () => {
      const old = migrateCareerSave({
        utilityBelt: { mask: false, lockpick: true, keycard: true, jammer: true, drill: false, rod: false },
        storedGear: [{ tool: 'mask' }, { tool: 'drill' }],
      });
      expect(old.utilityBelt.mask && old.utilityBelt.cutters === false, 'the mask should be on you, and no cutters');
      expect(equippedTools(old.utilityBelt).length === 3, 'all three tools should stay on the belt');
      expect(old.storedGear.length === 1 && 'tool' in old.storedGear[0] && old.storedGear[0].tool === 'drill', 'the drill should stay in the locker');
    },
  },
];

// ------------------------------------------------------------------------------------------------------------------
type Local = [lx: number, lz: number, y?: number];
/** Where you stand for each job, in the building's own metres (east +x, south +z), and what you look at */
const SAFE: Local = [12, 9.4, 4], SAFE_AT: Local = [13.2, 9.5, 4];
const CASES: Local[] = [-8.5, -3.5, 1].flatMap((lx) => [1.8, 5.2].map((lz): Local => [lx, lz]));
const BOXES: [Local, Local][] = [
  [[-5.4, -12], [-5.4, -11]], [[5.5, -9.6], [5.5, -10.6]], [[-12.6, -7.6, 4], [-13.6, -7.6, 4]], [[9.4, -7.7, 4], [9.4, -6.6, 4]], [[6.2, 0.5, 4], [5.2, 0.5, 4]],
];

function robber(h: AgentHarness, { guards = false, tools = ['drill', 'cutters'] as UtilityToolId[], masked = true } = {}) {
  const { sim } = h, me = sim.getLocalAgent(), store = sim.robbery.store;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  const shell = sim.city.buildings.find(({ id }) => id === GEM_ID)!;
  me.slots = [null, null, null];
  me.masked = masked;
  for (const t of tools) me.utilityBelt[t] = true;
  if (!guards) store.state.crew = [];
  const world = ([lx, lz, y = 0]: Local) => ({ x: shell.x + lx, y, z: shell.z + lz });
  const face = (to: Local) => { me.yaw = Math.atan2(world(to).x - me.pos.x, world(to).z - me.pos.z); };
  const stand = (at: Local, look?: Local) => {
    me.pos = world(at);
    me.vel = { x: 0, y: 0, z: 0 };
    if (look) face(look);
  };
  const atCase = (i: number) => stand([CASES[i][0], CASES[i][1] + (i % 2 ? 1.1 : -1.1)], CASES[i]);
  const hold = (sec: number) => {
    h.wait(1 / 60, { interact: true, interactHeld: true });
    h.wait(sec, { interactHeld: true });
    h.wait(0.05);
  };
  const prompt = () => sim.getSnapshot().contextPrompt ?? '';
  const heard = (text: string) => sim.sandbox.eventLog.some((e) => e.text.includes(text));
  const bags = () => me.slots.filter((id) => sim.items.find((i) => i.id === id)?.kind === 'jewelry_bag').length;
  /** A store nobody has touched: a plain reset picks the saved robbery up again */
  const fresh = () => { delete sim.career.gemExchange; sim.robbery.reset(); };
  const cut = () => { cutWires(store, (a) => store.act('test', a)); };
  return { sim, me, store, get s() { return store.state; }, world, stand, face, atCase, hold, prompt, heard, bags, cut, fresh };
}
const guard = (g: ReturnType<typeof robber>, id: string, at: Local, yaw = 0) => {
  const n = member(id, 'guard', g.world(at), yaw);
  g.s.crew.push(n);
  return () => g.s.crew.find((x) => x.id === id)!;
};

storeHeistScenarios.push(
  {
    name: 'jewelry robbery (#558): smash a case by hand or by bullet, and take each piece once',
    run: (h: AgentHarness) => {
      const g = robber(h, { masked: false });
      g.cut();
      g.atCase(0);
      h.press('interact');
      expect(!g.s.cases[0].broken && g.prompt().includes('mask'), `unmasked you only look: ${g.prompt()}`);
      g.me.masked = true;
      expect(g.prompt() === '[E] Smash the glass', g.prompt());
      h.press('interact');
      expect(g.s.cases[0].broken, 'the glass should break');
      const cash = g.sim.career.dirtyCash;
      h.press('interact');
      expect(g.sim.career.dirtyCash === cash + 900 && !g.s.cases[0].small, 'the small pieces are pocketed as Dirty Cash');
      h.press('interact');
      expect(g.sim.career.dirtyCash === cash + 900, 'they can be taken once');
      g.stand([-3.5, -1.5], CASES[2]);
      h.cheatGiveItem('sidearm');
      g.me.pitch = -0.2;
      h.press('fire');
      expect(g.s.cases[2].broken, 'a bullet breaks the glass too');
      expect(g.s.cases.filter((c) => c.tray).length === 2, 'two cases hold a big tray');
    },
  },
  {
    name: 'jewelry robbery (#558): a big tray goes in a bag that fills your hands and pays at the Hideout',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.cut();
      const i = g.s.cases.findIndex((c) => c.tray);
      Object.assign(g.s.cases[i], { broken: true, small: false });
      g.atCase(i);
      g.hold(0.8);
      expect(g.bags() === 0, 'letting go early packs nothing');
      g.hold(1.6);
      expect(g.bags() === 1 && !g.s.cases[i].tray, 'the tray should be bagged and in your hands');
      const other = g.s.cases.findIndex((c) => c.tray);
      Object.assign(g.s.cases[other], { broken: true, small: false });
      g.atCase(other);
      g.hold(1.6);
      expect(g.bags() === 1 && g.prompt().includes('Free your hands'), `one bag at a time: ${g.prompt()}`);
      h.press('drop');
      h.wait(1.5);
      expect(g.s.bags.length === 1 && g.bags() === 0, 'a bag set down in the store is shared with everyone');
      const [bag] = g.s.bags;
      g.me.pos = { x: bag.pos.x - 0.8, y: 0, z: bag.pos.z };
      g.me.yaw = Math.PI / 2;
      h.press('interact');
      expect(g.bags() === 1 && !g.s.bags.length, `and can be picked up again: ${g.prompt()}`);
      const home = g.sim.city.buildings.find((b) => b.id === g.sim.career.activeHideoutId)!, cash = g.sim.career.dirtyCash;
      h.cheatTeleport(home.x, home.z, home.baseY);
      h.wait(0.2);
      expect(g.sim.career.dirtyCash === cash + 4000 && g.bags() === 0, `it should pay $4,000: ${g.sim.career.dirtyCash - cash}`);
    },
  },
  {
    name: 'jewelry robbery (#558): the drill runs alone, jams, restarts and opens the safe',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.cut();
      expect(g.s.safe.jams.length >= 1 && g.s.safe.jams.length <= 2, 'one or two jams');
      g.stand(SAFE, SAFE_AT);
      g.hold(1.6);
      expect(g.s.drill && g.sim.getSnapshot().drillOut, `the drill should be on the safe: ${g.prompt()}`);
      g.stand([0, 0]);
      let jams = 0;
      for (let sec = 0; sec < 90 && !g.s.safe.open; sec++) {
        h.wait(1);
        if (!g.s.drill?.jammed) continue;
        jams++;
        const at = g.s.safe.drilled;
        h.wait(3);
        expect(g.s.safe.drilled === at, 'a jammed drill stands still');
        g.stand(SAFE, SAFE_AT);
        g.hold(3.1);
        expect(!g.s.drill?.jammed, 'holding [E] restarts it');
        g.stand([0, 0]);
      }
      expect(g.s.safe.open && jams >= 1 && !g.sim.getSnapshot().drillOut && g.me.utilityBelt.drill, `the safe opens and the drill comes back: jams ${jams}`);
      g.stand(SAFE, SAFE_AT);
      h.press('interact');
      const bag = g.sim.items.find((i) => i.id === g.me.slots[g.me.activeSlot]);
      expect(bag?.kind === 'jewelry_bag' && bag.value === 9000 && !g.s.safe.loot, 'with one bag of diamonds inside');
      h.press('interact');
      expect(g.bags() === 1, 'and only one');
    },
  },
  {
    name: 'jewelry robbery (#558): the alarm warns for 12 s, a jammer holds it for 30 s once, then the bell opens a Search Zone',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.atCase(0);
      h.press('interact');
      expect(g.store.stage === 'alarm_delay' && g.sim.getSnapshot().storeAlarmSec! > 11, 'the first broken case starts the warning');
      h.wait(11);
      expect(!g.store.ringing, 'not yet');
      const zones = g.sim.perception.zones.length;
      h.wait(1.2);
      expect(g.store.ringing && g.sim.perception.zones.length === zones + 1 && g.sim.career.heat === 0, 'the bell opens a zone, with no Heat of its own');
      g.fresh();
      g.s.crew = [];
      g.me.utilityBelt.jammer = true;
      g.atCase(0);
      h.press('interact');
      h.wait(1.1, { jam: true });
      h.wait(37);
      expect(!g.store.ringing && g.s.alarm.jams === 1, 'the jammer buys 30 s');
      h.wait(5);
      expect(g.store.ringing, 'but only once');
    },
  },
  {
    name: 'jewelry robbery (#558): wires can be cut at any of the five spots, before or during the warning but not after',
    run: (h: AgentHarness) => {
      const g = robber(h);
      BOXES.forEach(([at, look], spot) => {
        g.fresh();
        g.s.crew = [];
        g.s.box = spot;
        g.stand(at, look);
        expect(g.prompt().includes('Open the alarm box'), `box ${spot} should be in reach: ${g.prompt()}`);
        if (spot % 2) g.store.warn();
        disarmBox(h, g.store);
        expect(g.s.alarm.cut, `box ${spot} should be cut`);
        g.store.act('test', { do: 'smash', i: 0 });
        h.wait(13);
        expect(g.store.stage === 'quiet', 'no warning and no bell');
      });
      g.fresh();
      g.s.crew = [];
      g.store.warn();
      h.wait(12.5);
      g.stand(...BOXES[g.s.box]);
      h.press('interact');
      expect(!g.sim.wires.box && !g.s.alarm.cut && g.prompt().includes('Too late'), `after the bell it is too late: ${g.prompt()}`);
    },
  },
  {
    name: 'jewelry robbery (#558): the alarm box moves on every restock, and all five spots come up',
    run: (h: AgentHarness) => {
      const g = robber(h), seen = new Set<number>();
      for (let n = 0; n < 60; n++) {
        const last = g.s.box;
        g.store.restock();
        expect(g.s.box !== last, 'never the same spot twice running');
        expect(g.s.cases.filter((c) => c.tray).length === 2 && g.s.crew.length === 2, 'two trays and two guards each time');
        seen.add(g.s.box);
      }
      expect(seen.size === 5, `spots used: ${[...seen]}`);
    },
  },
  {
    name: 'jewelry robbery (#558): guards walk their rounds through doors and stairs without getting stuck',
    run: (h: AgentHarness) => {
      const g = robber(h, { guards: true, masked: false });
      g.stand([-20, 0]);
      const spots = new Map<string, Set<string>>();
      let still = 0;
      for (let i = 0; i < 150; i++) {
        h.wait(1);
        for (const n of g.s.crew) {
          expect(g.store.inside(n.pos), `${n.id} left the store: ${JSON.stringify(n.pos)}`);
          const seen = spots.get(n.id) ?? new Set();
          seen.add(`${Math.round(n.pos.x / 4)},${Math.round(n.pos.y / 4)},${Math.round(n.pos.z / 4)}`);
          spots.set(n.id, seen);
          if (n.speed < 0.05) still++;
        }
      }
      expect(g.s.crew.length === 2 && !g.store.robbed, 'both guards at work, nothing wrong');
      expect([...spots.values()].every((s) => s.size >= 4), `they should get about: ${[...spots.values()].map((s) => s.size)}`);
      expect(new Set([...spots.get('gem_guard_2')!].map((k) => k.split(',')[1])).size === 2, 'the second guard uses the stairs');
      expect(still < 220, `they stand still too long: ${still} of 300`);
    },
  },
  {
    name: 'jewelry robbery (#558): a guard who sees your mask starts the warning and shoots; at 0 health you lie critically injured, then you are Busted',
    run: (h: AgentHarness) => {
      const g = robber(h, { masked: false });
      const n = guard(g, 'gem_guard_1', [-6, 0], -Math.PI / 2);
      g.stand([-12.5, 0], [-6, 0]);
      h.wait(1);
      expect(g.store.stage === 'quiet' && !n().alert, 'a shopper is no trouble');
      g.stand([-12.5, 0], [-6, 0]);
      n().pos = g.world([-6, 0]);
      g.me.masked = true;
      let hurt = false;
      const injured = () => g.sim.career.critical, health = () => g.me.health;
      for (let i = 0; i < 40 && !injured(); i++) {
        h.wait(0.5);
        hurt ||= g.me.health < 100 && (g.me.hurts ?? 0) > 0;
      }
      expect(g.heard('ALARM WARNING'), 'they start the warning');
      expect(hurt && injured()?.cause === 'police' && health() === 0 && !g.heard('BUSTED'), `shots hurt, and at 0 you lie there first: ${JSON.stringify(injured())}, ${g.me.health} HP`);
      for (let i = 0; i < 70 && injured(); i++) h.wait(0.5);
      expect(g.heard('BUSTED') && !g.me.masked && health() === 100, 'and with nobody to help you are Busted');
    },
  },
  {
    name: 'jewelry robbery (#558): health comes back once nobody is shooting',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.store.grant(g.sim.roomSync.peerId, { kind: 'hit', value: 40, from: g.world([0, 0]) });
      h.wait(0.1);
      const health = () => g.me.health;
      expect(health() === 60, `hit for 40: ${g.me.health}`);
      h.wait(4);
      expect(health() === 60, 'not at once');
      h.wait(8);
      expect(health() === 100, `recovered: ${g.me.health}`);
    },
  },
  {
    name: 'jewelry robbery (#558): a gun from behind makes a guard surrender; tie them, or they raise the alarm',
    run: (h: AgentHarness) => {
      const g = robber(h);
      const n = guard(g, 'gem_guard_1', [0, 0], Math.PI / 2);
      h.cheatGiveItem('sidearm');
      g.stand([-2.5, 0], [0, 0]);
      h.wait(0.6, { aim: true });
      expect(n().pose === 'handsUp' && g.store.stage === 'quiet', `they should give up quietly: ${n().pose}`);
      g.stand([-1.4, 0], [0, 0]);
      expect(g.prompt().includes('tie them up'), g.prompt());
      g.hold(2.1);
      expect(n().pose === 'tied', 'tied up');
      h.wait(8);
      expect(n().pose === 'tied' && g.store.stage === 'quiet', 'and quiet from then on');
      // the second one is left alone
      const m = guard(g, 'gem_guard_2', [0, -8.6], Math.PI / 2);
      g.stand([-2.5, -8.6], [0, -8.6]);
      h.wait(0.6, { aim: true });
      expect(m().pose === 'handsUp', 'the second gives up too');
      g.stand([-16, 0]);
      h.wait(5);
      expect(!m().pose && g.heard('ALARM WARNING'), 'walk off and they raise the alarm');
    },
  },
  {
    name: 'jewelry robbery (#558): guards can be shot, and a loud shot brings the other one',
    run: (h: AgentHarness) => {
      const g = robber(h);
      const n = guard(g, 'gem_guard_1', [0, 0], Math.PI / 2), m = guard(g, 'gem_guard_2', [0, -8.6], Math.PI / 2);
      const id = h.cheatGiveItem('sidearm')!;
      g.sim.items.find((i) => i.id === id)!.ammo = 12;
      g.stand([-3, 0], [0, 0]);
      for (let i = 0; i < 10 && n().pose !== 'down'; i++) {
        g.stand([-3, 0]);
        g.me.yaw = Math.atan2(n().pos.x - g.me.pos.x, n().pos.z - g.me.pos.z);
        g.me.pitch = -0.1;
        h.press('fire');
        h.wait(0.3);
      }
      expect(n().pose === 'down', `the guard should go down: ${n().health}`);
      expect(m().alert && g.store.stage === 'alarm_delay', 'the other guard heard it');
      expect(g.sim.career.heat === 0, 'no Heat unless someone outside sees');
    },
  },
  {
    name: 'jewelry robbery (#558): officers walk in, pull the drill, shut the safe, seize the bags and leave; then it closes',
    run: (h: AgentHarness) => {
      const g = robber(h);
      Object.assign(g.s.safe, { drilled: 2, jams: [] });
      g.store.act(g.sim.roomSync.peerId, { do: 'fit' });
      g.store.act('test', { do: 'smash', i: 0 });
      g.s.alarm.run.alarmGraceSec = 0.1;
      for (const at of [[0, 3.5], [0, -14]] as Local[]) g.store.act('test', { do: 'drop', pos: g.world(at), value: 4000 });
      g.stand([-30, 40]);
      h.wait(17);
      expect(!g.s.crew.some((n) => n.role === 'officer'), 'they take a while to come');
      h.wait(10);
      expect(g.s.crew.filter((n) => n.role === 'officer').length === 2, 'two officers');
      for (let i = 0; i < 90 && !g.s.closed; i++) {
        h.wait(1);
        if (g.s.closed) break;
        if (!g.s.drill && !g.s.safe.open) expect(g.s.safe.drilled >= 2, 'the safe keeps its progress when the drill is pulled');
      }
      expect(!g.s.drill && !g.s.safe.open && !g.s.bags.length, `everything secured: ${JSON.stringify({ drill: g.s.drill, bags: g.s.bags, crew: g.s.crew.map((n) => [n.id, n.pos, n.alert]) })}`);
      expect(g.s.closed > 590, 'and the store closes');
      expect(g.me.utilityBelt.drill && !g.sim.getSnapshot().drillOut, 'your drill is back on your belt');
      h.wait(20);
      expect(!g.s.crew.length, `the officers have gone: ${JSON.stringify(g.s.crew.map((n) => n.pos))}`);
    },
  },
  {
    name: 'jewelry robbery (#558): officers shut an open safe, which needs a full new drilling',
    run: (h: AgentHarness) => {
      const g = robber(h);
      Object.assign(g.s.safe, { open: true, drilled: 60, jams: [] });
      g.store.act('test', { do: 'smash', i: 0 });
      g.s.alarm.run.alarmGraceSec = 0.1;
      g.me.masked = false;
      g.stand([-8, -9.5, 4]); // stays inside, so it can't close
      for (let i = 0; i < 90 && g.s.safe.open; i++) h.wait(1);
      expect(!g.s.safe.open && g.s.safe.loot && g.s.safe.drilled === 0 && !g.s.closed, 'shut, locked, still full, and open for business while you are in');
    },
  },
  {
    name: 'jewelry robbery (#558): with no bell it closes after 60 s empty; doors lock but let you out; it reopens restocked',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.cut();
      g.store.act('test', { do: 'smash', i: 0 });
      g.store.act('test', { do: 'drop', pos: g.world([0, 3.5]), value: 4000 });
      g.stand([-12, 0]);
      h.wait(70);
      expect(!g.s.closed, 'never while someone is inside');
      g.stand([-20, 0]);
      h.wait(90);
      expect(!g.s.closed, 'nor while the crew is still about out front (#939)');
      const had = g.store.haul;
      g.store.act('test', { do: 'drop', pos: g.world([-20, 0]), value: 900 });
      expect(g.store.haul === had && g.store.jobs().length === 1, 'a bag out front counts as out of the store, and the police only go for the one inside');
      g.stand([-60, 0]);
      h.wait(55);
      expect(!g.s.closed, 'not yet');
      h.wait(6);
      expect(g.s.closed > 0 && g.s.bags.length === 1 && g.s.bags[0].value === 900, 'closed: the bag inside is gone and the one out front is still there');
      const walk = (from: Local, to: Local) => {
        g.stand(from, to);
        for (let i = 0; i < 180; i++) { g.face(to); h.sim.step({ ...createEmptyPlayerInput(), throttle: 1 }, 1 / 60); }
        const at = g.world(to);
        return Math.hypot(at.x - g.me.pos.x, at.z - g.me.pos.z) < 0.6;
      };
      const ways: [string, Local, Local][] = [['front', [-16.5, 0], [-12, 0]], ['alley', [0, -13], [0, -9]], ['side', [2.9, 13], [2.9, 9.4]]];
      for (const [name, out, inside] of ways) {
        expect(!walk(out, inside), `the ${name} door should be locked`);
        expect(walk(inside, out), `the ${name} door should let you out, stopped at ${JSON.stringify(g.me.pos)}`);
      }
      g.stand([7.2, -7.6, 8.5]);
      walk([7.2, -7.6, 8.5], [7.2, -9.5, 8.5]);
      expect(g.me.pos.y > 8, 'the roof hatch is covered');
      const box = g.s.box;
      g.stand([-20, 0]);
      g.s.closed = 1;
      h.wait(1.5);
      expect(!g.s.closed && g.s.cases.every((c) => !c.broken && c.small) && g.s.box !== box && g.s.crew.length === 2, 'reopened with new stock, a moved box and new guards');
      expect(walk([-16.5, 0], [-12, 0]), 'and the door works');
    },
  },
  {
    name: 'jewelry robbery (#558): friends share one robbery, race for a tray, join late, and carry on when the host leaves',
    run: () => {
      const room = channelRoom();
      try {
        const { host, guest, all } = room;
        const act = (sim: GameSimulation, a: StoreAct) => (sim.robbery as unknown as { ask(x: StoreAct): void }).ask(a);
        const me = guest.getLocalAgent();
        const bagsOf = (sim: GameSimulation) => sim.items.filter((i) => i.kind === 'jewelry_bag' && !i.consumed).length;
        cutWires(host.robbery.store, (a) => host.robbery.store.act('test', a));
        act(guest, { do: 'smash', i: 1 });
        room.run(0.3);
        for (const sim of all) expect(sim.robbery.state.cases[1].broken, 'a guest breaks a case for everyone');
        const tray = host.robbery.state.cases.findIndex((c) => c.tray);
        act(host, { do: 'smash', i: tray });
        room.run(0.2);
        act(host, { do: 'tray', i: tray });
        act(guest, { do: 'tray', i: tray });
        room.run(0.3);
        expect(bagsOf(host) === 1 && bagsOf(guest) === 0, `only one of you gets the tray: ${bagsOf(host)}, ${bagsOf(guest)}`);
        const cash = guest.career.dirtyCash;
        act(guest, { do: 'small', i: 1 });
        room.run(0.3);
        expect(guest.career.dirtyCash === cash + 900, 'the guest is paid by the host, once');
        act(guest, { do: 'fit' });
        room.run(0.5);
        expect(host.robbery.state.drill?.by === guest.roomSync.peerId && guest.getSnapshot().drillOut && !host.getSnapshot().drillOut, "the guest's drill");
        // a late joiner, even one who becomes host, takes over the robbery as it stands
        const late = room.join('runner_00000');
        room.run(0.5);
        expect(late.roomSync.isHost && late.robbery.state.cases[1].broken && late.robbery.state.drill, 'the newcomer knows it all');
        const drilled = late.robbery.state.safe.drilled;
        room.run(2);
        expect(late.robbery.state.safe.drilled > drilled + 1.5 && guest.robbery.state.cases[1].broken, 'and runs it from there');
        room.leave(late);
        act(guest, { do: 'smash', i: 0 });
        room.run(0.5);
        expect(host.robbery.state.cases[0].broken && guest.robbery.state.cases[0].broken, 'when the host leaves it carries on');
        void me;
      } finally {
        room.close();
      }
    },
  },
  {
    name: 'jewelry robbery (#558): a friend sees the same guards, is shot by them, and can be told from the host',
    run: () => {
      const room = channelRoom();
      try {
        const { host, guest } = room, me = guest.getLocalAgent();
        const shell = host.city.buildings.find(({ id }) => id === GEM_ID)!;
        host.getLocalAgent().vehicleId = null;
        me.vehicleId = null;
        me.pos = { x: shell.x - 12.5, y: 0, z: shell.z };
        me.masked = true;
        host.robbery.state.crew = [member('gem_guard_1', 'guard', { x: shell.x - 6, y: 0, z: shell.z }, -Math.PI / 2)];
        room.run(6);
        const [a, b] = [host, guest].map((s) => s.agents.find((x) => x.id === 'gem_guard_1'));
        expect(a && b && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < 1, 'both see the guard in one place');
        expect((me.hurts ?? 0) > 0 && !(host.getLocalAgent().hurts), 'only the one they shoot at is hurt');
        expect(guest.shotEvents.some((e) => e.shooterId === 'gem_guard_1'), 'and hears the shots');
      } finally {
        room.close();
      }
    },
  },
  {
    name: 'jewelry robbery (#558): the crew server keeps the newest store, passes it on and turns bad messages away',
    run: () => {
      const state = { ...newStore(7), rev: 5 };
      expect(validateClientMessage({ type: 'store', state }).ok, 'a real store is valid');
      expect(!validateClientMessage({ type: 'store', state: { ...state, cases: [] } }).ok, 'one without cases is not');
      expect(!validateClientMessage({ type: 'store', state: { ...state, junk: 'x'.repeat(20_000) } }).ok, 'nor a huge one');
      expect(!validateClientMessage({ type: 'store_act', act: { do: 'explode' } }).ok, 'nor an unknown act');
      expect(!validateClientMessage({ type: 'store_act', act: { do: 'drop', pos: { x: 0, y: 0, z: 0 }, value: 1e9 } }).ok, 'nor a billion-dollar bag');
      const saves = new Map<string, unknown>();
      const crew = new CrewRoom('GEMS-86', { load: () => null, save: (code: string, s: unknown) => { saves.set(code, s); } } as never);
      const client = (id: string) => ({ sessionId: id, sent: [] as ServerMessage[], send(m: ServerMessage) { this.sent.push(m); } });
      const [a, b, c] = ['a', 'b', 'c'].map(client);
      crew.onJoin(a, 'anna', 'Anna');
      crew.onJoin(b, 'ben', 'Ben');
      crew.onMessage(a, { type: 'store', state });
      crew.onMessage(b, { type: 'store', state: { ...state, rev: 2 } });
      crew.onMessage(b, { type: 'store_act', act: { do: 'smash', i: 3 } });
      expect(b.sent.some((m) => m.type === 'store' && m.state.rev === 5), 'the store is passed on');
      expect(!a.sent.some((m) => m.type === 'store'), 'an older one is dropped');
      expect(a.sent.some((m) => m.type === 'store_act' && m.peerId === 'ben' && m.act.i === 3), 'asks are passed on with who asked');
      crew.onJoin(c, 'cy', 'Cy');
      expect(c.sent.some((m) => m.type === 'welcome' && m.store?.rev === 5), 'a newcomer is told');
    },
  },
);

storeHeistScenarios.push(
  {
    name: 'jewelry robbery (#558): a reload keeps what was taken, the shut doors and your drill',
    run: () => {
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), mem = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k),
      } });
      try {
        const load = () => new GameSimulation('gem-reload');
        const wait = (sim: GameSimulation, sec: number) => { for (let i = 0; i < sec * 60; i++) sim.step(createEmptyPlayerInput(), 1 / 60); };
        const a = load(), store = a.robbery.store;
        cutWires(store, (a) => store.act('x', a));
        store.act('x', { do: 'smash', i: 0 });
        store.act('x', { do: 'small', i: 0 });
        store.act(a.roomSync.peerId, { do: 'fit' });
        a.robbery.state.empty = -100;
        wait(a, 1);
        const box = a.robbery.state.box;
        const b = load();
        wait(b, 0.2);
        const s = b.robbery.state;
        expect(s.cases[0].broken && !s.cases[0].small && s.box === box && s.alarm.cut, 'the same robbery goes on');
        expect(b.getSnapshot().drillOut && s.crew.length === 2, 'with your drill still on the safe and the same guards');
        s.closed = 300;
        wait(b, 1);
        const c = load();
        wait(c, 0.2);
        expect(c.robbery.state.closed > 290 && c.robbery.state.closed < 301, `and it stays shut for as long as it had left: ${c.robbery.state.closed}`);
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    },
  },
  {
    name: 'jewelry robbery (#558): after a dropped connection the halves agree, and nothing taken comes back',
    run: () => {
      const room = channelRoom();
      try {
        const { host, guest } = room;
        for (const sim of room.all) sim.robbery.store.state.empty = -100;
        cutWires(host.robbery.store, (a) => host.robbery.store.act('test', a));
        room.run(0.3);
        // cut off from each other, both think they are the host
        room.split(true);
        const [i, j] = [0, 1, 2, 3, 4, 5].filter((n) => host.robbery.state.cases[n].tray);
        for (const [sim, n] of [[host, i], [guest, j]] as const) {
          sim.robbery.store.act('test', { do: 'smash', i: n });
          sim.robbery.store.act('test', { do: 'tray', i: n });
        }
        room.run(0.5);
        room.split(false);
        room.run(1.5);
        for (const sim of room.all) expect([i, j].every((n) => sim.robbery.state.cases[n].broken && !sim.robbery.state.cases[n].tray), 'both trays are gone for both');
        expect(host.robbery.state.epoch === guest.robbery.state.epoch && Math.abs(host.robbery.state.rev - guest.robbery.state.rev) <= 1, 'and they share one robbery again');
        // a friend who robbed alone brings their own store along: the room's stands
        const late = room.join('runner_00000');
        late.robbery.state.rev = 9000;
        late.robbery.state.cases[i].tray = true;
        room.run(1);
        for (const sim of room.all) expect(sim.robbery.state.epoch === host.robbery.state.epoch && !sim.robbery.state.cases[i].tray, "a newcomer takes the room's robbery");
      } finally {
        room.close();
      }
    },
  },
  {
    name: 'jewelry robbery (#558): a bag left behind after the officers are beaten does not keep the store open',
    run: (h: AgentHarness) => {
      const g = robber(h);
      g.store.act('test', { do: 'smash', i: 0 });
      g.s.alarm.run.alarmGraceSec = 0.1;
      g.stand([-30, 40]);
      h.wait(1);
      g.store.act('test', { do: 'drop', pos: { ...g.world([0, 3.5]), y: 6 }, value: 4000 }); // where no officer can reach it
      for (let i = 0; i < 185 && !g.s.closed; i++) h.wait(1);
      expect(g.s.closed > 0 && !g.s.bags.length, `it should close: empty ${g.s.empty}`);
    },
  },
);

/** Robs through the store itself, as `who`: everything that is loose in the first `n` cases */
function rob(sim: GameSimulation, n: number, who = sim.roomSync.peerId): void {
  const { store } = sim.robbery;
  store.state.crew = [];
  store.state.empty = -1000; // nobody stands in it here, and it must not close
  cutWires(store, (a) => store.act(who, a));
  for (let i = 0; i < n; i++) for (const act of ['smash', 'small', 'tray'] as const) store.act(who, { do: act, i });
}

/** What the browser of the third player holds after robbing the store alone */
function soloSave(name: string, from?: Map<string, string>, visits = 0): Map<string, string> {
  const alone = new CoopRoom('relay');
  try {
    const h = alone.join(name, { bay: 3, storage: from ?? new Map() });
    alone.tick(0.2);
    for (let i = 0; i < visits; i++) h.sim.robbery.store.restock();
    expect(!from || h.sim.robbery.state.visit > visits, 'the old robbery goes on');
    rob(h.sim, 6);
    alone.tick(1);
    return alone.leave(h);
  } finally {
    alone.close();
  }
}

const gone = (sim: GameSimulation) => sim.robbery.state.cases.map((c) => (c.broken ? 'x' : '-') + (c.small ? 's' : '-') + (c.tray ? 't' : '-')).join(' ');

for (const link of ['tabs', 'server'] as Link[]) {
  // 'zoe' joins as a guest, 'abe' as the new host
  for (const name of ['zoe', 'abe']) storeHeistScenarios.push({
    name: `jewelry robbery: ${name === 'abe' ? 'a new host' : 'a guest'} who robbed it alone before takes the room's robbery, pays nobody twice (${link})`,
    run: () => {
      const own = soloSave(name);
      const room = new CoopRoom(link);
      try {
        const host = room.join('bea', { storage: new Map() }), guest = room.join('cal', { storage: new Map() });
        room.tick(4);
        rob(host.sim, 2);
        host.sim.robbery.store.act('test', { do: 'drop', pos: host.sim.robbery.store.places!.safe, value: 4000 });
        room.tick(1);
        const { epoch } = host.sim.robbery.state, was = gone(host.sim);
        expect(gone(guest.sim) === was && guest.sim.robbery.state.epoch === epoch, 'the two share one robbery');
        const held = (h: AgentHarness) => `${h.sim.career.dirtyCash} ${h.sim.items.filter((i) => i.kind === 'jewelry_bag' && !i.consumed).length}`;
        const before = [host, guest].map(held);
        const late = room.join(name, { storage: own });
        const mine = held(late);
        if (link === 'tabs') expect(gone(late.sim) === 'x-- x-- x-- x-- x-- x--', `they robbed it alone: ${gone(late.sim)}`);
        room.tick(3);
        for (const h of [host, guest, late]) {
          const { state } = h.sim.robbery, who = room.player(h).name;
          expect(state.epoch === epoch && gone(h.sim) === was, `${who} should be in the room's robbery (${was}), not ${gone(h.sim)}`);
          expect(state.bags.length === 1, `${who} sees ${state.bags.length} loose bags, not 1`);
        }
        expect([host, guest].map(held).join() === before.join() && held(late) === mine, `nobody is paid by joining: ${before} -> ${[host, guest].map(held)}, ${mine} -> ${held(late)}`);
        // and it goes on for all three
        late.sim.robbery.state.crew = [];
        (late.sim.robbery as unknown as { ask(a: StoreAct): void }).ask({ do: 'smash', i: 4 });
        room.tick(0.5);
        for (const h of [host, guest, late]) expect(h.sim.robbery.state.cases[4].broken, 'they carry on together');
      } finally {
        room.close();
      }
    },
  });
  storeHeistScenarios.push({
    name: `jewelry robbery: a friend who went on alone with the room's old robbery does not bring it back (${link})`,
    run: () => {
      const first = new CoopRoom(link);
      let saves: Map<string, string>[];
      try {
        const all = ['bea', 'cal', 'zoe'].map((n) => first.join(n, { storage: new Map() }));
        first.tick(4);
        saves = all.map((h) => first.leave(h));
      } finally {
        first.close();
      }
      const alone = soloSave('zoe', saves[2], 3);
      const room = new CoopRoom(link);
      try {
        const host = room.join('bea', { storage: saves[0] }), guest = room.join('cal', { storage: saves[1] });
        room.tick(4);
        rob(host.sim, 2);
        room.tick(1);
        const { visit, epoch } = host.sim.robbery.state, was = gone(host.sim);
        const late = room.join('zoe', { storage: alone });
        room.tick(3);
        for (const h of [host, guest, late]) {
          const { state } = h.sim.robbery;
          expect(state.epoch === epoch && state.visit === visit && gone(h.sim) === was, `${room.player(h).name} should be on visit ${visit} (${was}), not ${state.visit} (${gone(h.sim)})`);
        }
        // the old one had counted further, which must not cost them their share
        const cash = late.sim.career.dirtyCash;
        for (const act of [{ do: 'smash', i: 4 }, { do: 'small', i: 4 }] as StoreAct[]) (late.sim.robbery as unknown as { ask(a: StoreAct): void }).ask(act);
        room.tick(0.5);
        expect(late.sim.career.dirtyCash === cash + 900, `paid once: ${late.sim.career.dirtyCash - cash}`);
      } finally {
        room.close();
      }
    },
  });
}

storeHeistScenarios.push({
  name: "jewelry robbery: the crew server keeps the room's store when a newcomer sends theirs",
  run: () => {
    const crew = new CrewRoom('GEMS-86', { load: () => null, save: () => {} } as never);
    const client = (id: string) => ({ sessionId: id, sent: [] as ServerMessage[], send(m: ServerMessage) { this.sent.push(m); } });
    const [a, b, c] = ['a', 'b', 'c'].map(client);
    const kept = () => { const d = client('d'); crew.onJoin(d, 'dan', 'Dan'); crew.onLeave(d); return d.sent.flatMap((m) => m.type === 'welcome' ? [m.store?.epoch] : [])[0]; };
    crew.onJoin(a, 'anna', 'Anna');
    crew.onJoin(b, 'ben', 'Ben');
    // the newcomer's reaches the server first, before it has heard of the robbery in progress
    crew.onMessage(b, { type: 'store', state: { ...newStore(9), rev: 90 }, forPeer: 'anna' });
    const ours = { ...newStore(7), rev: 5, shared: true };
    crew.onMessage(a, { type: 'store', state: ours });
    expect(b.sent.some((m) => m.type === 'store' && m.state.epoch === 7) && kept() === 7, "the room's replaces it");
    crew.onJoin(c, 'cy', 'Cy');
    crew.onMessage(c, { type: 'store', state: { ...newStore(9), rev: 900 } });
    expect(!a.sent.some((m) => m.type === 'store' && m.state.rev === 900) && kept() === 7, "a newcomer's does not replace the room's");
    for (const gone of [b, c]) crew.onLeave(gone);
    crew.onJoin(b, 'ben', 'Ben');
    expect(b.sent.some((m) => m.type === 'welcome' && m.store?.epoch === 7 && m.store.shared === false), 'once one player is left it is theirs, not the room\'s');
  },
});

storeHeistScenarios.push({
  name: 'jewelry robbery: robberies from saves made before they could be told apart get their own number',
  run: (h: AgentHarness) => {
    const { store } = h.sim.robbery, { shared: _, ...old } = structuredClone(store.state);
    const epochs = [1, 2].map(() => { store.restore({ ...old, epoch: 970581365 } as StoreState, 'me', false); return store.state.epoch; });
    expect(!epochs.includes(970581365) && epochs[0] !== epochs[1], `${epochs}`);
    const now = structuredClone(store.state);
    store.restore(now, 'me', false);
    expect(store.state.epoch === epochs[1] && !store.state.shared, 'and keep it from then on');
  },
});

/** Two or more real games in one room, on a shared in-memory channel */
function channelRoom() {
  const original = globalThis.BroadcastChannel;
  let apart = false;
  const open = new Set<{ onmessage: ((e: { data: unknown }) => void) | null }>();
  class TestChannel {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor() { open.add(this); }
    postMessage(data: unknown) { if (!apart) for (const other of [...open]) if (other !== this) other.onmessage?.({ data: structuredClone(data) }); }
    close() { open.delete(this); }
  }
  globalThis.BroadcastChannel = TestChannel as unknown as typeof BroadcastChannel;
  const all: GameSimulation[] = [];
  const add = (id: string) => {
    const sim = new GameSimulation('gem-room', undefined, undefined, undefined, undefined, 7);
    (sim.roomSync as unknown as { peerId: string }).peerId = id;
    all.push(sim);
    return sim;
  };
  const run = (sec: number) => {
    for (let i = 0; i < sec * 60; i++) for (const sim of all) sim.step(createEmptyPlayerInput(), 1 / 60);
  };
  const host = add('runner_aaaaa'), guest = add('runner_bbbbb');
  run(0.3);
  for (const sim of all) sim.robbery.state.crew = [];
  return {
    host, guest, all, run,
    split: (on: boolean) => {
      apart = on;
      if (on) for (const sim of all) sim.roomSync.peers.clear();
    },
    join: (id: string) => { const sim = add(id); return sim; },
    leave: (sim: GameSimulation) => { all.splice(all.indexOf(sim), 1); sim.dispose(); },
    close: () => { for (const sim of all) sim.dispose(); globalThis.BroadcastChannel = original; },
  };
}

storeHeistScenarios.push({
  name: 'co-op: a jewelry bag set down out front of the Gem Exchange is the friend\'s to see too (#939)',
  run: () => {
    const room = new CoopRoom('relay');
    try {
      const host = room.join('bea', { storage: new Map() }), guest = room.join('cal', { storage: new Map() });
      room.tick(1);
      const places = host.sim.robbery.store.places!, b = places.bounds;
      const out = { x: (b.minX + b.maxX) / 2 + 20, y: 0.3, z: (b.minZ + b.maxZ) / 2 };
      const bag = createItem('jewelry_bag', out);
      Object.assign(bag, { value: 900, grounded: true });
      guest.sim.items.push(bag);
      room.tick(1);
      const seen = host.sim.robbery.state.bags;
      expect(seen.length === 1 && seen[0].value === 900, `the host should have the guest's bag: ${JSON.stringify(seen)}`);
    } finally { room.close(); }
  },
});
