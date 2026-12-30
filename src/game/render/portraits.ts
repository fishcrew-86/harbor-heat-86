import * as THREE from 'three';
import type { LockedCrateKind, VehicleState } from '../data/types';
import { crackerAndDen } from './crackerDen';
import { createAgentRig, createVehicleRig } from './entityMeshes';
import { chalkMark, createLockedCrateRig } from './lockedCrateMesh';
import { loadVehicleModel } from './vehicleModels';

/**
 * Small pictures of the game's own models for the item screens (#648): a vehicle from the front corner, a driver's head
 * and shoulders. Each look is drawn once, on a canvas of its own, and kept as an image address.
 */
const pictures = new Map<string, string>();

/** The address of a picture, or '' until it is drawn. Screens redraw often, so the next one has it. */
function picture(key: string, build: () => Promise<{ model: THREE.Object3D; camera: THREE.PerspectiveCamera; size: [number, number]; /** in place of daylight */ lights?: THREE.Light[] }>): string {
  const made = pictures.get(key);
  if (made !== undefined) return made;
  pictures.set(key, '');
  void build().then(({ model, camera, size: [w, h], lights }) => {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(w, h, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff1da, 3.4);
    sun.position.set(-3, 6, 5);
    scene.add(model, ...(lights ?? [new THREE.HemisphereLight(0xdff2ff, 0x5a5670, 2.6), sun]));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
      if (blob) pictures.set(key, URL.createObjectURL(blob));
      renderer.dispose();
      renderer.forceContextLoss(); // browsers allow only a few at a time
    });
  }).catch((err) => console.warn(`No picture of ${key}`, err)); // the screen keeps its icon
  return '';
}

/** Nose to the right */
export function vehiclePicture({ archetype, color, accentColor, hasRamBumper }: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper'>): string {
  return picture(`${archetype} ${color} ${accentColor} ${hasRamBumper}`, async () => {
    const rig = createVehicleRig({ archetype, color, accentColor, hasRamBumper });
    rig.smokeMesh.visible = false;
    rig.ramBumperMesh.visible = hasRamBumper;
    await loadVehicleModel(archetype);
    await new Promise((done) => setTimeout(done)); // the rig puts the loaded body on in the same turn
    const box = new THREE.Box3().setFromObject(rig.bodyGroup), mid = box.getCenter(new THREE.Vector3());
    const camera = new THREE.PerspectiveCamera(20);
    camera.position.copy(mid).add(new THREE.Vector3(-0.8, 0.32, 0.62).normalize().multiplyScalar(box.getSize(new THREE.Vector3()).length() * 1.78));
    camera.lookAt(mid);
    return { model: rig.root, camera, size: [336, 192] };
  });
}

export function facePicture(suit: number, tie: number): string {
  return picture(`face ${suit} ${tie}`, async () => {
    const rig = createAgentRig(suit, tie);
    rig.maskMesh.visible = false;
    rig.root.updateMatrixWorld(true);
    const head = new THREE.Box3().setFromObject(rig.head).getCenter(new THREE.Vector3());
    const camera = new THREE.PerspectiveCamera(20);
    camera.position.set(head.x - 0.7, head.y + 0.05, head.z + 1.9);
    camera.lookAt(head.x, head.y - 0.07, head.z);
    return { model: rig.root, camera, size: [128, 128] };
  });
}

/** A safe he has been at, its door ajar, the dial to the front */
function crackedSafe(): THREE.Group {
  const safe = new THREE.Group(), door = new THREE.Group();
  const paint = (color: number, metalness = 0.2) => new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.5, flatShading: true });
  const steel = paint(0x7d8f99), dark = paint(0x14161c), brass = paint(0xe0b04a, 0.4), pale = paint(0xe8e2d0, 0);
  const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };
  for (const y of [0.03, 0.59]) add(safe, new THREE.BoxGeometry(0.62, 0.06, 0.5), steel, 0, y, 0);
  for (const x of [-0.28, 0.28]) add(safe, new THREE.BoxGeometry(0.06, 0.6, 0.5), steel, x, 0.31, 0);
  add(safe, new THREE.BoxGeometry(0.6, 0.6, 0.03), dark, 0, 0.31, -0.23);
  // hinged on the right, and swung towards you
  door.position.set(0.3, 0.31, 0.25);
  door.rotation.y = 0.42;
  add(door, new THREE.BoxGeometry(0.58, 0.58, 0.07), steel, -0.29, 0, 0.035);
  add(door, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 20), pale, -0.29, 0.1, 0.085).rotation.x = Math.PI / 2;
  add(door, new THREE.CylinderGeometry(0.07, 0.085, 0.05, 12), brass, -0.29, 0.1, 0.11).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) add(door, new THREE.BoxGeometry(0.01, 0.025, 0.01), dark, -0.29 + Math.sin(i * Math.PI / 6) * 0.11, 0.1 + Math.cos(i * Math.PI / 6) * 0.11, 0.1).rotation.z = -i * Math.PI / 6;
  for (let i = 0; i < 3; i++) add(door, new THREE.BoxGeometry(0.26, 0.022, 0.022), brass, -0.29, -0.15, 0.11).rotation.z = i * Math.PI / 3;
  safe.add(door);
  safe.position.set(0.88, 0, -0.05);
  safe.rotation.y = -0.3;
  return safe;
}

/** The Cracker over his bench as the customer sees him, lit like the reel, with the crate you brought in front of him (#15) */
export function crackerPicture(crate?: LockedCrateKind): string {
  return picture(`cracker ${crate}`, async () => {
    const { root, man, inHand, bench, opened } = crackerAndDen();
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.95), new THREE.MeshStandardMaterial({ color: 0x4a3527, roughness: 0.9 }));
    top.position.y = -0.06;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshStandardMaterial({ color: 0x3a3147, roughness: 1 }));
    wall.position.set(0, 1.5, -1.2);
    bench.add(top);
    root.add(wall);
    man.root.position.x = -0.04;
    inHand.visible = false; // from this close it reads as a broom handle
    bench.add(crackedSafe());
    chalkMark(root, 0.95, [1.85, 1.75, -1.19], [0, 0, 0]);
    man.head.rotation.x = crate ? 0.3 : 0.05;
    opened.position.x = -1.05;
    opened.visible = !crate;
    if (crate) {
      const { root: rig, halo } = createLockedCrateRig(crate);
      halo?.removeFromParent();
      rig.position.set(-0.68, 0.14, 0.12);
      rig.rotation.y = -0.62; // its lock and his mark both to the front
      bench.add(rig);
    }
    const lamp = new THREE.SpotLight(0xffb866, 30, 0, 0.42, 0.8), pink = new THREE.PointLight(0xff2e88, 7), cyan = new THREE.PointLight(0x22e4ff, 5);
    lamp.position.set(0.5, 3.4, 2.4);
    lamp.target.position.set(0.1, 1.1, 0.5);
    pink.position.set(-1.5, 1.9, 0.1);
    cyan.position.set(1.5, 1.9, 0.1);
    const front = new THREE.PointLight(0xffc890, 5);
    front.position.set(0.7, 1.7, 2.9);
    root.add(lamp.target);
    const camera = new THREE.PerspectiveCamera(21);
    camera.position.set(0, 1.7, 4.3);
    camera.lookAt(0, 1.33, 0);
    return { model: root, camera, size: [1240, 520], lights: [lamp, front, pink, cyan, new THREE.HemisphereLight(0x8a7bb0, 0x2a1838, 0.9)] };
  });
}
