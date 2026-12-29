import * as THREE from 'three';
import type { SimSnapshot } from '../sim/simulation';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/** The arrow over the marked car of a getaway job (#810), until you get in */
export class GetawayMarker {
  private readonly arrow = new THREE.Group();

  constructor(scene: THREE.Scene) {
    const shape = new THREE.Shape([[-0.42, 0.5], [0, 0], [0.42, 0.5], [0.42, 0.78], [0, 0.28], [-0.42, 0.78]].map(([x, y]) => new THREE.Vector2(x, y)));
    const face = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false }).translate(0, 0, -0.07),
      new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    this.arrow.add(face);
    this.arrow.visible = false;
    scene.add(this.arrow);
  }

  update(snap: SimSnapshot, timeSec: number): void {
    const run = snap.getaway?.stage === 'pickup' ? snap.career.getaway?.run : undefined;
    const car = run && snap.vehicles.find((v) => v.id === run.carId);
    this.arrow.visible = Boolean(car);
    if (!car) return;
    const { x, y, z } = car.pos;
    this.arrow.position.set(x, y + VEHICLE_ARCHETYPES[car.archetype].height + 0.45 + 0.12 * Math.sin(timeSec * 3), z);
    // always its face to you
    this.arrow.rotation.y = Math.atan2(snap.localAgent.pos.x - x, snap.localAgent.pos.z - z);
  }
}
