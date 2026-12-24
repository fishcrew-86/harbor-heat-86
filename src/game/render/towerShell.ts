import * as THREE from 'three';
import { CROWN_H, LOBBY_H, TERRACE, TOP_H } from '../data/towers';
import { applyWindowUVs, createWindowMaterial, neonMaterial } from './atmosphere';
import type { createInteriorKit } from './interiorKit';

/** The parts every playable skyscraper shares (#241), in local metres with the street side at -z. */
type Kit = ReturnType<typeof createInteriorKit>;
export interface ShellMats { glass: THREE.Material; trim: THREE.Material; lamp: THREE.Material; steel: THREE.Material; black: THREE.Material }
const N = Math.PI;

/** The windowed storeys the elevator skips, over a glazed ground storey */
export function towerBody(kit: Kit, group: THREE.Group, m: ShellMats, W: number, D: number, topY: number, color: number, accent: number): void {
  const { std, box } = kit;
  const bodyH = topY - 0.4 - LOBBY_H;
  const geo = new THREE.BoxGeometry(W, bodyH, D);
  applyWindowUVs(geo, W, bodyH, D);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < 24; i++) if (i < 8 || i > 15) uv.setY(i, uv.getY(i) + LOBBY_H / 28); // the windows stay where they were
  const body = new THREE.Mesh(geo, createWindowMaterial(color, 1.25));
  body.position.y = LOBBY_H + bodyH / 2;
  body.castShadow = body.receiveShadow = true;
  group.add(body);
  box(neonMaterial(accent, 2.6), W + 0.22, 1.1, D + 0.22, 0, topY - 0.95, 0);

  const wall = std(color, 0.84, 0.06);
  const plinth = std(0x3a3e45, 0.88, 0.1);
  /** A street wall: `along` its length, holes as [from, to, sill, head] */
  const street = (len: number, holes: [number, number, number, number][], x: number, z: number, turned: boolean) => {
    const put = (mat: THREE.Material, a: number, b: number, y0: number, y1: number, thick: number) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      const mid = (a + b) / 2;
      box(mat, turned ? thick : b - a, y1 - y0, turned ? b - a : thick, x + (turned ? 0 : mid), (y0 + y1) / 2, z + (turned ? mid : 0)).castShadow = mat !== m.glass;
    };
    let at = -len / 2;
    for (const [a, b, sill, head] of holes) {
      put(wall, at, a, 0, LOBBY_H, 0.4);
      put(plinth, at, a, 0, 0.9, 0.5);
      put(wall, a, b, head, LOBBY_H, 0.4);
      if (sill > 0) {
        put(plinth, a, b, 0, sill, 0.5);
        put(m.glass, a, b, sill, head, 0.04);
        const n = Math.round((b - a) / 2);
        for (let i = 0; i <= n; i++) {
          const c = a + ((b - a) * i) / n;
          put(m.trim, Math.max(a, c - 0.05), Math.min(b, c + 0.05), sill, head, 0.16);
        }
        put(m.trim, a, b, sill, sill + 0.08, 0.2);
        put(m.trim, a, b, head - 0.08, head, 0.2);
      }
      at = b;
    }
    put(wall, at, len / 2, 0, LOBBY_H, 0.4);
    put(plinth, at, len / 2, 0, 0.9, 0.5);
  };
  const w = W / 2 - 2.6;
  street(W, [[-w, -4, 0.9, 4.3], [-2.2, 2.2, 0, 3.4], [4, w, 0.9, 4.3]], 0, -D / 2 + 0.2, false);
  street(W, [], 0, D / 2 - 0.2, false);
  for (const s of [-1, 1]) street(D - 0.8, [[-D / 2 + 2.4, -1, 0.9, 4.3]], s * (W / 2 - 0.2), 0, true);
}

/** The canopy over the street doors, and the stone band up to the first whole row of windows (they are 3.5 m apart) */
export function towerFront(kit: Kit, m: ShellMats, canopy: THREE.Material, W: number, D: number, reach: number, color: number, band: number): void {
  const { std, box, light } = kit;
  const z = -D / 2 - reach / 2 + 0.1;
  box(canopy, 7, 0.28, reach, 0, 3.75, z).castShadow = true;
  box(m.trim, 7.1, 0.12, reach + 0.1, 0, 3.58, z);
  for (const x of [-2.2, 0, 2.2]) box(m.lamp, 0.5, 0.04, 0.5, x, 3.51, z);
  light(0xffe2b4, 6, 10, 0, 2.6, -D / 2 - 2);
  box(std(color, 0.7), W + 0.1, 7 - LOBBY_H, D + 0.1, 0, (7 + LOBBY_H) / 2, 0).castShadow = true;
  for (const y of [LOBBY_H + 0.1, 6.9]) box(std(band, 1, 0), W + 0.24, 0.22, D + 0.24, 0, y, 0);
}

