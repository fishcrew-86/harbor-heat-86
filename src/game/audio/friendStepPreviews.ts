import type { SfxDef } from './sfxBank';
import { FOOTSTEP_SFX } from './footstepSounds';
import { FootstepTracker, heardAt, stepSfx } from './footsteps';
import { createRemotePeerMotion, stepRemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { STRIDE_RATE } from '../render/crewPose';

/**
 * Previews for `npm run look -- sound` (#755): a friend's footsteps as your game plays them, timed by the real
 * smoothing their packets go through (15 a second, drawn at 60 fps) and faded by `heardAt`, with your own steps at 1.
 */

type Cue = [sec: number, sfx: string, volume: number];

const packet = (z: number, speed: number): PeerStatePacket =>
  ({ peerId: 'friend', name: 'Friend', inVehicle: false, pos: { x: 2, y: 0, z }, yaw: 0, pitch: 0, roll: 0, speed } as PeerStatePacket);

/** You at z = mySpeed * t on x = 0; a friend 2 m to the side, from `friendZ0` at `friendV` (m/s, along z) */
function cues(sec: number, mySpeed: number, friendZ0: number, friendV: number): Cue[] {
  const out: Cue[] = [];
  const dt = 1 / 60;
  const mine = new FootstepTracker(), theirs = new FootstepTracker();
  let sent = packet(friendZ0, Math.abs(friendV));
  const motion = createRemotePeerMotion(sent);
  // half a step out from the friend: two people never land in step for long, and in step the friend is hidden under you
  let myPhase = Math.PI / 2 / STRIDE_RATE;
  for (let i = 0; i < Math.round(sec * 60); i++) {
    const t = i * dt;
    if (Math.floor(t * 15) !== Math.floor((t - dt) * 15)) sent = packet(friendZ0 + friendV * t, Math.abs(friendV));
    stepRemotePeerMotion(motion, sent, dt);
    if (mySpeed > 0.3) myPhase += mySpeed * dt * 2.2;
    for (const e of mine.update({ walkPhase: myPhase, speed: mySpeed, onFoot: true, grounded: true })) if (e.kind === 'step') out.push([t, stepSfx('pavement', e.gait, e.foot), 1]);
    const d = Math.hypot(motion.pos.x, motion.pos.z - mySpeed * t);
    for (const e of theirs.update({ walkPhase: motion.walkPhase, speed: motion.smoothedSpeed, onFoot: true })) {
      if (e.kind === 'step' && heardAt(d) > 0.01) out.push([t, stepSfx('pavement', e.gait, e.foot), heardAt(d)]);
    }
  }
  return out;
}

function preview(description: string, durationSec: number, list: Cue[]): SfxDef {
  const ids = [...new Set(list.map(([, id]) => id))];
  return {
    description,
    durationSec,
    load: async (ctx) => {
      await Promise.all(ids.map((id) => FOOTSTEP_SFX[id].load?.(ctx)));
    },
    render: (ctx, out, t0) => {
      for (const [at, id, volume] of list) {
        const g = ctx.createGain();
        g.gain.value = volume;
        g.connect(out);
        FOOTSTEP_SFX[id].render(ctx, g, t0 + 0.05 + at);
      }
    },
  };
}

export const FRIEND_STEP_PREVIEWS: Record<string, SfxDef> = {
  /** You stand still; a friend walks past 2 m to your side, from 20 m off to 20 m off */
  preview_friend_walks_past: preview('Preview: standing still as a friend walks past you on pavement, 2 m to the side', 8.5, cues(8, 0, -20, 5.4)),
  /** You and a friend walk side by side, 2 m apart */
  preview_friend_walks_beside: preview('Preview: walking on pavement with a friend walking 2 m beside you', 6.5, cues(6, 5.4, 0, 5.4)),
};
