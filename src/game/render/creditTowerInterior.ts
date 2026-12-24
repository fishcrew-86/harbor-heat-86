import * as THREE from 'three';
import { CAB, CROWN_D, CROWN_W, LOBBY_CEILING, TOP_CEILING, TOP_Y } from '../data/creditTower';
import { applyWindowUVs, createWindowMaterial, neonMaterial } from './atmosphere';
import { createInteriorKit, type Draw } from './interiorKit';

/**
 * Harbor Credit Tower's look (#241), in each building's local metres. Solid shapes are data/creditTower.ts; the doors
 * and cabs are elevatorMeshes.ts. The storeys the elevator skips are one windowed box, exactly as before.
 */
const W = 30;
const D = 26;
const N = Math.PI;
const E = Math.PI / 2;
const BRONZE = { bg: '#2a1c14', fg: '#f3e2b4', trim: '#c79a4c' };

function materials(kit: ReturnType<typeof createInteriorKit>) {
  const { std, glow } = kit;
  return {
    stone: std(0xcfc6b4, 0.55), pale: std(0xe6dfcf, 0.85), walnut: std(0x86573a, 0.5), dark: std(0x3a2c25, 0.6),
    brass: std(0xd9b364, 0.4, 0.25), leather: std(0x96493f, 0.6), green: std(0x4f6d46, 0.95), soil: std(0x3a2c22, 1),
    black: std(0x17191b, 0.5), cream: std(0xece4d0, 0.8), steel: std(0x8f989a, 0.4, 0.5), carpet: std(0x8d4144, 0.98),
    lamp: glow(0xfff1d2, 0xffdfae, 0.6, 0.32), amber: glow(0xffc45a, 0xffa020, 0.7, 1.6),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd8dd, roughness: 1, transparent: true, opacity: 0.14, depthWrite: false }),
  };
}

/** Pieces both floors use, sitting on a floor at height `y` */
function furniture(kit: ReturnType<typeof createInteriorKit>, m: ReturnType<typeof materials>) {
  const { box, cyl } = kit;
  /** A sofa `len` long facing local yaw (0 = +z) */
  const sofa = (len: number, x: number, z: number, yaw: number, y = 0) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const put = (mat: THREE.Material, w: number, h: number, d: number, lx: number, ly: number, lz: number) => {
      box(mat, w, h, d, x + lx * c + lz * s, y + ly, z + lz * c - lx * s).rotation.y = yaw;
    };
    put(m.leather, len, 0.3, 1.05, 0, 0.27, 0);
    put(m.leather, len, 0.5, 0.26, 0, 0.6, -0.4);
    for (const e of [-1, 1]) put(m.leather, 0.24, 0.46, 1.05, e * (len / 2 - 0.12), 0.45, 0);
    const n = Math.max(1, Math.round((len - 0.5) / 1));
    const w = (len - 0.5) / n;
    for (let i = 0; i < n; i++) put(m.leather, w - 0.05, 0.13, 0.72, -len / 2 + 0.25 + w * (i + 0.5), 0.48, 0.13);
    put(m.brass, len - 0.2, 0.08, 0.9, 0, 0.07, 0);
  };
  const plant = (x: number, z: number, r: number, y = 0) => {
    cyl(m.stone, r, 0.7, x, y + 0.35, z, 'y', 14);
    cyl(m.soil, r * 0.86, 0.02, x, y + 0.71, z, 'y', 14);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const leaf = box(m.green, 0.1, 0.95 + (i % 3) * 0.22, 0.3, x + Math.sin(a) * 0.2, y + 1.15, z + Math.cos(a) * 0.2);
      leaf.rotation.set(Math.cos(a) * 0.4, a, -Math.sin(a) * 0.4);
    }
  };
  const table = (w: number, d: number, h: number, x: number, z: number, y = 0) => {
    box(m.walnut, w, 0.07, d, x, y + h - 0.035, z);
    box(m.brass, w - 0.14, 0.03, d - 0.14, x, y + h - 0.085, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(m.brass, 0.07, h - 0.1, 0.07, x + sx * (w / 2 - 0.14), y + (h - 0.1) / 2, z + sz * (d / 2 - 0.14));
  };
  const scope = (x: number, z: number, yaw: number, y: number) => {
    cyl(m.black, 0.2, 0.05, x, y + 0.025, z);
    cyl(m.brass, 0.05, 1.1, x, y + 0.57, z);
    const tube = cyl(m.brass, 0.09, 0.75, x, y + 1.24, z, 'x', 14);
    tube.rotation.set(0, yaw + E, N / 2 + 0.1, 'YXZ');
    box(m.black, 0.18, 0.16, 0.18, x, y + 1.12, z).rotation.y = yaw;
  };
  return { sofa, plant, table, scope };
}

