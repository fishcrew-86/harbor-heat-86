import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/locker.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(0.9, 1.65, 0.55).translate(0, 0.825, 0);
const enamel = new THREE.MeshStandardMaterial({ color: 0x288887 });
let body: Promise<THREE.Group> | undefined;

function loadLocker() {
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

export function createLocker(): ItemRig {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(shell, enamel));
  const bounds = new THREE.Box3().setFromObject(root);
  let left: THREE.Object3D | undefined, right: THREE.Object3D | undefined;
  let progress = 0;
  loadLocker().then(template => {
    const model = template.clone();
    left = model.getObjectByName('door_neg');
    right = model.getObjectByName('door_pos');
    root.clear().add(model);
  }).catch(error => console.warn('Tool Locker model unavailable', error));

  function syncLocker(open: boolean, dt: number) {
    progress = THREE.MathUtils.clamp(progress + (open ? dt : -dt) / 0.55, 0, 1);
    const angle = THREE.MathUtils.smoothstep(progress, 0, 1) * Math.PI / 2;
    if (left && right) {
      left.rotation.y = -angle;
      right.rotation.y = angle;
    }
  }
  return { root, bounds, syncLocker };
}
