import * as THREE from 'three';
import type { SimSnapshot } from '../sim/simulation';
import { createAgentRig, type VehicleRig } from './entityMeshes';

function taxiPanel(checks: boolean) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffca28';
  ctx.fillRect(0, 0, 256, 80);
  ctx.fillStyle = '#161622';
  if (checks) {
    for (let i = 0; i < 16; i++) ctx.fillRect(i * 16, i % 2 * 40, 16, 40);
  } else {
    ctx.font = '900 74px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('TAXI', 128, 67);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

/** The roof sign and chequered stripes that make a sedan a cab: your own on a shift, and the one after an arrest (#804) */
export class CabKit {
  readonly root = new THREE.Group();
  readonly sign = taxiPanel(false);
  private readonly checks = taxiPanel(true);
  private readonly stripes: THREE.Mesh[] = [];
  private readonly lamp = new THREE.Group();

  constructor() {
    this.root.add(this.lamp);
    this.lamp.add(new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.27, 0.3), new THREE.MeshStandardMaterial({ color: 0xffb900 })));
    for (const side of [-1, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.26), this.sign);
      face.rotation.y = side < 0 ? Math.PI : 0;
      face.position.z = side * 0.151;
      this.lamp.add(face);
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 0.23), this.checks);
      stripe.rotation.y = side * Math.PI / 2;
      this.stripes.push(stripe);
      this.root.add(stripe);
    }
  }

  fit(rig: VehicleRig): void {
    rig.bodyGroup.add(this.root);
    const [x, y] = rig.side ?? [0.97, 0.67];
    this.lamp.position.set(0, (rig.roof ?? 1.42) + 0.12, -0.35);
    this.stripes.forEach((stripe, i) => stripe.position.set((i ? 1 : -1) * (x + 0.02), y + 0.12, 0));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.sign.map?.dispose();
    this.checks.map?.dispose();
  }
}

/** A single local shift owns the removable cab kit and the passenger at its pinned stand. */
export class TaxiMeshes {
  /** Who waves at the stand: a VIP wears a dark suit */
  readonly traveler = createAgentRig(0xffb322, 0x167777);
  readonly vip = createAgentRig(0x1b1d2b, 0x14151f);
  private kit = new CabKit();

  constructor() {
    for (const rig of [this.traveler, this.vip]) {
      rig.root.visible = false;
      rig.maskMesh.visible = false;
    }
  }

  update(s: SimSnapshot, rigs: Map<string, VehicleRig>, time: number) {
    const fare = s.taxi;
    const rig = fare && rigs.get(fare.carId);
    const v = s.localVehicle;
    const vip = fare?.mode === 'vip', person = vip ? this.vip : this.traveler;
    this.traveler.root.visible = this.vip.root.visible = false;
    if (!fare || !rig || !v || v.id !== fare.carId) {
      this.kit.root.removeFromParent();
      return;
    }
    // a VIP rides in a private car: no sign on the roof, no checks down the side
    if (vip) this.kit.root.removeFromParent();
    else if (this.kit.root.parent !== rig.bodyGroup) this.kit.fit(rig);
    const occupied = s.career.activeFreightJob?.pickedUp;
    this.kit.sign.color.setHex(occupied ? 0x998877 : 0xffffff);
    if (occupied) return;
    const n = fare.pickup;
    person.root.visible = true;
    person.root.position.set(n.x, n.baseY, n.z);
    person.root.rotation.y = Math.atan2(v.pos.x - n.x, v.pos.z - n.z);
    person.leftArm.rotation.z = 2.65 + 0.34 * Math.sin(time * 5);
    person.rightArm.rotation.z = -0.1;
  }

  dispose() {
    this.kit.dispose();
    for (const root of [this.kit.root, this.traveler.root, this.vip.root]) root.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
}
