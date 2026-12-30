import * as THREE from 'three';
import type { Draw } from './interiorKit';

/**
 * Repeating finishes for walls, ceilings and floors, painted once each and shared by every room that uses them. Wall and
 * ceiling patterns are shades of white, so a room's own colour multiplies them. Sizes are in metres.
 */
interface Pattern { size: [w: number, h: number]; px?: [number, number]; draw: Draw }

const grey = (v: number) => `rgb(${v},${v},${v})`;
const noise = (seed: number) => {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
};
const base = (ctx: CanvasRenderingContext2D, w: number, h: number, v: number) => { ctx.fillStyle = grey(v); ctx.fillRect(0, 0, w, h); };
const specks = (ctx: CanvasRenderingContext2D, w: number, h: number, n: number, color: string, size: number, seed = 7) => {
  const r = noise(seed);
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) ctx.fillRect(r() * (w - size), r() * (h - size), size * (0.5 + r()), size * (0.5 + r()));
};

export const SHADES = {
  /** Painted plaster with a faint roller texture */
  plaster: { size: [2, 2], draw: (ctx, w, h) => { base(ctx, w, h, 250); specks(ctx, w, h, 900, 'rgba(120,110,95,0.045)', 3); specks(ctx, w, h, 500, 'rgba(255,255,255,0.3)', 3, 11); } },
  /** Regency stripes */
  stripes: { size: [0.64, 0.64], draw: (ctx, w, h) => {
    base(ctx, w, h, 255);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = grey(226); ctx.fillRect((i * w) / 4, 0, w / 8, h); ctx.fillStyle = grey(206); ctx.fillRect((i * w) / 4 + w / 8 + 9, 0, 3, h); ctx.fillRect(((i + 1) * w) / 4 - 12, 0, 3, h); }
  } },
  /** A small sprig repeated on the half drop */
  sprigs: { size: [0.72, 0.72], draw: (ctx, w, h) => {
    base(ctx, w, h, 253);
    const sprig = (x: number, y: number) => {
      ctx.strokeStyle = grey(196); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, y + 26); ctx.quadraticCurveTo(x - 8, y, x + 4, y - 24); ctx.stroke();
      ctx.fillStyle = grey(208);
      for (const [dx, dy, a] of [[-11, 8, 0.7], [11, 0, -0.7], [-9, -10, 0.6]]) { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, 11, 5, a, 0, 7); ctx.fill(); }
      ctx.fillStyle = grey(178); ctx.beginPath(); ctx.arc(x + 4, y - 26, 8, 0, 7); ctx.fill();
    };
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.5, 0.75], [0, 0.75], [1, 0.75]]) sprig(x * w, y * h);
  } },
  /** Big 1970s arches, still up in every hotel */
  arches: { size: [0.9, 0.9], draw: (ctx, w, h) => {
    base(ctx, w, h, 246);
    // down each column, every arch stands over the last one's legs: legs that stopped short looked cut off
    for (const [cx, cy] of [[0.25, -0.5], [0.25, 0.5], [0.75, 0], [0.75, 1]]) [[0.25, 208], [0.19, 252], [0.13, 188], [0.07, 240]].forEach(([r, v]) => {
      ctx.fillStyle = grey(v); ctx.beginPath(); ctx.arc(cx * w, cy * h, r * w, Math.PI, 0); ctx.lineTo((cx + r) * w, (cy + 1) * h); ctx.lineTo((cx - r) * w, (cy + 1) * h); ctx.fill();
    });
  } },
  /** Concrete blocks under paint */
  blocks: { size: [0.8, 0.8], draw: (ctx, w, h) => {
    base(ctx, w, h, 248); specks(ctx, w, h, 220, 'rgba(90,85,75,0.07)', 6);
    ctx.fillStyle = grey(205);
    for (let j = 0; j < 4; j++) { ctx.fillRect(0, (j * h) / 4, w, 3); for (let i = 0; i < 2; i++) ctx.fillRect(((i + (j % 2) / 2) * w) / 2, (j * h) / 4, 3, h / 4); }
  } },
  /** Old brick under a coat of paint, some of it darker than the rest */
  bricks: { size: [0.92, 0.6], draw: (ctx, w, h) => {
    base(ctx, w, h, 214);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) {
      const id = (((i + 4) % 4) * 7 + j * 5) % 9;
      ctx.fillStyle = grey(id === 0 ? 222 : id < 4 ? 240 : 253);
      ctx.fillRect(((i + (j % 2) / 2) * w) / 4 + 2, (j * h) / 8 + 2, w / 4 - 4, h / 8 - 4);
    }
  } },
  /** Corrugated sheet with a bolted seam */
  corrugated: { size: [1.6, 1.6], draw: (ctx, w, h) => {
    for (let i = 0; i < 16; i++) for (const [d, v] of [[0, 246], [0.3, 255], [0.55, 226], [0.8, 206]]) { ctx.fillStyle = grey(v); ctx.fillRect(((i + d) * w) / 16, 0, w / 16, h); }
    ctx.fillStyle = grey(188); ctx.fillRect(0, 0, w, 3);
    for (let i = 0; i < 8; i++) { ctx.fillStyle = grey(150); ctx.fillRect(((i + 0.2) * w) / 8, 10, 6, 6); }
  } },
  /** Grooved panelling: a sheet of it is 1.2 m wide */
  planks: { size: [1.2, 1.2], draw: (ctx, w, h) => {
    const r = noise(41);
    let x = 0;
    for (const k of [0.1, 0.16, 0.12, 0.2, 0.09, 0.15, 0.18]) {
      ctx.fillStyle = grey(236 + Math.floor(r() * 19)); ctx.fillRect(x, 0, k * w + 1, h);
      ctx.strokeStyle = 'rgba(60,40,20,0.10)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) { const g = x + (0.2 + 0.3 * i) * k * w; ctx.beginPath(); ctx.moveTo(g, 0); ctx.lineTo(g, h); ctx.stroke(); }
      ctx.fillStyle = grey(140); ctx.fillRect(x, 0, 3.5, h);
      x += k * w;
    }
  } },
  /** Tongue-and-groove boards, all one width */
  beadboard: { size: [0.6, 0.6], draw: (ctx, w, h) => {
    base(ctx, w, h, 252);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = grey(190); ctx.fillRect((i * w) / 6, 0, 4, h); ctx.fillStyle = grey(228); ctx.fillRect((i * w) / 6 + 4, 0, 5, h); }
  } },
  /** Glazed wall tiles, 15 cm */
  tiles: { size: [0.6, 0.6], draw: (ctx, w, h) => {
    base(ctx, w, h, 206);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { ctx.fillStyle = grey((i * 5 + j * 3) % 7 === 0 ? 236 : 252); ctx.fillRect((i * w) / 4 + 2, (j * h) / 4 + 2, w / 4 - 4, h / 4 - 4); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect((i * w) / 4 + 8, (j * h) / 4 + 8, w / 9, 3); }
  } },
  /** Buttoned cloth panels, as in a cinema or a members' bar */
  padded: { size: [0.8, 0.8], draw: (ctx, w, h) => {
    base(ctx, w, h, 238);
    ctx.strokeStyle = grey(186); ctx.lineWidth = 4;
    for (const s of [-1, 1]) for (const o of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(o * w, s > 0 ? 0 : h); ctx.lineTo((o + 1) * w, s > 0 ? h : 0); ctx.stroke(); }
    ctx.fillStyle = grey(255);
    for (const [x, y] of [[0.5, 0], [0, 0.5], [0.5, 1], [1, 0.5]]) { ctx.beginPath(); ctx.ellipse(x * w, y * h, w * 0.2, h * 0.2, 0, 0, 7); ctx.globalAlpha = 0.4; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = grey(150);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) { ctx.beginPath(); ctx.arc(x * w, y * h, 7, 0, 7); ctx.fill(); }
  } },
  /** Hung ceiling tiles, the same as in the hand-dressed shops */
  hung: { size: [1.2, 1.2], draw: (ctx, w, h) => {
    base(ctx, w, h, 250); ctx.strokeStyle = grey(202); ctx.lineWidth = 8; ctx.strokeRect(0, 0, w, h);
    ctx.fillStyle = grey(224); for (let i = 0; i < 60; i++) ctx.fillRect(((i * 67) % 244) + 6, ((i * 113) % 244) + 6, 4, 4);
  } },
  /** Steel roof decking with its ribs across the room */
  deck: { size: [1.2, 1.2], draw: (ctx, w, h) => {
    base(ctx, w, h, 240);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = grey(150); ctx.fillRect(0, (i * h) / 6, w, h / 20); ctx.fillStyle = grey(200); ctx.fillRect(0, (i * h) / 6 + h / 20, w, h / 40); }
    ctx.fillStyle = grey(176); ctx.fillRect(0, 0, 3, h);
  } },
} satisfies Record<string, Pattern>;
export type Shade = keyof typeof SHADES;

