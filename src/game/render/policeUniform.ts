import * as THREE from 'three';

/**
 * 1980s patrol uniform for police officers on foot (#463), layered onto the code-built agent rig:
 * a peaked patrol cap on the head, a dark navy closed-look jacket with a tie over the light-blue shirt,
 * a gold chest badge, shoulder patches, a black duty belt with holster and radio, matte dark trousers
 * and black shoes. Kept free of model files so it can be checked headless.
 */

/** The rig parts the uniform hangs on (a subset of AgentRig) */
export interface UniformRig {
  root: THREE.Group;
  torso: THREE.Group;
  hips: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
}

/** Names of the meshes the uniform adds, so tests and tools can find them */
export const POLICE_UNIFORM_PARTS = ['policeCap', 'policeBadge', 'policeDutyBelt', 'policeTie', 'policePatch'] as const;

const NAVY = 0x18244a;
/** Near-black navy, very rough and non-metallic so it stays dark under street light and muzzle flash */
const TROUSER = 0x10141f;

function mat(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
}

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, name?: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  return mesh;
}

/** Only officers wear the uniform: crews, gangs and civilians keep their own clothes */
export function wearsPoliceUniform(agent: { isPolice: boolean; isLocal: boolean }): boolean {
  return agent.isPolice && !agent.isLocal;
}

/** Dresses the rig as an officer when the agent is police; returns whether it did */
export function dressForRole(rig: UniformRig, agent: { isPolice: boolean; isLocal: boolean }): boolean {
  if (!wearsPoliceUniform(agent)) return false;
  dressPolice(rig);
  return true;
}

