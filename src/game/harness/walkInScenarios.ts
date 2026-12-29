import { ALL_TOWER_STATIONS } from '../data/towers';
import { allWalkIns, walkInFrame } from '../data/walkIns';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

const STEP = 0.25;
const BODY = 0.42;

export const walkInScenarios: { name: string; run: (h: AgentHarness) => void }[] = [{
  name: 'walk-ins: every building opens off the street, and everything to use in it can be walked to and used',
  run: (h) => {
    if (h.sim.getLocalVehicle()) h.press('enter_exit');
    const me = h.sim.getLocalAgent();
    const wrong: string[] = [];
    // 4 Alder Point houses were promoted from generic walk-ins to purchasable Hideouts (#706).
    if (allWalkIns().length < 52) wrong.push(`only ${allWalkIns().length} walk-in buildings`);
    for (const spec of allWalkIns()) {
      const b = h.sim.city.buildings.find(({ id }) => id === spec.id)!;
      const f = walkInFrame(spec.door, b);
      me.pos = { ...f.at(0, -f.D / 2 - 2.4), y: b.baseY };
      me.vel = { x: 0, y: 0, z: 0 };
      const goal = f.at(0, -f.D / 2 + 1.6);
      for (let i = 0; i < 240 && Math.hypot(goal.x - me.pos.x, goal.z - me.pos.z) > 0.3; i++) {
        me.yaw = Math.atan2(goal.x - me.pos.x, goal.z - me.pos.z);
        h.sim.step({ ...createEmptyPlayerInput(), throttle: 0.8 }, 1 / 60);
      }
      if (Math.hypot(goal.x - me.pos.x, goal.z - me.pos.z) > 0.3 || me.insideBuildingId !== b.id) { wrong.push(`${b.id}: could not walk in`); continue; }
      const boxes = h.sim.city.props.filter((p) => p.solid && p.id.startsWith(`wi_${b.id}_`));
      for (const [i, p] of boxes.entries()) {
        if (Math.abs(p.x - b.x) + p.width / 2 > b.width / 2 - 0.25 || Math.abs(p.z - b.z) + p.depth / 2 > b.depth / 2 - 0.25) wrong.push(`${p.id}: sticks out through a wall`);
        for (const q of boxes.slice(i + 1)) if ((p.width + q.width) / 2 - Math.abs(p.x - q.x) > 0.06 && (p.depth + q.depth) / 2 - Math.abs(p.z - q.z) > 0.06 && !(p.kind === 'partition' && q.kind === 'partition')) wrong.push(`${p.id} overlaps ${q.id}`);
      }
      const free = (x: number, z: number) => Math.abs(x - b.x) < b.width / 2 - 0.75 && Math.abs(z - b.z) < b.depth / 2 - 0.75
        && !boxes.some((p) => Math.abs(x - p.x) < p.width / 2 + BODY && Math.abs(z - p.z) < p.depth / 2 + BODY);
      const spots = new Map([['0,0', { ...goal }]]);
      const queue: [number, number][] = [[0, 0]];
      for (let q = queue.shift(); q; q = queue.shift()) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [i, j] = [q[0] + dx, q[1] + dz];
        const spot = { x: goal.x + i * STEP, z: goal.z + j * STEP };
        if (spots.has(`${i},${j}`) || !free(spot.x, spot.z)) continue;
        spots.set(`${i},${j}`, spot);
        queue.push([i, j]);
      }
      const mine = ALL_TOWER_STATIONS.filter(({ id }) => id.startsWith(`wi_${b.id}_`));
      if (mine.length < 2) wrong.push(`${b.id}: only ${mine.length} things to use`);
      for (const s of mine) {
        const away = (p: { x: number; z: number }) => Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
        const spot = [...spots.values()].reduce((a, c) => (away(c) < away(a) ? c : a));
        me.pos = { ...spot, y: b.baseY };
        me.vel = { x: 0, y: 0, z: 0 };
        me.yaw = Math.atan2(s.pos.x - spot.x, s.pos.z - spot.z);
        h.wait(0.05);
        const got = h.sim.tower.inReach(me);
        if (!got) { wrong.push(`${s.id}: out of reach (${away(spot).toFixed(1)} m)`); continue; }
        if (got.id !== s.id) continue;
        h.press('interact');
        if (s.kind === 'sit') {
          if (h.sim.tower.pose?.id !== s.id) wrong.push(`${s.id}: did not sit`);
          h.press('interact');
        }
      }
    }
    if (wrong.length) throw new Error(`${wrong.length} faults: ${wrong.slice(0, 30).join('; ')}`);
  },
}];
