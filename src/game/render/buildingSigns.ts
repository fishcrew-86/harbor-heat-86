import * as THREE from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js';
import blockFace from 'three/examples/fonts/helvetiker_bold.typeface.json';
import flaredFace from 'three/examples/fonts/optimer_bold.typeface.json';
import type { BuildingDef, DoorSide } from '../data/types';
import { artModel, hasArt } from './artModels';
import { eraGrade, glowsAtNight } from './atmosphere';

/**
 * The sign each building's own business would have put up (#938), in place of the same black board on all of them. One main
 * sign goes over the way in; a second only where the building is hard to find from the other side. Shapes with real depth
 * are modelled in art/baku/signs.js; lettering is made here, from fonts that come with three.js, so it looks the same on
 * every computer.
 */
type Face = 'block' | 'flared';
const loader = new FontLoader();
const fonts = new Map<Face, Font>();
function fontOf(face: Face): Font {
  let f = fonts.get(face);
  if (!f) fonts.set(face, f = loader.parse((face === 'block' ? blockFace : flaredFace) as unknown as Parameters<FontLoader['parse']>[0]));
  return f;
}
/** Both faces' capitals stand this much of their size high */
const CAP = 0.72;

const solid = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness, flatShading: true });
const BRASS = 0xc79a4a;

/** A group in the frame of one outside wall: x to the viewer's right from its middle, y up from the ground, z out from it */
function onWall(group: THREE.Group, b: BuildingDef, side: DoorSide): THREE.Group {
  const g = new THREE.Group();
  const [x, z, yaw] = { south: [0, 1, 0], north: [0, -1, Math.PI], east: [1, 0, Math.PI / 2], west: [-1, 0, -Math.PI / 2] }[side];
  g.position.set((x * b.width) / 2, 0, (z * b.depth) / 2);
  g.rotation.y = yaw;
  group.add(g);
  return g;
}
const add = (g: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = !material.transparent;
  m.receiveShadow = true;
  g.add(m);
  return m;
};

/* ---------------- lettering ---------------- */

/** Solid letters, `h` metres tall, with the middle of their foot at the origin and their backs on z = 0 */
function letters(text: string, h: number, face: Face, deep: number): { geometry: THREE.BufferGeometry; width: number } {
  const geometry = new TextGeometry(text, { font: fontOf(face), size: h / CAP, depth: deep, curveSegments: 3, bevelEnabled: false });
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  geometry.translate(-(min.x + max.x) / 2, 0, 0);
  return { geometry, width: max.x - min.x };
}

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
function painted(w: number, h: number, perMetre: number, draw: Draw): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.round(w * perMetre);
  c.height = Math.round(h * perMetre);
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(perMetre, perMetre); // drawn in metres, y down from the top
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Draws a line of text with its foot on `y` and its middle on `x`, squeezed to fit `fit` metres */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, color: string, face: Face = 'block', fit = Infinity): void {
  const shapes = fontOf(face).generateShapes(text, h / CAP);
  const outline = shapes.map((s) => s.extractPoints(4));
  const all = outline.flatMap((o) => o.shape);
  const [x0, x1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))];
  const k = Math.min(1, fit / (x1 - x0));
  g.beginPath();
  for (const { shape, holes } of outline) for (const ring of [shape, ...holes]) {
    ring.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](x + (p.x - (x0 + x1) / 2) * k, y - p.y));
    g.closePath();
  }
  g.fillStyle = color;
  g.fill('evenodd');
}

/** Light thrown on the wall by lamps behind a row of letters */
function halo(g: THREE.Group, text: string, h: number, face: Face, width: number, y: number, color: string): void {
  const [w, tall] = [width + 2.4, h + 2.4];
  const map = painted(w, tall, 40, (c) => {
    c.filter = 'blur(16px)';
    for (let i = 0; i < 3; i++) write(c, text, w / 2, tall - 1.2, h, color, face);
  });
  if (!map) return;
  const m = glowsAtNight(new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 'opacity', 0, 0.85);
  add(g, new THREE.PlaneGeometry(w, tall), m, 0, y + h / 2, 0.11).receiveShadow = false;
}

