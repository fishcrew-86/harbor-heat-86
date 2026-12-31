import type * as THREE from 'three';

/**
 * Takes a car, person or item that is gone for good out of the scene and frees what was built for it alone. Shapes and
 * paint from a model file are shared by everything of that kind, so they stay.
 */
export function removeRig(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((o) => {
    const { geometry } = o as Partial<THREE.Mesh>;
    // model files and merged parts load as plain BufferGeometry; boxes, planes and the like are made per rig, and `perRig` marks a copy of a model's shape
    if (geometry && (geometry.type !== 'BufferGeometry' || geometry.userData.perRig)) geometry.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); // its list of copies is always its own
  });
}
