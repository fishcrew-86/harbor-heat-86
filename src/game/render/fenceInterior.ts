import * as THREE from 'three';
import { FENCE_CEILING as CEIL } from '../data/fenceShop';
import { hasArt } from './artModels';
import type { Draw } from './interiorKit';
import { createRoomArt, hangCeiling, mapFurniture, tileFloor } from './landmarkArt';
import { createAgentRig } from './entityMeshes';
import { face as wallFace } from './roomArt';
import { mapToMetres, shadeMap, SHADES } from './roomPatterns';
import { createShopArt, hangAll } from './shopArt';
import { FILL } from './shopInteriorKit';

/** Al's TV & Radio Repair and the fence behind it (#271): dressing, in the building's local metres (solid props: data/fenceShop.ts). */
export function dressFenceShop(group: THREE.Group): void {
  const kit = createShopArt(group, FILL, false);
  const { std, glow, box, cyl, light, paint, face, sign } = kit;
  const shaped = hasArt('lm_counter');
  const room = createRoomArt();
  const at = mapFurniture(room, 'bldg_fence');
  const wood = std(0x6a4830, 0.7);
  const darkWood = std(0x3f2b20, 0.75);
  const steel = std(0x59625f, 0.45, 0.5);
  const dark = std(0x22262a, 0.5, 0.3);
  const brass = std(0xc79a45, 0.35, 0.65);
  const chrome = std(0xb9c2c6, 0.25, 0.7);
  const paper = std(0xefe9d8, 0.9);
  const cash = std(0x6d9a5a, 0.8);
  const crate = std(0xa87f52, 0.95);
  const stone = std(0xb7a88e, 0.85);
  const red = std(0x9c3328, 0.75);
  const beige = std(0xcfc6ae, 0.6);
  const goods = [beige, dark, std(0x7d8588, 0.5, 0.3), darkWood, std(0x3d5a78, 0.6), red];
  const bulb = glow(0xffe9c0, 0xffd08a, 0.9, 1.1);
  const crt = glow(0x5fa896, 0x45d6b8, 0.4, 0.8);
  const amber = glow(0xffc45a, 0xffa020, 0.7, 1.5);
  const redGlow = glow(0xff6a5a, 0xff2a1a, 0.7, 1.4);
  const showcase = glow(0xb99c6b, 0xffd9a0, 0.12, 0.55);
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe3e8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.26, depthWrite: false });
  const windows = [glow(0x6f8ea6, 0xffd89a, 0.02, 0.7), glow(0x6f8ea6, 0xffc880, 0.02, 0.12), glow(0x6f8ea6, 0xdcecff, 0.02, 0.5)];
  const plaster = std(0xc9bd9e, 0.92);
  const lino = std(0x8b8d7c, 0.85);
  const tube = glow(0xf6faff, 0xe8f2ff, 0.7, 0.75);
  const BACK = -1.5; // the wall between the shop and the back room
  const DULL = { bg: '#e9dfc2', fg: '#3c4a3f', trim: '#6b7c62' };

  /* ---------------- the shell ---------------- */
  const bricks = (w: number, h: number) => {
    const map = paint((ctx) => {
      ctx.fillStyle = '#5b4a40';
      ctx.fillRect(0, 0, 256, 128);
      const tones = ['#8e5443', '#7f4a3b', '#995d49', '#86503f', '#744537'];
      for (let r = 0; r < 8; r++) for (let i = -1; i < 4; i++) {
        ctx.fillStyle = tones[(r * 3 + i * 7 + 14) % 5];
        ctx.fillRect(i * 64 + (r % 2) * 32 + 2, r * 16 + 2, 60, 12);
      }
    }, 256, 128);
    if (map) {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(w / 2, h);
    }
    return new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : 0x8e5443, roughness: 0.92 });
  };
  const wall = (w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), bricks(w, h));
    m.position.set(x, y, z);
    m.rotation.y = yaw;
    m.receiveShadow = true;
    group.add(m);
    kit.shell.add(m);
  };
  const ew = 9.54; // the back room: brick on all four sides, plank floor
  const ex = BACK + 0.1 + ew / 2;
  wall(ew, CEIL, ex, CEIL / 2, -8.13, 0);
  wall(ew, CEIL, ex, CEIL / 2, 8.13, Math.PI);
  wall(16.3, CEIL, 8.13, CEIL / 2, 0, -Math.PI / 2);
  wall(13.76, CEIL, BACK + 0.12, CEIL / 2, -1.28, Math.PI / 2);
  const planks = paint((ctx) => {
    ['#6b4b34', '#7a573c', '#614430', '#735038'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, i * 32, 256, 31);
      ctx.fillStyle = '#33241a';
      ctx.fillRect(0, i * 32 + 30, 256, 2);
      ctx.fillRect((i * 90 + 40) % 256, i * 32, 2, 32);
    });
  }, 256, 128);
  const floorAt = (m: THREE.Material, w: number, x: number) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, 16.3), m);
    f.rotation.x = -Math.PI / 2;
    f.position.set(x, 0.07, 0);
    f.receiveShadow = true;
    group.add(f);
    kit.shell.add(f);
  };
  if (planks) {
    planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
    planks.repeat.set(3, 14);
  }
  floorAt(new THREE.MeshStandardMaterial({ map: planks, color: planks ? 0xffffff : 0x6b4b34, roughness: 0.8 }), ew + 0.1, ex);
  if (!shaped) floorAt(lino, 6.65, -4.83);
  // the shop: tired plaster, a green dado, a tiled ceiling
  const dado = std(0x6f7f66, 0.85);
  const [rough, boarded] = [plaster.clone(), dado.clone()];
  if (kit.ready) Object.assign(rough, { map: shadeMap('plaster') });
  if (kit.ready) Object.assign(boarded, { map: shadeMap('beadboard') });
  const plain = (w: number, d: number, x: number, z: number) => {
    const upper = box(rough, w, CEIL, d, x, CEIL / 2, z) as THREE.Mesh;
    const lower = box(boarded, w + 0.02, 1, d + 0.02, x, 0.5, z) as THREE.Mesh;
    for (const [m, shade] of [[upper, 'plaster'], [lower, 'beadboard']] as const) {
      m.geometry = m.geometry.clone(); // laid out in metres from where it stands, so not shared
      mapToMetres([m], SHADES[shade].size as [number, number]);
      kit.shell.add(m);
    }
  };
  plain(6.6, 0.06, -4.85, -8.12);
  plain(6.6, 0.06, -4.85, 8.12);
  for (const s of [-1, 1]) plain(0.06, 6.1, -8.12, s * 5.05);
  box(plaster, 0.06, CEIL - 3, 4, -8.12, (CEIL + 3) / 2, 0);
  plain(0.06, 13.7, BACK - 0.13, -1.3);
  kit.shell.add(box(std(0xb3ad9a, 0.95), 6.6, 0.1, 16.3, -4.85, 3.75, 0));
  hangCeiling(room, 'tiles', 6.5, 16.2, -4.85, 3.695, 0, 0xc4bea9, 0x9b9580);
  tileFloor(room, -8.1, -1.62, -8.1, 8.1, 0.8, 0xa9aa94, 0x8f927c);
  for (const z of [-5, 0, 5]) {
    box(steel, 0.5, 0.07, 2.3, -5.2, 3.67, z);
    for (const dx of [-0.13, 0.13]) box(tube, 0.09, 0.06, 2.1, -5.2 + dx, 3.62, z);
    light(0xf0f4ea, 8, 10, -5.2, 2.8, z);
  }
  kit.shell.add(box(std(0x6b5d4c, 0.95), ew, 0.1, 16.3, ex, CEIL + 0.06, 0));
  for (let i = 0; i < 5; i++) kit.shell.add(box(darkWood, 0.2, 0.26, 16.3, -0.6 + i * 2, CEIL - 0.1, 0));
  const pendant = (x: number, z: number, y: number) => {
    cyl(dark, 0.015, CEIL - y, x, (CEIL + y) / 2, z, 'y', 6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.26, 16, 1, true), std(0x2f5a48, 0.5, 0.2));
    (shade.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    shade.position.set(x, y, z);
    group.add(shade);
    cyl(bulb, 0.09, 0.1, x, y - 0.09, z, 'y', 10);
  };
  for (const [x, z] of [[1, -2], [5.4, -2.2], [2.6, 2.6], [1, 6], [5.2, -5.6]] as const) pendant(x, z, 3.1);
  for (const [x, z] of [[1.4, -4], [5.6, -3.2], [1.6, 3], [5.6, 4.6]] as const) light(0xffddb0, 16, 11, x, 2.7, z);

  /* ---------------- the repair shop: nothing to see here ---------------- */
  const tag = (x: number, y: number, z: number, dz = 0.02) => box(paper, 0.14, 0.09, 0.01, x, y, z + dz);
  const tv = (x: number, y: number, z: number, s: number, on: boolean) => {
    if (room.art('lm_tv', x, y, z, 0, [s, s, 0.95], on ? undefined : { wood: 0x3b3a3c, wood_d: 0x28282a, cream: 0x8d8a80 })) {
      if (on) box(crt, 0.41 * s, 0.31 * s, 0.01, x - 0.09 * s, y + 0.335 * s, z + 0.25);
      return;
    }
    box(goods[on ? 3 : 1], 0.8 * s, 0.6 * s, 0.5, x, y + 0.3 * s, z);
    box(on ? crt : dark, 0.52 * s, 0.42 * s, 0.03, x - 0.08 * s, y + 0.31 * s, z + 0.26);
    for (const k of [0.16, 0.34]) cyl(chrome, 0.03, 0.03, x + 0.3 * s, y + k * s + 0.1, z + 0.26, 'z', 8);
  };
  const stereo = (x: number, y: number, z: number, c: number) => {
    if (room.art('lm_boombox', x, y, z, 0, 1, { paint: [0xcfc6ae, 0x2f3438, 0x7d8588, 0x9c3328][c % 4] })) return;
    box(goods[c], 0.8, 0.36, 0.3, x, y + 0.18, z);
    for (const k of [-1, 1]) cyl(dark, 0.12, 0.03, x + k * 0.25, y + 0.17, z + 0.16, 'z', 14);
    box(chrome, 0.2, 0.1, 0.02, x, y + 0.22, z + 0.16);
    box(chrome, 0.5, 0.03, 0.03, x, y + 0.42, z);
  };
  const SHELF = [0.35, 1.1, 1.85];
  for (const [x, w] of [[-4.9, 6], [5, 6]] as const) for (const y of SHELF) box(wood, w, 0.05, 0.8, x, y - 0.03, -7.65);
  for (let i = 0; i < 6; i++) {
    const x = -7.4 + i;
    if (i % 2) tv(x, SHELF[0], -7.65, 0.95, i === 3);
    else stereo(x, SHELF[0], -7.6, (i / 2) % 4);
    if (i % 3 === 0) tv(x, SHELF[1], -7.65, 0.95, i === 3);
    else for (let k = 0; k < 2; k++) box(goods[(i + k) % 3], 0.72, 0.15, 0.46, x, SHELF[1] + 0.08 + k * 0.16, -7.62);
    stereo(x, SHELF[2], -7.6, (i + 1) % 4);
    tag(x + 0.2, SHELF[0] + 0.12, -7.36);
  }
  // the counter: a set in pieces, tools, the till, a bell
  const till = at('fnc_counter');
  if (shaped) till.counter(-Math.PI / 2, [0.2, 0.065, 0.2], { wood: 0x8a7a5e, trim: 0x5d5140, top: 0xc2b088 });
  else {
    box(std(0xb5a582, 0.6), 1, 0.07, 6.2, till.x, 1.08, till.z);
    for (let i = 0; i < 5; i++) box(std(0x75684f, 0.8), 0.03, 0.75, 1, till.x - 0.42, 0.52, till.z - 2.4 + i * 1.2);
  }
  box(darkWood, 0.5, 0.5, 0.75, till.x + 0.1, 1.37, till.z - 0.8);
  box(dark, 0.03, 0.38, 0.6, till.x - 0.17, 1.38, till.z - 0.8);
  for (let i = 0; i < 5; i++) cyl(i % 2 ? chrome : amber, 0.035, 0.14, till.x - 0.15 + (i % 2) * 0.1, 1.19, till.z - 0.1 + i * 0.16, 'y', 8);
  for (let i = 0; i < 3; i++) box(i ? chrome : red, 0.28, 0.03, 0.05, till.x - 0.05, 1.13, till.z + 1 + i * 0.12).rotation.y = i * 0.5;
  box(beige, 0.5, 0.26, 0.5, till.x + 0.1, 1.25, till.z + 2.4);
  box(amber, 0.02, 0.08, 0.3, till.x - 0.16, 1.3, till.z + 2.4);
  cyl(brass, 0.07, 0.05, till.x - 0.25, 1.14, till.z - 1.9, 'y', 12);
  sign('REPAIRS', 'TVS · RADIOS · HI-FI  ·  ALLOW 6 WEEKS', 3.4, 0.7, BACK - 0.2, 2.75, -1.8, -Math.PI / 2, DULL, steel);
  sign('BACK IN 5 MINUTES', '', 1.1, 0.26, till.x - 0.44, 0.85, till.z + 2.4, -Math.PI / 2, DULL, steel);
  // the parts shelf, boxes of valves and fuses on its shop side; behind it, the doorway nobody mentions
  for (let r = 0; r < 4; r++) {
    box(wood, 0.34, 0.04, 4.1, -3.98, 0.3 + r * 0.56, 3.4);
    for (let i = 0; i < 9; i++) if ((i + r) % 5 && i + r < 11 && !room.art('lm_parts_bin', -4.0, 0.32 + r * 0.56, 1.62 + i * 0.445, -Math.PI / 2, [1, 0.95 + (i % 3) * 0.2, 1],
      [{ paint: 0xcfc6ae, paint_d: 0xb3a98e }, { paint: 0xa87f52, paint_d: 0x86623c }, { paint: 0x3d5a78, paint_d: 0x2c4359 }, { paint: 0x6f7f66, paint_d: 0x55634e }, { paint: 0xefe9d8, paint_d: 0x9c3328 }][(i * 2 + r) % 5])) box([beige, crate, goods[4], dado, paper][(i * 2 + r) % 5], 0.26, 0.24 + (i % 3) * 0.06, 0.36, -3.98, 0.47 + r * 0.56, 1.62 + i * 0.445);
  }
  // the unit's ends, back and top, over the map's plain slab
  if (kit.ready) {
    const parts = at('fnc_parts_shelf');
    const tint = { paint: 0x8a6a48, paint_dark: 0x5f4630, trim: 0x6a4830 };
    for (const s of [-1, 1]) {
      box(wood, 0.84, parts.h + 0.02, 0.05, parts.x - 0.16, parts.h / 2, parts.z + s * (parts.d / 2 + 0.03));
      kit.put('shop_side', parts.x - 0.16, 0.07, parts.z + s * (parts.d / 2 + 0.05), s > 0 ? 0 : Math.PI, [0.84, parts.h - 0.07, 1], tint);
    }
    kit.row('shop_side', parts.x + parts.w / 2, 0.07, parts.z, Math.PI / 2, parts.d, { h: parts.h - 0.07, d: 1, tint });
    box(darkWood, 0.92, 0.07, parts.d + 0.2, parts.x - 0.16, parts.h + 0.03, parts.z);
    box(darkWood, 0.8, 0.1, parts.d, parts.x - 0.12, 0.12, parts.z);
    for (const [n, dz, yaw] of [['shop_carton', -1.4, 1.6], ['shop_carton_low', -0.5, 1.45], ['shop_carton', 1.3, 1.7]] as const) kit.put(n, parts.x - 0.1, parts.h + 0.065, parts.z + dz, yaw, 0.9);
  }
  sign('STOCKROOM', 'PARTS ONLY', 1, 0.34, BACK - 0.16, 3, 6.5, -Math.PI / 2, DULL, steel);
  for (const z of [5.56, 7.44]) box(darkWood, 0.36, 2.7, 0.1, BACK, 1.35, z);
  box(darkWood, 0.36, 0.14, 2, BACK, 2.68, 6.5);
  box(plaster, 0.2, CEIL - 2.75, 1.82, BACK, (CEIL + 2.75) / 2, 6.5);
  for (let i = 0; i < 12; i++) if (i < 4 || i > 8) cyl([brass, red, wood][i % 3], 0.022, 2.4, BACK, 1.42, 5.68 + i * 0.15, 'y', 6); // a bead curtain, parted
  tv(-7.2, 0.8, 7.4, 1, false); // mended sets waiting for their owners, tags on
  tv(-6.2, 0.8, 7.4, 1, false);
  for (const x of [-7, -6]) tag(x, 1.3, 7.12);
  face((ctx, w, h) => {
    ctx.fillStyle = '#efe6cc';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3c4a3f';
    ctx.textAlign = 'center';
    ctx.font = 'bold 58px Arial';
    ['DON’T TOUCH', 'THE AERIAL!'].forEach((l, i) => ctx.fillText(l, w / 2, h * 0.2 + i * 64, w - 40));
    ctx.fillStyle = '#7d8588';
    ctx.fillRect(w * 0.25, h * 0.48, w * 0.5, h * 0.36);
    ctx.fillStyle = '#e0b429';
    ctx.beginPath();
    for (const [x, y] of [[0.55, 0.5], [0.4, 0.68], [0.5, 0.68], [0.44, 0.82], [0.62, 0.63], [0.52, 0.63]]) ctx.lineTo(w * x, h * y);
    ctx.fill();
  }, 1, 1.3, -6.4, 2.4, 8.07, Math.PI);

  /* ---------------- the back room: what the shop is for ---------------- */
  // a rail of fur coats, every one with its shop tag still on
  const FURS = [0x8a6a4a, 0x4a382e, 0xd8ccb4, 0xa8562e, 0x6a645c];
  const furs = FURS.map((c) => std(c, 1));
  for (let i = 0; i < 9; i++) {
    const x = -0.15 + i * 0.34;
    if (room.art('lm_fur_coat', x, 1.73, -4.4, (i % 3 - 1) * 0.12, 1, { fur: FURS[(i * 3) % 5], fur_d: FURS[(i * 3 + 1) % 5] })) continue;
    const coat = furs[(i * 3) % 5];
    cyl(chrome, 0.012, 0.14, x, 1.66, -4.4, 'y', 6);
    box(coat, 0.2, 0.95, 0.5, x, 1.1, -4.4).rotation.y = (i % 3 - 1) * 0.12;
    for (const s of [-1, 1]) box(coat, 0.16, 0.72, 0.15, x, 1.16, -4.4 + s * 0.3).rotation.x = s * -0.12;
    box(furs[(i * 3 + 1) % 5], 0.21, 0.16, 0.32, x, 1.52, -4.4);
    box(paper, 0.1, 0.14, 0.01, x, 0.95, -4);
  }
  // the glass case: watches, rings and necklaces on velvet
  box(red, 3.2, 0.03, 0.66, 5.6, 0.72, -3.8);
  for (let i = 0; i < 11; i++) {
    const x = 4.15 + i * 0.29;
    cyl(i % 2 ? brass : chrome, 0.055, 0.03, x, 0.76, -3.95, 'y', 12);
    box(i % 2 ? darkWood : dark, 0.04, 0.015, 0.22, x, 0.745, -3.95);
    if (i % 2) cyl(brass, 0.05, 0.02, x, 0.75, -3.64, 'y', 10);
    else box(chrome, 0.07, 0.05, 0.07, x, 0.76, -3.64).rotation.y = 0.6;
  }
  for (const s of [-1, 1]) {
    box(glass, 3.4, 0.4, 0.02, 5.6, 0.92, -3.8 + s * 0.39);
    box(glass, 0.02, 0.4, 0.78, 5.6 + s * 1.69, 0.92, -3.8);
    for (const e of [-1, 1]) box(brass, 0.04, 0.42, 0.04, 5.6 + s * 1.69, 0.92, -3.8 + e * 0.39);
    box(brass, 3.42, 0.04, 0.04, 5.6, 1.13, -3.8 + s * 0.39);
  }
  box(glass, 3.4, 0.02, 0.78, 5.6, 1.13, -3.8);
  const slats = (x: number, z: number, w: number, d: number, h: number, stamp: string) => {
    if (!room.art('lm_crate', x, 0, z, 0, [w / 1.8, h / 1.5, d / 1.7])) for (const y of [0.1, h / 2, h - 0.1]) box(crate, w + 0.05, 0.14, 0.04, x, y, z + d / 2 + 0.01);
    if (!shaped) for (const s of [-1, 1]) box(crate, 0.14, h, 0.05, x + s * (w / 2 - 0.07), h / 2, z + d / 2 + 0.02);
    face((ctx, cw, ch) => {
      ctx.fillStyle = '#93704a';
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#3a2416';
      ctx.font = 'bold 90px Courier New';
      ctx.textAlign = 'center';
      ctx.fillText(stamp, cw / 2, ch * 0.66, cw - 30);
    }, w * 0.7, 0.3, x, h * 0.72, z + d / 2 + 0.05, 0);
  };
  for (const [id, stamp] of [['fnc_crate_a', 'PIER 9'], ['fnc_crate_b', 'THIS WAY UP']] as const) {
    const { x, z, w, d, h } = at(id);
    slats(x, z, w, d, h, stamp);
  }
  for (const [x, y, z, m] of [[3, 0.2, 7.15, red], [3, 0.2, 7.6, goods[4]], [3, 0.56, 7.35, brass], [3, 0.92, 7.45, red]] as const) {
    cyl(m, 0.2, 2.5, x, y, z, 'x', 12);
    for (const s of [-1, 1]) cyl(paper, 0.1, 0.03, x + s * 1.25, y, z, 'x', 10);
  }
  // paintings that should be somewhere else
  const art: Draw[] = [
    (c, w, h) => { c.fillStyle = '#7fa7b8'; c.fillRect(0, 0, w, h); c.fillStyle = '#2f5a6a'; c.fillRect(0, h * 0.6, w, h * 0.4);
      c.fillStyle = '#f2ead2'; c.beginPath(); c.moveTo(w * 0.5, h * 0.15); c.lineTo(w * 0.72, h * 0.62); c.lineTo(w * 0.4, h * 0.62); c.fill(); },
    (c, w, h) => { c.fillStyle = '#3a2c22'; c.fillRect(0, 0, w, h); c.fillStyle = '#d9a98a'; c.beginPath(); c.ellipse(w / 2, h * 0.4, w * 0.16, h * 0.2, 0, 0, 7); c.fill();
      c.fillStyle = '#7a2f26'; c.fillRect(w * 0.25, h * 0.62, w * 0.5, h * 0.4); },
    (c, w, h) => { c.fillStyle = '#efe6cc'; c.fillRect(0, 0, w, h); ['#b8432c', '#2f5fa0', '#e0b429'].forEach((f, i) => { c.fillStyle = f; c.fillRect(w * (0.1 + i * 0.28), h * (0.12 + i * 0.2), w * 0.3, h * 0.38); }); },
  ];
  for (const [i, [x, w, h]] of ([[0.6, 1.5, 1.1], [2.8, 0.95, 1.25], [5, 1.5, 1.1]] as const).entries()) {
    box(brass, w + 0.16, h + 0.16, 0.06, x, 2.75, 8.08);
    face(art[i], w, h, x, 2.75, 8.04, Math.PI);
  }
  for (const [w, c] of [[4, red], [3.6, brass], [3.3, red]] as const) box(c, w, 0.02, w * 0.5, 2.6, 0.08 + (4 - w) * 0.02, 1.4);
  // the fence's desk: money, scales, a ledger
  const brick = (x: number, y: number, z: number) => {
    box(cash, 0.16, 0.09, 0.32, x, y, z);
    box(paper, 0.165, 0.095, 0.06, x, y, z);
  };
  const desk = at('fnc_desk');
  // Flip desk so the Fence faces south (+z) toward customers entering from the hidden doorway (#705)
  if (shaped) desk.counter(0, [0.2, 0.065, 0.15], { wood: 0x6a4630, trim: 0x422c20, top: 0x8a5f40 });
  else box(darkWood, 4.4, 0.07, 1.05, desk.x, 1.03, desk.z);
  for (let i = 0; i < 8; i++) brick(desk.x + 1 + (i % 4) * 0.22, 1.12 + Math.floor(i / 4) * 0.095, desk.z + 0.1);
  cyl(brass, 0.02, 0.4, desk.x - 0.2, 1.27, desk.z);
  box(brass, 0.6, 0.03, 0.03, desk.x - 0.2, 1.47, desk.z);
  for (const s of [-1, 1]) cyl(brass, 0.12, 0.02, desk.x - 0.2 + s * 0.28, 1.25 + s * 0.03, desk.z, 'y', 14);
  box(red, 0.4, 0.05, 0.3, desk.x - 1, 1.09, desk.z - 0.1).rotation.y = 0.15;
  cyl(dark, 0.1, 0.04, desk.x - 1.7, 1.08, desk.z + 0.1);
  cyl(brass, 0.018, 0.4, desk.x - 1.7, 1.28, desk.z + 0.1);
  cyl(bulb, 0.12, 0.1, desk.x - 1.7, 1.5, desk.z + 0.1);
  const chair = (x: number, z: number, yaw: number) => {
    if (room.art('chair_office', x, 0.07, z, yaw + Math.PI)) return; // `yaw` is the way its back is
    box(dark, 0.55, 0.08, 0.55, x, 0.52, z).rotation.y = yaw;
    box(dark, 0.55, 0.6, 0.08, x + Math.sin(yaw) * 0.28, 0.86, z + Math.cos(yaw) * 0.28).rotation.y = yaw;
    cyl(chrome, 0.04, 0.4, x, 0.28, z);
    for (const a of [0, Math.PI / 3, -Math.PI / 3]) box(dark, 0.62, 0.05, 0.07, x, 0.1, z).rotation.y = a;
  };
  chair(desk.x, desk.z - 1.05, Math.PI);
  chair(6.5, 3.4, -Math.PI / 2);
  // Visible Fence NPC stationed behind the desk facing the doorway (#705)
  const fenceNpc = createAgentRig(0x2a2420, 0x8f2d26);
  fenceNpc.root.position.set(desk.x, 0.07, desk.z - 0.92);
  fenceNpc.root.rotation.y = 0;
  fenceNpc.leftArm.rotation.x = -0.35;
  fenceNpc.rightArm.rotation.x = -0.35;
  group.add(fenceNpc.root);
  // the bench: a piece on felt, a lamp, and three cameras' worth of shop and street
  box(std(0x2f5a48, 0.9), 0.8, 0.02, 1.3, 7.55, 0.92, 3.1);
  cyl(brass, 0.14, 0.05, 7.5, 0.95, 3.1, 'y', 8);
  box(redGlow, 0.1, 0.1, 0.1, 7.5, 1.02, 3.1).rotation.y = 0.78;
  cyl(chrome, 0.018, 0.6, 7.85, 1.2, 3.6);
  box(chrome, 0.4, 0.03, 0.03, 7.68, 1.5, 3.6);
  cyl(bulb, 0.09, 0.07, 7.5, 1.45, 3.6, 'y', 12);
  for (let i = 0; i < 3; i++) {
    box(beige, 0.44, 0.42, 0.5, 7.75, 1.12, 4.4 + i * 0.56);
    box(crt, 0.03, 0.3, 0.38, 7.52, 1.13, 4.4 + i * 0.56);
  }
  box(std(0x3f564a, 0.45, 0.4), 1.2, 1.5, 0.08, 7.35, 0.92, 6.57); // the safe's door
  cyl(chrome, 0.2, 0.06, 7.45, 1, 6.5, 'z', 18);
  for (const a of [0, Math.PI / 3, -Math.PI / 3]) box(chrome, 0.62, 0.04, 0.04, 7.45, 1, 6.47).rotation.z = a;
  cyl(brass, 0.08, 0.05, 7.05, 1.2, 6.5, 'z', 12);
  for (let i = 0; i < 18; i++) { // stash crates on the rack
    const y = SHELF[Math.floor(i / 6)];
    const x = 2.5 + (i % 6);
    box(i % 3 ? goods[4] : crate, 0.74, 0.44, 0.56, x, y + 0.23, -7.65);
    box(i % 3 ? amber : paper, 0.3, 0.05, 0.01, x, y + 0.3, -7.365);
  }
  face((ctx, w, h) => { // the price board
    ctx.fillStyle = '#24302b';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e8e2cc';
    ctx.font = 'bold 44px Courier New';
    ['TODAY', 'TVS ........ $40', 'VCRS ....... $60', 'WATCHES .... ASK', 'STASH .. $$$$$$$', 'PIANOS ...... NO'].forEach((l, i) => {
      ctx.fillStyle = i ? '#e8e2cc' : '#f2b84b';
      ctx.fillText(l, 30, 58 + i * 52, w - 60);
    });
  }, 2.3, 1.55, BACK + 0.17, 2.75, 1.6, Math.PI / 2);
  box(darkWood, 0.06, 1.7, 2.45, BACK + 0.13, 2.75, 1.6);
  face((ctx, w, h) => { // the alley, the docks and the bank, with string between them
    ctx.fillStyle = '#e3d8b8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#9fc0cc';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.strokeStyle = '#a3977a';
    ctx.lineWidth = 9;
    for (const k of [0.2, 0.45, 0.7]) { ctx.strokeRect(w * k, -10, 2, h * 0.72); ctx.strokeRect(-10, h * k * 0.85, w + 20, 2); }
    ctx.strokeStyle = '#c0281e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (const [x, y] of [[0.2, 0.2], [0.7, 0.4], [0.45, 0.65], [0.85, 0.15]]) ctx.lineTo(w * x, h * y);
    ctx.stroke();
  }, 2.2, 1.4, 8.08, 2.75, 4.2, -Math.PI / 2);
  box(darkWood, 0.06, 1.55, 2.35, 8.12, 2.75, 4.2);

  /* ---------------- outside ---------------- */
  for (const [w, d, x, z] of [[18.4, 0.24, 0, -9.06], [18.4, 0.24, 0, 9.06], [0.24, 18.4, 9.06, 0]] as const) {
    for (const [y, h] of [[0.4, 0.8], [4.9, 0.28], [11.75, 0.5]]) box(stone, w, h, d, x, y, z);
  }
  for (const s of [-1, 1]) box(stone, 0.24, 0.8, 7, -9.06, 0.4, s * 5.7);
  for (const [y, h] of [[4.9, 0.28], [11.75, 0.5]]) box(stone, 0.24, h, 18.4, -9.06, y, 0);
  // two floors of sash windows on every side
  let n = 0;
  for (const y of [6.7, 9.6]) for (const k of [-5.6, 0, 5.6]) for (const [ax, az] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const px = ax ? ax * 9.04 : k;
    const pz = az ? az * 9.04 : k;
    const part = (m: THREE.Material, across: number, h: number, t: number, dy: number) => box(m, ax ? t : across, h, ax ? across : t, px, y + dy, pz);
    part(windows[(n++ * 5) % 3], 1.6, 1.9, 0.06, 0);
    part(stone, 2, 0.16, 0.26, -1.03);
    part(stone, 2, 0.2, 0.2, 1.05);
    part(darkWood, 1.6, 0.08, 0.14, 0);
    part(darkWood, 0.07, 1.9, 0.14, 0);
  }
  // the shopfront: a faded sign, a striped awning, sets in the windows
  for (const z of [-2.02, 2.02]) box(dark, 0.95, 3, 0.1, -8.6, 1.5, z); // proud of the wall's cut end, so the two never fight
  sign("AL'S TV & RADIO REPAIR", 'SETS MENDED  ·  SINCE 1961', 8, 1.05, -9.28, 4.35, 0, -Math.PI / 2, DULL, steel);
  for (let i = 0; i < 17; i++) box(i % 2 ? paper : dado, 1.3, 0.05, 0.98, -9.7, 3.42, -7.84 + i * 0.98).rotation.z = 0.22;
  for (const s of [-1, 1]) {
    // a shallow bay on the wall: a lit pegboard back, two tiers of sets for sale, and the glass
    const mid = s * 5.3;
    box(showcase, 0.04, 1.9, 4.4, -9.03, 1.9, mid);
    box(darkWood, 0.44, 0.07, 4.4, -9.24, 1.0, mid);
    box(darkWood, 0.3, 0.05, 4.3, -9.17, 1.98, mid);
    for (let k = 0; k < 4; k++) {
      const on = (k + (s > 0 ? 1 : 0)) % 3 === 0;
      const z = mid - 1.62 + k * 1.08;
      if (room.art('lm_tv', -9.23, 1.035, z, -Math.PI / 2, [1.05, 1, 0.68], on ? undefined : { wood: [0x3b3a3c, 0x7a4f2c, 0x9c3328, 0xcfc6ae][k] })) {
        if (on) box(crt, 0.012, 0.33, 0.44, -9.41, 1.37, z - 0.09);
      } else {
        box([beige, darkWood, red, dark][k], 0.3, 0.6, 0.85, -9.23, 1.34, z);
        box(on ? crt : dark, 0.02, 0.4, 0.55, -9.39, 1.36, z);
      }
      room.art('lm_boombox', -9.18, 2.005, z, -Math.PI / 2, [0.95, 1, 0.9], { paint: [0xcfc6ae, 0x2f3438, 0x7d8588, 0x9c3328][k] });
    }
    box(glass, 0.02, 1.8, 4.4, -9.5, 1.9, mid);
    for (const z of [-2.2, 0, 2.2]) box(dado, 0.1, 1.9, 0.07, -9.49, 1.9, mid + z);
    for (const z of [-2.2, 2.2]) box(dado, 0.48, 1.9, 0.07, -9.26, 1.9, mid + z);
    for (const y of [0.92, 2.88]) box(dado, 0.54, 0.1, 4.52, -9.27, y, mid);
  }
  light(0xf0e4c4, 6, 9, -10.6, 2.8, 0);

  /* ---------------- fittings on what wall is left ---------------- */
  const shopEast = BACK - 0.17;
  const shop = [wallFace(1, 0, -8.08, -8.08, -2.08), wallFace(1, 0, -8.08, 2.08, 8.08), wallFace(0, -1, 8.08, -8.08, shopEast), wallFace(-1, 0, shopEast, -8.08, 5.5), wallFace(0, 1, -8.08, -8.08, shopEast)];
  const den = [wallFace(1, 0, BACK + 0.12, -8.13, 5.5), wallFace(0, -1, 8.13, BACK + 0.12, 8.13), wallFace(-1, 0, 8.13, -8.13, 8.13), wallFace(0, 1, -8.13, BACK + 0.12, 8.13)];
  // the racks, the parts shelf, the safe and the bench come from the map, so the walls have to be told
  shop[4].used.push([-8, -1.8, 0, 2.5]);
  shop[2].used.push([-8.08, -5.3, 0, 4]);
  den[3].used.push([1.9, 8.1, 0, 2.5], [-1.4, 0.6, 0, 1.6]);
  den[1].used.push([1.7, 4.3, 0, 1.5], [6.5, 8.13, 0, 2]);
  den[2].used.push([2.2, 6, 0, 1.6], [-1, 1, 0, 1.6]);
  kit.finish([...shop, ...den], { casing: 0xa99f80, casing_dark: 0x7d745a, wood: 0x6a4830, wood_dark: 0x3f2b20, trim: 0xc79a45, paint: 0x59625f, paint_dark: 0x3b4341 }, (art) => {
    for (const f of shop) {
      art.run(f, 'skirting', 0.06, 0.012, { casing: 0x4a3d34, casing_dark: 0x352b25 });
      art.run(f, 'rail', 0.96, 0.01);
      art.run(f, 'trim', 3.69, 0);
    }
    for (const f of den) art.run(f, 'skirting', 0.06, 0, { casing: 0x3f2b20, casing_dark: 0x2c1e16 });
    hangAll(art, [shop[0], shop[2], shop[3], shop[4]], ['clock', 'print:hours', 'noticeboard', 'print:invader', 'extinguisher', 'print:laser', 'toolboard', 'print:days', 'fusebox', 'shelf']);
    hangAll(art, den, ['toolboard', 'fusebox', 'hooks', 'phone', 'shelf', 'mirror', 'extinguisher', 'noticeboard', 'clock']);
    for (const f of [...shop, ...den]) for (let q = f.q0 + 0.9; q < f.q1 - 0.3; q += 3.4) art.hang(f, 'socket', q, 0.7);
    art.hang(shop[3], 'grille', -5.5, 2, 0, 3.1);
    art.add('mat_rubber', -7.3, 0.08, 0, Math.PI / 2, [1.4, 1, 1]);
    for (const [name, x, z] of [['vent', -3.2, -2.4], ['sprinkler', -6.6, 2.5], ['smoke', -3.2, 2.5]] as const) art.add(name, x, 3.685, z);
  });
  room.finish(group, 70);
}
