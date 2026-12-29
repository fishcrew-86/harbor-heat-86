import type { PeerStatePacket } from '../net/roomSync';
import { clampToEdge, crewDestinations, crewMarkers } from '../render/crewMarkers';
import { TAG_RANGE, tagHeight, tagStrength } from '../render/friendTags';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { gpsPlaces, pickGpsPin } from '../render/gpsMinimap';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const crewMapScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'friend names (#579): above the head or the roof, none for a passenger, and gone with distance',
    run: () => {
      const on = { inVehicle: false, archetype: 'sedan' as const };
      expect(tagHeight(on)! > 1.9 && tagHeight(on)! < 2.5, 'just above the head');
      for (const [archetype, { height }] of Object.entries(VEHICLE_ARCHETYPES)) {
        expect(tagHeight({ inVehicle: true, archetype: archetype as keyof typeof VEHICLE_ARCHETYPES })! > height, `${archetype}: clear of the roof`);
      }
      expect(tagHeight({ ...on, riding: { driverId: 'a', seat: 0 } }) === null, 'a passenger is under the name of whoever drives');
      expect(tagStrength(5) === 1 && tagStrength(40) === 1 && tagStrength(TAG_RANGE) === 0, 'clear nearby, gone far away');
      expect(tagStrength(TAG_RANGE - 5) > 0 && tagStrength(TAG_RANGE - 5) < 1, 'it fades, and does not pop');
    },
  },
  {
    name: 'crew map (#398): friends see the spot you pin until you clear it or a job takes your waypoint',
    run: () => {
      const a = new AgentHarness(), b = new AgentHarness();
      try {
        const net = a.sim.roomSync;
        net.broadcastState = (packet) => { b.sim.roomSync.peers.set('a', { ...packet, peerId: 'a', ts: Date.now() }); };
        const seen = () => {
          a.wait(0.1);
          return crewMarkers(b.sim.roomSync.peers.values(), b.sim.career.pinnedWaypoint)[0];
        };
        const bank = gpsPlaces(a.sim.city).find((p) => p.kind === 'heist')!;
        const me = a.sim.getLocalAgent();
        expect(seen().pin === null && seen().pos.x === me.pos.x, 'a friend shows where they stand, and nothing pinned yet');
        a.sim.pinOnMap({ label: bank.label, x: bank.x, z: bank.z });
        const { pin, label } = seen();
        expect(pin?.x === bank.x && pin.z === bank.z && pin.label === `${label}'s pin`, `the pin did not arrive: ${JSON.stringify(pin)}`);
        // clicking it pins it for you too, and then only your own marker shows
        const picked = pickGpsPin(b.sim.city, [pin], bank.x + 3, bank.z, 14, 24);
        expect(picked?.label === pin.label, `clicking a friend's pin should take it: ${JSON.stringify(picked)}`);
        b.sim.pinOnMap(picked);
        expect(seen().pin === null, 'two markers on one spot');
        b.sim.pinOnMap(null);
        expect(seen().pin, 'it should come back when you clear yours');
        a.sim.setPinnedWaypoint({ ...bank, label: 'DELIVER: Docks' });
        expect(seen().pin === null, "a job's waypoint is not a pin for the crew");
        a.sim.pinOnMap({ ...bank });
        a.sim.pinOnMap(null);
        expect(seen().pin === null, 'a cleared pin should go');
      } finally {
        a.dispose();
        b.dispose();
      }
    },
  },
  {
    name: 'crew map (#398): each bay has its own colour, odd packets are harmless and far friends sit at the edge',
    run: () => {
      const peer = (bayIndex: number, extra: Partial<PeerStatePacket> = {}): PeerStatePacket => ({
        peerId: `p${bayIndex}`, name: `Runner-01 (Bay ${bayIndex})`, archetype: 'sedan', bayIndex, inVehicle: false,
        pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0, ts: 0, ...extra,
      });
      const all = crewMarkers([1, 2, 3, 4, 5, 6, 7, 8].map((bay) => peer(bay)), null);
      expect(new Set(all.map((m) => m.color)).size === 8 && all[1].label === 'Bay 2', 'eight bays, eight colours');
      const odd = crewMarkers([
        peer(1, { pos: { x: Number.NaN, y: 0, z: 0 } }),
        peer(Number.NaN, { name: 'A very long name indeed', pin: { x: Number.NaN, z: 0 } }),
      ], null);
      expect(odd.length === 1 && odd[0].pin === null && odd[0].label.length === 16 && odd[0].color.startsWith('#'), JSON.stringify(odd));
      const far = clampToEdge(5000, 108, 256, 216, 16);
      expect(far.off && far.x === 240 && far.y === 108, `${JSON.stringify(far)}`);
      const near = clampToEdge(100, 100, 256, 216, 16);
      expect(!near.off && near.x === 100 && near.y === 100, 'a friend in view stays where they are');
    },
  },
  {
    name: "crew map (#398): the GPS list offers a friend's pin and where they are, and choosing one routes you there",
    run: () => {
      const a = new AgentHarness(), b = new AgentHarness();
      try {
        a.sim.roomSync.broadcastState = (packet) => { b.sim.roomSync.peers.set('a', { ...packet, peerId: 'a', ts: Date.now() }); };
        const list = () => {
          a.wait(0.1);
          return crewDestinations(crewMarkers(b.sim.roomSync.peers.values(), b.sim.career.pinnedWaypoint));
        };
        const me = a.sim.getLocalAgent();
        const alone = list();
        expect(alone.length === 1 && alone[0].label.endsWith('(where they are)') && alone[0].x === me.pos.x && alone[0].z === me.pos.z,
          `only where the friend stands, before any pin: ${JSON.stringify(alone)}`);
        const bank = gpsPlaces(a.sim.city).find((p) => p.kind === 'heist')!;
        a.sim.pinOnMap({ label: bank.label, x: bank.x, z: bank.z });
        const [pin, friend] = list();
        expect(pin.label.endsWith("'s pin") && pin.x === bank.x && pin.z === bank.z, `their pin first: ${JSON.stringify(pin)}`);
        expect(pin.color === friend.color && pin.color.startsWith('#'), 'the pin and the friend share a colour');
        b.sim.pinOnMap({ label: pin.label, x: pin.x, z: pin.z });
        expect(b.sim.career.pinnedWaypoint?.x === bank.x && b.sim.career.pinnedWaypoint.z === bank.z, 'your GPS is set to their pin');
        expect(list().length === 1, "once it is your pin, the list keeps only where they are");
        b.sim.pinOnMap({ label: friend.label, x: friend.x, z: friend.z });
        expect(b.sim.career.pinnedWaypoint?.label === friend.label && b.sim.career.pinnedWaypoint.x === me.pos.x, 'routes to where the friend stood');
      } finally {
        a.dispose();
        b.dispose();
      }
    },
  },
];
