import { FLATS_LIFT } from '../data/apexPawn';
import { LOAN_DESK } from '../data/loanShark';
import { EXCHANGE_LIFT } from '../data/liftShaft';
import { ALL_TOWER_STATIONS } from '../data/towers';
import { storeyOf, UPPER_FLOORS, upperFloorOf } from '../data/upperFloors';
import { walkInFrame, walkInOf } from '../data/walkIns';
import { createEmptyPlayerInput } from '../sim/botAI';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}
const STEP = 0.25, BODY = 0.42;

/** On foot around one building, in its own local metres (x to the right as you face it from inside, -z the street) */
export function visitor(h: AgentHarness, buildingId: string) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const b = h.sim.city.buildings.find(({ id }) => id === buildingId)!;
  const f = walkInFrame(walkInOf(buildingId)!.door, b);
  const walk = (label: string, path: [number, number][]) => {
    for (const [x, z] of path) {
      const to = f.at(x, z), left = () => Math.hypot(to.x - me.pos.x, to.z - me.pos.z);
      for (let i = 0; i < 700 && left() > 0.3; i++) {
        me.yaw = Math.atan2(to.x - me.pos.x, to.z - me.pos.z);
        h.sim.step({ ...createEmptyPlayerInput(), throttle: Math.min(1, left() + 0.2) }, 1 / 60);
      }
      expect(left() <= 0.3, `${label}: stuck ${left().toFixed(1)} m before (${x}, ${z}), at y ${me.pos.y.toFixed(1)}`);
    }
  };
  return {
    me, b, f, walk,
    place: (x: number, z: number, y = 0) => { Object.assign(me.pos, f.at(x, z), { y: b.baseY + y }); me.vel = { x: 0, y: 0, z: 0 }; h.wait(0.1); },
    /** From inside the cab, to the other floor */
    ride: (y: number) => {
      h.press('interact');
      h.wait(4.5);
      expect(Math.abs(me.pos.y - b.baseY - y) < 0.1, `should arrive ${y} m up, at ${(me.pos.y - b.baseY).toFixed(1)} (${h.observe().prompt})`);
    },
  };
}

/** In off the street at Metro Telephone, up the elevator and through to the loan shark's desk */
export function visitLoanShark(h: AgentHarness): void {
  const v = visitor(h, 'link_metro_telephone');
  v.place(0, -v.f.D / 2 - 2.4);
  v.walk('to the elevator', [[0, -v.f.D / 2 + 1.6], [0, 6], [0, EXCHANGE_LIFT.z]]);
  v.ride(LOAN_DESK.y);
  v.walk('to the desk', [[0, 5.5], [0, LOAN_DESK.z + 1.6]]);
}

