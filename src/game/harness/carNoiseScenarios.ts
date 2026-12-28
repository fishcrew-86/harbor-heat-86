import type { PlayerInput } from '../data/types';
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
      const good = { revs: 0.5, throttle: -0.4, skid: 0.7, horn: true, bump: { n: 12, power: 0.6 } };
      const check = (car: Record<string, unknown>) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, car: { ...state.car, ...car } } });
        expect(res.ok, `the packet should still be taken: ${JSON.stringify(res)}`);
        return (res as unknown as { msg: { payload: { car?: Record<string, unknown> } } }).msg.payload.car!;
      };
      const kept = check(good);
      for (const [k, v] of Object.entries(good)) expect(JSON.stringify(kept[k]) === JSON.stringify(v), `${k} should pass: ${JSON.stringify(kept)}`);
      const bad: Record<string, unknown>[] = [
        { revs: 2 }, { revs: -0.1 }, { revs: Number.NaN }, { revs: '1' }, { throttle: 1.5 }, { throttle: Number.POSITIVE_INFINITY }, { skid: 9 },
        { skid: -1 }, { horn: 'yes' }, { horn: 1 }, { bump: { n: -1, power: 0.5 } }, { bump: { n: 1.5, power: 0.5 } }, { bump: { n: 1e9, power: 0.5 } },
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
];
