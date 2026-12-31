import { HARBOR_CITY } from '../data/harborCity';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleState } from '../data/types';
import { HEIST_LOCKDOWN_SEC } from '../sim/sharedHeists';
import type { AgentHarness } from './agentHarness';
import { coop, lend, type CoopRoom, type Link } from './coopRoom';

/** Three friends and more, coming and going (#25) */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const scenario = (name: string, run: Parameters<typeof coop>[1], link: Link = 'server') => ({ name: `playing together (#25): ${name}`, run: coop(link, run) as () => void });
const STREET = HARBOR_CITY.spawns.find((s) => s.id === 'spawn_player_sedan')!;
const me = (h: AgentHarness) => h.sim.getLocalAgent();
const said = (h: AgentHarness, text: string) => h.sim.sandbox.eventLog.some((e) => e.text.includes(text));

function heistAt(h: AgentHarness, id: string) {
  const node = h.sim.city.heistNodes.find((n) => n.id === id)!;
  const car = h.sim.getLocalVehicle();
  if (car) car.driverId = null;
  me(h).vehicleId = null;
  h.cheatTeleport(node.x, node.z, node.baseY);
  me(h).masked = true;
  if (node.requiredTool) lend(h, node.requiredTool);
  return node;
}

/** At the wheel in the open street, `ahead` metres along it and standing still */
function drive(h: AgentHarness, ahead: number, yaw = 0): VehicleState {
  const car = h.sim.getLocalVehicle() ?? h.sim.vehicles.find((v) => v.ownerId === me(h).id && !VEHICLE_ARCHETYPES[v.archetype].water)!;
  Object.assign(car, { driverId: me(h).id, speed: 0, yaw, vel: { x: 0, y: 0, z: 0 } });
  car.pos = { ...car.pos, x: STREET.x, z: STREET.z - 14 + ahead };
  me(h).vehicleId = car.id;
  return car;
}

const lengths = (...cars: VehicleState[]) => cars.reduce((sum, v) => sum + VEHICLE_ARCHETYPES[v.archetype].length / 2, 0);

/** Two friends in the street: `a` got out of their car, and `b` sits in theirs, `behind` metres back */
function carInTheWay(room: CoopRoom, behind: number) {
  const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 60 }));
  const theirs = drive(a, 0);
  a.press('enter_exit');
  room.tick(0.5);
  expect(!me(a).vehicleId && b.sim.friendCars.cars.length, "b should see a's parked car");
  return { a, b, theirs, mine: drive(b, -behind) };
}

