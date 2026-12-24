import * as THREE from 'three';
import { hasArt } from './artModels';
import { createWindowMaterial, eraGrade, glowsAtNight } from './atmosphere';
import { pickWindow } from './exteriorArt';
import { createRoomArt, hangCeiling, hangPrint, lineWall, tileFloor, type WallStyle } from './landmarkArt';

/** Metro Police Precinct HQ (#211) dressing, in local metres around (CX=-162, CZ=-6). */
export function dressPoliceStation(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });

  const shaped = hasArt('lm_counter');
  const front = createRoomArt(); // the entrance, seen from the street
  const room = createRoomArt();
  const concrete = std(0xadb7c2, 0.78);
  const granite = std(0x323942, 0.5, 0.15);
  const navy = std(0x162947, 0.6, 0.2);
  const steel = std(0x5c6670, 0.4, 0.6);
  const darkSteel = std(0x283038, 0.45, 0.6);
  const gold = std(0xe0b64a, 0.32, 0.75);
  const white = std(0xf2f4f8, 0.85);
  const deskWood = std(0x4a3b2e, 0.65);

  // the same lit and dark rooms as every other building's windows
  const windowGlass = createWindowMaterial(0xffffff, 1.25);
  const blueBeacon = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x2563eb, roughness: 0.2 }),
    'emissiveIntensity',
    0.65,
    2.8
  );
  const redBeacon = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2a1f, roughness: 0.2 }),
    'emissiveIntensity',
    0.7,
    2.6
  );
  const tubeGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xdceeff, roughness: 0.35 }),
    'emissiveIntensity',
    0.45,
    1.5
  );
  const crtGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x346a68, emissive: 0x45d6b8, roughness: 0.2 }),
    'emissiveIntensity',
    0.4,
    1.25
  );
  const bulletGlass = new THREE.MeshStandardMaterial({
    color: 0x80b5c4,
    roughness: 0.08,
    metalness: 0.3,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });

  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const cyl = (mat: THREE.Material, r: number, h: number, x: number, y: number, z: number, seg = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(x, y, z);
    group.add(l);
  };
  const signFace = (title: string, sub: string, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const backing = box(navy, w + 0.24, h + 0.2, 0.14, x, y, z);
    backing.rotation.y = yaw;
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(64, Math.round(512 * (h / w)));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#142645';
    ctx.fillRect(0, 0, 512, canvas.height);
    ctx.strokeStyle = '#e0b64a';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, canvas.height - 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${Math.round(canvas.height * 0.36)}px Arial, sans-serif`;
    ctx.fillText(title, 256, canvas.height * 0.48, 464);
    ctx.fillStyle = '#f5d061';
    ctx.font = `bold ${Math.round(canvas.height * 0.2)}px Arial, sans-serif`;
    ctx.fillText(sub, 256, canvas.height * 0.78, 464);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x + Math.sin(yaw) * 0.08, y, z + Math.cos(yaw) * 0.08);
    m.rotation.y = yaw;
    group.add(m);
  };

  /* ---------------- Exterior: 1980s Metro Police HQ Facade, Blue Precinct Globes, Helipad ---------------- */
  // Granite base plinth split cleanly around east main entrance (z = -2..2) and north staff door (x = -2..2)
  const plinthX = (x0: number, x1: number, z: number) => box(granite, x1 - x0, 0.7, 0.3, (x0 + x1) / 2, 0.35, z);
  const plinthZ = (z0: number, z1: number, x: number) => box(granite, 0.3, 0.7, z1 - z0, x, 0.35, (z0 + z1) / 2);
  plinthZ(-12.15, -2.15, 14.12);
  plinthZ(2.15, 12.15, 14.12);
  plinthZ(-12.15, 12.15, -14.12);
  plinthX(-14.15, -2.15, -12.12);
  plinthX(2.15, 14.15, -12.12);
  plinthX(-14.15, 14.15, 12.12);

  // Concrete horizontal belt courses & roofline cornice
  for (const y of [4.8, 9.6, 14.9]) {
    for (const [w, d, x, z] of [
      [28.6, 0.42, 0, -12.14],
      [28.6, 0.42, 0, 12.14],
      [0.42, 24.6, -14.14, 0],
      [0.42, 24.6, 14.14, 0],
    ] as const) {
      box(y > 14 ? navy : concrete, w, y > 14 ? 0.55 : 0.28, d, x, y, z);
    }
  }
  // Blue police stripe band along the top
  for (const [w, d, x, z] of [
    [28.7, 0.14, 0, -12.22],
    [28.7, 0.14, 0, 12.22],
    [0.14, 24.7, -14.22, 0],
    [0.14, 24.7, 14.22, 0],
  ] as const) {
    box(blueBeacon, w, 0.16, d, x, 14.55, z);
  }

  // East Main Precinct Entrance: canopy, steel columns, illuminated sign, twin blue precinct beacon globes
  box(navy, 3.6, 0.45, 9.2, 15.8, 3.85, 0);
  box(blueBeacon, 0.12, 0.14, 9.3, 17.62, 3.85, 0);
  for (const z of [-4.2, 4.2]) {
    box(steel, 0.26, 3.65, 0.26, 17.3, 1.82, z);
    // Iconic blue precinct entrance globes on granite pedestals
    if (!front.art('lm_precinct_lamp', 17.9, 0, z * 0.72)) box(granite, 0.65, 1.4, 0.65, 17.9, 0.7, z * 0.72);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), blueBeacon);
    globe.position.set(17.9, 1.72, z * 0.72);
    group.add(globe);
  }
  signFace('METRO POLICE PRECINCT', 'HCPD HEADQUARTERS  ·  IMPOUND & BAIL', 8.8, 1.35, 17.62, 4.85, 0, Math.PI / 2);
  // Brass/steel door frames (east main & north booking)
  for (const z of [-2.05, 2.05]) box(steel, 0.42, 3.5, 0.18, 14.0, 1.75, z);
  box(steel, 0.44, 0.2, 4.28, 14.0, 3.5, 0);
  for (const x of [-2.05, 2.05]) box(steel, 0.18, 3.5, 0.42, x, 1.75, -12.0);
  box(steel, 4.28, 0.2, 0.44, 0, 3.5, -12.0);
  signFace('BOOKING & STAFF', 'PRISONER INTAKE  ·  NORTH ENTRY', 4.6, 0.85, 0, 4.3, -12.22, Math.PI);
  light(0xd8ecff, 8, 16, 16.5, 3.3, 0);
  light(0xd8ecff, 5, 10, 0, 3.3, -13.5);

  // Multi-story mullioned precinct windows on all 4 facades
  const hqWin = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    const pane = new THREE.BoxGeometry(w, h, 0.08);
    pickWindow(pane, `police${x},${y},${z}`);
    wg.add(new THREE.Mesh(pane, windowGlass));
    for (const [fw, fh, fx, fy] of [
      [w + 0.14, 0.09, 0, h / 2],
      [w + 0.14, 0.09, 0, -h / 2],
      [0.09, h, -w / 2, 0],
      [0.09, h, w / 2, 0],
      [0.05, h, 0, 0],
    ] as const) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.14), darkSteel);
      f.position.set(fx, fy, 0.02);
      wg.add(f);
    }
    group.add(wg);
  };
  for (const y of [7.2, 12.1]) {
    for (const z of [-8.5, -3.0, 3.0, 8.5]) {
      hqWin(3.2, 2.2, 14.05, y, z, Math.PI / 2);
      hqWin(3.2, 2.2, -14.05, y, z, -Math.PI / 2);
    }
    for (const x of [-9.5, -3.2, 3.2, 9.5]) {
      hqWin(3.4, 2.2, x, y, -12.05, Math.PI);
      hqWin(3.4, 2.2, x, y, 12.05, 0);
    }
  }
  for (const z of [-8.2, 8.2]) hqWin(3.4, 2.2, 14.05, 2.2, z, Math.PI / 2);

  // Roof helipad H-marking + communications mast
  const padRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 4.7, 24), std(0xe0b64a, 0.6));
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(0, 15.04, 0);
  group.add(padRing);
  box(gold, 0.45, 0.04, 3.8, -1.2, 15.04, 0);
  box(gold, 0.45, 0.04, 3.8, 1.2, 15.04, 0);
  box(gold, 2.4, 0.04, 0.45, 0, 15.04, 0);
  cyl(steel, 0.14, 7.5, -10.5, 18.75, -8.5, 8);
  box(redBeacon, 0.32, 0.32, 0.32, -10.5, 22.65, -8.5);

  /* ---------------- Interior: Public Lobby, Booking & Impound Desk ---------------- */
  // HCPD Gold Star Shield Seal on lobby floor, laid on the slab, whose top is at 0.06
  cyl(navy, 1.9, 0.03, 9.2, 0.065, 0, 24);
  cyl(gold, 1.35, 0.035, 9.2, 0.07, 0, 24);
  cyl(navy, 0.9, 0.04, 9.2, 0.073, 0, 24);

  // Booking & Impound Counter: top, bulletproof glass partition, mullions, CRT monitors, sign
  const enamel = { wood: 0x4a6480, trim: 0x2c3d52, top: 0xb58d5c };
  if (shaped) {
    room.counter(4.5, 1.5, 7.55, 1.23, 1.15, Math.PI / 2, enamel);
    for (const z of [0.4, 3.6]) room.art('lm_terminal', 4.4, 1.23, z, -Math.PI / 2);
    for (const z of [2.2, -1.2]) room.art('lm_papers', 4.35, 1.23, z, -Math.PI / 2);
  } else {
    box(deskWood, 1.15, 0.08, 7.55, 4.5, 1.19, 1.5);
    box(std(0xd6d2c6, 0.5), 0.45, 0.38, 0.42, 4.35, 1.42, 0.4);
    box(crtGlow, 0.04, 0.26, 0.32, 4.58, 1.44, 0.4);
    box(white, 0.35, 0.06, 0.28, 4.6, 1.26, 2.4);
  }
  box(bulletGlass, 0.06, 1.75, 7.4, 4.95, 2.1, 1.5);
  for (const z of [-2.15, 0.25, 2.75, 5.15]) box(darkSteel, 0.12, 1.85, 0.12, 4.95, 2.1, z);
  box(darkSteel, 0.14, 0.12, 7.5, 4.95, 3.0, 1.5);
  signFace('BOOKING & IMPOUND', 'BAIL  ·  REPORTS  ·  VEHICLE RELEASE', 5.6, 0.95, 4.95, 3.85, 1.5, Math.PI / 2);

  // Lobby waiting bench backs
  for (const z of [-7.8, 7.8]) if (!room.art('lm_pew', 10.6, 0, z, -Math.PI / 2)) box(deskWood, 0.12, 0.5, 3.2, 11.05, 0.82, z);

  /* ---------------- Interior: Three Holding Cells (South-West Wing) ---------------- */
  for (let i = 0; i < 46; i++) box(steel, 0.055, 3.6, 0.055, -13.4 + i * 0.325, 1.8, 5.5);
  for (const y of [0.15, 1.8, 3.55]) box(darkSteel, 15.1, 0.09, 0.12, -6.0, y, 5.5);
  for (const [lx, n] of [[-11.0, 1], [-6.0, 2], [-1.0, 3]] as const) {
    signFace(`HOLDING CELL ${n}`, 'DETAINEES ONLY', 1.9, 0.55, lx, 4.15, 5.42, Math.PI);
    if (room.art('lm_bunk', lx, 0, 10.6, Math.PI, 1, { cloth: 0x5a6b7c, cloth_d: 0x8c9aa6 })) {
      room.art('lm_toilet', lx + 1.6, 0.06, 11.25, Math.PI);
      continue;
    }
    box(std(0x5a6b7c, 0.9), 2.0, 0.12, 0.65, lx, 0.6, 10.6); // bunk mattress
    box(steel, 0.48, 0.45, 0.48, lx + 1.5, 0.23, 10.8); // stainless toilet
  }

  /* ---------------- Interior: Metro Dispatch & Detective Command (North-West Wing) ---------------- */
  // 5-screen CRT dispatch console bank
  if (shaped) {
    for (let i = 0; i < 5; i++) {
      room.art('lm_dispatch', -10.2, 0, -7.06 + i * 1.28, Math.PI / 2, 1, { paint: 0x4a6480, paint_d: 0x35495f });
      if (i % 2 === 0) room.art('chair_office', -8.9, 0.06, -7.06 + i * 1.28, -Math.PI / 2 + (i - 2) * 0.12);
    }
    for (let i = 0; i < 10; i++) room.art('lm_locker', -9.54 + i * 0.52, 0, -11.2, 0, 1, { paint: 0x5f7a92, paint_d: 0x4a6278 });
  } else {
    box(deskWood, 1.5, 0.08, 6.5, -10.2, 1.09, -4.5);
    for (let i = 0; i < 5; i++) {
      const mz = -6.8 + i * 1.15;
      box(std(0xd6d2c6, 0.5), 0.46, 0.42, 0.52, -10.4, 1.34, mz);
      box(crtGlow, 0.04, 0.3, 0.4, -10.15, 1.35, mz);
    }
  }
  signFace('METRO DISPATCH', 'HARBOR CITY 911  ·  ALL UNITS', 6.4, 1.15, -13.6, 3.65, -4.5, Math.PI / 2);

  // Detective desks with glowing CRTs & chairs
  for (const z of [-6.5, -2.2]) {
    if (room.art('lm_steel_desk', -3.5, 0, z, Math.PI, 1, { paint: 0x6d7c78, paint_d: 0x5a6965 })) {
      room.art('lm_terminal', -4.0, 1.0, z - 0.1);
      if (!room.art('chair_office', -3.5, 0.06, z + 1.1, Math.PI)) box(darkSteel, 0.55, 0.85, 0.55, -3.5, 0.45, z + 1.05);
      continue;
    }
    box(deskWood, 2.9, 0.06, 1.4, -3.5, 1.03, z);
    box(std(0xd6d2c6, 0.5), 0.44, 0.36, 0.38, -2.8, 1.24, z);
    box(crtGlow, 0.34, 0.24, 0.03, -2.8, 1.25, z + 0.2);
    box(white, 0.34, 0.06, 0.26, -4.2, 1.09, z);
    box(darkSteel, 0.55, 0.85, 0.55, -3.5, 0.45, z + 1.05);
  }

  // Mugshot height-chart wall & overhead fluorescent troffers
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e8ecf0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 16px monospace';
    for (let i = 1; i <= 7; i++) {
      const y = 256 - i * 32;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      ctx.fillText(`${4 + Math.floor(i / 2)}'${(i % 2) * 6}"`, 10, y - 4);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.5), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(-12.9, 1.45, 2.2);
    m.rotation.y = Math.PI / 2;
    group.add(m);
  }

  // Suspended interior ceiling lights
  for (const [x, z] of [[9.0, 0], [0, -4.5], [-6.5, -4.5], [-6.0, 7.5]] as const) {
    if (room.art('lm_striplight', x, 5.18, z, 0, [0.72, 1, 1])) {
      for (const dz of [-0.08, 0.08]) box(tubeGlow, 2.2, 0.06, 0.06, x, 5.2, z + dz);
      continue;
    }
    box(darkSteel, 2.2, 0.08, 0.28, x, 5.2, z);
    box(tubeGlow, 2.0, 0.05, 0.18, x, 5.14, z);
  }
  light(0xf4f2ea, 38, 24, 9.0, 4.3, 0);
  light(0xf4f2ea, 38, 24, -4.5, 4.3, -4.0);
  light(0xe6eef4, 15, 14, -6.0, 4.2, 7.5);

  // Painted block walls and an office ceiling: without one the lights hang in the dark under the helipad
  const look: WallStyle = { kind: 'block', wall: 0xcfd3cf, dado: 0x4f6a86, rail: 0xd8ad49, trim: 0x33475c };
  const top = 5.7;
  for (const s of [-1, 1] as const) {
    const [from, to] = s < 0 ? [-11.64, -2.2] : [2.2, 11.64];
    lineWall(room, { axis: 'x', n: -1, at: 13.64, from, to, top }, look);
    lineWall(room, { axis: 'z', n: 1, at: -11.64, from: s < 0 ? -13.64 : 2.2, to: s < 0 ? -2.2 : 13.64, top }, look);
  }
  lineWall(room, { axis: 'x', n: -1, at: 13.64, from: -2.2, to: 2.2, y0: 3.75, top }, look);
  lineWall(room, { axis: 'z', n: 1, at: -11.64, from: -2.2, to: 2.2, y0: 3.75, top }, look);
  lineWall(room, { axis: 'z', n: -1, at: 11.64, from: -13.64, to: 13.64, top }, look);
  lineWall(room, { axis: 'x', n: 1, at: -13.64, from: -11.64, to: 11.64, top }, look);
  // the cells' side walls, painted to match
  for (const x of [-8.5, -3.5, 1.5]) for (const n of [1, -1] as const) lineWall(room, { axis: 'x', n, at: x + n * 0.125, from: 5.6, to: 11.6, top: 3.6 }, look);
  hangCeiling(room, 'tiles', 27.28, 23.28, 0, top, 0, 0xd9d8cc, 0x9aa1a3);
  tileFloor(room, -13.64, 13.64, -11.64, 11.64, 1.2, 0xa9b1b0, 0x8f9a9c);
  room.art('lm_badge', 8, 2.1, 11.58, Math.PI, 1.7, { paint: 0x4a6480, paint_d: 0x223650 });
  for (const s of [-1, 1]) room.art('lm_flag', 8 + s * 2.2, 0.06, 11.1, Math.PI, 1, s > 0 ? { paint: 0xb03a34 } : { paint: 0x34558a });
  hangPrint(group, room, 'routes', 2.4, 1.6, -13.56, 2.4, -9.4, Math.PI / 2, 0x33475c);
  hangPrint(group, room, 'rota', 1.2, 0.95, -3, 2.4, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'planner', 1.7, 1.1, -12.2, 2.6, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'portrait', 0.8, 1.02, 4.2, 2.6, 11.56, Math.PI);
  hangPrint(group, room, 'portrait', 0.8, 1.02, 5.3, 2.6, 11.56, Math.PI);
  hangPrint(group, room, 'staff', 1.1, 0.72, 5.6, 2.2, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'safety', 0.9, 1.2, 9, 2.3, -11.56, 0, 0x33475c);
  room.art('room_noticeboard', 13.58, 1.5, -6.4, -Math.PI / 2, 1.3);
  room.art('room_clock', 13.58, 3.1, 5.4, -Math.PI / 2, 1.4);
  room.art('room_noticeboard', -6.2, 2.5, -11.58, 0, 1.3);
  room.art('lm_extinguisher', 2.9, 1.0, -11.58);
  front.finish(group);
  room.finish(group, 80);
}
