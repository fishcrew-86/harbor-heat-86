import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { VehicleRig } from './entityMeshes';
import { crewPaint, mountVehicleModel, softLight } from './vehicleModels';

/** World-to-hull transform of each boat afloat, for the water shader; a free slot points far away */
const AFLOAT = 8;
const ashore = () => new THREE.Matrix4().makeTranslation(0, 1e4, 0);
const hulls = { value: Array.from({ length: AFLOAT }, ashore) };
const slots: (THREE.Object3D | null)[] = Array(AFLOAT).fill(null);

/** Leaves the sea out of every boat's cockpit and side decks, which dip below the waterline at speed and in turns (#306) */
export function keepCockpitsDry(water: THREE.Material): void {
  water.onBeforeCompile = (shader) => {
    shader.uniforms.uHulls = hulls;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSea;\nuniform mat4 uHulls[${AFLOAT}];`)
      .replace('void main() {', `void main() {
  for (int i = 0; i < ${AFLOAT}; i++) {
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
 * a foam wake grows with speed. The rig's origin is 0.22 m below the waterline.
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
  });

  // the wake: two foam streaks spreading from the stern corners in a V, and the prop wash between them, each
  // fading out behind the boat; sync stretches it with speed
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, d];
  const quads = [
    quad([-W * 0.48, 0, 0], [-W * 0.3, 0, 0], [-W * 1.9, 0, -1], [-W * 1.55, 0, -1]),
    quad([W * 0.3, 0, 0], [W * 0.48, 0, 0], [W * 1.55, 0, -1], [W * 1.9, 0, -1]),
    quad([-0.35, 0, 0], [0.35, 0, 0], [-0.8, 0, -0.7], [0.8, 0, -0.7]),
  ];
  const posArr: number[] = [];
  const uvArr: number[] = [];
  const idx: number[] = [];
  quads.forEach((q, k) => {
    q.forEach((p) => posArr.push(...p));
    uvArr.push(0, 0, 1, 0, 0, 1, 1, 1);
    const o = k * 4;
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  });
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  wakeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  wakeGeo.setIndex(idx);
  const foam = new THREE.MeshBasicMaterial({ map: foamTexture(), color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const wake = new THREE.Mesh(wakeGeo, foam);
  // the rig rides 0.22 m below the surface (the boat's draft), so the foam lies just above that
  wake.position.set(0, 0.36, -L / 2);
  wake.renderOrder = 3;
  wake.visible = false;
  // white water churned up right behind the transom
  const boil = new THREE.Mesh(new THREE.CircleGeometry(0.75, 10), new THREE.MeshBasicMaterial({ map: foamTexture(), color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  boil.rotation.x = -Math.PI / 2;
  boil.scale.set(1.3, 1.6, 1);
  boil.position.set(0, 0.37, -L / 2 - 0.7);
  boil.userData.foam = 'boil';
  boil.visible = false;
  root.add(boil);
  root.add(wake);

  const none = new THREE.Group();
  const smokeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555, transparent: true, opacity: 0.5 }));
  smokeMesh.visible = false;
  root.add(smokeMesh);
  const ramBumperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  ramBumperMesh.visible = false;
  const cargoAnchor = new THREE.Group();
  cargoAnchor.position.set(0, 0.36, -L * 0.42);
  body.add(cargoAnchor);
  return {
    root, bodyGroup: body, frontWheelPivots: [], wheelMeshes: [], smokeMesh, trunkPivot: none, rearDoors: [], ramBumperMesh,
    chassisMat: hullMat, cargoAnchor, cargoStyle: 'lid',
    exhaustLocal: new THREE.Vector3(0, 0.9, -L / 2 - 0.55),
    rearWheelLocal: [new THREE.Vector3(-W * 0.3, 0.05, -L / 2), new THREE.Vector3(W * 0.3, 0.05, -L / 2)],
    wake,
    animate: (s, t) => {
      if (slots[slot] === root) {
        body.updateWorldMatrix(true, false);
        hulls.value[slot].copy(body.matrixWorld).invert();
      }
      animate?.(s, t);
    },
  };
}

let foamTex: THREE.Texture | null = null;
/** white foam that fades out along the wake (v = 0 at the stern, 1 at its far end), with a little broken texture */
function foamTexture(): THREE.Texture | null {
  if (foamTex || typeof document === 'undefined') return foamTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 128; y++) {
    const a = Math.pow(1 - y / 128, 1.2);
    for (let x = 0; x < 32; x++) {
      const n = ((x * 73 + y * 151) % 17) / 17;
      g.fillStyle = `rgba(255,255,255,${(a * (0.6 + 0.4 * n)).toFixed(3)})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  foamTex = new THREE.CanvasTexture(c);
  return foamTex;
}
