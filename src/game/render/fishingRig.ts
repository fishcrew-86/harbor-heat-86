import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import rodUrl from '../../assets/models/rod.glb?url';
import { FISH, FISH_IDS, fishLength, fishPrice, lbText, type FishId } from '../data/fishConfig';
import { playGameSfx } from '../audio/sfxPlayer';
import { castDistance, FLIGHT_SEC, type Fishing, type FishingLine } from '../sim/fishing';
import { TELL_SEC } from '../sim/fishFight';
import { crewArmParts } from './crewMeshes';
import { reachWithArm, type AgentRig } from './entityMeshes';
import { dressArm, makeArm } from './fpsGun';

const fishUrls = import.meta.glob<string>('../../assets/models/fish_*.glb', { query: '?url', import: 'default', eager: true });
const ROD_M = 2.22;
const LINE_POINTS = 20;
const RINGS = 6;
/** Your own eyes' height, and the shoulders under them, when you fish in first person */
const EYES_Y = 1.56;
const SHOULDER = new THREE.Vector3(0.21, 1.27, 0.04);
/** The reel's handle on the rod, the butt below the grip, and the axle the handle turns on */
const KNOB = new THREE.Vector3(0.1, -0.035, 0.135);
const BUTT = new THREE.Vector3(0, -0.03, -0.26);
const AXLE = { x: 0.065, y: -0.127, z: 0.135, end: 0.2 };

/** The player fishing in first person, where their own body is hidden */
export interface FishingEyes { pos: { x: number; y: number; z: number }; yaw: number; bay: number }

/**
 * Everything the player reads a fish from (#556): the rod's bend, the line's angle and sag, the float, splashes and
 * sounds. All of it comes from the fight's own state; nothing here changes the rules.
 */
