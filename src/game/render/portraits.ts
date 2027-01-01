import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { createAgentRig, createVehicleRig } from './entityMeshes';
import { loadVehicleModel } from './vehicleModels';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import scannerUrl from '../../assets/models/scanner.glb?url';

/**
 * Small pictures of the game's own models for the item screens (#648): a vehicle from the front corner, a driver's head
 * and shoulders. Each look is drawn once, on a canvas of its own, and kept as an image address.
 */
const pictures = new Map<string, string>();

/** The address of a picture, or '' until it is drawn. Screens redraw often, so the next one has it. */
function picture(key: string, build: () => Promise<{ model: THREE.Object3D; camera: THREE.PerspectiveCamera; size: [number, number] }>): string {
  const made = pictures.get(key);
  if (made !== undefined) return made;
  pictures.set(key, '');
  void build().then(({ model, camera, size: [w, h] }) => {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(w, h, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff1da, 3.4);
    sun.position.set(-3, 6, 5);
    scene.add(model, new THREE.HemisphereLight(0xdff2ff, 0x5a5670, 2.6), sun);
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
export function vehiclePicture({ archetype, color, accentColor, hasRamBumper, finish }: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper' | 'finish'>, scale = 1): string {
  return picture(`${archetype} ${color} ${accentColor} ${hasRamBumper} ${finish ?? 0} ${scale}`, async () => {
    const rig = createVehicleRig({ archetype, color, accentColor, hasRamBumper, finish });
    rig.smokeMesh.visible = false;
    rig.ramBumperMesh.visible = hasRamBumper;
    await loadVehicleModel(archetype);
    await new Promise((done) => setTimeout(done)); // the rig puts the loaded body on in the same turn
    const box = new THREE.Box3().setFromObject(rig.bodyGroup), mid = box.getCenter(new THREE.Vector3());
    const camera = new THREE.PerspectiveCamera(20);
    camera.position.copy(mid).add(new THREE.Vector3(-0.8, 0.32, 0.62).normalize().multiplyScalar(box.getSize(new THREE.Vector3()).length() * 1.78));
    camera.lookAt(mid);
    return { model: rig.root, camera, size: [336 * scale, 192 * scale] };
  });
}

export type CarPart = 'paint' | 'bumper' | 'hidden' | 'scanner';

/** What the respray shop hangs on its wall (#954) */
export function partPicture(part: CarPart): string {
  return picture(`part ${part}`, async () => {
    const model = part === 'scanner' ? (await loadPart(scannerUrl)) : partModels[part]();
    const box = new THREE.Box3().setFromObject(model), mid = box.getCenter(new THREE.Vector3());
    const camera = new THREE.PerspectiveCamera(20, 1, 0.01, 50);
    // the scanner faces -z, the rest +z
    camera.position.copy(mid).add(new THREE.Vector3(0.45, 0.5, part === 'scanner' ? -1 : 1).normalize().multiplyScalar(box.getSize(new THREE.Vector3()).length() * 2.5));
    camera.lookAt(mid);
    return { model, camera, size: [320, 192] };
  });
}

const loadPart = async (url: string) => (await new GLTFLoader().loadAsync(url)).scene;

function block(to: THREE.Object3D, color: number, [w, h, d]: number[], [x, y, z]: number[], metal = 0.2): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: metal }));
  m.position.set(x, y, z);
  to.add(m);
  return m;
}

const partModels: Record<Exclude<CarPart, 'scanner'>, () => THREE.Group> = {
  /** A spray gun with its cup of paint */
  paint() {
    const g = new THREE.Group();
    block(g, 0xb9c0cc, [0.62, 0.2, 0.18], [0, 0.5, 0], 0.5);
    block(g, 0x4b5366, [0.15, 0.5, 0.15], [-0.2, 0.2, 0]).rotation.z = -0.25;
    block(g, 0xffd164, [0.05, 0.24, 0.1], [-0.02, 0.27, 0]).rotation.z = -0.15;
    const round = (color: number, r: number, h: number, x: number, y: number) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 }));
      m.position.set(x, y, 0);
      g.add(m);
      return m;
    };
    round(0xff3d78, 0.19, 0.34, 0.04, 0.8);
    round(0xe6e9f0, 0.2, 0.06, 0.04, 1);
    round(0xffd164, 0.08, 0.14, 0.38, 0.5).rotation.z = Math.PI / 2;
    return g;
  },
  /** The armoured slab, with its brackets and hazard stripes */
  bumper() {
    const g = new THREE.Group();
    block(g, 0x596274, [2, 0.42, 0.22], [0, 0, 0], 0.4);
    block(g, 0x7b8598, [2.1, 0.09, 0.3], [0, 0.23, 0], 0.4);
    block(g, 0x7b8598, [2.1, 0.09, 0.3], [0, -0.23, 0], 0.4);
    for (const x of [-0.75, -0.25, 0.25, 0.75]) block(g, 0xffc52e, [0.16, 0.34, 0.02], [x, 0, 0.12]).rotation.z = -0.45;
    for (const x of [-0.6, 0.6]) block(g, 0x3a4152, [0.14, 0.2, 0.4], [x, 0, -0.28]);
    return g;
  },
  /** A steel tray under a lifted piece of trunk carpet */
  hidden() {
    const g = new THREE.Group();
    const steel = 0x8993a8;
    block(g, 0x3c4356, [1.5, 0.04, 0.9], [0, -0.3, 0]);
    block(g, steel, [1.5, 0.4, 0.05], [0, -0.12, 0.45], 0.4);
    block(g, steel, [1.5, 0.4, 0.05], [0, -0.12, -0.45], 0.4);
    for (const x of [-0.75, 0.75]) block(g, steel, [0.05, 0.4, 0.95], [x, -0.12, 0], 0.4);
    block(g, 0x8c5a33, [0.42, 0.26, 0.5], [-0.35, -0.14, 0]);
    block(g, 0xd9c08a, [0.36, 0.2, 0.44], [0.25, -0.17, 0.05]);
    block(g, 0x6b4a92, [1.55, 0.06, 0.95], [0, 0.42, -0.72]).rotation.x = 1.05;
    return g;
  },
};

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
