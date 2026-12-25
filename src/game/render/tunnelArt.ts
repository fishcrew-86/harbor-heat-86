import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BAY, exitKey, EXIT_SIGNS, exits, FLOOR, GATE, HARBOR_TUNNELS, PARK, PARKING, pieces, QUAY_Y, ROOF, TRUCK, TUNNELS_ID, type TunnelPiece,
} from '../data/tunnelNetwork';
import { tunnelSigns, type TunnelSign } from '../data/tunnelSigns';
import type { CityConfig } from '../data/types';
import { artMaterial, artParts, hasArt, type ArtPlacement } from './artModels';
import { radialTexture } from './atmosphere';
import { mergeStreetArt, streetPlace } from './streetArt';
import { litByTunnel } from './tunnelLight';

/**
 * What stands and hangs in Harbor City's tunnels (#643): the models of art/baku/tunnels.js on the spots laid out in
 * data/tunnelNetwork.ts, boards and stencils that say which way each way out is, and the paint on the armoured truck.
 */
export const drawsTunnel = (id: string): boolean => id.startsWith(TUNNELS_ID) && hasArt('tn_truck');

const CHUNK = 60;
const yawOf = (nx: number, nz: number) => Math.atan2(nx, nz);

let solid: THREE.Material | undefined;
/** The city's shared art finish, lit from down here */
export function belowMaterial(): THREE.Material {
  if (solid) return solid;
  const m = litByTunnel(artMaterial('matte').clone() as THREE.MeshStandardMaterial);
  m.name = 'tunnel-art';
  m.userData = { batchAsIs: true };
  return (solid = m);
}

