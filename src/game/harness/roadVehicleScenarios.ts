import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { seatedPose } from '../sim/carSeats';
import { cabinOf, DRIVER_EYE, ROAD_LAYOUT, type RoadKind } from '../data/roadLayout';
import { isHauler, VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { loadOrUnloadVehicleTrunk } from '../sim/itemSystem';
import { TOW_PARTS } from '../render/towGear';
import { CameraRig } from '../render/cameraRig';
import { AgentHarness } from './agentHarness';

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

interface Gltf {
  nodes: { name: string; mesh?: number; translation?: [number, number, number] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number; material: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  materials: { name: string }[];
}

export const roadVehicleScenarios: { name: string; run: () => void }[] = [
  {
    name: 'driver view: the camera sits in the seat, leans less than the car and lets go of it on the way out',
    run: () => {
      const { sim } = new AgentHarness();
      const me = sim.getLocalAgent();
      for (const kind of Object.keys(ROAD_LAYOUT) as RoadKind[]) {
        const rig = new CameraRig(16 / 9);
        const parked = sim.vehicles[0];
        const car = { ...parked, archetype: kind, yaw: 0.8, pitch: 0.1, roll: -0.12, pos: { ...parked.pos, y: parked.pos.y - 0.05 } }; // sunk on its springs
        const chaseNear = rig.camera.near;
        rig.togglePlayMode();
        for (let i = 0; i < 60; i++) rig.update({ ...me, vehicleId: car.id }, car, car, 1 / 60);
        const root = new THREE.Object3D(), body = new THREE.Object3D();
        root.position.set(car.pos.x, car.pos.y, car.pos.z);
        root.rotation.y = car.yaw;
        body.rotation.set(car.pitch, 0, car.roll);
        root.add(body);
        root.updateMatrixWorld(true);
        const eye = body.worldToLocal(rig.camera.position.clone());
        const [x, y, z] = DRIVER_EYE[kind]!;
        expect(eye.distanceTo(new THREE.Vector3(x, y, z)) < 0.02, `${kind}: the eye is at ${eye.toArray().map((n) => n.toFixed(2))}`);
        expect(x > 0 && x < ROAD_LAYOUT[kind].side[0] && y < ROAD_LAYOUT[kind].roof, `${kind}: the eye is outside the driver's side of the cabin`);
        const lean = Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(rig.camera.quaternion).y);
        expect(Math.abs(lean) > 0.02 && Math.abs(lean) < Math.abs(car.roll) / 2, `${kind}: the view leans ${lean.toFixed(3)} for a body lean of ${car.roll}`);
        expect(rig.insideVehicleId === car.id && rig.hidesLocalBody, `${kind}: the driver's own windows and body should be hidden`);
        rig.togglePlayMode();
        rig.update({ ...me, vehicleId: car.id }, car, car, 1 / 60);
        expect(rig.insideVehicleId === null && rig.camera.near === chaseNear, `${kind}: the chase view kept the cabin's settings`);
      }
    },
  },
  {
    name: 'road vehicles: every model has its moving parts, fits its hitbox and stands on its wheels',
    run: () => {
      for (const kind of Object.keys(ROAD_LAYOUT) as RoadKind[]) {
        const file = `car_${kind}.glb`;
        const at = ROAD_LAYOUT[kind];
        const spec = VEHICLE_ARCHETYPES[kind];
        const bytes = readFileSync(new URL(`../../assets/models/${file}`, import.meta.url));
        const gear = kind === 'tow_truck'; // it carries a whole crane, and there are only ever a few
        expect(bytes.length <= (gear ? 570 : 440) * 1024, `${file} is ${bytes.length >> 10} KB`);
        const gltf: Gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
        const node = (name: string) => {
          const n = gltf.nodes.find((o) => o.name === name);
          expect(n?.mesh !== undefined, `${file} has no ${name}`);
          return { at: n.translation ?? [0, 0, 0], pieces: gltf.meshes[n.mesh].primitives };
        };
        const size = (name: string, axis: number) => {
          const n = node(name);
          const ends = n.pieces.map((p) => gltf.accessors[p.attributes.POSITION]);
          return [Math.min(...ends.map((e) => e.min![axis])) + n.at[axis], Math.max(...ends.map((e) => e.max![axis])) + n.at[axis]];
        };
        for (const part of ['body', 'glass', 'cabin', 'steer', 'needle_speed', 'needle_rpm', 'wheel', ...(at.opens ? ['trunk'] : ['door_l', 'door_r']), ...(gear ? TOW_PARTS : [])]) node(part);

        const [rear, front] = size('body', 2);
        const [right, left] = size('body', 0);
        expect(Math.abs(front - rear - spec.length) < 0.45, `${file} is ${(front - rear).toFixed(2)} m long, its hitbox ${spec.length}`);
        expect(Math.abs(left - right - spec.width) < 0.5, `${file} is ${(left - right).toFixed(2)} m wide, its hitbox ${spec.width}`);
        expect(Math.abs(size('wheel', 1)[1] - at.wheelR) < 0.01, `${file} wheels don't match wheelR ${at.wheelR}`);
        expect(size('body', 1)[0] > 0.1, `${file} drags on the road`);
        expect(size('steer', 0)[0] > 0.05, `${file} is not left-hand drive`);
        for (const name of ['skin', 'accent', 'head', 'tail', 'turnL', 'turnR']) expect(gltf.materials.some((m) => m.name === name), `${file} has nothing painted "${name}"`);
        const triangles = gltf.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
        expect(triangles <= (gear ? 10000 : 9000), `${file} has ${triangles} triangles`);
      }
    },
  },
  {
    name: 'garbage truck model: it has its moving parts, fits its hitbox and stands on its wheels',
    run: () => {
      const bytes = readFileSync(new URL('../../assets/models/garbageTruck.glb', import.meta.url));
      expect(bytes.length <= 440 * 1024, `garbageTruck.glb is ${bytes.length >> 10} KB`);
      const gltf: Gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      const span = (name: string, axis: number): [number, number] => {
        const n = gltf.nodes.find((o) => o.name === name);
        expect(n?.mesh !== undefined, `garbageTruck.glb has no ${name}`);
        const ends = gltf.meshes[n.mesh].primitives.map((p) => gltf.accessors[p.attributes.POSITION]);
        const at = n.translation?.[axis] ?? 0;
        return [Math.min(...ends.map((e) => e.min![axis])) + at, Math.max(...ends.map((e) => e.max![axis])) + at];
      };
      for (const part of ['body', 'glass', 'cabin', 'steer', 'needle_speed', 'needle_rpm', 'wheel', 'boom', 'forearm', 'claw', 'blade', 'bags']) span(part, 0);
      const spec = VEHICLE_ARCHETYPES.garbage_truck;
      const [rear, front] = span('body', 2), [right, left] = span('body', 0), [bottom, top] = span('body', 1);
      expect(Math.abs(front - rear - spec.length) < 0.15, `it is ${(front - rear).toFixed(2)} m long, its hitbox ${spec.length}`);
      expect(Math.abs(left - right - spec.width) < 0.5, `it is ${(left - right).toFixed(2)} m wide, its hitbox ${spec.width}`);
      expect(bottom > 0.1 && Math.abs(top - spec.height) < 0.1, `it stands from ${bottom.toFixed(2)} to ${top.toFixed(2)} m, its hitbox is ${spec.height} high`);
      expect(Math.abs(span('wheel', 1)[1] - 0.46) < 0.01, 'its wheels should reach the road from axles 0.46 m up');
      const [x, y, z] = DRIVER_EYE.garbage_truck!, cab = cabinOf('garbage_truck')!;
      expect(x > span('steer', 0)[0] && x < span('steer', 0)[1] && z < span('steer', 2)[0] && y > span('steer', 1)[1] && y < cab.roof, 'the driver should look out over the steering wheel');
      for (const name of ['skin', 'cab', 'head', 'tail', 'turnL', 'turnR', 'beaconL', 'beaconR']) expect(gltf.materials.some((m) => m.name === name), `nothing is painted "${name}"`);
      const triangles = gltf.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
      expect(triangles <= 9000, `it has ${triangles} triangles`);
      for (const seat of ['driver', 0] as const) expect(seatedPose('garbage_truck', seat), 'the driver and the rider beside them should show through the glass');
    },
  },
  {
    name: 'new cars: all four are parked in town, start up and drive off',
    run: () => {
      for (const kind of ['pickup', 'muscle', 'offroad', 'exotic'] as const) {
        const h = new AgentHarness();
        const car = h.sim.vehicles.find((v) => v.archetype === kind);
        expect(car && !car.driverId, `no ${kind} parked in town`);
        car.locked = false; // parked street cars spawn locked (#723)
        h.press('enter_exit'); // out of the crew sedan
        h.wait(0.5);
        h.cheatTeleport(car.pos.x + 1.8, car.pos.z, car.pos.y);
        h.press('enter_exit');
        expect(h.sim.getLocalAgent().vehicleId === car.id, `could not get into the ${kind}`);
        const from = { ...car.pos };
        h.hold({ throttle: 1 }, 2);
        expect(Math.hypot(car.pos.x - from.x, car.pos.z - from.z) > 8, `the ${kind} is boxed in: moved ${Math.hypot(car.pos.x - from.x, car.pos.z - from.z).toFixed(1)} m`);
      }
    },
  },
  {
    name: 'new cars: the Boardwalk Parking Ramp is clear for a run-up and a jump',
    run: () => {
      const h = new AgentHarness();
      const ramp = h.sim.city.ramps.find((r) => r.id === 'tideline_garage_ramp')!;
      const back = ramp.length / 2 + 48; // a sedan's run-up from before the foot
      h.cheatTeleport(ramp.x - ramp.dirX * back, ramp.z - ramp.dirZ * back, ramp.baseY, Math.atan2(ramp.dirX, ramp.dirZ));
      const car = h.sim.getLocalVehicle()!;
      const health = car.health;
      let top = 0;
      for (let i = 0; i < 50; i++) {
        h.hold({ throttle: 1 }, 0.1);
        top = Math.max(top, car.pos.y);
      }
      expect(top > ramp.topY && car.health > health - 10, `got ${top.toFixed(2)} m up, health ${health} to ${car.health.toFixed(0)}`);
    },
  },
  {
    name: 'new cars: the pickup hauls bulk, the others only take small goods',
    run: () => {
      for (const kind of ['pickup', 'muscle', 'offroad', 'exotic'] as const) {
        const h = new AgentHarness();
        const me = h.sim.getLocalAgent();
        const given = h.cheatGiveVehicle(kind);
        const car = h.sim.vehicles.find((v) => v.id === given)!;
        car.trunkOpen = true;
        me.slots = me.slots.map(() => null);
        const id = h.cheatGiveItem('freight_pallet');
        me.activeSlot = me.slots.indexOf(id);
        const loaded = loadOrUnloadVehicleTrunk(me, car, h.sim.items).ok;
        expect(loaded === isHauler(kind) && loaded === (kind === 'pickup'), `${kind}: pallet ${loaded ? 'went in' : 'was refused'}`);
      }
    },
  },
];
