import { validateClientMessage } from '../../../server/validators';
import { HARBOR_CITY } from '../data/harborCity';
import type { Vec3 } from '../data/types';
import { createRemotePeerMotion, lerpAngle, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import { PeerClock } from '../net/peerClock';
import type { PeerStatePacket } from '../net/roomSync';
import type { AgentHarness } from './agentHarness';
import { TICK_DT } from './agentHarness';
import { querySupportSurface } from '../sim/math';
import { coop, type CoopRoom, type Link } from './coopRoom';
import { createEmptyPlayerInput } from '../sim/botAI';

/**
 * A friend on a laggy connection (#762): where your game draws them, against where their own game has them at that very
 * moment. Two games side by side can't be filmed, so these measure it.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DELAY_MS = 150;
const JITTER_MS = 40;
/** A friend's car or a friend on foot is never drawn further than this from where they are (m) */
const NEAR_M = 1;
/** Nor does it jump by more than this in one frame, beyond how far it really went in that frame (m) */
const JUMP_M = 0.12;

/** One piece of a drive: how long, how fast (m/s; on foot any speed means a sprint) and how fast it turns (rad/s) */
type Leg = [sec: number, speed: number, yawRate: number];

/** How fast they sprint (m/s) */
const SPRINT = 8.6;
/** A sudden stop can't be foreseen: for this long after one, they may be drawn a little past it (s) */
const STOP_SEC = 0.8;

interface Track {
  /** Furthest drawn from the truth while moving or long stopped (m), and when (s) */
  worst: number;
  worstAt: number;
  /** Furthest just after a sudden stop, and how far once settled at the end (m) */
  stopWorst: number;
  settled: number;
  /** Largest frame-to-frame jump beyond the truth's own (m), and largest step at all just after a stop */
  jump: number;
  stopStep: number;
  /** Largest heading error at the wheel (rad) */
  yawOff: number;
  /** After the last turn: furthest the drawn heading went past the true one, the way it turned (rad) */
  overshoot: number;
}

/**
 * `a` moves along `legs`, at the wheel (its speed and heading set each step, the car's physics moving it) or on foot
 * (sprinting, facing where told). `b` draws them as a friend's game does. Measured from 1.5 s in, once the delay is
 * known.
 */
function follow(room: CoopRoom, a: AgentHarness, b: AgentHarness, legs: Leg[], driving: boolean, seen?: (measured: boolean) => void): Track {
  const me = a.sim.getLocalAgent();
  const car = driving ? a.sim.getLocalVehicle()! : null;
  const body = (): { pos: Vec3; yaw: number } => car ?? me;
  let yaw = body().yaw;
  let motion: RemotePeerMotion | null = null;
  let was: Vec3 | null = null, truthWas: Vec3 | null = null;
  const track: Track = { worst: 0, worstAt: 0, stopWorst: 0, settled: 0, jump: 0, stopStep: 0, yawOff: 0, overshoot: 0 };
  let t = 0, lastTurn = 0, stoppedAt = -Infinity, going = false;
  for (const [sec, speed, yawRate] of legs) {
    if (going && !speed) stoppedAt = t;
    going = speed > 0;
    for (let s = 0; s < sec - 1e-9; s += TICK_DT, t += TICK_DT) {
      yaw += yawRate * TICK_DT;
      if (car) Object.assign(car, { yaw, vel: { x: Math.sin(yaw) * speed, y: car.vel.y, z: Math.cos(yaw) * speed }, speed, yawVel: yawRate, steerAngle: 0 });
      else me.yaw = yaw;
      room.tick(TICK_DT, car ? [] : [[a, { ...createEmptyPlayerInput(), throttle: speed ? 1 : 0, sprint: true }]]);
      const truth = { ...body().pos }, trueYaw = body().yaw;
      const packet = b.sim.roomSync.peers.get('a');
      if (!packet) continue;
      motion ??= createRemotePeerMotion(packet);
      stepRemotePeerMotion(motion, packet, TICK_DT);
      seen?.(t >= 1.5);
      if (t >= 1.5) {
        const off = Math.hypot(motion.pos.x - truth.x, motion.pos.z - truth.z);
        if (t - stoppedAt < STOP_SEC) track.stopWorst = Math.max(track.stopWorst, off);
        else if (off > track.worst) Object.assign(track, { worst: off, worstAt: t });
        track.settled = off;
        // stopped dead, they are drawn going on a moment, and then sliding back: no faster than they were going
        const moved = Math.hypot(motion.pos.x - was!.x, motion.pos.z - was!.z);
        const step = Math.hypot(motion.pos.x - was!.x - (truth.x - truthWas!.x), motion.pos.z - was!.z - (truth.z - truthWas!.z));
        if (t - stoppedAt < STOP_SEC) track.stopStep = Math.max(track.stopStep, moved);
        else track.jump = Math.max(track.jump, step);
        const yawOff = lerpAngle(trueYaw, motion.yaw, 1) - trueYaw;
        if (driving) track.yawOff = Math.max(track.yawOff, Math.abs(yawOff));
        if (yawRate) lastTurn = Math.sign(yawRate);
        else if (lastTurn && driving) track.overshoot = Math.max(track.overshoot, yawOff * lastTurn);
      }
      was = { ...motion.pos };
      truthWas = truth;
    }
  }
  if (process.env.SHOW_TRACK) console.log(say(track));
  return track;
}

const say = (t: Track) => `${t.worst.toFixed(2)} m off at ${t.worstAt.toFixed(2)} s (${t.stopWorst.toFixed(2)} m just after stopping, ${t.settled.toFixed(2)} m at the end), `
  + `jumps ${t.jump.toFixed(3)} m (${t.stopStep.toFixed(3)} m a frame after stopping), heading ${t.yawOff.toFixed(3)} rad off, overshoot ${t.overshoot.toFixed(3)} rad`;

/** The south end of the county airstrip, facing up it: 140 m of open tarmac */
const STRIP = HARBOR_CITY.landingStrips!.find((s) => s.id === 'public_airstrip')!;
const START = { x: STRIP.x, z: STRIP.z - STRIP.depth / 2 + 6 };

/** At the wheel of their own car, at the start of the strip */
function drive(h: AgentHarness, right = 0): void {
  const me = h.sim.getLocalAgent();
  const car = h.sim.getLocalVehicle() ?? h.sim.vehicles.find((v) => v.ownerId === me.id && v.archetype === 'sedan')!;
  Object.assign(car, { driverId: me.id, speed: 0, yaw: 0, vel: { x: 0, y: 0, z: 0 }, pos: { ...car.pos, x: START.x + right, z: START.z } });
  me.vehicleId = car.id;
  me.pos = { ...car.pos };
}

/** On foot at the start of the strip */
function walk(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  h.sim.getLocalAgent().vehicleId = null;
  h.cheatTeleport(START.x, START.z, 0, 0);
}

function pair(room: CoopRoom): [AgentHarness, AgentHarness] {
  const a = room.join('a');
  const b = room.join('b', { delayMs: DELAY_MS, jitterMs: JITTER_MS });
  room.tick(0.5);
  return [a, b];
}

/** `act` moves `a` each step for `sec`; how far `b` draws them under the ground, and their longest move in one frame (m) */
function airborne(room: CoopRoom, a: AgentHarness, b: AgentHarness, sec: number, act: (t: number) => ReturnType<typeof createEmptyPlayerInput> | null): { under: number; step: number } {
  room.tick(1.5);
  const packet = () => b.sim.roomSync.peers.get('a')!;
  const motion = createRemotePeerMotion(packet());
  let under = 0, step = 0;
  for (let t = 0; t < sec; t += TICK_DT) {
    const input = act(t);
    room.tick(TICK_DT, input ? [[a, input]] : []);
    const was = { ...motion.pos };
    stepRemotePeerMotion(motion, packet(), TICK_DT, b.sim.city);
    if (t < 0.5) continue;
    under = Math.max(under, querySupportSurface(b.sim.city, motion.pos.x, motion.pos.z, packet().pos.y).y - motion.pos.y);
    step = Math.max(step, Math.hypot(motion.pos.x - was.x, motion.pos.y - was.y, motion.pos.z - was.z));
  }
  return { under, step };
}

const lagged = (link: Link, name: string, run: (room: CoopRoom) => void) => ({
  name: `smooth friends (#762): ${name} (${DELAY_MS} ms + ${JITTER_MS} ms jitter, ${link})`,
  run: coop(link, run) as () => void,
});

export const smoothPeerScenarios: { name: string; run: () => void }[] = [
  ...(['relay', 'server'] as const).map((link) => lagged(link, `a friend's car at 20 m/s stays within ${NEAR_M} m of where it is, and never jumps`, (room) => {
    const [a, b] = pair(room);
    drive(a);
    const t = follow(room, a, b, [[6, 20, 0]], true);
    expect(t.worst < NEAR_M && t.jump < JUMP_M, `drawn ${say(t)}`);
  })),
  lagged('relay', 'a turning car keeps close and does not swing past the turn', (room) => {
    const [a, b] = pair(room);
    drive(a, 6);
    // at 20 m/s, a bend of 30 degrees to the left on a 40 m radius, then straight on
    const t = follow(room, a, b, [[1.8, 20, 0], [1, 20, -0.5], [1.1, 20, 0]], true);
    expect(t.worst < NEAR_M && t.jump < JUMP_M, `drawn ${say(t)}`);
    expect(t.yawOff < 0.15 && t.overshoot < 0.12, `drawn ${say(t)}`);
  }),
  lagged('relay', `a friend on foot stays within ${NEAR_M} m too, sprinting, turning and stopping`, (room) => {
    const [a, b] = pair(room);
    walk(a);
    room.tick(0.3);
    const t = follow(room, a, b, [[2.5, 1, 0], [1.2, 1, -1.2], [1, 1, 0], [1.5, 0, 0]], false);
    expect(t.worst < NEAR_M && t.jump < JUMP_M, `drawn ${say(t)}`);
    // nobody can know they will stop: for a moment they are drawn past it, then they come back to it
    expect(t.stopWorst < 2 && t.stopStep < SPRINT * TICK_DT * 1.05 && t.settled < 0.05, `drawn ${say(t)}`);
  }),
  {
    name: 'smooth friends (#762): a car does not swing round as a friend facing the other way gets in or out',
    run: () => {
      const packet = (inVehicle: boolean, yaw: number) => ({ peerId: 'friend', name: 'Friend', pos: { x: 0, y: 0, z: 0 }, yaw, pitch: 0, roll: 0, speed: 0, inVehicle }) as PeerStatePacket;
      const motion = createRemotePeerMotion(packet(false, 0));
      for (const [inVehicle, yaw] of [[true, Math.PI], [false, 0]] as const) {
        stepRemotePeerMotion(motion, packet(inVehicle, yaw), TICK_DT);
        expect(Math.abs(lerpAngle(yaw, motion.yaw, 1) - yaw) < 0.01, `it should stand as it stood: ${motion.yaw.toFixed(2)}, not ${yaw.toFixed(2)}`);
      }
    },
  },
  {
    name: 'smooth friends (#762): the delay is measured whatever the two clocks say',
    run: () => {
      const a = new PeerClock(), b = new PeerClock();
      // b's clock is 1 h ahead; 150 ms each way, then one packet 40 ms later than the others
      const AHEAD = 3_600_000, WAY = 150;
      let lag: number | undefined;
      for (let ms = 0; ms < 3000; ms += 66) {
        const fromA = a.stamp(ms);
        b.hear('a', 'b', fromA.sent, fromA.echo, ms + WAY + AHEAD);
        const fromB = b.stamp(ms + WAY + 20 + AHEAD);
        lag = a.hear('b', 'a', fromB.sent, fromB.echo, ms + 2 * WAY + 20);
      }
      expect(lag !== undefined && Math.abs(lag - 0.15) < 0.005, `a should find 150 ms, found ${lag}`);
      const late = b.stamp(4000 + AHEAD);
      const slow = a.hear('b', 'a', late.sent, late.echo, 4000 + WAY + 40);
      expect(slow !== undefined && Math.abs(slow - 0.19) < 0.005, `a late packet should be 190 ms old, found ${slow}`);
      expect(a.hear('c', 'a', undefined, undefined, 0) === undefined, 'an older game sends no clock: no guess');
    },
  },
  {
    name: 'smooth friends (#762): the server passes the clocks on, and refuses bad ones',
    run: () => {
      const base = { peerId: 'a', name: 'A', archetype: 'sedan', inVehicle: true, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0 };
      const pass = (extra: Record<string, unknown>) => {
        const r = validateClientMessage({ type: 'state', payload: { ...base, ...extra } });
        expect(r.ok && r.msg.type === 'state', 'the position itself should still pass');
        return r.msg.payload as { sent?: number; echo?: Record<string, [number, number]>; lag?: number };
      };
      const good = pass({ sent: 1234, echo: { b: [99, 12] } });
      expect(good.sent === 1234 && good.echo?.b[0] === 99 && good.echo.b[1] === 12, 'good clocks should pass');
      for (const bad of [{ sent: -1 }, { sent: 'x' }, { sent: Infinity }]) expect(pass(bad).sent === undefined, `${JSON.stringify(bad)} should be dropped`);
      const echoes: unknown[] = [[1, 2], { b: [1] }, { b: [1, -5] }, { b: [1, 1e9] }, { 'b c': [1, 2] }, { b: ['1', 2] },
        Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, [1, 2]]))];
      for (const echo of echoes) expect(pass({ echo }).echo === undefined, `echo ${JSON.stringify(echo)} should be dropped`);
      expect(pass({ lag: 0.3 }).lag === undefined, 'nobody tells another game how late its news is');
    },
  },
  lagged('relay', 'a passenger stays in their seat in the lagged car', (room) => {
    const [a, b] = pair(room);
    drive(a);
    room.tick(0.5);
    const you = b.sim.getLocalAgent();
    walk(b);
    b.cheatTeleport(START.x + 2.2, START.z, 0, 0);
    room.tick(0.5);
    b.press('enter_exit');
    room.tick(0.5);
    expect(b.sim.rideAlong.ride?.driverId === 'a', 'b should ride with a');
    let worst = 0, apart = 0;
    const t = follow(room, a, b, [[1.8, 20, 0], [1, 20, -0.5], [1.1, 20, 0]], true, (measured) => {
      const car = a.sim.getLocalVehicle()!;
      if (measured) worst = Math.max(worst, Math.hypot(you.pos.x - car.pos.x, you.pos.z - car.pos.z));
      apart = Math.max(apart, Math.hypot(you.pos.x - b.sim.rideAlong.car!.pos.x, you.pos.z - b.sim.rideAlong.car!.pos.z));
    });
    expect(b.sim.rideAlong.ride?.driverId === 'a' && you.vehicleId === b.sim.rideAlong.car?.id, 'b should still be aboard');
    expect(apart < 1e-6, `b sits ${apart.toFixed(2)} m from the car they ride in`);
    expect(worst < NEAR_M * 1.5, `b is ${worst.toFixed(2)} m from where a's car really is (${say(t)})`);
  }),
  lagged('relay', 'a friend who lands from a jump, on foot or in a car, is not drawn sinking into the ground', (room) => {
    const [a, b] = pair(room);
    walk(a);
    const feet = airborne(room, a, b, 4, (t) => ({ ...createEmptyPlayerInput(), throttle: 1, sprint: true, jump: t % 1 > 0.9 }));
    expect(feet.under < 0.15, `a jumping friend is drawn ${feet.under.toFixed(2)} m under the ground`);
    drive(a);
    let hopped = false;
    const wheels = airborne(room, a, b, 4, (t) => {
      const car = a.sim.getLocalVehicle()!;
      const speed = 20;
      Object.assign(car, { yaw: 0, vel: { x: 0, y: car.vel.y, z: speed }, speed });
      if (t > 1 && !hopped) {
        hopped = true;
        car.vel.y = 9;
        car.pos.y += 0.3;
        car.grounded = false;
      }
      return null;
    });
    expect(wheels.under < 0.15, `a friend's car is drawn ${wheels.under.toFixed(2)} m under the ground`);
  }),
  lagged('relay', 'a friend who falls 15 m, or skids sideways, moves smoothly all the way', (room) => {
    const [a, b] = pair(room);
    walk(a);
    let dropped = false;
    const fall = airborne(room, a, b, 4, (t) => {
      if (t > 0.2 && !dropped) {
        dropped = true;
        a.sim.getLocalAgent().pos.y += 15;
      }
      return null;
    });
    expect(fall.step < 1, `a falling friend jumps ${fall.step.toFixed(2)} m in a frame`);
    drive(a);
    const skid = airborne(room, a, b, 3, (t) => {
      const car = a.sim.getLocalVehicle()!;
      Object.assign(car, { yaw: Math.PI / 2, speed: 0, vel: { x: 0, y: 0, z: 0 }, pos: { ...car.pos, x: START.x, z: START.z + 15 * t } });
      return null;
    });
    expect(skid.step < 1, `a skidding friend jumps ${skid.step.toFixed(2)} m in a frame`);
  }),
];
