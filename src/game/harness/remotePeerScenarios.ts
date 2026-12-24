import type { Vec3 } from '../data/types';
import {
  buildSyntheticPeerAgent,
  createRemotePeerMotion,
  stepRemotePeerMotion,
} from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import type { AgentHarness } from './agentHarness';

interface RemotePeerScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

const pt = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const archOf = (m: ReturnType<typeof createRemotePeerMotion>) => m.vehicleArchetype;

function makePeer(overrides: Partial<PeerStatePacket> = {}): PeerStatePacket {
  return {
    peerId: 'peer_alex',
    name: 'Alex',
    archetype: 'sedan',
    bayIndex: 2,
    inVehicle: false,
    pos: pt(10, 0, 20),
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    heldItemLabel: null,
    heat: 0,
    ts: 1000,
    ...overrides,
  };
}

export const remotePeerScenarios: RemotePeerScenario[] = [
  {
    name: 'remote peer (#342): tracks on-foot vs vehicle transitions and archetype swaps',
    run: () => {
      const peer = makePeer({ inVehicle: false, archetype: 'sedan' });
      const motion = createRemotePeerMotion(peer);
      const onFoot = buildSyntheticPeerAgent(motion, peer);
      expect(onFoot.vehicleId === null, 'on-foot peer must have null vehicleId so crew rig renders');
      expect(archOf(motion) === 'sedan', 'initial archetype should be sedan');

      const driving = makePeer({ inVehicle: true, archetype: 'van', pos: pt(12, 0, 20), speed: 12 });
      stepRemotePeerMotion(motion, driving, 1 / 60);
      const inVan = buildSyntheticPeerAgent(motion, driving);
      expect(inVan.vehicleId !== null, 'driving peer must set vehicleId so crew rig hides');
      expect(archOf(motion) === 'van', `vehicle archetype should update to van, got ${archOf(motion)}`);

      const exited = makePeer({ inVehicle: false, archetype: 'van', pos: pt(14, 0, 20), speed: 0 });
      stepRemotePeerMotion(motion, exited, 1 / 60);
      const backOnFoot = buildSyntheticPeerAgent(motion, exited);
      expect(backOnFoot.vehicleId === null, 'exited peer must clear vehicleId so crew rig shows again');
    },
  },
  {
    name: 'remote peer (#342): optional mask, aim and bulk flags work and legacy packets stay safe',
    run: () => {
      const legacy = makePeer({ inVehicle: false });
      const motion = createRemotePeerMotion(legacy);
      const legacyAgent = buildSyntheticPeerAgent(motion, legacy);
      expect(legacyAgent.masked === false, 'legacy packet without masked should default unmasked');
      expect(legacyAgent.slots[0] === null, 'legacy packet without carryingBulk should have empty hands');

      const maskedBulk = makePeer({ inVehicle: false, masked: true, carryingBulk: true, speed: 3 });
      stepRemotePeerMotion(motion, maskedBulk, 1 / 60);
      const bulkAgent = buildSyntheticPeerAgent(motion, maskedBulk);
      expect(bulkAgent.masked === true, 'masked peer should propagate masked=true');
      expect(bulkAgent.slots[0] !== null, 'bulk-carrying peer should populate active slot');
    },
  },
  {
    name: 'remote peer (#342): smooths position/yaw between updates and snaps on large teleports',
    run: () => {
      const motion = createRemotePeerMotion(makePeer({ pos: pt(0, 0, 0), yaw: 0 }));
      stepRemotePeerMotion(motion, makePeer({ pos: pt(4, 0, 0), yaw: 0.5, speed: 5 }), 0.05);
      expect(motion.pos.x > 0 && motion.pos.x < 4, `expected smoothed x in (0, 4), got ${motion.pos.x}`);
      expect(motion.yaw > 0 && motion.yaw < 0.5, `expected smoothed yaw in (0, 0.5), got ${motion.yaw}`);
      expect(motion.walkPhase > 0, 'moving on-foot peer should advance walkPhase');

      stepRemotePeerMotion(motion, makePeer({ pos: pt(100, 0, 0), yaw: 1.0 }), 0.05);
      expect(Math.abs(motion.pos.x - 100) < 0.01, `expected teleport snap to x=100, got ${motion.pos.x}`);
    },
  },
];
