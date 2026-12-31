import * as THREE from 'three';
import type { BuildingDef } from '../data/types';

/**
 * Automatic interior distance culling.
 *
 * Hand-dressed heist and storefront buildings hold thousands of small interior props, plaques,
 * and partitions that are completely hidden behind solid exterior walls from across town. Moving
 * strictly inner static meshes into a per-building `interior-detail` group lets us batch them
 * independently and skip drawing them when the camera is far outside the building.
 */

export interface InteriorCullVolume {
  id: string;
  group: THREE.Group;
  box: THREE.Box3;
  /** Things in the room that move, so they stay out of `group`, but are shown and hidden with it */
  movers: THREE.Object3D[];
}

function hasProtectedUserData(obj: THREE.Object3D): boolean {
  return Boolean(obj.userData?.secretDoor || obj.userData?.shopGlass);
}

/**
 * Extract static interior meshes strictly inside a building's shell into a cullable child group.
 * Starts at child index `shellChildCount` so outer walls, floor slab, bay signs, and exterior neon
 * always stay visible. Lights, hidden objects, `secretDoor`, and `shopGlass` are left untouched.
 */
export function extractInteriorDetails(
  buildingGroup: THREE.Group,
  b: BuildingDef,
  shellChildCount: number,
  minMeshCount = 8,
): InteriorCullVolume | null {
  const intr = b.interior;
  if (!intr || intr.role === 'quick_stop' || intr.role === 'hangar') return null;

  buildingGroup.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(buildingGroup.matrixWorld).invert();
  const toLocal = new THREE.Matrix4();
  const localBox = new THREE.Box3();
  const t = intr.wallThickness;
  const minX = -b.width * 0.5 + t + 0.04;
  const maxX = b.width * 0.5 - t - 0.04;
  const minZ = -b.depth * 0.5 + t + 0.04;
  const maxZ = b.depth * 0.5 - t - 0.04;
  const minY = 0.02;
  const maxY = b.height - 0.35;

  const candidates: THREE.Mesh[] = [];
  const movers: THREE.Object3D[] = [];
  const visit = (obj: THREE.Object3D): void => {
    if (obj.userData?.secretDoor) movers.push(obj);
    if (!obj.visible || hasProtectedUserData(obj)) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) {
        return;
      }
      if (!mesh.geometry) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox) return;
      toLocal.multiplyMatrices(inv, mesh.matrixWorld);
      localBox.copy(mesh.geometry.boundingBox).applyMatrix4(toLocal);
      if (
        localBox.min.x >= minX &&
        localBox.max.x <= maxX &&
        localBox.min.z >= minZ &&
        localBox.max.z <= maxZ &&
        localBox.min.y >= minY &&
        localBox.max.y <= maxY
      ) {
        candidates.push(mesh);
      }
      // Also inspect children in case a mesh nests sub-meshes (though uncommon in interiors)
      for (const child of obj.children) visit(child);
      return;
    }
    for (const child of obj.children) visit(child);
  };

  for (let i = shellChildCount; i < buildingGroup.children.length; i++) {
    visit(buildingGroup.children[i]);
  }

  if (candidates.length < minMeshCount) return null;

  const detail = new THREE.Group();
  detail.name = `interior-detail:${b.id}`;
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();

  for (const mesh of candidates) {
    // Only detach leaf meshes cleanly so nested transforms don't shift children left behind.
    if (mesh.children.length > 0) continue;
    toLocal.multiplyMatrices(inv, mesh.matrixWorld);
    toLocal.decompose(pos, quat, scl);
    mesh.removeFromParent();
    mesh.position.copy(pos);
    mesh.quaternion.copy(quat);
    mesh.scale.copy(scl);
    detail.add(mesh);
  }

  if (detail.children.length < minMeshCount) {
    // Put them back if filtering nested meshes dropped below threshold
    for (const mesh of [...detail.children]) {
      buildingGroup.add(mesh);
    }
    return null;
  }

  buildingGroup.add(detail);
  const box = new THREE.Box3(
    new THREE.Vector3(b.x - b.width * 0.5, b.baseY, b.z - b.depth * 0.5),
    new THREE.Vector3(b.x + b.width * 0.5, b.baseY + b.height, b.z + b.depth * 0.5),
  );
  return { id: b.id, group: detail, box, movers };
}

/** Toggle visibility of each interior detail group by distance to its building AABB with hysteresis. */
export function updateInteriorVisibility(
  volumes: readonly InteriorCullVolume[],
  cameraPos: THREE.Vector3,
  maxDistance: number,
  hysteresis = 8,
): void {
  const hideDist = maxDistance + hysteresis;
  for (const v of volumes) {
    const d = v.box.distanceToPoint(cameraPos);
    if (v.group.visible) {
      if (d > hideDist) v.group.visible = false;
    } else if (d <= maxDistance) {
      v.group.visible = true;
    }
    for (const m of v.movers) m.visible = v.group.visible;
  }
}

type Spot = { x: number; y: number; z: number };
const holds = ({ box: { min, max } }: InteriorCullVolume, pos: Spot): boolean =>
  pos.x > min.x && pos.x < max.x && pos.z > min.z && pos.z < max.z && pos.y > min.y - 0.5 && pos.y < max.y - 0.5; // not on its roof

/** Whether `pos` is in a room whose contents are hidden for being far off, so whoever stands there can be too */
export function inHiddenInterior(volumes: readonly InteriorCullVolume[], pos: Spot): boolean {
  return volumes.some((v) => !v.group.visible && holds(v, pos));
}

/** How far outside a building its own shade still leaves somebody's shadow inside worth drawing */
export const INDOOR_SHADOW_RANGE = 25;
/** Whether `pos` is indoors, seen from across the street or further: the building's shadow covers theirs */
export function shadedIndoors(volumes: readonly InteriorCullVolume[], pos: Spot, cameraPos: THREE.Vector3): boolean {
  return volumes.some((v) => holds(v, pos) && v.box.distanceToPoint(cameraPos) > INDOOR_SHADOW_RANGE);
}

const shadeless = new WeakMap<THREE.Object3D, THREE.Object3D[]>();
/** Turns off the shadows of all they are made of and carry, and back on again just as they were */
export function castShadows(person: THREE.Object3D, on: boolean): void {
  const off = shadeless.get(person);
  if (on === !off) return;
  if (off) {
    for (const o of off) o.castShadow = true;
    shadeless.delete(person);
    return;
  }
  const casting: THREE.Object3D[] = [];
  person.traverse((o) => { if (o.castShadow) casting.push(o); });
  for (const o of casting) o.castShadow = false;
  shadeless.set(person, casting);
}
