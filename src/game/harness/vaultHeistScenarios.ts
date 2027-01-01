import { cutWires, disarmBox } from './alarmBox';
import { VAULT_BAGS } from '../../../server/vaultRank';
import { DRILL, VAULT, VAULTS, VAULT_IDS, WAYS_IN, type Spot, type VaultId } from '../data/vaultHeist';
import { jammerRates } from '../data/benchParts';
import type { UtilityToolId, Vec3 } from '../data/types';
import { bodyFits, AGENT_RADIUS } from '../sim/agentPhysics';
import { createEmptyPlayerInput } from '../sim/botAI';
import { buildSolidColliders, type SolidBox } from '../sim/math';
import { townHours } from '../sim/simClock';
import { GameSimulation } from '../sim/simulation';
import { member, path } from '../sim/storeCrew';
import { newVault, planFor, type VaultAct } from '../sim/vaultHeist';
import { CrewRoom } from '../../../server/crewRoom';
import type { ServerMessage } from '../../../server/types';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';

/** Robbing the Pierlight Casino's vault and the Old Town Precinct's evidence cage */
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const DT = 1 / 60;
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

export function robber(h: AgentHarness, id: VaultId, { guards = false, tools = [] as UtilityToolId[], masked = true, seed = 1, /** Hour of the day */ hour = 12, /** Shots do not bring you down: these tests are about the robbery, not about aim */ tough = false } = {}) {
  const { sim } = h, me = sim.getLocalAgent(), job = sim.vaults.all.find((v) => v.id === id)!, { store } = job, places = store.places!, { def } = store;
  const at = (hour: number) => { sim.townClock.timeSec = ((hour + 18) % 24) / 24 * sim.townClock.dayLengthSec; };
  at(hour);
  if (sim.getLocalVehicle()) h.press('enter_exit');
  me.slots = [null, null, null];
  me.masked = masked;
  for (const t of ['drill', 'cutters', 'jammer', 'lockpick', 'keycard'] as const) me.utilityBelt[t] = tools.includes(t);
  /** Another night, from its seed */
  const night = (n: number, people = guards) => {
    const s = store.state;
    store.state = { ...newVault(def, places, n, s.epoch, s.visit + 1, undefined, s.rev, sim.townClock.day), nextGrant: s.nextGrant };
    store.crew.reset();
    if (!people) store.state.crew = [];
    if (store.state.outer && job.vaultDoor) { // as the hour has it
      const { opens, shuts } = def.outer!, now = townHours(sim.townClock), day = now >= opens && now < shuts;
      store.state.outer.way = day ? 'open' : 'shut';
      job.vaultDoor.open = day ? 1 : 0;
    }
    if (job.gate) job.gate.open = 0;
  };
  night(seed);
  const face = (to: Vec3) => { me.yaw = Math.atan2(to.x - me.pos.x, to.z - me.pos.z); };
  /** Walks there along the building's own lines, through its real doors. False if something stops you. */
  const walk = (to: string, limit = 60): boolean => {
    const { nodes } = places.walk;
    const near = Object.keys(nodes).sort((a, b) => gap(nodes[a], me.pos) + Math.abs(nodes[a].y - me.pos.y) * 9 - gap(nodes[b], me.pos) - Math.abs(nodes[b].y - me.pos.y) * 9)[0];
    let sec = 0;
    for (const at of path(places, near, to)) {
      let stuck = 0;
      while (gap(nodes[at], me.pos) > (at === 'getaway' ? 3.5 : 0.3)) { // the van stands there
        if ((sec += DT) > limit || stuck > 5) return false;
        if (tough) me.health = 1e6;
        face(nodes[at]);
        const before = { ...me.pos };
        sim.step({ ...createEmptyPlayerInput(), throttle: 1 }, DT);
        stuck = gap(before, me.pos) < 0.005 ? stuck + DT : 0;
      }
    }
    return Math.abs(nodes[to].y - me.pos.y) < 0.3;
  };
  /** The last few steps to something: beside it on the side it faces, looking at it */
  const beside = (at: Spot, floor: number, back = 1.1) => {
    me.pos = { x: at.x + Math.sin(at.yaw) * back, y: floor, z: at.z + Math.cos(at.yaw) * back };
    me.vel = { x: 0, y: 0, z: 0 };
    face(at);
  };
  const hold = (sec: number) => {
    h.wait(DT, { interact: true, interactHeld: true });
    h.wait(sec, { interactHeld: true });
    h.wait(0.05);
  };
  const prompt = () => sim.getSnapshot().contextPrompt ?? '';
  const heard = (text: string) => sim.sandbox.eventLog.some((e) => e.text.includes(text));
  const bags = () => sim.items.filter((i) => i.heistLoot && !i.consumed);
  const inHand = () => bags().filter((i) => me.slots.includes(i.id)).length;
  const floorOf = (at: Spot) => (at.y > 4 ? 4.5 : 0);
  const atAlarm = () => beside(places.alarms[store.state.plan.alarm], floorOf(places.alarms[store.state.plan.alarm]), 0.9);
  const atGate = () => beside(places.locks.gate, 0, 1);
  const atOuter = () => beside(places.locks.outer!, 0, 1);
  const atRelease = () => beside(places.release!, 0, 0.9);
  const act = (a: VaultAct) => store.act(sim.roomSync.peerId, a);
  /** Without anybody to shoot at you */
  const alone = (sec: number) => { for (let t = 0; t < sec; t += 0.25) { store.state.crew = []; h.wait(0.25); } };
  const atBag = (i: number) => beside(store.shelf(i), 0, 1.2);
  /** Into a van at the getaway spot */
  const van = () => {
    const v = sim.vehicles.find((x) => x.archetype === 'van') ?? sim.vehicles[0];
    v.ownerId = me.id;
    v.isPersonalOwned = true;
    v.pos = { ...places.getaway };
    return v;
  };
  const stow = (v = van()) => {
    for (const it of bags()) if (me.slots.includes(it.id)) {
      me.slots[me.slots.indexOf(it.id)] = null;
      Object.assign(it, { holderId: null, inVehicleTrunkId: v.id });
      v.trunkSlots.push(it.id);
    }
    return v;
  };
  /** Home, with whatever is in your hands and the van: what it pays */
  const cashIn = () => {
    const before = sim.career.dirtyCash, home = sim.city.buildings.find((b) => b.id === sim.city.placements.hideout.siteId)!;
    const v = sim.vehicles.find((x) => x.trunkSlots.some((t) => bags().some((b) => b.id === t)));
    me.pos = { x: home.x, y: 0, z: home.z };
    if (v) {
      v.pos = { ...me.pos };
      me.vehicleId = v.id;
      v.driverId = me.id;
    }
    h.wait(0.5);
    if (v) { me.vehicleId = null; v.driverId = null; }
    return sim.career.dirtyCash - before;
  };
  return { h, sim, me, job, store, def, places, night, face, walk, beside, hold, prompt, heard, bags, inHand, atAlarm, atGate, atOuter, atRelease, act, alone, at, atBag, van, stow, cashIn, get s() { return store.state; } };
}
type Robber = ReturnType<typeof robber>;
const guard = (g: Robber, at: Vec3, yaw: number) => {
  const n = { ...member(`${g.def.id}_guard_1`, 'guard', at, yaw) };
  g.s.crew.push(n);
  return () => g.s.crew.find((x) => x.id === n.id)!;
};
/** A seed whose night is like this */
const seedWith = (id: VaultId, want: (plan: ReturnType<typeof planFor>) => boolean) => {
  for (let seed = 1; seed < 4000; seed++) if (want(planFor(VAULTS[id], seed))) return seed;
  throw new Error('no such night');
};
const sum = (id: VaultId) => VAULTS[id].loot.reduce((n, l) => n + l.value, 0);

