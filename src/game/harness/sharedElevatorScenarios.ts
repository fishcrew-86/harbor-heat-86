import { CREDIT_ELEVATOR } from '../data/creditTower';
import { HEAT } from '../data/heatRules';
import { validateClientMessage } from '../../../server/validators';
import { cabAt, type ElevatorState } from '../sim/elevators';
import { TICK_DT, type AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

/** Everyone in town rides the same OTIS elevators (#779) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DEF = CREDIT_ELEVATOR;
const LOBBY = DEF.stops[0].y, TOP = DEF.stops[1].y;
const lift = (h: AgentHarness): ElevatorState => h.sim.elevators.states.find((e) => e.def.id === DEF.id)!;

/** On foot in the cab at `stop`, `side` metres across it */
function inCab(room: CoopRoom, h: AgentHarness, stop: number, side: number): void {
  const me = h.sim.getLocalAgent(), car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0 });
  me.vehicleId = null;
  me.pos = { x: DEF.x - DEF.nz * side, y: DEF.stops[stop].y, z: DEF.z + DEF.nx * side };
  me.vel = { x: 0, y: 0, z: 0 };
  room.tick(0.1);
}

/** Out of the way, on the street */
function away(h: AgentHarness): void {
  const me = h.sim.getLocalAgent();
  me.pos = { x: DEF.x + DEF.nx * 30, y: 0, z: DEF.z + DEF.nz * 30 };
}

const press = (room: CoopRoom, h: AgentHarness) => room.tick(TICK_DT, [[h, { interact: true }]]);
const view = (h: AgentHarness) => {
  const r = lift(h).ride;
  return r ? `${r.from}>${r.to} ${r.phase}` : 'idle';
};
const doors = (h: AgentHarness) => lift(h).open.map((o) => o.toFixed(2)).join('/');
/** A call, so that a check doesn't narrow it for the next one */
const leaderOf = (h: AgentHarness): string | null => h.sim.sharedLifts.leader;
const near = (y: number, want: number) => Math.abs(y - want) < 0.1;

/** Every 0.1 s for `sec`: everyone's game shows the same ride, and the same doors give or take a step of lag */
function sameRide(room: CoopRoom, hs: AgentHarness[], sec: number): void {
  for (let t = 0; t < sec; t += 0.1) {
    room.tick(0.1);
    const seen = hs.map(view);
    // a phase may turn over a frame or two apart: the owner's word is a message away
    const differ = seen.filter((v) => v !== seen[0]);
    if (differ.length) {
      room.tick(0.15);
      const again = hs.map(view);
      expect(again.every((v) => v === again[0]), `at ${t.toFixed(1)} s the players saw ${seen.join(' | ')}, then ${again.join(' | ')}`);
    }
    const open = hs.map((h) => lift(h).open);
    for (let i = 0; i < DEF.stops.length; i++) {
      const spread = Math.max(...open.map((o) => o[i])) - Math.min(...open.map((o) => o[i]));
      expect(spread <= 0.35, `at ${t.toFixed(1)} s the doors on stop ${i} differ: ${hs.map(doors).join(' | ')}`);
    }
  }
}

const LINKS = ['relay', 'server'] as const;

