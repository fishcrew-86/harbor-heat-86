import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/keyRack.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(.92, 1.73, .52).translate(0, .865, 0);
const enamel = new THREE.MeshStandardMaterial({ color: 0xb33829 });
let body: Promise<THREE.Group> | undefined;

function loadRack() {
  return body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      const paint = part.material as THREE.MeshStandardMaterial;
      paint.metalness = paint.name === 'chrome' ? 0.5 : 0.06;
      paint.roughness = 0.58;
      paint.emissive.copy(paint.color);
      paint.emissiveIntensity = 0.19;
    });
    return scene;
  });
}

export function createKeyRack(): ItemRig {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(shell, enamel));
  const bounds = new THREE.Box3().setFromObject(root);
  let sedan: THREE.Object3D | undefined, truck: THREE.Object3D | undefined;
  loadRack().then(template => {
    const model = template.clone();
    sedan = model.getObjectByName('sedan');
    truck = model.getObjectByName('truck');
    root.clear().add(model);
  }).catch(error => console.warn('Key Rack model unavailable', error));
  return { root, bounds, syncKeys(equipped) {
    if (sedan) sedan.visible = equipped !== 'spawn_player_sedan';
    if (truck) truck.visible = equipped !== 'spawn_freight_truck';
  } };
}
