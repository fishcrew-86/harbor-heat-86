import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import url from '../../assets/models/ratPen.glb?url';
import { RAT_PEN, type RatPenState, type RatPenStatus } from '../data/ratPen';
import type { ItemRig } from './entityMeshes';
import { glowsAtNight } from './atmosphere';
import { paint } from './printerMeshes';

/**
 * The Rat Pen (#395). The rack is built in Blender (art/baku/ratPen.js); everything that changes is drawn here: one rat
 * for each rat you own, the litter in the nest, the feed and water left, the boxes ready to sell and the status lamp.
 */
export interface RatPenModel {
  syncRats: (pen: RatPenState | undefined, dt: number) => void;
}

const LIGHT: Record<RatPenStatus, number> = { breeding: 0x35e06f, full: 0xffb020, no_feed: 0xffb020, no_power: 0xff3b30 };
const RATS_PER_BOX = 6;
const BOXES = 4;
const FEED_COLOR = { chow: 0x8f6334, premium: 0xe3a32c };

/**
 * One paint for every part of every pen, with the colours in the geometry, so each merged piece is a single draw call.
 * Like `paint`, it glows faintly in its own colour. Matte on purpose: a pen fills a lot of the screen, and standard
 * paint under all the Hideout's lamps cost ten times the frame time (4 pens: 2.1 ms against 0.2 ms).
 */
let coat: THREE.MeshLambertMaterial | undefined;
function coatPaint(): THREE.MeshLambertMaterial {
  if (coat) return coat;
  coat = glowsAtNight(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff }), 'emissiveIntensity', 0.2, 0.34);
  coat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
  };
  coat.customProgramCacheKey = () => 'rat-pen';
  return coat;
}
/** The geometry with this colour on every vertex, ready to merge */
function tint(source: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const flat = source.index ? source.toNonIndexed() : source.clone();
  const { position, normal } = flat.attributes, { r, g, b } = new THREE.Color(color);
  const out = new THREE.BufferGeometry().setAttribute('position', position).setAttribute('normal', normal);
  return out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: position.count }, () => [r, g, b]).flat()), 3));
}

interface Body { frame: THREE.BufferGeometry; wheel: THREE.BufferGeometry; bulbs: THREE.BufferGeometry; axle: THREE.Vector3 }
let body: Promise<Body> | undefined;
function loadBody(): Promise<Body> {
  return (body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const axle = scene.getObjectByName('wheel')!.getWorldPosition(new THREE.Vector3());
    const merged = (name: string) => {
      const parts: THREE.BufferGeometry[] = [];
      scene.getObjectByName(name)!.traverse((o) => {
        if (o instanceof THREE.Mesh) parts.push(tint(o.geometry, (o.material as THREE.MeshStandardMaterial).color).applyMatrix4(o.matrixWorld));
      });
      return mergeGeometries(parts);
    };
    return { frame: merged('frame'), wheel: merged('wheel').translate(-axle.x, -axle.y, -axle.z), bulbs: merged('bulbs'), axle };
  }));
}
/** Resolves once the rack has loaded or failed (for captures) */
export const ratPenSettled = (): Promise<unknown> => Promise.allSettled([body]);

/** Ears, paws and eyes are too small to need round shapes */
const ball = (rx: number, ry: number, rz: number, y: number, z: number, x = 0) =>
  new THREE.IcosahedronGeometry(1, rz > 0.03 ? 1 : 0).scale(rx, ry, rz).translate(x, y, z);

