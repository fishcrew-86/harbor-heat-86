import type { RoomSyncMessage } from '../net/roomSync';
import type { AgentHarness } from './agentHarness';

interface BridgeLockdownScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

// Peer ids sort against ours ("runner_…"): the lowest id in the room is the host
const HOST = 'a_host';
const GUEST = 'z_guest';

const receive = (h: AgentHarness, msg: RoomSyncMessage) =>
  (h.sim.roomSync as unknown as { handleIncoming(m: RoomSyncMessage): void }).handleIncoming(msg);

const peerState = (h: AgentHarness, peerId: string, heat: number) =>
  receive(h, {
    type: 'state',
    payload: {
      peerId, name: 'Alex', archetype: 'sedan', bayIndex: 2, inVehicle: false,
      pos: h.sim.getLocalAgent().pos, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat, ts: Date.now(),
    },
  });
const hostList = (h: AgentHarness, blockedBridgeIds: string[]) =>
  receive(h, { type: 'host_world', hostId: HOST, blockedBridgeIds });
const blocked = (h: AgentHarness) => h.sim.career.blockedBridgeIds;
const exits = (h: AgentHarness) => h.sim.city.bridges.filter((b) => b.kind === 'city_exit').map((b) => b.id);

export const bridgeLockdownScenarios: BridgeLockdownScenario[] = [
  {
    name: 'bridge lockdown: bridges reopen when the wanted host leaves',
    run: (h) => {
      peerState(h, HOST, 4);
      h.wait(0.1);
      hostList(h, exits(h).slice(0, 2));
      expect(!h.sim.roomSync.isHost && blocked(h).join() === exits(h).slice(0, 2).join(), 'a guest follows the bridges the host locked');
      receive(h, { type: 'leave', peerId: HOST });
      h.wait(0.1);
      expect(h.sim.roomSync.isHost && h.sim.career.heat === 0, 'the calm player should be host now');
      expect(blocked(h).length === 0, `nobody is wanted, but ${blocked(h).join(', ')} stayed locked`);
    },
  },
  {
    name: 'bridge lockdown: a wanted guest keeps their lockdown under a calm host',
    run: (h) => {
      peerState(h, HOST, 0);
      h.wait(0.1);
      h.sim.addHeat(4, 'test crime');
      expect(blocked(h).length === 2, 'Heat 4 locks two bridges');
      hostList(h, []); // sent before the host heard about the crime
      expect(blocked(h).length === 2, 'the calm host reopened the wanted guest\'s bridges');
      // The host has caught up and picked its own pair: everyone uses that one
      const pair = exits(h).slice(1);
      hostList(h, pair);
      expect(blocked(h).join() === pair.join(), 'the host decides which bridges lock');
      // Both barricades smashed: the host's empty list is real now
      hostList(h, []);
      expect(blocked(h).length === 0, 'smashed barricades stay down');
    },
  },
  {
    name: 'bridge lockdown: a calm host locks the bridges for a wanted guest, until they cool off or leave',
    run: (h) => {
      peerState(h, GUEST, 4);
      h.wait(0.1);
      expect(h.sim.roomSync.isHost && blocked(h).length === 2, 'the host should lock two bridges for the wanted guest');
      peerState(h, GUEST, 1);
      h.wait(0.1);
      expect(blocked(h).length === 0, 'bridges reopen once the guest cools off');
      peerState(h, GUEST, 4);
      h.wait(0.1);
      h.sim.addHeat(4, 'test crime');
      receive(h, { type: 'leave', peerId: GUEST });
      h.wait(0.1);
      expect(blocked(h).length === 2, 'the host is still wanted, so the bridges stay locked');
    },
  },
];
