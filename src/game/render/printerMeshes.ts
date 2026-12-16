import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import hugeUrl from '../../assets/models/printer_huge.glb?url';
import mediumUrl from '../../assets/models/printer_medium.glb?url';
import smallUrl from '../../assets/models/printer_small.glb?url';
import { PRINTER_CATALOG } from '../data/itemConfig';
import { glowsAtNight } from './atmosphere';
import type { PrinterKind, PrinterState, PrinterStatus } from '../data/types';

/** Overall width, height and depth in metres; the model's front faces +Z and its base sits at y = 0 */
export const PRINTER_SIZE: Record<PrinterKind, [number, number, number]> = {
  printer_small: [0.6, 0.45, 0.5],
  printer_medium: [0.9, 1.1, 0.7],
  printer_huge: [2.2, 1.5, 1.1],
};

/** Sheets fed through over one full Daily Max: about one every second and a half while printing */
const FEEDS_PER_DAY = 250;

const LIGHT: Record<PrinterStatus, number> = { printing: 0x35e06f, daily_max: 0xffb020, full: 0xffb020, no_power: 0xff3b30 };

export interface PrinterModel {
  root: THREE.Group;
  /** Shows its cash as a growing pile of banded bills, feeds a sheet while printing, and lights its status lamp */
  sync: (printer: PrinterState | undefined, placed: boolean) => void;
}

const shared = new Map<string, THREE.MeshStandardMaterial>();
/**
 * Paint shared by every printer. The hideout's lamps hang behind most machines, so a faint glow of the paint's own
 * colour keeps the near side readable; it rises a little after dark.
 */
function std(color: number, roughness = 0.7, metalness = 0.05): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let mat = shared.get(key);
  if (!mat) {
    mat = glowsAtNight(new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true, emissive: color }), 'emissiveIntensity', 0.2, 0.34);
    shared.set(key, mat);
  }
  return mat;
}

let notes: THREE.MeshStandardMaterial | undefined;
/** Paper printed with banknotes, one per texture repeat; shared by every printer */
function notePaper(): THREE.MeshStandardMaterial {
  if (notes) return notes;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  fill('#f0e6b4', 0, 0, 256, 128);
  fill('#4f8f5a', 10, 9, 236, 110);
  fill('#f0e6b4', 20, 18, 216, 92);
  fill('#5f9c68', 24, 22, 208, 84);
  g.fillStyle = '#f0e6b4';
  g.beginPath();
  g.ellipse(128, 64, 33, 39, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#2e5a3a';
  g.beginPath();
  g.ellipse(128, 64, 28, 34, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#f0e6b4';
  g.font = 'bold 30px Arial, sans-serif';
  g.textAlign = 'center';
  for (const [x, y] of [[60, 50], [196, 98]]) g.fillText('100', x, y);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.85, flatShading: true });
  return (notes = glowsAtNight(mat, 'emissiveIntensity', 0.2, 0.34));
}

/** Notes that pass per turn of the rollers, so the paper moves at the rollers' own speed */
const NOTES_PER_TURN: Record<PrinterKind, number> = { printer_small: 0, printer_medium: 2.7, printer_huge: 4.2 };

const BODY_URL: Record<PrinterKind, string> = { printer_small: smallUrl, printer_medium: mediumUrl, printer_huge: hugeUrl };
const bodies: Partial<Record<PrinterKind, Promise<THREE.Group>>> = {};

/** The Blender-built body (art/baku/printers.js), loaded once and repainted with the shared printer paint */
function loadBody(kind: PrinterKind): Promise<THREE.Group> {
  return (bodies[kind] ??= new GLTFLoader().loadAsync(BODY_URL[kind]).then(({ scene }) => {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      if (mesh.name.startsWith('web')) {
        mesh.material = notePaper();
        return;
      }
      const { name, color, roughness } = mesh.material as THREE.MeshStandardMaterial;
      mesh.material = std(color.getHex(), roughness, name === 'steel' ? 0.7 : 0.05);
    });
    return scene;
  }));
}

/** Resolves once every printer body asked for so far has loaded or failed (for captures) */
export const printerBodiesSettled = (): Promise<unknown> => Promise.allSettled(Object.values(bodies));

/** How the model's moving parts turn, by the start of their name: [axis, direction] */
const SPIN: Record<string, ['x' | 'z', number]> = { roller: ['x', 1], idler: ['x', -1], wheel: ['z', -1] };

