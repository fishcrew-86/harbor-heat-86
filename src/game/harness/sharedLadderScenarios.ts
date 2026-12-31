import { HARBOR_CITY } from '../data/harborCity';
import { createRemotePeerMotion } from '../net/remotePeerState';
import { ALL_FLAT } from '../sim/flatTyres';
import { standIn } from '../sim/rideAlong';
import { validateClientMessage } from '../../../server/validators';
import { HEAT } from '../data/heatRules';
import type { AgentState, VehicleState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import type { Roadblock } from '../sim/policeResponse';
import { FriendHelicopters, friendRoadblocks } from '../sim/sharedLadder';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom, type Link } from './coopRoom';

/** The police heat ladder in co-op (#47): the same roadblocks, strips and helicopters for everyone, and all of it for a guest. Ids sort by name, so `a` hosts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const boulevard = (h: AgentHarness) => h.sim.city.roads.find((r) => r.id === 'road_central_blvd_n')!;
const own = (h: AgentHarness) => h.sim.policeResponse.roadblocks;
/** Everything on this player's streets, whoever it was put down for */
const laid = (h: AgentHarness) => h.sim.policeResponse.all.map((r) => `${r.kind} ${r.x.toFixed(1)} ${r.z.toFixed(1)} ${r.axis} ${r.half.toFixed(1)}`).sort().join(' | ');

/** At the wheel at the south end of the boulevard, `back` m further south and `side` m off the middle, facing up it */
function onBoulevard(h: AgentHarness, back = 0, side = 4.5): VehicleState {
  const r = boulevard(h);
  h.cheatTeleport(r.x + side, r.z - r.depth / 2 + 8 - back, 0, 0);
  return h.sim.getLocalVehicle()!;
}

/** Nobody but `keep` (police and gangs) is on duty in this game */
function onlyCrew(h: AgentHarness, keep: AgentState[] = []): void {
  for (const a of h.sim.agents) if (a.isBot && !a.isFleetDriver && !keep.includes(a)) a.alive = false;
}

/** Everyone plays on until `done`, `h` holding the gas at this Heat */
function drive(room: CoopRoom, h: AgentHarness, heat: number, sec: number, done: () => boolean): boolean {
  for (let t = 0; t < sec && !done(); t += 0.05) {
    h.sim.career.heat = heat;
    room.tick(0.05, [[h, { throttle: 1 }]]);
  }
  return done();
}

const barrier = (h: AgentHarness, id: string, z: number, kind: Roadblock['kind'] = 'blockade'): Roadblock =>
  ({ id, kind, x: boulevard(h).x, z, axis: 'x', half: 8.6, untilSec: Infinity });

const ALL = ['server', 'relay', 'tabs'] as const;
const onLinks = (links: readonly Link[], name: string, run: Parameters<typeof coop>[1]) =>
  links.map((link) => ({ name: `shared heat ladder (#47): ${name} (${link})`, run: coop(link, run) }));

