import * as THREE from 'three';
import { SIDEWALK_TOP } from '../data/streetLayout';
import type { CustodyView } from '../sim/custody';
import type { WaitingCab } from '../sim/quickCab';
import { createVehicleRig, type ItemRig, type VehicleRig } from './entityMeshes';
import { catchesLamps } from './lampLight';
import { CabKit } from './taxi';

/** What an arrest leaves in the world (#804): the duffel with your goods, and the cab waiting at the kerb. */

const paint = (color: number, glow = 0): THREE.MeshStandardMaterial =>
  catchesLamps(new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, emissive: color, emissiveIntensity: glow }));

/** The bag stands on the ground: loose items rest this far above it */
const REST = 0.16;

/** A plump canvas sports bag with yellow evidence tape round it and a white tag */
export function createSeizedDuffel(): ItemRig {
  const root = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y - REST, z);
    mesh.rotation.set(rx, 0, rz);
    mesh.castShadow = true;
    root.add(mesh);
    return mesh;
  };
  const canvas = paint(0x4f78c4, 0.22), trim = paint(0x1b2030), tape = paint(0xffd21f, 0.35), tag = paint(0xf6f1e3, 0.25);
  const body = add(new THREE.CapsuleGeometry(0.21, 0.5, 4, 10), canvas, 0, 0.19, 0, 0, Math.PI / 2);
  body.scale.set(0.92, 1, 1.08);
  for (const x of [-0.3, 0.3]) add(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 12), trim, x, 0.19, 0, 0, Math.PI / 2).scale.set(1, 1, 1.1);
  add(new THREE.BoxGeometry(0.56, 0.02, 0.035), trim, 0, 0.385, 0); // zip
  for (const x of [-0.12, 0.12]) add(new THREE.CylinderGeometry(0.214, 0.214, 0.06, 12), tape, x, 0.19, 0, 0, Math.PI / 2).scale.set(0.95, 1, 1.09);
  for (const z of [-0.1, 0.1]) add(new THREE.TorusGeometry(0.13, 0.016, 5, 10, Math.PI), trim, 0, 0.36, z, z * 3);
  add(new THREE.BoxGeometry(0.15, 0.1, 0.012), tag, 0.02, 0.17, 0.25, -0.12, 0.12);
  add(new THREE.BoxGeometry(0.11, 0.018, 0.014), paint(0xc43a2f), 0.02, 0.185, 0.252, -0.12, 0.12);
  // the sun's shadow map is too coarse for something this small: a soft dark patch sits it on the pavement
  for (const [r, opacity] of [[0.3, 0.3], [0.36, 0.22], [0.42, 0.14]]) {
    const patch = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: 0x05060a, transparent: true, opacity, depthWrite: false }));
    patch.rotation.x = -Math.PI / 2;
    patch.scale.set(1.35, 0.85, 1);
    patch.position.y = 0.035 - REST;
    root.add(patch);
  }
  return { root, bounds: new THREE.Box3(new THREE.Vector3(-0.46, -REST, -0.24), new THREE.Vector3(0.46, 0.36, 0.26)) };
}

/** Yellow sedan with the cab sign and stripes. Only you see it: every arrest has its own cab. */
export class QuickCabMesh {
  private rig: VehicleRig | null = null;

  constructor(private readonly scene: THREE.Scene) {}

  update(cab: WaitingCab | null): void {
    if (cab && !this.rig) this.rig = this.build();
    if (!this.rig) return;
    this.rig.root.visible = Boolean(cab);
    if (!cab) return;
    this.rig.root.position.set(cab.pos.x, cab.pos.y, cab.pos.z);
    this.rig.root.rotation.y = cab.yaw;
  }

  private build(): VehicleRig {
    const rig = createVehicleRig({ archetype: 'sedan', color: 0xf2b90f, accentColor: 0x17181c, hasRamBumper: false });
    rig.ramBumperMesh.visible = rig.smokeMesh.visible = false;
    new CabKit().fit(rig);
    this.scene.add(rig.root);
    return rig;
  }
}

/** Glowing rings on the pavement round the litter of a community service (#804): a few scraps are hard to see at night */
export class LitterRings {
  private readonly rings: THREE.Mesh[] = [];
  private readonly shape = new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2);
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0x8fd18a, transparent: true, opacity: 0.85, depthWrite: false });

  constructor(private readonly scene: THREE.Scene) {}

  update(custody: CustodyView | null): void {
    const spots = custody?.stage === 'service' && !custody.bin ? custody.targets : [];
    while (this.rings.length < spots.length) {
      const ring = new THREE.Mesh(this.shape, this.glow);
      this.rings.push(ring);
      this.scene.add(ring);
    }
    this.rings.forEach((ring, i) => {
      ring.visible = i < spots.length;
      if (ring.visible) ring.position.set(spots[i].x, SIDEWALK_TOP + 0.02, spots[i].z);
    });
  }
}
