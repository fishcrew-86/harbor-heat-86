import * as THREE from 'three';
import { CameraRig } from '../render/cameraRig';
import type { CameraCollisionWorld } from '../render/cameraCollision';
import type { ThinOccluder } from '../render/cameraThinProps';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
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
  {
    name: 'camera (#30): beside a wall the on-foot lens rises and keeps the player near the centre',
    run: (h) => {
      const me = walker(h, 0); // facing +Z; the right-hand side is -X, so the wall goes on the left (+X)
      const wall: SolidBox = { id: 'test_wall', minX: 0.8, maxX: 6, minY: 0, maxY: 12, minZ: -30, maxZ: 30 }; // synthetic fixture
      const open = new CameraRig(16 / 9);
      open.setCollisionWorld(openWorld());
      settle(h, open, me);
      const rig = new CameraRig(16 / 9);
      rig.setCollisionWorld(openWorld([wall]));
      settle(h, rig, me, 240);
      const rise = rig.camera.position.y - open.camera.position.y;
      expect(rise > 0.5, `the lens should rise beside the wall (rose ${rise.toFixed(2)} m)`);
      const body = onScreen(rig, me.pos.x, 1, me.pos.z);
      expect(Math.abs(body.x) < 0.2, `the player should sit near the centre beside the wall (screen x ${body.x.toFixed(2)})`);
      expect(body.y > -0.6 && body.y < 0.2, `the player should stay framed vertically (screen y ${body.y.toFixed(2)})`);
    },
  },
  {
    name: 'camera (#30): walking up to the pallet keeps it beside the player, not behind the body',
    run: (h) => {
      const me = walker(h, 0);
      const rig = new CameraRig(16 / 9);
      rig.setCollisionWorld(openWorld());
      rig.focusPoint = new THREE.Vector3(0, 0, 1.6); // synthetic fixture: the pallet just ahead
      settle(h, rig, me);
      const pallet = onScreen(rig, 0, 0.4, 1.6);
      const body = onScreen(rig, 0, 0.9, 0);
      expect(Math.abs(pallet.x) < 0.8 && Math.abs(pallet.y) < 0.8, `the pallet should be well inside the frame (${pallet.x.toFixed(2)}, ${pallet.y.toFixed(2)})`);
      expect(Math.abs(pallet.x - body.x) > 0.12, `the pallet should sit beside the body on screen (pallet x ${pallet.x.toFixed(2)}, body x ${body.x.toFixed(2)})`);
    },
  },
  {
    name: 'camera (#30): loading a trunk with the load in hand looks in from about 30 degrees off the rear axis',
    run: (h) => {
      const base = h.sim.vehicles[0];
      const spec = VEHICLE_ARCHETYPES.van;
      const van = { ...base, id: 'cam_test_van', archetype: 'van' as const, driverId: null, trunkOpen: true, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0 }; // synthetic fixture, facing +Z
      const world = openWorld([], [van]);
      const back = spec.length * 0.5 + 0.55;
      // At the rear bumper, a little to one side, carrying a pallet, facing the doors.
      const me = { ...walker(h, 0), pos: { x: -0.5, y: 0, z: -back }, slots: ['test_pallet', null, null] as (string | null)[], activeSlot: 0 };
      const rig = new CameraRig(16 / 9);
      rig.setCollisionWorld(world);
      for (let i = 0; i < 150; i++) rig.update(me, null, base, 1 / 60);
      expect(rig.isTrunkShot, 'the loading shot should be framed');
      const c = rig.camera.position;
      const bayZ = -(spec.length * 0.5 - 0.9);
      const swing = Math.abs(Math.atan2(c.x, -(c.z - bayZ))) * (180 / Math.PI);
      expect(swing > 22 && swing < 40, `the lens should sit about 30 degrees off the rear axis (${swing.toFixed(0)} degrees)`);
    },
  },
  {
    name: 'camera (#30): at speed the chase lens looks further up the road with a flatter pitch',
    run: (h) => {
      const base = h.sim.vehicles[0];
      const spec = VEHICLE_ARCHETYPES.van;
      const me = { ...h.sim.getLocalAgent(), vehicleId: 'cam_speed_van', insideBuildingId: null };
      const pitchAt = (speed: number) => {
        const van = { ...base, id: 'cam_speed_van', archetype: 'van' as const, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: speed }, yaw: 0, speed }; // synthetic fixture
        const rig = new CameraRig(16 / 9);
        rig.setCollisionWorld(openWorld([], [van]));
        for (let i = 0; i < 240; i++) rig.update(me, van, base, 1 / 60);
        const dir = rig.camera.getWorldDirection(new THREE.Vector3());
        return Math.asin(-dir.y) * (180 / Math.PI);
      };
      const rest = pitchAt(0);
      const fast = pitchAt(spec.maxSpeed);
      expect(fast < rest - 6 && fast < 5.5, `the pitch should flatten to under 5.5 degrees at speed (rest ${rest.toFixed(1)} deg, speed ${fast.toFixed(1)} deg)`);
      expect(fast > 2, `the lens should still look down on the road at speed (${fast.toFixed(1)} deg)`);
    },
  },
];
