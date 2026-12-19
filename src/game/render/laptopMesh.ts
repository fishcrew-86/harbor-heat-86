import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/laptop.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(1.9, 1.54, 1.6).translate(0, 0.77, 0);
const enamel = new THREE.MeshStandardMaterial({ color: 0x288887 });
let body: Promise<THREE.Group> | undefined;

function loadLaptop() {
  return body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      const paint = part.material as THREE.MeshStandardMaterial;
      paint.metalness = paint.name === 'chrome' ? 0.5 : 0.06;
      paint.roughness = 0.58;
      paint.emissive.copy(paint.color);
      paint.emissiveIntensity = paint.name === 'green' ? 1.1 : .21;
    });
    return scene;
  });
}

export function createLaptop(): ItemRig {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(shell, enamel));
  const bounds = new THREE.Box3().setFromObject(root);
  let display: THREE.Object3D | undefined;
  let progress = 0;
  loadLaptop().then(template => {
    const model = template.clone();
    display = model.getObjectByName('display');
    root.clear().add(model);
  }).catch(error => console.warn('Laptop model unavailable', error));
  function syncLaptop(open: boolean, dt: number) {
    progress = THREE.MathUtils.clamp(progress + (open ? dt : -dt) / .62, 0, 1);
    if (display) display.rotation.x = 1.5 - THREE.MathUtils.smoothstep(progress, 0, 1) * 1.64;
  }
  return { root, bounds, syncLaptop };
}
