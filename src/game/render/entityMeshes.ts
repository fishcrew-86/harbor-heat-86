import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { HELM_SEAT } from '../data/roadLayout';
import { movingRig } from './movingMesh';
import { createLockedCrateRig, isLockedCrateMesh } from './lockedCrateMesh';
import { createCooler } from './coolerMesh';
import { createBatteryBank, createCyberBench, createVentFilter } from './powerGearMesh';
import { createJewelryBag } from './storeHeistFx';
import type { PrizeId } from '../sim/lockedCrates';
import { createPrizeRig, prizeShown } from './prizeModels';
import { createSeizedDuffel } from './bustMeshes';
import { createArtItem, type FreightCargo } from './itemMeshes';
import { createGuidebook } from './guidebookMesh';
import { createLaptop } from './laptopMesh';
import { createEssential } from './essentialMesh';
import { isEssential } from '../data/essentials';
import * as THREE from 'three';
import { wearServiceVest } from './serviceVest';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { batchStaticMeshes } from './staticBatcher';
import { isGun } from '../data/gunConfig';
import { isPrinter } from '../data/itemConfig';
import { poseLockPick } from './lockPickPose';
import { poseMaskUp } from './maskPose';
import { LIGHT_ITEM, PALLET_HOLD, bulkHold, poseTorso, stridePhase, walkBob, walkPose, wristsAt, STRAP, STAND, FIST_ON_HIP, ARM_SWING_SEC, easeStance, plantedFoot, stepRound, type BulkHold, type Feet, type Hands, type Stance } from './crewPose';
import { createGunModel, gunModelKind, type GunModel } from './gunMeshes';
import { createFleetScreen } from './fleetScreenMesh';
import { createCorkboard } from './corkboardMesh';
import { createKeyRack } from './keyRackMesh';
import { dressNpc } from './npcMeshes';
import { createLocker } from './lockerMesh';
import { createRatPen, type RatPenModel } from './ratPenMesh';
import { createParcel } from './deadDrop';
import { isParcel } from '../sim/storeParcel';
import { createPrinterModel, type PrinterModel } from './printerMeshes';
import { PLAYER_CREW_COLORS } from '../data/itemConfig';
import type { Vec3, AgentState, ItemEntity, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import type { RoadLayout } from '../data/roadLayout';
import type { PeerStatePacket } from '../net/roomSync';
import { glowsAtNight } from './atmosphere';
import { createBoatRig } from './boatMesh';
import { createGarbageTruckRig } from './garbageTruckMesh';
import { createPlaneRig } from './planeMesh';
import type { FarCar } from './farCar';
import { createRoadRig } from './roadVehicles';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  /** All four wheels, tilted with the body; pivots in the order of `VehicleState.wheelTravel` */
  sprungWheels?: { group: THREE.Group; pivots: THREE.Group[]; restY: number };
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Object3D[];
  smokeMesh: THREE.Object3D;
  /** Moves the smoke of a damaged engine, when the vehicle has its own column of it (#771) */
  smoke?: (v: VehicleState, elapsed: number) => void;
  trunkPivot: THREE.Group;
  /** The 4x4's rear window, which is out of the way while its tailgate is down */
  hatch?: THREE.Object3D;
  /** Van / box-truck barn doors (hinged at the rear corners); `userData.openYaw` is their fully open swing. */
  rearDoors: THREE.Group[];
  ramBumperMesh: THREE.Mesh;
  sirenBarL?: THREE.MeshStandardMaterial;
  sirenBarR?: THREE.MeshStandardMaterial;
  chassisMat: THREE.MeshStandardMaterial;
  /**
   * Rear-bottom-centre of the cargo space (child of bodyGroup, +Z = forward into the hold). Trunk cargo is
   * drawn from here: in a van/truck doorway behind the barn doors, or just under a car's trunk lid.
   */
  cargoAnchor: THREE.Group;
  cargoStyle: RoadLayout['cargoStyle'];
  /** Tailpipe tip and rear tyre contact points in vehicle-local space (for exhaust / dust particles). */
  exhaustLocal: THREE.Vector3;
  rearWheelLocal: THREE.Vector3[];
  /** Seen from the driver's seat, or not */
  setInside?: (inside: boolean) => void;
  /** Where a road vehicle's steering wheel is, in its body's space, once the model has loaded */
  steering?: () => { hub: THREE.Vector3; radius: number; tilt: number } | undefined;
  /** Shows which tyres have burst, once the model has loaded (shreddedTyre.ts, #47) */
  tyres?: (v: Pick<VehicleState, 'flats'>) => void;
  /** Swaps in one plain mesh when the car is far off */
  far?: FarCar;
  /** Road vehicles: height of the roof, and half width and height at the doors (for the taxi sign and stripes) */
  roof?: number;
  side?: [number, number];
  /** Moves the parts of a Blender-built body: propeller, control surfaces, helm (#306) */
  animate?: (v: VehicleState, elapsed: number) => void;
}

export interface AgentRig {
  root: THREE.Group;
  /** Hip-pivoted legs and shoulder-pivoted arms so the walk cycle swings from the joints */
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  body: THREE.Group;
  /** Jacket, head and arms: turns against the hips as they walk */
  torso: THREE.Group;
  /** The pelvis only; the legs hang from the body */
  hips: THREE.Group;
  head: THREE.Group;
  maskMesh: THREE.Mesh;
  /** Everything the ski mask hides (crew bodies only) */
  hair?: THREE.Object3D;
  /** How they stand about (crew bodies only) */
  stance?: Stance;
}

export interface ItemRig {
  syncStash?: (open: boolean, dt: number) => void;
  root: THREE.Group;
  /** Local-space bounds of the model at rest (for seating it in a trunk or on a floor). */
  bounds: THREE.Box3;
  lidPivot?: THREE.Group;
  /** a ground glow shown only while the item lies loose (locked crates, #15) */
  halo?: THREE.Object3D;
  /** The crate prize it is drawn as (#895) */
  prize?: PrizeId;
  /** In a hand it is held one way, and lies another */
  syncHeld?: (inHand: boolean) => void;
  innerContentsGroup?: THREE.Group;
  lastContentsSig?: string;
  syncDispatch?: (routes: readonly string[]) => void;
  syncKeys?: (equipped: string | null) => void;
  syncLaptop?: (open: boolean, dt: number) => void;
  syncLocker?: (open: boolean, dt: number) => void;
  syncCooler?: (powered: boolean, dt: number) => void;
  /** A Vent Filter's fan */
  syncVent?: (busy: boolean, dt: number) => void;
  /** A Battery Bank's needle: how much of the hideout's power is in use, 0..1 */
  syncBattery?: (load: number, dt: number) => void;
  syncPrinter?: PrinterModel['sync'];
  syncRats?: RatPenModel['syncRats'];
  gun?: GunModel;
  /** Its paint is shared and lights itself a little: no extra glow in a trunk */
  ownLight?: boolean;
}

function flatMat(color: number, roughness = 0.6, metalness = 0.2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading: true,
  });
}

/**
 * Distinct low-poly 1980s vehicle rigs by archetype (coupe, sedan, van, truck, police)
 * with grounded tires (y = 0.00), animated hinged rear trunks, optional Armored Ram Bumper, and Police lightbars.
 */
export function createVehicleRig(v: Pick<VehicleState, 'archetype' | 'color' | 'accentColor' | 'hasRamBumper'>): VehicleRig {
  const spec = VEHICLE_ARCHETYPES[v.archetype];
  if (spec.water) return createBoatRig(v);
  if (spec.air) return createPlaneRig(v);
  if (v.archetype === 'garbage_truck') return createGarbageTruckRig(v);
  return createRoadRig(v);
}

export function syncVehicleRig(rig: VehicleRig, v: VehicleState, elapsed: number): void {
  rig.root.position.set(v.pos.x, v.pos.y, v.pos.z);
  rig.root.rotation.y = v.yaw;
  rig.bodyGroup.rotation.x = v.pitch;
  rig.bodyGroup.rotation.z = v.roll;
  // the wheels sit in the tilted body and each rides up and down on its own spring (#515)
  const wheels = rig.sprungWheels;
  if (wheels) {
    wheels.group.rotation.set(v.pitch, 0, v.roll);
    wheels.pivots.forEach((p, i) => { p.position.y = wheels.restY + (v.wheelTravel[i] ?? 0); });
  }
  moveVehicleParts(rig, v, elapsed);
}

