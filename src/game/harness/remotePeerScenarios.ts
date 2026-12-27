import type { Vec3 } from '../data/types';
import {
  buildSyntheticPeerAgent,
  createRemotePeerMotion,
  stepRemotePeerMotion,
} from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { isGun } from '../data/gunConfig';
import { isPrinter } from '../data/itemConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { coop } from './coopRoom';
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
      expect(buildSyntheticPeerAgent(motion, makePeer({ heldKind: 'cash_dirty' })).slots[0] !== null, 'so should a peer holding cash (#581)');
      expect(!isGun('constructor' as never) && !isPrinter('constructor' as never), 'a made-up item must not pass for a real one');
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
  {
    name: 'remote peer (#581): friends see your load, but a gun only once your mask is on (server)',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent(), car = a.sim.getLocalVehicle();
      if (car) Object.assign(car, { driverId: null, speed: 0 });
      me.vehicleId = null;
      const seen = () => b.sim.getSnapshot().peers[0];
      const hold = (kind: 'sidearm' | 'vault_duffel') => {
        me.slots = [null, null, null];
        me.activeSlot = 0;
        const item = createItem(kind, me.pos);
        a.sim.items.push(item);
        giveItemToAgent(me, item);
        if (kind === 'sidearm') item.suppressor = 'fitted';
        room.tick(0.5);
      };
      hold('sidearm');
      expect(!seen().heldKind && !seen().heldItemLabel && !seen().heldSuppressed, 'a gun under a coat must not be sent at all');
      me.masked = true;
      room.tick(0.5);
      expect(seen().heldKind === 'sidearm' && seen().heldSuppressed, `b sees ${seen().heldKind}`);
      hold('vault_duffel');
      expect(seen().heldKind === 'vault_duffel' && seen().carryingBulk && !seen().heldSuppressed, `b sees ${seen().heldKind}`);
      me.slots = [null, null, null];
      room.tick(0.5);
      expect(!seen().heldKind, 'empty hands again');
      room.recount(a);
    }),
  },
];