export function createFishingRig(scene: THREE.Scene, waterY: number) {
  const loader = new GLTFLoader();
  const rod = new THREE.Group();
  const tackle = new THREE.Group();
  const linePos = new THREE.BufferAttribute(new Float32Array(LINE_POINTS * 3), 3);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xfff5c5 });
  const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', linePos), lineMat);
  line.frustumCulled = false;
  const float = new THREE.Group();
  const ball = new THREE.SphereGeometry(0.105, 10, 6);
  const red = new THREE.MeshBasicMaterial({ color: 0xff572f });
  const stick = new THREE.CylinderGeometry(0.018, 0.018, 0.26, 6);
  const stickMesh = new THREE.Mesh(stick, red);
  stickMesh.position.y = 0.16;
  float.add(new THREE.Mesh(ball, red), stickMesh);
  // foam: rings that spread and fade
  const ringGeo = new THREE.RingGeometry(0.88, 1, 24).rotateX(-Math.PI / 2);
  const rings = Array.from({ length: RINGS }, () => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xe9f6ff, transparent: true, opacity: 0, depthWrite: false });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, mat, age: 1, size: 1 };
  });
  let nextRing = 0;
  // the fish's shadow under the surface
  const shadowGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x010409, transparent: true, opacity: 0.6, depthWrite: false });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  // where the cast will land
  const aimMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false });
  const aimGeo = new THREE.RingGeometry(0.68, 1, 24).rotateX(-Math.PI / 2);
  const aim = new THREE.Mesh(aimGeo, aimMat);
  scene.add(aim);
  const watch = new THREE.Vector3();
  // first person: a frame at the player's feet, as their body's would be, with arms of its own
  const self = new THREE.Group(), arms = { right: makeArm(), left: makeArm() }, gaze = new THREE.Vector3();
  arms.right.position.copy(SHOULDER).setX(-SHOULDER.x);
  arms.left.position.copy(SHOULDER).add(new THREE.Vector3(-0.07, 0, 0.1)); // further in, to reach across to the reel
  self.add(arms.right, arms.left);
  self.visible = false;
  scene.add(self);
  let armsBay = NaN;
  const dress = (bay: number) => {
    if (bay === armsBay) return;
    armsBay = bay;
    void crewArmParts(bay).then((parts) => {
      if (armsBay !== bay) return;
      dressArm(arms.right, parts.upper_arm_r, parts.forearm_r, parts.hand_r);
      dressArm(arms.left, parts.upper_arm_l, parts.forearm_l, parts.hand_l);
    }, () => {}); // the stand-in arms stay
  };
  tackle.add(line, float, shadow);
  scene.add(tackle);

  /** Rod vertices in the rod's own space, straight, to bend from */
  const blanks: { mesh: THREE.Mesh; rest: THREE.Vector3[]; toMesh: THREE.Matrix4 }[] = [];
  const fishModels = new Map<FishId, { root: THREE.Object3D; tail: THREE.Object3D | undefined }>();
  let loading = false;
  const load = () => {
    if (loading) return;
    loading = true;
    void loader.loadAsync(rodUrl).then(({ scene: root }) => {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // the blank is one long tube: cut it into short lengths, or only its ends would bend
        mesh.geometry = new TessellateModifier(0.14, 5).modify(mesh.geometry);
        const p = mesh.geometry.getAttribute('position');
        const rest = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
        mesh.frustumCulled = false;
        blanks.push({ mesh, rest, toMesh: mesh.matrixWorld.clone().invert() });
      });
      rod.add(root);
    });
    for (const id of FISH_IDS) {
      void loader.loadAsync(fishUrls[`../../assets/models/fish_${id}.glb`]).then(({ scene: root }) => {
        // a little of its own light, so a catch still shows its colours at night
        root.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!mat?.emissive) return;
          mat.emissive.copy(mat.color).multiplyScalar(0.15);
          mat.emissiveMap = mat.map;
        });
        fishModels.set(id, { root, tail: root.getObjectByName('tail') });
      });
    }
  };

  const v = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const end = new THREE.Vector3();
  const grip = new THREE.Vector3();
  const inBody = new THREE.Matrix4();
  const POLE_R = new THREE.Vector3(-1, -1, -0.5);
  const POLE_L = new THREE.Vector3(1, -1, -0.5);
  /** The reel's handle goes round as the line comes in */
  const turnHandle = (p: THREE.Vector3, wind: number) => {
    if (p.x < AXLE.x || p.z > AXLE.end) return p;
    const y = p.y - AXLE.y, z = p.z - AXLE.z, c = Math.cos(wind), s = Math.sin(wind);
    return p.set(p.x, AXLE.y + y * c - z * s, AXLE.z + y * s + z * c);
  };
  /** Where a point of the blank goes: most of the bend is near the tip */
  const bend = (p: THREE.Vector3, down: number, side: number) => {
    const t = Math.max(0, (p.z - 0.24) / (ROD_M - 0.24));
    const k = t * t;
    p.y -= down * k;
    p.x -= side * k;
    p.z -= (down * down + side * side) * 0.36 * k;
    return p;
  };

  // eased copies of the fight, so nothing the player watches jumps
  let load01 = 0;
  let sideM = 0;
  let sunk = 0;
  let outM = 0;
  let shown: FishingLine | null = null;
  let clicks = 0;
  let creak = 0;
  let foam = 0;
  let wind = 0;
  let gripY = 0;

  const splash = (at: THREE.Vector3, size: number) => {
    const r = rings[nextRing++ % RINGS];
    r.mesh.position.set(at.x, waterY + 0.05, at.z);
    r.size = size;
    r.age = 0;
  };

  function hold(rig: AgentRig, id: FishId, length: number, age: number, inHand: boolean) {
    const model = fishModels.get(id);
    if (!model) return;
    const body = inHand ? self : rig.root;
    if (model.root.parent !== body) body.add(model.root);
    model.root.visible = true;
    if (inHand) return holdUp(model, length, age);
    // turns round to show the camera, and lifts it chest high, side on
    const k = Math.min(1, age / 0.45);
    const up = k * k * (3 - 2 * k);
    rig.root.rotation.y += Math.PI * 0.94 * up;
    model.root.scale.setScalar(length);
    model.root.position.set(0, 0.95 + 0.37 * up, 0.3 + (length < 0.35 ? 0.24 : 0.17) * up);
    model.root.rotation.set(0, Math.PI / 2, 0.05 * Math.sin(age * 3));
    if (model.tail) model.tail.rotation.y = 0.45 * Math.sin(age * 17) * Math.max(0.12, 1 - age / 2.5);
    rig.body.updateMatrix();
    inBody.copy(rig.body.matrix).invert();
    const reach = Math.min(0.4, Math.max(0.045, length * 0.23));
    const y = model.root.position.y - length * 0.1 - (length < 0.35 ? 0.1 : 0.03); // a small one sits on top of the hands
    for (const [arm, s] of [[rig.rightArm, -1], [rig.leftArm, 1]] as const)
      reachWithArm(arm, grip.set(s * reach, y, model.root.position.z).applyMatrix4(inBody), s < 0 ? POLE_R : POLE_L);
  }

  /** In first person: brought up from below to your own eyes, side on, with a hand under each end */
  function holdUp({ root, tail }: { root: THREE.Object3D; tail: THREE.Object3D | undefined }, length: number, age: number) {
    const up = THREE.MathUtils.smoothstep(age, 0, 0.45);
    root.scale.setScalar(length);
    root.position.set(0, 0.8 + 0.5 * up, 0.46 + length * 0.14);
    root.rotation.set(0, Math.PI / 2, 0.05 * Math.sin(age * 3));
    if (tail) tail.rotation.y = 0.45 * Math.sin(age * 17) * Math.max(0.12, 1 - age / 2.5);
    gaze.set(0, EYES_Y - 0.14, root.position.z).applyMatrix4(self.matrixWorld);
    const reach = Math.min(0.3, Math.max(0.06, length * 0.23)), y = root.position.y - length * 0.1 - (length < 0.35 ? 0.05 : 0.02);
    for (const [arm, s] of [[arms.right, -1], [arms.left, 1]] as const) reachWithArm(arm, grip.set(s * reach, y, root.position.z - 0.02), s < 0 ? POLE_R : POLE_L);
  }

  return {
    /** What first person looks at without being steered: the fish on the line, then the catch held up */
    gaze: null as THREE.Vector3 | null,
    /** The spot on the water the player is watching, for the camera */
    watch: null as THREE.Vector3 | null,
    /** The player is holding up a catch */
    showing: false,
    /** `eyes`: who is fishing, when you look through their eyes; null for a body seen from outside */
    sync(rig: AgentRig, fishing: Fishing, dt: number, eyes: FishingEyes | null = null) {
      const l = fishing.line;
      const base = eyes ? self : rig.root;
      self.visible = Boolean(eyes && l);
      if (eyes && l) {
        dress(eyes.bay);
        self.position.set(eyes.pos.x, eyes.pos.y, eyes.pos.z);
        self.rotation.y = l.phase === 'fight' ? l.yaw : eyes.yaw; // the fight is straight ahead, wherever you had looked
        self.updateMatrixWorld(true);
      }
      this.gaze = eyes && l?.phase === 'fight' ? gaze.copy(watch).setY(waterY + 0.9) : eyes && l?.phase === 'show' ? gaze : null;
      for (const r of rings) {
        r.age = Math.min(1, r.age + dt * 1.1);
        r.mesh.visible = r.age < 1;
        r.mesh.scale.setScalar(r.size * (0.2 + 0.75 * r.age));
        r.mat.opacity = 0.75 * (1 - r.age);
      }
      for (const cue of fishing.cues.splice(0)) {
        playGameSfx(`fish_${cue}`);
        if (cue === 'plop') splash(end, 0.9);
        if (cue === 'nibble') splash(float.position, 0.45);
        if (cue === 'take') { splash(float.position, 1.3); splash(float.position, 0.7); }
        if (cue === 'snap' || cue === 'lost') splash(float.position, 1.6);
      }
      if (l?.phase !== 'show') for (const { root } of fishModels.values()) root.visible = false;
      rod.visible = Boolean(l) && l!.phase !== 'show';
      tackle.visible = Boolean(l) && (l!.phase === 'wait' || l!.phase === 'fight');
      aim.visible = l?.phase === 'charge';
      this.watch = l && l.phase !== 'show' ? watch : null;
      this.showing = l?.phase === 'show';
      if (!l) { shown = null; return; }
      if (l.phase === 'charge') {
        const { x, z } = base.position, yaw = base.rotation.y, far = castDistance(l.charge);
        aim.position.copy(watch.set(x + Math.sin(yaw) * far, waterY, z + Math.cos(yaw) * far)).y += 0.06;
        aim.scale.setScalar(0.75);
      } else watch.set(l.from.x + Math.sin(l.yaw) * (outM || l.distance), waterY, l.from.z + Math.cos(l.yaw) * (outM || l.distance));
      load();
      if (l !== shown) { shown = l; load01 = sideM = sunk = 0; outM = l.distance; gripY = 1.36; }
      if (l.phase === 'show') {
        if (l.fish) hold(rig, l.fish.fish, fishLength(l.fish), l.age, eyes !== null);
        return;
      }
      if (rod.parent !== base) base.add(rod);

      const f = l.phase === 'fight' ? l.fight! : null;
      const m = f?.move ?? null;
      const told = m ? Math.min(1, m.age / TELL_SEC) : 0;
      const ease = 1 - Math.exp(-dt * 7);
      const nibble = l.phase === 'wait' ? l.nibbles.find((t) => l.age >= t && l.age < t + 0.28) : undefined;
      const under = fishing.biting ? 1 : nibble !== undefined ? 0.4 * Math.sin(((l.age - nibble) / 0.28) * Math.PI) : 0;
      const shake = m?.kind === 'headShake' ? told * Math.sin(l.age * 34) : 0;
      load01 += ((f ? Math.min(1.25, f.tension) : under * 0.25) - load01) * ease;
      const wantSide = m?.kind === 'turn' ? m.side * 4.5 * told : m?.kind === 'wrap' ? m.side * 2.6 * told : 0;
      sideM += (wantSide - sideM) * (1 - Math.exp(-dt * 2.6));
      sunk += ((f ? 0.5 + 0.5 * load01 + f.depth * 1.5 + (m?.kind === 'dive' ? told : 0) : under * 0.35) - sunk) * ease;

      // the rod: drawn back to cast, swung through, then held up against the fish
      const swing = l.phase === 'charge' ? 0 : l.phase === 'wait' ? Math.min(1, l.age / 0.28) : 1;
      const back = l.phase === 'charge' ? l.charge : l.phase === 'wait' ? Math.max(0, 1 - l.age / 0.28) * l.charge : 0;
      // in your own view it is held higher, so the hands show; lower in a fight, when you look down at the water
      gripY += ((f ? 1.27 : 1.36) - gripY) * ease;
      if (eyes) rod.position.set(-0.2, gripY, 0.56);
      else rod.position.set(-0.28, 1.17, 0.42);
      const pitch = f ? (eyes ? -0.42 : -0.62) - 0.12 * load01 + shake * 0.05 : -0.23 - 0.85 * (1 - swing) - 0.75 * back;
      rod.rotation.set(pitch, f ? -f.rod * 0.75 : eyes ? -0.4 * Math.max(1 - swing, back) : 0, 0);
      const whip = eyes ? 0.72 : 1; // seen along the blank, a full bend folds the tip back over it
      const down = (0.12 + 1.25 * Math.sqrt(load01) + shake * 0.12 + 0.25 * back) * whip;
      const side = (sideM * 0.28 * Math.sqrt(load01) + shake * 0.08) * whip;
      if (f?.reeling) wind += dt * 13;
      for (const { mesh, rest, toMesh } of blanks) {
        const p = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        rest.forEach((r, i) => { bend(turnHandle(v.copy(r), wind), down, side).applyMatrix4(toMesh); p.setXYZ(i, v.x, v.y, v.z); });
        p.needsUpdate = true;
      }
      rig.body.updateMatrix();
      if (eyes) inBody.identity();
      else inBody.copy(rig.body.matrix).invert();
      const [right, left] = eyes ? [arms.right, arms.left] : [rig.rightArm, rig.leftArm];
      grip.copy(rod.position).applyMatrix4(inBody);
      reachWithArm(right, grip, POLE_R);
      // the left hand winds the reel
      rod.updateMatrix();
      turnHandle(grip.copy(KNOB), wind);
      if (eyes) grip.lerp(BUTT, 1 - swing); // drawing back in your own view, it holds the butt, clear of where you aim
      grip.applyMatrix4(rod.matrix).applyMatrix4(inBody);
      reachWithArm(left, grip, POLE_L);
      if (!tackle.visible) return;

      base.updateMatrixWorld(true);
      rod.localToWorld(bend(tip.set(0, 0, ROD_M), down, side));
      // the float, or the point where the line enters the water over the fish
      outM += ((f ? Math.max(1.2, f.lineOut) : l.distance) - outM) * (f ? 1 - Math.exp(-dt * 18) : 1);
      const out = outM;
      const sin = Math.sin(l.yaw), cos = Math.cos(l.yaw);
      end.set(l.from.x + sin * out - cos * sideM, waterY, l.from.z + cos * out + sin * sideM);
      float.position.copy(end);
      float.position.y += f ? -sunk : 0.08 + 0.03 * Math.sin(l.age * 3) - sunk;
      float.rotation.set(0.12 * Math.sin(l.age * 2.1), 0, f ? -sideM * 0.15 : 0.1 * Math.sin(l.age * 1.7));
      const flight = l.phase === 'wait' ? Math.min(1, l.age / FLIGHT_SEC) : 1;
      if (flight < 1) {
        float.position.lerp(tip, 1 - flight);
        float.position.y += 5 * flight * (1 - flight) + l.charge * 4 * flight * (1 - flight);
      }
      float.visible = !f;
      shadow.visible = Boolean(f) && Boolean(l.fish);
      if (f && l.fish) {
        const len = fishLength(l.fish);
        // shown a size too vague to name, the size of its pull
        shadow.position.set(end.x, waterY + 0.03, end.z);
        shadow.scale.set(0.16 + len * 0.22, 1, 0.3 + len * 0.6);
        shadow.rotation.y = l.yaw + (m?.kind === 'run' ? 0 : sideM * 0.25) + 0.2 * Math.sin(l.age * 6);
        shadowMat.opacity = 0.6 * Math.max(0.15, 1 - f.depth) * (m?.kind === 'dive' ? 1 - 0.6 * told : 1);
      }
      // slack line sags, tight line is straight and pales towards red before it goes
      const sag = f ? Math.max(0, 0.9 - load01 * 3) : 0.32 * flight * (1 - under);
      for (let i = 0; i < LINE_POINTS; i++) {
        const t = i / (LINE_POINTS - 1);
        v.lerpVectors(tip, f ? end : float.position, t);
        v.y -= sag * 4 * t * (1 - t);
        linePos.setXYZ(i, v.x, Math.max(v.y, waterY - 0.6), v.z);
      }
      linePos.needsUpdate = true;
      const strain = f ? THREE.MathUtils.clamp((f.tension - 0.75) / 0.35, 0, 1) : 0;
      lineMat.color.setHex(0xfff5c5).lerp(RED, Math.max(strain, f ? 1 - f.line : 0));

      if (!f) return;
      // the reel ticks in, screams out; the line creaks near its limit
      clicks += dt * (f.slipping ? 16 : f.reeling ? 9 : 0);
      if (clicks >= 1) { clicks = 0; playGameSfx(f.slipping ? 'fish_drag' : 'fish_reel', f.slipping ? 0.8 : 0.5); }
      creak += dt * (f.tension > 0.85 || (m?.kind === 'wrap' && told === 1) ? 3.2 : 0);
      if (creak >= 1) { creak = 0; playGameSfx('fish_creak', 0.5 + 0.5 * strain); }
      foam += dt * (m ? 5 : 1.6);
      if (foam >= 1) { foam = 0; splash(end, m?.kind === 'run' || m?.kind === 'headShake' ? 1.5 : 0.7); }
    },
    dispose() {
      for (const r of rings) { scene.remove(r.mesh); r.mat.dispose(); }
      scene.remove(tackle, aim, self);
      for (const d of [line.geometry, lineMat, aimMat, aimGeo, ball, red, stick, ringGeo, shadowGeo, shadowMat]) d.dispose();
    },
  };
}
const RED = new THREE.Color(0xff3b22);

