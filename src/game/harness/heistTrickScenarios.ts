import { VAULTS, VAULT_IDS, type Spot, type VaultId } from '../data/vaultHeist';
import type { AgentState, Vec3 } from '../data/types';
import { BREAKER } from '../sim/breaker';
import { DrillPush, drillHeard, drillSpeed, jamRisk, OVERDRIVE, warmDrill, type RunningDrill } from '../sim/drillPush';
import type { GameSimulation } from '../sim/simulation';
import { member, type CrewMember, type StoreCrew } from '../sim/storeCrew';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { robber, room } from './vaultHeistScenarios';

/** Pushing a drill, and tripping the breaker to draw a guard off (#798) */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const mode = (crew: StoreCrew, id: string) => (crew as unknown as { brains: Map<string, { ai: { mode: string } }> }).brains.get(id)?.ai.mode;
/** In front of the box, looking at it */
const atBox = (me: AgentState, at: Spot, back = 0.9) => {
  me.pos = { x: at.x + Math.sin(at.yaw) * back, y: at.y - 1.5, z: at.z + Math.cos(at.yaw) * back };
  me.vel = { x: 0, y: 0, z: 0 };
  me.yaw = at.yaw + Math.PI;
};

export const heistTrickScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'drill overdrive (#798): speed, noise and the risk of a jam all climb with its heat',
    run: () => {
      const d: RunningDrill = { jammed: false, push: true };
      let was = { speed: drillSpeed(d), heard: drillHeard(d), risk: 0 };
      expect(was.speed === 1 && was.heard === 1, 'left alone it is a stock drill');
      for (let t = 0; t < OVERDRIVE.heatSec; t += 0.1) {
        warmDrill(d, 0.1);
        const now = { speed: drillSpeed(d), heard: drillHeard(d), risk: jamRisk(d.heat!) };
        expect(now.speed >= was.speed && now.speed - was.speed < 0.02 && now.heard >= was.heard && now.risk >= was.risk, `smoothly up: ${JSON.stringify([was, now])}`);
        was = now;
      }
      expect(Math.abs(was.speed - 1.8) < 1e-9 && was.heard > 1.7 && was.risk > 0.1, `1.8x at the limit: ${JSON.stringify(was)}`);
      delete d.push;
      for (let t = 0; t < OVERDRIVE.coolSec + 0.1; t += 0.1) warmDrill(d, 0.1);
      expect(d.heat === undefined && drillSpeed(d) === 1, 'let go of, it cools right down');
      // how long it lasts, held at a heat, over many drills
      let seed = 1;
      const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      const lasts = (heat: number) => {
        let sum = 0;
        for (let i = 0; i < 150; i++) {
          const push = new DrillPush(), one: RunningDrill = { jammed: false, heat };
          let sec = 0;
          while (!one.jammed && sec < 200) { push.ask(one, true); push.step(one, 0.1, random); sec += 0.1; }
          sum += sec;
        }
        return sum / 150;
      };
      const [cool, warm, hot] = [lasts(0.3), lasts(0.65), lasts(1)];
      expect(cool >= 199 && warm > 25 && warm < 60 && hot > 5 && hot < 12, `it lasts ${cool.toFixed(0)}, ${warm.toFixed(0)} and ${hot.toFixed(0)} s`);
    },
  },
  ...VAULT_IDS.map((id) => ({
    name: `drill overdrive (#798), ${id}: holding [E] on the running drill gets through the door sooner, and letting go cools it`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['drill'] });
      const drill = (push: boolean) => {
        g.night(4);
        const s = g.store.state;
        s.gate = { open: false, drilled: 0, jams: [] };
        if (s.outer) s.outer.way = 'open';
        g.atGate();
        g.hold(1.6);
        expect(s.drill && !s.drill.jammed, `drilling: ${g.prompt()}`);
        expect(g.prompt().includes('Hold [E] to push it'), `it says how: ${g.prompt()}`);
        s.gate.drilled = 60;
        (g.store as unknown as { push: DrillPush }).push.step = () => false; // no bad luck in this one
        if (push) h.wait(1 / 60, { interact: true, interactHeld: true });
        let sec = 0, far = 0;
        const hear = g.store.crew.hear.bind(g.store.crew);
        g.store.crew.hear = (at, range) => { far = Math.max(far, range ?? 0); return hear(at, range); };
        while (!s.gate.open && sec < 40) { h.wait(0.1, { interactHeld: push }); sec += 0.1; }
        return { sec, far };
      };
      const plain = drill(false), pushed = drill(true);
      expect(Math.abs(plain.sec - 15) < 0.4 && pushed.sec < 11.5, `15 s of drilling took ${plain.sec.toFixed(1)} and ${pushed.sec.toFixed(1)} s`);
      expect(pushed.far > plain.far * 1.4, `heard ${plain.far} m and ${pushed.far.toFixed(1)} m off`);
    },
  })),
  {
    name: 'drill overdrive (#798): the gauge, what stops a push, and a drill that seizes from it',
    run: (h) => {
      const g = robber(h, 'lockup', { tools: ['drill'] }), { s } = g;
      s.gate = { open: false, drilled: 0, jams: [] };
      g.atGate();
      g.hold(1.6);
      expect(h.sim.drillGauge() === null, 'no gauge on a drill left alone');
      h.wait(1 / 60, { interact: true, interactHeld: true });
      h.wait(1.5, { interactHeld: true });
      const gauge = h.sim.drillGauge();
      expect(gauge && gauge.part > 0.2 && gauge.text === '1.2×' && h.sim.holdView() === null, `the gauge: ${JSON.stringify(gauge)}`);
      expect(g.me.holdingUse, 'hands on it');
      h.wait(0.3);
      expect(!s.drill!.push && h.sim.drillGauge()?.label === 'COOLING', `let go: ${JSON.stringify(s.drill)}`);
      // walking off lets go too
      h.wait(1 / 60, { interact: true, interactHeld: true });
      h.wait(0.5, { interactHeld: true });
      expect(s.drill!.push, 'pushed again');
      const at = { ...g.me.pos };
      g.me.pos = { ...g.places.walk.nodes.squad_ne };
      h.wait(0.2, { interactHeld: true });
      expect(!s.drill!.push && h.sim.drillGauge() === null, 'not from across the room');
      g.me.pos = at;
      // without a mask there is nothing to lean on
      g.me.masked = false;
      expect(!g.prompt().includes('push'), g.prompt());
      g.me.masked = true;
      // flat out for good: it seizes, and is freed as any jam is
      let sec = 0;
      h.wait(1 / 60, { interact: true, interactHeld: true });
      while (!s.drill!.jammed && sec < 60) { h.wait(0.1, { interactHeld: true }); s.gate.drilled = 5; s.crew = []; sec += 0.1; }
      expect(s.drill!.jammed && sec > 3, `seized after ${sec.toFixed(1)} s`);
      expect(!s.drill!.push && g.heard('Pushed too hard') && h.sim.drillGauge() === null, `and it says why: ${JSON.stringify(s.drill)}`);
      h.wait(1, { interactHeld: true });
      expect(s.drill!.jammed, 'still holding [E] does not free it: that is a press of its own');
      g.hold(3.1);
      expect(!s.drill!.jammed && (s.drill!.heat ?? 0) <= OVERDRIVE.freed, 'freed, and cooler');
    },
  },
  {
    name: 'drill overdrive (#798): behind the manager\'s door only a drill that is pushed brings the Gem Exchange\'s guards',
    run: (h) => {
      const { store } = h.sim.robbery, me = h.sim.getLocalAgent(), places = store.places!;
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      me.masked = true;
      const near = places.walk.nodes.security, run = (push: boolean) => {
        store.restock();
        const s = store.state, n: CrewMember = member('gem_guard_1', 'guard', near, 0);
        s.crew = [n];
        s.safe.jams = [];
        store.act('me', { do: 'fit', value: 0 });
        let heard = false;
        for (let t = 0; t < 10; t += 0.1) {
          store.act('me', { do: 'push', value: push ? 1 : 0 });
          if (s.drill) s.drill.jammed = false;
          (store as unknown as { heard(dt: number): void }).heard(0.1);
          store.follow(0.1);
          heard ||= n.alert;
        }
        return heard;
      };
      expect(!run(false) && run(true), 'heard only when pushed');
    },
  },
  ...VAULT_IDS.map((id) => ({
    name: `breaker lure (#798), ${id}: the nearest guard alone goes to look, no alarm, puts it back, and after two visits locks it`,
    run: (h: AgentHarness) => lure(h, id),
  })),
  {
    name: 'breaker lure (#798): the same at the Gem Exchange, and a guard who meets a robber on the way forgets it',
    run: (h) => {
      const { store } = h.sim.robbery, me = h.sim.getLocalAgent(), places = store.places!, { nodes } = places.walk;
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      me.slots = [null, null, null];
      me.masked = false;
      store.restock();
      const near = member('gem_guard_1', 'guard', nodes.staff_door, 0), far = member('gem_guard_2', 'guard', nodes.floor_e, 0);
      store.state.crew = [far, near];
      store.crew.reset();
      atBox(me, places.breaker);
      h.wait(0.1);
      expect(h.sim.getSnapshot().contextPrompt?.includes('Trip the breaker'), `${h.sim.getSnapshot().contextPrompt}`);
      h.press('interact');
      expect(store.state.breaker?.off, 'tripped');
      me.pos = { ...nodes.street };
      let sec = 0, there = false;
      while (store.state.breaker.off && sec < 50) { h.wait(0.1); sec += 0.1; there ||= gap(near.pos, places.breaker) < 1.3; }
      expect(there && !store.state.breaker.off && store.stage === 'quiet', `back on after ${sec.toFixed(0)} s, ${store.stage}`);
      // masked, in the way
      atBox(me, places.breaker);
      h.wait(0.1);
      h.press('interact');
      h.wait(BREAKER.noticeSec + 0.5);
      expect(store.crew.onErrand, 'on the way again');
      me.masked = true;
      me.health = 1e6;
      const goer = [near, far].find((n) => mode(store.crew, n.id) === 'investigate')!;
      atBox(me, places.breaker, 0.5);
      for (let t = 0; t < 15 && store.stage === 'quiet'; t += 0.1) h.wait(0.1);
      expect(goer.alert && !store.crew.onErrand && store.stage !== 'quiet', `a robber is a robber: ${JSON.stringify([goer.alert, store.stage])}`);
    },
  },
  {
    name: 'heist tricks (#798): a friend pushes the drill and trips the breaker, both games agree, and the crew server passes them on',
    run: () => room((add, run) => {
      const host = add('runner_aaaaa'), guest = add('runner_bbbbb');
      run(4);
      const of = (sim: GameSimulation) => sim.vaults.all.find((v) => v.id === 'lockup')!, places = of(host).store.places!;
      for (const sim of [host, guest]) Object.assign(sim.getLocalAgent(), { vehicleId: null, masked: true });
      const ask = (act: unknown) => (of(guest) as unknown as { ask(a: unknown): void }).ask(act);
      const calm = (sec: number, more = () => {}) => {
        for (let t = 0; t < sec; t += 0.1) {
          for (const sim of [host, guest]) { sim.getLocalAgent().health = 100; sim.getLocalAgent().pos = { ...places.walk.nodes.cage_front }; }
          more();
          run(0.1);
        }
      };
      of(host).store.restock();
      of(host).state.crew = [];
      of(host).store.dirty = true;
      calm(4);
      of(host).state.gate.jams = [];
      ask({ do: 'fitGate' });
      calm(0.5);
      calm(2, () => ask({ do: 'push', value: 1 }));
      const heats = [host, guest].map((sim) => of(sim).state.drill?.heat ?? 0);
      expect(heats[0] > 0.25 && Math.abs(heats[0] - heats[1]) < 0.12, `as hot for both: ${heats}`);
      // the friend drops out with [E] down: the host lets go for them
      calm(1.5);
      expect(!of(host).state.drill!.push && !of(guest).state.drill!.push, 'not left running hot');
      ask({ do: 'flip' });
      calm(0.5);
      expect(of(host).state.breaker?.off && of(guest).state.breaker?.off, 'tripped for both');
      for (const act of [{ do: 'push', value: 1 }, { do: 'flip' }]) {
        expect(validateClientMessage({ type: 'vault_act', heist: 'lockup', act }).ok && validateClientMessage({ type: 'store_act', act }).ok, `${act.do} passes the server`);
      }
    }),
  },
];