export const upperFloorScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'tech flats (#945): the street door opens, the elevator goes up, and both flats can be walked into',
    run: (h) => {
      const v = visitor(h, 'bldg_front_pawn'), { x, z } = FLATS_LIFT, up = upperFloorOf('bldg_front_pawn')!.y;
      const lobby = 8.85;
      v.place(v.f.W / 2 + 2.4, z);
      v.walk('in off the street', [[lobby, z]]);
      expect(v.me.insideBuildingId === v.b.id, 'the door should lead indoors');
      for (const way of [-1, 1]) {
        for (let i = 0; i < 90; i++) {
          v.me.yaw = Math.atan2(...(([a, c]) => [a, c] as const)(v.f.turned(0, way)));
          h.sim.step({ ...createEmptyPlayerInput(), throttle: 1 }, 1 / 60);
        }
        const off = Math.abs((v.me.pos.x - v.f.at(lobby, z).x) + (v.me.pos.z - v.f.at(lobby, z).z));
        expect(off < 1.3, `the lobby should be shut off from the shop: got ${off.toFixed(1)} m along`);
        v.walk('back to the middle', [[lobby, z]]);
      }
      v.walk('into the cab', [[x, z]]);
      v.ride(up);
      v.walk('into 3A and back', [[lobby, z], [lobby, -1], [6.9, -1], [lobby, -1]]);
      v.walk('into 3B and back', [[lobby, 3.9], [6.9, 3.9], [lobby, 3.9]]);
      v.walk('home again', [[lobby, z], [x, z]]);
      v.ride(0);
      v.walk('out to the street', [[lobby, z], [v.f.W / 2 + 2.4, z]]);
      expect(!v.me.insideBuildingId, 'should be back on the street');
    },
  },
  {
    name: 'loan shark (#945): upstairs in Metro Telephone, out of reach from the lobby below, and locked off at Heat 3',
    run: (h) => {
      const v = visitor(h, 'link_metro_telephone');
      h.sim.career.loanSharkDebt = 500;
      const near = () => h.sim.screens.stations(v.me).some((s) => s.id === 'loan_shark');
      v.place(LOAN_DESK.x, LOAN_DESK.z + 1.5);
      expect(!near(), 'not from the ground floor underneath');
      visitLoanShark(h);
      expect(near(), 'the desk should take payments');
      v.walk('back to the cab', [[0, 5.5], [0, EXCHANGE_LIFT.z]]);
      h.cheatHeat(3);
      v.ride(0);
      h.press('interact');
      h.wait(4.5);
      expect(Math.abs(v.me.pos.y - v.b.baseY) < 0.1, 'at Heat 3 it should not go back up');
    },
  },
  {
    name: 'upstairs floors (#945): nothing overlaps, and everything to use can be walked to from the elevator and used',
    run: (h) => {
      const wrong: string[] = [];
      for (const u of UPPER_FLOORS) {
        const v = visitor(h, u.buildingId), { body } = storeyOf(u, v.b);
        const boxes = h.sim.city.props.filter((p) => p.solid && (p.id.startsWith(`wi_${body.id}_`) || p.id.startsWith(`${body.id}_shell_`)));
        for (const [i, p] of boxes.entries()) {
          if (Math.abs(p.baseY - body.baseY) > 2.9) wrong.push(`${p.id}: at y ${p.baseY}, not on its floor`);
          for (const q of boxes.slice(i + 1)) if ((p.width + q.width) / 2 - Math.abs(p.x - q.x) > 0.06 && (p.depth + q.depth) / 2 - Math.abs(p.z - q.z) > 0.06 && !(p.kind === 'partition' && q.kind === 'partition')) wrong.push(`${p.id} overlaps ${q.id}`);
        }
        const start = v.f.at(u.lift.x + u.lift.nx * (u.lift.depth / 2 + 0.7), u.lift.z + u.lift.nz * (u.lift.depth / 2 + 0.7));
        const free = (x: number, z: number) => !boxes.some((p) => p.baseY < body.baseY + 1.7 && Math.abs(x - p.x) < p.width / 2 + BODY && Math.abs(z - p.z) < p.depth / 2 + BODY);
        const spots = new Map([['0,0', start]]), queue: [number, number][] = [[0, 0]];
        for (let q = queue.shift(); q; q = queue.shift()) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [i, j] = [q[0] + dx, q[1] + dz], s = { x: start.x + i * STEP, z: start.z + j * STEP };
          if (spots.has(`${i},${j}`) || Math.abs(s.x - body.x) > body.width / 2 || Math.abs(s.z - body.z) > body.depth / 2 || !free(s.x, s.z)) continue;
          spots.set(`${i},${j}`, s);
          queue.push([i, j]);
        }
        const mine = ALL_TOWER_STATIONS.filter(({ id }) => id.startsWith(`wi_${body.id}_`));
        if (mine.length < 2) wrong.push(`${body.id}: only ${mine.length} things to use`);
        for (const s of mine) {
          const away = (p: { x: number; z: number }) => Math.hypot(p.x - s.pos.x, p.z - s.pos.z);
          const spot = [...spots.values()].reduce((a, c) => (away(c) < away(a) ? c : a));
          Object.assign(v.me.pos, spot, { y: body.baseY });
          v.me.vel = { x: 0, y: 0, z: 0 };
          v.me.yaw = Math.atan2(s.pos.x - spot.x, s.pos.z - spot.z);
          h.wait(0.05);
          if (Math.abs(v.me.pos.y - body.baseY) > 0.1) wrong.push(`${s.id}: fell to y ${v.me.pos.y.toFixed(1)}`);
          if (!h.sim.tower.inReach(v.me)) wrong.push(`${s.id}: out of reach (${away(spot).toFixed(1)} m)`);
        }
      }
      expect(!wrong.length, `${wrong.length} faults: ${wrong.slice(0, 30).join('; ')}`);
    },
  },
];
