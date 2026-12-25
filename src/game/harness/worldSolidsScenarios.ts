import { HALL_COLUMN_ID } from '../data/cityHall';
import type { AgentHarness } from './agentHarness';

/** Things around town that look solid are solid, and ramps go where they lead. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const TICK = 1 / 60;
type Spot = { id: string; x: number; z: number };

const signLegs = (h: AgentHarness): Spot[] => h.sim.city.gantries.flatMap((g) => [-1, 1].map((side) => ({
  id: `${g.id} leg ${side}`,
  x: g.x + Math.cos(g.yaw) * side * g.spanWidth * 0.5,
  z: g.z - Math.sin(g.yaw) * side * g.spanWidth * 0.5,
})));
const hallColumns = (h: AgentHarness): Spot[] => h.sim.city.props.filter((p) => p.id.startsWith(HALL_COLUMN_ID));

/** Go straight at each post from the north and from the west; lists those whose middle someone got within `reach` of */
function throughPosts(h: AgentHarness, posts: Spot[], body: { pos: { x: number; z: number } }, reach: number): string[] {
  const me = h.sim.getLocalAgent();
  const wrong: string[] = [];
  for (const p of posts) {
    for (const yaw of [0, Math.PI / 2]) {
      h.cheatTeleport(p.x - Math.sin(yaw) * 4, p.z - Math.cos(yaw) * 4, 0, yaw);
      let nearest = Infinity;
      for (let i = 0; i < 90; i++) {
        if (!me.vehicleId) me.yaw = yaw;
        h.hold({ throttle: 1 }, TICK);
        nearest = Math.min(nearest, Math.hypot(body.pos.x - p.x, body.pos.z - p.z));
      }
      if (nearest < reach) wrong.push(p.id);
    }
  }
  return [...new Set(wrong)];
}

export const worldSolidsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: "world: nobody walks or drives through the overhead signs' legs or City Hall's columns",
    run: (h) => {
      const posts = [...signLegs(h), ...hallColumns(h)];
      expect(signLegs(h).length === 8 && hallColumns(h).length === 8, `${posts.length} posts found`);
      const drove = throughPosts(h, posts, h.sim.getLocalVehicle()!, 1);
      expect(!drove.length, `drove through ${drove.join(', ')}`);
      h.press('enter_exit');
      const me = h.sim.getLocalAgent();
      expect(!me.vehicleId, 'should be on foot');
      const walked = throughPosts(h, posts, me, 0.5);
      expect(!walked.length, `walked through ${walked.join(', ')}`);
    },
  },
];
