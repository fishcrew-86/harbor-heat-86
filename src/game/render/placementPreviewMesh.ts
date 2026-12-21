import * as THREE from 'three';
import type { ItemKind, PlacementPreviewState } from '../data/types';
import { placementSize } from '../data/placementSize';
import { createItemRig } from './entityMeshes';

/** Keep preview materials separate from the shared model templates. */
export class PlacementPreviewRenderer {
  public readonly root = new THREE.Group();
  private model?: THREE.Group;
  private readonly models = new Map<ItemKind, THREE.Group>();
  private readonly painted = new WeakSet<THREE.Mesh>();
  private wireMesh: THREE.LineSegments;
  private arrowMesh: THREE.Mesh;
  private ringMesh: THREE.Mesh;
  private fillMat: THREE.MeshBasicMaterial;
  private wireMat: THREE.LineBasicMaterial;
  private ringMat: THREE.MeshBasicMaterial;
  private lastKind: ItemKind | null = null;

  constructor(scene: THREE.Scene) {
    this.root.visible = false;
    this.fillMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.wireMat = new THREE.LineBasicMaterial({ color: 0x86efac });
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const boxGeo = new THREE.BoxGeometry(0.46, 0.28, 0.36);

    this.wireMesh = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), this.wireMat);

    // Small facing chevron on top/front so [R] rotation reads clearly
    const arrowGeo = new THREE.ConeGeometry(0.1, 0.24, 3);
    arrowGeo.rotateX(Math.PI / 2);
    this.arrowMesh = new THREE.Mesh(arrowGeo, this.fillMat);

    // 3 m radius Power Cooler range ring (scaled to rangeRadiusM when active; y=0.08 clears interior floor slab)
    const ringGeo = new THREE.RingGeometry(0.95, 1.0, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringMesh.position.y = 0.08;

    this.root.add(this.wireMesh, this.arrowMesh, this.ringMesh);
    scene.add(this.root);
  }

  public update(preview: PlacementPreviewState | null): void {
    if (!preview?.active) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    if (preview.kind !== this.lastKind) {
      this.lastKind = preview.kind;
      if (this.model) this.root.remove(this.model);
      this.model = this.models.get(preview.kind) ?? createItemRig({ kind: preview.kind }).root;
      this.models.set(preview.kind, this.model);
      this.root.add(this.model);
      const [w, h, d] = placementSize(preview.kind);
      const nextGeo = new THREE.BoxGeometry(w, .025, d);

      this.wireMesh.geometry.dispose();

      this.wireMesh.geometry = new THREE.EdgesGeometry(nextGeo);
      nextGeo.dispose();
      this.wireMesh.position.y = .045;
      this.arrowMesh.position.set(0, h + 0.12, d / 2 + 0.08);
    }

    // Baku rigs replace their fallback meshes once the GLB arrives.
    this.model?.traverse(part => {
      if (!(part instanceof THREE.Mesh)) return;
      if (!this.painted.has(part)) {
        this.painted.add(part);
        part.castShadow = false;
        part.material = new THREE.MeshBasicMaterial({ transparent: true, opacity: .64, depthWrite: false });
      }
      part.material.color.setHex(preview.valid ? 0x5affbc : 0xff5349);
    });
    this.root.position.set(preview.x, preview.y, preview.z);
    this.root.rotation.y = preview.yaw;

    const validColor = preview.valid ? 0x22c55e : 0xef4444;
    const edgeColor = preview.valid ? 0x86efac : 0xfca5a5;
    this.fillMat.color.setHex(validColor);
    this.wireMat.color.setHex(edgeColor);

    if (preview.rangeRadiusM && preview.rangeRadiusM > 0) {
      this.ringMesh.visible = true;
      this.ringMesh.scale.set(preview.rangeRadiusM, 1, preview.rangeRadiusM);
      this.ringMat.color.setHex(preview.valid ? 0x38bdf8 : 0xef4444);
    } else {
      this.ringMesh.visible = false;
    }
  }
}
