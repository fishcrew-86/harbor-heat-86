import type { AgentState, Vec3 } from '../data/types';
import type { RayWorld } from './ballistics';
import type { Pedestrian } from './pedestrians';
import { canSee } from './perception';

/** Seconds of watching someone pick a lock before a witness is sure of it, and to forget it again */
export const TAMPER = { sureSec: 3, forgetSec: 2 } as const;

type Witness = AgentState | Pedestrian;
/** Someone at a lock: a friend's id, or null for this game's own player */
export interface Picking { who: string | null; pos: Vec3 }
interface Session { source: Vec3; seen: Map<Witness, number>; sure: Set<Witness>; idle: number }

/**
 * Witnesses to someone picking a lock (#885). Only the host's game runs it, for its own player and for friends alike.
 * However many people see one go at a lock, it is one crime: they all report the same spot.
 */
export class TamperWatch {
  private readonly sessions = new Map<string | null, Session>();

  /** How sure they are, 0 to 1 */
  suspicion(witness: Witness, who: string | null = null): number {
    return this.sessions.get(who)?.seen.get(witness) ?? 0;
  }

  step(dt: number, picking: readonly Picking[], agents: readonly AgentState[], people: readonly Pedestrian[], hour: number, world: RayWorld,
    report: (w: Witness, source: Vec3, who: string | null) => void): void {
    for (const { who, pos } of picking) {
      if (!this.sessions.has(who)) this.sessions.set(who, { source: { ...pos }, seen: new Map(), sure: new Set(), idle: 0 });
    }
    if (!this.sessions.size) return;
    const witnesses: Witness[] = [...agents.filter((a) => a.isPolice && a.alive), ...people.filter((p) => p.health > 0 && !p.ragdoll && !p.call && p.state !== 'down' && p.state !== 'gettingUp' && p.state !== 'dead' && p.state !== 'heldUp')];
    for (const [who, s] of this.sessions) {
      const now = picking.find((p) => p.who === who);
      s.idle = now ? 0 : s.idle + dt;
      if (s.idle >= TAMPER.forgetSec) {
        this.sessions.delete(who);
        continue;
      }
      const target = now && { ...now.pos, y: now.pos.y + 1.2 };
      for (const w of s.seen.keys()) if (!witnesses.includes(w)) s.seen.delete(w);
      for (const w of witnesses) {
        const was = s.seen.get(w) ?? 0;
        const next = was + (target && canSee(w, target, hour, world) ? dt / TAMPER.sureSec : -dt / TAMPER.forgetSec);
        if (next <= 0) s.seen.delete(w);
        else s.seen.set(w, Math.min(1, next));
        if (next < 1 - 1e-9 || s.sure.has(w)) continue;
        s.sure.add(w);
        report(w, s.source, who);
      }
    }
  }
}
