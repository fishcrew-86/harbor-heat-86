import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  exitKey, CABINETS, DEN, EXIT_SIGNS, exits, FLOOR, GATE, HALL, HALLS, HARBOR_TUNNELS, MURALS, pieces, QUAY_Y, ROOF, TRUCK, TUNNELS_ID, WIDE, type TunnelPiece,
} from '../data/tunnelNetwork';
import { crackerMarks, MARK_LINES, type CrackerMark } from '../data/cracker';
import { MARK, tunnelSigns, type Arrow, type TunnelSign } from '../data/tunnelSigns';
import type { CityConfig } from '../data/types';
import { artMaterial, artParts, hasArt, type ArtPlacement } from './artModels';
import { radialTexture } from './atmosphere';
import { mergeStreetArt, streetPlace } from './streetArt';
import { litByTunnel } from './tunnelLight';

/**
 * What stands and hangs in Harbor City's tunnels (#643): the models of art/baku/tunnels.js on the spots laid out in
 * data/tunnelNetwork.ts, the words and arrows sprayed on the walls that say which way each way out is, and the paint on the armoured truck.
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

/** A mark is for whoever comes straight at it: seen from the side, driving past, its arrow would send you wrong, so it fades out */
const FACING = 'diffuseColor.a *= smoothstep(0.6, 0.8, abs(dot(normalize(vViewPosition), normalize(vNormal))));';
/** All the paint on one sheet: a single mesh */
function paint(parent: THREE.Object3D, decals: readonly Decal[], own = 0.012, H = 2048, facing = false): void {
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
    { key: `-paint${own}${facing}`, color: facing ? FACING : '', light: `(tunnelLit(vBelow, belowN) * 1.15 + ${own.toFixed(3)})` });
  material.userData.batchAsIs = true;
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.name = 'tunnel-covered';
  mesh.renderOrder = 1;
  parent.add(mesh);
}