/** 1986 counterfeiting kit: a desktop press, a floor-standing press and a two-tower offset press (ADR-019, #287, #294). */
export function createPrinterModel(kind: PrinterKind): PrinterModel {
  const root = new THREE.Group();
  const bill = std(0x5f9c68, 0.85);
  const band = std(0xf0e6b4, 0.8);
  const lamp = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.4 });

  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const moving: { part: THREE.Object3D; axis: 'x' | 'z'; dir: number }[] = [];
  const webs: { uv: THREE.BufferAttribute; start: Float32Array }[] = [];
  const [w, h, d] = PRINTER_SIZE[kind];
  const standIn = box(std(0xded5bb), w, h * 0.6, d * 0.8, 0, h * 0.3, -d * 0.1); // until the body loads, or if it can't
  loadBody(kind).then(
    (body) => {
      root.remove(standIn);
      standIn.geometry.dispose();
      for (const child of body.clone().children.slice()) {
        root.add(child);
        const spin = SPIN[child.name.split('_')[0]];
        if (spin) moving.push({ part: child, axis: spin[0], dir: spin[1] });
        if (child.name.startsWith('web')) {
          const web = child as THREE.Mesh;
          web.geometry = web.geometry.clone(); // each printer scrolls its own paper
          const uv = web.geometry.getAttribute('uv') as THREE.BufferAttribute;
          webs.push({ uv, start: Float32Array.from(uv.array) });
        }
      }
    },
    (err) => {
      delete bodies[kind]; // try again for the next printer
      console.warn(`Could not load the ${kind} model`, err);
    },
  );

  /** Banded bundles filling a tray: across, then deep, then up. Instanced, so a full tray is two draw calls. */
  let bricks: THREE.InstancedMesh[] = [];
  const pile = (nx: number, nz: number, ny: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const total = nx * nz * ny;
    bricks = [
      new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), bill, total),
      new THREE.InstancedMesh(new THREE.BoxGeometry(w * 0.2, h * 1.06, d * 1.04), band, total),
    ];
    const at = new THREE.Matrix4();
    for (let n = 0; n < total; n++) {
      const i = n % nx;
      const j = Math.floor(n / nx) % nz;
      const k = Math.floor(n / (nx * nz));
      at.setPosition(x + (i - (nx - 1) / 2) * w * 1.08, y + h * (k + 0.5), z + (j - (nz - 1) / 2) * d * 1.14);
      for (const mesh of bricks) mesh.setMatrixAt(n, at);
    }
    for (const mesh of bricks) mesh.castShadow = mesh.receiveShadow = true;
    root.add(...bricks);
    return total;
  };
  let bundles: number;
  let sheet: THREE.Mesh;
  let feed: { axis: 'x' | 'z'; from: number; to: number };

  if (kind === 'printer_small') {
    box(lamp, 0.034, 0.03, 0.034, 0.2775, 0.311, -0.15).castShadow = false;
    bundles = pile(3, 2, 3, 0, 0.022, 0.16, 0.14, 0.03, 0.065);
    sheet = box(notePaper(), 0.17, 0.006, 0.08, 0, 0.1, 0.12);
    feed = { axis: 'z', from: 0.07, to: 0.18 };
  } else if (kind === 'printer_medium') {
    box(lamp, 0.06, 0.06, 0.06, 0.4175, 1.042, -0.15).castShadow = false;
    bundles = pile(4, 2, 4, 0.06, 0.855, 0.19, 0.145, 0.032, 0.075);
    sheet = box(notePaper(), 0.18, 0.006, 0.1, 0.06, 0.898, 0.08);
    feed = { axis: 'z', from: 0.04, to: 0.17 };
  } else {
    box(lamp, 0.08, 0.08, 0.08, 0.96, 1.168, 0.43).castShadow = false;
    bundles = pile(4, 5, 4, 0.78, 0.616, -0.05, 0.14, 0.04, 0.1);
    sheet = box(notePaper(), 0.2, 0.006, 0.42, 0.3, 0.7, -0.05);
    feed = { axis: 'x', from: 0.26, to: 0.5 };
  }

  const { dailyMax } = PRINTER_CATALOG[kind];
  const sync = (printer: PrinterState | undefined, placed: boolean) => {
    const full = printer ? Math.min(1, printer.stored / dailyMax) : 0;
    const shown = Math.ceil(full * bundles - 1e-6);
    for (const mesh of bricks) mesh.count = shown;
    const printing = placed && printer?.status === 'printing';
    const turn = printer ? (printer.printedToday / dailyMax) * FEEDS_PER_DAY : 0;
    sheet.visible = printing;
    sheet.position[feed.axis] = feed.from + (feed.to - feed.from) * (turn % 1);
    for (const { part, axis, dir } of moving) part.rotation[axis] = turn * Math.PI * 2 * dir;
    const scroll = (turn * NOTES_PER_TURN[kind]) % 1;
    for (const { uv, start } of webs) {
      for (let i = 0; i < uv.count; i++) uv.setY(i, start[i * 2 + 1] + scroll);
      uv.needsUpdate = true;
    }
    const color = placed && printer ? LIGHT[printer.status] : 0x3a3d42;
    lamp.color.setHex(color).multiplyScalar(0.5);
    lamp.emissive.setHex(placed ? color : 0);
    lamp.emissiveIntensity = printing ? 0.75 + 0.35 * Math.sin(turn * Math.PI * 2) : 0.75; // pulses while printing
  };
  sync(undefined, false);
  return { root, sync };
}
