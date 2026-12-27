import * as THREE from 'three';

/** How far a gunshot carries (m) */
export const SHOT_RANGE = 180;
export const QUIET_SHOT_RANGE = 30;

const spot = new THREE.Vector3();

/** How loud a shot at `at` is from the camera, and from which side: -1 left to 1 right */
export function heard(at: THREE.Vector3, camera: THREE.Camera, suppressed: boolean): { volume: number; pan: number } {
  camera.updateMatrixWorld();
  spot.copy(at).applyMatrix4(camera.matrixWorldInverse);
  const away = spot.length();
  const near = Math.max(0, 1 - away / (suppressed ? QUIET_SHOT_RANGE : SHOT_RANGE));
  // close by it is on both ears
  return { volume: near ** 2, pan: (0.8 * spot.x) / Math.max(away, 4) };
}
