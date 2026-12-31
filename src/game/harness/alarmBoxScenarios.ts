import { validateClientMessage } from '../../../server/validators';
import { LID_SEC, PANELS, panelLayout, PULL_SEC, ROWS, snipWire, WIRES, type Site, WRONG_SEC } from '../sim/wirePanel';
import type { AgentHarness } from './agentHarness';
import { CoopRoom } from './coopRoom';
import { DEAD_DROPS } from '../data/placements';
import { offers } from '../sim/storefront';
import { cutWires, wiresToCut, workBox } from './alarmBox';

function expect(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error(why);
}

/** Masked, with cutters, at the Gem Exchange's alarm box, with nobody about */
function atBox(h: AgentHarness, spot = 1) {
  const { sim } = h, me = sim.getLocalAgent(), { store } = sim.robbery;
  if (sim.getLocalVehicle()) h.press('enter_exit');
  store.state.crew = [];
  store.state.box = spot;
  const at = store.places!.boxes[spot];
  const stand = () => {
    me.pos = { x: at.x + Math.sin(at.yaw) * 0.9, y: at.y - 1.5, z: at.z + Math.cos(at.yaw) * 0.9 };
    me.yaw = at.yaw + Math.PI;
  };
  stand();
  me.masked = me.utilityBelt.cutters = true;
  return { sim, me, store, stand, get alarm() { return store.state.alarm; }, wrong: () => Array.from({ length: WIRES }, (_, i) => i).filter((i) => !wiresToCut(store).includes(i)) };
}

const stageOf = (store: { stage: string }): string => store.stage;

