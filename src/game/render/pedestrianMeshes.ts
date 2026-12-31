import * as THREE from 'three';
import { catchesLamps } from './lampLight';
import { CIVILIAN_TUNING } from '../data/civilianConfig';
import type { Pedestrian } from '../sim/pedestrians';
import { JOINTS, RADIUS, type Joint, type Ragdoll } from '../sim/ragdoll';
import { artParts, hasArt } from './artModels';
import { eraGrade } from './atmosphere';
import { shade } from './npcMeshes';
import { PartPool } from './partPool';

// Matching jacket, trim, trousers and hair. Wardrobes stay tied to stable sim IDs.
const outfits = [
  [0x168b89, 0xffbb53, 0x253455, 0x331e20],
  [0xb44a59, 0xffecc5, 0x405680, 0x241a21],
  [0xf0ae3c, 0x733d54, 0x354460, 0x613629],
  [0x5666a1, 0x93ebdd, 0x2c3443, 0xc5813d],
  [0xf1debe, 0x287c90, 0x774436, 0x332928],
  [0x7c497d, 0xf48169, 0x263956, 0x1d1723],
  [0x356188, 0xe9e0c1, 0x735446, 0x45302a],
];
const skin = [0xbf7853, 0xe8a477, 0x814831, 0xf4bc8e, 0xa75d41];

/** The paints a shaped body part can use (material names in art/baku/people.js), in palette order */
const PAINTS = ['skin', 'skin_dark', 'lip', 'hair', 'hair_light', 'top', 'top_dark', 'shirt', 'trousers', 'legs', 'shoe', 'sole', 'belt', 'accent', 'metal', 'lens', 'eye', 'white'] as const;
type Paint = (typeof PAINTS)[number];
/** Blender-built parts, one bone each. A person wears one torso, head and hair, and two of each limb part. */
const TORSOS = ['torso_blazer', 'torso_bomber', 'torso_shirt', 'torso_blouse'] as const, HEADS = ['head_m', 'head_f'] as const;
const HAIRS = ['hair_short', 'hair_feather', 'hair_perm', 'hair_bob', 'hair_thin', 'hair_cap'] as const;
const LIMBS = ['thigh', 'thigh_skirt', 'shin', 'shin_bare', 'shoe', 'sleeve', 'sleeve_short', 'forearm', 'forearm_bare'] as const;
const SHAPES = [...TORSOS, ...HEADS, ...HAIRS, ...LIMBS, 'shades', 'phone'] as const;
type Shape = (typeof SHAPES)[number];
const SHAPE_INDEX = Object.fromEntries(SHAPES.map((s, i) => [s, i])) as Record<Shape, number>;
/** Torso, head, hair, shades, phone, and five parts for each side's arm and leg */
const MOST_WORN = 15;

const hairColours = [0x2b1d16, 0x5a3622, 0x1a1518, 0x8a4a26, 0xc99a55, 0x3d2a20, 0x9c9792, 0x6b4a30];
const shoeColours = [0x3a2a24, 0xe9e4d8, 0x7a4f30, 0x1f1c22];
const legColours = [0, 0x4a3a40, 0, 0xc9a58a]; // 0 = bare skin

