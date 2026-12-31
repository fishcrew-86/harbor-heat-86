import { resolveHorizontalCollisions, type SolidBox } from '../sim/math';
import { joinSolids } from '../sim/nearby';
import type { AgentHarness } from './agentHarness';

/** The quick search for what stands nearby (#914). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const nearbyScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'nearby: walls push you exactly as the full list does, all over the city, far shoves and moving walls included',
    run: ({ sim }) => {
      let seed = 86;
      const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
      const fixed = sim.staticColliders;
      let hits = 0, shoved = 0;
      for (let i = 0; i < 6000; i++) {
        // in and around a wall, so that most of them hit; a wide one is pushed right out of the area it started in
        const b = fixed[Math.floor(rand() * fixed.length)], radius = [0.35, 1.2, 2.4, 6, 14][i % 5];
        const at = { x: b.minX + rand() * (b.maxX - b.minX) + rand() * 2 - 1, y: b.minY + rand() * 3 - 1, z: b.minZ + rand() * (b.maxZ - b.minZ) + rand() * 2 - 1 };
        const moving: SolidBox = { ...b, id: 'moving', minX: at.x - 1, maxX: at.x + 0.2, minZ: at.z - 1, maxZ: at.z + 0.2 };
        const quick = { ...at }, full = { ...at };
        const q = resolveHorizontalCollisions(quick, radius, 1.8, joinSolids(fixed, [moving]));
        const f = resolveHorizontalCollisions(full, radius, 1.8, [...fixed, moving]);
        expect(JSON.stringify([quick, q]) === JSON.stringify([full, f]), `at ${JSON.stringify(at)}, ${radius} m wide: ${JSON.stringify([quick, q])} instead of ${JSON.stringify([full, f])}`);
        if (f.hit) hits++;
        if (Math.hypot(full.x - at.x, full.z - at.z) > 20) shoved++;
      }
      expect(hits > 3000 && shoved > 20, `the test should hit walls and shove far: ${hits} hits, ${shoved} far`);
    },
  },
];
