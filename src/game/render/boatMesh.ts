import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { createBoatWake } from './boatWake';
import type { VehicleRig } from './entityMeshes';
import { CRAFT_FAR, createFarCar } from './farCar';
import { crewPaint, mountVehicleModel, softLight } from './vehicleModels';

/** World-to-hull transform of each boat afloat, for the water shader; a free slot points far away */
const AFLOAT = 8;
const ashore = () => new THREE.Matrix4().makeTranslation(0, 1e4, 0);
const hulls = { value: Array.from({ length: AFLOAT }, ashore) };
const slots: (THREE.Object3D | null)[] = Array(AFLOAT).fill(null);

/** Leaves the sea out of every boat's cockpit and side decks, which dip below the waterline at speed and in turns (#306) */
export function keepCockpitsDry(water: THREE.Material, tunnels: readonly { x: number; z: number; width: number; depth: number }[] = []): void {
  // the sea is one sheet under the whole map, and a tunnel runs right through it (#643)
  const n = (v: number) => v.toFixed(3);
  const dry = tunnels.map((t) => `  if (abs(vSea.x - ${n(t.x)}) < ${n(t.width / 2)} && abs(vSea.z - ${n(t.z)}) < ${n(t.depth / 2)}) discard;\n`).join('');
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uHulls = hulls;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSea;\nuniform mat4 uHulls[${AFLOAT}];`)
      .replace('void main() {', `void main() {
${dry}  for (int i = 0; i < ${AFLOAT}; i++) {
    vec3 p = (uHulls[i] * vec4(vSea, 1.0)).xyz; // in the hull, whose sides flare from 0.95 m out at the chine to 1.04 at the deck
    if (abs(p.x) < 0.94 + 0.17 * min(p.y, 0.6) && p.y > 0.0 && p.y < 1.0 && p.z > -3.08 && p.z < 1.0) discard;
  }`);
  };
}

/** The steering wheel turns about its column, which leans back towards the pilot */
const COLUMN = new THREE.Vector3(0, -Math.sin(0.9), Math.cos(0.9));
let helmPaints: Record<'dash' | 'wheel', Record<string, THREE.Material>> | undefined;
/** The pilot sits right behind these, so the wheel and dials stay readable at night and don't glare in the sun */
const helmPaint = () => (helmPaints ??= {
  dash: { teak: softLight(0x9a7350, 0.14), mark: softLight(0xc23a2e, 0.7) },
  wheel: { trim: softLight(0x3d434d, 0.45), chrome: softLight(0xaab2bb, 0.3) },
});

/**
 * A low-poly 1980s speedboat (#233), modelled in Blender (#306): a white deep-V hull with stripes in the crew colour,
 * a cockpit behind a wraparound windscreen, and an outboard motor. The steering wheel and outboard follow the helm, and
 * white water follows it (boatWake.ts). The rig's origin is 0.22 m below the waterline.
 */
export function createBoatRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor'>): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  const L = spec.length;
  const W = spec.width;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.45, metalness: 0.15, flatShading: true });
  const slot = slots.indexOf(null);
  if (slot >= 0) {
    slots[slot] = root;
    root.addEventListener('removed', () => {
      slots[slot] = null;
      hulls.value[slot] = ashore();
    });
  }
  let animate: VehicleRig['animate'];
  const rig: Pick<VehicleRig, 'far'> = {}; // filled in once the model has loaded
  mountVehicleModel('boat', root, body, { ...crewPaint(hullMat, v.accentColor, 1.2), ...helmPaint().dash }, [W, 0.6, L], (part) => {
    const [helm, outboard, screw] = ['helm', 'outboard', 'screw'].map(part);
    helm.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = helmPaint().wheel[o.userData.paint] ?? o.material;
    });
    outboard.attach(screw); // the screw swings with the motor
    animate = (s) => {
      const steer = THREE.MathUtils.clamp(s.steerAngle, -1, 1);
      helm.quaternion.setFromAxisAngle(COLUMN, steer * 1.6);
      outboard.rotation.y = steer * 0.45;
      screw.rotation.z = s.wheelSpin;
    };
    rig.far = createFarCar(root, body, part('body').parent, [helm, outboard], hullMat, CRAFT_FAR);
  }, ['helm', 'outboard', 'screw']);

  const wake = createBoatWake(L, W);
  root.add(wake.group);

  const none = new THREE.Group();
  const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.5 }));
  smokeMesh.visible = false;
  root.add(smokeMesh);
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  ramBumperMesh.visible = false;
  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 0.36, -L * 0.42);
  body.add(cargoAnchor);
  return Object.assign(rig, {
    root, bodyGroup: body, frontWheelPivots: [], wheelMeshes: [], smokeMesh, trunkPivot: none, rearDoors: [], ramBumperMesh,
    chassisMat: hullMat, cargoAnchor, cargoStyle: 'lid' as const,
    exhaustLocal: new THREE.Vector3(0, 0.9, -L / 2 - 0.55),
    rearWheelLocal: [new THREE.Vector3(-W * 0.3, 0.05, -L / 2), new THREE.Vector3(W * 0.3, 0.05, -L / 2)],
    animate: (s: VehicleState, t: number) => {
      if (slots[slot] === root) {
        body.updateWorldMatrix(true, false);
        hulls.value[slot].copy(body.matrixWorld).invert();
      }
      animate?.(s, t);
      wake.update(s, t);
    },
  });
}
