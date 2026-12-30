import type { GameSimulation } from '../sim/simulation';
import { isCall } from '../sim/crewChat';
import { SEATS } from '../sim/roulette';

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
    ...atRoulette(sim, peerId, chips),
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

/** On the next free stool at your roulette table (#868): "red:1:4,17:0" is four $1,000 chips on red and a $250 one on 17 */
function atRoulette(sim: GameSimulation, peerId: string, chips?: string) {
  const mine = sim.roulette.seat;
  if (!chips || !mine) return {};
  const theirs = [...sim.roomSync.peers.values()].filter((p) => p.peerId !== peerId && p.roulette?.table === mine.table).map((p) => p.roulette!.seat);
  const seat = SEATS.findIndex((_, i) => i !== mine.seat && !theirs.includes(i));
  if (seat < 0) return {};
  const { yaw, ...pos } = sim.roulette.seatAt(mine.table, seat);
  const laid = chips.split(',').map((c) => c.split(':')).map(([spot, chip = 0, count = 1]): [string, number, number] => [spot, Number(chip), Number(count)]);
  return { roulette: { table: mine.table, seat, rail: [10, 8, 3], chips: laid }, pos, yaw };
}
