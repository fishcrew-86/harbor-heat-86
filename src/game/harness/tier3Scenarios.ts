import { CASE_PARTS, JAM_HEARD, jammerRates, partCode, type PartId } from '../data/benchParts';
import { GEM } from '../data/jewelryHeist';
import { VAULT, VAULT_IDS } from '../data/vaultHeist';
import type { UtilityToolId, Vec3 } from '../data/types';
import { bench, newBench } from '../modes/bench';
import { createEmptyPlayerInput } from '../sim/botAI';
import { drillGauge, drillHeard, drillSpeed, jamRisk, safeHeat } from '../sim/drillPush';
import { holdsLeft, jamOn } from '../sim/jammer';
import type { GameSimulation } from '../sim/simulation';
import { member } from '../sim/storeCrew';
import type { AgentHarness } from './agentHarness';
import { robber, room } from './vaultHeistScenarios';

/** What the Tier 3 parts can do that no other part does, and the Precision Parts they are built from (#24) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const JAM = { jam: true };

function jamming(h: AgentHarness, part: PartId, tools: UtilityToolId[] = ['jammer']) {
  // no mask: the cameras in the yard would call the police once the hold is over
  const g = robber(h, 'casino', { tools, masked: false }), b = (h.sim.career.bench = { ...newBench(), fitted: { jammer: part } });
  g.me.pos = { ...g.places.walk.nodes.yard_s };
  const press = () => { h.wait(1.1, JAM); h.wait(0.1); };
  const pickUp = () => {
    const at = g.store.state.alarm.jam!.pos;
    g.me.pos = { ...at, z: at.z + 0.8 };
    g.face(at);
    g.hold(0.6);
    expect(g.me.utilityBelt.jammer, `picked up: ${g.prompt()}`);
  };
  return { ...g, get s() { return g.store.state; }, b, press, pickUp };
}

export const tier3Scenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...VAULT_IDS.map((id) => ({
    name: `tier 3 (#24), ${id}: a jam brings a guard in earshot to look, and in a Submarine Gearbox nobody hears it`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['drill'] }), lock = g.places.locks.gate;
      for (const [part, away, comes] of [[undefined, -2, true], ['drill_fast_3', -2, true], [undefined, 2, false], ['drill_quiet_3', -10, false]] as [PartId | undefined, number, boolean][]) {
        g.night(4);
        const s = g.store.state, off = JAM_HEARD.vault + away;
        if (s.outer) s.outer.way = 'open';
        s.gate.jams = [1];
        // in the yard behind everything, where nothing but noise finds them
        const n = { ...member(`${id}_guard_1`, 'guard', { x: lock.x, y: lock.y, z: lock.z - off } as Vec3, Math.PI) };
        g.me.pos = { ...g.places.center, z: g.places.center.z + 60 };
        expect(g.act({ do: 'fitGate', value: partCode(part) }), 'fitted');
        for (let t = 0; t < 4 && !s.drill!.jammed; t += 1 / 60) {
          s.crew = s.gate.drilled > 0.9 ? [n] : [];
          h.wait(1 / 60);
        }
        expect(s.drill?.jammed, `${part}: it jams`);
        expect(n.alert === comes, `${part ?? 'stock'} at ${off} m: ${n.alert ? 'they come' : 'nobody comes'}`);
      }
    },
  })),
  {
    name: 'tier 3 (#24), Gem Exchange: a jam is heard there too, except in a Submarine Gearbox',
    run: (h) => {
      const { store } = h.sim.robbery, { safe } = store.places!, ranges: number[] = [];
      for (const part of [undefined, 'drill_quiet_3'] as const) {
        store.restock();
        store.state.safe.jams = [0.5];
        const hear = store.crew.hear.bind(store.crew);
        store.crew.hear = (at, range) => { ranges.push(Math.hypot(at.x - safe.x, at.z - safe.z) < 0.1 ? range! : -1); return hear(at, range); };
        expect(store.act(h.sim.roomSync.peerId, { do: 'fit', value: partCode(part) }), 'fitted');
        h.wait(1);
        expect(store.state.drill?.jammed, 'jammed');
      }
      expect(ranges.join() === String(JAM_HEARD.gem), `heard once, from the stock drill: ${ranges}`);
    },
  },
  {
    name: 'tier 3 (#24): pushed until it seizes (#798), a drill is heard too, but not in a Submarine Gearbox',
    run: (h) => {
      const g = robber(h, 'casino', { tools: ['drill'] }), lock = g.places.locks.gate;
      for (const [part, heard] of [[undefined, true], ['drill_quiet_3', false], ['drill_fast_3', true]] as [PartId | undefined, boolean][]) {
        g.night(4);
        const s = g.store.state, far: number[] = [], { crew } = g.store, hear = crew.hear.bind(crew);
        s.outer!.way = 'open';
        s.gate.jams = [70];
        g.me.pos = { ...g.places.center, z: g.places.center.z + 60 };
        expect(g.act({ do: 'fitGate', value: partCode(part) }), 'fitted');
        crew.hear = (at, range) => { if (range === JAM_HEARD.vault && Math.hypot(at.x - lock.x, at.z - lock.z) < 0.1) far.push(range); return hear(at, range); };
        const seizes = () => {
          for (let t = 0; t < 90 && !s.drill!.jammed; t += 0.1) { s.crew = []; s.empty = 0; s.gate.drilled = 5; s.drill!.heat = 1; g.act({ do: 'push', value: 1 }); h.wait(0.1); }
          return s.drill!.jammed;
        };
        expect(seizes() && far.length === (heard ? 1 : 0), `${part ?? 'stock'}: seized, heard ${far.length} times`);
        crew.hear = hear;
      }
    },
  },
  {
    name: 'drill parts (#24): the fast ones take a harder push before heat can seize them, and the quiet ones stay quiet when pushed',
    run: () => {
      for (const [part, safe] of [[undefined, 0.35], ['drill_quiet_1', 0.35], ['drill_quiet_2', 0.35], ['drill_quiet_3', 0.35], ['drill_fast_1', 0.5], ['drill_fast_2', 0.65], ['drill_fast_3', 0.65]] as [PartId | undefined, number][]) {
        expect(safeHeat(part) === safe && jamRisk(safe, part) === 0 && jamRisk(safe + 0.1, part) > 0, `${part}: safe to ${safeHeat(part)}`);
        expect(Math.abs(jamRisk(1, part) - 0.12) < 1e-9, 'flat out, all are as likely to');
        const gauge = drillGauge({ jammed: false, part, push: true, heat: safe - 0.01 })!;
        expect(gauge.risk === safe && gauge.label === 'PUSHING THE DRILL' && drillGauge({ jammed: false, part, push: true, heat: safe + 0.05 })!.label === 'RUNNING HOT', `${part}: ${gauge.label}`);
      }
      const at = (part: PartId | undefined, heat: number) => ({ jammed: false, part, heat });
      expect(drillSpeed(at('drill_fast_1', 0.5)) > drillSpeed(at(undefined, 0.35)) * 1.25, 'even the Hot-Wound Motor is well ahead of a stock drill pushed as far as is safe');
      expect(drillHeard(at('drill_quiet_3', 1)) < 0.4, 'a Submarine Gearbox flat out');
    },
  },
  {
    name: 'tier 3 (#24): an Air Turbine keeps its heat and speed when it is let go of, and loses them when it seizes',
    run: (h) => {
      const g = robber(h, 'casino', { tools: ['drill'] });
      const run = (part: PartId) => {
        g.night(4);
        const s = g.store.state;
        s.outer!.way = 'open';
        s.gate = { open: false, drilled: 0, jams: [] };
        h.sim.career.bench = { ...newBench(), fitted: { drill: part } };
        g.me.utilityBelt.drill = true;
        g.atGate();
        g.hold(1.6);
        expect(s.drill?.part === part, `fitted: ${g.prompt()}`);
        h.wait(1 / 60, { interact: true, interactHeld: true });
        h.wait(3, { interactHeld: true });
        h.wait(0.1);
        const hot = s.drill!.heat!, label = h.sim.drillGauge()?.label;
        h.wait(4.5);
        return { s, hot, label, later: s.drill?.heat ?? 0 };
      };
      const coil = run('drill_fast_2'), air = run('drill_fast_3');
      expect(coil.hot > 0.4 && coil.later === 0 && coil.label === 'COOLING', `a Twin-Coil Motor cools: ${JSON.stringify([coil.hot, coil.later, coil.label])}`);
      expect(air.hot > 0.4 && air.later === air.hot && air.label === 'HOLDING ITS SPEED', `it holds: ${JSON.stringify([air.hot, air.later, air.label])}`);
      // it still jams as others do, and a hot one seizes with nobody near it
      const { s } = air;
      s.gate.jams = [s.gate.drilled + 0.5];
      h.wait(1);
      expect(s.drill!.jammed, 'an ordinary jam');
      h.wait(3);
      g.act({ do: 'fix' });
      expect((s.drill!.heat ?? 0) < air.hot, 'cooler once it is freed');
      let sec = 0;
      for (; sec < 120 && !s.drill!.jammed; sec += 0.1) { s.drill!.heat ??= 1; s.drill!.heat = Math.max(s.drill!.heat, 1); s.gate.drilled = 5; s.crew = []; h.wait(0.1); }
      expect(s.drill!.jammed && !s.drill!.push, `left at its limit it seizes by itself: ${sec.toFixed(1)} s`);
    },
  },
  {
    name: 'tier 3 (#24): a Switchboard Tap wipes the warning that waits until it runs out, and no other way',
    run: (h) => {
      const g = jamming(h, 'jam_long_3'), sec = jammerRates('jam_long_3').holdSec;
      const trip = (part: PartId, n: number) => {
        g.night(n);
        h.sim.career.bench!.fitted.jammer = part;
        g.me.utilityBelt.jammer = true;
        g.me.pos = { ...g.places.walk.nodes.yard_s };
        g.press();
        expect(jamOn(g.s.alarm) === (jammerRates(part).warmSec === 0), `${part} starts at once`);
        h.wait(4);
        g.store.warn();
        h.wait(1);
        expect(g.store.stage === 'alarm_delay', 'tripped, and waiting');
      };
      trip('jam_long_3', 4);
      g.alone(sec - 4);
      expect(!jamOn(g.s.alarm) && g.store.stage === 'quiet' && g.heard('wiped the warning') && !g.store.rang, `wiped: ${g.store.stage}`);
      g.alone(VAULT.warningSec + 2);
      expect(!g.store.rang, 'and it stays so');
      g.store.warn();
      g.alone(VAULT.warningSec + 1);
      expect(g.store.rang, 'seen again, it goes on as always');

      trip('jam_long_3', 5);
      g.pickUp();
      g.alone(VAULT.warningSec + 1);
      expect(g.store.rang, 'picked up too early, the warning goes on');

      trip('jam_long_2', 6);
      g.alone(jammerRates('jam_long_2').holdSec + VAULT.warningSec);
      expect(g.store.rang, 'another part only holds it up');
    },
  },
  {
    name: 'tier 3 (#24), Gem Exchange: the warning is wiped there too',
    run: (h) => {
      const { sim } = h, { store } = sim.robbery, { safe } = store.places!, me = sim.getLocalAgent();
      if (me.vehicleId) h.press('enter_exit');
      me.pos = { ...safe };
      store.state.crew = [];
      expect(store.act(sim.roomSync.peerId, { do: 'jam', pos: { ...safe }, value: partCode('jam_long_3') }), 'set down');
      store.warn();
      for (let t = 0; t < 92; t += 0.5) { store.state.crew = []; h.wait(0.5); }
      expect(store.stage === 'quiet' && !store.state.alarm.rung, `wiped: ${store.stage}`);
    },
  },
  {
    name: 'tier 3 (#24): a Hand Dynamo holds three times, and picking it up recharges it once a job',
    run: (h) => {
      const g = jamming(h, 'jam_repeat_3'), { holdSec } = jammerRates('jam_repeat_3');
      const use = (n: number) => { for (let i = 0; i < n; i++) { g.press(); expect(jamOn(g.s.alarm), `hold ${g.s.alarm.jams} of ${n}`); g.alone(holdSec + 0.5); } };
      use(3);
      g.press();
      expect(!jamOn(g.s.alarm) && holdsLeft(g.s.alarm, 'jam_repeat_3') === 0, 'three is all');
      g.pickUp();
      expect(g.me.utilityBelt.jammer && g.heard('charged up again') && holdsLeft(g.s.alarm, 'jam_repeat_3') === 3, `full again: ${JSON.stringify(g.s.alarm)}`);
      expect(holdsLeft(g.s.alarm, 'jam_repeat_2') === 0 && holdsLeft(g.s.alarm) === 0, 'but no other jammer is');
      use(1);
      g.pickUp();
      expect(holdsLeft(g.s.alarm, 'jam_repeat_3') === 2, `once: ${holdsLeft(g.s.alarm, 'jam_repeat_3')}`);
      g.night(7);
      expect(holdsLeft(g.s.alarm, 'jam_repeat_3') === 3, 'another job starts afresh');
    },
  },
  ...VAULT_IDS.map((id) => ({
    name: `precision parts (#24), ${id}: one case on the shelf without a bag, behind the bar door, back when it reopens`,
    run: (h: AgentHarness) => {
      const g = robber(h, id), b = (h.sim.career.bench = newBench()), take = { do: 'take' as const, i: g.def.loot.length };
      for (let n = 1; n < 30; n++) {
        g.night(n);
        expect(g.store.caseShelf && !g.def.loot.some((_, i) => g.store.shelf(i) === g.store.caseShelf), `night ${n}: a shelf to itself`);
      }
      if (g.s.outer) g.s.outer.way = 'open';
      expect(!g.act(take), 'not through the bars');
      g.s.gate.open = true;
      if (g.job.gate) g.job.gate.open = 1;
      g.act({ do: 'take', i: 0 });
      h.wait(0.2);
      g.me.slots = [g.bags()[0].id, g.bags()[0].id, g.bags()[0].id];
      g.beside(g.store.caseShelf, 0, 1);
      h.wait(0.05);
      expect(g.prompt().includes('Precision Parts'), `hands full, and still: ${g.prompt()}`);
      g.hold(VAULT.lightSec + 0.1);
      expect(b.precision === CASE_PARTS[id] && g.s.partsTaken && g.heard(`Precision Parts +${CASE_PARTS[id]}`), `in the drawer: ${JSON.stringify(b)}`);
      expect(!g.act(take) && !g.prompt().includes('Precision'), 'once');
      // the other half of a dropped connection still has it there
      const behind = { ...structuredClone(g.s), rev: g.s.rev + 5 };
      delete behind.partsTaken;
      g.store.receive(behind);
      expect(g.s.partsTaken, 'taken stays taken');
      g.store.restock();
      expect(!g.s.partsTaken, 'another one next time');
    },
  })),
  {
    name: 'precision parts (#24), Gem Exchange: in the safe, taken once, and there again after a restock',
    run: (h) => {
      const { sim } = h, { store } = sim.robbery, me = sim.getLocalAgent(), id = sim.roomSync.peerId, b = (sim.career.bench = newBench()), { safe } = store.places!;
      if (me.vehicleId) h.press('enter_exit');
      me.pos = { x: safe.x, y: safe.y, z: safe.z };
      store.state.crew = [];
      expect(!store.act(id, { do: 'safe', i: 1 }), 'not through the door');
      store.state.safe.open = true;
      const at = { pos: { ...me.pos }, yaw: 0, masked: true, belt: { drill: true, cutters: false } };
      const job = (handsFull: boolean) => store.jobAt({ ...at, handsFull })?.key;
      expect(job(false) === 'safe' && job(true) === 'parts', `diamonds first, or the case with full hands: ${job(false)} ${job(true)}`);
      expect(store.act(id, { do: 'safe', i: 1 }) && !store.act(id, { do: 'safe', i: 1 }), 'once');
      h.wait(0.1);
      expect(b.precision === CASE_PARTS.gem && store.state.safe.loot, `in the drawer: ${b.precision}`);
      expect(job(true) === 'full', 'nothing more for full hands');
      const behind = { ...structuredClone(store.state), rev: store.state.rev + 5 };
      delete behind.partsTaken;
      store.receive(behind);
      expect(store.state.partsTaken, 'taken stays taken');
      store.restock();
      expect(!store.state.partsTaken && GEM.reopenSec === 600, 'another one when it reopens');
    },
  },
  {
    name: 'tier 3 in co-op (#24): of two who reach for the case one gets it, and a guest’s Switchboard Tap wipes the warning for both',
    run: () => room((add, run) => {
      const host = add('a_host'), guest = add('b_guest'), of = (s: GameSimulation) => s.vaults.all.find((v) => v.id === 'casino')!;
      for (const s of [host, guest]) {
        const me = s.getLocalAgent();
        me.vehicleId = null;
        me.masked = true;
        me.pos = { ...of(host).store.places!.walk.nodes.yard_s };
        s.career.bench = newBench();
      }
      run(1);
      const calm = (sec: number) => { for (let t = 0; t < sec; t += 0.25) { of(host).state.crew = []; run(0.25); } };
      of(host).state.gate.open = true;
      of(host).store.dirty = true;
      calm(0.5);
      const take = { do: 'take' as const, i: of(host).store.def.loot.length };
      guest.roomSync.sendVaultAct('casino', take);
      calm(0.5);
      host.vaults.onAct('a_host', 'casino', take);
      calm(0.5);
      expect(bench(guest.career).precision === CASE_PARTS.casino && bench(host.career).precision === 0, `guest ${bench(guest.career).precision}, host ${bench(host.career).precision}`);
      expect(of(guest).state.partsTaken, 'gone in both');

      bench(guest.career).fitted.jammer = 'jam_long_3';
      guest.getLocalAgent().utilityBelt.jammer = true;
      for (let i = 0; i < 70; i++) for (const x of [host, guest]) x.step({ ...createEmptyPlayerInput(), ...(x === guest ? JAM : {}) }, 1 / 60);
      calm(0.5);
      expect(of(host).state.alarm.jam?.part === 'jam_long_3', 'the guest’s jammer stands');
      of(host).store.warn();
      of(host).state.alarm.jam!.on = 3;
      of(host).store.dirty = true;
      calm(1);
      expect(of(guest).store.stage === 'alarm_delay', 'the guest sees the warning');
      calm(4);
      for (const s of [host, guest]) expect(of(s).store.stage === 'quiet', `${s.roomSync.peerId}: ${of(s).store.stage}`);
    }),
  },
];
