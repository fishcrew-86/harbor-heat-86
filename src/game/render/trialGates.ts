import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import url from '../../assets/models/trialPosts.glb?url';
import { circuitsOn, START_TOWER, type TrialCircuit } from '../data/timeTrials';
import type { CityConfig } from '../data/types';
import { gatePose, type GatePose, type TrialView } from '../sim/timeTrials';

/**
 * The time trials in the street (#810): a banner over every start line, with the lights that count you in, and flagged
 * posts at the next two gates of the run you are on. Posts are built by art/baku/trialPosts.js.
 */

const NEXT = 1.3, AFTER = 0.18;
/** Beyond this the start lines aren't drawn */
const FAR = 260;

function banner(c: TrialCircuit): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 96;
  const g = canvas.getContext('2d')!;
  const drift = c.kind === 'drift';
  g.fillStyle = drift ? '#c81f6b' : '#17233f';
  g.fillRect(0, 0, 1024, 96);
  for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) {
    g.fillStyle = (x + y) % 2 ? '#15161a' : '#f1ece0';
    g.fillRect(x * 24, y * 24, 24, 24); g.fillRect(1024 - (x + 1) * 24, y * 24, 24, 24);
  }
  g.fillStyle = '#ffd23f';
  g.font = '800 66px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(c.name.toUpperCase(), 512, 51, 700);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The start line and the box behind it, painted on the road */
function paint(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const g = canvas.getContext('2d')!;
  for (let x = 0; x < 32; x++) for (let y = 0; y < 3; y++) {
    g.fillStyle = (x + y) % 2 ? '#17181c' : '#efeade';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  g.strokeStyle = '#efeade'; g.lineWidth = 8;
  g.strokeRect(10, 60, 492, 250);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const surfaceOf = (o: THREE.Object3D): THREE.MeshStandardMaterial => {
  let found: THREE.MeshStandardMaterial | undefined;
  o.traverse((m) => { if (m instanceof THREE.Mesh) found ??= m.material as THREE.MeshStandardMaterial; });
  return found!;
};

/** A piece of the model once at each place, as one shape. `tinted`: its surfaces' colours go into the corners. */
function merged(piece: THREE.Object3D, at: readonly THREE.Matrix4[], tinted: boolean): THREE.BufferGeometry {
  piece.updateWorldMatrix(true, true);
  const home = piece.parent ? piece.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const shapes: THREE.BufferGeometry[] = [];
  piece.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const place of at) {
      const shape = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(place.clone().multiply(home).multiply(o.matrixWorld));
      if (tinted) {
        const { r, g, b } = (o.material as THREE.MeshStandardMaterial).color, n = shape.attributes.position.count;
        shape.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [r, g, b][i % 3]), 3));
      }
      shapes.push(shape);
    }
  });
  const all = mergeGeometries(shapes);
  for (const shape of shapes) shape.dispose();
  return all;
}

interface Start { root: THREE.Group; lamps: THREE.MeshStandardMaterial[]; circuit: TrialCircuit }
interface Gate { root: THREE.Group; glow: THREE.MeshStandardMaterial[]; flags: THREE.Object3D[] }