/** A low-poly rat facing +Z with its feet at y = 0. About 17 cm without the tail, a little larger than life so it reads. */
function ratShape(coatColor: number, hoodColor: number): THREE.BufferGeometry {
  const tail = [[0, 0.03, -0.085], [0.012, 0.014, -0.125], [-0.004, 0.01, -0.17], [-0.022, 0.01, -0.205]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const skin = [
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail), 6, 0.005, 4), ball(0.007, 0.006, 0.006, 0.044, 0.113),
    ...[-1, 1].flatMap((s) => [ball(0.017, 0.018, 0.006, 0.075, 0.062, s * 0.024), ball(0.009, 0.006, 0.016, 0.006, 0.045, s * 0.027), ball(0.01, 0.006, 0.02, 0.006, -0.045, s * 0.032)]),
  ];
  const eyes = [-1, 1].map((s) => ball(0.006, 0.006, 0.006, 0.056, 0.088, s * 0.018));
  const head = [ball(0.032, 0.033, 0.042, 0.045, 0.03), ball(0.024, 0.024, 0.038, 0.046, 0.075)];
  return mergeGeometries([
    tint(rump(), coatColor), ...head.map((g) => tint(g, hoodColor)), ...skin.map((g) => tint(g, SKIN)), ...eyes.map((g) => tint(g, 0x15131a)),
  ]);
}
const SKIN = 0xe39a92;
const rump = () => ball(0.041, 0.04, 0.068, 0.043, -0.028);
/** A shipping box standing on y = 0, with tape, air holes and a band in the colour of what's inside */
function boxShape(band: number): THREE.BufferGeometry {
  const block = (color: number, w: number, h: number, d: number, x: number, y: number, z: number) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
  return mergeGeometries([
    block(0xc79a5e, 0.235, 0.19, 0.34, 0, 0.095, 0), block(0xe9dec0, 0.05, 0.194, 0.344, 0, 0.095, 0), block(band, 0.238, 0.035, 0.346, 0, 0.055, 0),
    ...[-0.075, 0.075].flatMap((x) => [0.13, 0.155].map((y) => block(0x2a2833, 0.03, 0.012, 0.004, x, y, 0.171))),
  ]);
}
let shapes: Record<'feeder' | 'fancy' | 'pup' | 'feederBox' | 'fancyBox' | 'water', THREE.BufferGeometry> | undefined;
/** Shared by every pen: plain brown feeder rats, and white fancy rats with a dark hood */
const penShapes = () => (shapes ??= {
  feeder: ratShape(0x75594a, 0x75594a), fancy: ratShape(0xf4eee0, 0x33292b), pup: tint(rump(), SKIN),
  feederBox: boxShape(0xf28b26), fancyBox: boxShape(0x2a8a86),
  water: tint(new THREE.CylinderGeometry(0.0365, 0.0365, 1, 10).translate(0, 0.5, 0), 0x3f9fd0),
});

const LOW = 0.495, HIGH = 0.915;
/** Slightly smaller than modelled, so noses and tails stay inside the wire */
const SIZE = 0.92;
/** A rat either sits facing `yaw`, or walks round its cage's small loop with a head start of `lap` (0..1). */
type Spot = { x: number; y: number; z: number; yaw: number } | { x: number; y: number; z: number; lap: number };
const RIGHT = Math.PI / 2, LEFT = -Math.PI / 2;
const upperLoop = (lap: number): Spot => ({ x: -0.05, y: HIGH, z: 0, lap });
const lowerLoop = (lap: number): Spot => ({ x: -0.2, y: LOW, z: -0.045, lap });
const sits = (x: number, y: number, z: number, yaw: number): Spot => ({ x, y, z, yaw });
/** The breeding pair: one runs in the wheel (up a little, on its treads), one walks upstairs */
const PAIR_SPOTS: Spot[] = [sits(0.195, 0.522, -0.12, RIGHT), upperLoop(0)];
/** One place for each grown rat. Feeder rats fill it from the front and fancy rats from the back, so nobody swaps places. */
const GROWN_SPOTS: Spot[] = [
  lowerLoop(0), sits(0.2, HIGH, 0.19, RIGHT), sits(-0.14, LOW, 0.19, LEFT), sits(0.13, HIGH, -0.19, LEFT), upperLoop(0.5), sits(-0.2, LOW, -0.2, RIGHT),
  sits(-0.41, LOW, 0.19, LEFT), sits(-0.33, HIGH, 0.19, RIGHT), sits(-0.065, HIGH, 0.19, RIGHT), sits(0.13, LOW, 0.19, LEFT), lowerLoop(0.5), sits(-0.14, HIGH, -0.19, LEFT),
];
/** The loop: two straights joined by half circles, so a rat always faces the way it walks */
const STRAIGHT = 0.15, TURN = 0.06, LAP = 2 * STRAIGHT + 2 * Math.PI * TURN;
function onLoop(distance: number): { x: number; z: number; yaw: number } {
  const half = LAP / 2, d = ((distance % LAP) + LAP) % LAP;
  const back = d >= half, along = back ? d - half : d, side = back ? -1 : 1;
  const a = Math.max(0, along - STRAIGHT) / TURN;
  return {
    x: side * (Math.min(along, STRAIGHT) - STRAIGHT / 2 + Math.sin(a) * TURN),
    z: side * Math.cos(a) * TURN,
    yaw: RIGHT + (back ? Math.PI : 0) + a,
  };
}
const NEST: [number, number, number][] = [[-0.45, 0.932, -0.14], [-0.4, 0.932, -0.1], [-0.35, 0.932, -0.145]];

