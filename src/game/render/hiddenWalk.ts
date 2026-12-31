import * as THREE from 'three';

const plain = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * three.js works out where every object is on every frame, hidden or not, and most of what moves in town is hidden at any
 * time: a car's cabin from outside, a holstered gun, the police nobody has called. This leaves hidden things, and all that
 * hangs from them, where they were until they are shown again. Code that needs the place of something hidden asks for it
 * with `updateWorldMatrix`, `getWorldPosition` or `updateMatrixWorld(true)`, which work as ever.
 */
export function skipHidden(scene: THREE.Scene): void {
  scene.updateMatrixWorld = (force?: boolean) => walk(scene, force ?? false);
}

function walk(o: THREE.Object3D, force: boolean): void {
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
  // an LOD picks which child to show after this, while the frame is being drawn
  const all = (o as THREE.LOD).isLOD === true;
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    if (!c.visible && !all) c.matrixWorldNeedsUpdate = true; // placed, with everything in it, once it is shown
    else if (c.updateMatrixWorld === plain) walk(c, force);
    else c.updateMatrixWorld(force); // cameras, skinned meshes and what holds still have their own
  }
}