/** Everything about a vehicle that moves or changes on it, wherever it stands */
export function moveVehicleParts(rig: VehicleRig, v: VehicleState, elapsed: number): void {
  rig.ramBumperMesh.visible = v.hasRamBumper;
  // Smooth hinged trunk animation
  const targetTrunkRot = v.trunkOpen ? (rig.trunkPivot.userData.open as number | undefined) ?? 0 : 0;
  rig.trunkPivot.rotation.x += (targetTrunkRot - rig.trunkPivot.rotation.x) * 0.2;
  if (rig.hatch) rig.hatch.visible = Math.abs(rig.trunkPivot.rotation.x) < 0.1;
  for (const d of rig.rearDoors) {
    const target = v.trunkOpen ? (d.userData.openYaw as number) : 0;
    d.rotation.y += (target - d.rotation.y) * 0.16;
  }

  for (const p of rig.frontWheelPivots) p.rotation.y = -v.steerAngle * 0.45;
  for (const w of rig.wheelMeshes) w.rotation.x = v.wheelSpin;
  rig.tyres?.(v);
  rig.animate?.(v, elapsed);
  rig.smokeMesh.visible = v.health < v.maxHealth * SMOKES_BELOW || v.disabled;
  // Flashing car alarm pulse (#723)
  if (v.alarmSec && v.alarmSec > 0) {
    v.impactFlash = Math.sin(elapsed * Math.PI * 8) > 0 ? 0.65 : 0;
  }
  if (rig.smokeMesh.visible && rig.smoke) rig.smoke(v, elapsed);
  else if (rig.smokeMesh.visible) {
    rig.smokeMesh.position.y = 1.2 + ((elapsed * 1.4) % 0.8);
    const s = 0.7 + ((elapsed * 1.4) % 0.8);
    rig.smokeMesh.scale.set(s, s, s);
  }
  if (rig.sirenBarL && rig.sirenBarR) {
    const flash = Math.sin(elapsed * 14) > 0;
    rig.sirenBarL.emissiveIntensity = v.sirenActive ? (flash ? 1.8 : 0.2) : 0.25;
    rig.sirenBarR.emissiveIntensity = v.sirenActive ? (!flash ? 1.8 : 0.2) : 0.25;
  }
  rig.chassisMat.emissive.setHex(v.impactFlash > 0.1 ? 0x552211 : 0x000000);
  rig.chassisMat.emissiveIntensity = v.impactFlash;
}

function hashColor(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Box with bevelled-looking proportions: a slightly tapered low-poly prism (wider at the top when taper > 1). */
/** How far down the arm the elbow and the middle of the hand are */
export const ELBOW_DROP = 0.335;
export const HAND_DROP = 0.66;
export const WRIST_DROP = 0.6;
/** The furthest a hand gets from the shoulder, with the elbow still a little bent */
export const ARM_REACH = HAND_DROP - 0.015;

function taperedBox(w: number, h: number, d: number, taper: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 0) {
      pos.setX(i, pos.getX(i) / taper);
      pos.setZ(i, pos.getZ(i) / Math.sqrt(taper));
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Low-poly 1980s character: open sport jacket (suitColor) over a tee (tieColor), high-waisted
 * jeans, sneakers, feathered hair and aviators. Joints pivot at hips/shoulders for the walk cycle.
 * Hair, skin and jeans vary per character from the colour seed so crowds don't look cloned.
 */
export function createAgentRig(suitColor: number, tieColor: number): AgentRig {
  const seed = (suitColor * 31 + tieColor) % 9973;
  const r = (k: number) => hashColor(seed + k);
  const skins = [0xf1c7a5, 0xe0a983, 0xc68863, 0x9a6444, 0x6e452e];
  const hairs = [0x2b1d14, 0x5a3a22, 0x8a5a2b, 0xd9b26a, 0x1a1a1a, 0x7a2e1e];
  const jeansCols = [0x3a5f8f, 0x2c4a73, 0x5a7fa8, 0x3d3d46];
  const skinMat = flatMat(skins[Math.floor(r(1) * skins.length)], 0.75, 0.02);
  const hairMat = flatMat(hairs[Math.floor(r(2) * hairs.length)], 0.7, 0.05);
  const jacketMat = flatMat(suitColor, 0.7, 0.06);
  const lapelMat = flatMat(new THREE.Color(suitColor).multiplyScalar(0.75).getHex(), 0.7, 0.06);
  const teeMat = flatMat(tieColor, 0.85, 0.02);
  const jeansMat = flatMat(jeansCols[Math.floor(r(3) * jeansCols.length)], 0.85, 0.02);
  const shoeMat = flatMat(0xf2f2ee, 0.6, 0.02);
  const soleMat = flatMat(0xd9483b, 0.6, 0.02);
  const beltMat = flatMat(0x3b2415, 0.5, 0.3);
  const shadeMat = flatMat(0x1b1b22, 0.15, 0.85);
  const frameMat = flatMat(0xd4af37, 0.3, 0.9);

  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(0.9); // ~1.85 m tall
  root.add(body);
  const torso = new THREE.Group();
  const hips = new THREE.Group();
  body.add(hips, torso);

  const makeLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.11, 0.86, 0);
    const thigh = new THREE.Mesh(taperedBox(0.17, 0.44, 0.19, 1.15), jeansMat);
    thigh.position.y = -0.22;
    thigh.name = 'trouser'; // names let dressPolice (policeUniform.ts) recolour the clothes
    // knee joint: shin, shoe and sole hang from it so a heavy carry can bend the knees
    const knee = new THREE.Group();
    knee.position.y = -0.42;
    const shin = new THREE.Mesh(taperedBox(0.15, 0.4, 0.17, 1.1), jeansMat);
    shin.position.y = -0.2;
    shin.name = 'trouser';
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.3), shoeMat);
    shoe.position.set(0, -0.4, 0.05);
    shoe.name = 'shoe';
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.035, 0.31), soleMat);
    sole.position.set(0, -0.445, 0.05);
    sole.name = 'sole';
    knee.add(shin, shoe, sole);
    hip.add(thigh, knee);
    hip.userData.knee = knee;
    return hip;
  };
  // Right-hand side is local -X (the body faces +Z).
  const rightLeg = makeLeg(-1);
  const leftLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // pelvis + belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 0.22), jeansMat);
  pelvis.position.y = 0.9;
  pelvis.name = 'trouser';
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.05, 0.23), beltMat);
  belt.position.y = 0.97;
  belt.name = 'belt';
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.02), frameMat);
  buckle.position.set(0, 0.97, 0.12);
  hips.add(pelvis, belt, buckle);

  // torso: tee underneath, open jacket with shoulder pads (very 1980s) and lapels
  const tee = new THREE.Mesh(taperedBox(0.4, 0.56, 0.22, 1.12), teeMat);
  tee.position.y = 1.27;
  const jacketL = new THREE.Mesh(taperedBox(0.17, 0.6, 0.26, 1.15), jacketMat);
  jacketL.position.set(-0.155, 1.27, 0);
  jacketL.name = 'jacket';
  const jacketR = jacketL.clone();
  jacketR.position.x = 0.155;
  const back = new THREE.Mesh(taperedBox(0.48, 0.6, 0.06, 1.15), jacketMat);
  back.position.set(0, 1.27, -0.11);
  back.name = 'jacket';
  const pads = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.27), jacketMat);
  pads.position.y = 1.55;
  pads.name = 'jacket';
  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.02), lapelMat);
  lapelL.position.set(-0.08, 1.4, 0.135);
  lapelL.name = 'lapel';
  lapelL.rotation.z = -0.25;
  const lapelR = lapelL.clone();
  lapelR.position.x = 0.08;
  lapelR.rotation.z = 0.25;
  torso.add(tee, jacketL, jacketR, back, pads, lapelL, lapelR);

  // head: neck, face, nose, feathered hair, aviators
  const head = new THREE.Group();
  head.position.y = 1.62;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.11), skinMat);
  neck.position.y = 0.0;
  const face = new THREE.Mesh(taperedBox(0.25, 0.3, 0.26, 0.88), skinMat);
  face.position.y = 0.19;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.07, 0.05), skinMat);
  nose.position.set(0, 0.17, 0.14);
  const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.11, 0.3), hairMat);
  hairTop.position.set(0, 0.36, -0.01);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.26, 0.08), hairMat);
  hairBack.position.set(0, 0.22, -0.13);
  const hairFlick = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.1), hairMat);
  hairFlick.position.set(-0.03, 0.33, 0.11);
  hairFlick.rotation.z = 0.12;
  const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.02), shadeMat);
  lensL.position.set(-0.06, 0.22, 0.135);
  const lensR = lensL.clone();
  lensR.position.x = 0.06;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.015), frameMat);
  bridge.position.set(0, 0.25, 0.14);
  head.add(neck, face, nose, hairTop, hairBack, hairFlick, lensL, lensR, bridge);
  torso.add(head);

  // ski mask overlay (agent.masked)
  const maskMesh = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.34, 0.3), flatMat(0x111827, 0.95, 0.02));
  maskMesh.position.set(0, 0.2, 0);
  maskMesh.visible = false;
  head.add(maskMesh);

  const makeArm = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.29, 1.5, 0);
    const upper = new THREE.Mesh(taperedBox(0.14, 0.34, 0.15, 1.1), jacketMat);
    upper.position.y = -0.17;
    upper.name = 'jacket';
    // elbow joint: forearm, cuff and hand hang from it, so two hands can hold a long gun
    const elbow = new THREE.Group();
    elbow.position.y = -ELBOW_DROP;
    const fore = new THREE.Mesh(taperedBox(0.12, 0.28, 0.13, 1.1), jacketMat);
    fore.position.y = ELBOW_DROP - 0.47;
    fore.name = 'jacket';
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.04, 0.135), teeMat); // pushed-up sleeves show the tee
    cuff.position.y = ELBOW_DROP - 0.585;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.1), skinMat);
    hand.position.y = ELBOW_DROP - HAND_DROP;
    elbow.add(fore, cuff, hand);
    shoulder.add(upper, elbow);
    shoulder.userData.elbow = elbow;
    // the crew's fists hang from here (crewMeshes.ts), so they can turn square to what they hold
    const wrist = new THREE.Group();
    wrist.position.y = ELBOW_DROP - WRIST_DROP;
    elbow.add(wrist);
    shoulder.userData.wrist = wrist;
    // Yaw after pitch, so a raised arm can angle in toward the body's centre line (gun grip).
    shoulder.rotation.order = 'YXZ';
    return shoulder;
  };
  // The body faces local +Z, so its right-hand side is local -X.
  const rightArm = makeArm(-1);
  const leftArm = makeArm(1);
  torso.add(leftArm, rightArm);

  // The wrists are kept: they are empty until the crew's fists hang there, and batching drops empty groups.
  // Batch rigid limb sub-groups so each NPC costs ~11 draws instead of 36 while staying compatible with dressCrew & silhouettes.
  batchStaticMeshes(hips, [], { singleCell: true, keepNames: true });
  batchStaticMeshes(torso, [head, leftArm, rightArm], { singleCell: true, keepNames: true });
  batchStaticMeshes(head, [maskMesh], { singleCell: true, keepNames: true });
  batchStaticMeshes(leftLeg.userData.knee as THREE.Object3D, [], { singleCell: true, keepNames: true });
  batchStaticMeshes(rightLeg.userData.knee as THREE.Object3D, [], { singleCell: true, keepNames: true });
  batchStaticMeshes(leftArm.userData.elbow as THREE.Object3D, [leftArm.userData.wrist as THREE.Object3D], { singleCell: true, keepNames: true });
  batchStaticMeshes(rightArm.userData.elbow as THREE.Object3D, [rightArm.userData.wrist as THREE.Object3D], { singleCell: true, keepNames: true });

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const rig: AgentRig = { root, leftLeg, rightLeg, leftArm, rightArm, body, torso, hips, head, maskMesh };
  dressNpc(rig, suitColor, tieColor);
  return rig;
}

