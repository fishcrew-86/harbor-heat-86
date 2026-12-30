import * as THREE from 'three';
import { validateClientMessage } from '../../../server/validators';
import { HEAT } from '../data/heatRules';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { AgentState } from '../data/types';
import { createHeatLadderVisuals } from '../render/heatLadderVisuals';
import { BleedOut, CRITICAL, endOf, friendCritical, type CriticalCause, type CriticalInjury } from '../sim/critical';
import { HELP_UP } from '../sim/helpUp';
import { HOSPITAL_BILL } from '../sim/hospital';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { underCover } from '../sim/policeHelicopter';
import type { Roadblock } from '../sim/policeResponse';
import { RESUME_WITHIN_MS, SavedSession } from '../sim/savedSession';
import { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';
import { withSavedCareer } from './saveFixture';

/** Critically injured at 0 health, and the four ways it ends (#47, ADR-032) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const me = (h: AgentHarness): AgentState => h.sim.getLocalAgent();
const events = (h: AgentHarness) => h.sim.sandbox.eventLog.map((e) => e.text);
const hospital = (h: AgentHarness) => resolveCityPlacementVec3(h.sim.city, 'hospital_dropoff');
const atHospital = (h: AgentHarness) => Math.hypot(me(h).pos.x - hospital(h).x, me(h).pos.z - hospital(h).z) < 1.5;

/** On foot on a wide road, with no police or gangs about but `keep` */
function onFoot(h: AgentHarness, ahead = 0, keep: AgentState[] = []): void {
  const road = h.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
  const car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, pos: { ...car.pos, x: car.pos.x + 30 } });
  me(h).vehicleId = null;
  h.cheatTeleport(road.x + 4, road.z + ahead, 0, 0);
  for (const a of h.sim.agents) if (a.isBot && !a.isFleetDriver && !keep.includes(a)) a.alive = false;
}

