import * as THREE from 'three';

/**
 * Small things nobody can make out from down the street, such as a tower's furniture, drawn only near the camera (#241).
 * Tag a group with `nearOnly`; the static batcher keeps its meshes apart from the rest and passes the tag on.
 */
export const nearOnly = (group: THREE.Group, range: number): THREE.Group => {
  group.userData.nearRange = range;
  return group;
};

/**
 * three.js works out where every object is on every frame, moved or not, which costs more than drawing a small one.
 * This skips a group and everything in it unless `moved` says otherwise. Place the group before the first frame.
 */
export function holdStill(group: THREE.Object3D, moved: () => boolean = () => false): void {
  let placed = false;
  // `force` is no guide: a parent that updates itself forces its children on every frame
  group.updateMatrixWorld = () => {
    if (!moved() && placed) return;
    placed = true;
    THREE.Object3D.prototype.updateMatrixWorld.call(group, true);
  };
}

/** How far the camera goes before the instances near it are gathered again */
const REGATHER = 10;
/**
 * Draws only the instances within `range` of the camera, for things scattered over the whole city. Place each one with
 * the returned function instead of `setMatrixAt`; it may be moved at any time. All are drawn until the first update.
 */
export function nearInstances(mesh: THREE.InstancedMesh, range: number): (index: number, world: THREE.Matrix4) => void {
  const all = new Float32Array(mesh.count * 16);
  const total = mesh.count;
  const last = new THREE.Vector3(Infinity, 0, 0);
  let gathered = false;
  let changed = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.userData.nearUpdate = (camera: THREE.Vector3) => {
    if (!changed && last.distanceToSquared(camera) < REGATHER * REGATHER) return;
    changed = false;
    gathered = true;
    last.copy(camera);
    const drawn = mesh.instanceMatrix.array;
    let n = 0;
    for (let i = 0; i < total; i++) {
      const at = i * 16;
      if (Math.hypot(all[at + 12] - camera.x, all[at + 13] - camera.y, all[at + 14] - camera.z) > range + REGATHER) continue;
      for (let k = 0; k < 16; k++) drawn[n * 16 + k] = all[at + k];
      n++;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (n) mesh.computeBoundingSphere();
  };
  return (index, world) => {
    world.toArray(all, index * 16);
    changed = true;
    if (gathered) return;
    mesh.setMatrixAt(index, world);
    mesh.instanceMatrix.needsUpdate = true;
  };
}

/** The tagged group a mesh belongs to, if any */
export function nearGroupOf(o: THREE.Object3D): THREE.Object3D | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.nearRange) return p;
  return null;
}

/** Metres across a block whose near-only things are passed over together */
const BLOCK = 60;

/** Merged scenery that never moves once built */
const FIXED = new Set(['static-batch', 'street-art', 'room-fittings', 'exterior-art', 'chain-link']);

/** Call after batching. The returned update shows what is within range of the camera and hides the rest. */
export function createNearDetail(root: THREE.Object3D): (camera: THREE.Vector3) => void {
  root.updateMatrixWorld(true);
  const found: { o: THREE.Object3D; bounds: THREE.Sphere; range: number }[] = [];
  const scattered: ((camera: THREE.Vector3) => void)[] = [];
  root.traverse((o) => {
    if (FIXED.has(o.name) || o.userData.nearRange) holdStill(o);
    if (o.userData.nearUpdate) scattered.push(o.userData.nearUpdate);
    if (!o.userData.nearRange) return;
    for (const c of [...o.children]) if (c instanceof THREE.Group && !c.children.length) o.remove(c); // emptied by the batcher
    const box = new THREE.Box3().setFromObject(o);
    if (!box.isEmpty()) found.push({ o, bounds: box.getBoundingSphere(new THREE.Sphere()), range: o.userData.nearRange });
  });
  // most are hidden, but three.js still looks at each one several times a frame: keep them by the block, and hide whole blocks
  const blocks = new Map<string, THREE.Object3D>();
  const near = found.map(({ o, bounds, range }) => {
    if (o.parent !== root) return { o, bounds, range, block: null };
    const key = `${Math.floor(bounds.center.x / BLOCK)},${Math.floor(bounds.center.z / BLOCK)}`;
    let block = blocks.get(key);
    if (!block) {
      blocks.set(key, (block = new THREE.Object3D()));
      block.name = 'near-block';
      holdStill(block);
      root.add(block);
    }
    block.add(o);
    return { o, bounds, range, block };
  });
  return (camera) => {
    for (const block of blocks.values()) block.visible = false;
    for (const { o, bounds, range, block } of near) {
      o.visible = bounds.distanceToPoint(camera) < range;
      if (block && o.visible) block.visible = true;
    }
    for (const update of scattered) update(camera);
  };
}
