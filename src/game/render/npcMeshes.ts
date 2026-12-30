import * as THREE from 'three';
import { catchesLamps } from './lampLight';
import { GANGS } from '../data/itemConfig';
import { artParts, hasArt, type Tint, artMaterial, type Finish } from './artModels';
import { CREW_JOINTS } from './crewLooks';
import type { AgentRig } from './entityMeshes';

const litCloth = new Map<Finish, THREE.MeshStandardMaterial>();
/** The shared art finish for people, who stand under the street lamps at night */
function lampLit(finish: Finish): THREE.MeshStandardMaterial {
  let m = litCloth.get(finish);
  if (!m) litCloth.set(finish, (m = catchesLamps(artMaterial(finish).clone() as THREE.MeshStandardMaterial)));
  return m;
}

/**
 * Blender-built bodies for everyone who isn't crew (art/baku/people.js), cut at the crew's joints. The art library is
 * loaded before the city, so they go straight onto the rig. Without it (tests, a failed download) the box body stays.
 */
type Outfit = 'cop' | 'rat' | 'king' | 'chrome' | 'driver' | 'civ' | 'fare';
interface Look { outfit: Outfit; paint: Tint }

/** Paints that are only darker or lighter versions of another */
const SHADES: Record<string, [string, number]> = {
  skin_dark: ['skin', 0.8], lip: ['skin', 0.78], hair_light: ['hair', 1.35], shirt_dark: ['shirt', 0.8], trousers_dark: ['trousers', 0.78], top_dark: ['top', 0.7],
};
export function shade(hex: number, k: number): number {
  return [16, 8, 0].reduce((out, s) => out | (Math.min(255, Math.round(((hex >> s) & 255) * k)) << s), 0);
}

const LOOKS: Record<Outfit, Tint> = {
  // colours of the uniform in #463: dark navy, near-black trousers, light blue shirt and patches, gold shield
  cop: { top: 0x22335f, top_dark: 0x16213f, shirt: 0x93c5fd, trousers: 0x161c2c, shoe: 0x15151a, sole: 0x0b0b0e, belt: 0x121216, lens: 0x15151b, metal: 0xe0b63c, accent: 0x7fb2f0, skin: 0xe0a983, hair: 0x3a2618, iris: 0x4a6a8a },
  rat: { top: 0x2c2531, top_dark: 0x463b4e, shirt: 0xe8e0d4, trousers: 0x5b7296, shoe: 0x2a211f, sole: 0x14100f, belt: 0x1d1719, accent: 0xe0344f, skin: 0xefc3a2, hair: 0x8a4a22, iris: 0x4f7a52 },
  king: { top: 0x24423e, top_dark: 0x16302d, shirt: 0x17a877, trousers: 0x6b5f4c, shoe: 0x7a4f2c, sole: 0x241a14, belt: 0x8a5a30, accent: 0xe9c04a, metal: 0xc9ced4, skin: 0xc68863, hair: 0x2b1d14 },
  chrome: { top: 0x332e2b, top_dark: 0x191615, shirt: 0xf1e8d6, trousers: 0x24222a, shoe: 0xe9e4d8, sole: 0x8d8a86, belt: 0x17130f, accent: 0xf59e0b, metal: 0xe2b33c, steel: 0xd3d9e2, skin: 0x8a5a3c, hair: 0x17120f },
  driver: { top: 0x2b4c78, top_dark: 0x1d3556, shirt: 0x2fae62, trousers: 0x7a6a50, shoe: 0xa86d3a, sole: 0x3a2517, belt: 0x6b4526, accent: 0x22a052, skin: 0xe2ab86, hair: 0x6b4a2c },
  civ: { shoe: 0x5a3a26, sole: 0x2a1d15, belt: 0x3b2415, accent: 0xd8cdb8 },
  fare: { top: 0xf2ab2a, top_dark: 0xc27f1a, shirt: 0x1f8f8d, trousers: 0xf0e7d6, shoe: 0x8a3f33, sole: 0x4a241d, belt: 0x8a4a2c, skin: 0xd79b74, hair: 0x5a2f1a, lip: 0xb23a48, iris: 0x4a6a3a },
};
const SKINS = [0xf1c7a5, 0xe0a983, 0xc68863, 0x9a6444, 0x6e452e], HAIRS = [0x2b1d14, 0x5a3a22, 0x8a5a2b, 0xc9a25e, 0x1c1a1a, 0x7a2e1e], TROUSERS = [0x3a5f8f, 0x8a7a5e, 0x5a6472, 0x3d3d46];

