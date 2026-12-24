import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import url from '../../assets/models/ratPen.glb?url';
import { RAT_PEN, type RatPenState, type RatPenStatus } from '../data/ratPen';
import type { ItemRig } from './entityMeshes';
import { paint } from './printerMeshes';

/**
 * The Rat Pen (#395). The rack is built in Blender (art/baku/ratPen.js); everything that changes is drawn here: one rat
 * for each rat you own, the litter in the nest, the feed and water left, the boxes ready to sell and the status lamp.
 */
export interface RatPenModel {
  syncRats: (pen: RatPenState | undefined, dt: number) => void;
}

const LIGHT: Record<RatPenStatus, number> = { breeding: 0x35e06f, full: 0xffb020, no_feed: 0xffb020, no_power: 0xff3b30 };
/** The pair that always stays, then room for a full pen */
const PAIR = 2;
const RATS_PER_BOX = 6;
const BOXES = 4;
const FEED_COLOR = { chow: 0x8f6334, premium: 0xe3a32c };

let body: Promise<THREE.Group> | undefined;
function loadBody(): Promise<THREE.Group> {
  return (body ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const { name, color } = o.material as THREE.MeshStandardMaterial;
      if (name !== 'bulb') o.material = paint(color.getHex(), 0.7, name === 'steel' || name === 'wire' ? 0.4 : 0.05);
    });
    return scene;
  }));
}
/** Resolves once the rack has loaded or failed (for captures) */
export const ratPenSettled = (): Promise<unknown> => Promise.allSettled([body]);

const ball = (rx: number, ry: number, rz: number, y: number, z: number, x = 0) =>
  new THREE.IcosahedronGeometry(1, 1).scale(rx, ry, rz).translate(x, y, z);

/** A low-poly rat facing +Z with its feet at y = 0, in parts by colour. About 17 cm without the tail, a little larger than life so it reads. */
let parts: Record<'coat' | 'hood' | 'pink' | 'eyes', THREE.BufferGeometry> | undefined;
function ratParts() {
  if (parts) return parts;
  const tail = [[0, 0.03, -0.085], [0.012, 0.014, -0.125], [-0.004, 0.01, -0.17], [-0.022, 0.01, -0.205]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail), 6, 0.005, 4).toNonIndexed();
  const ears = [-1, 1].map((s) => ball(0.017, 0.018, 0.006, 0.075, 0.062, s * 0.024));
  const feet = [-1, 1].flatMap((s) => [ball(0.009, 0.006, 0.016, 0.006, 0.045, s * 0.027), ball(0.01, 0.006, 0.02, 0.006, -0.045, s * 0.032)]);
  return (parts = {
    coat: ball(0.041, 0.04, 0.068, 0.043, -0.028),
    hood: mergeGeometries([ball(0.032, 0.033, 0.042, 0.045, 0.03), ball(0.024, 0.024, 0.038, 0.046, 0.075)]),
    pink: mergeGeometries([tube, ball(0.007, 0.006, 0.006, 0.044, 0.113), ...ears, ...feet]),
    eyes: mergeGeometries([-1, 1].map((s) => ball(0.006, 0.006, 0.006, 0.056, 0.088, s * 0.018))),
  });
}

/** Where each rat potters about: [x, y, z]. The first runs in the wheel; the rest take turns between the cages. */
const LOW = 0.495, HIGH = 0.915;
const SPOTS: [number, number, number][] = [
  [0.2, 0.522, -0.12], [-0.1, HIGH, -0.06],
  [-0.4, LOW, 0.11], [0.22, HIGH, 0.11], [-0.16, LOW, -0.06], [-0.38, HIGH, 0.11], [0.2, LOW, 0.11], [0.08, HIGH, -0.06], [-0.18, LOW, 0.11],
  [0, HIGH, 0.11], [-0.4, LOW, -0.06], [0.25, HIGH, -0.06], [0.02, LOW, 0.11], [-0.19, HIGH, 0.11],
];
const NEST: [number, number, number][] = [[-0.45, 0.932, -0.14], [-0.4, 0.932, -0.1], [-0.35, 0.932, -0.145]];

