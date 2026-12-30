import * as THREE from 'three';
import { GARBAGE_BINS } from '../data/garbageRoute';

const flat = (color: number, roughness = 0.72, metalness = 0.14) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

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