/** Adds the uniform parts and recolours the base clothes. Safe to call twice. */
export function dressPolice(rig: UniformRig): void {
  if (rig.root.userData.policeUniform) return;
  rig.root.userData.policeUniform = true;

  const navy = mat(NAVY, 0.8, 0.04);
  const trouser = mat(TROUSER, 0.95, 0);
  const black = mat(0x0b0b0e, 0.45, 0.25);
  const leather = mat(0x0d0d10, 0.35, 0.3);
  // badges and patches catch a little light, so an officer still reads as police after dark
  const gold = mat(0xf2c744, 0.35, 0.35);
  gold.emissive.setHex(0x8a6a10);
  gold.emissiveIntensity = 0.8;
  // reflective trim on the cap band: the cap still reads as police in the dark
  const trim = mat(0xd8dde6, 0.4, 0.3);
  trim.emissive.setHex(0x6a7280);
  trim.emissiveIntensity = 0.7;
  const silver = mat(0xd6dae2, 0.35, 0.35);
  const patchMat = mat(0x7fb2f0, 0.8, 0.02);
  patchMat.emissive.setHex(0x2a4a80);
  patchMat.emissiveIntensity = 0.7;

  // Recolour the base clothes by their names in createAgentRig.
  const swaps: Record<string, THREE.Material> = {
    jacket: navy,
    lapel: navy,
    trouser,
    shoe: black,
    sole: black,
  };
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && swaps[m.name]) m.material = swaps[m.name];
  });

  // Peaked patrol cap on the head group, so it follows every head turn and nod. The hat band is a little wider
  // than the top of the hair (0.29 x 0.3) so the hair never pokes through; the fringe shows below it.
  const cap = new THREE.Group();
  cap.name = 'policeCap';
  cap.add(
    box(0.31, 0.07, 0.35, black, 0, 0.37, -0.01), // hat band
    box(0.34, 0.045, 0.37, navy, 0, 0.42, -0.01), // flared crown
    box(0.27, 0.02, 0.12, leather, 0, 0.34, 0.2), // glossy visor
    box(0.315, 0.018, 0.355, trim, 0, 0.375, -0.01), // reflective band stripe
    box(0.06, 0.06, 0.015, gold, 0, 0.385, 0.168), // cap badge
  );
  cap.children[2].rotation.x = 0.18; // visor dips over the eyes
  rig.head.add(cap);

  // Reflective seam stripe down the outside of each trouser leg, so the side silhouette reads at night.
  // Legs are hip groups placed at +/-x; the shin hangs from a knee group inside the hip.
  const legs: { mesh: THREE.Mesh; side: number; half: number; h: number }[] = [];
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name !== 'trouser' || !m.parent) return;
    const hip = m.parent.parent && m.parent.userData.knee === undefined && m.parent.parent.userData.knee !== undefined ? m.parent.parent : m.parent;
    if (hip.userData.knee === undefined) return; // pelvis: not a leg
    const isShin = hip !== m.parent;
    legs.push({ mesh: m, side: Math.sign(hip.position.x) || 1, half: isShin ? 0.08 : 0.09, h: isShin ? 0.36 : 0.4 });
  });
  for (const l of legs) l.mesh.add(box(0.008, l.h, 0.03, trim, l.side * l.half, 0, 0, 'policeStripe'));

  // Gold shield on the left chest (the body's left is +X) and a dark tie down the light-blue shirt.
  rig.torso.add(box(0.09, 0.1, 0.016, gold, 0.14, 1.42, 0.138, 'policeBadge'));
  rig.torso.add(box(0.05, 0.38, 0.012, black, 0, 1.3, 0.118, 'policeTie'));

  // Light-blue patch on the outside of each upper arm.
  for (const [arm, side] of [[rig.leftArm, 1], [rig.rightArm, -1]] as const) {
    arm.add(box(0.012, 0.11, 0.09, patchMat, side * 0.076, -0.1, 0, 'policePatch'));
  }

  // Black duty belt over the old belt, with a holster on the right hip, a radio and a cuff pouch.
  const duty = new THREE.Group();
  duty.name = 'policeDutyBelt';
  duty.add(
    box(0.44, 0.08, 0.27, leather, 0, 0.97, 0), // worn over the jacket hem
    box(0.07, 0.045, 0.012, silver, 0, 0.97, 0.141), // buckle
    box(0.06, 0.15, 0.07, leather, -0.16, 0.9, 0.165), // holster
    box(0.04, 0.05, 0.05, black, -0.16, 0.995, 0.17), // pistol grip
    box(0.07, 0.11, 0.045, black, 0.16, 0.97, -0.157), // radio
    box(0.012, 0.09, 0.012, black, 0.18, 1.07, -0.165), // radio antenna
    box(0.09, 0.06, 0.045, leather, 0, 0.97, -0.157), // cuff pouch
  );
  rig.hips.add(duty);
}

/** Turns a fresh body into a security guard (#558): peaked cap, badge, tie, duty belt, uniform trousers and black shoes.
 *  Recolours by mesh name so it works after createAgentRig batches child meshes. */
export function dressGuard(rig: UniformRig): void {
  const cloth = mat(0x23262e, 0.85, 0.02);
  const black = mat(0x14151a, 0.45, 0.1);
  const metal = mat(0xe0b23c, 0.3, 0.7);
  const swaps: Record<string, THREE.Material> = {
    trouser: cloth,
    shoe: black,
    sole: black,
    belt: black,
  };
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && swaps[m.name]) m.material = swaps[m.name];
  });
  rig.head.add(
    box(0.34, 0.1, 0.36, cloth, 0, 0.43, -0.01),
    box(0.3, 0.08, 0.31, cloth, 0, 0.35, -0.01),
    box(0.27, 0.025, 0.13, black, 0, 0.32, 0.19),
    box(0.07, 0.07, 0.02, metal, 0, 0.42, 0.175),
  );
  rig.torso.add(
    box(0.065, 0.36, 0.02, black, 0, 1.36, 0.145),
    box(0.075, 0.09, 0.02, metal, 0.17, 1.42, 0.15),
  );
  rig.hips.add(box(0.07, 0.17, 0.12, black, -0.23, 0.88, 0)); // the holster
}
