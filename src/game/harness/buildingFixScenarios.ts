import type { RampDef } from '../data/types';
import { ALL_TOWER_STATIONS } from '../data/towers';
import { dragonflyRun, jellyfishRise } from '../render/asciiBillboard';
import { AGENT_RADIUS, stepAgentOnFoot } from '../sim/agentPhysics';
import { createEmptyPlayerInput } from '../sim/botAI';
import { buildSolidColliders, rampProfile } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Playtest reports on buildings and streets (#655, #656). Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** A spot on a stair: `up` metres from its middle toward the head, `side` metres across, standing on the tread there */
const spot = (r: RampDef, up: number, side: number) => ({
  x: r.x + r.dirX * up - r.dirZ * side, z: r.z + r.dirZ * up + r.dirX * side,
  y: r.baseY + rampProfile(r, (up + r.length / 2) / r.length).rise,
});
const across = (r: RampDef, p: { x: number; z: number }) => (p.z - r.z) * r.dirX - (p.x - r.x) * r.dirZ;

function onFoot(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  return h.sim.getLocalAgent();
}

export const buildingFixScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'stairs (#656): nobody walks through a handrail, and every stair can still be climbed',
    run: (h) => {
      const me = onFoot(h);
      const wrong: string[] = [];
      const colliders = buildSolidColliders(h.sim.city);
      const input = { ...createEmptyPlayerInput(), throttle: 1 };
      const start = (at: { x: number; y: number; z: number }) => {
        me.pos = { ...at };
        me.vel = { x: 0, y: 0, z: 0 };
        me.lastGroundY = at.y;
        me.grounded = true;
      };
      const walkTo = (to: { x: number; z: number }, ticks: number) => {
        for (let i = 0; i < ticks && Math.hypot(to.x - me.pos.x, to.z - me.pos.z) > 0.3; i++) {
          me.yaw = Math.atan2(to.x - me.pos.x, to.z - me.pos.z);
          stepAgentOnFoot(me, input, h.sim.city, colliders, 1 / 60);
        }
      };
      for (const r of h.sim.city.ramps.filter((q) => q.stairs)) {
        for (const side of [-1, 1]) {
          start(spot(r, 0, 0));
          walkTo(spot(r, 0, side * (r.width / 2 + 2)), 60);
          if (Math.abs(across(r, me.pos)) > r.width / 2 - AGENT_RADIUS) wrong.push(`${r.id}: off its ${side < 0 ? 'left' : 'right'} side`);
        }
        start(spot(r, 0.6 - r.length / 2, 0));
        walkTo(spot(r, r.length / 2 - 0.4, 0), 600);
        if (me.pos.y < r.topY - 0.6) wrong.push(`${r.id}: stopped at ${me.pos.y.toFixed(1)} of ${r.topY} m`);
      }
      expect(!wrong.length, wrong.join('; '));
    },
  },
  {
    name: 'seats (#656): a seat against a wall is out of reach from the other side of it',
    run: (h) => {
      const me = onFoot(h);
      const seat = ALL_TOWER_STATIONS.find((s) => s.id === 'wi_bldg_lab_terrace_sofa_6')!;
      const shell = h.sim.city.buildings.find((b) => b.id === 'bldg_lab_terrace')!;
      const west = shell.x - shell.width / 2;
      const reach = (x: number) => {
        me.pos = { ...seat.pos, x };
        me.yaw = Math.atan2(seat.pos.x - x, 0);
        return h.sim.tower.inReach(me)?.id;
      };
      expect(seat.pos.x - (west - 0.5) < 1.9, 'the street side should be close enough for the check to matter');
      expect(reach(west - 0.5) !== seat.id, 'sat down through the wall');
      expect(reach(seat.pos.x + 1.2) === seat.id, 'the seat should work from inside');
    },
  },
  {
    name: 'billboards (#656): the creatures move as steadily after five hours as at the start',
    run: () => {
      const fastest = (path: (t: number) => number, from: number) => {
        let most = 0;
        for (let i = 0; i < 1200; i++) most = Math.max(most, Math.abs(path(from + (i + 1) / 12) - path(from + i / 12)));
        return most;
      };
      for (const path of [dragonflyRun, jellyfishRise]) {
        const [early, late] = [0, 18000].map((from) => fastest((t) => path(t, 0.8, 1), from));
        expect(late < early * 1.05, `${path.name}: ${late.toFixed(2)} cells a frame after five hours, ${early.toFixed(2)} at the start`);
      }
    },
  },
];
