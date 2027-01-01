import { drillRates, jammerRates, JAMMER_RADIUS, PARTS, type PartId } from '../data/benchParts';
import { GEM } from '../data/jewelryHeist';
import { DRILL, VAULT, VAULT_IDS } from '../data/vaultHeist';
import type { UtilityToolId } from '../data/types';
import { bench, newBench, takePart } from '../modes/bench';
import { createEmptyPlayerInput } from '../sim/botAI';
import { CALL_GAP, holdsLeft, jamOn, setJam, stepJam, type JammedAlarm } from '../sim/jammer';
import type { GameSimulation } from '../sim/simulation';
import type { AgentHarness } from './agentHarness';
import { robber, room } from './vaultHeistScenarios';

/** What a part in the drill or the jammer changes in a robbery, and the jammer you set down (#24) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const JAM = { jam: true };
const DRILLS = [undefined, 'drill_quiet_1', 'drill_quiet_2', 'drill_fast_1', 'drill_fast_2'] as const;

function jamming(h: AgentHarness, part?: PartId, tools: UtilityToolId[] = ['jammer']) {
  const g = robber(h, 'casino', { tools });
  const b = (h.sim.career.bench = newBench());
  if (part) b.fitted[PARTS[part].tool] = part;
  g.me.pos = { ...g.places.walk.nodes.yard_s };
  const press = () => { h.wait(1.1, JAM); h.wait(0.1); };
  const pickUp = () => {
    const at = g.s.alarm.jam!.pos;
    g.me.pos = { ...at, z: at.z + 0.8 };
    g.face(at);
    expect(g.prompt().includes('pick up the Alarm Jammer'), `beside it: ${g.prompt()}`);
    g.hold(0.6);
  };
  return { ...g, get s() { return g.store.state; }, b, press, pickUp };
}

export const jammerScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...VAULT_IDS.map((id) => ({
    name: `drill parts (#24), ${id}: each one changes how long the same door takes and how far it is heard`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['drill'] });
      for (const part of DRILLS) {
        g.night(4);
        h.sim.career.bench = { ...newBench(), fitted: part ? { drill: part } : {} };
        const s = g.store.state, heard: number[] = [], { time, heard: far } = drillRates(part);
        s.gate = { open: false, drilled: 0, jams: [] };
        if (s.outer) s.outer.way = 'open';
        const hear = g.store.crew.hear.bind(g.store.crew);
        g.store.crew.hear = (at, range) => { if (range !== undefined) heard.push(range); return hear(at, range); };
        g.atGate();
        g.hold(VAULT.fitSec + 0.05);
        expect(s.drill?.part === part, `${part} is on the door: ${JSON.stringify(s.drill)} ${g.prompt()}`);
        s.gate.drilled = DRILL.gate.sec - 8;
        const left = g.store.drillLeft;
        expect(Math.abs(left - 8 * time) <= 1, `${part}: ${left} s left on its screen`);
        let sec = 0;
        while (!s.gate.open && sec < 60) { h.wait(0.1); sec += 0.1; }
        expect(Math.abs(sec - 8 * time) < 0.3, `${part}: 8 s of drilling took ${sec.toFixed(1)}, not ${8 * time}`);
        expect(heard.length > 0 && heard.every((r) => Math.abs(r - DRILL.gate.heard * far) < 1e-6), `${part}: heard from ${heard[0]}`);
      }
    },
  })),
  {
    name: 'drill parts (#24): the Gem Exchange safe opens in the same share of its time',
    run: (h) => {
      const { store } = h.sim.robbery, run = (value: number) => {
        store.restock();
        const s = store.state;
        s.safe.jams = [];
        expect(store.act('me', { do: 'fit', value }), 'fitted');
        let sec = 0;
        while (!s.safe.open && sec < 200) { store.follow(0.1); sec += 0.1; if (s.safe.drilled >= GEM.drillSec) s.safe.open = true; }
        return sec;
      };
      const stock = run(0), fast = run(4);
      expect(Math.abs(stock - GEM.drillSec) < 0.3 && Math.abs(fast - stock * 0.65) < 0.3, `${stock} s and ${fast} s`);
    },
  },
  {
    name: 'alarm jammer (#24): set down, a tripped alarm waits out the hold, also when it was switched on before',
    run: (h) => {
      const g = jamming(h);
      g.press();
      expect(g.s.alarm.jam && !g.me.utilityBelt.jammer && g.heard('no call gets out'), `it stands there, off your belt: ${JSON.stringify(g.s.alarm.jam)}`);
      expect(h.sim.getSnapshot().heistTimer?.label === 'JAMMER HOLDS', 'its time shows');
      h.wait(9);
      g.store.warn();
      h.wait(19);
      expect(g.store.stage === 'alarm_delay' && g.s.alarm.run.alarmGraceSec > VAULT.warningSec - 0.1, `it waits: ${g.s.alarm.run.alarmGraceSec}`);
      h.wait(4);
      const left = g.s.alarm.run.alarmGraceSec;
      expect(!jamOn(g.s.alarm) && left < VAULT.warningSec && left > 7, `then the countdown goes on: ${left}`);
      g.press();
      expect(g.s.alarm.jams === 1, 'one use a job');
      h.wait(12);
      expect(g.store.rang, 'and it rings');
    },
  },
  {
    name: 'alarm jammer (#24): one standing at the alarm box or the door does not keep you from the wires or the lock',
    run: (h) => {
      const g = jamming(h, undefined, ['jammer', 'drill', 'cutters']);
      g.atAlarm();
      g.press();
      const alone = () => g.store.jobAt({ pos: g.me.pos, yaw: g.me.yaw, masked: true, belt: { drill: true, cutters: true }, handsFull: false })?.key;
      expect(alone() && alone() !== 'jammer', `the wires come first: ${alone()}`);
      g.atGate();
      g.s.alarm.jam!.pos = { ...g.me.pos };
      expect(alone() && alone() !== 'jammer', `and the lock: ${alone()}`);
      g.me.pos = { ...g.places.walk.nodes.yard_s };
      g.s.alarm.jam!.pos = { ...g.me.pos };
      expect(alone() === 'jammer', `with nothing else there it is picked up: ${alone()}`);
    },
  },
  {
    name: 'alarm jammer (#24): a call from inside its circle fails, one from outside or after it has stopped gets through',
    run: (h) => {
      const g = jamming(h), { sim } = h, calls: number[] = [];
      g.press();
      const at = g.s.alarm.jam!.pos, report = sim.perception.onReport;
      sim.perception.onReport = (p) => { calls.push(p.x); report?.(p); };
      const caller = (away: number) => ({ health: 100, state: 'idle', pos: { x: at.x + away, y: 0, z: at.z }, yaw: 0, call: { source: { x: away, y: 0, z: 0 }, identifies: false, run: 0, remaining: 0.5 } });
      const ring = (away: number) => {
        const who = caller(away);
        for (let i = 0; i < 60; i++) sim.perception.step(1 / 60, [], [who as never], 12, sim.sightWorld());
        expect(!who.call, 'they are done');
      };
      ring(JAMMER_RADIUS - 10);
      h.wait(0.1);
      const blocked = () => g.s.alarm.jam?.calls ?? 0;
      expect(!calls.length && blocked() === 1 && g.heard('The line was dead'), `inside: a dead line, and the jammer says so: ${blocked()}`);
      ring(JAMMER_RADIUS - 10);
      expect(blocked() === 1, 'a second caller right after does not set it off again');
      h.wait(CALL_GAP + 0.5);
      ring(JAMMER_RADIUS - 10);
      expect(Number(blocked()) === 2, `a later one does: ${blocked()}`);
      ring(JAMMER_RADIUS + 10);
      expect(calls.join() === String(JAMMER_RADIUS + 10), `outside: ${calls}`);
      h.wait(31);
      ring(JAMMER_RADIUS - 10);
      expect(calls.length === 2, 'and once it has stopped');
    },
  },
  {
    name: 'alarm jammer (#24): a long part starts late and holds longer, a repeat part holds twice and not a third time',
    run: (h) => {
      const alarm: JammedAlarm = {};
      expect(setJam(alarm, 'me', { x: 0, y: 0, z: 0 }, 'jam_long_1') && !jamOn(alarm), 'not yet');
      let warm = 0, on = 0;
      while (alarm.jam!.on > 0) { if (jamOn(alarm)) on += 0.1; else warm += 0.1; stepJam(alarm, 0.1); }
      expect(Math.abs(warm - 6) < 0.2 && Math.abs(on - 45) < 0.2, `${warm} s to start, ${on} s on`);
      const g = jamming(h, 'jam_repeat_2');
      g.press();
      h.wait(jammerRates('jam_repeat_2').holdSec + 0.5);
      expect(!jamOn(g.s.alarm) && holdsLeft(g.s.alarm, 'jam_repeat_2') === 1, 'the first hold is over');
      g.me.pos.x += 20;
      g.press();
      expect(jamOn(g.s.alarm) && g.s.alarm.jams === 2, 'switched on again from a distance');
      h.wait(jammerRates('jam_repeat_2').holdSec + 0.5);
      g.press();
      expect(!jamOn(g.s.alarm) && g.heard('no more jamming'), 'twice is all');
    },
  },
  {
    name: 'alarm jammer (#24): picked up it comes back with its part, left behind the police have both',
    run: (h) => {
      const g = jamming(h, 'jam_long_2');
      g.b.parts.push('jam_repeat_1');
      g.press();
      g.pickUp();
      expect(g.me.utilityBelt.jammer && !g.s.alarm.jam && g.b.fitted.jammer === 'jam_long_2', `back: ${JSON.stringify(g.b)} ${g.prompt()}`);
      g.night(9);
      g.press();
      expect(!g.me.utilityBelt.jammer, 'set down again on another night');
      g.me.pos = { ...g.places.center, z: g.places.center.z + 300 };
      h.wait(VAULT.emptySec + 1);
      expect(g.s.closed > 0 && !g.s.alarm.jam && !g.me.utilityBelt.jammer && !g.b.fitted.jammer, `the police have it: ${JSON.stringify(g.b)}`);
      expect(g.b.parts.join() === 'jam_repeat_1' && g.heard('The police found your Alarm Jammer'), 'loose parts stay');
    },
  },
  {
    name: 'alarm jammer (#24): its part stands there with it, so a second jammer neither copies nor loses one',
    run: (h) => {
      const all = () => [...g.b.parts, ...(g.b.fitted.jammer ? [g.b.fitted.jammer] : [])].sort().join();
      const g = jamming(h, 'jam_long_2');
      g.press();
      expect(all() === '', `it left with the jammer: ${JSON.stringify(g.b)}`);
      // a second one on the belt, and nothing in it to take out
      g.me.utilityBelt.jammer = true;
      expect(!takePart(h.sim.career, 'jammer'), 'the new one is empty');
      g.pickUp();
      expect(all() === 'jam_long_2' && g.b.parts.length === 1, `one part, in the drawer: ${JSON.stringify(g.b)}`);

      // the same part in both: they are two
      g.night(9);
      g.b.fitted.jammer = 'jam_long_2';
      g.b.parts = [];
      g.press();
      g.me.utilityBelt.jammer = true;
      g.b.fitted.jammer = 'jam_long_2';
      g.pickUp();
      expect(all() === 'jam_long_2,jam_long_2', `two parts: ${JSON.stringify(g.b)}`);

      // the second one lies in the locker, with a part of its own
      g.night(4);
      g.b.parts = [];
      g.press();
      g.b.fitted.jammer = 'jam_repeat_1';
      g.pickUp();
      expect(g.b.fitted.jammer === 'jam_repeat_1' && g.b.parts.join() === 'jam_long_2', `both are kept: ${JSON.stringify(g.b)}`);

      // and it keeps its part when the police find the one that stood there
      g.night(6);
      g.b.parts = [];
      g.press();
      g.b.fitted.jammer = 'jam_long_1';
      g.me.pos = { ...g.places.center, z: g.places.center.z + 300 };
      h.wait(VAULT.emptySec + 1);
      expect(g.heard('The police found your Alarm Jammer') && g.b.fitted.jammer === 'jam_long_1', `the other one's stays: ${JSON.stringify(g.b)}`);
    },
  },
  {
    name: 'alarm jammer (#24): a reload with one standing leaves the second one on your belt alone',
    run: (h) => {
      for (const id of ['casino', 'gem'] as const) {
        const g = jamming(h, 'jam_long_2'), { sim } = h, job = id === 'gem' ? sim.robbery : g.job;
        if (id === 'gem') {
          const { safe } = sim.robbery.store.places!;
          g.me.pos = { x: safe.x, y: 0, z: safe.z };
        }
        g.press();
        h.wait(1);
        expect(job.jammerOut && !g.me.utilityBelt.jammer, `${id}: it stands there`);
        g.me.utilityBelt.jammer = true;
        g.b.fitted.jammer = 'jam_repeat_1';
        (job as unknown as { jammerWas: boolean }).jammerWas = false; // as a fresh page has it
        job.reset();
        h.wait(0.5);
        expect(job.jammerOut && g.me.utilityBelt.jammer && g.b.fitted.jammer === 'jam_repeat_1', `${id}: ${JSON.stringify(g.b)}`);
      }
    },
  },
  {
    name: 'alarm jammer (#24): a reload leaves it standing, to be picked up once; a friend’s went home with them',
    run: (h) => {
      const g = jamming(h, 'jam_long_2'), { sim } = h;
      g.press();
      h.wait(1);
      const saved = structuredClone(sim.career.vaultHeists!.states.casino!);
      expect(saved.jammer && saved.state.alarm.jam, 'saved with the robbery');
      saved.state.alarm.jam!.by = 'another_session';
      sim.career.vaultHeists!.states.casino = saved;
      g.job.reset();
      expect(g.job.jammerOut && !g.me.utilityBelt.jammer, 'still yours, still there');
      g.pickUp();
      h.wait(0.5);
      expect(g.me.utilityBelt.jammer && !g.job.jammerOut, 'picked up');
      sim.career.vaultHeists!.states.casino = { ...structuredClone(saved), jammer: false };
      g.job.reset();
      expect(!g.s.alarm.jam, 'a friend’s is not there for you to take');
    },
  },
  {
    name: 'parts in co-op (#24): a guest’s fitted drill and jammer count for everyone, and a friend can fetch the jammer',
    run: () => room((add, run) => {
      const host = add('a_host'), guest = add('b_guest'), of = (s: GameSimulation) => s.vaults.all.find((v) => v.id === 'casino')!;
      const { nodes, center } = { ...of(host).store.places!.walk, center: of(host).store.places!.center };
      for (const s of [host, guest]) {
        const me = s.getLocalAgent();
        me.vehicleId = null;
        me.masked = true;
        me.pos = { ...nodes.yard_s };
      }
      run(1);
      const calm = (sec: number) => { for (let t = 0; t < sec; t += 0.25) { of(host).state.crew = []; run(0.25); } };
      const both = (check: (v: ReturnType<typeof of>) => unknown, msg: string) => { for (const s of [host, guest]) expect(check(of(s)), `${s.roomSync.peerId}: ${msg}`); };
      expect(host.roomSync.isHost && !guest.roomSync.isHost && center, 'one host');
      bench(guest.career).fitted = { drill: 'drill_fast_2', jammer: 'jam_repeat_1' };
      const me = guest.getLocalAgent();
      Object.assign(me.utilityBelt, { drill: true, jammer: true });
      guest.roomSync.sendVaultAct('casino', { do: 'fitGate', value: 4 });
      calm(0.5);
      both((v) => v.state.drill?.part === 'drill_fast_2' && v.state.drill.by === 'b_guest', 'the guest’s part is on the door');
      expect(Math.abs(of(host).store.drillLeft - of(guest).store.drillLeft) <= 1, 'and the same time left');
      const hold = (s: GameSimulation, sec: number, input: object) => { for (let i = 0; i < sec * 60; i++) for (const x of [host, guest]) x.step({ ...createEmptyPlayerInput(), ...(x === s ? input : {}) }, 1 / 60); };
      hold(guest, 1.1, JAM);
      calm(0.5);
      both((v) => v.state.alarm.jam?.by === 'b_guest' && v.jams(me.pos), 'the guest’s jammer stands');
      expect(!me.utilityBelt.jammer, 'off their belt');
      // the host fetches it
      of(host).onAct('a_host', { do: 'jam', i: 1 });
      calm(0.5);
      expect(me.utilityBelt.jammer && !host.getLocalAgent().utilityBelt.jammer && bench(guest.career).fitted.jammer === 'jam_repeat_1', 'it is back on its owner’s belt');
      hold(guest, 1.1, JAM);
      calm(0.3);
      expect(of(host).state.alarm.jam, 'the second hold');
      of(host).state.alarm.jam!.by = 'gone';
      of(host).onAct('a_host', { do: 'jam', i: 1 });
      calm(0.5);
      expect(host.getLocalAgent().utilityBelt.jammer && bench(host.career).fitted.jammer === 'jam_repeat_1', 'with its owner gone, whoever fetched it has it');
    }),
  },
];
