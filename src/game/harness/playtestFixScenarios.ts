import { readFileSync } from 'node:fs';
import { CIVILIAN_TUNING } from '../data/civilianConfig';
import { GUNS } from '../data/gunConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import type { GunItemKind } from '../data/types';
import { chopPay } from '../sim/carTheft';
import { createPopulation, type Pedestrian } from '../sim/pedestrians';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { deliverFixture } from './storeFixture';

/** Bugs from the game loop playtest (#639) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Masked with this gun in hand, and `count` people in town */
function armed(h: AgentHarness, kind: GunItemKind, count: number): void {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const me = h.sim.getLocalAgent();
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  h.sim.career.cleanCash = 100_000;
  deliverFixture(h.sim, kind);
  me.activeSlot = me.slots.findIndex((id) => h.sim.items.find((i) => i.id === id)?.kind === kind);
  me.masked = true;
  h.sim.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(h.sim.city), count);
}

/** Lines people up on open street ahead of the player, `first` metres away and then a metre apart */
function lineUp(h: AgentHarness, people: readonly Pedestrian[], first: number): void {
  const pop = h.sim.population!, me = h.sim.getLocalAgent();
  h.cheatTeleport(0, -60, 0, 0);
  me.yaw = 0;
  me.pitch = 0;
  h.sim.vehicles = h.sim.vehicles.filter((v) => Math.hypot(v.pos.x, v.pos.z + 60) > 40);
  people.forEach((p, i) => pop.place(p.id, { x: 0, y: 0, z: -60 + first + i }, 30));
  h.wait(1 / 60);
}

