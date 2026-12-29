import { validateClientMessage } from '../../../server/validators';
import { HARBOR_CITY } from '../data/harborCity';
import { GUNS } from '../data/gunConfig';
import type { GunItemKind, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { FRIEND_CAR_HIT } from '../sim/friendCarDamage';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Shooting or ramming a friend's car (#750). Ids sort by name, so `a` hosts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));
const ownCar = (h: AgentHarness) => h.sim.getLocalVehicle() ?? h.sim.vehicles.find((v) => v.ownerId === me(h).id && !VEHICLE_ARCHETYPES[v.archetype].water && !VEHICLE_ARCHETYPES[v.archetype].air)!;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** `b` at the wheel of their own car, standing in the open street, at full health */
function bInCar(b: AgentHarness): VehicleState {
  const car = ownCar(b);
  Object.assign(car, { driverId: me(b).id, speed: 0, vel: { x: 0, y: 0, z: 0 }, yaw: 0, health: car.maxHealth, disabled: false });
  car.pos = { ...car.pos, x: STREET.x, z: STREET.z - 14 };
  me(b).vehicleId = car.id;
  return car;
}

/** `a` on foot `gap` m to the side of `b`'s car, a loaded gun in hand, aimed at the car's middle */
function aimAt(room: CoopRoom, a: AgentHarness, car: VehicleState, kind: GunItemKind = 'sidearm', gap = 6): void {
  const mine = a.sim.getLocalVehicle();
  if (mine) mine.driverId = null;
  me(a).vehicleId = null;
  for (const v of a.sim.vehicles) if (v.ownerId === me(a).id) v.pos = { ...v.pos, z: v.pos.z + 60 };
  a.cheatTeleport(car.pos.x + gap, car.pos.z, 0, -Math.PI / 2);
  const you = me(a);
  you.masked = true;
  you.slots = [null, null, null];
  you.activeSlot = 0;
  you.pitch = Math.atan2(car.pos.y + VEHICLE_ARCHETYPES[car.archetype].height / 2 - (you.pos.y + 1.55), gap);
  const gun = createItem(kind, you.pos);
  gun.ammo = GUNS[kind].magazine;
  a.sim.items.push(gun);
  giveItemToAgent(you, gun);
  room.tick(0.5);
  room.recount(a);
}

function fire(room: CoopRoom, a: AgentHarness): void {
  me(a).shootCooldown = 0;
  a.press('fire');
  room.tick(0.4);
}

type Hear = { hearFriendShot(id: string, s: object): void };

export const friendCarDamageScenarios: { name: string; run: () => void }[] = [
  {
    name: "friend's car damage (#750): a bullet on a friend's car hurts it in their game, once per bullet, and its driver a little",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const car = bInCar(b);
      room.tick(0.5);
      aimAt(room, a, car);
      const was = car.health;
      fire(room, a);
      expect(a.sim.shotEvents.at(-1)?.hit === 'vehicle', `a should see the bullet hit the car, not ${a.sim.shotEvents.at(-1)?.hit}`);
      const per = GUNS.sidearm.damage * FRIEND_CAR_HIT.bulletShare;
      expect(near(car.health, was - per), `b's car should lose ${per}, lost ${was - car.health}`);
      expect(near(me(b).health, 100 - GUNS.sidearm.damage * FRIEND_CAR_HIT.driverShare), `b loses a little, has ${me(b).health} HP`);
      expect(said(b, `${me(a).name} shot your ${car.label}!`), 'b is told who shot their car');
      // the same shot claiming every pellet of a shotgun still counts the pistol's one bullet
      const from = { ...me(a).pos, y: me(a).pos.y + 1.4 };
      const hit = { to: { ...car.pos, y: car.pos.y + 0.7 }, solid: false, peer: b.sim.roomSync.peerId, car: true };
      (b.sim as unknown as Hear).hearFriendShot(a.sim.roomSync.peerId, { gun: 'sidearm', suppressed: false, from, hits: Array.from({ length: 8 }, () => hit) });
      expect(near(car.health, was - 2 * per), `one bullet a pistol shot, however many hits it claims (${was - car.health} lost)`);
      expect(me(a).health === 100, 'the shooter is not hurt');
    }),
  },
  {
    name: "friend's car damage (#750): shooting the car a friend left makes it smoke for you, and does not hurt them",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const car = bInCar(b);
      b.press('enter_exit');
      room.tick(0.5);
      expect(!me(b).vehicleId, 'b should be out');
      me(b).pos = { ...me(b).pos, x: car.pos.x - 10 };
      room.tick(0.3);
      aimAt(room, a, car);
      expect(a.sim.friendCars.cars.some((v) => v.ownerId === 'b'), 'a sees the car b left');
      for (let i = 0; i < 9 && car.health >= car.maxHealth * SMOKES_BELOW; i++) fire(room, a);
      room.tick(0.5);
      expect(car.health < car.maxHealth * SMOKES_BELOW, `b's car should be smoking, it has ${car.health}/${car.maxHealth}`);
      const seen = a.sim.friendCars.cars.find((v) => v.ownerId === 'b');
      expect(seen && seen.health < seen.maxHealth * SMOKES_BELOW, 'a sees it smoke');
      expect(me(b).health === 100, 'b, standing away from it, is not hurt');
    }),
  },
  {
    name: "friend's car damage (#750): ramming a friend's car hurts it and them a little, and your own car less",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const theirs = bInCar(b);
      const mine = ownCar(a);
      Object.assign(mine, { driverId: me(a).id, yaw: 0, speed: 14, vel: { x: 0, y: 0, z: 14 }, health: mine.maxHealth, hasRamBumper: false }); // synthetic fixture
      mine.pos = { ...mine.pos, x: theirs.pos.x, z: theirs.pos.z - 30 };
      me(a).vehicleId = mine.id;
      const was = theirs.health;
      for (let t = 0; t < 4 && theirs.health === was; t += 0.1) room.tick(0.1, [[a, { throttle: 1 }]]);
      room.tick(0.5, [[a, { throttle: 1 }]]);
      const lost = was - theirs.health;
      expect(lost >= 4, `b's car should be dented, lost ${lost}`);
      expect(me(b).health < 100 && me(b).health >= FRIEND_CAR_HIT.driverFloor, `b is shaken, has ${me(b).health} HP`);
      expect(said(b, `${me(a).name} rammed your ${theirs.label}!`), 'b is told');
      const sent = room.sent.filter((m) => m.from === 'a' && m.msg.type === 'car_ram').length;
      expect(sent === 1, `one ram, not ${sent}`);
      expect(mine.health < mine.maxHealth && mine.maxHealth - mine.health < lost, `a's own car loses less (${mine.maxHealth - mine.health} vs ${lost})`);
    }),
  },
  {
    name: "friend's car damage (#750): a shot from too far or that misses the car, and a ram from across town, are refused",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const car = bInCar(b);
      room.tick(0.5);
      aimAt(room, a, car);
      const peer = b.sim.roomSync.peerId, shooter = a.sim.roomSync.peerId;
      const hear = (shot: object) => (b.sim as unknown as Hear).hearFriendShot(shooter, shot);
      const from = { ...me(a).pos, y: me(a).pos.y + 1.4 };
      const on = { ...car.pos, y: car.pos.y + 0.7 };
      hear({ gun: 'sidearm', suppressed: false, from: { ...from, z: from.z - 400 }, hits: [{ to: on, solid: false, peer, car: true }] }); // synthetic fixture
      hear({ gun: 'sidearm', suppressed: false, from, hits: [{ to: { ...on, x: on.x + 20 }, solid: false, peer, car: true }] }); // synthetic fixture
      hear({ gun: 'sidearm', suppressed: false, from, hits: [{ to: on, solid: false, peer: 'c', car: true }] });
      expect(car.health === car.maxHealth && me(b).health === 100, `forged shots do nothing (${car.health}/${car.maxHealth}, ${me(b).health} HP)`);
      // a is on foot: a ram needs a car, then one near b's and no faster than the two were going
      const callbacks = (b.sim.roomSync as unknown as { callbacks: { onCarRam(id: string, r: object): void } }).callbacks;
      const take = (r: object) => callbacks.onCarRam(shooter, r);
      take({ peer, speed: 10, at: on });
      const there = b.sim.roomSync.peers.get(shooter)!;
      Object.assign(there, { inVehicle: true, speed: 3, pos: { ...car.pos, x: car.pos.x + 300 } }); // synthetic fixture
      take({ peer, speed: 10, at: on });
      Object.assign(there, { pos: { ...car.pos, z: car.pos.z - 4 } });
      take({ peer, speed: 40, at: on });
      for (const speed of [NaN, null, 'fast', -5]) take({ peer, speed, at: on }); // tabs and a relay check nothing on the way
      expect(car.health === car.maxHealth, `forged rams do nothing (${car.health}/${car.maxHealth})`);
      take({ peer, speed: 6, at: on });
      expect(car.health < car.maxHealth, 'and a believable one counts');
    }),
  },
  {
    name: "friend's car damage (#750): the crew server passes on a car hit and a ram, and refuses broken ones",
    run: () => {
      const at = { ...STREET, y: 0 };
      const shot = validateClientMessage({ type: 'shot', shot: { gun: 'sidearm', suppressed: false, from: at, hits: [{ to: at, solid: false, peer: 'b', car: true }] } });
      expect(shot.ok && shot.msg.type === 'shot' && shot.msg.shot.hits[0].car === true, 'a hit on a car keeps saying so');
      const ram = { peer: 'b', speed: 12, at };
      const ok = validateClientMessage({ type: 'car_ram', ram });
      expect(ok.ok && ok.msg.type === 'car_ram' && ok.msg.ram.peer === 'b' && ok.msg.ram.speed === 12, 'a sound ram gets through');
      for (const bad of [undefined, null, 'b', { ...ram, peer: '<b>' }, { ...ram, peer: 7 }, { ...ram, speed: 0 }, { ...ram, speed: -3 }, { ...ram, speed: NaN },
        { ...ram, speed: 9999 }, { ...ram, at: null }, { ...ram, at: { x: 0, y: 0 } }, { ...ram, at: { x: 1e9, y: 0, z: 0 } }]) { // synthetic fixture
        const res = validateClientMessage({ type: 'car_ram', ram: bad });
        expect(!res.ok, `got through: ${JSON.stringify(bad)}`);
      }
    },
  },
];
