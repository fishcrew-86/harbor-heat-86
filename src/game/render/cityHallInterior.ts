import * as THREE from 'three';
import { hasArt } from './artModels';
import { eraGrade, glowsAtNight } from './atmosphere';
import { createRoomArt, hangCeiling, hangPrint, lineWall, pilasters, tileFloor, type WallStyle } from './landmarkArt';

/** Harbor City Hall & Courthouse (#209) dressing, in local metres around (CX, CZ). */
export function dressCityHall(group: THREE.Group): void {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });

  const shaped = hasArt('lm_counter');
  const front = createRoomArt(); // the portico, seen from the street
  const room = createRoomArt();
  const limestone = std(0xe4dccb, 0.78);
  const granite = std(0x3a3d42, 0.5, 0.12);
  const navy = std(0x1b2e4b, 0.65, 0.15);
  const mahogany = std(0x4c2b1c, 0.55, 0.08);
  const gold = std(0xd8ad49, 0.32, 0.75);
  const steel = std(0x5d6770, 0.42, 0.6);
  const crimson = std(0x7c1d28, 0.9);
  const marble = std(0xebe5d8, 0.45, 0.05);
  const white = std(0xf4f1ea, 0.85);
  const leather = std(0x281e1a, 0.6);

  const windowGlass = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x4b748f, roughness: 0.14, metalness: 0.5, emissive: 0xffc478 }),
    'emissiveIntensity',
    0.03,
    0.72
  );
  const lampGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xfff2d2, emissive: 0xffd28a, roughness: 0.3 }),
    'emissiveIntensity',
    0.35,
    1.9
  );
  const crtGlow = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0x3b6e6c, emissive: 0x52c4b0, roughness: 0.2 }),
    'emissiveIntensity',
    0.35,
    1.1
  );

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
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(x, y, z);
    group.add(l);
  };
  const signFace = (
    title: string,
    sub: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    bg = '#1b2e4b'
  ) => {
    box(navy, w + 0.24, h + 0.2, 0.12, x, y, z);
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.max(64, Math.round(512 * (h / w)));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, canvas.height);
    ctx.strokeStyle = '#d8ad49';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, canvas.height - 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff8e6';
    ctx.font = `bold ${Math.round(canvas.height * 0.36)}px Georgia, serif`;
    ctx.fillText(title, 256, canvas.height * 0.48, 464);
    ctx.fillStyle = '#f0cc75';
    ctx.font = `bold ${Math.round(canvas.height * 0.2)}px Arial, sans-serif`;
    ctx.fillText(sub, 256, canvas.height * 0.78, 464);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(x + Math.sin(yaw) * 0.07, y, z + Math.cos(yaw) * 0.07);
    m.rotation.y = yaw;
    group.add(m);
  };

  /* ---------------- Exterior: Classical Civic Portico, Cornice, Windows, Flagpoles ---------------- */
  // Granite plinth split cleanly around north front entrance (x = -2..2) and east side entrance (z = -2..2)
  const plinthX = (x0: number, x1: number, z: number) => box(granite, x1 - x0, 0.65, 0.3, (x0 + x1) / 2, 0.325, z);
  const plinthZ = (z0: number, z1: number, x: number) => box(granite, 0.3, 0.65, z1 - z0, x, 0.325, (z0 + z1) / 2);
  plinthX(-15.15, -2.15, -11.12);
  plinthX(2.15, 15.15, -11.12);
  plinthX(-15.15, 15.15, 11.12);
  plinthZ(-11.15, 11.15, -15.12);
  plinthZ(-11.15, -2.15, 15.12);
  plinthZ(2.15, 11.15, 15.12);

  // Classical roof cornice & frieze all round
  for (const [w, d, x, z] of [
    [30.8, 0.55, 0, -11.18],
    [30.8, 0.55, 0, 11.18],
    [0.55, 22.8, -15.18, 0],
    [0.55, 22.8, 15.18, 0],
  ] as const) {
    box(limestone, w, 0.48, d, x, 8.95, z);
    box(navy, w - 0.2, 0.14, d - 0.1, x, 8.62, z);
  }

  // Grand North Portico (6 fluted limestone columns, pediment, entablature, lanterns)
  box(granite, 21.6, 0.16, 4.4, 0, 0.08, -13.1); // portico stone apron
  for (const x of [-9.4, -6.0, -2.7, 2.7, 6.0, 9.4]) {
    if (front.art('lm_column', x, 0.16, -14.6)) continue;
    box(limestone, 0.95, 0.45, 0.95, x, 0.38, -14.6); // plinth base
    cyl(limestone, 0.34, 6.2, x, 3.7, -14.6, 12); // shaft
    box(limestone, 0.98, 0.35, 0.98, x, 6.95, -14.6); // capital
  }
  box(limestone, 21.8, 0.95, 4.8, 0, 7.6, -13.2); // portico entablature slab
  box(gold, 21.9, 0.1, 4.9, 0, 7.12, -13.2); // gold trim frieze
  // Classical pediment over the portico
  if (!front.art('lm_pediment', 0, 8.08, -15.15, Math.PI)) {
    for (let i = 0; i < 6; i++) box(limestone, 21.4 - i * 3.1, 0.32, 0.55, 0, 8.24 + i * 0.32, -15.35);
  }
  signFace('HARBOR CITY HALL', 'COURTHOUSE  ·  COMMUNITY SERVICE', 12.2, 1.5, 0, 7.62, -15.65, Math.PI);
  // Portico bronze lanterns & warm glow
  for (const x of [-2.6, 2.6]) {
    if (front.art('lm_lantern', x, 3.2, -11.0, Math.PI, 1.2)) continue;
    box(gold, 0.28, 0.46, 0.28, x, 3.85, -11.35);
    box(lampGlow, 0.2, 0.34, 0.2, x, 3.85, -11.35);
  }
  light(0xffe0a8, 7, 15, 0, 5.4, -13.4);

  // Brass main entrance door frame (north) & staff door frame (east)
  for (const x of [-2.05, 2.05]) box(gold, 0.18, 3.55, 0.42, x, 1.77, -11.0);
  box(gold, 4.28, 0.2, 0.44, 0, 3.55, -11.0);
  for (const z of [-2.05, 2.05]) box(steel, 0.42, 3.55, 0.18, 15.0, 1.77, z);
  box(steel, 0.44, 0.2, 4.28, 15.0, 3.55, 0);
  signFace('CITY CLERK', 'COMMUNITY SERVICE  ·  ENTRANCE', 4.0, 0.85, 15.22, 4.3, 0, Math.PI / 2);
  light(0xffe0a8, 4, 9, 16.4, 3.4, 0);

  // Twin flagpoles flanking the portico
  for (const [x, flagCol] of [[-12.8, 0x2a4f8f], [12.8, 0xb83030]] as const) {
    box(granite, 0.8, 0.5, 0.8, x, 0.25, -14.6);
    cyl(steel, 0.06, 8.6, x, 4.7, -14.6, 8);
    cyl(gold, 0.13, 0.22, x, 9.05, -14.6, 8);
    box(std(flagCol, 0.8), 1.65, 0.95, 0.05, x + 0.85, 8.35, -14.6);
    box(gold, 0.45, 0.45, 0.06, x + 0.85, 8.35, -14.6);
  }

  // Tall mullioned civic windows on all 4 facades
  const civicWindow = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    wg.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), windowGlass));
    const frame = (fw: number, fh: number, fx: number, fy: number) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.16), granite);
      f.position.set(fx, fy, 0.02);
      wg.add(f);
    };
    frame(w + 0.16, 0.1, 0, h / 2);
    frame(w + 0.16, 0.1, 0, -h / 2);
    frame(0.1, h, -w / 2, 0);
    frame(0.1, h, w / 2, 0);
    frame(0.06, h, 0, 0);
    frame(w, 0.06, 0, h * 0.18);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.32, 0.12, 0.28), limestone);
    sill.position.set(0, -h / 2 - 0.08, 0.06);
    wg.add(sill);
    group.add(wg);
  };
  for (const x of [-11.5, -5.8, 5.8, 11.5]) {
    civicWindow(2.4, 3.2, x, 3.2, -11.04, Math.PI);
    civicWindow(2.4, 3.2, x, 3.2, 11.04, 0);
  }
  for (const z of [-6.5, 0, 6.5]) civicWindow(2.4, 3.2, -15.04, 3.2, z, -Math.PI / 2);
  for (const z of [-6.5, 6.5]) civicWindow(2.4, 3.2, 15.04, 3.2, z, Math.PI / 2);

  /* ---------------- Interior: Public Rotunda Lobby (North) ---------------- */
  // Floors lie on the slab, whose top is at 0.06
  // Checkered marble in the lobby round the civic seal, parquet in the courtroom
  tileFloor(room, -14.64, 14.64, -10.64, -1.5, 1.45, 0xe9e2d2, 0xbfb29b);
  tileFloor(room, -14.64, 14.64, -1.5, 10.64, 0.98, 0xa8774c, 0x966741);
  cyl(navy, 1.75, 0.03, 0, 0.071, -6.0, 24);
  cyl(gold, 1.25, 0.035, 0, 0.073, -6.0, 24);
  cyl(navy, 0.85, 0.04, 0, 0.075, -6.0, 24);

  // City Clerk / Community Service counter
  if (shaped) {
    room.counter(-9.2, -5.8, 5.7, 1.18, 1.12, Math.PI);
    room.art('lm_terminal', -10.5, 1.18, -5.7);
    room.art('lm_papers', -8.2, 1.18, -5.8, Math.PI);
    room.art('lm_papers', -7.3, 1.18, -5.65, 2.6);
    for (const dx of [-1.6, 1.4]) room.art('lm_court_chair', -9.2 + dx, 0.06, -4.6, Math.PI);
  } else {
    // City Clerk / Community Service counter details
    box(marble, 5.7, 0.08, 1.12, -9.2, 1.14, -5.8);
    box(gold, 5.7, 0.06, 0.06, -9.2, 1.24, -6.28);
    box(std(0xd6d2c6, 0.5), 0.48, 0.38, 0.4, -10.5, 1.37, -5.8);
    box(crtGlow, 0.36, 0.26, 0.04, -10.5, 1.38, -5.58);
    box(white, 0.4, 0.08, 0.3, -8.2, 1.22, -5.8);
  }
  // Community Service trash-bag dispenser bin beside the clerk desk
  box(navy, 0.8, 0.9, 0.7, -12.6, 0.45, -5.8);
  box(gold, 0.84, 0.08, 0.74, -12.6, 0.92, -5.8);
  signFace('CITY CLERK', 'PERMITS  ·  COMMUNITY SERVICE', 5.2, 0.95, -9.2, 3.6, -1.72, Math.PI);
  signFace('COURTROOM 1', 'HARBOR COUNTY SUPERIOR COURT', 4.8, 0.9, 0, 4.4, -1.72, Math.PI);

  // Lobby waiting benches backs & armrests
  for (const z of [-7.8, -4.4]) {
    if (room.art('lm_pew', 8.5, 0, z, Math.PI)) continue;
    box(mahogany, 3.2, 0.55, 0.1, 8.5, 0.82, z + 0.3);
    for (const dx of [-1.55, 1.55]) box(gold, 0.08, 0.4, 0.65, 8.5 + dx, 0.72, z);
  }
  light(0xfff1d6, 44, 32, 0, 4.2, -6.0);

  /* ---------------- Interior: Harbor County Courtroom (South) ---------------- */
  // Crimson center carpet runner & mahogany wall wainscoting
  box(crimson, 3.6, 0.03, 11.4, 0, 0.07, 4.2);
  box(gold, 3.8, 0.02, 11.4, 0, 0.065, 4.2);
  // Panelled in mahogany to shoulder height, with a coffered ceiling over both rooms
  const lobbyLook: WallStyle = { kind: 'wainscot', wall: 0xe6dcc6, dado: 0x7d4b32, rail: 0xc79f58, trim: 0x6a3f2a, dadoH: 1.3 };
  const courtLook: WallStyle = { ...lobbyLook, dadoH: 2.2 };
  const top = 8.4;
  const PILASTER = 0xd8ccb2;
  for (const s of [-1, 1] as const) {
    const [from, to] = s < 0 ? [-14.64, -2.5] : [2.5, 14.64]; // either side of the way through to the court
    lineWall(room, { axis: 'z', n: -1, at: -1.68, from, to, top }, lobbyLook);
    lineWall(room, { axis: 'z', n: 1, at: -1.32, from, to, top }, courtLook);
    lineWall(room, { axis: 'z', n: 1, at: -10.64, from: s < 0 ? -14.64 : 2.15, to: s < 0 ? -2.15 : 14.64, top }, lobbyLook);
    pilasters(room, 'z', -1, -1.68, [s * 2.95, s * 5.9, s * 12.7], top, PILASTER);
    pilasters(room, 'z', 1, -10.64, [s * 3.1, s * 8.6], top, PILASTER);
    pilasters(room, 'z', 1, -1.32, [s * 2.95, s * 9.6], top, PILASTER);
  }
  lineWall(room, { axis: 'z', n: 1, at: -10.64, from: -2.15, to: 2.15, y0: 3.75, top }, lobbyLook);
  lineWall(room, { axis: 'z', n: -1, at: 10.64, from: -14.64, to: 14.64, top }, courtLook);
  pilasters(room, 'z', -1, 10.64, [-9.6, -4.4, 4.4, 9.6], top, PILASTER);
  lineWall(room, { axis: 'x', n: 1, at: -14.64, from: -10.64, to: -1.68, top }, lobbyLook);
  lineWall(room, { axis: 'x', n: 1, at: -14.64, from: -1.32, to: 10.64, top }, courtLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: -10.64, to: -2.2, top }, lobbyLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: 2.2, to: 10.64, top }, courtLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: -2.2, to: 2.2, y0: 3.75, top }, courtLook);
  pilasters(room, 'x', 1, -14.64, [-6.1, 1.2, 7.6], top, PILASTER);
  pilasters(room, 'x', -1, 14.64, [-6.1, 4.2, 7.6], top, PILASTER);
  hangCeiling(room, 'coffers', 29.28, 8.96, 0, top, -6.16, 0xe9e0cc, 0xcdbfa2);
  hangCeiling(room, 'coffers', 29.28, 11.96, 0, top, 4.66, 0xe9e0cc, 0xcdbfa2);
  // Raised Judge's Bench + high-back leather chair + gavel + Superior Court emblem wall
  if (shaped) {
    room.counter(0, 7.8, 6.4, 1.45, 1.95, Math.PI);
    room.art('lm_judge_chair', 0, 0.06, 9.4, Math.PI);
    room.art('lm_gavel', -0.7, 1.45, 7.7, 2.6);
    room.art('lm_papers', 0.7, 1.45, 7.9);
    for (const s of [-1, 1]) room.art('lm_flag', s * 3.6, 0.06, 9.9, Math.PI, 1, s > 0 ? { paint: 0xb03a34 } : { paint: 0x34558a });
    // the witness box and the jury's: panelled rails round their chairs
    room.counter(-4.8, 6.78, 1.6, 1.1, 0.14, Math.PI);
    for (const s of [-1, 1]) room.counter(-4.8 + s * 0.73, 7.4, 1.4, 1.1, 0.14, (s * Math.PI) / 2);
    room.art('lm_court_chair', -4.8, 0.06, 7.5, Math.PI);
    room.counter(-11.37, 4.4, 6.2, 1.1, 0.14, Math.PI / 2);
    for (const s of [-1, 1]) room.counter(-12.4, 4.4 + s * 3.03, 2.2, 1.1, 0.14, s > 0 ? 0 : Math.PI);
    for (let i = 0; i < 12; i++) room.art('lm_court_chair', i < 6 ? -12.0 : -13.0, 0.06, 1.95 + (i % 6) * 0.98, Math.PI / 2);
  } else {
    box(mahogany, 6.4, 0.1, 1.95, 0, 1.4, 7.8);
    box(gold, 6.4, 0.08, 0.08, 0, 1.48, 6.86);
    box(leather, 0.9, 1.35, 0.8, 0, 1.15, 9.2); // judge's chair
    box(gold, 0.28, 0.08, 0.22, 0, 1.49, 7.35); // gavel block
  }
  signFace('HARBOR COUNTY COURT', 'HON. PRESIDING JUSTICE', 6.8, 1.4, 0, 4.8, 10.55, Math.PI);
  // Past mayors in the lobby, the county's founders in court
  const GILT = 0xc79f58;
  for (const x of [7.6, 9.3, 11.0]) hangPrint(group, room, 'portrait', 0.95, 1.22, x, 2.8, -1.75, Math.PI, GILT);
  hangPrint(group, room, 'city', 2.6, 1.9, -14.55, 3.1, -8.4, Math.PI / 2, GILT);
  hangPrint(group, room, 'yacht', 2.6, 1.8, 14.55, 3.1, -8.4, -Math.PI / 2, GILT);
  hangPrint(group, room, 'lighthouse', 1.3, 1.8, 11.2, 3.0, -10.55, 0, GILT);
  hangPrint(group, room, 'hills', 2.4, 1.7, -11.2, 3.0, -10.55, 0, GILT);
  for (const x of [-12.2, -7, 7, 12.2]) hangPrint(group, room, 'portrait', 1.25, 1.6, x, 4.1, 10.55, Math.PI, GILT);
  for (const z of [4.4, 9.2]) for (const s of [-1, 1]) hangPrint(group, room, s < 0 ? 'hills' : 'sunset', 2, 1.4, s * 14.55, 4.1, z === 4.4 && s > 0 ? 5.9 : z, (-s * Math.PI) / 2, GILT);
  // Golden Scales of Justice emblem above the judge's bench
  if (!room.art('lm_scales', 0, 2.65, 10.56, Math.PI)) {
    cyl(gold, 0.06, 1.2, 0, 3.3, 10.5, 8);
    box(gold, 1.5, 0.07, 0.07, 0, 3.78, 10.5);
    for (const sx of [-0.68, 0.68]) {
      cyl(gold, 0.22, 0.06, sx, 3.25, 10.5, 10);
      box(gold, 0.03, 0.5, 0.03, sx, 3.52, 10.5);
    }
  }

  // Counsel tables (chairs, legal pads) + jury box benches + public gallery pew backs
  if (shaped) {
    for (const x of [-4.2, 4.2]) {
      room.art('lm_court_table', x, 0, 3.6);
      for (const dx of [-0.8, 0.8]) { room.art('lm_papers', x + dx, 0.858, 3.45, Math.PI); room.art('lm_court_chair', x + dx, 0.06, 2.6); }
    }
    for (const x of [-5.8, 5.8]) room.art('lm_pew', x, 0, 0.4, 0, [1.4375, 1.15, 1.05]);
  } else {
    for (const x of [-4.2, 4.2]) {
      box(white, 0.36, 0.04, 0.28, x - 0.6, 0.87, 3.5);
      box(white, 0.36, 0.04, 0.28, x + 0.6, 0.87, 3.5);
      for (const dx of [-0.8, 0.8]) box(leather, 0.55, 0.85, 0.55, x + dx, 0.45, 2.6);
    }
    box(gold, 2.3, 0.06, 6.3, -12.4, 1.1, 4.4);
    for (const x of [-5.8, 5.8]) box(mahogany, 4.6, 0.45, 0.1, x, 1.1, 0.06);
  }

  // Overhead courtroom chandeliers / warm lighting
  for (const [x, z] of [[-5, 4.5], [5, 4.5], [0, -6.0]] as const) {
    if (room.art('lm_chandelier', x, 6.0, z)) continue;
    cyl(gold, 0.04, 2.2, x, 7.6, z, 8);
    cyl(gold, 0.65, 0.12, x, 6.5, z, 12);
    box(lampGlow, 1.1, 0.14, 1.1, x, 6.42, z);
  }
  light(0xffe8c2, 44, 32, 0, 4.2, 4.2);
  front.finish(group);
  room.finish(group, 80);
}
