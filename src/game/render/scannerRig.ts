import * as THREE from 'three';
import scannerUrl from '../../assets/models/scanner.glb?url';
import type { VehicleRig } from './entityMeshes';
import { prop } from './heistModel';

/** Every dashboard's top is this far from the middle of the steering wheel: up, and ahead (m) */
const DASH_UP = 0.055;
const DASH_AHEAD = 0.34;
/** Just to the driver's side of the middle, clear of the wheel and the mirror */
const DASH_X = 0.035;
/** It is a small thing: not worth drawing from further off (m) */
const SEEN_FROM = 14;

const dark = new THREE.MeshStandardMaterial({ color: 0x4a1512, roughness: 0.5 });
const lit = new THREE.MeshStandardMaterial({ color: 0xff3a22, emissive: 0xff3a22, emissiveIntensity: 2.2 });

interface Box { root: THREE.Group; lamps: THREE.Mesh[] }

/** The police scanner on a car's dashboard (#954): its lamps step through the channels, and all light up while a call comes in */
export class ScannerRigs {
  private readonly boxes = new WeakMap<VehicleRig, Box>();
  private readonly at = new THREE.Vector3();

  update(rig: VehicleRig, fitted: boolean, calling: boolean, time: number, camera: THREE.Vector3): void {
    let box = this.boxes.get(rig);
    const hub = fitted && !box ? rig.steering?.()?.hub : undefined;
    if (hub) {
      const lamps: THREE.Mesh[] = [];
      const root = prop(scannerUrl, (model) => {
        for (let i = 0; i < 5; i++) model.getObjectByName(`led${i}`)?.traverse((m) => { if (m instanceof THREE.Mesh) lamps[i] = m; });
      });
      root.position.set(DASH_X, hub.y + DASH_UP, hub.z + DASH_AHEAD);
      root.rotation.y = Math.PI - 0.18; // turned a little towards the driver
      rig.bodyGroup.add(root);
      this.boxes.set(rig, box = { root, lamps });
    }
    if (!box) return;
    box.root.visible = fitted && rig.root.getWorldPosition(this.at).distanceTo(camera) < SEEN_FROM;
    if (!box.root.visible) return;
    const step = Math.floor(time * 5) % 5;
    // `led0` is at the left as the driver sees it
    box.lamps.forEach((lamp, i) => { lamp.material = (calling ? Math.floor(time * 8) % 4 !== 3 : i === step) ? lit : dark; });
  }
}
