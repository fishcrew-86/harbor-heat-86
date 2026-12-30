import type { SecurityDoorDef, Vec3 } from '../data/types';
import { buildDoorColliders, type DoorDef, type DoorState } from './doors';
import type { SolidBox } from './math';

/**
 * Security shutters (#860, ADR-037): roll-ups over a Big Score's direct route that rest open and drop only when its
 * alarm rings. A crowbar pries one slowly by hand; a drill is faster and works alone, but it is loud and stays busy.
 * Either way the shutter then rolls up for good, until the building resets. A longer way round always stays open:
 * `shutterErrors` checks that, and that a crowbar can be reached on site.
 *
 * A heist owns a `Shutters`, steps its `doors` with `stepDoors` like any others, and calls `ring` with its alarm.
 */

/** Placeholders until the balance pass */
export const SHUTTER = {
  prySec: 16,
  drillSec: 7,
  /** Close enough to work on one, in metres */
  reach: 1.6,
  /** How far each is heard, in metres */
  pryNoise: 8,
  drillNoise: 30,
};

/** One building's shutters, from its map data */
export interface ShutterSet {
  buildingId: string;
  shutters: Omit<SecurityDoorDef, 'buildingId' | 'vault'>[];
  /** Where a crowbar lies in view, for anyone who brought no tools */
  crowbar: Vec3;
  /** The way in and the way out that must stay walkable with every shutter down */
  way: { from: Vec3; to: Vec3 };
}

/** What friends share and a save keeps for one shutter */
export interface ShutterState {
  dropped: boolean;
  /** 0..1 of the way to being forced. Letting go keeps it. */
  forced: number;
  /** Whose drill is on it */
  drill: string | null;
}

export type ShutterTool = 'crowbar' | 'drill';

const fresh = (): ShutterState => ({ dropped: false, forced: 0, drill: null });

export function shutterDoors(set: ShutterSet): DoorState[] {
  return set.shutters.map((s): DoorState => ({
    def: { ...s, buildingId: set.buildingId, kind: 'rollup', shutter: true, wallThickness: 0.3, accent: 0xcccbc2 },
    open: 1, hold: 0, moving: 0,
  }));
}

export class Shutters {
  public readonly doors: DoorState[];
  public state: Record<string, ShutterState> = {};

  constructor(private readonly set: ShutterSet) {
    this.doors = shutterDoors(set);
    this.reset();
  }

  /** The alarm rings: every shutter still up comes down. One already forced stays up. */
  public ring(): void {
    for (const s of Object.values(this.state)) if (s.forced < 1) s.dropped = true;
    this.apply();
  }

  /** The building is itself again */
  public reset(): void {
    this.load({});
  }

  /** Takes on a save's or the host's state */
  public load(state: Record<string, ShutterState>): void {
    this.state = Object.fromEntries(this.set.shutters.map(({ id }) => [id, { ...fresh(), ...state[id] }]));
    this.apply();
  }

  /** The shut shutter in reach, from either side */
  public near(pos: Vec3): DoorDef | null {
    return this.doors.find(({ def }) => {
      if (!this.state[def.id].dropped || pos.y < def.baseY - 1 || pos.y > def.baseY + def.height) return false;
      const dx = pos.x - def.x, dz = pos.z - def.z;
      return Math.abs(dx * def.nx + dz * def.nz) <= SHUTTER.reach && Math.abs(dz * def.nx - dx * def.nz) <= def.width / 2 + 0.3;
    })?.def ?? null;
  }

  /** What the player at a shutter reads, so nobody has to guess what opens it */
  public prompt(pos: Vec3, tools: readonly ShutterTool[]): string | null {
    const at = this.near(pos);
    if (!at) return null;
    if (this.state[at.id].drill) return 'The drill is on the shutter';
    if (tools.includes('drill')) return '[E] Fix the drill to the shutter (fast, LOUD)';
    if (tools.includes('crowbar')) return '[E] Hold to pry the shutter up (slow)';
    return 'Shutter down · a crowbar or a drill opens it, or go the long way round';
  }

  /** [E] held on a shutter with a crowbar. Two people prying add up. */
  public pry(id: string, dt: number): void {
    this.force(id, dt / SHUTTER.prySec);
  }

