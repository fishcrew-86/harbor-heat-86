import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handsUrl from '../../assets/models/pistol_hands.glb?url';

/**
 * Two hands closed round the pistol's grip (#938), in the gun's own space: muzzle +Z, grip down -Y, the shooting hand on
 * -X. The crew body's hands are modelled relaxed and open, and cross through each other on a grip this small.
 * Modelled in art/baku/pistol_hands.js.
 */

type P = [number, number, number];

/** Where each wrist goes, in gun space: the forearms end inside the heels of the hands */
export const PISTOL_WRISTS: { right: P; left: P } = { right: [-0.018, -0.07, -0.135], left: [0.044, -0.085, -0.112] };

const UP = new THREE.Vector3(0, 1, 0);

export function makePistolHands(skin: THREE.Color, material: THREE.Material) {
  const paint = (geometry: THREE.BufferGeometry) => {
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) skin.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Mesh(geometry, material);
  };
  const root = new THREE.Group(), left = new THREE.Group(), right = new THREE.Group();
  root.name = 'fps_pistol_hands';
  root.add(right, left);
  void new GLTFLoader().loadAsync(handsUrl).then(
    ({ scene }) => {
      for (const [name, hand] of [['hand_r', right], ['hand_l', left]] as const) hand.add(paint((scene.getObjectByName(name) as THREE.Mesh).geometry));
    },
    (err) => console.warn('Could not load the pistol hands', err),
  );
  // a wrist from the end of each forearm into the heel of its hand
  const wrists = { right: paint(new THREE.CylinderGeometry(0.024, 0.031, 1, 8)), left: paint(new THREE.CylinderGeometry(0.024, 0.031, 1, 8)) };
  root.add(wrists.right, wrists.left);
  /** Stretches a wrist from where the forearm ends (gun space) to the hand */
  const join = (side: 'right' | 'left', from: THREE.Vector3) => {
    const heel = new THREE.Vector3(...PISTOL_WRISTS[side]), along = heel.clone().sub(from), wrist = wrists[side];
    wrist.position.copy(from).addScaledVector(along, 0.5);
    wrist.scale.set(1, along.length(), 1);
    wrist.quaternion.setFromUnitVectors(UP, along.normalize());
  };
  return { root, left, leftWrist: wrists.left, join };
}
