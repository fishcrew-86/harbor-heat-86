import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { createAgentRig, createVehicleRig } from './entityMeshes';
import { loadVehicleModel } from './vehicleModels';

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
