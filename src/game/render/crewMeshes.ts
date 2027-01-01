import * as THREE from 'three';
import { catchesLamps } from './lampLight';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import crew1Url from '../../assets/models/crew_1.glb?url';
import crew2Url from '../../assets/models/crew_2.glb?url';
import crew3Url from '../../assets/models/crew_3.glb?url';
import crew4Url from '../../assets/models/crew_4.glb?url';
import crew5Url from '../../assets/models/crew_5.glb?url';
import crew6Url from '../../assets/models/crew_6.glb?url';
import { copyNightGlow, glowsAtNight } from './atmosphere';
import { CREW_JOINTS, CREW_LOOKS, CREW_STANCE, crewColor, crewLookIndex, nightLight, type CrewLook, type CrewModel, type CrewPaint } from './crewLooks';
import { addOccludedSilhouette, setMasked, type AgentRig } from './entityMeshes';
import { prewarmAsyncSubtree } from './shaderWarmup';

/** The crew's Blender-built bodies (art/baku/crew.js, #341), fitted onto the joints of the box body. */
const CREW_URL: Record<CrewModel, string> = { 1: crew1Url, 2: crew2Url, 3: crew3Url, 4: crew4Url, 5: crew5Url, 6: crew6Url };

type Parts = Map<string, THREE.BufferGeometry>;

let cloth: THREE.MeshStandardMaterial | undefined;
/** How strong the night light on a face is */
const NIGHT_LIGHT = 0.23;
/**
 * One material for every crew member: their colours are painted onto the corners. After dark a soft light from
 * the lens's side keeps faces readable on an unlit street (#551). It shades the facets like a lamp would, so nobody
 * looks lit from inside; `nightLight` says how much each paint catches.
 */
function crewMaterial(): THREE.MeshStandardMaterial {
  if (cloth) return cloth;
  cloth = glowsAtNight(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.03, emissive: 0xffeedd }), 'emissiveIntensity', 0, NIGHT_LIGHT);
  cloth.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float nightLight;\nvarying float vNightLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNightLight = nightLight;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vNightLight;')
      .replace('#include <emissivemap_fragment>', 'float lamp = max(0.0, dot(normal, normalize(vec3(-0.55, 0.5, 0.67))));\ntotalEmissiveRadiance *= diffuseColor.rgb * vNightLight * (0.12 + 0.88 * lamp * lamp);\n#include <emissivemap_fragment>');
  };
  return catchesLamps(cloth); // after the night light, which only dims the glow above it
}


/** The crew's paint with the glow of the dashboard on it: seats catch it too, and people without it are black shapes at night */
export function dashLit(day: number, night: number): THREE.MeshStandardMaterial {
  // Fresh material (not crewMaterial().clone()) so it gets its own shader program cache key and never turns plain white (#724)
  const lit = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.75, metalness: 0.03, emissive: 0xffffff });
  lit.customProgramCacheKey = () => 'dashLit';
  lit.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  return glowsAtNight(lit, 'emissiveIntensity', day, night);
}
let litCloth: THREE.MeshStandardMaterial | undefined;
export const cabinMaterial = () => (litCloth ??= dashLit(0.04, 0.2));

/** Lights a crew member for a seat in a closed car (#238), or for outdoors again */
export function lightForCabin(rig: AgentRig, inside: boolean): void {
  if (Boolean(rig.root.userData.cabinLit) === inside) return;
  rig.root.userData.cabinLit = inside;
  const [from, to] = inside ? [crewMaterial(), cabinMaterial()] : [cabinMaterial(), crewMaterial()];
  rig.root.traverse((o) => { if (o instanceof THREE.Mesh && o.material === from) o.material = to; });
}

/** Joins a part's pieces into one mesh, so a whole character costs about a dozen draw calls */
function paintPart(part: THREE.Object3D, look: CrewLook): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  part.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const piece = new THREE.BufferGeometry();
    piece.setIndex(mesh.geometry.index);
    for (const key of ['position', 'normal']) piece.setAttribute(key, mesh.geometry.getAttribute(key));
    const paint = (mesh.material as THREE.Material).name as CrewPaint;
    const c = new THREE.Color(crewColor(look, paint));
    const n = piece.getAttribute('position').count;
    piece.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    piece.setAttribute('nightLight', new THREE.BufferAttribute(new Float32Array(n).fill(nightLight(paint)), 1));
    pieces.push(piece);
  });
  return mergeGeometries(pieces);
}

