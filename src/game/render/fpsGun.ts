import * as THREE from 'three';
import { MAG_WRIST, makePistolHands, PISTOL_WRISTS, WRIST_LENGTH } from './fpsPistolHands';
import { GUNS } from '../data/gunConfig';
import type { AgentState, GunItemKind, ItemEntity, ShotEvent } from '../data/types';
import { copyNightGlow } from './atmosphere';
import { crewArmParts, crewClothMaterial, crewSkinMaterial } from './crewMeshes';
import { ELBOW_DROP, HAND_DROP, reachWithArm, WRIST_DROP } from './entityMeshes';
import { createGunModel, gunModelKind, type GunKind, type GunModel } from './gunMeshes';

/**
 * The gun and hands you see in first person (#650). The camera hides your own body there, and the held gun with it,
 * so this draws its own copy in front of the lens: the same gun models, held in your crew member's own arms.
 *
 * Everything is in camera space (x right, y up, -z ahead) and worked out from the sim's state each frame: drawing it,
 * breathing, walking and sprinting, trailing the mouse, aiming down the sights, recoil, the slide, bolt and pump,
 * reloading with the magazine out, and a click on empty. Render only: nothing is saved or synced.
 *
 * Its materials squeeze the depth they write to just past the near plane, so the gun always draws over the world
 * (never through a wall or a door you stand against), while the world's own depth, which the fog reads, is untouched.
 */

/** Where the gun's grip sits at the hip and down the sights, and where each hand holds it (in the gun's own space) */
interface Hold {
  hip: [number, number, number];
  /** Grip position when aiming: the sights on the screen's centre */
  ads: [number, number, number];
  /** Aimed, the gun turns up this much (radians) about its front sight, so the front sight stays on the crosshair while
   * the back drops: you look along the top of the gun rather than at a flat block, as in most shooters */
  adsPitch: number;
  /** Where the shooting hand holds the grip, when not the shared GRIP */
  grip?: [number, number, number];
  /** Support hand on the gun: [x, y, z] in gun space */
  support: [number, number, number];
  /** The left shoulder moves in for a long gun so the hand reaches the fore-end */
  leftShoulder: [number, number, number];
  /** Aimed, the support hand moves here: the machine gun's ammo box hides it under the barrel, so it steadies the box */
  adsSupport?: [number, number, number];
  /** Reloading: how far it comes up, how far it rolls (radians) to turn the magazine well to the other hand (#653), and
   * how far it is held out */
  reload?: { lift: number; roll: number; out?: number };
  /** Where the other hand holds the magazine, from the magazine's own origin, when not just under it */
  magHold?: [number, number, number];
  /** Where the shoulders go instead of the usual, at the hip and in a reload: the forearms come up in line with the hands (#938) */
  hipShoulders?: { right: [number, number, number]; left: [number, number, number] };
  reloadShoulders?: { right: [number, number, number]; left: [number, number, number] };
  /** Aimed, where the shoulders go instead: wide apart, so the forearms come in from both bottom corners (#653) */
  adsShoulders?: { right: [number, number, number]; left: [number, number, number]; elbowsOut?: boolean };
}
/** How much higher the hand holds the pistol's magazine than it was modelled, so the palm meets its base */
const MAG_LIFT = 0.0088;
// down the sights like Call of Duty: nearly head-on, close, both hands clasped high under the slide
const PISTOL: Hold = { hip: [0.18, -0.21, -0.6], ads: [0, -0.102, -0.5], adsPitch: 0, grip: [-0.005, -0.045, -0.1], support: [0.032, -0.07, -0.08], leftShoulder: [-0.19, -0.38, -0.08],
  hipShoulders: { right: [0.36, -0.72, 0.02], left: [-0.16, -0.78, -0.06] }, reloadShoulders: { right: [-0.02, -0.6, 0.08], left: [-0.33, -0.6, 0] },
  magHold: [MAG_WRIST[0], MAG_WRIST[1] + 0.1482 + MAG_LIFT, MAG_WRIST[2] + 0.1026], // from the magazine's origin in gun_pistol.glb
  adsShoulders: { right: [0.29, -0.66, 0.05], left: [-0.38, -0.65, 0.02], elbowsOut: true }, reload: { lift: 0.22, roll: -1.15 } };