interface Wardrobe { torso: Shape; head: Shape; hair: Shape; skirt: boolean; short: boolean; shades: boolean; paint: Record<Paint, number> }
/** Looks go round after this many people, when every list below has come back to its start */
const LOOKS = 840;
const wardrobes: Wardrobe[] = [];
/** What someone wears, from their stable sim ID */
function wardrobe(id: number): Wardrobe {
  const n = id % LOOKS;
  return (wardrobes[n] ??= dress(n));
}
function dress(n: number): Wardrobe {
  const [jacket, trim, pants] = outfits[n % outfits.length], face = skin[n % skin.length];
  const woman = n % 2 === 1, k = n >> 1;
  const torso = woman ? (['torso_blouse', 'torso_shirt', 'torso_blouse', 'torso_bomber'] as const)[k % 4] : (['torso_bomber', 'torso_blazer', 'torso_shirt'] as const)[k % 3];
  const hair = woman ? (['hair_bob', 'hair_perm', 'hair_feather'] as const)[k % 3] : (['hair_cap', 'hair_short', 'hair_thin', 'hair_short', 'hair_feather'] as const)[k % 5];
  // darker skin goes with darker hair
  const locks = hairColours[face === 0x814831 ? [0, 2, 5][k % 3] : (n * 3 + (k % 5)) % hairColours.length];
  const legs = legColours[k % legColours.length] || face;
  const cream = 0xefe2ca;
  return {
    torso, hair, head: woman ? 'head_f' : 'head_m', skirt: woman && torso !== 'torso_bomber' && k % 3 !== 1, short: torso === 'torso_shirt', shades: n % 6 === 0 || n % 11 === 3,
    paint: {
      skin: face, skin_dark: shade(face, 0.8), lip: woman ? [0xb8404e, 0xa8505a, 0xc2584c][k % 3] : shade(face, 0.78), hair: locks, hair_light: shade(locks, 1.25),
      top: jacket, top_dark: shade(jacket, 0.72), shirt: torso === 'torso_bomber' ? shade(jacket, 0.86) : cream, trousers: pants, legs,
      shoe: shoeColours[(n * 3 + 1) % shoeColours.length], sole: 0xcfc6b2, belt: 0x352839, accent: trim, metal: 0xd9b45a, lens: 0x1d1b24, eye: 0x261d2b, white: 0xf3efe6,
    },
  };
}
/** Every look's colours, one row each: a part looks its own up by paint and row, so a crowd is one draw call */
function palette(): THREE.DataTexture {
  const data = new Float32Array(LOOKS * PAINTS.length * 4), c = new THREE.Color();
  for (let n = 0; n < LOOKS; n++) PAINTS.forEach((paint, i) => c.setHex(eraGrade(wardrobe(n).paint[paint])).toArray(data, (n * PAINTS.length + i) * 4));
  const map = new THREE.DataTexture(data, PAINTS.length, LOOKS, THREE.RGBAFormat, THREE.FloatType);
  map.needsUpdate = true;
  return map;
}
/** A part's geometry with each corner's paint as a number. The library bakes colours in, so ask it for a grey per paint and read them back. */
function numbered(shape: Shape): THREE.BufferGeometry {
  const greys = PAINTS.map((_, i) => 0x101010 + i * 0x0c0c0c), level = greys.map((g) => new THREE.Color(eraGrade(g)).g); // red may carry the finish
  const from = artParts(`ped_${shape}`, Object.fromEntries(PAINTS.map((p, i) => [p, greys[i]])))[0].geometry;
  const colour = from.getAttribute('color'), paint = new Float32Array(colour.count);
  for (let i = 0; i < paint.length; i++) paint[i] = level.reduce((best, v, k) => (Math.abs(v - colour.getY(i)) < Math.abs(level[best] - colour.getY(i)) ? k : best), 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', from.getAttribute('position').clone());
  geometry.setAttribute('normal', from.getAttribute('normal').clone());
  geometry.setAttribute('paint', new THREE.BufferAttribute(paint, 1));
  return geometry;
}

const tau = Math.PI * 2;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const smooth = (t: number) => t * t * (3 - 2 * t);
const J = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>;
const UPPER: readonly number[] = [J.head, J.neck, J.chest, J.shoulderL, J.shoulderR, J.elbowL, J.elbowR, J.handL, J.handR];
const INDOORS = 0.16; // own light of people in a shop: its lamps barely reach them, and they would be silhouettes at night
const BLEND_SEC = 0.2; // from the last drawn pose into a ragdoll or a stumble
const NOD = Math.tan(0.21), TILT = 0.56; // radians: heads tilt up to 32 degrees round a neck nodded by 12
/** Getting up goes over three moves that run into each other: shares of the time each starts and ends at */
const MOVES = [[0, 0.42], [0.3, 0.72], [0.6, 1]] as const;
const JUMP = 1; // metres: further than this between two steps and they were put there, not walked
const STEADY_SEC = 1.2; // to find their balance after a stumble
const LEAN = 0.35; // how far a stumbling body tips

/** Half-way up, in JOINTS order: across (left is +x), up, forward */
const crouch = (faceUp: boolean): readonly (readonly [number, number, number])[] => [
  [0, 1, 0.46], [0, 0.87, 0.37], [0, 0.68, 0.19], [0.24, 0.79, 0.3], [-0.24, 0.79, 0.3],
  // from the back they push off their knees, from the front off the ground
  ...(faceUp ? [[0.31, 0.56, 0.2], [-0.31, 0.56, 0.2], [0.2, 0.49, 0.42], [-0.2, 0.49, 0.42]] as const
    : [[0.3, 0.5, 0.38], [-0.3, 0.5, 0.38], [0.27, 0.22, 0.5], [-0.27, 0.22, 0.5]] as const),
  [0.1, 0.42, -0.05], [-0.1, 0.42, -0.05], [0.13, 0.45, 0.36], [-0.13, 0.45, 0.36], [0.12, 0.09, 0.16], [-0.12, 0.09, 0.16],
];
const CROUCH = { up: crouch(true), down: crouch(false) };
/** The first move: sitting up with the hands behind, or onto hands and knees */
const PROP: Record<'up' | 'down', readonly (readonly [number, number, number])[]> = {
  up: [[0, 0.83, -0.17], [0, 0.69, -0.2], [0, 0.43, -0.1], [0.24, 0.6, -0.18], [-0.24, 0.6, -0.18], [0.29, 0.35, -0.33], [-0.29, 0.35, -0.33],
    [0.3, 0.07, -0.42], [-0.3, 0.07, -0.42], [0.1, 0.12, 0], [-0.1, 0.12, 0], [0.13, 0.4, 0.31], [-0.13, 0.4, 0.31], [0.13, 0.09, 0.6], [-0.13, 0.09, 0.6]],
  down: [[0, 0.72, 0.71], [0, 0.62, 0.58], [0, 0.54, 0.32], [0.24, 0.58, 0.48], [-0.24, 0.58, 0.48], [0.26, 0.32, 0.41], [-0.26, 0.32, 0.41],
    [0.24, 0.07, 0.52], [-0.24, 0.07, 0.52], [0.1, 0.47, 0], [-0.1, 0.47, 0], [0.12, 0.07, -0.1], [-0.12, 0.07, -0.1], [0.12, 0.09, -0.5], [-0.12, 0.09, -0.5]],
};

/** On flat ground a little above it, so soles don't flicker; in a tunnel as deep as they are (#643) */
const heightOf = (y: number, lift: number) => (y < 0 ? y : Math.max(y, lift));

const joints = () => JOINTS.map(() => new THREE.Vector3());

interface Pose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  remaining: number;
  yaw: number;
  phase: number;
  weight: number;
  /** Which way a stumble tips the body, world x and z */
  lean: THREE.Vector2;
  /** 0 just after a stumble, 1 once they have their balance back */
  steady: number;
  /** The joints as last drawn, and how far they still are from where the body really is (fading out) */
  drawn: THREE.Vector3[];
  offset: THREE.Vector3[];
  settle: number;
  body?: Ragdoll;
  rising: boolean;
  /** 0 = feet flat under an upright body, 1 = feet follow the shins */
  limp: number;
  /** 0..1: how far the hands are up in a hold-up (#380) */
  hands: number;
}

