import * as THREE from 'three';
import { FLAT_DROP, isFlat } from '../sim/flatTyres';
import type { VehicleState } from '../data/types';

/**
 * Burst tyres (#47): a wheel whose rubber is torn down to the rim, made from the vehicle's own wheel. It rides
 * `FLAT_DROP` lower (sprungBody.ts), so the bare rim is what meets the road.
 */
function shred(wheel: THREE.Object3D, radius: number): THREE.Object3D {
  const out = wheel.clone();
  out.updateMatrixWorld(true);
  const toWheel = out.matrixWorld.clone().invert();
  const tyres: THREE.Mesh[] = [];
  out.traverse((o) => { if (o instanceof THREE.Mesh && (o.userData.paint === 'tyre' || o.userData.paint === 'white')) tyres.push(o); });
  for (const tyre of tyres) {
    const local = toWheel.clone().multiply(tyre.matrixWorld), back = local.clone().invert();
    const source = tyre.geometry.index ? tyre.geometry.toNonIndexed() : tyre.geometry;
    const from = source.getAttribute('position');
    const spots = Array.from({ length: from.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(from, i).applyMatrix4(local));
    const rim = Math.min(...spots.map((p) => Math.hypot(p.y, p.z)));
    const kept: number[] = [], corners: number[] = [];
    for (let i = 0; i < spots.length; i += 3) {
      const three = spots.slice(i, i + 3);
      const turn = Math.floor(((Math.atan2(three.reduce((n, p) => n + p.y, 0), three.reduce((n, p) => n + p.z, 0)) / Math.PI) * 0.5 + 0.5) * 10);
      if (tyre.userData.paint === 'white' || turn % 5 === 2) continue; // gone altogether: you look at the rim there
      corners.push(i, i + 1, i + 2);
      for (const p of three) {
        const r = Math.hypot(p.y, p.z), a = Math.atan2(p.y, p.z);
        // what is left hangs in rags around the rim, squashed to where the rim rides; two flaps still stick out
        const flap = turn === 0 || turn === 6;
        const ragged = flap ? 0.95 : Math.max(0.25, (radius - FLAT_DROP - rim) / (radius - rim)) * (0.7 + 0.5 * Math.abs(Math.sin(a * 4.5 + 1)));
        const torn = rim * 0.93 + (r - rim * 0.93) * ragged;
        const splay = 1.16 + 0.14 * Math.sin(a * 7);
        kept.push(...new THREE.Vector3(p.x * splay, (p.y / (r || 1)) * torn, (p.z / (r || 1)) * torn).applyMatrix4(back).toArray());
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
    // its colours and the like go along: the paint is baked into them
    for (const [name, had] of Object.entries(source.attributes)) {
      if (name === 'position' || name === 'normal') continue;
      const values = corners.flatMap((i) => Array.from({ length: had.itemSize }, (_, k) => had.getComponent(i, k)));
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, had.itemSize));
    }
    geometry.computeVertexNormals();
    tyre.geometry = geometry;
  }
  return out;
}

/** Swaps wheels for shredded ones as they burst, and back when repaired. `finish` merges a wheel the way the rig merges its own. */
export function tyreSwapper(wheel: THREE.Object3D, radius: number, hubs: readonly THREE.Object3D[], finish: (wheel: THREE.Object3D) => void): (v: Pick<VehicleState, 'flats'>) => void {
  const whole = wheel.clone(); // before its own pieces are merged into one mesh
  let torn: THREE.Object3D | undefined;
  let shown = 0;
  return (v) => {
    const flats = v.flats ?? 0;
    if (flats === shown) return;
    shown = flats;
    if (!torn) {
      torn = shred(whole, radius);
      finish(torn);
    }
    hubs.forEach((hub, i) => {
      const flat = isFlat(v, i);
      for (const o of [...hub.children]) {
        if (o.userData.shredded) hub.remove(o);
        else o.visible = !flat;
        if (!flat || o.userData.shredded) continue;
        const rag = torn!.clone();
        rag.position.copy(o.position);
        rag.userData.shredded = true;
        hub.add(rag);
      }
    });
  };
}
