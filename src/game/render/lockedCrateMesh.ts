import * as THREE from 'three';
import type { ItemKind } from '../data/types';

/**
 * Locked Smuggled Crates and the Decrypter Key (#15). Each tier reads apart at a glance: a padlocked plank crate,
 * a gunmetal tech case with cyan trim, and a black vault box with gold corners and a red lock. Every lock glows,
 * so a crate is easy to spot on a dark dock. Pivots sit 0.14 m above the base (the sim's rest height).
 */

const BASE = -0.14;

const mat = (color: number, roughness = 0.7, metalness = 0.15) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
/** Unlit neon: full brightness whatever the light, like the town's signs. `boost` > 1 pushes it toward bloom. */
const glow = (color: number, boost = 1) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(Math.max(1, boost * 0.8)) });

function box(root: THREE.Group, size: [number, number, number], pos: [number, number, number], m: THREE.Material, shadow = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
  mesh.position.set(...pos);
  mesh.castShadow = shadow;
  root.add(mesh);
  return mesh;
}

function dockside(root: THREE.Group): void {
  const [w, h, d] = [0.7, 0.5, 0.52];
  const cy = BASE + h / 2;
  box(root, [w, h, d], [0, cy, 0], mat(0x9a6b3a, 0.95, 0.02), true);
  const batten = mat(0x5a3e22, 0.95, 0.02);
  for (const y of [BASE + 0.04, BASE + h - 0.04]) box(root, [w + 0.02, 0.05, d + 0.02], [0, y, 0], batten);
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) box(root, [0.05, h + 0.02, 0.05], [x, cy, z], batten);
  // stencilled band and a steel hasp with a padlock on the front
  box(root, [0.3, 0.07, 0.005], [0, cy + 0.04, d / 2 + 0.012], mat(0xe9d8a6, 0.8, 0));
  box(root, [0.1, 0.1, 0.03], [0, cy - 0.06, d / 2 + 0.02], mat(0x8f969c, 0.4, 0.8));
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.009, 4, 10, Math.PI), mat(0xc0c6cc, 0.3, 0.9));
  shackle.position.set(0, cy - 0.005, d / 2 + 0.035);
  root.add(shackle);
  box(root, [0.03, 0.02, 0.01], [0, cy - 0.04, d / 2 + 0.04], glow(0xffb347, 1.4));
  // a glowing customs seal across the lid, so the crate shows up on a dark dock
  box(root, [0.08, 0.01, d + 0.03], [0, BASE + h + 0.005, 0], glow(0xffc04d, 2.6));
  box(root, [0.08, h * 0.5, 0.01], [0, BASE + h * 0.75, d / 2 + 0.014], glow(0xffc04d, 2.6));
}

function syndicate(root: THREE.Group): void {
  const [w, h, d] = [0.6, 0.34, 0.42];
  const cy = BASE + h / 2;
  box(root, [w, h, d], [0, cy, 0], mat(0x2b3442, 0.45, 0.55), true);
  box(root, [w + 0.01, 0.06, d + 0.01], [0, BASE + h - 0.03, 0], mat(0x1a1f29, 0.5, 0.5));
  const cyan = glow(0x22e4ff, 1.3);
  // neon seams round the lid and down the corners
  box(root, [w + 0.014, 0.014, d + 0.014], [0, BASE + h - 0.075, 0], cyan);
  for (const x of [-w / 2, w / 2]) box(root, [0.012, h - 0.09, 0.012], [x, cy - 0.04, d / 2 + 0.002], cyan);
  box(root, [w * 0.7, 0.006, 0.02], [0, BASE + h + 0.003, 0], cyan);
  // keypad lock
  box(root, [0.16, 0.11, 0.02], [0, cy - 0.04, d / 2 + 0.01], mat(0x0c1016, 0.4, 0.6));
  box(root, [0.1, 0.03, 0.006], [0, cy - 0.015, d / 2 + 0.022], glow(0x22e4ff, 1.6));
  for (const x of [-0.04, 0, 0.04]) box(root, [0.025, 0.02, 0.006], [x, cy - 0.065, d / 2 + 0.022], mat(0x55606e, 0.5, 0.4));
  // carry handles
  for (const x of [-w / 2 - 0.02, w / 2 + 0.02]) box(root, [0.03, 0.04, 0.16], [x, cy + 0.06, 0], mat(0x11151b, 0.6, 0.3));
}

