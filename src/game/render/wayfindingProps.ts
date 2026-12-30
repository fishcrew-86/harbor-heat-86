import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CityConfig } from '../data/types';
import { airDropBeacons, gasTotem, marshTrailGate, rodRacks, WAYFINDING_POST_ID, type WayfindingSpot } from '../data/wayfindingPosts';
import { glowsAtNight } from './atmosphere';
import { batchStaticMeshes, fillsLater } from './staticBatcher';
import { prewarmAsyncSubtree } from './shaderWarmup';
import airDropBeaconUrl from '../../assets/models/airDropBeacon.glb?url';
import gasTotemUrl from '../../assets/models/gasTotem.glb?url';
import atmKioskUrl from '../../assets/models/atmKiosk.glb?url';
import rodRackUrl from '../../assets/models/rodRack.glb?url';
import marshTrailGateUrl from '../../assets/models/marshTrailGate.glb?url';

const REPLACED_LABELS = new Set(['AIR DROP', 'SOUTH MARSH', 'ATM', 'GAS']);
const GLOW_MATERIALS: Record<string, { color: number; day: number; night: number }> = {
  amber_glow: { color: 0xffb336, day: 0.22, night: 1.0 },
  crt_glow: { color: 0x4ef59e, day: 0.35, night: 0.85 },
  atm_header_glow: { color: 0xdffbf4, day: 0.18, night: 0.65 },
  cream_glow: { color: 0xfff1cc, day: 0.12, night: 0.55 },
};

export function isReplacedByBakuWayfinding(label: string): boolean {
  return REPLACED_LABELS.has(label.trim().toUpperCase());
}

export function isReplacedWayfindingProp(propId: string): boolean {
  return propId === 'night_owl_atm' || propId.startsWith(WAYFINDING_POST_ID);
}

const loader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();

function loadTemplate(url: string): Promise<THREE.Group | null> {
  let cached = templateCache.get(url);
  if (!cached) {
    cached = loader
      .loadAsync(url)
      .then((gltf) => {
        applyMaterialTreatment(gltf.scene);
        batchStaticMeshes(gltf.scene, [], { singleCell: true });
        return gltf.scene;
      })
      .catch(() => null);
    templateCache.set(url, cached);
  }
  return cached;
}

function applyMaterialTreatment(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = mats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const copy = m.clone();
      copy.flatShading = true;
      const glow = GLOW_MATERIALS[copy.name];
      if (glow) {
        copy.emissive.setHex(glow.color);
        glowsAtNight(copy, 'emissiveIntensity', glow.day, glow.night);
      } else {
        copy.emissive.setHex(0x000000);
        copy.emissiveIntensity = 0;
      }
      copy.needsUpdate = true;
      return copy;
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
}

function mountModel(parent: THREE.Group, url: string, { x, z, baseY, yaw, scale }: WayfindingSpot): void {
  const anchor = new THREE.Group();
  anchor.scale.setScalar(scale);
  anchor.position.set(x, baseY, z);
  anchor.rotation.y = yaw;
  parent.add(fillsLater(anchor));
  void loadTemplate(url).then((template) => {
    if (!template) return;
    const instance = template.clone(true);
    anchor.add(instance);
    anchor.updateMatrixWorld(true);
    instance.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.matrixWorldAutoUpdate = false;
    });
    prewarmAsyncSubtree(instance);
  });
}

/**
 * Mounts handcrafted 1980s Baku 3D props replacing generic flat wayfinding billboards
 * (PR 2 of the Harbor City Sign Audit). Every placement is derived from city data (Rule 5).
 */
export function buildBakuWayfindingProps(city: CityConfig): THREE.Group {
  const group = new THREE.Group();
  group.name = 'baku_wayfinding_props';

  // 1. Air-drop beacons beside offshore island drop pads
  for (const spot of airDropBeacons(city)) mountModel(group, airDropBeaconUrl, spot);

  // 2. Retro roadside gas station price totem beside Marsh Road Gas canopy
  const totem = gasTotem(city);
  if (totem) mountModel(group, gasTotemUrl, totem);

  // 3. 1980s walk-up ATM kiosk replacing the plain grey Night Owl box
  const atmProp = city.props.find((p) => p.id === 'night_owl_atm');
  if (atmProp) {
    mountModel(group, atmKioskUrl, { id: atmProp.id, x: atmProp.x, z: atmProp.z, baseY: atmProp.baseY, yaw: 0, scale: 1 });
  }

  // 4. Weathered timber trailhead gate over the South Marsh dirt track, a foot on either side of it
  const gate = marshTrailGate(city);
  if (gate) mountModel(group, marshTrailGateUrl, gate);

  // 5. Racks of free loaner rods beside the fishing spots (#811)
  for (const rack of rodRacks(city)) mountModel(group, rodRackUrl, rack);

  return group;
}