export const vaultHeistScenarios: { name: string; run: (h: AgentHarness) => void }[] = VAULT_IDS.flatMap((id) => [
  {
    name: `vault heist, ${id}: the quiet way, on foot from the street to the money, pays 20% more for every bag`,
    run: (h: AgentHarness) => {
      const seed = seedWith(id, (p) => p.keeper !== null && p.chained === 'side');
      const g = robber(h, id, { masked: false, seed });
      const { nodes } = g.places.walk;
      g.me.pos = { ...nodes.street };
      const alarmAt = VAULTS[id].alarms[g.s.plan.alarm].node, upstairs = id === 'casino' ? 'suite' : 'sec_s';
      expect(g.walk(upstairs), `walk in off the street and up the stairs, stopped at ${JSON.stringify(g.me.pos)}`);
      expect(alarmAt && g.sim.getSnapshot().heistStep?.main.includes('who has the bar door key'), `the card says what to look for: ${g.sim.getSnapshot().heistStep?.main}`);
      const keeper = member(g.s.plan.keeper!, 'guard', nodes[upstairs], 0);
      g.s.crew = [keeper];
      g.me.pos = { ...nodes[upstairs], z: nodes[upstairs].z - 1.2 };
      g.face(keeper.pos);
      expect(g.prompt().includes('lift the bar door key'), `the key, without a mask: ${g.prompt()}`);
      g.hold(VAULT.liftSec + 0.1);
      expect(g.s.key && !g.store.robbed, 'you have the key, and nothing has been robbed yet');
      g.s.crew = [];
      g.atAlarm();
      expect(g.prompt().includes('mask'), `the wires need a mask: ${g.prompt()}`);
      g.me.masked = true;
      expect(g.prompt().includes('no Wire Cutters'), `no cutters, so by hand: ${g.prompt()}`);
      disarmBox(h, g.store);
      expect(g.s.alarm.cut, 'then the alarm is cut');
      const front = id === 'casino' ? 'vault_gate' : 'cage_front';
      g.me.pos = { ...nodes[upstairs] };
      expect(g.walk(front), `through the ${id === 'casino' ? 'open vault door to the bars' : 'squad room'}, stopped at ${JSON.stringify(g.me.pos)}`);
      g.atGate();
      expect(g.prompt().includes('unlock the bar door'), g.prompt());
      g.hold(VAULT.openSec + 0.1);
      expect(g.s.gate.open, 'the key opens the bar door');
      h.wait(3);
      expect(g.job.gate!.open > 0.98, `it slides right open: ${g.job.gate!.open}`);
      const v = g.van(), out = id === 'casino' ? 'vault_m' : 'cage';
      for (let i = 0; i < g.def.loot.length; i++) {
        expect(g.walk(out), `trip ${i + 1}: into the vault, stopped at ${JSON.stringify(g.me.pos)}`);
        g.atBag(i);
        expect(g.prompt().includes(g.def.loot[i].name), `${g.def.loot[i].name}: ${g.prompt()}`);
        g.hold((g.def.loot[i].heavy ? VAULT.heavySec : VAULT.lightSec) + 0.1);
        expect(g.inHand() === 1, 'one bag fills your hands');
        g.atBag((i + 1) % g.def.loot.length);
        if (i < g.def.loot.length - 1) expect(g.prompt().includes('hands are full'), `no second one: ${g.prompt()}`);
        g.me.pos = { ...nodes[out] };
        expect(g.walk('getaway'), `trip ${i + 1}: out to the yard, stopped at ${JSON.stringify(g.me.pos)}`);
        g.stow(v);
      }
      expect(!g.store.rang && g.heard('Clean so far') === false, 'no bell');
      const paid = g.cashIn();
      expect(paid === Math.round(sum(id) * 1.2), `a clean full clear pays ${sum(id) * 1.2}: ${paid}`);
      expect(g.heard('QUIET RUN'), 'and says so');
    },
  },
  {
    name: `vault heist, ${id}: the loud way, with a drill, guards and officers, still pays for one bag`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['drill'], guards: true, tough: true, seed: seedWith(id, (p) => p.chained === 'roof') });
      g.me.pos = { ...g.places.walk.nodes.street };
      const alive = () => { g.me.health = 1e6; g.sim.career.bustedTimer = 0; };
      const go = (to: string) => { for (let i = 0; i < 4; i++) { alive(); if (g.walk(to)) return true; } return false; };
      expect(go(id === 'casino' ? 'count' : 'cage_front'), `in through the front, stopped at ${JSON.stringify(g.me.pos)}`);
      g.store.warn();
      let jams = 0;
      /** Drills one door open, whoever comes */
      const drill = (at: () => void, done: () => boolean) => {
        for (let t = 0; t < 260 && !done(); t += 0.5) {
          alive();
          for (const n of g.s.crew) if (gap(n.pos, g.me.pos) < 6 && !n.pose) g.act({ do: 'hurt', npc: n.id, value: 60 });
          if (g.s.drill?.jammed) { jams++; at(); g.hold(VAULT.fixSec + 0.1); } else if (!g.s.drill) { at(); g.hold(VAULT.fitSec + 0.1); } else h.wait(0.5);
        }
      };
      for (let t = 0; t < 14 && !g.store.ringing; t += 0.5) { alive(); h.wait(0.5); }
      h.wait(1);
      if (id === 'casino') {
        expect(g.store.outerShut && g.s.outer!.slam !== null && g.job.vaultDoor!.open === 0, `the bell slams the vault door: ${JSON.stringify(g.s.outer)} ${g.job.vaultDoor!.open}`);
        drill(g.atOuter, () => g.s.outer!.way === 'open');
        expect(g.s.outer!.broken, `drilled through: ${JSON.stringify(g.s.outer)}`);
        h.wait(3);
      }
      drill(g.atGate, () => g.s.gate.open);
      expect(g.s.gate.open && jams >= (id === 'casino' ? 2 : 1), `drilled open: ${g.s.gate.drilled} s, ${jams} jams`);
      expect(g.store.rang && g.store.robbed, 'with the bell going');
      g.s.crew = [];
      h.wait(3);
      const i = g.def.loot.findIndex((l) => l.best);
      g.atBag(i);
      g.hold(VAULT.heavySec + 0.1);
      expect(g.inHand() === 1, `the best prize: ${g.prompt()}`);
      expect(g.sim.vaults.pace(g.me) === VAULT.heavyPace, 'it slows you down');
      g.me.pos = { ...g.places.walk.nodes[id === 'casino' ? 'vault_in' : 'cage_in'] };
      alive();
      expect(go('getaway'), `out to the yard, stopped at ${JSON.stringify(g.me.pos)}`);
      const paid = g.cashIn();
      expect(paid === g.def.loot[i].value, `loud pays the bag's own value: ${paid}`);
      expect(!g.heard('QUIET RUN'), 'with no clean bonus');
    },
  },
  {
    name: `vault heist, ${id}: every piece that can move does, no two nights running are alike, and every night can be done`,
    run: (h: AgentHarness) => {
      const def = VAULTS[id], seen = { keeper: new Set(), alarm: new Set(), chained: new Set(), round: new Set(), best: new Set(), start: new Set() };
      const best = def.loot.findIndex((l) => l.best);
      let last = planFor(def, 0), off = 0;
      for (let seed = 1; seed < 600; seed++) {
        const p = planFor(def, seed * 7919, last);
        expect(p.keeper !== null || last.keeper !== null, 'the key guard is never off two days running');
        off += p.keeper === null ? 1 : 0;
        expect(new Set(p.shelves).size === def.loot.length, 'one bag to a shelf');
        seen.keeper.add(p.keeper); seen.alarm.add(p.alarm); seen.chained.add(p.chained); seen.round.add(p.round); seen.best.add(p.shelves[best]);
        last = p;
      }
      expect(off > 100 && off < 300 && seen.keeper.size === 3 && seen.alarm.size === 2 && seen.chained.size === 3 && seen.round.size === def.rounds.length && seen.best.size === def.shelves,
        `everything comes up: ${JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.size])))}`);
      expect(planFor(def, 5).shelves.join() === planFor(def, 5).shelves.join(), 'the same seed is the same night');
      const g = robber(h, id, { guards: true });
      const nights = new Set<string>();
      for (let seed = 1; seed < 300 && nights.size < 18; seed++) {
        const p = planFor(def, seed), key = `${p.keeper}${p.alarm}${p.chained}`;
        if (nights.has(key)) continue;
        nights.add(key);
        g.night(seed, true);
        const { s } = g;
        if (p.keeper) {
          const n = s.crew.find((c) => c.id === p.keeper)!;
          expect(n.name === def.keyGuard && n.keys && s.crew.filter((c) => c.keys).length === 1, `${key}: the one with the key is told from the other`);
          n.pose = 'tied';
          g.me.pos = { x: n.pos.x, y: n.pos.y, z: n.pos.z + 0.8 };
          g.face(n.pos);
          g.hold(VAULT.liftSec + 0.1);
          expect(s.key, `${key}: the key can be had, prompt ${g.prompt()}`);
        } else expect(s.crew.every((c) => !c.keys), `${key}: off duty, nobody has it`);
        s.crew = [];
        g.atAlarm();
        disarmBox(h, g.store);
        expect(s.alarm.cut, `${key}: the alarm can be cut, prompt ${g.prompt()}`);
        g.atGate();
        if (p.keeper) g.hold(VAULT.openSec + 0.1);
        else {
          expect(g.prompt().includes('Locked bar door'), `${key}: no key, no drill: ${g.prompt()}`);
          g.me.utilityBelt.drill = true;
          g.hold(VAULT.fitSec + 0.1);
          expect(s.drill?.on === 'gate', `${key}: the drill goes on it: ${g.prompt()}`);
          Object.assign(s.gate, { drilled: DRILL.gate.sec - 0.1, jams: [] });
          h.wait(0.3);
          g.me.utilityBelt.drill = false;
        }
        expect(s.gate.open, `${key}: the bar door opens`);
        h.wait(2.8);
        g.def.loot.forEach((loot, i) => {
          g.atBag(i);
          g.hold((loot.heavy ? VAULT.heavySec : VAULT.lightSec) + 0.1);
          expect(s.taken[i] && g.inHand() === 1, `${key}: ${loot.name} on shelf ${p.shelves[i]}, prompt ${g.prompt()}`);
          for (const b of g.bags()) b.consumed = true;
          g.me.slots = [null, null, null];
        });
      }
      expect(nights.size === 3 * 2 * 3, `all the nights: ${nights.size}`);
    },
  },
  {
    name: `vault heist, ${id}: the chained way in is never the front, lets everyone out, and gives to cutters or the bell`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['cutters'] });
      const { nodes } = g.places.walk, yard = id === 'casino' ? 'service' : 'back_in';
      const ways = { front: ['street', id === 'casino' ? 'lobby' : 'lobby'], side: ['side_out', 'side_in'], back: ['yard_s', yard] } as Record<string, [string, string]>;
      const go = (from: string, to: string) => { g.me.pos = { ...nodes[from] }; g.me.vel = { x: 0, y: 0, z: 0 }; h.wait(1.2); return g.walk(to, 8); };
      const roof = g.places.chains.roof;
      const drop = () => {
        const entry = g.sim.city.sites.find((x) => x.id === g.def.buildingId)!.nodes.roof_entry;
        g.me.pos = { x: entry.x, y: entry.baseY!, z: entry.z };
        g.me.vel = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 260; i++) { g.face(roof); g.sim.step({ ...createEmptyPlayerInput(), throttle: gap(roof, g.me.pos) > 0.3 ? 1 : 0, jump: i % 50 === 20 }, DT); }
        return g.me.pos.y < 6;
      };
      for (const chained of WAYS_IN) {
        // Scout the entrances in plain sight, masking only for the cut (#801).
        g.me.masked = false;
        g.night(seedWith(id, (p) => p.chained === chained));
        for (const [way, [out, inside]] of Object.entries(ways)) {
          const open = go(out, inside);
          expect(open === (way !== chained), `chained ${chained}: in by the ${way} ${open}`);
        }
        expect(drop() === (chained !== 'roof'), `chained ${chained}: in by the roof`);
        g.me.masked = true;
        // it says why, and what helps
        const at = g.places.chains[chained];
        if (chained === 'roof') { const e = g.sim.city.sites.find((x) => x.id === g.def.buildingId)!.nodes.roof_entry; g.me.pos = { x: e.x, y: e.baseY!, z: e.z }; g.face(at); } else g.beside(at, 0, 1.2);
        expect(g.prompt().includes('cut the chain'), `the prompt: ${g.prompt()}`);
        g.me.utilityBelt.cutters = false;
        expect(g.prompt().includes('is chained shut'), `and without cutters: ${g.prompt()}`);
        g.me.utilityBelt.cutters = true;
        g.hold(VAULT.chainSec + 0.1);
        expect(g.s.chainOff, 'cutters take it off');
        g.me.masked = false;
        expect(chained === 'roof' ? drop() : go(...ways[chained]), `then the ${chained} is open`);
        // out through it with the chain on
        if (chained !== 'roof') {
          g.night(seedWith(id, (p) => p.chained === chained));
          expect(go(ways[chained][1], ways[chained][0]), `nobody is shut in by the ${chained} door`);
        }
        g.night(seedWith(id, (p) => p.chained === chained));
        g.store.warn();
        h.wait(VAULT.warningSec + 0.5);
        expect(g.store.ringing && g.s.chainOff, 'the bell throws it open');
        g.s.crew = [];
      }
    },
  },
  {
    name: `vault heist, ${id}: seen, the alarm warns, and the wires can still be cut in time`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['cutters'] });
      g.atAlarm();
      g.store.warn();
      h.wait(1);
      expect(g.sim.getSnapshot().heistTimer?.label === 'ALARM IN', 'the countdown shows');
      disarmBox(h, g.store);
      expect(g.s.alarm.cut && g.store.stage === 'quiet', 'cut in time');
      h.wait(15);
      expect(!g.store.rang, 'no bell');
      g.store.warn();
      expect(g.store.stage === 'quiet', 'and nothing sets it off again');
      g.night(3);
      g.me.utilityBelt.jammer = true;
      g.store.warn();
      h.wait(1.1, { jam: true });
      h.wait(VAULT.warningSec + 5);
      expect(!g.store.rang && g.s.alarm.jams === 1, 'a jammer buys time');
      h.wait(jammerRates().holdSec);
      expect(g.store.rang, 'but not for ever');
      g.s.alarm.jam = null;
      g.atAlarm();
      expect(g.prompt().includes('Too late'), g.prompt());
    },
  },
  {
    name: `vault heist, ${id}: plan B keeps the key, the drilling and the bags`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { tools: ['drill'] });
      // the drilling so far counts when the police pull the drill off
      g.act({ do: 'fitGate' });
      h.wait(6);
      const { drilled } = g.s.gate;
      g.store.finish('drill');
      g.store.warn();
      g.alone(VAULT.warningSec + 0.2);
      expect(g.store.ringing && Math.abs(g.s.gate.drilled - drilled) < 0.05 && drilled > 5, `drilled ${drilled} s, still ${g.s.gate.drilled}`);
      // and so does the key
      g.s.key = true;
      g.atGate();
      g.hold(VAULT.openSec + 0.1);
      expect(g.s.gate.open, `the key still opens it: ${g.prompt()}`);
      g.alone(3);
      g.atBag(0);
      const ring = () => g.sim.holdView();
      h.wait(DT, { interact: true, interactHeld: true });
      h.wait(0.7, { interactHeld: true });
      const view = ring();
      expect(view && view.part > 0.4 && view.part < 0.6 && view.label.startsWith('TAKE'), `the ring fills while you bag: ${JSON.stringify(view)}`);
      h.wait(1.5, { interactHeld: true });
      expect(g.inHand() === 1 && ring() === null, 'a bag');
      // a gate left open can't shut anybody in
      const deep = g.places.walk.nodes[id === 'casino' ? 'vault_s' : 'cage'];
      g.s.gate.open = false;
      g.me.pos = { ...deep };
      g.alone(5);
      expect(g.job.gate!.open < 0.05, 'shut again');
      g.s.crew = [];
      expect(g.walk(id === 'casino' ? 'vault_gate' : 'cage_front', 25), `the bar door opens from inside, stopped at ${JSON.stringify(g.me.pos)}`);
    },
  },
  {
    name: `vault heist, ${id}: guards walk every round without crossing walls or furniture, and pause`,
    run: (h: AgentHarness) => {
      const g = robber(h, id, { guards: true, masked: false });
      g.me.pos = { x: g.places.center.x, y: 0, z: g.places.bounds.maxZ + 30 }; // near enough to see them, out of their way
      const solids = buildSolidColliders(g.sim.city);
      for (let round = 0; round < g.def.rounds.length; round += 5) {
        g.night(seedWith(id, (p) => p.round === round), true);
        const been = g.s.crew.map(() => new Set<string>());
        let still = 0;
        for (let t = 0; t < 110 * 4; t++) {
          h.wait(0.25);
          g.s.crew.forEach((n, i) => {
            expect(!n.pose && !n.alert, 'nothing bothers them');
            expect(bodyFits(n.pos, AGENT_RADIUS - 0.06, near(solids, n.pos)), `round ${round}: ${n.id} stands in something at ${JSON.stringify(n.pos)}`);
            if (n.speed < 0.05) still++;
            for (const [k, at] of Object.entries(g.places.walk.nodes)) if (gap(at, n.pos) < 0.7 && Math.abs(at.y - n.pos.y) < 0.6) been[i].add(k);
          });
        }
        g.def.rounds[round].forEach((stops, i) => {
          const missed = stops.filter((x) => !been[i].has(x));
          expect(missed.length <= 1, `round ${round}, guard ${i + 1} never got to ${missed}`);
        });
        expect(still > 20, 'and they stop now and then');
      }
    },
  },
  {
    name: `vault heist, ${id}: it closes when you leave, pays each bag once, and reopens as another night`,
    run: (h: AgentHarness) => {
      const g = robber(h, id);
      const ask = (act: VaultAct) => g.store.act(g.sim.roomSync.peerId, act);
      g.s.key = true;
      ask({ do: 'open' });
      ask({ do: 'take', i: 0 });
      ask({ do: 'take', i: 0 });
      g.atGate();
      h.wait(0.2);
      expect(g.bags().length === 1, `a bag is taken once: ${g.bags().length}`);
      const [bag] = g.bags();
      // set down in the building it is everyone's; a copy from an older save goes
      const copy = structuredClone(bag);
      h.press('drop');
      h.wait(1);
      expect(g.s.bags.length === 1 && !g.bags().length, `set down for everyone: ${g.s.bags.length}`);
      g.sim.items.push(Object.assign(copy, { id: 'copy', holderId: null, inVehicleTrunkId: null }));
      h.wait(0.2);
      expect(!g.bags().length && g.s.bags.length === 1, 'a copy of it does not count');
      expect(!ask({ do: 'drop', i: 0, pos: { ...g.me.pos } }) && !ask({ do: 'drop', i: 1, pos: { ...g.me.pos } }), 'nor does a bag nobody took');
      g.me.pos = { ...g.s.bags[0].pos, y: 0, z: g.s.bags[0].pos.z - 0.8 };
      g.face(g.s.bags[0].pos);
      h.press('interact');
      h.wait(0.2);
      expect(g.inHand() === 0, 'not at a tap');
      g.hold(VAULT.looseSec + 0.1);
      expect(g.inHand() === 1 && !g.s.bags.length, `picked up again: ${g.prompt()}`);
      const again = structuredClone(g.bags()[0]);
      expect(g.cashIn() === g.def.loot[0].value * 1.2, 'one bag, clean');
      again.id = 'again';
      g.sim.items.push(Object.assign(again, { holderId: g.me.id, inVehicleTrunkId: null }));
      g.me.slots[0] = 'again';
      h.wait(0.5);
      expect(g.sim.career.dirtyCash % 1 === 0 && g.heard('already cashed'), 'and never twice');
      h.wait(VAULT.emptySec);
      expect(g.s.closed > 0 && !g.s.gate.open && !(g.s.outer && !g.store.outerShut), `it closes a minute after you left: ${g.s.empty}`);
      const { nodes } = g.places.walk;
      g.me.pos = { ...nodes.street };
      expect(!g.walk('lobby', 6), 'the doors are locked');
      expect(g.sim.getSnapshot().heistStep === null || g.sim.getSnapshot().heistStep!.main.includes('Closed'), 'and the card says so');
      g.me.pos = { ...nodes.lobby };
      expect(g.walk('street', 12), 'but let you out');
      const { visit } = g.s;
      g.s.closed = 0.5;
      h.wait(1);
      expect(g.s.closed === 0 && g.s.visit === visit + 1 && !g.s.key && !g.s.gate.open && !g.s.outer?.broken && g.s.taken.every((t) => !t) && g.s.crew.length === 2, 'another night, fully stocked');
    },
  },
]);

