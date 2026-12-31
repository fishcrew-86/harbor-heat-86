import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import url from '../../assets/models/guidebook.glb?url';
import { glowsAtNight } from './atmosphere';
import type { ItemRig } from './entityMeshes';

/**
 * The Security Panel Guidebook as an object (#888): the wire-bound manual of its screen, lying shut with its cover up, and
 * the hand that holds it by the bottom edge (art/baku/guidebook.js). The hand only shows while somebody carries it.
 */
const SIZE = [0.25, 0.037, 0.34] as const;
/** The hand's wrist, in the book's own space */
export const GUIDEBOOK_WRIST = new THREE.Vector3(0.03, -0.02, 0.252);

const standIn: THREE.BufferGeometry = new THREE.BoxGeometry(...SIZE), cloth = new THREE.MeshStandardMaterial({ color: 0x2f4470, roughness: 0.85 });

/** Every part of a group in one mesh, its flat colours on the corners */
function painted(group: THREE.Object3D): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  group.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const { color, name } = part.material as THREE.MeshStandardMaterial, from = part.geometry as THREE.BufferGeometry, geo = new THREE.BufferGeometry();
    // skin takes the holder's own colour from its material
    const c = name === 'skin' ? new THREE.Color(1, 1, 1) : name === 'nail' ? new THREE.Color(1.12, 1.2, 1.25) : color;
    geo.setAttribute('position', from.getAttribute('position'));
    geo.setAttribute('normal', from.getAttribute('normal'));
    geo.setIndex(from.getIndex());
    geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: from.getAttribute('position').count * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    parts.push(geo.applyMatrix4(part.matrixWorld));
  });
  return mergeGeometries(parts);
}

let model: Promise<{ book: THREE.BufferGeometry; hand: THREE.BufferGeometry }> | undefined;
const loadModel = () => (model ??= new GLTFLoader().loadAsync(url).then(({ scene }) => {
  scene.updateMatrixWorld(true);
  return { book: painted(scene.getObjectByName('book')!), hand: painted(scene.getObjectByName('hand')!) };
}));
/** Still readable on an unlit street, like the hands that hold it (crewMeshes.ts) */
const NIGHT = 0.1;
/** Flat colours on the corners, which glow in their own colour after dark */
function paint(options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0xffffff, ...options });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  return glowsAtNight(mat, 'emissiveIntensity', 0, NIGHT);
}
const covers = paint({});

/** What is printed on the cover: the name, and cutters closing on a wire */
let print: THREE.Mesh | undefined;
function coverPrint(): THREE.Mesh {
  if (print) return print.clone();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [512, 704];
  const c = canvas.getContext('2d')!, ink = '#22304f', red = '#c23d2d';
  const text = (s: string, y: number, size: number, wide: number, fill: string) => {
    c.font = `700 ${size}px Bahnschrift, 'DIN Alternate', 'Arial Narrow', sans-serif`;
    c.fillStyle = fill;
    c.save();
    c.translate(256, y);
    c.scale(wide / c.measureText(s).width, 1);
    c.fillText(s, 0, 0);
    c.restore();
  };
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.fillStyle = '#efe6cf';
  c.beginPath(); c.roundRect(0, 0, 512, 704, 26); c.fill();
  c.fillStyle = red;
  c.beginPath(); c.roundRect(0, 0, 512, 196, [26, 26, 0, 0]); c.fill();
  text('SECURITY', 92, 84, 430, '#f7f0de');
  text('PANEL', 170, 72, 430, '#f7f0de');
  // the wire, with the bite taken out of it
  for (const [color, width] of [[ink, 40], ['#f0c83c', 24]] as const) {
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); c.moveTo(0, 330); c.bezierCurveTo(70, 270, 130, 390, 214, 318); c.moveTo(298, 318); c.bezierCurveTo(370, 270, 430, 380, 512, 310); c.stroke();
  }
  c.save();
  c.translate(256, 318);
  c.scale(5.4, 5.4);
  c.strokeStyle = ink; c.lineWidth = 2;
  for (const [d, fill] of [['M-3 21C-17 27-20 44-15 62Q-11 65-7 62C-11 46-9 36 5 27zM3 21C17 27 20 44 15 62Q11 65 7 62C11 46 9 36-5 27z', red], ['M-4 27C-15 20-17 6-12-6L-8-12L-1.500 4L-3 12L4 21zM4 27C15 20 17 6 12-6L8-12L1.500 4L3 12L-4 21z', '#fffaf0']]) {
    const path = new Path2D(d);
    c.fillStyle = fill; c.fill(path); c.stroke(path);
  }
  c.fillStyle = ink; c.beginPath(); c.arc(0, 21, 4.2, 0, 7); c.fill();
  c.restore();
  // thumbed and faded towards the edges
  const age = c.createRadialGradient(230, 320, 200, 256, 352, 460);
  age.addColorStop(0, '#8a642c00'); age.addColorStop(1, '#8a642c66');
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = age; c.fillRect(0, 0, 512, 704);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  print = new THREE.Mesh(new THREE.PlaneGeometry(0.196, 0.27).rotateX(-Math.PI / 2), 
    glowsAtNight(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.7, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'emissiveIntensity', 0, NIGHT));
  print.position.set(0.012, SIZE[1] / 2 + 0.0006, -0.012);
  print.receiveShadow = true;
  return print.clone();
}

export function createGuidebook(): ItemRig {
  const root = new THREE.Group(), grip = new THREE.Group(), body = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(standIn, cloth);
  body.castShadow = body.receiveShadow = true;
  const bounds = new THREE.Box3().setFromObject(root.add(body));
  grip.visible = false;
  root.add(grip);
  root.userData.grip = grip;
  if (typeof document === 'undefined') return { root, bounds, ownLight: true };
  root.add(coverPrint());
  loadModel().then(({ book, hand }) => {
    [body.geometry, body.material] = [book, covers];
    const skin = new THREE.Mesh(hand, paint({ flatShading: true, color: (grip.userData.skin as number | undefined) ?? 0xe2ab86 }));
    skin.castShadow = skin.receiveShadow = true;
    grip.add(skin);
  }).catch((error) => console.warn('Guidebook model unavailable', error));
  return { root, bounds, ownLight: true };
}

/** Shows the hand on the book, in its holder's skin. False until there is one to show. */
export function gripGuidebook(root: THREE.Object3D, skin: number | null): boolean {
  const grip = root.userData.grip as THREE.Group;
  grip.visible = skin !== null;
  if (skin !== null && grip.userData.skin !== skin) {
    grip.userData.skin = skin;
    for (const hand of grip.children) ((hand as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex(skin);
  }
  return grip.visible && grip.children.length > 0;
}
