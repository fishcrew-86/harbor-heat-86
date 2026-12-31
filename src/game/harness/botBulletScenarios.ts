import { validateClientMessage } from '../../../server/validators';
import { GUNS } from '../data/gunConfig';
import { HARBOR_CITY } from '../data/harborCity';
import type { AgentState, Vec3, VehicleArchetypeId, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { CAR_BULLETS } from '../sim/carBullets';
import { driverAt, THROUGH_METAL } from '../sim/driverHit';
import { trafficKind } from '../sim/traffic';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { startTraffic } from './sharedTrafficScenarios';

/** Bullets of the police and the gangs hurt cars by the rule for every bullet, once, in the game that runs the car (#750). Ids sort by name, so `a` hosts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const PER = GUNS.sidearm.damage * CAR_BULLETS.share;
/** What an officer's bullet costs you, as before #750 */
const ON_YOU = 12;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const near = (a: number, b: number) => Math.abs(a - b) <= 0.011;
const still = { speed: 0, vel: { x: 0, y: 0, z: 0 } };
const own = (h: AgentHarness, id: string) => h.sim.vehicles.find((v) => v.id === id)!;
type Target = { pos: Vec3; yaw: number; archetype: VehicleArchetypeId };

function onFoot(h: AgentHarness): void {
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, ...still });
  me(h).vehicleId = null;
}

/** One of `h`'s own cars, in the street, with nobody in it or `h` at the wheel */
function staged(h: AgentHarness, id: string, kind: VehicleArchetypeId, driven = false): VehicleState {
  const car = own(h, id), { maxHealth } = VEHICLE_ARCHETYPES[kind];
  for (const a of h.sim.agents) if (a.vehicleId === id) a.vehicleId = null;
  Object.assign(car, { archetype: kind, health: maxHealth, maxHealth, disabled: false, driverId: driven ? me(h).id : null, pos: { x: STREET.x, y: STREET.baseY, z: STREET.z - 14 }, yaw: 0, ...still }); // synthetic fixture
  if (driven) me(h).vehicleId = id;
  return car;
}

/** An officer (or a gang member) of `h`'s who stands where a scenario puts them */
function shooter(h: AgentHarness, gang = false): AgentState {
  const bot = h.sim.agents.find((a) => a.isBot && !a.isFleetDriver && a.vehicleId && (gang ? a.gang : a.isPolice))!;
  own(h, bot.vehicleId!).driverId = null;
  bot.vehicleId = null;
  return bot;
}

/** `bot` fires across the car at `h`, who stands on the far side unless in a seat, until `n` bullets have struck a car. Returns how many struck `h`. */
function fire(room: CoopRoom, h: AgentHarness, bot: AgentState, car: () => Target, n = 1): number {
  let hits = 0, onYou = 0;
  for (let i = 0; i < n * 6 && hits < n; i++) {
    const { pos, yaw, archetype } = car(), out = VEHICLE_ARCHETYPES[archetype].width / 2 + 2.5;
    const side = { x: Math.cos(yaw) * out, z: -Math.sin(yaw) * out };
    Object.assign(bot, { pos: { x: pos.x + side.x, y: pos.y, z: pos.z + side.z }, vel: { x: 0, y: 0, z: 0 } });
    if (!me(h).vehicleId) Object.assign(me(h), { pos: { x: pos.x - side.x, y: pos.y, z: pos.z - side.z }, vel: { x: 0, y: 0, z: 0 } });
    if (!i) room.tick(0.3); // the others hear where `h` stands
    me(h).health = 100;
    room.click(h, (sim) => sim['crewShot'](bot, me(h), ON_YOU));
    const { hit } = h.sim.shotEvents.at(-1)!;
    if (me(h).health < 100) onYou++;
    if (hit === 'vehicle') hits++;
    room.tick(0.3);
  }
  expect(hits === n, `only ${hits} of ${n} bullets struck a car`);
  return onYou;
}

const carsOf = (h: AgentHarness) => h.sim.traffic!.cars;
const trafficHealth = (h: AgentHarness, id: number) => carsOf(h).find((c) => c.id === id)!.health ?? VEHICLE_ARCHETYPES[trafficKind(id)].maxHealth;

