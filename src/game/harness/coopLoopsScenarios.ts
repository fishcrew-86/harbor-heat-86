import { FREIGHT_JOBS } from '../data/economyConfig';
import type { PeerStatePacket, RoomSyncMessage } from '../net/roomSync';
import { biteWaitScale, coopDeliverySplit, nearbyFishingBuddies, passengersAboard } from '../sim/coopLoops';
import { createItem, giveItemToAgent, loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import { AgentHarness } from './agentHarness';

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

function deliverIncoming(h: AgentHarness, msg: unknown): void {
  (h.sim.roomSync as unknown as { handleIncoming(m: unknown): void }).handleIncoming(msg);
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
    name: 'coop loops (#733): incoming coop_payout credits Clean/Dirty cash from your driver and rejects invalid currency',
    run: (h) => {
      const { sim } = h;
      sim.rideAlong.ride = { driverId: 'driver_1', seat: 0 };
      const beforeClean = sim.career.cleanCash;
      const beforeDirty = sim.career.dirtyCash;
      deliverIncoming(h, { type: 'coop_payout', peerId: 'driver_1', toPeerId: sim.roomSync.peerId, amount: 350, currency: 'clean', label: 'Neon Pier' });
      deliverIncoming(h, { type: 'coop_payout', peerId: 'driver_1', toPeerId: sim.roomSync.peerId, amount: 600, currency: 'dirty', label: 'Lighthouse Island' });
      deliverIncoming(h, { type: 'coop_payout', peerId: 'driver_1', toPeerId: sim.roomSync.peerId, amount: 900, currency: 'bogus', label: 'Bad Currency' });
      expect(sim.career.cleanCash === beforeClean + 350, 'clean assist payout should be credited');
      expect(sim.career.dirtyCash === beforeDirty + 600, 'dirty assist payout should be credited');
    },
  },
  {
    name: 'coop loops (#733): non-rider sending coop_drop and coop_payout changes nothing',
    run: (h) => {
      const { sim } = h;
      const plane = sim.vehicles.find((v) => v.id === 'spawn_private_hangar_2_plane')!;
      const me = sim.getLocalAgent();
      const crate = createItem('smuggle_crate', plane.pos);
      crate.inVehicleTrunkId = plane.id;
      sim.items.push(crate);
      plane.trunkSlots = [crate.id];
      plane.driverId = me.id;
      me.vehicleId = plane.id;
      me.insideBuildingId = null;
      Object.assign(plane, { grounded: false, pos: { x: plane.pos.x, y: 40, z: plane.pos.z }, speed: 20 });
      sim.career.activeSmuggleRun = { dropSiteId: 'smuggle_drop_cay', dropName: "Smugglers' Cay", crates: 1, delivered: 0, payPerCrate: 2200 };

      sim.roomSync.peers.set('stranger', makePeer('stranger'));
      sim.roomSync.peers.set('other_rider', makePeer('other_rider', { inVehicle: true, riding: { driverId: 'other_pilot', seat: 0 } }));

      const beforeClean = sim.career.cleanCash;
      const beforeDirty = sim.career.dirtyCash;
      const beforeEvents = sim.sandbox.eventLog.length;
      const trunkCount = () => plane.trunkSlots.length;
      const chuteOpen = () => crate.chute === true;

      deliverIncoming(h, { type: 'coop_drop', peerId: 'stranger', driverId: sim.roomSync.peerId });
      deliverIncoming(h, { type: 'coop_drop', peerId: 'other_rider', driverId: sim.roomSync.peerId });
      deliverIncoming(h, { type: 'coop_payout', peerId: 'stranger', toPeerId: sim.roomSync.peerId, amount: 50000, currency: 'clean', label: 'Spoofed Clean' });
      deliverIncoming(h, { type: 'coop_payout', peerId: 'other_rider', toPeerId: sim.roomSync.peerId, amount: 50000, currency: 'dirty', label: 'Spoofed Dirty' });

      expect(trunkCount() === 1 && plane.trunkSlots[0] === crate.id && !chuteOpen(), 'non-rider coop_drop must not empty the plane hold');
      expect(sim.career.cleanCash === beforeClean && sim.career.dirtyCash === beforeDirty, 'non-rider coop_payout must not change cash');
      expect(sim.sandbox.eventLog.length === beforeEvents, 'non-rider messages must not push events');

      // Riding with another driver still rejects payouts from a non-driver stranger
      sim.rideAlong.ride = { driverId: 'real_driver', seat: 0 };
      deliverIncoming(h, { type: 'coop_payout', peerId: 'stranger', toPeerId: sim.roomSync.peerId, amount: 5000, currency: 'clean', label: 'Wrong Driver' });
      expect(sim.career.cleanCash === beforeClean && sim.career.dirtyCash === beforeDirty, 'coop_payout from someone other than your driver must be ignored');
      expect(sim.sandbox.eventLog.length === beforeEvents, 'ignored coop_payout must not push events');

      // Contrast: an actual passenger aboard this plane CAN drop the crate
      sim.roomSync.peers.set('buddy', makePeer('buddy', { inVehicle: true, riding: { driverId: sim.roomSync.peerId, seat: 0 } }));
      deliverIncoming(h, { type: 'coop_drop', peerId: 'buddy', driverId: sim.roomSync.peerId });
      expect(trunkCount() === 0 && chuteOpen(), 'aboard passenger coop_drop should release the crate');
    },
  },
  {
    name: 'coop loops (#733): passenger [G] only signals crate drop when the plane hold has a crate',
    run: (passenger) => {
      const pilot = new AgentHarness();
      try {
        Object.defineProperty(pilot.sim.roomSync, 'peerId', { value: 'pilot_peer' });
        Object.defineProperty(passenger.sim.roomSync, 'peerId', { value: 'passenger_peer' });
        pilot.sim.roomSync.broadcastState = (packet) => {
          passenger.sim.roomSync.peers.set('pilot_peer', structuredClone({ ...packet, name: 'pilot_peer', peerId: 'pilot_peer', ts: Date.now() }) as PeerStatePacket);
        };
        passenger.sim.roomSync.broadcastState = (packet) => {
          pilot.sim.roomSync.peers.set('passenger_peer', structuredClone({ ...packet, name: 'passenger_peer', peerId: 'passenger_peer', ts: Date.now() }) as PeerStatePacket);
        };

        const plane = pilot.sim.vehicles.find((v) => v.id === 'spawn_private_hangar_2_plane')!;
        const pilotAgent = pilot.sim.getLocalAgent();
        plane.driverId = pilotAgent.id;
        pilotAgent.vehicleId = plane.id;
        pilotAgent.insideBuildingId = null;

        const me = passenger.sim.getLocalAgent();
        me.vehicleId = null;
        me.insideBuildingId = null;
        me.pos = { x: plane.pos.x + 2, y: plane.pos.y, z: plane.pos.z };
        pilot.wait(0.1);
        passenger.press('enter_exit');
        expect(passenger.sim.rideAlong.ride?.driverId === 'pilot_peer', 'passenger should be riding in the plane');

        Object.assign(plane, { grounded: false, pos: { x: plane.pos.x, y: 40, z: plane.pos.z }, speed: 20 });
        pilot.wait(0.1);
        passenger.wait(0.1);
        expect(passenger.sim.rideAlong.car && !passenger.sim.rideAlong.car.grounded, 'stand-in plane should be airborne');

        const sentDrops: string[] = [];
        const dropCount = () => sentDrops.length;
        const origSendCoopDrop = passenger.sim.roomSync.sendCoopDrop.bind(passenger.sim.roomSync);
        passenger.sim.roomSync.sendCoopDrop = (driverId) => {
          sentDrops.push(driverId);
          origSendCoopDrop(driverId);
          deliverIncoming(pilot, { type: 'coop_drop', peerId: 'passenger_peer', driverId });
        };

        passenger.sim.sandbox.eventLog.length = 0;
        passenger.press('drop');
        expect(dropCount() === 0, 'empty hold must not send coop_drop');
        expect(!passenger.sim.sandbox.eventLog.some((e) => e.text.includes('DROPPING CRATE!')), 'empty hold must not say DROPPING CRATE!');

        const crate = createItem('smuggle_crate', plane.pos);
        crate.inVehicleTrunkId = plane.id;
        pilot.sim.items.push(crate);
        plane.trunkSlots = [crate.id];
        pilot.sim.career.activeSmuggleRun = { dropSiteId: 'smuggle_drop_cay', dropName: "Smugglers' Cay", crates: 1, delivered: 0, payPerCrate: 2200 };
        pilot.wait(0.1);
        expect(passenger.sim.roomSync.peers.get('pilot_peer')?.car?.hasCrate === true, 'broadcastState should report hasCrate when hold has a crate');

        passenger.sim.sandbox.eventLog.length = 0;
        passenger.press('drop');
        expect(dropCount() === 1 && sentDrops[0] === 'pilot_peer', 'hold with crate should send coop_drop to pilot');
        expect(passenger.sim.sandbox.eventLog.some((e) => e.text.includes('DROPPING CRATE!')), 'hold with crate should announce DROPPING CRATE!');
        expect(plane.trunkSlots.length === 0 && crate.chute === true, 'pilot should release the crate on passenger drop signal');
      } finally {
        pilot.dispose();
      }
    },
  },
  {
    name: 'coop loops (#733): illegal organ run pays driver and riding friend in the same currency',
    run: (driver) => {
      const rider = new AgentHarness();
      try {
        Object.defineProperty(driver.sim.roomSync, 'peerId', { value: 'driver_peer' });
        Object.defineProperty(rider.sim.roomSync, 'peerId', { value: 'rider_peer' });
        driver.sim.roomSync.sendCoopPayout = (toPeerId, amount, currency, label) => {
          const msg: RoomSyncMessage = { type: 'coop_payout', peerId: 'driver_peer', toPeerId, amount, currency, label };
          deliverIncoming(rider, msg);
        };

        const index = FREIGHT_JOBS.findIndex((o) => o.cargo === 'organ');
        const offer = FREIGHT_JOBS[index];
        driver.press('enter_exit');
        driver.sim.career.freightCompleted = offer.unlock;
        driver.menu(`freight:${index}`);
        const job = driver.sim.career.activeFreightJob!;
        const cooler = driver.sim.items.find((i) => i.freightJobId === job.id)!;
        const carId = driver.cheatGiveVehicle('coupe');
        const car = driver.sim.vehicles.find((v) => v.id === carId)!;
        car.trunkOpen = true;
        const me = driver.sim.getLocalAgent();
        expect(giveItemToAgent(me, cooler), 'driver should lift cooler');
        me.activeSlot = me.slots.indexOf(cooler.id);
        expect(loadOrUnloadVehicleTrunk(me, car, driver.sim.items).ok, 'cooler should fit in trunk');
        me.vehicleId = car.id;
        car.driverId = me.id;

        const pickup = driver.sim.city.freightNodes.find((n) => n.id === job.pickupNodeId)!;
        driver.cheatTeleport(pickup.x, pickup.z, pickup.baseY);
        driver.wait(0.1);
        expect(job.pickedUp, 'organ job should be picked up');

        driver.sim.roomSync.peers.set('rider_peer', makePeer('rider_peer', { inVehicle: true, riding: { driverId: 'driver_peer', seat: 0 } }));
        rider.sim.rideAlong.ride = { driverId: 'driver_peer', seat: 0 };

        const driverBeforeClean = driver.sim.career.cleanCash;
        const driverBeforeDirty = driver.sim.career.dirtyCash;
        const riderBeforeClean = rider.sim.career.cleanCash;
        const riderBeforeDirty = rider.sim.career.dirtyCash;

        const dropoff = driver.sim.city.freightNodes.find((n) => n.id === job.dropoffNodeId)!;
        driver.cheatTeleport(dropoff.x, dropoff.z, dropoff.baseY);
        driver.wait(0.1);

        expect(driver.sim.career.cleanCash > driverBeforeClean && driver.sim.career.dirtyCash === driverBeforeDirty, 'driver should be paid in Clean Cash');
        expect(rider.sim.career.cleanCash > riderBeforeClean && rider.sim.career.dirtyCash === riderBeforeDirty, 'rider should also be paid in Clean Cash');
      } finally {
        rider.dispose();
      }
    },
  },
];
