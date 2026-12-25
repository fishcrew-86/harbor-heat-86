import * as THREE from 'three';
import { getHideoutListing, hideoutBackYaw, hideoutHasRearDoor, hideoutKeypadLocal } from '../data/hideoutCatalog';
import type { BuildingDef } from '../data/types';
import { hasArt } from './artModels';
import { eraGrade, glowsAtNight } from './atmosphere';
import { nearOnly } from './nearDetail';
import { bayFloor } from './roomPatterns';
import { PRINTS, type PrintName } from './roomPrints';
import { createRoomArt, hangCeiling, hangPrint, lineWall, shade, type CeilingKind, type RoomArt, type WallStyle } from './landmarkArt';

/** What each kind of hideout is lined with, by the start of its building id */
interface HideoutLook extends WallStyle { ceiling: CeilingKind; deck: number; beam: number; floor: number; theme: 'garage' | 'motel' | 'salvage' | 'boats' | 'loft' | 'station' | 'bunker' }
const LOOKS: [string, HideoutLook][] = [
  ['motel_annex', { kind: 'panel', wall: 0xd8c79c, dado: 0x8f6040, rail: 0x5f3d29, trim: 0x6d4830, ceiling: 'tiles', deck: 0xded5bf, beam: 0xa59c88, floor: 0x9a8670, theme: 'motel' }],
  ['salvage_shed', { kind: 'tin', wall: 0xa9b0a8, dado: 0x7f6a54, rail: 0xc8803c, trim: 0x5a4c40, ceiling: 'timber', deck: 0x8f9792, beam: 0x8a6545, floor: 0x8f8b80, theme: 'salvage' }],
  ['marsh_boathouse', { kind: 'plank', wall: 0xcbb68c, dado: 0x5d8a84, rail: 0xe6ddc8, trim: 0x6f5238, ceiling: 'timber', deck: 0xb0946a, beam: 0x7d5a3c, floor: 0x94866e, theme: 'boats' }],
  ['cay_sheds', { kind: 'plank', wall: 0xe0cba0, dado: 0x4f9a94, rail: 0xd98a4e, trim: 0x8a6444, ceiling: 'timber', deck: 0xc4a878, beam: 0x96704a, floor: 0xa3947a, theme: 'boats' }],
  ['rooftop_loft', { kind: 'brick', wall: 0xd9cfbd, dado: 0xa5644c, rail: 0x6a7378, trim: 0x4c555a, ceiling: 'joists', deck: 0xcfc4ae, beam: 0x566067, floor: 0x8e8a86, dadoH: 1.1, theme: 'loft' }],
  ['lighthouse_station', { kind: 'plank', wall: 0xe4dfcf, dado: 0x3f5f7c, rail: 0xb8443a, trim: 0x33485a, ceiling: 'timber', deck: 0xdcd6c6, beam: 0xb9b2a0, floor: 0x8c9296, theme: 'station' }],
  ['rocky_bunkers', { kind: 'concrete', wall: 0xb9bbb0, dado: 0x7b8464, rail: 0xd9b23c, trim: 0x565d50, ceiling: 'ribs', deck: 0xa3a69c, beam: 0x868a80, floor: 0x8d8f88, theme: 'bunker' }],
];
const GARAGE: HideoutLook = { kind: 'block', wall: 0xd8d0ba, dado: 0x63827e, rail: 0xd08a3c, trim: 0x4b5a5c, ceiling: 'joists', deck: 0xb3aa98, beam: 0x59666c, floor: 0x918d84, theme: 'garage' };
/** The three posters each kind has on its walls: beside the bench, on the west wall and by the door */
const POSTERS: Record<HideoutLook['theme'], [PrintName, PrintName, PrintName]> = {
  garage: ['engine', 'tyres', 'calendar'], motel: ['sunset', 'calendar', 'hours'], salvage: ['load', 'tyres', 'calendar'], boats: ['tide', 'yacht', 'calendar'],
  loft: ['laser', 'bold', 'festival'], station: ['tide', 'lighthouse', 'calendar'], bunker: ['safety', 'routes', 'rota'],
};
/** The three stripes painted round each kind's walls */
const STRIPES: Record<HideoutLook['theme'], [number, number, number]> = {
  garage: [0xc8553d, 0xd9973f, 0x3f7f7a], motel: [0x2f8f8a, 0xd98a5a, 0xb5524a], salvage: [0xc8803c, 0x7f3f2e, 0x4c6a6e], boats: [0x2f7f8a, 0xe6ddc8, 0xd2694a],
  loft: [0xd05a86, 0x4fa3a8, 0xe0a84a], station: [0xb8443a, 0xf0ead8, 0x3f5f7c], bunker: [0xd9b23c, 0x565d50, 0xb5662f],
};
/** The accent band round the roof reaches this far down inside, so the ceiling hangs just below it */
const ROOF_DEPTH = 0.78;
let wearTex: THREE.CanvasTexture | null = null;
/** What cars leave on a garage floor, for the whole room: a worn painted bay, tyre tracks in from the door (at the bottom), oil and scuffs */
function floorWear(): THREE.CanvasTexture {
  if (wearTex) return wearTex;
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const blot = (x: number, y: number, r: number, rgb: string, a: number) => {
    const fade = g.createRadialGradient(x, y, 0, x, y, r);
    fade.addColorStop(0, `rgba(${rgb},${a})`);
    fade.addColorStop(0.65, `rgba(${rgb},${a * 0.6})`);
    fade.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = fade;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // the bay's lines, scuffed away in places
  g.fillStyle = 'rgba(238,230,206,0.75)';
  for (const x of [300, 716]) g.fillRect(x, 330, 10, 620);
  g.fillRect(300, 330, 426, 10);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) blot(rand() < 0.5 ? 305 : 721, 330 + rand() * 620, 6 + rand() * 18, '0,0,0', 0.7);
  g.globalCompositeOperation = 'source-over';
  for (const [x, lean] of [[408, 0], [596, 0], [430, 26], [618, 26]]) {
    for (let y = size; y > 420 + lean * 3; y -= 6) {
      const fade = Math.min(1, (y - 400) / 380) * (lean ? 0.1 : 0.17);
      const left = x - lean * (1 - (size - y) / 600);
      g.fillStyle = `rgba(34,31,30,${fade * (0.8 + rand() * 0.2)})`;
      g.fillRect(left, y, 26, 6);
      g.fillRect(left + 4, y, 5, 6); // the tread's two darker ribs
      g.fillRect(left + 17, y, 5, 6);
    }
  }
  for (let i = 0; i < 16; i++) blot(120 + rand() * 780, 120 + rand() * 800, 26 + rand() * 70, '84,72,58', 0.12 + rand() * 0.12);
  for (const [x, y, r] of [[502, 560, 62], [540, 610, 30], [470, 628, 18], [846, 470, 34], [190, 760, 26]]) blot(x, y, r, '26,22,20', 0.55);
  wearTex = new THREE.CanvasTexture(c);
  wearTex.colorSpace = THREE.SRGBColorSpace;
  wearTex.anisotropy = 8;
  return wearTex;
}
/** An empty room this far away cannot be made out through its door */
const SEEN_FROM = 90;

