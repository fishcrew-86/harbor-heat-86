import { DUCKED, isCritical, SfxBus } from '../audio/sfxBus';
import type { PlayerInput } from '../data/types';
import { NearMiss, type PassedCar } from '../sim/nearMiss';
import { audibleEngines, heardFrom, VEHICLE_RANGE } from '../audio/engineSound';
import { audibleCarNoises, BumpEar, type NoisyCar } from '../audio/carNoiseSound';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const carOf = (by: AgentHarness, name: string) => by.sim.roomSync.peers.get(name)?.car;
/** Turn the car at its bay to face along the open road (east) or into the wall behind the bay (north) */
function face(h: AgentHarness, yaw: number): void {
  const car = h.sim.getLocalVehicle();
  expect(car, 'should start at the wheel');
  Object.assign(car, { yaw, speed: 0, vel: { x: 0, y: 0, z: 0 } });
}
const EAST = Math.PI / 2;
const NORTH = 0;
const drive = (room: CoopRoom, h: AgentHarness, sec: number, input: Partial<PlayerInput>) => {
  for (let t = 0; t < sec - 1e-6; t += 0.1) room.tick(0.1, [[h, input]]);
};

const LINKS = ['tabs', 'relay', 'server'] as const;

export const carNoiseScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `car noise (#782): a friend hears your horn, your skid and your crash, and your engine's revs and throttle (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      // b's car waits out of a's way, south of the bays
      const theirs = b.sim.getLocalVehicle()!, mine = a.sim.getLocalVehicle()!;
      theirs.pos = { ...mine.pos, z: mine.pos.z - 24 };
      room.tick(0.3);
      face(a, EAST);
      drive(room, a, 1.2, { throttle: 1, horn: true });
      expect(a.sim.carNoise.horn && carOf(b, 'a')?.horn === true, `b should hear a's horn: ${JSON.stringify(carOf(b, 'a'))}`);
      const sent = carOf(b, 'a')!;
      expect(sent.throttle === 1 && (sent.revs ?? 0) > 0.15, `a's foot and revs: ${JSON.stringify(sent)}`);
      drive(room, a, 1.2, { throttle: 1 });
      expect(carOf(b, 'a')?.horn === false, 'and hear it stop');
      expect(a.sim.carNoise.bumps === 0 && a.sim.carNoise.skid === 0, `a straight run is quiet: ${JSON.stringify(a.sim.carNoise)}`);

      let skid = 0, heardSkid = 0;
      for (let t = 0; t < 0.8; t += 0.1) {
        room.tick(0.1, [[a, { throttle: 0.4, steer: 1, handbrake: true }]]);
        skid = Math.max(skid, a.sim.carNoise.skid);
        heardSkid = Math.max(heardSkid, carOf(b, 'a')?.skid ?? 0);
      }
      expect(skid > 0.4 && heardSkid > 0.3, `a handbrake turn at speed should skid: a ${skid}, b heard ${heardSkid}`);
      drive(room, a, 1, {});
      expect(carOf(b, 'a')?.skid === 0, 'and the tyres go quiet once it stops sliding');
      const bumpsSoFar = a.sim.carNoise.bumps;

      face(a, NORTH);
      room.tick(0.1);
      const before = carOf(b, 'a')?.bump?.n;
      drive(room, a, 2.6, { throttle: 1 });
      const hit = carOf(b, 'a')?.bump;
      expect(a.sim.carNoise.bumps > bumpsSoFar && hit && hit.n !== before, `driving into the wall should be a crash b hears: ${JSON.stringify(hit)} from ${before}`);
      expect(a.sim.carNoise.bumps - bumpsSoFar <= 3, `one crash, not a rattle of them: ${a.sim.carNoise.bumps - bumpsSoFar}`);
      expect(Math.max(hit.power, a.sim.carNoise.bumpPower) > 0 && hit.power <= 1, `with how hard it was: ${JSON.stringify(hit)}`);
      room.recount(a);
    }),
  })),
  {
    name: 'car noise (#782): hard driving with no crash is no crash, and a car put somewhere else is not a crash',
    run: coop('tabs', (room) => {
      const a = room.join('a');
      room.tick(0.5);
      face(a, EAST);
      drive(room, a, 2.5, { throttle: 1 });
      drive(room, a, 0.6, { throttle: -1 });
      drive(room, a, 0.6, { throttle: 1, steer: -1 });
      expect(a.sim.carNoise.bumps === 0, `braking and steering hard: ${a.sim.carNoise.bumps} crashes`);
      const car = a.sim.getLocalVehicle()!;
      car.pos = { ...car.pos, x: car.pos.x - 3 };
      car.vel = { x: 0, y: 0, z: 0 };
      room.tick(0.2);
      expect(a.sim.carNoise.bumps === 0, 'a car lifted back to a spot did not crash');
      drive(room, a, 1, { throttle: 1 });
      car.vel = { x: 0, y: 0, z: 0 };
      room.tick(0.1);
      expect(a.sim.carNoise.bumps === 0, 'nor one the game stopped where it stood');
      expect(room.sent.some(({ from, msg }) => from === 'a' && msg.type === 'state' && (msg.payload as { car?: { bump?: unknown } }).car?.bump), 'the crash count goes out with the car');
    }),
  },
  {
    name: "car noise (#782): the server drops a friend's bad car noises and keeps the rest of the packet",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const state = room.sent.filter(({ from, msg }) => from === 'a' && msg.type === 'state').at(-1)!.msg.payload as Record<string, unknown> & { car: Record<string, unknown> };
      expect(state?.car, 'a sends their car');
      const good = { revs: 0.5, throttle: -0.4, skid: 0.7, scrape: 0.4, horn: true, bump: { n: 12, power: 0.6 } };
      const check = (car: Record<string, unknown>) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, car: { ...state.car, ...car } } });
        expect(res.ok, `the packet should still be taken: ${JSON.stringify(res)}`);
        return (res as unknown as { msg: { payload: { car?: Record<string, unknown> } } }).msg.payload.car!;
      };
      const kept = check(good);
      for (const [k, v] of Object.entries(good)) expect(JSON.stringify(kept[k]) === JSON.stringify(v), `${k} should pass: ${JSON.stringify(kept)}`);
      const bad: Record<string, unknown>[] = [
        { revs: 2 }, { revs: -0.1 }, { revs: Number.NaN }, { revs: '1' }, { throttle: 1.5 }, { throttle: Number.POSITIVE_INFINITY }, { skid: 9 },
        { skid: -1 }, { scrape: 1.2 }, { scrape: 'loud' }, { horn: 'yes' }, { horn: 1 }, { bump: { n: -1, power: 0.5 } }, { bump: { n: 1.5, power: 0.5 } }, { bump: { n: 1e9, power: 0.5 } },
        { bump: { n: 3, power: 4 } }, { bump: { n: 3 } }, { bump: 'crash' }, { bump: null },
      ];
      for (const field of bad) {
        const [k] = Object.keys(field);
        const car = check(field);
        expect(!(k in car), `the server let through ${JSON.stringify(field)}: ${JSON.stringify(car)}`);
        expect(car.color === state.car.color && car.steer === state.car.steer, 'and the car still shows');
      }
      // through the real link: a game that sends nonsense is heard as a quiet car, not a broken one
      a.sim.roomSync.broadcastState({ ...(state as object), car: { ...state.car, skid: 50, horn: 'loud', bump: { n: -4, power: 9 }, revs: Number.NaN } } as never, [], 1);
      room.tick(0.05);
      const heard = carOf(b, 'a');
      expect(heard && heard.skid === undefined && heard.horn === undefined && heard.bump === undefined && heard.revs === undefined, `b got ${JSON.stringify(heard)}`);
    }),
  },
  {
    name: "car noise (#782): a friend's horn, tyres and crashes fall off with distance as their engine does, and each crash plays once",
    run: () => {
      const ear = { position: { x: 0, y: 1, z: 0 }, rightX: 1, rightZ: 0 };
      const at = (x: number, own = false): NoisyCar => ({ id: `c${x}`, kind: 'sedan', pos: { x, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, skid: 1, horn: true, own });
      for (const d of [2, 10, 25, 50, 69]) {
        const noise = audibleCarNoises([at(d)], ear)[0];
        const engine = audibleEngines([{ ...at(d), speed: 0, revs: 0.2 }], ear)[0];
        expect(noise && engine && noise.level === engine.level && noise.pan === engine.pan, `at ${d} m: noise ${noise?.level}, engine ${engine?.level}`);
        expect(noise.level === heardFrom(at(d).pos, at(d).vel, ear)?.level, 'one falloff for both');
      }
      const levels = [5, 15, 30, 60].map((d) => audibleCarNoises([at(d)], ear)[0].level);
      expect(levels.every((l, i) => !i || l < levels[i - 1]), `further is quieter: ${levels}`);
      expect(audibleCarNoises([at(5)], ear)[0].pan > 0.5, 'a car to the right is heard on the right');
      expect(!audibleCarNoises([at(VEHICLE_RANGE + 1)], ear).length, 'past 70 m a friend is not heard');
      expect(audibleCarNoises([at(VEHICLE_RANGE + 50, true)], ear)[0]?.level === 1, 'your own car is always around you');
      expect(!audibleCarNoises([{ ...at(5), pos: { x: Number.NaN, y: 0, z: 0 } }], ear).length, 'a car nowhere is not heard');

      const ears = new BumpEar();
      const plays = [3, 3, 3, 4, 4, undefined, 4, 5, 5, 1.5].map((n) => ears.heard(n));
      expect(JSON.stringify(plays) === JSON.stringify([false, false, false, true, false, false, false, true, false, false]), `crashes heard: ${plays}`);
    },
  },
  {
    name: 'driving sounds (#805): grinding along a wall scrapes, a friend hears it, and it stops with the wall; head-on is a crash, not a scrape',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      b.sim.getLocalVehicle()!.pos.z -= 24;
      room.tick(0.3);
      face(a, EAST - 0.3);
      const car = a.sim.getLocalVehicle()!;
      let most = 0, heard = 0;
      for (let t = 0; t < 4; t += 0.1) {
        room.tick(0.1, [[a, { throttle: 1 }]]);
        most = Math.max(most, a.sim.carNoise.scrape);
        heard = Math.max(heard, carOf(b, 'a')?.scrape ?? 0);
      }
      expect(most > 0.15 && heard > 0.1, `a wall at a slant should scrape: a ${most}, b heard ${heard}, at ${JSON.stringify(car.pos)}`);
      face(a, EAST + Math.PI / 2);
      drive(room, a, 1.5, { throttle: 1 });
      expect(a.sim.carNoise.scrape === 0 && carOf(b, 'a')?.scrape === 0, `and go quiet off it: ${a.sim.carNoise.scrape}`);
      const before = a.sim.carNoise.bumps;
      face(a, NORTH);
      let nose = 0;
      for (let t = 0; t < 4; t += 0.1) { room.tick(0.1, [[a, { throttle: 1 }]]); nose = Math.max(nose, a.sim.carNoise.scrape); }
      expect(a.sim.carNoise.bumps > before && nose < 0.1, `straight into it is a crash: scrape ${nose}`);
      room.recount(a);
    }),
  },
  {
    name: 'driving sounds (#805): shooting past a car or a post whooshes once, on its side; slow, wide, touching or keeping pace does not',
    run: (h) => {
      const mine = h.sim.getLocalVehicle()!;
      const go = (speed: number, o: { x: number; vel?: number; yaw?: number; post?: boolean; touching?: boolean }) => {
        const near = new NearMiss(), v = { ...mine, yaw: 0, vel: { x: 0, y: 0, z: speed }, pos: { x: 0, y: 0, z: -10 } }; // synthetic fixture
        const other: PassedCar = { pos: { x: o.x, y: 0, z: 0 }, vel: { x: 0, y: 0, z: o.vel ?? 0 }, yaw: o.yaw ?? 0, archetype: 'sedan' };
        const post = { id: 'post', minX: o.x - 0.1, maxX: o.x + 0.1, minY: 0, maxY: 5, minZ: -0.1, maxZ: 0.1 };
        for (let t = 0; t < 1.5; t += 1 / 60) {
          v.pos.z += speed / 60;
          other.pos.z += other.vel.z / 60;
          near.step(v, o.post ? [] : [other], o.post ? [post] : [], o.touching ?? false, 1 / 60);
        }
        return near.drain();
      };
      const fast = go(30, { x: 2.8 }), [slowest] = go(17, { x: 2.8 });
      // x runs to the left of a car that faces along z
      expect(fast.length === 1 && fast[0].side === -1 && go(30, { x: -2.8 })[0]?.side === 1, `once, on its side: ${JSON.stringify(fast)}`);
      expect(slowest && slowest.power < fast[0].power && fast[0].power <= 1, `faster is louder: ${JSON.stringify([slowest, fast[0]])}`);
      expect(go(30, { x: 3.4 })[0].power < fast[0].power, 'and closer is louder');
      expect(go(12, { x: 2.8, vel: -12 }).length === 1, 'a car coming the other way counts with both speeds');
      expect(go(30, { x: 1.5, post: true }).length === 1, 'so does a post');
      for (const [why, got] of [['slow', go(10, { x: 2.8 })], ['wide', go(30, { x: 6 })], ['touching', go(30, { x: 2.8, touching: true })], ['hit', go(30, { x: 1 })], ['same pace', go(30, { x: 2.8, vel: 28 })], ['a post at the kerb', go(30, { x: 3, post: true })]] as const)
        expect(!got.length, `${why} is no near miss: ${JSON.stringify(got)}`);
    },
  },
  {
    name: 'driving sounds (#805): an alarm pushes the other sounds down 4 dB while it lasts, and lets them back',
    run: () => {
      // a gain that only remembers what it was told
      const gain = () => { const to: [number, number][] = []; return { connect() {}, to, gain: { cancelScheduledValues: (at: number) => { while (to.length && to[to.length - 1][1] >= at) to.pop(); }, setTargetAtTime: (v: number, at: number) => { to.push([v, at]); } } }; };
      const made: ReturnType<typeof gain>[] = [];
      const ctx = { currentTime: 0, createGain: () => { const g = gain(); made.push(g); return g; } };
      const bus = new SfxBus(ctx as unknown as BaseAudioContext, {} as AudioNode), { to } = made[1];
      const near = (x: number, y: number) => Math.abs(x - y) < 1e-6;
      expect(near(20 * Math.log10(DUCKED), -4), 'four decibels');
      bus.duck(2.3, 0.8, 10);
      expect(near(to[0][0], DUCKED) && near(to[1][0], 1) && near(to[1][1], 12.3), `down, then back after it: ${JSON.stringify(to)}`);
      bus.duck(0.3, 0.02, 11);
      expect(near(to.at(-2)![0], DUCKED) && near(to.at(-1)![1], 12.3), `a faint short beep on top changes nothing: ${JSON.stringify(to)}`);
      bus.duck(2.3, 0.8, 12);
      expect(near(to.at(-1)![1], 14.3) && !to.some(([v, at]) => v === 1 && at < 14), `a bell that goes on ringing holds them down: ${JSON.stringify(to)}`);
      bus.duck(0.3, 0.05, 20);
      expect(to.at(-2)![0] > 0.9, `a far-off one hardly does: ${JSON.stringify(to)}`);
      expect(made[0].to.length === 0 && isCritical('gem_bell') && isCritical('siren_wail') && !isCritical('car_crash'), 'the alarms themselves are never pushed down');
    },
  },
];
