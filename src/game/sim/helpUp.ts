import type { AgentState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { distXZ } from './math';
import type { PlayerKnockdown } from './playerKnockdown';

/**
 * Helping a knocked-down friend up (#753). Standing over a friend lying limp (their packet's `fallen`), holding [E]
 * for a couple of seconds tells their game. Their game decides: it gets them up at once, on more health than getting
 * up alone, but only while they are still down and the helper is beside them where it has them.
 */
export const HELP_UP = {
  /** Seconds [E] is held */
  holdSec: 2,
  /** How close the helper stands to the body (m) */
  reach: 2,
  /** Room the downed friend's game gives for the delay: the helper may be this much further away there (m) */
  slack: 2,
  /** Health on getting up with a hand */
  health: 50,
} as const;

/** A friend lying within reach of you on foot, the closest one */
export function downedFriendInReach(local: AgentState, peers: Iterable<PeerStatePacket>, sameRoom: (p: PeerStatePacket) => boolean): PeerStatePacket | null {
  if (local.vehicleId || !local.alive) return null;
  let best: PeerStatePacket | null = null;
  let reach: number = HELP_UP.reach;
  for (const p of peers) {
    if (!p.fallen || p.inVehicle || p.riding) continue;
    const far = distXZ(local.pos, p.pos);
    if (far > reach || Math.abs(local.pos.y - p.pos.y) > 1.5 || !sameRoom(p)) continue;
    best = p;
    reach = far;
  }
  return best;
}

/** The helper's side: the hold, its prompt and what its ring shows */
export class HelpUpHold {
  private hold: { peerId: string; name: string; sec: number } | null = null;

  /** [E] pressed: starts helping the friend lying here. True when it took the press. */
  press(friend: PeerStatePacket | null): boolean {
    if (!friend) return false;
    this.hold = { peerId: friend.peerId, name: friend.name, sec: 0 };
    return true;
  }

  /**
   * Returns the friend to tell, on the step the hold is done. Holding [E] over them starts it too, so a key already
   * down on walking up counts. Letting go or walking off ends it.
   */
  step(friend: PeerStatePacket | null, interactHeld: boolean, dt: number): PeerStatePacket | null {
    if (!this.hold && interactHeld && friend) this.hold = { peerId: friend.peerId, name: friend.name, sec: 0 };
    const hold = this.hold;
    if (!hold) return null;
    if (!interactHeld || !friend || friend.peerId !== hold.peerId) {
      this.hold = null;
      return null;
    }
    if ((hold.sec += dt) < HELP_UP.holdSec) return null;
    this.hold = null;
    return friend;
  }

  prompt(friend: PeerStatePacket | null): string | null {
    if (!friend) return null;
    return this.hold?.peerId === friend.peerId ? 'Keep holding [E]' : `[E] Hold to help ${friend.name} up`;
  }

  /** While holding, for the ring every press-and-hold shows (render/holdRing.ts) */
  view(): { part: number; left: number; label: string } | null {
    const hold = this.hold;
    return hold && { part: Math.min(1, hold.sec / HELP_UP.holdSec), left: HELP_UP.holdSec - hold.sec, label: `HELPING ${hold.name.toUpperCase()} UP` };
  }

  clear(): void {
    this.hold = null;
  }
}

/**
 * The downed player's side: a friend says they helped `me` up. True when it counted. It only counts while lying still
 * on the ground, with the helper beside the body in this game, and after they could have held [E] for the whole time.
 */
export function takeHelpUp(knockdown: PlayerKnockdown, me: AgentState, helper: PeerStatePacket | undefined): boolean {
  const s = knockdown.state;
  if (!helper || !s || s.rise > 0 || me.vehicleId || !me.alive) return false;
  if (helper.inVehicle || helper.riding || helper.fallen) return false;
  if (distXZ(helper.pos, me.pos) > HELP_UP.reach + HELP_UP.slack || Math.abs(helper.pos.y - me.pos.y) > 2.5) return false;
  if (s.sec < HELP_UP.holdSec) return false;
  return knockdown.getUp(me, HELP_UP.health);
}
