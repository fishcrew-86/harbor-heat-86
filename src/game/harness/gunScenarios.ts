import { deliverFixture } from './storeFixture';
import { GUN_ITEM_KINDS, gunAmmoText, GUNS, spareRounds, SUPPRESSED_DAMAGE } from '../data/gunConfig';
import { SHOP_FIXTURES } from '../data/exchangeShops';
import type { AgentState, GunItemKind, ItemEntity } from '../data/types';
import { SHOP_INTERIORS } from '../render/shopInteriors';
import { castRay, type RayWorld } from '../sim/ballistics';
import type { SolidBox } from '../sim/math';
import { GameSimulation } from '../sim/simulation';
import { AgentHarness } from './agentHarness';
import { readFileSync } from 'node:fs';
import { navFile } from './bakeNav';
import { createPopulation } from '../sim/pedestrians';
import { pedestrianCrossings } from '../data/streetLayout';

/** The six guns (#354): buying, fire modes, ammo, suppressors, saving and busts. Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** On foot in the open with plenty of cash and empty hands */
function standReady(h: AgentHarness): AgentState {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const me = h.sim.getLocalAgent();
  if (!me.masked) h.press('toggle_mask');
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  me.activeSlot = 0;
  h.sim.career.dirtyCash = 100_000;
  return me;
}

function buy(h: AgentHarness, kind: GunItemKind): ItemEntity {
  deliverFixture(h.sim, `${kind}`);
  const me = h.sim.getLocalAgent();
  const gun = h.sim.items.find((i) => i.kind === kind && !i.consumed && i.holderId === me.id);
  expect(gun, `should be carrying the ${kind}`);
  me.activeSlot = me.slots.indexOf(gun.id);
  return gun;
}

/** Stands a bystander this far ahead and keeps the shooter level */
function target(h: AgentHarness, metres: number): AgentState {
  const me = h.sim.getLocalAgent();
  const bot = h.sim.agents.find((a) => a.isBot && !a.isPolice)!;
  const car = h.sim.vehicles.find((v) => v.driverId === bot.id);
  if (car) car.driverId = null;
  bot.vehicleId = null;
  bot.alive = true;
  bot.health = 100;
  me.pitch = 0;
  bot.pos = { x: me.pos.x + Math.sin(me.yaw) * metres, y: me.pos.y, z: me.pos.z + Math.cos(me.yaw) * metres };
  return bot;
}