/** The glass top floor: corner posts, panes about 2.1 m wide between mullions, doors in the middle of two sides */
export function towerCrown(kit: Kit, m: ShellMats, cw: number, cd: number, color: number, accent: number): void {
  const { std, box } = kit;
  const wall = std(color, 0.84, 0.06);
  const hw = cw / 2;
  const hd = cd / 2;
  for (const s of [-1, 1]) {
    box(wall, cw, CROWN_H - TOP_H - 0.4, 0.3, 0, (CROWN_H - 0.4 + TOP_H) / 2, s * (hd - 0.15)).castShadow = true;
    box(wall, 0.3, CROWN_H - TOP_H - 0.4, cd, s * (hw - 0.15), (CROWN_H - 0.4 + TOP_H) / 2, 0).castShadow = true;
    for (const t of [-1, 1]) box(wall, 0.5, TOP_H, 0.5, s * (hw - 0.25), TOP_H / 2, t * (hd - 0.25)).castShadow = true;
  }
  const glaze = (len: number, x: number, z: number, turned: boolean, door: boolean) => {
    const put = (mat: THREE.Material, w: number, h: number, thick: number, t: number, y: number) =>
      box(mat, turned ? thick : w, h, turned ? w : thick, x + (turned ? 0 : t), y, z + (turned ? t : 0));
    const runs = door ? [[-len / 2, -1.6], [1.6, len / 2]] : [[-len / 2, len / 2]];
    for (const [a, b] of runs) {
      const n = Math.round((b - a) / 2.1);
      put(m.glass, b - a, TOP_H, 0.03, (a + b) / 2, TOP_H / 2);
      put(m.trim, b - a, 0.14, 0.14, (a + b) / 2, 0.07);
      for (let i = 0; i <= n; i++) put(m.trim, 0.07, TOP_H, 0.14, a + ((b - a) * i) / n, TOP_H / 2);
    }
    if (door) put(m.glass, 3.2, TOP_H - 2.9, 0.03, 0, (TOP_H + 2.9) / 2);
  };
  glaze(cw - 0.9, 0, -hd + 0.15, false, true);
  glaze(cw - 0.9, 0, hd - 0.15, false, false);
  glaze(cd - 0.9, hw - 0.15, 0, true, true);
  glaze(cd - 0.9, -hw + 0.15, 0, true, false);
  box(neonMaterial(accent, 2.6), cw + 0.16, 0.3, cd + 0.16, 0, CROWN_H - 0.7, 0);
}

/** Paving, coping and low lamps round the terrace */
export function towerTerrace(kit: Kit, m: ShellMats, W: number, D: number): void {
  const { std, box } = kit;
  const paving = std(0xa79d8b, 0.92);
  for (const s of [-1, 1]) {
    box(paving, W - 0.8, 0.03, TERRACE - 0.4, 0, 0.015, s * (D / 2 - TERRACE / 2 - 0.2));
    box(paving, TERRACE - 0.4, 0.03, D - TERRACE * 2, s * (W / 2 - TERRACE / 2 - 0.2), 0.015, 0);
    box(m.trim, W, 0.05, 0.46, 0, 1.12, s * (D / 2 - 0.2));
    box(m.trim, 0.46, 0.05, D, s * (W / 2 - 0.2), 1.12, 0);
    for (let i = -2; i <= 2; i++) box(m.lamp, 0.4, 0.08, 0.04, i * (W / 5.36), 0.45, s * (D / 2 - 0.42));
  }
}

/** The housing over the elevator on the roof, with its lamps, mast and beacon. `cabFront` is where its doors are */
export function towerRoofHouse(kit: Kit, m: ShellMats, wall: THREE.Material, cabFront: number): void {
  const { box, cyl, light } = kit;
  const H = CROWN_H;
  const z = cabFront + 1.2;
  box(wall, 3.6, 0.2, 3.1, 0, H + 3.1, z).castShadow = true;
  light(0xffdcae, 5, 11, 0, H + 2.4, z - 3);
  box(wall, 1.6, 0.4, 0.22, 0, H + 2.8, cabFront);
  // a lamp either side of the floor counter, clear of it
  for (const x of [-1.1, 1.1]) box(m.lamp, 0.3, 0.12, 0.14, x, H + 2.82, cabFront - 0.17);
  cyl(m.steel, 0.07, 5, 1, H + 5.7, z + 0.6, 'y', 8);
  box(neonMaterial(0xff2030, 4), 0.4, 0.4, 0.4, 1, H + 8.3, z + 0.6);
}

/** Painted landing circle and its lamps, `z` its centre and `r` its radius */
export function towerHelipad(kit: Kit, group: THREE.Group, accent: number, lamp: THREE.Material, z: number, r: number): void {
  const { std, box, cyl } = kit;
  const white = std(0xe9e6dc, 0.8);
  const k = r / 5.5;
  const ring = (r0: number, r1: number, mat: THREE.Material) => {
    const g = new THREE.Mesh(new THREE.RingGeometry(r0 * k, r1 * k, 48), mat);
    g.rotation.x = -N / 2;
    g.position.set(0, CROWN_H + 0.045, z);
    g.receiveShadow = true;
    group.add(g);
  };
  ring(4.7, 5.1, white);
  ring(5.35, 5.5, std(accent, 0.6));
  for (const x of [-1.1, 1.1]) box(white, 0.55, 0.02, 3.6, x, CROWN_H + 0.045, z);
  box(white, 1.7, 0.02, 0.55, 0, CROWN_H + 0.045, z);
  for (let i = 0; i < 12; i++) cyl(lamp, 0.1, 0.1, Math.sin((i * N) / 6) * 5.9 * k, CROWN_H + 0.08, z + Math.cos((i * N) / 6) * 5.9 * k, 'y', 8);
}
