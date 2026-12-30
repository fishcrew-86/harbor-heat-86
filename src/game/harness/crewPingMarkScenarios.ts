import { PING_CLEAR_PX, PING_EDGE_PX, pingSpot } from '../render/crewPingMark';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

export const crewPingMarkScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'crew ping marks (#775): a call keeps off your own arrow and other calls on the map, with a leader back to its spot',
    run: () => {
      const me = { x: 100, y: 100 }; // synthetic fixture
      const far = pingSpot({ x: 160, y: 100 }, me); // synthetic fixture
      expect(!far.lifted && far.x === 160 && far.y === 100, `a call clear of you stays on its spot: ${JSON.stringify(far)}`);
      const near = pingSpot({ x: 108, y: 106 }, me); // synthetic fixture
      expect(near.lifted && Math.abs(Math.hypot(near.x - me.x, near.y - me.y) - PING_CLEAR_PX) < 1e-6, `a call beside you stands off: ${JSON.stringify(near)}`);
      expect(near.x > me.x && near.y > me.y, 'it stands off on the far side of its spot');
      const onTop = pingSpot(me, me);
      expect(onTop.lifted && onTop.x === me.x && onTop.y < me.y, `a call right on you goes above the arrow: ${JSON.stringify(onTop)}`);
      const second = pingSpot({ x: 160, y: 104 }, me, 1, [far]); // synthetic fixture
      expect(second.lifted && Math.hypot(second.x - far.x, second.y - far.y) >= PING_CLEAR_PX - 1e-6
        && Math.hypot(second.x - me.x, second.y - me.y) >= PING_CLEAR_PX - 1e-6, `two calls on one spot stand apart: ${JSON.stringify(second)}`);
      expect(Math.hypot(second.x - 160, second.y - 104) <= PING_CLEAR_PX * 3 + 1e-6 && second.x > 130, `it stays by its own spot, not beside you: ${JSON.stringify(second)}`);
      const big = pingSpot({ x: 120, y: 100 }, me, 1.5); // synthetic fixture
      expect(big.lifted && Math.abs(big.x - me.x - PING_CLEAR_PX * 1.5) < 1e-6, 'the bigger full map keeps it further off');
    },
  },
  {
    name: 'crew ping marks (#775): a call by a far friend stays near that friend, and no mark leaves the map',
    run: () => {
      const map = { width: 256, height: 216 }, size = 0.85;
      const me = { x: 128, y: 108 }; // synthetic fixture
      const inside = (m: { x: number; y: number }, what: string) => expect(m.x >= PING_EDGE_PX * size - 1e-6 && m.x <= map.width - PING_EDGE_PX * size + 1e-6
        && m.y >= PING_EDGE_PX * size - 1e-6 && m.y <= map.height - PING_EDGE_PX * size + 1e-6, `${what} stays whole on the map: ${JSON.stringify(m)}`);
      // friends all along the edge and in every corner of the corner map, each calling from where they stand
      for (const x of [22, 60, 128, 196, 234]) for (const y of [22, 60, 156, 194]) {
        const at = { x, y }; // synthetic fixture
        const mark = pingSpot(at, me, size, [at], map);
        expect(mark.lifted && Math.hypot(mark.x - x, mark.y - y) <= PING_CLEAR_PX * size * 2 + 1e-6, `a call from (${x}, ${y}) stays by it: ${JSON.stringify(mark)}`);
        inside(mark, `a call from (${x}, ${y})`);
      }
      // you at the edge of the full map, with a call between you and the edge
      const edge = pingSpot({ x: 940, y: 300 }, { x: 930, y: 300 }, 0.9, [], { width: 960, height: 620 }); // synthetic fixture
      expect(edge.lifted && edge.x <= 960 - PING_EDGE_PX * 0.9 + 1e-6 && Math.hypot(edge.x - 930, edge.y - 300) >= PING_CLEAR_PX * 0.9 - 1e-6,
        `a call beside you at the edge stands off inside the map: ${JSON.stringify(edge)}`);
    },
  },
];