/** The outfits the simulation hands out are known by their jacket colour */
const BY_JACKET = new Map<number, Outfit>([
  [0x1e3a8a, 'cop'], [0x1e3a5f, 'driver'], [0xffb322, 'fare'],
  [GANGS.pier_rats.suit, 'rat'], [GANGS.scrapyard_kings.suit, 'king'], [GANGS.chrome_alley_crew.suit, 'chrome'],
]);
/** The Gem Exchange's guards (#558): pale shirt, uniform trousers and black leather. dressGuard adds the cap, badge and tie. */
const GUARD_SHIRT = 0xb9c4cc;
const GUARD: Tint = { trousers: 0x23262e, shoe: 0x14151a, sole: 0x14151a, belt: 0x14151a };
let officers = 0;
/** No two officers in a row look like the same person */
const OFFICERS: readonly Tint[] = [{}, { skin: 0x8a5a3c, hair: 0x17120f, iris: 0x3a2616 }, { skin: 0xefc3a2, hair: 0xa8682e }, { skin: 0xb97a52, hair: 0x1f1712, iris: 0x3a2616 }];

/** The outfit and paints that go with a jacket and shirt colour */
export function lookFor(jacket: number, shirt: number): Look {
  const outfit = BY_JACKET.get(jacket) ?? 'civ';
  let own: Tint = {};
  if (outfit === 'cop') own = OFFICERS[officers++ % OFFICERS.length];
  if (outfit === 'civ') {
    const seed = (jacket * 31 + shirt) % 9973;
    own = { top: jacket, shirt, skin: SKINS[seed % 5], hair: HAIRS[(seed >> 3) % 6], trousers: TROUSERS[seed % 4], ...(jacket === GUARD_SHIRT ? GUARD : {}) };
  }
  const paint: Record<string, number> = { ...LOOKS[outfit], ...own };
  for (const [name, [from, k]] of Object.entries(SHADES)) paint[name] ??= shade(paint[from], k);
  return { outfit, paint };
}

/** Swaps the box body for the shaped one that goes with these colours */
export function dressNpc(rig: AgentRig, jacket: number, shirt: number): void {
  const { outfit, paint } = lookFor(jacket, shirt);
  if (!hasArt(`person_${outfit}_torso`)) return;
  const { leftLeg, rightLeg, leftArm, rightArm, torso, hips, head } = rig;
  const joints: Record<string, THREE.Object3D> = {
    pelvis: hips, torso, head, hair: head, mask: head,
    thigh_l: leftLeg, thigh_r: rightLeg, shin_l: leftLeg.userData.knee, shin_r: rightLeg.userData.knee,
    upper_arm_l: leftArm, upper_arm_r: rightArm, forearm_l: leftArm.userData.elbow, forearm_r: rightArm.userData.elbow,
  };
  for (const joint of new Set(Object.values(joints))) {
    for (const box of joint.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[]) {
      joint.remove(box);
      box.geometry.dispose();
    }
  }
  for (const name of Object.keys(CREW_JOINTS)) {
    const meshes = artParts(name === 'mask' ? 'person_mask' : `person_${outfit}_${name}`, paint).map(({ geometry, material, finish }) => {
      const mesh = new THREE.Mesh(geometry, finish === 'glow' || finish === 'glass' ? material : lampLit(finish));
      mesh.castShadow = finish !== 'glow';
      return mesh;
    });
    // glowing trim hangs from the cloth, so hiding or replacing the cloth takes it along
    const [first, ...trim] = meshes.sort((a, b) => Number(b.castShadow) - Number(a.castShadow));
    if (!first) continue;
    if (trim.length) first.add(...trim);
    joints[name].add(first);
    if (name === 'mask') {
      first.visible = false;
      rig.maskMesh = first;
    }
    if (name === 'hair') rig.hair = first;
  }
  // tells the box-built uniform of #463 that this officer already wears one
  if (outfit === 'cop') rig.root.userData.policeUniform = true;
}
