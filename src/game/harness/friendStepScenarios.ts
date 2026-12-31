import type { Vec3 } from '../data/types';
import { FRIEND_LEVEL, Footsteps, heardAt, localWalker, peerWalker } from '../audio/footsteps';
import { stridePhase } from '../render/crewPose';
import { WALK_PHASE_PER_M } from '../sim/agentPhysics';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { TICK_DT, type AgentHarness } from './agentHarness';

/**
 * A friend's footsteps (#755, from #708): one person walking nearby. Their walk cycle comes from their packets through
 * the same smoothing their crew model is drawn with, so these drive the real remotePeerState.ts at real packet rates.
 */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Packets come about 15 times a second (remotePeerState.ts) */
const PACKET_HZ = 15;

const packet = (pos: Vec3, speed: number): PeerStatePacket => ({
  peerId: 'friend', name: 'Friend', archetype: 'sedan', bayIndex: 1, inVehicle: false,
  pos: { ...pos }, yaw: 0, pitch: 0, roll: 0, speed, heldItemLabel: null, heat: 0,
} as PeerStatePacket);

/** Steps a second the local player makes at `speed`: their walk cycle through the drawn stride, a step each half */
const localRate = (speed: number) => (speed * WALK_PHASE_PER_M * stridePhase(1)) / Math.PI;

interface Played { t: number; sfx: string; volume: number }

/** A friend walking straight along +z from `start` for `sec`, drawn at `fps`; what your game plays for them */
function friendWalk(start: Vec3, ear: Vec3 | ((p: Vec3) => Vec3), speed: number, fps: number, sec: number, city: AgentHarness['sim']['city']) {
  const feet = new Footsteps(city);
  let sent = packet(start, speed);
  const motion: RemotePeerMotion = createRemotePeerMotion(sent);
  const played: Played[] = [];
  const dt = 1 / fps;
  for (let i = 0; i < Math.round(sec * fps); i++) {
    const t = i * dt;
    if (Math.floor(t * PACKET_HZ) !== Math.floor((t - dt) * PACKET_HZ)) sent = packet({ x: start.x, y: start.y, z: start.z + speed * t }, speed);
    stepRemotePeerMotion(motion, sent, dt);
    const at = typeof ear === 'function' ? ear(motion.pos) : ear;
    feet.update([peerWalker(sent, motion)], at, (sfx, volume) => played.push({ t, sfx, volume }));
  }
  return played;
}

/** A clear stretch of road deck to walk on */
function bridgeDeck(h: AgentHarness): Vec3 {
  const br = h.sim.city.bridges.find((b) => b.kind === 'city_exit')!;
  return { x: br.x, y: br.topY, z: br.z };
}

