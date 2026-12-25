import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import url from '../../assets/models/maskUp.glb?url';
import type { MaskUpState } from '../data/types';
import { playGameSfx } from '../audio/sfxPlayer';
import { MASK_HOLD_SEC, maskHold, maskPull } from '../sim/maskUp';
import { CREW_LOOKS, crewColor, crewLookIndex } from './crewLooks';
import { pullAt, track, type Key } from './maskPose';

/**
 * Your own mask-up (#545): the ring while [X] is held, its sounds, and in first person the gloved hands (art/baku/maskUp.js)
 * that show the mask, turn it round and pull it over the lens. The third-person pull is in maskPose.ts.
 */

/** The mask in front of the eye, in metres (x right, y up, -z ahead), then its pitch and turn. Turned by half, its neck opening faces you. */
const MASK: Key[] = [
  [0, 0.3, -0.62, -0.4, 0.3, -0.7],
  [0.17, 0.05, 0.05, -0.6, 0.06, -0.3],
  [0.33, 0.02, 0.06, -0.57, 0.04, -0.12],
  [0.54, 0, 0.0, -0.44, 1.15, Math.PI],
  [0.72, 0, 0.08, -0.2, 0.8, Math.PI],
  [0.84, 0, -0.02, 0.05, 0.1, Math.PI],
];
/** How much each hand holds the mask; the rest of the way it is out of view below */
const RIGHT: Key[] = [[0, 1], [0.8, 1], [0.95, 0]];
const LEFT: Key[] = [[0.24, 0], [0.42, 1], [0.8, 1], [0.95, 0]];
/** Cloth over your eyes: how dark, then how far the eye slot has settled open */
const DARK: Key[] = [[0.68, 0], [0.8, 1]];
const SLOT: Key[] = [[0.84, 0], [1, 1]];
/** Drawn this many times bigger and further away: looks the same, and keeps it beyond the camera's near plane */
const SCALE = 4;
/** Where the pinch sits in the hand's own space */
const PINCH = new THREE.Vector3(0.004, -0.032, 0.09);

const CUES: [at: number, sfx: string][] = [[0.02, 'mask_out'], [0.2, 'mask_on'], [0.86, 'mask_fit']];
const CUES_OFF: [at: number, sfx: string][] = [[0.04, 'mask_fit'], [0.12, 'mask_on'], [0.72, 'mask_out']];
const GLOW = 0.22;
const RING = 2 * Math.PI * 27;

/** In front of everything but itself, so hands never sink into a wall you stand against */
function inFront(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z = (gl_Position.z + gl_Position.w) * 0.04 - gl_Position.w;');
  };
}

const DARK_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const CLOTH = `
    uniform float dark, slot;
    varying vec2 vUv;
    const vec3 CLOTH_COLOR = vec3(0.002, 0.0025, 0.004);
    float cloth() {
      float edge = length((vUv - 0.5) / vec2(0.3 + 1.2 * slot, 0.02 + 1.2 * slot * slot));
      return dark * (slot > 0.0 ? smoothstep(0.55, 1.0, edge) : 1.0);
    }`;
