import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handUrl from '../../assets/models/canvasKnife.glb?url';
import cuttersUrl from '../../assets/models/wireCutters.glb?url';
import type { WirePanel } from '../sim/wirePanel';
import { CUT_Y, placeX } from './alarmWires';

/**
 * Working on an alarm box (#888), as the player sees it: a close view of the real box on its wall, and their gloved hand
 * with the cutters, or bare, at the foot of the wires. It only reads the panel; the rules are in wirePanel.ts.
 */
/** How far in front of the box your eyes come */
const BACK = 0.88;
const LEAN_SEC = 0.35;
const GRIP = 0.09;
/** The wrist of the fist in canvasKnife.glb */
const WRIST = new THREE.Vector3(0.074, 0.183, 0.02);
const OPEN = 0.2;

export function createWirePanelRig(scene: THREE.Scene, panel: WirePanel) {
  const tool = new THREE.Group(), hand = new THREE.Group(), forearm = new THREE.Group();
  const halves: { left?: THREE.Object3D; right?: THREE.Object3D } = {};
  const parts = [tool, hand, forearm];
  for (const p of parts) p.visible = false;
  scene.add(...parts);
  let asked = false;
  const load = () => {
    if (asked) return;
    asked = true;
    const loader = new GLTFLoader();
    void Promise.all([loader.loadAsync(cuttersUrl), loader.loadAsync(handUrl)]).then(([cutters, glove]) => {
      halves.left = cutters.scene.getObjectByName('left');
      halves.right = cutters.scene.getObjectByName('right');
      tool.add(cutters.scene);
      hand.add(glove.scene.getObjectByName('fist')!);
      forearm.add(glove.scene.getObjectByName('forearm')!);
      for (const p of parts) p.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!mat) return;
        mat.emissive.copy(mat.color); // a little light of its own, or it is a black shape in a dark alley
        mat.emissiveIntensity = 0.2;
      });
    }).catch((err) => console.warn('Could not load the wire cutters', err));
  };

  const view = { pos: new THREE.Vector3(), look: new THREE.Vector3() }, from = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const out = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3();
  const tip = new THREE.Vector3(), handle = new THREE.Vector3(), side = new THREE.Vector3(), third = new THREE.Vector3(), basis = new THREE.Matrix4();
  let key = '', near = 0, x = 0, time = 0;

  function pose(byHand: boolean, dt: number): void {
    x += (placeX(panel.hand) - x) * (1 - Math.exp(-30 * dt));
    const cut = panel.cutting === null ? 0 : Math.min(1, panel.cutting / panel.cutSec);
    const bite = panel.cutting === null ? 0 : byHand ? 1 : THREE.MathUtils.smoothstep(cut, 0, 0.35);
    // pulled by hand it comes a little at a time; a wrong one throws your hand back
    const tug = byHand && panel.cutting !== null ? 0.012 * cut + 0.004 * Math.sin(time * 38) : 0;
    const back = 0.024 * (1 - bite) + tug + 0.07 * Math.min(1, panel.jolt * 1.4);
    tip.copy(at).addScaledVector(across, x).addScaledVector(up, CUT_Y - 0.004 - 0.25 * (1 - near) - 0.3 * back).addScaledVector(out, 0.05 + back);
    handle.copy(out).multiplyScalar(0.55).addScaledVector(up, -0.8).addScaledVector(across, 0.18).normalize();
    side.copy(across).addScaledVector(handle, -handle.dot(across)).normalize();
    tool.position.copy(tip);
    tool.quaternion.setFromRotationMatrix(basis.makeBasis(side, handle, third.crossVectors(side, handle)));
    const gape = OPEN * (1 - THREE.MathUtils.smoothstep(cut, 0.35, 0.85));
    if (halves.left) halves.left.rotation.z = -gape;
    if (halves.right) halves.right.rotation.z = gape;
    hand.position.copy(tip).addScaledVector(handle, byHand ? 0 : GRIP);
    hand.quaternion.copy(tool.quaternion);
    third.copy(WRIST).applyQuaternion(hand.quaternion);
    forearm.position.copy(hand.position).add(third);
    third.copy(out).multiplyScalar(0.45).addScaledVector(up, -0.8).addScaledVector(across, 0.45);
    forearm.lookAt(third.add(forearm.position));
  }

  return {
    /** Call before the camera moves. Returns the close view, or null to leave the camera alone. */
    sync(camera: THREE.PerspectiveCamera, dt: number, hasCutters: boolean): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
      if (hasCutters) load();
      const { box } = panel;
      time += dt;
      if (!box) {
        if (key) for (const p of parts) p.visible = false;
        key = '';
        return null;
      }
      load();
      if (key !== box.key) {
        key = box.key;
        near = 0;
        x = placeX(panel.hand);
        from.pos.copy(camera.position);
        from.look.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
      }
      near = Math.min(1, near + dt / LEAN_SEC);
      const s = near * near * (3 - 2 * near), { yaw } = box.at;
      out.set(Math.sin(yaw), 0, Math.cos(yaw));
      across.set(Math.cos(yaw), 0, -Math.sin(yaw));
      at.set(box.at.x, box.at.y, box.at.z);
      const kick = panel.jolt > 0.8 ? Math.sin(time * 70) * 0.006 : 0;
      // a little below the middle, clear of the alarm's countdown and the tips above it
      view.look.copy(at).addScaledVector(up, kick + 0.075);
      view.pos.copy(at).addScaledVector(up, kick + 0.1).addScaledVector(out, BACK);
      view.pos.lerpVectors(from.pos, view.pos, s);
      view.look.lerpVectors(from.look, view.look, s);
      pose(box.byHand, dt);
      hand.visible = forearm.visible = near > 0.3;
      tool.visible = hand.visible && !box.byHand;
      return view;
    },
    dispose(): void { scene.remove(...parts); },
  };
}