export const friendStepScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: "friend footsteps (#755): a friend's walk and sprint make your own cadence and gait, at 60 and 144 fps",
    run: (h) => {
      const deck = bridgeDeck(h);
      const ear = (p: Vec3) => ({ x: p.x + 2, y: p.y, z: p.z }); // walking 2 m beside them
      for (const fps of [60, 144]) {
        for (const [speed, gait] of [[5.4, 'walk'], [8.6, 'sprint']] as const) {
          const played = friendWalk({ x: deck.x - 2, y: deck.y, z: deck.z - 15 }, ear, speed, fps, 6, h.sim.city)
            .filter((e) => e.t >= 1 && e.sfx.startsWith('step_')); // after the first second, up to speed
          const perSec = played.length / 5;
          const want = localRate(speed);
          expect(Math.abs(perSec - want) <= want * 0.1,
            `${gait} at ${fps} fps: a friend made ${perSec.toFixed(2)} steps a second, you make ${want.toFixed(2)}`);
          const gaits = [...new Set(played.map((e) => e.sfx.split('_').at(-2)))];
          expect(gaits.length === 1 && gaits[0] === gait, `${gait} at ${fps} fps: a friend's steps played as ${gaits.join(', ')}`);
          const gaps = played.slice(1).map((e, i) => e.t - played[i].t);
          expect(gaps.every((g) => g > 0.7 / want), `${gait} at ${fps} fps: steps bunch up, gaps ${gaps.map((g) => g.toFixed(2)).join(' ')}`);
        }
      }
    },
  },
  {
    name: "friend footsteps (#755): quieter than your own beside you, much quieter at 15 m, silent far off",
    run: (h) => {
      expect(heardAt(0) === FRIEND_LEVEL && FRIEND_LEVEL <= 0.5, `beside you a friend plays at ${heardAt(0)}, your own at 1`);
      expect(heardAt(2) < 0.45 && heardAt(2) > 0.3, `at 2 m a friend plays at ${heardAt(2).toFixed(3)}: under your own, still clear`);
      expect(heardAt(15) < heardAt(2) / 6, `at 15 m (${heardAt(15).toFixed(3)}) a friend should be far under 2 m (${heardAt(2).toFixed(3)})`);
      for (let d = 0; d < 40; d += 0.5) expect(heardAt(d + 0.5) <= heardAt(d), `louder further off at ${d} m`);
      expect(heardAt(30) === 0, 'nothing past 30 m');
      // through the real walk: the ear fixed 2 m and 15 m to the side
      const deck = bridgeDeck(h);
      const near = friendWalk({ x: deck.x - 2, y: deck.y, z: deck.z }, (p) => ({ x: p.x + 2, y: p.y, z: p.z }), 5.4, 60, 3, h.sim.city);
      const far = friendWalk({ x: deck.x - 15, y: deck.y, z: deck.z }, (p) => ({ x: p.x + 15, y: p.y, z: p.z }), 5.4, 60, 3, h.sim.city);
      const level = (ps: Played[]) => Math.max(...ps.map((e) => e.volume));
      expect(near.length >= 5 && far.length >= 5, `both should be heard: ${near.length} near, ${far.length} far`);
      expect(Math.abs(level(near) - heardAt(2)) < 0.01 && Math.abs(level(far) - heardAt(15)) < 0.01,
        `played at ${level(near).toFixed(3)} at 2 m and ${level(far).toFixed(3)} at 15 m`);
    },
  },
  {
    name: 'friend footsteps (#755): your own steps are unchanged with a friend walking beside you',
    run: (h) => {
      if (h.sim.getLocalAgent().vehicleId) h.press('enter_exit');
      const br = h.sim.city.bridges.find((b) => b.kind === 'city_exit')!;
      const alongX = br.lengthX >= br.widthZ;
      const start = alongX ? { x: br.x - br.lengthX * 0.3, z: br.z } : { x: br.x, z: br.z - br.widthZ * 0.3 };
      h.cheatTeleport(start.x, start.z, br.topY, alongX ? Math.PI / 2 : 0);
      h.wait(0.5);
      const feet = new Footsteps(h.sim.city);
      const mine: Played[] = [], theirs: Played[] = [];
      let sent: PeerStatePacket | null = null;
      let motion: RemotePeerMotion | null = null;
      for (let i = 0; i < Math.round(3.6 / TICK_DT); i++) {
        h.hold({ throttle: 1 }, TICK_DT);
        const me = h.sim.getLocalAgent();
        const t = i * TICK_DT;
        const beside = { x: me.pos.x + (alongX ? 0 : 1.5), y: me.pos.y, z: me.pos.z + (alongX ? 1.5 : 0) };
        if (!sent || Math.floor(t * PACKET_HZ) !== Math.floor((t - TICK_DT) * PACKET_HZ)) sent = packet(beside, Math.hypot(me.vel.x, me.vel.z));
        if (!motion) motion = createRemotePeerMotion(sent);
        stepRemotePeerMotion(motion, sent, TICK_DT);
        feet.update([localWalker(me, false), peerWalker(sent, motion)], me.pos, (sfx, volume) =>
          (volume === 1 ? mine : theirs).push({ t, sfx, volume }));
      }
      const steady = mine.filter((e) => e.t >= 0.6 && e.sfx.startsWith('step_'));
      const want = localRate(5.4) * 3;
      expect(Math.abs(steady.length - want) <= 1.5, `your own walk: ${steady.length} steps in 3 s, want ${want.toFixed(1)}`);
      expect(steady.every((e) => e.sfx.startsWith('step_pavement_walk_') && e.volume === 1), `your own steps: ${[...new Set(steady.map((e) => `${e.sfx}@${e.volume}`))].join(', ')}`);
      expect(theirs.length > 0 && theirs.every((e) => e.volume < 0.5), `the friend beside you: ${theirs.length} steps, loudest ${Math.max(...theirs.map((e) => e.volume)).toFixed(2)}`);
      const theirSteady = theirs.filter((e) => e.t >= 0.6).length;
      expect(Math.abs(theirSteady - steady.length) <= 2, `walking together you made ${steady.length} steps and the friend ${theirSteady}`);
    },
  },
];
