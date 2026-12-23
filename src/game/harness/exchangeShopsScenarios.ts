import { SHOP_FIXTURES } from '../data/exchangeShops';
import { stepAgentOnFoot } from '../sim/agentPhysics';
import { buildSolidColliders } from '../sim/math';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

function expect(cond: boolean, message: string): void {
  if (!cond) throw new Error(message);
}

/** Places a customer should be able to walk to from the front door, in shop-local metres. */
const ROUTES: Record<string, [number, number][][]> = {
  exchange_records: [[[0, 5.4], [-2.4, 4.8], [-5.6, 4.9], [-5.6, -1.6]], [[0, 5], [2.6, 1]], [[0, 5], [4.3, 5.8]], [[0, 5], [5.8, 4.6], [5.8, 1]]],
  exchange_video: [[[0, 5.4], [-2.4, 4.8], [-5.8, 4.9], [-5.8, -1.6]], [[0, 5], [2.6, 1]], [[0, 5], [5.2, 5.6]], [[0, 5], [5.7, 4.4], [5.7, 1]]],
  old_town_pawn: [[[0, 4], [-2.6, 3.9], [-5.8, 3.6], [-5.8, -1.6]], [[0, 4], [2, 1.2]], [[0, 4], [5.4, 3.9], [5.6, 1]]],
  old_town_lunch_counter: [[[0, 3.9], [-7, 3.9], [-7, -0.8]], [[0, 3.9], [2, 1.2]], [[0, 3.5], [6.2, 3.4], [6, 1]]],
  old_town_corner_market: [[[0, 4], [-2.5, 3.5], [-5, 3.5], [-5, -1.7]], [[0, 4], [2, 1.2]], [[0, 4], [5, 4], [5, 1]]],
  old_town_liquor: [[[0, 4], [-2.9, 3.6], [-2.9, -1.6]], [[0, 4], [2, 1.2]], [[0, 3.7], [3.4, 3.65]]],
  exchange_mart: [[[0, 5], [-2.8, 4.6], [-5.8, 4.6], [-5.8, -1.7]], [[0, 5], [2.6, 1]], [[0, 5], [5.8, 4.8]], [[0, 5], [5.8, 4.4], [5.8, 1]]],
  docks_bait: [[[0, 2.6], [-4.8, 2.5], [-4.8, -1.2]], [[0, 2.6], [1.9, 1]], [[0, 3.1], [4.6, 3.1], [5.1, 1]]],
  docks_donuts: [[[0, 2.8], [-3.6, 2.9], [-3.6, -1.1]], [[0, 2.6], [1.9, 1]], [[0, 3.1], [4.6, 3.1], [5.1, 1]]],
  docks_diner: [[[0, 3], [-4.6, 3], [-4.6, -1.1]], [[0, 2.6], [2.6, 1.15]], [[0, 3.1], [5.7, 3.1], [5.9, 1]]],
  docks_liquor: [[[0, 2.6], [-4.95, 2.6], [-4.95, -1.1]], [[0, 2.6], [1.9, 1]], [[0, 3.1], [4.6, 3.1], [5.1, 1]]],
  exchange_diner: [[[0, 5], [-7.3, 5.9], [-7.3, -1.6]], [[0, 5], [2.6, 1]], [[0, 5.6], [9.4, 5.7]], [[0, 5.6], [5.8, 5.4], [5.8, 0]]],
};

export const exchangeShopsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'dressed shops: the furniture leaves room to walk to every aisle, counter and seat',
    run: (h) => {
      const city = h.sim.city;
      const colliders = buildSolidColliders(city);
      const foot = h.sim.getLocalAgent();
      foot.vehicleId = null;
      for (const [id, routes] of Object.entries(ROUTES)) {
        const b = city.buildings.find((x) => x.id === id)!;
        const out = b.interior!.doorSide === 'north' ? -1 : 1; // shop-local metres, turned with the shop
        for (const f of SHOP_FIXTURES[id]) {
          expect(Math.abs(f.x) + f.w / 2 <= b.width / 2 - 0.3 && Math.abs(f.z) + f.d / 2 <= b.depth / 2 - 0.3, `${id}_${f.id} should stand inside the walls`);
          expect(Math.abs(f.x) - f.w / 2 >= 2.2, `${id}_${f.id} should keep the way through the shop clear`);
        }
        for (const route of routes) {
          foot.pos = { x: b.x, y: 0, z: b.z + out * (b.depth / 2 - 1.5) };
          foot.vel = { x: 0, y: 0, z: 0 };
          for (const [lx, lz] of route) {
            const x = out * lx, z = out * lz;
            const left = () => Math.hypot(b.x + x - foot.pos.x, b.z + z - foot.pos.z);
            for (let i = 0; i < 480 && left() > 0.25; i++) {
              foot.yaw = Math.atan2(b.x + x - foot.pos.x, b.z + z - foot.pos.z);
              stepAgentOnFoot(foot, { ...createEmptyPlayerInput(), throttle: Math.min(1, left()) }, city, colliders, 1 / 60);
            }
            expect(left() <= 0.25, `${id}: should reach (${lx}, ${lz}), stuck at (${(out * (foot.pos.x - b.x)).toFixed(1)}, ${(out * (foot.pos.z - b.z)).toFixed(1)})`);
          }
        }
      }
    },
  },
];