export function createRatPen(): ItemRig {
  const root = new THREE.Group();
  const [w, h, d] = RAT_PEN.size;
  const standIn = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.85, d * 0.85).translate(0, h * 0.425, 0), paint(0xa8753f));
  root.add(standIn);
  const bounds = new THREE.Box3().setFromObject(root);
  const bulb = new THREE.MeshStandardMaterial({ color: 0xffa04a, emissive: 0xff7a22, emissiveIntensity: 0, roughness: 0.5 });
  let wheel: THREE.Object3D | undefined;
  loadBody().then(({ frame, wheel: spokes, bulbs, axle }) => {
    root.remove(standIn);
    standIn.geometry.dispose();
    const rack = new THREE.Mesh(frame, coatPaint());
    rack.castShadow = rack.receiveShadow = true;
    wheel = new THREE.Mesh(spokes, coatPaint());
    wheel.position.copy(axle);
    root.add(rack, wheel, new THREE.Mesh(bulbs, bulb));
  }).catch((error) => {
    body = undefined; // try again for the next pen
    console.warn('Rat Pen model unavailable', error);
  });

  const many = (shape: THREE.BufferGeometry, count: number) => {
    const mesh = new THREE.InstancedMesh(shape, coatPaint(), count);
    mesh.count = 0; // the rack's own shadow covers what's inside
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // its instances move, and there are few of them
    root.add(mesh);
    return mesh;
  };
  const shape = penShapes(), total = PAIR_SPOTS.length + RAT_PEN.room;
  const feeder = many(shape.feeder, total), fancy = many(shape.fancy, total), litter = many(shape.pup, NEST.length);
  const water = many(shape.water, 2), boxes = [many(shape.feederBox, BOXES), many(shape.fancyBox, BOXES)];
  for (const b of boxes) b.castShadow = true;
  const every = [feeder, fancy, litter, water, ...boxes];
  const feed = new THREE.Mesh(new THREE.BoxGeometry(0.155, 1, 0.17), paint(FEED_COLOR.chow, 0.85));
  feed.position.set(0.45, 0, 0.16);
  root.add(feed);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 0.055), new THREE.MeshStandardMaterial({ roughness: 0.4 }));
  lamp.position.set(0.45, 1.345, 0.2);
  root.add(lamp);

  const at = new THREE.Object3D();
  const put = (mesh: THREE.InstancedMesh) => {
    at.updateMatrix();
    mesh.setMatrixAt(mesh.count++, at.matrix);
  };
  let t = 0;
  let pace = 0; // 1 while breeding; hungry or cold rats calm down slowly
  const size: number[] = [];
  at.rotation.order = 'YXZ';
  /** Rat `i` at its spot. New ones grow in instead of popping up. */
  const rat = (spot: Spot, i: number, dt: number, mesh: THREE.InstancedMesh) => {
    size[i] = Math.min(1, (size[i] ?? 0.5) + dt);
    const lively = 0.3 + 0.7 * pace;
    if ('lap' in spot) {
      // walks in little bursts, never quite stopping
      const d = 0.07 * t + 0.02 * Math.sin(3 * t + i * 2.1) + spot.lap * LAP, on = onLoop(d);
      at.position.set(spot.x + on.x, spot.y + 0.002 * (1 - Math.cos((d / 0.05) * Math.PI * 2)), spot.z + on.z);
      at.rotation.set(0, on.yaw, 0);
    } else if (spot === PAIR_SPOTS[0]) {
      at.position.set(spot.x, spot.y + 0.003 * pace * (1 - Math.cos(t * 24)), spot.z);
      at.rotation.set(0, spot.yaw, 0);
    } else {
      // sits, looks about and sniffs
      at.position.set(spot.x, spot.y, spot.z);
      at.rotation.set(-0.02 * (1 + Math.sin(t * 1.7 + i * 1.3)) - 0.012 * lively * Math.sin(t * 11 + i), spot.yaw + 0.1 * Math.sin(t * 0.8 + i * 2.4), 0);
    }
    at.scale.setScalar(SIZE * size[i]);
    put(mesh);
  };
  const syncRats = (pen: RatPenState | undefined, dt: number) => {
    const target = pen?.status === 'breeding' ? 1 : 0;
    pace += (target - pace) * Math.min(1, dt * 2);
    t += Math.min(dt, 0.1) * (0.3 + 0.7 * pace);
    if (wheel) wheel.rotation.z -= dt * 5 * pace; // the tread under the rat runs backwards
    for (const m of every) m.count = 0;
    PAIR_SPOTS.forEach((spot, i) => rat(spot, i, dt, feeder));
    const { feeder: plainRats, fancy: fancyRats } = pen?.grown ?? { feeder: 0, fancy: 0 };
    GROWN_SPOTS.forEach((spot, i) => {
      const id = PAIR_SPOTS.length + i;
      if (i < plainRats) rat(spot, id, dt, feeder);
      else if (GROWN_SPOTS.length - 1 - i < fancyRats) rat(spot, id, dt, fancy);
      else size[id] = 0.5;
    });
    if (pen && pen.litterSec > 0) {
      const size = 0.35 + 0.35 * (pen.litterSec / RAT_PEN.litterSec);
      NEST.forEach(([x, y, z], i) => {
        at.position.set(x, y, z);
        at.scale.setScalar(size * (1 + 0.04 * Math.sin(t * 5 + i * 2)));
        at.rotation.set(0, i * 1.9, 0);
        put(litter);
      });
    }
    const left = pen ? pen.feedSec / RAT_PEN.hopperSec : 0;
    feed.visible = left > 0;
    feed.scale.y = 0.02 + 0.56 * left;
    feed.position.y = 0.625 + feed.scale.y / 2;
    feed.material = paint(FEED_COLOR[pen?.feed ?? 'chow'], 0.85);
    at.rotation.set(0, 0, 0);
    if (left > 0) for (const y of [0.46, 0.88]) {
      at.position.set(-0.43, y + 0.162, 0.312);
      at.scale.set(1, 0.02 + 0.135 * left, 1);
      put(water);
    }
    at.scale.setScalar(1);
    const plain = pen ? Math.ceil(pen.boxed.feeder / RATS_PER_BOX) : 0;
    const shown = plain + (pen ? Math.ceil(pen.boxed.fancy / RATS_PER_BOX) : 0);
    for (let i = 0; i < Math.min(shown, BOXES); i++) {
      at.position.set(-0.4 + i * 0.268, 0.118, 0.03);
      put(boxes[i < plain ? 0 : 1]);
    }
    for (const m of every) m.instanceMatrix.needsUpdate = true;
    const color = pen ? LIGHT[pen.status] : 0x3a3d42;
    lamp.material.color.setHex(color).multiplyScalar(0.5);
    lamp.material.emissive.setHex(pen ? color : 0);
    lamp.material.emissiveIntensity = 0.8;
    bulb.emissiveIntensity = pen && pen.status !== 'no_power' ? 1.1 : 0;
  };
  syncRats(undefined, 0);
  return { root, bounds, syncRats };
}
