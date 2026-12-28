import type { PeerStatePacket } from '../net/roomSync';
import { biteWaitScale, coopDeliverySplit, nearbyFishingBuddies, passengersAboard } from '../sim/coopLoops';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function makePeer(peerId: string, overrides: Partial<PeerStatePacket> = {}): PeerStatePacket {
  return {
    peerId,
    name: peerId,
    bayIndex: 1,
    archetype: 'sedan',
    inVehicle: false,
    pos: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    heldItemLabel: null,
    heat: 0,
    ts: Date.now(),
    ...overrides,
  };
}

export const coopLoopsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'coop loops (#733): positive-sum crew delivery split protects driver pay and rewards riders',
    run: () => {
      const solo = coopDeliverySplit(1000, 0);
      expect(solo.driverPay === 1000 && solo.crewEachPay === 0, 'solo payout should be unchanged');

      const one = coopDeliverySplit(1000, 1);
      expect(one.crewEachPay === 350 && one.driverPay === 1000, `1 rider expected 1000/350, got ${one.driverPay}/${one.crewEachPay}`);

      const two = coopDeliverySplit(1000, 2);
      expect(two.crewEachPay === 180 && two.driverPay === 1000, `2 riders expected 1000/180 each, got ${two.driverPay}/${two.crewEachPay}`);
      expect(two.driverPay + two.crewEachPay * 2 > 1000, 'co-op total payout should be positive-sum');
    },
  },
  {
    name: 'coop loops (#733): passengersAboard and shared pier fishing schooling boost',
    run: () => {
      const origin = { x: 0, y: 0, z: 0 };
      const spotAt = (offset: number) => ({ x: origin.x + offset, y: origin.y, z: origin.z + offset });
      const peers = new Map<string, PeerStatePacket>([
        ['p1', makePeer('p1', { inVehicle: true, riding: { driverId: 'me', seat: 0 } })],
        ['p2', makePeer('p2', { inVehicle: false, pos: spotAt(5) })],
        ['p3', makePeer('p3', { inVehicle: false, pos: spotAt(90) })],
      ]);
      expect(passengersAboard(peers, 'me').length === 1, 'should find 1 riding passenger');
      expect(nearbyFishingBuddies(peers, origin) === 1, 'only p2 is on foot within 18m');
      expect(biteWaitScale(1) < biteWaitScale(0), 'fishing buddy should speed up bites');
    },
  },
  {
    name: 'coop loops (#733): incoming coop_payout credits Clean/Dirty cash to the riding friend',
    run: (h) => {
      const { sim } = h;
      const beforeClean = sim.career.cleanCash;
      const beforeDirty = sim.career.dirtyCash;
      const cbs = (sim.roomSync as unknown as { callbacks: { onCoopPayout?: (a: number, c: 'clean' | 'dirty', l: string) => void } }).callbacks;
      cbs.onCoopPayout?.(350, 'clean', 'Neon Pier');
      cbs.onCoopPayout?.(600, 'dirty', 'Lighthouse Island');
      expect(sim.career.cleanCash === beforeClean + 350, 'clean assist payout should be credited');
      expect(sim.career.dirtyCash === beforeDirty + 600, 'dirty assist payout should be credited');
    },
  },
];
