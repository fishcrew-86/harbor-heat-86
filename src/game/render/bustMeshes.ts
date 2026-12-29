import * as THREE from 'three';
import type { WaitingCab } from '../sim/quickCab';
import { createVehicleRig, type ItemRig, type VehicleRig } from './entityMeshes';
import { catchesLamps } from './lampLight';

/** What an arrest leaves in the world (#804): the duffel with your goods, and the cab waiting at the kerb. */

const paint = (color: number, glow = 0): THREE.MeshStandardMaterial =>
  catchesLamps(new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, emissive: color, emissiveIntensity: glow }));

/** The bag stands on the ground: loose items rest this far above it */
const REST = 0.14;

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
  const canvas = paint(0x3d5a94, 0.12), trim = paint(0x1b2030), tape = paint(0xffd21f, 0.35), tag = paint(0xf6f1e3, 0.25);
  const body = add(new THREE.CapsuleGeometry(0.21, 0.5, 4, 10), canvas, 0, 0.19, 0, 0, Math.PI / 2);
  body.scale.set(0.92, 1, 1.08);
  for (const x of [-0.3, 0.3]) add(new THREE.CylinderGeometry(0.2, 0.2, 0.035, 12), trim, x, 0.19, 0, 0, Math.PI / 2).scale.set(1, 1, 1.1);
  add(new THREE.BoxGeometry(0.56, 0.02, 0.035), trim, 0, 0.385, 0); // zip
  for (const x of [-0.12, 0.12]) add(new THREE.CylinderGeometry(0.214, 0.214, 0.06, 12), tape, x, 0.19, 0, 0, Math.PI / 2).scale.set(0.95, 1, 1.09);
  for (const z of [-0.1, 0.1]) add(new THREE.TorusGeometry(0.13, 0.016, 5, 10, Math.PI), trim, 0, 0.36, z, z * 3);
  add(new THREE.BoxGeometry(0.15, 0.1, 0.012), tag, 0.02, 0.17, 0.25, -0.12, 0.12);
  add(new THREE.BoxGeometry(0.11, 0.018, 0.014), paint(0xc43a2f), 0.02, 0.185, 0.252, -0.12, 0.12);
  return { root, bounds: new THREE.Box3(new THREE.Vector3(-0.46, -REST, -0.24), new THREE.Vector3(0.46, 0.36, 0.26)) };
}

function signFace(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 40;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff3c4';
  g.fillRect(0, 0, 128, 40);
  g.fillStyle = '#16130c';
  g.font = '900 32px Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('TAXI', 64, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Yellow sedan, lit roof sign and a chequered stripe. Only you see it: every arrest has its own cab. */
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
    const box = new THREE.Box3().setFromObject(rig.bodyGroup);
    const face = new THREE.MeshStandardMaterial({ map: signFace(), emissive: 0xffe9a0, emissiveMap: signFace(), emissiveIntensity: 0.9 });
    const cap = new THREE.MeshStandardMaterial({ color: 0x17181c });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.2, 0.22), [cap, cap, cap, cap, face, face]);
    sign.position.set(0, Math.min(box.max.y, 1.75) + 0.08, -0.15);
    rig.bodyGroup.add(sign);
    this.scene.add(rig.root);
    return rig;
  }
}
