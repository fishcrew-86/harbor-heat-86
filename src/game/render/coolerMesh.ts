import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/powerCooler.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(.58, .74, .46).translate(0, .37, 0);
const enamel = new THREE.MeshStandardMaterial({ color: 0x207477 });
let source: Promise<THREE.Group> | undefined;

function loadCooler() {
  return source ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      part.castShadow = part.receiveShadow = true;
      const paint = part.material as THREE.MeshStandardMaterial;
      paint.emissive.copy(paint.color);
      paint.emissiveIntensity = .17;
    });
    return scene;
  });
}

export function createCooler(): ItemRig {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(shell, enamel));
  const bounds = new THREE.Box3().setFromObject(root);
  const rotors: THREE.Object3D[] = [];
  loadCooler().then(template => {
    const model = template.clone();
    for (const name of ['upper', 'lower']) {
      const rotor = model.getObjectByName(name);
      if (rotor) rotors.push(rotor);
    }
    root.clear().add(model);
  }).catch(error => console.warn('Power Cooler model unavailable', error));

  function syncCooler(powered: boolean, dt: number) {
    if (!powered) return;
    for (const rotor of rotors) rotor.rotation.z -= dt * 5;
  }
  return { root, bounds, syncCooler };
}