/** Several games in one room, over a test line */
export function room(play: (add: (peer: string) => GameSimulation, run: (sec: number) => void, all: GameSimulation[]) => void): void {
  const original = globalThis.BroadcastChannel;
  const open = new Set<{ onmessage: ((e: { data: unknown }) => void) | null }>();
  class TestChannel {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor() { open.add(this); }
    postMessage(data: unknown) { for (const other of [...open]) if (other !== this) other.onmessage?.({ data: structuredClone(data) }); }
    close() { open.delete(this); }
  }
  globalThis.BroadcastChannel = TestChannel as unknown as typeof BroadcastChannel;
  const all: GameSimulation[] = [];
  const add = (peer: string) => {
    const sim = new GameSimulation('vault-room', undefined, undefined, undefined, undefined, all.length + 7);
    (sim.roomSync as unknown as { peerId: string }).peerId = peer;
    all.push(sim);
    return sim;
  };
  try {
    play(add, (sec) => { for (let i = 0; i < sec * 60; i++) for (const sim of all) sim.step(createEmptyPlayerInput(), DT); }, all);
  } finally {
    for (const sim of all) sim.dispose();
    globalThis.BroadcastChannel = original;
  }
}
const near = (solids: SolidBox[], p: Vec3) => solids.filter((s) => p.x > s.minX - 2 && p.x < s.maxX + 2 && p.z > s.minZ - 2 && p.z < s.maxZ + 2);

