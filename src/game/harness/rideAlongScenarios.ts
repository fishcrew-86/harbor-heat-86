import type { VehicleArchetypeId } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { getPassengerCapacity } from '../sim/passengerSeats';
import { createItem } from '../sim/itemSystem';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { standIn } from '../sim/rideAlong';
import { createRemotePeerMotion, PLAIN_CAR, stepRemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Players in one room, each with their own game: every packet one sends reaches the others, as over the network */
function room(...names: string[]) {
  const players = names.map((name) => ({ name, h: new AgentHarness() }));
  for (const { name, h } of players) {
    const net = h.sim.roomSync;
    Object.defineProperty(net, 'peerId', { value: name });
    net.broadcastState = (packet) => {
      for (const other of players) if (other.h !== h) other.h.sim.roomSync.peers.set(name, structuredClone({ ...packet, name, peerId: name, ts: Date.now() }) as PeerStatePacket);
    };
  }
  const hs = players.map((p) => p.h);
  return { hs, tick: (sec: number, input: Parameters<AgentHarness['wait']>[1] = {}) => {
    // the first player holds `input`; the others just wait
    for (let t = 0; t < sec; t += 0.05) hs.forEach((h, i) => h.wait(0.05, i ? {} : input));
  } };
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
const seatOf = (h: AgentHarness) => h.sim.rideAlong.ride?.seat ?? -1;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Puts `h` at the wheel of a fresh vehicle at a named spawn */
function drive(h: AgentHarness, spawnId: string, archetype: VehicleArchetypeId) {
  const spawn = h.sim.city.spawns.find((s) => s.id === spawnId)!;
  const v = h.sim.vehicles.find((c) => !c.driverId && c.isPersonalOwned === false && !c.impounded)!;
  v.archetype = archetype;
  v.pos = { x: spawn.x, y: spawn.baseY ?? 0, z: spawn.z };
  v.yaw = spawn.yaw;
  v.driverId = me(h).id;
  me(h).vehicleId = v.id;
  me(h).insideBuildingId = null;
  return v;
}

function standBeside(h: AgentHarness, pos: { x: number; y: number; z: number }) {
  const a = me(h);
  a.vehicleId = null;
  a.insideBuildingId = null;
  a.pos = { x: pos.x + 2, y: pos.y, z: pos.z };
}

export const rideAlongScenarios: { name: string; run: () => void }[] = [
  {
    name: 'passengers (#807): two riders swap cargo in motion from one revision, only one wins',
    run: () => {
      const { hs: [a, b, c], tick } = room('a_driver', 'b_rider', 'c_rider');
      const car = drive(a, 'spawn_burner_1', 'sedan');
      for (const kind of ['bat', 'sidearm', 'shotgun'] as const) {
        const item = createItem(kind, car.pos);
        item.inVehicleTrunkId = car.id;
        car.trunkSlots.push(item.id);
        a.sim.items.push(item);
      }
      tick(0.2);
      for (const rider of [b, c]) {
        standBeside(rider, car.pos);
        tick(0.1);
        rider.press('interact');
        tick(0.2);
        expect(rider.sim.rideAlong.ride, 'rider should be aboard');
      }
      tick(1.3, { throttle: 1 });
      const view = b.sim.roomSync.peers.get('a_driver')?.car?.cargo;
      expect(view?.labels.length === 3 && car.speed > 2, 'moving car manifest');
      const [one, two, three] = car.trunkSlots;
      const speed = car.speed;
      const swap = (peerId: string, to: number) => {
        const adapter = a.sim.roomSync as unknown as { handleIncoming(m: unknown): void };
        adapter.handleIncoming({ type: 'cargo_swap', peerId, driverId: 'a_driver', revision: view.revision, from: 0, to });
      };
      swap('outsider', 2);
      swap('b_rider', 99);
      swap('b_rider', 1);
      swap('c_rider', 2);
      expect(car.trunkSlots.join() === [two, one, three].join(), 'only the first valid swap applies');
      expect(car.speed === speed && car.driverId === me(a).id, 'no driver interruption');
      tick(0.15, { throttle: 1 });
      for (const rider of [b, c]) {
        const next = rider.sim.roomSync.peers.get('a_driver')?.car?.cargo;
        expect(next && next.revision !== view.revision && next.labels[0] === view.labels[1], 'both riders see new order');
      }
    },
  },
  {
    name: 'passengers (#238, #542): [E] at a friend\'s car beside a Front rides along, and a rider has no item screens',
    run: () => {
      const { hs: [a, b], tick } = room('a_driver', 'b_rider');
      tick(0.1);
      const front = b.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      const at = { x: front.x, y: front.baseY, z: front.z };
      standBeside(b, { ...at, x: at.x - 2 });
      expect(b.sim.screens.stations(me(b)).some((s) => s.id === 'front'), 'the Front is in reach');
      const car = drive(a, 'spawn_burner_1', 'sedan');
      car.pos = { ...at, x: at.x - 2 };
      car.vel = { x: 0, y: 0, z: 0 };
      // straight from the packet: no tick may push the two out of the counter first
      b.sim.roomSync.peers.set('a_driver', { ...b.sim.roomSync.peers.get('a_driver')!, pos: car.pos, yaw: car.yaw, speed: 0, inVehicle: true, archetype: 'sedan' });
      const prompt = b.observe().prompt;
      expect(/Ride with/.test(prompt ?? ''), `the prompt offers the ride: ${prompt}`);
      b.press('interact');
      expect(seatOf(b) >= 0 && !b.sim.screens.open, '[E] takes the seat, not the register');
      expect(b.sim.screens.stations(me(b)).length === 0, 'nothing to use from the passenger seat');
      tick(0.1);
      expect(!b.sim.screens.open, 'and nothing opens on its own');
    },
  },
  {
    name: 'passengers (#238): [E] rides with a friend, follows their car, waits for it to stop and steps out beside it',
    run: () => {
      const { hs: [a, b], tick } = room('a_driver', 'b_rider');
      const car = drive(a, 'spawn_burner_1', 'sedan');
      tick(0.2);
      standBeside(b, car.pos);
      tick(0.1);
      expect(b.observe().prompt?.includes('Ride with a_driver'), `no offer to ride: "${b.observe().prompt}"`);
      b.press('interact');
      expect(b.sim.rideAlong.ride?.seat === 0, 'the first passenger rides shotgun');
      expect(!b.sim.getLocalVehicle(), 'a passenger must not get the controls');
      tick(0.2);
      expect(a.sim.roomSync.peers.get('b_rider')?.riding?.driverId === 'a_driver', 'the driver should know who is aboard');
      const from = { ...car.pos };
      tick(1.6, { throttle: 1 });
      expect(gap(car.pos, from) > 5 && Math.abs(car.speed) > 4, `the car should be driving: ${gap(car.pos, from).toFixed(1)} m, ${car.speed.toFixed(1)} m/s`);
      expect(gap(me(b).pos, car.pos) < 2.5, `the passenger is ${gap(me(b).pos, car.pos).toFixed(1)} m from the car`);
      b.press('interact');
      expect(b.sim.rideAlong.ride, 'nobody gets out of a moving car');
      car.speed = 0;
      car.vel = { x: 0, y: 0, z: 0 };
      tick(1.5, { handbrake: true });
      expect(b.observe().prompt?.includes('Get out'), `expected the way out, got "${b.observe().prompt}"`);
      b.press('interact');
      expect(!b.sim.rideAlong.ride && !me(b).vehicleId, 'the passenger should be out');
      const off = gap(me(b).pos, car.pos);
      expect(off > 1 && off < 5, `stepped out ${off.toFixed(1)} m from the car`);
    },
  },
  {
    name: 'passengers (#238): whoever gets out first, everyone ends up with a spot of their own',
    run: () => {
      for (const kind of ['sedan', 'truck', 'van'] as const) {
        const { hs, tick } = room('a_driver', 'b_rider', 'c_rider', 'd_rider');
        const [a, ...riders] = hs;
        const car = drive(a, 'spawn_burner_1', kind);
        tick(0.2);
        const aboard = riders.filter((h) => {
          standBeside(h, car.pos);
          tick(0.1);
          h.press('interact');
          tick(0.2);
          return h.sim.rideAlong.ride;
        });
        expect(aboard.length === Math.min(3, getPassengerCapacity(kind)), `${aboard.length} aboard the ${kind}`);
        a.press('enter_exit');
        tick(0.5);
        const out = [a, ...aboard];
        expect(out.every((h) => !me(h).vehicleId), `the driver's exit ends every ride in the ${kind}`);
        out.forEach((h, i) => out.slice(i + 1).forEach((other, j) => {
          const d = gap(me(h).pos, me(other).pos);
          expect(d > 0.8, `${kind}: ${i} and ${i + 1 + j} stand ${d.toFixed(2)} m apart`);
        }));
      }
    },
  },
  {
    name: 'passengers (#238): seats fill in order, a full car says so, and the same seat taken twice sorts itself out',
    run: () => {
      const { hs: [a, b, c], tick } = room('a_driver', 'b_rider', 'c_rider');
      const car = drive(a, 'spawn_burner_1', 'coupe');
      tick(0.2);
      standBeside(b, car.pos);
      standBeside(c, car.pos);
      // both press before either has heard from the other
      b.press('interact');
      c.press('interact');
      tick(0.3);
      expect(b.sim.rideAlong.ride?.seat === 0, 'the lower id keeps the seat');
      expect(!c.sim.rideAlong.ride && !me(c).vehicleId, 'a coupe has one passenger seat, so the other is put out');
      standBeside(c, car.pos);
      tick(0.1);
      expect(c.observe().prompt?.includes('full'), `expected a full car, got "${c.observe().prompt}"`);

      const van = drive(a, 'spawn_burner_1', 'van');
      tick(0.3);
      expect(!b.sim.rideAlong.ride, 'swapping vehicles ends the ride');
      for (const h of [b, c]) {
        standBeside(h, van.pos);
        h.wait(0.05);
        h.press('interact');
        tick(0.2);
      }
      expect(seatOf(b) === 0 && seatOf(c) === 1, 'a van seats them one after the other');
    },
  },
  {
    name: 'passengers (#238): a boat lets them off at a dock only, and a driver who leaves never strands them at sea',
    run: () => {
      const { hs: [a, b], tick } = room('a_driver', 'b_rider');
      const boat = drive(a, 'spawn_smugglers_cay_dock_boat', 'boat');
      tick(0.3);
      const aboard = () => {
        standBeside(b, { ...boat.pos, y: boat.pos.y + 1.5 });
        b.press('interact');
        expect(b.sim.rideAlong.ride, 'should board the boat');
      };
      aboard();
      b.press('interact');
      expect(!b.sim.rideAlong.ride && me(b).pos.y > b.sim.city.waterY + 1, 'at the dock you step off onto it');
      aboard();
      boat.pos.x -= 40;
      tick(1);
      b.press('interact');
      expect(b.sim.rideAlong.ride, 'there is nothing to step onto out here');
      b.sim.roomSync.peers.delete('a_driver');
      b.wait(0.1);
      expect(!b.sim.rideAlong.ride && !me(b).vehicleId, 'the ride ends with its driver');
      expect(me(b).pos.y > b.sim.city.waterY + 1, 'the passenger should be on dry ground');
    },
  },
  {
    name: "passengers (#238): a friend's vehicle keeps its paint, ram bar and damage, rolls its wheels and turns the front ones",
    run: () => {
      const { hs: [a, b], tick } = room('a_driver', 'b_rider');
      const car = drive(a, 'spawn_burner_1', 'van');
      Object.assign(car, { color: 0x123456, accentColor: 0xabcdef, hasRamBumper: true });
      tick(0.2);
      const seen = () => b.sim.roomSync.peers.get('a_driver')!;
      const motion = createRemotePeerMotion(seen());
      const stepped = () => {
        stepRemotePeerMotion(motion, seen(), 0.05);
        return standIn(seen(), motion);
      };
      let there = stepped();
      expect(there.color === 0x123456 && there.accentColor === 0xabcdef && there.hasRamBumper, 'the paint or ram bar got lost');
      expect(there.health === there.maxHealth && !there.wheelSpin, 'a sound, parked van should not smoke or roll');
      for (let k = 0; k < 24; k++) {
        tick(0.05, { throttle: 1, steer: 1 });
        there = stepped();
      }
      expect(there.wheelSpin > 5, `the wheels only rolled ${there.wheelSpin.toFixed(1)} rad`);
      expect(Math.abs(car.steerAngle) > 0.1 && Math.abs(there.steerAngle - car.steerAngle) < 0.25, `steering ${there.steerAngle.toFixed(2)} for ${car.steerAngle.toFixed(2)}`);
      car.health = car.maxHealth * 0.3;
      tick(0.2);
      there = stepped();
      expect(there.health < there.maxHealth * SMOKES_BELOW, 'a wrecked van should smoke');
      // a friend on an older version sends none of this
      const old = { ...seen(), car: undefined };
      expect(standIn(old, createRemotePeerMotion(old)).color === PLAIN_CAR.color, 'an older game should show a plain car');
      b.sim.roomSync.peers.clear();
      me(a).vehicleId = null;
      car.driverId = null;
      tick(0.2);
      expect(!seen().car, 'on foot there is no car to describe');
    },
  },
  {
    name: "passengers (#238): beside a friend's car, [E] still takes loot at your feet and loads your own truck first",
    run: () => {
      for (const holding of [false, true]) {
        const { hs: [a, b], tick } = room('a_driver', 'b_rider');
        const car = drive(a, 'spawn_burner_1', 'sedan');
        tick(0.2);
        standBeside(b, car.pos);
        const you = me(b);
        const truck = b.sim.vehicles.find((v) => !v.impounded)!;
        for (const v of b.sim.vehicles) v.pos.x += 400;
        for (const i of b.sim.items) i.consumed = true;
        you.slots.fill(null);
        const load = createItem(holding ? 'freight_pallet' : 'cyber_stash', { ...you.pos });
        b.sim.items.push(load);
        if (holding) {
          // your truck beside the friend's sedan, with you at its rear doors
          you.pos.x = car.pos.x + 3;
          Object.assign(truck, { archetype: 'truck', driverId: null, yaw: 0, trunkOpen: true, trunkSlots: [] });
          truck.pos = { ...you.pos, z: you.pos.z + VEHICLE_ARCHETYPES.truck.length / 2 + 0.8 };
          load.holderId = you.id;
          you.slots[you.activeSlot] = load.id;
        } else {
          you.pos.x = car.pos.x + 3.5;
          load.pos = { ...you.pos };
        }
        const prompt = b.sim.getSnapshot().contextPrompt ?? '';
        expect(prompt.includes(holding ? 'Load' : 'Pick up'), `the prompt says "${prompt}"`);
        b.press('interact');
        expect(!b.sim.rideAlong.ride, `[E] got into the friend's car instead of "${prompt}"`);
        expect(holding ? load.inVehicleTrunkId === truck.id : load.holderId === you.id, `[E] did not do "${prompt}"`);
        if (holding) continue;
        b.press('enter_exit');
        expect(b.sim.rideAlong.ride, '[F] should reach the seat from here');
      }
    },
  },
  {
    name: 'passengers (#238): police leave a passenger alone, whatever they hold or drive through',
    run: () => {
      for (const riding of [false, true]) {
        const { hs: [b, a], tick } = room('a_rider', 'b_driver'); // the lowest id hosts, and police checks only run there
        const car = drive(a, 'spawn_burner_1', 'sedan');
        car.pos = { x: 99, y: 0, z: 48 }; // synthetic fixture: open street inside the city
        car.yaw = 0;
        tick(0.2);
        standBeside(b, car.pos);
        expect(b.sim.roomSync.isHost, 'the passenger should be the host');
        const you = me(b);
        const cop = b.sim.agents.find((x) => x.isPolice)!;
        Object.assign(cop, { vehicleId: null, isBot: false, yaw: 0, pos: { ...car.pos, z: car.pos.z - 5 } });
        const crate = createItem('cyber_stash', you.pos);
        crate.holderId = you.id;
        you.slots.fill(null);
        you.slots[you.activeSlot] = crate.id;
        b.sim.items.push(crate);
        b.sim.stopRoll = () => 0;
        b.sim.perception.zones.push({ pos: { ...car.pos }, radius: 40, level: 1, quiet: 0 });
        if (riding) b.press('enter_exit');
        expect(!!b.sim.rideAlong.ride === riding, 'the passenger should be aboard');
        tick(1);
        expect(!!b.sim.policeStop !== riding, riding ? 'police stopped a passenger, who cannot pull over' : 'on foot the crate should get you stopped');
        if (!riding) continue;
        tick(5);
        expect(!b.sim.career.heat, 'riding along raised Heat');
      }
    },
  },
  {
    name: "passengers (#238): a friend's car moves evenly between its packets",
    run: () => {
      const speed = 24;
      const packet = (t: number): PeerStatePacket => ({
        peerId: 'p', name: 'P', archetype: 'sedan', bayIndex: 1, inVehicle: true, yaw: 0, pitch: 0, roll: 0, speed, heldItemLabel: null, heat: 0, ts: 0,
        pos: { x: 0, y: 0, z: speed * t },
      });
      const motion = createRemotePeerMotion(packet(0));
      const steps: number[] = [];
      let last = packet(0);
      for (let i = 1; i <= 240; i++) {
        if (i % 4 === 0) last = packet(i / 60);
        const was = motion.pos.z;
        stepRemotePeerMotion(motion, last, 1 / 60);
        if (i > 120) steps.push((motion.pos.z - was) * 60);
      }
      const swing = Math.max(...steps) - Math.min(...steps);
      expect(swing < speed * 0.1, `speed swings by ${swing.toFixed(1)} m/s between packets`);
      expect(Math.abs(motion.pos.z - speed * 4) < 2.5, `${Math.abs(motion.pos.z - speed * 4).toFixed(1)} m behind`);
    },
  },
];
