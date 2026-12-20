import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ItemRig } from './entityMeshes';
import { ESSENTIALS } from '../data/essentials';
import type { EssentialKind } from '../data/types';
import bed_mattress from '../../assets/models/bed_mattress.glb?url';
import bed_mid from '../../assets/models/bed_mid.glb?url';
import bed_top from '../../assets/models/bed_top.glb?url';
import shoebox from '../../assets/models/shoebox.glb?url';
import lockbox from '../../assets/models/lockbox.glb?url';
import strongbox from '../../assets/models/strongbox.glb?url';

const urls = { bed_mattress, bed_mid, bed_top, shoebox, lockbox, strongbox };
const models = new Map<EssentialKind, Promise<THREE.Group>>();

function loadModel(kind: EssentialKind) {
  const loaded = models.get(kind);
  if (loaded) return loaded;
  const model = new GLTFLoader().loadAsync(urls[kind]).then(({ scene }) => {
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
  models.set(kind, model);
  return model;
}

export function createEssential(kind: EssentialKind): ItemRig {
  const root = new THREE.Group();
  const [w, h, d] = ESSENTIALS[kind].size;
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: 0x288887 }));
  root.add(proxy);
  const bounds = new THREE.Box3().setFromObject(root);
  let lid: THREE.Object3D | undefined;
  loadModel(kind).then(template => {
    const model = template.clone();
    lid = model.getObjectByName('lid');
    root.clear().add(model);
    proxy.geometry.dispose();
    proxy.material.dispose();
  }).catch(error => console.warn('Hideout model unavailable', error));

  let progress = 0;
  function syncStash(open: boolean, dt: number) {
    progress = THREE.MathUtils.clamp(progress + (open ? dt : -dt) / .45, 0, 1);
    if (lid) lid.rotation.x = -THREE.MathUtils.smoothstep(progress, 0, 1) * 1.63;
  }
  return { root, bounds, syncStash };
}
