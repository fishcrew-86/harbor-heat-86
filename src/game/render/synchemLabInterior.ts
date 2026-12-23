import * as THREE from 'three';
import { createInteriorKit } from './interiorKit';

/** SynChem Research Lab dressing, in the building's local metres (solid props: data/synchemLab.ts; moving parts: labStationFx.ts). */
const UP = 4.5;
const N = Math.PI;
const E = Math.PI / 2;

export function dressSynchemLab(group: THREE.Group): void {
  const { std, glow, box, cyl, light, paint, face, sign } = createInteriorKit(group);
  const white = std(0xe9ece7, 0.8);
  const teal = std(0x2f8f92, 0.6);
  const orange = std(0xd9772f, 0.6);
  const steel = std(0x9aa5a9, 0.35, 0.55);
  const dark = std(0x262c30, 0.55, 0.2);
  const black = std(0x15181a, 0.6);
  const cream = std(0xd8ceb2, 0.75);
  const wood = std(0x6b4a34, 0.65);
  const paper = std(0xf3f0e6, 0.9);
  const yellow = std(0xe0b429, 0.6);
  const red = std(0xb33a2c, 0.6);
  const green = std(0x4d6b45, 0.95);
  const books = [std(0x8a3b2e, 0.9), std(0x2f5f7a, 0.9), std(0xc9a24a, 0.9), std(0x4a6b4e, 0.9), std(0xd8d2c0, 0.9)];
  const liquids = [0x2fb6a8, 0xe08a2e, 0xb8483a, 0xd9c84a, 0x4a8fd0].map((c) => glow(c, c, 0.12, 0.25));
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe6e6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.24, depthWrite: false });
  const tube = glow(0xf6faff, 0xe8f2ff, 0.75, 0.9);
  const lampRed = glow(0xff5a48, 0xff2a1a, 0.9, 1.8);
  const lampGreen = glow(0x58d68a, 0x2fd070, 0.8, 1.6);
  const amber = glow(0xffc45a, 0xffa020, 0.8, 1.6);
  const COOL = { bg: '#0f4a50', fg: '#ffffff', trim: '#f2b84b' };
  const PLAIN = { bg: '#e9ece7', fg: '#1f4d52', trim: '#2f8f92' };
  const WARN = { bg: '#e0b429', fg: '#1c1c1c', trim: '#1c1c1c' };

  /* ---------------- floors: vinyl tile, a different tone per zone, hazard lines ---------------- */
  const tileFloor = (x0: number, x1: number, z0: number, z1: number, a: string, b: string, y = 0.07) => {
    const map = paint((ctx) => {
      ctx.fillStyle = a;
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = b;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillRect(64, 64, 64, 64);
      ctx.strokeStyle = 'rgba(50,60,60,0.3)';
      ctx.lineWidth = 1.5;
      for (const x of [0, 64]) for (const z of [0, 64]) ctx.strokeRect(x, z, 64, 64);
    }, 128, 128);
    if (!map) return;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set((x1 - x0) / 1.6, (z1 - z0) / 1.6);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.receiveShadow = true;
    group.add(m);
  };
  tileFloor(-12.64, -5.15, -4.85, 4.85, '#b9b19c', '#a99f88');
  tileFloor(-12.64, -5.15, -11.64, -5.15, '#c3d2cf', '#a9bfbd');
  tileFloor(-12.64, -5.15, 5.15, 11.64, '#a08f74', '#94836a');
  tileFloor(-4.85, 12.64, -4.25, 2.85, '#dfe3dd', '#cbd5d1');
  tileFloor(-4.85, 5.25, -11.64, -4.25, '#dfe3dd', '#cbd5d1');
  tileFloor(5.75, 12.64, -11.64, -4.75, '#8f999b', '#858f92');
  tileFloor(-12.64, -5.05, -11.64, -3.15, '#7d8886', '#747f7d', UP + 0.012);
  box(std(0x6b3a34, 0.98), 7.4, 0.015, 14.4, -8.85, UP + 0.012, 4.4); // the director's carpet
  for (const [x, z, w, d] of [[5.0, -8, 0.14, 2.6], [1, 3.6, 2.4, 0.14], [-5.6, -8.3, 0.14, 2.4], [11.6, 7, 0.16, 4.4]]) box(yellow, w, 0.012, d, x, 0.075, z);
  for (const x of [-2.4, 4.6]) for (const s of [-1, 1]) {
    box(yellow, 3, 0.012, 0.12, x, 0.07, 6.3 + s * 1.5);
    box(yellow, 0.12, 0.012, 3, x + s * 1.5, 0.07, 6.3);
  }

  /* ---------------- wall bands, door heads ---------------- */
  const band = (w: number, d: number, x: number, z: number, y = 1.15) => box(teal, w, 0.14, d, x, y, z);
  band(0.02, 9.6, -12.63, 0).visible = false; // the front door sits here
  for (const [w, d, x, z] of [[7.3, 0.02, -8.9, -4.84], [0.02, 9.6, -5.16, 0], [17.4, 0.02, 3.9, -11.63], [0.02, 5.4, -4.84, 0], [4.6, 0.02, -2.5, 2.84], [10.4, 0.02, 7.4, 2.84]] as const) band(w, d, x, z);
  /** Fills the wall over an opening: `y` is the opening's height, `top` the ceiling */
  const head = (mat: THREE.Material, w: number, d: number, x: number, z: number, y: number, top = 4.26) => box(mat, w, top - y, d, x, (y + top) / 2, z);
  const wall = std(0xd3d8d4, 0.82, 0.12);
  head(wall, 0.3, 2.2, -5, -8.3, 2.6);
  head(wall, 0.3, 2, -5, 7.5, 2.6);
  head(wall, 2.2, 0.3, -9, -5, 2.6);
  head(wall, 1.8, 0.3, -11.1, 5, 2.6);
  head(wall, 2.2, 0.3, 1, 3, 2.6);
  head(std(0x7d878c, 0.82, 0.12), 0.5, 2.4, 5.5, -8, 2.8, 3.41);
  box(wall, 2, 1.9, 0.3, -7.4, UP + 3.21, -3);
  for (const [x, z, w, d] of [[-9, -5, 2.2, 0], [-11.1, 5, 1.8, 0], [-5, 7.5, 2, 1]]) { // plain door frames
    for (const s of [-1, 1]) box(steel, d ? 0.36 : 0.08, 2.6, d ? 0.08 : 0.36, x + (d ? 0 : s * (w / 2 - 0.04)), 1.3, z + (d ? s * (w / 2 - 0.04) : 0));
    box(steel, d ? 0.36 : w, 0.08, d ? w : 0.36, x, 2.56, z);
  }

  /* ---------------- ceilings and lights ---------------- */
  const fitting = (x: number, y: number, z: number, w = 2.4, along: 'x' | 'z' = 'x') => {
    const [a, b] = along === 'x' ? [w, 0.4] : [0.4, w];
    box(steel, a, 0.07, b, x, y, z);
    for (const s of [-0.1, 0.1]) box(tube, along === 'x' ? w - 0.15 : 0.08, 0.05, along === 'x' ? 0.08 : w - 0.15, x + (along === 'x' ? 0 : s), y - 0.05, z + (along === 'x' ? s : 0));
  };
  for (const [x, z] of [[-10.5, -2.4], [-7, -2.4], [-10.5, 2], [-9, -8.2], [-9, 7.5], [-9, 10]]) fitting(x, 4.2, z, 1.9);
  for (const [x, z] of [[-9.6, -6], [-9.4, 0.5], [-9.4, 5], [-9.4, 9.4]]) fitting(x, 8.58, z, 2);
  // the wet lab's lights hang from the roof on rods
  for (const [x, z] of [[-2.2, -9], [2.4, -9], [-2.2, -5], [2.4, -4.6], [-2.4, 0.4], [3.8, 0.4], [9, -1.4]]) {
    fitting(x, 4.6, z, 2.6);
    for (const s of [-1, 1]) cyl(dark, 0.02, 4.0, x + s * 1.1, 6.62, z, 'y', 6);
  }
  for (const x of [-1, 5, 10.6]) { // high-bay lamps over the reactors
    cyl(dark, 0.03, 1.6, x, 7.85, 7.6, 'y', 6);
    cyl(teal, 0.42, 0.34, x, 6.95, 7.6, 'y', 14);
    cyl(tube, 0.36, 0.05, x, 6.76, 7.6, 'y', 14);
  }
  for (const z of [-10, -6.4]) fitting(9.2, 3.36, z, 3);
  const LAB = 0xeef6ff;
  light(0xfff0d6, 10, 11, -9, 3.4, 0);
  light(LAB, 8, 9, -9, 3.4, -8.2);
  light(0xffe8c4, 8, 9, -9, 3.4, 8.4);
  light(LAB, 14, 14, 0, 4.2, -8);
  light(LAB, 14, 14, 0, 4.2, -1);
  light(LAB, 13, 13, 8.8, 4.2, -0.8);
  light(0xbfe8ff, 9, 9, 9.2, 2.7, -8);
  light(0xffeccc, 18, 16, 0.5, 6.2, 7.4);
  light(0xffeccc, 14, 14, 9.6, 6.2, 7.4);
  light(0xbfd8e8, 7, 9, -8.6, 7.6, -7.4);
  light(0xffdfae, 11, 12, -8.8, 7.4, 4.6);

  /* ---------------- lobby ---------------- */
  sign('SYNCHEM', 'BETTER CHEMISTRY  ·  BETTER MORNINGS', 4.6, 1.1, -5.19, 2.7, 1.6, -E, COOL, steel);
  box(cream, 1.05, 0.06, 4.8, -7.4, 1.13, 1.6);
  for (let i = 0; i < 6; i++) box(teal, 0.03, 0.8, 0.64, -7.87, 0.55, -0.3 + i * 0.76);
  box(paper, 0.44, 0.03, 0.34, -7.55, 1.18, 0); // the visitor log and its pen
  box(dark, 0.02, 0.02, 0.36, -7.55, 1.2, 0);
  cyl(books[1], 0.012, 0.18, -7.36, 1.19, 0.28, 'z', 6);
  box(red, 0.28, 0.1, 0.24, -7.3, 1.21, 0.95); // telephone
  box(red, 0.08, 0.07, 0.28, -7.3, 1.29, 0.95);
  box(cream, 0.42, 0.36, 0.42, -7.25, 1.36, 1.9); // a beige terminal
  box(lampGreen, 0.02, 0.24, 0.3, -7.03, 1.38, 1.9);
  box(wood, 0.06, 0.22, 0.6, -7.88, 0.86, 3.2); // the drawer
  box(steel, 0.05, 0.03, 0.22, -7.93, 0.88, 3.2);
  box(teal, 2.6, 0.5, 0.08, -8, 0.72, 4.8).rotation.x = 0.1;
  box(glass, 0.8, 0.5, 1.6, -12.15, 1.15, 3.1); // a product case
  for (let i = 0; i < 3; i++) {
    cyl(liquids[i], 0.09, 0.26, -12.15, 1.03, 2.6 + i * 0.5, 'y', 10);
    cyl(white, 0.04, 0.08, -12.15, 1.2, 2.6 + i * 0.5, 'y', 8);
  }
  const poster = (title: string, lines: string[], colour: string, x: number, y: number, z: number, yaw: number, w = 1, h = 1.3) => face((ctx, cw, ch) => {
    ctx.fillStyle = '#f4f0e2';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, cw, ch * 0.24);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 66px Arial';
    ctx.fillText(title, cw / 2, ch * 0.16, cw - 40);
    ctx.fillStyle = '#26343a';
    ctx.font = 'bold 44px Arial';
    lines.forEach((l, i) => ctx.fillText(l, cw / 2, ch * (0.4 + i * 0.14), cw - 50));
  }, w, h, x, y, z, yaw);
  poster('OUR PROMISE', ['CLEANER', 'FASTER', 'MOSTLY SAFE'], '#1f7378', -6.4, 2.2, -4.83, 0);
  poster('1986', ['BIGGEST YEAR', 'FOR SOLVENTS', 'YET'], '#c2612a', -11.6, 2.4, -4.83, 0);
  sign('STAFF ONLY', 'BADGE BEYOND THIS POINT', 2, 0.42, -9, 2.95, -4.8, 0, WARN, dark);
  sign('RECORDS', '', 1.5, 0.34, -11.1, 2.9, 4.8, N, PLAIN, steel);

  /* ---------------- gowning ---------------- */
  for (let i = 0; i < 7; i++) { // locker doors
    const z = -10.4 + i * 0.66;
    box(i % 3 === 1 ? orange : teal, 0.03, 1.84, 0.6, -12.0, 1.02, z);
    box(dark, 0.02, 0.03, 0.34, -11.98, 1.7, z);
    box(dark, 0.02, 0.03, 0.34, -11.98, 1.6, z);
    box(steel, 0.04, 0.16, 0.04, -11.97, 1.05, z + 0.22);
  }
  box(steel, 0.08, 0.08, 2, -5.24, 2.0, -6.2); // hooded suits on a rail
  for (const [i, z] of [-6.95, -6.35, -5.7].entries()) {
    const suit = i === 1 ? orange : yellow;
    box(suit, 0.24, 0.85, 0.44, -5.36, 1.42, z);
    for (const s of [-1, 1]) {
      box(suit, 0.18, 0.7, 0.17, -5.36, 0.66, z + s * 0.12);
      box(suit, 0.15, 0.7, 0.13, -5.36, 1.44, z + s * 0.27);
      box(black, 0.26, 0.16, 0.16, -5.4, 0.15, z + s * 0.12);
    }
    cyl(suit, 0.17, 0.32, -5.36, 1.98, z, 'y', 10);
    box(black, 0.04, 0.14, 0.22, -5.54, 1.99, z);
  }
  sign('AIRLOCK', 'GOWN  ·  GLOVES  ·  GOGGLES', 2.2, 0.5, -5.18, 3.15, -8.3, -E, COOL, steel);
  poster('GOWN UP', ['HOOD', 'GLOVES', 'BOOTS', 'NO LUNCH'], '#1f7378', -11, 2.4, -5.17, N);

  /* ---------------- records ---------------- */
  for (let i = 0; i < 7; i++) for (const y of [0.4, 0.86, 1.3]) {
    box(steel, 0.02, 0.4, 0.58, -11.96, y - 0.06, 6.92 + i * 0.62);
    box(dark, 0.03, 0.04, 0.18, -11.94, y + 0.02, 6.92 + i * 0.62);
  }
  box(orange, 0.36, 0.03, 0.46, -12.2, 1.53, 8.8); // the open file
  box(paper, 0.32, 0.03, 0.42, -12.2, 1.55, 8.8);
  for (let i = 0; i < 5; i++) box(books[i], 0.34, 0.05 + i * 0.01, 0.26, -8.6 + (i % 3) * 0.5, 0.84 + (i > 2 ? 0.06 : 0), 9.3 + (i % 2) * 0.3).rotation.y = i * 0.4;
  box(dark, 0.36, 0.46, 0.36, -8.8, 1.2, 11.3); // coffee machine
  box(orange, 0.38, 0.06, 0.38, -8.8, 1.45, 11.3);
  for (let i = 0; i < 4; i++) cyl(i % 2 ? white : orange, 0.045, 0.1, -8 + i * 0.16, 1, 11.2, 'y', 8);
  box(cream, 0.6, 0.4, 0.45, -6.9, 1.15, 11.25);
  sign('RECORDS', 'SHRED EVERYTHING BY FRIDAY', 2.6, 0.6, -8, 2.6, 11.6, N, PLAIN, steel);

  /* ---------------- wet lab ---------------- */
  const flask = (x: number, y: number, z: number, i: number, s = 1) => {
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s, 0.2 * s, 10), liquids[i % 5]);
    body.position.set(x, y + 0.1 * s, z);
    group.add(body);
    cyl(glass, 0.035 * s, 0.14 * s, x, y + 0.23 * s, z, 'y', 8);
  };
  const beaker = (x: number, y: number, z: number, i: number) => {
    cyl(glass, 0.075, 0.18, x, y + 0.09, z, 'y', 10);
    cyl(liquids[i % 5], 0.065, 0.09, x, y + 0.05, z, 'y', 10);
  };
  const tubes = (x: number, y: number, z: number) => {
    box(wood, 0.42, 0.04, 0.12, x, y + 0.13, z);
    box(wood, 0.42, 0.03, 0.12, x, y + 0.02, z);
    for (let i = 0; i < 6; i++) cyl(liquids[i % 5], 0.018, 0.17, x - 0.16 + i * 0.065, y + 0.13, z, 'y', 6);
  };
  const stool = (x: number, z: number) => {
    cyl(orange, 0.2, 0.06, x, 0.66, z, 'y', 14);
    cyl(steel, 0.03, 0.6, x, 0.35, z, 'y', 8);
    cyl(steel, 0.2, 0.03, x, 0.09, z, 'y', 14);
  };
  const benchTop = (x: number, z: number, w: number, d: number) => {
    box(black, w + 0.1, 0.05, d + 0.1, x, 0.975, z);
    const n = Math.round(w / 0.6);
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const cx = x - w / 2 + (i + 0.5) * (w / n);
      box(white, w / n - 0.05, 0.62, 0.02, cx, 0.42, z + s * (d / 2 + 0.005));
      box(steel, 0.16, 0.025, 0.03, cx, 0.66, z + s * (d / 2 + 0.025));
    }
  };
  const shelf = (x: number, z: number, w: number) => { // a two-tier reagent shelf down the bench's middle
    for (const s of [-1, 1]) box(steel, 0.04, 0.75, 0.2, x + s * (w / 2), 1.37, z);
    for (const y of [1.36, 1.72]) {
      box(steel, w, 0.03, 0.22, x, y, z);
      for (let i = 0; i < Math.floor(w / 0.2); i++) {
        const bx = x - w / 2 + 0.14 + i * 0.2;
        cyl((i * 3 + Math.round(y)) % 4 ? liquids[(i + Math.round(y * 3)) % 5] : cream, 0.05, 0.14 + (i % 3) * 0.03, bx, y + 0.1, z, 'y', 8);
      }
    }
  };
  benchTop(-3.2, -3.1, 2, 1.2);
  // the microscope
  box(dark, 0.22, 0.04, 0.3, -3.6, 1.02, -3.1);
  box(cream, 0.07, 0.36, 0.08, -3.6, 1.2, -3.22);
  box(dark, 0.2, 0.03, 0.2, -3.6, 1.15, -3.08);
  cyl(cream, 0.045, 0.3, -3.6, 1.4, -3.08, 'y', 10).rotation.x = 0.35;
  cyl(dark, 0.03, 0.08, -3.6, 1.55, -3.02, 'y', 8).rotation.x = 0.35;
  tubes(-2.7, 1, -3.4);
  box(paper, 0.3, 0.02, 0.4, -2.7, 1.01, -2.85).rotation.y = 0.2;
  benchTop(3.6, -2.6, 2.2, 1.2);
  shelf(4.25, -2.6, 0.8);
  flask(2.9, 1, -2.9, 0);
  beaker(3.0, 1, -2.3, 2);
  benchTop(-2.9, 1, 2.6, 1.1);
  shelf(-3.8, 1, 0.7);
  tubes(-2, 1, 1.2);
  benchTop(4.6, 0.8, 2.8, 1.1);
  shelf(4.6, 0.8, 2.4);
  for (let i = 0; i < 4; i++) (i % 2 ? flask : beaker)(3.6 + i * 0.6, 1, 0.45, i);
  for (let i = 0; i < 4; i++) (i % 2 ? beaker : flask)(3.7 + i * 0.6, 1, 1.15, i + 2);
  benchTop(8.9, 0.7, 2.4, 1.1);
  for (const [x, z] of [[-3.2, -2.0], [2.9, -1.6], [-2.5, 2.0], [4.2, 1.8], [5.4, -0.2], [9.6, 1.7]]) stool(x, z);
  // fume hoods: a steel hood on the bench, with a sash and a light inside
  for (let i = 0; i < 3; i++) {
    const x = -2.9 + i * 2.35;
    for (const s of [-1, 1]) box(steel, 0.08, 1.5, 0.95, x + s * 1.08, 1.75, -11.1);
    box(steel, 2.24, 0.5, 0.95, x, 2.75, -11.1);
    box(white, 2.1, 1.5, 0.04, x, 1.75, -11.55);
    box(tube, 1.6, 0.05, 0.12, x, 2.47, -10.95);
    box(glass, 2.08, 0.62, 0.03, x, 2.15, -10.66);
    box(steel, 2.08, 0.05, 0.06, x, 1.83, -10.66);
    cyl(steel, 0.2, 5.6, x, 5.8, -11.2, 'y', 12);
    box(i ? lampGreen : amber, 0.08, 0.08, 0.02, x + 0.9, 2.8, -10.61);
    if (i) for (let k = 0; k < 4; k++) (k % 2 ? flask : beaker)(x - 0.6 + k * 0.4, 0.98, -11.1, k + i);
  }
  box(black, 7.7, 0.05, 1.1, -0.6, 0.975, -11.1);
  for (let i = 0; i < 11; i++) box(white, 0.64, 0.7, 0.02, -4.05 + i * 0.69, 0.45, -10.565);
  // the emergency shower, its sign and tray
  cyl(steel, 0.03, 2.5, 4.9, 1.3, -11.3, 'y', 8);
  cyl(steel, 0.03, 0.55, 4.65, 2.5, -11.3, 'x', 8);
  cyl(yellow, 0.17, 0.08, 4.4, 2.46, -11.2, 'y', 14);
  box(yellow, 0.95, 0.03, 0.95, 4.4, 0.085, -11.1);
  box(red, 0.16, 0.04, 0.16, 4.72, 1.55, -11.25);
  cyl(steel, 0.01, 0.9, 4.72, 2.0, -11.25, 'y', 6);
  sign('SHOWER', 'EMERGENCY USE', 1.1, 0.4, 4.5, 3.1, -11.6, 0, { bg: '#2f7d4f', fg: '#ffffff', trim: '#ffffff' }, steel);
  // freezers: insulated lids, a glass dome over each sample
  // matte, because polished steel and glass here threw the ceiling lights back at the player as a white flare
  const lid = std(0x9aa5a9, 0.85, 0.1);
  const dome = new THREE.MeshStandardMaterial({ color: 0xcfe6e6, roughness: 0.7, transparent: true, opacity: 0.2, depthWrite: false });
  for (const x of [7, 9]) {
    box(lid, 1.7, 0.05, 0.84, x, 1.02, -3.85);
    box(dome, 0.7, 0.36, 0.5, x, 1.22, -3.85);
    box(lid, 0.72, 0.03, 0.52, x, 1.41, -3.85);
    box(lampGreen, 0.14, 0.06, 0.02, x - 0.55, 0.8, -3.44);
  }
  face((ctx, w, h) => {
    ctx.fillStyle = '#e4e8e6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2f6f9a';
    ctx.font = 'bold 70px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SAMPLES  −40°', w / 2, h * 0.68, w - 30);
  }, 2, 0.36, 8, 0.45, -3.435, 0);
  // the computer: tape drives with their reels, a console with a green screen
  for (let i = 0; i < 3; i++) {
    const z = -3.5 + i * 1.12;
    box(cream, 0.04, 1.8, 1.0, 11.66, 1.02, z);
    box(black, 0.02, 0.86, 0.84, 11.63, 1.42, z);
    for (const s of [-1, 1]) {
      cyl(steel, 0.18, 0.03, 11.61, 1.56, z + s * 0.2, 'x', 18);
      cyl(orange, 0.06, 0.05, 11.6, 1.56, z + s * 0.2, 'x', 10);
    }
    for (let k = 0; k < 5; k++) box([lampRed, lampGreen, amber][(k + i) % 3], 0.02, 0.05, 0.07, 11.62, 0.86, z - 0.28 + k * 0.14);
  }
  box(cream, 0.5, 0.46, 0.62, 12.25, 1.05, 1);
  face((ctx, w, h) => {
    ctx.fillStyle = '#04140a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#5cf08a';
    ctx.font = 'bold 40px monospace';
    ['SYNCHEM STOCK 2.1', '> CASES', '> BATCH 86-C', '> READY_'].forEach((l, i) => ctx.fillText(l, 30, 70 + i * 74));
  }, 0.52, 0.36, 11.99, 1.07, 1, -E, true);
  box(cream, 0.3, 0.05, 0.6, 11.85, 0.83, 1);
  box(paper, 0.4, 0.12, 0.4, 12.2, 0.88, 1.75);
  sign('VAULT', 'AUTHORISED PERSONNEL ONLY', 2.2, 0.5, 5.2, 3.12, -8, -E, WARN, dark);
  sign('WET LAB', 'NO FOOD  ·  NO FLAMES  ·  NO QUESTIONS', 3.6, 0.7, -2.4, 3.4, 2.8, N, PLAIN, steel);
  box(dark, 0.14, 0.5, 0.36, 5.2, 1.35, -6.2); // the vault panel
  box(lampRed, 0.03, 0.08, 0.2, 5.12, 1.5, -6.2);
  for (let i = 0; i < 9; i++) box(steel, 0.02, 0.05, 0.06, 5.12, 1.36 - Math.floor(i / 3) * 0.08, -6.29 + (i % 3) * 0.09);
  for (const [x, z] of [[-4.5, -5.6], [12.2, 2.2]]) { // fire extinguishers
    cyl(red, 0.09, 0.45, x, 0.9, z, 'y', 10);
    cyl(black, 0.03, 0.1, x, 1.17, z, 'y', 8);
  }

  /* ---------------- the vault ---------------- */
  for (const [z, s] of [[-11.25, 1], [-5.12, -1]] as const) for (const y of [0.35, 1.1, 1.75]) {
    box(steel, 5.4, 0.04, 0.72, 9.2, y, z);
    for (let i = 0; i < 8; i++) {
      const x = 6.8 + i * 0.68;
      if (y === 1.1 && (Math.abs(x - 8.52) < 0.5 || Math.abs(x - 9.88) < 0.5)) continue; // clear round the sample cases
      const drum = (i + Math.round(y * 2)) % 3;
      if (drum) box(drum === 1 ? white : dark, 0.44, 0.3, 0.42, x, y + 0.17, z - s * 0.04);
      else for (const o of [-0.12, 0.12]) cyl(liquids[(i + Math.round(y)) % 5], 0.09, 0.28, x + o, y + 0.16, z, 'y', 10);
    }
  }
  cyl(steel, 0.5, 0.9, 9.6, 1.05, -8, 'y', 20); // the cryo dewar
  cyl(dark, 0.3, 0.12, 9.6, 1.55, -8, 'y', 16);
  cyl(liquids[0], 0.52, 0.06, 9.6, 1.1, -8, 'y', 20);
  for (const a of [0, 2.1, 4.2]) cyl(steel, 0.025, 1.6, 9.6 + Math.cos(a) * 0.3, 2.35, -8 + Math.sin(a) * 0.3, 'y', 6);
  box(std(0x6c767a, 0.7, 0.3), 6.9, 0.04, 6.9, 9.2, 3.39, -8.2);

  /* ---------------- reactor hall ---------------- */
  for (const [i, x] of [-2.4, 4.6].entries()) {
    cyl(steel, 1.22, 3.2, x, 1.95, 6.3, 'y', 28);
    for (const y of [0.9, 2.1, 3.3]) cyl(teal, 1.25, 0.1, x, y, 6.3, 'y', 28);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.22, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel);
    cap.scale.y = 0.45;
    cap.position.set(x, 3.55, 6.3);
    group.add(cap);
    cyl(orange, 0.32, 0.6, x, 4.3, 6.3, 'y', 14); // the agitator motor
    cyl(dark, 0.3, 0.08, x, 1.7, 5.07, 'z', 18); // porthole
    cyl(liquids[i ? 1 : 0], 0.23, 0.1, x, 1.7, 5.06, 'z', 18);
    sign(`R-${i + 1}`, '', 0.6, 0.34, x, 2.55, 5.02, N, WARN, dark);
    cyl(steel, 0.09, 4.6, x + 0.7, 5.9, 6.3, 'y', 10);
  }
  cyl(steel, 0.09, 8.2, 2, 8.2, 6.3, 'x', 10); // overhead pipework
  for (const [y, m] of [[3.4, orange], [3.65, teal], [3.9, steel]] as const) cyl(m, 0.07, 17.3, 3.9, y, 3.25, 'x', 8);
  box(cream, 1.2, 0.7, 0.04, 1.1, 0.9, 6.33); // the agitator panel
  for (let i = 0; i < 3; i++) cyl(white, 0.11, 0.04, 0.75 + i * 0.35, 1.08, 6.3, 'z', 14);
  for (let i = 0; i < 4; i++) cyl(i ? dark : red, 0.05, 0.06, 0.72 + i * 0.25, 0.78, 6.29, 'z', 10);
  for (const [dx, dz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) {
    const m = dx > 0 === dz > 0 ? orange : teal;
    cyl(m, 0.29, 0.86, 11.85 + dx, 0.64, 10.9 + dz, 'y', 16);
    for (const y of [0.38, 0.88]) cyl(dark, 0.3, 0.03, 11.85 + dx, y, 10.9 + dz, 'y', 16);
  }
  for (const y of [0.4, 0.8]) box(paper, 1.22, 0.05, 1.52, 11.9, y, 4);
  sign('LOADING DOCK', 'SIGN FOR EVERYTHING', 3, 0.6, 12.6, 4.15, 7, -E, WARN, dark);
  sign('LAB', 'BADGE REQUIRED', 1.6, 0.42, 1, 2.9, 3.2, 0, PLAIN, steel);

  /* ---------------- upstairs: control room ---------------- */
  for (let i = 0; i < 6; i++) box(dark, 0.06, 2.92, 0.06, -4.95, UP + 2.45, -11.4 + i * 2.68); // the glazed wall over the lab
  box(dark, 0.08, 0.08, 13.6, -4.95, UP + 3.9, -4.82);
  box(glass, 0.03, 2.86, 13.5, -4.95, UP + 2.44, -4.82);
  box(wall, 0.2, 0.3, 13.64, -4.95, UP + 4.05, -4.82);
  box(cream, 0.5, 0.05, 4.3, -5.72, UP + 0.93, -8);
  for (let i = 0; i < 18; i++) box([lampGreen, amber, lampRed, white][(i * 5) % 4], 0.07, 0.04, 0.07, -5.86 + (i % 2) * 0.14, UP + 0.97, -9.9 + Math.floor(i / 2) * 0.24 + (i > 9 ? 1.4 : 0));
  for (let i = 0; i < 4; i++) { // equipment racks
    const z = -10.1 + i * 1.25;
    box(dark, 0.03, 1.95, 1.1, -11.95, UP + 1.05, z);
    for (let y = 0; y < 6; y++) {
      box(y % 2 ? steel : cream, 0.03, 0.2, 0.98, -11.93, UP + 0.35 + y * 0.3, z);
      for (let k = 0; k < 4; k++) box([lampGreen, amber, lampRed][(k + y + i) % 3], 0.02, 0.04, 0.05, -11.9, UP + 0.36 + y * 0.3, z - 0.35 + k * 0.12);
    }
  }
  const chair = (x: number, y: number, z: number, m: THREE.Material, back: number) => {
    box(m, 0.52, 0.09, 0.52, x, y + 0.48, z);
    box(m, 0.08, 0.6, 0.52, x + back * 0.26, y + 0.82, z);
    cyl(steel, 0.035, 0.42, x, y + 0.25, z, 'y', 8);
    for (const a of [0, 1.05, -1.05]) box(dark, 0.55, 0.04, 0.06, x, y + 0.06, z).rotation.y = a;
  };
  chair(-6.8, UP, -10.4, dark, -1);
  sign('CONTROL', 'CAMERAS  ·  DOORS', 1.8, 0.45, -10.5, UP + 2.7, -3.19, N, PLAIN, steel);

  /* ---------------- upstairs: the director's office ---------------- */
  for (const y of [0.5, 1.0, 1.5, 2.0]) for (let i = 0; i < 24; i++) {
    if ((i * 7 + y * 10) % 9 === 0) continue;
    box(books[(i * 3 + y * 2) % 5 | 0], 0.22, 0.26 + (i % 3) * 0.04, 0.13, -12.0, UP + y - 0.18, 0.8 + i * 0.205);
  }
  box(green, 0.7, 0.02, 1.3, -9.6, UP + 0.81, 3.4); // blotter, lamp, a globe, papers
  cyl(yellow, 0.1, 0.03, -9.8, UP + 0.82, 2.5, 'y', 12);
  cyl(yellow, 0.015, 0.4, -9.8, UP + 1.02, 2.5, 'y', 6);
  box(amber, 0.16, 0.1, 0.4, -9.8, UP + 1.26, 2.5);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), books[1]);
  globe.position.set(-9.7, UP + 1.03, 4.35);
  group.add(globe);
  cyl(wood, 0.09, 0.06, -9.7, UP + 0.83, 4.35, 'y', 10);
  box(paper, 0.3, 0.03, 0.22, -9.4, UP + 0.83, 3.2).rotation.y = 0.2;
  chair(-10.8, UP, 3.4, books[0], -1);
  for (const [x, z, b] of [[-10.3, 7.4, -1], [-8.5, 7.4, 1], [-10.3, 9.4, -1], [-8.5, 9.4, 1]] as const) chair(x, UP, z, teal, b);
  box(paper, 0.8, 0.02, 0.55, -9.4, UP + 0.78, 8.4);
  sign('DIRECTOR', 'DR. L. VOSS', 1.6, 0.42, -9.6, UP + 2.7, -2.8, 0, PLAIN, wood);
  face((ctx, w, h) => { // a sales chart on the south wall
    ctx.fillStyle = '#f6f2e4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f4d52';
    ctx.font = 'bold 40px Arial';
    ctx.fillText('LEGITIMATE SALES', 28, 52);
    ctx.strokeStyle = '#b33a2c';
    ctx.lineWidth = 9;
    ctx.beginPath();
    [90, 120, 150, 210, 240, 262].forEach((y, i) => (i ? ctx.lineTo(50 + i * 80, y) : ctx.moveTo(50, y)));
    ctx.stroke();
  }, 2.6, 1.5, -9.4, UP + 2, 11.62, N);
  for (const z of [0.2, 10.9]) { // potted plants
    cyl(orange, 0.22, 0.4, -12.1, UP + 0.22, z, 'y', 12);
    for (let i = 0; i < 4; i++) box(green, 0.08, 0.8, 0.22, -12.1 + Math.cos(i * 1.6) * 0.12, UP + 0.8, z + Math.sin(i * 1.6) * 0.12).rotation.set(Math.sin(i * 1.6) * 0.4, i, Math.cos(i * 1.6) * -0.4);
  }

  /* ---------------- outside ---------------- */
  const trim = glow(0x2fb5a6, 0x2fd6c2, 0.12, 2.6); // the roofline, lit after dark
  for (const s of [-1, 1]) {
    box(trim, 0.1, 0.12, 24.3, s * 13.13, 8.62, 0);
    box(trim, 26.3, 0.12, 0.1, 0, 8.62, s * 12.13);
  }
  const litPane = glow(0x6f97ab, 0xffdca0, 0, 0.5); // someone is working late
  box(teal, 0.12, 0.5, 24.2, -13.05, 8.3, 0);
  box(teal, 0.12, 0.5, 24.2, 13.05, 8.3, 0);
  box(teal, 26.2, 0.5, 0.12, 0, 8.3, -12.05);
  box(teal, 26.2, 0.5, 0.12, 0, 8.3, 12.05);
  sign('SYNCHEM', 'RESEARCH LABORATORIES', 7.6, 1.6, -13.1, 6.4, 0, -E, COOL, steel);
  sign('SYNCHEM', 'RESEARCH LABORATORIES', 12.4, 2.6, 13.1, 6.3, -4.6, E, COOL, steel);
  for (const s of [-1, 1]) { // a lit tube round the street sign
    box(trim, 0.1, 0.1, 12.8, 13.12, 6.3 + s * 1.42, -4.6);
    box(trim, 0.1, 2.94, 0.1, 13.12, 6.3, -4.6 + s * 6.35);
  }
  sign('RECEIVING', 'RING FOR SERVICE', 3, 0.6, 13.1, 4.3, 7, E, WARN, dark);
  sign('STAFF', '', 1.4, 0.36, -9, 3.5, -12.08, N, PLAIN, steel);
  const windows = (x: number, y: number, z: number, yaw: number, w = 2.4) => {
    const side = Math.abs(Math.sin(yaw)) > 0.5;
    const s = side ? Math.sign(Math.sin(yaw)) : Math.sign(Math.cos(yaw));
    const put = (m: THREE.Material, len: number, h: number, t: number, a: number, dy: number, out: number) =>
      box(m, side ? t : len, h, side ? len : t, x + (side ? s * out : a), y + dy, z + (side ? a : s * out));
    put(dark, w + 0.16, 1.46, 0.06, 0, 0, 0.03);
    put(litPane, w, 1.3, 0.04, 0, 0, 0.06);
    for (const k of [-1, 0, 1]) put(steel, 0.05, 1.3, 0.05, (k * w) / 3 - (k ? 0 : 0), 0, 0.08);
    put(white, w + 0.4, 0.09, 0.2, 0, -0.76, 0.08);
  };
  for (const z of [-8.6, -4.6, 4.6, 8.6]) windows(-13, 2.2, z, -E);
  for (const z of [-8.6, 8.6]) windows(-13, 6.3, z, -E);
  for (const x of [-9, -5, -1, 3, 7]) windows(x, 6.3, 12, 0);
  for (const x of [-9, 7]) windows(x, 2.2, 12, 0);
  for (const z of [-8, -4]) windows(13, 2.4, z, E);
  for (const z of [5, 9]) windows(13, 6.4, z, E);
  box(teal, 1.6, 0.14, 5.4, -13.8, 3.5, 0); // the entrance canopy
  for (const s of [-1, 1]) cyl(steel, 0.05, 3.4, -14.4, 1.75, s * 2.5, 'y', 8);
  box(tube, 0.5, 0.05, 4.4, -13.7, 3.42, 0);
  light(0xeaf6ff, 7, 9, -14, 3, 0);
  light(0xffe6b8, 6, 9, 15.2, 2.6, 7);
  light(0xe4f4f2, 16, 15, 17, 4.6, -4); // washes the street front
  for (const x of [3.6, 6.4]) { // vents on the roof units
    cyl(dark, 0.45, 0.06, x, 9 + 1.54, 3, 'y', 16);
  }
}
