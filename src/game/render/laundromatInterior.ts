import * as THREE from 'three';
import { LAUNDROMAT_CEILING as CEIL } from '../data/laundromat';
import { face as wallFace } from './roomArt';
import { floorMap, FLOORS, mapToMetres, shadeMap, SHADES, type Shade } from './roomPatterns';
import { createShopArt, darker, hangAll } from './shopArt';
import { FILL } from './shopInteriorKit';

/** Name of every brick of cash on the office desk and in the safe: hidden once a Front Raid has seized the safe (#517) */
export const FRONT_SAFE_CASH = 'frontSafeCash';

/** Spin-Cycle Laundromat (#267) dressing, in the building's local metres (solid props: data/laundromat.ts). */
/** The two front windows, cut through the front wall: along the front (either way from the door) and up (#945) */
export const LAUNDROMAT_WINDOWS: [number, number, number, number][] = [[-7, -3, 1, 2.9], [3, 7, 1, 2.9]];

export function dressLaundromat(group: THREE.Group): void {
  const kit = createShopArt(group, FILL, false);
  const { std, glow, box, cyl, light, paint, face, sign, put } = kit;
  const cream = std(0xece4d0, 0.9);
  const teal = std(0x3f8f95, 0.55);
  const orange = std(0xd9772f, 0.6);
  const chrome = std(0xb9c2c6, 0.25, 0.7);
  const steel = std(0x707b80, 0.4, 0.5);
  const wallRail = std(0x9aa3a6, 0.75); // not shiny: a thin bright edge breaks up into white specks
  const dark = std(0x24292d, 0.5, 0.3);
  const enamel = std(0xe9ebe6, 0.4);
  const wood = std(0x6b4a34, 0.65);
  const paper = std(0xf3f0e6, 0.9);
  const cash = std(0x6d9a5a, 0.8);
  const canvasBag = std(0xb9a67e, 0.95);
  const glass = new THREE.MeshStandardMaterial({ color: 0x2c4550, roughness: 0.08, metalness: 0.5 });
  const tube = glow(0xf6faff, 0xe8f2ff, 0.7, 0.75);
  const neon = glow(0x7fd4ff, 0x38bdf8, 0.8, 2.4);
  const amber = glow(0xffc45a, 0xffa020, 0.7, 1.5);
  const green = glow(0x58d68a, 0x2fd070, 0.6, 1.3);
  const cloth = [std(0xb8433c, 0.95), std(0x3f6ea8, 0.95), std(0xe2c65a, 0.95), std(0xf0ede4, 0.95), std(0x6a8f5c, 0.95)];
  const COOL = { bg: '#12404a', fg: '#ffffff', trim: '#f2b84b' };
  const WARM = { bg: '#f3e7c6', fg: '#a5381f', trim: '#2f7f86' };

  /* ---------------- the room: tiled floor, two-tone walls, dropped ceiling ---------------- */
  const tiles = paint((ctx) => {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i === 0 || i === 3 ? '#d8d6c8' : '#7fa3a3';
      ctx.fillRect((i % 2) * 64, Math.floor(i / 2) * 64, 64, 64);
    }
    ctx.strokeStyle = 'rgba(60,70,70,0.45)';
    ctx.lineWidth = 2;
    for (const v of [0, 64]) { ctx.strokeRect(v, 0, 64, 64); ctx.strokeRect(v, 64, 64, 64); }
  }, 128, 128);
  if (tiles) {
    tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
    tiles.repeat.set(12.2 / 1.2, 14.4 / 1.2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 14.4), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(2.1, 0.07, 0);
    floor.receiveShadow = true;
    group.add(floor);
    kit.shell.add(floor);
  }
  // wall linings: teal tile below a steel rail, cream above (the east wall is split round the street door)
  const covered = (color: THREE.Material, shade: Shade) => {
    const own = (color as THREE.MeshStandardMaterial).clone();
    if (kit.ready) own.map = shadeMap(shade);
    return { own, size: SHADES[shade].size as [number, number] };
  };
  const [tiled, papered] = [covered(teal, 'tiles'), covered(cream, 'plaster')];
  const cover = ({ own, size }: typeof tiled, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = box(own, w, h, d, x, y, z) as THREE.Mesh;
    m.geometry = m.geometry.clone(); // laid out in metres from where it stands, so not shared
    mapToMetres([m], size);
    kit.shell.add(m);
  };
  const lining = (w: number, d: number, x: number, z: number) => {
    cover(tiled, w, 1.3, d, x, 0.65, z);
    cover(papered, w, CEIL - 1.3, d, x, 1.3 + (CEIL - 1.3) / 2, z);
    if (!kit.ready) box(wallRail, w + 0.03, 0.06, d + 0.03, x, 1.3, z);
  };
  lining(16.4, 0.06, 0, -7.17);
  lining(16.4, 0.06, 0, 7.17);
  lining(0.06, 14.4, -8.17, 0);
  // either side of the door, round the window: under it, over it, and the strips beside it
  for (const s of [-1, 1]) {
    cover(tiled, 0.06, 1, 4.8, 8.17, 0.5, s * 4.8);
    cover(papered, 0.06, CEIL - 2.9, 4.8, 8.17, (CEIL + 2.9) / 2, s * 4.8);
    for (const [z0, z1] of [[2.4, 3], [7, 7.2]]) {
      cover(tiled, 0.06, 0.3, z1 - z0, 8.17, 1.15, s * (z0 + z1) / 2);
      cover(papered, 0.06, 1.6, z1 - z0, 8.17, 2.1, s * (z0 + z1) / 2);
    }
    if (!kit.ready) for (const [z0, z1] of [[2.4, 3], [7, 7.2]]) box(wallRail, 0.09, 0.06, z1 - z0 + 0.03, 8.17, 1.3, s * (z0 + z1) / 2);
  }
  for (const x of [-3.98, -4.22]) {
    lining(0.04, 10.7, x, -1.85); // both faces of the office partition
    lining(0.04, 1.7, x, 6.35);
  }
  cover(papered, 0.06, CEIL - 3.4, 4.8, 8.17, (CEIL + 3.4) / 2, 0);
  kit.shell.add(box(std(0xb9b7ad, 0.95), 16.4, 0.1, 14.4, 0, CEIL + 0.05, 0));
  for (let i = -6; i <= 6; i++) box(steel, 0.035, 0.02, 14.4, i * 1.2, CEIL - 0.01, 0);
  for (let i = -5; i <= 5; i++) box(steel, 16.4, 0.02, 0.035, 0, CEIL - 0.01, i * 1.2);
  for (const [x, z] of [[-0.6, -4.2], [4.2, -4.2], [-0.6, 0], [4.2, 0], [-0.6, 4.2], [4.2, 4.2], [-6.2, -3], [-6.2, 3]] as const) {
    box(steel, 2.3, 0.07, 0.5, x, CEIL - 0.05, z);
    for (const dz of [-0.13, 0.13]) box(tube, 2.1, 0.06, 0.09, x, CEIL - 0.11, z + dz);
  }
  for (const z of [-3.6, 3.6]) for (const x of [0, 5]) light(0xf2f7ff, 9, 13, x, 2.7, z);
  light(0xffe2b4, 8, 9, -6.2, 3.1, 2.5);
  light(0xffe2b4, 9, 9, -6, 3.1, -4);

  /* ---------------- washers (north wall) and stacked dryers (south wall) ---------------- */
  const PITCH = 1.2;
  const port = (x: number, y: number, z: number, out: 1 | -1, r: number, load: number) => {
    cyl(chrome, r, 0.08, x, y, z + out * 0.04, 'z', 24);
    cyl(glass, r * 0.78, 0.1, x, y, z + out * 0.045, 'z', 24);
    if (load >= 0) cyl(cloth[load % 5], r * 0.5, 0.11, x + r * 0.12, y - r * 0.22, z + out * 0.045, 'z', 7);
    box(chrome, 0.06, 0.16, 0.08, x + r * 0.92, y, z + out * 0.1);
  };
  for (let i = 0; i < 8; i++) {
    const x = -2 + PITCH / 2 + i * PITCH;
    // washer: control panel with dial and coin slide, a lid line, the porthole
    port(x, 0.5, -6.2, 1, 0.34, i % 3 === 1 ? -1 : i);
    box(dark, 0.03, 1.05, 0.02, x + PITCH / 2, 0.525, -6.195);
    box(enamel, PITCH - 0.04, 0.34, 0.3, x, 1.22, -7);
    box(teal, PITCH - 0.14, 0.2, 0.02, x, 1.24, -6.84);
    cyl(chrome, 0.065, 0.05, x - 0.3, 1.24, -6.82, 'z', 12);
    box(dark, 0.2, 0.08, 0.05, x + 0.05, 1.22, -6.82);
    box(i % 3 === 1 ? green : amber, 0.07, 0.05, 0.03, x + 0.36, 1.25, -6.82);
    // dryer: two drums, a coin box between them
    for (const y of [0.62, 1.68]) port(x, y, 6.2, -1, 0.38, (i + (y > 1 ? 2 : 0)) % 4 === 0 ? -1 : i + 2);
    box(dark, 0.03, 2.2, 0.02, x + PITCH / 2, 1.1, 6.195);
    box(teal, PITCH - 0.14, 0.14, 0.03, x, 1.14, 6.185);
    box(i % 2 ? amber : green, 0.07, 0.05, 0.03, x + 0.36, 1.14, 6.165);
    box(dark, 0.16, 0.06, 0.04, x - 0.2, 1.14, 6.165);
  }
  box(chrome, 9.6, 0.06, 0.06, 2.8, 1.08, -6.22);
  box(std(0x8d979b, 0.85), 9.7, 0.4, 0.5, 2.8, 2.45, 6.9); // the dryers' lint duct
  box(teal, 9.6, 0.1, 1.02, 2.8, 2.22, 6.69);
  sign('WASHERS', '50¢  ·  QUARTERS ONLY', 3.4, 0.7, 2.8, 2.7, -7.1, 0, COOL, dark);
  sign('DRYERS', '10¢  ·  EIGHT MINUTES', 3.4, 0.7, 2.8, 3.2, 6.6, Math.PI, COOL, dark);
  const poster = (title: string, lines: string[], x: number, y: number, z: number, yaw: number, w = 1, h = 1.3) => face((ctx, cw, ch) => {
    ctx.fillStyle = '#f6f0dc';
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = '#b8432c';
    ctx.fillRect(0, 0, cw, ch * 0.22);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 74px Arial';
    ctx.fillText(title, cw / 2, ch * 0.16, cw - 40);
    ctx.fillStyle = '#2b3a40';
    ctx.font = 'bold 46px Arial';
    lines.forEach((l, i) => ctx.fillText(l, cw / 2, ch * (0.38 + i * 0.15), cw - 50));
  }, w, h, x, y, z, yaw);
  poster('HOUSE RULES', ['NO DYEING', 'NO RUGS', 'NO SLEEPING', 'NO QUESTIONS'], -0.6, 2.4, -7.12, 0);
  poster('LOST SOCKS', ['47 SINGLES', 'ASK AT DESK'], 6.6, 2.4, -7.12, 0);

  // the ends of the rows, and the wood under the folding table
  for (const [z, h] of [[-6.7, 1.05], [6.7, 2.2]]) for (const s of [-1, 1]) put('shop_steel_side', 2.8 + s * 4.8, 0, z, (s * Math.PI) / 2, [1, h, 0.7], { paint: 0xdfe2dc, paint_dark: 0x8f9896, trim: 0xb9c2c6 });

  /* ---------------- the shop floor ---------------- */
  box(wood, 3.9, 0.04, 0.9, 2.6, 0.26, 3.3);
  for (const s of [-1, 1]) box(wood, 4, 0.1, 0.05, 2.6, 0.76, 3.3 + s * 0.46);
  // folding table: stacks of folded clothes, a basket, a detergent box
  for (const [k, x] of [0.9, 1.6, 3.3].entries()) for (let i = 0; i < 4 - (k % 2); i++) {
    box(cloth[(i + k * 2) % 5], 0.5, 0.07, 0.4, x, 0.96 + i * 0.075, 3.35 + (k % 2) * 0.1);
  }
  const basket = (x: number, y: number, z: number, c: number) => {
    for (const s of [-1, 1]) {
      box(orange, 0.62, 0.3, 0.03, x, y + 0.15, z + s * 0.21);
      box(orange, 0.03, 0.3, 0.42, x + s * 0.3, y + 0.15, z);
    }
    for (let i = 0; i < 3; i++) box(cloth[(c + i) % 5], 0.3, 0.16, 0.3, x - 0.14 + i * 0.14, y + 0.2 + (i % 2) * 0.08, z).rotation.y = i * 0.6;
  };
  basket(4.3, 0.92, 3.3, 1);
  basket(5.6, 0.07, 5.5, 3);
  basket(1.4, 0.28, 3.3, 2);
  put('shop_carton_low', 3.6, 0.28, 3.3, 0.1);
  put('shop_mop', -3.4, 0.07, 6.6, 0.4);
  basket(0.2, 0.07, -5.5, 0);
  box(orange, 0.26, 0.36, 0.14, 2.45, 1.1, 3.1);
  // moulded seats on a steel beam, magazines on one
  for (let i = 0; i < 6; i++) {
    const x = 0.78 + i * 0.73;
    box(i % 2 ? orange : teal, 0.62, 0.06, 0.56, x, 0.48, -3.3);
    box(i % 2 ? orange : teal, 0.62, 0.5, 0.06, x, 0.78, -3.03).rotation.x = 0.14;
  }
  box(paper, 0.3, 0.03, 0.22, 2.24, 0.53, -3.35).rotation.y = 0.3;
  box(cloth[1], 0.3, 0.03, 0.22, 2.26, 0.56, -3.33).rotation.y = -0.2;
  // a soda machine and a change machine by the door
  if (kit.ready) { // over the map's plain boxes, so their bare sides get ribs and vents
    const red = std(0xa8322c, 0.55, 0.2);
    box(red, 0.81, 1.95, 1.11, 7.7, 0.98, -4.4);
    box(steel, 0.61, 1.7, 0.91, 7.8, 0.86, 4.2);
    for (const [x, z, w, d, y] of [[7.7, -4.4, 0.85, 1.15, 1.97], [7.8, 4.2, 0.65, 0.95, 1.72]]) box(chrome, w, 0.05, d, x, y, z);
    for (let i = 0; i < 6; i++) box(dark, 0.4, 0.012, 0.03, 7.7, 2, -4.6 + i * 0.07);
  }
  face((ctx, w, h) => {
    ctx.fillStyle = '#b5302a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic bold 150px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('Fizz', w / 2, h * 0.28, w - 40);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = ['#f2d15a', '#e8772e', '#5aa0d8', '#6ab06a', '#ffffff'][i];
      ctx.fillRect(w * 0.6, h * (0.4 + i * 0.07), w * 0.28, h * 0.05);
    }
    ctx.fillStyle = '#1c1c1f';
    ctx.fillRect(w * 0.12, h * 0.78, w * 0.76, h * 0.14);
  }, 1, 1.8, 7.28, 1.0, -4.4, -Math.PI / 2, true);
  sign('CHANGE', '$1 · $5', 0.72, 0.36, 7.44, 1.4, 4.2, -Math.PI / 2, WARM, dark);
  box(dark, 0.04, 0.1, 0.3, 7.48, 1.05, 4.2);
  box(chrome, 0.1, 0.12, 0.4, 7.46, 0.7, 4.2);

  /* ---------------- the service counter ---------------- */
  const desk = { paint: 0x3f8f95, paint_dark: 0x2b666b, top: 0xd9c9a4, trim: 0xb9c2c6 };
  if (kit.row('shop_counter', -2.6, 0, -1.8, Math.PI / 2, 4.4, { h: 1.165 / 1.11, d: 0.66, tint: desk })) {
    for (const s of [-1, 1]) put('shop_counter_end', -2.6, 0, -1.8 + s * 2.2, s < 0 ? Math.PI / 2 : -Math.PI / 2, [1, 1.165 / 1.11, 0.66], desk);
    put('counter_till', -2.6, 0.03, -0.4, Math.PI / 2);
    put('counter_bell', -2.35, 0.03, -1.3, Math.PI / 2);
  } else {
    box(wood, 0.8, 1.1, 4.4, -2.6, 0.55, -1.8);
    box(std(0xd9c9a4, 0.5), 0.95, 0.07, 4.5, -2.6, 1.13, -1.8);
    for (let i = 0; i < 5; i++) box(teal, 0.03, 0.8, 0.7, -2.19, 0.55, -3.56 + i * 0.88);
    box(dark, 0.5, 0.2, 0.46, -2.6, 1.27, -0.4); // the till
    box(steel, 0.3, 0.2, 0.44, -2.72, 1.46, -0.4);
    box(green, 0.02, 0.09, 0.3, -2.56, 1.5, -0.4);
    cyl(chrome, 0.07, 0.06, -2.35, 1.2, -1.3, 'y', 12); // the bell
  }
  box(paper, 0.3, 0.03, 0.4, -2.55, 1.19, -2);
  box(chrome, 0.4, 0.14, 0.4, -2.6, 1.24, -3.1); // scales with a wash-and-fold bundle on them
  box(cloth[3], 0.42, 0.28, 0.42, -2.6, 1.45, -3.1);
  box(cloth[1], 0.44, 0.04, 0.08, -2.6, 1.5, -3.1);
  for (const y of [1.5, 2.05]) {
    box(wood, 0.3, 0.05, 4.2, -3.82, y, -1.8);
    for (let i = 0; i < 9; i++) box(i % 3 ? cloth[(i + (y > 2 ? 2 : 0)) % 5] : orange, 0.18, 0.3, 0.26, -3.8, y + 0.18, -3.6 + i * 0.45);
  }
  sign('SERVICE WASH', 'DROP OFF BY 9  ·  READY BY 5', 3.8, 0.75, -3.94, 3.0, -1.8, Math.PI / 2, WARM, wood);
  sign('STAFF ONLY', '', 1.5, 0.34, -3.94, 2.85, 4.5, Math.PI / 2, { bg: '#a5281f', fg: '#ffffff', trim: '#ffffff' }, dark);
  for (const z of [3.55, 5.45]) box(wood, 0.3, 2.6, 0.12, -4.1, 1.3, z);
  box(wood, 0.3, 0.12, 2.02, -4.1, 2.62, 4.5);
  cover(papered, 0.28, CEIL - 2.66, 1.8, -4.1, (CEIL + 2.68) / 2, 4.5);

  /* ---------------- the back office: the other laundry ---------------- */
  kit.shell.add(box(std(0x5c4a3c, 0.95), 4, 0.02, 14.4, -6.2, 0.07, 0));
  const boards = kit.ready ? floorMap('boards', '#7a5a40', '#6d4f38') : null;
  if (boards) {
    const geo = new THREE.PlaneGeometry(4, 14.4);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) * 4) / FLOORS.boards.size, (uv.getY(i) * 14.4) / FLOORS.boards.size);
    const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: boards, roughness: 0.75 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(-6.2, 0.086, 0);
    floor.receiveShadow = true;
    group.add(floor);
    kit.shell.add(floor);
  }
  // the takings are named so the game can take them away when the police seize the safe
  const [takingsCash, band] = [std(0x6d9a5a, 0.8), std(0xf3f0e6, 0.9)];
  const brick = (x: number, y: number, z: number) => {
    box(takingsCash, 0.32, 0.09, 0.16, x, y, z).name = FRONT_SAFE_CASH;
    box(band, 0.06, 0.095, 0.165, x, y, z).name = FRONT_SAFE_CASH;
  };
  for (let i = 0; i < 12; i++) brick(-7.5 + (i % 2) * 0.36, 0.91 + Math.floor(i / 4) * 0.095, -1.7 + (Math.floor(i / 2) % 2) * 0.2);
  box(steel, 0.36, 0.22, 0.34, -7.3, 0.97, -0.9); // the note counter
  box(green, 0.02, 0.06, 0.16, -7.11, 1.02, -0.9);
  box(paper, 0.36, 0.05, 0.28, -7.1, 0.88, -0.3); // two sets of books
  box(cloth[0], 0.36, 0.05, 0.28, -7.14, 0.93, -0.28).rotation.y = 0.2;
  cyl(dark, 0.09, 0.04, -7.6, 0.87, 0.4);
  cyl(chrome, 0.02, 0.45, -7.6, 1.08, 0.4);
  cyl(green, 0.13, 0.12, -7.5, 1.3, 0.4);
  if (!put('chair_office', -5.9, 0.08, -0.6, -Math.PI / 2 + 0.25)) {
    const vinyl = std(0x9c4a32, 0.7);
    box(vinyl, 0.55, 0.1, 0.55, -5.9, 0.52, -0.6); // the chair, in worn red vinyl: all black, its back looked like a loose slab
    box(vinyl, 0.09, 0.68, 0.52, -5.62, 0.86, -0.6);
    for (const z of [-0.8, -0.4]) box(chrome, 0.03, 0.6, 0.04, -5.56, 0.76, z);
    for (const z of [-0.89, -0.31]) { // armrests, from the seat up and back into the backrest
      box(chrome, 0.04, 0.24, 0.03, -6.08, 0.65, z);
      box(dark, 0.5, 0.04, 0.05, -5.87, 0.78, z);
    }
    cyl(chrome, 0.04, 0.45, -5.9, 0.25, -0.6);
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) box(dark, 0.62, 0.05, 0.07, -5.9, 0.1, -0.6).rotation.y = a;
  }
  // the safe, ajar, with money inside
  if (kit.ready) box(std(0x7f9c8e, 0.5, 0.3), 1.21, 1.4, 1.21, -7.5, 0.705, -6.4);
  box(dark, 0.04, 1.15, 1, -6.88, 0.72, -6.4);
  for (let i = 0; i < 9; i++) brick(-6.92, 0.35 + Math.floor(i / 3) * 0.1, -6.75 + (i % 3) * 0.3);
  box(steel, 0.95, 1.2, 0.1, -6.4, 0.72, -6.98);
  cyl(chrome, 0.14, 0.06, -6.3, 0.75, -6.9, 'z', 8);
  // shelving with laundry sacks, the tagged ones showing notes at the neck
  for (const y of [0.42, 1.25, 2.05]) box(steel, 0.7, 0.05, 4.2, -4.6, y, -3.6);
  for (const z of [-5.66, -1.54]) for (const x of [-4.9, -4.3]) box(steel, 0.05, 2.1, 0.05, x, 1.05, z);
  for (let i = 0; i < 10; i++) {
    const [y, z] = [i < 5 ? 0.72 : 1.55, -5.2 + (i % 5) * 0.8];
    cyl(canvasBag, 0.27, 0.46, -4.6, y - 0.02, z, 'y', 9).scale.set(1.1, 1, 0.9 + (i % 3) * 0.1);
    cyl(cloth[0], 0.09, 0.04, -4.6, y + 0.23, z, 'y', 8);
    box(paper, 0.02, 0.18, 0.2, -4.91, y, z); // a name tag
    cyl(i % 3 === 0 ? cash : canvasBag, 0.11, 0.16, -4.6, y + 0.32, z, 'y', 7);
  }
  put('shop_carton', -4.6, 2.075, -5.1, Math.PI / 2, 0.9);
  put('shop_carton_low', -4.6, 2.075, -4.2, Math.PI / 2 + 0.1);
  put('shop_carton', -4.6, 2.075, -2.4, Math.PI / 2 - 0.08, 0.9);
  // the staff washer: its drum is full of notes
  if (kit.ready) box(enamel, 1.11, 1.05, 1.11, -7.6, 0.53, 6.5);
  port(-7.6, 0.5, 5.95, -1, 0.36, -1);
  for (let i = 0; i < 5; i++) box(cash, 0.2, 0.1, 0.02, -7.72 + (i % 3) * 0.12, 0.36 + Math.floor(i / 2) * 0.09, 5.85).rotation.z = i * 0.7;
  box(enamel, 1.1, 0.3, 0.3, -7.6, 1.2, 6.9);
  const oak = { wood: 0x7d583f, wood_dark: 0x523828, wood_light: 0x95694a, metal_trim: 0xb9c2c6 };
  if (put('desk_top', -7.3, 0.03, -0.6, Math.PI / 2, [2.8, 1.03, 1.2], oak)) {
    put('desk_knee', -7.3, 0.03, -0.6, Math.PI / 2, [1.8, 1.03, 1.2], oak);
    for (const s of [-1, 1]) put('desk_pedestal', -7.3, 0.03, -0.6 + s * 1.11, Math.PI / 2, [1, 1.03, 1.2], oak);
  } else {
    box(wood, 1.2, 0.85, 2.8, -7.3, 0.425, -0.6);
    for (const z of [-1.5, 0.3]) for (const y of [0.22, 0.46, 0.7]) { // desk drawers
      box(std(0x7d583f, 0.65), 0.03, 0.2, 0.8, -6.69, y, z);
      box(chrome, 0.04, 0.03, 0.2, -6.67, y, z);
    }
  }
  box(wood, 0.06, 1.4, 2.6, -8.1, 2.2, -0.6); // the takings board over the desk
  face((ctx, w, h) => {
    ctx.fillStyle = '#b98f5c';
    ctx.fillRect(0, 0, w, h);
    const note = (x: number, y: number, nw: number, nh: number, bg: string, lines: string[]) => {
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, nw, nh);
      ctx.fillStyle = '#c0281e';
      ctx.fillRect(x + nw / 2 - 4, y + 3, 8, 8);
      ctx.fillStyle = '#26323a';
      ctx.font = 'bold 19px Arial';
      lines.forEach((l, i) => ctx.fillText(l, x + 8, y + 32 + i * 23, nw - 14));
    };
    note(14, 14, 150, 118, '#f4f0e2', ['WASHED  $9,400', 'DRYING  $2,150', 'OWED    $600', 'TIPS    $3']);
    note(180, 22, 130, 96, '#f2d766', ['FRI 11PM', 'VAN AT BACK', '4 SACKS']);
    note(328, 12, 168, 128, '#f4f0e2', ['MON  120 LOADS', 'REAL:  9', 'TUE  140 LOADS', 'REAL:  6']);
    note(30, 152, 140, 98, '#f2d766', ['INSPECTOR', 'LIKES CIGARS']);
    note(200, 142, 120, 110, '#f4f0e2', ['CALL VINNIE', '555-0186']);
    note(350, 158, 136, 92, '#e9a58f', ['FIX DRYER 5', '(REALLY)']);
  }, 2.5, 1.3, -8.06, 2.2, -0.6, Math.PI / 2);
  // the far wall: a calendar and a filing cabinet; the door end: a desk fan's shelf, coats and flattened boxes
  poster('DECEMBER 1986', ['S M T W T F S', '1 2 3 4 5 6', '7 8 9 10 11 12', '13 14 15 16'], -5.3, 2.3, -7.12, 0, 1.1, 1.2);
  if (!put('room_rug', -6, 0.088, 1.8, Math.PI / 2, [2.2 / 1.55, 1, 1.3], { fabric: 0x8f4236, fabric_dark: 0x5e2c26, trim: 0xb07f4a })) {
    box(std(0x6b4438, 0.98), 2.6, 0.02, 4.4, -6, 0.09, 1.8); // a worn rug
    box(std(0xb07f4a, 0.98), 2.2, 0.02, 4, -6, 0.1, 1.8);
    box(std(0x7c3a30, 0.98), 1.7, 0.02, 3.5, -6, 0.11, 1.8);
  }
  box(wood, 0.08, 0.14, 1.9, -8.1, 1.95, 3.4); // a coat rail: overalls and a courier's jacket
  for (const [i, z] of [2.75, 3.25, 3.85].entries()) {
    cyl(chrome, 0.025, 0.14, -8.02, 1.92, z, 'x', 8);
    if (kit.ready && i === 2) continue; // an empty hook
    const coat = [0x3f6ea8, 0xc8743a][i];
    if (put('lm_fur_coat', -7.94, 1.93, z, 0, [0.9, 0.95, 0.9], { fur: coat, fur_d: darker(coat, 0.8) })) continue;
    box([cloth[1], orange, dark][i], 0.14, 0.85, 0.42, -7.98, 1.45, z);
    for (const s of [-1, 1]) box([cloth[1], orange, dark][i], 0.12, 0.6, 0.12, -7.98, 1.53, z + s * 0.25).rotation.x = s * -0.14;
  }
  sign('EMPLOYEES MUST', 'WASH EVERYTHING', 1.8, 0.6, -4.3, 2.75, 1.2, -Math.PI / 2, WARM, wood); // on the long wall: by the far corner it was seen edge-on, as a black slab
  for (const [x, y, z, t] of [[-5, 0.28, 6.6, 0.1], [-4.75, 0.28, 5.95, -0.2], [-5, 0.75, 6.5, 0.3]] as const) { // detergent cartons
    if (put('shop_carton', x, y - 0.2, z, t)) continue;
    box(std(0xa9814f, 0.95), 0.6, 0.44, 0.5, x, y, z).rotation.y = t;
    box(orange, 0.61, 0.12, 0.51, x, y, z).rotation.y = t;
  }

  /* ---------------- outside: the shopfront ---------------- */
  // clear enough to see the machines from the pavement
  const showGlass = new THREE.MeshStandardMaterial({ color: 0x9fc4d0, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.18, depthWrite: false });
  for (const s of [-1, 1]) {
    box(showGlass, 0.04, 1.9, 4, 8.8, 1.95, s * 5);
    // a frame on the street side of the wall and one on the room side
    for (const x of [9.03, 8.12]) {
      for (const z of [-2, -0.67, 0.67, 2]) box(dark, 0.12, 2, 0.08, x, 1.95, s * 5 + z);
      for (const y of [0.97, 2.93]) box(dark, 0.14, 0.09, 4.1, x, y, s * 5);
    }
    box(teal, 0.1, 0.85, 5.4, 9.04, 0.45, s * 5.1);
    box(dark, 0.95, 3.4, 0.1, 8.6, 1.7, s * 2.3);
  }
  box(teal, 1.5, 0.16, 15.6, 9.7, 3.85, 0);
  box(neon, 0.06, 0.08, 15.6, 10.47, 3.85, 0);
  sign('SPIN-CYCLE', 'COIN LAUNDROMAT  ·  OPEN 24 HOURS', 9, 1.9, 9.1, 5.4, 0, Math.PI / 2, COOL, steel);
  for (const y of [4.35, 6.45]) box(neon, 0.12, 0.07, 9.2, 9.14, y, 0);
  sign('SPIN-CYCLE', 'COIN LAUNDROMAT', 7, 1.5, 0, 5.4, 8.06, 0, COOL, steel);
  for (const [w, d, x, z] of [[18.3, 0.2, 0, -8.06], [18.3, 0.2, 0, 8.06], [0.2, 16.3, -9.06, 0], [0.2, 16.3, 9.06, 0]] as const) {
    box(teal, w, 0.4, d, x, 7.8, z);
  }
  light(0xbfe8ff, 6, 10, 10.5, 3.2, 0);

  /* ---------------- fittings on what wall is left ---------------- */
  const [wx, wz] = [8.14, 7.14];
  const shop = [wallFace(0, 1, -wz, -3.96, wx), wallFace(0, -1, wz, -3.96, wx), wallFace(1, 0, -3.96, -wz, 3.49), wallFace(1, 0, -3.96, 5.51, wz), wallFace(-1, 0, wx, -wz, -2.4), wallFace(-1, 0, wx, 2.4, wz)];
  const office = [wallFace(1, 0, -wx, -wz, wz), wallFace(-1, 0, -4.24, -wz, 3.49), wallFace(0, 1, -wz, -wx, -4.24), wallFace(-1, 0, -4.24, 5.51, wz), wallFace(0, -1, wz, -wx, -4.24)];
  kit.finish([...shop, ...office], { casing: 0xcfd4d0, casing_dark: 0x9aa3a0, wood: 0x6b4a34, wood_dark: 0x47301f, trim: 0xb9c2c6, paint: 0x4c6068, paint_dark: 0x33434a }, (art) => {
    for (const f of [...shop, ...office]) {
      art.run(f, 'skirting', 0.06, 0, { casing: 0x3c4a4c, casing_dark: 0x2a3436 });
      art.run(f, 'rail', 1.27, 0);
      art.run(f, 'trim', CEIL - 0.02, 0);
    }
    hangAll(art, shop, ['clock', 'noticeboard', 'payphone', 'extinguisher', 'print:days', 'mirror', 'print:hours', 'speaker']);
    hangAll(art, office.slice(0, 3), ['timeclock', 'fusebox', 'print:rota', 'shelf', 'firstaid', 'noticeboard', 'print:planner', 'extinguisher', 'print:safety']);
    for (const f of [...shop, ...office]) for (let q = f.q0 + 0.9; q < f.q1 - 0.3; q += 3.4) art.hang(f, 'socket', q, 0.7);
    for (const f of [shop[2], office[1]]) art.hang(f, 'grille', 0.5, 2.5, 0, 3.3);
    for (const x of [-7.12, -5.24]) art.add('pipes', x, CEIL - 0.33, -wz + 0.22);
    art.add('mat_rubber', 7.2, 0.075, 0, Math.PI / 2, [1.5, 1, 1]);
    art.add('drain', 0.2, 0.072, 5.2);
    for (const [name, x, z] of [['vent', 1.8, -2], ['sprinkler', 1.8, 2.4], ['smoke', 6.4, 0], ['sprinkler', 6.4, -2.2], ['smoke', -6.2, 0.4]] as const) art.add(name, x, CEIL - 0.01, z);
  });
}
