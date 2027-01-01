import { ALL_TOWER_STATIONS, CROWN_H, TERRACE, TOWERS, towerFrame, type TowerSpec } from '../data/towers';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const STEP = 0.25;
const BODY = 0.42;

function visit(h: AgentHarness, spec: TowerSpec) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const b = h.sim.city.buildings.find(({ id }) => id === spec.id)!;
  const f = towerFrame(spec, b);
  const place = (lx: number, lz: number, y: number) => {
    me.pos = { ...f.at(lx, lz), y };
    me.vel = { x: 0, y: 0, z: 0 };
    h.wait(0.1);
  };
  const walk = (label: string, points: { x: number; z: number }[], near = 0.3) => {
    for (const p of points) {
      const left = () => Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
      for (let i = 0; i < 600 && left() > near; i++) {
        me.yaw = Math.atan2(p.x - me.pos.x, p.z - me.pos.z);
        h.sim.step({ ...createEmptyPlayerInput(), throttle: Math.min(1, left() + 0.2) }, 1 / 60);
      }
      const at = [me.pos.x - b.x, me.pos.z - b.z, me.pos.y].map((v) => v.toFixed(1)).join(', ');
      expect(left() <= near, `${spec.sign}, ${label}: stalled at (${at}) before (${(p.x - b.x).toFixed(1)}, ${(p.z - b.z).toFixed(1)})`);
    }
  };
  const go = (label: string, path: [number, number][]) => walk(label, path.map(([x, z]) => f.at(x, z)));

  /** Every spot a player can stand on this floor, walking out from the elevator, with the way there */
  const flood = (y: number) => {
    const boxes = h.sim.city.props.filter((p) => p.solid && p.baseY < y + 1.7 && p.baseY + p.height > y + 0.3 && Math.abs(p.x - b.x) < 30 && Math.abs(p.z - b.z) < 30);
    const inCrown = (x: number, z: number) => Math.abs(x - b.x) < b.width / 2 - TERRACE - 0.7 && Math.abs(z - b.z) < b.depth / 2 - TERRACE - 0.7;
    const inBody = (x: number, z: number) => Math.abs(x - b.x) < b.width / 2 - 0.8 && Math.abs(z - b.z) < b.depth / 2 - 0.8;
    const free = (x: number, z: number) => (y === 0 ? inBody(x, z) : inCrown(x, z))
      && !boxes.some((p) => Math.abs(x - p.x) < p.width / 2 + BODY && Math.abs(z - p.z) < p.depth / 2 + BODY);
    const from = f.at(0, f.cabZ - 2.6);
    const seen = new Map<string, { x: number; z: number; prev: string | null }>([['0,0', { ...from, prev: null }]]);
    const queue: [number, number][] = [[0, 0]];
    for (let q = queue.shift(); q; q = queue.shift()) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [i, j] = [q[0] + dx, q[1] + dz];
        const spot = { x: from.x + i * STEP, z: from.z + j * STEP };
        if (seen.has(`${i},${j}`) || !free(spot.x, spot.z)) continue;
        seen.set(`${i},${j}`, { ...spot, prev: `${q[0]},${q[1]}` });
        queue.push([i, j]);
      }
    }
    return seen;
  };
  return { me, b, f, place, walk, go, flood, prompt: () => String(h.observe().prompt ?? '') };
}

const near = (y: number, want: number) => Math.abs(y - want) < 0.1;

