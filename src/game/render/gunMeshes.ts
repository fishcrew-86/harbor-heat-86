import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import assaultRifleUrl from '../../assets/models/gun_assault_rifle.glb?url';
import boltRifleUrl from '../../assets/models/gun_bolt_rifle.glb?url';
import machineGunUrl from '../../assets/models/gun_machine_gun.glb?url';
import pistolUrl from '../../assets/models/gun_pistol.glb?url';
import shotgunUrl from '../../assets/models/gun_shotgun.glb?url';
import smgUrl from '../../assets/models/gun_smg.glb?url';
import type { GunItemKind, ItemEntity } from '../data/types';
import { glowsAtNight } from './atmosphere';

/** The six Blender-built guns (art/baku/guns.js, #331). */
const GUN_URL = {
  pistol: pistolUrl,
  smg: smgUrl,
  bolt_rifle: boltRifleUrl,
  shotgun: shotgunUrl,
  assault_rifle: assaultRifleUrl,
  machine_gun: machineGunUrl,
};
export type GunKind = keyof typeof GUN_URL;
/** The model of a gun you carry: the 9mm's item is called `sidearm` */
export const gunModelKind = (item: GunItemKind): GunKind => (item === 'sidearm' ? 'pistol' : item);
export const GUN_KINDS = Object.keys(GUN_URL) as GunKind[];
/** Guns whose barrel takes a suppressor */
export const SUPPRESSIBLE: readonly GunKind[] = ['pistol', 'smg', 'bolt_rifle'];

/** What is on the gun: its suppressor and parts */
export type GunFit = Pick<ItemEntity, 'suppressor' | 'gunParts'>;

export interface GunModel {
  /** The hand wraps its origin; the barrel points along +Z */
  root: THREE.Group;
  /** Where the shot leaves, in world space (the suppressor's end when one is fitted) */
  muzzle: (out: THREE.Vector3) => THREE.Vector3;
  /** Pistol action: 0 closed, 1 slide fully back with the hammer cocked */
  cycle: (back: number) => void;
  /** Show what is fitted to this gun, and nothing else */
  fit: (on: GunFit) => void;
  /** A named moving part of the loaded model (slide, bolt, pump, mag, trigger), or undefined before it loads */
  part: (name: string) => THREE.Object3D | undefined;
}

const SLIDE_TRAVEL = 0.042;
const HAMMER_TURN = -0.7;

const paints = new Map<string, THREE.Material>();
/** Paint shared by every gun. Dark metal would vanish after dark, so it keeps a faint glow of its own colour. */
function paint({ name, color }: THREE.MeshStandardMaterial): THREE.Material {
  let mat = paints.get(name);
  if (!mat) {
    if (name === 'dot') paints.set(name, (mat = new THREE.MeshBasicMaterial({ color, toneMapped: false, fog: false })));
    if (name === 'glass') paints.set(name, (mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false })));
    if (mat) return mat;
    const metal = ['steel', 'frame', 'bright', 'brass'].includes(name);
    const std = new THREE.MeshStandardMaterial({ color, emissive: color, roughness: metal ? 0.42 : 0.75, metalness: metal ? 0.45 : 0.05, flatShading: true });
    paints.set(name, (mat = glowsAtNight(std, 'emissiveIntensity', 0.04, 0.09)));
  }
  return mat;
}

const models: Partial<Record<GunKind, Promise<THREE.Group>>> = {};
const load = (kind: GunKind): Promise<THREE.Group> =>
  (models[kind] ??= new GLTFLoader().loadAsync(GUN_URL[kind]).then(({ scene }) => {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = paint(mesh.material as THREE.MeshStandardMaterial);
      mesh.castShadow = mesh.receiveShadow = true;
    });
    return scene;
  }));

/** Resolves once every gun asked for so far has loaded or failed (for captures) */
export const gunModelsSettled = (): Promise<unknown> => Promise.allSettled(Object.values(models));

export function createGunModel(kind: GunKind, on: GunFit = {}): GunModel {
  let { suppressor, gunParts } = on;
  const root = new THREE.Group();
  // a plain gun-sized block until the model loads, or if it can't
  const standIn = new THREE.Mesh(new THREE.BoxGeometry(0.047, 0.235, kind === 'pistol' ? 0.29 : 0.95), new THREE.MeshStandardMaterial({ color: 0x343941 }));
  standIn.position.set(0, -0.028, 0.02);
  root.add(standIn);
  let part = (_name: string): THREE.Object3D | undefined => undefined;
  let slideZ = 0;
  const show = (name: string, shown: boolean) => {
    const piece = part(name);
    if (piece) piece.visible = shown;
  };
  const dress = () => {
    const has = (p: 'magazine' | 'sight' | 'grip') => Boolean(gunParts?.includes(p) && part(p === 'magazine' ? 'mag_big' : p));
    show('suppressor', suppressor === 'fitted');
    show('mag_big', has('magazine'));
    show('mag', !has('magazine'));
    show('sight', has('sight'));
    show('grip', has('grip'));
    show('strap', !has('grip'));
  };

  load(kind).then(
    (scene) => {
      const model = scene.clone();
      part = (name) => model.getObjectByName(name);
      dress();
      const pump = part('pump'), grip = part('grip');
      if (pump && grip) pump.attach(grip); // it slides with the fore-end
      slideZ = part('slide')?.position.z ?? 0;
      root.remove(standIn);
      standIn.geometry.dispose();
      root.add(model);
    },
    (err) => {
      delete models[kind]; // try again for the next one
      console.warn(`Could not load the ${kind} model`, err);
    },
  );

  return {
    root,
    // with a bigger magazine in, that is the one a reload takes out
    part: (name) => ((name === 'mag' && part('mag') && gunParts?.includes('magazine') && part('mag_big')) || part(name)),
    muzzle: (out) => {
      const tip = part(suppressor === 'fitted' ? 'muzzle_suppressed' : 'muzzle');
      return tip ? tip.getWorldPosition(out) : root.localToWorld(out.set(0, 0.055, 0.178));
    },
    fit: (next) => {
      ({ suppressor, gunParts } = next);
      dress();
    },
    cycle: (back) => {
      const slide = part('slide');
      const hammer = part('hammer');
      if (slide) slide.position.z = slideZ - SLIDE_TRAVEL * back;
      if (hammer) hammer.rotation.x = HAMMER_TURN * back;
    },
  };
}