type TwoTone = (a: string, b: string) => Draw;
export const FLOORS = {
  boards: { size: 2, draw: (a, b) => (ctx, w, h) => {
    const r = noise(19);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? a : b; ctx.fillRect((i * w) / 12, 0, w / 12 + 1, h);
      ctx.fillStyle = `rgba(${r() > 0.5 ? '255,235,205' : '40,20,8'},${0.03 + r() * 0.05})`; ctx.fillRect((i * w) / 12, 0, w / 12, h);
      ctx.fillStyle = 'rgba(40,22,10,0.13)'; for (let k = 0; k < 3; k++) ctx.fillRect(((i + 0.2 + r() * 0.6) * w) / 12, r() * h * 0.5, 1.5, h * (0.2 + r() * 0.3));
      const end = ((i * 37) % 100) * h * 0.01;
      ctx.fillStyle = 'rgba(30,18,10,0.42)'; ctx.fillRect((i * w) / 12, 0, 2, h); ctx.fillRect((i * w) / 12, end, w / 12, 2.5);
      ctx.fillStyle = 'rgba(30,18,10,0.5)'; for (const dx of [0.25, 0.7]) ctx.fillRect(((i + dx) * w) / 12, (end + 9) % h, 3, 3);
    }
  } },
  /** Small blocks laid in fours, each four turned against the next */
  parquet: { size: 1.2, draw: (a, b) => (ctx, w, h) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
      const turn = (i + j) % 2;
      const [x, y, bw, bh] = turn ? [(i * w) / 4, (j * h) / 4 + (k * h) / 16, w / 4, h / 16] : [(i * w) / 4 + (k * w) / 16, (j * h) / 4, w / 16, h / 4];
      ctx.fillStyle = (i * 3 + j + k * 5) % 3 ? a : b; ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = 'rgba(30,15,5,0.10)'; if ((i + k * 3 + j) % 4 === 0) ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = 'rgba(35,20,10,0.35)'; ctx.lineWidth = 1.2; ctx.strokeRect(x, y, bw, bh);
    }
  } },
  checker: { size: 1.2, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h); ctx.fillStyle = b; ctx.fillRect(0, 0, w / 2, h / 2); ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    specks(ctx, w, h, 90, 'rgba(255,255,255,0.12)', 6); specks(ctx, w, h, 90, 'rgba(30,20,10,0.08)', 6, 23);
    ctx.strokeStyle = 'rgba(40,30,20,0.3)'; ctx.lineWidth = 2; for (const i of [0, 1]) for (const j of [0, 1]) ctx.strokeRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
  } },
  /** Big tiles with a small dark one let into each corner */
  cabochon: { size: 1.2, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h); specks(ctx, w, h, 120, 'rgba(60,45,30,0.10)', 6);
    ctx.strokeStyle = 'rgba(50,40,30,0.32)'; ctx.lineWidth = 2.5; for (const i of [0, 1]) for (const j of [0, 1]) ctx.strokeRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
    ctx.fillStyle = b; const q = w * 0.085;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.moveTo((i * w) / 2 - q, (j * h) / 2); ctx.lineTo((i * w) / 2, (j * h) / 2 - q); ctx.lineTo((i * w) / 2 + q, (j * h) / 2); ctx.lineTo((i * w) / 2, (j * h) / 2 + q); ctx.fill(); }
  } },
  terrazzo: { size: 1.8, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h);
    const r = noise(31);
    for (let i = 0; i < 420; i++) { ctx.fillStyle = i % 3 === 0 ? b : i % 3 === 1 ? 'rgba(255,250,235,0.55)' : 'rgba(60,45,35,0.4)'; const [x, y, s] = [r() * w, r() * h, 2 + r() * 5]; ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s * 0.7); ctx.lineTo(x - s * 0.7, y); ctx.fill(); }
    ctx.fillStyle = '#b08d4c'; ctx.fillRect(0, 0, w, 3); ctx.fillRect(0, 0, 3, h);
  } },
  /** Loop-pile carpet with a ring motif */
  rings: { size: 1.1, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h);
    for (const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) [[0.31, b], [0.25, a], [0.17, 'rgba(255,214,150,0.5)'], [0.1, b]].forEach(([k, c]) => { ctx.fillStyle = c as string; ctx.beginPath(); ctx.ellipse(x * w, y * h, (k as number) * w, (k as number) * h, 0, 0, 7); ctx.fill(); });
    specks(ctx, w, h, 300, 'rgba(20,10,10,0.10)', 4); specks(ctx, w, h, 300, 'rgba(255,240,220,0.07)', 4, 13);
  } },
  /** Plain office carpet in squares, the pile turned on every other one */
  carpet: { size: 1.2, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h); ctx.fillStyle = b; ctx.fillRect(0, 0, w / 2, h / 2); ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
    specks(ctx, w, h, 700, 'rgba(20,20,20,0.12)', 4); specks(ctx, w, h, 500, 'rgba(255,250,235,0.12)', 4, 13); specks(ctx, w, h, 40, 'rgba(200,120,70,0.35)', 4, 17);
  } },
  /** Poured concrete in bays, worn and patched */
  concrete: { size: 4.8, draw: (a, b) => (ctx, w, h) => {
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h); const r = noise(53);
    ctx.fillStyle = b; for (let i = 0; i < 26; i++) { ctx.globalAlpha = 0.18 + r() * 0.3; ctx.beginPath(); ctx.ellipse(w * (0.12 + r() * 0.76), h * (0.12 + r() * 0.76), w * (0.03 + r() * 0.08), h * (0.02 + r() * 0.06), r() * 3, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1; specks(ctx, w, h, 520, 'rgba(40,38,34,0.12)', 4); specks(ctx, w, h, 300, 'rgba(255,255,245,0.10)', 4, 29);
    ctx.strokeStyle = 'rgba(40,36,32,0.55)'; ctx.lineWidth = 3; for (const i of [0, 1]) for (const j of [0, 1]) ctx.strokeRect((i * w) / 2, (j * h) / 2, w / 2, h / 2);
    ctx.strokeStyle = 'rgba(40,36,32,0.4)'; ctx.lineWidth = 1.5; ctx.beginPath(); ([[0.08, 0.3], [0.16, 0.34], [0.2, 0.42], [0.31, 0.44], [0.36, 0.49]] as const).forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h))); ctx.stroke();
  } },
  /** End-grain blocks, as laid in old machine shops */
  blocks: { size: 1.2, draw: (a, b) => (ctx, w, h) => {
    for (let j = 0; j < 12; j++) for (let i = -1; i < 6; i++) { const id = ((i + 6) % 6) * 5 + j * 3; ctx.fillStyle = id % 4 ? a : b; ctx.fillRect(((i + (j % 2) / 2) * w) / 6, (j * h) / 12, w / 6, h / 12); ctx.strokeStyle = 'rgba(25,20,16,0.42)'; ctx.lineWidth = 1.6; ctx.strokeRect(((i + (j % 2) / 2) * w) / 6, (j * h) / 12, w / 6, h / 12); if (id % 7 === 0) { ctx.fillStyle = 'rgba(20,14,8,0.22)'; ctx.fillRect(((i + (j % 2) / 2) * w) / 6, (j * h) / 12, w / 6, h / 12); } }
  } },
} satisfies Record<string, { size: number; draw: TwoTone }>;
export type FloorPattern = keyof typeof FLOORS;