const looks = new Map<number, Promise<Parts>>();
/** A look's parts, loaded and painted once and then shared */
function loadLook(index: number): Promise<Parts> {
  let parts = looks.get(index);
  if (!parts) {
    const look = CREW_LOOKS[index];
    parts = new GLTFLoader().loadAsync(CREW_URL[look.model]).then(({ scene }) => new Map(Object.keys(CREW_JOINTS).map((name) => [name, paintPart(scene.getObjectByName(name)!, look)])));
    looks.set(index, parts);
  }
  return parts;
}

/** The material every crew body shares (colours are painted onto the corners) */
export const crewClothMaterial = (): THREE.MeshStandardMaterial => crewMaterial();

let skin: THREE.MeshStandardMaterial | null = null;
/** The same, rounded instead of faceted: for hands close to the eye (#938) */
export function crewSkinMaterial(): THREE.MeshStandardMaterial {
  if (skin) return skin;
  const from = crewMaterial(), smooth = copyNightGlow(from, from.clone());
  smooth.flatShading = false;
  smooth.onBeforeCompile = (shader, renderer) => from.onBeforeCompile(shader, renderer);
  smooth.customProgramCacheKey = () => `${from.customProgramCacheKey()}|skin`;
  return (skin = smooth);
}

const ARM_PARTS = ['upper_arm_l', 'forearm_l', 'hand_l', 'upper_arm_r', 'forearm_r', 'hand_r'] as const;

/** The arms and hands of this bay's crew member, each part around its own joint, for the first-person hands (#650) */
export async function crewArmParts(bay: number): Promise<Record<(typeof ARM_PARTS)[number], THREE.BufferGeometry>> {
  const parts = await loadLook(crewLookIndex(bay));
  return Object.fromEntries(ARM_PARTS.map((name) => [name, parts.get(name)!])) as Record<(typeof ARM_PARTS)[number], THREE.BufferGeometry>;
}

/** Resolves once every crew body asked for so far has loaded or failed (for captures) */
export const crewModelsSettled = (): Promise<unknown> => Promise.allSettled(looks.values());

/** Swaps the box body for the crew member of this garage bay once it has loaded. If it can't load, the box body stays. */
export async function dressCrew(rig: AgentRig, bay: number): Promise<void> {
  const index = crewLookIndex(bay);
  let parts: Parts;
  try {
    parts = await loadLook(index);
  } catch (err) {
    looks.delete(index); // try again for the next one
    console.warn(`Could not load crew character ${index + 1}`, err);
    return;
  }
  const { leftLeg, rightLeg, leftArm, rightArm, torso, hips, head } = rig;
  const joints: Record<string, THREE.Object3D> = {
    pelvis: hips, torso, head, hair: head, mask: head,
    thigh_l: leftLeg, thigh_r: rightLeg, shin_l: leftLeg.userData.knee, shin_r: rightLeg.userData.knee,
    upper_arm_l: leftArm, upper_arm_r: rightArm, forearm_l: leftArm.userData.elbow, forearm_r: rightArm.userData.elbow,
    hand_l: leftArm.userData.wrist, hand_r: rightArm.userData.wrist,
  };
  rig.root.userData.look = index;
  rig.stance = CREW_STANCE[CREW_LOOKS[index].model];
  const masked = rig.maskMesh.visible;
  const outlined = Boolean(rig.maskMesh.userData.hasSilhouette);
  for (const joint of new Set(Object.values(joints))) {
    for (const box of joint.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[]) {
      joint.remove(box); // its outline goes with it
      box.geometry.dispose();
    }
  }
  for (const [name, geometry] of parts) {
    const mesh = new THREE.Mesh(geometry, crewMaterial());
    mesh.castShadow = true;
    joints[name].add(mesh);
    if (name === 'mask') rig.maskMesh = mesh;
    if (name === 'hair') rig.hair = mesh;
  }
  rig.root.userData.cabinLit = false; // new parts wear the outdoor paint
  setMasked(rig, masked);
  if (outlined) addOccludedSilhouette(rig);
  prewarmAsyncSubtree(rig.root, false);
}
