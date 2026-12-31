import { driverAt, THROUGH_METAL } from '../sim/driverHit';
import type { CopHitWire } from '../../../server/types';
import { validateClientMessage } from '../../../server/validators';
import { GUNS } from '../data/gunConfig';
import type { AgentState, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { FRIEND_COP } from '../sim/friendCruisers';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { startTraffic } from './sharedTrafficScenarios';

/** The police chasing a friend are solid in your game, and what you do to them counts in theirs (#763). */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness) => h.sim.getLocalAgent();
/** The stand-in `h` has for the friend's cruiser `id` */
const standIn = (h: AgentHarness, id: string) => h.sim.friendCruisers.cars.find((v) => v.id.endsWith(`_${id}`));
const hits = (room: CoopRoom) => room.sent.filter((s) => s.msg.type === 'cop_hit').map((s) => s.msg.hit as CopHitWire);

/** Out of the Outskirts, where no police come: beside the police station's own parking */
function downtown(h: AgentHarness, dx: number): void {
  const at = h.sim.city.spawns.find((s) => s.archetype === 'police')!;
  h.cheatTeleport(at.x + dx, at.z, at.baseY);
}

function outOfCar(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0 });
  me(h).vehicleId = null;
}

/** `a` is chased by a cruiser whose officer has got out on foot, so it stands still beside them (#461) */
function parkedChase(room: CoopRoom, a: AgentHarness): VehicleState {
  outOfCar(a);
  downtown(a, 60);
  const cop = a.sim.agents.find((c) => c.isPolice && c.vehicleId)!;
  const car = a.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
  Object.assign(car, { pos: { ...me(a).pos, x: me(a).pos.x + 10 }, yaw: 0, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  a.cheatHeat(4);
  for (let i = 0; i < 40 && (cop.vehicleId || car.driverId); i++) room.tick(0.05);
  expect(!car.driverId, 'the officer should get out');
  room.tick(0.5);
  return car;
}

/** `h` at the wheel of their own car, pointed at `target` from `back` metres behind it (along +z) */
function aimCar(h: AgentHarness, target: VehicleState, back: number, speed: number): VehicleState {
  const car = h.sim.vehicles.find((v) => v.ownerId === me(h).id && v.archetype === 'sedan') ?? h.sim.getLocalVehicle()!;
  for (const v of h.sim.vehicles) if (v.driverId === me(h).id && v !== car) v.driverId = null;
  Object.assign(car, {
    driverId: me(h).id, pos: { ...target.pos, z: target.pos.z - back }, yaw: 0, pitch: 0, roll: 0,
    speed, vel: { x: 0, y: 0, z: speed }, disabled: false, health: car.maxHealth,
  });
  me(h).vehicleId = car.id;
  me(h).pos = { ...car.pos };
  return car;
}

/** On foot, masked, with a loaded pistol, looking at `target`'s middle */
function aimGun(room: CoopRoom, h: AgentHarness, target: () => VehicleState | undefined, side: number, atDriver = false): void {
  outOfCar(h);
  const t = target()!;
  h.cheatTeleport(t.pos.x + side, t.pos.z, t.pos.y);
  const agent = me(h);
  agent.masked = true;
  agent.activeSlot = 0;
  let gun = h.sim.items.find((i) => i.id === agent.slots[0] && i.kind === 'sidearm');
  if (!gun) {
    agent.slots = [null, null, null];
    gun = createItem('sidearm', agent.pos);
    h.sim.items.push(gun);
    giveItemToAgent(agent, gun);
  }
  gun.ammo = GUNS.sidearm.magazine;
  room.tick(0.3);
  const now = target()!;
  const at = atDriver ? driverAt(now) : { ...now.pos, y: now.pos.y + 0.8 };
  const dx = at.x - agent.pos.x, dz = at.z - agent.pos.z;
  agent.yaw = Math.atan2(dx, dz);
  agent.pitch = Math.atan2(at.y - (agent.pos.y + 1.55), Math.hypot(dx, dz));
}

export const friendCruiserScenarios: { name: string; run: () => void }[] = [
  {
    name: "friend's police (#763): your car hits a friend's chasing cruiser instead of driving through it, and the ram counts in their game",
    run: coop('server', (room) => {
      const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const real = parkedChase(room, a);
      const seen = standIn(b, real.id);
      expect(seen && seen.driverId === FRIEND_COP && Math.hypot(seen.pos.x - real.pos.x, seen.pos.z - real.pos.z) < 0.5, 'b should have it, solid, where a has it');
      expect(!b.sim.vehicles.includes(seen), 'it is not one of b\'s own');
      const health = real.health, wasZ = real.pos.z;
      a.sim.getLocalAgent().pos.x -= 6; // a stays clear of the car that comes
      const car = aimCar(b, seen, 9, 16);
      const half = (VEHICLE_ARCHETYPES[car.archetype].length + VEHICLE_ARCHETYPES.police.length) / 2;
      room.tick(0.6, [[b, { throttle: 1 }]]);
      expect(car.pos.z < seen.pos.z - half + 0.4, `b's car should stop at it, is ${(car.pos.z - seen.pos.z).toFixed(2)} m from its middle`);
      expect(car.health < car.maxHealth, 'and feel the ram');
      const [ram, ...more] = hits(room);
      expect(ram && !more.length && ram.kind === 'ram' && ram.owner === 'a' && ram.car === real.id && ram.damage > 0 && ram.dv.z > 0, `b reports one ram, sent ${JSON.stringify(hits(room))}`);
      expect(Math.abs(real.health - (health - ram.damage)) < 0.01, `a's cruiser should lose ${ram.damage}, has ${real.health} of ${health}`);
      expect(real.impactFlash > 0 || real.pos.z > wasZ, 'and be shoved forward in a\'s game');
      // and the others see the cruiser where a's game puts it now
      room.tick(0.5);
      for (const h of [b, c]) {
        const now = standIn(h, real.id);
        expect(now && Math.hypot(now.pos.x - real.pos.x, now.pos.z - real.pos.z) < 1, `${room.player(h).name} should see it where a has it`);
      }
      // one wrecked by friends smokes for all, and stays in sight a while
      real.health = 5;
      aimCar(b, standIn(b, real.id)!, 9, 16);
      room.tick(0.8, [[b, { throttle: 1 }]]);
      expect(real.disabled, `a's cruiser should be wrecked, has ${real.health}`);
      for (const h of [b, c]) {
        const now = standIn(h, real.id);
        expect(now && now.health < now.maxHealth * 0.45 && !now.sirenActive, `${room.player(h).name} should see the wreck smoke`);
      }
      expect(a.sim.career.heat > 0, 'a is still wanted');
      room.recount(a); // the officer on foot carries a pistol
      room.recount(b);
    }),
  },
  {
    name: "friend's police (#763): a chasing cruiser that runs into your stopped car hurts it once, spoils your freight and is no running from a police stop",
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 100 }));
      room.tick(0.5);
      const real = parkedChase(room, a);
      const car = aimCar(b, standIn(b, real.id)!, 14, 0);
      const pallet = createItem('freight_pallet', car.pos);
      pallet.freightIntegrity = 100;
      b.sim.items.push(pallet);
      car.trunkSlots.push(pallet.id);
      b.sim.career.heat = 0;
      b.sim.policeStop = { carId: car.id, anchor: { ...car.pos }, pullOverSec: 4, progress: 0, rate: 0 };
      // the cruiser comes at b's car, as fast as it is told to until it hits
      let was = car.health;
      const losses: number[] = [];
      for (let i = 0; i < 100; i++) {
        if (!losses.length) Object.assign(real, { speed: -18, yaw: 0, vel: { x: 0, y: 0, z: -18 } }); // synthetic fixture
        room.tick(1 / 60);
        if (car.health < was) losses.push(was - car.health);
        was = car.health;
      }
      expect(losses.length === 1, `one crash should hurt b's car once, not ${losses.map((n) => n.toFixed(1)).join(' + ')}`);
      expect(pallet.freightIntegrity! < 100, 'the freight in it takes the crash too');
      room.tick(0.5);
      expect(b.sim.policeStop && b.sim.career.heat === 0, 'pushed by the crash, b did not flee the stop');
      room.recount(a);
      room.recount(b);
    }),
  },
  {
    name: "friend's police (#763): the town's traffic goes round a cruiser that is after a friend, or stops, instead of driving through it",
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      startTraffic(a, b);
      b.sim.sharedTraffic.age = 100;
      room.tick(0.5);
      expect(a.sim.sharedTraffic.leader === 'b', "b's game runs the traffic");
      const real = parkedChase(room, a);
      // a's cruiser stands across the lane, 22 m on from a car that is on its way
      const cars = b.sim.traffic!.cars;
      const coming = () => cars.find((c) => c.speed > 5 && !c.change && c.path.length - c.s > 45);
      for (let i = 0; i < 100 && !coming(); i++) room.tick(0.1);
      const car = coming();
      expect(car, 'a car on its way down a street');
      const at = { x: car.pos.x + Math.sin(car.yaw) * 22, y: car.pos.y, z: car.pos.z + Math.cos(car.yaw) * 22 };
      // how much of the two cars' lengths and widths ever share the same ground
      const yaw = car.yaw, police = VEHICLE_ARCHETYPES.police;
      let inside = 0, passed = false;
      for (let i = 0; i < 80; i++) {
        Object.assign(real, { pos: { ...at }, yaw, speed: 0, vel: { x: 0, y: 0, z: 0 }, sirenActive: true });
        room.tick(0.05);
        const dx = car.pos.x - at.x, dz = car.pos.z - at.z;
        const along = dx * Math.sin(yaw) + dz * Math.cos(yaw), across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        if (Math.abs(along) < police.length) inside = Math.max(inside, police.width - Math.abs(across));
        passed ||= along > -12;
      }
      expect(standIn(b, real.id), 'b still sees the cruiser');
      expect(passed, 'the car should have come up to the cruiser');
      expect(inside <= 0, `the car should go round the cruiser or stop, but was ${inside.toFixed(1)} m inside it`);
      room.recount(a); // the officer on foot carries a pistol
    }),
  },
  {
    name: "friend's police (#763): a cruiser the chased friend drives off in is their car, not one of the police after them",
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      const real = parkedChase(room, a);
      expect(standIn(b, real.id), 'b should see the cruiser');
      Object.assign(real, { driverId: me(a).id });
      me(a).vehicleId = real.id;
      room.tick(0.5);
      expect(!standIn(b, real.id), 'b should see a in it, not a second cruiser on top');
      const { health } = real;
      b.cheatTeleport(real.pos.x - 6, real.pos.z, real.pos.y);
      room.tick(0.3);
      b.sim.roomSync.sendCopHit({ owner: 'a', car: real.id, kind: 'ram', damage: 10, at: { ...real.pos }, dv: { x: 0, y: 0, z: 2 } }); // synthetic fixture
      room.tick(0.2);
      expect(real.health === health, 'nor can b ram it as one');
      room.recount(a); // the officer on foot carries a pistol
    }),
  },
  {
    name: "friend's police (#763): your bullets stop at a friend's chasing cruiser and hurt the officer at the wheel in their game",
    run: coop('server', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 40 }));
      room.tick(0.5);
      outOfCar(a);
      downtown(a, 60);
      a.cheatHeat(4);
      let real: VehicleState | undefined, officer: AgentState | undefined;
      for (let i = 0; i < 60 && !real; i++) {
        room.tick(0.1);
        real = a.sim.vehicles.find((v) => v.sirenActive && standIn(b, v.id) && a.sim.agents.some((p) => p.isPolice && p.alive && p.id === v.driverId));
      }
      expect(real, 'a cruiser with its officer at the wheel should be after a');
      officer = a.sim.agents.find((p) => p.id === real!.driverId)!;
      // still, so the aim holds: the chase itself is not what is tested
      const hold = { ...real.pos };
      const still = () => Object.assign(real!, { pos: { ...hold }, speed: 0, vel: { x: 0, y: 0, z: 0 } });
      still();
      room.tick(0.3);
      still();
      const health = officer.health, sent = hits(room).length;
      aimGun(room, b, () => standIn(b, real!.id), 8);
      still();
      b.press('fire');
      room.tick(0.05);
      still();
      room.tick(0.3);
      const shot = b.sim.shotEvents.at(-1)!;
      expect(shot.kind === 'shot' && shot.hit === 'vehicle' && shot.targetId === standIn(b, real.id)?.id, `b's bullet should stop at the cruiser, hit ${shot.hit} ${shot.targetId}`);
      const told = hits(room).slice(sent);
      expect(told.length === 1 && told[0].kind === 'shot' && told[0].damage === GUNS.sidearm.damage && told[0].driver === GUNS.sidearm.damage * THROUGH_METAL && told[0].owner === 'a', JSON.stringify(told));
      expect(officer.health === health - GUNS.sidearm.damage * THROUGH_METAL, `through the door the officer in a's game should lose ${GUNS.sidearm.damage * THROUGH_METAL}, has ${officer.health} of ${health}`);
      expect(me(b).health === 100 || me(b).health > 0, 'b is fine');
      // until the officer is down
      for (let i = 0; i < 6 && officer.alive; i++) {
        aimGun(room, b, () => standIn(b, real!.id), 8, true);
        still();
        b.press('fire');
        room.tick(0.4);
        still();
      }
      expect(!officer.alive && real.driverId !== officer.id, 'the officer should be down in a\'s game');
      room.tick(0.5);
      expect(standIn(b, real.id), 'b still sees the cruiser for a while');
      room.recount(a);
      room.recount(b);
    }),
  },
  {
    name: "friend's police (#763): the server and the owner's game refuse hits that make no sense",
    run: coop('relay', (room) => {
      const [a, b] = ['a', 'b'].map((n) => room.join(n));
      room.tick(0.5);
      a.sim['crewShot'] = () => {}; // the officer holds fire: his bullets hurt cars too (#750)
      const real = parkedChase(room, a);
      const at = { ...real.pos }, good: CopHitWire = { owner: 'a', car: real.id, kind: 'ram', damage: 10, at, dv: { x: 0, y: 0, z: 2 } }; // synthetic fixture
      const ok = (hit: unknown) => validateClientMessage({ type: 'cop_hit', hit }).ok;
      expect(ok(good) && ok({ ...good, kind: 'shot' }), 'a plain one is fine');
      const bad: unknown[] = [null, 7, 'x', { ...good, owner: '<b>' }, { ...good, owner: 5 }, { ...good, car: '' }, { ...good, kind: 'nuke' },
        { ...good, damage: -1 }, { ...good, damage: 1e6 }, { ...good, damage: Number.NaN }, { ...good, at: null }, { ...good, at: { ...at, x: Number.POSITIVE_INFINITY } },
        { ...good, at: { ...at, x: 1e9 } }, { ...good, dv: { x: 999, y: 0, z: 0 } }, { ...good, dv: 'fast' }]; // synthetic fixture
      for (const hit of bad) expect(!ok(hit), `the server let through ${JSON.stringify(hit)}`);

      // a relay passes on anything: a's game itself leaves out what isn't one of its cruisers, near it and near b
      b.cheatTeleport(at.x - 6, at.z, at.y);
      room.tick(0.3);
      const health = real.health;
      const nope: unknown[] = [...bad.slice(0, 3), { ...good, at: null }, { ...good, dv: null }, { ...good, owner: 'b' }, { ...good, car: 'spawn_police_99' }, { ...good, car: a.sim.vehicles.find((v) => v.ownerId === me(a).id)!.id },
        { ...good, at: { ...at, x: at.x + 40 } }, { ...good, damage: Number.NaN }, { ...good, kind: 'nuke' }];
      for (const hit of nope) {
        b.sim.roomSync.sendCopHit(hit as CopHitWire);
        room.tick(0.1);
        expect(real.health === health && !real.disabled, `a applied ${JSON.stringify(hit)}`);
      }
      b.cheatTeleport(at.x - 60, at.z, at.y);
      room.tick(0.3);
      b.sim.roomSync.sendCopHit(good);
      room.tick(0.1);
      expect(real.health === health, 'a ram from 60 m away is no ram');
      b.cheatTeleport(at.x - 6, at.z, at.y);
      room.tick(0.3);
      b.sim.roomSync.sendCopHit(good);
      room.tick(0.1);
      expect(real.health === health - 10, `and the plain one still counts: ${real.health} of ${health}`);
      room.recount(a); // the officer on foot carries a pistol
    }),
  },
];
