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

/** A ground marker at the delivery Site. The GPS handles long-range guidance. */
export function createDeadDrop(scene: THREE.Scene, city: CityConfig) {
  const group = new THREE.Group();
  group.add(dropRing());
  group.visible = false;
  scene.add(group);
  let loading = false;
  return (order?: StoreOrder) => {
    group.visible = !!order && !order.carrier && !order.remaining;
    if (!group.visible || !order) return;
    const pos = resolveCityPlacementVec3(city, order.drop);
    group.position.set(pos.x, pos.y, pos.z);
    if (loading) return;
    loading = true;
    loadParcel().then(parcel => {
      parcel.position.y = .04;
      group.add(parcel);
    }).catch(error => console.warn('Dead-Drop model unavailable', error));
  };
}