export const gunScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'glass (#364): a host shot reaches the connected client and a late joiner inherits it silently',
    run: () => {
      // Deliver room packets synchronously so the scenario can advance one tick at a time.
      const original = globalThis.BroadcastChannel;
      const channels = new Set<TestChannel>();
      class TestChannel {
        onmessage?: (event: { data: unknown }) => void;
        constructor() { channels.add(this); }
        postMessage(data: unknown) {
          for (const other of channels) if (other !== this) other.onmessage?.({ data: structuredClone(data) });
        }
        close() { channels.delete(this); }
      }
      const players: AgentHarness[] = [];
      const join = () => {
        const player = new AgentHarness({ roomId: 'glass-session' });
        players.push(player);
        player.wait(0.1);
        return player.sim;
      };
      try {
        globalThis.BroadcastChannel = TestChannel as unknown as typeof BroadcastChannel;
        const a = join(), b = join();
        players[0].wait(0.1);
        const [host, client] = a.roomSync.isHost ? [a, b] : [b, a];
        const pane = host.glass.windows.find(p => p.id.endsWith('/front/1'))!;
        const side = (d: number) => ({ x: pane.x + d*Math.sin(pane.yaw), y: pane.y, z: pane.z + d*Math.cos(pane.yaw) });
        host.glass.shoot(side(1), side(-1));
        expect(client.glass.broken.has(pane.id) && !client.glass.historical.size, 'client missed live impact');
        const late = join();
        expect(late.glass.broken.has(pane.id) && late.glass.historical.has(pane.id), 'missing silent history');
      } finally {
        for (const player of players) player.dispose();
        globalThis.BroadcastChannel = original;
      }
    },
  },
  {
    name: 'glass (#364): live breaks and silent join history are idempotent and ignore unknown panes',
    run: (h) => {
      const glass = h.sim.glass;
      const [first, second] = glass.windows;
      glass.receive([first.id, 'missing'], false);
      glass.receive([first.id, second.id], true);
      glass.receive([second.id], false);
      expect(glass.broken.size === 2 && !glass.historical.has(first.id), 'duplicate changed a live break');
      expect(glass.historical.size === 1 && glass.historical.has(second.id), 'history must not replay a crash');
      expect(!h.sim.perception.zones.length, 'sync must not create another crime report');
    },
  },
  {
    name: 'glass (#514): a shot goes in through every dressed shop window, but not through the wall, and nobody walks through',
    run: (h) => {
      const me = standReady(h), sim = h.sim;
      const { bulletColliders } = sim as unknown as { bulletColliders: SolidBox[] };
      const fronts = sim.glass.windows.filter(p => p.id.includes('/front/') && SHOP_FIXTURES[p.id.split('/')[0]]);
      expect(fronts.length === 2 * Object.keys(SHOP_FIXTURES).length, `two front windows a shop, got ${fronts.length}`);
      expect(Object.keys(SHOP_FIXTURES).every(id => SHOP_INTERIORS[id]) && Object.keys(SHOP_INTERIORS).every(id => SHOP_FIXTURES[id]), 'the shops drawn with see-through windows should be the ones open to bullets');
      const world: RayWorld = { colliders: bulletColliders, vehicles: [], agents: [], ignoreAgentId: null };
      for (const p of fronts) {
        const out = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
        /** How far a level shot from 0.3 m outside gets, this far along and up from the middle of the glass */
        const reach = (along: number, up: number) => castRay(world,
          { x: p.x + out.x * 0.3 + out.z * along, y: p.y + up, z: p.z + out.z * 0.3 - out.x * along }, { x: -out.x, y: 0, z: -out.z }, 1).t;
        // the wall face is 0.32 m away; past it a shelf or booth may still stop the shot
        for (const [along, up] of [[0, 0], [p.width / 2 - 0.05, 0], [0.05 - p.width / 2, 0], [0, p.height / 2 - 0.05], [0, 0.05 - p.height / 2]]) {
          expect(reach(along, up) > 0.5, `${p.id}: a shot at (${along.toFixed(1)}, ${up.toFixed(1)}) should go in, stopped after ${reach(along, up).toFixed(2)} m`);
        }
        for (const [along, up] of [[p.width / 2 + 0.05, 0], [-p.width / 2 - 0.05, 0], [0, p.height / 2 + 0.05], [0, -p.height / 2 - 0.05]]) {
          expect(reach(along, up) < 0.4, `${p.id}: the wall at (${along.toFixed(1)}, ${up.toFixed(1)}) should stop it`);
        }
      }

      buy(h, 'sidearm');
      const pane = fronts.find(p => p.id === 'exchange_records/front/1')!;
      const x = Math.sin(pane.yaw), z = Math.cos(pane.yaw);
      const bot = target(h, 4);
      const pose = (y: number) => {
        h.cheatTeleport(pane.x + x * 3, pane.z + z * 3, y, pane.yaw + Math.PI);
        me.pitch = 0;
        bot.pos = { x: pane.x - x * 1.1, y, z: pane.z - z * 1.1 };
        bot.vel = { x: 0, y: 0, z: 0 };
      };
      pose(pane.y - 1.7);
      bot.health = 100;
      h.press('fire');
      expect(sim.glass.broken.has(pane.id), 'the shot should break the window');
      expect(sim.shotEvents.at(-1)?.hit === 'agent' && bot.health < 100, `and hit who is standing behind it: ${JSON.stringify(sim.shotEvents.at(-1))}`);
      h.wait(1);
      pose(pane.y - 1.7);
      const hurt = bot.health;
      h.press('fire');
      expect(bot.health < hurt || !bot.alive, 'the next shot should go through the empty frame too');
      h.hold({ throttle: 1 }, 2);
      expect((me.pos.x - pane.x) * x + (me.pos.z - pane.z) * z > 0, 'nobody walks in through the window');
    },
  },
  {
    name: 'glass (#364): a silent shot breaks one pane and a civilian reports the crash',
    run: (h) => {
      const me = standReady(h), sim = h.sim;
      buy(h, 'sidearm');
      deliverFixture(h.sim, `suppressor:sidearm`);
      for (const a of sim.agents) if (a.isPolice) a.alive = false;
      const pane = sim.glass.windows.find(p => p.id.endsWith('/front/1'))!;
      const x = Math.sin(pane.yaw), z = Math.cos(pane.yaw);
      h.cheatTeleport(pane.x+x*4, pane.z+z*4, pane.y-1.7, pane.yaw+Math.PI);
      me.pitch = 0;
      const pop = sim.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(sim.city), 1);
      const w = pop.people[0];
      pop.place(w.id, { ...me.pos, x: me.pos.x+x*2, z: me.pos.z+z*2 }, 20);
      w.yaw = pane.yaw;
      h.press('fire');
      expect(sim.shotEvents.at(-1)?.suppressed && sim.glass.broken.has(pane.id), 'suppressed bullet should hit window');
      expect(sim.glass.broken.size === 1 && w.call && !sim.perception.zones.length, 'one break starts a call');
      h.wait(12);
      expect(sim.perception.zones[0]?.level === 1 && !sim.career.heat, 'completed call opens zone only');
      h.press('fire');
      expect(!w.call && sim.glass.broken.size === 1, 'empty frame cannot shatter twice');
    },
  },
  {
    name: 'glass (#364): a moving shop door follows its hinge and a car must ram the pane',
    run: (h) => {
      const sim = h.sim, car = sim.getLocalVehicle()!;
      const door = sim.doors.find(d => d.def.kind === 'swing' && !d.def.solid)!;
      const { x, z, nx, nz, baseY, width } = door.def;
      const cross = (d: number) => ({ x: x+nx*d+nz*width/4, y: baseY+1.5, z: z+nz*d-nx*width/4 });
      door.open = 1;
      sim.glass.shoot(cross(1), cross(-1));
      expect(!sim.glass.broken.has(door.def.id+'/1'), 'open leaf clears its old position');
      door.open = 0;
      car.pos = { ...cross(1), y: baseY };
      car.vel = { x: -nx, y: 0, z: -nz };
      sim.glass.ram(car, 1/60);
      expect(!sim.glass.broken.size, 'slow contact leaves glass intact');
      car.pos = { x: x+nx*7, y: baseY, z: z+nz*7 };
      car.yaw = Math.atan2(-nx, -nz);
      car.vel = { x: -nx*12, y: 0, z: -nz*12 };
      car.speed = 12;
      h.wait(0.7);
      expect([1,-1].every(side => sim.glass.broken.has(door.def.id+'/'+side)), 'ram breaks both door panes');
    },
  },
  {
    name: 'perception (#358): a civilian beside the shooter hears only the unsuppressed shot',
    run: (h) => {
      const me = standReady(h);
      const sim = h.sim;
      buy(h, 'sidearm');
      deliverFixture(h.sim, `suppressor:sidearm`);
      const pop = sim.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(sim.city), 1);
      const witness = pop.people[0];
      pop.place(witness.id, { ...me.pos, x: me.pos.x + 2 }, 10);
      witness.yaw = Math.PI/2;
      h.press('fire');
      const first = sim.shotEvents.at(-1);
      expect(first?.kind === 'shot' && first.suppressed && !sim.perception.suspicion(witness), 'silent beside civilian');
      h.press('suppressor');
      h.wait(0.5);
      h.press('fire');
      const second = sim.shotEvents.at(-1);
      expect(second?.kind === 'shot' && !second.suppressed && sim.perception.suspicion(witness) > 0.9, 'hear loud shot behind');
      expect(witness.call && !sim.perception.zones.length, 'the civilian must call before there is a report');
      h.wait(12);
      const zone = sim.perception.zones[0];
      expect(zone?.level === 1 && zone.pos.x === second.from.x && zone.pos.z === second.from.z,
        'the call identifies where the shot was fired');
      expect(sim.career.heat === 0, 'hearing the shot does not identify the shooter');
    },
  },
  {
    name: 'guns: each of the six can be bought, carried three at a time and refilled',
    run: (h) => {
      const me = standReady(h);
      for (const kind of GUN_ITEM_KINDS) {
        me.slots = [null, null, null];
        const cash = h.sim.career.dirtyCash;
        const gun = buy(h, kind);
        expect(cash - h.sim.career.dirtyCash === GUNS[kind].cost, `${kind} should cost $${GUNS[kind].cost}`);
        expect(gun.ammo === GUNS[kind].magazine && gun.spareAmmo === spareRounds(kind), `${kind} should come loaded with spares`);
        gun.spareAmmo = 0;
        deliverFixture(h.sim, `${kind}`);
        expect(cash - h.sim.career.dirtyCash === GUNS[kind].cost + GUNS[kind].ammoCost && gun.spareAmmo === spareRounds(kind), `buying the ${kind} again should refill its ammo`);
        gun.consumed = true;
      }
      me.slots = [null, null, null];
      h.sim.career.dirtyCash = 100_000;
      for (const kind of ['smg', 'shotgun', 'bolt_rifle'] as const) buy(h, kind);
      expect(me.slots.every(Boolean), 'three guns should fill three hands');
      h.sim.career.dirtyCash = 10;
      deliverFixture(h.sim, `machine_gun`);
      expect(h.sim.career.dirtyCash === 10 && !h.sim.items.some((i) => i.kind === 'machine_gun' && !i.consumed), 'no cash, no gun');
    },
  },
  {
    name: 'reports (#359): automatic fire counts once per second near police',
    run: (h) => {
      const me = standReady(h);
      const gun = buy(h, 'smg');
      const officer = h.sim.agents.find(a => a.isPolice)!;
      me.pos = { ...officer.pos, x: officer.pos.x + 45 };
      me.yaw = Math.PI/2;
      const level = () => h.sim.perception.zones[0]?.level;
      h.hold({ fire: true }, 0.5);
      expect(GUNS.smg.magazine - gun.ammo! >= 4 && level() === 1, 'a short burst should give one find');
      h.hold({ fire: true }, 0.8);
      expect(level() === 2, 'continued fire gives another find after a second');
    },
  },
  {
    name: 'guns: automatics fire while the trigger is held; the others fire once a click at their own pace',
    run: (h) => {
      standReady(h);
      for (const kind of GUN_ITEM_KINDS) {
        h.sim.getLocalAgent().slots = [null, null, null];
        h.sim.career.dirtyCash = 100_000;
        const gun = buy(h, kind);
        const { fire, interval, magazine } = GUNS[kind];
        h.wait(0.5);
        h.hold({ fire: true }, 1);
        const held = magazine - gun.ammo!;
        if (fire === 'auto') expect(held >= 8 && held <= Math.ceil(1 / interval) + 1, `${kind} fired ${held} rounds in a second`);
        else expect(held === 0, `${kind} should need a click per shot`);
        h.wait(0.5);
        const rest = gun.ammo!;
        h.wait(0.5);
        expect(gun.ammo === rest, `${kind} should stop with the trigger`);

        h.wait(interval);
        h.press('fire');
        expect(gun.ammo === rest - 1, `${kind}: one click, one round`);
        if (interval > 0.6) {
          h.press('fire');
          expect(gun.ammo === rest - 1, `${kind} should still be working its action`);
          h.wait(interval);
          h.press('fire');
          expect(gun.ammo === rest - 2, `${kind} should be ready again after ${interval}s`);
        }
      }
    },
  },
  {
    name: 'guns: a shotgun blast is deadly close up and thins out with distance',
    run: (h) => {
      standReady(h);
      buy(h, 'shotgun');
      const near = target(h, 3);
      h.press('fire');
      const shot = h.sim.shotEvents.at(-1)!;
      expect(shot.pellets?.length === GUNS.shotgun.pellets - 1 && shot.hit === 'agent', 'one shot should carry every pellet');
      expect(!near.alive, `a blast at 3 m should kill (${near.health} HP left)`);
      h.wait(1);
      const far = target(h, 18);
      h.press('fire');
      expect(far.alive && far.health < 100, `at 18 m only some pellets should land (${far.health} HP left)`);
    },
  },
  {
    name: 'guns: [R] reloads from spare magazines, takes time, and stops when the gun is put away',
    run: (h) => {
      const me = standReady(h);
      const gun = buy(h, 'smg');
      const { magazine, reloadSec } = GUNS.smg;
      const ammo = () => gunAmmoText(gun);
      gun.ammo = 10;
      gun.spareAmmo = 25;
      h.press('recover');
      h.press('fire');
      expect(ammo() === '10/25' && me.reload, 'should be busy reloading, not firing');
      h.wait(reloadSec);
      expect(ammo() === `${magazine}/5` && !me.reload, `reload should move 20 rounds (${ammo()})`);

      gun.ammo = 0;
      h.press('recover');
      h.press('slot_2');
      h.wait(reloadSec);
      h.press('slot_1');
      expect(ammo() === '0/5', 'switching away should stop the reload');
      h.press('recover');
      h.wait(reloadSec);
      expect(ammo() === '5/0', 'the last spare rounds should still load');
      h.press('recover');
      expect(!me.reload, 'nothing left to reload with');
    },
  },
  {
    name: 'guns: suppressed shots are silent and a little weaker; gunfire alone gives no personal Heat',
    run: (h) => {
      const me = standReady(h);
      // Exercise the city where a loud shot used to give Heat immediately.
      h.cheatTeleport(0, -60, 0);
      const career = h.sim.career;
      const heat = () => career.heat;
      const rifle = buy(h, 'assault_rifle');
      const cash = career.dirtyCash;
      deliverFixture(h.sim, `suppressor:assault_rifle`);
      expect(!rifle.suppressor && career.dirtyCash === cash, 'the assault rifle takes no suppressor');

      const pistol = buy(h, 'sidearm');
      deliverFixture(h.sim, `suppressor:sidearm`);
      me.activeSlot = me.slots.indexOf(pistol.id); // the parcel was in your hand (#672)
      expect(pistol.suppressor === 'fitted' && cash - career.dirtyCash === GUNS.sidearm.cost + GUNS.sidearm.suppressorCost!, 'the suppressor should be bought and fitted');
      career.heat = 0;
      const exposure = career.exposure;
      let bot = target(h, 4);
      h.wait(0.5);
      bot = target(h, 4);
      h.press('fire');
      expect(h.sim.shotEvents.at(-1)!.suppressed && heat() === 0 && career.exposure === exposure, `a suppressed shot should be silent (heat ${career.heat})`);
      expect(Math.abs(100 - bot.health - GUNS.sidearm.damage * SUPPRESSED_DAMAGE) < 0.01, `suppressed damage was ${100 - bot.health}`);

      h.press('suppressor');
      expect((pistol.suppressor as string) === 'off', '[Q] should take it off');
      h.wait(0.5);
      h.press('fire');
      expect(heat() === 0, 'a loud shot alone gives no personal Heat');
      h.press('suppressor');
      expect(pistol.suppressor === 'fitted', '[Q] should put it back on');

      // Automatic fire also goes through witnesses.
      career.heat = 0;
      me.activeSlot = me.slots.indexOf(rifle.id);
      h.wait(1.1);
      h.hold({ fire: true }, 0.5);
      expect(heat() === 0, 'a burst alone gives no personal Heat');
    },
  },
  {
    name: 'guns: what you carry is saved with its ammo and suppressor, and a bust takes it for good',
    run: () => {
      const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const mem = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) },
      });
      const gunsIn = (sim: GameSimulation) => sim.items.filter((i) => i.kind in GUNS && !i.consumed);
      try {
        const h = new AgentHarness();
        expect(gunsIn(h.sim).map((g) => g.kind).join() === 'sidearm', 'a new career starts with the 9mm');
        standReady(h);
        const smg = buy(h, 'smg');
        deliverFixture(h.sim, `suppressor:smg`);
        buy(h, 'machine_gun');
        h.sim.getLocalAgent().activeSlot = h.sim.getLocalAgent().slots.indexOf(smg.id);
        h.hold({ fire: true }, 0.5);
        h.press('suppressor');
        h.wait(2.5);

        h.sim.resetWorld();
        expect(h.sim.getLocalAgent().masked, 'reloading should keep the mask on');
        const back = gunsIn(h.sim);
        expect(back.map((g) => g.kind).join() === 'smg,machine_gun', `should come back with both guns, got ${back.map((g) => g.kind).join()}`);
        expect(back[0].ammo === smg.ammo && smg.ammo! < GUNS.smg.magazine && back[0].spareAmmo === smg.spareAmmo && back[0].suppressor === 'off', 'the SMG should come back as it was');
        expect(back.every((g) => h.sim.getLocalAgent().slots.includes(g.id)), 'in your hands');

        (h.sim as unknown as { triggerBusted: (a: AgentState) => void }).triggerBusted(h.sim.getLocalAgent());
        h.wait(0.1);
        h.sim.resetWorld();
        expect(h.sim.career.exposure > 0, 'masked seizure should raise Exposure');
        expect(!h.sim.getLocalAgent().masked, 'a bust should remove the mask');
        expect(gunsIn(h.sim).length === 0, 'a bust should take every gun, and a reload should not bring one back');
      } finally {
        if (real) Object.defineProperty(globalThis, 'localStorage', real);
        else delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    },
  },
];
