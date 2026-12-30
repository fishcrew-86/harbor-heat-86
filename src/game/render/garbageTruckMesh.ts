import * as THREE from 'three';
import { GARBAGE_ARM_DURATION_SEC, GARBAGE_BINS } from '../data/garbageRoute';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
import { packCity } from './cityPack';
import { createFarCar } from './farCar';
import { CABIN_RANGE, cabinPaint, roadPaint, setNeedle, turnWheel } from './roadVehicles';
import { batchStaticMeshes } from './staticBatcher';
import { mountVehicleModel, softLight } from './vehicleModels';
import { createDamageSmoke, GARBAGE_TRUCK_ENGINE } from './damageSmoke';

const flat = (color: number, roughness = 0.72, metalness = 0.14) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Where things sit on the model; repeats the numbers in art/baku/garbageTruck.js. x is to the left, z forward. */
const TRUCK = {
  wheelR: 0.46, axles: [-1.75, 1.95], track: 0.96,
  /** The second wheel of each pair at the back sits this far inside the first */
  twin: 0.3,
  steer: { radius: 0.22, tilt: 0.75 },
} as const;
/** Parts that move or are hidden on their own, so the body's batches leave them out */
const RIGID_PARTS = ['wheel', 'cabin', 'steer', 'boom', 'forearm', 'claw', 'blade', 'bags'];
const MOVING_PARTS = [...RIGID_PARTS, 'needle_speed', 'needle_rpm', 'glass'];

let tapePaint: Record<string, THREE.Material> | undefined;
/** Reflective tape and lettering: it still shows a little on an unlit street */
const tape = () => (tapePaint ??= { hazRed: softLight(0xd93829, 0.16), hazWhite: softLight(0xf3efe4, 0.16) });

/**
 * The side arm's cycle: when, then how far the boom, the forearm and the claw are turned from upright, level and level.
 * Folded away; down at the can; clamped; up over the charging hopper; tipped in; and back the same way.
 */
type ArmPose = [t: number, boom: number, forearm: number, claw: number];
const FOLDED: ArmPose = [0, 0, -Math.PI / 2, -Math.PI / 2];
const ARM_CYCLE: readonly ArmPose[] = [
  FOLDED, [0.09, -0.55, -1.2, -0.5], [0.2, -1.35, -1.35, 0], [0.24, -1.35, -1.35, 0],
  [0.36, -0.5, 0.6, 0], [0.46, 0, 1.75, 0.5], [0.52, 0, 1.9, 2.5], [0.62, 0, 1.9, 2.5],
  [0.67, 0, 1.6, 0.6], [0.75, -0.5, 0.6, 0], [0.84, -1.35, -1.35, 0], [0.86, -1.35, -1.35, 0], [0.93, -0.55, -1.2, -0.5],
  [1, 0, -Math.PI / 2, -Math.PI / 2],
];
const CAN_HELD = [0.2, 0.85], SHAKEN = [0.52, 0.62];

/**
 * The 1980s Municipal Garbage Truck (#725), modelled in Blender (art/baku/garbageTruck.js): a white cab-over with a
 * furnished cabin, an olive ribbed packer body and a rear hopper. A hydraulic arm on its left picks up curb cans and
 * tips them in behind the cab, while the blade at the back sweeps what crew members throw in.
 */
