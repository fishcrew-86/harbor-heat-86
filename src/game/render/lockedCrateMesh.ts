import * as THREE from 'three';
import { MARK_LINES } from '../data/cracker';
import type { ItemKind, LockedCrateKind } from '../data/types';
import { artModel, hasArt } from './artModels';
import { ownPaint } from './itemMeshes';

/**
 * Locked Smuggled Crates (#15), with the Cracker's mark chalked on them. Each tier reads apart at a glance: a padlocked plank crate,
 * a ribbed flight case with cyan seams, and a black safe with gold corners and a dial. Each has something that glows,
 * so a crate is easy to spot on a dark dock. Pivots sit 0.14 m above the base (the sim's rest height).
 */

const BASE = -0.14;

/** Model (art/baku/cracker.js; its lid is `<model>_lid`), size, the height it opens at, and the marks on it: how big on the lid and on the ends, and where on the lid */
interface CrateLook { model: string; size: readonly [number, number, number]; cut: number; color: number; lid: number; end: number; x: number; z: number }
export const CRATE_MODELS: Readonly<Record<LockedCrateKind, CrateLook>> = {
  crate_dockside: { model: 'ck_crate_dockside', size: [0.7, 0.5, 0.52], cut: 0.425, color: 0x8e5e33, lid: 0.44, end: 0.38, x: -0.07, z: 0 },
  crate_syndicate: { model: 'ck_crate_syndicate', size: [0.6, 0.34, 0.42], cut: 0.238, color: 0x36414f, lid: 0.34, end: 0.2, x: 0, z: 0 },
  crate_vault: { model: 'ck_crate_vault', size: [0.62, 0.42, 0.46], cut: 0.309, color: 0x25262d, lid: 0.3, end: 0.26, x: 0, z: 0 },
};

/** The Cracker's mark in chalk, `size` metres across, a hair off the face it is on. The picture is shared by every crate. */
let chalk: THREE.MeshBasicMaterial | undefined;
function chalkMark(root: THREE.Group, size: number, pos: [number, number, number], rot: [number, number, number]): void {
  if (!chalk) {
    const N = 256, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fffaf0';
    g.lineCap = g.lineJoin = 'round';
    // a few loose passes, as a stick of chalk leaves it
    for (const [pass, alpha] of [[0, 0.95], [1, 0.5], [2, 0.35]]) for (const [i, line] of MARK_LINES.entries()) {
      g.globalAlpha = alpha;
      g.lineWidth = pass ? 7 : 19;
      g.beginPath();
      for (const [x, y] of line) g.lineTo(N / 2 + x * N * 0.285 + Math.sin(pass * 5 + i) * 3, N * 0.565 + y * N * 0.285 + Math.cos(pass * 3 + i) * 3);
      g.stroke();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    chalk = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), chalk);
  plane.position.set(...pos);
  plane.rotation.set(...rot);
  plane.name = 'chalk_mark';
  root.add(plane);
}
/** On the lid, and on both ends for when it is carried or stacked. The crate stands on the group's y = 0; `top` is its lid, if that moves by itself. */
export function markCrate(root: THREE.Group, kind: LockedCrateKind, top = root): void {
  const { size: [w, h, d], cut, lid, end, x, z } = CRATE_MODELS[kind];
  chalkMark(top, lid, top === root ? [x, h + 0.014, z] : [x, h + 0.014 - cut, z + d / 2], [-Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) chalkMark(root, end, [s * (w / 2 + 0.034), h * (kind === 'crate_syndicate' ? 0.34 : 0.5), 0], [0, (s * Math.PI) / 2, 0]);
}

/** A soft glow on the ground under a crate left lying around, so it reads from a distance at night. */
const HALO_COLOR: Record<LockedCrateKind, number> = { crate_dockside: 0xffb347, crate_syndicate: 0x22e4ff, crate_vault: 0xff2e88 };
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

export const isLockedCrateMesh = (kind: ItemKind): kind is LockedCrateKind => kind in CRATE_MODELS;

export function createLockedCrateRig(kind: LockedCrateKind): { root: THREE.Group; bounds: THREE.Box3; halo: THREE.Object3D; lid: THREE.Object3D } {
  const root = new THREE.Group(), { model, size: [w, h, d], cut, color } = CRATE_MODELS[kind];
  const crate = hasArt(model) ? artModel(model) : new THREE.Group(), lid = hasArt(model) ? artModel(`${model}_lid`) : new THREE.Group();
  lid.position.set(0, cut, -d / 2);
  crate.add(lid);
  if (hasArt(model)) ownPaint(crate);
  else { // a plain box until the models load
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    box.position.y = h / 2;
    crate.add(box);
  }
  crate.position.y = BASE;
  markCrate(crate, kind, lid);
  const glow = halo(HALO_COLOR[kind]);
  root.add(crate, glow);
  return { root, bounds: new THREE.Box3(new THREE.Vector3(-w / 2, BASE, -d / 2), new THREE.Vector3(w / 2, BASE + h, d / 2)), halo: glow, lid };
}