/** Turns a fresh body into a security guard (#558): peaked cap, badge, tie, duty belt, uniform trousers and black shoes */
export { dressGuard } from './policeUniform';

/**
 * See-through silhouette for the local player: wherever a car, wall or prop stands between the lens and the
 * body, the hidden part of the character is drawn as a dithered warm-yellow cut-out instead of vanishing
 * (the occluder itself stays solid, no whole-vehicle fade). Each silhouette fragment is nudged 1.8 m toward
 * the lens along its own view ray (same screen position), so the character's own limbs and whatever it carries
 * never trigger it and only real occluders in front do.
 */
const OCCLUDED_SILHOUETTE_MAT = new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(0xffd23f) } },
  vertexShader: `
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz += normalize(-mv.xyz) * 1.8;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 color;
    void main() {
      vec2 cell = floor(gl_FragCoord.xy * 0.5);
      if (mod(cell.x + cell.y, 2.0) > 0.5) discard;
      gl_FragColor = vec4(color, 1.0);
    }`,
  depthFunc: THREE.GreaterDepth,
  depthWrite: false,
  fog: false,
});

/** Safe to call again after the body's meshes change: only the new ones get an outline */
export function addOccludedSilhouette(rig: AgentRig): void {
  const meshes: THREE.Mesh[] = [];
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material !== OCCLUDED_SILHOUETTE_MAT && !m.userData.hasSilhouette) meshes.push(m);
  });
  rig.root.userData.hasSilhouette = true; // syncAgentRig and poseAtHelm show or hide the outline by this
  for (const m of meshes) {
    m.userData.hasSilhouette = true;
    const sil = new THREE.Mesh(m.geometry, OCCLUDED_SILHOUETTE_MAT);
    sil.castShadow = false;
    sil.receiveShadow = false;
    sil.renderOrder = 50; // after every opaque occluder has written depth
    sil.raycast = () => {};
    m.add(sil);
  }
}

/** Where the right hand holds a light item, in front of the character and to its right (m); worked out again each frame */
const HELD_AT = new THREE.Vector3();
const BODY_INVERSE = new THREE.Matrix4();
const ELBOW_BACK = new THREE.Vector3(-0.5, -1, -0.5);

/** Sets the whole turn, so nothing is left over from a pose that reached for something */
export function bendElbow(arm: THREE.Group, bend: number): void {
  (arm.userData.elbow as THREE.Group).rotation.set(bend, 0, 0);
  (arm.userData.wrist as THREE.Group).quaternion.identity();
}

/** A fist round an upright strap: turned about X from hanging straight down */
const FIST_ON_STRAP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.45);
const TURN = new THREE.Quaternion();

/** Hi-vis webbing: it still shows on an unlit street */
const STRAP_MAT = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.8, metalness: 0.02, emissive: 0xf2c230, emissiveIntensity: 0.06, flatShading: true });
/** The lifting strap a bulk load hangs in (#458): under it and up both sides into the fists. Pass null to put it away. */
function syncStrap(rig: AgentRig, hold: BulkHold | null, bob: number): void {
  let strap = rig.root.userData.strap as THREE.Group | undefined;
  if (!strap) {
    if (!hold) return;
    strap = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), STRAP_MAT);
      band.castShadow = true;
      strap.add(band);
    }
    rig.root.userData.strap = strap;
    rig.root.add(strap);
  }
  strap.visible = hold !== null;
  if (!hold) return;
  const x = hold.halfWidth - STRAP.inFromHand;
  const low = hold.bottom - STRAP.thick;
  const high = hold.gripY + STRAP.aboveHand;
  strap.position.set(0, bob, hold.gripZ);
  strap.children.forEach((band, i) => {
    if (i === 2) band.scale.set(2 * x + STRAP.thick, STRAP.thick, STRAP.wide);
    else band.scale.set(STRAP.thick, high - low, STRAP.wide);
    band.position.set(i === 2 ? 0 : i ? -x : x, i === 2 ? low + STRAP.thick / 2 : (low + high) / 2, 0);
  });
}

/** Puts the ski mask on or off, with the hair tucked under it */
export function setMasked(rig: AgentRig, masked: boolean): void {
  rig.maskMesh.visible = masked;
  // back where it is worn, after a mask-up moved it (maskPose.ts)
  const worn = (rig.maskMesh.userData.worn ??= rig.maskMesh.position.clone()) as THREE.Vector3;
  rig.maskMesh.position.copy(worn);
  rig.maskMesh.rotation.x = rig.head.rotation.x = 0;
  rig.maskMesh.scale.setScalar(1);
  rig.hair?.scale.setScalar(1);
  for (const arm of [rig.leftArm, rig.rightArm]) arm.position.copy((arm.userData.joint ??= arm.position.clone()) as THREE.Vector3);
  if (rig.maskMesh.userData.geometry) rig.maskMesh.geometry = rig.maskMesh.userData.geometry as THREE.BufferGeometry;
  if (rig.maskMesh.userData.material) rig.maskMesh.material = rig.maskMesh.userData.material as THREE.Material;
  if (rig.hair) rig.hair.visible = !masked;
}

