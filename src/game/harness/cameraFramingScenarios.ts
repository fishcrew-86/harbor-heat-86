import * as THREE from 'three';
import { CameraRig } from '../render/cameraRig';
import type { CameraCollisionWorld } from '../render/cameraCollision';
import type { ThinOccluder } from '../render/cameraThinProps';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { GUNS } from '../data/gunConfig';
import type { SolidBox } from '../sim/math';
import type { AgentHarness } from './agentHarness';

/** Camera framing (#30): thin props, walls, the pickup, trunk loading and the chase at speed. */
interface CameraFramingScenario {
  name: string;
  run: (h: AgentHarness) => void;
}

class AssertionFailed extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new AssertionFailed(msg);
}

type Vehicles = AgentHarness['sim']['vehicles'];

function openWorld(colliders: SolidBox[] = [], vehicles: Vehicles = []): CameraCollisionWorld {
  return { getColliders: () => colliders, getVehicles: () => vehicles, groundAt: () => 0 };
}

/** A walker at the origin (synthetic fixture), facing `yaw`. */
function walker(h: AgentHarness, yaw: number) {
  return { ...h.sim.getLocalAgent(), pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, vehicleId: null, insideBuildingId: null, pitch: 0, yaw, aiming: false };
}

function settle(h: AgentHarness, rig: CameraRig, agent: ReturnType<typeof walker>, frames = 150): void {
  for (let i = 0; i < frames; i++) rig.update(agent, null, h.sim.vehicles[0], 1 / 60);
  rig.camera.updateMatrixWorld();
}

/** Where a world point lands on screen (normalised device coordinates, -1..1). */
function onScreen(rig: CameraRig, x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).project(rig.camera);
}

/** How far (metres) a pole passes from the lens-to-body line, and the clearance the body needs at that distance. */
function poleMiss(lens: THREE.Vector3, body: { x: number; z: number }, pole: ThinOccluder): { miss: number; need: number } {
  const dx = body.x - lens.x;
  const dz = body.z - lens.z;
  const len = Math.hypot(dx, dz);
  const t = ((pole.x - lens.x) * dx + (pole.z - lens.z) * dz) / (len * len);
  const miss = Math.abs((pole.x - lens.x) * dz - (pole.z - lens.z) * dx) / len;
  return { miss, need: pole.r + 0.35 * t };
}

export const cameraFramingScenarios: CameraFramingScenario[] = [
  {
    name: 'camera: a shot kicks the view up in first person too, less than from behind and least through a scope, and it settles',
    run: (h) => {
      const kicked = (how: 'behind' | 'eyes' | 'scope') => {
        const rig = new CameraRig(16 / 9), me = walker(h, 0), dir = new THREE.Vector3();
        rig.setCollisionWorld(openWorld());
        if (how !== 'behind') rig.playMode = 'driver';
        if (how === 'scope') rig.viewPose = 'scope';
        const tilt = () => Math.asin(rig.camera.getWorldDirection(dir).y);
        settle(h, rig, me, 400);
        const before = tilt();
        rig.kick(GUNS.bolt_rifle.kick);
        settle(h, rig, me, 1);
        const up = tilt() - before;
        settle(h, rig, me, 60);
        expect(Math.abs(tilt() - before) < 0.002, `${how}: should settle, off by ${tilt() - before}`);
        return up;
      };
      const behind = kicked('behind'), eyes = kicked('eyes'), scope = kicked('scope');
      expect(eyes > 0.03 && eyes < behind && scope > 0.005 && scope < eyes, `kicks: ${behind} from behind, ${eyes} first person, ${scope} scoped`);
    },
  },
  {
    name: 'camera (#30): a lamp pole on the sight line slides the on-foot lens until the pole passes beside the body',
    run: (h) => {
      const me = walker(h, 0); // facing +Z
      const plain = new CameraRig(16 / 9);
      plain.setCollisionWorld(openWorld());
      settle(h, plain, me);
      const lens = plain.camera.position.clone();
      // A pole halfway along the default sight line to the body.
      const pole: ThinOccluder = { id: 'test_pole', x: lens.x * 0.5, z: lens.z * 0.5, r: 0.15, minY: 0, maxY: 7.2 };
      const before = poleMiss(lens, me.pos, pole);
      expect(before.miss < before.need, `fixture: the pole should cut the body first (miss ${before.miss.toFixed(2)} m)`);

      const rig = new CameraRig(16 / 9);
      rig.setCollisionWorld(openWorld());
      rig.setThinOccluders([pole]);
      settle(h, rig, me);
      const after = poleMiss(rig.camera.position, me.pos, pole);
      expect(after.miss >= after.need, `the pole should pass beside the body (miss ${after.miss.toFixed(2)} m, needs ${after.need.toFixed(2)} m)`);
      expect(rig.camera.position.distanceTo(lens) < 1.3, `the lens should only nudge sideways (moved ${rig.camera.position.distanceTo(lens).toFixed(2)} m)`);
      const body = onScreen(rig, me.pos.x, 1, me.pos.z);
      expect(Math.abs(body.x) < 0.35, `the player should stay near the centre (screen x ${body.x.toFixed(2)})`);

      const knocked = new CameraRig(16 / 9);
      knocked.setCollisionWorld(openWorld());
      knocked.setThinOccluders([pole], () => true);
      settle(h, knocked, me);
      expect(knocked.camera.position.distanceTo(lens) < 0.02, 'a knocked-over lamp should leave the lens where it was');
    },
  },
];