vaultHeistScenarios.push(
  {
    name: 'vault heist: a visitor in the staff rooms is told off, then walked out, never shot at; a mask is another matter',
    run: (h) => {
      const g = robber(h, 'casino', { masked: false });
      const { nodes } = g.places.walk;
      const him = guard(g, nodes.cage_s, 0);
      g.me.pos = { ...nodes.floor_nw };
      h.wait(3);
      expect(!g.heard('Staff only'), 'the casino floor is for everyone');
      g.me.pos = { ...nodes.count_e };
      him().yaw = -Math.PI / 2;
      g.store.crew.reset();
      h.wait(1);
      expect(g.heard('Staff only'), 'told off in the count room');
      for (let i = 0; i < 12 && g.store.offLimits(g.me.pos); i++) h.wait(1);
      expect(!g.store.offLimits(g.me.pos) && gap(g.me.pos, g.places.shownOut) < 1, 'walked back out front');
      expect(g.me.health === 100 && g.store.stage === 'quiet' && him().shots === 0, 'unhurt, and no alarm');
      g.me.masked = true;
      g.me.pos = { ...nodes.cage_n };
      h.wait(4);
      expect(g.store.stage !== 'quiet' && him().shots > 0, 'in a mask they shoot, and the alarm warns');
    },
  },
  {
    name: 'vault heist: the bar door key is lifted off its guard from behind, or taken from one who is tied up',
    run: (h) => {
      const g = robber(h, 'lockup', { masked: false, seed: seedWith('lockup', (p) => p.keeper === 'lockup_guard_1') });
      const at = g.places.walk.nodes.lobby;
      const him = guard(g, at, 0);
      const stand = (side: number) => { him().pos = { ...at }; him().yaw = 0; g.store.crew.reset(); g.me.pos = { ...at, z: at.z + side }; g.face(at); };
      stand(1.3);
      expect(!g.prompt().includes('bar door key'), `not to their face: ${g.prompt()}`);
      stand(-1.3);
      expect(g.prompt().includes('lift the bar door key'), `from behind: ${g.prompt()}`);
      g.hold(VAULT.liftSec + 0.1);
      expect(g.s.key && g.store.stage === 'quiet', 'yours, and nobody noticed');
      g.s.key = false;
      him().pose = 'tied';
      g.me.pos = { ...at, z: at.z + 1.3 };
      g.face(at);
      expect(g.prompt().includes('off their belt'), g.prompt());
    },
  },
  {
    name: 'vault heist: the card on screen helps outside too, and speaks of the nearest place',
    run: (h) => {
      const { sim } = h, me = sim.getLocalAgent(), step = () => sim.getSnapshot().heistStep;
      const [casino, lockup] = ['casino', 'lockup'].map((id) => sim.vaults.all.find((v) => v.id === id)!);
      me.vehicleId = null;
      for (const v of [casino, lockup]) {
        v.state.crew = [];
        v.state.chainOff = false;
        v.state.plan.chained = 'back';
        const at = v.store.places!.chains.back;
        me.pos = { x: at.x + Math.sin(at.yaw) * 2, y: at.y, z: at.z + Math.cos(at.yaw) * 2 };
        expect(step()?.title === v.store.def.name.toUpperCase() && step()!.main.includes('chained'), `${v.id}: a chained door says so: ${step()?.main}`);
        me.pos = { ...v.store.places!.walk.nodes.street };
        expect(step() === null, `${v.id}: nothing to say in the street before a robbery`);
      }
      Object.assign(casino.state.outer!, { way: 'shut', slam: 1, called: true });
      me.utilityBelt.drill = true;
      me.pos = { ...casino.store.places!.center };
      expect(step()?.main.includes('Drill') && !step()!.sub, `a drill in your belt is ready to use: ${step()?.sub}`);
      lockup.state.drill = { by: sim.roomSync.peerId, on: 'gate', jammed: false };
      expect(step()!.sub.includes('at work on another'), `and one that runs elsewhere is not: ${step()!.sub}`);
      lockup.state.drill = null;
      for (const v of [casino, lockup]) v.state.taken[0] = true;
      for (const v of [casino, lockup]) {
        me.pos = { ...v.store.places!.walk.nodes.street };
        expect(step()?.title === v.store.def.name.toUpperCase() && step()!.sub.includes('4 bags'), `${v.id}: the nearest robbery is the one spoken of: ${step()?.title}`);
      }
    },
  },
  {
    name: 'vault heist: guards know an open bar door or a running drill when they come near it',
    run: (h) => {
      for (const what of ['open', 'drill'] as const) {
        const g = robber(h, 'casino');
        const him = guard(g, g.places.walk.nodes.vault_gate, 0);
        g.me.pos = { ...g.places.walk.nodes.yard };
        if (what === 'open') g.s.gate.open = true;
        else g.s.drill = { by: 'x', on: 'gate', jammed: false };
        h.wait(0.5);
        expect(g.store.stage === 'alarm_delay' && g.s.alarm.why === (what === 'open' ? 'door' : 'drill'), `${what}: ${g.store.stage} ${him().alert}`);
      }
    },
  },
  {
    name: 'vault heist: officers come in waves of 2, 3 and 4, seize loose bags and pull the drill, then it closes',
    run: (h) => {
      const g = robber(h, 'casino');
      g.store.warn();
      h.wait(VAULT.warningSec + 0.2);
      const sizes: number[] = [];
      g.me.pos = { ...g.places.walk.nodes.suite };
      for (let t = 0; t < 160 && sizes.length < 4; t++) {
        h.wait(1);
        g.me.health = 100;
        g.sim.career.bustedTimer = 0;
        const up = g.s.crew.filter((n) => n.role === 'officer' && !n.pose);
        if (up.length) { sizes.push(up.length); for (const n of up) n.pose = 'down'; }
      }
      expect(sizes.join() === '2,3,4,4', `waves of ${sizes}`);
      g.night(9);
      g.store.warn();
      h.wait(VAULT.warningSec + 0.2);
      g.s.taken[0] = true;
      g.s.taken[1] = true;
      g.store.act('x', { do: 'drop', i: 0, pos: { ...g.places.walk.nodes.aisle_m } });
      g.store.act('x', { do: 'drop', i: 1, pos: { ...g.places.walk.nodes.yard } });
      g.store.act('x', { do: 'fitOuter' });
      expect(g.s.drill, 'the slammed door takes a drill');
      g.me.pos = { ...g.places.walk.nodes.street, x: g.places.walk.nodes.street.x + 12, z: g.places.walk.nodes.street.z + 40 }; // synthetic fixture
      g.me.masked = false;
      for (let t = 0; t < 170 && !g.s.closed; t++) h.wait(1);
      expect(!g.s.drill && !g.s.bags.length && g.s.closed > 0, `cleared up and shut: drill ${g.s.drill}, bags ${g.s.bags.length}, closed ${g.s.closed}`);
    },
  },
  {
    name: 'vault heist: the clean bonus ends for every bag not yet cashed in when the bell rings',
    run: (h) => {
      const g = robber(h, 'casino');
      g.s.taken[0] = true;
      g.store.grant(g.sim.roomSync.peerId, { kind: 'loot', value: 0 });
      h.wait(0.2);
      g.me.pos = { ...g.places.walk.nodes.lane, z: g.places.walk.nodes.lane.z - 8 };
      h.wait(0.3);
      expect(g.heard('Clean so far'), 'you are told what silence is worth');
      g.store.warn();
      h.wait(VAULT.warningSec + 0.3);
      expect(g.cashIn() === g.def.loot[0].value, 'the bell rang before it was cashed in');
    },
  },
  {
    name: 'vault heist: a reload in the middle keeps the key, the doors, the drill, the release and the bags honest',
    run: () => {
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), mem = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k),
      } });
      try {
        const load = () => new GameSimulation('vault-reload');
        const wait = (sim: GameSimulation, sec: number) => { for (let i = 0; i < sec * 60; i++) sim.step(createEmptyPlayerInput(), DT); };
        for (const id of VAULT_IDS) {
          const of = (sim: GameSimulation) => sim.vaults.all.find((v) => v.id === id)!;
          const a = load(), { store } = of(a);
          store.state.crew = [];
          store.state.empty = -500;
          store.state.key = true;
          store.act('x', { do: 'open' });
          store.act('x', { do: 'take', i: 2 });
          cutWires(store, (a) => store.act('x', a));
          wait(a, 1);
          const before = structuredClone(of(a).state);
          const b = load();
          wait(b, 0.3);
          const s = of(b).state;
          expect(s.key && s.gate.open && s.taken.join() === before.taken.join() && s.alarm.cut && JSON.stringify(s.plan) === JSON.stringify(before.plan) && s.epoch === before.epoch, `${id}: the same night goes on`);
          expect(!of(b).store.act('x', { do: 'take', i: 2 }), 'a bag that is gone stays gone');
          s.gate = { open: false, drilled: 20, jams: [] };
          of(b).store.act(b.roomSync.peerId, { do: 'fitGate' });
          wait(b, 1);
          const c = load();
          wait(c, 0.2);
          expect(c.getSnapshot().drillOut && of(c).state.gate.drilled > 20 && of(c).state.drill?.on === 'gate', `your drill is still at it: ${of(c).state.gate.drilled}`);
          of(c).store.finish('drill');
          if (of(c).state.outer) { // slammed, with the release pulled: neither starts over
            const inside = { ...of(c).store.places!.walk.nodes.vault_gate }, me = c.getLocalAgent();
            of(c).state.empty = -500;
            me.vehicleId = null;
            me.pos = { ...inside };
            Object.assign(of(c).state.outer!, { way: 'shut', called: true, slam: 0 });
            of(c).store.act(c.roomSync.peerId, { do: 'release' });
            wait(c, 6);
            const d = load();
            wait(d, 0.1);
            const { outer } = of(d).state;
            expect(outer!.way === 'shut' && outer!.release! > 2.5 && outer!.slam! > 2.5 && of(d).vaultDoor!.open === 0, `the release goes on where it was: ${JSON.stringify(outer)}`);
            d.getLocalAgent().vehicleId = null;
            d.getLocalAgent().pos = { ...inside };
            wait(d, VAULT.releaseSec - 2);
            expect(of(d).state.outer!.way === 'ajar', 'and lets you out');
            const e = load();
            wait(e, 0.1);
            expect(of(e).state.outer!.way === 'ajar' && Math.abs(of(e).vaultDoor!.open - 0.6) < 0.01 && of(e).state.gate.drilled > 20, 'and it stays open a gap');
            Object.assign(of(c).state.outer!, { release: null });
          }
          of(c).state.closed = 300;
          wait(c, 1);
          expect(of(load()).state.closed > 290, 'and shut stays shut');
        }
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    },
  },
  {
    name: 'vault heist: a guest and the host share one robbery, never the same bag, and a newcomer is told',
    run: () => room((add, run, all) => {
      const host = add('runner_aaaaa'), guest = add('runner_bbbbb');
      run(4);
      for (const id of VAULT_IDS) {
        const of = (sim: GameSimulation) => sim.vaults.all.find((v) => v.id === id)!;
        const ask = (sim: GameSimulation, act: VaultAct) => (of(sim) as unknown as { ask(a: VaultAct): void }).ask(act);
        const bagsOf = (sim: GameSimulation) => sim.items.filter((i) => i.heistLoot?.heist === id && !i.consumed);
        of(host).state.crew = [];
        expect(of(host).state.epoch === of(guest).state.epoch && of(host).state.seed === of(guest).state.seed, `${id}: the same night for both`);
        cutWires(of(guest).store, (a) => ask(guest, a));
        of(host).state.key = true;
        ask(guest, { do: 'open' });
        run(0.3);
        expect(of(guest).state.gate.open && of(host).state.gate.open, 'a guest opens the door for everyone');
        ask(host, { do: 'take', i: 1 });
        ask(guest, { do: 'take', i: 1 });
        ask(guest, { do: 'take', i: 0 });
        run(0.3);
        expect(bagsOf(host).length === 1 && bagsOf(guest).length === 1 && bagsOf(guest)[0].heistLoot!.loot === 0, `one each: ${bagsOf(host).length}, ${bagsOf(guest).length}`);
        // the guest sets theirs down and both reach for it
        const [bag] = bagsOf(guest), me = guest.getLocalAgent(), spot = of(guest).store.places!.walk.nodes.yard;
        me.slots = [null, null, null];
        Object.assign(bag, { holderId: null, inVehicleTrunkId: null, grounded: true, pos: { ...spot } });
        run(0.3);
        expect(of(host).state.bags.length === 1 && !bagsOf(guest).length, 'set down in the yard it is everyone\'s');
        const { id: loose } = of(host).state.bags[0];
        ask(guest, { do: 'bag', i: loose });
        ask(host, { do: 'bag', i: loose });
        run(0.3);
        expect(bagsOf(host).length + bagsOf(guest).length === 2, `still two bags in all: ${bagsOf(host).length} and ${bagsOf(guest).length}`);
        expect(!of(host).state.bags.length && !of(guest).state.bags.length, 'and none on the ground');
      }
      // whoever comes late takes the room's night, even one who robbed the place alone before, and even as the new host
      for (const peer of ['runner_ccccc', 'runner_a0000']) {
        const before = host.vaults.states().map((s) => s.epoch);
        const late = add(peer);
        late.vaults.states()[0].taken = [true, true, true, true, false];
        run(1);
        for (const sim of all) sim.vaults.all.forEach((v, i) => expect(v.state.epoch === before[i] && v.state.gate.open && v.state.taken.filter(Boolean).length === 2, `${v.id}: ${sim.roomSync.peerId} after ${peer} joined`));
      }
    }),
  },
  {
    name: 'vault heist: the crew server keeps the newest state of each, passes it on and turns bad messages away',
    run: (h) => {
      const state = JSON.parse(JSON.stringify(h.sim.vaults.states()[0])), other = JSON.parse(JSON.stringify(h.sim.vaults.states()[1]));
      const ok = (m: unknown) => validateClientMessage(m).ok;
      expect(ok({ type: 'vault', state }) && ok({ type: 'vault', state: other, forPeer: 'runner_a' }), 'a real state passes');
      expect(!ok({ type: 'vault', state: { ...state, id: 'bank' } }) && !ok({ type: 'vault', state: { ...state, taken: [] } }) && !ok({ type: 'vault', state: { ...state, bags: 'x'.repeat(20_000) } }), 'others do not');
      expect(ok({ type: 'vault_act', heist: 'casino', act: { do: 'take', i: 2 } }) && !ok({ type: 'vault_act', heist: 'bank', act: { do: 'take', i: 2 } }) && !ok({ type: 'vault_act', heist: 'casino', act: { do: 'smash', i: 2 } }), 'nor do unknown jobs');
      for (const act of ['fitOuter', 'fitGate', 'release', 'called', 'open']) expect(ok({ type: 'vault_act', heist: 'casino', act: { do: act } }), `${act} passes`);
      for (const bad of [{ gate: null }, { outer: { way: 'open' } }, { outer: { ...state.outer, way: 'melted' } }, { drill: { by: 'x', on: 'roof', jammed: false } }]) expect(!ok({ type: 'vault', state: { ...state, ...bad } }), `doors no game knows are turned away: ${JSON.stringify(bad)}`);
      const client = (sessionId: string) => ({ sessionId, sent: [] as ServerMessage[], send(m: ServerMessage) { this.sent.push(m); } });
      const crew = new CrewRoom('VAULT', { load: () => null, save: () => {} } as never);
      const [a, b, c] = ['a', 'b', 'c'].map(client);
      crew.onJoin(a as never, 'ann', 'Ann');
      crew.onJoin(b as never, 'ben', 'Ben');
      crew.onMessage(a as never, { type: 'vault', state: { ...state, rev: 5 } });
      crew.onMessage(a as never, { type: 'vault', state: { ...other, rev: 3 } });
      crew.onMessage(b as never, { type: 'vault', state: { ...state, rev: 2 } });
      crew.onMessage(b as never, { type: 'vault_act', heist: 'casino', act: { do: 'take', i: 3 } });
      expect(b.sent.filter((m) => m.type === 'vault').length === 2, 'both are passed on');
      expect(!a.sent.some((m) => m.type === 'vault'), 'an older one is dropped');
      expect(a.sent.some((m) => m.type === 'vault_act' && m.peerId === 'ben' && m.heist === 'casino' && m.act.i === 3), 'asks are passed on with who asked');
      // one rule for the games and the server: the room's robbery stands over a newcomer's own, even one further along
      const got = (id: string) => b.sent.filter((m) => m.type === 'vault' && m.state.id === id).length;
      crew.onMessage(a as never, { type: 'vault', state: { ...state, rev: 6, shared: true } });
      const heard = got(state.id);
      const own = { ...state, epoch: state.epoch + 1, rev: 90, taken: state.taken.map(() => true) };
      crew.onMessage(a as never, { type: 'vault', state: own });
      expect(got(state.id) === heard, 'a newcomer\'s own is not passed on');
      crew.onMessage(a as never, { type: 'vault', state: own, forPeer: 'ben' });
      expect(got(state.id) === heard + 1, 'but a word for one player always reaches them');
      crew.onMessage(a as never, { type: 'vault', state: { ...state, visit: state.visit + 1, rev: 1, shared: true } });
      expect(got(state.id) === heard + 2, 'the next night counts though its count starts over');
      crew.onMessage(a as never, { type: 'vault', state: { ...state, epoch: state.epoch + 2, rev: 5, shared: true, taken: own.taken } });
      expect(got(state.id) === heard + 3, 'and a new host whose robbery stands is believed');
      expect(VAULT_IDS.every((id) => h.sim.vaults.all.find((v) => v.id === id)!.store.def.loot.length === VAULT_BAGS), 'the server counts the bags right');
      crew.onJoin(c as never, 'cy', 'Cy');
      expect(c.sent.some((m) => m.type === 'welcome' && m.vaults?.length === 2 && m.vaults.some((v) => v.rev === 5)), 'a newcomer is told');
    },
  },
  {
    name: 'vault heist: the outer door keeps business hours, and never shuts on a visitor or on a robbery under way',
    run: (h) => {
      const g = robber(h, 'casino', { masked: false, hour: 21.8 }), { nodes } = g.places.walk;
      g.me.pos = { ...nodes.count };
      g.alone(1);
      expect(g.s.outer!.way === 'open', 'open in business hours');
      g.me.pos = { ...nodes.vault_gate };
      g.at(23);
      g.alone(3);
      expect(g.s.outer!.way === 'open', 'not with somebody inside');
      g.me.pos = { ...nodes.count };
      g.alone(4);
      expect(g.store.outerShut && g.job.vaultDoor!.open === 0 && g.s.outer!.slam === null, 'shut for the night, without a slam');
      g.beside(g.places.locks.outer!, 0, 1);
      expect(g.prompt().includes('Shut until 8 AM'), g.prompt());
      expect(g.sim.getSnapshot().heistStep?.main.includes('shut until 8 AM'), `the card says so too: ${g.sim.getSnapshot().heistStep?.main}`);
      g.at(8.1);
      g.alone(4);
      expect(g.s.outer!.way === 'open' && g.job.vaultDoor!.open > 0.98, 'open again in the morning');
      g.s.gate.open = true;
      g.at(22.5);
      g.alone(4);
      expect(g.s.outer!.way === 'open', 'hours no longer count once it is being robbed');
      // at night it is drilled, and then it can't lock: no bell slams it
      g.night(4);
      expect(g.store.outerShut, 'night');
      g.me.masked = true;
      g.me.utilityBelt.drill = true;
      g.atOuter();
      g.hold(VAULT.fitSec + 0.1);
      expect(g.s.drill?.on === 'outer', `drill on the outer door: ${g.prompt()}`);
      Object.assign(g.s.outer!, { drilled: DRILL.outer.sec - 0.2, jams: [] });
      g.alone(4);
      expect(g.s.outer!.broken && g.job.vaultDoor!.open > 0.98 && !g.s.drill, 'drilled open, and the drill is yours again');
      g.store.warn();
      g.alone(VAULT.warningSec + 1);
      expect(g.store.ringing && g.s.outer!.way === 'open', 'a drilled lock does not slam');
      expect(g.sim.vaults.all[1].state.outer === null && !g.sim.vaults.all[1].vaultDoor, 'the evidence cage is no vault: it has the bar door only');
    },
  },
  {
    name: 'vault heist: a call to the police from nearby slams the vault, and brings them only to a robbery',
    run: (h) => {
      const g = robber(h, 'casino', { masked: false }), { nodes } = g.places.walk;
      g.me.pos = { ...nodes.count };
      g.alone(0.5);
      const report = (at: Vec3) => (g.sim.perception as unknown as { report(p: Vec3, b: boolean): void }).report({ ...at }, false);
      report({ ...nodes.street, x: nodes.street.x + 60 }); // synthetic fixture
      g.alone(1);
      expect(g.s.outer!.way === 'open', 'too far away to matter');
      report(nodes.street);
      g.alone(1);
      expect(g.store.outerShut && g.job.vaultDoor!.open === 0 && g.heard('slammed shut'), 'it slams, and says so');
      expect(g.store.stage === 'quiet' && !g.store.robbed, 'nobody was robbing it: no officers');
      g.alone(VAULT.calmSec);
      expect(g.s.outer!.way === 'open' && g.s.outer!.slam === null, `the guards open it again: ${JSON.stringify(g.s.outer)}`);
      // the alarm is cut, but somebody in the street has called about a robbery
      cutWires(g.store, (a) => g.act(a));
      g.act({ do: 'fitGate' });
      report(nodes.street);
      g.alone(1);
      expect(g.store.outerShut && g.store.ringing && g.s.alarm.why === 'called', `they come: ${g.store.stage}`);
    },
  },
  {
    name: 'vault heist: caught inside, a lone player lets themselves out with the emergency release',
    run: (h) => {
      const g = robber(h, 'casino', { tools: ['drill'] }), { nodes } = g.places.walk;
      g.s.key = true;
      g.act({ do: 'open' });
      g.me.pos = { ...nodes.vault_m };
      g.alone(3);
      g.atBag(0);
      g.hold(VAULT.heavySec + 0.1);
      expect(g.inHand() === 1, `a bag: ${g.prompt()}`);
      g.store.warn();
      g.alone(VAULT.warningSec + 1);
      expect(g.store.outerShut && g.job.vaultDoor!.open === 0 && g.heard('slammed shut on you'), 'the door slams on you');
      expect(g.sim.getSnapshot().heistStep?.main.includes('emergency release') && g.sim.getSnapshot().heistTimer?.label === 'POLICE OPEN IT IN', `told what to do: ${g.sim.getSnapshot().heistStep?.main}`);
      g.me.pos = { ...nodes.vault_gate };
      g.s.crew = [];
      expect(!g.walk('count', 5), 'no walking out: it is shut from inside too');
      g.atRelease();
      expect(g.prompt().includes('pull the emergency release'), g.prompt());
      g.hold(VAULT.pullReleaseSec + 0.1);
      expect(g.s.outer!.release !== null && g.sim.getSnapshot().heistTimer?.label === 'DOOR OPENS IN', 'pulled once, it runs by itself');
      g.alone(VAULT.releaseSec - 2);
      expect(g.store.outerShut, 'about 20 s');
      g.alone(5);
      expect(g.s.outer!.way === 'ajar', 'open a gap');
      g.me.pos = { ...nodes.vault_gate };
      g.s.crew = [];
      expect(g.walk('count', 15) && g.inHand() === 1, `out through the gap with your bag, stopped at ${JSON.stringify(g.me.pos)}`);
      expect(g.walk('vault_gate', 15), `and back in for more, stopped at ${JSON.stringify(g.me.pos)}`);
      expect(g.s.outer!.slam! < VAULT.policeOpenSec, `before the police would have had it open: ${g.s.outer!.slam}`);
    },
  },
  {
    name: 'vault heist: caught inside, the police open the vault with a flashbang and arrest you, later if they are held off',
    run: (h) => {
      for (const held of [false, true]) {
        const g = robber(h, 'casino'), { nodes } = g.places.walk;
        g.me.pos = { ...nodes.vault_gate };
        const wait = (sec: number) => { for (let t = 0; t < sec; t += 0.25) { g.me.health = 100; h.wait(0.25); } };
        g.store.warn();
        wait(VAULT.warningSec + 1);
        expect(g.store.outerShut, 'shut in');
        let sec = 0, seen = false;
        for (; sec < 160 && !g.s.outer!.raided; sec += 0.25) {
          wait(0.25);
          // a friend outside keeps dropping the first two waves
          if (held && sec < 90) for (const n of g.s.crew) if (n.role === 'officer' && !n.pose && gap(n.pos, g.places.locks.outer!) < 6) n.pose = 'down';
          seen ||= g.s.crew.some((n) => n.role === 'officer' && !n.pose && gap(n.pos, g.places.locks.outer!) < 2);
        }
        expect(g.s.outer!.raided && seen, `officers stand at the door and open it: ${sec} s ${JSON.stringify(g.s.crew.map((n) => [n.id, n.pose, n.pos]))}`);
        expect(held ? sec > 90 : g.s.outer!.slam! >= VAULT.policeOpenSec && g.s.outer!.slam! < VAULT.policeOpenSec + 12, `${held ? 'held off' : 'about 45 s'}: ${g.s.outer!.slam}`);
        h.wait(0.2);
        expect(g.sim.vaults.flash > 0.5 && g.heard('Flashbang'), `dazzled: ${g.sim.vaults.flash}`);
        const at = { ...g.me.pos };
        h.wait(0.5, { throttle: 1 });
        expect(gap(at, g.me.pos) < 0.05, 'and off your feet');
        h.wait(VAULT.flashSec);
        expect(!g.store.inside(g.me.pos) && g.sim.vaults.flash === 0, `then arrested: ${JSON.stringify(g.me.pos)}`);
        expect(g.sim.career.custody?.cell, 'and in a cell');
        g.sim.career.custody = undefined; // out again for the next round
      }
    },
  },
  {
    name: 'vault heist: a place nobody touched has other guards the next day, but not while you are there',
    run: (h) => {
      const g = robber(h, 'casino', { masked: false }), { visit } = g.s;
      g.me.pos = { ...g.places.walk.nodes.lobby };
      g.sim.townClock.day++;
      h.wait(0.5);
      expect(g.s.visit === visit, 'not under your eyes');
      g.me.pos = { ...g.places.walk.nodes.street, z: g.places.walk.nodes.street.z + 140 }; // synthetic fixture
      h.wait(0.5);
      expect(g.s.visit === visit + 1 && g.s.day === g.sim.townClock.day, 'another day');
      g.s.gate.drilled = 5;
      g.sim.townClock.day++;
      h.wait(0.5);
      expect(g.s.visit === visit + 1 && g.s.gate.drilled === 5, 'a robbery is not undone by midnight');
    },
  },
  {
    name: 'vault heist: a friend drills the slammed vault from outside while you are in it, and both games agree',
    run: () => room((add, run) => {
      const host = add('runner_aaaaa'), guest = add('runner_bbbbb');
      run(4);
      const of = (sim: GameSimulation) => sim.vaults.all[0], { nodes } = of(host).store.places!.walk;
      const ask = (sim: GameSimulation, act: VaultAct) => (of(sim) as unknown as { ask(a: VaultAct): void }).ask(act);
      const calm = (sec: number, more = () => {}) => { for (let t = 0; t < sec; t += 0.1) { of(host).state.crew = []; for (const s of [host, guest]) s.getLocalAgent().health = 100; more(); run(0.1); } };
      for (const [inside, outside] of [[guest, host], [host, guest]]) {
        of(host).store.restock();
        of(host).state.outer!.way = 'open';
        of(host).store.dirty = true;
        for (const sim of [host, guest]) { sim.getLocalAgent().vehicleId = null; sim.getLocalAgent().masked = true; sim.townClock.timeSec = sim.townClock.dayLengthSec / 4; }
        const stay = () => { inside.getLocalAgent().pos = { ...nodes.vault_gate }; outside.getLocalAgent().pos = { ...nodes.count }; };
        calm(4, stay);
        of(host).store.warn();
        calm(VAULT.warningSec + 1.5, stay);
        for (const sim of [host, guest]) expect(of(sim).store.outerShut && of(sim).vaultDoor!.open === 0, `slammed for both: ${JSON.stringify(of(sim).state.outer)}`);
        expect((of(host).store as unknown as { trapped: boolean }).trapped, 'the host knows somebody is in there');
        ask(inside, { do: 'fitGate' });
        calm(0.5, stay);
        ask(outside, { do: 'fitOuter' });
        calm(0.5, stay);
        expect(of(host).state.drill?.on === 'gate' && of(guest).state.drill?.on === 'gate', 'one drill at a time: the first stands');
        of(host).store.finish('drill');
        ask(outside, { do: 'fitOuter' });
        calm(3, stay);
        for (const sim of [host, guest]) expect(of(sim).state.drill?.on === 'outer' && of(sim).state.drill!.by === outside.roomSync.peerId && of(sim).state.outer!.drilled > 2, `both see it drill: ${JSON.stringify(of(sim).state.drill)}`);
        expect(outside.getSnapshot().drillOut && !inside.getSnapshot().drillOut, 'and whose it is');
        // the one inside pulls the release too: whichever is first
        ask(inside, { do: 'release' });
        calm(2, stay);
        for (const sim of [host, guest]) expect(of(sim).state.outer!.release! > 1.5, 'the release runs for both');
        Object.assign(of(host).state.outer!, { drilled: DRILL.outer.sec - 0.2, jams: [] });
        calm(4, stay);
        for (const sim of [host, guest]) expect(of(sim).state.outer!.way === 'open' && of(sim).state.outer!.broken && of(sim).vaultDoor!.open > 0.98, `open for both: ${JSON.stringify(of(sim).state.outer)}`);
      }
      // the police find the guest in there, and only the guest
      of(host).store.restock();
      of(host).state.outer!.way = 'open';
      const stay = () => { guest.getLocalAgent().pos = { ...nodes.vault_gate }; host.getLocalAgent().pos = { ...nodes.count }; };
      calm(1, stay);
      of(host).store.warn();
      calm(VAULT.warningSec + 1, stay);
      of(host).state.outer!.slam = VAULT.policeOpenSec;
      of(host).store.finish('raid');
      run(0.3);
      expect(guest.vaults.flash > 0 && host.vaults.flash === 0, 'only whoever is inside is dazzled');
      run(VAULT.flashSec + 0.3);
      expect(!of(guest).store.inside(guest.getLocalAgent().pos) && of(host).store.inside(host.getLocalAgent().pos), 'and arrested');
    }),
  },
);
