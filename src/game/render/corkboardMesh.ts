import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import url from '../../assets/models/corkboard.glb?url';
import type { ItemRig } from './entityMeshes';

const shell = new THREE.BoxGeometry(1.5, 1, 0.1).translate(0, 0.5, 0);
const cork = new THREE.MeshStandardMaterial({ color: 0xc99355, roughness: 0.85 });
let body: Promise<THREE.Mesh> | undefined;

/** Its two dozen flat colours go into the corners, so the whole board is one draw call */
function loadBoard() {
  return body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    const parts: THREE.BufferGeometry[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const { color } = part.material as THREE.MeshStandardMaterial;
      const from = part.geometry as THREE.BufferGeometry, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', from.getAttribute('position'));
      geo.setAttribute('normal', from.getAttribute('normal'));
      geo.setIndex(from.getIndex());
      const count = from.getAttribute('position').count;
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [color.r, color.g, color.b]).flat()), 3));
      parts.push(geo.applyMatrix4(part.matrixWorld));
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

export function createCorkboard(): ItemRig {
  const root = new THREE.Group();
  root.add(new THREE.Mesh(shell, cork));
  const bounds = new THREE.Box3().setFromObject(root);
  loadBoard().then((board) => root.clear().add(board.clone())).catch((error) => console.warn('Corkboard model unavailable', error));
  return { root, bounds };
}
