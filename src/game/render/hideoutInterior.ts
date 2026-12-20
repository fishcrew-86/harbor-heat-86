import * as THREE from 'three';
import { getHideoutListing, hideoutBackYaw, hideoutHasRearDoor, hideoutKeypadLocal } from '../data/hideoutCatalog';
import type { BuildingDef } from '../data/types';
import { eraGrade, glowsAtNight } from './atmosphere';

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
  const screenGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, roughness: 0.25 }),
    'emissiveIntensity',
    0.7,
    1.5
  );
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
  const backZ = hd - wallT - 0.9;
  const deskX = listing?.tier === 3 ? 2.4 : 1.2;
  // Terminal desk with dual glowing CRT monitors
  box(darkSteel, 3.4, 1.05, 1.3, deskX, 0.525, backZ - 0.3);
  box(wood, 3.5, 0.08, 1.4, deskX, 1.08, backZ - 0.3);
  box(darkSteel, 1.35, 0.78, 0.38, deskX - 0.55, 1.5, backZ - 0.1);
  box(screenGlow, 1.18, 0.58, 0.04, deskX - 0.55, 1.52, backZ - 0.31);
  box(darkSteel, 0.72, 0.56, 0.36, deskX + 0.82, 1.38, backZ - 0.1);
  box(screenGlow, 0.58, 0.4, 0.04, deskX + 0.82, 1.4, backZ - 0.3);
  labelPlate('HIDEOUT TERMINAL', '[U] PRINTERS  ·  FLEET  ·  STASH', 2.8, 0.58, deskX, 2.55, backWallZ, Math.PI);

  // Item Placement Workbench along the east wall (clear visual surface for placed loot)
  const benchX = sideWallX - 0.7;
  box(darkSteel, 1.2, 0.9, 4.2, benchX, 0.45, 0.8);
  box(wood, 1.32, 0.08, 4.35, benchX, 0.94, 0.8);
  box(steel, 0.12, 1.5, 4.3, sideWallX - 0.06, 1.7, 0.8);
  labelPlate('ITEM BENCH', '[Q] PLACE LOOT  ·  SAVES HERE', 2.6, 0.52, sideWallX, 2.7, 0.8, -Math.PI / 2);

  // Overhead industrial fluorescent ceiling lights
  const ceilY = Math.min(h - 0.35, 5.4);
  for (const lz of [-2.4, 2.8]) {
    box(darkSteel, 3.2, 0.1, 0.32, 0, ceilY, lz);
    box(tubeGlow, 3.0, 0.05, 0.2, 0, ceilY - 0.06, lz);
  }
  const mainLight = new THREE.PointLight(0xeef6ff, 9, 20, 1.5);
  mainLight.position.set(0, ceilY - 0.4, 1.0);
  root.add(mainLight);

  /* ---------------- Tiered Hidden Storage Visuals ---------------- */
  // Doorway For Sale / Access Keypad beside the primary entrance (ADR-022)
  const { lx: kpX, lz: kpZ } = hideoutKeypadLocal(b);
  box(darkSteel, 0.42, 0.56, 0.12, kpX, 1.45, kpZ);
  box(keypadGlow, 0.26, 0.18, 0.04, kpX, 1.56, kpZ + 0.06);

  const rearOpen = hideoutHasRearDoor(b);
  if (listing?.storageKind === 'hidden_room' && !rearOpen) {
    // TIER 3: Secret False-Wall Hidden Room in the back-west corner (sliding panel doorway)
    const roomW = 5.6;
    const roomD = 4.6;
    const roomWallZ = hd - roomD;
    const roomWallX = -hw + roomW;
    // East partition wall separating the Hidden Room from the main bay
    box(wallMat, 0.28, 3.6, roomD, roomWallX, 1.8, hd - roomD / 2);
    // Front false wall with a 2.1 m wide concealed sliding-panel doorway
    box(wallMat, 1.6, 3.6, 0.28, -hw + 0.8, 1.8, roomWallZ);
    box(wallMat, 1.9, 3.6, 0.28, roomWallX - 0.95, 1.8, roomWallZ);
    box(wallMat, 2.2, 0.85, 0.28, -hw + 2.65, 3.18, roomWallZ);
    box(wallMat, roomW + 0.2, 0.22, roomD + 0.2, -hw + roomW / 2, 3.68, hd - roomD / 2);
    // The simulation drives this panel independently of the static interior.
    const panel = box(darkSteel, 2.1, 2.72, 0.14, -hw + 2.65, 1.38, roomWallZ - 0.2);
    panel.userData.secretDoor = b.id;
    for (const side of [-1, 1]) {
      box(steel, .32, .52, .08, -hw + 1.42, 1.4, roomWallZ + side * .17);
      box(keypadGlow, .2, .1, .04, -hw + 1.42, 1.5, roomWallZ + side * .22);
    }
    box(brass, 4.4, 0.08, 0.14, -hw + 3.2, 2.8, roomWallZ - 0.18);
    labelPlate('SECRET HIDDEN ROOM', 'TIER 3  ·  8 RAID-PROOF SLOTS', 2.8, 0.62, -hw + 2.7, 3.22, roomWallZ - 0.2, Math.PI);

    // Inside the Hidden Room: heavy double-door vault safe + 3-tier steel stash shelving + warm amber lighting
    const safeX = -hw + 2.8;
    const safeZ = hd - 1.2;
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
    box(amberGlow, 1.8, 0.06, 0.22, -hw + 2.8, 3.48, hd - 2.3);
    const roomLight = new THREE.PointLight(0xffd28a, 8, 10, 1.5);
    roomLight.position.set(-hw + 2.8, 3.1, hd - 2.3);
    root.add(roomLight);
  } else if (listing?.storageKind === 'wall_safe') {
    // TIER 2: Concealed Wall Safe recessed into a walnut wall cabinet with swung-open framed cover
    const sx = -hw + 2.5;
    const sz = hd - 1.05;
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
    labelPlate('CONCEALED WALL SAFE', 'TIER 2  ·  4 RAID-PROOF SLOTS', 2.4, 0.56, sx, 2.75, backWallZ, Math.PI);
    const safeLight = new THREE.PointLight(0xffd9a0, 5, 8, 1.5);
    safeLight.position.set(sx, 2.4, sz - 1.1);
    root.add(safeLight);
  } else {
    // TIER 1: Recessed Floorboard Hidden Safe tucked beside the desk on the back-west wall
    const sx = -hw + 3.4;
    const sz = hd - 1.25;
    box(safeSteel, 1.35, 1.25, 1.05, sx, 0.625, sz);
    box(brass, 1.4, 0.05, 1.08, sx, 1.27, sz);
    cyl(brass, 0.2, 0.07, sx - 0.12, 0.68, sz - 0.55, 'z');
    box(keypadGlow, 0.18, 0.11, 0.04, sx + 0.34, 0.88, sz - 0.54);
    labelPlate('FLOORBOARD SAFE', 'TIER 1  ·  2 RAID-PROOF SLOTS', 2.2, 0.52, sx, 1.88, backWallZ, Math.PI);
    const safeLight = new THREE.PointLight(0xd8f3ff, 4, 7, 1.5);
    safeLight.position.set(sx, 1.8, sz - 1.0);
    root.add(safeLight);
  }
}
