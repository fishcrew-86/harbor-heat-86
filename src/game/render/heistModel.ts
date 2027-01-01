import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Loading the heists' models: each file once, however many copies stand around */
const models = new Map<string, Promise<THREE.Group>>();
const load = (url: string) => {
  const found = models.get(url);
  if (found) return found;
  const made = new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });
    return scene;
  });
  models.set(url, made);
  return made;
};
/** A copy of a model, there as soon as it has loaded */
export const prop = (url: string, ready?: (model: THREE.Group) => void): THREE.Group => {
  const holder = new THREE.Group();
  load(url).then((scene) => {
    const model = scene.clone();
    holder.add(model);
    ready?.(model);
  }).catch((error) => console.warn('Heist model unavailable', url, error));
  return holder;
};