/** Under a bulk load the body leans back this far (rad): enough to read as weight, little enough to keep the load in reach */
const BULK_LEAN = 0.06;
/** Elbows bow out and back around a load held in both hands */
const BULK_ELBOW = new THREE.Vector3(0.8, -0.4, -0.45);
const ELBOW_POLE = new THREE.Vector3();
const ARM_SPACE = new THREE.Matrix4();

/**
 * `bulkCarry`: the active hand slot holds bulk cargo (a freight pallet, a crate, a duffel). Pass its `bulkHold`
 * so both hands take the sides of that load (#377); `true` holds out the arms for a pallet, without a strap: a friend whose load isn't known here. The stride shortens and the
 * body leans back a little against the weight.
 */
export function syncAgentRig(rig: AgentRig, a: AgentState, hideLocalInFPS = false, bulkCarry: boolean | BulkHold = false, gun: 'none' | 'concealed' | 'low' | 'aim' = 'none', time = 0): void {
  rig.root.visible = a.alive && a.vehicleId === null && !(a.isLocal && hideLocalInFPS);
  if (!rig.root.visible) {
    rig.root.userData.standing = undefined;
    syncStrap(rig, null, 0); // a seat in a boat shows the body again without coming through here
    return;
  }
  rig.root.position.set(a.pos.x, a.pos.y, a.pos.z);
  rig.root.rotation.set(0, a.yaw, 0); // level again after a seat in a pitching boat
  rig.root.scale.setScalar(1); // and full height again after a low car
  rig.head.rotation.x = 0;
  setMasked(rig, a.masked);
  wearServiceVest(rig, Boolean(a.serviceVest));
  if (rig.root.userData.hasSilhouette) OCCLUDED_SILHOUETTE_MAT.visible = true;
  if (rig.stance) rememberArms(rig);

  const speed = Math.hypot(a.vel.x, a.vel.z);
  const moving = Math.min(1, Math.max(0, (speed - 0.2) / 2));
  const stride = bulkCarry ? 0.38 : 0.55 + 0.2 * Math.min(1, speed / 7); // longer stride when sprinting, short under a load
  const phase = stridePhase(a.walkPhase);
  const swing = Math.sin(phase) * stride * moving;
  // Under a bulk load the torso leans back over a wide stance with the knees bent: thighs forward, shins back.
  const brace = bulkCarry ? BULK_LEAN - 0.45 : 0;
  rig.rightLeg.rotation.x = swing + brace;
  rig.leftLeg.rotation.x = -swing + brace;
  const holding = gun !== 'concealed' && a.slots[a.activeSlot] !== null;
  const hands: Hands = gun !== 'none' && gun !== 'concealed' ? `gun_${gun}` : !holding ? 'free' : bulkCarry ? 'bulk' : 'light';
  const pose = walkPose({ phase, speed, time, hands });
  (rig.rightLeg.userData.knee as THREE.Group | undefined)?.rotation.set(bulkCarry ? 0.85 : pose.kneeR, 0, 0);
  (rig.leftLeg.userData.knee as THREE.Group | undefined)?.rotation.set(bulkCarry ? 0.85 : pose.kneeL, 0, 0);
  rig.leftLeg.rotation.y = rig.rightLeg.rotation.y = 0;
  rig.leftLeg.rotation.z = bulkCarry ? -0.16 : 0;
  rig.rightLeg.rotation.z = bulkCarry ? 0.16 : 0;
  // bob twice per stride, lean slightly into the run
  rig.body.position.y = walkBob(phase) * moving - (bulkCarry ? 0.085 : 0); // sinks onto the bent knees
  rig.body.rotation.x = bulkCarry ? -BULK_LEAN : pose.lean;
  // Under a heavy load the walk turns into a side-to-side waddle, so the weight reads at a glance.
  rig.body.rotation.z = bulkCarry ? Math.sin(phase) * 0.07 * moving : pose.sway;
  poseTorso(rig.torso, pose);
  rig.hips.rotation.y = pose.hipsYaw;
  syncStrap(rig, holding && bulkCarry && bulkCarry !== true ? bulkCarry : null, walkBob(phase) * moving);
  bendElbow(rig.leftArm, pose.elbowL);
  bendElbow(rig.rightArm, pose.elbowR);
  // Arms hang along local -Y. rotation.x < 0 swings a hand forward; rotation.z spreads it outward, which is
  // +z for the left arm (local +X) and -z for the right arm (local -X).
  rig.rightArm.rotation.y = 0;
  rig.leftArm.rotation.y = 0;
  if (gun === 'aim') {
    // Two-handed aim along the view pitch: gun arm straight out, support hand reaching across to the grip.
    const raise = -Math.PI / 2 - a.pitch;
    rig.rightArm.rotation.x = raise;
    rig.rightArm.rotation.y = 0.2;
    rig.rightArm.rotation.z = 0;
    rig.leftArm.rotation.x = raise + 0.08;
    rig.leftArm.rotation.y = -0.62;
    rig.leftArm.rotation.z = 0;
  } else if (gun === 'low') {
    // Low ready: gun hand forward and down, the free arm swings with the stride.
    rig.rightArm.rotation.x = -0.75;
    rig.rightArm.rotation.y = 0.12;
    rig.rightArm.rotation.z = -0.04;
    rig.leftArm.rotation.x = swing * 0.8;
    rig.leftArm.rotation.z = 0.06;
  } else if (holding && bulkCarry) {
    // Both fists on the lifting strap at the load's sides, where feedbackFx carries it: the targets are in the holder's frame, and the load
    // rides the same walk bob, so they're moved into the torso's space (it leans and twists) before reaching.
    const hold = bulkCarry === true ? PALLET_HOLD : bulkCarry;
    rig.body.updateMatrix();
    rig.torso.updateMatrix();
    ARM_SPACE.multiplyMatrices(rig.body.matrix, rig.torso.matrix).invert();
    const wrists = wristsAt(hold);
    const y = wrists.y + walkBob(phase) * moving;
    for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
      HELD_AT.set(side * wrists.x, y, wrists.z).applyMatrix4(ARM_SPACE);
      reachWithArm(arm, HELD_AT, ELBOW_POLE.set(side * BULK_ELBOW.x, BULK_ELBOW.y, BULK_ELBOW.z), WRIST_DROP);
      // square to the strap whatever the arm and the body are doing
      const { wrist, elbow } = arm.userData as { wrist: THREE.Group; elbow: THREE.Group };
      TURN.copy(rig.body.quaternion).multiply(rig.torso.quaternion).multiply(arm.quaternion).multiply(elbow.quaternion).invert();
      wrist.quaternion.copy(TURN).multiply(FIST_ON_STRAP);
    }
  } else if (holding) {
    // a light item rides by the right hip (stepWorldItems): that hand holds it, the other arm swings
    rig.body.updateMatrix();
    HELD_AT.set(-LIGHT_ITEM.right, LIGHT_ITEM.up + 0.05, LIGHT_ITEM.forward).applyMatrix4(BODY_INVERSE.copy(rig.body.matrix).invert());
    reachWithArm(rig.rightArm, HELD_AT, ELBOW_BACK);
    rig.leftArm.rotation.x = swing * 0.8;
    rig.leftArm.rotation.z = 0.06;
  } else {
    rig.rightArm.rotation.x = -swing * 0.8;
    rig.leftArm.rotation.x = swing * 0.8;
    rig.rightArm.rotation.z = -0.06;
    rig.leftArm.rotation.z = 0.06;
  }
  if (rig.stance) standEasy(rig, rig.stance, hands, speed < 0.2 && !a.maskUp, a.yaw, time, pose.breath);
  if (a.pickingLock && !bulkCarry) poseLockPick(rig, time);
  if (a.atWires && !bulkCarry) poseAtWires(rig, time);
  if (a.maskUp && !bulkCarry) poseMaskUp(rig, a.maskUp);
  if (a.swingSec) {
    // an elbow-high blow down onto a display case (#558)
    const t = 1 - a.swingSec / 0.4;
    rig.rightArm.rotation.set(t < 0.45 ? -2.5 * (t / 0.45) : -2.5 + 1.7 * ((t - 0.45) / 0.55), 0, -0.1);
    rig.body.rotation.x += 0.22 * Math.sin(t * Math.PI);
  }
  if (a.pose === 'cuffing') poseCuffing(rig, time);
  else if (a.pose && a.pose !== 'calling') poseBeaten(rig, a.pose);
  poseCalling(rig, a.pose === 'calling', time);
  showZipTie(rig, a.pose === 'tied');
  showCuffs(rig, a.pose === 'cuffing');
}

