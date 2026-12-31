import * as THREE from 'three';

const plain = THREE.Object3D.prototype.updateMatrixWorld;

/** What Object3D.updateMatrixWorld does, but a hidden object waits, with everything inside it, until it is shown (#922) */
function walk(o: THREE.Object3D, force: boolean): void {
  if (!o.visible) {
    if (force) o.matrixWorldNeedsUpdate = true; // its parent moved meanwhile: catch up when it is shown
    return;
  }
  if (o.updateMatrixWorld !== plain) { // cameras and skinned meshes have more to do
    o.updateMatrixWorld(force);
    return;
  }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const { children } = o;
  for (let i = 0; i < children.length; i++) walk(children[i], force);
}

/**
 * The town has about 9,500 objects and 1,450 of them are visible at a time; three.js places them all every frame.
 * With this, `scene` places only the visible ones. Read a hidden object's place with `updateWorldMatrix(true, false)` first.
 */
export function placeOnlyVisible(scene: THREE.Scene): void {
  scene.updateMatrixWorld = (force = false) => {
    if (scene.matrixAutoUpdate) scene.updateMatrix();
    if (scene.matrixWorldNeedsUpdate || force) {
      scene.matrixWorld.copy(scene.matrix);
      scene.matrixWorldNeedsUpdate = false;
      force = true;
    }
    for (let i = 0; i < scene.children.length; i++) walk(scene.children[i], force);
  };
}