export const coopLeftoversScenarios: { name: string; run: () => void }[] = [
  ...([20, 150] as const).map((delayMs) =>
    scenario(`three start one heist at once, and both others hear who really has it (whose line takes ${delayMs} ms)`, (room, earned) => {
      const c = room.join('c', { delayMs: 20 }), b = room.join('b', { delayMs: 20 }), a = room.join('a', { delayMs });
      room.tick(1);
      const names = [[a, 'Vinnie'], [b, 'Marisol'], [c, 'Dex']] as const;
      for (const [h, name] of names) h.sim.setPlayerName(name);
      room.tick(0.5);
      const node = heistAt(a, 'heist_synchem_lab');
      heistAt(b, node.id);
      heistAt(c, node.id);
      room.together([[a, { interact: true }], [b, { interact: true }], [c, { interact: true }]]);
      expect([a, b, c].every((h) => h.sim.activeHeist), 'nobody can know of the others yet');
      room.tick(2);
      expect(a.sim.activeHeist && !b.sim.activeHeist && !c.sim.activeHeist, 'one of them has it');
      for (const h of [b, c]) {
        const told = h.sim.sandbox.eventLog.filter((e) => e.text.includes('got here first')).map((e) => e.text);
        expect(told.join() === 'Vinnie got here first.', `${me(h).name} is told "${told.join()}"`);
      }
      room.tick(node.durationSec);
      earned(a, 0, ['cyber_stash']);
    })),
  ...(['relay', 'server'] as const).map((link) => scenario(`a robbed place stays shut for newcomers after the robber left for good, and then opens (${link})`, (room, earned) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.5);
    const node = heistAt(b, 'heist_synchem_lab');
    b.press('interact');
    room.tick(node.durationSec + 0.5);
    earned(b, 0, ['cyber_stash']);
    me(a).pos.x += 30;
    room.tick(5);
    room.leave(b);
    room.tick(1);
    // `Z` has the lowest id of all, so they host the moment they come
    const late = room.join('Z', { delayMs: 40 });
    room.tick(1);
    const left = [a, late].map((h) => h.sim.sharedHeists.lockdown(node.id));
    expect(left[0] > 30 && Math.abs(left[0] - left[1]) < 1, `shut for ${left.map((s) => s.toFixed(1)).join(' s and ')} s`);
    heistAt(late, node.id);
    late.press('interact');
    expect(!late.sim.activeHeist && said(late, 'recently hit'), 'and the newcomer is told');
    // the one who knew leaves too: the word is passed on again
    room.leave(a);
    room.tick(1);
    me(late).pos.x += 30;
    const last = room.join('d', { delayMs: 40 });
    room.tick(1);
    expect(last.sim.sharedHeists.lockdown(node.id) > 25, 'it is shut for the next one as well');
    me(last).pos.x += 30;
    room.tick(HEIST_LOCKDOWN_SEC - 8);
    for (const h of [late, last]) expect(!h.sim.sharedHeists.lockdown(node.id), `it should be open again, not shut for ${h.sim.sharedHeists.lockdown(node.id)} s more`);
  }, link)),
  scenario("a host who becomes a guest at night doesn't keep the night shift's cruisers", (room) => {
    const b = room.join('b');
    const extra = () => b.sim.vehicles.filter((v) => v.id.startsWith('curfew_')).length + b.sim.agents.filter((x) => x.id.startsWith('driver_curfew_')).length;
    const away = () => { // out of the officers' sight, looking all around
      drive(b, 0);
      for (let i = 0; i < 40; i++) {
        me(b).yaw += Math.PI / 2;
        b.sim.career.heat = 0;
        room.tick(1);
      }
    };
    const { dayLengthSec } = b.sim.career;
    b.sim.townClock.timeSec = ((23 + 18) % 24) / 24 * dayLengthSec;
    away();
    expect(extra() > 0, 'the host gets a night shift');
    const a = room.join('a');
    away();
    expect(a.sim.roomSync.isHost && !b.sim.roomSync.isHost, 'a hosts now');
    expect(!extra(), `b still has ${extra()} of the night shift`);
  }, 'relay'),
  scenario("a friend's parked car stops yours: the crash hurts both cars (#750), and nobody is hurt or pushed around", (room) => {
    const { a, b, theirs, mine } = carInTheWay(room, 14);
    const was = { ...theirs.pos }, health = [me(a).health, me(b).health], cars = [mine.health, theirs.health];
    room.tick(3, [[b, { throttle: 1 }]]);
    const gap = theirs.pos.z - mine.pos.z;
    expect(gap > lengths(mine, theirs) - 0.1 && gap < lengths(mine, theirs) + 3, `b should stand at its bumper, is ${gap.toFixed(1)} m from its middle`);
    expect(Math.abs(mine.pos.y - was.y) < 0.3 && Math.abs(mine.speed) < 2, `b was thrown: ${mine.pos.y.toFixed(1)} m up at ${mine.speed.toFixed(1)} m/s`);
    expect(Math.hypot(theirs.pos.x - was.x, theirs.pos.z - was.z) < 0.01, "a's car should not move");
    expect([me(a).health, me(b).health].join() === health.join(), 'nobody is hurt');
    expect(theirs.health < cars[1] && mine.health < cars[0], `the crash dents both cars: a's ${cars[1]} to ${theirs.health}, b's ${cars[0]} to ${mine.health}`);
    room.tick(2, [[b, { throttle: -1 }]]);
    expect(theirs.pos.z - mine.pos.z > gap + 3, 'b can back away');
  }),
  scenario("a friend at the wheel who stands still stops you too, and is passed once they drive", (room) => {
    const [a, b] = ['a', 'b'].map((n) => room.join(n, { delayMs: 60 }));
    const theirs = drive(a, 0);
    const mine = drive(b, -14);
    room.tick(0.5);
    room.tick(3, [[b, { throttle: 1 }]]);
    const gap = theirs.pos.z - mine.pos.z;
    expect(gap > lengths(mine, theirs) - 0.1, `b is ${gap.toFixed(1)} m from its middle`);
    const at = mine.pos.z;
    room.tick(3, [[a, { throttle: 1 }], [b, { throttle: 1 }]]);
    expect(mine.pos.z > at + 5, 'b follows when a drives off');
  }),
  scenario('a friend who parks on top of you, or in your only way out, never traps you', (room) => {
    const { b, theirs, mine } = carInTheWay(room, 14);
    room.tick(3, [[b, { throttle: 1 }]]);
    expect(mine.pos.z < theirs.pos.z, 'it stops them at first');
    room.tick(5, [[b, { throttle: 1 }]]);
    expect(mine.pos.z > theirs.pos.z, 'whoever keeps pushing gets past in the end');
    // b's car stands in the very spot where a's shows up
    const [c] = [room.join('c', { delayMs: 60 })];
    const on = drive(c, 1);
    const spot = { ...on.pos };
    room.tick(0.5);
    expect(Math.hypot(on.pos.x - spot.x, on.pos.z - spot.z) < 0.3, 'c is not thrown out of the spot');
    room.tick(1.5, [[c, { throttle: 1 }]]);
    expect(on.pos.z > spot.z + 5, `c drives off, got ${(on.pos.z - spot.z).toFixed(1)} m`);
  }),
];