export function createGarbageTruckRig(
  v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper'>,
): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const steel = flat(0x3a3f46, 0.45, 0.45);
  // city colours, whatever it was spawned with
  const olive = flat(0x5c7a3d, 0.58, 0.18);
  const beacon = () => new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.9, roughness: 0.3 });
  const beaconL = beacon(), beaconR = beacon();

  // Wheels on spring pivots
  const wheelGroup = new THREE.Group();
  root.add(wheelGroup);
  const wheelMeshes: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const hubs: THREE.Group[] = [];
  // front right, front left, rear right, rear left: the order of `wheelTravel`
  for (const end of [1, 0])
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * TRUCK.track, TRUCK.wheelR, TRUCK.axles[end]);
      const spin = new THREE.Group();
      const hub = new THREE.Group();
      hub.userData.awaitsModel = true; // empty until the model loads: the static batcher clears away bare groups
      if (side < 0) hub.rotation.y = Math.PI; // the wheel's outer face is modelled towards +x
      wheelGroup.add(pivot.add(spin.add(hub)));
      wheelPivots.push(pivot);
      wheelMeshes.push(spin);
      hubs.push(hub);
      if (end) frontWheelPivots.push(pivot);
    }

  // Proxy can held in the claw during the hydraulic lift animation
  const heldBin = new THREE.Group();
  heldBin.position.set(0.42, -0.235, 0);
  heldBin.visible = false;
  heldBin.add(box(0.68, 0.92, 0.68, flat(0x2d6a4f, 0.68, 0.1)), box(0.74, 0.1, 0.74, flat(0x24282e, 0.6, 0.2), 0, 0.51, 0));

  const rig: Pick<VehicleRig, 'far'> = {}; // filled in once the model has loaded
  let parts: Record<'steer' | 'needle_speed' | 'needle_rpm' | 'glass' | 'boom' | 'forearm' | 'claw' | 'blade' | 'bags', THREE.Object3D> | undefined;
  let armBusy = false;
  mountVehicleModel('garbage_truck', root, bodyGroup, { ...roadPaint(), ...tape(), skin: olive, beaconL, beaconR }, [spec.width, spec.height * 0.6, spec.length], (part) => {
    const [steer, needle_speed, needle_rpm, glass, boom, forearm, claw, blade, bags] = ['steer', 'needle_speed', 'needle_rpm', 'glass', 'boom', 'forearm', 'claw', 'blade', 'bags'].map(part);
    const cabinPart = part('cabin');
    for (const o of [cabinPart, steer]) o.traverse((m) => { if (m instanceof THREE.Mesh) m.material = cabinPaint(m.material, o === steer); });
    // each part is rigid in itself, so its own pieces can still be merged (after painting: merging bakes the colours in)
    for (const name of RIGID_PARTS) {
      batchStaticMeshes(part(name), [olive], { singleCell: true });
      packCity(part(name), [olive], { singleCell: true, tag: 'car' });
    }
    const wheel = part('wheel');
    wheel.removeFromParent();
    for (const [i, hub] of hubs.entries()) {
      hub.add(wheel.clone());
      if (i < 2) continue;
      const inner = wheel.clone();
      inner.position.x = -TRUCK.twin;
      hub.add(inner);
    }
    boom.attach(forearm);
    forearm.attach(claw);
    const body = part('body').parent;
    bags.removeFromParent();
    const cabin = new THREE.LOD();
    const inside = new THREE.Group();
    inside.add(cabinPart, steer, needle_speed, needle_rpm);
    cabin.addLevel(inside, 0);
    cabin.addLevel(new THREE.Object3D(), CABIN_RANGE);
    bodyGroup.add(cabin);
    // it is copied for the view from far off, which only straightens the hinges it is given: fold the arm first
    forearm.rotation.z = FOLDED[2] - FOLDED[1];
    claw.rotation.z = FOLDED[3] - FOLDED[2];
    const far = createFarCar(root, bodyGroup, body, [...wheelPivots, boom, blade], olive);
    rig.far = far && ((distance, plain) => far(distance, plain && !armBusy)); // the arm at work shows from any distance
    bodyGroup.add(bags);
    claw.add(heldBin);
    parts = { steer, needle_speed, needle_rpm, glass, boom, forearm, claw, blade, bags };
  }, MOVING_PARTS);

  // Optional ram bumper
  const ramBumperMesh = box(2.3, 0.46, 0.3, steel, 0, 0.64, 3.2);
  ramBumperMesh.visible = v.hasRamBumper;
  bodyGroup.add(ramBumperMesh);

  const trunkPivot = new THREE.Group();
  bodyGroup.add(trunkPivot);

  const smoke = createDamageSmoke(GARBAGE_TRUCK_ENGINE, VEHICLE_ARCHETYPES.garbage_truck.height);
  const smokeMesh = smoke.group;
  bodyGroup.add(smokeMesh);

  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 1.1, -2.5);
  bodyGroup.add(cargoAnchor);

  const animate = (state: VehicleState, elapsed: number) => {
    const turn = Math.sin(elapsed * 7);
    beaconL.emissiveIntensity = 0.35 + 1.4 * Math.max(0, turn);
    beaconR.emissiveIntensity = 0.35 + 1.4 * Math.max(0, -turn);
    if (!parts) return;
    turnWheel(parts.steer, TRUCK.steer.tilt, state.steerAngle * 2.4);
    setNeedle(parts.needle_speed, Math.abs(state.speed) / spec.maxSpeed);
    setNeedle(parts.needle_rpm, state.driverId ? 0.12 + state.rpm * 0.8 : 0);
    parts.bags.visible = (state.garbageLoad ?? 0) > 0;

    const rem = state.garbageArmSec ?? 0;
    armBusy = rem > 0;
    const t = armBusy ? THREE.MathUtils.clamp(1 - rem / GARBAGE_ARM_DURATION_SEC, 0, 1) : 0;
    const next = Math.max(1, ARM_CYCLE.findIndex((p) => p[0] >= t));
    const [a, b] = [ARM_CYCLE[next - 1], ARM_CYCLE[next]];
    const k = THREE.MathUtils.smoothstep(t, a[0], b[0]);
    const [boom, forearm, claw] = [1, 2, 3].map((i) => THREE.MathUtils.lerp(a[i], b[i], k));
    const shake = t > SHAKEN[0] && t < SHAKEN[1] ? Math.sin(((t - SHAKEN[0]) / (SHAKEN[1] - SHAKEN[0])) * Math.PI * 6) * 0.1 : 0;
    parts.boom.rotation.z = boom;
    parts.forearm.rotation.z = forearm - boom;
    parts.claw.rotation.z = claw - forearm + shake;
    heldBin.visible = armBusy && t >= CAN_HELD[0] && t <= CAN_HELD[1];

    // the blade packs what was tipped in, and is held up out of the way while the hopper is open
    const sweep = armBusy ? Math.sin(THREE.MathUtils.clamp((t - 0.55) / 0.45, 0, 1) * Math.PI) : 0;
    const blade = state.trunkOpen ? 1.05 : sweep * 1.05;
    parts.blade.rotation.x += (blade - parts.blade.rotation.x) * (armBusy ? 0.5 : 0.16);
  };

  return Object.assign(rig, {
    root,
    bodyGroup,
    wheelMeshes,
    frontWheelPivots,
    smokeMesh,
    smoke: smoke.update,
    trunkPivot,
    rearDoors: [],
    sprungWheels: { group: wheelGroup, pivots: wheelPivots, restY: TRUCK.wheelR },
    ramBumperMesh,
    chassisMat: olive,
    cargoAnchor,
    cargoStyle: 'doors' as const,
    exhaustLocal: new THREE.Vector3(-0.6, 0.5, -3.1),
    rearWheelLocal: [new THREE.Vector3(0.96, 0, -1.75), new THREE.Vector3(-0.96, 0, -1.75)],
    roof: spec.height,
    side: [spec.width / 2, 1.35] as [number, number],
    steering: () => parts && { hub: parts.steer.position, ...TRUCK.steer },
    setInside: (inside: boolean) => {
      if (parts) parts.glass.visible = !inside; // tinted for the street, too dark to drive behind
    },
    animate,
  });
}

