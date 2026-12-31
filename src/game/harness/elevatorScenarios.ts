import { CAB, CREDIT_ELEVATOR, CROWN_D, CROWN_W, ROOF_Y, TOP_Y, TOWER_ID, TOWER_STATIONS } from '../data/creditTower';
import type { PeerStatePacket } from '../net/roomSync';
import { createRemotePeerMotion, stepRemotePeerMotion } from '../net/remotePeerState';
import { createEmptyPlayerInput } from '../sim/botAI';
import { createItem, giveItemToAgent } from '../sim/itemSystem';
import type { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Path = [number, number][];
function tower(h: AgentHarness) {
  if (h.sim.getLocalVehicle()) h.press('enter_exit');
  const me = h.sim.getLocalAgent();
  const b = h.sim.city.buildings.find(({ id }) => id === TOWER_ID)!;
  const place = (lx: number, lz: number, y = 0) => {
    me.pos = { x: b.x + lx, y, z: b.z + lz };
    me.vel = { x: 0, y: 0, z: 0 };
    h.wait(0.1);
  };
  const go = (label: string, path: Path, near = 0.3) => {
    for (const [lx, lz] of path) {
      const left = () => Math.hypot(b.x + lx - me.pos.x, b.z + lz - me.pos.z);
      for (let i = 0; i < 700 && left() > near; i++) {
        me.yaw = Math.atan2(b.x + lx - me.pos.x, b.z + lz - me.pos.z);
        h.sim.step({ ...createEmptyPlayerInput(), throttle: Math.min(1, left() + 0.2) }, 1 / 60);
      }
      expect(left() <= near, `${label}: stalled at (${(me.pos.x - b.x).toFixed(1)}, ${(me.pos.z - b.z).toFixed(1)}, y ${me.pos.y.toFixed(1)}) before (${lx}, ${lz})`);
    }
  };
  const said = () => h.sim.sandbox.eventLog.map((e) => e.text).join('|');
  const prompt = () => String(h.observe().prompt ?? '');
  return { me, b, place, go, said, prompt };
}
const near = (y: number, want: number) => Math.abs(y - want) < 0.1;

export const elevatorScenarios: { name: string; run: (h: AgentHarness) => void }[] = [
  {
    name: 'credit tower: walk in off the street, ride to the top with bulk loot, then to the helipad and back down',
    run: (h) => {
      const t = tower(h);
      t.place(0, -17);
      const loot = createItem('freight_pallet', { ...t.me.pos });
      expect(giveItemToAgent(t.me, loot), 'should pick the pallet up');
      h.sim.items.push(loot);
      t.go('street to cab', [[0, -10], [0, 1.6], [0, CAB.z]]);
      expect(t.prompt().includes('EXECUTIVE FLOOR'), `the cab should offer the top floor, said "${t.prompt()}"`);
      h.press('interact');
      h.wait(4.5);
      expect(near(t.me.pos.y, TOP_Y), `should arrive at the top floor, at y ${t.me.pos.y}`);
      expect(t.me.slots.includes(loot.id), 'the pallet should still be in hand');
      t.go('out onto the terrace', [[0, 3.6], [0, -7], [0, -10.8]]);
      expect(near(t.me.pos.y, TOP_Y) && !t.me.insideBuildingId, 'the terrace should be outdoors, at the top');
      t.go('back to the cab', [[0, -7], [0, 3.6], [0, CAB.z]]);
      h.press('interact');
      h.wait(0.2);
      h.press('interact');
      h.wait(4.5);
      expect(near(t.me.pos.y, ROOF_Y), `a second press should pick the helipad, at y ${t.me.pos.y}`);
      t.go('out onto the helipad', [[0, 3.6], [0, -4]]);
      t.go('back in', [[0, 3.6], [0, CAB.z]]);
      h.press('interact');
      h.wait(4.5);
      expect(near(t.me.pos.y, 0), 'the elevator should come back to the lobby');
      t.go('out to the street', [[0, 3.6], [0, 1.6], [0, -17]]);
    },
  },
  {
    name: 'elevator lockdown: at Heat 3 it will not go up, but still brings you down',
    run: (h) => {
      const t = tower(h);
      t.place(0, CAB.z);
      h.sim.career.heat = 3;
      expect(t.prompt().includes('DOWN ONLY'), `the lobby should say it is locked, said "${t.prompt()}"`);
      h.press('interact');
      h.wait(4.5);
      expect(near(t.me.pos.y, 0), 'it should not go up at Heat 3');
      t.place(0, CAB.z, ROOF_Y);
      h.sim.career.heat = 3;
      h.press('interact');
      h.wait(4.5);
      expect(near(t.me.pos.y, 0), `it should still go down, at y ${t.me.pos.y}`);
    },
  },
  {
    name: 'elevator: stepping out cancels the ride, and a rider who dies is left where they are',
    run: (h) => {
      const t = tower(h);
      t.place(0, CAB.z);
      h.press('interact');
      t.go('step out', [[0, 3]]);
      h.wait(5);
      expect(near(t.me.pos.y, 0), 'stepping out should cancel the ride');
      t.place(0, CAB.z);
      const ride = h.sim.elevators.states.find((e) => e.def.id === CREDIT_ELEVATOR.id)!;
      h.wait(0.5);
      h.press('interact');
      for (let i = 0; i < 300 && ride.ride?.phase !== 'travel'; i++) h.wait(1 / 60);
      expect(ride.ride?.phase === 'travel', 'the ride should set off');
      const dead = { pos: { ...t.me.pos }, vel: { x: 0, y: 0, z: 0 }, alive: false, vehicleId: null };
      for (let i = 0; i < 120; i++) h.sim.elevators.step(dead, [dead], 1 / 60);
      expect(near(dead.pos.y, 0), 'a dead rider should not be moved');
    },
  },
  {
    name: 'elevator multiplayer: a crewmate in the cab comes along, one outside it does not, and nobody is seen gliding between floors',
    run: (h) => {
      const t = tower(h);
      const start = () => h.sim.elevators.start(CREDIT_ELEVATOR.id, 0, 1);
      t.place(0, CAB.z);
      start();
      h.wait(4.5);
      expect(near(t.me.pos.y, TOP_Y), 'sharing the cab should bring you along');
      t.place(0, 0);
      start();
      h.wait(4.5);
      expect(near(t.me.pos.y, 0), 'someone in the lobby should stay there');
      const peer = { peerId: 'p', name: 'P', pos: { x: 0, y: TOP_Y, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, archetype: 'sedan' } as unknown as PeerStatePacket;
      const motion = createRemotePeerMotion(peer);
      stepRemotePeerMotion(motion, { ...peer, pos: { x: 0, y: ROOF_Y, z: 0 } }, 1 / 60);
      expect(motion.pos.y === ROOF_Y, `a crewmate should appear on the roof at once, seen at y ${motion.pos.y}`);
    },
  },
  {
    name: 'credit tower: every edge of the terrace and helipad holds a running jump',
    run: (h) => {
      const t = tower(h);
      for (const [y, hw, hd] of [[TOP_Y, 15, 13], [ROOF_Y, CROWN_W / 2, CROWN_D / 2]]) {
        for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) for (const slide of [-0.7, 0, 0.7]) {
          t.place(dx * (hw - 1.4) + (dx ? 0 : slide * hw), dz * (hd - 1.4) + (dz ? 0 : slide * hd), y);
          t.me.yaw = Math.atan2(dx, dz);
          for (let i = 0; i < 120; i++) h.sim.step({ ...createEmptyPlayerInput(), throttle: 1, sprint: true, jump: i % 20 === 0 }, 1 / 60);
          expect(t.me.pos.y > y - 0.2, `went over the edge at y ${y} heading (${dx}, ${dz})`);
        }
      }
    },
  },
  {
    name: 'credit tower: every seat, telescope, paper and the coffee machine can be walked up to and used',
    run: (h) => {
      const t = tower(h);
      const routes: Record<string, Path> = {
        directory: [[0, -10], [-4.6, -5]], guest_book: [[0, -10], [0, -5], [8.4, -5]],
        sofa_lobby_w: [[0, -10], [-10, -9], [-11.8, -6.9]], sofa_lobby_s: [[0, -10], [-8, -9], [-8.2, -4.2], [-10.2, -4]],
        coffee: [[0, 3.6], [-5.4, 6.4]], sofa_top: [[0, 3.6], [0, -4.6], [4.6, -4.6]], desk_chair: [[0, 3.6], [4.5, 3.6], [4.6, 5.7], [5.9, 5.7]],
        desk_papers: [[0, 3.6], [3, 0.8], [7.2, 0.8], [7.2, 2.2]], terrace_scope: [[0, -7], [0, -10], [12.4, -10.2]], roof_scope: [[0, 3.6], [-9, -7]],
      };
      for (const s of TOWER_STATIONS) {
        const from: [number, number] = s.pos.y === 0 ? [0, -11.5] : [0, 3.6];
        t.place(...from, s.pos.y);
        t.go(s.id, routes[s.id]);
        t.me.yaw = Math.atan2(s.pos.x - t.me.pos.x, s.pos.z - t.me.pos.z);
        h.wait(0.05);
        expect(t.prompt() === `[E] ${s.action}`, `${s.id}: prompt was "${t.prompt()}"`);
        h.press('interact');
        if (s.text) expect(t.said().includes(s.text), `${s.id}: should say its text`);
        if (s.kind === 'sit' || s.kind === 'scope') {
          expect(h.sim.tower.pose?.id === s.id, `${s.id}: should be in use`);
          h.sim.step({ ...createEmptyPlayerInput(), throttle: 1 }, 1 / 60);
          expect(!h.sim.tower.pose, `${s.id}: moving should leave it`);
        }
      }
    },
  },
];
