import { lanesRound } from '../sim/policeResponse';
import { sampleHeightfield } from '../data/terrain';
import { ALL_FLAT, newTyres } from '../sim/flatTyres';
import { HEAT, POLICE_TACTICS } from '../data/heatRules';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState, VehicleState } from '../data/types';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { HOSPITAL_BILL } from '../sim/hospital';
import { HELI_ALTITUDE, PoliceHelicopter, streetStops, type HeliWorld } from '../sim/policeHelicopter';
import { AgentHarness } from './agentHarness';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { withSavedCareer } from './saveFixture';

/** The police heat ladder, gang fire and the hospital (#47). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function until(h: AgentHarness, sec: number, done: () => boolean, input = {}, each?: () => void): number {
  for (let t = 0; t < sec; t += 0.1) {
    if (done()) return t;
    each?.();
    h.wait(0.1, input);
  }
  return done() ? sec : Infinity;
}

/** Everyone but `keep` (police and gangs) is off duty, so one crew is in play */
function onlyCrew(h: AgentHarness, keep: AgentState[]): void {
  for (const a of h.sim.agents) if (a.isBot && !a.isFleetDriver && !keep.includes(a)) a.alive = false;
}

/** The long straight north-south boulevard through the middle of town */
const boulevard = (h: AgentHarness) => h.sim.city.roads.find((r) => r.id === 'road_central_blvd_n')!;

/** In your car at the south end of the boulevard, facing up it (+z), with a free run ahead */
function onBoulevard(h: AgentHarness): VehicleState {
  const r = boulevard(h);
  h.cheatTeleport(r.x + r.width / 4, r.z - r.depth / 2 + 8, 0, 0);
  const car = h.sim.getLocalVehicle();
  expect(car, 'you should start in your car');
  return car;
}

const policeCars = (h: AgentHarness) => h.sim.vehicles.filter((v) => v.archetype === 'police');
const officer = (h: AgentHarness, car: VehicleState) => h.sim.agents.find((a) => a.id === car.driverId)!;
const helipad = (h: AgentHarness) => resolveCityPlacementVec3(h.sim.city, 'police_helipad');
const events = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text);

