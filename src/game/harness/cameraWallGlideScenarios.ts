import * as THREE from 'three';
import type { CameraCollisionWorld } from '../render/cameraCollision';
import { CameraRig } from '../render/cameraRig';
import { WallGlide } from '../render/cameraWallGlide';
import { stepAgentOnFoot } from '../sim/agentPhysics';
import type { SolidBox } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Walking beside walls (#547): the on-foot lens glides when a wall blocks it; it never snaps and never enters one. */
interface WallGlideScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const DT = 1 / 60;
const worldOf = (walls: SolidBox[]): CameraCollisionWorld => ({ getColliders: () => walls, getVehicles: () => [], groundAt: () => 0 });

/** Walks from the origin along +Z and turns at `turnAt` seconds; reports the worst frame. */
function walk(h: AgentHarness, walls: SolidBox[], turnAt: number, steer: number, seconds: number, startZ: number) {
  const { sim } = h;
  const rig = new CameraRig(16 / 9);
  rig.setCollisionWorld(worldOf(walls));
  const me = { ...sim.getLocalAgent(), pos: { x: 0, y: 0, z: startZ }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0, yaw: 0, aiming: false };
  for (let i = 0; i < 120; i++) rig.update(me, null, sim.vehicles[0], DT);
  const lens = rig.camera.position;
  const last = lens.clone();
  let snap = 0, off = 0, inside = 0, hidden = 0;
  for (let i = 0; i < seconds / DT; i++) {
    const t = i * DT, x = me.pos.x, z = me.pos.z;
    const turning = t >= turnAt && t < turnAt + Math.PI / 5;
    stepAgentOnFoot(me, { throttle: 1, steer: turning ? steer : 0, strafe: 0, lookDeltaX: 0, lookDeltaY: 0, sprint: false }, sim.city, walls, DT);
    me.pos.y = 0; // the fixture has its own flat ground
    rig.update(me, null, sim.vehicles[0], DT);
    rig.camera.updateMatrixWorld();
    snap = Math.max(snap, lens.distanceTo(last) - Math.hypot(me.pos.x - x, me.pos.z - z));
    last.copy(lens);
    off = Math.max(off, Math.abs(new THREE.Vector3(me.pos.x, 1, me.pos.z).project(rig.camera).x));
    if (walls.some((b) => lens.x > b.minX && lens.x < b.maxX && lens.y > b.minY && lens.y < b.maxY && lens.z > b.minZ && lens.z < b.maxZ)) inside++;
    if (rig.hidesLocalBody) hidden++;
  }
  return { snap, off, inside, hidden };
}

function check(r: ReturnType<typeof walk>, where: string): void {
  expect(r.snap < 0.45, `${where}: the lens moved ${r.snap.toFixed(2)} m in one frame`);
  expect(r.inside === 0, `${where}: the lens was inside a wall for ${r.inside} frames`);
  expect(r.off < 0.5, `${where}: the player drifted to ${r.off.toFixed(2)} of the half frame`);
  expect(r.hidden === 0, `${where}: the player vanished for ${r.hidden} frames`);
}

export const cameraWallGlideScenarios: WallGlideScenario[] = [
  {
    name: 'camera (#547): turning away from a wall never snaps the lens or puts it in the wall',
    run: (h) => {
      const wall: SolidBox = { id: 'wall', minX: 0.8, maxX: 14, minY: 0, maxY: 9, minZ: -30, maxZ: 40 };
      for (const steer of [1, -1]) check(walk(h, [wall], 1, steer, 4, 0), steer > 0 ? 'away from the wall' : 'towards the wall');
    },
  },
  {
    name: 'camera (#547): walking round a building corner glides the lens in, always with the player in sight',
    run: (h) => {
      const block: SolidBox = { id: 'block', minX: 0.8, maxX: 24, minY: 0, maxY: 9, minZ: -30, maxZ: 0 };
      for (const past of [0.45, 0.7, 1.2, 2]) check(walk(h, [block], 1, -1, 4, past - 1 * 5.4), `turning ${past} m past the corner`);
    },
  },
  {
    name: 'camera (#547): with no wall in the way the glide leaves the lens exactly where it was',
    run: () => {
      const glide = new WallGlide();
      const world = worldOf([]);
      const eye = new THREE.Vector3(), free = new THREE.Vector3(), pos = new THREE.Vector3();
      for (let i = 0; i < 240; i++) {
        const a = i * 0.05;
        eye.set(i * 0.09, 1.65, 0);
        free.set(eye.x - Math.sin(a) * 4.4, 2.25 + Math.sin(i * 0.1) * 0.3, -Math.cos(a) * 4.4);
        pos.copy(free);
        glide.apply(world, eye, free, pos, DT, i > 0);
        expect(pos.equals(free), `the lens moved on frame ${i}`);
      }
    },
  },
];
