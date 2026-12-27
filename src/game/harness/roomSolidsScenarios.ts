import type { BuildingDef } from '../data/types';
import { ROOM_SOLID_ID } from '../data/roomSolids';
import { buildSolidColliders, resolveHorizontalCollisions, type SolidBox } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Furniture inside buildings is solid, and none of it closes a way through. Discovered and run by scenarios.ts. */

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const TICK = 1 / 60;
type Block = { id: string; x: number; z: number; hx: number; hz: number; y: number };

/** Walks at each block from up to `sides` sides that have room to stand; lists those someone got into, and those nobody could get to */
function walkInto(h: AgentHarness, blocks: Block[], sides = 4): { entered: string[]; untried: string[] } {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const entered: string[] = [];
  const untried: string[] = [];
  for (const b of blocks) {
    let tried = 0;
    let inside = false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (tried >= sides) break;
      const from = { x: b.x + dx * (b.hx + 0.55), z: b.z + dz * (b.hz + 0.55) };
      h.cheatTeleport(from.x, from.z, b.y);
      for (let i = 0; i < 3; i++) h.hold({}, TICK);
      if (Math.hypot(me.pos.x - from.x, me.pos.z - from.z) > 0.15 || Math.abs(me.pos.y - b.y) > 0.4) continue;
      tried++;
      for (let i = 0; i < 30; i++) {
        me.yaw = Math.atan2(-dx, -dz);
        h.hold({ throttle: 1 }, TICK);
        inside ||= Math.abs(me.pos.x - b.x) < b.hx && Math.abs(me.pos.z - b.z) < b.hz && Math.abs(me.pos.y - b.y) < 0.4;
      }
    }
    if (inside) entered.push(b.id);
    if (!tried) untried.push(b.id);
  }
  return { entered, untried };
}

/** The 0.2 m squares someone can walk to from the building's doors */
function reachable(b: BuildingDef, solids: SolidBox[]): Set<string> {
  const S = 5;
  const hw = b.width / 2, hd = b.depth / 2;
  const near = solids.filter((s) => s.minX < b.x + hw + 2 && s.maxX > b.x - hw - 2 && s.minZ < b.z + hd + 2 && s.maxZ > b.z - hd - 2);
  const free = (i: number, j: number) => Math.abs(i / S - b.x) < hw && Math.abs(j / S - b.z) < hd &&
    !resolveHorizontalCollisions({ x: i / S, y: b.baseY, z: j / S }, 0.48, 1.75, near).hit;
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  const visit = (i: number, j: number) => {
    if (seen.has(`${i},${j}`) || !free(i, j)) return;
    seen.add(`${i},${j}`);
    queue.push([i, j]);
  };
  const inner = b.interior!;
  for (const side of [inner.doorSide, inner.secondaryDoorSide, ...(inner.additionalDoorSides ?? [])]) {
    if (!side) continue;
    const off = inner.doorOffsets?.[side] ?? 0;
    const alongX = side === 'north' || side === 'south';
    const sign = side === 'north' || side === 'west' ? -1 : 1;
    const x = b.x + (alongX ? off : sign * (hw - 1)), z = b.z + (alongX ? sign * (hd - 1) : off);
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) visit(Math.round(x * S) + i, Math.round(z * S) + j);
  }
  for (let at = queue.pop(); at; at = queue.pop()) {
    const [i, j] = at;
    visit(i + 1, j); visit(i - 1, j); visit(i, j + 1); visit(i, j - 1);
  }
  return seen;
}

export const roomSolidsScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'rooms: nobody walks through the chairs, cabinets, crates and open vault doors inside buildings',
    run: (h) => {
      const blocks = h.sim.city.props.filter((p) => p.id.startsWith(ROOM_SOLID_ID))
        .map((p): Block => ({ id: p.id.slice(ROOM_SOLID_ID.length), x: p.x, z: p.z, hx: p.width / 2, hz: p.depth / 2, y: p.baseY }));
      expect(blocks.length > 50, `only ${blocks.length} pieces found`);
      const { entered, untried } = walkInto(h, blocks);
      expect(!entered.length, `walked into ${entered.join(', ')}`);
      // a couple stand between other solid pieces
      expect(untried.length <= 2, `nowhere to stand next to ${untried.join(', ')}`);
    },
  },
  {
    name: 'rooms: nobody walks through low tables and loungers',
    run: (h) => {
      const low = h.sim.city.props.filter((p) => /_(table|lounger)_\d+$/.test(p.id) && p.solid && p.yaw === 0);
      expect(low.length > 40, `only ${low.length} found`);
      const { entered } = walkInto(h, low.map((p): Block => ({ id: p.id, x: p.x, z: p.z, hx: p.width / 2, hz: p.depth / 2, y: p.baseY })), 1);
      expect(!entered.length, `walked into ${entered.join(', ')}`);
    },
  },
  {
    name: 'rooms: every spot people use inside a building can still be reached round the furniture',
    run: (h) => {
      const { city } = h.sim;
      const all: SolidBox[] = buildSolidColliders(city);
      const before = all.filter((s) => !s.id?.includes(ROOM_SOLID_ID));
      const wrong: string[] = [];
      let checked = 0;
      for (const b of city.buildings.filter((q) => q.interior)) {
        const added = all.filter((s) => s.id?.includes(`${ROOM_SOLID_ID}${b.id}_`));
        if (!added.length) continue;
        const was = reachable(b, before), is = reachable(b, [...before, ...added]);
        const near = (set: Set<string>, x: number, z: number) => {
          for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (set.has(`${Math.round(x * 5) + i},${Math.round(z * 5) + j}`)) return true;
          return false;
        };
        for (const site of city.sites) {
          for (const [name, node] of Object.entries(site.nodes)) {
            if (Math.abs(node.baseY - b.baseY) > 1 || Math.abs(node.x - b.x) > b.width / 2 || Math.abs(node.z - b.z) > b.depth / 2) continue;
            if (!near(was, node.x, node.z)) continue;
            checked++;
            if (!near(is, node.x, node.z)) wrong.push(`${site.id}.${name}`);
          }
        }
      }
      expect(checked > 50, `only ${checked} spots checked`);
      expect(!wrong.length, `closed off ${wrong.join(', ')}`);
    },
  },
];
