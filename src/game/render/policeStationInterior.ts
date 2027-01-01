import * as THREE from 'three';
import { hasArt } from './artModels';
import { createAgentRig } from './entityMeshes';
import { dressPolice } from './policeUniform';
import { createWindowMaterial, eraGrade, glowsAtNight } from './atmosphere';
import { pickWindow } from './exteriorArt';
import { createRoomArt, hangCeiling, hangPrint, lineWall, mapFurniture, tileFloor, type RoomArt, type WallStyle } from './landmarkArt';

/** Metro Police Precinct HQ (#211) dressing, in local metres around (CX=-162, CZ=-6). */
export function dressPoliceStation(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });

  const shaped = hasArt('lm_counter');
  const front = createRoomArt(); // the entrance, seen from the street
  const room = createRoomArt();
  const at = mapFurniture(room, 'bldg_police_hq');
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
  const signFace = (title: string, sub: string, w: number, h: number, x: number, y: number, z: number, yaw: number, bothSides = false) => {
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
    const face = new THREE.MeshBasicMaterial({ map: tex });
    // a hung sign is read from behind as well
    for (const turn of bothSides ? [yaw, yaw + Math.PI] : [yaw]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face);
      m.position.set(x + Math.sin(turn) * 0.08, y, z + Math.cos(turn) * 0.08);
      m.rotation.y = turn;
      group.add(m);
    }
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

  // Exterior Walk-Up Impound Window (east facade, left/south of main doors, beside impound_counter at lx=17, lz=8)
  const yellow = std(0xe5b832, 0.72);
  const asphalt = std(0x282d35, 0.92);
  const warmGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xffe4ad, emissive: 0xffc668, roughness: 0.35 }),
    'emissiveIntensity',
    0.3,
    0.85
  );
  // Concrete walk pad connecting the impound window to the lot apron (sits cleanly above existing sidewalk at y=0.06)
  box(concrete, 7.6, 0.05, 5.4, 17.8, 0.045, 8.2);
  // A teller's booth: a lit room with an officer behind the glass, a ledge to pay over and a blue awning (#945)
  const booth = 8.2;
  box(warmGlow, 0.04, 1.75, 2.9, 14.32, 1.95, booth); // the back of the booth, lit
  box(navy, 0.66, 1.05, 3.2, 14.35, 0.525, booth); // the counter front, down to the pavement
  for (const s of [-1, 1]) box(navy, 0.66, 1.85, 0.16, 14.35, 1.97, booth + s * 1.52);
  box(darkSteel, 0.06, 0.55, 0.7, 14.36, 2.35, booth - 0.9); // the board the keys hang on
  for (const [y, z] of [[2.46, -1.1], [2.46, -0.9], [2.46, -0.7], [2.24, -1.0], [2.24, -0.8]]) box(gold, 0.04, 0.14, 0.06, 14.4, y, booth + z);
  box(darkSteel, 0.18, 0.3, 0.38, 14.44, 1.27, booth + 0.95); // their terminal, turned their way
  box(crtGlow, 0.02, 0.2, 0.28, 14.345, 1.29, booth + 0.95);
  const clerk = createAgentRig(0x1f355c, 0x101820);
  dressPolice(clerk);
  clerk.root.position.set(14.46, 0.4, booth); // on the booth's raised floor
  clerk.root.rotation.y = Math.PI / 2;
  group.add(clerk.root);
  // glass across the front in a steel frame, with a speaking grille, over the ledge and its paying slot
  const paneClear = bulletGlass.clone();
  paneClear.opacity = 0.14;
  box(paneClear, 0.03, 1.64, 2.88, 14.68, 1.92, booth);
  for (const z of [-1.46, -0.48, 0.48, 1.46]) box(darkSteel, 0.07, 1.7, 0.07, 14.68, 1.92, booth + z);
  for (const y of [1.1, 2.76]) box(darkSteel, 0.09, 0.09, 3.0, 14.68, y, booth);
  for (const y of [1.22, 1.28, 1.34]) box(steel, 0.02, 0.025, 0.26, 14.71, y, booth);
  box(steel, 0.32, 0.08, 3.2, 14.8, 1.04, booth);
  box(darkSteel, 0.14, 0.012, 0.5, 14.82, 1.085, booth);
  box(navy, 1.15, 0.16, 3.6, 14.62, 2.95, 8.2);
  box(blueBeacon, 0.08, 0.08, 3.65, 15.2, 2.95, 8.2);
  signFace('IMPOUND WINDOW', 'PAY $500 CLEAN  ·  VEHICLE RELEASE', 3.4, 0.72, 14.22, 3.45, 8.2, Math.PI / 2, true);
  light(0xffe7bd, 3.5, 10, 15.5, 2.6, 8.2);

  // Marked HCPD Impound Lot (4 bays centered at lx=25, lz=-6, 0, +6, +12 -> world x=-137, z=-12..+6)
  box(asphalt, 7.4, 0.05, 25.0, 25.0, 0.055, 3.0);
  // Yellow border stripes (west & north/south edges, east side open to drive straight out)
  box(yellow, 0.14, 0.015, 24.8, 21.4, 0.085, 3.0);
  for (const lz of [-9.0, -3.0, 3.0, 9.0, 15.0]) {
    box(yellow, 6.8, 0.015, 0.14, 25.0, 0.085, lz);
  }
  // Wheel-stops & painted bay numbers (1-4), oriented to read cleanly from the street
  for (let i = 0; i < 4; i++) {
    const lz = -6 + i * 6;
    box(yellow, 0.24, 0.12, 2.1, 22.8, 0.12, lz);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#282d35';
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = '#e5b832';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 112, 112);
      ctx.fillStyle = '#f5d061';
      ctx.font = 'bold 72px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 64, 68);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mark = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 1.15),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.rotation.z = -Math.PI / 2;
      mark.position.set(27.2, 0.09, lz);
      group.add(mark);
    }
  }
  // Low decorative steel perimeter fence on north & south ends only (west open to window, east open to road)
  const meshMat = new THREE.MeshStandardMaterial({
    color: eraGrade(0x707b88),
    roughness: 0.6,
    metalness: 0.4,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  for (const lz of [-9.55, 15.55]) {
    for (const lx of [21.4, 25.0, 28.6]) cyl(steel, 0.07, 1.65, lx, 0.825, lz, 8);
    box(steel, 7.2, 0.08, 0.08, 25.0, 1.58, lz);
    box(meshMat, 7.15, 1.4, 0.03, 25.0, 0.78, lz);
  }
  // Illuminated overhead HCPD IMPOUND LOT sign on two steel posts at the north edge
  for (const lx of [21.8, 26.2]) cyl(steel, 0.09, 3.6, lx, 1.8, -9.4, 8);
  signFace('HCPD IMPOUND LOT', 'PAY $500 CLEAN AT WINDOW OR BOOKING DESK', 5.2, 0.96, 24.0, 3.25, -9.4, 0, true);
  // Warm floodlight pole at NW corner of lot for night readability
  cyl(steel, 0.09, 5.2, 21.4, 2.6, -9.4, 8);
  box(darkSteel, 0.55, 0.16, 0.36, 21.75, 5.15, -9.4);
  box(warmGlow, 0.45, 0.08, 0.28, 21.75, 5.05, -9.4);
  light(0xffe0a8, 6, 20, 23.0, 4.6, -4.5);
  light(0xffe0a8, 5, 18, 23.0, 4.6, 8.0);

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
  const booking = at('hq_booking_counter');
  const { x: bx, z: bz } = booking;
  if (shaped) {
    const dy = booking.h + 0.08;
    booking.counter(Math.PI / 2, [0.15, 0.08, 0.15], enamel);
    for (const dz of [-1.1, 2.1]) booking.art('lm_terminal', { dx: -0.1, dy, dz, yaw: -Math.PI / 2 });
    for (const dz of [0.7, -2.7]) booking.art('lm_papers', { dx: -0.15, dy, dz, yaw: -Math.PI / 2 });
  } else {
    box(deskWood, 1.15, 0.08, 7.55, bx, 1.19, bz);
    box(std(0xd6d2c6, 0.5), 0.45, 0.38, 0.42, bx - 0.15, 1.42, bz - 1.1);
    box(crtGlow, 0.04, 0.26, 0.32, bx + 0.08, 1.44, bz - 1.1);
    box(white, 0.35, 0.06, 0.28, bx + 0.1, 1.26, bz + 0.9);
  }
  const glassX = bx + 0.45;
  box(bulletGlass, 0.06, 1.75, booking.d, glassX, 2.1, bz);
  for (const dz of [-3.65, -1.25, 1.25, 3.65]) box(darkSteel, 0.12, 1.85, 0.12, glassX, 2.1, bz + dz);
  box(darkSteel, 0.14, 0.12, booking.d + 0.1, glassX, 3.0, bz);
  signFace('BOOKING & IMPOUND', 'BAIL  ·  REPORTS  ·  VEHICLE RELEASE', 5.6, 0.95, glassX, 3.85, bz, Math.PI / 2, true);

  // Lobby waiting bench backs
  for (const id of ['hq_lobby_bench_n', 'hq_lobby_bench_s']) {
    const bench = at(id);
    if (!bench.art('lm_pew', { yaw: -Math.PI / 2, fit: [3.2, 0.55, 1] })) box(deskWood, 0.12, 0.5, bench.d, bench.x + 0.45, 0.82, bench.z);
  }

  /* ---------------- Interior: Three Holding Cells (South-West Wing) ---------------- */
  const spacing = 0.325;
  const [bars] = [1, 2, 3, 4].map((n) => {
    const part = at(`hq_cell_bars_${n}`);
    const count = Math.max(2, Math.round(part.w / spacing));
    for (let i = 0; i < count; i++) box(steel, 0.055, part.h, 0.055, part.x + (i - (count - 1) / 2) * (part.w / count), part.h / 2, part.z);
    for (const side of [-1, 1]) box(darkSteel, 0.12, part.h, 0.14, part.x + side * (part.w / 2 - 0.06), part.h / 2, part.z); // the mesh ends at a post
    for (const y of [0.15, 1.8, 3.55]) box(darkSteel, part.w, 0.09, 0.12, part.x, y, part.z);
    return part;
  });
  for (const n of [1, 2, 3]) {
    const bunk = at(`hq_cell_bunk_${n}`);
    signFace(`HOLDING CELL ${n}`, 'DETAINEES ONLY', 1.9, 0.55, bunk.x, 4.15, bars.z - 0.08, Math.PI, true);
    if (bunk.art('lm_bunk', { yaw: Math.PI, fit: [2.2, 0.52, 0.75], tint: { cloth: 0x5a6b7c, cloth_d: 0x8c9aa6 } })) {
      bunk.art('lm_toilet', { dx: 1.6, dy: 0.06, dz: 0.65, yaw: Math.PI });
      continue;
    }
    box(std(0x5a6b7c, 0.9), 2.0, 0.12, 0.65, bunk.x, 0.6, bunk.z); // bunk mattress
    box(steel, 0.48, 0.45, 0.48, bunk.x + 1.5, 0.23, bunk.z + 0.2); // stainless toilet
  }

  /* ---------------- Interior: Metro Dispatch & Detective Command (North-West Wing) ---------------- */
  // 5-screen CRT dispatch console bank
  const dispatch = at('hq_dispatch_console');
  if (shaped) {
    for (let i = 0; i < 5; i++) {
      const dz = (i - 2) * (dispatch.d / 5);
      dispatch.art('lm_dispatch', { dz, yaw: Math.PI / 2, tint: { paint: 0x4a6480, paint_d: 0x35495f } });
      if (i % 2 === 0) dispatch.art('chair_office', { dx: 1.3, dy: 0.06, dz, yaw: -Math.PI / 2 + (i - 2) * 0.12 });
    }
    const lockers = at('hq_locker_bank');
    for (let i = 0; i < 10; i++) lockers.art('lm_locker', { dx: (i - 4.5) * (lockers.w / 10), tint: { paint: 0x5f7a92, paint_d: 0x4a6278 } });
  } else {
    box(deskWood, 1.5, 0.08, 6.5, dispatch.x, 1.09, dispatch.z);
    for (let i = 0; i < 5; i++) {
      const mz = dispatch.z - 2.3 + i * 1.15;
      box(std(0xd6d2c6, 0.5), 0.46, 0.42, 0.52, dispatch.x - 0.2, 1.34, mz);
      box(crtGlow, 0.04, 0.3, 0.4, dispatch.x + 0.05, 1.35, mz);
    }
  }
  signFace('METRO DISPATCH', 'HARBOR CITY 911  ·  ALL UNITS', 6.4, 1.15, -13.6, 3.65, dispatch.z, Math.PI / 2);

  // Detective desks with glowing CRTs & chairs
  for (const id of ['hq_detective_desk_n', 'hq_detective_desk_s']) {
    const desk = at(id);
    const { x, z } = desk;
    if (desk.art('lm_steel_desk', { yaw: Math.PI, fit: [2.8, 1, 1.3], tint: { paint: 0x6d7c78, paint_d: 0x5a6965 } })) {
      desk.art('lm_terminal', { dx: -0.5, dy: desk.h, dz: -0.1 });
      if (!desk.art('chair_office', { dy: 0.06, dz: 1.1, yaw: Math.PI })) box(darkSteel, 0.55, 0.85, 0.55, x, 0.45, z + 1.05);
      continue;
    }
    box(deskWood, 2.9, 0.06, 1.4, x, 1.03, z);
    box(std(0xd6d2c6, 0.5), 0.44, 0.36, 0.38, x + 0.7, 1.24, z);
    box(crtGlow, 0.34, 0.24, 0.03, x + 0.7, 1.25, z + 0.2);
    box(white, 0.34, 0.06, 0.26, x - 0.7, 1.09, z);
    box(darkSteel, 0.55, 0.85, 0.55, x, 0.45, z + 1.05);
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
    const chart = at('hq_mugshot_wall');
    m.position.set(chart.x + 0.2, 1.45, chart.z);
    m.rotation.y = Math.PI / 2;
    group.add(m);
  }

  // Suspended interior ceiling lights
  for (const [x, z] of [[9.0, 0], [0, -4.5], [-6.5, -4.5], [-11.2, 7.6], [-6.0, 7.6], [-1.0, 7.6]] as const) {
    if (room.art('lm_striplight', x, 5.18, z, 0, [0.72, 1, 1])) {
      for (const dz of [-0.08, 0.08]) box(tubeGlow, 2.2, 0.06, 0.06, x, 5.2, z + dz);
      continue;
    }
    box(darkSteel, 2.2, 0.08, 0.28, x, 5.2, z);
    box(tubeGlow, 2.0, 0.05, 0.18, x, 5.14, z);
  }
  light(0xf4f2ea, 38, 24, 9.0, 4.3, 0);
  light(0xf4f2ea, 38, 24, -4.5, 4.3, -4.0);
  // over the west cell: from the middle one it left the far wall's lit side facing away
  light(0xe6eef4, 24, 15, -11.2, 4.2, 7.6);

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
  const sides = ['hq_cell_div_w', 'hq_cell_div_e', 'hq_cell_div_end'].map(at);
  for (const side of sides) for (const n of [1, -1] as const) lineWall(room, { axis: 'x', n, at: side.x + (n * side.w) / 2, from: side.z - side.d / 2 + 0.1, to: 11.6, top: side.h }, look);
  dressCells(group, room, sides.map((side) => side.x - side.w / 2), sides[2].x + sides[2].w / 2);
  hangCeiling(room, 'tiles', 27.28, 23.28, 0, top, 0, 0xd9d8cc, 0x9aa1a3);
  tileFloor(room, -13.64, 13.64, -11.64, 11.64, 1.2, 0xa9b1b0, 0x8f9a9c);
  room.art('lm_badge', 8, 2.1, 11.58, Math.PI, 1.7, { paint: 0x4a6480, paint_d: 0x223650 });
  for (const s of [-1, 1]) room.art('lm_flag', 8 + s * 2.2, 0.06, 11.1, Math.PI, 1, s > 0 ? { paint: 0xb03a34 } : { paint: 0x34558a });
  hangPrint(group, room, 'routes', 2.4, 1.6, -13.56, 2.4, -9.4, Math.PI / 2, 0x33475c);
  hangPrint(group, room, 'rota', 1.2, 0.95, -3, 2.4, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'planner', 1.7, 1.1, -12.2, 2.6, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'portrait', 0.8, 1.02, 4.2, 2.6, 11.56, Math.PI);
  hangPrint(group, room, 'lighthouse', 0.73, 1.02, 5.3, 2.6, 11.56, Math.PI);
  hangPrint(group, room, 'staff', 1.1, 0.72, 5.6, 2.2, -11.56, 0, 0x33475c);
  hangPrint(group, room, 'safety', 0.9, 1.2, 9, 2.3, -11.56, 0, 0x33475c);
  room.art('room_noticeboard', 13.58, 1.5, -6.4, -Math.PI / 2, 1.3);
  room.art('room_clock', 13.58, 3.1, 5.4, -Math.PI / 2, 1.4);
  room.art('room_noticeboard', -6.2, 2.5, -11.58, 0, 1.3);
  room.art('lm_extinguisher', 2.9, 1.0, -11.58);
  front.finish(group);
  room.finish(group, 80);
}

/** Paint on a wall: a stencilled word or a prisoner's tally, drawn on a clear sheet */
function wallPaint(group: THREE.Group, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, x: number, y: number, z: number, yaw: number): void {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round(256 * (h / w));
  draw(canvas.getContext('2d')!, canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.9, alphaTest: 0.4 }));
  m.position.set(x, y, z);
  m.rotation.y = yaw;
  m.receiveShadow = true;
  group.add(m);
}

