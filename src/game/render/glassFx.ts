import * as THREE from 'three';
import { playGameSfx } from '../audio/sfxPlayer';
import type { ShopGlass } from '../sim/shopGlass';
import type { Vec3 } from '../data/types';

export class GlassFx {
  readonly panes: THREE.Object3D[] = [];
  private readonly bursts = new Map<string, number>();
  private readonly chip = new THREE.Object3D();
  private readonly shards = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0xbcecff }), 384);

  constructor(scene: THREE.Scene, root: THREE.Object3D) {
    this.register(root);
    this.shards.frustumCulled = false;
    this.shards.count = 0;
    scene.add(this.shards);
  }

  register(root: THREE.Object3D) {
    root.traverse(o => { if (o.userData.shopGlass) this.panes.push(o); });
  }

  update(glass: ShopGlass, time: number, listener: Vec3) {
    const mesh = this.shards, chip = this.chip;
    let count = 0, volume = 0;
    for (const [id, p] of glass.broken) {
      if (!this.bursts.has(id)) {
        this.bursts.set(id, glass.historical.has(id) ? -Infinity : time);
        for (const pane of this.panes) if (pane.userData.shopGlass === id) pane.visible = false;
        if (glass.historical.has(id)) continue;
        const distance = Math.hypot(p.x-listener.x, p.z-listener.z, p.y-listener.y);
        if (distance < 40) volume = Math.max(volume, (1-distance/40)**2);
      }
      const t = time-this.bursts.get(id)!;
      if (t > 1.15) continue;
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      for (let i=0; i<48 && count<mesh.instanceMatrix.count; i++) {
        const along = ((i*17%48)/48-0.5)*p.width + Math.sin(i*4)*t;
        const out = 0.09 + (0.45+i%9*0.27)*t;
        const floor = p.y-p.height/2-0.3;
        const y = p.y+((i*31%47)/47-0.5)*p.height + (i%8)*0.34*t - 4.9*t*t;
        if (y < floor) continue;
        chip.position.set(p.x+c*along+s*out, y, p.z-s*along+c*out);
        chip.rotation.set(i+t*9, i*2+t*13, 4*i+t*5);
        chip.scale.set(0.04+i%4*0.015, 0.07+i%7*0.025, 0.009);
        chip.updateMatrix();
        mesh.setMatrixAt(count++, chip.matrix);
      }
    }
    // Both leaves can break on the same impact.
    if (volume) playGameSfx('shop_glass', volume);
    mesh.count = count;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.shards.geometry.dispose();
    this.shards.material.dispose();
    this.shards.dispose();
  }
}