export function createTrialGates(scene: THREE.Scene, city: CityConfig) {
  const starts: Start[] = [];
  const gates: Gate[] = [];
  const garbage: { dispose: () => void }[] = [];
  const place = (root: THREE.Object3D, g: GatePose) => { root.position.set(g.x, g.y, g.z); root.rotation.y = g.yaw; };
  const box = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const cloth = new THREE.PlaneGeometry(1, 0.95);
  const road = paint();
  const roadPaint = new THREE.MeshStandardMaterial({ map: road, emissiveMap: road, emissive: 0xffffff, emissiveIntensity: 0.3, transparent: true, opacity: 0.88, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
  garbage.push(box, cloth, road, roadPaint, painted);

  for (const circuit of circuitsOn(city)) {
    const g = gatePose(city, circuit, 0);
    const root = new THREE.Group();
    place(root, g);
    const lines = new THREE.Mesh(box, roadPaint);
    lines.scale.set(g.width - 1.2, 1, 10);
    lines.position.set(0, 0.035, -4.4);
    lines.rotation.y = Math.PI; // its chequers are the edge you drive over
    lines.receiveShadow = true;
    const texture = banner(circuit);
    const front = new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.9 });
    garbage.push(texture, front);
    for (const side of [0, 1]) {
      const sheet = new THREE.Mesh(cloth, front);
      sheet.scale.x = g.width + START_TOWER * 2 - 0.6;
      sheet.position.set(0, 5.5, side ? 0.02 : -0.02);
      sheet.rotation.y = side ? 0 : Math.PI;
      root.add(sheet);
    }
    root.add(lines);
    scene.add(root);
    starts.push({ root, lamps: [], circuit });
  }
  for (let i = 0; i < 2; i++) {
    const root = new THREE.Group();
    root.visible = false;
    scene.add(root);
    gates.push({ root, glow: [], flags: [] });
  }

  void new GLTFLoader().loadAsync(url).then(({ scene: made }) => {
    const part = (name: string) => made.getObjectByName(name)!;
    made.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
    for (const s of starts) {
      const { width } = gatePose(city, s.circuit, 0);
      const at = [-1, 1].map((side) => new THREE.Matrix4().makeTranslation(side * (width / 2 + START_TOWER), 0, 0));
      // both posts are one mesh, and so is each pair of lamps: a start line stands there all day, race or no race (#922)
      const posts = new THREE.Mesh(merged(part('start'), at, true), painted);
      posts.castShadow = true;
      garbage.push(posts.geometry);
      s.root.add(posts);
      s.lamps = ['lamp_1', 'lamp_2', 'lamp_3', 'lamp_go'].map((name) => {
        const lens = surfaceOf(part(name)).clone();
        lens.emissive.copy(lens.color);
        lens.userData.lit = lens.color.clone();
        const pair = new THREE.Mesh(merged(part(name), at, false), lens);
        garbage.push(lens, pair.geometry);
        s.root.add(pair);
        return lens;
      });
      s.lamps.forEach((lens) => light(lens, false));
    }
    for (const g of gates) for (const side of [-1, 1]) {
      const post = new THREE.Group();
      post.userData.side = side;
      post.scale.setScalar(1.4); // to be read at speed
      for (const name of ['gate', 'flag']) {
        const piece = part(name).clone();
        piece.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const skin = (o.material as THREE.MeshStandardMaterial).clone();
          skin.emissive.copy(skin.color);
          o.material = skin;
          g.glow.push(skin);
          garbage.push(skin);
        });
        if (name === 'flag') g.flags.push(piece);
        post.add(piece);
      }
      g.root.add(post);
    }
  }).catch((error) => console.warn('Time trial posts unavailable', error));

  const light = (lens: THREE.MeshStandardMaterial, on: boolean): void => {
    lens.emissiveIntensity = on ? 1.1 : 0;
    lens.color.copy(lens.userData.lit as THREE.Color).multiplyScalar(on ? 0.4 : 0.12);
  };
  let sec = 0;
  return {
    sync(trial: TrialView | null, eye: THREE.Vector3, dt: number): void {
      sec += dt;
      for (const s of starts) {
        s.root.visible = Math.hypot(s.root.position.x - eye.x, s.root.position.z - eye.z) < FAR;
        if (!s.root.visible) continue;
        const mine = trial?.circuit === s.circuit ? trial : null;
        const lit = mine?.stage === 'count' ? 4 - Math.ceil(mine.countSec) : 0;
        const go = mine?.stage === 'run' && mine.sec < 2.5;
        s.lamps.forEach((lens, i) => light(lens, i === 3 ? go : i < lit));
      }
      const live = trial && trial.stage !== 'done' ? trial : null;
      gates.forEach(({ root, glow, flags }, i) => {
        const index = live ? (i ? live.after : live.next) : null;
        // the start line has its own banner
        root.visible = live !== null && index !== null && index !== 0;
        if (!root.visible) return;
        const pose = gatePose(city, live!.circuit, index!);
        place(root, pose);
        for (const post of root.children) post.position.x = post.userData.side * (pose.width / 2 + 0.3);
        const shine = i ? AFTER : NEXT * (0.75 + 0.25 * Math.sin(sec * 5));
        for (const skin of glow) skin.emissiveIntensity = shine;
        flags.forEach((flag, k) => { flag.rotation.y = 0.35 + Math.sin(sec * 2.3 + k * 1.7) * 0.22 - root.rotation.y; });
      });
    },
    dispose(): void {
      for (const { root } of [...starts, ...gates]) scene.remove(root);
      for (const g of garbage) g.dispose();
    },
  };
}
