import * as THREE from 'three';
import type { AgentRig } from './entityMeshes';
import { catchesLamps } from './lampLight';

/** The orange vest of community service (#804), worn over the jacket: two pale bands round it and one over each shoulder */
function build(): THREE.Group {
  const paint = (color: number, glow: number) => catchesLamps(new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, emissive: color, emissiveIntensity: glow }));
  const orange = paint(0xff6a13, 0.28), pale = paint(0xf4f1d0, 0.4);
  const vest = new THREE.Group();
  const add = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = m === orange;
    vest.add(mesh);
  };
  for (const side of [-1, 1]) {
    add(0.21, 0.56, 0.31, orange, side * 0.17, 1.26, 0); // open down the front
    add(0.16, 0.06, 0.31, orange, side * 0.17, 1.58, 0);
    add(0.045, 0.6, 0.325, pale, side * 0.15, 1.28, 0);
  }
  add(0.5, 0.56, 0.05, orange, 0, 1.26, -0.15);
  for (const y of [1.1, 1.24]) {
    add(0.565, 0.045, 0.02, pale, 0, y, -0.18);
    for (const side of [-1, 1]) add(0.22, 0.045, 0.325, pale, side * 0.17, y, 0);
  }
  return vest;
}

/** Made the first time somebody has to wear one */
export function wearServiceVest(rig: AgentRig, on: boolean): void {
  let vest = rig.torso.userData.serviceVest as THREE.Group | undefined;
  if (!vest && on) {
    vest = rig.torso.userData.serviceVest = build();
    rig.torso.add(vest);
  }
  if (vest) vest.visible = on;
}
