import type { GunItemKind } from '../data/types';
import { GUNS } from '../data/gunConfig';
import { carLock } from '../sim/lockPick';
import { KNOCKDOWN } from '../sim/playerKnockdown';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import { validateClientMessage } from '../../../server/validators';
import { createRemotePeerMotion, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import { TICK_DT, type AgentHarness } from './agentHarness';
import { coop, type CoopRoom } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Both on foot on an open road, `a` holding a loaded gun and facing `b` `gap` m away */
function faceOff(room: CoopRoom, a: AgentHarness, b: AgentHarness, kind: GunItemKind, gap = 6): void {
  const road = a.sim.city.roads.find((q) => q.id === 'road_central_blvd_n')!;
  for (const [h, ahead] of [[a, 0], [b, gap]] as const) {
    const car = h.sim.getLocalVehicle();
    if (car) Object.assign(car, { driverId: null, pos: { ...car.pos, x: car.pos.x + 30 } });
    h.sim.getLocalAgent().vehicleId = null;
    h.cheatTeleport(road.x + 4, road.z + ahead, 0, ahead ? Math.PI : 0);
  }
  const me = a.sim.getLocalAgent();
  me.masked = true;
  me.pitch = 0;
  me.slots = [null, null, null];
  me.activeSlot = 0;
  const gun = createItem(kind, me.pos);
  gun.ammo = GUNS[kind].magazine;
  a.sim.items.push(gun);
  giveItemToAgent(me, gun);
  room.tick(0.5);
  room.recount(a);
}

const LINKS = ['server', 'relay'] as const;

export const friendFireScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...LINKS.map((link) => ({
    name: `friend fire (#720): a friend's bullet hurts you as much as the gun does, and they see the hit (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      faceOff(room, a, b, 'sidearm');
      const you = b.sim.getLocalAgent(), before = you.health;
      a.press('fire');
      room.tick(0.5);
      expect(a.sim.shotEvents.at(-1)?.hit === 'agent', `a should see a hit, not ${a.sim.shotEvents.at(-1)?.hit}`);
      expect(you.health === before - GUNS.sidearm.damage, `b should lose ${GUNS.sidearm.damage}, has ${you.health}`);
      expect(b.sim.sandbox.eventLog.some((e) => e.text.startsWith(`HIT by ${a.sim.getLocalAgent().name}`)), 'b is told who shot them');
      expect(a.sim.getLocalAgent().health === 100 && !b.sim.knockdown.down, 'nobody else is hurt, and one shot does not knock you down');
    }),
  })),
  {
    name: 'friend fire (#720): on a slow connection, aiming right at a friend who runs past hits them',
    run: coop('relay', (room) => {
      const a = room.join('a', { delayMs: 75 }), b = room.join('b', { delayMs: 75 });
      room.tick(0.5);
      faceOff(room, a, b, 'sidearm', 12);
      const you = b.sim.getLocalAgent(), me = a.sim.getLocalAgent();
      you.pos.x -= 5;
      you.yaw = Math.PI / 2;
      room.tick(1);
      const before = you.health;
      let seen: RemotePeerMotion | null = null;
      for (let t = 0; t < 1; t += TICK_DT) {
        room.tick(TICK_DT, [[b, { throttle: 1, sprint: true }]]);
        const packet = a.sim.roomSync.peers.get('b')!;
        seen ??= createRemotePeerMotion(packet);
        stepRemotePeerMotion(seen, packet, TICK_DT, a.sim.city);
      }
      expect(seen!.smoothedSpeed > 5, `b runs (${seen!.smoothedSpeed.toFixed(1)} m/s)`);
      const eye = { x: me.pos.x, y: me.pos.y + 1.6, z: me.pos.z };
      const to = { x: seen!.pos.x - eye.x, y: seen!.pos.y + 1 - eye.y, z: seen!.pos.z - eye.z }, far = Math.hypot(to.x, to.y, to.z);
      me.yaw = Math.atan2(to.x, to.z);
      room.tick(TICK_DT, [[a, { fireSidearm: true, aimOrigin: eye, aimDir: { x: to.x / far, y: to.y / far, z: to.z / far } }], [b, { throttle: 1, sprint: true }]]);
      room.tick(0.5);
      expect(a.sim.shotEvents.at(-1)?.hit === 'agent', `a aimed at the middle of b, and should hit them, not ${a.sim.shotEvents.at(-1)?.hit}`);
      expect(you.health < before, `b's own game counts it (${you.health} HP)`);
    }),
  },
  {
    name: 'friend fire (#720): at 0 HP you are knocked down, lose nothing, and get up on low health',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      faceOff(room, a, b, 'shotgun', 4);
      const you = b.sim.getLocalAgent(), cash = b.sim.career.cleanCash, dirty = b.sim.career.dirtyCash, slots = you.slots.join();
      you.health = 10;
      a.press('fire');
      room.tick(0.5);
      expect(you.health === 0 && b.sim.knockdown.down, `b should be down (${you.health} HP)`);
      expect(b.sim.sandbox.eventLog.some((e) => e.text.startsWith('Knocked down by')), 'b is told');
      const seen = a.sim.getSnapshot().peers.find((p) => p.name === you.name);
      expect(seen?.fallen?.length, 'a sees them lying there');
      const shots = a.sim.shotEvents.length;
      a.sim.getLocalAgent().shootCooldown = 0;
      a.press('fire');
      room.tick(0.3);
      expect(a.sim.shotEvents.length > shots && you.health === 0, 'someone lying there is not shot again');
      for (let t = 0; t < KNOCKDOWN.maxSec + 2 && b.sim.knockdown.down; t += 0.25) room.tick(0.25);
      const hp: number = you.health;
      expect(!b.sim.knockdown.down && hp === KNOCKDOWN.wakeHealth, `b gets up on ${KNOCKDOWN.wakeHealth} HP, not ${hp}`);
      expect(b.sim.career.cleanCash === cash && b.sim.career.dirtyCash === dirty && you.slots.join() === slots, 'nothing is lost');
    }),
  },
  {
    name: 'friend fire (#720): shot down while picking a car lock or sitting, you let go of both and get back up',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      faceOff(room, a, b, 'sidearm');
      const you = b.sim.getLocalAgent(), car = b.sim.vehicles.find((v) => v.ownerId === you.id)!;
      car.pos = { ...you.pos, x: you.pos.x + 3 };
      car.locked = true;
      b.sim.locks.start(car.id, 'car', car.label, carLock(car.archetype), you.pos, car.pos); // synthetic fixture
      b.sim.tower.pose = { kind: 'sit', id: 'chair' }; // synthetic fixture
      room.tick(0.1);
      expect(b.sim.locks.active, 'b is still at the lock');
      you.health = 10;
      a.press('fire');
      room.tick(0.5);
      expect(b.sim.knockdown.down, `b should be down (${you.health} HP)`);
      expect(!b.sim.locks.active && !b.sim.tower.pose, 'lying there, b holds no pick and sits on nothing');
      for (let t = 0; t < KNOCKDOWN.maxSec + 2 && b.sim.knockdown.down; t += 0.25) room.tick(0.25);
      const hp: number = you.health;
      expect(!b.sim.knockdown.down && hp === KNOCKDOWN.wakeHealth, `b gets back up (${hp} HP)`);
    }),
  },
  {
    name: 'friend fire (#720): a shot that claims a hit from out of reach, or lands far away, does nothing; the server keeps who was hit',
    run: coop('relay', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      faceOff(room, a, b, 'sidearm');
      const you = b.sim.getLocalAgent(), peer = b.sim.roomSync.peerId, shooter = a.sim.roomSync.peerId;
      const hear = (shot: object) => (b.sim as unknown as { hearFriendShot(id: string, s: object): void }).hearFriendShot(shooter, shot);
      const from = { ...a.sim.getLocalAgent().pos, y: 1.4 };
      hear({ gun: 'sidearm', suppressed: false, from: { ...from, z: from.z - 400 }, hits: [{ to: { ...you.pos, y: 1 }, solid: false, peer }] }); // synthetic fixture
      hear({ gun: 'sidearm', suppressed: false, from, hits: [{ to: { ...you.pos, x: you.pos.x + 20, y: 1 }, solid: false, peer }] }); // synthetic fixture
      hear({ gun: 'sidearm', suppressed: false, from, hits: Array.from({ length: 8 }, () => ({ to: { ...you.pos, y: 1 }, solid: false, peer })) }); // synthetic fixture
      expect(you.health === 100 - GUNS.sidearm.damage, `only one pistol bullet counts, of the three forged shots (${you.health} HP)`);
      const m = validateClientMessage({ type: 'shot', shot: { gun: 'sidearm', suppressed: false, from, hits: [{ to: from, solid: false, peer }] } });
      expect(m.ok && m.msg.type === 'shot' && m.msg.shot.hits[0].peer === peer, 'the crew server passes on who was hit');
    }),
  },
];
