import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
import { glowsAtNight } from './atmosphere';

/**
 * A low-poly 1980s high-wing bush plane (#255): a cream fuselage with a stripe in the crew colour, glazed cabin and
 * cargo door, a strut-braced wing on top, a tail fin and tailplane, fat tundra tyres on the main gear and a
 * tailwheel, and a two-blade propeller that spins with the engine. The rig's origin is on the ground under the
 * main wheels, nose along +z.
 */
const mat = (color: number, roughness = 0.6, metalness = 0.2) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });

export function createPlaneRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor'>): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const L = spec.length;
  const span = spec.span ?? spec.width;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = mat(0xebe5d3, 0.5, 0.2);
  const accent = mat(v.accentColor, 0.45, 0.25);
  // the fuselage stripe and wingtips glow in the crew colour at night, so the plane reads on a dark sky (#261)
  const glow = glowsAtNight(new THREE.MeshStandardMaterial({ color: v.accentColor, emissive: v.accentColor, roughness: 0.4, flatShading: true }), 'emissiveIntensity', 0, 1.3);
  const trim = mat(0x2d323b, 0.6, 0.35);
  const glass = mat(0x2a3c4a, 0.15, 0.55);
  const tyre = mat(0x1c1c1e, 0.9);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // the fuselage: a boxy cabin that tapers to the tail
  const fuse = new THREE.BoxGeometry(1.3, 1.35, L * 0.62);
  add(fuse, skin, 0, 1.45, L * 0.12);
  const tail = new THREE.CylinderGeometry(0.22, 0.62, L * 0.42, 6);
  tail.rotateX(Math.PI / 2);
  add(tail, skin, 0, 1.62, -L * 0.3);
  // the engine cowling and spinner at the nose
  const cowl = new THREE.CylinderGeometry(0.62, 0.66, 0.9, 10);
  cowl.rotateX(Math.PI / 2);
  add(cowl, trim, 0, 1.45, L * 0.47);
  const spinner = new THREE.ConeGeometry(0.2, 0.42, 8);
  spinner.rotateX(Math.PI / 2);
  add(spinner, accent, 0, 1.45, L * 0.47 + 0.62);
  // the propeller: a pivot turned so the blade's local x runs fore and aft, which the rig spins like a wheel
  const propPivot = new THREE.Group();
  propPivot.position.set(0, 1.45, L * 0.47 + 0.5);
  propPivot.rotation.y = Math.PI / 2;
  body.add(propPivot);
  const blade = add(new THREE.BoxGeometry(0.05, 2.3, 0.16), trim, 0, 0, 0, propPivot);
  // the cabin glazing, the cargo door and the stripe
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.04, 0.5, 1.5), glass, s * 0.66, 1.78, L * 0.24);
    add(new THREE.BoxGeometry(0.04, 0.16, L * 0.9), glow, s * 0.66, 1.2, L * 0.02);
  }
  add(new THREE.BoxGeometry(0.05, 0.9, 1.2), trim, -0.67, 1.42, -L * 0.02); // cargo door outline (port)
  add(new THREE.BoxGeometry(1.1, 0.48, 0.05), glass, 0, 1.86, L * 0.41).rotation.x = -0.45; // windscreen
  // the high wing on top of the cabin, braced by struts to the fuselage
  add(new THREE.BoxGeometry(span, 0.16, 1.65), skin, 0, 2.2, L * 0.2);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(span * 0.18, 0.17, 1.66), glow, s * span * 0.41, 2.2, L * 0.2); // wingtip colour
    const strut = add(new THREE.BoxGeometry(0.06, 1.25, 0.12), trim, s * 1.7, 1.55, L * 0.2);
    strut.rotation.z = s * 0.95;
  }
  // the tail: fin, rudder stripe and tailplane
  const fin = add(new THREE.BoxGeometry(0.1, 1.3, 1.1), skin, 0, 2.3, -L * 0.46);
  fin.rotation.x = -0.15;
  add(new THREE.BoxGeometry(0.11, 0.25, 1.0), accent, 0, 2.7, -L * 0.47);
  add(new THREE.BoxGeometry(3.4, 0.1, 0.9), skin, 0, 1.72, -L * 0.46);
  // the main gear on sprung legs, and a tailwheel
  for (const s of [-1, 1]) {
    const leg = add(new THREE.BoxGeometry(0.08, 1.0, 0.1), trim, s * 0.85, 0.75, L * 0.27);
    leg.rotation.z = s * 0.45;
    const w = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10);
    w.rotateZ(Math.PI / 2);
    add(w, tyre, s * 1.05, 0.42, L * 0.27);
  }
  const tw = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8);
  tw.rotateZ(Math.PI / 2);
  add(tw, tyre, 0, 0.16, -L * 0.46);
  // nav lights on the wingtips (red to port, which is +x with the nose along +z) and a white tail light
  for (const [s, c] of [[1, 0xff3030], [-1, 0x30ff60]] as const) {
    add(new THREE.BoxGeometry(0.22, 0.2, 0.3), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3.2 }), s * span / 2, 2.2, L * 0.2);
  }
  add(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 2.4 }), 0, 2.98, -L * 0.5);
  // a landing light in the wing's leading edge that comes on at night
  add(new THREE.BoxGeometry(0.4, 0.1, 0.05), glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff6e0, flatShading: true }), 'emissiveIntensity', 0.2, 2.6),
    -1.6, 2.2, L * 0.2 + 0.84);

  const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.5 }));
  smokeMesh.visible = false;
  root.add(smokeMesh);
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  ramBumperMesh.visible = false;
  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 0.85, -L * 0.1);
  body.add(cargoAnchor);
  return {
    root, bodyGroup: body, frontWheelPivots: [], wheelMeshes: [blade], smokeMesh, trunkPivot: new THREE.Group(), rearDoors: [], ramBumperMesh,
    chassisMat: skin, cargoAnchor, cargoStyle: 'lid',
    exhaustLocal: new THREE.Vector3(0.5, 1.1, L * 0.4),
    rearWheelLocal: [new THREE.Vector3(-1.05, 0, L * 0.27), new THREE.Vector3(1.05, 0, L * 0.27)],
    holdMat: null,
  };
}
