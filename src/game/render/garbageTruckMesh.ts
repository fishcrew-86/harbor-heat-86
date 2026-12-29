import * as THREE from 'three';
import { GARBAGE_ARM_DURATION_SEC, GARBAGE_BINS } from '../data/garbageRoute';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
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

/**
 * Low-poly 1980s Municipal Garbage Truck (#725), inspired by Motor Town's Compacty:
 * olive-green compactor body, white cab roof, amber roof beacon, rear hopper with
 * hazard stripes, and a side-mounted animated hydraulic lifting arm that reaches out
 * to grab curb bins/dumpsters, lifts & tips them into the hopper, and sets them back down.
 */
export function createGarbageTruckRig(
  v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper'>,
): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const olive = flat(0x5c7a3d, 0.58, 0.18);
  const darkOlive = flat(0x41562b, 0.65, 0.16);
  const cabWhite = flat(0xe8e6dc, 0.45, 0.12);
  const steel = flat(0x3a3f46, 0.45, 0.45);
  const hazardRed = flat(0xd93829, 0.5, 0.12);
  const hazardWhite = flat(0xf3efe4, 0.5, 0.08);
  const tyreMat = flat(0x191a1e, 0.95, 0.02);
  const rimMat = flat(0xb4bac2, 0.35, 0.3);
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1c3142, roughness: 0.14, metalness: 0.4, flatShading: true, transparent: true, opacity: 0.72,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.9, roughness: 0.3,
  });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xfff2d0, emissiveIntensity: 0.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xd02020, emissive: 0xd02020, emissiveIntensity: 0.9 });

  // Heavy steel chassis frame
  bodyGroup.add(box(1.9, 0.36, 6.0, steel, 0, 0.62, 0));

  // Forward cab-over cabin (z > 0 is forward)
  bodyGroup.add(box(2.14, 1.55, 1.75, cabWhite, 0, 1.52, 2.05));
  bodyGroup.add(box(2.18, 0.38, 0.24, steel, 0, 0.74, 2.98)); // front bumper
  bodyGroup.add(box(1.92, 0.62, 0.08, glassMat, 0, 1.88, 2.91)); // windshield
  bodyGroup.add(box(0.08, 0.56, 1.05, glassMat, 1.06, 1.86, 2.05)); // side windows
  bodyGroup.add(box(0.08, 0.56, 1.05, glassMat, -1.06, 1.86, 2.05));
  bodyGroup.add(box(0.32, 0.16, 0.08, headMat, 0.72, 1.02, 2.95));
  bodyGroup.add(box(0.32, 0.16, 0.08, headMat, -0.72, 1.02, 2.95));
  const beacon = box(0.42, 0.2, 0.24, beaconMat, 0, 2.4, 2.25);
  bodyGroup.add(beacon);

  // Compactor body behind cab
  bodyGroup.add(box(2.2, 1.82, 3.35, olive, 0, 1.72, -0.58));
  bodyGroup.add(box(2.24, 0.18, 3.4, darkOlive, 0, 2.6, -0.58)); // top rail
  // Hopper opening on roof/side rim
  bodyGroup.add(box(1.9, 0.16, 1.1, steel, 0, 2.66, 0.45));

  // Rear compactor tailgate with crisp flush red/white hazard stripes (Motor Town Compacty look)
  const tailgate = box(2.22, 1.72, 0.92, darkOlive, 0, 1.62, -2.68);
  tailgate.rotation.x = -0.18;
  bodyGroup.add(tailgate);
  for (let i = 0; i < 4; i++) {
    const stripeMat = i % 2 === 0 ? hazardRed : hazardWhite;
    const stripeL = box(0.18, 1.38, 0.06, stripeMat, 0.96, 0, -0.49);
    const stripeR = box(0.18, 1.38, 0.06, stripeMat, -0.96, 0, -0.49);
    stripeL.position.y = -0.45 + i * 0.3;
    stripeL.scale.y = 0.22;
    stripeR.position.y = -0.45 + i * 0.3;
    stripeR.scale.y = 0.22;
    tailgate.add(stripeL, stripeR);
  }
  const bumperStripe = box(1.86, 0.16, 0.06, hazardRed, 0, -0.68, -0.49);
  tailgate.add(bumperStripe);
  bodyGroup.add(box(0.28, 0.14, 0.08, tailMat, 0.78, 1.02, -3.14));
  bodyGroup.add(box(0.28, 0.14, 0.08, tailMat, -0.78, 1.02, -3.14));
  bodyGroup.add(box(2.14, 0.18, 0.34, steel, 0, 0.72, -3.16)); // rear step

  // Side-mounted animated hydraulic lifting arm (right/+x curb side)
  const shoulderPivot = new THREE.Group();
  shoulderPivot.position.set(1.1, 1.05, 0.65);
  bodyGroup.add(shoulderPivot);

  const armBase = box(0.28, 0.34, 0.42, steel, 0.08, 0, 0);
  shoulderPivot.add(armBase);

  const boomPivot = new THREE.Group();
  boomPivot.position.set(0.18, 0.05, 0);
  shoulderPivot.add(boomPivot);

  const boom = box(0.18, 1.55, 0.22, hazardRed, 0, 0.78, 0);
  boomPivot.add(boom);

  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(0, 1.52, 0);
  boomPivot.add(elbowPivot);

  const forearm = box(0.16, 0.95, 0.18, steel, 0.32, 0, 0);
  forearm.rotation.z = Math.PI / 2;
  elbowPivot.add(forearm);

  const clampGroup = new THREE.Group();
  clampGroup.position.set(0.75, 0, 0);
  elbowPivot.add(clampGroup);
  clampGroup.add(box(0.12, 0.22, 0.85, steel, 0, 0, 0));
  clampGroup.add(box(0.45, 0.14, 0.12, hazardRed, 0.22, 0, 0.38));
  clampGroup.add(box(0.45, 0.14, 0.12, hazardRed, 0.22, 0, -0.38));

  // Proxy bin held in the clamp during the hydraulic lift animation
  const heldBin = new THREE.Group();
  heldBin.position.set(0.32, 0, 0);
  heldBin.visible = false;
  heldBin.add(box(0.68, 0.92, 0.68, flat(0x1f6f43, 0.65, 0.1), 0, 0, 0));
  heldBin.add(box(0.74, 0.1, 0.74, steel, 0, 0.48, 0)); // lid
  clampGroup.add(heldBin);

  // Wheels on spring pivots
  const wheelGroup = new THREE.Group();
  root.add(wheelGroup);
  const wheelMeshes: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const tyreGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 12);
  tyreGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const axles: [number, boolean][] = [[-1.75, false], [1.95, true]];
  for (const [z, isFront] of axles) {
    for (const side of [1, -1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.96, 0.46, z);
      const spin = new THREE.Group();
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      spin.add(tyre, rim);
      pivot.add(spin);
      wheelGroup.add(pivot);
      wheelPivots.push(pivot);
      wheelMeshes.push(spin);
      if (isFront) frontWheelPivots.push(pivot);
    }
  }

  // Optional ram bumper
  const ramBumperMesh = box(2.3, 0.56, 0.36, steel, 0, 0.72, 3.16);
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
    beaconMat.emissiveIntensity = 0.35 + 1.4 * Math.max(0, Math.sin(elapsed * 7));
    const rem = state.garbageArmSec ?? 0;
    if (rem <= 0) {
      // Stowed neatly along the right side
      boomPivot.rotation.z = 0.14;
      elbowPivot.rotation.z = -1.35;
      clampGroup.rotation.z = 0;
      heldBin.visible = false;
      return;
    }
    const t = Math.max(0, Math.min(1, 1 - rem / GARBAGE_ARM_DURATION_SEC));
    heldBin.visible = t >= 0.2 && t <= 0.85;
    if (t < 0.25) {
      // Extend arm out toward the curb and clamp the bin
      const u = t / 0.25;
      boomPivot.rotation.z = THREE.MathUtils.lerp(0.14, -1.25, u);
      elbowPivot.rotation.z = THREE.MathUtils.lerp(-1.35, -0.15, u);
      clampGroup.rotation.z = 0;
    } else if (t < 0.55) {
      // Lift bin in a smooth arc over the hopper lip
      const u = (t - 0.25) / 0.3;
      boomPivot.rotation.z = THREE.MathUtils.lerp(-1.25, 0.42, u);
      elbowPivot.rotation.z = THREE.MathUtils.lerp(-0.15, 0.65, u);
      clampGroup.rotation.z = THREE.MathUtils.lerp(0, 0.7, u);
    } else if (t < 0.75) {
      // Tip bin upside down into the hopper with a quick shake
      const u = (t - 0.55) / 0.2;
      const shake = Math.sin(u * Math.PI * 6) * 0.08;
      boomPivot.rotation.z = 0.42;
      elbowPivot.rotation.z = 0.65 + u * 0.35;
      clampGroup.rotation.z = 0.7 + Math.min(1, u * 1.4) * 1.6 + shake;
    } else {
      // Lower bin back down to the curb and stow arm
      const u = (t - 0.75) / 0.25;
      boomPivot.rotation.z = THREE.MathUtils.lerp(0.42, 0.14, u);
      elbowPivot.rotation.z = THREE.MathUtils.lerp(1.0, -1.35, u);
      clampGroup.rotation.z = THREE.MathUtils.lerp(2.3, 0, u);
    }
  };

  return {
    root,
    bodyGroup,
    wheelMeshes,
    frontWheelPivots,
    smokeMesh,
    smoke: smoke.update,
    trunkPivot,
    rearDoors: [],
    sprungWheels: { group: wheelGroup, pivots: wheelPivots, restY: 0.46 },
    ramBumperMesh,
    chassisMat: olive,
    cargoAnchor,
    cargoStyle: 'doors',
    exhaustLocal: new THREE.Vector3(-0.6, 0.5, -3.1),
    rearWheelLocal: [new THREE.Vector3(0.96, 0, -1.75), new THREE.Vector3(-0.96, 0, -1.75)],
    roof: spec.height,
    side: [spec.width / 2, 1.35],
    animate,
  };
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
