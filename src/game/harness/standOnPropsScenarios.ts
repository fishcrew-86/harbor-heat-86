import { PROP_ASSETS, type PropAssetId, type PropInstance } from '../data/propLibrary';
import type { Vec3 } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { SolidBox } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Standing on benches and crates, and getting out at the driver's door (#942). Auto-discovered by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** A street prop with clear ground to run at it from `side` (-1 or 1) of its long side */
function propToTry(h: AgentHarness, asset: PropAssetId): { box: SolidBox; from: Vec3; yaw: number } {
  const all = (h.sim.props as unknown as { bodies: { asset: string; box: SolidBox; rest: PropInstance }[] }).bodies.filter((b) => b.asset === asset);
  const walls: SolidBox[] = (h.sim as any).besideRoad();
  for (const { box } of all) {
    const x = (box.minX + box.maxX) / 2, z = (box.minZ + box.maxZ) / 2, wide = box.maxX - box.minX > box.maxZ - box.minZ;
    for (const side of [-1, 1]) {
      const from = wide ? { x, y: box.minY, z: (side < 0 ? box.minZ : box.maxZ) + side * 3 } : { x: (side < 0 ? box.minX : box.maxX) + side * 3, y: box.minY, z };
      const clear = (p: { x: number; z: number }, room: number) => !walls.some((w) => w !== box && w.minY < box.minY + 2 && w.maxY > box.minY + 0.1 && p.x + room > w.minX && p.x - room < w.maxX && p.z + room > w.minZ && p.z - room < w.maxZ);
      if ([0.15, 0.5, 1].every((k) => clear({ x: x + (from.x - x) * k, z: z + (from.z - z) * k }, 0.6)) && clear({ x, z }, 1.2)) return { box, from, yaw: Math.atan2(x - from.x, z - from.z) };
    }
  }
  throw new Error(`no ${asset} with room round it`);
}

/** On foot, looking at it, a run-up away */
function standBefore(h: AgentHarness, { from, yaw }: { from: Vec3; yaw: number }): void {
  const me = h.sim.getLocalAgent();
  if (me.vehicleId) h.press('interact');
  expect(!me.vehicleId, 'the test needs you on foot');
  h.cheatTeleport(from.x, from.z, from.y, yaw);
  h.wait(0.2);
  me.yaw = yaw;
}

/** Runs at it, jumps and lets go of the key once over it */
function hopOn(h: AgentHarness, asset: PropAssetId): { box: SolidBox; landed: boolean } {
  const spot = propToTry(h, asset), { box } = spot, me = h.sim.getLocalAgent();
  standBefore(h, spot);
  const over = () => me.pos.x > box.minX + 0.05 && me.pos.x < box.maxX - 0.05 && me.pos.z > box.minZ + 0.05 && me.pos.z < box.maxZ - 0.05;
  const gap = () => Math.hypot(Math.max(box.minX - me.pos.x, 0, me.pos.x - box.maxX), Math.max(box.minZ - me.pos.z, 0, me.pos.z - box.maxZ));
  for (let t = 0; t < 1.8; t += 1 / 60) {
    if (over()) { me.vel.x = 0; me.vel.z = 0; }
    h.wait(1 / 60, { throttle: over() ? 0 : 1, jump: !over() && gap() < 1.8 && gap() > 1.5 });
  }
  return { box, landed: me.grounded === true && over() };
}

export const standOnPropsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'standing on things (#942): you jump onto a bench and oil drums, stay there, and step off again',
    run: (h) => {
      const me = h.sim.getLocalAgent();
      for (const asset of ['bench', 'drum_row'] as const) {
        const { box, landed } = hopOn(h, asset);
        const top = box.minY + PROP_ASSETS[asset].stand!;
        expect(landed && Math.abs(me.pos.y - top) < 0.03, `${asset}: you should stand on it at ${top.toFixed(2)} m, not at ${me.pos.y.toFixed(2)}`);
        h.wait(3);
        expect(Math.abs(me.pos.y - top) < 0.03, `${asset}: and stay there`);
        h.wait(1, { throttle: 1 });
        expect(me.pos.y < box.minY + 0.3 && me.grounded, `${asset}: walking on takes you back to the ground (${me.pos.y.toFixed(2)})`);
      }
    },
  },
  {
    name: 'standing on things (#942): walking into a bench still stops you, and it is no step over a fence',
    run: (h) => {
      const spot = propToTry(h, 'bench'), { box, yaw } = spot, me = h.sim.getLocalAgent();
      standBefore(h, spot);
      h.wait(1.5, { throttle: 1 });
      expect(me.pos.y < box.minY + 0.1, 'you do not walk up onto it');
      const inside = me.pos.x > box.minX && me.pos.x < box.maxX && me.pos.z > box.minZ && me.pos.z < box.maxZ;
      expect(!inside, 'nor through it');
      // a fence as high as you could only reach from up on the seat, right behind the bench
      expect(hopOn(h, 'bench').landed, 'up on the bench');
      const dx = Math.sin(yaw), dz = Math.cos(yaw), at = { x: (box.minX + box.maxX) / 2 + dx * 1.2, z: (box.minZ + box.maxZ) / 2 + dz * 1.2 };
      const fence: SolidBox = { id: 'test_fence', minX: at.x - (dx ? 0.06 : 4), maxX: at.x + (Math.abs(dx) > 0.5 ? 0.06 : 4), minY: box.minY, maxY: box.minY + 1.2, minZ: at.z - (Math.abs(dz) > 0.5 ? 0.06 : 4), maxZ: at.z + (Math.abs(dz) > 0.5 ? 0.06 : 4) };
      (h.sim as any).props.solid().push(fence);
      me.yaw = yaw;
      for (let t = 0; t < 2; t += 0.1) h.wait(0.1, { throttle: 1, jump: true, sprint: true });
      const past = (me.pos.x - at.x) * dx + (me.pos.z - at.z) * dz;
      expect(past < 0, `the fence should still hold you (${past.toFixed(2)} m past it)`);
    },
  },
  {
    name: "getting out (#942): you step out at the driver's door",
    run: (h) => {
      const car = h.sim.getLocalVehicle()!, me = h.sim.getLocalAgent();
      const left = () => (me.pos.x - car.pos.x) * Math.cos(car.yaw) - (me.pos.z - car.pos.z) * Math.sin(car.yaw);
      h.press('interact');
      expect(!me.vehicleId, 'you should be out');
      expect(left() > VEHICLE_ARCHETYPES[car.archetype].width / 2, `on the driver's side (${left().toFixed(1)})`);
    },
  },
];
