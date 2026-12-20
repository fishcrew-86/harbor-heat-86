import { ESSENTIALS, isEssential } from '../data/essentials';
import * as THREE from 'three';
import { isPrinter, PRINTER_SIZE } from '../data/itemConfig';
import type { ItemKind, PlacementPreviewState } from '../data/types';

function ghostSizeForKind(kind: ItemKind): [number, number, number] {
  if (isEssential(kind)) return ESSENTIALS[kind].size;
  if (isPrinter(kind)) return PRINTER_SIZE[kind];
  switch (kind) {
    case 'fleet_screen': return [1.36, 1.98, .97];
    case 'laptop': return [1.9, 1.54, 1.6];
    case 'tool_locker': return [0.9, 1.65, 0.55];
    case 'power_cooler': return [0.58, 0.72, 0.46];
    case 'vault_duffel': return [0.64, 0.34, 0.34];
    case 'freight_pallet': return [1.1, 0.56, 0.9];
    case 'cyber_stash': return [0.46, 0.28, 0.36];
    default: return [0.44, 0.34, 0.36];
  }
}

/**
 * 3D ghost preview for Hideout Placement Mode (#220, ADR-022):
 * translucent green (valid) / red (blocked) item silhouette, crisp wireframe outline,
 * facing chevron, and an optional 3 m floor range ring for Power Coolers.
 */
export class PlacementPreviewRenderer {
  public readonly root = new THREE.Group();
  private boxMesh: THREE.Mesh;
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
    this.boxMesh = new THREE.Mesh(boxGeo, this.fillMat);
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

    this.root.add(this.boxMesh, this.wireMesh, this.arrowMesh, this.ringMesh);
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
      const [w, h, d] = ghostSizeForKind(preview.kind);
      const nextGeo = new THREE.BoxGeometry(w, h, d);
      this.boxMesh.geometry.dispose();
      this.wireMesh.geometry.dispose();
      this.boxMesh.geometry = nextGeo;
      this.wireMesh.geometry = new THREE.EdgesGeometry(nextGeo);
      this.boxMesh.position.y = h / 2;
      this.wireMesh.position.y = h / 2;
      this.arrowMesh.position.set(0, h + 0.12, d / 2 + 0.08);
    }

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
