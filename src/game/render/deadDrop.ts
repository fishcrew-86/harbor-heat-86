import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/parcel.glb?url';
import { resolveCityPlacementVec3 } from '../data/sites';
import type { CityConfig, StoreOrder } from '../data/types';

/** The ring that marks a dead-drop on the ground */
export function dropRing(): THREE.Mesh {
  const ring = new THREE.Mesh(new THREE.RingGeometry(.87, .95, 32),
    new THREE.MeshBasicMaterial({ color: 0x48ffca, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = .04;
  return ring;
}

let parcelModel: Promise<THREE.Object3D> | undefined;
/** A copy of the taped parcel, lit a little so it reads at night */
export function loadParcel(): Promise<THREE.Object3D> {
  parcelModel ??= new GLTFLoader().loadAsync(url).then(({ scene: parcel }) => {
    parcel.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      part.material.emissive.copy(part.material.color);
      part.material.emissiveIntensity = .24;
    });
    return parcel;
  });
  return parcelModel.then(parcel => parcel.clone());
}

/** A big order fills the arms, a small one goes in one hand */
export const parcelScale = (bulky: boolean): number => (bulky ? 1 : 0.5);

/** The parcel as an item. Items rest 0.14 m above the ground. */
export function createParcel(bulky: boolean): { root: THREE.Group; bounds: THREE.Box3; ownLight: true } {
  const root = new THREE.Group();
  const size = parcelScale(bulky);
  loadParcel().then((parcel) => {
    parcel.scale.setScalar(size);
    parcel.position.y = -0.14;
    root.add(parcel);
  }).catch((error) => console.warn('Parcel model unavailable', error));
  // known before the model has loaded, for the hands and the trunk it goes in
  const bounds = new THREE.Box3(new THREE.Vector3(-0.43 * size, -0.14, -0.3 * size), new THREE.Vector3(0.43 * size, 0.545 * size - 0.14, 0.3 * size));
  return { root, bounds, ownLight: true };
}

/** A ground marker at the delivery Site. The GPS handles long-range guidance. */
export function createDeadDrop(scene: THREE.Scene, city: CityConfig) {
  const group = new THREE.Group();
  group.add(dropRing());
  group.visible = false;
  scene.add(group);
  let loading = false;
  let parcel: THREE.Object3D | undefined;
  return (order?: StoreOrder) => {
    group.visible = !!order && !order.carrier && !order.remaining;
    if (!group.visible || !order) return;
    const pos = resolveCityPlacementVec3(city, order.drop);
    group.position.set(pos.x, pos.y, pos.z);
    parcel?.scale.setScalar(parcelScale(order.bulky));
    if (loading) return;
    loading = true;
    loadParcel().then(model => {
      parcel = model;
      model.position.y = .04;
      group.add(model);
    }).catch(error => console.warn('Dead-Drop model unavailable', error));
  };
}
