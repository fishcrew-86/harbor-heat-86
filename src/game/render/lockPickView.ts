import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import handUrl from '../../assets/models/canvasKnife.glb?url';
import lockUrl from '../../assets/models/doorLock.glb?url';
import { playGameSfx } from '../audio/sfxPlayer';
import { feel, isOpen, pinSet, TURN_SEC, type LockPicking, type LockState } from '../sim/lockPick';
import { squeeze } from './fpsGun';

/**
 * The lock you are picking (#885), in the real door or till: you lean in with the street open on your left, and the lock
 * is cut open along its side so you see the pins, with your pick and wrench in it. What you feel is drawn, heard and shaken, each on its own
 * enough to open it by. It only reads the lock; the rules are in lockPick.ts.
 */
/** Everything is built in chambers: one is this many metres, a good deal larger than life */
const CHAMBER = 0.055;
/**
 * Where you lean in to, from the lock: metres back, to the right and up, then turned left by so much and looking down by so much.
 * Far enough round that the lock's front plate does not hide the first pin.
 */
const LEAN = {
  car: { back: 0.45, side: 0.56, up: 0.15, turn: 1.3, dip: 0.2 },
  till: { back: 0.42, side: 0.52, up: 0.2, turn: 1.2, dip: 0.3 },
} as const;
const LEAN_SEC = 0.25;
const UP = new THREE.Vector3(0, 1, 0);
/** Where the pins rest, and how far a full lift takes them, in chambers */
const REST = -1.15;
const TRAVEL = 0.75;
const TOP = 2.13;
const PLUG_Y = -0.85;
const TURN = 1.05;
const NECK = 1.1;
/** The pick is drawn this much longer than its model, so that its handle stays clear of the lock at the furthest pin */
const REACH = 1.2;
/** The glove, in chambers for each metre: smaller than the lock is drawn, or it would hide the street */
const HAND = 15;
const GLOW = 0.2;
const STEEL = new THREE.Color(0x6f7985);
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
  /** How far leaned in, 0 to 1 */
  private leaned = 0;
  /** Where your head was when you began to look round, and how far it has turned since */
  private from: { yaw: number; pitch: number } | null = null;
  private readonly glance = { yaw: 0, pitch: 0 };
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
    hand.position.set(-6.6 * REACH, -0.22, 0);
    hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)));
    hand.rotateZ(-0.35);
    hand.scale.z = -1;
    forearm.position.set(0.074, 0.183, 0.02).multiplyScalar(HAND);
    forearm.rotation.set(0, Math.PI / 2, 0);
    hand.add(forearm);
    const pick = this.part('pick');
    pick.scale.x = REACH; // from its tip back
    this.pick.add(pick, hand);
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

  /** Eases the camera from wherever it is to the lock, and back again. Call right after it moves. True while you are too close to see yourself. */
  lean(camera: THREE.PerspectiveCamera, me: { yaw: number; pitch: number }, dt: number): boolean {
    const { active, door, looked } = this.locks;
    this.leaned = THREE.MathUtils.clamp(this.leaned + (active ? dt : -dt) / LEAN_SEC, 0, 1);
    if (!this.leaned || !door) return false;
    this.from = looked ? this.from ?? { yaw: me.yaw, pitch: me.pitch } : null;
    const off = me.yaw - (this.from?.yaw ?? me.yaw), ease = 1 - Math.exp(-(looked ? 60 : 12) * dt);
    this.glance.yaw += (Math.atan2(Math.sin(off), Math.cos(off)) - this.glance.yaw) * ease;
    this.glance.pitch += (me.pitch - (this.from?.pitch ?? me.pitch) - this.glance.pitch) * ease;
    const { back, side, up, turn, dip } = LEAN[door.kind];
    const into = new THREE.Vector3(door.into.x, 0, door.into.z), right = new THREE.Vector3(-into.z, 0, into.x);
    const pos = new THREE.Vector3(door.at.x, door.at.y + up, door.at.z).addScaledVector(into, -back).addScaledVector(right, side);
    const look = into.applyAxisAngle(UP, turn + this.glance.yaw);
    look.y = Math.tan(this.glance.pitch) - dip;
    const k = THREE.MathUtils.smoothstep(this.leaned, 0, 1), was = camera.quaternion.clone();
    camera.up.copy(UP);
    camera.position.lerp(pos, k);
    camera.quaternion.slerpQuaternions(was, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), look, UP)), k);
    return k > 0.35;
  }

  /** Call after the camera has moved */
  update(visible: boolean, dt: number): void {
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
    this.place();
  }

  private slipped(): void {
    this.slips = this.locks.slips;
    this.kick = 1;
    const set = this.shown?.slips ? this.shown.set : 0; // a first slip costs only one
    this.was.set = set;
    playGameSfx(this.shown?.slips ? 'lock_skid' : 'lock_slip');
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

  /** In the door, its plug pointing inwards and the cut side towards you */
  private place(): void {
    const { door } = this.locks;
    if (!door) return;
    const k = 1 - (1 - this.inView) ** 3, rattle = this.kick * Math.sin(this.time * 70) * 0.15;
    const into = new THREE.Vector3(door.into.x, 0, door.into.z), right = new THREE.Vector3(-into.z, 0, into.x);
    this.root.scale.setScalar(CHAMBER * Math.max(0.01, k));
    this.root.position.set(door.at.x, door.at.y, door.at.z).addScaledVector(into, (NECK + rattle) * CHAMBER);
    this.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(into, UP, right));
  }

  dispose(): void { this.scene.remove(this.root); }
}