const LONG: Record<Exclude<GunKind, 'pistol'>, Hold> = {
  smg: { hip: [0.12, -0.165, -0.45], ads: [0, -0.127, -0.42], adsPitch: 0, support: [0.03, -0.01, 0.16], leftShoulder: [-0.1, -0.33, -0.2], reload: { lift: 0.17, roll: -0.95 } },
  bolt_rifle: { hip: [0.15, -0.2, -0.38], ads: [0, -0.125, -0.33], adsPitch: 0, support: [-0.02, -0.03, 0.27], leftShoulder: [-0.1, -0.3, -0.12], reload: { lift: 0.11, roll: 0.85 } },
  shotgun: { hip: [0.15, -0.2, -0.38], ads: [0, -0.091, -0.43], adsPitch: 0.08, support: [0.03, -0.02, 0.33], leftShoulder: [-0.1, -0.3, -0.14] },
  assault_rifle: { hip: [0.15, -0.2, -0.38], ads: [0, -0.14, -0.33], adsPitch: 0.045, support: [0.015, -0.03, 0.26], leftShoulder: [-0.1, -0.3, -0.12], reload: { lift: 0.17, roll: -0.8, out: 0.2 }, magHold: [0.01, -0.2, 0.03] },
  // heavy: carried higher and further out than the rifles so both hands show, the support hand under the barrel shroud
  machine_gun: { hip: [0.15, -0.165, -0.46], ads: [0, -0.15, -0.4], adsPitch: 0, support: [0.045, -0.035, 0.26], leftShoulder: [-0.1, -0.3, -0.14],
    adsShoulders: { right: [0.2, -0.38, -0.08], left: [-0.34, -0.38, -0.14] }, adsSupport: [0.165, -0.03, 0.1], magHold: [0.015, -0.2, 0] },
};
/** How far ahead of the grip each gun's muzzle (and so its front sight) is, from the models */
const MUZZLE_Z: Record<GunKind, number> = { pistol: 0.203, smg: 0.206, shotgun: 0.666, bolt_rifle: 0.721, assault_rifle: 0.656, machine_gun: 0.782 };
const RELOAD: NonNullable<Hold['reload']> = { lift: 0.13, roll: -0.75 };
const holdOf = (kind: GunKind): Hold => (kind === 'pistol' ? PISTOL : LONG[kind]);

const RIGHT_SHOULDER: [number, number, number] = [0.2, -0.38, -0.08];
/** Elbows point out and down */
const RIGHT_POLE = new THREE.Vector3(1, -0.9, 0.3);
const LEFT_POLE = new THREE.Vector3(-0.8, -1, 0.3);
/** Aimed with both hands on a pistol the elbows go out sideways, so a forearm comes in from each bottom corner */
const ADS_POLE = { right: new THREE.Vector3(1, -0.62, 0.1), left: new THREE.Vector3(-1, -0.62, 0.1) };
/** The right hand wraps the grip just behind the gun's origin */
// on the back strap, behind the grip, so the hand covers it from the eye as in other shooters
const GRIP: [number, number, number] = [0, -0.06, -0.11];
/** Where the left hand goes for a fresh magazine: down by the belt, off the bottom of the screen */
const POUCH = new THREE.Vector3(-0.05, -0.55, -0.15);

const RAISE_SEC = 0.42;
const LOWER_SEC = 0.18;
const ADS_SEC = 0.16;
const SLIDE_BACK_SEC = 0.03;
const SLIDE_HOME_SEC = 0.15;
const BOLT_TRAVEL = 0.07;
const PUMP_TRAVEL = 0.09;
const MAG_PULL = 0.3;
const FLASH_SEC = 0.05;

/** A star of three crossed quads pointing along -Z: the muzzle flash of the gun on screen */
function makeFlash(): THREE.Mesh {
  const quads: number[] = [];
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const c = Math.cos(a) * 0.05;
    const s = Math.sin(a) * 0.05;
    quads.push(-c, -s, 0, c, s, 0, c, s, -0.13, -c, -s, 0, c, s, -0.13, -c, -s, -0.13);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
  const flash = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, side: THREE.DoubleSide, fog: false, depthWrite: false, depthTest: false }));
  flash.visible = false;
  return flash;
}
/** Where the hand dips for each round fed into a shotgun or the rifle: low at the screen's edge, still in view */
const ROUNDS = new THREE.Vector3(0.02, -0.36, -0.36);

