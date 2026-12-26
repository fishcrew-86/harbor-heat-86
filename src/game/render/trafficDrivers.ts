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
    const { color: all, vertexColors } = o.material as THREE.MeshStandardMaterial;
    const own = vertexColors ? piece.getAttribute('color') : undefined;
    for (const key of Object.keys(piece.attributes)) if (key !== 'position' && key !== 'normal') piece.deleteAttribute(key);
    const rgb = new Float32Array(piece.attributes.position.count * 3);
    for (let i = 0; i < rgb.length / 3; i++) {
      // the art models carry their finish in the red (finishMark), which this cloth can't read
      rgb.set(own ? [(own.getX(i) % 2) * all.r, own.getY(i) * all.g, own.getZ(i) * all.b] : [all.r, all.g, all.b], i * 3);
    }
    piece.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    pieces.push(piece.applyMatrix4(o.matrixWorld));
  });
  return mergeGeometries(pieces);
}

/** One driver in every outfit. They have the same build and sit the same, so they share one body and only their colours are kept apart. */
function seatedDrivers(kind: VehicleArchetypeId, model: THREE.Group): THREE.BufferGeometry[] {
  const [first, ...others] = WARDROBE.map((outfit) => seatedDriver(kind, model, outfit));
  for (const { attributes } of others) Object.assign(attributes, { position: first.attributes.position, normal: first.attributes.normal });
  return [first, ...others];
}

/** What shows inside a traffic car that is close enough to look into (#238) */
export const trafficCabin: TrafficCabin = {
  range: CABIN_RANGE,
  drivers: seatedDrivers,
  driverMaterial: () => (clothes ??= dashLit(0.16, 0.25)),
  material: cabinMaterial,
  // duller than the players' cars, or every passing windscreen would flash in the sun
  glass: () => (glass ??= Object.assign(cabinGlass().clone(), { roughness: 0.5, metalness: 0.1 })),
};