const FONT = '"Arial Narrow", "Helvetica Neue Condensed", Arial, sans-serif';
/** One pull of a spray can: a soft edge, a solid middle */
const spray = (g: Pen, color: string, width: number, path: () => void) => {
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = color;
  for (const [wide, alpha] of [[2.1, 0.14], [1.45, 0.28], [1, 0.95]]) { g.globalAlpha = alpha; g.lineWidth = width * wide; g.beginPath(); path(); g.stroke(); }
  g.globalAlpha = 1;
};
/** An arrow by hand, `r` from its middle to its tip */
const arrow = (g: Pen, way: Arrow, x: number, y: number, r: number, color: string) => {
  const d = way === 'left' ? -1 : 1, width = r * 0.24;
  spray(g, color, width, () => { g.moveTo(x - d * r, y + r * 0.1); g.quadraticCurveTo(x, y - r * 0.12, x + d * r * 0.9, y); });
  spray(g, color, width, () => { g.moveTo(x + d * r * 0.36, y - r * 0.55); g.lineTo(x + d * r, y); g.lineTo(x + d * r * 0.3, y + r * 0.5); });
};
/** Capitals as a can draws them, on a box 1 wide and 1 high */
const HAND: Record<string, number[][]> = {
  A: [[0, 1, 0.5, 0, 1, 1], [0.2, 0.65, 0.82, 0.62]], B: [[0, 0, 0, 1, 0.8, 0.95, 0.9, 0.7, 0.6, 0.5, 0, 0.48], [0, 0, 0.7, 0.05, 0.8, 0.28, 0.6, 0.5]], C: [[0.95, 0.12, 0.5, 0, 0.08, 0.3, 0.05, 0.72, 0.5, 1, 0.98, 0.86]],
  D: [[0.03, 0, 0, 1, 0.6, 0.95, 0.94, 0.62, 0.9, 0.3, 0.55, 0.04, 0.03, 0]], U: [[0.02, 0, 0.04, 0.72, 0.45, 1, 0.9, 0.74, 0.95, 0]],
  E: [[0.92, 0, 0.05, 0.03, 0, 1, 0.95, 0.97], [0.03, 0.5, 0.75, 0.47]], G: [[0.92, 0.1, 0.45, 0, 0.05, 0.4, 0.12, 0.85, 0.55, 1, 0.95, 0.85, 0.95, 0.55, 0.55, 0.56]], H: [[0, 0, 0.03, 1], [0.95, 0, 0.92, 1], [0, 0.52, 0.94, 0.48]],
  I: [[0.5, 0, 0.48, 1]], L: [[0.05, 0, 0, 1, 0.9, 0.96]], N: [[0, 1, 0.04, 0, 0.92, 1, 0.96, 0]], O: [[0.5, 0, 0.08, 0.25, 0.05, 0.75, 0.5, 1, 0.92, 0.75, 0.95, 0.25, 0.5, 0]], P: [[0.03, 1, 0, 0, 0.75, 0.04, 0.92, 0.28, 0.7, 0.54, 0.02, 0.56]],
  R: [[0.03, 1, 0, 0, 0.75, 0.04, 0.9, 0.26, 0.68, 0.5, 0.02, 0.52, 0.95, 1]], S: [[0.92, 0.1, 0.45, 0, 0.06, 0.22, 0.3, 0.46, 0.8, 0.6, 0.92, 0.82, 0.5, 1, 0.02, 0.88]], T: [[0, 0.02, 1, 0], [0.5, 0, 0.47, 1]], X: [[0, 0, 0.95, 1], [0.95, 0, 0, 1]],
};
/** How wide a letter and the gap after it are, for one 1 high */
const LETTER = 0.62, GAP_L = 0.26;
const wordWidth = (text: string, h: number) => text.length * h * (LETTER + GAP_L) - h * GAP_L;
const sprayWord = (g: Pen, text: string, x: number, y: number, h: number, color: string, seed: number) => {
  [...text].forEach((ch, i) => {
    const wob = Math.sin(seed * 3.1 + i * 2.3), left = x + i * h * (LETTER + GAP_L), top = y - h / 2 + wob * h * 0.06, high = h * (1 + 0.07 * Math.cos(seed + i * 1.7));
    for (const line of HAND[ch] ?? []) spray(g, color, h * 0.15, () => {
      for (let k = 0; k < line.length; k += 2) (k ? g.lineTo : g.moveTo).call(g, left + (line[k] + wob * 0.05 * line[k + 1]) * h * LETTER, top + line[k + 1] * high);
    });
    // it ran where the can stood still
    if ((i + Math.round(seed)) % 3 === 0) { const u = left + h * LETTER * (HAND[ch]?.[0][0] ?? 0.5); g.globalAlpha = 0.8; g.lineWidth = h * 0.045; g.strokeStyle = color; g.beginPath(); g.moveTo(u, top + high * 0.9); g.lineTo(u, top + high * (1.15 + 0.2 * Math.abs(wob))); g.stroke(); g.globalAlpha = 1; }
  });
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

const SPRAY_PX = 90;
/** Half white: the amber lamps swallow plain green and blue */
const pale = (color: string) => `#${new THREE.Color(color).lerpColors(new THREE.Color(color), new THREE.Color(0xffffff), 0.5).getHexString()}`;
function signDecal(s: TunnelSign): Decal {
  const yaw = yawOf(s.nx, s.nz), seed = Math.abs(Math.round(s.x * 7 + s.z)) % 97;
  // a line for every way out, those going the same way under one another; the two ways apart
  const rows = s.lines.flatMap((l) => l.exits.map((e) => ({ arrow: l.arrow, text: nameOf.get(e.id)!.text, color: pale(nameOf.get(e.id)!.color) })));
  const ROW = 0.62, w = s.kind === 'turn' ? 3.2 : MARK, h = s.kind === 'turn' ? 1.5 : rows.length * ROW + 0.35;
  return {
    key: `${s.kind}${seed}${JSON.stringify(s.lines)}`, w, h, matrix: at(s.x + s.nx * 0.02, FLOOR + 1.85, s.z + s.nz * 0.02, yaw), px: SPRAY_PX,
    draw: (g, cw, ch) => {
      if (s.kind === 'turn') { arrow(g, s.lines[0].arrow, cw / 2, ch / 2, ch * 0.62, '#e2dccb'); return wear(g, cw, ch, seed, 0.4); }
      rows.forEach(({ arrow: way, text, color }, i) => {
        const size = 0.4 * SPRAY_PX, y = (i + 0.5) * ROW * SPRAY_PX + 0.12 * SPRAY_PX, right = way === 'right', a = 0.36 * SPRAY_PX, room = cw - a * 2 - 40;
        const tall = Math.min(size, size * room / wordWidth(text, size)), wide = wordWidth(text, tall);
        // the arrow leads, except inside an opening: there it is at the corner, the end you see first
        const atRight = right !== (s.kind === 'corner');
        arrow(g, way, atRight ? cw - a - 12 : a + 12, y, a, color);
        sprayWord(g, text, atRight ? cw - a * 2 - 26 - wide : a * 2 + 26, y, tall, color, seed + i);
      });
      wear(g, cw, ch, seed, 0.35);
    },
  };
}
/** The word for the way to the water, on the gate itself */
const canalWord = (): Decal => ({
  key: 'canal-gate', w: 4, h: 1.2, matrix: at((GATE.x0 + GATE.x1) / 2, QUAY_Y + 5.62, GATE.sluice - 0.16, Math.PI), px: 80,
  draw: (g, w, h) => { const tall = h * 0.6; sprayWord(g, 'CANAL', (w - wordWidth('CANAL', tall)) / 2, h / 2, tall, pale(EXIT_SIGNS.drain.color), 4); wear(g, w, h, 12, 0.3); },
});

/** The Cracker's mark (#15), as it is chalked on his crates, and an arrow to him. In chalk white, for nobody else's paint is */
function crackerDecal(m: CrackerMark): Decal {
  const right = m.arrow === 'right';
  return { key: `cracker-${m.arrow}`, w: 2.5, h: 1.6, matrix: at(m.x + m.nx * 0.03, m.y + 1.85, m.z + m.nz * 0.03, yawOf(m.nx, m.nz)), px: 100, draw: (g, w, h) => {
    const r = h * 0.29, x = right ? h * 0.52 : w - h * 0.52, y = h * 0.57, white = '#fffaf0';
    for (const line of MARK_LINES) spray(g, white, r * 0.23, () => { for (const [u, v] of line) g.lineTo(x + u * r, y + v * r); });
    arrow(g, m.arrow, right ? w - h * 0.33 : h * 0.33, y, h * 0.26, white);
    wear(g, w, h, 7, 0.15);
  } };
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
    else if (p.model === 'table' && p.x > DEN.x0 && p.x < DEN.x1 && p.z > DEN.z0 && p.z < DEN.z1 && hasArt('ck_den_bench')) continue; // the Cracker's bench is his own (crackerDen.ts)
    else if (p.model === 'table') { put('tn_table', p.x, p.y, p.z, yaw); if (p.x < TRUCK.x + 2) put(p.x < TRUCK.x - 0.5 ? 'tn_goods_a' : 'tn_goods_b', p.x, p.y + 0.775, p.z, Math.PI); }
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

  const signs = tunnelSigns(city.roadGraph, HARBOR_TUNNELS, HALLS, HALL, WIDE);
  for (const { x, z, nx, nz } of CABINETS) put('tn_cabinet', x, FLOOR + 0.5, z, yawOf(nx, nz));

  merge(group, below);
  shadows(group, pieces);
  paint(group, [...truckPaint(), ...MURALS.map(({ x, z, nx, nz, w, art }, i) => mural(art ?? i, x, z, nx, nz, w))]);
  // fresher than the rest, so you can still find your way between two lamps
  const beside = (s: TunnelSign) => s.kind === 'junction' && s.lines.length === 1;
  paint(group, signs.filter((s) => !beside(s)).map(signDecal), 0.34, 4096, true);
  paint(group, [...signs.filter(beside).map(signDecal), canalWord(), ...crackerMarks(city).map(crackerDecal)], 0.34, 512);
  tunnels.add(group);
  mergeStreetArt(root, above);
}
