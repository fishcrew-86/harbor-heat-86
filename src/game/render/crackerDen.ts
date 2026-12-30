import * as THREE from 'three';
import { findPlacement } from '../data/sites';
import type { CityConfig, LockedCrateKind } from '../data/types';
import { createAgentRig, type AgentRig } from './entityMeshes';
import { createLockedCrateRig } from './lockedCrateMesh';
import { nearOnly } from './nearDetail';
import { litByTunnel } from './tunnelLight';

/**
 * The Cracker (#15) in his den off the north line: a man in a leather apron with a loupe over one eye, a crowbar in his
 * hand, an opened crate and its padlock on the bench, more waiting beside him and his tools on the wall. The bench itself
 * is a tunnel piece (data/tunnelNetwork.ts), so it is solid; the rest is out of reach behind it.
 */
const mat = (color: number, roughness = 0.75, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
const TOP = 0.78;

/** Him and his things in his own frame: he looks along +z, over the bench a metre in front of him, at the customer */
export function crackerAndDen(): { root: THREE.Group; man: AgentRig; inHand: THREE.Group; bench: THREE.Group; opened: THREE.Group } {
  const root = new THREE.Group();
  const steel = mat(0xc4ccd2, 0.5, 0.2), iron = mat(0x4c525a, 0.6, 0.2), brass = mat(0xd8bc78, 0.5, 0.2), wood = mat(0xb59a78, 0.95), dark = mat(0x6b5a48, 0.95);
  const leather = mat(0x8a7058, 0.8), red = mat(0xc85a4a, 0.5, 0.3);
  const box = (parent: THREE.Object3D, m: THREE.Material, size: [number, number, number], at: [number, number, number], turn: [number, number, number] = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
    mesh.position.set(...at);
    mesh.rotation.set(...turn);
    parent.add(mesh);
    return mesh;
  };
  const crowbar = (parent: THREE.Object3D, at: [number, number, number], turn: [number, number, number], m = red) => {
    const bar = new THREE.Group();
    bar.position.set(...at);
    bar.rotation.set(...turn);
    box(bar, m, [0.035, 0.72, 0.035], [0, 0, 0]);
    box(bar, m, [0.035, 0.035, 0.12], [0, 0.36, 0.05]);
    box(bar, m, [0.045, 0.1, 0.02], [0, 0.32, 0.11], [0.35, 0, 0]);
    box(bar, m, [0.05, 0.1, 0.018], [0, -0.38, 0.015], [-0.3, 0, 0]);
    parent.add(bar);
    return bar;
  };
  const padlock = (parent: THREE.Object3D, x: number, y: number, z: number, m: THREE.Material, open: boolean, turn = 0) => {
    const lock = new THREE.Group();
    lock.position.set(x, y, z);
    lock.rotation.y = turn;
    box(lock, m, [0.11, 0.1, 0.05], [0, 0.05, 0]);
    box(lock, iron, [0.018, 0.035, 0.004], [0, 0.045, 0.027]);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 5, 10, Math.PI), steel);
    shackle.position.set(open ? 0.036 : 0, open ? 0.13 : 0.1, 0);
    shackle.rotation.y = open ? 0.9 : 0;
    lock.add(shackle);
    parent.add(lock);
  };

  const man = createAgentRig(0x7d8a5c, 0xe6dcc6);
  // leather apron over the jacket, with a pocket of picks
  box(man.torso, leather, [0.4, 0.5, 0.03], [0, 1.24, 0.165]);
  box(man.hips, leather, [0.46, 0.55, 0.03], [0, 0.78, 0.165]);
  box(man.torso, dark, [0.22, 0.13, 0.03], [0, 1.12, 0.185]);
  for (const x of [-0.07, -0.02, 0.03, 0.08]) box(man.torso, steel, [0.012, 0.12, 0.012], [x, 1.2, 0.195]);
  // a watchmaker's loupe over one eye, on a strap
  box(man.head, dark, [0.3, 0.035, 0.31], [0, 0.28, 0]);
  const loupe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.034, 0.1, 10), brass);
  loupe.rotation.x = Math.PI / 2;
  loupe.position.set(0.06, 0.22, 0.19);
  man.head.add(loupe);
  man.head.rotation.x = 0.12;
  const elbow = (arm: THREE.Group) => arm.userData.elbow as THREE.Group;
  man.rightArm.rotation.x = -0.55; elbow(man.rightArm).rotation.x = -1.05;
  man.leftArm.rotation.x = -0.7; elbow(man.leftArm).rotation.x = -0.55;
  const inHand = crowbar(man.rightArm.userData.wrist as THREE.Group, [0, 0, 0.02], [1.35, 0, 0.25]);
  man.root.position.x = 0.4; // beside the customer's shoulder, not behind it
  root.add(man.root);

  // on the bench: a crate with its lid prised off and straw in it, the lock that was on it, and others he has done
  const bench = new THREE.Group();
  bench.position.set(0, TOP, 1);
  root.add(bench);
  const crate = new THREE.Group();
  crate.position.set(-0.52, 0, 0.02);
  crate.rotation.y = -0.12;
  bench.add(crate);
  for (const s of [-1, 1]) { box(crate, wood, [0.6, 0.3, 0.03], [0, 0.15, s * 0.2]); box(crate, wood, [0.03, 0.3, 0.4], [s * 0.285, 0.15, 0]); }
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(crate, dark, [0.05, 0.32, 0.05], [s * 0.29, 0.16, t * 0.21]);
  box(crate, mat(0xd8b95a, 1), [0.54, 0.05, 0.36], [0, 0.24, 0]);
  box(crate, brass, [0.16, 0.12, 0.12], [-0.08, 0.31, 0.02], [0, 0.5, 0.2]);
  box(crate, wood, [0.62, 0.03, 0.42], [0.02, 0.27, -0.27], [1.25, 0, 0]);
  padlock(bench, -0.08, 0, 0.24, brass, true, 0.3);
  padlock(bench, 0.2, 0, 0.27, steel, true, -0.4);
  padlock(bench, 0.46, 0, 0.22, brass, false, 0.2);
  // a roll of picks
  box(bench, leather, [0.42, 0.012, 0.24], [0.4, 0.008, -0.08]);
  for (let i = 0; i < 6; i++) box(bench, steel, [0.012, 0.012, 0.18], [0.25 + i * 0.06, 0.02, -0.08], [0, (i - 2.5) * 0.03, 0]);

  // waiting their turn, his mark to the customer
  const waiting: [LockedCrateKind, number, number, number, number][] = [['crate_dockside', -1.75, 0, 0.75, 1.75], ['crate_syndicate', -1.75, 0.5, 0.75, 1.4], ['crate_dockside', -1.95, 0, -0.1, 1.5], ['crate_vault', 1.8, 0, 0.7, -1.7]];
  for (const [kind, x, y, z, yaw] of waiting) {
    const { root: rig, halo } = createLockedCrateRig(kind);
    if (halo) rig.remove(halo);
    rig.position.set(x, y + 0.14, z);
    rig.rotation.y = yaw;
    root.add(rig);
  }

  // his tools on a board on the back wall, 1.2 m behind him
  const board = new THREE.Group();
  board.position.set(0, 1.75, -1.15);
  root.add(board);
  box(board, mat(0xc4b8a0, 0.95), [2.7, 1.15, 0.04], [0, 0, 0]);
  crowbar(board, [-1.05, 0, 0.05], [0, 0, 0.1]);
  crowbar(board, [-0.8, 0, 0.05], [0, 0, -0.05], iron);
  for (const s of [-1, 1]) { // bolt cutters
    box(board, red, [0.035, 0.6, 0.03], [0.85 + s * 0.07, -0.12, 0.05], [0, 0, s * 0.12]);
    box(board, steel, [0.05, 0.2, 0.03], [0.85 + s * 0.025, 0.28, 0.05], [0, 0, -s * 0.16]);
  }
  box(board, dark, [0.035, 0.42, 0.035], [1.15, -0.05, 0.05]); box(board, iron, [0.2, 0.08, 0.07], [1.15, 0.18, 0.06]); // a hammer
  for (let i = 0; i < 4; i++) padlock(board, 0.62 - i * 0.02 - (i % 2) * 0.16, 0.18 - Math.floor(i / 2) * 0.3, 0.05, i % 2 ? steel : brass, i > 1);
  return { root, man, inHand, bench, opened: crate };
}

export function dressCrackerDen(city: CityConfig): THREE.Group {
  const spot = findPlacement(city.sites, city.placements.cracker)?.node;
  if (!spot) return new THREE.Group();
  const root = nearOnly(crackerAndDen().root, 45);
  root.position.set(spot.x, spot.baseY, spot.z);
  root.rotation.y = spot.yaw ?? 0;
  // what doesn't catch the lamps by itself (he does) takes the tunnel's light, as the bench does
  const below = new Map<THREE.Material, THREE.Material>();
  const lit = (m: THREE.Material): THREE.Material => {
    if (!(m instanceof THREE.MeshStandardMaterial) || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > 0.3) return m;
    let own = below.get(m);
    if (!own) {
      own = litByTunnel(m.clone());
      own.userData = { batchAsIs: true };
      below.set(m, own);
    }
    return own;
  };
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = Array.isArray(o.material) ? o.material.map(lit) : lit(o.material);
  });
  return root;
}
