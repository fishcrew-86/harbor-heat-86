import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handUrl from '../../assets/models/canvasKnife.glb?url';
import lockUrl from '../../assets/models/doorLock.glb?url';
import { playGameSfx } from '../audio/sfxPlayer';
import { feel, isOpen, pinSet, TURN_SEC, type LockPicking, type LockState } from '../sim/lockPick';
import { squeeze } from './fpsGun';

/**
 * The lock you are picking (#885), held up in the lower right of the view with the street behind it: cut open along its
 * side so you see the pins, with your pick and wrench in it. What you feel is drawn, heard and shaken, each on its own
 * enough to open it by. It only reads the lock; the rules are in lockPick.ts.
 */
/** Everything is built in chambers: one is this share of the view's height */
const CHAMBER = 0.068;
/** How far in front of the lens it hangs, in metres */
const AWAY = 3;
/** Where the pins rest, and how far a full lift takes them, in chambers */
const REST = -1.15;
const TRAVEL = 0.75;
const TOP = 2.19;
const PLUG_Y = -0.85;
const TURN = 1.05;
const NECK = 0.8;
/** The glove, in chambers for each metre: smaller than the lock is drawn, or it would hide the street */
const HAND = 15;
const GLOW = 0.2;
const STEEL = new THREE.Color(0xaeb8c4);
/** The stiff pin's stretch of the line while it drags, brighter the nearer it is */
const AMBER = new THREE.Color(0xff9d1f);
const MINT = new THREE.Color(0x3dffb0);

type Part = 'chamber' | 'cap' | 'face' | 'plug' | 'plug_face' | 'driver' | 'key_pin' | 'spring' | 'pick' | 'wrench';
interface Pin { key: THREE.Object3D; driver: THREE.Object3D; spring: THREE.Object3D; line: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>; lit: number; drag: number; up: number }

export class LockPickView {
  /** How hard the camera should shiver right now, 0 to 1 */
  tremble = 0;
  private readonly root = new THREE.Group();
  private readonly plug = new THREE.Group();
  private readonly pick = new THREE.Group();
  private readonly wrench = new THREE.Group();
  private readonly parts = new Map<string, THREE.Object3D>();
  private pins: Pin[] = [];
  private shown: LockState | null = null;
  private asked = false;
  private inView = 0;
  private time = 0;
  private slips = 0;
  private at = 0;
  private lift = 0;
  private kick = 0;
  private was = { on: 0, set: 0, tick: 0, at: 'rest' as ReturnType<typeof feel>['at'], open: false };

  constructor(private readonly scene: THREE.Scene, private readonly locks: LockPicking) {
    this.root.visible = false;
    this.plug.position.y = PLUG_Y;
    scene.add(this.root);
  }