export const SCENARIOS: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'playtest (#639): a shot hurts the pedestrian it hits and stops there',
    run: (h) => {
      armed(h, 'sidearm', 2);
      const [front, back] = h.sim.population!.people;
      lineUp(h, [front, back], 4);
      h.press('fire');
      expect(front.health === CIVILIAN_TUNING.health - GUNS.sidearm.damage, `the pistol should take ${GUNS.sidearm.damage} (health ${front.health})`);
      expect(back.health === CIVILIAN_TUNING.health, 'the bullet should stop in the person in front');
      expect(h.sim.shotEvents.at(-1)?.hit === 'agent', 'the shot should count as a hit');
    },
  },
  {
    name: 'playtest (#639): a shotgun knocks a pedestrian down, and a second blast kills for Heat',
    run: (h) => {
      armed(h, 'shotgun', 1);
      const [person] = h.sim.population!.people;
      lineUp(h, [person], 3);
      const beforeZ = person.pos.z;
      h.press('fire');
      expect(person.ragdoll && person.health > 0, `one close blast should put them down alive (health ${person.health})`);
      h.wait(0.5);
      expect(person.pos.z - beforeZ > 0.5, `shotgun blast should knock them back noticeably (${(person.pos.z - beforeZ).toFixed(2)} m)`);
      h.wait(7.5);
      lineUp(h, [person], 3);
      person.health = 50;
      h.press('fire');
      h.wait(0.1);
      expect(person.state === 'dead' && h.sim.career.heat > 0, `the second should kill, for Heat (${person.state}, Heat ${h.sim.career.heat})`);
      expect(person.ragdoll && person.fade === 1, `dead pedestrian should stay as a visible ragdoll (fade ${person.fade})`);
    },
  },
  {
    name: 'playtest (#639): every bullet of automatic fire counts',
    run: (h) => {
      armed(h, 'smg', 1);
      const [person] = h.sim.population!.people;
      lineUp(h, [person], 2.5);
      const gun = h.sim.items.find((i) => i.kind === 'smg' && !i.consumed)!;
      const ammo = gun.ammo!;
      h.hold({ fire: true }, 0.35);
      const fired = ammo - gun.ammo!, lost = CIVILIAN_TUNING.health - person.health;
      expect(fired >= 3 && lost === fired * GUNS.smg.damage, `${fired} rounds should do ${fired * GUNS.smg.damage}, not ${lost}`);
    },
  },
  {
    name: 'playtest (#639): police pin a stopped car for the arrest instead of pushing it away',
    run: (h) => {
      for (const [x, z] of [[0, 5], [0, -120], [-120, -40]]) {
        h.reset(7);
        h.cheatTeleport(x, z);
        h.wait(0.3);
        const car = h.sim.getLocalVehicle()!, from = { ...car.pos };
        h.sim.vehicles = h.sim.vehicles.filter((v) => v === car || v.archetype === 'police');
        h.cheatHeat(2);
        let moved = 0, sec = 0;
        for (; sec < 60 && !car.impounded; sec += 0.1) {
          h.wait(0.1, { handbrake: true });
          if (!car.impounded) moved = Math.max(moved, Math.hypot(car.pos.x - from.x, car.pos.z - from.z));
        }
        expect(car.impounded, `at ${x}, ${z}: no arrest in a minute`);
        expect(moved < 5, `at ${x}, ${z}: police pushed the car ${moved.toFixed(0)} m`);
      }
    },
  },
  {
    name: 'playtest (#639): driving through a night checkpoint gives Heat, pulling over past it does not',
    run: (h) => {
      const sim = h.sim;
      const gantry = sim.city.bridges.find((b) => b.kind === 'city_exit')!;
      for (const runs of [true, false]) {
        h.reset(7);
        h.cheatTeleport(gantry.x, gantry.gantryZ! - 5, undefined, 0);
        const car = h.sim.getLocalVehicle()!;
        car.vel = { x: 0, y: 0, z: 25 }; // synthetic fixture: a speed, not a place
        h.sim.policeStop = { carId: car.id, anchor: null, pullOverSec: 4, progress: 0, rate: 1 };
        h.wait(1.6, { throttle: 1 });
        expect(h.sim.policeStop, 'the stop should carry on over the bridge');
        const said: string[] = [];
        for (let t = 0; t < 4; t += 0.1) {
          h.wait(0.1, runs ? { throttle: 0.4 } : { throttle: car.speed > 1 ? -1 : 0, handbrake: true });
          said.push(...h.sim.sandbox.eventLog.map((e) => e.text));
        }
        expect(!h.sim.policeStop, 'the stop should be over');
        expect(said.some((t) => t.includes('Fled a police stop')) === runs, runs ? 'driving on should give Heat' : 'pulling over should not');
      }
    },
  },
  {
    name: 'playtest (#639): the chop shop says why it refuses a car that is not stolen',
    run: (h) => {
      const chop = h.sim.city.freightNodes.find((n) => n.kind === 'chop_shop')!;
      h.cheatTeleport(chop.x, chop.z);
      h.wait(0.3);
      const car = h.sim.getLocalVehicle()!;
      car.isPersonalOwned = true;
      car.isStolen = false;
      expect(h.observe().prompt?.includes('Stolen cars only'), `it should say why: ${h.observe().prompt}`);
      // Exercise the non-stolen gang/non-personal car sale before touching isStolen
      car.isPersonalOwned = false;
      car.health = car.maxHealth * 0.5;
      expect(h.observe().prompt?.includes('to the Chop Shop'), `a gang/non-personal car is welcome: ${h.observe().prompt}`);
      const { cleanCash, dirtyCash } = h.sim.career, pay = chopPay(car);
      const start = h.sim.city.spawns.find((s) => s.id === car.id)!;
      h.press('interact');
      expect(!h.sim.getLocalVehicle(), 'selling at the chop shop should eject the driver');
      expect(pay > 0 && h.sim.career.cleanCash === cleanCash + pay, `gang car payout ${h.sim.career.cleanCash - cleanCash}, expected ${pay}`);
      expect(h.sim.career.dirtyCash === dirtyCash, 'gang car sale should leave Dirty Cash unchanged');
      expect(h.observe().events.some((e) => e.includes('CHOP SHOP:')), 'chop shop sale event should fire');
      expect(h.sim.vehicles.includes(car), 'non-traffic car should respawn rather than be deleted');
      expect(Math.hypot(car.pos.x - start.x, car.pos.z - start.z) < 0.01, 'respawned car should return to its spawn point');
      expect(!car.isStolen && !car.driverId && car.health === car.maxHealth && !car.disabled,
        `respawned gang car state mismatch (stolen=${car.isStolen}, driver=${car.driverId}, health=${car.health}/${car.maxHealth}, disabled=${car.disabled})`);
      // Stolen car is also accepted when off cooldown
      h.reset(7);
      h.cheatTeleport(chop.x, chop.z);
      h.wait(0.3);
      const stolen = h.sim.getLocalVehicle()!;
      stolen.isStolen = true;
      expect(h.observe().prompt?.includes('to the Chop Shop'), `a stolen one is welcome: ${h.observe().prompt}`);
    },
  },
];
