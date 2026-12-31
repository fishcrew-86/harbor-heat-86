import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../../assets/models/trialPosts.glb?url';
import { circuitsOn, START_TOWER, type TrialCircuit } from '../data/timeTrials';
import type { CityConfig } from '../data/types';
import { packCity } from './cityPack';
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

/** `working`: the posts with lamps that light. `resting`: the same posts with their lamps off, in one piece, for the rest of the time. */
interface Start { root: THREE.Group; lamps: THREE.Object3D[][]; circuit: TrialCircuit; working: THREE.Group; resting: THREE.Group }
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
  garbage.push(box, cloth, road, roadPaint);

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
    const working = new THREE.Group(), resting = new THREE.Group();
    working.visible = false;
    root.add(working, resting);
    starts.push({ root, lamps: [], circuit, working, resting });
  }
  for (let i = 0; i < 2; i++) {
    const root = new THREE.Group();
    root.visible = false;
    scene.add(root);
    gates.push({ root, glow: [], flags: [] });
  }

  const light = (lamp: THREE.Object3D, on: boolean) => lamp.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const lens = o.material as THREE.MeshStandardMaterial;
    lens.emissiveIntensity = on ? 1.1 : 0;
    lens.color.copy(lens.userData.lit as THREE.Color).multiplyScalar(on ? 0.4 : 0.12);
  });

  void new GLTFLoader().loadAsync(url).then(({ scene: made }) => {
    const part = (name: string) => made.getObjectByName(name)!;
    made.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
    for (const s of starts) {
      const width = gatePose(city, s.circuit, 0).width;
      for (const side of [-1, 1]) {
        const post = new THREE.Group();
        post.position.x = side * (width / 2 + START_TOWER);
        post.add(part('start').clone());
        s.lamps.push(['lamp_1', 'lamp_2', 'lamp_3', 'lamp_go'].map((name) => {
          const lamp = part(name).clone();
          lamp.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            const lens = (o.material as THREE.MeshStandardMaterial).clone();
            lens.emissive.copy(lens.color);
            lens.userData.lit = lens.color.clone();
            o.material = lens;
            garbage.push(lens);
          });
          post.add(lamp);
          return lamp;
        }));
        s.working.add(post);
      }
      for (const lamp of s.lamps.flat()) light(lamp, false);
      s.resting.add(...s.working.clone().children);
      packCity(s.resting, [], { singleCell: true, tag: 'trial' });
      s.resting.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.attributes.paint) garbage.push(o.geometry); });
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
        s.working.visible = lit > 0 || go;
        s.resting.visible = !s.working.visible;
        if (s.working.visible) for (const lamps of s.lamps) lamps.forEach((lamp, i) => light(lamp, i === 3 ? go : i < lit));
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