/** Metal letters standing off the wall, lit from behind after dark */
function metalLetters(g: THREE.Group, text: string, h: number, y: number, { face = 'flared' as Face, color = 0x3c444a, glow = '#ffd9a0' } = {}): number {
  const { geometry, width } = letters(text, h, face, 0.14);
  add(g, geometry, solid(color, 0.45, 0.5), 0, y, 0.14);
  halo(g, text, h, face, width, y, glow);
  return width;
}

/** Old paint on a wall: what the weather has left of it */
function wallPaint(g: THREE.Group, w: number, h: number, y: number, draw: Draw): void {
  const map = painted(w, h, 64, (c) => {
    draw(c, w, h);
    c.globalCompositeOperation = 'destination-out';
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // worn thin all over in soft patches, and gone along the joints between the bricks
    for (let i = 0; i < 90; i++) {
      const [x, v, r] = [rnd() * w, rnd() * h, 0.4 + rnd() * 1.4];
      const patch = c.createRadialGradient(x, v, 0, x, v, r);
      patch.addColorStop(0, `rgba(0,0,0,${0.1 + rnd() * 0.28})`);
      patch.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = patch;
      c.fillRect(x - r, v - r, r * 2, r * 2);
    }
    c.fillStyle = 'rgba(0,0,0,0.3)';
    for (let v = 0.16; v < h; v += 0.16) c.fillRect(0, v, w, 0.02);
    for (let i = 0; i < w * h * 5; i++) { // bricks that lost their paint
      c.fillStyle = `rgba(0,0,0,${0.15 + rnd() * 0.55})`;
      c.fillRect(Math.floor(rnd() * (w / 0.34)) * 0.34, Math.floor(rnd() * (h / 0.16)) * 0.16 + 0.02, 0.32, 0.14);
    }
  });
  if (!map) return;
  const m = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  add(g, new THREE.PlaneGeometry(w, h), m, 0, y + h / 2, 0.04);
}

/** Lit from inside: dark letters on a pale panel, or the other way round */
function litPanel(w: number, h: number, draw: Draw, day = 0.3, night = 0.95): THREE.Mesh | null {
  const map = painted(w, h, 110, draw);
  if (!map) return null;
  const m = glowsAtNight(new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.6 }), 'emissiveIntensity', day, night);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

/* ---------------- the signs ---------------- */

/** The canopy's foot, over the doors and high enough for a truck that pulls in under it */
const CANOPY_Y = 3.75;
/** The blade starts above the letters standing on the canopy, so neither hides the other from along the street */
const BLADE_Y = CANOPY_Y + 3.15;
function cinema(group: THREE.Group, b: BuildingDef): void {
  const g = onWall(group, b, 'north');
  const canopy = artModel('sg_marquee');
  canopy.position.y = CANOPY_Y;
  const blade = artModel('sg_blade');
  blade.position.y = BLADE_Y;
  g.add(canopy, blade);
  const board = (w: number, lines: readonly [string, string][]) => litPanel(w, 1.16, (c, cw, ch) => {
    c.fillStyle = '#f6ecd2';
    c.fillRect(0, 0, cw, ch);
    c.fillStyle = 'rgba(70,50,30,0.35)'; // the rails the letters hang on
    for (const y of [0.53, 1.06]) c.fillRect(0, y, cw, 0.018);
    lines.forEach(([text, color], i) => write(c, text, cw / 2, 0.49 + i * 0.53, 0.33, color, 'block', cw - 0.4));
  });
  const front = board(7.6, [['HARBOR HEAT', '#a3202a'], ['TWO HOURS  ONE BOAT  NO REFUNDS', '#25211f']]);
  front?.position.set(0, CANOPY_Y + 0.85, 2.615);
  if (front) g.add(front);
  for (const s of [-1, 1]) {
    const side = board(2.5, [['TONIGHT', '#a3202a'], ['7  9  MIDNIGHT', '#25211f']]);
    if (!side) continue;
    const [nx, nz] = [2.6 * s, 1.5]; // square to the canopy's slanting ends
    const l = Math.hypot(nx, nz);
    side.position.set(4.75 * s + (nx / l) * 0.015, CANOPY_Y + 0.85, 1.3 + (nz / l) * 0.015);
    side.rotation.y = Math.atan2(nx, nz);
    g.add(side);
    const name = litPanel(1.5, 5.7, (c, w, h) => {
      c.fillStyle = '#5c1c28';
      c.fillRect(0, 0, w, h);
      [...'MARQUEE'].forEach((ch, i) => write(c, ch, w / 2, 0.75 + i * 0.79, 0.6, '#ffe3a6'));
    }, 0.25, 1);
    name?.position.set(0.205 * s, BLADE_Y + 3.27, 1.2);
    if (name) { name.rotation.y = (s * Math.PI) / 2; g.add(name); }
  }
  const { geometry } = letters('CINEMA', 0.95, 'block', 0.16);
  add(g, geometry, glowsAtNight(new THREE.MeshStandardMaterial({ color: 0xf6dfae, emissive: 0xffc870, roughness: 0.5 }), 'emissiveIntensity', 0.15, 0.95), 0, CANOPY_Y + 1.7, 1.95);
}