const made = new Map<string, THREE.CanvasTexture>();
function texture(key: string, draw: Draw, w: number, h: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  let map = made.get(key);
  if (!map) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [w, h];
    draw(canvas.getContext('2d')!, w, h);
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    made.set(key, map);
  }
  return map;
}
export const shadeMap = (name: Shade) => texture(`shade:${name}`, SHADES[name].draw, 256, 256);
export const floorMap = (name: FloorPattern, a: string, b: string) => {
  const px = name === 'concrete' || name === 'boards' ? 512 : 256;
  return texture(`floor:${name}:${a}:${b}`, FLOORS[name].draw(a, b), px, px);
};
/** Poured concrete in bays, four by four, no two neighbours quite the same grey; the joints are soft so they fade with distance */
export const bayFloor = (color: number) => texture(`bays:${color}`, (ctx, w, h) => {
  const tone = (k: number) => `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { ctx.fillStyle = tone(0.93 + (((i * 7 + j * 5 + ((i * j) % 3)) % 6) / 5) * 0.12); ctx.fillRect((i * w) / 4, (j * h) / 4, w / 4, h / 4); }
  specks(ctx, w, h, 700, 'rgba(40,36,30,0.05)', 3); specks(ctx, w, h, 400, 'rgba(255,250,240,0.06)', 3, 13);
  for (const [size, a] of [[4, 0.13], [2, 0.3]]) {
    ctx.fillStyle = `rgba(30,24,20,${a})`;
    for (let i = 0; i <= 4; i++) { ctx.fillRect((i * w) / 4 - size / 2, 0, size, h); ctx.fillRect(0, (i * h) / 4 - size / 2, w, size); }
  }
}, 512, 512);
/** Four soft grooves in shadow, see-through between, for laying over a pilaster */
export const FLUTES = () => texture('flutes', (ctx, w, h) => {
  ctx.clearRect(0, 0, w, h);
  for (const k of [0.2, 0.4, 0.6, 0.8]) {
    const g = ctx.createLinearGradient((k - 0.055) * w, 0, (k + 0.055) * w, 0);
    for (const [at, a] of [[0, 0], [0.25, 0.42], [0.7, 0.26], [1, 0]]) g.addColorStop(at, `rgba(24,14,8,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect((k - 0.055) * w, h * 0.03, 0.11 * w, h * 0.94);
  }
}, 128, 128);
export const sharedMap = (key: string, draw: Draw, w: number, h: number) => texture(key, draw, w, h);

/** Lays a repeating pattern over a group's boxes at its real size, wherever each box is */
export function mapToMetres(meshes: Iterable<THREE.Mesh>, [w, h]: [number, number]): void {
  for (const mesh of meshes) {
    const { position: p, normal: n, uv } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i) + mesh.position.x, p.getY(i) + mesh.position.y, p.getZ(i) + mesh.position.z];
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x / w, z / h);
      else uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? z : x) / w, y / h);
    }
  }
}
