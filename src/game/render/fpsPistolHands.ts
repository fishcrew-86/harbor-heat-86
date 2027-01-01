import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handsUrl from '../../assets/models/pistol_hands.glb?url';

/**
 * Two hands closed round the pistol's grip (#938), in the gun's own space: muzzle +Z, grip down -Y, the shooting hand on
 * -X. The crew body's hands are modelled relaxed and open, and cross through each other on a grip this small.
 * Modelled in art/baku/pistol_hands.js.
 */

type P = [number, number, number];

/** Where each wrist goes, in gun space: the heel of each hand */
export const PISTOL_WRISTS: { right: P; left: P } = { right: [-0.025, -0.101, -0.2], left: [0.063, -0.112, -0.184] };

/** And the heel of the left hand that holds the magazine in a reload, with the magazine home */
export const MAG_WRIST: P = [0.038, -0.234, -0.212];

const UP = new THREE.Vector3(0, 1, 0);
/** A forearm hangs down its own -Y; a wrist is built up +Y */
const FLIP = new THREE.Quaternion(1, 0, 0, 0);
/** How far the end of each forearm stays from the heel of its hand, for the wrist to narrow in */
export const WRIST_LENGTH = 0.09;
/** How far up the forearm a wrist starts, so its skin comes out of the arm's without an edge */
const TUCK = 0.035;
/** Wrist radius along it, forearm to hand */
const WRIST: [along: number, radius: number][] = [[0, 0.029], [0.18, 0.0345], [0.3, 0.0355], [0.42, 0.0335], [0.56, 0.03], [0.72, 0.0275], [0.88, 0.0265], [1, 0.025]];

export function makePistolHands(skin: THREE.Color, material: THREE.Material) {
  const nail = skin.clone().lerp(new THREE.Color(1, 0.82, 0.74), 0.3);
  /** In the crew member's skin, darker where the model is shaded */
  const paint = (geometry: THREE.BufferGeometry, color = skin) => {
    const shade = geometry.getAttribute('color'), n = geometry.getAttribute('position').count;
    const rgb = color.toArray();
    const colors = Float32Array.from({ length: n * 3 }, (_, i) => rgb[i % 3] * (shade ? shade.getX(Math.floor(i / 3)) : 1));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Mesh(geometry, material);
  };
  const root = new THREE.Group(), left = new THREE.Group(), right = new THREE.Group(), mag = new THREE.Group();
  root.name = 'fps_pistol_hands';
  root.add(right, left, mag);
  void new GLTFLoader().loadAsync(handsUrl).then(
    ({ scene }) => {
      const part = (name: string, color?: THREE.Color) => paint((scene.getObjectByName(name) as THREE.Mesh).geometry, color);
      right.add(part('hand_r'), part('nails_r', nail));
      left.add(part('hand_l'), part('nails_l', nail));
      mag.add(part('hand_mag'), part('nails_mag', nail));
    },
    (err) => console.warn('Could not load the pistol hands', err),
  );
  // a wrist from inside the end of each forearm to the heel of its hand
  const wrist = () => paint(new THREE.LatheGeometry(WRIST.map(([y, r]) => new THREE.Vector2(r, y)), 16));
  const wrists = { right: wrist(), left: wrist() };
  root.add(wrists.right, wrists.left);
  /** Stretches a wrist from where the forearm ends, turned as it is, to the heel of the hand (all in gun space) */
  const join = (side: 'right' | 'left', from: THREE.Vector3, turned: THREE.Quaternion, heel: THREE.Vector3) => {
    const along = heel.clone().sub(from), length = along.length(), mesh = wrists[side];
    along.divideScalar(length);
    mesh.position.copy(from).addScaledVector(along, -TUCK);
    mesh.scale.set(1, length + TUCK, 1.14); // a forearm is deeper than it is wide
    const down = UP.clone().negate().applyQuaternion(turned);
    mesh.quaternion.setFromUnitVectors(down, along).multiply(turned).multiply(FLIP);
  };
  return { root, left, mag, join };
}
