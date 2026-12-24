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

/** The tagged group a mesh belongs to, if any */
export function nearGroupOf(o: THREE.Object3D): THREE.Object3D | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.nearRange) return p;
  return null;
}

/** Call after batching. The returned update shows what is within range of the camera and hides the rest. */
export function createNearDetail(root: THREE.Object3D): (camera: THREE.Vector3) => void {
  root.updateMatrixWorld(true);
  const found: { o: THREE.Object3D; bounds: THREE.Sphere; range: number }[] = [];
  root.traverse((o) => {
    if (!o.userData.nearRange) return;
    for (const c of [...o.children]) if (c instanceof THREE.Group && !c.children.length) o.remove(c); // emptied by the batcher
    const box = new THREE.Box3().setFromObject(o);
    if (!box.isEmpty()) found.push({ o, bounds: box.getBoundingSphere(new THREE.Sphere()), range: o.userData.nearRange });
  });
  return (camera) => {
    for (const { o, bounds, range } of found) o.visible = bounds.distanceToPoint(camera) < range;
  };
}