/** The catch card, and the reel's drag dial with the optional tension bar. */
export function createFishingHud(parent: HTMLElement) {
  const root = document.createElement('div');
  root.className = 'sr-hud fish-hud';
  const style = document.createElement('style');
  style.textContent = `
    .fish-hud { position: absolute; inset: 0; pointer-events: none; font-family: var(--hh-label); color: var(--hh-ink); }
    .fish-hud > div { position: absolute; left: 50%; transform: translateX(-50%); background: var(--hh-panel); border-left: 5px solid var(--hh-cyan); box-shadow: 4px 4px 0 rgba(5,2,10,0.55); }
    .fish-hud > div[hidden] { display: none; }
    .fish-hud > .fish-reel { left: 30%; bottom: 140px; padding: 7px 14px 8px; display: grid; grid-template-columns: auto 180px; gap: 5px 10px; align-items: center; font: 700 13px/1 var(--hh-label); letter-spacing: 0.06em; }
    .fish-reel i { display: block; height: 9px; background: rgba(255,255,255,0.14); position: relative; }
    .fish-reel i b { position: absolute; inset: 0 auto 0 0; background: var(--hh-cyan); }
    .fish-reel small { grid-column: 1 / -1; color: var(--hh-dim); font: 600 12px/1.1 var(--hh-label); letter-spacing: 0.02em; }
    .fish-reel small kbd { display: inline-block; min-width: 15px; padding: 1px 3px; margin-right: 3px; background: #f4ead8; color: #1c1030; text-align: center; }
    .fish-hud > .fish-card { left: 72%; top: 17%; padding: 12px 24px 13px; text-align: center; min-width: 230px; }
    .fish-card h3 { margin: 0; font: 800 25px/1.1 var(--hh-label); }
    .fish-card p { margin: 5px 0 0; font: 700 17px/1.2 var(--hh-label); }
    .fish-card p span { color: var(--hh-mint); }
    .fish-card em { display: block; margin-top: 6px; font: 800 15px/1 var(--hh-label); color: var(--hh-gold); letter-spacing: 0.08em; }`;
  root.innerHTML = `<div class="fish-reel" hidden><span>DRAG</span><i><b></b></i><span class="t">TENSION</span><i class="t"><b></b></i><small></small></div><div class="fish-card" hidden></div>`;
  parent.append(style, root);
  const reel = root.querySelector<HTMLElement>('.fish-reel')!;
  const card = root.querySelector<HTMLElement>('.fish-card')!;
  const [dragBar, tensionBar] = reel.querySelectorAll('b');
  const tensionRow = reel.querySelectorAll<HTMLElement>('.t');
  const hint = reel.querySelector('small')!;
  let shown: FishingLine | null = null;
  let hinted: boolean | null = null;
  return {
    sync(fishing: Fishing, visible: boolean) {
      const l = visible ? fishing.line : null;
      const f = l?.phase === 'fight' ? l.fight : null;
      reel.hidden = !f;
      if (f) {
        dragBar.style.width = `${Math.round(f.drag * 100)}%`;
        tensionBar.style.width = `${Math.round(Math.min(1, f.tension) * 100)}%`;
        tensionBar.style.background = f.tension > 0.85 ? '#ff4b33' : f.tension < 0.12 ? '#8fa3b5' : 'var(--hh-mint)';
        if (hinted !== fishing.showTension) {
          hinted = fishing.showTension;
          for (const el of tensionRow) el.style.display = hinted ? '' : 'none';
          hint.innerHTML = `<kbd>Q</kbd>${hinted ? 'Hide' : 'Show'} tension meter`;
        }
      }
      card.hidden = !(l?.phase === 'show' && l.fish);
      if (!card.hidden && shown !== l) {
        shown = l;
        const { fish } = l!;
        card.innerHTML = `<h3>${FISH[fish!.fish].label}</h3><p>${lbText(fish!.lb)} · <span>$${fishPrice(fish!)}</span></p>${l!.record ? '<em>PERSONAL BEST</em>' : ''}`;
      }
    },
    dispose() { root.remove(); style.remove(); },
  };
}