export function createRatPen(): ItemRig {
  const root = new THREE.Group();
  const [w, h, d] = RAT_PEN.size;
  const standIn = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.85, d * 0.85).translate(0, h * 0.425, 0), paint(0xa8753f));
  root.add(standIn);
  const bounds = new THREE.Box3().setFromObject(root);
  const bulb = new THREE.MeshStandardMaterial({ color: 0xffa04a, emissive: 0xff7a22, emissiveIntensity: 0, roughness: 0.5 });
  let wheel: THREE.Object3D | undefined;
  loadBody().then((template) => {
    root.remove(standIn);
    standIn.geometry.dispose();
    const model = template.clone();
    model.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'bulb') o.material = bulb; });
    wheel = model.getObjectByName('wheel');
    root.add(model);
  }).catch((error) => {
    body = undefined; // try again for the next pen
    console.warn('Rat Pen model unavailable', error);
  });

  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.count = 0;
    mesh.castShadow = false; // the rack's own shadow covers them
    mesh.receiveShadow = true;
    mesh.frustumCulled = false; // its instances move, and the rack is drawn or culled as a whole
    root.add(mesh);
    return mesh;
  };
  const { coat, hood, pink, eyes } = ratParts();
  const total = PAIR + RAT_PEN.room;
  const brown = paint(0x75594a, 0.9), white = paint(0xf4eee0, 0.9), black = paint(0x33292b, 0.9), skin = paint(0xe39a92, 0.8);
  // plain brown feeder rats, and white fancy rats with a dark hood
  const feeder = [many(coat, brown, total), many(hood, brown, total)];
  const fancy = [many(coat, white, total), many(hood, black, total)];
  const all = [many(pink, skin, total), many(eyes, paint(0x15131a, 0.4), total)];
  const litter = many(ratParts().coat, skin, NEST.length);

  const box = (color: number, bw: number, bh: number, bd: number, x: number, y: number, z: number, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), paint(color, 0.85));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const feed = box(FEED_COLOR.chow, 0.155, 1, 0.17, 0.45, 0, 0.16);
  const water = [0.46, 0.88].map((y) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0365, 0.0365, 1, 10).translate(0, 0.5, 0), paint(0x3f9fd0, 0.3));
    m.position.set(-0.43, y + 0.162, 0.312);
    root.add(m);
    return m;
  });
  const boxes = Array.from({ length: BOXES }, (_, i) => {
    const g = new THREE.Group();
    g.position.set(-0.4 + i * 0.268, 0.118, 0.03);
    box(0xc79a5e, 0.235, 0.19, 0.34, 0, 0.095, 0, g);
    box(0xe9dec0, 0.05, 0.194, 0.344, 0, 0.095, 0, g); // tape
    for (const x of [-0.075, 0.075]) for (const y of [0.13, 0.155]) box(0x2a2833, 0.03, 0.012, 0.004, x, y, 0.171, g); // air holes
    const band = box(0xf28b26, 0.238, 0.035, 0.346, 0, 0.055, 0, g);
    root.add(g);
    return { g, band };
  });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 0.055), new THREE.MeshStandardMaterial({ roughness: 0.4 }));
  lamp.position.set(0.45, 1.345, 0.2);
  root.add(lamp);

  const at = new THREE.Object3D();
  const put = (meshes: THREE.InstancedMesh[]) => {
    at.updateMatrix();
    for (const m of meshes) m.setMatrixAt(m.count++, at.matrix);
  };
  let t = 0;
  const syncRats = (pen: RatPenState | undefined, dt: number) => {
    const breeding = pen?.status === 'breeding';
    // hungry or cold rats potter about slowly
    t += Math.min(dt, 0.1) * (breeding ? 1 : 0.35);
    if (wheel && breeding) wheel.rotation.z += dt * 5;
    const every = [...feeder, ...fancy, ...all, litter];
    for (const m of every) m.count = 0;
    const count = PAIR + (pen ? pen.grown.feeder + pen.grown.fancy : 0);
    for (let i = 0; i < Math.min(count, SPOTS.length); i++) {
      const [x, y, z] = SPOTS[i];
      at.scale.setScalar(1);
      if (i === 0 && breeding) {
        at.position.set(x, y + Math.abs(Math.sin(t * 12)) * 0.006, z);
        at.rotation.set(0, Math.PI / 2, 0);
      } else {
        // a slow loop around its own spot, facing the way it goes
        const a = t * (0.5 + (i % 5) * 0.09) + i * 2.4, b = a * 1.3 + i;
        at.position.set(x + Math.sin(a) * 0.045, y + (i === 0 ? LOW - y : 0), z + Math.cos(b) * 0.035);
        at.rotation.set(0, Math.atan2(Math.cos(a) * 0.045, -Math.sin(b) * 0.045), 0);
      }
      put([...(i >= PAIR && pen && i - PAIR >= pen.grown.feeder ? fancy : feeder), ...all]);
    }
    if (pen && pen.litterSec > 0) {
      const size = 0.35 + 0.35 * (pen.litterSec / RAT_PEN.litterSec);
      NEST.forEach(([x, y, z], i) => {
        at.position.set(x, y, z);
        at.scale.setScalar(size * (1 + 0.04 * Math.sin(t * 5 + i * 2)));
        at.rotation.set(0, i * 1.9, 0);
        put([litter]);
      });
    }
    for (const m of every) m.instanceMatrix.needsUpdate = true;

    const left = pen ? pen.feedSec / RAT_PEN.hopperSec : 0;
    feed.visible = left > 0;
    feed.scale.y = 0.02 + 0.56 * left;
    feed.position.y = 0.625 + feed.scale.y / 2;
    feed.material = paint(FEED_COLOR[pen?.feed ?? 'chow'], 0.85);
    for (const m of water) {
      m.visible = left > 0;
      m.scale.y = 0.02 + 0.135 * left;
    }
    const plain = pen ? Math.ceil(pen.boxed.feeder / RATS_PER_BOX) : 0;
    const shown = plain + (pen ? Math.ceil(pen.boxed.fancy / RATS_PER_BOX) : 0);
    boxes.forEach(({ g, band }, i) => {
      g.visible = i < shown;
      band.material = paint(i < plain ? 0xf28b26 : 0x2a8a86, 0.85);
    });
    const color = pen ? LIGHT[pen.status] : 0x3a3d42;
    lamp.material.color.setHex(color).multiplyScalar(0.5);
    lamp.material.emissive.setHex(pen ? color : 0);
    lamp.material.emissiveIntensity = 0.8;
    bulb.emissiveIntensity = pen && pen.status !== 'no_power' ? 1.1 : 0;
  };
  syncRats(undefined, 0);
  return { root, bounds, syncRats };
}
