import { PING_CLEAR_PX, pingSpot } from '../render/crewPingMark';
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
      const big = pingSpot({ x: 120, y: 100 }, me, 1.5); // synthetic fixture
      expect(big.lifted && Math.abs(big.x - me.x - PING_CLEAR_PX * 1.5) < 1e-6, 'the bigger full map keeps it further off');
    },
  },
];
