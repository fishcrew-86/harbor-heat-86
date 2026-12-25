import { readFileSync } from 'node:fs';
import { GUNS } from '../data/gunConfig';
import { pedestrianCrossings } from '../data/streetLayout';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { createPopulation } from '../sim/pedestrians';
import { MAX_BROKEN_GLASS } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { navFile } from './bakeNav';
import { coop, type CoopRoom, type Link } from './coopRoom';

/** Windows friends break (#25). Ids sort by name, so `a` hosts whenever they are there. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const fronts = (h: AgentHarness) => h.sim.glass.windows.filter((p) => p.id.endsWith('/front/1'));
const isBroken = (h: AgentHarness, id: string) => h.sim.glass.broken.has(id);
const quiet = (h: AgentHarness, id: string) => h.sim.glass.historical.has(id);

/** On foot with a loaded pistol, `far` metres in front of a window */
function aimAt(room: CoopRoom, h: AgentHarness, pane: ReturnType<typeof fronts>[number], far = 4): void {
  const me = h.sim.getLocalAgent(), car = h.sim.getLocalVehicle();
  if (car) Object.assign(car, { driverId: null, speed: 0, vel: { x: 0, y: 0, z: 0 } });
  me.vehicleId = null;
  me.masked = true; // guns stay under the coat without one
  me.slots = [null, null, null];
  me.activeSlot = 0;
  const gun = createItem('sidearm', me.pos);
  gun.ammo = GUNS.sidearm.magazine;
  h.sim.items.push(gun);
  giveItemToAgent(me, gun);
  h.cheatTeleport(pane.x + Math.sin(pane.yaw) * far, pane.z + Math.cos(pane.yaw) * far, pane.y - 1.7, pane.yaw + Math.PI);
  me.pitch = 0;
  room.recount(h);
}

/** Someone on the pavement in this player's town, near the window. Police are gone, so only they can tell. */
function bystander(h: AgentHarness, pane: ReturnType<typeof fronts>[number]) {
  for (const a of h.sim.agents) if (a.isPolice) a.alive = false;
  const pop = (h.sim.population = createPopulation(JSON.parse(readFileSync(navFile, 'utf8')), pedestrianCrossings(h.sim.city), 1));
  pop.place(pop.people[0].id, { x: pane.x + Math.sin(pane.yaw) * 6, y: pane.y - 1.7, z: pane.z + Math.cos(pane.yaw) * 6 }, 20);
  return pop.people[0];
}

/** Counts how often this game breaks each pane: every time is a crash of glass on screen and in the ears */
function countBreaks(h: AgentHarness): string[] {
  const breaks: string[] = [];
  const { broken } = h.sim.glass;
  const set = broken.set.bind(broken);
  broken.set = (id, pane) => {
    breaks.push(id);
    return set(id, pane);
  };
  return breaks;
}

/** A car at speed, 4 m before the `n`th glass shop door */
function chargeDoor(h: AgentHarness, driverId: string, n: number): string[] {
  const door = h.sim.doors.filter((d) => d.def.kind === 'swing' && !d.def.solid && !d.def.id.includes('_top_'))[n].def;
  const car = h.sim.getLocalVehicle()!;
  Object.assign(car, {
    driverId, pos: { x: door.x + door.nx * 4, y: door.baseY, z: door.z + door.nz * 4 },
    yaw: Math.atan2(-door.nx, -door.nz), vel: { x: -door.nx * 12, y: 0, z: -door.nz * 12 }, speed: 12,
  });
  return [`${door.id}/1`, `${door.id}/-1`];
}

const onLinks = (links: readonly Link[], name: string, run: Parameters<typeof coop>[1]) =>
  links.map((link) => ({ name: `friend glass (#25): ${name} (${link})`, run: coop(link, run) }));
const ALL = ['server', 'relay', 'tabs'] as const;
const FAR = ['server', 'relay'] as const;

