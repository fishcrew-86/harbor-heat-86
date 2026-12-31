import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { glowsAtNight } from './atmosphere';

/** The police helicopter's model (#47, art/baku/helicopter.js), its skids at y = 0, and the parts the heat ladder moves */
export interface HelicopterModel {
  root: THREE.Group;
  /** turned about y */
  rotor: THREE.Group;
  /** turned about x */
  tailRotor: THREE.Group;
  /** the searchlight, which looks along its own +z */
  lamp: THREE.Group;
  /** this helicopter's own beacons, flashed in turn */
  red: THREE.MeshStandardMaterial;
  blue: THREE.MeshStandardMaterial;
  lens: THREE.MeshStandardMaterial;
}

/** By URL, not an import: the headless scenarios build the heat ladder too, and Node can't import a model */
const MODEL_URL = new URL('../../assets/models/helicopter.glb', import.meta.url).href;

let loading: Promise<THREE.Group> | undefined;
const load = (): Promise<THREE.Group> => (loading ??= new GLTFLoader().loadAsync(MODEL_URL).then(({ scene }) => scene, (error) => {
  loading = undefined; // try again for the next one
  throw error;
}));

/** Resolves once the model has loaded or failed (for captures) */
export const helicopterSettled = (): Promise<unknown> => Promise.allSettled([loading]);

const flat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
/** Paint that catches a little of the town's light after dark, or it would be a black shape against the sky */
const livery = (color: number, night: number) => {
  const m = flat(color, 0.5, 0.15);
  m.emissive.setHex(color);
  return glowsAtNight(m, 'emissiveIntensity', 0, night);
};
let paint: Record<string, THREE.Material> | undefined;
const shared = () => (paint ??= {
  white: livery(0xe9e8e1, 0.07), navy: livery(0x1f3a78, 0.14), gold: livery(0xe0a52c, 0.12),
  trim: flat(0x2d323b, 0.6, 0.35), glass: flat(0x24384a, 0.15, 0.55), steel: flat(0xa9b1ba, 0.35, 0.6), blade: flat(0x2b2e34, 0.6, 0.3),
});
const lamp = (color: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3 });

export function makeHelicopter(): HelicopterModel {
  const root = new THREE.Group();
  root.name = 'police_helicopter';
  // the parts stand where the model has them, so they can be moved before it has loaded
  const part = (name: string, x: number, y: number, z: number) => {
    const g = new THREE.Group();
    g.name = `heli_${name}`;
    g.position.set(x, y, z);
    root.add(g);
    return g;
  };
  const rotor = part('rotor', 0, 3.14, 0.1), tailRotor = part('tail_rotor', 0.29, 1.62, -6.46), light = part('lamp', 0, 0.24, 1.78);
  const red = lamp(0xff3030), blue = lamp(0x3b82f6), lens = lamp(0xfff1c8);
  const own: Record<string, THREE.Material> = { beacon_red: red, beacon_blue: blue, lens };
  const standIn = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.7, 4.6), shared().white);
  standIn.position.y = 1.3;
  root.add(standIn);
  if (typeof document !== 'undefined') load().then((scene) => {
    const model = scene.clone();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const { name } = mesh.material as THREE.Material;
      mesh.material = own[name] ?? shared()[name] ?? mesh.material;
      mesh.castShadow = true;
    });
    for (const [name, holder] of [['rotor', rotor], ['tail_rotor', tailRotor], ['lamp', light]] as const) {
      const moving = model.getObjectByName(name);
      if (!moving) continue;
      moving.position.set(0, 0, 0);
      holder.add(moving);
    }
    root.remove(standIn);
    standIn.geometry.dispose();
    root.add(model);
  }).catch((error) => console.warn('Could not load the police helicopter', error));
  return { root, rotor, tailRotor, lamp: light, red, blue, lens };
}