const checker = (a: string, b: string, line: string): Draw => (ctx, w, h) => {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w, h / 2);
  ctx.lineTo(w / 2, h);
  ctx.lineTo(0, h / 2);
  ctx.fill();
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, w, h);
};

export function dressCreditTower(group: THREE.Group, color: number, accent: number): void {
  const kit = createInteriorKit(group);
  const { std, box, cyl, light, paint, face, sign } = kit;
  const m = materials(kit);
  const { sofa, plant, table } = furniture(kit, m);
  const wall = std(color, 0.84, 0.06);
  const plinth = std(0x3a3e45, 0.88, 0.1);

  /* ---------------- shell: a windowed tower on a glazed ground storey ---------------- */
  const bodyH = TOP_Y - 0.4 - LOBBY_CEILING;
  const geo = new THREE.BoxGeometry(W, bodyH, D);
  applyWindowUVs(geo, W, bodyH, D);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < 24; i++) if (i < 8 || i > 15) uv.setY(i, uv.getY(i) + LOBBY_CEILING / 28); // the windows stay where they were
  const body = new THREE.Mesh(geo, createWindowMaterial(color, 1.25));
  body.position.y = LOBBY_CEILING + bodyH / 2;
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  box(neonMaterial(accent, 2.6), W + 0.22, 1.1, D + 0.22, 0, TOP_Y - 0.95, 0);

  /** A street wall: `along` its length, holes as [from, to, sill, head] */
  const street = (len: number, holes: [number, number, number, number][], x: number, z: number, turned: boolean) => {
    const put = (mat: THREE.Material, a: number, b: number, y0: number, y1: number, thick: number) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      const mid = (a + b) / 2;
      box(mat, turned ? thick : b - a, y1 - y0, turned ? b - a : thick, x + (turned ? 0 : mid), (y0 + y1) / 2, z + (turned ? mid : 0)).castShadow = mat !== m.glass;
    };
    let at = -len / 2;
    for (const [a, b, sill, head] of holes) {
      put(wall, at, a, 0, LOBBY_CEILING, 0.4);
      put(plinth, at, a, 0, 0.9, 0.5);
      put(wall, a, b, head, LOBBY_CEILING, 0.4);
      if (sill > 0) {
        put(plinth, a, b, 0, sill, 0.5);
        put(m.glass, a, b, sill, head, 0.04);
        const n = Math.round((b - a) / 2);
        for (let i = 0; i <= n; i++) {
          const c = a + ((b - a) * i) / n;
          put(m.brass, Math.max(a, c - 0.05), Math.min(b, c + 0.05), sill, head, 0.16);
        }
        put(m.brass, a, b, sill, sill + 0.08, 0.2);
        put(m.brass, a, b, head - 0.08, head, 0.2);
      }
      at = b;
    }
    put(wall, at, len / 2, 0, LOBBY_CEILING, 0.4);
    put(plinth, at, len / 2, 0, 0.9, 0.5);
  };
  street(W, [[-12.4, -4, 0.9, 4.3], [-2.2, 2.2, 0, 3.4], [4, 12.4, 0.9, 4.3]], 0, -D / 2 + 0.2, false);
  street(W, [], 0, D / 2 - 0.2, false);
  for (const s of [-1, 1]) street(D - 0.8, [[-10.6, -1, 0.9, 4.3]], s * (W / 2 - 0.2), 0, true);
  // the canopy over the street doors
  box(m.dark, 7, 0.28, 2.6, 0, 3.75, -D / 2 - 1.2).castShadow = true;
  box(m.brass, 7.1, 0.12, 2.7, 0, 3.58, -D / 2 - 1.2);
  for (const x of [-2.2, 0, 2.2]) box(m.lamp, 0.5, 0.04, 0.5, x, 3.51, -D / 2 - 1.2);
  light(0xffe2b4, 6, 10, 0, 2.6, -D / 2 - 2);
  // a stone band up to the first whole row of windows (they are 3.5 m apart), with the tower's name on it
  box(std(color, 0.7), W + 0.1, 7 - LOBBY_CEILING, D + 0.1, 0, (7 + LOBBY_CEILING) / 2, 0).castShadow = true;
  for (const y of [LOBBY_CEILING + 0.1, 6.9]) box(std(0x8a7040, 1, 0), W + 0.24, 0.22, D + 0.24, 0, y, 0);
  sign('HARBOR CREDIT TOWER', '', 9, 1.05, 0, 6.1, -D / 2 - 0.12, N, BRONZE, m.brass);

  /* ---------------- the lobby ---------------- */
  const marble = paint(checker('#d8cfbd', '#b7a98f', 'rgba(70,55,40,0.35)'), 128, 128);
  if (marble) {
    marble.wrapS = marble.wrapT = THREE.RepeatWrapping;
    marble.repeat.set(W / 2, D / 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.8, D - 0.8), new THREE.MeshStandardMaterial({ map: marble, roughness: 0.38 }));
    floor.rotation.x = -N / 2;
    floor.position.y = 0.07;
    floor.receiveShadow = true;
    group.add(floor);
  }
  box(m.carpet, 3, 0.02, 12.6, 0, 0.085, -5.9);
  for (const s of [-1, 1]) box(m.brass, 0.06, 0.025, 12.6, s * 1.5, 0.086, -5.9);
  box(m.carpet, 6, 0.02, 6.6, -10.7, 0.085, -5.8);
  // a coffered ceiling: beams over lit panels
  box(m.pale, W - 0.8, 0.06, D - 0.8, 0, LOBBY_CEILING - 0.05, 0);
  for (const x of [-10.8, -3.6, 3.6, 10.8]) box(m.walnut, 0.4, 0.3, D - 0.8, x, LOBBY_CEILING - 0.2, 0);
  for (const z of [-8.6, -1.6, 5.2]) box(m.walnut, W - 0.8, 0.3, 0.4, 0, LOBBY_CEILING - 0.2, z);
  for (const x of [-7.2, 0, 7.2]) for (const z of [-5.1, 1.8]) box(m.lamp, 2.6, 0.05, 2.6, x, LOBBY_CEILING - 0.1, z);
  for (const [x, z] of [[-7.2, -5.1], [7.2, -5.1], [0, 1.8], [-7.2, 1.8], [7.2, 1.8]]) light(0xffe6c0, 15, 19, x, 3.1, z);
  for (const x of [-7, 7]) light(0xffe6c0, 12, 14, x, 3.4, 10.2);
  // walnut and brass up the walls and columns
  for (const s of [-1, 1]) {
    box(m.walnut, 0.06, 3.4, 11.6, s * 14.57, 1.7, 6.6);
    box(m.brass, 0.08, 0.06, 11.6, s * 14.56, 3.42, 6.6);
    for (const z of [-8.6, -1.6]) {
      box(m.brass, 1.0, 0.16, 1.0, s * 6.6, 0.15, z);
      box(m.brass, 1.0, 0.1, 1.0, s * 6.6, 3.9, z);
    }
  }
  box(m.walnut, 29, 3.4, 0.06, 0, 1.7, 12.57);

  // reception: a fluted walnut desk, a stone top, a lamp, phone and guest book
  box(m.walnut, 1.0, 1.04, 5.5, 10, 0.55, -5);
  for (let i = 0; i < 19; i++) box(m.brass, 0.03, 0.86, 0.04, 9.49, 0.55, -7.6 + i * 0.29);
  box(m.stone, 1.2, 0.07, 5.7, 10, 1.1, -5);
  box(m.cream, 0.34, 0.05, 0.5, 9.75, 1.16, -5);
  box(m.black, 0.24, 0.1, 0.28, 10.1, 1.19, -3.6);
  cyl(m.brass, 0.03, 0.34, 10.1, 1.3, -6.6);
  cyl(m.amber, 0.14, 0.16, 10.1, 1.5, -6.6);
  box(m.walnut, 0.5, 2.1, 4.3, 13.95, 1.05, -5);
  sign('HARBOR CREDIT', 'EST. 1911', 3.8, 1.1, 14.5, 3.0, -5, -E, BRONZE, m.brass);

  // turnstiles
  for (const x of [-3, -1, 1, 3]) {
    box(m.steel, 0.3, 0.92, 1.45, x, 0.5, 1.6);
    box(m.brass, 0.34, 0.07, 1.5, x, 1.0, 1.6);
    box(m.amber, 0.12, 0.02, 0.2, x, 1.045, 1.1);
  }
  for (const x of [-3, -1, 1]) for (const a of [0.25, -0.5]) box(m.steel, 0.4, 0.045, 0.045, x + 0.34, 0.86 + a * 0.3, 1.6).rotation.z = a;

  // the directory
  box(m.walnut, 2.1, 0.14, 0.42, -4.6, 0.12, -3.2);
  for (const s of [-1, 1]) box(m.brass, 0.08, 2.1, 0.1, -4.6 + s * 1.04, 1.1, -3.2);
  box(m.walnut, 2.04, 1.62, 0.12, -4.6, 1.36, -3.2);
  const directory: Draw = (ctx, w, h) => {
    ctx.fillStyle = '#14100d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f3e2b4';
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px Georgia';
    ctx.fillText('DIRECTORY', w / 2, 58);
    ctx.font = 'bold 27px Arial';
    const rows = [['R', 'HELIPAD'], ['10', 'EXECUTIVE FLOOR & TERRACE'], ['2-9', 'HARBOR CREDIT  STAFF ONLY'], ['1', 'LOBBY  MAIL  TELEPHONES']];
    rows.forEach(([no, name], i) => {
      ctx.textAlign = 'left';
      ctx.fillText(no, 34, 130 + i * 62);
      ctx.fillText(name, 108, 130 + i * 62, w - 130);
    });
  };
  face(directory, 1.9, 1.48, -4.6, 1.36, -3.265, N, true);
  face(directory, 1.9, 1.48, -4.6, 1.36, -3.135, 0, true);

  sofa(3.4, -13.2, -6, E);
  sofa(3.2, -10.2, -2.7, N);
  table(1.5, 1.5, 0.46, -10.2, -6);
  for (const [x, z, a] of [[-10.4, -6.1, 0.3], [-9.9, -5.8, -0.5]]) box(m.cream, 0.3, 0.02, 0.4, x, 0.475, z).rotation.y = a;
  plant(-13.5, -11.4, 0.46);
  plant(13.5, -11.4, 0.46);

  // the elevator bank: brass-framed doors of the two cars that only serve the staff floors
  for (const s of [-1, 1]) {
    const x = s * 4.3;
    box(m.brass, 2.1, 2.9, 0.08, x, 1.45, 5.48);
    for (const l of [-1, 1]) box(m.steel, 0.86, 2.56, 0.06, x + l * 0.44, 1.3, 5.43);
    face((ctx, w, h) => {
      ctx.fillStyle = '#14100d';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffb648';
      ctx.textAlign = 'center';
      ctx.font = 'bold 66px Arial';
      ctx.fillText('2 - 9  STAFF', w / 2, h * 0.72, w - 40);
    }, 1.6, 0.32, x, 3.12, 5.47, N, true);
  }
  box(std(0xcfc6b4, 0.82, 0.12), 1.6, LOBBY_CEILING - 2.6, 0.22, 0, (LOBBY_CEILING + 2.6) / 2, CAB.z - CAB.depth / 2);
  sign('HARBOR CREDIT TOWER', '', 6.4, 0.66, 0, 4.2, 5.42, N, BRONZE, m.brass);

  // mail boxes and pay phones behind the elevators
  box(m.brass, 6, 1.9, 0.44, -7, 1.05, 12.3);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) box(m.dark, 0.42, 0.28, 0.02, -9.7 + i * 0.49, 0.42 + j * 0.34, 12.07);
  for (const x of [6, 7, 8]) {
    box(m.walnut, 0.9, 2, 0.4, x, 1.1, 12.34);
    box(m.steel, 0.34, 0.5, 0.14, x, 1.4, 12.1);
    box(m.black, 0.08, 0.26, 0.08, x - 0.12, 1.42, 12.0);
  }
  sign('TELEPHONES', '', 2, 0.34, 7, 2.5, 12.5, N, BRONZE, m.brass);
  sign('MAIL', '', 1.2, 0.34, -7, 2.5, 12.5, N, BRONZE, m.brass);
}