export const friendGlassScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...onLinks(ALL, 'a guest shoots a window: it breaks at once, for everyone, once, and for who joins later', (room) => {
    const a = room.join('a', { delayMs: 40 }), b = room.join('b', { delayMs: 40 });
    room.tick(0.6);
    const [pane] = fronts(b);
    const breaks = [a, b].map(countBreaks);
    aimAt(room, b, pane);
    room.together([[b, { fireSidearm: true }]]);
    expect(isBroken(b, pane.id) && !isBroken(a, pane.id), 'b must not wait for anyone');
    room.tick(0.4);
    expect(isBroken(a, pane.id) && !quiet(a, pane.id), 'a should see and hear it break');
    b.press('fire');
    room.tick(0.6);
    expect(breaks.every((ids) => ids.join() === pane.id), `broke ${JSON.stringify(breaks)}`);
    const c = room.join('c', { delayMs: 40 });
    room.tick(0.6);
    expect(isBroken(c, pane.id) && quiet(c, pane.id), 'c finds it broken, without the crash');
    room.recount(b);
  }),
  ...onLinks(FAR, 'two shoot the same window at the same moment: one crash each', (room) => {
    const [a, b, c] = ['a', 'b', 'c'].map((n) => room.join(n, { delayMs: 60 }));
    room.tick(0.6);
    const [pane] = fronts(b);
    const breaks = [a, b, c].map(countBreaks);
    aimAt(room, b, pane, 5);
    aimAt(room, c, pane, 4);
    room.together([[b, { fireSidearm: true }], [c, { fireSidearm: true }]]);
    expect(isBroken(b, pane.id) && isBroken(c, pane.id) && !isBroken(a, pane.id), 'both broke it themselves');
    room.tick(0.6);
    expect(breaks.every((ids) => ids.join() === pane.id), `broke ${JSON.stringify(breaks)}`);
    const kept = room.server?.room.getSnapshot().brokenGlassIds;
    expect(!kept || kept.join() === pane.id, `the server remembers ${kept}`);
    room.recount(b);
    room.recount(c);
  }),
  ...onLinks(FAR, "a guest's window brings nobody after the host, and the host's own still does", (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const [first, second] = fronts(b);
    const near = bystander(a, first);
    aimAt(room, b, first);
    b.press('fire');
    room.tick(0.3);
    expect(isBroken(a, first.id) && !near.call, 'a bystander in a\'s town must not call it in');
    room.tick(12);
    for (const h of [a, b]) expect(!h.sim.perception.zones.length && !h.sim.career.heat, `${room.player(h).name} has police looking`);

    const witness = bystander(a, second);
    a.sim.glass.shoot({ ...second, x: second.x + Math.sin(second.yaw), z: second.z + Math.cos(second.yaw) },
      { ...second, x: second.x - Math.sin(second.yaw), z: second.z - Math.cos(second.yaw) });
    room.tick(0.1);
    expect(witness.call, "a's own window is still heard");
  }),
  ...onLinks(FAR, 'a guest drives through a shop door, but the traffic only they see breaks nothing', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const cop = b.sim.agents.find((x) => x.isBot)!;
    const spared = chargeDoor(b, cop.id, 0);
    room.tick(0.5);
    expect(!spared.some((id) => isBroken(b, id) || isBroken(a, id)), "a bot's car broke the door");
    const doors = chargeDoor(b, b.sim.getLocalAgent().id, 1);
    room.tick(0.8);
    expect(doors.every((id) => isBroken(b, id) && isBroken(a, id)), 'both leaves should be broken for both');
  }),
  ...onLinks(FAR, 'whoever hosts, windows break and stay broken', (room) => {
    const b = room.join('b'), c = room.join('c');
    room.tick(0.5);
    const [one, two, three] = fronts(b);
    const shoot = (h: AgentHarness, pane: typeof one) => {
      aimAt(room, h, pane);
      h.press('fire');
      room.recount(h);
    };
    shoot(c, one);
    const a = room.join('a'); // hosts from now on
    shoot(c, two);
    room.tick(0.5);
    expect([a, b].every((h) => isBroken(h, one.id) && isBroken(h, two.id)), 'broken while the host changed');
    room.crash(a);
    shoot(c, three); // nobody has noticed yet that a is gone
    room.tick(0.3);
    expect(isBroken(b, three.id), 'the next host takes it too');
    room.tick(45);
    const d = room.join('d');
    room.tick(0.5);
    expect([one, two, three].every((p) => isBroken(d, p.id) && quiet(d, p.id)), 'd finds all three');
  }),
  ...onLinks(FAR, 'made-up panes break nothing', (room) => {
    const a = room.join('a'), b = room.join('b');
    room.tick(0.5);
    const real = fronts(b)[0].id;
    for (const ids of [['nowhere/front/1', '__proto__', real.toUpperCase()], [7, null, {}], 'x']) b.sim.roomSync.sendGlassBreak(ids as never);
    room.tick(0.3);
    expect(!a.sim.glass.broken.size, `broke ${[...a.sim.glass.broken.keys()]}`);
    b.sim.roomSync.sendGlassBreak([real]);
    room.tick(0.3);
    expect(isBroken(a, real) && a.sim.glass.broken.size === 1, 'and a real one still breaks');
  }),
  {
    name: 'friend glass (#25): the server remembers every pane in town, and not endless made-up ones',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const all = [...b.sim.glass.windows.map((p) => p.id), ...b.sim.doors.flatMap((d) => ['1', '-1', 'top'].map((part) => `${d.def.id}/${part}`))];
      expect(all.length < MAX_BROKEN_GLASS, `${all.length} panes don't fit`);
      b.sim.roomSync.sendGlassBreak(all);
      for (let n = 0; n < 3; n++) b.sim.roomSync.sendGlassBreak(Array.from({ length: 900 }, (_, i) => `junk/${n}/${i}`));
      room.tick(0.5);
      expect(b.sim.glass.windows.every((p) => isBroken(a, p.id)), 'every window in one message');
      expect(room.server!.room.getSnapshot().brokenGlassIds.length === MAX_BROKEN_GLASS, 'the list has an end');
    }),
  },
  {
    name: 'friend glass (#25): a window broken while the connection was down breaks for the others when it is back',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const [mine, theirs] = fronts(b);
      const breaks = [a, b].map(countBreaks);
      room.drop(b);
      aimAt(room, b, mine);
      b.press('fire');
      aimAt(room, a, theirs);
      a.press('fire');
      room.tick(1);
      expect(!isBroken(a, mine.id) && !isBroken(b, theirs.id), 'neither can know yet');
      room.back(b);
      room.tick(6);
      expect(breaks.every((ids) => ids.length === 2) && isBroken(a, mine.id) && isBroken(b, theirs.id), `broke ${JSON.stringify(breaks)}`);
      const c = room.join('c');
      expect(isBroken(c, mine.id) && isBroken(c, theirs.id), 'and c finds both');
      room.recount(a);
      room.recount(b);
    }),
  },
];
