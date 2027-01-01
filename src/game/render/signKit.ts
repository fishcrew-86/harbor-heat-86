import * as THREE from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js';
import blockFace from 'three/examples/fonts/helvetiker_bold.typeface.json';
import flaredFace from 'three/examples/fonts/optimer_bold.typeface.json';
import type { BuildingDef, DoorSide } from '../data/types';
import { eraGrade, glowsAtNight } from './atmosphere';

/**
 * Parts for building signs (#938): solid letters, old wall paint, lit panels and boards. Lettering is cut from fonts that
 * come with three.js, so it looks the same on every computer. Sizes are metres; `h` is always the height of a capital.
 */
export type Face = 'block' | 'flared';
const loader = new FontLoader();
const fonts = new Map<Face, Font>();
function fontOf(face: Face): Font {
  let f = fonts.get(face);
  if (!f) fonts.set(face, f = loader.parse((face === 'block' ? blockFace : flaredFace) as unknown as Parameters<FontLoader['parse']>[0]));
  return f;
}
/** Both faces' capitals stand this much of their size high */
const CAP = 0.72;

// one material for each look, so that the city can join everything that shares it
const shared = new Map<string, THREE.MeshStandardMaterial>();
const once = (key: string, make: () => THREE.MeshStandardMaterial) => {
  let m = shared.get(key);
  if (!m) shared.set(key, m = make());
  return m;
};
export const solid = (color: number, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial => once(`${color}|${roughness}|${metalness}`, () =>
  new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness, flatShading: true }));
export const metal = (color: number) => solid(color, 0.45, 0.45);
/** Lit from inside after dark */
export const lit = (color: number, night = 0.95, day = 0.15): THREE.MeshStandardMaterial => once(`lit${color}|${night}|${day}`, () =>
  glowsAtNight(new THREE.MeshStandardMaterial({ color, emissive: color, roughness: 0.5, flatShading: true }), 'emissiveIntensity', day, night));
/** Board, stone or paint with lamps turned on it after dark */
export const floodlit = (color: number) => lit(color, 0.38, 0);
export const BRASS = 0xc79a4a;
export const IRON = 0x3c444a;
export const CREAM = 0xe8dabb;

/** A group in the frame of one outside wall: x to the viewer's right from its middle, y up from the ground, z out from it */
export function onWall(group: THREE.Object3D, b: BuildingDef, side: DoorSide): THREE.Group {
  const g = new THREE.Group();
  const [x, z, yaw] = { south: [0, 1, 0], north: [0, -1, Math.PI], east: [1, 0, Math.PI / 2], west: [-1, 0, -Math.PI / 2] }[side];
  g.position.set((x * b.width) / 2, 0, (z * b.depth) / 2);
  g.rotation.y = yaw;
  group.add(g);
  return g;
}
export function add(g: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = !material.transparent;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
export const box = (g: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => add(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);
/** A round plate lying against the wall, its back at `z` */
export const disc = (g: THREE.Object3D, m: THREE.Material, r: number, deep: number, x: number, y: number, z: number) =>
  add(g, new THREE.CylinderGeometry(r, r, deep, 32).rotateX(Math.PI / 2), m, x, y, z + deep / 2);
/** A flat shape cut out of board, its back at `z` */
export function cutOut(g: THREE.Object3D, m: THREE.Material, outline: THREE.Shape, deep: number, x: number, y: number, z: number): THREE.Mesh {
  return add(g, new THREE.ExtrudeGeometry(outline, { depth: deep, bevelEnabled: false, curveSegments: 10 }), m, x, y, z);
}

/** Letters stand against a wall, so nobody sees their backs: about a third of their triangles */
function withoutBacks(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const keep: number[] = [], normal = from.getAttribute('normal');
  for (let i = 0; i < normal.count; i += 3) if (normal.getZ(i) > -0.9) keep.push(i, i + 1, i + 2);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const a = from.getAttribute(name), size = a.itemSize, to = new Float32Array(keep.length * size);
    keep.forEach((v, i) => { for (let c = 0; c < size; c++) to[i * size + c] = a.getComponent(v, c); });
    out.setAttribute(name, new THREE.BufferAttribute(to, size));
  }
  from.dispose();
  return out;
}

export interface Lettering { x?: number; z?: number; deep?: number; face?: Face; fit?: number }
/** Solid letters standing on `y`, their backs at `z`, made smaller if the line is longer than `fit`. Returns their size */
export function letters(g: THREE.Object3D, text: string, h: number, y: number, m: THREE.Material, { x = 0, z = 0.03, deep = 0.08, face = 'block', fit = Infinity }: Lettering = {}): { w: number; h: number } {
  const geometry = new TextGeometry(text, { font: fontOf(face), size: h / CAP, depth: deep, curveSegments: 2, bevelEnabled: false });
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const wide = max.x - min.x, k = Math.min(1, fit / wide);
  geometry.translate(-(min.x + max.x) / 2, 0, 0).scale(k, k, 1);
  add(g, withoutBacks(geometry), m, x, y + (h * (1 - k)) / 2, z).castShadow = deep >= 0.1;
  return { w: wide * k, h: h * k };
}

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
/** A picture drawn in metres, y down from its top */
function picture(w: number, h: number, perMetre: number, draw: Draw): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.round(w * perMetre);
  c.height = Math.round(h * perMetre);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(perMetre, perMetre);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Draws a line of text with its foot on `y` and its middle on `x`, squeezed to fit `fit` metres */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, color: string, face: Face = 'block', fit = Infinity): void {
  const outline = fontOf(face).generateShapes(text, h / CAP).map((s) => s.extractPoints(4));
  const xs = outline.flatMap((o) => o.shape.map((p) => p.x));
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const k = Math.min(1, fit / (x1 - x0));
  g.beginPath();
  for (const { shape, holes } of outline) for (const ring of [shape, ...holes]) {
    ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x + (p.x - (x0 + x1) / 2) * k, y - p.y));
    g.closePath();
  }
  g.fillStyle = color;
  g.fill('evenodd');
}

