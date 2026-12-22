import type { GameSimulation } from '../sim/simulation';
import type { CarBody, PropBody } from '../sim/propCollision';
import { AgentHarness } from './agentHarness';

/** Knocked street props look the same for every player in a room (#141). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Deliver room packets synchronously so the scenario can advance one tick at a time (as the glass test does) */
function withRoom(room: string, run: (join: () => GameSimulation, players: AgentHarness[]) => void): void {
  const original = globalThis.BroadcastChannel;
  const channels = new Set<TestChannel>();
  class TestChannel {
    onmessage?: (event: { data: unknown }) => void;
    constructor() { channels.add(this); }
    postMessage(data: unknown) {
      for (const other of channels) if (other !== this) other.onmessage?.({ data: structuredClone(data) });
    }
    close() { channels.delete(this); }
  }
  const players: AgentHarness[] = [];
  const join = () => {
    const player = new AgentHarness({ roomId: room });
    players.push(player);
    player.wait(0.1);
    return player.sim;
  };
  try {
    globalThis.BroadcastChannel = TestChannel as unknown as typeof BroadcastChannel;
    run(join, players);
  } finally {
    for (const player of players) player.dispose();
    globalThis.BroadcastChannel = original;
  }
}

/** Step every player together */
function tick(players: AgentHarness[], sec: number): void {
  for (let t = 0; t < sec; t += 0.1) for (const p of players) p.wait(0.1);
}

/** A car driving through a light prop at 12 m/s, as the prop field sees it */
function ram(sim: GameSimulation, prop: PropBody): void {
  const speed = 12, still = 0;
  const pos = { ...prop.rest };
  pos.z -= 2.6; // just short of it, heading +Z
  const car: CarBody = { pos, vel: { x: still, y: still, z: speed }, yaw: 0, width: 1.9, length: 4.6, height: 1.4, mass: 1300 };
  sim.props.knockByVehicles([car], sim.elapsedSec, 1 / 60);
}

const body = (sim: GameSimulation, id: string) => sim.props.bodies.find((b) => b.id === id)!;
const gap = (a: PropBody, b: PropBody) => Math.hypot(a.rigid!.pos.x - b.rigid!.pos.x, a.rigid!.pos.y - b.rigid!.pos.y, a.rigid!.pos.z - b.rigid!.pos.z);

export const propSyncScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'props (#141): a lamp one player knocks down lies in the same spot for the other, and a late joiner sees it too',
    run: () => withRoom('props-session', (join, players) => {
      const a = join(), b = join();
      tick(players, 0.2);
      const [host, client] = a.roomSync.isHost ? [a, b] : [b, a];
      // the client knocks it: whoever hits a prop tells the others how it falls
      const lamp = client.props.bodies.find((p) => p.asset === 'street_lamp' && p.knockable) ?? client.props.bodies.find((p) => p.knockable)!;
      ram(client, lamp);
      tick(players, 0.1);
      expect(host.props.isKnocked(lamp.id), 'the host should see the lamp go down');
      expect(!host.props.solid().includes(body(host, lamp.id).box), 'a knocked lamp should stop blocking on the host too');
      tick(players, 13);
      const mine = body(client, lamp.id), theirs = body(host, lamp.id);
      expect(mine.rigid!.asleep && theirs.rigid!.asleep, 'the lamp should come to rest on both');
      expect(gap(mine, theirs) < 0.02, `the lamp should rest in the same place for both (${gap(mine, theirs).toFixed(3)} m apart)`);
      const late = join();
      tick(players, 0.2);
      const seen = body(late, lamp.id);
      expect(late.props.isKnocked(lamp.id) && seen.rigid && gap(seen, mine) < 0.02, 'a player joining later should see the lamp lying where it fell');
      const left = (s: GameSimulation) => body(s, lamp.id).knockedUntil - s.elapsedSec;
      expect(Math.abs(left(late) - left(client)) < 0.5, 'a late joiner should get the same time until it stands back up');
    }),
  },
  {
    name: 'props (#141): only the host stands knocked props back up, and they rise for everyone together',
    run: () => withRoom('props-respawn', (join, players) => {
      const a = join(), b = join();
      tick(players, 0.2);
      const [host, client] = a.roomSync.isHost ? [a, b] : [b, a];
      const prop = host.props.bodies.find((p) => p.knockable && p.asset !== 'street_lamp')!;
      ram(host, prop);
      tick(players, 0.5);
      expect(client.props.isKnocked(prop.id), 'the client should see the host knock it');
      // the client's own timer runs out first: it waits for the host
      body(client, prop.id).knockedUntil = client.elapsedSec;
      tick(players, 0.3);
      expect(client.props.isKnocked(prop.id), 'a client never stands a prop up on its own');
      // move every car away from the spot, then let the host's timer run out
      for (const s of [host, client]) for (const v of s.vehicles) if (Math.hypot(v.pos.x - prop.rest.x, v.pos.z - prop.rest.z) < 4) v.pos.x += 10;
      body(host, prop.id).knockedUntil = host.elapsedSec;
      tick(players, 0.3);
      expect(!host.props.isKnocked(prop.id) && !client.props.isKnocked(prop.id), 'host and client should both see it standing again');
      expect(client.props.solid().includes(body(client, prop.id).box), 'standing again, it blocks on the client too');
    }),
  },
  {
    name: 'props (#141): playing alone, knocked props still stand back up on their own',
    run: (h) => {
      const sim = h.sim;
      const prop = sim.props.bodies.find((p) => p.knockable)!;
      ram(sim, prop);
      expect(sim.props.isKnocked(prop.id), 'it should go down');
      for (const v of sim.vehicles) if (Math.hypot(v.pos.x - prop.rest.x, v.pos.z - prop.rest.z) < 4) v.pos.x += 10;
      prop.knockedUntil = sim.elapsedSec;
      h.wait(0.3);
      expect(!sim.props.isKnocked(prop.id), 'alone you are the host: it stands back up');
    },
  },
];
