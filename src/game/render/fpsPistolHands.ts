import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handsUrl from '../../assets/models/pistol_hands.glb?url';

/**
 * Two hands closed round the pistol's grip (#938), in the gun's own space: muzzle +Z, grip down -Y, the shooting hand on
 * -X. The crew body's hands are modelled relaxed and open, and cross through each other on a grip this small.
 * Modelled in art/baku/pistol_hands.js.
 */

type P = [number, number, number];

/** Where each wrist goes, in gun space: the heel of each hand. The same heels and ways as in art/baku/pistol_hands.js. */
export const PISTOL_WRISTS: { right: P; left: P } = { right: [-0.025, -0.101, -0.2], left: [0.063, -0.112, -0.184] };

/** And the heel of the left hand that holds the magazine in a reload, with the magazine home */
export const MAG_WRIST: P = [0.038, -0.234, -0.212];

/** Which way each wrist is modelled, back from the heel */
const WAYS: { r: P; l: P; mag: P } = { r: [0.19, -0.36, -0.91], l: [0.1, -0.2, -0.97], mag: [0.05, -0.33, -0.94] };
/** How far the end of each forearm stays from the heel of its hand, for the wrist to narrow in */
export const WRIST_LENGTH = 0.09;
/** The skin bends from this far inside the heel to this far up the wrist */
const BEND = [-0.022, 0.04];
const UP = new THREE.Vector3(0, 1, 0);

/** A hand whose wrist turns about its heel: two bones, one for the hand and one for the wrist */
class Hand {
  readonly group = new THREE.Group();
  private readonly wrist = new THREE.Bone();
  private readonly skeleton: THREE.Skeleton;
  private readonly heel: THREE.Vector3;
  private readonly way: THREE.Vector3;

  constructor(heel: P, way: P) {
    this.heel = new THREE.Vector3(...heel);
    this.way = new THREE.Vector3(...way).normalize();
    const still = new THREE.Bone();
    this.wrist.position.copy(this.heel);
    this.wrist.quaternion.setFromUnitVectors(UP, this.way);
    this.group.add(still, this.wrist);
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton([still, this.wrist]);
  }

  add(geometry: THREE.BufferGeometry, material: THREE.Material): void {
    const at = geometry.getAttribute('position'), v = new THREE.Vector3();
    const weights = new Float32Array(at.count * 4), bones = new Uint16Array(at.count * 4);
    for (let i = 0; i < at.count; i++) {
      const w = THREE.MathUtils.smoothstep(v.fromBufferAttribute(at, i).sub(this.heel).dot(this.way), BEND[0], BEND[1]);
      weights.set([1 - w, w], i * 4);
      bones[i * 4 + 1] = 1;
    }
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
    const mesh = new THREE.SkinnedMesh(geometry, material);
    this.group.add(mesh);
    mesh.bind(this.skeleton, new THREE.Matrix4());
  }

  /** Points the wrist at where the forearm ends (gun space) */
  reach(from: THREE.Vector3): void {
    const to = from.clone().sub(this.group.position).sub(this.heel), length = to.length();
    this.wrist.quaternion.setFromUnitVectors(UP, this.way).premultiply(new THREE.Quaternion().setFromUnitVectors(this.way, to.divideScalar(length)));
    this.wrist.scale.y = length / WRIST_LENGTH;
  }
}

export function makePistolHands(skin: THREE.Color, material: THREE.Material) {
  const nail = skin.clone().lerp(new THREE.Color(1, 0.82, 0.74), 0.3);
  /** In the crew member's skin, darker where the model is shaded */
  const paint = (geometry: THREE.BufferGeometry, color: THREE.Color) => {
    const shade = geometry.getAttribute('color'), n = geometry.getAttribute('position').count, rgb = color.toArray();
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => rgb[i % 3] * (shade ? shade.getX(Math.floor(i / 3)) : 1)), 3));
    return geometry;
  };
  const hands = { r: new Hand(PISTOL_WRISTS.right, WAYS.r), l: new Hand(PISTOL_WRISTS.left, WAYS.l), mag: new Hand(MAG_WRIST, WAYS.mag) };
  const root = new THREE.Group();
  root.name = 'fps_pistol_hands';
  root.add(hands.r.group, hands.l.group, hands.mag.group);
  void new GLTFLoader().loadAsync(handsUrl).then(
    ({ scene }) => {
      const part = (name: string) => (scene.getObjectByName(name) as THREE.Mesh).geometry;
      for (const side of ['r', 'l', 'mag'] as const) {
        hands[side].add(paint(part(`hand_${side}`), skin), material);
        hands[side].add(paint(part(`nails_${side}`), nail), material);
      }
    },
    (err) => console.warn('Could not load the pistol hands', err),
  );
  return { root, right: hands.r, left: hands.l, mag: hands.mag };
}