const smooth = (t: number) => t * t * (3 - 2 * t);
/** How far the magazine has been pulled down out of the well during a reload (metres in gun space), and whether it shows */
function magDrop(reload: number): { drop: number; shown: boolean } {
  if (reload <= 0) return { drop: 0, shown: true };
  const drop = reload < 0.5 ? MAG_PULL * step(0.22, 0.38, reload) : MAG_PULL * (1 - step(0.62, 0.76, reload));
  return { drop, shown: reload < 0.42 || reload > 0.53 };
}
const step = (a: number, b: number, t: number) => smooth(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));
/** Rises over a..b, holds, falls over c..d */
const hump = (a: number, b: number, c: number, d: number, t: number) => step(a, b, t) * (1 - step(c, d, t));

/** Depth squeezed into the nearest few percent, clamped so nothing is cut by the near plane either */
const DEPTH_SQUEEZE = `#include <project_vertex>
	gl_Position.z = (-0.985 + 0.012 * clamp(gl_Position.z / gl_Position.w, -1.0, 1.0)) * gl_Position.w;`;
const squeezed = new Map<THREE.Material, THREE.Material>();
export function squeeze(source: THREE.Material): THREE.Material {
  let mat = squeezed.get(source);
  if (mat) return mat;
  mat = copyNightGlow(source, source.clone());
  const before = source.onBeforeCompile;
  const key = source.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(source, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', DEPTH_SQUEEZE);
  };
  mat.customProgramCacheKey = () => `${key}|fpsgun`;
  squeezed.set(source, mat);
  return mat;
}

/** The shotgun's side saddle of red shells fills the view from behind the stock (#653): its left side is bare in first person */
const SADDLE_X = 0.0245;
function withoutShellHolder(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const { position } = source.attributes;
  const index = source.index;
  if (!index) return source;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (corners.every((c) => position.getX(c) <= SADDLE_X)) kept.push(...corners);
  }
  if (kept.length === index.count) return source;
  const bare = source.clone();
  bare.setIndex(kept);
  return bare;
}

export interface FpsGunFrame {
  camera: THREE.PerspectiveCamera;
  /** First person on foot with an unconcealed gun out, alive, no mask being pulled on */
  show: boolean;
  agent: AgentState;
  /** The gun in hand, if any */
  gun: ItemEntity | null;
  shotEvents: readonly ShotEvent[];
  simSec: number;
  dt: number;
  bay: number;
}

export class FpsGun {
  readonly root = new THREE.Group();
  /** Follows the camera */
  private readonly view = new THREE.Group();
  /** The gun's pose (hip to sights plus every offset); the gun hangs from it turned to face ahead */
  private readonly pose = new THREE.Group();
  private readonly arms: { right: THREE.Group; left: THREE.Group };
  private readonly models = new Map<GunKind, GunModel>();
  private model: GunModel | null = null;
  private kind: GunKind | null = null;
  private gunId: string | null = null;
  private armsBay = -1;
  /** The closed hands on a pistol (#938), and the crew's own open hands they stand in for */
  private pistolHands: ReturnType<typeof makePistolHands> | null = null;
  private openHands: THREE.Object3D[] = [];

  private raise = 0;
  private ads = 0;
  /** Fully aimed down iron sights (a scope keeps the crosshair as its reticle) */
  public get onIronSights(): boolean {
    return this.root.visible && this.ads > 0.85 && this.kind !== null && this.kind !== 'bolt_rifle';
  }
  /** Fully aimed through the rifle's scope: the gun steps aside and the screen becomes the scope view, so the target shows */
  public get scoped(): boolean {
    return this.root.visible && this.ads > 0.85 && this.kind === 'bolt_rifle';
  }
  private sprint = 0;
  private bobPhase = 0;
  private bobAmp = 0;
  private recoil = 0;
  private recoilRoll = 0;
  private lastSeq = -1;
  private firedSec = -Infinity;
  private flashSec = -Infinity;
  private readonly flash = makeFlash();
  private lookYaw = NaN;
  private lookPitch = 0;
  private swayYaw = 0;
  private swayPitch = 0;
  private lastReload: AgentState['reload'];
  private reloadStartSec = -Infinity;
  private readonly tmp = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();