export const towerScenarios: { name: string; run: (h: AgentHarness) => void }[] = TOWERS.flatMap((spec) => [
  {
    name: `tower ${spec.theme}: walk in off the street, ride to the top, out on the terrace, up to the roof and back to the street`,
    run: (h: AgentHarness) => {
      const t = visit(h, spec);
      const { D, cabZ } = t.f;
      const ride = (presses: number, want: number) => {
        for (let i = 0; i < presses; i++) {
          h.press('interact');
          h.wait(0.2);
        }
        h.wait(4.5);
        expect(near(t.me.pos.y, want), `${spec.sign}: should arrive at y ${want}, at ${t.me.pos.y.toFixed(1)}`);
      };
      t.place(0, -D / 2 - 2.6, 0);
      t.go('street to cab', [[0, -D / 2 + 2], [0, cabZ - 5.4], [0, cabZ]]);
      expect(t.prompt().includes(spec.topLabel), `${spec.sign}: the cab should offer ${spec.topLabel}, said "${t.prompt()}"`);
      ride(1, spec.topY);
      t.go('to the terrace and back', [[0, cabZ - 3], [0, -D / 2 + TERRACE + 1], [0, -D / 2 + 2.4], [0, -D / 2 + TERRACE + 1], [0, cabZ - 3], [0, cabZ]]);
      ride(2, spec.topY + CROWN_H);
      t.go('onto the roof and back', [[0, cabZ - 3], [0, cabZ]]);
      ride(1, 0);
      t.go('back to the street', [[0, cabZ - 5.4], [0, -D / 2 + 2], [0, -D / 2 - 2.6]]);
    },
  },
  {
    name: `tower ${spec.theme}: every seat, machine, telescope and paper can be walked to and used`,
    run: (h: AgentHarness) => {
      const t = visit(h, spec);
      const mine = ALL_TOWER_STATIONS.filter(({ id }) => id.startsWith(`tw_${spec.theme}_`));
      expect(mine.length >= 12, `${spec.sign}: only ${mine.length} things to use`);
      const trapped: string[] = [];
      for (const y of [0, spec.topY, spec.topY + CROWN_H]) {
        const spots = t.flood(y);
        for (const s of mine.filter(({ pos }) => pos.y === y)) {
          const away = (p: { x: number; z: number }) => Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
          const out = t.f.at(t.f.W / 2 - 3, -t.f.D / 2 + 2.2);
          if (Math.abs(s.pos.x - t.b.x) > t.b.width / 2 - TERRACE && y === spec.topY) { // out on the terrace
            t.me.pos = { ...out, y };
          } else {
            const best = [...spots.entries()].reduce((a, c) => (away(c[1]) < away(a[1]) ? c : a));
            if (away(best[1]) > 1.7) {
              trapped.push(`${s.id} (${away(best[1]).toFixed(1)} m)`);
              continue;
            }
            const way: { x: number; z: number }[] = [];
            for (let k: string | null = best[0]; k; k = spots.get(k)!.prev) way.unshift(spots.get(k)!);
            t.place(0, t.f.cabZ - 2.6, y);
            t.walk(s.id, way.filter((_, i) => i % 2 === 0 || i === way.length - 1), 0.16);
          }
          t.me.yaw = Math.atan2(s.pos.x - t.me.pos.x, s.pos.z - t.me.pos.z);
          h.wait(0.05);
          const got = h.sim.tower.inReach(t.me);
          expect(got, `${s.id}: nothing in reach`);
          if (got.id !== s.id) continue; // two seats side by side: the nearer one wins
          h.press('interact');
          if (s.kind === 'sit' || s.kind === 'scope') {
            expect(h.sim.tower.pose?.id === s.id, `${s.id}: should be in use`);
            if (s.kind === 'sit') {
              const at = h.sim.tower.seated(t.me).pos;
              expect(Math.hypot(at.x - s.pos.x, at.z - s.pos.z) < 0.01, `${s.id}: you should see the room from the seat, not from where you stood`);
            }
            h.press('interact');
          } else if (s.text) expect(h.sim.sandbox.eventLog.some((e) => e.text.includes(s.text!)), `${s.id}: should say its text`);
        }
      }
      expect(!trapped.length, `${spec.sign}, out of reach: ${trapped.join('; ')}`);
    },
  },
  {
    name: `tower ${spec.theme}: every edge of the terrace and roof holds a running jump`,
    run: (h: AgentHarness) => {
      const t = visit(h, spec);
      const { W, D } = t.f;
      for (const [y, hw, hd] of [[spec.topY, W / 2, D / 2], [spec.topY + CROWN_H, W / 2 - TERRACE, D / 2 - TERRACE]]) {
        for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (const slide of [-0.7, 0, 0.7]) {
          t.place(dx * (hw - 1.4) + (dx ? 0 : slide * hw), dz * (hd - 1.4) + (dz ? 0 : slide * hd), y);
          const [wx, wz] = t.f.turned(dx, dz);
          t.me.yaw = Math.atan2(wx, wz);
          for (let i = 0; i < 120; i++) h.sim.step({ ...createEmptyPlayerInput(), throttle: 1, sprint: true, jump: i % 20 === 0 }, 1 / 60);
          expect(t.me.pos.y > y - 0.2, `${spec.sign}: went over the edge at y ${y} heading (${dx}, ${dz}), slide ${slide}`);
        }
      }
    },
  },
]);
