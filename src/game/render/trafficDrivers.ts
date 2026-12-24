import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleArchetypeId } from '../data/types';
import { sitInCar } from './carCrew';
import { cabinMaterial, dashLit } from './crewMeshes';
import { createAgentRig, type VehicleRig } from './entityMeshes';
import { CABIN_RANGE, cabinGlass, wheelOf } from './roadVehicles';
import type { TrafficCabin } from './trafficMeshes';

/** Jacket and shirt of the people who drive around town, pale so they stand out from the seats behind tinted glass */
const WARDROBE = [[0xf0e2c0, 0x1f2a44], [0x7fd1c7, 0x1f2a44], [0x9fc5f0, 0x2c7a78], [0xf4d35e, 0xffffff], [0xe8e8f0, 0x1f2a44], [0xf2a07a, 0x1f2a44]] as const;
let clothes: THREE.Material | undefined, glass: THREE.Material | undefined;

/** Someone at the wheel of a `kind`, frozen into one painted mesh in the car's own space */
function seatedDriver(kind: VehicleArchetypeId, model: THREE.Group, [jacket, shirt]: (typeof WARDROBE)[number]): THREE.BufferGeometry {
  const rig = createAgentRig(jacket, shirt);
  const bodyGroup = new THREE.Group();
  const wheel = model.getObjectByName('steer');
  sitInCar(rig, { bodyGroup, steering: () => wheel && wheelOf(kind, wheel) } as unknown as VehicleRig, kind, 'driver', false);
  rig.root.updateMatrixWorld(true);
  const pieces: THREE.BufferGeometry[] = [];
  rig.root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const piece: THREE.BufferGeometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const key of Object.keys(piece.attributes)) if (key !== 'position' && key !== 'normal') piece.deleteAttribute(key);
    const { r, g, b } = (o.material as THREE.MeshStandardMaterial).color;
    piece.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: piece.attributes.position.count * 3 }, (_, i) => [r, g, b][i % 3]), 3));
    pieces.push(piece.applyMatrix4(o.matrixWorld));
  });
  return mergeGeometries(pieces);
}

/** What shows inside a traffic car that is close enough to look into (#238) */
export const trafficCabin: TrafficCabin = {
  range: CABIN_RANGE,
  drivers: (kind, model) => WARDROBE.map((outfit) => seatedDriver(kind, model, outfit)),
  driverMaterial: () => (clothes ??= dashLit(0.16, 0.25)),
  material: cabinMaterial,
  // duller than the players' cars, or every passing windscreen would flash in the sun
  glass: () => (glass ??= Object.assign(cabinGlass().clone(), { roughness: 0.5, metalness: 0.1 })),
};
