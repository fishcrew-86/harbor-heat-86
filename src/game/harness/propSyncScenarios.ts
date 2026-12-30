import type { PropWire } from '../../../server/types';
import { MAX_KNOCKED_PROPS, validateClientMessage } from '../../../server/validators';
import { HOST_GRACE_SEC, PropField, type CarBody, type PropBody } from '../sim/propCollision';
import type { GameSimulation } from '../sim/simulation';
import type { AgentHarness } from './agentHarness';
import { coop, type Link } from './coopRoom';

/** Knocked street props look the same for every player in a room (#141). Ids sort by name, so `a` hosts whenever they are there. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const alongZ = (speed: number) => ({ x: 0, y: 0, z: speed });

/** A car driving through a light prop at 12 m/s, as the prop field sees it. `dir`: along +Z or -Z. */
function ram(sim: GameSimulation, prop: PropBody, dir = 1): void {
  const pos = { x: prop.rest.x, y: prop.rest.y, z: prop.rest.z - 2.6 * dir }; // just short of it
  const car: CarBody = { pos, vel: alongZ(12 * dir), yaw: dir > 0 ? 0 : Math.PI, width: 1.9, length: 4.6, height: 1.4, mass: 1300 };
  sim.props.knockByVehicles([car], sim.elapsedSec, 1 / 60);
}

const body = (h: AgentHarness, id: string) => h.sim.props.bodies.find((b) => b.id === id)!;
const down = (h: AgentHarness, id: string) => h.sim.props.isKnocked(id);
const left = (h: AgentHarness, id: string) => body(h, id).knockedUntil - h.sim.elapsedSec;
const gap = (a: PropBody, b: PropBody) => Math.hypot(a.rigid!.pos.x - b.rigid!.pos.x, a.rigid!.pos.y - b.rigid!.pos.y, a.rigid!.pos.z - b.rigid!.pos.z);

/** Light props with nobody's car or person near them in any of these games */
function quietProps(...games: AgentHarness[]): PropBody[] {
  const taken = games.flatMap((h) => [...h.sim.vehicles, ...h.sim.agents].map((o) => o.pos));
  const found = games[0].sim.props.bodies.filter((p) => p.knockable && taken.every((t) => Math.hypot(t.x - p.rest.x, t.z - p.rest.z) > 40));
  expect(found.length > 5, 'the map should have some quiet props');
  return found;
}

/** This player's police car with its officer at the wheel, about to drive through the prop */
function cruiserAt(h: AgentHarness, prop: PropBody) {
  const car = h.sim.vehicles.find((v) => v.archetype === 'police' && h.sim.agents.some((a) => a.id === v.driverId && a.isBot))!;
  Object.assign(car, { pos: { x: prop.rest.x, y: prop.rest.y, z: prop.rest.z - 4 }, yaw: 0, vel: alongZ(12), speed: 12 });
  return car;
}

const onLinks = (links: readonly Link[], name: string, run: Parameters<typeof coop>[1]) =>
  links.map((link) => ({ name: `props (#141): ${name} (${link})`, run: coop(link, run) }));
const ALL = ['server', 'relay', 'tabs'] as const;
const FAR = ['server', 'relay'] as const;