/** One mesh per stretch of tunnel and finish */
function merge(parent: THREE.Object3D, placements: readonly ArtPlacement[]): void {
  const cells = new Map<string, { material: THREE.Material; parts: THREE.BufferGeometry[] }>();
  for (const p of placements) for (const { geometry, finish } of artParts(p.model, p.tint)) {
    const glow = finish === 'glow';
    const key = `${glow}|${Math.floor(p.matrix.elements[12] / CHUNK)},${Math.floor(p.matrix.elements[14] / CHUNK)}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, cell = { material: glow ? artMaterial('glow') : belowMaterial(), parts: [] });
    cell.parts.push(geometry.clone().applyMatrix4(p.matrix));
  }
  for (const { material, parts } of cells.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    for (const g of parts) g.dispose();
    mesh.name = 'tunnel-covered';
    parent.add(mesh);
  }
}

/* ---------------- paint ---------------- */
type Pen = CanvasRenderingContext2D;
interface Decal { w: number; h: number; matrix: THREE.Matrix4; draw: (g: Pen, w: number, h: number) => void; /** the same picture is drawn once */ key: string; px?: number }
const at = (x: number, y: number, z: number, yaw: number, flat = false) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(flat ? -Math.PI / 2 : 0, yaw, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));

/** All the paint on one sheet: a single mesh */
function paint(parent: THREE.Object3D, decals: readonly Decal[], own = 0.012, H = 2048): void {
  const W = 4096, GAP = 4;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d')!;
  const spots = new Map<string, [number, number, number, number]>();
  let x = 0, y = 0, row = 0;
  for (const d of [...decals].sort((a, b) => b.h * (b.px ?? 110) - a.h * (a.px ?? 110))) {
    if (spots.has(d.key)) continue;
    const w = Math.round(d.w * (d.px ?? 110)), h = Math.round(d.h * (d.px ?? 110));
    if (x + w > W) { x = 0; y += row + GAP; row = 0; }
    if (y + h > H) { console.warn(`No room for tunnel sign ${d.key}`); continue; }
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y);
    d.draw(g, w, h);
    g.restore();
    spots.set(d.key, [x, y, w, h]);
    x += w + GAP; row = Math.max(row, h);
  }
  const parts = decals.flatMap((d) => {
    const spot = spots.get(d.key);
    if (!spot) return [];
    const plane = new THREE.PlaneGeometry(d.w, d.h), uv = plane.getAttribute('uv');
    for (let i = 0; i < 4; i++) uv.setXY(i, (spot[0] + uv.getX(i) * spot[2]) / W, 1 - (spot[1] + (1 - uv.getY(i)) * spot[3]) / H);
    return [plane.applyMatrix4(d.matrix)];
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const material = litByTunnel(new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    { key: `-paint${own}`, light: `(tunnelLit(vBelow, belowN) * 1.15 + ${own.toFixed(3)})` });
  material.userData.batchAsIs = true;
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.name = 'tunnel-covered';
  mesh.renderOrder = 1;
  parent.add(mesh);
}

const FONT = '"Arial Narrow", "Helvetica Neue Condensed", Arial, sans-serif';
const arrow = (g: Pen, way: 'left' | 'right' | 'ahead', x: number, y: number, r: number) => {
  g.save();
  g.translate(x, y);
  g.rotate(way === 'ahead' ? 0 : way === 'right' ? Math.PI / 2 : -Math.PI / 2);
  g.beginPath();
  for (const [i, [u, v]] of ([[0, -1], [0.85, -0.1], [0.34, -0.1], [0.34, 0.95], [-0.34, 0.95], [-0.34, -0.1], [-0.85, -0.1]] as const).entries()) (i ? g.lineTo : g.moveTo).call(g, u * r, v * r);
  g.closePath();
  g.fill();
  g.restore();
};
/** Paint that has been there since the digging stopped */
const wear = (g: Pen, w: number, h: number, seed: number, much: number) => {
  let s = Math.abs(seed) + 1;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < (w * h) / 900 * much; i++) {
    g.fillStyle = `rgba(0,0,0,${0.25 + next() * 0.75})`;
    const r = 0.6 + next() ** 3 * 9;
    g.beginPath(); g.ellipse(next() * w, next() * h, r * (0.6 + next()), r, next() * 3, 0, 7); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
};
const nameOf = new Map(exits.map((e) => [e.id, EXIT_SIGNS[exitKey(e)]]));

function signDecal(s: TunnelSign): Decal {
  const key = s.kind + JSON.stringify(s.lines), yaw = yawOf(s.nx, s.nz);
  if (s.kind === 'board') {
    const order = { left: 0, ahead: 1, right: 2 };
    const lines = [...s.lines].sort((a, b) => order[a.arrow] - order[b.arrow]);
    return {
      key, w: 8, h: 0.8, matrix: at(s.x + s.nx * 0.05, ROOF - 0.56, s.z + s.nz * 0.05, yaw), px: 128,
      draw: (g, w, h) => {
        g.fillStyle = '#12201b'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#d8d2c0'; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
        const cell = w / lines.length;
        lines.forEach((l, i) => {
          const x0 = i * cell;
          if (i) { g.fillStyle = '#d8d2c0'; g.fillRect(x0 - 1.5, 14, 3, h - 28); }
          const right = l.arrow === 'right', ax = right ? x0 + cell - 48 : x0 + 48, room = cell - 104, tx = right ? x0 + 14 : x0 + 90;
          const names = l.exits.map((e) => nameOf.get(e.id)!);
          g.fillStyle = names[0].color;
          arrow(g, l.arrow, ax, h / 2, 32);
          // two to a line, each in its own colour
          const rows = names.length > 2 ? [names.slice(0, 2), names.slice(2)] : names.length === 2 && cell < 440 ? [[names[0]], [names[1]]] : [names];
          rows.forEach((row, r) => {
            const gap = 16;
            let size = rows.length > 1 ? 38 : 52;
            const wide = () => { g.font = `700 ${size}px ${FONT}`; return row.reduce((sum, n) => sum + g.measureText(n.text).width + gap, -gap); };
            while (wide() > room && size > 14) size--;
            let x = right ? tx + room - wide() : tx;
            g.textAlign = 'left'; g.textBaseline = 'middle';
            for (const n of row) { g.fillStyle = n.color; g.fillText(n.text, x, rows.length > 1 ? h * (0.31 + r * 0.4) : h * 0.53); x += g.measureText(n.text).width + gap; }
          });
        });
      },
    };
  }
  if (s.kind === 'turn') {
    return {
      key, w: 6.4, h: 1.2, matrix: at(s.x + s.nx * 0.03, FLOOR + 1.75, s.z + s.nz * 0.03, yaw), px: 70,
      draw: (g, w, h) => {
        g.fillStyle = '#d9a829'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#16181a';
        const left = s.lines[0].arrow === 'left';
        for (let i = -1; i < 7; i++) {
          const x = i * 76, d = left ? -1 : 1, m = x + 38;
          g.beginPath(); g.moveTo(m - d * 26, 0); g.lineTo(m + d * 12, 0); g.lineTo(m + d * 46, h / 2); g.lineTo(m + d * 12, h); g.lineTo(m - d * 26, h); g.lineTo(m + d * 8, h / 2); g.closePath(); g.fill();
        }
        wear(g, w, h, 5, 1);
      },
    };
  }
  return {
    key, w: 4.6, h: 1.05, matrix: at(s.x + s.nx * 0.02, FLOOR + 2.15, s.z + s.nz * 0.02, yaw), px: 90,
    draw: (g, w, h) => {
      for (const l of s.lines) {
        const right = l.arrow === 'right', { text, color } = nameOf.get(l.exits[0].id)!;
        g.fillStyle = color;
        arrow(g, l.arrow, right ? w - 26 : 26, h / 2, 22);
        g.textAlign = right ? 'right' : 'left'; g.textBaseline = 'middle';
        const tx = right ? w - 56 : 56;
        let size = 34;
        do g.font = `700 ${size--}px ${FONT}`; while (g.measureText(text).width > w / 2 - 66);
        g.fillText(text, tx, h * 0.34);
        g.font = `700 26px ${FONT}`;
        g.fillText(`${Math.round(l.exits[0].metres / 10) * 10} M`, tx, h * 0.7);
      }
      wear(g, w, h, Math.round(s.x * 7 + s.z), 0.9);
    },
  };
}

/** What you see of a board from behind */
const backDecal = (s: TunnelSign): Decal => ({
  key: 'board-back', w: 8, h: 0.8, matrix: at(s.x - s.nx * 0.05, ROOF - 0.56, s.z - s.nz * 0.05, yawOf(-s.nx, -s.nz)), px: 100,
  draw: (g, w, h) => {
    g.fillStyle = '#1b2422'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a39d8b'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#b98c22';
    for (const x0 of [14, w - 154]) { g.save(); g.beginPath(); g.rect(x0, 14, 140, h - 28); g.clip(); for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(x0 + i * 36, h); g.lineTo(x0 + i * 36 + 18, h); g.lineTo(x0 + i * 36 + 62, 0); g.lineTo(x0 + i * 36 + 44, 0); g.fill(); } g.restore(); }
    g.fillStyle = '#b8b2a0'; g.font = `700 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CLEARANCE 14 FT', w / 2, h * 0.53);
  },
});
/** The way to the water, on the wall before the gate and on the gate itself */
function canalSigns(): Decal[] {
  const middle = (GATE.x0 + GATE.x1) / 2;
  const word = (key: string, text: string, w: number, h: number, matrix: THREE.Matrix4, way?: 'left' | 'right' | 'ahead'): Decal => ({
    key, w, h, matrix, px: 100, draw: (g, cw, ch) => {
      g.fillStyle = '#123247'; g.fillRect(0, 0, cw, ch);
      g.strokeStyle = g.fillStyle = '#e2dccb'; g.lineWidth = 6; g.strokeRect(7, 7, cw - 14, ch - 14);
      g.font = `700 ${Math.round(ch * 0.74)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, way ? cw * 0.42 : cw / 2, ch * 0.54, cw * (way ? 0.66 : 0.88));
      if (way) arrow(g, way, cw * 0.87, ch / 2, ch * 0.28);
    },
  });
  return [
    word('canal-wall', 'CANAL', 4.4, 1.1, at(GATE.x0 - 3, -0.85, GATE.wall - 0.03, Math.PI), 'left'),
    // and one sticking out from the gate's post, square to you as you drive up
    word('canal-post', 'CANAL', 4, 1.2, at(GATE.x0 - 0.75, QUAY_Y + 5.3, GATE.sluice - 2.6, yawOf(-1, 0)), 'right'),
    word('canal-post-back', 'CANAL', 4, 1.2, at(GATE.x0 - 0.7, QUAY_Y + 5.3, GATE.sluice - 2.6, yawOf(1, 0)), 'left'),
    word('canal-gate', 'CANAL', 5, 1.2, at(middle, QUAY_Y + 5.62, GATE.sluice - 0.16, Math.PI), 'ahead'),
    word('drain-gate', 'TUNNEL', 5, 1.2, at(middle, QUAY_Y + 5.62, GATE.sluice + 0.16, 0)),
  ];
}

/** Spray paint: fat letters with a dark edge, a shine and a few runs */
const tag = (g: Pen, text: string, x: number, y: number, size: number, fill: string, edge: string, tilt = -0.06) => {
  g.save();
  g.translate(x, y); g.rotate(tilt);
  g.font = `italic 900 ${size}px "Arial Black", Impact, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = edge; g.lineWidth = size * 0.3; g.strokeText(text, 0, 0);
  g.strokeStyle = '#e8e2d2'; g.lineWidth = size * 0.12; g.strokeText(text, 0, 0);
  g.fillStyle = fill; g.fillText(text, 0, 0);
  const wide = g.measureText(text).width;
  g.strokeStyle = fill; g.lineWidth = Math.max(1.5, size * 0.035);
  for (let i = 0; i < 6; i++) { const u = (((i * 37) % 11) / 11 - 0.5) * wide * 0.9; g.beginPath(); g.moveTo(u, size * 0.3); g.lineTo(u, size * (0.5 + ((i * 53) % 7) * 0.06)); g.stroke(); }
  g.restore();
};
const scrawl = (g: Pen, x: number, y: number, r: number, color: string, seed: number, line = 4) => {
  g.strokeStyle = color; g.lineWidth = line; g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < 26; i++) { const a = i * 0.8 + seed, k = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + seed)); g.lineTo(x + (i / 26 - 0.5) * r * 2.4 + Math.cos(a) * r * 0.24 * k, y + Math.sin(a * 1.3) * r * 0.55 * k); }
  g.stroke();
};
const WALL_ART: [string, string, string][] = [['RATZ', '#c2497e', '#1d1a26'], ['HARBOR 86', '#4aa39c', '#15242a'], ['KOI', '#d8783a', '#2a1712'], ['NO TOLL', '#8c62b8', '#191425'], ['ZEKE', '#c9b03c', '#2a2410']];
const mural = (i: number, x: number, z: number, nx: number, nz: number, w = 4.4): Decal => {
  const [text, fill, edge] = WALL_ART[i % WALL_ART.length];
  return { key: `mural${i}`, w, h: 1.9, matrix: at(x + nx * 0.025, FLOOR + 1.75, z + nz * 0.025, yawOf(nx, nz)), px: 84, draw: (g, cw, ch) => {
    scrawl(g, cw * 0.2, ch * 0.24, 34, edge, i, 5); scrawl(g, cw * 0.82, ch * 0.8, 30, '#d9d2c0', i + 2, 3);
    tag(g, text, cw / 2, ch * 0.52, Math.min(ch * 0.5, (cw * 1.15) / text.length), fill, edge);
    wear(g, cw, ch, 31 + i, 0.5);
  } };
};