export const alarmBoxScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'alarm box (#888): every layout can be traced, none gives itself away, and they differ from day to day',
    run: () => {
      for (const site of Object.keys(PANELS) as Site[]) {
        const { sockets, order } = PANELS[site], answers = new Set<string>(), feet = new Array(WIRES).fill(0);
        for (let seed = 1; seed <= 700; seed++) {
          const p = panelLayout(seed, site);
          expect([...p.sockets].sort().join() === [...sockets].sort().join(), 'one socket of each');
          for (let row = 0; row <= ROWS; row++) expect(new Set(p.paths.map((path) => path[row])).size === WIRES, `seed ${seed}: one wire in each place, row ${row}`);
          p.paths.forEach((path) => path.forEach((lane, row) => expect(!row || Math.abs(lane - path[row - 1]) <= 1, `seed ${seed}: a wire never jumps`)));
          for (let row = 0; row < ROWS; row++) for (let a = 0; a < WIRES; a++) for (let b = a + 1; b < WIRES; b++) {
            if (Math.sign(p.paths[a][row] - p.paths[b][row]) === Math.sign(p.paths[a][row + 1] - p.paths[b][row + 1])) continue;
            const c = p.crossings.find((x) => x.row === row && x.lane === Math.min(p.paths[a][row], p.paths[b][row]));
            expect(c && (c.front === a || c.front === b), `seed ${seed}: where two cross, one is in front`);
          }
          order.forEach((label, k) => {
            const wire = p.sockets.indexOf(label);
            expect(p.targets[k] === p.paths[wire][ROWS] && p.targets[k] !== wire && p.colors.filter((c) => c === p.colors[wire]).length > 1
              && p.paths[wire].filter((l, r) => r && l !== p.paths[wire][r - 1]).length >= 5, `${site} seed ${seed}: wire ${k + 1} is worth tracing`);
          });
          feet[p.targets[0]]++;
          answers.add(JSON.stringify(p));
        }
        for (let seed = 1; seed <= 100; seed++) expect(answers.has(JSON.stringify(panelLayout(seed, site))), 'the same for everyone');
        expect(answers.size > 660 && feet.every((n) => n > 10), `${site}: no place along the bottom is a safe bet: ${feet}`);
      }
      const all = Object.values(PANELS), differ = (of: (panel: (typeof all)[number]) => readonly (string | number)[]) => new Set(all.flatMap(of)).size === all.flatMap(of).length;
      expect(differ((panel) => panel.sockets) && differ((panel) => panel.colors), 'no two buildings share a mark or a colour');
    },
  },
  {
    name: 'alarm box (#888): open it, move the cutters by mouse, and the three wires in order kill the alarm',
    run: (h) => {
      const g = atBox(h), at = { ...g.me.pos };
      h.press('interact');
      expect(g.sim.wires.box && g.alarm.lid && stageOf(g.store) === 'alarm_delay' && g.alarm.run.alarmGraceSec > LID_SEC - 0.5, 'the lid is open, and the clock is running');
      expect(h.sim.getSnapshot().contextPrompt?.includes('in order (0/3)'), `the prompt: ${h.sim.getSnapshot().contextPrompt}`);
      const [first, second, third] = wiresToCut(g.store);
      workBox(h, first);
      workBox(h, second);
      expect(!g.alarm.cut && g.sim.wires.box && !g.sim.wires.jolt && h.sim.getSnapshot().contextPrompt?.includes('(2/3)'), 'two down, one to go');
      workBox(h, third);
      expect(g.alarm.cut && g.alarm.snips?.length === 3 && stageOf(g.store) === 'quiet', 'the third cut, and the line is dead');
      expect(!g.sim.wires.box, 'and you step back');
      expect(Math.hypot(g.me.pos.x - at.x, g.me.pos.z - at.z) < 0.05 && !g.me.holdingUse, 'where you were, with your hands free');
      g.store.warn();
      expect(g.store.stage === 'quiet', 'nothing sets it off any more');
    },
  },
  {
    name: 'alarm box (#888): a wrong wire costs time but not the job, and guessing runs out of it',
    run: (h) => {
      const g = atBox(h), [a] = g.wrong(), grace = () => g.alarm.run.alarmGraceSec;
      workBox(h, a);
      expect(g.store.stage === 'alarm_delay' && grace() > LID_SEC - WRONG_SEC - 2 && grace() < LID_SEC - WRONG_SEC, `a wrong wire takes time off the clock: ${grace()}`);
      expect(g.sim.wires.jolt > 0 && g.sim.sandbox.eventLog.some((e) => e.text.startsWith('Wrong wire!')), 'and you know it');
      h.wait(1.2);
      const [, second] = wiresToCut(g.store);
      workBox(h, second);
      expect(g.alarm.wrong === 2 && !g.alarm.snips?.includes(second), 'one of the three, too soon: it costs time and holds');
      cutWires(g.store, (act) => g.store.act('friend', act));
      expect(g.alarm.cut && stageOf(g.store) === 'quiet', 'in order it still stops');
      h.wait(1.5); // you step back from the dead box
      g.store.restock();
      const again = atBox(h), [c, d] = again.wrong();
      workBox(h, c);
      h.wait(1.2);
      workBox(h, d);
      h.wait(1.2);
      workBox(h, again.wrong()[2]);
      h.wait(0.5);
      expect(g.store.ringing && !g.sim.wires.box, 'three wrong ones and it rings');
    },
  },
  {
    name: 'alarm box (#888): opening it starts 20 seconds, once: walking off or closing in on them later buys no more',
    run: (h) => {
      const g = atBox(h), grace = () => g.alarm.run.alarmGraceSec;
      h.press('interact');
      h.press('interact'); // step back
      h.wait(LID_SEC - 5);
      expect(!g.store.ringing && grace() > 3 && grace() < 5.5, `it runs on without you: ${grace()}`);
      const left = grace();
      h.press('interact');
      expect(g.sim.wires.box && grace() <= left, 'opened again, it has no more time');
      h.wait(left + 0.3);
      expect(g.store.ringing && !g.sim.wires.box, 'then the call goes out');

      g.store.restock();
      const late = atBox(h);
      late.store.warn();
      h.wait(8);
      h.press('interact');
      expect(grace() > LID_SEC - 0.5 && grace() <= LID_SEC, `someone has seen you, and you still get the whole time at the box: ${grace()}`);
      expect(3 * (PULL_SEC + 4) < LID_SEC, 'three wires pulled by hand fit, with four seconds to trace each');
    },
  },
  {
    name: 'alarm box (#888): the same wire is never cut twice, and a reload brings none back',
    run: (h) => {
      const g = atBox(h), [a] = g.wrong(), { store } = g;
      store.act('friend', { do: 'snip', i: a });
      const left = g.alarm.run.alarmGraceSec;
      expect(!store.act('test', { do: 'snip', i: a }) && !store.act('test', { do: 'snip', i: WIRES }) && g.alarm.run.alarmGraceSec === left, 'cut is cut');
      h.wait(0.7);
      const seed = store.state.seed;
      g.sim.robbery.reset();
      expect(store.state.seed === seed && g.alarm.lid && g.alarm.snips?.join() === String(a) && g.store.stage === 'alarm_delay', 'the box is as you left it');
    },
  },
  {
    name: 'alarm box (#888): you can step back at any time, a hit makes you, and a friend can finish it for you',
    run: (h) => {
      const g = atBox(h);
      h.press('interact');
      h.press('interact');
      expect(!g.sim.wires.box && g.alarm.lid, '[E] again steps back, the lid stays open');
      h.press('interact');
      h.wait(0.2);
      h.wait(0.1, { throttle: -1 });
      expect(!g.sim.wires.box, 'so does walking off');
      g.stand();
      h.press('interact');
      expect(g.sim.wires.box, 'back at it');
      g.me.hurts = (g.me.hurts ?? 0) + 1;
      h.wait(0.05);
      expect(!g.sim.wires.box, 'a bullet ends it');
      g.stand();
      h.press('interact');
      h.wait(0.1, { fireSidearm: false });
      for (const i of wiresToCut(g.store)) g.store.act('friend', { do: 'snip', i });
      h.wait(0.2);
      expect(g.sim.wires.box && h.sim.getSnapshot().contextPrompt === 'The line is dead', 'you see it go dead');
      h.wait(1);
      expect(!g.sim.wires.box, 'then step back');
    },
  },
  {
    name: 'alarm box (#888): the Gem Exchange nobody touched is another one the next day, but not while you are in it',
    run: (h) => {
      const g = atBox(h), { seed } = g.store.state;
      h.wait(0.2);
      g.sim.townClock.day++;
      h.wait(0.5);
      expect(g.store.state.seed === seed, 'not under your nose');
      g.me.pos = { ...g.me.pos, x: g.me.pos.x - 200 };
      h.wait(0.5);
      const box = g.store.state.box;
      expect(g.store.state.seed !== seed && box !== 1, 'other wires, in another place');
      const next = g.store.state.seed;
      g.store.act('test', { do: 'smash', i: 0 });
      g.sim.townClock.day++;
      h.wait(0.5);
      expect(g.store.state.seed === next, 'one that has been robbed waits for the police to clear up');
    },
  },
  {
    name: 'alarm box (#888): a guest works the box by mouse, and everyone sees the lid, the wires and the warning',
    run: () => {
      const room = new CoopRoom('server');
      try {
        const [hostH, guestH] = [room.join('runner_00001'), room.join('runner_00002')], host = hostH.sim, guest = guestH.sim;
        room.tick(0.5);
        for (const sim of [host, guest]) sim.getLocalAgent().vehicleId = null;
        const { store } = host.robbery, me = guest.getLocalAgent(), at = store.places!.boxes[store.state.box];
        store.state.crew = [];
        store.dirty = true;
        me.pos = { x: at.x + Math.sin(at.yaw) * 0.9, y: at.y - 1.5, z: at.z + Math.cos(at.yaw) * 0.9 };
        me.yaw = at.yaw + Math.PI;
        me.masked = me.utilityBelt.cutters = true;
        room.tick(0.3);
        const targets = wiresToCut(store), wrong = Array.from({ length: WIRES }, (_, i) => i).find((i) => !targets.includes(i))!;
        const cutAt = (place: number) => {
          for (let i = 0; i < 100 && Math.abs(guest.wires.hand - place) > 0.1; i++) room.tick(1 / 60, [[guestH, { lookDeltaX: Math.sign(place - guest.wires.hand) * 6 }]]);
          room.tick(1 / 60, [[guestH, { fireSidearm: true }]]);
          room.tick(0.8);
        };
        room.tick(1 / 60, [[guestH, { interact: true }]]);
        room.tick(0.3);
        expect(guest.wires.box && host.robbery.state.alarm.lid && !host.wires.box && [...host.roomSync.peers.values()].some((p) => p.atWires), 'the guest has it open, and the host sees them at it');
        expect(wiresToCut(guest.robbery.store).join() === targets.join(), 'the same wires for both');
        cutAt(wrong);
        for (const sim of [host, guest]) expect(sim.robbery.state.alarm.snips?.join() === String(wrong) && stageOf(sim.robbery.store) === 'alarm_delay', 'a wrong one, for everyone');
        expect(guest.wires.jolt > 0, 'and it stings');
        room.tick(1);
        for (const place of targets) cutAt(place);
        for (const sim of [host, guest]) expect(sim.robbery.state.alarm.cut && stageOf(sim.robbery.store) === 'quiet', 'the right one, for everyone');
      } finally {
        room.close();
      }
    },
  },
  {
    name: 'alarm box (#888): the Guidebook is bought, arrives in your hands and [E] opens it',
    run: (h) => {
      const sim = h.sim, me = sim.getLocalAgent(), c = sim.career;
      if (sim.getLocalVehicle()) h.press('enter_exit');
      const row = offers(c, [], false).find((o) => o.product === 'security_manual');
      expect(row && row.price === 650 && !row.dirty && !row.blocked && !row.bulky, 'on the darkweb, for Clean Cash');
      c.order = { product: row.product, label: row.label, refill: false, bulky: false, illicit: false, price: row.price, dirty: false, remaining: 0, carrier: null, drop: DEAD_DROPS[0] };
      me.slots = [null, null, null];
      (sim as unknown as { unpackDelivery(): void }).unpackDelivery();
      const book = sim.items.find((i) => i.kind === 'security_manual' && me.slots.includes(i.id));
      expect(book && !c.order, 'in your hands');
      me.activeSlot = me.slots.indexOf(book.id);
      me.pos = { x: me.pos.x, y: me.pos.y, z: me.pos.z };
      h.wait(0.1);
      expect(sim.screens.stations(me).some((s) => s.id === 'security_manual'), `[E] would open it: ${sim.screens.stations(me).map((s) => s.id)}`);
      sim.screens.openStation(sim.screens.stations(me)[0]);
      h.wait(0.1);
      expect(sim.screens.view()?.id === 'security_manual', 'it stays open while you hold it');
      sim.screens.close();
      h.press('fire');
      h.wait(1);
      expect(sim.screens.view()?.id === 'security_manual', 'left click opens it too, and it stays open beside your car');
      sim.screens.close();
      h.cheatTeleport(210.5, -195); // away from your own car
      me.pos = sim.getLocalAgent().pos;
      sim.items.push({ ...book, id: 'loot_by_the_book', kind: 'cyber_stash', label: 'Loot', pos: { x: me.pos.x + 1, y: me.pos.y, z: me.pos.z }, holderId: null, inVehicleTrunkId: null });
      h.wait(0.1);
      expect(h.observe().prompt?.includes('Pick up'), `loot comes before the book: ${h.observe().prompt}`);
      h.press('interact');
      expect(me.slots.includes('loot_by_the_book') && !sim.screens.view(), 'and [E] takes it');
    },
  },
  {
    name: 'alarm box (#888): the crew server passes wires on and turns nonsense away',
    run: (h) => {
      const ok = (act: unknown, heist?: string) => validateClientMessage(heist ? { type: 'vault_act', heist, act } : { type: 'store_act', act }).ok;
      expect(ok({ do: 'lid' }) && ok({ do: 'snip', i: 3 }) && ok({ do: 'lid' }, 'casino') && ok({ do: 'snip', i: 0 }, 'lockup'), 'both kinds of robbery');
      expect(!ok({ do: 'snip', i: -1 }) && !ok({ do: 'snip', i: 1.5 }) && !ok({ do: 'cut' }), 'no half wires, and the old cut is gone');
      const g = atBox(h), alarm = { run: g.alarm.run, cut: false };
      expect(snipWire(alarm, 5, 'gem', Number.NaN, () => {}) === null, 'nor from anywhere else');
    },
  },
];
