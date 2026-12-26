import { cruisersAfter } from '../sim/sharedPolice';
import { validateClientMessage } from '../../../server/validators';
import type { AgentHarness } from './agentHarness';
import { coop } from './coopRoom';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** The cruisers `h` sees after their one friend */
const seen = (h: AgentHarness) => h.sim.getSnapshot().peers.flatMap(cruisersAfter);
const patrols = (h: AgentHarness) => h.sim.agents.filter((a) => a.isPolice).length;
/** Out of the Outskirts, where no police come: beside the police station's own parking */
const downtown = (h: AgentHarness, dx: number) => {
  const at = h.sim.city.spawns.find((s) => s.archetype === 'police')!;
  h.cheatTeleport(at.x + dx, at.z, at.baseY);
};

export const sharedPoliceScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  ...(['server', 'relay'] as const).map((link) => ({
    name: `shared police (#25): friends see the cruisers after you, and only see them (${link})`,
    run: coop(link, (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      downtown(a, 60);
      room.tick(1);
      expect(!seen(b).length, 'a patrol going about its day is nobody else\'s business');
      const mine = patrols(b), health = b.sim.getLocalAgent().health;
      a.cheatHeat(4);
      room.tick(1.5);
      const real = a.sim.vehicles.filter((v) => v.sirenActive && a.sim.agents.some((p) => p.isPolice && p.id === v.driverId));
      expect(real.length > 0, 'police should be after a');
      expect(seen(b).length === Math.min(4, real.length), `b sees ${seen(b).length} of ${real.length}`);
      for (const c of seen(b)) {
        const car = real.find((v) => v.id === c.id);
        expect(car && c.siren && Math.hypot(car.pos.x - c.pos.x, car.pos.z - c.pos.z) < 8, `${c.id} is not where a has it`);
      }
      expect(!seen(a).length, 'nobody is after b');
      expect(patrols(b) === mine && b.sim.career.heat === 0 && b.sim.getLocalAgent().health === health, 'b has their own police and no Heat');

      a.cheatHeat(0);
      a.sim.perception.zones.length = 0;
      room.tick(1);
      expect(seen(b).length && seen(b).every((c) => !c.siren), 'the sirens go off first');
      room.tick(7);
      expect(!seen(b).length, 'and then the cruisers are gone');
      room.recount(a);
    }),
  })),
  {
    name: 'shared police (#25): a cruiser stays in sight of friends while its officer is out on foot (#461)',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      const me = a.sim.getLocalAgent();
      a.sim.getLocalVehicle()!.driverId = null;
      me.vehicleId = null;
      downtown(a, 60);
      const cop = a.sim.agents.find((c) => c.isPolice && c.vehicleId)!;
      const car = a.sim.vehicles.find((v) => v.id === cop.vehicleId)!;
      Object.assign(car, { pos: { ...me.pos, x: me.pos.x + 10 }, speed: 0, vel: { x: 0, y: 0, z: 0 } });
      a.cheatHeat(4);
      for (let i = 0; i < 40 && (cop.vehicleId || car.driverId); i++) room.tick(0.05);
      expect(!cop.vehicleId && !car.driverId, 'the officer should get out');
      room.tick(0.3);
      expect(!cop.vehicleId, 'and still be on foot');
      expect(seen(b).some((c) => c.id === car.id && c.siren), 'b should still see the cruiser');
      room.recount(a);
    }),
  },
  {
    name: 'shared police (#25): a friend who leaves takes their chase along',
    run: coop('server', (room) => {
      const a = room.join('a'), b = room.join('b');
      room.tick(0.5);
      downtown(a, 60);
      a.cheatHeat(4);
      room.tick(1.5);
      expect(seen(b).length > 0, 'the chase should show');
      room.recount(a);
      room.leave(a);
      room.tick(1);
      expect(!seen(b).length, 'no friend, no chase');
    }),
  },
  {
    name: "shared police (#25): officers whose cruiser was wrecked go back to work in every friend's game, not only the host's",
    run: coop('server', (room) => {
      const all = [room.join('a'), room.join('b')];
      room.tick(0.5);
      const working = (h: AgentHarness) => h.sim.agents.filter((c) => c.isPolice && c.alive && h.sim.vehicles.some((v) => v.id === c.vehicleId && !v.disabled)).length;
      const before = all.map(working);
      expect(before.every((n) => n > 0), 'everyone has police');
      for (const h of all) {
        h.sim.getLocalVehicle()!.driverId = null;
        h.sim.getLocalAgent().vehicleId = null;
      }
      for (const h of all) for (const v of h.sim.vehicles) if (h.sim.agents.some((c) => c.isPolice && c.id === v.driverId)) Object.assign(v, { health: 0, disabled: true });
      expect(all.every((h) => !working(h)), 'all wrecked');
      for (let i = 0; i < 12; i++) {
        for (const h of all) h.sim.getLocalAgent().yaw += Math.PI / 2; // nobody comes back in plain sight
        room.tick(5);
      }
      all.forEach((h, i) => expect(working(h) === before[i], `${room.player(h).name} has ${working(h)} of ${before[i]} officers at work`));
    }),
  },
  {
    name: 'shared police (#25): cruisers that make no sense are left out, and the friend still shows',
    run: coop('relay', (room) => {
      const a = room.join('a');
      room.tick(0.1);
      const { pos } = a.sim.getLocalAgent();
      const good = { id: 'spawn_police_1~2', pos: { ...pos }, yaw: 1, pitch: 0, roll: 0, speed: 20, siren: true };
      const peer = { peerId: 'p', name: 'P', archetype: 'sedan', inVehicle: false, pos: { ...pos }, yaw: 0, pitch: 0, roll: 0, speed: 0, heldItemLabel: null, heat: 0 };
      const passed = (police: unknown) => {
        const got = validateClientMessage({ type: 'state', payload: { ...peer, police } });
        expect(got.ok && got.msg.type === 'state', 'the player must always get through');
        return got.msg.payload.police ?? [];
      };
      expect(JSON.stringify(passed([good])) === JSON.stringify([good]), 'a real one passes as it is');
      const bad: unknown[] = [null, 5, {}, { ...good, id: '<b>' }, { ...good, id: 7 }, { ...good, pos: null }, { ...good, pos: { ...pos, x: Number.NaN } }, { ...good, speed: null }];
      expect(passed([...bad.slice(0, 3), good]).length === 1, 'a bad one goes, the good one stays');
      for (const police of [...bad.map((c) => [c]), 'x', { length: 3 }]) expect(!passed(police).length, `the server let through ${JSON.stringify(police)}`);
      for (const c of bad.filter((x) => (x as { id?: string } | null)?.id !== '<b>')) expect(!cruisersAfter({ ...peer, police: [c] } as never).length, `a relay could draw ${JSON.stringify(c)}`);
      const many = Array.from({ length: 50 }, (_, i) => ({ ...good, id: `c${i}` }));
      expect(passed(many).length === 4 && cruisersAfter({ ...peer, police: many } as never).length === 4, 'four at most');
      expect(cruisersAfter({ ...peer, police: [good, good] } as never).length === 1, 'the same one twice is one');
    }),
  },
];