/** At an alarm box on a wall: one hand on its edge, the other working the cutters inside, face close to the wires */
function poseAtWires(rig: AgentRig, time: number): void {
  const work = Math.sin(time * 2.3) * 0.5 + Math.sin(time * 5.1) * 0.5;
  rig.rightArm.rotation.set(-1.42 + work * 0.07, 0, -0.16 + work * 0.05);
  rig.leftArm.rotation.set(-1.28, 0, -0.34);
  rig.body.rotation.x += 0.1;
}

const ZIP_TIE = new THREE.BoxGeometry(0.27, 0.032, 0.14);
const ZIP_TIE_MAT = new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 });

/** The yellow tie round a held-up guard's wrists (#558), made the first time someone is tied */
function showZipTie(rig: AgentRig, on: boolean): void {
  let tie = rig.body.userData.zipTie as THREE.Mesh | undefined;
  if (!tie) {
    if (!on) return;
    tie = rig.body.userData.zipTie = new THREE.Mesh(ZIP_TIE, ZIP_TIE_MAT);
    tie.position.set(0, 1.04, -0.27);
    rig.body.add(tie);
  }
  tie.visible = on;
}

const CUFF = new THREE.TorusGeometry(0.085, 0.024, 6, 14);
const CUFF_LINK = new THREE.BoxGeometry(0.07, 0.022, 0.022);
const CUFF_MAT = new THREE.MeshStandardMaterial({ color: 0xe4e9f0, roughness: 0.3, metalness: 0.5, emissive: 0x9fb4cc, emissiveIntensity: 0.25 });

/** Steel handcuffs between an officer's hands (#47), made the first time they cuff someone */
function showCuffs(rig: AgentRig, on: boolean): void {
  let cuffs = rig.body.userData.cuffs as THREE.Group | undefined;
  if (!cuffs) {
    if (!on) return;
    cuffs = rig.body.userData.cuffs = new THREE.Group();
    for (const side of [1, -1]) {
      const ring = new THREE.Mesh(CUFF, CUFF_MAT);
      ring.position.x = side * 0.105;
      cuffs.add(ring);
    }
    cuffs.add(new THREE.Mesh(CUFF_LINK, CUFF_MAT));
    cuffs.position.set(0, 1.2, 0.5); // on the wrists behind the back (critical.ts)
    cuffs.rotation.x = 0.9;
    rig.body.add(cuffs);
  }
  cuffs.visible = on;
}

/** An officer on one knee over someone on the ground, both hands down at their wrists (#47) */
function poseCuffing(rig: AgentRig, time: number): void {
  const work = Math.sin(time * 5) * 0.07;
  rig.leftLeg.rotation.set(-1.45, 0, 0);
  rig.rightLeg.rotation.set(0.1, 0, 0);
  (rig.leftLeg.userData.knee as THREE.Group | undefined)?.rotation.set(1.45, 0, 0);
  (rig.rightLeg.userData.knee as THREE.Group | undefined)?.rotation.set(1.6, 0, 0);
  rig.body.position.y = -0.42;
  rig.body.rotation.x = 0.5;
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    arm.rotation.set(-1.0 + side * work, 0, side * -0.18);
    bendElbow(arm, -0.25);
  }
}

/** Out of the fight at the Gem Exchange (#558): hands up, or on their knees with their hands tied behind them */
function poseBeaten(rig: AgentRig, pose: 'handsUp' | 'tied' | 'down'): void {
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    if (pose === 'handsUp') {
      arm.rotation.set(-2.75, 0, side * 0.35);
      bendElbow(arm, -0.45);
    } else {
      arm.rotation.set(0.62, 0, side * -0.3);
      bendElbow(arm, -0.25);
    }
  }
  if (pose === 'handsUp') return;
  rig.leftLeg.rotation.x = rig.rightLeg.rotation.x = -1.25;
  for (const leg of [rig.leftLeg, rig.rightLeg]) (leg.userData.knee as THREE.Group | undefined)?.rotation.set(2.5, 0, 0);
  rig.body.position.y = -0.5; // sat back on their heels
  rig.body.rotation.x = 0.12;
}

/** Talking into a radio held up to the mouth, raised and lowered over a moment (#801) */
function poseCalling(rig: AgentRig, on: boolean, time: number): void {
  let radio = rig.body.userData.radio as { set: THREE.Group; up: number; at: number } | undefined;
  if (!radio) {
    if (!on) return;
    const set = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.045), mat), aerial = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.12, 0.014), mat);
    aerial.position.set(0.022, 0.13, 0);
    set.add(body, aerial);
    (rig.rightArm.userData.wrist as THREE.Object3D | undefined ?? rig.rightArm).add(set);
    set.position.set(0, -0.04, 0.05);
    set.rotation.x = 2.7; // upright once the arm is raised
    radio = rig.body.userData.radio = { set, up: 0, at: time };
  }
  const step = Math.min(0.1, Math.max(0, time - radio.at)) * 2.8;
  radio.at = time;
  radio.up = Math.min(1, Math.max(0, radio.up + (on ? step : -step)));
  radio.set.visible = radio.up > 0.55; // lower down it would look like a pistol
  if (!radio.up) return;
  const k = radio.up * radio.up * (3 - 2 * radio.up), arm = rig.rightArm, elbow = arm.userData.elbow as THREE.Group;
  arm.rotation.set(THREE.MathUtils.lerp(arm.rotation.x, -0.8, k), THREE.MathUtils.lerp(arm.rotation.y, 0.75, k), THREE.MathUtils.lerp(arm.rotation.z, -0.4, k));
  bendElbow(arm, THREE.MathUtils.lerp(elbow.rotation.x, -2.1, k));
}

/** What a crew member's stance carries over from one drawn frame to the next */
interface Standing {
  time: number;
  yaw: number;
  /** How far the legs, and the chest and arms, are into the stance (0 to 1) */
  legs: number;
  chest: number;
  feet: Feet;
  hands: Hands;
  /** Both arms (upper and forearm each) as last drawn, and as they were when the hands took up something else */
  drawn: THREE.Quaternion[];
  from: THREE.Quaternion[];
  changedAt: number;
}
const HIP_POLE = new THREE.Vector3();
const HANGING = new THREE.Quaternion();
const BENT = new THREE.Quaternion();
const armJoints = (rig: AgentRig): THREE.Object3D[] => [rig.leftArm, rig.leftArm.userData.elbow, rig.rightArm, rig.rightArm.userData.elbow];

/** Notes how the arms were last drawn, before this frame's pose goes on */
function rememberArms(rig: AgentRig): void {
  const was = rig.root.userData.standing as Standing | undefined;
  if (was) armJoints(rig).forEach((joint, i) => was.drawn[i].copy(joint.quaternion));
}

/**
 * Eases a crew member who stops into their stance, and back out as they set off (#551). The legs keep it whatever the
 * hands do, except under a heavy load; the chest and arms only with free hands. Turning on the spot, they step round.
 */