export const propSyncScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...onLinks(ALL, 'a lamp one player knocks down lies in the same spot for the other, and a late joiner sees it too', (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.6);
    const lamp = quietProps(a, b).find((p) => p.asset === 'street_lamp')!;
    ram(b.sim, lamp);
    room.tick(0.2);
    expect(down(a, lamp.id), 'the host should see the lamp go down');
    expect(!a.sim.props.solid().includes(body(a, lamp.id).box), 'a knocked lamp should stop blocking on the host too');
    const early = room.join('c', { delayMs: 40 });
    room.tick(13);
    const mine = body(b, lamp.id);
    for (const h of [a, early]) {
      const theirs = body(h, lamp.id);
      expect(mine.rigid!.asleep && theirs.rigid?.asleep, 'the lamp should come to rest for everyone');
      expect(gap(mine, theirs) < 0.02, `the lamp should rest in the same place for everyone (${gap(mine, theirs).toFixed(3)} m apart)`);
    }
    const late = room.join('d', { delayMs: 40 });
    room.tick(0.4);
    expect(down(late, lamp.id) && gap(body(late, lamp.id), mine) < 0.02, 'a player joining later should see the lamp lying where it fell');
    expect(Math.abs(left(late, lamp.id) - left(b, lamp.id)) < 0.5, `a late joiner should get the same time until it stands up: ${left(late, lamp.id)}, ${left(b, lamp.id)}`);
  }),
  ...onLinks(ALL, 'only the host stands knocked props back up, and they rise for everyone together', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [prop] = quietProps(a, b);
    ram(a.sim, prop);
    room.tick(0.5);
    expect(down(b, prop.id), 'the guest should see the host knock it');
    // the guest's own timer runs out first: it waits for the host
    body(b, prop.id).knockedUntil = b.sim.elapsedSec;
    room.tick(0.3);
    expect(down(b, prop.id), 'a guest does not stand a prop up on its own');
    b.sim.roomSync['transmit']({ type: 'props_up', peerId: 'b', ids: [prop.id] });
    room.tick(0.2);
    expect(down(a, prop.id) && room.server?.room['knocked'].has(prop.id) !== false, 'and nobody listens to a guest who says so');
    body(a, prop.id).knockedUntil = a.sim.elapsedSec;
    room.tick(0.3);
    expect(!down(a, prop.id) && !down(b, prop.id), 'both should see it standing again');
    expect(b.sim.props.solid().includes(body(b, prop.id).box), 'standing again, it blocks for the guest too');
    const c = room.join('c');
    room.tick(0.3);
    expect(!down(c, prop.id), 'and it stands for a newcomer');
  }),
  ...onLinks(ALL, 'when the host leaves, the next one stands the props up', (room) => {
    const a = room.join('a'), b = room.join('b'), c = room.join('c');
    room.tick(0.5);
    const [one, two] = quietProps(a, b, c);
    ram(a.sim, one);
    ram(c.sim, two);
    room.tick(0.5);
    room.crash(a);
    room.tick(45);
    expect([b, c].every((h) => down(h, one.id) && down(h, two.id)), 'nothing changes when the host goes');
    for (const p of [one, two]) body(b, p.id).knockedUntil = b.sim.elapsedSec;
    room.tick(0.3);
    expect([b, c].every((h) => !down(h, one.id) && !down(h, two.id)), 'b hosts now, so both stand up for b and c');
  }),
  ...onLinks(FAR, 'a prop stands up without the host once its word is long overdue', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [prop] = quietProps(a, b);
    ram(a.sim, prop);
    room.tick(0.5);
    a.sim.props.standUp([prop.id], a.sim.elapsedSec + 10); // the message about it was lost
    body(b, prop.id).knockedUntil = b.sim.elapsedSec;
    room.tick(HOST_GRACE_SEC - 1);
    expect(down(b, prop.id), 'not yet');
    room.tick(2);
    expect(!down(b, prop.id), 'it must not lie there for ever');
  }),
  ...onLinks(ALL, "the host's bots and the cruisers after you knock props over for everyone, a guest's other bots do not", (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [one, two, three] = quietProps(a, b).filter((p) => p.asset === 'street_lamp');
    const car = cruiserAt(b, one);
    room.tick(0.5);
    expect(!down(a, one.id) && !down(b, one.id), "a car only the guest's game has knocked a lamp over");
    expect(car.pos.z > one.rest.z + 0.5, `and the lamp must not hold it up either: ${(car.pos.z - one.rest.z).toFixed(1)} m past`);
    b.sim['sharedPolice']['chasedAt'].set(car.id, b.sim.elapsedSec);
    cruiserAt(b, two);
    room.tick(0.5);
    expect(down(a, two.id) && down(b, two.id), 'everyone sees a cruiser that is after the guest, so it knocks lamps over');
    cruiserAt(a, three);
    room.tick(0.5);
    expect(down(a, three.id) && down(b, three.id), "the host's bots do too");
  }),
  ...onLinks(ALL, 'a prop does not stand up under a friend, on foot or in a car', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [walk, drive] = quietProps(a, b);
    const me = b.sim.getLocalAgent(), car = b.sim.getLocalVehicle()!;
    const due = (p: PropBody) => {
      ram(a.sim, p);
      body(a, p.id).knockedUntil = a.sim.elapsedSec + 0.5;
    };
    due(drive);
    Object.assign(car, { pos: { ...drive.rest }, vel: { x: 0, y: 0, z: 0 }, speed: 0 });
    room.tick(1.5);
    expect(down(a, drive.id) && down(b, drive.id), "it stood up inside a friend's car");
    // out of the car, which stays there
    Object.assign(car, { driverId: null });
    me.vehicleId = null;
    due(walk);
    b.cheatTeleport(walk.rest.x, walk.rest.z, walk.rest.y);
    room.tick(1.5);
    expect(down(a, walk.id) && down(b, walk.id), 'it stood up on top of a friend');
    expect(down(a, drive.id) && down(b, drive.id), 'it stood up inside the car a friend left there');
    b.cheatTeleport(walk.rest.x + 12, walk.rest.z, walk.rest.y);
    room.tick(0.5);
    expect(!down(a, walk.id) && !down(b, walk.id), 'once they are gone it stands up');
  }),
  ...onLinks(ALL, 'two players hit the same prop at the same moment: it still ends up in one place', (room) => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 60 }));
    room.tick(0.6);
    const [prop, late] = quietProps(a, b, c);
    ram(a.sim, prop);
    ram(b.sim, prop, -1);
    room.tick(13);
    for (const h of [b, c]) expect(gap(body(a, prop.id), body(h, prop.id)) < 0.02, `${gap(body(a, prop.id), body(h, prop.id)).toFixed(2)} m apart`);
    // b hits one just as the host stands it up
    ram(a.sim, late);
    room.tick(13);
    body(a, late.id).knockedUntil = a.sim.elapsedSec;
    const there = body(b, late.id);
    there.rigid!.lastStruck = b.sim.elapsedSec;
    there.rigid!.asleep = false;
    there.mine = true;
    b.sim.props['outgoing'].add(late.id);
    room.tick(13);
    expect([a, b, c].every((h) => down(h, late.id) === down(a, late.id)), `down for ${[a, b, c].map((h) => down(h, late.id))}`);
  }),
  ...onLinks(FAR, 'a prop kicked while a friend was away lies in one place again once they are back', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [prop] = quietProps(a, b);
    ram(b.sim, prop);
    room.tick(8);
    room.drop(b);
    room.tick(5);
    const lying = body(a, prop.id), was = { ...lying.rigid!.pos };
    a.sim.props.knockByVehicles([{ pos: { x: was.x, y: lying.rest.y, z: was.z - 1 }, vel: alongZ(12), yaw: 0, width: 1.9, length: 4.6, height: 1.4, mass: 1300 }], a.sim.elapsedSec, 1 / 60);
    room.tick(8);
    const now = { ...lying.rigid!.pos };
    expect(Math.hypot(now.x - was.x, now.z - was.z) > 1, 'a should have kicked it away');
    room.back(b);
    room.tick(6);
    expect(gap(lying, body(b, prop.id)) < 0.02 && Math.hypot(now.x - lying.rigid!.pos.x, now.z - lying.rigid!.pos.z) < 0.02, `${gap(lying, body(b, prop.id)).toFixed(2)} m apart`);
  }),
  ...onLinks(FAR, 'bad news of props changes nothing, and good news still does', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [prop, other] = quietProps(a, b);
    ram(b.sim, other);
    const [good] = b.sim.props.snapshot(b.sim.elapsedSec);
    good.id = prop.id;
    const bad = [null, 7, {}, { ...good, id: 'nowhere_1' }, { ...good, remainingSec: null }, { ...good, pos: { x: null, y: 0, z: 0 } }, { ...good, q: { w: 0, x: 0, y: 0, z: 0 } }, { ...good, ang: undefined }];
    for (const p of bad) b.sim.roomSync.sendProps([p] as PropWire[]);
    room.tick(0.3);
    expect(!down(a, prop.id), 'a bad one knocked it over');
    b.sim.roomSync.sendProps([good]);
    room.tick(0.3);
    expect(down(a, prop.id) && [a, b].every((h) => h.sim.props.bodies.every((x) => !x.rigid || Number.isFinite(x.rigid.pos.x))), 'a good one still falls');
  }),
  {
    name: 'props (#141): the crew server checks every number, and lets every prop on the map through',
    run: (h) => {
      const { props } = h.sim;
      for (const p of props.bodies.filter((b) => b.knockable)) ram(h.sim, p);
      const all = props.snapshot(h.sim.elapsedSec);
      const ok = (list: unknown) => validateClientMessage(JSON.parse(JSON.stringify({ type: 'props', props: list }))).ok;
      expect(all.length > 100 && all.length < MAX_KNOCKED_PROPS, `${all.length} props`);
      const refused = all.filter((p) => !ok([p]));
      expect(!refused.length, `refused ${JSON.stringify(refused[0])}`);
      const [p] = all, v = { x: 0, y: 0, z: 0 };
      const bad = [
        { ...p, id: 'a b' }, { ...p, remainingSec: -1 }, { ...p, remainingSec: 1e9 }, { ...p, remainingSec: '9' }, { ...p, pos: { ...v, x: 1e6 } }, { ...p, pos: null },
        { ...p, vel: { ...v, y: NaN } }, { ...p, ang: { ...v, z: 1e9 } }, { ...p, q: { w: 0, ...v } }, { ...p, q: { w: 5, ...v } }, { ...p, q: { w: 1 } }, { ...p, asleep: 1 }, null,
      ];
      for (const b of bad) expect(!ok([p, b]), `let ${JSON.stringify(b)} through`);
      expect(ok(all.slice(0, 64)) && !ok(all.slice(0, 65)) && !ok([]) && !ok('x'), 'the list has an end');
      const up = (ids: unknown) => validateClientMessage({ type: 'props_up', ids }).ok;
      expect(up(all.map((x) => x.id)) && !up([]) && !up([7]) && !up('x') && !up(Array(MAX_KNOCKED_PROPS + 1).fill('p')), 'and so has the other');
    },
  },
  {
    name: 'props (#141): the server remembers what someone alone knocked over, not endless made-up ones, and tidies up after the last player',
    run: coop('server', (room) => {
      const a = room.join('a');
      room.tick(0.3);
      const [prop] = quietProps(a);
      ram(a.sim, prop);
      room.tick(5);
      const good = a.sim.props.snapshot(a.sim.elapsedSec)[0];
      a.sim.roomSync.sendProps(Array.from({ length: MAX_KNOCKED_PROPS + 200 }, (_, i) => ({ ...good, id: `junk_${i}`, remainingSec: 1 })));
      room.tick(0.3);
      expect(room.server!.room['knocked'].size === MAX_KNOCKED_PROPS, `the list has an end: ${room.server!.room['knocked'].size}`);
      const b = room.join('b');
      expect(down(b, prop.id) && Math.abs(left(b, prop.id) - left(a, prop.id)) < 0.5, 'b finds it lying there, for as long as a does');
      room.leave(a);
      room.leave(b);
      room.tick(1);
      const c = room.join('c');
      room.tick(0.3);
      expect(!down(c, prop.id), 'the next visit starts tidy');
    }),
  },
  {
    name: 'props (#141): what was knocked over while the connection was down falls for the others when it is back',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const [mine, theirs] = quietProps(a, b);
      room.drop(b);
      ram(b.sim, mine);
      ram(a.sim, theirs);
      room.tick(1);
      expect(!down(a, mine.id) && !down(b, theirs.id), 'neither can know yet');
      room.back(b);
      room.tick(6);
      expect([a, b].every((h) => down(h, mine.id) && down(h, theirs.id)), 'both know of both');
    }),
  },
  {
    name: 'props (#141): news that arrives as the clock starts, with no time left, is still of a prop that is down',
    run: (h) => {
      const prop = h.sim.props.bodies.find((p) => p.knockable)!;
      ram(h.sim, prop);
      const [news] = h.sim.props.snapshot(h.sim.elapsedSec);
      const field = new PropField(h.sim.city);
      field.receive([{ ...news, remainingSec: 0 }], 0);
      expect(field.isKnocked(prop.id), 'lying there but counted as standing');
      expect(field.respawn(0.1, []).join() === prop.id && !field.isKnocked(prop.id), 'and it can stand up');
      field.receive([{ ...news, remainingSec: NaN }, { ...news, pos: { ...news.pos, y: Infinity } }], 5);
      expect(!field.isKnocked(prop.id), 'numbers that are none are no news');
    },
  },
  {
    name: 'props (#141): playing alone, knocked props still stand back up on their own',
    run: (h) => {
      const { sim } = h;
      const [prop] = quietProps(h);
      ram(sim, prop);
      expect(sim.props.isKnocked(prop.id), 'it should go down');
      prop.knockedUntil = sim.elapsedSec;
      h.wait(0.3);
      expect(!sim.props.isKnocked(prop.id), 'alone you are the host: it stands back up');
    },
  },
];