  /** Puts `by`'s drill on a shutter; false when there is nothing to drill or their drill is already busy */
  public fit(id: string, by: string): boolean {
    const s = this.state[id];
    if (!s?.dropped || s.drill || this.drilling(by)) return false;
    s.drill = by;
    return true;
  }

  /** Takes a drill off again. The work done stays. */
  public pull(id: string): void {
    if (this.state[id]) this.state[id].drill = null;
  }

  /** Whether this player's drill is busy on a shutter */
  public drilling(by: string): boolean {
    return Object.values(this.state).some((s) => s.drill === by);
  }

  public step(dt: number): void {
    for (const [id, s] of Object.entries(this.state)) if (s.drill) this.force(id, dt / SHUTTER.drillSec);
  }

  /** What can be heard right now, for guards and police */
  public noises(prying: readonly string[] = []): { pos: Vec3; range: number }[] {
    return this.doors.flatMap(({ def }) => {
      const range = this.state[def.id].drill ? SHUTTER.drillNoise : prying.includes(def.id) && this.state[def.id].dropped ? SHUTTER.pryNoise : 0;
      return range ? [{ pos: { x: def.x, y: def.baseY, z: def.z }, range }] : [];
    });
  }

  private force(id: string, by: number): void {
    const s = this.state[id];
    if (!s?.dropped) return;
    s.forced = Math.min(1, s.forced + by);
    if (s.forced < 1 - 1e-9) return;
    Object.assign(s, { forced: 1, dropped: false, drill: null });
    this.apply();
  }

  private apply(): void {
    for (const door of this.doors) {
      const { dropped } = this.state[door.def.id];
      if (dropped && !door.dropped) door.hold = 0; // it falls at once, not after a door's usual wait
      door.dropped = dropped;
    }
  }
}

const CELL = 0.25;
const BODY = 0.35;

/** Whether someone can walk from one place to another on one floor, past `solids`, without leaving `margin` around them */
export function canWalk(from: Vec3, to: Vec3, solids: readonly SolidBox[], margin = 40): boolean {
  const walls = solids.filter((b) => b.minY < from.y + 1.7 && b.maxY > from.y + 0.4);
  const blocked = (x: number, z: number) => walls.some((b) => x > b.minX - BODY && x < b.maxX + BODY && z > b.minZ - BODY && z < b.maxZ + BODY);
  const minX = Math.min(from.x, to.x) - margin, maxX = Math.max(from.x, to.x) + margin;
  const minZ = Math.min(from.z, to.z) - margin, maxZ = Math.max(from.z, to.z) + margin;
  const seen = new Set(['0,0']);
  const queue: [number, number][] = [[0, 0]];
  for (let n = 0; n < queue.length; n++) {
    const [i, k] = queue[n];
    const x = from.x + i * CELL, z = from.z + k * CELL;
    if (Math.hypot(x - to.x, z - to.z) <= CELL) return true;
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${i + di},${k + dk}`, nx = x + di * CELL, nz = z + dk * CELL;
      if (seen.has(key) || nx < minX || nx > maxX || nz < minZ || nz > maxZ || blocked(nx, nz)) continue;
      seen.add(key);
      queue.push([i + di, k + dk]);
    }
  }
  return false;
}

/**
 * What is wrong with a building's shutters, with all of them down: no way round, or no way to its crowbar. Every Big
 * Score with shutters runs this in a scenario. `solids` are its walls and furniture; a way round over another floor
 * is checked one floor at a time by passing that floor's ends.
 */
export function shutterErrors(set: ShutterSet, solids: readonly SolidBox[], margin?: number): string[] {
  const shut = [...solids, ...buildDoorColliders(shutterDoors(set).map((d) => ({ ...d, open: 0 })))];
  const errors: string[] = [];
  if (!canWalk(set.way.from, set.way.to, shut, margin)) errors.push(`${set.buildingId}: no way round with the shutters down`);
  if (!canWalk(set.way.from, set.crowbar, shut, margin)) errors.push(`${set.buildingId}: the crowbar can't be reached with the shutters down`);
  return errors;
}