const DARK_SHADER = {
  uniforms: { tDiffuse: { value: null }, dark: { value: 0 }, slot: { value: 0 } },
  vertexShader: DARK_VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse;${CLOTH}
    void main() {
      vec4 seen = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(mix(seen.rgb, CLOTH_COLOR, cloth()), seen.a);
    }`,
};

export class MaskUpFx {
  private readonly view = new THREE.Group();
  private readonly mask = new THREE.Group();
  private readonly hands: [side: 1 | -1, hand: THREE.Group][] = [];
  private readonly sleeves: THREE.MeshStandardMaterial[] = [];
  private readonly ring = document.createElement('div');
  private readonly arc: SVGCircleElement;
  private readonly left: HTMLElement;
  private readonly label: HTMLElement;
  /** Cloth over the lens. Switched off when there is none, so it costs nothing. */
  public readonly dark = new ShaderPass(DARK_SHADER);
  /** The same cloth to blend over the picture on low quality, which has no passes */
  public readonly darkOverlay = new THREE.ShaderMaterial({
    uniforms: { dark: this.dark.uniforms.dark, slot: this.dark.uniforms.slot },
    vertexShader: DARK_VERT,
    fragmentShader: `${CLOTH}
    void main() { gl_FragColor = vec4(CLOTH_COLOR, cloth()); }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
  private lastPull = -1;
  private readonly hem = new THREE.Vector3();
  private readonly away = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;

  constructor(scene: THREE.Scene, overlayRoot: HTMLElement) {
    this.view.visible = false;
    this.view.scale.setScalar(SCALE);
    this.mask.rotation.order = 'YXZ';
    this.view.add(this.mask);
    scene.add(this.view);
    this.ring.className = 'hh-maskup';
    this.ring.innerHTML = '<svg viewBox="0 0 64 64"><circle class="hh-mu-back" cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="27"/><circle class="hh-mu-arc" cx="32" cy="32" r="27"/></svg><b></b><span></span>';
    this.arc = this.ring.querySelector('.hh-mu-arc')!;
    this.left = this.ring.querySelector('b')!;
    this.label = this.ring.querySelector('span')!;
    this.dark.enabled = false;
    const style = document.createElement('style');
    style.textContent = `
      .hh-maskup { position: absolute; left: 50%; top: 50%; width: 72px; height: 72px; margin: -36px 0 0 -36px; pointer-events: none; z-index: 31; display: none; color: #fff7e6; text-align: center; font: 700 15px/72px 'Bahnschrift', 'DIN Alternate', 'Arial Narrow', sans-serif; text-shadow: 0 0 3px #000, 0 1px 2px #000; will-change: transform; } /* a layer of its own: it changes every frame, the HUD does not */
      .hh-maskup svg { position: absolute; inset: 0; transform: rotate(-90deg); }
      .hh-maskup circle { fill: none; stroke: rgba(255,247,230,0.25); stroke-width: 4; }
      .hh-maskup .hh-mu-back { stroke: rgba(0,0,0,0.35); stroke-width: 7; }
      .hh-maskup .hh-mu-arc { stroke: #fff7e6; stroke-dasharray: ${RING}; }
      .hh-maskup b { position: relative; font-variant-numeric: tabular-nums; }
      .hh-maskup span { position: absolute; top: 80px; left: 50%; transform: translateX(-50%); font-size: 14px; line-height: 1; letter-spacing: 0.08em; white-space: nowrap; }
    `;
    overlayRoot.append(style, this.ring);
    new GLTFLoader().loadAsync(url).then(({ scene: model }) => this.dress(model)).catch((err) => console.warn('Could not load the mask-up hands', err));
  }

  private dress(model: THREE.Group): void {
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // also gets the shaders ready during the hold
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material.name === 'sleeve' && !this.sleeves.includes(material)) this.sleeves.push(material);
      inFront(material);
      // held this close it would be a black shape at night, so it carries a little light of its own
      material.emissive.copy(material.color);
      material.emissiveIntensity = GLOW;
    });
    const right = model.getObjectByName('hand')!;
    this.mask.add(model.getObjectByName('mask')!);
    for (const side of [1, -1] as const) {
      const hand = new THREE.Group();
      hand.add(side === 1 ? right : right.clone());
      hand.scale.x = side; // the left is the right one mirrored
      this.view.add(hand);
      this.hands.push([side, hand]);
    }
  }

  /** Call after the camera has moved. `firstPerson`: the player sees through the character's eyes and has both hands free. */
  public update(m: MaskUpState | undefined, camera: THREE.Camera, firstPerson: boolean, bay: number, overlays: boolean): void {
    const pull = maskPull(m);
    this.playCues(m, pull);
    const holding = Boolean(m) && pull === null;
    this.ring.style.display = holding && overlays ? 'block' : 'none';
    if (m && holding) {
      this.arc.style.strokeDashoffset = String(RING * (1 - maskHold(m)));
      const left = Math.max(0, MASK_HOLD_SEC - m.sec).toFixed(1);
      const label = m.to ? 'PREPARING MASK' : 'REMOVING MASK';
      if (this.left.textContent !== left) this.left.textContent = left;
      if (this.label.textContent !== label) this.label.textContent = label;
    }
    const t = pullAt(m);
    this.view.visible = Boolean(m) && firstPerson;
    this.dark.enabled = t !== null && firstPerson && t > DARK[0][0];
    if (!m || !firstPerson) return;
    const at = t ?? (m.to ? 0 : 1);
    if (t !== null) this.shade(t);
    if (this.hands.length === 0) return;
    for (const s of this.sleeves) s.emissive.copy(s.color.set(crewColor(CREW_LOOKS[crewLookIndex(bay)], 'top')));
    this.view.position.copy(camera.position);
    this.view.quaternion.copy(camera.quaternion);
    this.pose(at);
  }

  private pose(t: number): void {
    const [x, y, z, pitch, turn] = track(MASK, t);
    this.mask.position.set(x, y, z);
    this.mask.rotation.set(pitch, turn, 0);
    this.mask.visible = t < 0.84;
    this.mask.updateMatrix();
    for (const [side, hand] of this.hands) {
      const [hold] = track(side === 1 ? RIGHT : LEFT, t);
      hand.visible = hold > 0.01;
      // the hem at whichever side of the mask is on this hand's side now, as it turns between the fingers
      this.hem.set(Math.cos(turn) * side * 0.092, -0.17, Math.sin(turn) * side * 0.096).applyMatrix4(this.mask.matrix);
      this.away.set(side * 0.34, -0.75, -0.3);
      this.hem.lerpVectors(this.away, this.hem, hold);
      this.elbow.set(side * 0.27, -0.55, -0.16);
      const [across, back, ahead] = this.axes;
      ahead.subVectors(this.hem, this.elbow).normalize();
      back.set(side, 0.25, 0.45);
      back.addScaledVector(ahead, -back.dot(ahead)).normalize(); // the back of the hand faces out and a little towards you
      across.crossVectors(back, ahead);
      hand.quaternion.setFromRotationMatrix(this.basis.makeBasis(across, back, ahead));
      hand.position.copy(PINCH).multiply(hand.scale).applyQuaternion(hand.quaternion).negate().add(this.hem);
    }
  }

  private shade(t: number): void {
    const { dark, slot } = this.dark.uniforms;
    slot.value = track(SLOT, t)[0];
    dark.value = track(DARK, t)[0] * (1 - Math.max(0, slot.value - 0.6) / 0.4);
  }

  private playCues(m: MaskUpState | undefined, pull: number | null): void {
    const now = pull ?? -1;
    if (m && now > this.lastPull) for (const [at, sfx] of m.to ? CUES : CUES_OFF) if (at > this.lastPull && at <= now) playGameSfx(sfx);
    this.lastPull = now;
  }

  public setVisible(visible: boolean): void {
    if (!visible) this.ring.style.display = 'none';
  }
}