export const botBulletScenarios: { name: string; run: () => void }[] = [
  {
    name: 'bot bullets (#750): a cop at Heat 3 shoots at you in your car: it stops, you are hurt at the wheel, and at 0 health you are Busted',
    run: coop('server', (room) => {
      const a = room.join('a'), sim = a.sim;
      const car = staged(a, 'spawn_player_sedan', 'sedan', true);
      const post = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_police_1')!, f = { x: Math.sin(post.yaw ?? 0), z: Math.cos(post.yaw ?? 0) };
      Object.assign(car, { pos: { x: post.x + f.x * 11, y: post.baseY, z: post.z + f.z * 11 }, yaw: (post.yaw ?? 0) + Math.PI / 2 }); // synthetic fixture
      const cop = sim.agents.find((c) => c.isPolice && c.vehicleId)!, cruiser = own(a, cop.vehicleId!);
      for (const o of sim.agents) if (o !== cop && o.isBot && !o.isFleetDriver) o.alive = false;
      Object.assign(cruiser, { pos: { x: post.x, y: post.baseY, z: post.z }, yaw: post.yaw ?? 0, ...still });
      const lost: number[] = [];
      for (let t = 0; t < 30 && !car.disabled; t += 0.1) {
        sim.career.heat = 3;
        me(a).health = 100;
        room.tick(0.1);
        if (me(a).health < 100) lost.push(100 - me(a).health);
      }
      expect(car.disabled && car.health === 0, `the cop should shoot the car to a stop, it has ${car.health}`);
      expect(lost.length > 2 && lost.every((hp) => near(hp, ON_YOU) || near(hp, ON_YOU * THROUGH_METAL)), `each bullet that reaches you costs ${ON_YOU}, or ${ON_YOU * THROUGH_METAL} through metal: ${lost.join()}`);
      expect(me(a).vehicleId === car.id, 'you are still at the wheel');
      const from = { ...car.pos };
      room.tick(1, [[a, { throttle: 1 }]]);
      expect(Math.hypot(car.pos.x - from.x, car.pos.z - from.z) < 0.3, 'and it drives no more');
      me(a).health = 1;
      sim.career.heat = 3;
      const busted = () => sim.sandbox.eventLog.filter((e) => e.text.includes('BUSTED')).length, before = busted();
      for (let i = 0; i < 20 && busted() === before; i++) sim['crewShot'](cop, me(a), ON_YOU);
      expect(busted() === before + 1 && me(a).health === 100, `at 0 health you are Busted, once: ${busted() - before}, ${me(a).health} HP`);
      room.recount(a); // the cop on foot carries a pistol
    }),
  },
  ...(['coupe', 'boat', 'plane'] as const).map((kind) => ({
    name: `bot bullets (#750): as many police or gang bullets stop your ${kind} as your own pistol's would`,
    run: coop('server', (room) => {
      const a = room.join('a');
      const want = Math.ceil(VEHICLE_ARCHETYPES[kind].maxHealth / PER);
      for (const gang of [false, true]) {
        const car = staged(a, 'spawn_player_sedan', kind), bot = shooter(a, gang), at = { ...car.pos };
        onFoot(a);
        const hold = () => Object.assign(car, { pos: { ...at }, yaw: 0, ...still });
        fire(room, a, bot, hold, want - 1);
        expect(!car.disabled && near(car.health, car.maxHealth - (want - 1) * PER), `${want - 1} hits should leave ${car.maxHealth - (want - 1) * PER}, it has ${car.health}`);
        fire(room, a, bot, hold);
        expect(car.disabled, `hit ${want} stops it`);
      }
    }),
  })),
  ...(['server', 'relay'] as const).map((link) => ({
    name: `bot bullets (#750): the host's police hit a car a friend drives: it counts once, in the friend's game, and everyone and a late joiner see it (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      onFoot(a);
      const car = staged(b, 'spawn_player_sedan', 'sedan', true), bot = shooter(a);
      me(b).health = 100;
      room.tick(0.6);
      const seen = (h: AgentHarness) => h.sim.roomSync.peers.get('b')?.car?.health;
      fire(room, a, bot, () => car, 2);
      room.tick(0.5);
      expect(near(car.health, car.maxHealth - 2 * PER), `two hits cost it ${2 * PER}, it has ${car.health} of ${car.maxHealth}`);
      expect(me(b).health === 100, `they are after a: b at the wheel loses nothing, has ${me(b).health}`);
      // but one that finds b on its way hurts them, and never knocks them out
      const seat = () => ({ ...car, pos: { ...car.pos, z: driverAt(car).z } }); // its yaw is 0
      car.health = car.maxHealth;
      fire(room, a, bot, seat);
      room.tick(0.5);
      expect(near(me(b).health, 100 - ON_YOU * THROUGH_METAL) || near(me(b).health, 100 - ON_YOU), `b is hit at the wheel, has ${me(b).health}`);
      me(b).health = 11;
      fire(room, a, bot, seat);
      room.tick(0.5);
      expect(near(me(b).health, 10), `b is left with 10 HP, has ${me(b).health}`);
      car.health = car.maxHealth - 2 * PER;
      // left standing it is still b's, and still takes them
      onFoot(b);
      me(b).pos.x -= 9;
      room.tick(0.6);
      fire(room, a, bot, () => car);
      const c = room.join('c', { delayMs: 60 });
      onFoot(c);
      room.tick(0.8);
      const left = car.maxHealth - 3 * PER;
      expect(near(car.health, left), `and a third when it is left standing: ${car.health}`);
      for (const h of [a, c]) expect(near(h.sim.friendCars.cars.find((v) => v.ownerId === 'b')?.health ?? -1, left), `${room.player(h).name} should have it at ${left}, not ${seen(h)}`);
    }),
  })),
  {
    name: "bot bullets (#750): riding in a friend's car, the bullets after you hurt their car and neither of you, also at speed",
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      onFoot(a);
      const car = staged(b, 'spawn_player_sedan', 'coupe', true), bot = shooter(a);
      me(b).health = 100;
      Object.assign(me(a), { pos: { ...car.pos, x: car.pos.x + 2.2 } });
      room.tick(0.6);
      a.press('enter_exit');
      room.tick(0.4);
      expect(a.sim.rideAlong.ride?.driverId === 'b', 'a rides with b');
      expect(fire(room, a, bot, () => a.sim.rideAlong.car!, 2) === 0, 'a passenger is not hurt, as before');
      room.tick(0.3);
      expect(near(car.health, car.maxHealth - 2 * PER) && me(b).health === 100, `the coupe takes both (${car.health}) and b none (${me(b).health})`);
      // 30 m/s, and the news is a while on its way
      room.player(a).delayMs = room.player(b).delayMs = 120;
      const drive = (steps: number) => { for (let i = 0; i < steps; i++) { Object.assign(car, { yaw: 0, speed: 30, vel: { x: 0, y: 0, z: 30 } }); room.tick(1 / 60); } }; // synthetic fixture
      Object.assign(car, { pos: { ...car.pos, z: car.pos.z - 40 } });
      drive(45);
      const was = car.health, ride = a.sim.rideAlong.car!;
      Object.assign(bot, { pos: { ...ride.pos, x: ride.pos.x + 4 } });
      room.click(a, (sim) => sim['crewShot'](bot, me(a), ON_YOU));
      expect(a.sim.shotEvents.at(-1)!.hit === 'vehicle', 'the bullet strikes the coupe');
      drive(30);
      expect(near(car.health, was - PER), `one that hits it at 30 m/s counts too: ${was} to ${car.health}`);
    }),
  },
  {
    name: "bot bullets (#750): with a friend riding in your car, a bullet costs the car and you at the wheel, not your friend, who sees the damage",
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      const car = staged(a, 'spawn_player_sedan', 'coupe', true), bot = shooter(a);
      onFoot(b);
      Object.assign(me(b), { health: 100, pos: { ...car.pos, x: car.pos.x + 2.2 } });
      room.tick(0.6);
      b.press('enter_exit');
      room.tick(0.4);
      expect(b.sim.rideAlong.ride?.driverId === 'a', 'b rides with a');
      const onYou = fire(room, a, bot, () => car, 2);
      expect(onYou > 0, `a at the wheel should be hurt, by ${onYou} of 2`);
      room.tick(0.4);
      expect(near(car.health, car.maxHealth - 2 * PER) && near(b.sim.rideAlong.car!.health, car.health), `both have it at ${car.maxHealth - 2 * PER}: a ${car.health}, b ${b.sim.rideAlong.car!.health}`);
      expect(me(b).health === 100, `b loses nothing, has ${me(b).health}`);
    }),
  },
  ...([true, false] as const).map((hostRuns) => ({
    name: `bot bullets (#750): traffic stops them and is as hurt in every game when ${hostRuns ? 'the host' : 'a guest'} runs it, and for who joins later`,
    run: coop('server', (room) => {
      const first = room.join(hostRuns ? 'a' : 'b', { delayMs: 60 });
      startTraffic(first);
      onFoot(first);
      room.tick(4);
      const second = room.join(hostRuns ? 'b' : 'a', { delayMs: 60 });
      startTraffic(second);
      onFoot(second);
      room.tick(1);
      const a = hostRuns ? first : second, b = hostRuns ? second : first;
      expect(a.sim.roomSync.isHost && a.sim.sharedTraffic.leader === (hostRuns ? null : 'b'), 'a hosts, and the traffic is the older one');
      const bot = shooter(a), id = carsOf(first).find((c) => trafficKind(c.id) === 'pickup')!.id, { maxHealth } = VEHICLE_ARCHETYPES.pickup;
      const real = carsOf(first).find((c) => c.id === id)!;
      real.halt = 1000;
      room.tick(1.5);
      const hit = fire(room, a, bot, () => ({ ...carsOf(a).find((c) => c.id === id)!, archetype: 'pickup' }), 2);
      expect(hit === 0, 'you are behind it');
      const c = room.join('c', { delayMs: 60 });
      startTraffic(c);
      room.tick(1.5);
      for (const h of [a, b, c]) expect(near(trafficHealth(h, id), maxHealth - 2 * PER), `${room.player(h).name} should have it at ${maxHealth - 2 * PER}, has ${trafficHealth(h, id)}`);
    }),
  })),
  {
    name: 'bot bullets (#750): a car parked in town that belongs to nobody is as hurt in every game, and for who joins later',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 }), id = 'parked_docks_pickup';
      onFoot(a);
      onFoot(b);
      fire(room, a, shooter(a), () => own(a, id), 2);
      const c = room.join('c', { delayMs: 60 });
      room.tick(0.8);
      const left = own(a, id).maxHealth - 2 * PER;
      for (const h of [a, b, c]) expect(near(own(h, id).health, left), `${room.player(h).name} should have it at ${left}, has ${own(h, id).health}`);
    }),
  },
  {
    name: "bot bullets (#750): one that hits a cruiser chasing a friend hurts the cruiser in the friend's game, not its officer",
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      onFoot(a);
      onFoot(b);
      const cop = b.sim.agents.find((o) => o.isPolice && o.vehicleId)!, cruiser = own(b, cop.vehicleId!);
      b.cheatHeat(3);
      const hold = () => { Object.assign(cruiser, { pos: { x: STREET.x, y: STREET.baseY, z: STREET.z - 14 }, yaw: 0, sirenActive: true, ...still }); room.tick(1 / 60); };
      Object.assign(me(b), { pos: { x: STREET.x, y: STREET.baseY, z: STREET.z - 44 } });
      const bot = shooter(a), seen = () => a.sim.friendCruisers.cars.find((v) => v.id.endsWith(`_${cruiser.id}`));
      for (let i = 0; i < 60; i++) hold();
      expect(seen(), "a sees b's cruiser");
      const was = cruiser.health, health = cop.health;
      fire(room, a, bot, () => { hold(); return seen()!; });
      for (let i = 0; i < 20; i++) hold();
      expect(near(cruiser.health, was - PER), `one hit costs it ${PER}: ${was} to ${cruiser.health}`);
      expect(cop.health === health && !b.sim.shotEvents.some((e) => e.killed), 'and its officer nothing');
    }),
  },
  ...(['a', 'b'] as const).map((owner) => ({
    name: `bot bullets (#750): the host's police hurt the cruiser of ${owner === 'a' ? "the host's own" : "a friend's"} raid once, and shot out on the way there its officers walk on to the safe`,
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 }), h = owner === 'a' ? a : b;
      [a, b].forEach(onFoot);
      room.click(h, () => h.cheatFrontRaid('front_laundromat', 5000));
      room.recount(h);
      room.tick(0.5);
      const stage = () => h.sim.career.activeRaid?.stage, real = own(h, h.sim.frontRaid.carId!), officers = h.sim.frontRaid.officerIds.map((id) => h.sim.agents.find((o) => o.id === id)!);
      const { buildingId } = h.sim.city.frontBusinesses.find((f) => f.id === 'front_laundromat')!;
      const curb = h.sim.city.sites.find((s) => s.id === buildingId)!.nodes.raid_curb!;
      const seen = () => (h === a ? real : a.sim.friendCruisers.cars.find((v) => v.id === `cop_b_${real.id}`)!);
      // held still where the forecourt meets the street, short of the curb
      const spot = { ...curb.approach!.via![0], y: curb.baseY };
      const hold = () => { if (!real.disabled) Object.assign(real, { pos: { ...spot }, yaw: curb.yaw, ...still }); };
      for (let i = 0; i < 30; i++) { hold(); room.tick(1 / 60); }
      expect(stage() === 'coming' && officers.every((o) => o.vehicleId === real.id), 'they are on their way');
      const bot = shooter(a), was = real.health;
      const target = () => { hold(); room.tick(1 / 60); return seen(); };
      fire(room, a, bot, target);
      expect(near(real.health, was - PER), `one hit costs it ${PER}: ${was} to ${real.health}`);
      expect(officers.every((o) => o.health === 100), 'and the officers in it nothing');
      real.health = PER / 2;
      room.tick(0.3);
      fire(room, a, bot, target);
      expect(real.disabled, 'the last one stops it');
      bot.alive = false; // done shooting
      for (const p of [a, b]) p.cheatTeleport(STREET.x, STREET.z, STREET.baseY);
      for (let t = 0; t < 60 && stage() !== 'at_safe'; t++) room.tick(1);
      expect(stage() === 'at_safe', `its officers should still reach the safe: ${stage()}`);
      for (const p of [a, b]) room.recount(p);
    }),
  })),
  {
    name: "bot bullets (#750): the Gem Exchange's officers hurt a car that stands in their way too",
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      onFoot(a);
      onFoot(b);
      const car = staged(b, 'spawn_player_sedan', 'sedan', true);
      room.tick(0.6);
      const at = (x: number) => ({ x: car.pos.x + x, y: car.pos.y + 1.2, z: car.pos.z });
      me(a).pos = { ...car.pos, x: car.pos.x - 5 };
      const shot = { shooterId: 'gem_officer_1', kind: 'shot', from: at(5), to: at(-5), hit: 'none', targetId: null, killed: false, gun: 'sidearm', suppressed: false } as const;
      // every game plays the same shot; only the host's counts
      for (const h of [a, b]) room.click(h, (sim) => sim['robbery']['w'].shot(shot));
      room.tick(0.5);
      expect(near(car.health, car.maxHealth - PER), `the one bullet costs b's sedan ${PER} once: ${car.health} of ${car.maxHealth}`);
    }),
  },
  {
    name: 'bot bullets (#750): the crew server keeps sound news of them and drops the rest, and forged ones hurt nothing',
    run: coop('relay', (room) => {
      const at = { x: STREET.x, y: STREET.baseY, z: STREET.z };
      const ok = (extra: object) => validateClientMessage({ type: 'bot_bullet', bullet: { from: at, to: at, ...extra } }).ok;
      for (const good of [{ peer: 'b' }, { peer: 'b', cop: 'spawn_police_1' }, { traffic: 3 }]) expect(ok(good), `refused: ${JSON.stringify(good)}`);
      for (const bad of [{}, { peer: 7 }, { peer: 'b', traffic: 3 }, { cop: 'spawn_police_1' }, { cop: 'spawn_police_1', traffic: 3 }, { peer: 'b', cop: '<b>' }, { traffic: -1 }, { traffic: 1.5 }, { traffic: 1e9 }, { peer: 'b', to: null }, { peer: 'b', from: { x: NaN, y: 0, z: 0 } }]) {
        expect(!ok(bad), `got through: ${JSON.stringify(bad)}`);
      }
      const a = room.join('a'), b = room.join('b');
      startTraffic(a, b);
      onFoot(a);
      const car = staged(a, 'spawn_player_sedan', 'sedan', true), lead = carsOf(a)[0];
      onFoot(b);
      Object.assign(me(b), { pos: { ...car.pos, x: car.pos.x + 8 } });
      room.tick(1);
      const send = (bullet: object) => { room.click(b, (sim) => sim.roomSync.sendBotBullet(bullet as never)); room.tick(0.1); };
      const on = { ...car.pos, y: car.pos.y + 0.8 }, from = { ...on, x: on.x + 6 }, police = own(a, 'spawn_police_1'), was = police.health;
      for (const bad of [
        { from: { ...on, x: on.x + 60 }, to: on, peer: 'a' }, { from, to: { ...on, x: on.x + 12 }, peer: 'a' }, { from, to: on, peer: 'c' }, { from, to: on }, { from: null, to: on, peer: 'a' },
        { from, to: { ...on, y: NaN }, peer: 'a' }, { from, to: { ...lead.pos, y: 0.7 }, traffic: 9999 }, { from: { ...lead.pos, x: lead.pos.x + 900 }, to: { ...lead.pos, y: 0.7 }, traffic: lead.id },
        { from, to: police.pos, peer: 'a', cop: police.id }, { from, to: on, peer: 'a', cop: car.id },
      ]) send(bad);
      expect(car.health === car.maxHealth && lead.health === undefined && police.health === was, `forged bullets do nothing: ${car.health}, ${lead.health}, ${police.health}`);
      send({ from, to: on, peer: 'a' });
      expect(near(car.health, car.maxHealth - PER), `a sound one counts: ${car.health}`);
    }),
  },
];
