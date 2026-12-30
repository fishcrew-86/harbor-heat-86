import type { Vec3 } from '../data/types';
import type { SolidBox } from './math';

/**
 * The round a guard walks through a watched building (#801). Where they are depends only on the town time, so every
 * player sees them in the same place without a word on the network.
 */
export interface Beat {
  /** Corners of the round, and at the ones where they stop, what they look at */
  steps: { at: Vec3; look?: Vec3 }[];
  /** Seconds since the start of the round at which each step is reached, and the whole round */
  times: number[];
  sec: number;
}

const CELL = 0.5;
const BODY = 0.42;
export const BEAT_SPEED = 1.3;
export const BEAT_PAUSE = 4;

/** Somewhere to stop, and what to look at from there */
export interface Stop { at: Vec3; look: Vec3 }

/** The round from `start` past every stop that can be walked to without opening a door, and back */
export function planBeat(start: Vec3, stops: readonly Stop[], solids: readonly SolidBox[], reach: number): Beat {
  const size = Math.ceil(reach / CELL) * 2 + 1, half = (size - 1) / 2;
  const blocked = new Uint8Array(size * size);
  for (const b of solids) {
    if (b.ceiling || b.minY > start.y + 1.7 || b.maxY < start.y + 0.35) continue;
    const span = (min: number, max: number, mid: number) => [Math.max(0, Math.ceil((min - BODY - mid) / CELL) + half), Math.min(size - 1, Math.floor((max + BODY - mid) / CELL) + half)];
    const [x0, x1] = span(b.minX, b.maxX, start.x), [z0, z1] = span(b.minZ, b.maxZ, start.z);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) blocked[z * size + x] = 1;
  }
  const cell = (p: Vec3) => {
    const x = Math.round((p.x - start.x) / CELL) + half, z = Math.round((p.z - start.z) / CELL) + half;
    return x < 0 || z < 0 || x >= size || z >= size ? -1 : z * size + x;
  };
  const point = (c: number): Vec3 => ({ x: start.x + (c % size - half) * CELL, y: start.y, z: start.z + (Math.floor(c / size) - half) * CELL });
  /** Steps from `from` to everywhere it can reach */
  const flood = (from: number) => {
    const back = new Int32Array(size * size).fill(-1), far = new Int32Array(size * size).fill(-1), queue = [from];
    far[from] = 0;
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i], x = c % size;
      for (const n of [x > 0 ? c - 1 : -1, x < size - 1 ? c + 1 : -1, c - size, c + size]) {
        if (n < 0 || n >= blocked.length || blocked[n] || far[n] >= 0) continue;
        far[n] = far[c] + 1;
        back[n] = c;
        queue.push(n);
      }
    }
    return { back, far };
  };
  const open = (a: number, b: number) => {
    const p = point(a), q = point(b), n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (CELL / 2));
    for (let i = 1; i < n; i++) if (blocked[cell({ x: p.x + (q.x - p.x) * i / n, y: 0, z: p.z + (q.z - p.z) * i / n })]) return false;
    return true;
  };
  const home = cell(start);
  const steps: Beat['steps'] = [{ at: { ...start }, look: stops[0]?.look }];
  let here = home;
  const left = new Set(stops.map((s) => ({ look: s.look, c: cell(s.at) })).filter((s) => s.c >= 0 && !blocked[s.c]));
  const walk = (to: number, { back }: ReturnType<typeof flood>, look?: Vec3) => {
    const way = [to];
    while (way[0] !== here) way.unshift(back[way[0]]);
    // straight lines where nothing is in the way
    for (let i = 0; i < way.length - 1;) {
      let j = way.length - 1;
      while (j > i + 1 && !open(way[i], way[j])) j--;
      steps.push({ at: point(way[j]), look: j === way.length - 1 ? look : undefined });
      i = j;
    }
    here = to;
  };
  while (left.size) {
    const map = flood(here), next = [...left].filter((s) => map.far[s.c] >= 0).sort((a, b) => map.far[a.c] - map.far[b.c])[0];
    if (!next) break;
    left.delete(next);
    walk(next.c, map, next.look);
  }
  if (here !== home) walk(home, flood(here));
  const times = [0];
  let sec = steps[0].look ? BEAT_PAUSE : 0;
  for (let i = 1; i < steps.length; i++) {
    sec += Math.hypot(steps[i].at.x - steps[i - 1].at.x, steps[i].at.z - steps[i - 1].at.z) / BEAT_SPEED;
    times.push(sec);
    if (steps[i].look) sec += BEAT_PAUSE;
  }
  return { steps, times, sec: Math.max(sec, BEAT_PAUSE) };
}

/** Where the guard is `t` seconds into the town's time */
export function onBeat(beat: Beat, t: number): { pos: Vec3; yaw: number; speed: number } {
  const { steps, times } = beat, at = ((t % beat.sec) + beat.sec) % beat.sec;
  let i = times.length - 1;
  while (times[i] > at) i--;
  const { at: from, look } = steps[i], stay = look ? BEAT_PAUSE : 0, to = steps[i + 1]?.at;
  if (!to || at - times[i] < stay) return { pos: { ...from }, yaw: look ? Math.atan2(look.x - from.x, look.z - from.z) : 0, speed: 0 };
  const k = (at - times[i] - stay) / Math.max(1e-6, times[i + 1] - times[i] - stay);
  return { pos: { x: from.x + (to.x - from.x) * k, y: from.y, z: from.z + (to.z - from.z) * k }, yaw: Math.atan2(to.x - from.x, to.z - from.z), speed: BEAT_SPEED };
}
