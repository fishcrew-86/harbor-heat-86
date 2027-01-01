import { audibleEngines, engineLoop, engineOf, ENGINES, layerRpms, revsAtSpeed, type RunningEngine } from '../audio/engineSound';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { gearAt, TOP_GEAR } from '../sim/gearbox';
import { stepVehiclePhysics } from '../sim/vehiclePhysics';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const engine = (id: string, x: number, own = false, vx = 0): RunningEngine => ({ id, kind: 'sedan', pos: { x, y: 0, z: 0 }, vel: { x: vx, y: 0, z: 0 }, speed: Math.abs(vx), revs: 0.15, own });
const ears = { position: { x: 0, y: 0, z: 0 }, rightX: 1, rightZ: 0 };

export const engineSoundScenarios: { name: string; run: () => void }[] = [
  {
    name: 'engine sound (#238): the two-blade plane propeller follows shaft speed',
    run: () => {
      const spec = engineOf('plane');
      for (const rpm of layerRpms(spec)) {
        const samples = engineLoop(spec, rpm, 24000);
        const turns = 2 * Math.round(samples.length / 24000 * rpm / 120);
        let sin = 0, cos = 0;
        for (let i = 0; i < samples.length; i++) {
          const phase = 2 * Math.PI * i * turns * 2 / samples.length;
          sin += samples[i] * Math.sin(phase);
          cos += samples[i] * Math.cos(phase);
        }
        expect(2 * Math.hypot(sin, cos) / samples.length > 0.08, 'missing blade beat at ' + rpm + ' rpm');
      }
    },
  },
  {
    name: 'engine sound (#238): every engine loops without a click, fires at its own rate and stays at an even loudness',
    run: () => {
      const rate = 24000;
      for (const [kind, spec] of Object.entries(ENGINES)) for (const rpm of layerRpms(spec)) {
        const loop = engineLoop(spec, rpm, rate);
        let power = 0, step = 0;
        for (let i = 0; i < loop.length; i++) {
          expect(Number.isFinite(loop[i]) && Math.abs(loop[i]) < 0.8, `${kind} at ${rpm.toFixed(0)}: sample ${loop[i]}`);
          power += loop[i] ** 2 / loop.length;
          if (i) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
        }
        const join = Math.abs(loop[0] - loop[loop.length - 1]);
        expect(join <= step, `${kind} at ${rpm.toFixed(0)}: clicks where it joins (${join.toFixed(3)} against ${step.toFixed(3)})`);
        const rms = Math.sqrt(power);
        expect(rms > 0.15 && rms < 0.27, `${kind} at ${rpm.toFixed(0)}: loudness ${rms.toFixed(2)}`);
        const turns = (loop.length / rate) * (rpm / 120);
        expect(Math.abs(turns - Math.round(turns)) < 0.01, `${kind}: the loop holds ${turns.toFixed(2)} engine cycles`);
      }
      expect(engineOf('hovercraft') === ENGINES.sedan, 'an unlisted vehicle needs a sound too');
    },
  },
  {
    name: 'engine sound (#238): a friend\'s revs follow their speed through the gears like the driver\'s own',
    run: () => {
      const h = new AgentHarness();
      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan')!;
      const { maxSpeed } = VEHICLE_ARCHETYPES.sedan;
      let drops = 0, before = 0;
      for (let v = 0; v <= maxSpeed; v += 0.1) {
        const revs = revsAtSpeed('sedan', v);
        expect(revs >= 0.15 && revs <= 1, `${revs} at ${v.toFixed(1)} m/s`);
        if (revs < before - 0.05) drops++;
        before = revs;
      }
      expect(drops === TOP_GEAR - 1, `changed gear ${drops} times`);
      expect(revsAtSpeed('sedan', 0) === 0.15 && Math.abs(car.speed) < 0.1, 'standing still is idling');
      expect(revsAtSpeed('sedan', -5) === revsAtSpeed('sedan', 5), 'reversing revs too');
      for (const kind of ['plane', 'boat'] as const) {
        const top = VEHICLE_ARCHETYPES[kind].maxSpeed;
        const revs = Array.from({ length: 101 }, (_, i) => revsAtSpeed(kind, (top * i) / 100));
        expect(revs[0] < 0.3 && revs[100] === 1, `${kind}: from ${revs[0]} to ${revs[100]}`);
        expect(revs.every((r, i) => !i || (r > revs[i - 1] && r - revs[i - 1] < 0.02)), `a ${kind} has no gears to change`);
      }
    },
  },
  {
    name: 'engine sound (#238): your own engine surrounds you, a friend\'s comes from where it is and fades with distance',
    run: () => {
      const [own] = audibleEngines([engine('me', 40, true)], ears);
      expect(own.level === 1 && own.pan === 0, 'your own engine should be at full level');
      const [right] = audibleEngines([engine('r', 10)], ears), [left] = audibleEngines([engine('l', -10)], ears), [far] = audibleEngines([engine('f', 50)], ears);
      expect(right.pan > 0.5 && left.pan < -0.5, 'sides are swapped or missing');
      expect(far.level < right.level * 0.2 && right.level < 1, 'distance should quieten it');
      expect(!audibleEngines([engine('gone', 90)], ears).length, 'nothing from out of earshot');
      expect(audibleEngines([engine('to', 30, false, -20)], ears)[0].doppler > 1.03, 'coming closer should sound higher');
      expect(audibleEngines(Array.from({ length: 9 }, (_, i) => engine(`p${i}`, 5 + i)), ears).length === 4, 'too many at once');
    },
  },
  {
    name: 'engine revs (#942): flat out a car shifts before the redline, never drops to idle between gears, and settles well below the limit',
    run: () => {
      const h = new AgentHarness();
      const car = h.sim.vehicles.find((v) => v.archetype === 'sedan')!;
      const { maxSpeed } = VEHICLE_ARCHETYPES.sedan;
      const from = { ...car.pos };
      let shifts = 0;
      for (let i = 0; i < 6 * 60; i++) {
        const gear = car.gear;
        stepVehiclePhysics(car, { throttle: 1, steer: 0, handbrake: false, shiftUp: false, shiftDown: false, recover: false, flightPitch: 0 }, h.sim.city, [], 1 / 60);
        Object.assign(car.pos, from); // on a rolling road
        expect(car.rpm < 0.9, `${car.rpm.toFixed(2)} revs in gear ${car.gear} at ${car.speed.toFixed(1)} m/s`);
        if (car.gear === gear) continue;
        shifts++;
        expect(car.gear === gear + 1 && car.rpm > 0.4, `gear ${gear} to ${car.gear}: fell to ${car.rpm.toFixed(2)}`);
      }
      expect(shifts === TOP_GEAR - 1, `${shifts} shifts`);
      expect(car.speed > maxSpeed * 0.98 && car.rpm > 0.5 && car.rpm < 0.75, `${car.rpm.toFixed(2)} revs at ${car.speed.toFixed(1)} m/s`);
    },
  },
  {
    name: 'engine revs (#942): a speed that wavers around a shift does not hunt between two gears',
    run: () => {
      for (let share = 0.05; share < 1; share += 0.01) {
        let gear = gearAt(share), changes = 0;
        for (let i = 0; i < 40; i++) {
          const next = gearAt(share + (i % 2 ? 0.02 : -0.02), gear);
          if (next !== gear) changes++;
          gear = next;
        }
        expect(changes <= 1, `${changes} changes around ${share.toFixed(2)} of top speed`);
      }
    },
  },
];