/** Metal letters standing off the wall, with lamps behind them that light it after dark */
export function haloLetters(g: THREE.Object3D, text: string, tall: number, y: number, { color = IRON, glow = '#ffd9a0', face = 'flared' as Face, fit = Infinity, x = 0 } = {}): void {
  const { w: width, h } = letters(g, text, tall, y, metal(color), { x, z: 0.14, deep: 0.14, face, fit });
  const foot = y + (tall - h) / 2;
  const [w, high] = [width + 2.4, h + 2.4];
  const map = picture(w, high, 40, (c) => {
    c.filter = 'blur(16px)';
    for (let i = 0; i < 3; i++) write(c, text, w / 2, high - 1.2, h, glow, face);
  });
  if (!map) return;
  const m = glowsAtNight(new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'opacity', 0, 0.85);
  add(g, new THREE.PlaneGeometry(w, high), m, x, foot + h / 2, 0.11).receiveShadow = false;
}

/** Old paint on a wall: what the weather has left of it. `worn` is how much is gone, from 0 to 1 */
export function wallPaint(g: THREE.Object3D, w: number, h: number, y: number, draw: Draw, { x = 0, worn = 1 } = {}): void {
  const map = picture(w, h, 64, (c) => {
    draw(c, w, h);
    c.globalCompositeOperation = 'destination-out';
    let seed = Math.round(w * 977 + h * 131 + y * 17);
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // worn thin in soft patches, and gone along the joints between the bricks
    for (let i = 0; i < w * h; i++) {
      const [u, v, r] = [rnd() * w, rnd() * h, 0.4 + rnd() * 1.4];
      const patch = c.createRadialGradient(u, v, 0, u, v, r);
      patch.addColorStop(0, `rgba(0,0,0,${(0.1 + rnd() * 0.28) * worn})`);
      patch.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = patch;
      c.fillRect(u - r, v - r, r * 2, r * 2);
    }
    c.fillStyle = `rgba(0,0,0,${0.3 * worn})`;
    for (let v = 0.16; v < h; v += 0.16) c.fillRect(0, v, w, 0.02);
    for (let i = 0; i < w * h * 3; i++) { // bricks that lost their paint
      c.fillStyle = `rgba(0,0,0,${(0.1 + rnd() * 0.35) * worn})`;
      c.fillRect(Math.floor(rnd() * (w / 0.34)) * 0.34, Math.floor(rnd() * (h / 0.16)) * 0.16 + 0.02, 0.32, 0.14);
    }
  });
  if (!map) return;
  const m = glowsAtNight(new THREE.MeshStandardMaterial({ map, emissive: 0xffe2b8, emissiveMap: map, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 'emissiveIntensity', 0, 0.4);
  add(g, new THREE.PlaneGeometry(w, h), m, x, y + h / 2, 0.04);
}

export type Line = readonly [text: string, h: number, color: string];
/** A painted advertisement: a coloured field with a border, its lines spread evenly down it, each with a drop shadow */
export function wallAd(g: THREE.Object3D, w: number, h: number, y: number, ground: string, border: string, lines: readonly Line[], shadow = 'rgba(0,0,0,0.45)', opts: { x?: number; worn?: number } = {}): void {
  wallPaint(g, w, h, y, (c) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = border;
    c.lineWidth = 0.11;
    c.strokeRect(0.24, 0.24, w - 0.48, h - 0.48);
    const gap = (h - 0.5 - lines.reduce((n, l) => n + l[1], 0)) / (lines.length + 1);
    let foot = 0.25;
    const fit = w - 1.9;
    for (const [text, tall, color] of lines) {
      foot += gap + tall;
      const d = tall * 0.06;
      write(c, text, w / 2 + d, foot + d, tall, shadow, 'block', fit);
      write(c, text, w / 2, foot, tall, color, 'block', fit);
    }
  }, opts);
  const lamps = Math.round(w / 5);
  for (let i = 0; i < lamps; i++) swanNeck(g, (opts.x ?? 0) + ((i + 0.5) / lamps - 0.5) * w, y + h + 0.24);
}

/** A panel lit from inside after dark, to be placed by the caller */
export function litPanel(w: number, h: number, draw: Draw, day = 0.3, night = 0.95): THREE.Mesh | null {
  const map = picture(w, h, 110, draw);
  if (!map) return null;
  const m = glowsAtNight(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.6 }), 'emissiveIntensity', day, night);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