export const sharedLadderScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...onLinks(ALL, "a wanted guest gets blockades and strips, everyone sees them, and they stop and burst the host's car too", (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.5);
    expect(a.sim.roomSync.isHost && !b.sim.roomSync.isHost, 'a hosts and b is the guest');
    for (const h of [a, b]) onlyCrew(h);
    onBoulevard(b);
    expect(drive(room, b, HEAT.spikes, 14, () => own(b).length >= 1), 'the police should lay something ahead of a wanted guest');
    b.sim.career.heat = HEAT.spikes;
    // One of each across the boulevard, as if laid there, to drive the host at
    const r = boulevard(b);
    b.sim.policeResponse.roadblocks = [barrier(b, 'blockade_90', r.z + 40), barrier(b, 'spikes_91', r.z - 40, 'spikes')];
    const c = room.join('c', { delayMs: 40 });
    room.tick(0.4);
    for (const h of [a, c]) expect(laid(h) === laid(b) && own(h).length === 0, `${room.player(h).name} has "${laid(h)}", b has "${laid(b)}"`);
    const car = onBoulevard(a);
    b.cheatTeleport(r.x + 40, r.z - 100, 0);
    for (let t = 0; t < 20 && car.pos.z < r.z + 36; t += 0.05) {
      b.sim.career.heat = HEAT.spikes;
      room.tick(0.05, [[a, { throttle: 1 }]]);
    }
    expect(car.flats === ALL_FLAT, `b's strip should burst a's tyres (${car.flats})`);
    const seen = (h: AgentHarness) => h.sim.roomSync.peers.get(a.sim.roomSync.peerId)!;
    room.tick(0.2);
    for (const h of [b, c]) expect(seen(h).car?.flats === ALL_FLAT && standIn(seen(h), createRemotePeerMotion(seen(h))).flats === ALL_FLAT, `${room.player(h).name} should see a on bare rims`);
    for (let t = 0; t < 3; t += 0.05) room.tick(0.05, [[a, { throttle: 1 }]]);
    expect(car.pos.z < r.z + 40, `b's blockade should stop a's car (${(car.pos.z - r.z - 40).toFixed(1)} m past it)`);
    // Heat gone: gone for everyone
    b.sim.career.heat = 0;
    room.tick(0.4);
    for (const h of [a, b, c]) expect(!laid(h) && !h.sim.policeResponse.colliders().length, `${room.player(h).name} still has ${laid(h)}`);
  }),
  ...onLinks(['server'], 'two wanted players at once each get their own, and one clearing their Heat leaves the other\'s standing', (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.5);
    const z = boulevard(a).z;
    a.sim.policeResponse.roadblocks = [barrier(a, 'blockade_1', z + 50)];
    b.sim.policeResponse.roadblocks = [barrier(b, 'blockade_1', z - 50)]; // the same id: each game counts its own
    for (const h of [a, b]) h.sim.career.heat = HEAT.spikes;
    const hold = (sec: number, heats: [AgentHarness, number][]) => {
      for (let t = 0; t < sec; t += 0.05) {
        for (const [h, heat] of heats) h.sim.career.heat = heat;
        room.tick(0.05);
      }
    };
    hold(0.4, [[a, HEAT.spikes], [b, HEAT.spikes]]);
    expect(laid(a) === laid(b) && a.sim.policeResponse.all.length === 2, `the same two for both: ${laid(a)} / ${laid(b)}`);
    expect(new Set(a.sim.policeResponse.all.map((r) => r.id)).size === 2, 'and told apart');
    hold(0.4, [[a, HEAT.spikes], [b, 0]]);
    expect(own(a).length === 1 && own(b).length === 0 && laid(b) === laid(a), 'only a\'s is left, for both');
  }),
  ...onLinks(['server', 'relay'], 'the helicopter after a guest flies in every game, also for a late joiner, and stays when the host leaves', (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.5);
    for (const h of [a, b]) onlyCrew(h);
    const r = boulevard(b);
    b.cheatTeleport(r.x, r.z, 0);
    const hold = (sec: number) => {
      for (let t = 0; t < sec; t += 0.05) {
        b.sim.career.heat = HEAT.lockdown;
        b.sim.getLocalAgent().health = 100;
        room.tick(0.05);
      }
    };
    hold(9);
    const heli = b.sim.helicopter;
    expect(heli.active && !a.sim.helicopter.active, 'it is after b, not a');
    b.sim.policeResponse.roadblocks = [barrier(b, 'blockade_1', r.z + 60)];
    const c = room.join('c', { delayMs: 40 });
    hold(1);
    const seen = (h: AgentHarness) => h.sim.friendHelicopters.flying.get('b');
    for (const h of [a, c]) {
      const s = seen(h);
      const off = s ? Math.hypot(s.pos.x - heli.pos.x, s.pos.y - heli.pos.y, s.pos.z - heli.pos.z) : Infinity;
      expect(off < 9, `${room.player(h).name} has it ${off.toFixed(1)} m from where b does`); // at 26 m/s and 80 ms late
      expect(s!.lightOn === heli.lightOn && laid(h) === laid(b), 'with its light, and the same roadblocks');
    }
    room.leave(a);
    hold(1);
    expect(b.sim.roomSync.isHost && heli.active && own(b).length === 1, 'the host leaving changes nothing for b');
    expect(seen(c) && laid(c) === laid(b), 'nor for c');
    room.leave(b);
    room.tick(0.5);
    expect(!seen(c) && !laid(c), "b's police go with b");
  }),
  ...onLinks(['server'], "a wanted guest's police get out and shoot at Heat 3, and fire from their cruisers at Heat 5", (room) => {
    for (const heat of [HEAT.shoot, HEAT.citywide]) {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      onlyCrew(a);
      const cop = b.sim.agents.find((x) => x.isPolice && x.vehicleId)!;
      onlyCrew(b, [cop]);
      const cruiser = b.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
      const car = onBoulevard(b), me = b.sim.getLocalAgent();
      if (heat === HEAT.shoot) {
        b.press('enter_exit');
        room.tick(0.3);
        expect(!me.vehicleId, 'b is on foot');
      }
      const gap = heat === HEAT.shoot ? 12 : 20;
      const spot = { x: car.pos.x - 4, y: 0, z: car.pos.z + gap };
      let from: string | null = null;
      for (let t = 0; t < 10 && !from; t += 0.05) {
        b.sim.career.heat = heat;
        if (cruiser.driverId) Object.assign(cruiser, { pos: { ...spot }, yaw: Math.PI / 2, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
        room.tick(0.05);
        if (b.sim.shotEvents.some((e) => e.shooterId === cop.id)) from = cop.vehicleId ? 'cruiser' : 'foot';
      }
      expect(from === (heat === HEAT.shoot ? 'foot' : 'cruiser'), `at Heat ${heat} the officer after a guest should fire (from: ${from})`);
      room.recount(b); // the officer's pistol
      room.leave(b);
      room.leave(a);
    }
  }),
  {
    name: 'shared heat ladder (#47): the crew server and a game on a relay both leave out roadblocks and helicopters that cannot be',
    run: () => {
      const road = HARBOR_CITY.roads.find((r) => r.id === 'road_central_blvd_n')!;
      const good = { id: 'blockade_1', kind: 'blockade', x: road.x, z: road.z, axis: 'x', half: 8.6 };
      const bad: unknown[] = [null, 7, {}, { ...good, id: 5 }, { ...good, kind: 'wall' }, { ...good, axis: 'y' }, { ...good, half: 900 }, { ...good, half: -1 }, { ...good, half: '8' }, { ...good, x: NaN }, { ...good, z: 1e9 }];
      const state = (extra: object) => ({ peerId: 'b', name: 'B', archetype: 'sedan', bayIndex: 2, inVehicle: true, pos: { x: road.x, y: 0, z: road.z }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 3, ts: 0, ...extra });
      const served = (extra: object) => {
        const v = validateClientMessage({ type: 'state', payload: state(extra) });
        expect(v.ok && v.msg.type === 'state', 'a bad detail never costs the player their position');
        return v.msg.payload;
      };
      const relayed = (extra: object) => friendRoadblocks([state(extra) as unknown as PeerStatePacket]);
      for (const b of bad) {
        expect(!served({ roadblocks: [b] }).roadblocks, `the server passed on ${JSON.stringify(b)}`);
        expect(!relayed({ roadblocks: [b] }).length, `a relayed ${JSON.stringify(b)} was put down`);
      }
      expect(!served({ roadblocks: 'x' }).roadblocks && !relayed({ roadblocks: 'x' }).length, 'nor something that is no list');
      const many = Array.from({ length: 40 }, (_, i) => ({ ...good, id: `blockade_${i}`, extra: 'x' }));
      expect(served({ roadblocks: many }).roadblocks!.length === 5 && relayed({ roadblocks: many }).length === 5, 'and no more than the police put down');
      expect(!('extra' in served({ roadblocks: many }).roadblocks![0]) && served({ roadblocks: [good, good] }).roadblocks!.length === 1, 'nothing else, and each once');
      const pos = { x: road.x, y: 40, z: road.z };
      const flying = (heli: unknown) => {
        const f = new FriendHelicopters();
        f.step([state({ heli }) as unknown as PeerStatePacket], 0.1);
        return f.flying.size;
      };
      for (const heli of [null, 5, {}, { pos }, { pos: { x: 1, y: 2 }, yaw: 0 }, { pos: { ...pos, x: 1e9 }, yaw: 0 }, { pos, yaw: 'n' }]) {
        expect(!served({ heli }).heli && !flying(heli), `a helicopter ${JSON.stringify(heli)} got through`);
      }
      expect(served({ heli: { pos, yaw: 1, light: { x: 0 } } }).heli && !served({ heli: { pos, yaw: 1, light: { x: 0 } } }).heli!.light, 'a bad light only costs the light');
      expect(flying({ pos, yaw: 1, light: pos }) === 1, 'a real one flies');
    },
  },
];