/** An officer in a cruiser parked `gap` m off */
function cruiserBy(h: AgentHarness, gap: number): AgentState {
  const cop = h.sim.agents.find((a) => a.isPolice && a.vehicleId)!;
  onFoot(h, 0, [cop]);
  const car = h.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
  Object.assign(car, { pos: { ...me(h).pos, z: me(h).pos.z + gap }, yaw: Math.PI / 2, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  cop.pos = { ...car.pos };
  return cop;
}

/** Dirty cash, a gun in hand, and money in both places */
function loaded(h: AgentHarness): string {
  const gun = createItem('sidearm', me(h).pos);
  me(h).slots = [null, null, null];
  h.sim.items.push(gun);
  giveItemToAgent(me(h), gun);
  Object.assign(h.sim.career, { dirtyCash: 1200, cleanCash: 400, bankCash: 5000, loanSharkDebt: 0 });
  return gun.id;
}

function until(room: { tick(sec: number): void }, sec: number, done: () => boolean, each?: () => void): boolean {
  for (let t = 0; t < sec && !done(); t += 0.1) {
    each?.();
    room.tick(0.1);
  }
  return done();
}
const alone = (h: AgentHarness) => ({ tick: (sec: number) => h.wait(sec) });

/** Two friends on the road, `b` 1.2 m from `a` */
function pair(room: CoopRoom): [AgentHarness, AgentHarness] {
  const a = room.join('a'), b = room.join('b');
  room.tick(0.5);
  onFoot(a);
  onFoot(b, 1.2);
  room.tick(0.5);
  return [a, b];
}
const seenBy = (h: AgentHarness, friend: AgentHarness) => friendCritical(h.sim.getSnapshot().peers.find((p) => p.peerId === friend.sim.roomSync.peerId)!);

export const criticalScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'critical (#47): what put you at 0 health decides how it ends',
    run: () => {
      const end = (cause: CriticalCause, heat: number) => endOf({ cause, heat });
      expect(end('police', 0) === 'bust' && end('police', 5) === 'bust', 'police: arrested');
      expect(end('gang', 5) === 'hospital' && end('accident', 5) === 'hospital', 'gangs and accidents: the hospital, whatever your Heat');
      expect(end('friend', HEAT.shoot - 1) === 'free' && end('friend', HEAT.shoot) === 'bust', 'a friend: no bill, but arrested from Heat 3');
    },
  },
  {
    name: 'critical (#47): shot down by the police, an officer walks over and cuffs you, and only then are you busted, at the Heat you fell with',
    run: (h) => {
      const cop = cruiserBy(h, 12);
      loaded(h);
      me(h).health = 5;
      expect(until(alone(h), 25, () => Boolean(h.sim.career.critical), () => (h.sim.career.heat = HEAT.shoot)), 'the officer should shoot you down');
      expect(h.sim.career.critical!.cause === 'police' && me(h).health === 0 && h.sim.knockdown.down, 'you lie there');
      const shots = h.sim.shotEvents.at(-1)?.seq;
      const busts = () => events(h).filter((t) => t.startsWith('BUSTED')).length;
      expect(until(alone(h), 20, () => h.sim.getSnapshot().critical?.cuffs != null), 'the officer should reach you');
      const at = h.sim.elapsedSec;
      expect(!busts() && h.sim.getSnapshot().critical!.officer === cop.id, 'no bust yet');
      h.wait(CRITICAL.cuffSec / 2);
      expect(!busts() && h.sim.career.bustedTimer === 0, 'the ordinary arrest does not count meanwhile');
      expect(until(alone(h), 6, () => !h.sim.career.critical), 'the cuffs go on');
      expect(h.sim.elapsedSec - at > CRITICAL.cuffSec - 0.5, 'and that took them several seconds');
      expect(busts() === 1 && !atHospital(h), `busted once, not at the hospital: ${events(h).slice(0, 3)}`);
      expect(h.sim.shotEvents.at(-1)?.seq === shots, 'nobody shoots you on the ground');
      expect(me(h).health === 100 && !h.sim.knockdown.down && h.sim.career.heat === 0 && h.sim.career.dirtyCash === 0, 'on your feet, the Heat gone and the dirty cash seized');
    },
  },
  {
    name: 'critical (#47): stopping the officer stops the cuffs',
    run: (h) => {
      const cop = cruiserBy(h, 8);
      h.sim.career.heat = HEAT.shoot;
      h.sim.injure(me(h), 'police');
      expect(until(alone(h), 20, () => (h.sim.getSnapshot().critical?.cuffs ?? 0) > 0.4), 'the officer should start');
      h.sim['shootAgent'](cop, 1000);
      h.wait(0.3);
      expect(!cop.alive, 'the officer is down');
      expect(h.sim.getSnapshot().critical?.cuffs === null, 'the cuffs come off again');
      h.wait(CRITICAL.cuffSec);
      expect(h.sim.career.critical, 'and you are still waiting for help');
    },
  },
  {
    name: 'critical (#47): run over with nobody to help, you bleed out for 30 s and wake at the hospital with the bill and without what you had on you',
    run: (h) => {
      onFoot(h);
      const gun = loaded(h);
      const car = h.sim.vehicles.find((v) => v.archetype !== 'police' && !v.driverId)!;
      Object.assign(car, { pos: { ...me(h).pos, z: me(h).pos.z - 14 }, yaw: 0 });
      expect(until(alone(h), 3, () => Boolean(h.sim.career.critical), () => Object.assign(car, { vel: { x: 0, y: 0, z: 22 }, speed: 22 })), 'the car should take all your health'); // synthetic fixture
      expect(h.sim.career.critical!.cause === 'accident', JSON.stringify(h.sim.career.critical));
      Object.assign(car, { vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      h.press('interact');
      expect(h.sim.career.critical && !h.sim.getSnapshot().contextPrompt, 'a key you were pressing does not give up');
      h.wait(CRITICAL.bleedSec - 3);
      expect(h.sim.career.critical && me(h).health === 0, 'still there after 27 s');
      h.wait(3.5);
      expect(!h.sim.career.critical && atHospital(h) && me(h).health === 100 && !h.sim.knockdown.down, 'then you wake at the hospital');
      const c = h.sim.career;
      expect(c.dirtyCash === 0 && !me(h).slots.includes(gun), 'the dirty cash and the gun are gone');
      expect(c.cleanCash === 400 && c.bankCash === 5000 - HOSPITAL_BILL, `the bill comes from the Bank, and nobody took your Wallet ($${c.cleanCash}, $${c.bankCash})`);
      h.wait(1);
      expect(atHospital(h), 'and you stay there');
    },
  },
  {
    name: 'critical (#47): alone, [E] gives up early, and the Heat you lose at the hospital is no escape',
    run: (h) => {
      onFoot(h);
      h.cheatHeat(4);
      h.wait(0.2);
      h.sim.injure(me(h), 'gang', { gang: 'Pier Rats' });
      h.sim.career.cleanCash = 300;
      h.wait(CRITICAL.giveUpSec + 0.2);
      expect(h.sim.getSnapshot().contextPrompt?.includes('Give up'), `offered: ${h.sim.getSnapshot().contextPrompt}`);
      h.press('interact');
      h.wait(1);
      expect(!h.sim.career.critical && atHospital(h) && h.sim.career.cleanCash === 0, 'at the hospital, and the gang has your Wallet');
      expect(h.sim.career.heat === 0 && !h.sim.career.notoriety?.highestHeatEscaped, 'no escape on your record');
    },
  },
  {
    name: 'critical (#47): shot at the wheel you lie beside the car, and the arrest impounds it',
    run: (h) => {
      const car = h.sim.getLocalVehicle()!;
      onFoot(h);
      Object.assign(car, { pos: { ...me(h).pos }, driverId: me(h).id });
      me(h).vehicleId = car.id;
      h.sim.injure(me(h), 'police');
      expect(!me(h).vehicleId && !car.driverId && h.sim.knockdown.down, 'out of the car, on the road');
      h.wait(CRITICAL.giveUpSec + 0.2);
      h.press('interact');
      h.wait(0.2);
      expect(!h.sim.career.critical && car.impounded, 'arrested, and the car goes');
    },
  },
  {
    name: 'critical (#47): what hits you on the ground changes nothing',
    run: (h) => {
      const cop = cruiserBy(h, 60);
      h.sim.injure(me(h), 'accident');
      h.sim['hurtLocal'](me(h), 50, cop);
      h.sim.injure(me(h), 'police');
      expect(h.sim.career.critical!.cause === 'accident', 'the first cause stays');
      h.sim.career.heat = 3;
      cop.pos = { ...me(h).pos };
      h.wait(5);
      expect(h.sim.career.critical && h.sim.career.bustedTimer === 0 && !events(h).some((t) => t.startsWith('BUSTED')), 'an officer over you does not arrest you for it');
    },
  },
  {
    name: 'critical (#47): saved session: a reload finds you lying there with the time you had left, and a stale one settles it',
    run: () => withSavedCareer(() => {
      let clock = Date.UTC(1986, 5, 1);
      const open = () => {
        const h = new AgentHarness({ seed: 7 }), session = new SavedSession(h.sim, () => clock);
        return { h, session, resumed: session.start() };
      };
      let page = open();
      onFoot(page.h);
      page.h.wait(0.5);
      page.h.sim.injure(me(page.h), 'accident');
      page.h.wait(10);
      const spot = { ...me(page.h).pos };
      page.session.leave();
      page.h.dispose();
      clock += 3000;
      page = open();
      page.h.wait(0.5);
      const c = page.h.sim.career.critical;
      expect(page.resumed && c && page.h.sim.knockdown.down && me(page.h).health === 0, `still critical (${JSON.stringify(c)})`);
      expect(c.sec > 9.5 && c.sec < 12, `with the time that was left, not a new ${CRITICAL.bleedSec} s (${c.sec.toFixed(1)} s gone)`);
      expect(Math.hypot(me(page.h).pos.x - spot.x, me(page.h).pos.z - spot.z) < 3, 'where you lay');
      Object.assign(page.h.sim.career, { bankCash: 5000, dirtyCash: 700 });
      page.session.leave();
      page.h.dispose();
      clock += RESUME_WITHIN_MS + 1000;
      page = open();
      expect(!page.resumed && !page.h.sim.career.critical && atHospital(page.h), 'hours later you wake at the hospital, not in your bed');
      expect(page.h.sim.career.bankCash === 5000 - HOSPITAL_BILL && page.h.sim.career.dirtyCash === 0, 'and it cost what it costs');
      page.h.dispose();
    }),
  },
  {
    name: 'critical (#47): a friend helps you up before it ends: 50 HP, nothing lost, over every link',
    run: () => {
      for (const link of ['tabs', 'relay', 'server'] as const) coop(link, (room) => {
        const [a, b] = pair(room);
        room.click(b, (sim) => sim.injure(me(b), 'accident'));
        room.tick(0.5);
        const seen = seenBy(a, b);
        expect(seen && seen.left >= 29 && seen.cuffs === null, `${link}: a sees b is critical (${JSON.stringify(seen)})`);
        expect(events(a).some((t) => t.includes('is critically injured')), `${link}: and is told`);
        room.together([[a, { interact: true, interactHeld: true }]]);
        room.tick(HELP_UP.holdSec + 0.1, [[a, { interactHeld: true }]]);
        room.tick(1.5);
        expect(!b.sim.career.critical && !b.sim.knockdown.down && me(b).health === HELP_UP.health, `${link}: b is up on 50 HP (${me(b).health})`);
        expect(!seenBy(a, b), `${link}: and a knows`);
        room.tick(CRITICAL.bleedSec);
        expect(!atHospital(b), `${link}: it does not end later all the same`);
      })();
    },
  },
  {
    name: 'critical (#47): someone who joins late sees who lies critically injured and can help',
    run: coop('server', (room) => {
      const [, b] = pair(room);
      room.click(b, (sim) => sim.injure(me(b), 'accident'));
      room.tick(8);
      const c = room.join('c');
      room.tick(0.5);
      const seen = seenBy(c, b);
      expect(seen && seen.left <= 23 && seen.left >= 20, `c sees the time b has left (${JSON.stringify(seen)})`);
      onFoot(c, 2.4);
      room.tick(0.3);
      room.tick(HELP_UP.holdSec + 0.2, [[c, { interactHeld: true }]]);
      room.tick(0.3);
      expect(me(b).health === HELP_UP.health, 'c helps b up');
    }),
  },
  {
    name: 'critical (#47): a friend\'s shot: the hospital with no bill and nothing lost, but arrested at Heat 3',
    run: coop('server', (room) => {
      const [a, b] = pair(room);
      const shoot = () => {
        onFoot(a);
        onFoot(b, 4);
        room.tick(0.5);
        me(b).health = 5;
        const gun = createItem('sidearm', me(a).pos);
        gun.ammo = 5;
        me(a).slots = [null, null, null];
        a.sim.items.push(gun);
        giveItemToAgent(me(a), gun);
        Object.assign(me(a), { yaw: 0, pitch: 0, shootCooldown: 0, masked: true, activeSlot: 0 });
        a.press('fire');
        room.tick(0.5);
        expect(b.sim.career.critical?.cause === 'friend', `b is down to a's shot (${JSON.stringify(b.sim.career.critical)}, ${me(b).health} HP)`);
      };
      room.click(b, () => loaded(b));
      const { dirtyCash, cleanCash, bankCash } = b.sim.career;
      shoot();
      room.tick(CRITICAL.bleedSec);
      expect(atHospital(b) && me(b).health === 100, 'b wakes at the hospital');
      const c = b.sim.career;
      expect(c.dirtyCash === dirtyCash && c.cleanCash === cleanCash && c.bankCash === bankCash && me(b).slots.some(Boolean), 'with everything they had');
      b.sim.career.heat = HEAT.shoot;
      shoot();
      expect(endOf(b.sim.career.critical!) === 'bust', 'wanted, it is an arrest');
      room.tick(CRITICAL.bleedSec);
      expect(events(b).some((t) => t.startsWith('BUSTED')) && !atHospital(b), 'b is busted');
      for (const h of [a, b]) room.recount(h);
    }),
  },
  {
    name: 'critical (#47): run over by a friend\'s car it is a friend\'s doing, at the hospital with no bill',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      onFoot(b);
      const car = a.sim.getLocalVehicle()!;
      me(b).health = 20;
      Object.assign(car, { pos: { ...me(b).pos, z: me(b).pos.z - 14 }, yaw: 0 });
      for (const x of a.sim.agents) if (x.isBot && !x.isFleetDriver) x.alive = false;
      const drive = () => Object.assign(car, { vel: { x: 0, y: 0, z: 18 }, speed: 18 }); // synthetic fixture
      expect(until(room, 3, () => Boolean(b.sim.career.critical), drive), 'a runs b over');
      expect(b.sim.career.critical!.cause === 'friend', JSON.stringify(b.sim.career.critical));
      Object.assign(car, { vel: { x: 0, y: 0, z: 0 }, speed: 0 });
      room.tick(CRITICAL.bleedSec + 0.5);
      expect(atHospital(b), 'b wakes at the hospital'); // and coop checks that nobody lost a dollar
    }),
  },
  {
    name: 'critical (#47): police: the guest is cuffed in their own game, their friend sees it and stops it by helping them up',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      expect(!b.sim.roomSync.isHost, 'b is a guest');
      cruiserBy(b, 8);
      onFoot(a, -1.2);
      room.tick(0.3);
      b.sim.career.heat = HEAT.shoot;
      room.click(b, (sim) => sim.injure(me(b), 'police'));
      expect(until(room, 20, () => (seenBy(a, b)?.cuffs ?? 0) > 0.2), 'a sees an officer cuffing b');
      expect(events(a).some((t) => t.includes('is cuffing')), 'and is told');
      room.tick(HELP_UP.holdSec + 0.2, [[a, { interactHeld: true }]]);
      room.tick(0.3);
      // at Heat 3 that officer goes on shooting at b, so not every one of those HP is left
      expect(!b.sim.career.critical && events(b).some((t) => t.includes(`helped you up. (${HELP_UP.health} HP)`)) && !events(b).some((t) => t.startsWith('BUSTED')), 'b is up and not arrested');
      room.recount(b); // the officer's gun is on the road in b's game
    }),
  },
  {
    name: 'critical (#47): critically injured as a friend\'s passenger, you are out of the ride and on the ground beside it',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
      onFoot(b);
      a.cheatTeleport(road.x + 4, road.z + 3, 0, 0);
      const car = a.sim.getLocalVehicle()!;
      onFoot(b, 3);
      me(b).pos.x += 2;
      for (const x of a.sim.agents) if (x.isBot && !x.isFleetDriver) x.alive = false;
      room.tick(0.5);
      b.press('enter_exit');
      room.tick(0.5);
      expect(b.sim.rideAlong.ride, 'b rides along');
      room.click(b, (sim) => sim.injure(me(b), 'police'));
      room.tick(1);
      expect(!b.sim.rideAlong.ride && !me(b).vehicleId && b.sim.knockdown.down && b.sim.career.critical, 'b lies on the road');
      expect(Math.hypot(me(b).pos.x - car.pos.x, me(b).pos.z - car.pos.z) < 6 && seenBy(a, b), 'beside the car, and a sees it');
      room.recount(b);
    }),
  },
  {
    name: 'critical (#47): the crew server passes on only a critical state that makes sense, and a relayed one is checked too',
    run: coop('server', (room) => {
      const [, b] = pair(room);
      room.click(b, (sim) => sim.injure(me(b), 'accident'));
      room.tick(0.5);
      const state = room.sent.filter((s) => s.from === 'b' && s.msg.type === 'state').at(-1)!.msg;
      const passed = (critical: unknown) => {
        const m = validateClientMessage({ ...state, payload: { ...(state.payload as object), critical } });
        return m.ok && m.msg.type === 'state' ? m.msg.payload.critical : 'refused';
      };
      expect(JSON.stringify(passed({ left: 12, cuffs: 0.5, x: 1 })) === '{"left":12,"cuffs":0.5}', 'a good one, and nothing else in it');
      for (const bad of [null, 7, 'x', {}, { left: -1 }, { left: 31 }, { left: 1.5 }, { left: 'x' }]) {
        expect(passed(bad) === undefined, `not ${JSON.stringify(bad)}`);
        expect(!friendCritical({ fallen: [1], critical: bad as never }) || (bad as { left: number }).left === 1.5, `nor by the relay ${JSON.stringify(bad)}`);
      }
      expect(!friendCritical({ critical: { left: 5 } }), 'someone standing is not critical');
    }),
  },
  {
    name: 'heat ladder (#47): tunnels, decks and bridges hide you from the helicopter, open ground does not',
    run: (h) => {
      const { city } = h.sim, solids = h.sim['shotColliders'];
      onFoot(h);
      expect(!underCover(city, me(h).pos, solids), 'the open boulevard is open');
      const t = city.tunnels![0].floors[0];
      expect(underCover(city, { x: t.x, y: t.y, z: t.z }, []), 'down in a tunnel');
      const slab = solids.find((b) => b.minY > 3 && b.minY < 9 && b.maxY - b.minY < 1.2 && b.maxX - b.minX > 8 && b.maxZ - b.minZ > 8)!;
      expect(slab, 'the city has a deck');
      const under = { x: (slab.minX + slab.maxX) / 2, y: slab.minY - 2.8, z: (slab.minZ + slab.maxZ) / 2 };
      expect(underCover(city, under, solids), 'under a deck');
      expect(!underCover(city, { ...under, y: slab.maxY }, solids.filter((b) => b === slab)), 'on top of it you are in the open');
    },
  },
  {
    name: 'critical (#47): an officer shoved a step aside carries on with the cuffs, and one carried off starts again',
    run: (h) => {
      const cop = cruiserBy(h, 60), bleed = new BleedOut(), c: CriticalInjury = { cause: 'police', heat: 3, sec: 0 };
      const step = (gap: number, sec: number) => {
        cop.pos = { ...me(h).pos, x: me(h).pos.x + gap };
        for (let t = 0; t < sec; t += 0.1) bleed.step(c, me(h), [cop], () => true, 0.1);
        return bleed.view(c).cuffs;
      };
      const begun = step(1, 2)!;
      expect(begun > 0.3 && step(2.5, 0.5) === begun, 'a step aside loses nothing');
      expect(step(6, 0.1) === null, 'further off he starts again');
    },
  },
  {
    name: 'heat ladder (#47): in play, the helicopter loses you under a deck',
    run: (h) => {
      onFoot(h);
      h.cheatHeat(HEAT.lockdown);
      const hold = () => (h.sim.career.heat = HEAT.lockdown);
      expect(until(alone(h), 30, () => h.sim.helicopter.spotting, hold), 'it finds you in the street');
      const deck = { id: 'deck', minX: me(h).pos.x - 5, maxX: me(h).pos.x + 5, minY: 5, maxY: 5.4, minZ: me(h).pos.z - 5, maxZ: me(h).pos.z + 5 };
      Object.defineProperty(h.sim, 'shotColliders', { value: [...h.sim['shotColliders'], deck] }); // the city's own list is shared by every game
      h.wait(0.3);
      expect(!h.sim.helicopter.spotting && !h.sim.helicopter.lightOn, 'and loses you with a deck over your head');
    },
  },
  {
    name: 'heat ladder (#47): roadblocks are still cleared after someone else starts to host',
    run: coop('server', (room) => {
      const b = room.join('b');
      room.tick(0.3);
      expect(b.sim.roomSync.isHost, 'b hosts alone');
      const until = b.sim.elapsedSec + 3;
      b.sim.policeResponse.roadblocks = [{ id: '1', kind: 'blockade', x: 0, z: 0, half: 5, axis: 'x', untilSec: until } as Roadblock]; // synthetic fixture
      const wanted = (sec: number) => {
        for (let t = 0; t < sec; t += 0.1) {
          b.sim.career.heat = HEAT.citywide; // or cooling off clears them
          room.tick(0.1);
        }
      };
      wanted(0.1);
      const a = room.join('a');
      wanted(1);
      expect(!b.sim.roomSync.isHost && b.sim.policeResponse.roadblocks.length === 1 && a.sim.policeResponse.all.length === 1, 'it stands for both while b is wanted');
      wanted(3);
      expect(!b.sim.policeResponse.roadblocks.some((r) => r.id === '1') && !a.sim.policeResponse.all.some((r) => r.id.endsWith(':1')), 'or that barrier would stand in the road for good');
    }),
  },
  {
    name: 'heat ladder (#47): your AI van does not crawl for good after it drives over a spike strip',
    run: (h) => {
      h.fleet({ do: 'hire', count: 0 });
      const { van } = h.sim.fleetRuns[0];
      h.sim.policeResponse.flats.add(van.id);
      h.wait(0.1);
      expect(!h.sim.policeResponse.flats.has(van.id), 'its driver has a spare: nobody could drive it to a garage');
    },
  },
  {
    name: 'heat ladder (#47): a fresh start clears shredded tyres',
    run: (h) => {
      h.sim.policeResponse.flats.add('some_car');
      h.sim.policeResponse.reset();
      expect(!h.sim.policeResponse.flats.size, 'no flats left over');
    },
  },
  {
    name: 'heat ladder (#47): a cleared roadblock frees its shapes and lamps but not the paint it shares, and closing the game frees the rest',
    run: (h) => {
      const gone = new Set<unknown>();
      const watch = (root: THREE.Object3D) => {
        const own: (THREE.BufferGeometry | THREE.Material)[] = [];
        root.traverse((o) => {
          const { geometry, material } = o as Partial<THREE.Mesh>;
          for (const x of [geometry, ...[material].flat()]) if (x) { own.push(x); x.addEventListener('dispose', () => gone.add(x)); }
        });
        return own;
      };
      const visuals = createHeatLadderVisuals();
      const block = (id: string, kind: Roadblock['kind']) => ({ id, kind, x: 0, z: 0, half: 5, axis: 'x' }) as Roadblock;
      const before = visuals.group.children.length;
      visuals.update([block('1', 'blockade'), block('2', 'spikes')], [h.sim.helicopter], 0, 1);
      const parts = visuals.group.children.slice(before).flatMap(watch);
      const lamps = parts.filter((p) => p instanceof THREE.SpriteMaterial);
      const shapes = parts.filter((p) => p instanceof THREE.BoxGeometry);
      visuals.update([], [h.sim.helicopter], 1, 1);
      expect(visuals.group.children.length === before && lamps.length > 2 && shapes.length > 10, 'cleared');
      expect([...lamps, ...shapes].every((p) => gone.has(p)), 'their own parts are freed');
      const paint = parts.filter((p) => p instanceof THREE.MeshStandardMaterial && !gone.has(p));
      expect(paint.length > 0, 'the shared paint stays');
      const rest = watch(visuals.group);
      visuals.dispose();
      expect(rest.length > 10 && rest.every((p) => gone.has(p)), 'and closing frees the helicopter');
    },
  },
];