function standEasy(rig: AgentRig, stance: Stance, hands: Hands, still: boolean, yaw: number, time: number, breath: number): void {
  let now = rig.root.userData.standing as Standing | undefined;
  const legsStand = hands !== 'bulk' && still;
  const chestStands = hands === 'free' && still;
  const dt = now ? time - now.time : -1;
  if (!now || dt < 0 || dt > 0.5) {
    // first seen in a while (just got out of a car): already standing
    const quats = () => armJoints(rig).map(() => new THREE.Quaternion());
    now = { time, yaw, legs: Number(legsStand), chest: Number(chestStands), feet: { left: 0, right: 0, stepping: 0, t: 0 }, hands, drawn: quats(), from: quats(), changedAt: -1 };
    rig.root.userData.standing = now;
  } else {
    now.legs = hands === 'bulk' ? 0 : easeStance(now.legs, legsStand, dt);
    now.chest = hands === 'bulk' || hands === 'gun_aim' ? 0 : easeStance(now.chest, chestStands, dt);
    stepRound(now.feet, now.legs > 0 ? yaw - now.yaw : 0, dt);
    if (now.hands !== hands) {
      now.from.forEach((q, i) => q.copy(now!.drawn[i]));
      now.changedAt = time;
    }
    Object.assign(now, { time, yaw, hands });
  }
  const { slack } = stance;
  const legs = THREE.MathUtils.smoothstep(now.legs, 0, 1);
  const chest = THREE.MathUtils.smoothstep(now.chest, 0, 1);
  if (legs > 0) {
    for (const [leg, side, turned] of [[rig.leftLeg, 1, now.feet.left], [rig.rightLeg, -1, now.feet.right]] as const) {
      const l = side === slack ? STAND.slackLeg : STAND.firmLeg;
      const foot = plantedFoot(side, turned);
      const lift = now.feet.stepping === side ? Math.sin(Math.PI * now.feet.t) : 0;
      leg.rotation.x -= (l.forward + foot.forward + 0.3 * lift) * legs;
      leg.rotation.y = (side * l.toe + turned) * legs;
      leg.rotation.z += (side * l.out * stance.wide + foot.left) * legs;
      (leg.userData.knee as THREE.Group).rotation.x += (l.knee + 0.55 * lift) * legs;
    }
  }
  if (chest > 0) {
    for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
      const elbow = arm.userData.elbow as THREE.Group;
      if (stance.fist && side !== slack) {
        HANGING.copy(arm.quaternion);
        BENT.copy(elbow.quaternion);
        reachWithArm(arm, HELD_AT.set(side * FIST_ON_HIP.x, FIST_ON_HIP.y, FIST_ON_HIP.z), HIP_POLE.set(side, 0, -0.35));
        arm.quaternion.slerpQuaternions(HANGING, arm.quaternion.clone(), chest);
        elbow.quaternion.slerpQuaternions(BENT, elbow.quaternion.clone(), chest);
        continue;
      }
      const r = side === slack ? STAND.slackArm : STAND.firmArm;
      arm.rotation.x -= r.forward * chest;
      arm.rotation.z += side * r.out * stance.wide * chest;
      elbow.rotation.x -= r.elbow * chest;
    }
    // the chest turns towards the slack leg and tips over the firm one
    poseTorso(rig.torso, { torsoYaw: rig.torso.rotation.y + slack * STAND.torsoYaw * chest, shoulders: rig.torso.rotation.z + slack * STAND.shoulders * chest, breath });
  }
  // Drawing, putting away or picking up: the arms swing over from where they were. Aiming and a heavy load need the hands there at once.
  const swing = now.changedAt < 0 || hands === 'gun_aim' || hands === 'bulk' ? 1 : (time - now.changedAt) / ARM_SWING_SEC;
  if (swing < 1) armJoints(rig).forEach((joint, i) => joint.quaternion.slerpQuaternions(now!.from[i], HANGING.copy(joint.quaternion), THREE.MathUtils.smoothstep(swing, 0, 1)));
}

/**
 * The pilot seated at an open boat's helm (#233): the boat has no cabin to hide them in, so the driver is drawn on
 * the helm seat with hands on the wheel. They take the hull's full orientation, so they pitch onto the plane, bob on
 * the swell and lean into turns with it, and lean a little further into the steer themselves.
 */
export function poseAtHelm(rig: AgentRig, boat: VehicleRig, a: Pick<AgentState, 'masked'>, steer: number): void {
  sitInBoat(rig, boat, a, HELM_SEAT);
  rig.body.rotation.set(0.12, 0, -steer * 0.16);
  // hands forward and down onto the wheel, turning it with the steer
  rig.rightArm.rotation.set(-0.95 + steer * 0.12, 0.18, -0.05);
  rig.leftArm.rotation.set(-0.95 - steer * 0.12, -0.18, 0.05);
}

/** A passenger in an open boat (#238), hands on their knees. `seat` is the middle of the seat's top, in the hull. */
export function poseAsPassenger(rig: AgentRig, boat: VehicleRig, a: Pick<AgentState, 'masked'>, seat: Vec3): void {
  sitInBoat(rig, boat, a, seat);
  rig.rightArm.rotation.set(-0.62, 0.1, 0);
  rig.leftArm.rotation.set(-0.62, -0.1, 0);
  bendElbow(rig.rightArm, -0.45);
  bendElbow(rig.leftArm, -0.45);
}

/** The seated hips are this far above the rig's origin (its hip joint is 0.86 up, the seat of the trousers below it) */
const SEATED_HIP = 0.79;
const SEAT_AT = new THREE.Matrix4();
const SEAT_POS = new THREE.Vector3();
const PARENT_INVERSE = new THREE.Matrix4();

/** Puts a seated body in a vehicle, `at` in the space of its body, and clears what the walk left behind */
export function placeInVehicle(rig: AgentRig, vehicle: VehicleRig, masked: boolean, at: THREE.Vector3, scale = 1): void {
  rig.root.visible = true;
  setMasked(rig, masked);
  // the seats and body always hide their legs: don't outline them through the vehicle
  if (rig.root.userData.hasSilhouette) OCCLUDED_SILHOUETTE_MAT.visible = false;
  vehicle.bodyGroup.updateWorldMatrix(true, false);
  // the rig may hang under another player's group, so the seat is worked out in its parent's space
  SEAT_AT.makeTranslation(at).premultiply(vehicle.bodyGroup.matrixWorld);
  if (rig.root.parent) {
    rig.root.parent.updateWorldMatrix(true, false);
    SEAT_AT.premultiply(PARENT_INVERSE.copy(rig.root.parent.matrixWorld).invert());
  }
  rig.root.position.setFromMatrixPosition(SEAT_AT);
  rig.root.quaternion.setFromRotationMatrix(SEAT_AT);
  rig.root.scale.setScalar(scale);
  rig.body.position.y = 0;
  poseTorso(rig.torso, { torsoYaw: 0, shoulders: 0, breath: 0 });
  rig.hips.rotation.y = 0;
}

function sitInBoat(rig: AgentRig, boat: VehicleRig, a: Pick<AgentState, 'masked'>, seat: Vec3): void {
  placeInVehicle(rig, boat, a.masked, SEAT_POS.set(seat.x, seat.y - SEATED_HIP, seat.z));
  rig.body.rotation.set(0.04, 0, 0);
  bendElbow(rig.leftArm, 0);
  bendElbow(rig.rightArm, 0);
  bendLegs(rig, -1.45, 1.5);
}

function bendLegs(rig: AgentRig, hip: number, knee: number): void {
  for (const leg of [rig.leftLeg, rig.rightLeg]) {
    leg.rotation.set(hip, 0, 0);
    (leg.userData.knee as THREE.Group | undefined)?.rotation.set(knee, 0, 0);
  }
}

/** A friend on a 0.77 m stool at a casino table (#868), hands at its edge so they never cover the chips. `floor`: what the stool stands on */
export function poseOnStool(rig: AgentRig, floor: number): void {
  rig.root.position.y = floor + 0.77 - SEATED_HIP;
  rig.body.position.y = 0;
  rig.body.rotation.set(0.04, 0, 0);
  bendLegs(rig, -1.42, 1.3);
  rig.rightArm.rotation.set(-0.32, 0.1, 0);
  rig.leftArm.rotation.set(-0.26, -0.1, 0);
  bendElbow(rig.rightArm, -1.1);
  bendElbow(rig.leftArm, -1.15);
}

/** The arm from shoulder to elbow, and from there to the palm */
const UPPER_ARM = 0.335;
export const TO_PALM = 0.345;
const REACH = new THREE.Vector3(), PALM = new THREE.Vector3(), ARM_TURN = new THREE.Quaternion(), ARM_TWIST = new THREE.Quaternion();
/**
 * Puts a hand on a point in the world, or as near to it as the arm gets, the elbow a little out. `part`: how far from the pose the arm
 * is in (0) to there (1). The body's world matrix must be up to date.
 */