/**
 * Tiered hideout interior dressing (#217), oriented automatically so local +Z is always the back wall
 * opposite the doorway:
 * - Tier 1 (Starter Garage): Workbench + recessed Floorboard Hidden Safe
 * - Tier 2 (Motel Annex): Workbench + Concealed Wall Safe behind an open walnut cabinet frame
 * - Tier 3 (Salvage Shed / HQ): Workbench + walkable Secret False-Wall Hidden Room with vault shelving & safe
 */
export function dressHideoutInterior(parent: THREE.Group, b: BuildingDef): void {
  const listing = getHideoutListing(b);
  const doorSide = b.interior?.doorSide ?? 'north';
  const alongZ = doorSide === 'north' || doorSide === 'south';
  const spanW = alongZ ? b.width : b.depth;
  const spanD = alongZ ? b.depth : b.width;
  const hw = spanW / 2;
  const hd = spanD / 2;
  const h = b.height;

  const root = new THREE.Group();
  root.rotation.y = hideoutBackYaw(doorSide);
  parent.add(root);

  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });

  const steel = std(0x5d6770, 0.42, 0.6);
  const darkSteel = std(0x283038, 0.45, 0.65);
  const safeSteel = std(0x1e252c, 0.38, 0.72);
  const brass = std(0xd8a848, 0.32, 0.75);
  const wood = std(0x5c4230, 0.72);
  const wallMat = std(0x464d56, 0.85);
  const keypadGlow = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const tubeGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xdceeff, roughness: 0.35 }),
    'emissiveIntensity',
    0.5,
    1.4
  );
  const amberGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb040, roughness: 0.35 }),
    'emissiveIntensity',
    0.55,
    1.6
  );

  const box = (mat: THREE.Material, w: number, hh: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const cyl = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z') => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
    m.position.set(x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    root.add(m);
    return m;
  };
  const labelPlate = (title: string, sub: string, w: number, hh: number, x: number, y: number, z: number, yaw = Math.PI) => {
    const back = box(darkSteel, w + 0.14, hh + 0.12, 0.08, x, y, z);
    back.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(64, Math.round(512 * (hh / w)));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#19222b';
    ctx.fillRect(0, 0, 512, canvas.height);
    ctx.strokeStyle = '#d8a848';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, canvas.height - 16);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(canvas.height * 0.38)}px Arial, sans-serif`;
    ctx.fillText(title, 256, canvas.height * 0.48, 468);
    ctx.fillStyle = '#f5c86b';
    ctx.font = `bold ${Math.round(canvas.height * 0.2)}px Arial, sans-serif`;
    ctx.fillText(sub, 256, canvas.height * 0.8, 468);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.set(x + Math.sin(yaw) * 0.05, y, z + Math.cos(yaw) * 0.05);
    face.rotation.y = yaw;
    root.add(face);
  };

  /* ---------------- Shared: Hideout Terminal Desk, Item Placement Bench & Ceiling Lights ---------------- */
  const wallT = b.interior?.wallThickness ?? 0.6;
  const backWallZ = hd - wallT - 0.08;
  const sideWallX = hw - wallT - 0.08;

  const look = LOOKS.find(([start]) => b.id.startsWith(start))?.[1] ?? GARAGE;
  const room = createRoomArt(`hideout:${b.id.replace(/_?\d+$/, '')}:${spanW}x${spanD}`);
  const shaped = hasArt('lm_bench');
  const ceilingY = h - ROOF_DEPTH;

  // Item Placement Workbench along the east wall (clear visual surface for placed loot)
  const benchX = sideWallX - 0.7;
  if (shaped) {
    room.art('lm_bench', benchX, 0, 0.8, -Math.PI / 2);
    room.art('lm_pegboard', sideWallX - 0.04, 0.98, 0.8, -Math.PI / 2);
  } else {
    box(darkSteel, 1.2, 0.9, 4.2, benchX, 0.45, 0.8);
    box(wood, 1.32, 0.08, 4.35, benchX, 0.94, 0.8);
    box(steel, 0.12, 1.5, 4.3, sideWallX - 0.06, 1.7, 0.8);
  }
  labelPlate('ITEM BENCH', '[G] PLACE LOOT  ·  SAVES HERE', 2.6, 0.52, sideWallX, 2.8, 0.8, -Math.PI / 2);

  // Overhead fluorescent fittings, hung clear of the ceiling's joists
  const ceilY = Math.min(5.2, ceilingY - 0.55);
  for (const lz of [-2.4, 2.8]) {
    if (room.art('lm_striplight', 0, ceilY, lz)) {
      for (const dz of [-0.08, 0.08]) cyl(tubeGlow, 0.035, 3.1, 0, ceilY + 0.015, lz + dz, 'x');
      for (const x of [-1.1, 1.1]) if (ceilingY - ceilY > 0.45) room.box(0x4a535a, 0.02, ceilingY - ceilY - 0.4, 0.02, x, (ceilingY + ceilY + 0.4) / 2, lz);
    } else {
      box(darkSteel, 3.2, 0.1, 0.32, 0, ceilY, lz);
      box(tubeGlow, 3.0, 0.05, 0.2, 0, ceilY - 0.06, lz);
    }
  }
  const mainLight = new THREE.PointLight(0xfff0dc, 9 + spanW * spanD * 0.08, 26, 1.5);
  mainLight.position.set(0, ceilY - 1.5, 0.2);
  root.add(mainLight);
  lineShell(root, room, b, look, hw - wallT, hd - wallT, ceilingY);

  /* ---------------- Tiered Hidden Storage Visuals ---------------- */
  // Doorway For Sale / Access Keypad beside the primary entrance (ADR-022)
  const { lx: kpX, lz: kpZ } = hideoutKeypadLocal(b);
  if (!room.art('lm_keypad', kpX, 1.17, kpZ - 0.06)) {
    box(darkSteel, 0.42, 0.56, 0.12, kpX, 1.45, kpZ);
    box(keypadGlow, 0.26, 0.18, 0.04, kpX, 1.56, kpZ + 0.06);
  }

  const rearOpen = hideoutHasRearDoor(b);
  if (listing?.storageKind === 'hidden_room' && !rearOpen) {
    // TIER 3: Secret False-Wall Hidden Room in the back-west corner (sliding panel doorway)
    const roomW = 5.6;
    const roomD = 4.6;
    const roomWallZ = hd - roomD;
    const roomWallX = -hw + roomW;
    // Built and painted like the bay's own walls, so it passes for one. Its panel slides across the front, so that
    // face stays flat; the side is lined like the rest.
    const partition = (w: number, d: number, x: number, z: number, y0 = 0, y1 = 3.6) => {
      const waist = Math.max(y0, look.dadoH ?? 1.25);
      if (y0 < waist) room.box(look.dado, w, waist - y0, d, x, (y0 + waist) / 2, z);
      room.box(look.wall, w, y1 - waist, d, x, (waist + y1) / 2, z);
    };
    // East partition wall separating the Hidden Room from the main bay
    partition(0.28, roomD, roomWallX, hd - roomD / 2);
    lineWall(room, { axis: 'x', n: 1, at: roomWallX + 0.14, from: roomWallZ - 0.14, to: hd - wallT, top: 3.6 }, look);
    // Front false wall with a 2.1 m wide concealed sliding-panel doorway
    partition(1.6, 0.28, -hw + 0.8, roomWallZ);
    partition(1.9, 0.28, roomWallX - 0.95, roomWallZ);
    partition(2.2, 0.28, -hw + 2.65, roomWallZ, 2.75);
    room.box(shade(look.trim, 1.1), roomW + 0.3, 0.2, roomD + 0.3, -hw + roomW / 2, 3.7, hd - roomD / 2);
    room.box(look.trim, roomW + 0.4, 0.1, 0.42, -hw + roomW / 2, 3.62, roomWallZ);
    // The simulation drives this panel independently of the static interior.
    const panel = box(darkSteel, 2.1, 2.72, 0.14, -hw + 2.65, 1.38, roomWallZ - 0.2);
    panel.userData.secretDoor = b.id;
    if (shaped) {
      // a braced sliding door on two rollers; everything on it rides with the panel
      const door = createRoomArt('secret-panel');
      for (const y of [-1.24, 0, 1.24]) door.box(0x6f7b80, 2.04, 0.14, 0.05, 0, y, -0.08, { finish: 'metal' });
      for (const x of [-0.97, 0.97]) door.box(0x6f7b80, 0.12, 2.6, 0.05, x, 0, -0.08, { finish: 'metal' });
      for (const y of [-0.62, 0.62]) for (let i = 0; i < 8; i++) door.box(0x43505a, 0.12, 1.06, 0.03, -0.77 + i * 0.22, y, -0.08);
      door.box(0xcf9f48, 0.06, 0.44, 0.06, -0.8, 0, -0.13, { finish: 'metal' });
      for (const x of [-0.7, 0.7]) { door.box(0x4a535a, 0.09, 0.26, 0.04, x, 1.42, -0.1, { finish: 'metal' }); door.cyl(0x8d979c, 0.09, 0.05, x, 1.5, -0.1, 'z'); }
      door.finish(panel);
    }
    for (const side of [-1, 1]) {
      if (room.art('lm_keypad', -hw + 1.42, 1.17, roomWallZ + side * .14, side > 0 ? 0 : Math.PI, [.78, .9, .7])) continue;
      box(steel, .32, .52, .08, -hw + 1.42, 1.4, roomWallZ + side * .17);
      box(keypadGlow, .2, .1, .04, -hw + 1.42, 1.5, roomWallZ + side * .22);
    }
    box(brass, 4.4, 0.08, 0.14, -hw + 3.2, 2.8, roomWallZ - 0.18);
    labelPlate('SECRET HIDDEN ROOM', 'TIER 3  ·  8 RAID-PROOF SLOTS', 2.8, 0.62, -hw + 2.7, 3.22, roomWallZ - 0.2, Math.PI);

    // Inside the Hidden Room: heavy double-door vault safe + 3-tier steel stash shelving + warm amber lighting
    const safeX = -hw + 2.8;
    const safeZ = hd - 1.2;
    if (shaped) {
      room.art('lm_safe_vault', safeX, 0, safeZ, Math.PI);
      room.art('lm_stash_rack', -hw + 0.95, 0, hd - 2.4, Math.PI / 2);
    } else {
      box(safeSteel, 2.1, 2.1, 0.95, safeX, 1.05, safeZ);
      box(brass, 2.16, 0.06, 0.98, safeX, 2.12, safeZ);
      cyl(brass, 0.28, 0.08, safeX - 0.45, 1.15, safeZ - 0.5, 'z');
      cyl(brass, 0.28, 0.08, safeX + 0.45, 1.15, safeZ - 0.5, 'z');
      box(keypadGlow, 0.18, 0.12, 0.04, safeX, 1.55, safeZ - 0.49);
      // 3-tier steel vault rack along the west wall inside the hidden room
      for (let row = 0; row < 3; row++) {
        box(steel, 0.75, 0.06, 3.2, -hw + 0.95, 0.45 + row * 0.68, hd - 2.4);
      }
      for (const sz of [hd - 3.9, hd - 0.9]) box(darkSteel, 0.08, 2.1, 0.08, -hw + 1.28, 1.05, sz);
    }
    box(amberGlow, 1.8, 0.06, 0.22, -hw + 2.8, 3.48, hd - 2.3);
    const roomLight = new THREE.PointLight(0xffd28a, 8, 10, 1.5);
    roomLight.position.set(-hw + 2.8, 3.1, hd - 2.3);
    root.add(roomLight);
  } else if (listing?.storageKind === 'wall_safe') {
    // TIER 2: Concealed Wall Safe recessed into a walnut wall cabinet with swung-open framed cover
    const sx = -hw + 2.5;
    const sz = hd - 1.05;
    if (shaped) {
      room.art('lm_safe_wall', sx, 0, sz, Math.PI);
      room.art('lm_safe_cover', sx - 0.85, 0.4, sz - 0.36, 1.15);
    } else {
      box(wood, 2.2, 2.35, 0.65, sx, 1.18, sz);
      box(safeSteel, 1.55, 1.65, 0.55, sx, 1.25, sz - 0.14);
      box(brass, 1.62, 0.06, 0.58, sx, 2.1, sz - 0.14);
      cyl(brass, 0.26, 0.08, sx, 1.25, sz - 0.44, 'z');
      for (let i = 0; i < 3; i++) {
        const spoke = box(brass, 0.48, 0.045, 0.045, sx, 1.25, sz - 0.46);
        spoke.rotation.z = (i * Math.PI) / 3;
      }
      box(keypadGlow, 0.2, 0.12, 0.04, sx + 0.46, 1.62, sz - 0.43);
      // Open hinged framed cover panel swung open to the left
      const cover = new THREE.Group();
      cover.position.set(sx - 0.85, 1.25, sz - 0.36);
      cover.rotation.y = 1.15;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.7, 0.07), wood);
      panel.position.set(0.8, 0, 0);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.52, 0.09), brass);
      trim.position.set(0.8, 0, 0);
      cover.add(panel, trim);
      root.add(cover);
    }
    labelPlate('CONCEALED WALL SAFE', 'TIER 2  ·  4 RAID-PROOF SLOTS', 2.4, 0.56, sx, 2.75, backWallZ, Math.PI);
    const safeLight = new THREE.PointLight(0xffd9a0, 5, 8, 1.5);
    safeLight.position.set(sx, 2.4, sz - 1.1);
    root.add(safeLight);
  } else {
    // TIER 1: Recessed Floorboard Hidden Safe tucked beside the desk on the back-west wall
    const sx = -hw + 3.4;
    const sz = hd - 1.25;
    if (!room.art('lm_safe_floor', sx, 0, sz, Math.PI)) {
      box(safeSteel, 1.35, 1.25, 1.05, sx, 0.625, sz);
      box(brass, 1.4, 0.05, 1.08, sx, 1.27, sz);
      cyl(brass, 0.2, 0.07, sx - 0.12, 0.68, sz - 0.55, 'z');
      box(keypadGlow, 0.18, 0.11, 0.04, sx + 0.34, 0.88, sz - 0.54);
    }
    labelPlate('FLOORBOARD SAFE', 'TIER 1  ·  2 RAID-PROOF SLOTS', 2.2, 0.52, sx, 1.88, backWallZ, Math.PI);
    const safeLight = new THREE.PointLight(0xd8f3ff, 4, 7, 1.5);
    safeLight.position.set(sx, 1.8, sz - 1.0);
    root.add(safeLight);
  }
  room.finish(root, SEEN_FROM);
}

/**
 * Walls, floor and ceiling, and the fixed odds and ends hung on them: above head height, or flat against the front wall,
 * so the floor stays free for the player's own things. `ix` and `iz` reach from the middle to the walls' inner faces.
 */
function lineShell(root: THREE.Group, room: RoomArt, b: BuildingDef, look: HideoutLook, ix: number, iz: number, top: number): void {
  const { doorWidth = 7, doorHeight = 4.2 } = b.interior ?? {};
  const half = doorWidth / 2 + 0.16;
  const head = doorHeight + 0.34;
  for (const n of [1, -1] as const) {
    const across = { axis: 'z', n, at: -n * iz, top } as const;
    if (n > 0 || hideoutHasRearDoor(b)) {
      lineWall(room, { ...across, from: -ix, to: -half }, look);
      lineWall(room, { ...across, from: half, to: ix }, look);
      if (top - head > 0.1) lineWall(room, { ...across, from: -half, to: half, y0: head }, look);
    } else lineWall(room, { ...across, from: -ix, to: ix }, look);
    lineWall(room, { axis: 'x', n, at: -n * ix, from: -iz, to: iz, top }, look);
  }
  hangCeiling(room, look.ceiling, ix * 2, iz * 2, 0, top, 0, look.deck, look.beam);

  // period stripes round the bare upper wall; they stop at the door frame
  const sideOnly = hideoutHasRearDoor(b);
  STRIPES[look.theme].forEach((color, i) => {
    const y = 3.62 - i * 0.2;
    for (const s of [-1, 1]) {
      room.box(color, 0.03, 0.15, iz * 2 - 0.1, s * (ix - 0.05), y, 0);
      for (const z of [-iz + 0.05, iz - 0.05]) if (z < 0 || sideOnly) room.box(color, ix - half, 0.15, 0.03, s * (half + (ix - half) / 2), y, z);
    }
    if (!sideOnly) room.box(color, ix * 2 - 0.1, 0.15, 0.03, 0, y, iz - 0.05);
  });

  // a poured floor in bays, no two quite the same grey
  room.box(look.floor, ix * 2, 0.006, iz * 2, 0, 0.061, 0);
  const map = bayFloor(eraGrade(look.floor));
  if (map) { // painted, as real 3 cm gaps break into dashes a few metres off
    const geo = new THREE.PlaneGeometry(ix * 2, iz * 2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) * Math.round(ix / 1.25)) / 4, (uv.getY(i) * Math.round(iz / 1.25)) / 4);
    const floor = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.068;
    floor.receiveShadow = true;
    const wear = new THREE.Mesh(new THREE.PlaneGeometry(ix * 2, iz * 2), new THREE.MeshStandardMaterial({ map: floorWear(), transparent: true, depthWrite: false, roughness: 0.8 }));
    wear.rotation.set(-Math.PI / 2, 0, Math.PI); // the texture's bottom edge lies along the door
    wear.position.y = 0.072;
    wear.receiveShadow = true;
    root.add(nearOnly(new THREE.Group().add(floor, wear), SEEN_FROM));
  }
  room.art('room_drain', -1.4, 0.066, 0.1);
  if (look.theme === 'garage' || look.theme === 'salvage') for (const s of [-1, 1]) room.box(0xd9b23c, 0.12, 0.006, 3.4, s * (doorWidth / 2 - 0.5), 0.069, -iz + 1.9);

  // the front wall: the mains on one side of the door, an extinguisher on the other
  const [frontZ, sideX] = [-iz + 0.045, Math.min(ix - 0.45, doorWidth / 2 + 2)];
  room.art('lm_fusebox', sideX, 1.35, frontZ, 0, [1, Math.min(1, (top - 1.5) / 2.6), 1]);
  room.art('lm_extinguisher', -Math.min(ix - 0.35, doorWidth / 2 + 2.15), 1.0, frontZ);
  // the back wall: a shelf out of reach over the desk
  room.art('lm_shelf_high', ix - 1.9, 2.75, iz - 0.045, Math.PI);
  room.art('room_clock', 0.2, 2.6, iz - 0.05, Math.PI);

  const [byBench, onWest, byDoor] = POSTERS[look.theme];
  hangPrint(root, room, byBench, PRINTS[byBench].size[0] * 1.3, PRINTS[byBench].size[1] * 1.3, ix - 0.045, 2.1, -2.6, -Math.PI / 2, look.trim);
  hangPrint(root, room, onWest, PRINTS[onWest].size[0] * 1.3, PRINTS[onWest].size[1] * 1.3, -ix + 0.045, 2.0, look.theme === 'loft' ? 1.6 : 0.5, Math.PI / 2, look.trim); // the loft has a steel column at the middle
  hangPrint(root, room, byDoor, PRINTS[byDoor].size[0], PRINTS[byDoor].size[1], -(doorWidth / 2 + 1.3), 2.35, -iz + 0.045, 0, look.trim);

  // pipes along the west wall, high up
  const west = -ix + 0.05;
  const pipeY = Math.min(top - 0.6, 4.4);
  const pipes = (color: number) => {
    for (const [y, r] of [[pipeY, 0.055], [pipeY - 0.2, 0.035]] as const) room.cyl(color, r, iz * 2 - 0.1, west + 0.1, y, 0, 'z');
    for (let z = -iz + 0.8; z < iz; z += 2.4) room.box(0x4a535a, 0.17, 0.42, 0.06, west + 0.07, pipeY - 0.09, z, { finish: 'metal' });
  };
  // what every bay has on its walls, hung clear of the floor
  const east = ix - 0.045;
  room.art('room_hosereel', east, 1.25, -iz + 1.5, -Math.PI / 2);
  room.art('room_firstaid', east, 1.5, 3.6, -Math.PI / 2);
  room.art('room_hooks', east, 1.6, iz - 1.5, -Math.PI / 2);
  room.art('room_mat_rubber', ix - 2.2, 0.074, 0.8, Math.PI / 2, [1.6, 1, 1.1]);
  if (look.theme !== 'motel' && look.theme !== 'station') {
    // a ladder hung flat along the wall, over head height
    for (const y of [2.62, 2.98]) room.box(0xb08a52, 0.05, 0.06, 3.2, east - 0.06, y, -iz + 3.1);
    for (let i = 0; i < 10; i++) room.box(0x8f6c3e, 0.035, 0.32, 0.035, east - 0.06, 2.8, -iz + 1.7 + i * 0.31);
    for (const z of [-0.9, 0.9]) room.box(0x4a535a, 0.12, 0.05, 0.05, east - 0.05, 2.56, -iz + 3.1 + z, { finish: 'metal' });
  }
  if (look.theme !== 'motel') room.art('room_toolboard', west, 1.5, -iz + 1.5, Math.PI / 2);
  for (const s of [-1, 1]) for (const z of [-iz + 0.6, 0, iz - 0.6]) room.art('room_socket', s * (ix - 0.045), 0.45, z + 0.5, (-s * Math.PI) / 2);
  const lamps = (z: number[]) => { for (const s of [-1, 1]) for (const q of z) room.art('lm_bulkhead', s * (ix - 0.05), 3.3, q, (-s * Math.PI) / 2); };
  switch (look.theme) {
    case 'garage':
      pipes(0x9aa3a5);
      room.art('lm_valve', west, pipeY, -1.4, Math.PI / 2);
      room.art('lm_heater', ix - 0.9, top - 1.35, -iz + 1.1, -Math.PI / 4);
      room.art('lm_hubcaps', west, 2.55, -iz + 3.4, Math.PI / 2);
      break;
    case 'salvage':
      pipes(0xa4694a);
      room.art('lm_hubcaps', west, 2.6, -iz + 3, Math.PI / 2);
      room.art('lm_heater', ix - 0.9, top - 1.35, -iz + 1.1, -Math.PI / 4, 1, { orange: 0x6f8a86 });
      break;
    case 'motel':
      room.art('lm_keyboard_motel', west, 1.75, -iz + 2.6, Math.PI / 2);
      room.art('room_fan', -2.6, top - 0.02, 0.3);
      room.art('room_noticeboard', west, 1.7, -iz + 4.6, Math.PI / 2);
      break;
    case 'boats':
      room.art('lm_oars', west, 2.5, -iz + 2.7, Math.PI / 2);
      room.art('lm_lifering', west, 2.4, -iz + 5, Math.PI / 2);
      lamps([-iz + 1.2]);
      break;
    case 'loft': {
      // a fat air duct along the ceiling with an outlet at each end
      room.cyl(0xaab0ac, 0.34, iz * 2, -ix + 1.5, top - 0.75, 0, 'z', 'metal', 12);
      for (const s of [-1, 1]) room.cyl(0x8d979c, 0.42, 0.05, -ix + 1.5, top - 0.75, s * (iz - 0.045), 'z', 'metal', 12); // a collar where it goes through the wall
      for (let z = -iz + 1; z < iz - 0.2; z += 2.2) room.cyl(0x8d979c, 0.37, 0.07, -ix + 1.5, top - 0.75, z, 'z', 'metal', 12);
      for (const z of [-iz + 2.1, 0.9]) { room.box(0x8d979c, 0.6, 0.3, 0.6, -ix + 1.5, top - 1.15, z, { finish: 'metal' }); room.box(0x2a2d31, 0.48, 0.02, 0.48, -ix + 1.5, top - 1.31, z); }
      for (const s of [-1, 1]) for (const z of [-iz + 0.3, 0, iz - 0.3]) room.box(look.beam, 0.05, top, 0.26, s * (ix - 0.055), top / 2, z);
      lamps([-iz + 2.5]);
      break;
    }
    case 'station':
      room.art('lm_lifering', west, 2.4, -iz + 2.4, Math.PI / 2);
      room.art('lm_oars', west, 2.5, -iz + 4.6, Math.PI / 2, 1, { red: 0x3f5f7c, blue: 0x3f5f7c });
      lamps([-iz + 1.2]);
      break;
    case 'bunker':
      pipes(0x6f7a62);
      room.art('lm_valve', west, pipeY, -1, Math.PI / 2);
      lamps([-iz + 1.4, -0.9]);
      break;
  }
}