export function dressCreditTowerTop(group: THREE.Group, color: number, accent: number): void {
  const kit = createInteriorKit(group);
  const { std, box, cyl, light, face, sign } = kit;
  const m = materials(kit);
  const { sofa, plant, table, scope } = furniture(kit, m);
  const wall = std(color, 0.84, 0.06);
  const hw = CROWN_W / 2;
  const hd = CROWN_D / 2;
  const H = 6;

  /* ---------------- the glass crown ---------------- */
  for (const s of [-1, 1]) {
    box(wall, CROWN_W, H - TOP_CEILING - 0.4, 0.3, 0, (H - 0.4 + TOP_CEILING) / 2, s * (hd - 0.15)).castShadow = true;
    box(wall, 0.3, H - TOP_CEILING - 0.4, CROWN_D, s * (hw - 0.15), (H - 0.4 + TOP_CEILING) / 2, 0).castShadow = true;
    for (const t of [-1, 1]) box(wall, 0.5, TOP_CEILING, 0.5, s * (hw - 0.25), TOP_CEILING / 2, t * (hd - 0.25)).castShadow = true;
  }
  /** One glazed side: panes about 2.1 m wide between brass mullions, with room for a door in the middle */
  const glaze = (len: number, x: number, z: number, turned: boolean, door: boolean) => {
    const put = (mat: THREE.Material, w: number, h: number, thick: number, t: number, y: number) =>
      box(mat, turned ? thick : w, h, turned ? w : thick, x + (turned ? 0 : t), y, z + (turned ? t : 0));
    const runs = door ? [[-len / 2, -1.6], [1.6, len / 2]] : [[-len / 2, len / 2]];
    for (const [a, b] of runs) {
      const n = Math.round((b - a) / 2.1);
      put(m.glass, b - a, TOP_CEILING, 0.03, (a + b) / 2, TOP_CEILING / 2);
      put(m.brass, b - a, 0.14, 0.14, (a + b) / 2, 0.07);
      for (let i = 0; i <= n; i++) put(m.brass, 0.07, TOP_CEILING, 0.14, a + ((b - a) * i) / n, TOP_CEILING / 2);
    }
    if (door) put(m.glass, 3.2, TOP_CEILING - 2.9, 0.03, 0, (TOP_CEILING + 2.9) / 2);
  };
  glaze(CROWN_W - 0.9, 0, -hd + 0.15, false, true);
  glaze(CROWN_W - 0.9, 0, hd - 0.15, false, false);
  glaze(CROWN_D - 0.9, hw - 0.15, 0, true, true);
  glaze(CROWN_D - 0.9, -hw + 0.15, 0, true, false);
  box(neonMaterial(accent, 2.6), CROWN_W + 0.16, 0.3, CROWN_D + 0.16, 0, H - 0.7, 0);

  /* ---------------- the executive floor ---------------- */
  box(m.carpet, 6.4, 0.02, 9, -6.9, 0.075, -3);
  box(m.carpet, 6.6, 0.02, 5.4, 5.8, 0.075, -4.7);
  box(m.pale, CROWN_W - 0.6, 0.08, CROWN_D - 0.6, 0, TOP_CEILING, 0);
  for (const x of [-6.9, 0, 6.6]) for (const z of [-4.6, 1.2]) box(m.lamp, 1.7, 0.04, 0.5, x, TOP_CEILING - 0.05, z);
  for (const [x, z] of [[-6.9, -3], [6.2, -4], [6.2, 3.4], [-4.4, 5]]) light(0xffe4c0, 12, 15, x, 2.7, z);

  box(std(0xcfc6b4, 0.82, 0.12), 1.6, TOP_CEILING - 2.6, 0.22, 0, (TOP_CEILING + 2.6) / 2, CAB.z - CAB.depth / 2);
  for (const x of [-9, -3.4, 3.4, 9]) box(m.walnut, 0.24, 0.2, CROWN_D - 0.6, x, TOP_CEILING - 0.12, 0);
  for (const z of [-7.2, -2, 3.6]) box(m.walnut, CROWN_W - 0.6, 0.2, 0.24, 0, TOP_CEILING - 0.12, z);
  // a runner from the elevator to the terrace doors, with the bank's seal set in it
  box(m.carpet, 2.6, 0.02, 12.4, 0, 0.076, -2.4);
  for (const s of [-1, 1]) box(m.brass, 0.05, 0.022, 12.4, s * 1.3, 0.077, -2.4);
  cyl(m.brass, 1.05, 0.02, 0, 0.086, -1.6, 'y', 32);
  cyl(m.dark, 0.95, 0.03, 0, 0.09, -1.6, 'y', 32);
  for (const [w, x] of [[0.14, -0.34], [0.14, 0], [0.14, 0.34]]) box(m.cream, w, 0.03, 0.72, x, 0.105, -1.6);
  for (const z of [-2.06, -1.14]) box(m.cream, 1.1, 0.03, 0.12, 0, 0.105, z);

  // the boardroom
  table(1.7, 5.6, 0.78, -6.9, -3.2);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
    const z = -5.4 + i * 1.1;
    const x = -6.9 + s * 0.72;
    box(m.cream, 0.24, 0.01, 0.32, x, 0.785, z);
    box(m.brass, 0.1, 0.4, 0.1, x + s * 0.55, 0.22, z);
    box(m.leather, 0.5, 0.1, 0.5, x + s * 0.55, 0.47, z);
    box(m.leather, 0.1, 0.62, 0.5, x + s * 0.8, 0.8, z);
  }
  // the coffee bar, against the elevator core
  box(m.walnut, 4.3, 1.0, 0.9, -4.4, 0.5, 7.75);
  box(m.stone, 4.5, 0.06, 1.05, -4.4, 1.04, 7.7);
  box(m.steel, 0.62, 0.62, 0.5, -5.4, 1.38, 7.8);
  box(m.black, 0.46, 0.22, 0.04, -5.4, 1.4, 7.54);
  box(m.amber, 0.06, 0.04, 0.02, -5.2, 1.58, 7.53);
  for (let i = 0; i < 5; i++) cyl(m.cream, 0.045, 0.1, -4.7 + i * 0.16, 1.12, 7.6, 'y', 8);
  for (let i = 0; i < 4; i++) cyl(i % 2 ? m.green : m.amber, 0.045, 0.34, -3.6 + i * 0.2, 1.24, 7.85, 'y', 8);
  // the lounge
  sofa(3.4, 5.4, -5.9, 0);
  table(1.6, 0.9, 0.42, 5.4, -3.6);
  box(m.black, 0.5, 0.03, 0.34, 5.3, 0.435, -3.6);
  // the chairman's desk, chair and books
  box(m.walnut, 2.9, 0.7, 1.05, 7.2, 0.36, 3.6);
  box(m.walnut, 3.1, 0.07, 1.25, 7.2, 0.76, 3.6);
  box(m.green, 1.1, 0.012, 0.6, 7.2, 0.8, 3.75);
  box(m.cream, 0.5, 0.03, 0.36, 7.2, 0.815, 3.35);
  box(m.black, 0.26, 0.1, 0.24, 8.2, 0.85, 3.6);
  cyl(m.brass, 0.03, 0.34, 6.1, 0.97, 3.6);
  box(m.green, 0.42, 0.12, 0.16, 6.1, 1.18, 3.6);
  cyl(m.brass, 0.05, 0.42, 7.2, 0.24, 5.5);
  box(m.leather, 0.8, 0.14, 0.8, 7.2, 0.5, 5.5);
  box(m.leather, 0.8, 0.85, 0.14, 7.2, 0.98, 5.88);
  for (const s of [-1, 1]) box(m.walnut, 0.08, 0.08, 0.6, 7.2 + s * 0.42, 0.76, 5.5);
  // a walnut wall behind the books, with the founder's portrait over them
  box(m.walnut, 5.6, TOP_CEILING, 0.12, 5.2, TOP_CEILING / 2, 8.5);
  box(m.brass, 1.4, 1.5, 0.06, 5.2, 3.3, 8.42);
  face((ctx, w, h) => {
    ctx.fillStyle = '#2c3a33';
    ctx.fillRect(0, 0, w, h);
    const blob = (c: string, x: number, y: number, rx: number, ry: number) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.ellipse(x * w, y * h, rx * w, ry * h, 0, 0, 7);
      ctx.fill();
    };
    blob('#1d1a1e', 0.5, 1.02, 0.4, 0.36);
    blob('#e9e2d2', 0.5, 0.78, 0.1, 0.12);
    blob('#d8a67e', 0.5, 0.44, 0.16, 0.22);
    blob('#8d8a86', 0.5, 0.25, 0.18, 0.09);
    blob('#8d8a86', 0.5, 0.53, 0.1, 0.03);
    ctx.fillStyle = '#7a2028';
    ctx.fillRect(w * 0.48, h * 0.78, w * 0.04, h * 0.22);
  }, 1.24, 1.34, 5.2, 3.3, 8.38, N);
  // the office round the desk: a rug, two visitors' chairs, a credenza, a globe, a standing lamp
  box(m.carpet, 6.6, 0.02, 5.4, 7.0, 0.075, 4.2);
  box(m.brass, 6.2, 0.022, 5.0, 7.0, 0.0755, 4.2);
  box(m.carpet, 6.1, 0.024, 4.9, 7.0, 0.076, 4.2);
  for (const x of [5.6, 8.8]) {
    box(m.leather, 0.72, 0.2, 0.7, x, 0.4, 2.0);
    box(m.leather, 0.72, 0.55, 0.14, x, 0.72, 1.7);
    for (const s of [-1, 1]) box(m.leather, 0.12, 0.3, 0.7, x + s * 0.32, 0.6, 2.0);
    box(m.brass, 0.5, 0.28, 0.5, x, 0.16, 2.0);
  }
  box(m.walnut, 0.6, 0.85, 2.6, 10.1, 0.43, 5.2);
  for (const z of [4.35, 5.2, 6.05]) box(m.brass, 0.02, 0.04, 0.3, 9.79, 0.6, z);
  box(m.steel, 0.36, 0.3, 0.5, 10.1, 1.0, 4.6);
  for (let i = 0; i < 3; i++) cyl(i ? m.amber : m.green, 0.05, 0.32, 10.1, 1.02, 5.5 + i * 0.18, 'y', 8);
  cyl(m.walnut, 0.28, 0.5, 9.6, 0.25, 7.6, 'y', 12);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), std(0x4f7f8c, 0.5));
  globe.position.set(9.6, 0.98, 7.6);
  group.add(globe);
  cyl(m.brass, 0.4, 0.03, 9.6, 0.98, 7.6, 'y', 24);
  cyl(m.brass, 0.03, 1.7, 3.4, 0.85, 5.9);
  cyl(m.lamp, 0.24, 0.32, 3.4, 1.78, 5.9, 'y', 14);
  box(m.walnut, 5, 2.3, 0.08, 5.2, 1.15, 8.42);
  for (let r = 0; r < 5; r++) {
    box(m.walnut, 5, 0.06, 0.5, 5.2, 0.06 + r * 0.55, 8.22);
    if (r === 4) break;
    for (let i = 0; i < 26; i++) {
      if ((i * 7 + r * 3) % 11 === 0) continue;
      box([m.leather, m.green, m.cream, m.dark, m.carpet][(i * 3 + r) % 5], 0.13, 0.32 + ((i * 5 + r) % 4) * 0.035, 0.28, 2.95 + i * 0.18, 0.27 + r * 0.55, 8.22);
    }
  }
  for (const x of [2.72, 7.68]) box(m.walnut, 0.06, 2.3, 0.5, x, 1.15, 8.22);
  plant(-9.9, -7.9, 0.38);
  plant(9.9, -7.9, 0.38);
  sign('EXECUTIVE FLOOR', '', 2.6, 0.34, 0, 3.5, CAB.z - CAB.depth / 2 - 0.15, N, BRONZE, m.brass);

  /* ---------------- the terrace ---------------- */
  const paving = std(0xa79d8b, 0.92);
  for (const s of [-1, 1]) {
    box(paving, W - 0.8, 0.03, 3.6, 0, 0.015, s * 10.8);
    box(paving, 3.6, 0.03, CROWN_D, s * 12.8, 0.015, 0);
    box(m.brass, W, 0.05, 0.46, 0, 1.12, s * (D / 2 - 0.2));
    box(m.brass, 0.46, 0.05, D, s * (W / 2 - 0.2), 1.12, 0);
    for (let i = -2; i <= 2; i++) box(m.lamp, 0.4, 0.08, 0.04, i * 5.6, 0.45, s * (D / 2 - 0.42));
    box(m.steel, 3, 1.5, 1.8, s * 5, 0.78, 10.9);
    for (let i = 0; i < 7; i++) box(m.black, 2.6, 0.05, 0.02, s * 5, 0.4 + i * 0.16, 9.99);
  }
  scope(13.2, -11.2, -2.3, 0);

  /* ---------------- the helipad ---------------- */
  const tar = std(0x4b4f52, 0.95);
  const white = std(0xe9e6dc, 0.8);
  box(tar, CROWN_W - 0.6, 0.03, CROWN_D - 0.6, 0, H + 0.015, 0);
  const ring = (r0: number, r1: number, mat: THREE.Material, y: number) => {
    const g = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), mat);
    g.rotation.x = -N / 2;
    g.position.set(0, H + y, -2.6);
    g.receiveShadow = true;
    group.add(g);
  };
  ring(4.7, 5.1, white, 0.045);
  ring(5.35, 5.5, std(accent, 0.6), 0.045);
  box(white, 0.55, 0.02, 3.6, -1.1, H + 0.045, -2.6);
  box(white, 0.55, 0.02, 3.6, 1.1, H + 0.045, -2.6);
  box(white, 1.7, 0.02, 0.55, 0, H + 0.045, -2.6);
  for (let i = 0; i < 12; i++) cyl(m.amber, 0.1, 0.1, Math.sin((i * N) / 6) * 5.9, H + 0.08, -2.6 + Math.cos((i * N) / 6) * 5.9, 'y', 8);
  // the elevator's roof house, its mast and beacon
  box(wall, 3.6, 0.2, 3.1, 0, H + 3.1, CAB.z).castShadow = true;
  light(0xffdcae, 5, 11, 0, H + 2.4, CAB.z - 3);
  box(wall, 1.6, 0.4, 0.22, 0, H + 2.8, CAB.z - CAB.depth / 2);
  // a lamp either side of the floor counter, clear of it
  for (const x of [-1.1, 1.1]) box(m.lamp, 0.3, 0.12, 0.14, x, H + 2.82, CAB.z - CAB.depth / 2 - 0.17);
  cyl(m.steel, 0.07, 5, 1, H + 5.7, CAB.z + 0.6, 'y', 8);
  box(neonMaterial(0xff2030, 4), 0.4, 0.4, 0.4, 1, H + 8.3, CAB.z + 0.6);
  box(m.steel, 3, 1.3, 1.8, 6.5, H + 0.68, 7.2);
  cyl(m.black, 0.6, 0.06, 6.5, H + 1.36, 7.2, 'y', 18);
  const red = std(0xb8402f, 0.6);
  box(red, 2.4, 1.15, 0.9, -5, H + 0.6, 7.7);
  sign('FIRE EQUIPMENT', '', 1.8, 0.34, -5, H + 0.7, 7.22, N, { bg: '#b8402f', fg: '#ffffff', trim: '#ffffff' }, red);
  // a windsock on the corner
  cyl(m.steel, 0.04, 3, 10.4, H + 1.5, -8.3, 'y', 8);
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.26, 1.5, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0xd9632c, side: THREE.DoubleSide, roughness: 0.9 }));
  sock.rotation.z = E - 0.2;
  sock.position.set(9.65, H + 2.75, -8.3);
  group.add(sock);
  scope(-9.8, -7.8, 2.4, H);
}
