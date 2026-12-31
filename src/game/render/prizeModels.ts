import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import prizesUrl from '../../assets/models/prizes.glb?url';
import type { ItemEntity } from '../data/types';
import { prizeOf, type PrizeId } from '../sim/lockedCrates';
import type { ItemRig } from './entityMeshes';
import { ownPaint } from './itemMeshes';

/** The prizes of the Cracker's crates (art/baku/prizes.js), for his reel and for the ones people carry (#895) */

let loading: Promise<THREE.Object3D> | undefined;
let models: THREE.Object3D | null = null;
/** Loaded once, when the first of them is about to be seen */
export const loadPrizes = (): Promise<THREE.Object3D> =>
  (loading ??= new GLTFLoader().loadAsync(prizesUrl).then(({ scene }) => (models = scene)));

interface Look {
  /** Its longest side (m). The watch is larger than life, or nobody would see it. */
  size: number;
  /** How it lies on the floor or in a trunk, and how it hangs from the hand */
  laid: [number, number, number];
  held: [number, number, number];
  /** Where its middle is from the hand */
  hand: [number, number, number];
}
const AHEAD: [number, number, number] = [0, 0, 0], BACK: [number, number, number] = [0, Math.PI, 0]; // facing whoever carries it
const FACE_UP: [number, number, number] = [-Math.PI / 2, 0, Math.PI];
const LOOKS: Record<PrizeId, Look> = {
  deluxe_phone: { size: 0.4, laid: FACE_UP, held: AHEAD, hand: [0, 0.04, 0] },
  deluxe_camera: { size: 0.62, laid: AHEAD, held: AHEAD, hand: [0, -0.1, 0.06] }, // by its top handle
  proto_console: { size: 0.5, laid: BACK, held: AHEAD, hand: [0, -0.01, 0.27] }, // by its back edge, clear of the cartridge
  proto_laptop: { size: 0.42, laid: BACK, held: AHEAD, hand: [0, -0.13, 0.17] }, // by the top of its screen, out of your view
  mythic_watch: { size: 0.17, laid: FACE_UP, held: AHEAD, hand: [0, 0, 0] },
  mythic_guitar: { size: 0.8, laid: FACE_UP, held: [0, -Math.PI / 2, 0], hand: [0, -0.05, 0] },
};
/** The middle of an item lying loose is this far above the floor (stepWorldItems) */
const REST = 0.14;

/** Which prize to draw, once its model is here. Until then, and for anything else, null: the plain Tech Stash Crate. */
export function prizeShown(item: Pick<ItemEntity, 'kind'> & { label?: string }): PrizeId | null {
  const id = prizeOf(item);
  if (id && !models) loadPrizes().catch((err) => console.warn('No models of the prizes', err));
  return id && models?.getObjectByName(id) ? id : null;
}

export function createPrizeRig(id: PrizeId): ItemRig {
  const { size, laid, held, hand } = LOOKS[id], root = new THREE.Group(), turn = new THREE.Group(), model = models!.getObjectByName(id)!.clone();
  const box = new THREE.Box3().setFromObject(model), span = box.getSize(new THREE.Vector3());
  model.position.sub(box.getCenter(new THREE.Vector3()));
  model.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
  turn.scale.setScalar(size / Math.max(span.x, span.y, span.z));
  turn.add(model);
  root.add(turn);
  ownPaint(root);
  turn.rotation.set(...laid);
  const low = -REST - new THREE.Box3().setFromObject(turn).min.y;
  const pose = (inHand: boolean): void => {
    turn.rotation.set(...(inHand ? held : laid));
    if (inHand) turn.position.set(...hand);
    else turn.position.set(0, low, 0);
  };
  pose(false);
  return { root, bounds: new THREE.Box3().setFromObject(root), prize: id, syncHeld: pose };
}
