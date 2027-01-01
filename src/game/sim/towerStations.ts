import type { TowerStation } from '../data/creditTower';
import { ALL_TOWER_STATIONS } from '../data/towers';
import type { AgentState, PlayerInput, Vec3 } from '../data/types';
import type { SolidBox } from './math';
import { walledOff } from './walls';

/** What [E] does at a tower's seats, telescopes, coffee machine and papers (#241). Nothing here pays or costs anything. */
const REACH = 1.9;

export class TowerStations {
  /** The seat or telescope the player is using; moving or jumping leaves it */
  public pose: { kind: 'sit' | 'scope'; id: string; seat: Vec3 } | null = null;
  /** When each running machine stops, in simulation seconds */
  public readonly until: Record<string, number> = {};

  constructor(private readonly walls: () => readonly SolidBox[]) {}

  public inReach(a: AgentState): TowerStation | null {
    if (a.vehicleId || !a.alive) return null;
    let best: TowerStation | null = null;
    let bestScore = Infinity;
    for (const s of ALL_TOWER_STATIONS) {
      const dx = s.pos.x - a.pos.x;
      const dz = s.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > REACH || Math.abs(a.pos.y - s.pos.y) > 1.5) continue;
      const ahead = d < 0.05 ? 1 : (dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / d;
      if (ahead < 0.55) continue;
      const score = d * (2 - ahead);
      if (score < bestScore && !walledOff(a.pos, s.pos, this.walls())) [best, bestScore] = [s, score];
    }
    return best;
  }

  public prompt(a: AgentState, now: number): string | null {
    if (this.pose) return this.pose.kind === 'sit' ? '[E] Stand up' : '[E] Step back from the telescope';
    const s = this.inReach(a);
    return s && !((this.until[s.id] ?? 0) > now) ? `[E] ${s.action}` : null;
  }

  /** True when [E] did something here; `say` is anything to tell the player */
  public use(a: AgentState, now: number): { say?: string } | null {
    if (this.pose) {
      this.pose = null;
      return {};
    }
    const s = this.inReach(a);
    if (!s || (this.until[s.id] ?? 0) > now) return null;
    if (s.kind === 'sit' || s.kind === 'scope') {
      this.pose = { kind: s.kind, id: s.id, seat: { ...s.pos } };
      if (s.yaw !== undefined) a.yaw = s.yaw;
      a.pitch = 0;
      return {};
    }
    if (s.runSec) this.until[s.id] = now + s.runSec;
    return { say: s.text };
  }

  /**
   * Where to draw somebody sitting (#946): on the seat. Only the picture and the camera move there, so you get up where
   * you sat down from and never inside the furniture.
   */
  public seated<T extends { pos: Vec3 }>(a: T): T {
    return this.pose?.kind === 'sit' ? { ...a, pos: this.pose.seat } : a;
  }

  public step(a: AgentState, input: Pick<PlayerInput, 'throttle' | 'strafe'> & { jump?: boolean }): void {
    if (this.pose && (!a.alive || a.vehicleId || Math.abs(input.throttle) > 0.1 || Math.abs(input.strafe) > 0.1 || input.jump)) this.pose = null;
  }
}
