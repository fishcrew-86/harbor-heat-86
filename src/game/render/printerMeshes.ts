import * as THREE from 'three';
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

/** 1986 counterfeiting kit: a desktop press, a floor-standing copier and a two-tower offset press (ADR-019, #287). */
export function createPrinterModel(kind: PrinterKind): PrinterModel {
  const root = new THREE.Group();
  const beige = std(0xcbbf9f);
  const cream = std(0xded5bb);
  const brown = std(0x6a4a33);
  const dark = std(0x24262b, 0.5, 0.3);
  const steel = std(0x8b939c, 0.35, 0.7);
  const paper = std(0xe9efdc, 0.9);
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
  const rollers: THREE.Mesh[] = [];
  const roller = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'z' = 'x') => {
    const geo = new THREE.CylinderGeometry(r, r, len, 10);
    if (axis === 'x') geo.rotateZ(Math.PI / 2);
    else geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.userData.axis = axis;
    root.add(m);
    rollers.push(m);
  };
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
    box(beige, 0.6, 0.2, 0.36, 0, 0.1, -0.07); // body
    box(brown, 0.605, 0.035, 0.365, 0, 0.045, -0.07); // the decade's brown stripe
    box(beige, 0.6, 0.09, 0.2, 0, 0.245, -0.15); // print head housing
    box(dark, 0.46, 0.07, 0.13, 0, 0.235, 0.01); // smoked cover
    roller(dark, 0.028, 0.5, 0, 0.215, 0.085);
    const hopper = box(paper, 0.42, 0.18, 0.012, 0, 0.36, -0.2); // blank stock leaning in the feeder
    hopper.rotation.x = -0.3;
    box(dark, 0.5, 0.02, 0.17, 0, 0.012, 0.165); // output tray
    box(dark, 0.5, 0.04, 0.012, 0, 0.025, 0.244);
    for (const x of [-0.24, -0.2, -0.16]) box(cream, 0.026, 0.016, 0.03, x, 0.296, -0.11);
    const l = box(lamp, 0.045, 0.03, 0.03, 0.24, 0.302, -0.11);
    l.castShadow = false;
    bundles = pile(3, 2, 3, 0, 0.022, 0.16, 0.14, 0.03, 0.065);
    sheet = box(paper, 0.17, 0.006, 0.08, 0, 0.17, 0.12);
    feed = { axis: 'z', from: 0.08, to: 0.18 };
  } else if (kind === 'printer_medium') {
    box(dark, 0.86, 0.06, 0.62, 0, 0.03, -0.03); // plinth
    box(cream, 0.9, 0.78, 0.62, 0, 0.45, -0.04); // body
    box(dark, 0.74, 0.58, 0.012, 0, 0.45, 0.274); // open press bay
    for (const y of [0.22, 0.68]) roller(steel, 0.05, 0.7, 0, y, 0.282);
    box(bill, 0.56, 0.4, 0.01, 0, 0.45, 0.318); // web of uncut bills running between the rollers
    for (const x of [-0.14, 0, 0.14]) box(band, 0.012, 0.4, 0.004, x, 0.45, 0.325);
    for (const y of [0.35, 0.45, 0.55]) box(band, 0.56, 0.01, 0.004, 0, y, 0.325);
    box(brown, 0.908, 0.06, 0.628, 0, 0.815, -0.04);
    box(beige, 0.9, 0.14, 0.4, 0, 0.91, -0.15); // scanner deck
    box(dark, 0.8, 0.05, 0.36, 0, 1.005, -0.15); // platen lid
    roller(steel, 0.022, 0.5, 0.0, 1.05, 0.0);
    const panel = box(dark, 0.26, 0.016, 0.1, -0.28, 0.99, 0.1);
    panel.rotation.x = 0.35;
    for (let i = 0; i < 6; i++) box(cream, 0.024, 0.02, 0.02, -0.36 + (i % 3) * 0.045, 1.002, 0.085 + Math.floor(i / 3) * 0.035);
    box(lamp, 0.09, 0.07, 0.07, 0.38, 1.06, -0.02).castShadow = false;
    box(dark, 0.66, 0.02, 0.2, 0.08, 0.85, 0.19); // output shelf across the front
    box(dark, 0.66, 0.05, 0.014, 0.08, 0.872, 0.29);
    bundles = pile(4, 2, 4, 0.08, 0.862, 0.19, 0.145, 0.032, 0.075);
    sheet = box(paper, 0.18, 0.006, 0.1, 0.08, 0.965, 0.08);
    feed = { axis: 'z', from: 0.03, to: 0.16 };
  } else {
    const blue = std(0x6f94a3, 0.6, 0.1);
    box(dark, 2.2, 0.12, 0.9, 0, 0.06, -0.05); // bed
    box(blue, 2.1, 0.34, 0.8, 0, 0.29, -0.05);
    for (const x of [-0.78, -0.08]) {
      for (const z of [-0.42, 0.32]) box(blue, 0.5, 0.86, 0.07, x, 0.88, z); // tower side plates
      box(cream, 0.5, 0.1, 0.82, x, 1.35, -0.05); // ink trough
      box(brown, 0.505, 0.03, 0.825, x, 1.31, -0.05);
      roller(steel, 0.13, 0.66, x - 0.1, 1.08, -0.05, 'z');
      roller(dark, 0.11, 0.66, x + 0.12, 1.02, -0.05, 'z');
      roller(steel, 0.14, 0.66, x, 0.78, -0.05, 'z');
    }
    for (const [x, c] of [[-0.78, 0x2e7d4f], [-0.08, 0x23262b]] as const) box(std(c), 0.34, 0.04, 0.5, x, 1.42, -0.05); // ink
    box(steel, 0.96, 0.03, 0.62, 0.62, 0.6, -0.05); // delivery table
    for (const z of [-0.37, 0.27]) box(steel, 0.96, 0.1, 0.02, 0.62, 0.65, z);
    for (const x of [0.25, 0.42]) roller(dark, 0.03, 0.6, x, 0.64, -0.05, 'z');
    for (let i = 0; i < 10; i++) box(std(i % 2 ? 0x1f2125 : 0xe0b021), 0.2, 0.05, 0.012, -0.95 + i * 0.2, 0.18, 0.356); // hazard stripe
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 14), steel);
    wheel.position.set(-0.78, 0.95, 0.39);
    root.add(wheel);
    box(steel, 0.32, 0.025, 0.025, -0.78, 0.95, 0.39);
    box(dark, 0.06, 0.5, 0.06, 0.96, 0.7, 0.42); // control post
    box(beige, 0.26, 0.2, 0.14, 0.96, 1.03, 0.42);
    for (const x of [0.89, 0.95]) box(std(x < 0.9 ? 0x2f8f4e : 0xb83227), 0.04, 0.04, 0.03, x, 1.0, 0.5);
    box(lamp, 0.08, 0.1, 0.08, 0.96, 1.18, 0.42).castShadow = false;
    bundles = pile(4, 5, 4, 0.78, 0.616, -0.05, 0.14, 0.04, 0.1);
    sheet = box(paper, 0.2, 0.006, 0.42, 0.3, 0.69, -0.05);
    feed = { axis: 'x', from: 0.16, to: 0.5 };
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
    for (const r of rollers) r.rotation[r.userData.axis as 'x' | 'z'] = turn * Math.PI * 2;
    const color = placed && printer ? LIGHT[printer.status] : 0x3a3d42;
    lamp.color.setHex(color).multiplyScalar(0.5);
    lamp.emissive.setHex(placed ? color : 0);
    lamp.emissiveIntensity = 0.75;
  };
  sync(undefined, false);
  return { root, sync };
}