function vault(root: THREE.Group): void {
  const [w, h, d] = [0.62, 0.42, 0.46];
  const cy = BASE + h / 2;
  box(root, [w, h, d], [0, cy, 0], mat(0x18181d, 0.35, 0.75), true);
  const gold = mat(0xd4a017, 0.3, 0.9);
  // gold corner caps top and bottom
  for (const y of [BASE + 0.04, BASE + h - 0.04]) for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) {
    box(root, [0.08, 0.08, 0.08], [x, y, z], gold);
  }
  // reinforcing straps
  for (const x of [-0.18, 0.18]) box(root, [0.05, h + 0.01, d + 0.01], [x, cy, 0], mat(0x2a2a31, 0.4, 0.7));
  // a dial lock with a red status light, magenta trim along the lid
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 12), gold);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0, cy - 0.02, d / 2 + 0.015);
  root.add(dial);
  box(root, [0.01, 0.05, 0.01], [0, cy + 0.01, d / 2 + 0.035], mat(0x18181d, 0.4, 0.5));
  box(root, [0.04, 0.025, 0.008], [0, cy + 0.1, d / 2 + 0.006], glow(0xff1f4b, 1.8));
  box(root, [w + 0.012, 0.012, d + 0.012], [0, BASE + h - 0.1, 0], glow(0xff2e88, 1.0));
  box(root, [0.2, 0.006, 0.2], [0, BASE + h + 0.003, 0], glow(0xff1f4b, 0.9));
}

function decrypterKey(root: THREE.Group): void {
  // a palm-sized cracker: magenta shell, a green readout and a card tongue
  const y = BASE + 0.025;
  box(root, [0.16, 0.05, 0.09], [0, y, 0], mat(0x3b0d2a, 0.5, 0.3), true);
  box(root, [0.164, 0.012, 0.094], [0, y + 0.012, 0], glow(0xff2e88, 1.2));
  box(root, [0.08, 0.004, 0.05], [-0.02, y + 0.027, 0], glow(0x39ff88, 1.5));
  box(root, [0.05, 0.008, 0.06], [0.1, y - 0.005, 0], mat(0xd4a017, 0.35, 0.85));
}

/** A soft glow on the ground under a crate left lying around, so it reads from a distance at night. */
const HALO_COLOR: Partial<Record<ItemKind, number>> = { crate_dockside: 0xffb347, crate_syndicate: 0x22e4ff, crate_vault: 0xff2e88 };
let haloTexture: THREE.Texture | null = null;
function halo(color: number): THREE.Mesh {
  if (!haloTexture) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    haloTexture = new THREE.CanvasTexture(c);
  }
  const disc = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({
    color, map: haloTexture, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = BASE + 0.012;
  disc.renderOrder = 1;
  disc.name = 'crate_halo';
  return disc;
}

const BUILDERS: Partial<Record<ItemKind, (root: THREE.Group) => void>> = {
  crate_dockside: dockside,
  crate_syndicate: syndicate,
  crate_vault: vault,
  decrypter_key: decrypterKey,
};

export const isLockedCrateMesh = (kind: ItemKind) => kind in BUILDERS;

export function createLockedCrateRig(kind: ItemKind): { root: THREE.Group; bounds: THREE.Box3; halo?: THREE.Object3D } {
  const root = new THREE.Group();
  BUILDERS[kind]?.(root);
  const bounds = new THREE.Box3().setFromObject(root);
  const color = HALO_COLOR[kind];
  if (color === undefined) return { root, bounds };
  const glowDisc = halo(color);
  root.add(glowDisc);
  return { root, bounds, halo: glowDisc };
}