function lure(h: AgentHarness, id: VaultId): void {
  const g = robber(h, id, { masked: false }), { s, store, places } = g, { nodes } = places.walk, box = places.breaker;
  // one on this floor, one upstairs
  const [near, up] = (id === 'casino' ? ['cage_s', 'suite'] : ['squad_w', 'lockers_s']).map((node, i) => member(`${id}_guard_${i + 1}`, 'guard', nodes[node], 0));
  s.crew = [up, near];
  s.plan.keeper = null;
  for (let visit = 1; visit <= BREAKER.visits; visit++) {
    atBox(g.me, box);
    h.wait(0.1);
    expect(g.prompt().includes('Trip the breaker'), `${VAULTS[id].name}, visit ${visit}: ${g.prompt()}`);
    h.press('interact');
    expect(s.breaker?.off, 'tripped');
    h.press('interact');
    g.me.pos = { ...nodes.street };
    h.wait(BREAKER.noticeSec + 0.5);
    const going = s.crew.filter((n) => mode(store.crew, n.id) === 'investigate');
    expect(going.length === 1 && !s.crew.some((n) => n.alert), `one guard, suspecting nothing: ${JSON.stringify(s.crew.map((n) => [n.id, n.alert, mode(store.crew, n.id)]))}`);
    if (visit === 1) expect(going[0] === near, `the nearest: ${going[0].id}`);
    let sec = 0, busy = 0;
    while (s.breaker.off && sec < 60) {
      h.wait(0.1);
      sec += 0.1;
      expect(store.stage === 'quiet' && !going[0].alert, `never an alarm: ${store.stage}`);
      // at it, with their back to the room
      if (gap(going[0].pos, box) < 1.3 && Math.cos(going[0].yaw - box.yaw) < -0.9) busy += 0.1;
    }
    expect(!s.breaker.off && busy > BREAKER.resetSec - 1, `visit ${visit}: back on after ${sec.toFixed(1)} s, ${busy.toFixed(1)} s of it with their back turned`);
    h.wait(1);
    expect(mode(store.crew, going[0].id) !== 'investigate', 'and back on their round');
  }
  atBox(g.me, box);
  h.wait(0.1);
  expect(g.prompt().includes('locked the breaker'), `locked: ${g.prompt()}`);
  h.press('interact');
  expect(!s.breaker!.off, 'and it stays shut');
}