function telegraph(group: THREE.Group, b: BuildingDef): void {
  const g = onWall(group, b, 'south');
  metalLetters(g, 'HARBOR TELEGRAPH', 1.0, 4.85);
  // the newspaper's clock, as on the old New York Sun building
  const y = 8.3;
  const ring = (r: number, deep: number, material: THREE.Material, z: number) => { add(g, new THREE.CylinderGeometry(r, r, deep, 32).rotateX(Math.PI / 2), material, 0, y, z); };
  ring(1.45, 0.3, solid(0x3c444a, 0.45, 0.5), 0.15);
  ring(1.3, 0.34, solid(BRASS, 0.45, 0.4), 0.17);
  const face = litPanel(2.4, 2.4, (c, w) => {
    c.fillStyle = '#f4ead0';
    c.fillRect(0, 0, w, w);
    c.translate(w / 2, w / 2);
    c.fillStyle = '#2b2f33';
    for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); c.fillRect(-0.04, -1.08, 0.08, i % 3 ? 0.18 : 0.32); c.restore(); }
    for (const [turn, long, wide] of [[(10 + 9 / 60) / 12, 0.6, 0.12], [9 / 60, 0.92, 0.08]]) { c.save(); c.rotate(turn * Math.PI * 2); c.fillRect(-wide / 2, -long, wide, long + 0.14); c.restore(); }
  }, 0.2, 0.85);
  if (face) { face.geometry = new THREE.CircleGeometry(1.2, 32); face.position.set(0, y, 0.35); g.add(face); }
}

function exchangeCourt(group: THREE.Group, b: BuildingDef): void {
  // the wall over the square: what is left of the advertisement painted on it
  const wall = onWall(group, b, 'east');
  wallPaint(wall, 13, 6.4, 4.3, (c, w, h) => {
    c.fillStyle = '#26443f';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ead9b0';
    c.lineWidth = 0.13;
    c.strokeRect(0.3, 0.3, w - 0.6, h - 0.6);
    write(c, 'EXCHANGE', w / 2 + 0.09, 2.44, 1.5, '#152724', 'block', w - 1.7);
    write(c, 'EXCHANGE', w / 2, 2.35, 1.5, '#ead9b0', 'block', w - 1.7);
    write(c, 'COURT', w / 2 + 0.09, 4.39, 1.5, '#152724', 'block', w - 1.7);
    write(c, 'COURT', w / 2, 4.3, 1.5, '#d98a4a', 'block', w - 1.7);
    write(c, 'OFFICES - DAY OR MONTH', w / 2, 5.55, 0.55, '#ead9b0', 'block', w - 1.7);
  });
  // and the name over the doors, small
  const { geometry } = letters('EXCHANGE COURT', 0.42, 'flared', 0.07);
  add(onWall(group, b, 'north'), geometry, solid(0xe8dabb), 0, 3.5, 0.03);
}

const SIGNS: Readonly<Record<string, (group: THREE.Group, b: BuildingDef) => void>> = {
  exchange_cinema: cinema,
  exchange_telegraph: telegraph,
  exchange_courtyard: exchangeCourt,
};

/** Hangs a building's own sign. False if it has none, or if the models it needs didn't load */
export function hangOwnSign(group: THREE.Group, b: BuildingDef): boolean {
  const sign = SIGNS[b.id];
  if (!sign || (b.id === 'exchange_cinema' && !hasArt('sg_marquee'))) return false;
  sign(group, b);
  return true;
}