  constructor() {
    this.root.name = 'fps_gun';
    this.root.visible = false;
    this.root.add(this.view);
    this.view.add(this.pose);
    this.arms = { right: makeArm(), left: makeArm() };
    this.view.add(this.arms.right, this.arms.left);
    this.view.add(this.flash);
  }

  /** Is it on screen (for tests and the muzzle flash) */
  get visible(): boolean {
    return this.root.visible && this.raise > 0.5 && !this.scoped;
  }

  /** Where the shot leaves the gun you see, in world space, or null when it isn't on screen */
  muzzle(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.visible || !this.model) return null;
    this.root.updateWorldMatrix(true, true);
    return this.model.muzzle(out);
  }

  update(f: FpsGunFrame): void {
    this.consumeShots(f);
    const kind = f.gun ? gunModelKind(f.gun.kind as GunItemKind) : null;
    // a different gun: lower the old one first, then bring the new one up
    const swapping = kind !== null && (f.gun!.id !== this.gunId || kind !== this.kind);
    const wantUp = f.show && kind !== null && !swapping;
    this.raise = THREE.MathUtils.clamp(this.raise + (wantUp ? f.dt / RAISE_SEC : -f.dt / LOWER_SEC), 0, 1);
    if (swapping && (this.raise === 0 || !this.root.visible)) {
      this.equip(kind!, f.gun!);
      this.raise = 0;
    }
    if (!f.show && this.raise === 0) {
      this.root.visible = false;
      this.lookYaw = NaN;
      return;
    }
    if (!this.model || !this.kind) return;
    this.root.visible = true;
    if (f.bay !== this.armsBay) this.dressArms(f.bay);
    this.model.setSuppressed(f.gun?.suppressor === 'fitted');

    // follow the lens
    f.camera.updateMatrixWorld();
    f.camera.matrixWorld.decompose(this.view.position, this.view.quaternion, this.tmp);
    this.squeezeNew();

    const hold = holdOf(this.kind);
    const reloading = f.gun && f.agent.reload?.gunId === f.gun.id ? f.agent.reload : undefined;
    const reloadSec = f.gun ? GUNS[f.gun.kind as GunItemKind].reloadSec : 1;
    if (reloading && (!this.lastReload || reloading.sec > this.lastReload.sec)) this.reloadStartSec = f.simSec - (reloadSec - reloading.sec);
    this.lastReload = reloading && { ...reloading };
    const reload = reloading ? THREE.MathUtils.clamp(1 - reloading.sec / reloadSec, 0, 1) : 0;

    const k = (rate: number) => 1 - Math.exp(-rate * f.dt);
    const speed = Math.hypot(f.agent.vel.x, f.agent.vel.z);
    const aiming = Boolean(f.agent.aiming) && !reloading && this.raise > 0.6;
    this.ads = THREE.MathUtils.clamp(this.ads + (aiming ? 1 : -1) * (f.dt / ADS_SEC), 0, 1);
    this.sprint += ((speed > 6.2 && !aiming && !reloading ? 1 : 0) - this.sprint) * k(8);
    this.bobAmp += (Math.min(speed / 4.5, 1.5) - this.bobAmp) * k(6);
    this.bobPhase += f.dt * (3.2 + speed * 1.15);
    this.recoil *= Math.exp(-13 * f.dt);
    this.recoilRoll *= Math.exp(-10 * f.dt);

    // the gun trails the mouse a little and settles back
    f.camera.getWorldDirection(this.dir);
    const yaw = Math.atan2(this.dir.x, this.dir.z);
    const pitch = Math.asin(THREE.MathUtils.clamp(this.dir.y, -1, 1));
    if (Number.isNaN(this.lookYaw)) [this.lookYaw, this.lookPitch] = [yaw, pitch];
    const dYaw = Math.atan2(Math.sin(yaw - this.lookYaw), Math.cos(yaw - this.lookYaw));
    const dPitch = pitch - this.lookPitch;
    [this.lookYaw, this.lookPitch] = [yaw, pitch];
    const lag = 1 - this.ads * 0.7;
    this.swayYaw = THREE.MathUtils.clamp(this.swayYaw + dYaw * 0.35 * lag, -0.09, 0.09) * Math.exp(-9 * f.dt);
    this.swayPitch = THREE.MathUtils.clamp(this.swayPitch + dPitch * 0.35 * lag, -0.07, 0.07) * Math.exp(-9 * f.dt);

    const e = smooth(this.raise);
    const a = smooth(this.ads);
    const p = this.pose.position;
    p.set(...hold.hip).lerp(this.tmp.set(...hold.ads), a);
    const rot = new THREE.Euler(0, 0, 0, 'YXZ');
    // aimed: turned up about the front sight, which stays on the crosshair (see Hold.adsPitch)
    const th = hold.adsPitch * a;
    const [dy, dz] = [hold.ads[1], MUZZLE_Z[this.kind!]];
    p.y += dy * Math.cos(th) - dz * Math.sin(th) - dy;
    p.z += dy * Math.sin(th) + dz * Math.cos(th) - dz;
    rot.x += th;
    const still = 1 - a * 0.75;
    // breathing
    p.y += Math.sin(f.simSec * 1.4) * 0.0022 * still;
    rot.x += Math.sin(f.simSec * 0.9) * 0.006 * still;
    // walking and sprinting
    const bob = this.bobAmp * (1 - a * 0.7);
    p.x += Math.sin(this.bobPhase) * 0.011 * bob;
    p.y -= Math.abs(Math.cos(this.bobPhase)) * 0.013 * bob;
    rot.z += Math.sin(this.bobPhase) * 0.02 * bob;
    p.x -= this.sprint * 0.05;
    p.y -= this.sprint * 0.04;
    rot.x -= this.sprint * 0.42;
    rot.y += this.sprint * 0.55;
    // mouse sway
    rot.y += this.swayYaw;
    rot.x += this.swayPitch;
    p.x -= this.swayYaw * 0.12;
    p.y -= this.swayPitch * 0.12;
    // recoil
    // aimed, the camera kicks too, so the gun has to jump further against it to read
    p.z += this.recoil * (0.055 + 0.08 * a);
    p.y += this.recoil * (0.012 + 0.045 * a);
    rot.x += this.recoil * (0.13 + 0.3 * a);
    rot.z += this.recoilRoll;
    // drawing it: up from below, muzzle down and in
    p.y -= (1 - e) * 0.36;
    rot.x -= (1 - e) * 1.15;
    rot.y += (1 - e) * 0.35;
    // reloading: brought up and in, tipped so the magazine well turns to the other hand (the bolt rifle is fed from the
    // top, so it tips the other way)
    const { lift, roll, out = 0 } = hold.reload ?? RELOAD;
    const tilt = hump(0, 0.2, 0.8, 1, reload);
    p.y += tilt * lift;
    p.x -= tilt * 0.13;
    p.z += tilt * (0.05 - out);
    rot.x += tilt * 0.35;
    rot.z += tilt * roll;
    // the rifle's bolt and the shotgun's pump are worked after each shot (not while reloading)
    const since = f.simSec - this.firedSec;
    const action = this.kind === 'bolt_rifle' ? hump(0.28, 0.5, 0.85, 1.1, since) : this.kind === 'shotgun' ? hump(0.2, 0.36, 0.5, 0.68, since) : 0;
    rot.z += action * (this.kind === 'bolt_rifle' ? 0.32 : 0.12);
    p.y -= action * 0.02;
    this.pose.rotation.copy(rot);
    this.pose.updateMatrix();

    this.animateParts(f, since, reload);
    this.placeHands(hold, reload, action);
    this.placeFlash(f.simSec);
    this.view.visible = !this.scoped;
  }

  private consumeShots(f: FpsGunFrame): void {
    if (this.lastSeq < 0) {
      this.lastSeq = f.shotEvents.at(-1)?.seq ?? 0;
      return;
    }
    for (const ev of f.shotEvents) {
      if (ev.seq <= this.lastSeq) continue;
      this.lastSeq = ev.seq;
      if (ev.shooterId !== f.agent.id) continue;
      if (ev.kind === 'dry') {
        this.recoil = Math.max(this.recoil, 0.12);
        continue;
      }
      this.firedSec = f.simSec;
      if (!ev.suppressed) this.flashSec = f.simSec;
      const kick = 0.35 + GUNS[ev.gun].kick * 11;
      this.recoil = Math.min(this.recoil + kick, 1.8);
      this.recoilRoll += (ev.seq % 2 ? 1 : -1) * 0.025 * kick;
    }
  }

  private equip(kind: GunKind, gun: ItemEntity): void {
    if (this.model) this.pose.remove(this.model.root);
    let model = this.models.get(kind);
    if (!model) {
      model = createGunModel(kind, gun.suppressor === 'fitted');
      model.root.rotation.y = Math.PI; // its barrel points along +Z; ahead is -Z
      this.models.set(kind, model);
    }
    if (kind === 'machine_gun') for (const leg of ['bipod_l', 'bipod_r']) model.part(leg)?.rotation.set(Math.PI / 2, 0, 0);
    this.pose.add(model.root);
    this.model = model;
    this.kind = kind;
    this.gunId = gun.id;
    this.firedSec = -Infinity;
    this.recoil = 0;
  }

  /** The flash rides the muzzle of the gun on screen, drawn in front of the world like the gun itself */
  private placeFlash(simSec: number): void {
    const age = simSec - this.flashSec;
    this.flash.visible = age >= 0 && age < FLASH_SEC;
    if (!this.flash.visible) return;
    this.pose.updateMatrixWorld(true);
    this.flash.position.copy(this.view.worldToLocal(this.model!.muzzle(this.tmp)));
    this.flash.quaternion.copy(this.pose.quaternion);
    this.flash.rotateZ((this.flashSec * 997) % Math.PI);
    // aimed, the slide hides the middle of it: wider, so it shows round the sights
    // aimed, the same size on screen whichever gun: a muzzle nearer the eye gets a smaller flash
    const near = THREE.MathUtils.lerp(1, THREE.MathUtils.clamp(this.flash.position.length() / 0.9, 0.3, 1) * 0.7, smooth(this.ads));
    this.flash.scale.setScalar((1 + age * 14) * (1 + smooth(this.ads) * 0.3) * near);
    (this.flash.material as THREE.MeshBasicMaterial).opacity = 1 - age / FLASH_SEC;
  }

  /** Slide, hammer, bolt, pump, trigger and magazine */
  private animateParts(f: FpsGunFrame, since: number, reload: number): void {
    const m = this.model!;
    const empty = f.gun?.ammo === 0;
    if (this.kind === 'pistol') {
      const back = since < SLIDE_BACK_SEC ? since / SLIDE_BACK_SEC : empty ? 1 : 1 - (since - SLIDE_BACK_SEC) / (SLIDE_HOME_SEC - SLIDE_BACK_SEC);
      // the slide goes home again at the end of a reload
      m.cycle(THREE.MathUtils.clamp(reload > 0.85 ? 1 - step(0.85, 0.95, reload) : back, 0, 1));
    }
    const rest = (name: string) => {
      const part = m.part(name);
      if (part && part.userData.rest === undefined) part.userData.rest = part.position.clone();
      return part;
    };
    const bolt = rest('bolt');
    if (bolt) {
      const travel = this.kind === 'bolt_rifle' ? hump(0.4, 0.58, 0.72, 0.92, since) : this.kind === 'shotgun' ? 0 : since < 0.03 ? since / 0.03 : 1 - step(0.03, 0.09, since);
      const charge = this.kind === 'bolt_rifle' ? hump(0.04, 0.12, 0.86, 0.95, reload) : hump(0.84, 0.9, 0.93, 0.98, reload); // the rifle's bolt stays open while it is fed; others charge at the end
      bolt.position.z = (bolt.userData.rest as THREE.Vector3).z - BOLT_TRAVEL * Math.max(travel, charge) * (this.kind === 'bolt_rifle' ? 1 : 0.5);
    }
    const pump = rest('pump');
    if (pump) pump.position.z = (pump.userData.rest as THREE.Vector3).z - PUMP_TRAVEL * Math.max(hump(0.26, 0.38, 0.46, 0.6, since), hump(0.86, 0.9, 0.93, 0.98, reload));
    const trigger = rest('trigger');
    if (trigger) trigger.rotation.x = since < 0.08 ? -0.4 : 0;
    const mag = rest('mag');
    if (mag) {
      // out with the old one, in with the new
      const { drop, shown } = magDrop(reload);
      mag.position.y = (mag.userData.rest as THREE.Vector3).y - drop;
      mag.visible = shown;
      const belt = m.part('belt');
      if (belt) belt.visible = drop < 0.02; // it comes and goes with its box
    }
    // the shotgun loads shell by shell: the pump hand dips for each
  }

  private placeHands(hold: Hold, reload: number, action: number): void {
    const m = this.model!;
    this.view.updateMatrixWorld(true);
    const a = smooth(this.ads);
    this.arms.right.position.set(...RIGHT_SHOULDER);
    this.arms.left.position.set(...hold.leftShoulder);
    const up = hump(0, 0.15, 0.85, 1, reload);
    for (const side of ['right', 'left'] as const) {
      if (hold.hipShoulders) this.arms[side].position.set(...hold.hipShoulders[side]);
      if (hold.reloadShoulders) this.arms[side].position.lerp(this.tmp.set(...hold.reloadShoulders[side]), up);
    }
    if (hold.adsShoulders) for (const side of ['right', 'left'] as const) this.arms[side].position.lerp(this.tmp.set(...hold.adsShoulders[side]), a);
    const out = hold.adsShoulders?.elbowsOut ? a : 0;
    const toView = (x: number, y: number, z: number, out: THREE.Vector3) => this.view.worldToLocal(m.root.localToWorld(out.set(x, y, z)));
    const fists = this.kind === 'pistol' ? this.pistolHands : null;
    if (fists && fists.root.parent !== m.root) { m.root.add(fists.root); this.squeezeNew(); }
    for (const hand of this.openHands) hand.visible = !fists;
    if (fists) [fists.left.group.visible, fists.mag.group.visible] = [reload === 0, reload > 0];
    const drop = fists ? WRIST_DROP + WRIST_LENGTH : HAND_DROP;
    reachWithArm(this.arms.right, toView(...(fists ? PISTOL_WRISTS.right : hold.grip ?? GRIP), this.tmp), RIGHT_POLE.clone().lerp(ADS_POLE.right, out), drop);
    const support = toView(...(fists ? PISTOL_WRISTS.left : hold.support), new THREE.Vector3());
    if (hold.adsSupport) support.lerp(toView(...hold.adsSupport, this.tmp), a);
    if (reload > 0) support.copy(this.reloadHand(hold, reload, support, toView));
    // a pump stroke carries the fore-end hand with it
    if (this.kind === 'shotgun') support.z += action * 0.06;
    reachWithArm(this.arms.left, support, LEFT_POLE.clone().lerp(ADS_POLE.left, out), drop);
    if (!fists) return;
    fists.mag.group.position.copy(m.root.worldToLocal(this.view.localToWorld(support))).sub(this.tmp.set(...MAG_WRIST));
    // the magazine goes where the hand goes, all the way to the pouch and back
    const mag = m.part('mag');
    if (mag && reload > 0.2 && reload < 0.78) mag.position.copy(mag.userData.rest as THREE.Vector3).add(fists.mag.group.position).y -= MAG_LIFT;
    for (const [arm, hand] of [['right', fists.right], ['left', reload > 0 ? fists.mag : fists.left]] as const) {
      const end = this.arms[arm].userData.wrist as THREE.Group;
      end.updateWorldMatrix(true, false);
      hand.reach(m.root.worldToLocal(end.getWorldPosition(this.tmp)));
    }
  }

  /**
   * The off hand during a reload. With a magazine: to the well, pull the old one down and away off screen, come back
   * with the new one, push it home and return to the fore-end. Shotgun and rifle: feed rounds in one by one.
   */
  private reloadHand(hold: Hold, p: number, support: THREE.Vector3, toView: (x: number, y: number, z: number, out: THREE.Vector3) => THREE.Vector3): THREE.Vector3 {
    const out = new THREE.Vector3();
    const mag = this.model!.part('mag')?.userData.rest as THREE.Vector3 | undefined;
    if (!mag) {
      // the shotgun's loading port is under the receiver; the rifle is fed from the top with its bolt open
      const port = this.kind === 'bolt_rifle' ? toView(0, 0.09, -0.03, new THREE.Vector3()) : toView(0, -0.07, 0.06, new THREE.Vector3());
      const feeding = hump(0.08, 0.16, 0.8, 0.9, p);
      const rounds = this.kind === 'bolt_rifle' ? 3 : 4;
      const u = THREE.MathUtils.clamp((p - 0.16) / 0.64, 0, 0.999) * rounds % 1;
      const atPort = hump(0.3, 0.45, 0.7, 0.85, u);
      out.copy(ROUNDS).lerp(port, atPort);
      return support.clone().lerp(out, feeding);
    }
    const { drop } = magDrop(p);
    const [hx, hy, hz] = hold.magHold ?? [0, -0.05, 0];
    const well = toView(mag.x + hx, mag.y + hy - drop, mag.z + hz, new THREE.Vector3());
    if (p < 0.2) return support.clone().lerp(well, step(0.08, 0.2, p));
    if (p < 0.38 || (p >= 0.62 && p < 0.78)) return well;
    if (p < 0.55) return well.clone().lerp(POUCH, p < 0.45 ? step(0.38, 0.45, p) : 1);
    if (p < 0.62) return POUCH.clone().lerp(well, step(0.55, 0.62, p));
    return well.lerp(support, step(0.78, 0.9, p));
  }

  /** Swap the stand-in arms for this crew member's own sleeves and hands once they load */
  private dressArms(bay: number): void {
    this.armsBay = bay;
    void crewArmParts(bay).then(
      (parts) => {
        if (this.armsBay !== bay) return;
        const fill = (arm: THREE.Group, upper: THREE.BufferGeometry, fore: THREE.BufferGeometry, hand: THREE.BufferGeometry) => {
          const { elbow, wrist } = arm.userData as { elbow: THREE.Group; wrist: THREE.Group };
          for (const joint of [arm, elbow, wrist]) for (const o of joint.children.filter((c) => (c as THREE.Mesh).isMesh)) joint.remove(o);
          arm.add(new THREE.Mesh(upper, crewClothMaterial()));
          elbow.add(new THREE.Mesh(fore, crewClothMaterial()));
          wrist.add(new THREE.Mesh(hand, crewClothMaterial()));
        };
        fill(this.arms.right, parts.upper_arm_r, parts.forearm_r, parts.hand_r);
        fill(this.arms.left, parts.upper_arm_l, parts.forearm_l, parts.hand_l);
        const c = parts.hand_r.getAttribute('color');
        this.pistolHands?.root.removeFromParent();
        this.pistolHands = makePistolHands(new THREE.Color().fromBufferAttribute(c as THREE.BufferAttribute, Math.floor(c.count / 2)), crewSkinMaterial());
        this.openHands = [this.arms.right, this.arms.left].map((arm) => (arm.userData.wrist as THREE.Group).children[0]);
      },
      () => {}, // the stand-in arms stay
    );
  }

  /** Gives every mesh that has appeared since (a model finishing its load) the squeezed-depth material */
  private squeezeNew(): void {
    this.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.fpsSqueezed === mesh.material) return;
      if (this.kind === 'shotgun' && mesh.parent?.name === 'body') mesh.geometry = withoutShellHolder(mesh.geometry);
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(squeeze) : squeeze(mesh.material);
      mesh.userData.fpsSqueezed = mesh.material;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = mesh === this.flash ? 11 : 10;
    });
  }
}

/** A shoulder with an elbow and a wrist, as on the third-person body, holding plain sleeves and a hand until the crew's load */
export function makeArm(): THREE.Group {
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.8, flatShading: true });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a27e, roughness: 0.8, flatShading: true });
  const shoulder = new THREE.Group();
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.14), sleeve);
  upper.position.y = -0.17;
  const elbow = new THREE.Group();
  elbow.position.y = -ELBOW_DROP;
  const fore = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 0.12), sleeve);
  fore.position.y = -0.15;
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.095), skin);
  const wrist = new THREE.Group();
  wrist.position.y = ELBOW_DROP - WRIST_DROP;
  hand.position.y = WRIST_DROP - HAND_DROP;
  wrist.add(hand);
  elbow.add(fore, wrist);
  shoulder.add(upper, elbow);
  Object.assign(shoulder.userData, { elbow, wrist });
  return shoulder;
}
