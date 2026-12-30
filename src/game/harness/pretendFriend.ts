import type { GameSimulation } from '../sim/simulation';
import { isCall } from '../sim/crewChat';

/**
 * A pretend friend for captures (#760): stands `ahead` metres in front of the player, in their Hideout Bay's colour, and
 * says a line or pings the spot `pingAhead` metres straight in front of the player (`side` moves only the friend), as if it came over the network.
 */
export function pretendFriend(sim: GameSimulation, { say, ping, bay = 2, ahead = 10, pingAhead = 25, side = 0, chips }:
  { say?: string; ping?: string; bay?: number; ahead?: number; pingAhead?: number; side?: number; chips?: string }): string[] {
  const me = sim.getLocalVehicle() ?? sim.getLocalAgent();
  const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
  const at = (m: number, s = 0) => ({ x: me.pos.x + fx * m - fz * s, y: me.pos.y, z: me.pos.z + fz * m + fx * s });
  const peerId = `friend-bay${bay}`;
  sim.roomSync.peers.set(peerId, {
    peerId, name: `Runner-01 (Bay ${bay})`, archetype: 'sedan', bayIndex: bay, inVehicle: false, pos: at(ahead, side), yaw: me.yaw + Math.PI,
    pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: Date.now() + 600_000,
    // at your roulette table: "red:1,17:0" is a $1,000 chip on red and a $250 one on 17 (#868)
    ...(chips && sim.roulette.seat && { roulette: { table: sim.roulette.seat.table, chips: chips.split(',').map((c): [string, number] => [c.split(':')[0], Number(c.split(':')[1] ?? 0)]) }, yaw: me.yaw }),
  });
  const done: string[] = [];
  if (say) {
    sim.crewChat.hearSay(peerId, say, Date.now() + done.length);
    done.push('say');
  }
  if (ping && isCall(ping)) {
    sim.crewChat.hearPing(peerId, ping, at(pingAhead), Date.now() + 1000 + done.length);
    done.push(`ping:${ping}`);
  }
  return done;
}