export const sharedElevatorScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `shared elevators (#779): a friend's press shows at once, both ride up together, and each sees the other in the car up top (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b', { delayMs: 40 });
      inCab(room, a, 0, -0.4);
      inCab(room, b, 0, 0.4);
      room.tick(0.5);
      expect(!a.sim.sharedLifts.following && leaderOf(b) === 'a', `a should own the elevators, b follows ${leaderOf(b)}`);
      press(room, b);
      expect(view(b) === '0>1 pick', `b's own press should show at once, saw ${view(b)}`);
      room.tick(0.3);
      expect(view(a) === '0>1 pick', `the owner should take b's press, saw ${view(a)}`);
      sameRide(room, [a, b], 3.2);
      room.tick(1.2);
      const ma = a.sim.getLocalAgent(), mb = b.sim.getLocalAgent();
      expect(near(ma.pos.y, TOP) && near(mb.pos.y, TOP), `both should be on the top floor, a at ${ma.pos.y}, b at ${mb.pos.y}`);
      expect(view(a) === 'idle' && view(b) === 'idle', `the ride should be over for both: ${view(a)} | ${view(b)}`);
      room.tick(0.5);
      for (const [me, them] of [[a, 'b'], [b, 'a']] as const) {
        const friend = me.sim.roomSync.peers.get(them)!;
        expect(near(friend.pos.y, TOP) && cabAt(DEF, friend.pos) === 1, `${room.player(me).name} should see ${them} in the car up top, at ${JSON.stringify(friend.pos)}`);
      }
      expect(lift(a).open[1] > 0.9 && lift(b).open[1] > 0.9 && lift(a).open[0] < 0.1 && lift(b).open[0] < 0.1, `top doors open, lobby shut: ${doors(a)} | ${doors(b)}`);
      // only the rider asks: the owner's own game needs no call
      const calls = room.sent.filter((s) => s.msg.type === 'elevator_call');
      expect(calls.length && calls.every((s) => s.from === 'b'), `the calls came from ${calls.map((s) => s.from).join(',')}`);
    }),
  })),
  {
    name: 'shared elevators (#779): a friend who joins mid-ride sees the same ride, not an idle cab',
    run: coop('relay', (room) => {
      const a = room.join('a');
      inCab(room, a, 0, 0);
      room.tick(3);
      press(room, a);
      room.tick(1.6);
      expect(lift(a).ride?.phase !== 'pick', `the ride should be under way, saw ${view(a)}`);
      const c = room.join('c');
      away(c);
      room.tick(0.5);
      expect(leaderOf(c) === 'a', `the late joiner should follow a, not ${leaderOf(c)}`);
      expect(view(c) === view(a), `c should see the ride a is on: ${view(a)} | ${view(c)}`);
      expect(Math.abs(lift(c).ride!.t - lift(a).ride!.t) < 0.2, `and as far along: ${lift(a).ride!.t} | ${lift(c).ride!.t}`);
      room.tick(2.5);
      expect(view(c) === 'idle' && near(a.sim.getLocalAgent().pos.y, TOP), `a should arrive, and c see it end: ${view(c)}`);
      expect(near(c.sim.getLocalAgent().pos.y, 0), 'c, on the street, stays where they are');
    }),
  },
  {
    name: 'shared elevators (#779): when the owner leaves, the next friend owns the elevators and rides still work',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      away(a);
      inCab(room, b, 0, -0.4);
      inCab(room, c, 0, 0.4);
      room.tick(0.5);
      expect(leaderOf(b) === 'a' && leaderOf(c) === 'a', 'a owns them first');
      room.leave(a);
      room.tick(1);
      expect(!b.sim.sharedLifts.following && leaderOf(c) === 'b', `b should own them now, c follows ${leaderOf(c)}`);
      press(room, c);
      room.tick(0.3);
      expect(view(b) === '0>1 pick', `the new owner should take c's press, saw ${view(b)}`);
      sameRide(room, [b, c], 3.2);
      room.tick(1.2);
      expect(near(b.sim.getLocalAgent().pos.y, TOP) && near(c.sim.getLocalAgent().pos.y, TOP), 'both ride up');
    }),
  },
  {
    name: 'shared elevators (#779): Heat 3+ on anyone in the cab locks it down for everyone in it, and the owner refuses a sneaky call up',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      inCab(room, a, 0, -0.4);
      inCab(room, b, 0, 0.4);
      a.sim.career.heat = HEAT.lockdown;
      room.tick(0.6);
      expect(lift(a).locked.includes(0) && lift(b).locked.includes(0), `both should see the cab locked: ${lift(a).locked} | ${lift(b).locked}`);
      const said = String(b.observe().prompt ?? '');
      expect(said.includes('DOWN ONLY'), `b, at Heat ${b.sim.career.heat}, should be told it only goes down, said "${said}"`);
      press(room, b);
      room.tick(4.5);
      expect(near(b.sim.getLocalAgent().pos.y, LOBBY) && near(a.sim.getLocalAgent().pos.y, LOBBY), 'nobody goes up');
      // b's game asks anyway, past its own prompt
      b.sim.roomSync.sendElevatorCall({ id: DEF.id, from: 0, to: 1 });
      room.tick(0.3);
      expect(view(a) === 'idle' && view(b) === 'idle', `the owner should refuse it: ${view(a)} | ${view(b)}`);
      // a friend not even in the cab can't call it either
      a.sim.career.heat = 0;
      away(b);
      room.tick(0.5);
      b.sim.roomSync.sendElevatorCall({ id: DEF.id, from: 0, to: 1 });
      room.tick(0.3);
      expect(view(a) === 'idle', `a call from out on the street should be refused, saw ${view(a)}`);
      // an elevator the map hasn't got, and a floor it hasn't got
      b.sim.roomSync.sendElevatorCall({ id: 'lift_nowhere', from: 0, to: 1 });
      b.sim.roomSync.sendElevatorCall({ id: DEF.id, from: 0, to: 9 });
      room.tick(0.3);
      expect(a.sim.elevators.states.every((e) => !e.ride), 'nothing should start');
    }),
  },
  {
    name: 'shared elevators (#779): a friend at Heat 3+ in the cab upstairs locks nobody out in the lobby',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      inCab(room, a, 1, 0);
      inCab(room, b, 0, 0);
      a.sim.career.heat = HEAT.lockdown;
      room.tick(0.6);
      const said = String(b.observe().prompt ?? '');
      expect(said.includes('[E] Elevator'), `b, alone in the lobby cab, should be offered a floor, said "${said}"`);
      press(room, b);
      room.tick(4.5);
      expect(near(b.sim.getLocalAgent().pos.y, TOP), `b should be up, at y ${b.sim.getLocalAgent().pos.y}`);
    }),
  },
  {
    name: 'shared elevators (#779): a friend at Heat 3+ who steps in after the floor was picked stops the ride up, but not the ride down',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      inCab(room, a, 0, -0.4);
      inCab(room, b, 0, 0.4);
      away(b);
      room.tick(0.6);
      press(room, a);
      room.tick(0.3);
      b.sim.career.heat = HEAT.lockdown;
      inCab(room, b, 0, 0.4);
      room.tick(4.5);
      expect(near(a.sim.getLocalAgent().pos.y, LOBBY) && near(b.sim.getLocalAgent().pos.y, LOBBY), `nobody goes up: a at ${a.sim.getLocalAgent().pos.y}, b at ${b.sim.getLocalAgent().pos.y}`);
      expect(view(a) === 'idle' && view(b) === 'idle', `the ride should be off for both: ${view(a)} | ${view(b)}`);
      inCab(room, a, 1, -0.4);
      inCab(room, b, 1, 0.4);
      room.tick(0.5);
      press(room, b);
      room.tick(4.5);
      expect(near(b.sim.getLocalAgent().pos.y, LOBBY) && near(a.sim.getLocalAgent().pos.y, LOBBY), 'down still works for both');
    }),
  },
  ...LINKS.map((link) => ({
    name: `shared elevators (#779): a player in the cab on another floor can't take over a friend's ride, and asks for nothing (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      // the rider and the one upstairs, then the other way round: the owner has no more say than a friend
      for (const [rider, other] of [[a, b], [b, a]] as const) {
        inCab(room, rider, 0, 0);
        inCab(room, other, 1, 0);
        room.tick(0.5);
        const calls = () => room.sent.filter((s) => s.msg.type === 'elevator_call' && s.from === room.player(other).name).length;
        const before = calls();
        press(room, rider);
        room.tick(0.6); // the other game has heard of it
        for (const phase of ['pick', 'closing', 'travel']) {
          for (let t = 0; t < 3 && lift(a).ride?.phase !== phase; t += TICK_DT) room.tick(TICK_DT);
          room.tick(0.15);
          press(room, other);
          room.tick(0.1);
          expect(view(a) === `0>1 ${phase}` && view(b) === view(a), `the ride should go on as 0>1 ${phase}, saw ${view(a)} | ${view(b)}`);
          const said = String(other.observe().prompt ?? '');
          expect(said.includes('Elevator in use'), `the one upstairs isn't riding, but was told "${said}"`);
        }
        expect(calls() === before, `the one upstairs asked for ${calls() - before} rides`);
        room.tick(2);
        expect(near(rider.sim.getLocalAgent().pos.y, TOP) && near(other.sim.getLocalAgent().pos.y, TOP), 'the rider arrives, and the other stays up there');
      }
      // nor can a call that crossed with the ride on its way
      inCab(room, a, 0, 0);
      inCab(room, b, 1, 0);
      room.tick(0.5);
      press(room, a);
      b.sim.roomSync.sendElevatorCall({ id: DEF.id, from: 1, to: 0 });
      room.tick(0.3);
      expect(view(a) === '0>1 pick', `the owner should refuse a call from another floor, saw ${view(a)}`);
      room.tick(4);
    }),
  })),
  {
    name: "shared elevators (#779): a floor picked too late gives way to the owner's as soon as the doors shut",
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b', { delayMs: 150 });
      inCab(room, a, 0, -0.4);
      inCab(room, b, 0, 0.4);
      room.tick(1);
      press(room, a);
      for (let t = 0; t < 3 && !(lift(a).ride?.phase === 'pick' && lift(a).ride!.t > 1.2); t += TICK_DT) room.tick(TICK_DT);
      press(room, b);
      expect(view(b) === '0>2 pick', `b's change should show at once, saw ${view(b)}`);
      let shut = 0;
      for (let t = 0; t < 4 && lift(b).ride; t += TICK_DT) {
        room.tick(TICK_DT);
        const r = lift(b).ride;
        // one message's time after the owner's doors began to shut
        if (r && lift(a).ride && lift(a).ride!.phase !== 'pick' && (shut += TICK_DT) > 0.3) expect(r.to === 1, `b's game still shows floor ${r.to} while ${r.phase}`);
      }
      expect(shut > 1, 'the ride should have been watched');
      room.tick(0.5);
      expect(near(a.sim.getLocalAgent().pos.y, TOP) && near(b.sim.getLocalAgent().pos.y, TOP), 'both ride to the floor the owner had');
    }),
  },
  {
    name: 'shared elevators (#779): a rider behind the new owner still arrives when the old owner leaves mid-ride',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      away(a);
      inCab(room, b, 0, -0.4);
      inCab(room, c, 0, 0.4);
      room.tick(0.5);
      press(room, c);
      // so that c first hears b as the owner just after the car set off
      for (let t = 0; t < 4 && !(lift(c).ride?.phase === 'closing' && lift(c).ride!.t > 0.3); t += TICK_DT) room.tick(TICK_DT);
      room.leave(a);
      for (let t = 0; t < 4 && lift(c).ride?.phase !== 'travel'; t += TICK_DT) room.tick(TICK_DT);
      // b's game has got to the top already
      b.sim.elevators.arrive(lift(b), b.sim.getLocalAgent(), []);
      room.tick(2);
      expect(leaderOf(c) === 'b', `b should own them now, c follows ${leaderOf(c)}`);
      expect(view(c) === 'idle' && near(c.sim.getLocalAgent().pos.y, TOP), `c should be up with b, but is at y ${c.sim.getLocalAgent().pos.y}, ${view(c)}`);
    }),
  },
  {
    name: 'shared elevators (#779): two games about a second apart in age settle on one owner, on a slow line too',
    run: coop('server', (room) => {
      const a = room.join('a', { delayMs: 60 }), b = room.join('b', { delayMs: 60 });
      a.sim.sharedLifts.age = 100;
      b.sim.sharedLifts.age = 101;
      room.tick(4);
      expect([leaderOf(a), leaderOf(b)].filter((l) => l === null).length === 1, `one of them owns the elevators, but a follows ${leaderOf(a)} and b ${leaderOf(b)}`);
    }),
  },
  {
    name: 'shared elevators (#779): the crew server refuses a bad elevator id or floor, and the friend never hears it',
    run: coop('server', (room) => {
      const ok = (msg: unknown) => validateClientMessage(msg).ok;
      const call = (c: object) => ok({ type: 'elevator_call', call: c });
      const lifts = (l: unknown[], age = 3) => ok({ type: 'elevators', lifts: { age, lifts: l } });
      expect(call({ id: DEF.id, from: 0, to: 2 }), 'a good call should pass');
      for (const bad of [{ id: 'door_vault', from: 0, to: 1 }, { id: 'lift_../x', from: 0, to: 1 }, { id: DEF.id, from: 0, to: 0 },
        { id: DEF.id, from: -1, to: 1 }, { id: DEF.id, from: 0, to: 16 }, { id: DEF.id, from: 0.5, to: 1 }, { id: DEF.id, from: '0', to: 1 }, null]) {
        expect(!call(bad as object), `the call ${JSON.stringify(bad)} should be refused`);
      }
      expect(lifts([{ id: DEF.id, ride: [0, 1, 2, 800, 4], locked: [1] }]), 'a good snapshot should pass');
      for (const bad of [[{ id: 'x', ride: [0, 1, 0, 0, 1] }], [{ id: DEF.id, ride: [0, 99, 0, 0, 1] }], [{ id: DEF.id, ride: [0, 1, 3, 0, 1] }],
        [{ id: DEF.id, ride: [0, 1, 0, -5, 1] }], [{ id: DEF.id, ride: [0, 1, 0, 0, 0] }], [{ id: DEF.id, ride: [0, 1, 0] }],
        [{ id: DEF.id }, { id: DEF.id }], [{ id: DEF.id, locked: true }], [{ id: DEF.id, locked: [16] }], Array.from({ length: 33 }, (_, i) => ({ id: `lift_${i}` }))]) {
        expect(!lifts(bad), `the snapshot ${JSON.stringify(bad).slice(0, 80)} should be refused`);
      }
      expect(!lifts([], -1) && !lifts([], Number.NaN), 'a bad age should be refused');

      const a = room.join('a'), b = room.join('b');
      inCab(room, a, 0, -0.4);
      inCab(room, b, 0, 0.4);
      room.tick(0.5);
      const raw = (msg: object) => room.linkOf(b).send(msg as Parameters<ReturnType<CoopRoom['linkOf']>['send']>[0]);
      const refused: string[] = [];
      const warn = console.warn;
      console.warn = (text: string) => refused.push(text);
      try {
        raw({ type: 'elevator_call', peerId: 'b', call: { id: DEF.id, from: 0, to: 16 } });
        raw({ type: 'elevator_call', peerId: 'b', call: { id: 'not a lift', from: 0, to: 1 } });
        room.tick(0.5);
      } finally {
        console.warn = warn;
      }
      expect(refused.length === 2 && refused.every((r) => r.includes('refused')), `the server should refuse both: ${refused.join(' | ')}`);
      expect(view(a) === 'idle', `a must not start a bad call, saw ${view(a)}`);
      // a floor the server can't rule out, but this tower hasn't got: the owner's game knows its towers
      raw({ type: 'elevator_call', peerId: 'b', call: { id: DEF.id, from: 0, to: 12 } });
      room.tick(0.5);
      expect(view(a) === 'idle', `a must not start a ride to a floor that isn't there, saw ${view(a)}`);
      raw({ type: 'elevator_call', peerId: 'b', call: { id: DEF.id, from: 0, to: 1 } });
      room.tick(0.3);
      expect(view(a) === '0>1 pick', `a good one goes through, saw ${view(a)}`);
    }),
  },
];
