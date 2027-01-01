import * as THREE from 'three';

const depth = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
const instanced = depth(), tinted = depth(), batched = depth();

/**
 * three.js draws every shadow with one material, and looks its shader up again each time a single mesh follows an
 * instanced one. Each kind gets its own here, so that never happens (#922). Cut-out surfaces keep three.js's way.
 */
export function shareShadowMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh & THREE.BatchedMesh;
    if (!(mesh.isInstancedMesh || mesh.isBatchedMesh) || !mesh.castShadow || mesh.customDepthMaterial) return;
    const surface = mesh.material as unknown as THREE.MeshStandardMaterial;
    if (Array.isArray(surface) || surface.alphaTest > 0 || surface.displacementMap) return;
    mesh.customDepthMaterial = mesh.isBatchedMesh ? batched : mesh.instanceColor ? tinted : instanced;
  });
}
