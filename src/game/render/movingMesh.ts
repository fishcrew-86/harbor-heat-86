import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import box from '../../assets/models/movingBox.glb?url';
import crate from '../../assets/models/movingCrate.glb?url';
import type { ItemRig } from './entityMeshes';

const models = new Map<string, Promise<THREE.Group>>();

export function movingRig(kind: 'moving_box' | 'moving_crate'): ItemRig {
  const root = new THREE.Group();
  const large = kind === 'moving_crate';
  const shape = large ? new THREE.BoxGeometry(.96, .68, .68) : new THREE.BoxGeometry(.56, .43, .44);
  shape.translate(0, (large ? .34 : .215) - .14, 0);
  root.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: 0xc48a4a })));
  const bounds = new THREE.Box3().setFromObject(root);
  if (!models.has(kind)) models.set(kind, new GLTFLoader().loadAsync(large ? crate : box).then(({ scene }) => {
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      part.material.emissive.copy(part.material.color);
      part.material.emissiveIntensity = .14;
    });
    return scene;
  }));
  models.get(kind)!.then(model => root.clear().add(model.clone()))
    .catch(error => console.warn('Moving cargo model unavailable', error));
  return { root, bounds };
}