function truckPaint(): Decal[] {
  const side = TRUCK.z + 1.165, rear = TRUCK.x + 3.602;
  return [
    { key: 'truck-side', w: 2.3, h: 1.95, matrix: at(TRUCK.x + 2.35, FLOOR + 1.86, side, 0), px: 150, draw: (g, w, h) => {
      g.font = `900 58px "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#d9d3bf';
      g.fillText('ARMORED', w / 2, h * 0.2, w * 0.94);
      g.font = `700 24px ${FONT}`; g.fillText('HARBOR CASH CARRIERS', w / 2, h * 0.36, w * 0.9);
      wear(g, w, h * 0.45, 9, 2.6);
      tag(g, 'KOI', w * 0.35, h * 0.68, 92, '#c2497e', '#1a1420', -0.12); tag(g, '86', w * 0.8, h * 0.74, 66, '#46a79f', '#12252a', 0.1); scrawl(g, w * 0.6, h * 0.5, 44, '#dfe0d8', 3, 4);
    } },
    { key: 'truck-rear', w: 2, h: 1.7, matrix: at(rear, FLOOR + 1.86, TRUCK.z, Math.PI / 2), px: 130, draw: (g, w, h) => {
      tag(g, 'RATZ', w * 0.5, h * 0.62, 74, '#d8783a', '#23140f', -0.1); scrawl(g, w * 0.3, h * 0.26, 36, '#46a79f', 5, 4); scrawl(g, w * 0.72, h * 0.9, 30, '#e4dfcf', 1, 3);
    } },
    { key: 'truck-cab', w: 1.0, h: 0.75, matrix: at(TRUCK.x - 1.95, FLOOR + 1.2, TRUCK.z + 1.14, 0), px: 130, draw: (g, w, h) => { tag(g, 'ZK', w * 0.5, h * 0.5, 58, '#c9b03c', '#20200f', 0.05); } },
  ];
}

function floorPaint(): Decal[] {
  const line = (x0: number, x1: number, z0: number, z1: number): Decal => ({
    key: `line${(x1 - x0).toFixed(1)}x${(z1 - z0).toFixed(1)}`, w: x1 - x0, h: z1 - z0, matrix: at((x0 + x1) / 2, FLOOR + 0.012, (z0 + z1) / 2, 0, true), px: 60,
    draw: (g, w, h) => { g.fillStyle = '#d2cbb6'; g.fillRect(0, 0, w, h); wear(g, w, h, 3, 3); },
  });
  const T = 0.06, half = PARK.wide / 2;
  const lines = PARKING.flatMap(({ x, z, nose }) => (nose === 'north'
    ? [x - half, x + half].map((u) => line(u - T, u + T, BAY.z0 + 0.3, BAY.z0 + 0.3 + PARK.long))
    : [z - half, z + half].map((v) => line(BAY.x0 + 0.3, BAY.x0 + 0.3 + PARK.long, v - T, v + T))));
  // where neighbours share a line it is painted once
  return lines.filter((d, i) => !lines.some((o, j) => j < i && o.key === d.key && Math.hypot(o.matrix.elements[12] - d.matrix.elements[12], o.matrix.elements[14] - d.matrix.elements[14]) < 0.1));
}

/** Soft dark patches where heavy things stand */
function shadows(parent: THREE.Object3D, list: readonly TunnelPiece[]): void {
  const parts = list.filter((p) => p.y === FLOOR && p.model !== 'column').map((p) => {
    const plane = new THREE.PlaneGeometry(p.width + 1.5, p.depth + 1.5);
    return plane.applyMatrix4(at(p.x, FLOOR + 0.02, p.z, 0, true));
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false }));
  mesh.name = 'tunnel-covered';
  parent.add(mesh);
}

/* ---------------- all of it ---------------- */
export function addTunnelArt(root: THREE.Object3D, tunnels: THREE.Group, city: CityConfig): void {
  if (!hasArt('tn_truck') || !city.tunnels?.includes(HARBOR_TUNNELS)) return;
  const group = new THREE.Group();
  group.name = 'tunnel-art';
  const below: ArtPlacement[] = [], above: ArtPlacement[] = [];
  const put = (...args: Parameters<typeof streetPlace>) => below.push(streetPlace(...args));
  const quarter = Math.PI / 2;

  for (const p of pieces) {
    const yaw = p.turn * quarter;
    if (p.model === 'parapet') {
      const alongX = p.width > p.depth, long = alongX ? p.width : p.depth, n = Math.max(1, Math.round(long));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * long;
        above.push(streetPlace('tn_parapet', p.x + (alongX ? t : 0), 0, p.z + (alongX ? 0 : t), alongX ? 0 : quarter, long / n, 1, 1));
        if (p.id.includes('stairs')) above.push(streetPlace('tn_stair_rail', p.x + (alongX ? t : 0), p.height, p.z + (alongX ? 0 : t), alongX ? 0 : quarter, long / n, 1, 1));
      }
    } else if (p.y > FLOOR) above.push(streetPlace(p.model === 'sluice' ? 'tn_sluice' : 'tn_bollard', p.x, p.y, p.z, yaw));
    else if (p.model === 'table') { put('tn_table', p.x, p.y, p.z, yaw); put(p.x < TRUCK.x - 0.5 ? 'tn_goods_a' : 'tn_goods_b', p.x, p.y + 0.775, p.z, Math.PI); }
    else put({ truck: 'tn_truck', work_light: 'tn_work_light', cable_drum: 'tn_spool', drum_flat: 'tn_spool_flat', pipe_stack: 'tn_pipes', pipe_elbow: 'tn_riser', crates: 'tn_crates', column: 'tn_column' }[p.model as string] ?? 'tn_bollard', p.x, p.y, p.z, yaw);
  }

  for (const l of HARBOR_TUNNELS.lamps ?? []) {
    if (l.kind !== 'amber') continue;
    if (l.nx || l.nz) put('tn_lamp', l.x, l.y, l.z, yawOf(l.nx ?? 0, l.nz ?? 0));
    else put('tn_lamp_roof', l.x, ROOF, l.z);
  }

  // the main and its cables run along one wall of every line, and stop where something else goes through
  for (const w of HARBOR_TUNNELS.walls) {
    const alongX = w.width > w.depth, long = alongX ? w.width : w.depth;
    if (long < 20) continue;
    // the north or west wall of a tunnel, seen from inside: only where that side is under a ceiling
    const nx = alongX ? 0 : 1, nz = alongX ? 1 : 0;
    const face = (alongX ? w.z : w.x) + 0.5;
    const from = (alongX ? w.x : w.z) - long / 2;
    const roofed = (t: number) => {
      const x = alongX ? t : face + 1.5, z = alongX ? face + 1.5 : t;
      return HARBOR_TUNNELS.ceilings.some((c) => Math.abs(x - c.x) < c.width / 2 && Math.abs(z - c.z) < c.depth / 2);
    };
    let start: number | undefined;
    for (let t = from; t <= from + long + 0.01; t += 1) {
      const on = t < from + long && roofed(t + 0.5);
      if (on) { start ??= t; continue; }
      if (start !== undefined && t - start > 6) {
        const mid = (start + t) / 2, len = t - start, y = ROOF - 0.62;
        put('tn_main', alongX ? mid : face, y, alongX ? face : mid, yawOf(nx, nz), len, 1, 1);
        for (let j = start + 1.5; j < t; j += 5) put('tn_main_joint', alongX ? j : face, y, alongX ? face : j, yawOf(nx, nz));
      }
      start = undefined;
    }
  }

  const signs = tunnelSigns(city.roadGraph, HARBOR_TUNNELS, 15, 10);
  for (const s of signs) if (s.kind === 'board') put('tn_board', s.x, ROOF - 0.96, s.z, yawOf(s.nx, s.nz));
  for (const [i, s] of signs.filter((s) => s.kind === 'stencil').entries()) {
    // a switch box a few steps from every other stencil, on the same wall
    if (i % 2) put('tn_cabinet', s.x - s.nz * 5, FLOOR + 0.5, s.z + s.nx * 5, yawOf(s.nx, s.nz));
  }

  merge(group, below);
  shadows(group, pieces);
  paint(group, [
    ...signs.filter((s) => s.kind === 'stencil').map(signDecal), ...truckPaint(), ...floorPaint(),
    mural(0, BAY.x0, -123, 1, 0), mural(1, -156.6, BAY.z0, 0, 1, 5.4), mural(2, BAY.x1, -134.5, -1, 0), mural(3, -96, -107, 0, -1), mural(4, -15, -80, -1, 0), mural(0, 60, -39, 0, -1), mural(2, -243, 6, 1, 0),
  ]);
  // the boards are lit from inside and the chevrons are reflective, so both read from a dark stretch
  const boards = signs.filter((s) => s.kind === 'board');
  paint(group, [...signs.filter((s) => s.kind !== 'stencil').map(signDecal), ...boards.map(backDecal), ...canalSigns()], 0.42, 1024);
  tunnels.add(group);
  mergeStreetArt(root, above);
}
