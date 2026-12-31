import { validateClientMessage } from '../../../server/validators';
import { GUNS } from '../data/gunConfig';
import { HARBOR_CITY } from '../data/harborCity';
import type { GunItemKind, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { bulletDamage, CAR_BULLETS, shootCar } from '../sim/carBullets';
import { trafficInReach } from '../sim/carTheft';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { driverAt, THROUGH_METAL } from '../sim/driverHit';
import { trafficKind } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { startTraffic } from './sharedTrafficScenarios';

/** One rule for what bullets do to any car, and every player in town has the same car equally hurt (#750). Ids sort by name, so `a` hosts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const near = (a: number, b: number) => Math.abs(a - b) <= 0.011;
const carsOf = (h: AgentHarness) => h.sim.traffic!.cars;
const trafficHealth = (h: AgentHarness, id: number) => {
  const car = carsOf(h).find((c) => c.id === id)!;
  return car.health ?? VEHICLE_ARCHETYPES[trafficKind(id)].maxHealth;
};
const parked = (h: AgentHarness, id: string) => h.sim.vehicles.find((v) => v.id === id)!;

function onFoot(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  me(h).vehicleId = null;
}

/** `h` shoots at the middle of a car once, or `up` m above it, from `gap` m beside it (below 0: on its other side) */
function shootAt(room: CoopRoom, h: AgentHarness, car: { pos: Vec3; yaw: number; archetype: VehicleArchetypeId }, kind: GunItemKind = 'sidearm', gap = 4, up = 0): string | null {
  const you = me(h), side = { x: Math.cos(car.yaw) * gap, z: -Math.sin(car.yaw) * gap };
  Object.assign(you, { vehicleId: null, masked: true, health: 100, pos: { x: car.pos.x + side.x, y: car.pos.y, z: car.pos.z + side.z }, vel: { x: 0, y: 0, z: 0 } });
  you.yaw = Math.atan2(-side.x, -side.z);
  you.pitch = Math.atan2(car.pos.y + VEHICLE_ARCHETYPES[car.archetype].height / 2 + up - (you.pos.y + 1.55), Math.abs(gap));
  let gun = h.sim.items.find((i) => i.id === you.slots[you.activeSlot] && i.kind === kind);
  if (!gun) {
    you.slots = [null, null, null];
    you.activeSlot = 0;
    gun = createItem(kind, you.pos);
    h.sim.items.push(gun);
    giveItemToAgent(you, gun);
    room.recount(h);
  }
  gun.ammo = GUNS[kind].magazine;
  room.tick(0.15); // the others hear where `h` stands
  you.shootCooldown = 0;
  h.press('fire');
  const { targetId } = h.sim.shotEvents.at(-1)!;
  room.tick(0.25);
  return targetId;
}

const TOWN = ['spawn_burner_2', 'parked_docks_pickup'];

/** Every kind of car this game has of its own, as an empty one of class `kind` standing in the street */
function staged(h: AgentHarness, id: string, kind: VehicleArchetypeId): VehicleState {
  const car = parked(h, id), { maxHealth } = VEHICLE_ARCHETYPES[kind];
  for (const a of h.sim.agents) if (a.vehicleId === id) Object.assign(a, { vehicleId: null, alive: false });
  Object.assign(car, { archetype: kind, health: maxHealth, maxHealth, disabled: false, driverId: null, pos: { x: STREET.x, y: STREET.baseY, z: STREET.z - 14 }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } }); // synthetic fixture
  return car;
}

function shotsToStop(shoot: () => void, stopped: () => boolean, what: string): number {
  for (let n = 1; n <= 60; n++) {
    shoot();
    if (stopped()) return n;
  }
  throw new Error(`${what} never stopped`);
}