/**
 * What hangs in the three cells, and on the wall the lobby sees. `east` is each cell's east wall, as the prisoner sees
 * it, and `lobby` the face of the last one on the public's side. All of it is flat to the walls or above head height.
 */
function dressCells(group: THREE.Group, room: RoomArt, east: number[], lobby: number): void {
  const back = 11.59;
  east.forEach((x, i) => {
    const wall = x - 0.04;
    const mid = x - 2.375;
    room.art('lm_vent', mid - 0.9, 2.75, back, Math.PI);
    room.art('lm_bulkhead', mid + 0.9, 3.05, back, Math.PI);
    room.art('lm_cell_mirror', mid + 1.6, 1.45, back, Math.PI);
    // stencilled as big as a door, so nobody is ever put in the wrong one
    wallPaint(group, 1.5, 0.75, (ctx, w, h) => {
      ctx.fillStyle = '#33475c';
      ctx.textAlign = 'center';
      ctx.font = `bold ${h * 0.86}px Impact, Arial Black, sans-serif`;
      ctx.fillText(`C-${i + 1}`, w / 2, h * 0.84, w * 0.94);
    }, wall, 2.5, 7.4, -Math.PI / 2);
    hangPrint(group, room, i === 1 ? 'hands' : 'staff', 0.84, 0.54, wall, 2.1, 9.1, -Math.PI / 2, 0x33475c);
    // days counted beside the bunk
    wallPaint(group, 0.9, 0.36, (ctx, w, h) => {
      ctx.strokeStyle = '#4d555c';
      ctx.lineWidth = 4;
      for (let k = 0; k < 9 + i * 4; k++) {
        const [u, v] = [(k % 10) + Math.floor((k % 10) / 5) * 0.7, Math.floor(k / 10)];
        ctx.beginPath();
        if (k % 5 === 4) { ctx.moveTo((u - 4.1) * w * 0.085 + 6, h * (0.4 + v * 0.48)); ctx.lineTo(u * w * 0.085 - 6, h * (0.08 + v * 0.48)); }
        else { ctx.moveTo((u + 0.4) * w * 0.085, h * (0.06 + v * 0.48)); ctx.lineTo((u + 0.4) * w * 0.085 + 3, h * (0.42 + v * 0.48)); }
        ctx.stroke();
      }
    }, wall, 1.55, 10.4, -Math.PI / 2);
  });
  // conduit along the west cell's outer wall, down to a junction box
  const west = -13.56;
  room.cyl(0x8d979c, 0.03, 5.9, west, 3.3, 8.6, 'z');
  for (const z of [6.2, 7.8, 9.4, 11]) room.box(0x4a535a, 0.06, 0.1, 0.05, west, 3.3, z, { finish: 'metal' });
  room.art('lm_vent', west - 0.04, 2.5, 9.6, Math.PI / 2);
  room.cyl(0x8d979c, 0.03, 0.9, west, 2.85, 6.6, 'y');
  room.box(0x5f6b71, 0.12, 0.34, 0.26, west, 2.25, 6.6, { finish: 'metal' });
  // the public's side of the end wall: the pay phone, visiting hours and the wanted board
  const front = lobby + 0.04;
  room.art('lm_payphone', front, 1.05, 6.5, Math.PI / 2);
  room.art('room_noticeboard', front, 1.55, 8.9, Math.PI / 2, 1.5);
  hangPrint(group, room, 'hours', 0.7, 0.87, front, 2.05, 7.33, Math.PI / 2, 0x33475c);
  hangPrint(group, room, 'certificate', 0.8, 0.6, front, 2.3, 10.75, Math.PI / 2);
  room.art('room_clock', front, 3.1, 8.9, Math.PI / 2, 1.2);
}
