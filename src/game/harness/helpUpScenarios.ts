import { validateClientMessage } from '../../../server/validators';
import { HELP_UP } from '../sim/helpUp';
import { KNOCKDOWN } from '../sim/playerKnockdown';
import type { AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Both on foot on an open road, `b` `gap` m ahead of `a`, then `b` knocked out cold where they stand */
function downBeside(room: CoopRoom, a: AgentHarness, b: AgentHarness, gap: number): void {
  const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
  for (const [h, ahead] of [[a, 0], [b, gap]] as const) {
    const car = h.sim.getLocalVehicle();
    if (car) Object.assign(car, { driverId: null, pos: { ...car.pos, x: car.pos.x + 30 } });
    h.sim.getLocalAgent().vehicleId = null;
    h.cheatTeleport(road.x + 4, road.z + ahead, 0, ahead ? Math.PI : 0);
  }
  room.tick(0.5);
  const you = b.sim.getLocalAgent();
  you.health = 0;
  b.sim.knockdown.knock(you, { ...you.pos, y: you.pos.y + 1 }, { x: 0, y: 0.3, z: 0 }, true);
  room.tick(0.5);
  expect(a.sim.getSnapshot().peers.find((p) => p.peerId === b.sim.roomSync.peerId)?.fallen, 'a should see b lying there');
}

const helpUps = (room: CoopRoom) => room.sent.filter((s) => s.msg.type === 'help_up').length;
/** Holding [E] for `sec`, pressed on the first step */
function holdE(room: CoopRoom, h: AgentHarness, sec: number): void {
  room.together([[h, { interact: true, interactHeld: true }]]);
  room.tick(sec, [[h, { interactHeld: true }]]);
}

export const helpUpScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'help up (#753): holding [E] over a downed friend gets them up sooner, on more health, and only after the full hold',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      downBeside(room, a, b, 1.2);
      const you = b.sim.getLocalAgent(), name = you.name;
      expect(a.sim.getSnapshot().contextPrompt === `[E] Hold to help ${name} up`, `a is offered it, not "${a.sim.getSnapshot().contextPrompt}"`);

      holdE(room, a, HELP_UP.holdSec * 0.6);
      const snap = a.sim.getSnapshot();
      const ring = a.sim.helpUp.view();
      expect(ring && ring.part > 0.5 && ring.label === `HELPING ${name.toUpperCase()} UP`, `a sees the ring fill (${JSON.stringify(ring)})`);
      expect(snap.contextPrompt === 'Keep holding [E]' && snap.robProgress === null, `the ring, and no bar as well ("${snap.contextPrompt}")`);
      room.tick(0.3); // let go early
      expect(helpUps(room) === 0 && b.sim.knockdown.down && you.health === 0, 'letting go early does nothing');
      expect(a.sim.helpUp.view() === null, 'and the ring goes');

      holdE(room, a, HELP_UP.holdSec + 0.1);
      room.tick(0.2);
      expect(helpUps(room) === 1, `one message once the hold is full, not ${helpUps(room)}`);
      const rising = b.sim.knockdown.state;
      expect(rising && rising.rise > 0, 'b is getting up');
      expect(rising.sec < KNOCKDOWN.downSec + KNOCKDOWN.outSec, `sooner than alone (${rising.sec.toFixed(1)} s after the fall)`);
      const hp: number = you.health;
      expect(hp === HELP_UP.health, `b gets up on ${HELP_UP.health} HP, not ${hp}`);
      expect(b.sim.sandbox.eventLog.some((e) => e.text.startsWith(`${a.sim.getLocalAgent().name} helped you up`)), 'b is told who helped');
      room.tick(KNOCKDOWN.riseSec + 0.5);
      expect(!b.sim.knockdown.down && (you.health as number) === HELP_UP.health, 'b is back on their feet');
      expect(!a.sim.getSnapshot().peers.find((p) => p.peerId === b.sim.roomSync.peerId)?.fallen, 'and a sees them standing');
    }),
  },
  {
    name: 'help up (#859): a friend down beside a painting comes before cutting it, but not once you are cutting',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      downBeside(room, a, b, 1.2);
      const me = a.sim.getLocalAgent(), { canvases } = a.sim;
      canvases.hang({ id: 'beside', x: me.pos.x, y: me.pos.y + 1.6, z: me.pos.z + 1, yaw: Math.PI, w: 1.6, h: 1.1 });
      expect(canvases.prompt(me), 'the painting is in reach');
      const said = a.sim.getSnapshot().contextPrompt;
      expect(said?.includes('Hold to help'), `the friend comes first, not "${said}"`);
      holdE(room, a, HELP_UP.holdSec + 0.1);
      room.tick(0.2);
      expect(!canvases.active && helpUps(room) === 1, 'and [E] helps them rather than cutting');
      room.tick(KNOCKDOWN.riseSec + 1);
      room.together([[a, { interact: true }]]);
      expect(canvases.active, 'once they are up, [E] cuts');
    }),
  },
  {
    name: 'help up (#753): from too far away there is no prompt, and a message sent anyway does nothing',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      downBeside(room, a, b, 7);
      expect(!a.sim.getSnapshot().contextPrompt?.includes('help'), `no prompt 7 m away ("${a.sim.getSnapshot().contextPrompt}")`);
      holdE(room, a, HELP_UP.holdSec + 0.5);
      expect(helpUps(room) === 0, 'holding [E] from there sends nothing');
      room.tick(HELP_UP.holdSec);
      room.click(a, (sim) => sim.roomSync.sendHelpUp(b.sim.roomSync.peerId));
      room.tick(0.3);
      const you = b.sim.getLocalAgent();
      expect(helpUps(room) === 1 && b.sim.knockdown.down && b.sim.knockdown.state!.rise === 0 && you.health === 0, 'b, 7 m away, stays down');
      for (let t = 0; t < KNOCKDOWN.maxSec + 2 && b.sim.knockdown.down; t += 0.25) room.tick(0.25);
      const hp: number = you.health;
      expect(hp === KNOCKDOWN.wakeHealth, `b gets up alone, on ${KNOCKDOWN.wakeHealth} HP, not ${hp}`);
    }),
  },
  {
    name: 'help up (#753): the crew server refuses bad messages, and a downed game refuses one sent too soon or about someone else',
    run: coop('server', (room) => {
      for (const bad of [{ type: 'help_up' }, { type: 'help_up', to: 7 }, { type: 'help_up', to: '../b' }, { type: 'help_up', to: 'x'.repeat(65) }, { type: 'help_up', to: '' }]) {
        expect(!validateClientMessage(bad).ok, `the server refuses ${JSON.stringify(bad)}`);
      }
      const good = validateClientMessage({ type: 'help_up', to: 'b', health: 100, pos: { x: 0, y: 0, z: 0 } }); // synthetic fixture
      expect(good.ok && JSON.stringify(good.msg) === '{"type":"help_up","to":"b"}', 'a good one is passed on with nothing else in it');

      const a = room.join('a'), b = room.join('b'), c = room.join('c');
      room.tick(0.5);
      const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
      for (const [h, ahead] of [[a, 0], [b, 1.2], [c, -1.2]] as const) {
        const car = h.sim.getLocalVehicle();
        if (car) Object.assign(car, { driverId: null, pos: { ...car.pos, x: car.pos.x + 30 } });
        h.sim.getLocalAgent().vehicleId = null;
        h.cheatTeleport(road.x + 4, road.z + ahead, 0, 0);
      }
      room.tick(0.5);
      const you = b.sim.getLocalAgent();
      you.health = 0;
      b.sim.knockdown.knock(you, { ...you.pos, y: you.pos.y + 1 }, { x: 0, y: 0.3, z: 0 }, true);
      room.tick(0.3);
      room.click(a, (sim) => sim.roomSync.sendHelpUp(b.sim.roomSync.peerId)); // no time to have held [E]
      room.tick(HELP_UP.holdSec);
      expect(b.sim.knockdown.down && b.sim.knockdown.state!.rise === 0 && you.health === 0, 'too soon after the fall: refused');
      room.click(a, (sim) => sim.roomSync.sendHelpUp(c.sim.roomSync.peerId)); // c is standing
      room.tick(0.3);
      expect(b.sim.knockdown.down && you.health === 0 && c.sim.getLocalAgent().health === 100, 'about someone else, or someone standing: nothing');
      room.click(a, (sim) => sim.roomSync.sendHelpUp(b.sim.roomSync.peerId));
      room.tick(0.3);
      const hp: number = you.health;
      expect(hp === HELP_UP.health, `the real one still counts (${hp} HP)`);
    }),
  },
];