export function reachFor(rig: AgentRig, side: 'left' | 'right', at: THREE.Vector3, part = 1): void {
  const arm = side === 'left' ? rig.leftArm : rig.rightArm;
  arm.parent!.worldToLocal(REACH.copy(at)).sub(arm.position);
  const far = Math.max(0.16, Math.min(UPPER_ARM + TO_PALM - 0.004, REACH.length()));
  const bend = Math.acos(THREE.MathUtils.clamp((UPPER_ARM ** 2 + TO_PALM ** 2 - far ** 2) / (2 * UPPER_ARM * TO_PALM), -1, 1)) - Math.PI;
  PALM.set(0, -UPPER_ARM - TO_PALM * Math.cos(bend), -TO_PALM * Math.sin(bend)).normalize();
  ARM_TURN.setFromUnitVectors(PALM, REACH.normalize());
  ARM_TURN.premultiply(ARM_TWIST.setFromAxisAngle(REACH, side === 'left' ? -0.45 : 0.45));
  arm.quaternion.slerp(ARM_TURN, part);
  bendElbow(arm, THREE.MathUtils.lerp((arm.userData.elbow as THREE.Group).rotation.x, bend, part));
}

/**
 * At a slot machine (#883): the right hand on its arm, pulling it down (`pull`, 0 to 1), then off it and resting over the
 * buttons (`rest`, 0 to 1) while the reels turn.
 */
export function poseAtSlots(rig: AgentRig, pull: number, rest: number): void {
  const to = (ready: number, down: number, resting: number) => THREE.MathUtils.lerp(THREE.MathUtils.lerp(ready, down, pull), resting, rest);
  rig.body.rotation.set(to(0.06, 0.04, 0.05), 0, 0);
  rig.rightArm.rotation.set(to(-0.97, 0.16, -0.3), 0, to(-0.4, -0.4, 0));
  bendElbow(rig.rightArm, to(-1.3, -1.85, -0.95));
  rig.leftArm.rotation.set(-0.12, 0, 0);
  bendElbow(rig.leftArm, -0.25);
}

const holds = new WeakMap<ItemRig, BulkHold>();
/**
 * How a bulk item is carried (#377), measured once from the parts you can see in its own space. `bounds` counts
 * hidden parts too, such as a crate's folded parachute, which would put the hands metres apart.
 */
export function itemHold(rig: ItemRig): BulkHold {
  let hold = holds.get(rig);
  if (!hold) {
    rig.root.updateMatrixWorld(true);
    const toLocal = rig.root.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const part = new THREE.Box3();
    // the root itself may be hidden this frame (stowed in another hand slot): only its hidden parts are skipped
    const visit = (o: THREE.Object3D): void => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.computeBoundingBox();
        box.union(part.copy(mesh.geometry.boundingBox!).applyMatrix4(toLocal.clone().multiply(mesh.matrixWorld)));
      }
      for (const child of o.children) if (child.visible) visit(child);
    };
    visit(rig.root);
    hold = bulkHold(box.isEmpty() ? rig.bounds : box);
    holds.set(rig, hold);
  }
  return hold;
}

/** Puts an arm's hand at `target` (in the body's own space) by bending the elbow, which points towards `pole` */
export function reachWithArm(arm: THREE.Group, target: THREE.Vector3, pole: THREE.Vector3, length = HAND_DROP): void {
  const down = new THREE.Vector3(0, -1, 0);
  const lower = length - ELBOW_DROP;
  (arm.userData.wrist as THREE.Group).quaternion.identity();
  const to = target.clone().sub(arm.position);
  const dist = Math.min(to.length(), length - 0.001);
  const dir = to.normalize();
  const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const cos = THREE.MathUtils.clamp((ELBOW_DROP ** 2 + dist ** 2 - lower ** 2) / (2 * ELBOW_DROP * dist), -1, 1);
  const upper = dir.clone().multiplyScalar(cos).addScaledVector(side, Math.sqrt(1 - cos * cos));
  const fore = dir.clone().multiplyScalar(dist).addScaledVector(upper, -ELBOW_DROP).normalize();
  arm.quaternion.setFromUnitVectors(down, upper);
  (arm.userData.elbow as THREE.Group).quaternion.setFromUnitVectors(down, fore.applyQuaternion(arm.quaternion.clone().invert()));
}

