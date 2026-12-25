import * as THREE from 'three';

/**
 * Draws many small meshes that share a surface with one call for the lot, though each can still move or be hidden on
 * its own. The browser spends about as long on a call for one pane of glass as on one for a whole street (#554).
 */
export class DrawnTogether {
  private readonly batch: THREE.BatchedMesh;
  private readonly shown: boolean[] = [];
  private readonly ids: number[] = [];

  /** `corners` and `indices` are the totals of the different geometries that will be added */
  constructor(parent: THREE.Object3D, material: THREE.Material, count: number, geometries: Iterable<THREE.BufferGeometry>, look: { castShadow?: boolean; receiveShadow?: boolean; renderOrder?: number } = {}) {
    const different = [...new Set(geometries)];
    const corners = different.reduce((n, g) => n + g.attributes.position.count, 0);
    const indices = different.reduce((n, g) => n + (g.index?.count ?? 0), 0);
    this.batch = new THREE.BatchedMesh(count, corners, indices, material);
    this.batch.name = 'drawn-together';
    this.batch.sortObjects = false;
    this.batch.frustumCulled = false; // it checks each of its meshes instead
    this.batch.castShadow = !!look.castShadow;
    this.batch.receiveShadow = !!look.receiveShadow;
    this.batch.renderOrder = look.renderOrder ?? 0;
    for (const g of different) this.shapes.set(g, this.batch.addGeometry(g));
    parent.add(this.batch);
  }
  private readonly shapes = new Map<THREE.BufferGeometry, number>();

  /** Adds one, placed relative to the parent. Returns its number. */
  add(geometry: THREE.BufferGeometry, at: THREE.Matrix4): number {
    const id = this.batch.addInstance(this.shapes.get(geometry)!);
    this.batch.setMatrixAt(id, at);
    this.ids.push(id);
    return this.shown.push(true) - 1;
  }
  move(i: number, at: THREE.Matrix4): void {
    this.batch.setMatrixAt(this.ids[i], at);
  }
  show(i: number, on: boolean): void {
    if (this.shown[i] === on) return;
    this.shown[i] = on;
    this.batch.setVisibleAt(this.ids[i], on);
  }
  dispose(): void {
    this.batch.removeFromParent();
    this.batch.dispose();
  }
}