/** Pixels of a 4x4 block drop out one by one as `fade` goes from 1 to 0; above 1 the rest is light of their own. With `shaped`, bodies come from that pool and colours from its palette. */
function ditherFade(material: THREE.Material, shaped?: { pool: PartPool; looks: THREE.Texture }): void {
  if (shaped) material.customProgramCacheKey = () => 'crowd-palette';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${shaped ? '' : 'attribute float fade;\n'}varying float vFade;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFade = ${shaped ? 'partFade' : 'fade'};`);
    if (shaped) {
      shader.uniforms.looks = { value: shaped.looks };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D looks;\nvarying vec3 vPaint;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = texelFetch(looks, ivec2(int(partPaint + 0.5), int(partLook + 0.5)), 0).rgb;');
      shaped.pool.patch(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vPaint;');
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying float vFade;
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }`)
      .replace('void main() {', `void main() {
  if (vFade < 0.999 && bayer2(0.5 * gl_FragCoord.xy) * 0.25 + bayer2(gl_FragCoord.xy) >= vFade) discard;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * max(0.0, vFade - 1.0);');
  };
}

/**
 * The entire population in two draw calls: one of body parts, one of contact shadows. Neither when nobody is in view.
 * Without the Blender-built parts (tests, a failed download) everybody is put together from boxes.
 */
export class PedestrianMeshes {
  readonly root = new THREE.Group();
  private poses = new Map<number, Pose>();
  /** The Blender-built shapes, or none when bodies are boxes */
  readonly shaped?: PartPool;
  private boxes?: THREE.InstancedMesh;
  private looks?: THREE.DataTexture;
  private shade: THREE.InstancedMesh;
  private readonly frustum = new THREE.Frustum();
  /** Covers a whole body, lying or standing, and its contact shadow */
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 2.5);
  private local = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private colour = new THREE.Color();
  private time = 0;
  private fade = 1;
  private scale = 1;
  private goal = joints();
  private across = new THREE.Vector3();
  private up = new THREE.Vector3();
  private front = new THREE.Vector3();
  private real = new THREE.Vector3();
  /** The bone last placed: its own across and up */
  private side = new THREE.Vector3();
  private parent = new THREE.Vector3();
  private middle = new THREE.Vector3();
  private bone = new THREE.Vector3();
  private torso = new THREE.Matrix4();
  private frame = new THREE.Matrix4();

  constructor(capacity = 50) {
    const cloth = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    if (SHAPES.every((s) => hasArt(`ped_${s}`))) {
      const pool = this.shaped = new PartPool(SHAPES.map(numbered), cloth, capacity * MOST_WORN);
      ditherFade(cloth, { pool, looks: this.looks = palette() });
      this.root.add(pool.mesh);
    } else {
      const box = new THREE.BoxGeometry(), most = capacity * 48;
      box.setAttribute('fade', new THREE.InstancedBufferAttribute(new Float32Array(most).fill(1), 1).setUsage(THREE.DynamicDrawUsage));
      this.boxes = new THREE.InstancedMesh(box, cloth, most);
      ditherFade(cloth);
      this.root.add(this.boxes);
    }
    this.root.children[0].receiveShadow = true;
    catchesLamps(cloth);
    this.shade = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x151228, transparent: true, opacity: 0.28, depthWrite: false }), capacity);
    this.root.add(this.shade);
    for (const mesh of [this.boxes, this.shade]) {
      if (!mesh) continue;
      mesh.count = 0;
      mesh.frustumCulled = false; // The batch spans the city and its bounds change every frame.
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
  }

  dispose() {
    for (const mesh of this.root.children as THREE.Mesh[]) {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.shaped?.dispose();
    this.looks?.dispose();
  }

  /** A box placed in a bone's frame (metres at scale 1) */
  private box(frame: THREE.Matrix4, colour: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    const part = this.local;
    part.position.set(x, y, z);
    part.rotation.x = tilt;
    part.scale.set(w, h, d);
    part.updateMatrix();
    const parts = this.boxes!, i = parts.count++;
    parts.setMatrixAt(i, this.matrix.multiplyMatrices(frame, part.matrix));
    parts.setColorAt(i, this.colour.setHex(colour));
    (parts.geometry.getAttribute('fade') as THREE.InstancedBufferAttribute).setX(i, this.fade);
  }

  /** A Blender-built part placed in a bone's frame, in the colours of person `id`; `wide` stretches it sideways */
  private wear(shape: Shape, frame: THREE.Matrix4, id: number, wide = 1) {
    this.shaped!.add(SHAPE_INDEX[shape], wide === 1 ? frame : this.matrix.copy(frame).scale(tmpScale.set(wide, 1, 1)), id % LOOKS, this.fade);
  }

  /** `alpha` is how far the frame lies between the last two simulation steps. With `camera`, only people in its view are drawn. */
  update(people: readonly Pedestrian[], eye: THREE.Vector3, time: number, alpha = 1, camera?: THREE.Camera) {
    if (camera) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    const dt = Math.min(0.25, Math.max(0, time - this.time));
    this.time = time;
    this.shaped?.clear();
    if (this.boxes) this.boxes.count = 0;
    this.shade.count = 0;
    for (const p of people) {
      let pose = this.poses.get(p.id);
      const fresh = !pose;
      if (!pose) {
        const start = new THREE.Vector3().copy(p.pos);
        pose = { pos: start, target: start.clone(), remaining: 0, yaw: p.yaw, phase: (p.id * 0.37) % 1, weight: 0,
          lean: new THREE.Vector2(), steady: 1, drawn: joints(), offset: joints(), settle: 0, rising: false, limp: 0, hands: 0 };
        this.poses.set(p.id, pose);
      }
      const { pos } = pose;
      this.scale = p.scale;
      this.fade = p.indoors ? 1 + INDOORS : p.fade;
      // asphalt top
      const lift = p.pos.y === 0 ? 0.026 : 0;
      const limp = pose.limp, most = fresh ? 1 : dt / BLEND_SEC;
      if (p.ragdoll) {
        this.lying(p, pose, alpha, lift);
      } else {
        this.walk(p, pose, dt, lift);
      }
      pose.limp = limp + Math.max(-most, Math.min(most, pose.limp - limp));
      // Into a ragdoll, or out of getting up: ease over from whatever was on screen
      const rising = p.state === 'gettingUp';
      if (!fresh && ((p.ragdoll && pose.body !== p.ragdoll) || (pose.rising && !rising))) {
        pose.settle = 1;
        // a first hit eases from where they stood: measured after it, they would lag behind and be drawn inside the car
        const stood = pose.body ? undefined : p.ragdoll?.prev;
        pose.offset.forEach((o, i) => {
          if (stood) o.subVectors(pose.drawn[i], stood[i]).y -= lift;
          else o.subVectors(pose.drawn[i], this.goal[i]);
        });
      }
      pose.body = p.ragdoll;
      pose.rising = rising;
      const left = smooth(pose.settle);
      pose.drawn.forEach((d, i) => {
        d.copy(this.goal[i]);
        if (left > 0) d.addScaledVector(pose.offset[i], left);
      });
      pose.settle = Math.max(0, pose.settle - dt / BLEND_SEC);
      this.bounds.center.copy(pose.drawn[J.chest]);
      if (camera && !this.frustum.intersectsSphere(this.bounds)) continue;
      const range = pos.distanceTo(eye);
      this.draw(p.id, pose, range, p.call?.run === 0);
      if (range < 70 && p.fade > 0.5) {
        // a lying body darkens more ground
        const spread = 1 + 0.9 * pose.limp;
        this.matrix.makeScale(0.29 * p.scale * spread, 1, 0.39 * p.scale * spread);
        this.matrix.setPosition(pos.x, heightOf(pos.y, lift) + 0.012, pos.z);
        this.shade.setMatrixAt(this.shade.count++, this.matrix);
      }
    }
    if (this.poses.size > people.length) {
      const here = new Set(people.map((p) => p.id));
      for (const id of this.poses.keys()) if (!here.has(id)) this.poses.delete(id);
    }
    this.shaped?.finish();
    for (const mesh of [this.boxes, this.shade]) {
      if (!mesh) continue;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    if (this.boxes) this.boxes.geometry.getAttribute('fade').needsUpdate = true;
  }

  /** Sets one joint from person space: across, up, forward at scale 1 */
  private put(joint: number, pos: THREE.Vector3, yaw: number, x: number, y: number, z: number, lift: number): void {
    const s = Math.sin(yaw), c = Math.cos(yaw), k = this.scale;
    this.goal[joint].set(pos.x + (x * c + z * s) * k, heightOf(pos.y, lift) + y * k, pos.z + (z * c - x * s) * k);
  }

  private lying(p: Pedestrian, pose: Pose, alpha: number, lift: number): void {
    const { points, prev } = p.ragdoll!;
    pose.pos.copy(p.pos);
    pose.target.copy(p.pos);
    pose.remaining = pose.weight = pose.steady = 0;
    pose.lean.set(0, 0);
    const a = p.ragdoll!.asleep ? 1 : alpha;
    pose.limp = 1;
    this.goal.forEach((g, i) => g.set(
      prev[i].x + (points[i].x - prev[i].x) * a, prev[i].y + (points[i].y - prev[i].y) * a + lift, prev[i].z + (points[i].z - prev[i].z) * a));
    if (p.state !== 'gettingUp') return;
    pose.yaw = p.yaw;
    const [toProp, toCrouch, toStand] = MOVES.map(([from, to]) => smooth(Math.min(1, Math.max(0, (p.rise - from) / (to - from)))));
    const ground = this.goal.map((g) => g.clone());
    this.stance(p, pose, lift);
    const up = this.goal.map((g) => g.clone());
    const way = p.faceUp ? 'up' : 'down';
    CROUCH[way].forEach(([x, y, z], i) => {
      const [px, py, pz] = PROP[way][i];
      this.put(i, pose.pos, pose.yaw, px, py, pz, lift);
      const from = ground[i].lerp(this.goal[i], toProp);
      this.put(i, pose.pos, pose.yaw, x, y, z, lift);
      this.goal[i].copy(from.lerp(this.goal[i], toCrouch).lerp(up[i], toStand));
    });
    pose.limp = 1 - toCrouch;
  }

  private walk(p: Pedestrian, pose: Pose, dt: number, lift: number): void {
    const { pos } = pose;
    if (pos.distanceToSquared(p.pos) > JUMP * JUMP) {
      pos.copy(p.pos);
      pose.target.copy(p.pos);
      pose.yaw = p.yaw;
      pose.remaining = 0;
    }
    // The far simulation advances every 12 ticks. Consume each new sample
    // at constant speed so the stride doesn't speed up and slow down at 5 Hz.
    if (!pose.target.equals(p.pos)) {
      pose.target.copy(p.pos);
      pose.remaining = p.near ? 1 / 30 : 0.2;
    }
    const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z;
    const blend = pose.remaining > 0 ? Math.min(1, dt / pose.remaining) : 0;
    pose.remaining = Math.max(0, pose.remaining - dt);
    const distance = Math.hypot(dx, dz) * blend;
    pos.lerp(p.pos, blend);
    const stumbling = p.state === 'stumbling';
    // hands go up fast when a gun comes out, and down a little slower (#380)
    pose.hands = Math.max(0, Math.min(1, pose.hands + (p.state === 'heldUp' ? dt / 0.25 : -dt / 0.5)));
    pose.steady = stumbling ? 0 : Math.min(1, pose.steady + dt / STEADY_SEC);
    if (!stumbling) {
      // the way they walk; standing, the way they face
      const by = turn((distance > 0.0001 ? Math.atan2(dx, dz) : p.yaw) - pose.yaw) * (1 - Math.exp(-dt * 11));
      // nobody snaps right round in a frame or two, and after a stumble they come round slowly
      const most = pose.steady < 1 ? dt * (1.5 + 2.5 * pose.steady) : dt * 22;
      pose.yaw += Math.max(-most, Math.min(most, by));
    }
    pose.phase = (pose.phase + distance / (1.24 * p.scale)) % 1;
    // finding their balance they ease into a stride and out of it, so the arms don't jerk
    const stride = ((p.speed > 0 || stumbling ? 1 : 0) - pose.weight) * (1 - Math.exp(-dt * 14));
    const ease = !stumbling && pose.steady < 1 ? dt / 0.25 : 1;
    pose.weight += Math.max(-ease, Math.min(ease, stride));
    // tipped by the push, and upright again as it wears off
    const pace = dt > 0 ? distance / dt : 0;
    const tip = stumbling && distance > 0.0001 ? (LEAN * Math.min(1, pace / 1.6)) / Math.hypot(dx, dz) : 0;
    const follow = 1 - Math.exp(-dt * (stumbling ? 12 : 5));
    pose.lean.x += (dx * tip - pose.lean.x) * follow;
    pose.lean.y += (dz * tip - pose.lean.y) * follow;
    pose.limp = 0;
    this.stance(p, pose, lift);
  }

  /** The walk cycle (standing still at weight 0) as joints */
  private stance(p: Pedestrian, { pos, yaw, phase, weight, lean, hands }: Pose, lift: number): void {
    const bob = -0.026 * Math.cos(phase * 2 * tau) * weight;
    const hip = 0.91 - 0.035 * weight + bob;
    const width = 0.38 + (p.id % 3) * 0.025;
    // the badly hurt favour one leg: a short, stiff step on it and a sway over the good one
    const hurt = p.health < CIVILIAN_TUNING.limpHealth ? (p.id % 2 ? 1 : -1) : 0;
    const sway = hurt * -0.1 * weight * (1 + Math.cos(phase * tau + (hurt < 0 ? Math.PI : 0)));
    const set = (joint: number, x: number, y: number, z: number) => this.put(joint, pos, yaw, x, y, z, lift);
    set(J.neck, sway, hip + 0.6, 0);
    set(J.head, sway * 1.2, hip + 0.76, 0);
    set(J.chest, sway * 0.6, hip + 0.34, 0);
    for (const side of [-1, 1]) {
      const left = side > 0;
      // During stance the shoe travels backward at the walker's forward speed.
      // In swing it clears the ground. Solve the knee between hip and ankle.
      const t = (phase + (side < 0 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, (t - 0.5) * 2);
      const reach = weight * (side === hurt ? 0.4 : 1);
      const ankleZ = (t < 0.5 ? 0.31 - 1.24 * t : -0.31 * Math.cos(Math.PI * swing)) * reach;
      const ankleY = 0.087 + 0.146 * Math.sin(Math.PI * swing) * reach;
      const x = side * 0.101;
      const rise = hip - ankleY, length = Math.hypot(rise, ankleZ);
      const bend = Math.sqrt(Math.max(0, 0.414 ** 2 - length ** 2)) / length;
      set(left ? J.hipL : J.hipR, x, hip, 0);
      set(left ? J.kneeL : J.kneeR, x, (hip + ankleY) / 2 + ankleZ * bend, ankleZ / 2 + rise * bend);
      set(left ? J.footL : J.footR, x, ankleY, ankleZ);
      const arm = side * (width / 2 + 0.065);
      const phone = left && p.call?.run === 0;
      const a = phone ? 1.24 : -ankleZ * 1.24 - 0.085, fore = phone ? 3.94 : a + 0.29;
      const elbowY = hip + 0.49 - 0.298 * Math.cos(a), elbowZ = 0.298 * Math.sin(a);
      set(left ? J.shoulderL : J.shoulderR, arm + sway * 0.85, hip + 0.49, 0);
      set(left ? J.elbowL : J.elbowR, arm + sway * 0.5, elbowY, elbowZ);
      set(left ? J.handL : J.handR, phone ? 0.21 : arm + sway * 0.3, elbowY - 0.311 * Math.cos(fore), elbowZ + 0.311 * Math.sin(fore));
      if (hands > 0) {
        // held up: elbows out at the shoulders, palms open beside the head
        const k = smooth(hands), elbow = left ? J.elbowL : J.elbowR, hand = left ? J.handL : J.handR;
        const up = this.goal.map((g) => g.clone());
        set(elbow, side * (width / 2 + 0.27), hip + 0.6, 0.06);
        set(hand, side * (width / 2 + 0.2), hip + 0.9, 0.08);
        for (const i of [elbow, hand]) this.goal[i].lerpVectors(up[i], this.goal[i], k);
      }
    }
    if (Math.abs(lean.x) + Math.abs(lean.y) < 0.001) return;
    const hips = this.goal[J.hipL].y, tipped = lean.length() / LEAN;
    for (const i of UPPER) {
      const high = this.goal[i].y - hips;
      this.goal[i].x += lean.x * high;
      this.goal[i].z += lean.y * high;
    }
    // arms come up and out for balance
    for (const [elbow, hand, side] of [[J.elbowL, J.handL, 1], [J.elbowR, J.handR, -1]] as const) {
      for (const [i, k] of [[elbow, 0.12], [hand, 0.3]] as const) {
        this.goal[i].x += Math.cos(yaw) * side * k * tipped;
        this.goal[i].z -= Math.sin(yaw) * side * k * tipped;
        this.goal[i].y += k * 0.8 * tipped;
      }
    }
  }

  /** Starts a limb: the next bone turns from the torso's axes */
  private limb(): void {
    this.side.copy(this.across);
    this.parent.copy(this.up);
  }

  /** The frame at `at` with its y axis along `y`, turned as little as possible from the bone before it */
  private turnTo(at: THREE.Vector3, y: THREE.Vector3): void {
    const { side, parent, frame } = this;
    side.applyQuaternion(tmpTurn.setFromUnitVectors(parent, y));
    side.addScaledVector(y, -side.dot(y)).normalize();
    parent.copy(y);
    frame.makeBasis(side, parent, tmpZ.crossVectors(side, parent));
    frame.scale(tmpScale.setScalar(this.scale)).setPosition(at);
  }

  /** The next bone of the limb, hanging from `from` to `to`; returns its length at scale 1 */
  private boneFrame(from: THREE.Vector3, to: THREE.Vector3): number {
    const length = this.bone.subVectors(from, to).length() || 1e-6;
    this.turnTo(from, this.bone.divideScalar(length));
    return length / this.scale;
  }

  /**
   * The way from the neck to the top of the head. The ragdoll's neck bends much further than people's do, so the
   * head is turned back towards the spine, unless the road is what holds it there.
   */
  private headWay(p: readonly THREE.Vector3[]): THREE.Vector3 {
    const { bone, front, real, up, across } = this, neck = p[J.neck].y, long = 0.16 * this.scale;
    real.subVectors(p[J.head], p[J.neck]).normalize();
    front.crossVectors(across, up).multiplyScalar(NOD).add(up).normalize();
    const along = real.dot(front);
    bone.copy(real);
    if (along >= Math.cos(TILT)) return bone;
    bone.addScaledVector(front, -along).setLength(Math.sin(TILT)).addScaledVector(front, Math.cos(TILT));
    const road = p.reduce((low, q, i) => Math.min(low, q.y - RADIUS[i]), Infinity);
    const least = (road + RADIUS[J.head] - neck) / long;
    if (bone.y < least && real.y > bone.y) bone.lerp(real, Math.min(1, (least - bone.y) / (real.y - bone.y))).normalize();
    return bone;
  }

  private draw(id: number, pose: Pose, range: number, calling: boolean) {
    if (this.shaped) this.drawShaped(id, pose, range, calling);
    else this.drawBoxes(id, pose, range, calling);
  }

  /** The torso's frame from the hips up, as this.torso; limbs and head turn from its axes */
  private trunk(p: readonly THREE.Vector3[]): void {
    const { middle, up, across } = this;
    middle.addVectors(p[J.hipL], p[J.hipR]).multiplyScalar(0.5);
    up.subVectors(p[J.neck], middle).normalize();
    across.subVectors(p[J.shoulderL], p[J.shoulderR]);
    across.addScaledVector(up, -across.dot(up)).normalize();
    this.limb();
    this.turnTo(middle, up);
    this.torso.copy(this.frame);
  }

  /** After the shin: feet stay flat under someone upright; limp, they hang off the shin with the toes pointed */
  private footFrame(foot: THREE.Vector3, limp: number): void {
    this.bone.addScaledVector(tmpToe.setFromMatrixColumn(this.frame, 2).normalize(), 1.4).normalize();
    this.turnTo(foot, this.bone.lerp(Y_UP, 1 - limp).normalize());
  }

  private drawShaped(id: number, { drawn: p, limp }: Pose, range: number, calling: boolean) {
    const look = wardrobe(id), { frame } = this;
    this.trunk(p);
    this.wear(look.torso, this.torso, id, (0.38 + (id % 3) * 0.025) / 0.405);
    // head, measured from the neck
    this.turnTo(p[J.neck], this.headWay(p));
    this.wear(look.head, frame, id);
    this.wear(look.hair, frame, id);
    if (look.shades && range < 40) this.wear('shades', frame, id);
    if (calling) this.wear('phone', frame, id);
    for (const left of [false, true]) {
      const knee = p[left ? J.kneeL : J.kneeR], foot = p[left ? J.footL : J.footR], elbow = p[left ? J.elbowL : J.elbowR];
      this.limb();
      this.boneFrame(p[left ? J.hipL : J.hipR], knee);
      this.wear(look.skirt ? 'thigh_skirt' : 'thigh', frame, id);
      this.boneFrame(knee, foot);
      this.wear(look.skirt ? 'shin_bare' : 'shin', frame, id);
      this.footFrame(foot, limp);
      this.wear('shoe', frame, id);
      this.limb();
      this.boneFrame(p[left ? J.shoulderL : J.shoulderR], elbow);
      this.wear(look.short ? 'sleeve_short' : 'sleeve', frame, id);
      this.boneFrame(elbow, p[left ? J.handL : J.handR]);
      this.wear(look.short ? 'forearm_bare' : 'forearm', frame, id);
    }
  }

  private drawBoxes(id: number, { drawn: p, limp }: Pose, range: number, calling: boolean) {
    const [jacket, trim, pants, hair] = outfits[id % outfits.length];
    const face = skin[id % skin.length], cap = id % 4 === 0;
    const shirt = id % 3 === 1 ? 0xefe2ca : jacket;
    const width = 0.38 + (id % 3) * 0.025;
    const { torso, frame } = this;
    this.trunk(p);
    this.box(torso, jacket, 0, 0.305, 0, width, 0.54, 0.25);
    this.box(torso, pants, 0, 0.01, 0, 0.365, 0.18, 0.24);
    if (range < 65) {
      this.box(torso, face, 0, 0.599, 0, 0.14, 0.11, 0.14);
      this.box(torso, shirt, 0, 0.345, 0.13, 0.152, 0.425, 0.019);
      this.box(torso, trim, 0, 0.496, 0.143, width, 0.052, 0.018);
      this.box(torso, trim, 0, 0.496, -0.127, width, 0.052, 0.014);
      this.box(torso, 0x352839, 0, 0.093, 0, 0.396, 0.048, 0.26);
      if (range < 22) {
        this.box(torso, 0xf3d28a, 0, 0.093, 0.136, 0.072, 0.046, 0.016);
        this.box(torso, trim, 0, 0.31, 0.142, 0.016, 0.36, 0.01);
      }
    }
    // head, measured from the neck
    this.turnTo(p[J.neck], this.headWay(p));
    if (calling) {
      this.box(frame, 0x171a2a, 0.17, 0.16, 0.06, 0.09, 0.29, 0.11);
      this.box(frame, 0x252b36, 0.17, 0.35, 0.06, 0.025, 0.14, 0.025);
    }
    this.box(frame, face, 0, 0.16, 0.01, 0.24, 0.275, 0.234);
    this.box(frame, cap ? trim : hair, 0, 0.294, 0, 0.269, 0.11, 0.27);
    if (range < 65) {
      this.box(frame, hair, 0, 0.185, -0.105, 0.258, 0.175, 0.075);
      if (cap) this.box(frame, trim, 0, 0.253, 0.145, 0.25, 0.027, 0.132);
      else if (id % 3 === 2) {
        this.box(frame, hair, 0, 0.081, -0.13, 0.285, 0.25, 0.105);
        this.box(frame, hair, 0, 0.254, -0.021, 0.308, 0.135, 0.28);
        this.box(frame, trim, 0, 0.297, -0.021, 0.313, 0.025, 0.284);
      } else {
        this.box(frame, hair, -0.031, 0.344, 0.018, 0.192, 0.07, 0.185, -0.21);
      }
      if (range < 22) {
        this.box(frame, face, 0, 0.14, 0.138, 0.042, 0.048, 0.043);
        for (const side of [-1, 1]) {
          const shades = id % 3 === 0;
          this.box(frame, 0x261d2b, side * 0.057, 0.182, 0.132, shades ? 0.106 : 0.027, shades ? 0.058 : 0.024, 0.016);
          this.box(frame, face, side * 0.125, 0.142, 0, 0.029, 0.063, 0.042);
        }
      }
    }
    for (const left of [false, true]) {
      const hip = p[left ? J.hipL : J.hipR], knee = p[left ? J.kneeL : J.kneeR], foot = p[left ? J.footL : J.footR];
      this.limb();
      if (range < 85) {
        let length = this.boneFrame(hip, knee);
        this.box(frame, pants, 0, -length / 2, 0, 0.162, 0.45, 0.18);
        length = this.boneFrame(knee, foot);
        this.box(frame, pants, 0, -length / 2, 0, 0.14, 0.44, 0.147);
        this.footFrame(foot, limp);
        this.box(frame, 0x282435, 0, -0.027, 0.052, 0.155, 0.102, 0.266);
        this.box(frame, 0xeee4ce, 0, -0.074, 0.052, 0.16, 0.026, 0.272);
      } else {
        this.boneFrame(hip, foot);
        this.box(frame, pants, 0, -0.455, 0, 0.156, 0.91, 0.17);
      }
      const shoulder = p[left ? J.shoulderL : J.shoulderR], elbow = p[left ? J.elbowL : J.elbowR], hand = p[left ? J.handL : J.handR];
      this.limb();
      const length = this.boneFrame(shoulder, elbow);
      this.box(frame, jacket, 0, -length / 2, 0, 0.148, 0.365, 0.167);
      this.boneFrame(elbow, hand);
      this.box(frame, shirt, 0, -0.136, 0, 0.119, 0.31, 0.132);
      if (range < 65) {
        this.box(frame, trim, 0, -0.251, 0, 0.128, 0.053, 0.141);
        this.box(frame, face, 0, -0.311, 0, 0.108, 0.133, 0.12);
      }
    }
  }
}

const Y_UP = new THREE.Vector3(0, 1, 0), tmpToe = new THREE.Vector3();
const tmpTurn = new THREE.Quaternion(), tmpZ = new THREE.Vector3(), tmpScale = new THREE.Vector3();