  /** Fetched as soon as you own a pick, so the first lock is there when you kneel to it */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    const loader = new GLTFLoader();
    void Promise.all([loader.loadAsync(lockUrl), loader.loadAsync(handUrl)]).then(([lock, hand]) => {
      for (const o of [...lock.scene.children, ...hand.scene.children]) this.parts.set(o.name, o);
    }).catch((err) => console.warn('Could not load the lock', err));
  }

  private part(name: Part | 'fist' | 'forearm'): THREE.Object3D {
    const o = this.parts.get(name)!.clone(true);
    o.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      // a little light of its own, or it is a black shape at night
      mat.emissive.copy(mat.color);
      mat.emissiveIntensity = GLOW;
      mat.transparent = true; // last of all: over the outline that shows you through things
      m.material = squeeze(mat);
      m.frustumCulled = false;
      m.renderOrder = 60;
    });
    return o;
  }

  private build(s: LockState): void {
    const n = s.order.length;
    this.root.clear();
    this.plug.clear();
    this.pick.clear();
    this.wrench.clear();
    this.pins = s.order.map((_, i) => {
      const chamber = this.part('chamber'), plug = this.part('plug');
      const key = this.part('key_pin'), driver = this.part('driver'), spring = this.part('spring');
      for (const o of [chamber, driver, spring]) { o.position.x = i + 0.5; this.root.add(o); }
      plug.position.set(i + 0.5, -PLUG_Y, 0);
      key.position.x = i + 0.5;
      key.scale.y = (-REST - s.level[i] * TRAVEL) / 0.62;
      this.plug.add(plug, key);
      const line = new THREE.MeshBasicMaterial({ color: STEEL, transparent: true, fog: false, toneMapped: false });
      // the shear line, scribed across the cut: a pin is level when its two halves meet on it
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.06, 0.02), squeeze(line) as THREE.MeshBasicMaterial);
      mark.position.set(i + 0.5, 0, 0.32);
      mark.renderOrder = 60;
      this.root.add(mark);
      return { key, driver, spring, line: mark, lit: 0, drag: 0, up: 0 };
    });
    const cap = this.part('cap');
    cap.position.x = n;
    // a solid stretch behind the front plate, which would hide the first pin otherwise
    const neck = this.part('cap'), face = this.part('face'), plate = this.part('plug_face');
    neck.scale.x = NECK / 0.35;
    neck.position.x = face.position.x = -NECK;
    plate.position.set(-NECK, -PLUG_Y, 0);
    this.root.add(face, neck, cap, this.plug);
    const fist = this.part('fist'), forearm = this.part('forearm');
    // a left hand from below: the fist closes round +y, so that lies along the pick, with its wrist (+x) down and its back to you
    const hand = new THREE.Group();
    fist.scale.setScalar(HAND);
    forearm.scale.setScalar(HAND);
    hand.add(fist);
    hand.position.set(-6.6, -0.22, 0);
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)));
    hand.rotateZ(-0.35);
    hand.scale.z = -1;
    forearm.position.set(0.074, 0.183, 0.02).multiplyScalar(HAND);
    forearm.rotation.set(0, Math.PI / 2, 0);
    hand.add(forearm);
    this.pick.add(this.part('pick'), hand);
    this.wrench.add(this.part('wrench'));
    this.wrench.position.set(-NECK - 0.05, -1.45 - PLUG_Y, 0.02);
    this.plug.add(plate, this.pick, this.wrench);
    this.shown = s;
    this.inView = 0;
    this.slips = this.locks.slips;
    this.at = s.on;
    this.lift = 0;
    this.was = { on: s.on, set: s.set, tick: 0, at: 'rest', open: false };
  }

  /** Call after the camera has moved */
  update(camera: THREE.PerspectiveCamera, visible: boolean, dt: number): void {
    const s = this.locks.active;
    this.time += dt;
    this.tremble = 0;
    if (s && s !== this.shown && this.parts.size) this.build(s);
    const lock = this.shown;
    if (!lock) return;
    if (this.slips !== this.locks.slips) this.slipped();
    // it slides away again when they step back or it has opened
    this.inView = THREE.MathUtils.clamp(this.inView + (s === lock ? dt / 0.22 : -dt / 0.25), 0, 1);
    this.kick = Math.max(0, this.kick - dt * 3);
    if (s !== lock && (this.inView === 0 || isOpen(lock))) { // open: you are already through it
      this.root.visible = false;
      this.shown = null;
      return;
    }
    this.root.visible = visible;
    if (s === lock) this.sounds(lock);
    this.pose(lock, dt);
    this.place(camera);
  }

  private slipped(): void {
    this.slips = this.locks.slips;
    this.kick = 1;
    this.was.set = 0;
    playGameSfx('lock_slip');
  }

  /** Everything the pick feels can be heard: a tick for each pin passed, a soft spring, a rising scrape, then the click */
  private sounds(s: LockState): void {
    const { was } = this, now = feel(s);
    if (isOpen(s)) {
      if (!was.open) playGameSfx('lock_turn');
      was.open = true;
      return;
    }
    if (s.set > was.set) playGameSfx('lock_set');
    else if (s.on !== was.on) playGameSfx('lock_tick', 0.7);
    if (s.on !== was.on || now.at === 'rest') was.tick = 0;
    if (now.at === 'loose' && was.at !== 'loose' && was.on === s.on) playGameSfx('lock_spring', 0.8);
    if (now.at === 'level' && was.at !== 'level') playGameSfx('lock_level');
    const tick = Math.floor(s.lift / 0.05);
    if (now.at === 'stiff' && tick > was.tick) playGameSfx(`lock_scrape_${Math.min(4, 1 + Math.floor(now.near * 4))}`, 0.55 + 0.35 * now.near);
    Object.assign(was, { on: s.on, set: s.set, at: now.at, tick: now.at === 'stiff' ? tick : was.tick });
  }

  private pose(s: LockState, dt: number): void {
    const now = feel(s), ease = (rate: number) => 1 - Math.exp(-rate * dt);
    this.at += (s.on - this.at) * ease(26);
    this.lift += (s.lift - this.lift) * ease(40);
    // the closer to level, the more it shivers; dead level it goes still but for a hum
    const shiver = now.at === 'stiff' ? 0.25 + 0.75 * now.near : now.at === 'level' ? 0.35 : 0;
    this.tremble = Math.max(this.kick, now.at === 'level' ? 0.55 : now.near * 0.4);
    const jig = Math.sin(this.time * 95) * 0.035 * shiver;
    this.pins.forEach((pin, i) => {
      const set = pinSet(s, i), under = i === s.on && !set && !isOpen(s);
      const up = under ? this.lift + jig * 0.5 : 0;
      pin.up += (up - pin.up) * (under ? 1 : ease(18));
      const top = (pin.up - s.level[i]) * TRAVEL;
      pin.key.position.y = top - PLUG_Y;
      const rest = Math.max(top, set ? 0.03 : -9);
      pin.driver.position.y += (rest - pin.driver.position.y) * (under ? 1 : ease(24));
      pin.spring.position.y = pin.driver.position.y + 0.95;
      pin.spring.scale.y = Math.max(0.2, TOP - pin.spring.position.y);
      const lit = under && now.at === 'level' ? 1 : set ? 0.6 : 0, drag = under && now.at === 'stiff' ? 0.45 + 0.55 * now.near : 0;
      pin.lit += (lit - pin.lit) * ease(30);
      pin.drag += (drag - pin.drag) * ease(30);
      pin.line.material.color.lerpColors(STEEL, AMBER, Math.min(1, pin.drag * 1.8)).lerp(MINT, Math.min(1, pin.lit * 1.4));
      pin.line.scale.y = 1 + 1.6 * Math.max(pin.lit, pin.drag);
      // the wrench pinches the stiff pin, so it leans in its bore; a loose one stands straight and its spring wobbles
      pin.driver.rotation.z = -0.13 * pin.drag;
      pin.key.rotation.z = 0.13 * pin.drag;
      pin.spring.rotation.z = under && now.at === 'loose' ? Math.sin(this.time * 28) * 0.07 : 0;
    });
    const turn = isOpen(s) ? THREE.MathUtils.smootherstep(Math.min(1, s.turning / (TURN_SEC * 0.8)), 0, 1) * TURN : 0;
    this.plug.rotation.x = turn;
    const nudge = Math.max(-1, Math.min(1, s.side / 70));
    this.pick.position.set(this.at + 0.5 + nudge * 0.16, REST - PLUG_Y + this.lift * TRAVEL + jig, 0.07);
    this.pick.rotation.z = 0.1 * this.lift - 0.03 + jig * 0.2;
    this.pick.visible = !isOpen(s) || s.turning < 0.12;
    this.wrench.rotation.x = -0.04 * s.set + jig * 0.3;
  }

  /** Lower right, seen a little from the front and above, the same size whatever the lens is doing */
  private place(camera: THREE.PerspectiveCamera): void {
    const high = 2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) * AWAY, wide = high * camera.aspect;
    const size = high * CHAMBER, n = this.pins.length;
    const k = 1 - (1 - this.inView) ** 3;
    const rattle = this.kick * Math.sin(this.time * 70) * 0.15;
    this.root.position.set(Math.min(wide * 0.165, wide / 2 - (n + 4.2) * size) + rattle * size, -high * (0.17 + 0.75 * (1 - k)), -AWAY);
    this.root.rotation.set(0.14, 0.26, 0);
    this.root.scale.setScalar(size);
    this.root.position.applyMatrix4(camera.matrixWorld);
    this.root.quaternion.premultiply(camera.getWorldQuaternion(new THREE.Quaternion()));
  }

  dispose(): void { this.scene.remove(this.root); }
}
