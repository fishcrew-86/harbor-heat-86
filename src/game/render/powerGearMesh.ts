import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import batteryUrl from '../../assets/models/batteryBank.glb?url';
import benchUrl from '../../assets/models/cyberBench.glb?url';
import ventUrl from '../../assets/models/ventFilter.glb?url';
import { placementSize } from '../data/placementSize';
import type { ItemKind } from '../data/types';
import type { ItemRig } from './entityMeshes';

/** The Battery Bank and the Vent Filter (#806). Built by art/baku/powerGear.js. */

const loaded = new Map<string, Promise<THREE.Group>>();

function load(url: string): Promise<THREE.Group> {
  let model = loaded.get(url);
  if (!model) {
    model = new GLTFLoader().loadAsync(url).then(({ scene }) => {
      scene.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        part.castShadow = part.receiveShadow = true;
        const paint = part.material as THREE.MeshStandardMaterial;
        paint.emissive.copy(paint.color);
        paint.emissiveIntensity = 0.17;
      });
      return scene;
    });
    loaded.set(url, model);
  }
  return model;
}

/** A plain box of the same size stands in until the model is there */
function rig(kind: ItemKind, url: string, color: number, part: string): { root: THREE.Group; bounds: THREE.Box3; moving: () => THREE.Object3D | undefined } {
  const root = new THREE.Group();
  const [w, h, d] = placementSize(kind);
  root.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color })));
  const bounds = new THREE.Box3().setFromObject(root);
  let moving: THREE.Object3D | undefined;
  load(url).then((template) => {
    const model = template.clone();
    moving = model.getObjectByName(part);
    root.clear().add(model);
  }).catch((error) => console.warn(`${kind} model unavailable`, error));
  return { root, bounds, moving: () => moving };
}

/** The Cyber Bench (#24) */
export function createCyberBench(): ItemRig {
  const { root, bounds } = rig('cyber_bench', benchUrl, 0x2a8a84, '');
  return { root, bounds };
}

export function createVentFilter(): ItemRig {
  const { root, bounds, moving } = rig('vent_filter', ventUrl, 0x8d979c, 'fan');
  let speed = 0;
  return { root, bounds, syncVent: (busy, dt) => {
    speed += ((busy ? 7 : 0) - speed) * Math.min(1, dt * 2);
    const fan = moving();
    if (fan) fan.rotation.z -= speed * dt;
  } };
}

/** The needle rests on the left and swings right as more of the power is in use */
const NEEDLE_SWING = 1.9;

export function createBatteryBank(): ItemRig {
  const { root, bounds, moving } = rig('battery_bank', batteryUrl, 0xd9a441, 'needle');
  let shown = 0, sec = 0;
  return { root, bounds, syncBattery: (load, dt) => {
    sec += dt;
    shown += (Math.min(1, load) - shown) * Math.min(1, dt * 3);
    const needle = moving();
    if (needle) needle.rotation.z = NEEDLE_SWING * (0.5 - shown) + (shown > 0.02 ? Math.sin(sec * 9) * 0.02 : 0);
  } };
}