/** On foot in the street by the first police dispatch point, `gap` m in front of a parked cruiser */
function facingCruiser(h: AgentHarness, gap: number): { me: AgentState; cop: AgentState; car: VehicleState } {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  h.wait(0.3);
  const sp = h.sim.city.spawns.find((s) => s.id === 'spawn_police_1')!;
  const yaw = sp.yaw ?? 0;
  h.cheatTeleport(sp.x + Math.sin(yaw) * gap, sp.z + Math.cos(yaw) * gap, sp.baseY, yaw + Math.PI);
  const me = h.sim.getLocalAgent();
  for (const it of h.sim.items) if (it.holderId === me.id) it.consumed = true;
  me.slots = [null, null, null];
  me.health = 100;
  const car = policeCars(h)[0];
  const cop = officer(h, car);
  onlyCrew(h, [cop]);
  Object.assign(car, { pos: { x: sp.x, y: sp.baseY, z: sp.z }, yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
  cop.pos = { ...car.pos };
  return { me, cop, car };
}

export const heatLadderScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'heat ladder (#47): Heat 1 officers detain you on suspicion without a shot',
    run: (h) => {
      const { cop } = facingCruiser(h, 9);
      const busts = () => events(h).filter((t) => t.startsWith('BUSTED')).length;
      const t = until(h, 15, () => busts() > 0, {}, () => (h.sim.career.heat = HEAT.detain));
      expect(t < Infinity, 'the officer should walk up and detain you');
      expect(!h.sim.shotEvents.some((e) => e.shooterId === cop.id), 'nobody shoots at Heat 1');
      expect(!h.sim.career.critical && h.sim.getLocalAgent().health === 100, 'a detain does not hurt you');
    },
  },
  {
    name: 'heat ladder (#47): Heat 2 a cruiser lines up on your rear quarter and PITs you into a spin',
    run: (h) => {
      const car = onBoulevard(h);
      const cruiser = policeCars(h)[0];
      onlyCrew(h, [officer(h, cruiser)]);
      // Right behind you, a little to your right, already rolling
      const north = (speed: number) => ({ vel: { x: 0, y: 0, z: speed }, speed });
      Object.assign(cruiser, { pos: { x: car.pos.x + 1.5, y: 0, z: car.pos.z - 9 }, yaw: 0 }, north(9));
      Object.assign(car, north(8));
      h.sim.career.heat = HEAT.pit;
      const goal = h.sim.policeResponse.pursuitGoal(cruiser, car, HEAT.pit, h.sim.elapsedSec);
      // where your car will be in a moment: the cruiser leads you
      const soon = car.pos.z + car.vel.z * 0.35;
      expect(goal && goal.z < soon - 0.5 && goal.x > car.pos.x + 0.5, 'the cruiser aims at your right rear quarter, not your middle');
      expect(!h.sim.policeResponse.pursuitGoal(cruiser, car, 1, h.sim.elapsedSec), 'no PIT at Heat 1');
      let spunAt = Infinity, yawBefore = car.yaw;
      for (let t = 0; t < 20 && spunAt === Infinity; t += 0.1) {
        h.sim.career.heat = HEAT.pit;
        yawBefore = car.yaw;
        h.wait(0.1, { throttle: 0.55 });
        if (h.sim.policeResponse.isSpinning(car.id)) spunAt = t;
      }
      expect(spunAt < Infinity, 'the cruiser should PIT you within 20 s');
      expect(events(h).some((t) => t.startsWith('PIT MANOEUVRE')), 'the log says what happened');
      h.wait(0.5, { throttle: 0.55 });
      expect(Math.abs(car.yaw - yawBefore) > 1, `the PIT should spin the car round (turned ${Math.abs(car.yaw - yawBefore).toFixed(2)} rad)`);
    },
  },
  {
    name: 'heat ladder (#47): Heat 2 puts a blockade across the road ahead, and it stops your car',
    run: (h) => {
      const car = onBoulevard(h);
      onlyCrew(h, []);
      h.sim.career.heat = HEAT.blockade - 1;
      h.wait(3, { throttle: 1 });
      expect(!h.sim.policeResponse.roadblocks.length, 'no roadblocks below Heat 2');
      const t = until(h, 6, () => h.sim.policeResponse.roadblocks.length > 0, { throttle: 1 }, () => (h.sim.career.heat = HEAT.blockade));
      expect(t < Infinity, 'a blockade should go down ahead of you');
      const block = h.sim.policeResponse.roadblocks[0];
      expect(block.kind === 'blockade' && block.z > car.pos.z + 30 && block.axis === 'x', 'across your road, well ahead of you');
      expect(!h.sim.policeResponse.roadblocks.some((r) => r.kind === 'spikes'), 'no spike strips at Heat 2');
      until(h, 15, () => car.pos.z > block.z, { throttle: 1 }, () => (h.sim.career.heat = HEAT.blockade));
      expect(car.pos.z < block.z, `the blockade should stop you (car at ${(car.pos.z - block.z).toFixed(1)} m past it)`);
      h.sim.career.heat = 0;
      h.wait(0.2);
      expect(!h.sim.policeResponse.roadblocks.length && !h.sim.policeResponse.colliders().length, 'the police clear it once Heat is gone');
    },
  },
  {
    name: 'heat ladder (#47): cruisers chasing you get round their own blockade without ramming it or queueing at it',
    run: (h) => {
      const car = onBoulevard(h), r = boulevard(h);
      const [a, b] = policeCars(h);
      onlyCrew(h, [officer(h, a), officer(h, b)]);
      const line = r.z + 10;
      h.sim.policeResponse.roadblocks.push({ id: 'blockade_test', kind: 'blockade', x: r.x, z: line, axis: 'x', half: r.width / 2 - 0.4, untilSec: Infinity });
      // You got past it; both cruisers are still south of it, one in each lane
      const you = { x: r.x + 4, y: car.pos.y, z: line + 45 };
      const go = (speed = 15) => ({ yaw: 0, vel: { x: 0, y: 0, z: speed }, speed });
      Object.assign(a, { pos: { x: r.x + 4, y: 0, z: line - 40 } }, go());
      Object.assign(b, { pos: { x: r.x - 3, y: 0, z: line - 52 } }, go());
      let hardest = 0;
      const past = (v: VehicleState) => v.pos.z > line + 4;
      const box = () => h.sim.policeResponse.colliders()[0];
      const t = until(h, 25, () => past(a) && past(b), { handbrake: true }, () => {
        h.sim.career.heat = HEAT.spikes;
        Object.assign(car, { pos: { ...you }, yaw: 0, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
        h.sim.getLocalAgent().health = 100;
        for (const v of [a, b]) {
          const { minX, maxX, minZ, maxZ } = box();
          const reach = VEHICLE_ARCHETYPES.police.length / 2;
          const near = [-1, 0, 1].some((e) => {
            const x = v.pos.x + Math.sin(v.yaw) * reach * e, z = v.pos.z + Math.cos(v.yaw) * reach * e;
            return x > minX - 0.3 && x < maxX + 0.3 && z > minZ - 0.3 && z < maxZ + 0.3;
          });
          if (near) hardest = Math.max(hardest, Math.abs(v.speed));
        }
      });
      expect(t < 15, `both should be past it within 15 s (${t} s; ${[a, b].map((v) => (v.pos.z - line).toFixed(0))} m past)`);
      expect(hardest < 1, `they should not drive into the barrier (${hardest.toFixed(1)} m/s against it)`);
    },
  },
  {
    name: 'heat ladder (#940): no way round is counted over a drop beside the road',
    run: (h) => {
      // the coast road by the marina: the ground falls away just past its south kerb
      const terrain = h.sim.city.terrain!, road = h.sim.city.roads.find((q) => q.id === 'exchange_coast_road')!;
      const block = { x: road.x + 174, z: road.z, axis: 'z' as const, half: road.depth / 2 - 0.4 };
      expect(sampleHeightfield(terrain, block.x, block.z - 12)!.y < -3, 'the test needs the drop to be there');
      const lanes = lanesRound(block, (h.sim as any).besideRoad(), terrain);
      expect(lanes.every((d) => d > -9), `no lane over the drop: ${lanes.map((d) => d.toFixed(1)).join()}`);
    },
  },
  {
    name: 'heat ladder (#940): a searching cruiser goes round its own blockade instead of waiting at it',
    run: (h) => {
      const car = onBoulevard(h), r = boulevard(h);
      const [a] = policeCars(h);
      onlyCrew(h, [officer(h, a)]);
      const line = r.z + 10;
      const block = { id: 'blockade_test', kind: 'blockade' as const, x: r.x, z: line, axis: 'x' as const, half: r.width / 2 - 0.4, untilSec: Infinity };
      Object.assign(a, { pos: { x: r.x + 4, y: 0, z: line - 30 }, yaw: 0, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      // you are home in the outskirts, so nobody chases: they search where you were last seen, past the barrier
      const you = { x: r.x, y: car.pos.y, z: h.sim.city.canalMinZ + 60 };
      const t = until(h, 30, () => a.pos.z > line + 4, { handbrake: true }, () => {
        h.sim.career.heat = HEAT.spikes;
        h.sim.policeResponse.roadblocks = [block];
        h.sim.perception.zones.splice(0, Infinity, { pos: { x: r.x, y: 0, z: line + 40 }, level: HEAT.spikes, radius: 30, quiet: 0 });
        Object.assign(car, { pos: { ...you }, yaw: 0, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      });
      expect(t < 30, `the searching cruiser should get past (${(a.pos.z - line).toFixed(0)} m from the barrier)`);
    },
  },
  {
    name: 'heat ladder (#47): Heat 3 lays a spike strip ahead; across it your tyres are shredded until a repair',
    run: (h) => {
      const car = onBoulevard(h);
      onlyCrew(h, []);
      const strip = () => h.sim.policeResponse.roadblocks.find((r) => r.kind === 'spikes');
      expect(until(h, 6, () => !!strip(), { throttle: 1 }, () => (h.sim.career.heat = HEAT.spikes)) < Infinity, 'a spike strip should go down ahead');
      const at = strip()!;
      expect(at.z > car.pos.z + 20, 'ahead of you on your road');
      const seen: number[] = [];
      const burst = until(h, 12, () => {
        if (car.flats && !seen.includes(car.flats)) seen.push(car.flats);
        return car.flats === ALL_FLAT;
      }, { throttle: 1 }, () => (h.sim.career.heat = HEAT.spikes));
      expect(burst < Infinity && seen[0] === 0b0011, `the front pair goes first, then the rear (${seen.map((n) => n.toString(2))})`);
      expect(events(h).filter((t) => t.startsWith('SPIKED')).length === 1, 'the log tells you, once');
      h.wait(3, { throttle: 1 });
      const speed = Math.hypot(car.vel.x, car.vel.z);
      expect(speed > 8 && speed < 14.1, `on your rims you are slow but still moving (${speed.toFixed(1)} m/s)`);
      newTyres(car);
      h.sim.career.heat = 0;
      h.wait(3, { throttle: 1 });
      expect(Math.hypot(car.vel.x, car.vel.z) > 18, 'new tyres: full speed again');
    },
  },
  {
    name: 'heat ladder (#47): on burst tyres a car sits lower, turns wider, brakes longer and wanders',
    run: (h) => {
      const drive = (flats: number) => {
        const car = onBoulevard(h);
        onlyCrew(h, []);
        h.sim.career.heat = 0;
        const go = (speed: number) => {
          const r = h.sim.city.roads.find((x) => x.id === 'road_central_blvd_n')!;
          Object.assign(car, { flats, yaw: 0, yawVel: 0, steerAngle: 0, wheelSpin: 0, pos: { x: r.x + 4, y: flats ? -0.08 : 0, z: r.z }, vel: { x: 0, y: 0, z: speed }, speed });
        };
        go(0);
        h.wait(1);
        const low = car.pos.y;
        go(12);
        const from = car.pos.z;
        h.wait(3, { throttle: -0.4 }); // eased on, and off again before it would back up
        const stop = car.pos.z - from;
        go(12);
        h.wait(1, { throttle: 0.4, steer: 1 });
        const turned = Math.abs(car.yaw);
        go(12);
        let off = 0;
        for (let t = 0; t < 3; t += 0.1) {
          h.wait(0.1, { throttle: 0.5 });
          off = Math.max(off, Math.abs(car.yaw));
        }
        return { low, stop, turned, off };
      };
      const good = drive(0), flat = drive(ALL_FLAT), left = drive(0b1010);
      const all = JSON.stringify({ good, flat, left });
      expect(good.low - flat.low > 0.05, `it should ride on its rims: ${all}`);
      expect(flat.stop > good.stop * 1.2, `it should take longer to stop: ${all}`);
      expect(flat.turned < good.turned * 0.7, `it should turn wider: ${all}`);
      expect(good.off < 0.01 && flat.off > 0.03, `it should not hold a straight line: ${all}`);
      expect(left.off > flat.off * 1.5, `and pull to the side that burst: ${all}`);
    },
  },
  {
    name: 'heat ladder (#47): Heat 3 officers shoot and the hits hurt; at Heat 2 they only come to arrest',
    run: (h) => {
      const { me, cop } = facingCruiser(h, 12);
      until(h, 6, () => me.health < 100, {}, () => (h.sim.career.heat = HEAT.shoot));
      expect(h.sim.shotEvents.some((e) => e.shooterId === cop.id), 'the officer fires at Heat 3');
      expect(me.health < 100, 'a hit costs health');
      const h2 = new AgentHarness({ seed: 3 });
      const second = facingCruiser(h2, 12);
      until(h2, 6, () => false, {}, () => (h2.sim.career.heat = HEAT.aggressive));
      expect(!h2.sim.shotEvents.some((e) => e.shooterId === second.cop.id), 'no shooting at Heat 2');
      h2.dispose();
    },
  },
  {
    name: 'heat ladder (#47): Heat 4 locks two bridges and sends the helicopter, whose searchlight keeps you wanted outdoors',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      onlyCrew(h, []);
      const r = boulevard(h);
      h.cheatTeleport(r.x, r.z, 0);
      const heli = h.sim.helicopter;
      h.cheatHeat(HEAT.shoot);
      h.wait(1);
      expect(!heli.active && !h.sim.career.blockedBridgeIds.length, 'no helicopter and open bridges at Heat 3');
      h.cheatHeat(HEAT.lockdown);
      expect(h.sim.career.blockedBridgeIds.length === 2, 'two of the three exit bridges lock at Heat 4');
      expect(events(h).some((t) => t.startsWith('BRIDGES LOCKED 2/3')), 'with the lockdown banner');
      h.wait(0.5);
      const pad = helipad(h);
      expect(heli.active && Math.hypot(heli.pos.x - pad.x, heli.pos.z - pad.z) < 15, 'the helicopter lifts off the precinct roof');
      const me = h.sim.getLocalAgent();
      expect(until(h, 30, () => heli.spotting, {}, () => (h.sim.career.heat = HEAT.lockdown)) < Infinity, 'it finds you and holds you in its light');
      h.wait(3);
      expect(heli.pos.y > me.pos.y + HELI_ALTITUDE - 5 && Math.hypot(heli.pos.x - me.pos.x, heli.pos.z - me.pos.z) < 30, 'flying overhead');
      // Out of every officer's sight and far outside the search zone, the light alone keeps the Heat on you
      h.sim.perception.tracked && (h.sim.perception.tracked.radius = 1);
      h.wait(20);
      expect(h.sim.career.heat === HEAT.lockdown, `the searchlight keeps Heat from cooling (Heat ${h.sim.career.heat})`);
    },
  },
  {
    name: 'heat ladder (#47): once the helicopter has lost you, where you hide never steers it',
    run: (h) => {
      const pad = helipad(h), stops = streetStops(h.sim.city), street = stops.find((s) => Math.hypot(s.x - pad.x, s.z - pad.z) > 40)!;
      const at = { x: street.x, y: 0, z: street.z }, zone = { pos: at, radius: 105 };
      const open: HeliWorld = { zone, block: () => null, roof: () => 0, ground: () => 0 };
      const a = new PoliceHelicopter(), b = new PoliceHelicopter();
      const step = (heli: PoliceHelicopter, pos: typeof at, covered: boolean) => heli.step(HEAT.lockdown, { pos, covered }, pad, stops, open, 1 / 60);
      for (const heli of [a, b]) for (let i = 0; i < 1500; i++) step(heli, at, false);
      expect(a.spotting && b.spotting, 'both should have you by now');
      const upstairs = { x: at.x + 30, y: 25, z: at.z + 20 };
      let far = 0;
      for (let i = 0; i < 2400; i++) {
        step(a, upstairs, true);
        step(b, at, true);
        far = Math.max(far, Math.hypot(a.light.x - at.x, a.light.z - at.z));
      }
      expect(!a.following && !a.spotting && a.lightOn, 'it keeps searching with its light on');
      expect(JSON.stringify([a.pos, a.light]) === JSON.stringify([b.pos, b.light]), 'and what you do under cover changes nothing');
      expect(far > 40 && far < 125, `the light should sweep the search zone, and no further (${far.toFixed(0)} m)`);
    },
  },
  {
    name: 'heat ladder (#47): a building between you and the helicopter breaks its sight; it goes on the way you were heading, then sweeps street after street',
    run: (h) => {
      const pad = helipad(h), stops = streetStops(h.sim.city), street = stops.find((s) => Math.hypot(s.x - pad.x, s.z - pad.z) > 60)!;
      const you = { x: street.x, y: 0, z: street.z }, zone = { pos: { ...you }, radius: 105 };
      let wall = false;
      const world: HeliWorld = { zone, block: (_, to) => (wall ? to : null), roof: () => 0, ground: () => 0 };
      const heli = new PoliceHelicopter();
      const run = (sec: number, each = () => {}) => {
        for (let t = 0; t < sec; t += 1 / 60) {
          each();
          heli.step(HEAT.lockdown, { pos: you, covered: false }, pad, stops, world, 1 / 60);
        }
      };
      run(25);
      expect(heli.spotting, 'it should have you');
      run(4, () => (you.x += 8 / 60));
      expect(heli.spotting, 'and keep the light on you as you run');
      const seenAt = you.x;
      wall = true;
      run(0.5, () => (you.x -= 8 / 60));
      expect(!heli.spotting && heli.following, 'behind a wall for a moment it still expects you');
      run(3, () => (you.x -= 8 / 60));
      expect(!heli.following && heli.light.x > seenAt + 12, `it looks where you were heading, not where you went (${(heli.light.x - seenAt).toFixed(0)} m on)`);
      const seen = new Set<string>();
      run(40, () => seen.add(`${Math.round(heli.light.x / 20)} ${Math.round(heli.light.z / 20)}`));
      expect(seen.size >= 10, `it should cover ground (${seen.size} places)`);
      // an officer on the ground sees you
      zone.pos = { x: you.x - 60, y: 0, z: you.z };
      let nearest = Infinity;
      run(12, () => (nearest = Math.min(nearest, Math.hypot(heli.light.x - zone.pos.x, heli.light.z - zone.pos.z))));
      expect(nearest < 6, `a report should bring the light there (${nearest.toFixed(0)} m)`);
    },
  },
  {
    name: 'heat ladder (#47): a roof hides you from the helicopter, it finds you again on the street, and flies home once Heat drops',
    run: (h) => {
      if (h.sim.getLocalVehicle()) h.press('enter_exit');
      onlyCrew(h, []);
      const bank = h.sim.city.buildings.find((b) => b.interior?.role === 'bank_vault')!;
      h.cheatTeleport(bank.x, bank.z + bank.depth / 2 + 6, bank.baseY);
      const heli = h.sim.helicopter, hold = () => (h.sim.career.heat = HEAT.lockdown);
      h.cheatHeat(HEAT.lockdown);
      expect(until(h, 30, () => heli.spotting, {}, hold) < Infinity, 'it finds you in the street');
      h.cheatTeleport(bank.x, bank.z, bank.baseY);
      h.wait(0.2);
      expect(h.sim.getLocalAgent().insideBuildingId === bank.id && !heli.spotting, 'indoors the light cannot see you');
      let roofless = true, low = Infinity;
      until(h, 25, () => {
        roofless &&= !heli.spotting;
        low = Math.min(low, heli.pos.y - h.sim['shotColliders'].reduce((top, b) => (heli.pos.x > b.minX && heli.pos.x < b.maxX && heli.pos.z > b.minZ && heli.pos.z < b.maxZ ? Math.max(top, b.maxY) : top), 0));
        return false;
      }, {}, hold);
      expect(roofless && heli.active && heli.lightOn && !heli.following, 'it searches on, and never through the roof');
      expect(low > 2, `clear of every roof (${low.toFixed(1)} m)`);
      h.cheatTeleport(bank.x, bank.z + bank.depth / 2 + 6, bank.baseY);
      const again = until(h, 90, () => heli.spotting, {}, hold);
      expect(again < Infinity, 'back on the street its sweep finds you');
      h.cheatHeat(0);
      const pad = helipad(h);
      expect(until(h, 60, () => !heli.active) < Infinity, 'it flies back and lands on the precinct roof');
      expect(Math.hypot(heli.pos.x - pad.x, heli.pos.z - pad.z) < 1, 'on its pad');
    },
  },
  {
    name: 'heat ladder (#47): Heat 5 locks every bridge and cruisers shoot on sight, through your car too',
    run: (h) => {
      const car = onBoulevard(h);
      const cruiser = policeCars(h)[0];
      const cop = officer(h, cruiser);
      onlyCrew(h, [cop]);
      h.cheatHeat(HEAT.citywide);
      expect(h.sim.career.blockedBridgeIds.length === 3, `every exit bridge locks (${h.sim.career.blockedBridgeIds.length})`);
      expect(events(h).some((t) => t.includes('CITYWIDE LOCKDOWN')), 'citywide lockdown banner');
      // Parked across the road in front of you, in sight but too far to step out
      Object.assign(cruiser, { pos: { x: car.pos.x - 4, y: 0, z: car.pos.z + 20 }, yaw: Math.PI / 2, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      const me = h.sim.getLocalAgent();
      const carHealth = car.health;
      // held parked: police cars drive up and stop now, and an officer on foot would arrest you first
      const spot = { ...cruiser.pos };
      until(h, 10, () => me.health < 100, {}, () => { h.sim.career.heat = HEAT.citywide; Object.assign(cruiser, { pos: { ...spot }, vel: { x: 0, y: 0, z: 0 }, speed: 0 }); });
      expect(h.sim.shotEvents.some((e) => e.shooterId === cop.id), 'the officer fires from the cruiser');
      expect(car.health < carHealth && me.health < 100, `rounds dent your car (${carHealth} -> ${car.health}) and find you (${me.health} HP)`);
      const h4 = new AgentHarness({ seed: 5 });
      const car4 = onBoulevard(h4);
      const c4 = policeCars(h4)[0];
      const cop4 = officer(h4, c4);
      onlyCrew(h4, [cop4]);
      Object.assign(c4, { pos: { x: car4.pos.x - 4, y: 0, z: car4.pos.z + 20 }, yaw: Math.PI / 2, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      until(h4, 4, () => false, {}, () => (h4.sim.career.heat = HEAT.lockdown));
      expect(!h4.sim.shotEvents.some((e) => e.shooterId === cop4.id && cop4.vehicleId), 'below Heat 5 nobody shoots from a cruiser');
      h4.dispose();
    },
  },
];