/** Build interactive city garbage containers (#725): static bodies/lids are instanced, only `full_bag` toggles per bin. */
export function buildGarbageBinGroups(): { groups: Map<string, THREE.Group>; staticGroup: THREE.Group } {
  const map = new Map<string, THREE.Group>();
  const staticGroup = new THREE.Group();
  staticGroup.name = 'garbage-bins-static';
  const canGreen = flat(0x2d6a4f, 0.68, 0.1);
  const dumpGreen = flat(0x1f5a3c, 0.72, 0.15);
  const lidMat = flat(0x24282e, 0.6, 0.2);
  const bagMat = flat(0x14161a, 0.85, 0.05);

  const canBins = GARBAGE_BINS.filter((b) => b.size === 'can');
  const dumpBins = GARBAGE_BINS.filter((b) => b.size !== 'can');
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();

  const addInst = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    bins: typeof GARBAGE_BINS,
    y: number,
  ) => {
    if (!bins.length) return;
    const inst = new THREE.InstancedMesh(geo, mat, bins.length);
    inst.name = name;
    inst.userData.still = true;
    bins.forEach((b, i) => {
      q.setFromAxisAngle(up, b.yaw);
      p.set(b.x, y, b.z);
      inst.setMatrixAt(i, m.compose(p, q, one));
    });
    inst.castShadow = inst.receiveShadow = true;
    inst.computeBoundingBox();
    inst.computeBoundingSphere();
    staticGroup.add(inst);
  };

  addInst('garbage_can_body', new THREE.BoxGeometry(0.68, 0.95, 0.68), canGreen, canBins, 0.475);
  addInst('garbage_can_lid', new THREE.BoxGeometry(0.74, 0.1, 0.74), lidMat, canBins, 0.98);
  addInst('dumpster_body', new THREE.BoxGeometry(2.2, 1.25, 1.35), dumpGreen, dumpBins, 0.625);
  addInst('dumpster_lid', new THREE.BoxGeometry(2.28, 0.1, 1.42), lidMat, dumpBins, 1.28);

  const canBagGeo = new THREE.BoxGeometry(0.54, 0.28, 0.54);
  const dumpBagGeo = new THREE.BoxGeometry(1.75, 0.34, 1.05);

  for (const bin of GARBAGE_BINS) {
    const g = new THREE.Group();
    g.name = bin.id;
    g.position.set(bin.x, 0, bin.z);
    g.rotation.y = bin.yaw;
    const bag = new THREE.Mesh(bin.size === 'can' ? canBagGeo : dumpBagGeo, bagMat);
    bag.name = 'full_bag';
    bag.position.set(0, bin.size === 'can' ? 1.04 : 1.38, 0);
    bag.castShadow = bag.receiveShadow = true;
    g.add(bag);
    map.set(bin.id, g);
  }
  return { groups: map, staticGroup };
}