/** A swan-neck lamp on the wall, hanging out over what is under it */
export function swanNeck(g: THREE.Object3D, x: number, y: number): void {
  const iron = metal(IRON);
  box(g, iron, 0.05, 0.05, 0.62, x, y, 0.31);
  add(g, new THREE.ConeGeometry(0.2, 0.2, 10), iron, x, y - 0.08, 0.66);
  add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.03, 10), lit(0xffdf9a, 1.4, 0.3), x, y - 0.19, 0.66);
}
/** A framed board with raised letters, lit by swan-neck lamps */
export function lampBoard(g: THREE.Object3D, w: number, h: number, y: number, ground: number, frame: number, lines: readonly (readonly [text: string, h: number, color: number])[], { x = 0, lamps = 3 } = {}): void {
  box(g, solid(frame, 0.7), w, h, 0.14, x, y + h / 2, 0.07);
  box(g, solid(ground, 0.75), w - 0.2, h - 0.2, 0.04, x, y + h / 2, 0.16);
  const gap = (h - 0.2 - lines.reduce((n, l) => n + l[1], 0)) / (lines.length + 1);
  let top = y + h - 0.1;
  for (const [text, tall, color] of lines) {
    top -= gap + tall;
    letters(g, text, tall, top, lit(color, 0.55, 0.05), { x, z: 0.18, deep: 0.04, fit: w - 0.8 });
  }
  for (let i = 0; i < lamps; i++) swanNeck(g, x + ((i + 0.5) / lamps - 0.5) * w, y + h + 0.24);
}

/** A slab of pale stone set in the wall, its name cut in it */
export function stoneName(g: THREE.Object3D, text: string, h: number, y: number, w: number, { stone = 0xd8ccb2, ink = 0x4a4238, x = 0 } = {}): void {
  const tall = h + 0.56;
  box(g, floodlit(stone), w, tall, 0.14, x, y + tall / 2, 0.07);
  for (const v of [0.06, tall - 0.06]) box(g, solid(stone, 0.9), w + 0.24, 0.14, 0.24, x, y + v, 0.12);
  letters(g, text, h, y + 0.28, solid(ink, 0.9), { x, face: 'flared', z: 0.138, deep: 0.016, fit: w - 0.7 });
}
