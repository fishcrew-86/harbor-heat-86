import { cellDoorId } from '../data/policeStation';
import type { AgentState, PlayerInput } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { pressDoor, type DoorState } from './doors';
import type { GameSimulation } from './simulation';

/**
 * Breaking a friend out of a police cell (#804). At the bars, holding [E] opens their door: a Lockpick is slow and
 * nobody hears it until the door gives, a Crowbar is quick and brings the police at once. Everyone in that cell walks,
 * owing no bond, and you are all wanted. Their game decides whether it counts.
 */
export const BREAK_OUT = {
  pickSec: 10,
  prySec: 5,
  /** How close to the cell door you stand (m) */
  reach: 2.2,
  /** Room for the delay between two games (m) */
  slack: 3,
  /** At least this wanted afterwards, both of you */
  heat: 3,
} as const;
/** How long the door stands open on your screen before their game says they are free */
const OPEN_SEC = 3;

const cellPin = (p: PeerStatePacket): string => `${p.name}'S CELL`.toUpperCase();

const cellDoor = (doors: readonly DoorState[], n: number): DoorState | undefined => doors.find((d) => d.def.id === cellDoorId(n));

/** On the free side of the bars, close to the door */
export function atCellDoor(doors: readonly DoorState[], n: number, p: { x: number; y: number; z: number }, slack = 0): boolean {
  const def = cellDoor(doors, n)?.def;
  if (!def || Math.abs(p.y - def.baseY) > 1.5) return false;
  const out = (p.x - def.x) * def.nx + (p.z - def.z) * def.nz;
  return out > -slack && Math.hypot(p.x - def.x, p.z - def.z) < BREAK_OUT.reach + slack;
}

export class BreakOut {
  private hold: { n: number; sec: number; need: number } | null = null;
  /** Friends whose call has been passed on */
  private readonly heard = new Set<string>();
  /** The pin this put on your map */
  private pin: string | null = null;

  constructor(private readonly sim: GameSimulation, private readonly cellAt: (p: PeerStatePacket) => number | null) {}

  reset(): void {
    this.hold = null;
    this.heard.clear();
    this.pin = null;
  }

  private jailedIn(n: number): PeerStatePacket[] {
    return [...this.sim.roomSync.peers.values()].filter((p) => p.jailed && this.cellAt(p) === n);
  }

  /** The cell whose door you stand at, if a friend is locked in it */
  private cellInReach(local: AgentState): number | null {
    if (local.vehicleId || !local.alive) return null;
    for (const p of this.sim.roomSync.peers.values()) {
      const n = p.jailed ? this.cellAt(p) : null;
      if (n && atCellDoor(this.sim.doors, n, local.pos)) return n;
    }
    return null;
  }

  /** Passes on a friend's call from the cell, once, and marks it while they are in there if you have nothing else pinned */
  private listen(): void {
    const { peers } = this.sim.roomSync;
    if (this.pin && ![...peers.values()].some((p) => p.jailed && cellPin(p) === this.pin)) {
      if (this.sim.career.pinnedWaypoint?.label === this.pin) this.sim.setPinnedWaypoint(null);
      this.pin = null;
    }
    for (const id of this.heard) if (!peers.get(id)?.wantsOut) this.heard.delete(id);
    for (const p of peers.values()) {
      if (!p.jailed || !p.wantsOut || this.heard.has(p.peerId)) continue;
      this.heard.add(p.peerId);
      this.sim.sandbox.pushEvent(`${p.name} is in a police cell and wants out. Bring a Lockpick or a Crowbar to the precinct.`, 'alert');
      if (this.sim.career.pinnedWaypoint) continue;
      this.pin = cellPin(p);
      this.sim.setPinnedWaypoint({ label: this.pin, x: p.pos.x, z: p.pos.z });
    }
  }

  step(local: AgentState, input: PlayerInput, dt: number): PlayerInput {
    this.listen();
    const { lockpick, crowbar } = local.utilityBelt;
    const n = this.sim.screens.open || !(lockpick || crowbar) ? null : this.cellInReach(local);
    if (!n || !(input.interact || input.interactHeld) || (this.hold && this.hold.n !== n)) {
      this.hold = null;
      return input;
    }
    if (!this.hold) {
      if (!input.interact) return input; // a key already down on walking up breaks nothing open
      this.hold = { n, sec: 0, need: crowbar && !lockpick ? BREAK_OUT.prySec : BREAK_OUT.pickSec };
      if (crowbar && !lockpick) this.wanted('Someone is prying open a police cell!');
    }
    this.hold.sec += dt;
    if (this.hold.sec >= this.hold.need) {
      this.hold = null;
      const friends = this.jailedIn(n);
      for (const p of friends) this.sim.roomSync.sendBreakOut(p.peerId);
      pressDoor(cellDoor(this.sim.doors, n)!, OPEN_SEC);
      this.wanted('Jailbreak at the precinct!');
      this.sim.sandbox.pushEvent(`${friends.map((p) => p.name).join(' and ')} is out. Run!`, 'gold');
    }
    return { ...input, interact: false, interactHeld: false };
  }

  /** Up to the jailbreak's Heat; more than that stays as it is */
  wanted(why: string): void {
    const more = BREAK_OUT.heat - this.sim.career.heat;
    if (more > 0) this.sim.addHeat(more, why);
  }

  prompt(local: AgentState): string | null {
    const n = this.cellInReach(local);
    if (!n) return null;
    const { name } = this.jailedIn(n)[0];
    if (this.hold) return 'Keep holding [E]';
    const { lockpick, crowbar } = local.utilityBelt;
    if (lockpick) return `[E] Hold to pick ${name}'s cell door · quiet until it opens, then you're both wanted`;
    return crowbar ? `[E] Hold to pry ${name}'s cell door open · fast, LOUD, and you're both wanted` : `${name} is locked in · bring a Lockpick or a Crowbar`;
  }

  /** While holding, for the ring every press-and-hold shows (render/holdRing.ts) */
  view(): { part: number; left: number; label: string } | null {
    const { hold } = this;
    return hold && { part: Math.min(1, hold.sec / hold.need), left: hold.need - hold.sec, label: 'BREAKING OPEN THE CELL' };
  }
}
