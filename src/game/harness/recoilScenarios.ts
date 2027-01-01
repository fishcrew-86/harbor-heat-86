import { GUNS } from '../data/gunConfig';
import type { GunItemKind } from '../data/types';
import { RecoilClimb } from '../render/recoilClimb';

/** Recoil that moves your aim (#982). Run with the rest in scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Holds the trigger for `sec`, pulling down at `pull` degrees a second, then lets go. Everything in degrees. */
function burst(kind: GunItemKind, sec: number, { pull = 0, aiming = false, fps = 60, kick = GUNS[kind].kick, room = 60 } = {}) {
  const climb = new RecoilClimb(), dt = 1 / fps, deg = Math.PI / 180;
  let up = 0, side = 0, next = 0, seq = 0, top = 0, end = 0, lowest = Infinity;
  for (let t = 0; t < sec + 2; t += dt) {
    const firing = t < sec;
    if (firing && t >= next) {
      climb.shot(kick, GUNS[kind].interval, aiming, seq++);
      next += GUNS[kind].interval;
    }
    const down = firing ? pull * deg * dt : 0;
    const turn = climb.step(dt, down, room * deg - up);
    up += turn.up - down;
    side += turn.side;
    top = Math.max(top, up);
    if (firing) end = up;
    else lowest = Math.min(lowest, up);
  }
  return { top: top / deg, end: end / deg, lowest: lowest / deg, rest: up / deg, side: side / deg };
}

export const recoilScenarios: { name: string; run: () => void }[] = [
  {
    name: 'gun recoil (#982): a held trigger keeps climbing, aimed fire climbs less, and your aim comes back when you stop',
    run: () => {
      const short = burst('assault_rifle', 0.5), long = burst('assault_rifle', 1);
      expect(long.end > 5 && long.end < 8 && long.end > short.end * 1.7, `half a second ${short.end}, a second ${long.end}`);
      expect(burst('assault_rifle', 1, { aiming: true }).end < long.end * 0.75, 'aiming should climb less');
      expect(burst('assault_rifle', 1, { kick: GUNS.assault_rifle.kick * 0.6 }).end < long.end * 0.65, 'a gun that kicks less should climb less');
      for (const kind of Object.keys(GUNS) as GunItemKind[]) {
        const b = burst(kind, 1);
        expect(b.top > 0.5 && Math.abs(b.rest) < 0.05 && Math.abs(b.side) < 0.05, `${kind}: up ${b.top}, left at ${b.rest}, ${b.side} sideways`);
      }
      const fast = burst('assault_rifle', 1, { fps: 165 });
      expect(Math.abs(fast.end - long.end) < 0.4, `165 fps climbs ${fast.end}, 60 fps ${long.end}`);
    },
  },
  {
    name: 'gun recoil (#982): pulling down holds a burst on target, and letting go does not drop your aim',
    run: () => {
      for (const fps of [60, 165]) {
        const held = burst('assault_rifle', 1, { pull: 6, fps });
        expect(Math.abs(held.end) < 1.2 && held.lowest > -0.3, `${fps} fps: ended at ${held.end}, then fell to ${held.lowest}`);
        const part = burst('assault_rifle', 1, { pull: 3, fps });
        expect(part.end > 2 && part.lowest > -0.3, `${fps} fps, half pulled: ended at ${part.end}, then fell to ${part.lowest}`);
      }
      const ceiling = burst('assault_rifle', 1, { room: 1 });
      expect(ceiling.top < 1.01 && ceiling.rest > -0.05, `looking right up: reached ${ceiling.top}, came back to ${ceiling.rest}`);
    },
  },
];
