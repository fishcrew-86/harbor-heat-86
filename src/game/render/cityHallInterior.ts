import * as THREE from 'three';
import { HALL_COLUMNS, HALL_COLUMN_LINE, HALL_FLAGPOLES, SIDE_DOOR_Z } from '../data/cityHall';
import { LITTER_BAG, LITTER_BAG_PAY } from '../data/litterConfig';
import { hasArt } from './artModels';
import { eraGrade, glowsAtNight } from './atmosphere';
import { createRoomArt, hangCeiling, hangPrint, lineWall, mapFurniture, pilasters, tileFloor, type WallStyle } from './landmarkArt';

/** Community Service signs, as green as the litter work's marks elsewhere */
const SERVICE_GREEN = '#14532d';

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
    box(navy, w + 0.24, h + 0.2, 0.12, x, y, z).rotation.y = yaw;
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
  // Granite plinth split cleanly around north front entrance (x = -2..2) and the east side entrance
  const plinthX = (x0: number, x1: number, z: number) => box(granite, x1 - x0, 0.65, 0.3, (x0 + x1) / 2, 0.325, z);
  const plinthZ = (z0: number, z1: number, x: number) => box(granite, 0.3, 0.65, z1 - z0, x, 0.325, (z0 + z1) / 2);
  plinthX(-15.15, -2.15, -11.12);
  plinthX(2.15, 15.15, -11.12);
  plinthX(-15.15, 15.15, 11.12);
  plinthZ(-11.15, 11.15, -15.12);
  plinthZ(-11.15, SIDE_DOOR_Z - 2.15, 15.12);
  plinthZ(SIDE_DOOR_Z + 2.15, 11.15, 15.12);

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
  for (const x of HALL_COLUMNS) {
    if (front.art('lm_column', x, 0.16, HALL_COLUMN_LINE)) continue;
    box(limestone, 0.95, 0.45, 0.95, x, 0.38, HALL_COLUMN_LINE); // plinth base
    cyl(limestone, 0.34, 6.2, x, 3.7, HALL_COLUMN_LINE, 12); // shaft
    box(limestone, 0.98, 0.35, 0.98, x, 6.95, HALL_COLUMN_LINE); // capital
  }
  box(limestone, 21.8, 0.95, 4.8, 0, 7.6, -13.2); // portico entablature slab
  box(gold, 21.9, 0.1, 4.9, 0, 7.12, -13.2); // gold trim frieze
  box(std(0xb08d45, 0.95), 21.6, 0.02, 4.6, 0, 7.06, -13.2); // its ceiling is matt: polished, the lobby's light shone back off it as a white glare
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
  for (const dz of [-2.05, 2.05]) box(steel, 0.42, 3.55, 0.18, 15.0, 1.77, SIDE_DOOR_Z + dz);
  box(steel, 0.44, 0.2, 4.28, 15.0, 3.55, SIDE_DOOR_Z);
  // beside the front door: the litter counter is inside (#648)
  signFace('LITTER BAGS', 'COMMUNITY SERVICE  ·  INSIDE', 1.55, 0.72, 3.14, 2.3, -11.1, Math.PI, SERVICE_GREEN);
  signFace('CITY CLERK', 'COMMUNITY SERVICE  ·  ENTRANCE', 4.0, 0.85, 15.22, 4.3, SIDE_DOOR_Z, Math.PI / 2);
  light(0xffe0a8, 4, 9, 16.4, 3.4, SIDE_DOOR_Z);

  // Twin flagpoles flanking the portico
  for (const [x, flagCol] of [[HALL_FLAGPOLES[0], 0x2a4f8f], [HALL_FLAGPOLES[1], 0xb83030]]) {
    box(granite, 0.8, 0.5, 0.8, x, 0.25, HALL_COLUMN_LINE);
    cyl(steel, 0.06, 8.6, x, 4.7, HALL_COLUMN_LINE, 8);
    cyl(gold, 0.13, 0.22, x, 9.05, HALL_COLUMN_LINE, 8);
    box(std(flagCol, 0.8), 1.65, 0.95, 0.05, x + 0.85, 8.35, HALL_COLUMN_LINE);
    box(gold, 0.45, 0.45, 0.06, x + 0.85, 8.35, HALL_COLUMN_LINE);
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
  for (const z of [0, 6.5]) civicWindow(2.4, 3.2, 15.04, 3.2, z, Math.PI / 2);

  /* ---------------- Interior: Public Rotunda Lobby (North) ---------------- */
  // Floors lie on the slab, whose top is at 0.06
  // Checkered marble in the lobby round the civic seal, parquet in the courtroom
  tileFloor(room, -14.64, 14.64, -10.64, -1.5, 1.45, 0xe9e2d2, 0xbfb29b);
  tileFloor(room, -14.64, 14.64, -1.5, 10.64, 0.98, 0xa8774c, 0x966741);
  cyl(navy, 1.75, 0.03, 0, 0.071, -6.0, 24);
  cyl(gold, 1.25, 0.035, 0, 0.073, -6.0, 24);
  cyl(navy, 0.85, 0.04, 0, 0.075, -6.0, 24);

  // City Clerk, and Community Service across the lobby
  const at = mapFurniture(room, 'bldg_city_hall');
  const clerk = at('ch_clerk_counter');
  if (shaped) {
    const dy = clerk.h + 0.08;
    clerk.counter(Math.PI, [0.1, 0.08, 0.12]);
    clerk.art('lm_terminal', { dx: -1.3, dy, dz: 0.1 });
    clerk.art('lm_papers', { dx: 1, dy, yaw: Math.PI });
    clerk.art('lm_papers', { dx: 1.9, dy, dz: 0.15, yaw: 2.6 });
    for (const dx of [-1.6, 1.4]) clerk.art('lm_court_chair', { dx, dy: 0.06, dz: 1.2, yaw: Math.PI });
  } else {
    // City Clerk counter details
    const { x, z } = clerk;
    box(marble, 5.7, 0.08, 1.12, x, 1.14, z);
    box(gold, 5.7, 0.06, 0.06, x, 1.24, z - 0.48);
    box(std(0xd6d2c6, 0.5), 0.48, 0.38, 0.4, x - 1.3, 1.37, z);
    box(crtGlow, 0.36, 0.26, 0.04, x - 1.3, 1.38, z + 0.22);
    box(white, 0.4, 0.08, 0.3, x + 1, 1.22, z);
  }
  // Waste bin beside the clerk desk
  box(navy, 0.8, 0.9, 0.7, -12.6, 0.45, -5.8);
  box(gold, 0.84, 0.08, 0.74, -12.6, 0.92, -5.8);
  // Community Service: full litter bags come in over this counter
  const service = at('ch_service_counter');
  if (shaped) {
    const dy = service.h + 0.08;
    service.counter(Math.PI, [0.1, 0.08, 0.12]);
    service.art('lm_terminal', { dx: 1.7, dy, dz: 0.1 });
    service.art('lm_papers', { dx: -1.4, dy, yaw: Math.PI });
    for (const dx of [-1.4, 1.4]) service.art('lm_court_chair', { dx, dy: 0.06, dz: 1.15, yaw: Math.PI });
  } else {
    box(marble, 5.7, 0.08, 1.12, service.x, 1.14, service.z);
    box(gold, 5.7, 0.06, 0.06, service.x, 1.24, service.z - 0.48);
  }
  signFace(`FULL BAG  $${LITTER_BAG_PAY}`, `${LITTER_BAG} PIECES OF LITTER`, 2.3, 0.8, service.x, 0.6, service.z - 0.66, Math.PI, SERVICE_GREEN);
  signFace('COMMUNITY SERVICE', 'LITTER BAGS PAID HERE', 4.4, 0.95, service.x, 3.6, -1.72, Math.PI, SERVICE_GREEN);
  // bags already handed in
  for (const [dx, dz, y, yaw] of [[0, 0.1, 0.06, 0.4], [-0.55, -0.15, 0.06, 2], [-0.2, 0.05, 0.55, 1.2]] as const) {
    if (!room.art('item_scrap_bag', 12.3 + dx, y + 0.18, service.z + dz, yaw, 1.1)) box(navy, 0.6, 0.5, 0.6, 12.3 + dx, y + 0.25, service.z + dz);
  }
  signFace('CITY CLERK', 'PERMITS  ·  RECORDS', 5.2, 0.95, -9.2, 3.6, -1.72, Math.PI);
  signFace('COURTROOM 1', 'HARBOR COUNTY SUPERIOR COURT', 4.8, 0.9, 0, 4.4, -1.72, Math.PI);

  // Lobby waiting benches backs & armrests
  for (const id of ['ch_lobby_bench_n', 'ch_lobby_bench_s']) {
    const bench = at(id);
    if (bench.art('lm_pew', { fit: [3.2, 0.55, 0.7] })) continue;
    box(mahogany, bench.w, 0.55, 0.1, bench.x, 0.82, bench.z - 0.3);
    for (const dx of [-1.55, 1.55]) box(gold, 0.08, 0.4, 0.65, bench.x + dx, 0.72, bench.z);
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
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: -10.64, to: SIDE_DOOR_Z - 2.2, top }, lobbyLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: SIDE_DOOR_Z + 2.2, to: -1.68, top }, lobbyLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: SIDE_DOOR_Z - 2.2, to: SIDE_DOOR_Z + 2.2, y0: 3.75, top }, lobbyLook);
  lineWall(room, { axis: 'x', n: -1, at: 14.64, from: -1.32, to: 10.64, top }, courtLook);
  pilasters(room, 'x', 1, -14.64, [-6.1, 1.2, 7.6], top, PILASTER);
  pilasters(room, 'x', -1, 14.64, [1.2, 7.6], top, PILASTER);
  hangCeiling(room, 'coffers', 29.28, 8.96, 0, top, -6.16, 0xe9e0cc, 0xcdbfa2);
  hangCeiling(room, 'coffers', 29.28, 11.96, 0, top, 4.66, 0xe9e0cc, 0xcdbfa2);
  // Raised Judge's Bench + high-back leather chair + gavel + Superior Court emblem wall
  const judge = at('ch_judge_bench');
  if (shaped) {
    const dy = judge.h + 0.1;
    judge.counter(Math.PI, [0.2, 0.1, 0.15]);
    judge.art('lm_judge_chair', { dy: 0.06, dz: 1.6, yaw: Math.PI });
    judge.art('lm_gavel', { dx: -0.7, dy, dz: -0.1, yaw: 2.6 });
    judge.art('lm_papers', { dx: 0.7, dy, dz: 0.1 });
    at('ch_flag_w').art('lm_flag', { dy: 0.06, yaw: Math.PI, tint: { paint: 0x34558a } });
    at('ch_flag_e').art('lm_flag', { dy: 0.06, yaw: Math.PI, tint: { paint: 0xb03a34 } });
    // the witness box and the jury's: panelled rails round their chairs
    const witness = at('ch_witness_box');
    witness.rail(0, 0.08 - witness.d / 2, witness.w, Math.PI, 0);
    for (const s of [-1, 1]) witness.rail(s * (witness.w / 2 - 0.07), 0, witness.d, (s * Math.PI) / 2, 0);
    witness.art('lm_court_chair', { dy: 0.06, dz: 0.1, yaw: Math.PI });
    const jury = at('ch_jury_box');
    jury.rail(jury.w / 2 - 0.07, 0, jury.d, Math.PI / 2, 0.05);
    for (const s of [-1, 1]) jury.rail(0, s * (jury.d / 2 - 0.07), jury.w, s > 0 ? 0 : Math.PI, 0.05);
    for (let i = 0; i < 12; i++) jury.art('lm_court_chair', { dx: i < 6 ? 0.4 : -0.6, dy: 0.06, dz: ((i % 6) - 2.5) * 0.98, yaw: Math.PI / 2 });
  } else {
    const { x, z } = judge;
    box(mahogany, 6.4, 0.1, 1.95, x, 1.4, z);
    box(gold, 6.4, 0.08, 0.08, x, 1.48, z - 0.94);
    box(leather, 0.9, 1.35, 0.8, x, 1.15, z + 1.4); // judge's chair
    box(gold, 0.28, 0.08, 0.22, x, 1.49, z - 0.45); // gavel block
  }
  signFace('HARBOR COUNTY COURT', 'HON. PRESIDING JUSTICE', 6.8, 1.4, 0, 4.8, 10.55, Math.PI);
  // A past mayor in the lobby, the county's founders in court
  const GILT = 0xc79f58;
  hangPrint(group, room, 'sunset', 1.3, 0.91, 5.8, 2.8, -10.55, 0, GILT);
  hangPrint(group, room, 'portrait', 0.95, 1.22, -5.8, 2.8, -10.55, 0, GILT);
  hangPrint(group, room, 'certificate', 1.2, 0.91, 8.6, 2.45, -1.75, Math.PI, GILT);
  hangPrint(group, room, 'city', 2.6, 1.9, -14.55, 3.1, -8.4, Math.PI / 2, GILT);
  hangPrint(group, room, 'yacht', 1.9, 1.33, 14.55, 3.1, -3, -Math.PI / 2, GILT);
  hangPrint(group, room, 'lighthouse', 1.3, 1.8, 11.2, 3.0, -10.55, 0, GILT);
  hangPrint(group, room, 'hills', 2.4, 1.7, -11.2, 3.0, -10.55, 0, GILT);
  for (const x of [-12.2, -7, 7, 12.2]) hangPrint(group, room, Math.abs(x) > 10 ? 'lighthouse' : 'portrait', 1.25, 1.6, x, 4.1, 10.55, Math.PI, GILT);
  for (const z of [4.4, 9.2]) for (const s of [-1, 1]) hangPrint(group, room, s < 0 ? 'hills' : 'sunset', 2, 1.4, s * 14.55, 4.1, z, (-s * Math.PI) / 2, GILT);
  // Golden Scales of Justice on a bracketed shelf above the judge's bench
  box(mahogany, 1, 0.08, 0.36, 0, 2.61, 10.46);
  for (const x of [-0.36, 0.36]) box(mahogany, 0.08, 0.26, 0.24, x, 2.44, 10.52);
  if (!room.art('lm_scales', 0, 2.65, 10.42, Math.PI)) {
    cyl(gold, 0.06, 1.2, 0, 3.3, 10.5, 8);
    box(gold, 1.5, 0.07, 0.07, 0, 3.78, 10.5);
    for (const sx of [-0.68, 0.68]) {
      cyl(gold, 0.22, 0.06, sx, 3.25, 10.5, 10);
      box(gold, 0.03, 0.5, 0.03, sx, 3.52, 10.5);
    }
  }

  // Counsel tables (chairs, legal pads) + jury box benches + public gallery pew backs
  const counsel = ['ch_counsel_w', 'ch_counsel_e'].map(at);
  if (shaped) {
    for (const table of counsel) {
      table.art('lm_court_table', { fit: [3.2, 0.85, 1.1] });
      for (const dx of [-0.8, 0.8]) { table.art('lm_papers', { dx, dy: table.h + 0.008, dz: -0.15, yaw: Math.PI }); table.art('lm_court_chair', { dx, dy: 0.06, dz: -1 }); }
    }
    for (const id of ['ch_pew_w', 'ch_pew_e']) at(id).art('lm_pew', { fit: [3.2, 0.9 / 1.15, 0.75 / 1.05] });
  } else {
    for (const { x, z } of counsel) {
      for (const dx of [-0.6, 0.6]) box(white, 0.36, 0.04, 0.28, x + dx, 0.87, z - 0.1);
      for (const dx of [-0.8, 0.8]) box(leather, 0.55, 0.85, 0.55, x + dx, 0.45, z - 1);
    }
    const jury = at('ch_jury_box');
    box(gold, jury.w + 0.1, 0.06, jury.d + 0.1, jury.x, 1.1, jury.z);
    for (const { x, z, w } of ['ch_pew_w', 'ch_pew_e'].map(at)) box(mahogany, w, 0.45, 0.1, x, 1.1, z - 0.34);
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