/** A friend's cruiser chasing `a`, whose officer has got out on foot, so it stands still (#461) */
function parkedChase(room: CoopRoom, a: AgentHarness): VehicleState {
  onFoot(a);
  const at = a.sim.city.spawns.find((s) => s.archetype === 'police')!;
  a.cheatTeleport(at.x + 60, at.z, at.baseY);
  const cop = a.sim.agents.find((c) => c.isPolice && c.vehicleId)!;
  const car = parked(a, cop.vehicleId!);
  Object.assign(car, { pos: { ...me(a).pos, x: me(a).pos.x + 10 }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } }); // synthetic fixture
  a.cheatHeat(4);
  for (let i = 0; i < 40 && (cop.vehicleId || car.driverId); i++) room.tick(0.05);
  expect(!car.driverId, 'the officer should get out');
  return car;
}

/** A traffic car that `h` can stand beside and hit, held still in the game that runs it */
function standingTraffic(room: CoopRoom, owner: AgentHarness, h: AgentHarness, kind?: VehicleArchetypeId): number {
  for (const car of carsOf(owner)) {
    if (car.health !== undefined || (kind && trafficKind(car.id) !== kind)) continue;
    car.halt = 1000;
    room.tick(0.5);
    const seen = carsOf(h).find((c) => c.id === car.id)!;
    if (shootAt(room, h, { ...seen, archetype: trafficKind(car.id) }) === `traffic_${car.id}`) return car.id;
    car.halt = undefined;
  }
  throw new Error('no traffic car to shoot at');
}

