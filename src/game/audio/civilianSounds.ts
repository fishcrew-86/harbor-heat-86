import type { Vec3 } from '../data/types';
import type { CivilianEvent } from '../sim/pedestrians';

const RANGE = 60; // metres
const PER_FRAME = 3;

/** Turns what happens to civilians into sounds, each event once (#336) */
export class CivilianSounds {
  private heard = -1;

  next(events: readonly CivilianEvent[], ear: Vec3, through: (pos: Vec3) => number = () => 1): { id: string; volume: number }[] {
    const newest = events.length ? events[events.length - 1].seq : 0;
    const since = this.heard;
    this.heard = newest;
    // whatever happened before the first look is over, and a lower number is a new population
    if (since < 0 || newest <= since) return [];
    return events.filter((e) => e.seq > since && e.type !== 'killed').map((e) => {
      const near = Math.max(0, 1 - Math.hypot(e.pos.x - ear.x, e.pos.y - ear.y, e.pos.z - ear.z) / RANGE) * through(e.pos);
      return { id: e.type === 'struck' ? 'body_hit_car' : 'body_thud', volume: Math.min(1, Math.max(0.15, e.speed / 12)) * near };
    }).filter((s) => s.volume > 0).sort((a, b) => b.volume - a.volume).slice(0, PER_FRAME);
  }
}
