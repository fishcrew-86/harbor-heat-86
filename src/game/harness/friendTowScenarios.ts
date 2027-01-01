import { validateClientMessage } from '../../../server/validators';
import { HARBOR_CITY } from '../data/harborCity';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { hookOn, newWinch, pulleyOf, vehicleHook } from '../sim/winch';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Friends see the same hook, cable and load, and two trucks never hold one thing (#865). Ids sort by name. */

function expect(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const scenario = (name: string, run: (room: CoopRoom) => void) => ({ name: `friend's tow (#865): ${name}`, run: coop('server', run) as () => void });
const START = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const TOWN_CAR = HARBOR_CITY.spawns.find((s) => s.kind === 'street_car' && s.id.startsWith('parked_') && s.archetype === 'sedan')!.id;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const copy = (h: AgentHarness, id: string) => h.sim.vehicles.find((v) => v.id === id)!;

function getOut(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  me(h).vehicleId = null;
}

/** A tow truck of theirs on the open road, `along` metres up it, with everything else out of the way */
function truckOf(h: AgentHarness, along = 0): VehicleState {
  const yaw = START.yaw, pos = { x: START.x + Math.sin(yaw) * along, y: 0, z: START.z + Math.cos(yaw) * along };
  getOut(h);
  h.sim.vehicles = h.sim.vehicles.filter((v) => v.id === TOWN_CAR || v.ownerId === me(h).id || gap(v.pos, START) > 60);
  for (const v of h.sim.vehicles) if (v.ownerId === me(h).id && gap(v.pos, START) < 60) v.pos = { ...v.pos, x: v.pos.x + 90 };
  const truck = h.sim.spawnPlayerVehicle('tow_truck', pos, yaw);
  return Object.assign(truck, { yaw, pos, lastSafePos: { ...pos }, lastSafeYaw: yaw, ownerId: me(h).id, locked: false, isPersonalOwned: true, label: 'Harbor Wrecker', winch: newWinch() });
}

/** Sets a vehicle down behind the truck, nose towards it */
function putBehind(truck: VehicleState, car: VehicleState, m = 11): void {
  const pos = { x: truck.pos.x - Math.sin(truck.yaw) * m, y: truck.pos.y, z: truck.pos.z - Math.cos(truck.yaw) * m };
  Object.assign(car, { pos, yaw: truck.yaw, vel: { x: 0, y: 0, z: 0 }, speed: 0, lastSafePos: { ...pos }, lastSafeYaw: truck.yaw });
}

function stand(h: AgentHarness, v: VehicleState, ahead: number, side = 0): void {
  h.cheatTeleport(v.pos.x + Math.sin(v.yaw) * ahead + Math.cos(v.yaw) * side, v.pos.z + Math.cos(v.yaw) * ahead - Math.sin(v.yaw) * side, v.pos.y, ahead > 0 ? v.yaw + Math.PI : v.yaw);
}
const tail = (v: VehicleState, m = 0.9) => -VEHICLE_ARCHETYPES[v.archetype].length / 2 - m;

function takeHookTo(room: CoopRoom, h: AgentHarness, truck: VehicleState, car: VehicleState): void {
  stand(h, truck, tail(truck));
  room.tick(0.1);
  h.press('interact');
  room.tick(0.3);
  expect(truck.winch?.mode === 'held', `the hook should be in hand: ${JSON.stringify(truck.winch)}, "${h.observe().prompt}"`);
  stand(h, car, -tail(car, 0.7));
  room.tick(0.3);
}
function drive(h: AgentHarness, truck: VehicleState): void {
  truck.driverId = me(h).id;
  me(h).vehicleId = truck.id;
}
function lift(room: CoopRoom, h: AgentHarness, truck: VehicleState): void {
  stand(h, truck, tail(truck), 1.2);
  for (let t = 0; t < 20 && truck.winch?.mode !== 'lifted'; t += 0.1) room.tick(0.1, [[h, { interactHeld: true }]]);
  expect(truck.winch?.mode === 'lifted', `it should come up on the lift: ${JSON.stringify(truck.winch)}`);
  room.tick(1.5);
}
const seen = (h: AgentHarness, who: string) => h.sim.friendTows.of(who, h.sim.props);

export const friendTowScenarios: { name: string; run: () => void }[] = [
  scenario('they see the hook in a hand, the cable, and a parked car come up and ride along; it is put down where it was left', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const truck = truckOf(a), car = copy(a, TOWN_CAR), theirs = copy(b, TOWN_CAR);
    getOut(b);
    b.cheatTeleport(START.x + 12, START.z + 6, 0, 0);
    putBehind(truck, car);
    putBehind(truck, theirs);
    takeHookTo(room, a, truck, car);
    expect(seen(b, 'a')?.winch.mode === 'held' && seen(b, 'a')!.winch.out > 3.5, `b should see the hook in their hand on a long cable: ${JSON.stringify(seen(b, 'a')?.winch)}, really ${truck.winch!.out}`);
    a.press('interact');
    room.tick(0.4);
    expect(truck.winch?.on === `${TOWN_CAR}:front` && seen(b, 'a')?.point, 'and then on the car');
    lift(room, a, truck);
    expect(b.sim.friendTows.lifts(theirs), 'b should have it up on the lift');
    expect(gap(theirs.pos, car.pos) < 0.3 && Math.abs(theirs.pitch - car.pitch) < 0.03, `b has it ${gap(theirs.pos, car.pos).toFixed(2)} m off`);
    expect(b.sim.friendTows.cars.length === 0, 'one car, not two');
    drive(a, truck);
    let worst = 0;
    const from = { ...car.pos };
    for (let i = 0; i < 40; i++) {
      room.tick(0.1, [[a, { throttle: 0.6 }]]);
      // measured from the truck as b sees it: how late the news is doesn't show between the two
      const t = b.sim.roomSync.peers.get('a')!;
      if (i > 10) worst = Math.max(worst, Math.abs(gap(theirs.pos, t.pos) - gap(car.pos, truck.pos)));
    }
    expect(gap(car.pos, from) > 15, 'they should have driven off with it');
    expect(worst < 2.2, `b saw it up to ${worst.toFixed(2)} m from its place behind the truck`);
    room.tick(3, [[a, { handbrake: true }]]);
    a.press('drop');
    room.tick(2, [[a, { handbrake: true }]]);
    expect(!b.sim.friendTows.holds(theirs) && gap(theirs.pos, car.pos) < 1.2, `let go, it should stand there for b too: ${gap(theirs.pos, car.pos).toFixed(2)} m off`);
  }),
  scenario('a dumpster drags along for them too, and stays where it was let go', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const truck = truckOf(a);
    const at = { x: truck.pos.x - Math.sin(truck.yaw) * 9, y: truck.pos.y, z: truck.pos.z - Math.cos(truck.yaw) * 9 };
    getOut(b);
    b.cheatTeleport(START.x + 12, START.z + 6, 0, 0);
    const [mine, theirs] = [a, b].map((h) => {
      const p = h.sim.props.bodies.find((x) => x.asset === 'dumpster')!, by = { x: at.x - p.rest.x, y: at.y - p.rest.y, z: at.z - p.rest.z };
      Object.assign(p.rest, at);
      Object.assign(p.box, { minX: p.box.minX + by.x, maxX: p.box.maxX + by.x, minY: p.box.minY + by.y, maxY: p.box.maxY + by.y, minZ: p.box.minZ + by.z, maxZ: p.box.maxZ + by.z });
      return p;
    });
    stand(a, truck, tail(truck));
    a.press('interact');
    a.cheatTeleport(at.x + Math.sin(truck.yaw) * 1.6, at.z + Math.cos(truck.yaw) * 1.6, at.y, truck.yaw + Math.PI);
    a.press('interact');
    expect(truck.winch?.on === `prop:${mine.id}`, `it should be on: ${JSON.stringify(truck.winch)}`);
    stand(a, truck, tail(truck), 1.2);
    room.tick(5, [[a, { interactHeld: true }]]);
    drive(a, truck);
    room.tick(3, [[a, { throttle: 0.5 }]]);
    room.tick(3, [[a, { handbrake: true }]]);
    expect(theirs.rigid && gap(theirs.rigid.pos, theirs.rest) > 5 && gap(theirs.rigid.pos, mine.rigid!.pos) < 0.6, 'b should see it dragged along');
    a.press('drop');
    room.tick(5, [[a, { handbrake: true }]]);
    expect(!theirs.hooked && theirs.rigid && gap(theirs.rigid.pos, mine.rigid!.pos) < 0.4, 'and lying where it was let go');
  }),
  scenario('towing the car a friend got out of moves it in their game, and getting in takes it back', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const truck = truckOf(a), own = b.sim.vehicles.find((v) => v.ownerId === me(b).id && !VEHICLE_ARCHETYPES[v.archetype].water && !VEHICLE_ARCHETYPES[v.archetype].air)!;
    b.sim.vehicles = b.sim.vehicles.filter((v) => v === own || gap(v.pos, START) > 60);
    putBehind(truck, own);
    drive(b, own);
    room.tick(0.4);
    b.press('enter_exit');
    room.tick(0.4);
    b.cheatTeleport(START.x + 12, START.z + 6, 0, 0);
    room.tick(0.5);
    const stood = a.sim.friendCars.cars.find((v) => v.ownerId === 'b');
    expect(stood, 'a should see it standing there');
    takeHookTo(room, a, truck, stood);
    const heat = a.sim.career.heat;
    a.press('interact');
    room.tick(0.6);
    const guest = a.sim.towing.load(truck, a.sim.vehicles)?.car;
    expect(guest?.ownerId === 'b' && a.sim.career.heat === heat, 'it should be on the hook, and no crime');
    expect(!a.sim.friendCars.cars.some((v) => v.ownerId === 'b'), 'a should see one of it');
    lift(room, a, truck);
    drive(a, truck);
    const from = { ...own.pos };
    room.tick(3, [[a, { throttle: 0.6 }]]);
    room.tick(3, [[a, { handbrake: true }]]);
    expect(gap(own.pos, from) > 10 && gap(own.pos, guest.pos) < 0.4, `it should have moved for its owner: ${gap(own.pos, from).toFixed(1)} m, ${gap(own.pos, guest.pos).toFixed(2)} m off`);
    stand(b, own, 0, 1.9);
    room.tick(0.2, [[a, { handbrake: true }]]);
    b.press('enter_exit');
    room.tick(0.8, [[a, { handbrake: true }]]);
    expect(me(b).vehicleId === own.id, `b should be in their car: "${b.observe().prompt}"`);
    expect(truck.winch?.mode === 'home' && said(a, 'its owner got in') && !a.sim.vehicles.includes(guest), `and off the hook: ${JSON.stringify(truck.winch)}`);
  }),
  scenario('two hooks never hold one car, even when they go on at the same moment', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 60 }));
    const mine = truckOf(a), other = truckOf(b, -24), cars = [copy(a, TOWN_CAR), copy(b, TOWN_CAR)];
    for (const c of cars) putBehind(mine, c, 12);
    room.tick(0.3);
    for (const [h, truck, car, end] of [[a, mine, cars[0], 1], [b, other, cars[1], -1]] as const) {
      Object.assign(truck.winch!, { mode: 'held', by: me(h).id });
      stand(h, car, end * (VEHICLE_ARCHETYPES[car.archetype].length / 2 + 0.7));
      expect(hookOn(truck.winch!, truck, vehicleHook(car, end)), `the cable should reach: ${gap(pulleyOf(truck), car.pos).toFixed(1)} m`);
    }
    room.tick(0.6);
    expect(mine.winch!.mode === 'hooked' && other.winch!.mode === 'home', `only a should have it: ${mine.winch!.mode}, ${other.winch!.mode}`);
    expect(said(b, 'was on the') && b.sim.friendTows.holds(cars[1]), `b should be told, and see it on a’s hook: ${b.sim.friendTows.holds(cars[1])}, ${b.sim.sandbox.eventLog.slice(0, 3).map((e) => e.text).join(' | ')}, ${JSON.stringify(seen(b, 'a')?.winch)}`);
    Object.assign(other.winch!, newWinch(), { mode: 'held', by: me(b).id });
    expect(b.sim.towing.target(me(b), b.sim.vehicles) === null, 'and b can’t hook it now');
  }),
  scenario('if who tows it leaves town, it stands there and anyone can have it', (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
    const truck = truckOf(a), car = copy(a, TOWN_CAR), theirs = copy(b, TOWN_CAR);
    putBehind(truck, car);
    putBehind(truck, theirs);
    takeHookTo(room, a, truck, car);
    a.press('interact');
    lift(room, a, truck);
    getOut(b);
    theirs.locked = false;
    stand(b, theirs, 0, 1.8);
    room.tick(0.2);
    b.press('enter_exit');
    room.tick(0.2);
    expect(me(b).vehicleId === null, `nobody gets into a car on a friend’s hook: ${me(b).vehicleId}, held ${b.sim.friendTows.holds(theirs)}`);
    const at = { ...theirs.pos };
    room.leave(a);
    room.tick(15);
    expect(!b.sim.friendTows.holds(theirs) && gap(theirs.pos, at) < 1 && Math.abs(theirs.pitch) < 0.05, `it should be down on its wheels there: ${gap(theirs.pos, at).toFixed(2)} m, ${theirs.pitch.toFixed(2)}`);
    stand(b, theirs, 0, 1.8);
    room.tick(0.2);
    b.press('enter_exit');
    room.tick(0.2);
    expect(me(b).vehicleId === theirs.id, `and b can take it: "${b.observe().prompt}", ${b.sim.sandbox.eventLog[0]?.text}`);
  }),
  {
    name: "friend's tow (#865): the server passes on a sound one and drops a broken one",
    run: () => {
      const far = 1e6, [x, y, z] = [0, 0, -6], pos = { x, y, z };
      const state = { peerId: 'a', name: 'A', archetype: 'tow_truck', inVehicle: true, pos, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0 };
      const load = { id: TOWN_CAR, end: 1, x, y, z, yaw: 0, pitch: 0, roll: 0, car: { archetype: 'sedan', color: 255, accent: 0, ram: false } };
      const tow = { mode: 'hooked', out: 4, reel: 1, raised: 0, load };
      const sent = (what: unknown) => {
        const res = validateClientMessage({ type: 'state', payload: { ...state, tow: what } });
        expect(res.ok && res.msg.type === 'state', 'the player themselves always gets through');
        return res.msg.payload.tow;
      };
      expect(sent(tow)?.load?.car?.archetype === 'sedan' && sent({ ...tow, load: undefined })?.mode === 'hooked', 'a sound one');
      for (const bad of [null, 'tow', { ...tow, mode: 'flying' }, { ...tow, out: -1 }, { ...tow, load: { ...load, x: far } }, { ...tow, load: { ...load, id: '<b>' } }, { ...tow, load: { ...load, yaw: NaN } }, { ...tow, load: { ...load, q: { w: 2, x: 0, y: 0, z: 0 } } }]) expect(!sent(bad), `got through: ${JSON.stringify(bad)}`);
    },
  },
];