export const carBulletScenarios: { name: string; run: () => void }[] = [
  {
    name: 'car bullets (#750): how many hits stop a car depends only on its class and the gun',
    run: () => {
      // pistol, SMG, bolt rifle, shotgun blasts, assault rifle, machine gun (placeholders until the balance pass)
      const table: [VehicleArchetypeId, number[]][] = [
        ['exotic', [11, 17, 4, 4, 12, 10]], ['coupe', [12, 18, 4, 4, 13, 11]], ['sedan', [15, 23, 5, 5, 17, 14]],
        ['van', [24, 37, 7, 7, 26, 22]], ['truck', [28, 44, 9, 9, 31, 27]],
      ];
      const guns: GunItemKind[] = ['sidearm', 'smg', 'bolt_rifle', 'shotgun', 'assault_rifle', 'machine_gun'];
      for (const [kind, want] of table) {
        const got = guns.map((gun) => {
          const car = { health: VEHICLE_ARCHETYPES[kind].maxHealth, maxHealth: VEHICLE_ARCHETYPES[kind].maxHealth, disabled: false } as VehicleState; // synthetic fixture
          let n = 0;
          for (; !car.disabled && n < 100; n++) shootCar(car, bulletDamage(gun, false) * GUNS[gun].pellets);
          return n;
        });
        expect(got.join() === want.join(), `${kind}: ${got.join()} hits, expected ${want.join()}`);
      }
    },
  },
  ...(['coupe', 'pickup'] as const).map((kind) => ({
    name: `car bullets (#750): the same number of shots stops a friend's ${kind}, your own, a gang's, one parked in town, a police car of that class and one in traffic`,
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      onFoot(a);
      room.tick(0.5);
      const want = Math.ceil(VEHICLE_ARCHETYPES[kind].maxHealth / (GUNS.sidearm.damage * CAR_BULLETS.share));
      const count: Record<string, number> = {};
      const theirs = staged(b, 'spawn_player_sedan', kind);
      const drive = () => { Object.assign(theirs, { driverId: me(b).id }); me(b).vehicleId = theirs.id; me(b).health = 100; };
      drive();
      room.tick(0.5);
      count["a friend's"] = shotsToStop(() => { drive(); shootAt(room, a, theirs); }, () => theirs.disabled, "the friend's car");
      theirs.pos = { ...theirs.pos, z: theirs.pos.z + 80 };
      for (const [what, id] of [['your own', 'spawn_player_sedan'], ["a gang's", 'spawn_bot_pier_rats'], ['a parked one', TOWN[0]], ['a police car', 'spawn_police_1']]) {
        const car = staged(a, id, kind);
        count[what] = shotsToStop(() => shootAt(room, a, car), () => car.disabled, what);
        car.pos = { ...car.pos, z: car.pos.z + 40 + 10 * Object.keys(count).length };
      }
      const id = standingTraffic(room, a, a, kind);
      count['one in traffic'] = 1 + shotsToStop(() => shootAt(room, a, { ...carsOf(a).find((c) => c.id === id)!, archetype: kind }), () => trafficHealth(a, id) === 0, 'the traffic car');
      expect(Object.values(count).every((n) => n === want), `${want} shots stop a ${kind}, but ${JSON.stringify(count)}`);
      room.recount(a);
      room.recount(b);
    }),
  })),
  {
    name: 'car bullets (#750): a shot into a police car hurts the officer at the wheel: in full through the window, less through the door, not at all behind the engine; the car every time',
    run: coop('server', (room) => {
      const a = room.join('a');
      onFoot(a);
      const cop = a.sim.agents.find((c) => c.isPolice && c.vehicleId)!, car = parked(a, cop.vehicleId!);
      Object.assign(car, { pos: { x: STREET.x, y: STREET.baseY, z: STREET.z - 14 }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } }); // synthetic fixture
      const per = GUNS.sidearm.damage, z = driverAt(car).z; // its yaw is 0
      const hold = { ...car.pos };
      const hit = (at: number, up: number, want: number, what: string) => {
        Object.assign(car, { pos: { ...hold }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 }, health: car.maxHealth });
        cop.health = 100;
        const target = shootAt(room, a, { ...car, pos: { ...hold, z: at } }, 'sidearm', 4, up);
        expect(target === (want ? cop.id : car.id), `${what}: hit ${target}`);
        expect(near(cop.health, 100 - want), `${what} the officer should lose ${want}, has ${cop.health}`);
        expect(car.health <= car.maxHealth - per * CAR_BULLETS.share + 0.001, `${what} the car is hurt too, has ${car.health}`);
      };
      hit(z, 0.4, per, 'through the window');
      hit(z, 0, per * THROUGH_METAL, 'through the door');
      hit(hold.z + 1.4, 0, 0, 'into the engine');
    }),
  },
  ...(['server', 'relay'] as const).map((link) => ({
    name: `car bullets (#750): a car in the shared traffic is as hurt in every game, stops in all of them, and for who joins later (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      startTraffic(a, b);
      onFoot(a);
      room.tick(1);
      expect(b.sim.sharedTraffic.leader === 'a', "b shows a's traffic");
      const id = standingTraffic(room, a, b), kind = trafficKind(id), at = (h: AgentHarness) => ({ ...carsOf(h).find((c) => c.id === id)!, archetype: kind });
      const per = GUNS.sidearm.damage * CAR_BULLETS.share, { maxHealth } = VEHICLE_ARCHETYPES[kind];
      room.tick(0.3);
      expect(near(trafficHealth(a, id), maxHealth - per) && near(trafficHealth(b, id), maxHealth - per), `one bullet of b's costs it ${per} in both games: a has ${trafficHealth(a, id)}, b ${trafficHealth(b, id)}`);
      // both shoot it, and a friend joins half-way
      shootAt(room, a, at(a));
      me(a).pos = { ...me(a).pos, x: me(a).pos.x + 60 }; // out of the way of b's bullets
      shootAt(room, b, at(b));
      const c = room.join('c', { delayMs: 40 });
      startTraffic(c);
      onFoot(c);
      room.tick(1.5);
      for (const h of [a, b, c]) expect(near(trafficHealth(h, id), maxHealth - 3 * per), `${room.player(h).name} should have it at ${maxHealth - 3 * per}, has ${trafficHealth(h, id)}`);
      const shots = 3 + shotsToStop(() => shootAt(room, b, at(b)), () => trafficHealth(a, id) === 0, 'the traffic car');
      expect(shots === Math.ceil(maxHealth / per), `${Math.ceil(maxHealth / per)} hits stop it, not ${shots}`);
      carsOf(a).find((car) => car.id === id)!.halt = undefined;
      room.tick(1);
      const stood = at(a).pos.x + at(a).pos.z;
      room.tick(4);
      for (const h of [a, b, c]) expect(trafficHealth(h, id) === 0 && at(h).speed === 0 && Math.abs(at(h).pos.x + at(h).pos.z - stood) < 0.5, `it stands wrecked for ${room.player(h).name}`);
      // whoever runs the traffic next keeps it wrecked
      const { pos } = at(b);
      Object.assign(me(b), { pos: { ...pos, x: pos.x + 5 } });
      const next = { ...pos };
      room.leave(a);
      room.tick(3);
      expect(b.sim.sharedTraffic.leader === null && trafficHealth(b, id) === 0 && Math.hypot(at(b).pos.x - next.x, at(b).pos.z - next.z) < 0.5, 'and when a leaves, b runs it on as a wreck');
      expect(trafficHealth(c, id) === 0, 'for c too');
    }),
  })),
  {
    name: 'car bullets (#750): a traffic car shot while driving rolls to a stop, the others keep off it, nobody can take it, and it is gone once nobody is near',
    run: coop('server', (room) => {
      const a = room.join('a');
      startTraffic(a);
      onFoot(a);
      const fleet = a.sim.traffic!;
      let car = carsOf(a).find((c) => c.speed > 8);
      for (let i = 0; i < 80 && !car; i++) { room.tick(0.25); car = carsOf(a).find((c) => c.speed > 8 && c.path.length - c.s > 30); }
      expect(car, 'a car on the move');
      const was = car.speed;
      fleet.shoot(car.id, 1000);
      room.tick(0.5);
      expect(car.speed < was && car.speed > 0, `it brakes, it doesn't stop dead: ${was.toFixed(1)} to ${car.speed.toFixed(1)} m/s`);
      Object.assign(me(a), { pos: { ...car.pos, x: car.pos.x + 4 } });
      room.tick(3);
      expect(car.speed === 0, 'and stands');
      const { x, z } = car.pos, others = () => carsOf(a).filter((c) => c !== car).map((c) => Math.hypot(c.pos.x - x, c.pos.z - z));
      Object.assign(me(a), { pos: { x: x + 2, y: 0, z }, yaw: -Math.PI / 2 });
      let closest = Infinity;
      for (let t = 0; t < 40; t += 0.25) { room.tick(0.25); closest = Math.min(closest, ...others()); }
      expect(Math.hypot(car.pos.x - x, car.pos.z - z) < 0.01, 'it stays while you stand beside it');
      expect(closest > 1.9, `no other car drives through it: one came to ${closest.toFixed(1)} m`);
      Object.assign(me(a), { pos: { ...car.pos, x: x + 2 }, vel: { x: 0, y: 0, z: 0 } });
      expect(trafficInReach(me(a), [car]) !== null, 'it is in reach');
      expect(!String(a.observe().prompt ?? '').includes('Steal the'), `but not for the taking: "${a.observe().prompt}"`);
      a.cheatTeleport(x > 0 ? x - 200 : x + 200, z, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2);
      room.tick(25);
      expect(Math.hypot(car.pos.x - x, car.pos.z - z) > 90 && car.health === undefined, 'with nobody about it is towed, and a sound car takes its place');
    }),
  },
  {
    name: "car bullets (#750): a friend's cruiser is as hurt in every game, stops in all of them, and for who joins later",
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      room.tick(0.5);
      onFoot(b);
      a.sim['crewShot'] = () => {}; // the officer holds fire: only b's bullets count here
      const real = parkedChase(room, a);
      room.tick(0.5);
      const seen = (h: AgentHarness) => h.sim.friendCruisers.cars.find((v) => v.id.endsWith(`_${real.id}`));
      const per = GUNS.sidearm.damage * CAR_BULLETS.share, start = real.health, stay = { ...me(a).pos };
      const officer = a.sim.agents.find((o) => o.isPolice && !o.vehicleId && o.alive)!;
      const shoot = () => { Object.assign(me(a), { health: 100, pos: { ...stay } }); officer.pos = { ...real.pos, x: real.pos.x + 6 }; shootAt(room, b, seen(b) ?? real, 'sidearm', -4); };
      shoot();
      shoot();
      room.tick(0.3);
      expect(near(real.health, start - 2 * per), `two bullets cost a's cruiser ${2 * per}, it has ${real.health} of ${start}`);
      const c = room.join('c', { delayMs: 40 });
      onFoot(c);
      room.tick(0.6);
      for (const h of [b, c]) expect(near(seen(h)?.health ?? -1, real.health), `${room.player(h).name} should have it at ${real.health}, has ${seen(h)?.health}`);
      const shots = 2 + shotsToStop(shoot, () => real.disabled, "a's cruiser");
      expect(shots === Math.ceil(start / per), `${Math.ceil(start / per)} hits stop it, not ${shots}`);
      room.tick(0.5);
      for (const h of [b, c]) expect(seen(h)?.disabled && seen(h)!.health === 0, `it is a wreck for ${room.player(h).name}`);
      room.recount(a); // the officer on foot carries a pistol
      room.recount(b);
    }),
  },
  {
    name: 'car bullets (#750): a car parked in town that belongs to nobody is as hurt in every game, both shots count, and for who joins later',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
      onFoot(a);
      onFoot(b);
      room.tick(0.5);
      const [, id] = TOWN, per = GUNS.sidearm.damage * CAR_BULLETS.share, max = parked(a, id).maxHealth;
      const agree = (left: number, hs: AgentHarness[], when: string) => {
        for (const h of hs) expect(near(parked(h, id).health, left), `${when}: ${room.player(h).name} should have it at ${left}, has ${parked(h, id).health}`);
      };
      expect(shootAt(room, a, parked(a, id), 'sidearm', 3) === id, 'a hits it');
      room.tick(0.3);
      agree(max - per, [a, b], 'one shot');
      // b takes aim, and both fire in the same moment
      expect(shootAt(room, b, parked(b, id), 'sidearm', 3) === id, 'b hits it');
      Object.assign(me(a), { shootCooldown: 0 });
      Object.assign(me(b), { shootCooldown: 0 });
      me(b).pos.x += 0.3; // not inside each other
      room.tick(1 / 60, [[a, { fireSidearm: true }], [b, { fireSidearm: true }]]);
      room.tick(0.5);
      agree(max - 4 * per, [a, b], 'both at once');
      const c = room.join('c', { delayMs: 40 });
      room.tick(0.6);
      agree(max - 4 * per, [a, b, c], 'for a late joiner');
      const shots = 4 + shotsToStop(() => shootAt(room, b, parked(b, id), 'sidearm', 3), () => parked(b, id).disabled, 'the parked car');
      room.tick(0.5);
      expect(shots === Math.ceil(max / per) && [a, b, c].every((h) => parked(h, id).disabled), `${shots} hits wreck it in every game`);
      // one that a player took is theirs, and says nothing about the others' copies any more
      const [other] = TOWN;
      Object.assign(parked(a, other), { ownerId: me(a).id, health: 5 }); // synthetic fixture
      room.tick(0.5);
      expect(parked(b, other).health === parked(b, other).maxHealth, "a's own car is not b's parked one");
    }),
  },
  {
    name: "car bullets (#750): a friend's own car is as hurt in every game to the point, driven or left, and for who joins later",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      onFoot(a);
      const car = staged(b, 'spawn_player_sedan', 'sedan');
      Object.assign(car, { driverId: me(b).id, health: 70 });
      me(b).vehicleId = car.id;
      room.tick(0.5);
      expect(a.sim.roomSync.peers.get('b')?.car?.health === 70, 'a knows exactly how hurt it is');
      b.press('enter_exit');
      me(b).pos.x -= 8;
      room.tick(0.5);
      const c = room.join('c');
      room.tick(0.5);
      const left = (h: AgentHarness) => h.sim.friendCars.cars.find((v) => v.ownerId === 'b');
      for (const h of [a, c]) expect(left(h)?.health === 70 && !left(h)!.disabled, `${room.player(h).name} has it at 70, not ${left(h)?.health}`);
      Object.assign(car, { health: 0, disabled: true }); // synthetic fixture
      room.tick(0.5);
      for (const h of [a, c]) expect(left(h)?.disabled, `${room.player(h).name} sees the wreck`);
    }),
  },
  {
    name: 'car bullets (#750): the crew server keeps sound car news and drops the rest, and forged shots hurt nothing',
    run: coop('relay', (room) => {
      const at = { x: 1, y: 0, z: 2 }; // synthetic fixture
      const hit = (extra: object) => {
        const r = validateClientMessage({ type: 'shot', shot: { gun: 'sidearm', suppressed: false, from: at, hits: [{ to: at, solid: false, ...extra }] } });
        expect(r.ok && r.msg.type === 'shot', 'the shot passes');
        const { to: _to, solid: _solid, ...rest } = r.msg.shot.hits[0];
        return JSON.stringify(rest);
      };
      expect(hit({ traffic: 3 }) === '{"traffic":3}' && hit({ town: 'spawn_burner_1' }) === '{"town":"spawn_burner_1"}', 'sound hits keep their car');
      for (const bad of [{ traffic: -1 }, { traffic: 1.5 }, { traffic: '3' }, { traffic: 1e9 }, { town: 7 }, { town: '<b>' }, { town: '' }]) expect(hit(bad) === '{}', `got through: ${JSON.stringify(bad)}`);
      expect(hit({ peer: 'b', car: true, traffic: 3, town: 'spawn_burner_1' }) === '{"peer":"b","car":true}', 'one bullet hits one car');
      const row = [0, 1, 0, 500, 1200, 1, 0, 0, 0, 0, 0, 0];
      const traffic = (hurt: unknown) => validateClientMessage({ type: 'traffic', traffic: { age: 3, cars: [row], hurt } }).ok;
      expect(traffic(undefined) && traffic([[0, 5000]]), 'sound traffic passes');
      for (const bad of [null, 5, [[0]], [[0, -1]], [[0, 1.5]], [[0, 1e9]], [[7, 5000]], [[0, 1], [0, 2]], [['0', 1]]]) expect(!traffic(bad), `got through: ${JSON.stringify(bad)}`);

      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      onFoot(a);
      onFoot(b);
      room.tick(1);
      const car = carsOf(a)[0], [, id] = TOWN, town = parked(a, id);
      const send = (hits: object[], from: Vec3) => { b.sim.roomSync.sendShot({ gun: 'sidearm', suppressed: false, from, hits } as never); room.tick(0.1); };
      const far = { ...me(b).pos };
      send([{ to: { ...car.pos, y: 0.7 }, solid: false, traffic: car.id }], { ...car.pos, x: car.pos.x + 5 });
      send([{ to: { ...town.pos, y: town.pos.y + 0.7 }, solid: false, town: id }], { ...town.pos, x: town.pos.x + 5 });
      expect(Math.hypot(far.x - town.pos.x, far.z - town.pos.z) > 20, 'b is nowhere near');
      Object.assign(me(b), { pos: { ...town.pos, x: town.pos.x + 5 } });
      room.tick(0.3);
      const from = { ...me(b).pos, y: me(b).pos.y + 1.4 };
      send([{ to: { ...town.pos, x: town.pos.x + 30 }, solid: false, town: id }, { to: { ...town.pos, y: 0.7 }, solid: false, town: 'spawn_police_1' }], from);
      expect(car.health === undefined && town.health === town.maxHealth, 'forged shots do nothing');
      const max = parked(a, id).maxHealth;
      for (const health of [-5, NaN, '0', null]) {
        const peer = a.sim.roomSync.peers.get('b')!;
        Object.assign(peer, { townCars: [{ id, health }, null, { id: 'nope', health: 1 }] }); // synthetic fixture
        a.sim['townCars'].learn([peer], a.sim.vehicles);
        expect(town.health === max, `took in ${health}`);
      }
      // eight pellets claimed for a pistol are still one bullet
      send(Array.from({ length: 8 }, () => ({ to: { ...town.pos, y: town.pos.y + 0.7 }, solid: false, town: id })), from);
      expect(near(town.health, max - GUNS.sidearm.damage * CAR_BULLETS.share), `one bullet a pistol shot, it has ${town.health} of ${max}`);
    }),
  },
  ...(['a', 'b'] as const).map((shooter) => ({
    name: `car bullets (#750): a raid's cruiser takes the same shots as any police car, ${shooter === 'a' ? 'your own' : "a friend's"}, and wrecked it doesn't stop the raid`,
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      [a, b].forEach(onFoot);
      room.click(a, () => a.cheatFrontRaid('front_laundromat', 5000));
      const c = a.sim.career, raid = c.activeRaid!;
      raid.stage = 'at_safe'; // the cruiser stands at the curb, both officers are at the safe
      room.recount(a);
      room.tick(0.5);
      const real = parked(a, a.sim.frontRaid.carId!), officers = a.sim.frontRaid.officerIds;
      const seen = () => b.sim.friendCruisers.cars.find((v) => v.id === `cop_a_${real.id}`);
      const by = shooter === 'a' ? a : b;
      Object.assign(me(by), { pos: { ...real.pos, x: real.pos.x + 8 } });
      room.tick(0.5);
      const want = Math.ceil(real.maxHealth / bulletDamage('sidearm', false) / CAR_BULLETS.share);
      const struck: (string | null)[] = [];
      shotsToStop(() => { struck.push(shootAt(room, by, by === a ? real : seen()!)); }, () => real.disabled, 'the raid cruiser');
      const id = by === a ? real.id : `cop_a_${real.id}`, shots = struck.filter((t) => t === id).length; // officers may walk into one
      expect(shots === want, `${want} hits should stop it, not ${shots}`);
      room.tick(0.5);
      expect(c.activeRaid?.stage === 'at_safe' && officers.length === 2 && officers.every((id) => a.sim.agents.find((o) => o.id === id)?.alive), 'the officers carry on at the safe');
      expect(seen()?.disabled, 'and b sees the wreck');
      room.recount(a);
      raid.timeRemainingSec = 0.2;
      room.tick(1);
      expect(!c.activeRaid && !c.frontSafes.front_laundromat, 'the raid ends as it would have: the safe is seized');
      room.recount(a);
      const away = HARBOR_CITY.spawns.find((v) => v.id === 'spawn_burner_2')!;
      for (const h of [a, b]) h.cheatTeleport(away.x, away.z, away.baseY);
      for (const o of a.sim.agents) if (o.isPolice && !officers.includes(o.id)) o.alive = false; // or they arrest `a` for the shooting
      c.heat = 0;
      for (let t = 0; t < 200 && a.sim.frontRaid.officerIds.length; t += 5) room.tick(5);
      expect(!a.sim.frontRaid.officerIds.length && !parked(a, real.id), 'with no car to leave in, the officers and the wreck are still gone in the end');
    }),
  })),
];