export function createItemRig(item: Pick<ItemEntity, 'kind' | 'suppressor'> & { label?: string; category?: ItemEntity['category']; freightCargo?: FreightCargo }): ItemRig {
  if (item.kind === 'street_package' || isParcel(item)) return createParcel(item.category === 'bulk');
  if (item.kind === 'laptop') return createLaptop();
  if (isEssential(item.kind)) return createEssential(item.kind);
  if (item.kind === 'moving_box' || item.kind === 'moving_crate') return movingRig(item.kind);
  if (item.kind === 'fleet_screen') return createFleetScreen();
  if (item.kind === 'key_rack') return createKeyRack();
  if (item.kind === 'corkboard') return createCorkboard();
  if (item.kind === 'security_manual') return createGuidebook();
  if (item.kind === 'power_cooler') return createCooler();
  if (item.kind === 'battery_bank') return createBatteryBank();
  if (item.kind === 'vent_filter') return createVentFilter();
  if (item.kind === 'cyber_bench') return createCyberBench();
  if (item.kind === 'jewelry_bag') return createJewelryBag();
  if (item.kind === 'seized_duffel') return createSeizedDuffel();
  if (item.kind === 'tool_locker') return createLocker();
  if (isLockedCrateMesh(item.kind)) return createLockedCrateRig(item.kind);
  if (item.kind === 'rat_pen') return createRatPen();
  const prize = prizeShown(item);
  if (prize) return createPrizeRig(prize);
  // the shapes below stand in when the Blender models aren't loaded
  const art = createArtItem(item.kind, item.freightCargo);
  if (art) return art;
  const root = new THREE.Group();
  if (isPrinter(item.kind)) {
    const model = createPrinterModel(item.kind);
    root.add(model.root);
    return { root, bounds: new THREE.Box3().setFromObject(root), syncPrinter: model.sync };
  }

  if (item.kind === 'cash_dirty') {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.18), flatMat(0x2f855a, 0.85, 0.02));
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.19), flatMat(0xfef08a, 0.6));
    root.add(stack, band);
  } else if (item.kind === 'bat') {
    // Tapered wooden baseball bat (#726)
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.017, 0.84, 8), flatMat(0xc2935a, 0.68, 0.04));
    barrel.position.y = 0.25;
    barrel.rotation.x = Math.PI * 0.12;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.24, 8), flatMat(0x22252a, 0.88, 0.05));
    grip.position.set(0, -0.04, -0.11);
    grip.rotation.x = Math.PI * 0.12;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.025, 8), flatMat(0x8f6234, 0.72, 0.04));
    knob.position.set(0, -0.16, -0.155);
    knob.rotation.x = Math.PI * 0.12;
    root.add(barrel, grip, knob);
  } else if (item.kind === 'cyber_stash') {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.24, 0.32),
      flatMat(0x1e293b, 0.55, 0.35)
    );
    const neonTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.05, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.75, flatShading: true })
    );
    neonTrim.position.y = 0.08;
    root.add(crate, neonTrim);
  } else if (item.kind === 'lab_sample') {
    // an insulated carry case: orange shell, white lid, a dark seal and a handle
    const part = (w: number, h: number, d: number, y: number, color: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMat(color, 0.6));
      m.position.y = y;
      root.add(m);
    };
    part(0.38, 0.17, 0.25, -0.03, 0xe08a2e);
    part(0.385, 0.02, 0.255, 0.065, 0x2b3033);
    part(0.38, 0.06, 0.25, 0.1, 0xeef0ea);
    part(0.16, 0.03, 0.04, 0.17, 0x2b3033);
    for (const x of [-0.07, 0.07]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.04), flatMat(0x2b3033, 0.6));
      leg.position.set(x, 0.145, 0);
      root.add(leg);
    }
  } else if (item.kind === 'organ_cooler') {
    // a 1980s picnic cooler doing the wrong job: red tub, white lid and swing handle, frost, and a taped-on label
    const box = new THREE.Group();
    box.scale.setScalar(0.7); // small enough to carry in one hand, like the sample case
    box.name = 'hangs';
    box.position.y = -0.045; // stands on the ground
    root.add(box);
    const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, rough = 0.55) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMat(color, rough));
      m.position.set(x, y, z);
      m.castShadow = true;
      box.add(m);
      return m;
    };
    part(0.56, 0.26, 0.34, 0, 0, 0, 0xc9392e);
    part(0.6, 0.05, 0.38, 0, -0.11, 0, 0x9c2820);
    part(0.62, 0.035, 0.4, 0, 0.145, 0, 0xcfe9f2, 0.3); // frost under the lid
    part(0.61, 0.07, 0.39, 0, 0.195, 0, 0xf2f0e6);
    part(0.46, 0.02, 0.24, 0, 0.24, 0, 0xdedbcd);
    for (const x of [-0.325, 0.325]) part(0.03, 0.26, 0.05, x, 0.17, 0, 0xf2f0e6);
    part(0.68, 0.035, 0.05, 0, 0.31, 0, 0xf2f0e6);
    for (const side of [-1, 1]) {
      part(0.3, 0.15, 0.012, 0, 0.01, side * 0.172, 0xf6f1e7);
      part(0.3, 0.045, 0.014, 0, 0.05, side * 0.173, 0x1f6fb5);
      part(0.2, 0.014, 0.014, 0, 0.005, side * 0.173, 0x2b3033);
      part(0.14, 0.014, 0.014, -0.03, -0.028, side * 0.173, 0x2b3033);
      part(0.05, 0.09, 0.03, 0, 0.165, side * 0.2, 0x9aa3a8, 0.35); // latch
    }
  } else if (item.kind === 'vault_duffel') {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.42), flatMat(0x1f2937, 0.85));
    const goldTop = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.28), flatMat(0xf5b700, 0.35, 0.7));
    goldTop.position.y = 0.18;
    root.add(bag, goldTop);
  } else if (item.kind === 'smuggle_crate') {
    // a rough plank crate with corner battens, a rope sling and a stencilled band: contraband for an air run (#256)
    const plank = flatMat(0x7a6448, 0.95, 0.02);
    const batten = flatMat(0x4e3f2c, 0.95, 0.02);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.8), plank);
    crate.position.y = 0.16;
    crate.castShadow = true;
    root.add(crate);
    for (const x of [-0.39, 0.39]) for (const z of [-0.39, 0.39]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), batten);
      b.position.set(x, 0.16, z);
      root.add(b);
    }
    for (const y of [-0.05, 0.37]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.05, 0.82), batten);
      band.position.y = y;
      root.add(band);
    }
    const stencil = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.81), flatMat(0xd0392b, 0.7, 0));
    stencil.position.y = 0.2;
    const rope = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 4, 10), flatMat(0xc8b48a, 0.9, 0));
    rope.rotation.x = Math.PI / 2;
    rope.position.y = 0.48;
    root.add(stencil, rope);
    // the parachute it falls under after being kicked out of a plane (#257): a striped canopy on four lines
    const chute = new THREE.Group();
    chute.name = 'chute';
    chute.visible = false;
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2.4),
      new THREE.MeshStandardMaterial({ color: 0xe0703a, roughness: 0.8, side: THREE.DoubleSide, flatShading: true }));
    canopy.scale.y = 0.55;
    canopy.position.y = 3.1;
    chute.add(canopy);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.8, 0.02), flatMat(0xe8e2d0, 0.8, 0));
      line.position.set(x * 0.55, 1.95, z * 0.55);
      line.rotation.set(z * 0.36, 0, -x * 0.36);
      chute.add(line);
    }
    root.add(chute);
  } else if (item.kind === 'freight_pallet') {
    // Block pallet (pale deck slats with gaps, nine blocks, open fork pockets) carrying a stepped stack of kraft
    // cartons under orange straps, so it reads as "a pallet of goods" from any side. Pivot sits 0.14 m above
    // the pallet's feet (the sim's rest height), so a pallet on the ground stands on it instead of sinking in.
    const deckMat = flatMat(0xdcbc85, 0.9, 0.02);
    const blockMat = flatMat(0x8f6a3e, 0.95, 0.02);
    for (const z of [-0.38, 0, 0.38]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.13), deckMat);
      board.position.set(0, -0.125, z);
      root.add(board);
      for (const x of [-0.39, 0, 0.39]) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.13), blockMat);
        block.position.set(x, -0.07, z);
        root.add(block);
      }
    }
    for (const x of [-0.385, -0.19, 0, 0.19, 0.385]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.9), deckMat);
      slat.position.set(x, -0.0125, 0);
      slat.castShadow = true;
      root.add(slat);
    }
    const kraft = [flatMat(0xb07c4c, 0.9, 0.02), flatMat(0xc28d5a, 0.9, 0.02)];
    const tapeMat = flatMat(0xead6ac, 0.7, 0.02);
    const carton = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: number) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), kraft[m % 2]);
      box.position.set(x, y, z);
      box.castShadow = true;
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.008, sz + 0.004), tapeMat);
      tape.position.set(x, y + sy * 0.5 + 0.003, z);
      root.add(box, tape);
    };
    // lower layer 2x2, upper layer a wide carton across the back and a small one front-left (stepped top)
    let m = 0;
    for (const x of [-0.215, 0.215]) for (const z of [-0.215, 0.215]) carton(0.41, 0.3, 0.41, x, 0.155, z, m++);
    carton(0.84, 0.26, 0.41, 0, 0.435, -0.215, 1);
    carton(0.4, 0.2, 0.38, -0.2, 0.405, 0.2, 0);
    const strapMat = flatMat(0xff7a3d, 0.5, 0.05);
    for (const x of [-0.27, 0.27]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.312, 0.836), strapMat);
      band.position.set(x, 0.157, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.268, 0.424), strapMat);
      top.position.set(x, 0.437, -0.215);
      root.add(band, top);
    }
    // Shipping labels on both ends: white card with a hot-pink freight stripe
    const labelMat = flatMat(0xf6f1e7, 0.7, 0);
    const stripeMat = flatMat(0xff4f9a, 0.6, 0);
    for (const side of [-1, 1]) {
      const label = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.012), labelMat);
      label.position.set(0, 0.16, side * 0.427);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.014), stripeMat);
      stripe.position.set(0, 0.2, side * 0.428);
      root.add(label, stripe);
    }
  } else if (item.kind === 'garbage_bag') {
    // a squat, lumpy black bin bag resting on the ground, with its tied neck on top
    const bagMat = flatMat(0x1c2420, 0.45, 0.1);
    const bag = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 0), bagMat);
    bag.scale.set(1, 0.78, 0.92);
    bag.position.y = 0.02; // (bags spawn with their origin 0.2 m above the ground)
    bag.rotation.y = 0.4;
    const neck = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 5), bagMat);
    neck.position.y = 0.3;
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), flatMat(0xe6c34a, 0.6, 0));
    tie.position.y = 0.27;
    root.add(bag, neck, tie);
  } else if (isGun(item.kind)) {
    const gun = createGunModel(gunModelKind(item.kind), item.suppressor === 'fitted');
    root.add(gun.root);
    return { root, bounds: new THREE.Box3().setFromObject(root), gun };
  }

  return { root, bounds: new THREE.Box3().setFromObject(root) };
}

export function syncItemRig(rig: ItemRig, item: ItemEntity, _allItems?: ItemEntity[]): void {
  if (rig.halo) rig.halo.visible = !item.holderId && !item.inVehicleTrunkId;
  if (rig.gun) {
    // Dropped, it lies on its side on the ground instead of standing on its grip.
    const dropped = item.holderId === null && item.inVehicleTrunkId === null;
    rig.gun.root.rotation.z = dropped ? Math.PI / 2 : 0;
    rig.gun.root.position.y = dropped ? -0.115 : 0;
  }
  rig.syncHeld?.(item.holderId !== null);
  const hidden = item.consumed || item.inVehicleTrunkId !== null;
  rig.root.visible = !hidden;
  if (hidden) return;

  rig.root.position.set(item.pos.x, item.pos.y, item.pos.z);
  rig.root.rotation.y = item.yaw;
  rig.syncPrinter?.(item.printer, Boolean(item.placedHideoutItemId));
  if (rig.root.userData.grip) {
    rig.root.userData.grip.visible = false; // its holder shows the hand again (guidebookHold.ts)
    if (!item.holderId) rig.root.position.y -= 0.1; // flat on the ground, which is this much below a dropped item's middle
  }
  const hangs = rig.root.getObjectByName('hangs');
  // carried, its handle is in the fist, just past the wrist; put down, it stands on its base
  if (hangs) hangs.position.set(0, item.holderId ? -0.172 : -0.045, item.holderId ? 0.05 : 0);
  const chute = rig.root.getObjectByName('chute');
  if (chute) chute.visible = Boolean(item.chute);
}

export function createRemotePeerRig(peer: PeerStatePacket): THREE.Group {
  const rig = createVehicleRig({ archetype: peer.archetype ?? 'sedan', color: 0x3b4452, accentColor: PLAYER_CREW_COLORS.primary, hasRamBumper: false });
  return rig.root;
}
