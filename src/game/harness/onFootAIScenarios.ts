import type { AgentState, Vec3 } from '../data/types';
import type { RayWorld } from '../sim/ballistics';
import { createOnFootGuard, stepOnFootGuard, type OnFootTarget } from '../sim/onFootAI';
import type { SearchZone } from '../sim/perception';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const pt = (x: number, z: number): Vec3 => ({ x, y: 0, z });

function makeObserver(pos: Vec3, yaw = 0, isPolice = true): AgentState {
  return {
    id: 'cop_1',
    name: 'Officer',
    isLocal: false,
    isBot: true,
    isPolice,
    pos: { ...pos },
    vel: pt(0, 0),
    yaw,
    pitch: 0,
    health: 100,
    maxHealth: 100,
    alive: true,
    vehicleId: null,
    insideBuildingId: null,
    masked: false,
    slots: [null, null, null],
    activeSlot: 0,
    utilityBelt: { mask: false, lockpick: false, keycard: false, jammer: false, drill: false, rod: false, cutters: false, crowbar: false },
  } as unknown as AgentState;
}

const OPEN_WORLD: RayWorld = { colliders: [], vehicles: [], agents: [], ignoreAgentId: 'cop_1' };

export const onFootAIScenarios = [
  {
    name: 'on-foot AI: patrols waypoints, pauses on arrival, and advances loop',
    run: () => {
      const wp0 = pt(0, 0), wp1 = pt(0, 10);
      const g = createOnFootGuard('cop_1', 'guard', [wp0, wp1]);
      const obs = makeObserver(pt(0, 0), 0, false);
      const d1 = stepOnFootGuard(g, obs, [], [], 12, OPEN_WORLD, 0.5);
      expect(d1.mode === 'patrol' && d1.moveDir.x === 0 && d1.moveDir.z === 0, 'pause at wp0');
      stepOnFootGuard(g, obs, [], [], 12, OPEN_WORLD, 1.1);
      const d2 = stepOnFootGuard(g, obs, [], [], 12, OPEN_WORLD, 0.1);
      expect(g.waypointIndex === 1 && d2.mode === 'patrol' && d2.moveDir.z > 0.9, 'walk toward wp1');
    },
  },
  {
    name: 'on-foot AI: LOS chase -> engage & fire cooldown -> wall occlusion falls back to investigate',
    run: () => {
      const g = createOnFootGuard('cop_1', 'police', [pt(0, 0)], { engageRangeM: 12, shotDamage: 15, fireIntervalSec: 0.8 });
      const obs = makeObserver(pt(0, 0), 0, true);
      const farHostile: OnFootTarget = { id: 'p1', pos: pt(0, 20), alive: true, hostile: true, heat: 3 };
      const chase = stepOnFootGuard(g, obs, [farHostile], [], 12, OPEN_WORLD, 0.1);
      expect(chase.mode === 'chase' && chase.sprint && chase.fireAt === null && chase.moveDir.z > 0.9, 'chase far hostile');

      const closeHostile: OnFootTarget = { id: 'p1', pos: pt(0, 8), alive: true, hostile: true, heat: 3 };
      const shot1 = stepOnFootGuard(g, obs, [closeHostile], [], 12, OPEN_WORLD, 0.1);
      expect(shot1.mode === 'shoot' && shot1.fireAt !== null && shot1.damage === 15 && shot1.targetId === 'p1', 'fire in range');
      const cd = stepOnFootGuard(g, obs, [closeHostile], [], 12, OPEN_WORLD, 0.2);
      expect(cd.mode === 'shoot' && cd.fireAt === null && cd.damage === 0, 'respect fire cooldown');
      const shot2 = stepOnFootGuard(g, obs, [closeHostile], [], 12, OPEN_WORLD, 0.7);
      expect(shot2.mode === 'shoot' && shot2.fireAt !== null && shot2.damage === 15, 'fire again after cooldown');

      // Wall blocks LOS -> falls back to investigating lastSeenPos
      const walled: RayWorld = {
        colliders: [{ id: 'wall', minX: -2, maxX: 2, minY: 0, maxY: 4, minZ: 3, maxZ: 4 }],
        vehicles: [],
        agents: [],
        ignoreAgentId: 'cop_1',
      };
      const inv = stepOnFootGuard(g, obs, [closeHostile], [], 12, walled, 0.1);
      expect(inv.mode === 'investigate' && inv.fireAt === null && inv.moveDir.z > 0.9, 'investigate lastSeenPos behind wall');
    },
  },
  {
    name: 'on-foot AI: investigates Search Zones, ignores non-hostiles, and idles when dead',
    run: () => {
      const g = createOnFootGuard('cop_1', 'police', [pt(0, 0)]);
      const obs = makeObserver(pt(0, 0), 0, true);
      const peaceful: OnFootTarget = { id: 'p1', pos: pt(0, 6), alive: true, hostile: false, heat: 0 };
      const zone: SearchZone = { pos: pt(15, 0), level: 2, radius: 20, quiet: 0 };
      const inv = stepOnFootGuard(g, obs, [peaceful], [zone], 12, OPEN_WORLD, 0.1);
      expect(inv.mode === 'investigate' && inv.moveDir.x > 0.9 && inv.fireAt === null, 'move to Search Zone');

      obs.alive = false;
      const dead = stepOnFootGuard(g, obs, [{ ...peaceful, hostile: true, heat: 4 }], [zone], 12, OPEN_WORLD, 0.1);
      expect(dead.moveDir.x === 0 && dead.moveDir.z === 0 && dead.fireAt === null && dead.damage === 0, 'dead guard is idle');
    },
  },
];
