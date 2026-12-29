import * as THREE from 'three';
import { pieceSize, type Piece, type PieceKind } from '../data/furniture';
import { createVehicleRig } from './entityMeshes';
import { artModel, hasArt, placeArt, type ArtPlacement } from './artModels';
import { artForPiece, type FurnitureTones } from './furnitureArt';
import { nearOnly } from './nearDetail';
import { createInteriorKit, type Draw } from './interiorKit';
import { PAWN_PIECES } from './pawnPieces';

/** How each piece in data/furniture.ts looks. A piece is drawn in its own frame: middle at the floor, front to +z. */
type Kit = ReturnType<typeof createInteriorKit>;
export interface Palette {
  wood: THREE.Material; trim: THREE.Material; seat: THREE.Material; top: THREE.Material; dark: THREE.Material; black: THREE.Material;
  steel: THREE.Material; cream: THREE.Material; green: THREE.Material; soil: THREE.Material; lamp: THREE.Material; amber: THREE.Material;
  screen: THREE.Material; glass: THREE.Material; red: THREE.Material; stone: THREE.Material; water: THREE.Material;
  /** The same colour always gives the same material, so matching pieces are drawn together */
  tint: (color: number) => THREE.Material;
  /** Lines for the directory board, and the words on wall screens */
  board: [string, string][];
  title: string;
  screens: 'stocks' | 'code';
  /** The room's own colours, for tinting Blender-built pieces */
  tones: FurnitureTones;
}

const N = Math.PI;
export type Pen = Kit & { m: Palette; p: Piece; w: number; d: number; h: number; group: THREE.Group };

const boardFace = (m: Palette): Draw => (ctx, w, h) => {
  ctx.fillStyle = '#14100d';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f3e2b4';
  ctx.textAlign = 'center';
  ctx.font = 'bold 44px Georgia';
  ctx.fillText('DIRECTORY', w / 2, 58);
  ctx.font = 'bold 27px Arial';
  const step = (h - 140) / (m.board.length - 1);
  m.board.forEach(([no, name], i) => {
    ctx.textAlign = 'left';
    ctx.fillText(no, 34, 118 + i * step);
    ctx.fillText(name, 108, 118 + i * step, w - 130);
  });
};

/** A wall of figures: share prices or a program listing, always the same for the same screen */
export const dataFace = (kind: Palette['screens'], rows: number, seed: number): Draw => (ctx, w, h) => {
  ctx.fillStyle = kind === 'stocks' ? '#0c100c' : '#06141a';
  ctx.fillRect(0, 0, w, h);
  const line = h / (rows + 1);
  ctx.font = `bold ${Math.round(line * 0.72)}px Courier New`;
  const NAMES = ['HBR CREDIT', 'CHROME AU', 'NEON SYS', 'TIDELINE', 'EXCH RAIL', 'PIER 86', 'SYNCHEM', 'KOI GRP', 'METRO TEL', 'UNION PR'];
  for (let i = 0; i < rows; i++) {
    const n = (i * 37 + seed * 53) % 97;
    const y = line * (i + 1.1);
    if (kind === 'stocks') {
      const up = n % 3 !== 0;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffb648';
      ctx.fillText(NAMES[(i + seed) % NAMES.length], w * 0.04, y, w * 0.5);
      ctx.textAlign = 'right';
      ctx.fillStyle = up ? '#63e07a' : '#ff5a4d';
      ctx.fillText(`${12 + n}.${(n * 7) % 9}  ${up ? '+' : '-'}${(n % 5) + 1}`, w * 0.96, y, w * 0.42);
    } else {
      ctx.textAlign = 'left';
      ctx.fillStyle = i % 5 === seed % 5 ? '#ff6ec7' : '#4fe0ea';
      ctx.fillText(`${(i + 1) * 10} ${['LET A=', 'GOSUB ', 'PRINT ', 'IF N>', 'POKE '][n % 5]}${n * 41}  REM ${['BADGE', 'TAPE 4', 'RELAY', 'VOICE', 'DREAMS?'][(n + i) % 5]}`, w * (0.04 + (n % 3) * 0.05), y);
    }
  }
};

const legs = ({ box, m, w, d, h }: Pen, mat = m.trim) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(mat, 0.07, h - 0.1, 0.07, sx * (w / 2 - 0.12), (h - 0.1) / 2, sz * (d / 2 - 0.12));
};
/** A glass-fronted computer screen on a desk at height `y`, facing +z */
const crt = ({ box, m }: Pen, x: number, y: number, z: number) => {
  box(m.cream, 0.5, 0.42, 0.42, x, y + 0.25, z);
  box(m.screen, 0.38, 0.29, 0.02, x, y + 0.27, z + 0.215);
  box(m.cream, 0.52, 0.04, 0.2, x, y + 0.02, z + 0.36);
};
const rows = (n: number, step: number, draw: (x: number, i: number) => void) => {
  for (let i = 0; i < n; i++) draw((i - (n - 1) / 2) * step, i);
};

const DRAW: Record<PieceKind, (o: Pen) => void> = {
  lift_post: () => {}, // moves: chopLiftMesh.ts
  ...PAWN_PIECES,
  loan_desk: () => {}, // a loaded model: loanSharkOffice.ts
  sofa: ({ box, m, p, w }) => {
    const seat = p.color ? m.tint(p.color) : m.seat;
    box(seat, w, 0.3, 1.05, 0, 0.27, 0);
    box(seat, w, 0.5, 0.26, 0, 0.6, -0.4);
    for (const e of [-1, 1]) box(seat, 0.24, 0.46, 1.05, e * (w / 2 - 0.12), 0.45, 0);
    const n = Math.max(1, Math.round(w - 0.5));
    rows(n, (w - 0.5) / n, (x) => box(seat, (w - 0.5) / n - 0.05, 0.13, 0.72, x, 0.48, 0.13));
    box(m.trim, w - 0.2, 0.08, 0.9, 0, 0.07, 0);
  },
  armchair: ({ box, m }) => {
    box(m.seat, 0.72, 0.2, 0.7, 0, 0.4, 0);
    box(m.seat, 0.72, 0.55, 0.14, 0, 0.72, -0.3);
    for (const s of [-1, 1]) box(m.seat, 0.12, 0.3, 0.7, s * 0.32, 0.6, 0);
    box(m.dark, 0.66, 0.3, 0.64, 0, 0.15, 0);
  },
  chair: ({ box, cyl, m }) => {
    cyl(m.dark, 0.27, 0.06, 0, 0.03, 0);
    cyl(m.trim, 0.05, 0.4, 0, 0.26, 0, 'y', 8);
    box(m.seat, 0.52, 0.1, 0.5, 0, 0.49, 0);
    box(m.seat, 0.5, 0.5, 0.09, 0, 0.82, -0.24);
  },
  stool: ({ cyl, m }) => {
    cyl(m.trim, 0.2, 0.03, 0, 0.02, 0);
    cyl(m.trim, 0.035, 0.66, 0, 0.35, 0, 'y', 8);
    cyl(m.seat, 0.2, 0.1, 0, 0.71, 0);
  },
  lounger: ({ box, m }) => {
    box(m.cream, 0.7, 0.08, 1.3, 0, 0.32, 0.28);
    box(m.cream, 0.7, 0.08, 0.72, 0, 0.5, -0.62).rotation.x = 0.6;
    box(m.tint(0xe58a4e), 0.5, 0.05, 0.3, 0, 0.64, -0.72).rotation.x = 0.6;
    for (const s of [-1, 1]) for (const z of [-0.3, 0.8]) box(m.trim, 0.05, 0.3, 0.05, s * 0.3, 0.15, z);
  },
  table: (o) => {
    const { box, m, w, d, h } = o;
    box(m.wood, w, 0.07, d, 0, h - 0.035, 0);
    box(m.trim, w - 0.14, 0.03, d - 0.14, 0, h - 0.085, 0);
    legs(o);
    rows(Math.max(2, Math.floor(w / 1.4)), 1.1, (x, i) => { box(m.cream, 0.24, 0.02, 0.34, Math.min(w / 2 - 0.2, Math.max(0.2 - w / 2, x)), h + 0.01, i % 2 ? d * 0.2 : -d * 0.2).rotation.y = 0.3 - i * 0.5; });
  },
  cafe: ({ cyl, m, h }) => {
    cyl(m.trim, 0.26, 0.03, 0, 0.02, 0);
    cyl(m.trim, 0.04, h - 0.04, 0, h / 2, 0, 'y', 8);
    cyl(m.top, 0.45, 0.04, 0, h - 0.02, 0, 'y', 20);
    cyl(m.cream, 0.05, 0.09, 0.16, h + 0.045, 0.1, 'y', 10);
    cyl(m.red, 0.04, 0.14, -0.1, h + 0.07, -0.12, 'y', 8);
  },
  desk: ({ box, cyl, m, w, d }) => {
    box(m.wood, w - 0.2, 0.7, d - 0.2, 0, 0.36, 0);
    box(m.wood, w, 0.07, d, 0, 0.76, 0);
    box(m.green, 0.9, 0.012, 0.5, 0, 0.8, 0.05);
    box(m.cream, 0.42, 0.03, 0.32, 0.1, 0.815, 0.1);
    box(m.black, 0.26, 0.1, 0.24, w / 2 - 0.35, 0.85, 0);
    cyl(m.trim, 0.09, 0.03, 0.35 - w / 2, 0.81, 0);
    cyl(m.trim, 0.025, 0.36, 0.35 - w / 2, 0.98, 0, 'y', 8);
    box(m.amber, 0.36, 0.1, 0.16, 0.35 - w / 2, 1.18, 0);
  },
  terminal: (o) => {
    const { box, m, w, d } = o;
    box(m.wood, w, 0.06, d, 0, 0.74, 0);
    for (const s of [-1, 1]) box(m.steel, 0.06, 0.72, d - 0.1, s * (w / 2 - 0.06), 0.36, 0);
    box(m.steel, w - 0.1, 0.4, 0.04, 0, 0.5, 0.1 - d / 2);
    crt(o, -0.2, 0.77, -0.12);
    box(m.black, 0.22, 0.09, 0.22, w / 2 - 0.24, 0.82, 0);
  },
  counter: ({ box, cyl, m, w, d }) => {
    box(m.wood, w - 0.1, 1.04, d - 0.12, 0, 0.55, 0);
    rows(Math.round(w / 0.3), 0.3, (x) => { if (Math.abs(x) < w / 2 - 0.1) box(m.trim, 0.04, 0.86, 0.03, x, 0.55, d / 2 - 0.05); });
    box(m.top, w + 0.06, 0.07, d + 0.06, 0, 1.1, 0);
    box(m.cream, 0.5, 0.05, 0.34, w * 0.1, 1.16, 0.1);
    box(m.black, 0.28, 0.1, 0.24, w * 0.3, 1.19, 0);
    cyl(m.trim, 0.025, 0.34, -w * 0.32, 1.3, 0, 'y', 8);
    cyl(m.amber, 0.14, 0.16, -w * 0.32, 1.5, 0);
  },
  bar: ({ box, cyl, m, w, d }) => {
    box(m.wood, w - 0.1, 1.02, d - 0.14, 0, 0.53, 0);
    box(m.trim, w - 0.1, 0.05, 0.05, 0, 0.22, d / 2 + 0.02);
    box(m.amber, w - 0.3, 0.04, 0.03, 0, 0.98, d / 2 - 0.06);
    box(m.top, w + 0.06, 0.07, d + 0.06, 0, 1.1, 0);
    rows(Math.floor(w / 0.42), 0.38, (x, i) => {
      cyl([m.green, m.amber, m.red, m.glass][i % 4], 0.045, 0.3, x, 1.28, -0.22, 'y', 8);
      if (i % 3 === 0) cyl(m.glass, 0.04, 0.12, x, 1.2, 0.16, 'y', 8);
    });
  },
  coffee: ({ box, cyl, m, w, d }) => {
    box(m.wood, w, 0.86, d - 0.05, 0, 0.43, 0);
    box(m.top, w + 0.04, 0.05, d, 0, 0.89, 0);
    box(m.steel, 0.6, 0.56, 0.44, -w * 0.2, 1.19, -0.06);
    box(m.black, 0.44, 0.2, 0.04, -w * 0.2, 1.2, 0.17);
    box(m.amber, 0.06, 0.04, 0.02, 0.18 - w * 0.2, 1.38, 0.17);
    for (let i = 0; i < 4; i++) cyl(m.cream, 0.045, 0.1, w * 0.18 + (i % 2) * 0.12, 0.96, (i > 1 ? 0.12 : 0) - 0.05, 'y', 8);
  },
  drafting: ({ box, m, w }) => {
    for (const s of [-1, 1]) box(m.trim, 0.06, 0.85, 0.5, s * (w / 2 - 0.15), 0.42, 0);
    box(m.cream, w, 0.05, 0.95, 0, 0.98, 0).rotation.x = 0.35;
    box(m.tint(0x3f6f9c), w - 0.3, 0.012, 0.66, 0, 1.012, 0.01).rotation.x = 0.35;
    box(m.steel, w - 0.1, 0.03, 0.05, 0, 0.96, 0.18).rotation.x = 0.35;
    box(m.amber, 0.3, 0.08, 0.14, w / 2 - 0.25, 1.5, -0.3);
    box(m.trim, 0.03, 0.45, 0.03, w / 2 - 0.25, 1.28, -0.42);
  },
  bench: (o) => {
    const { box, cyl, m, w, d } = o;
    box(m.top, w, 0.06, d, 0, 0.92, 0);
    box(m.steel, w - 0.1, 0.5, d - 0.15, 0, 0.64, -0.04);
    legs({ ...o, h: 0.9 }, m.steel);
    rows(Math.floor(w / 0.95), 0.92, (x, i) => {
      if (i % 3 === 1) crt(o, x, 0.95, -0.1);
      else {
        box(i % 2 ? m.cream : m.steel, 0.5, 0.32, 0.4, x, 1.11, -0.12);
        box(m.screen, 0.2, 0.16, 0.02, x - 0.1, 1.14, 0.09);
        for (const s of [0, 1]) cyl(m.black, 0.03, 0.03, x + 0.12, 1.06 + s * 0.12, 0.095, 'z', 8);
      }
    });
    box(m.green, 0.36, 0.02, 0.24, -w / 2 + 0.3, 0.96, 0.26);
  },
  bookcase: ({ box, m, w }) => {
    box(m.wood, w, 2.3, 0.08, 0, 1.15, -0.2);
    for (const s of [-1, 1]) box(m.wood, 0.06, 2.3, 0.48, s * (w / 2 - 0.03), 1.15, 0);
    const spines = [m.seat, m.green, m.cream, m.dark, m.tint(0x4a5a78)];
    for (let r = 0; r < 5; r++) {
      box(m.wood, w, 0.06, 0.48, 0, 0.06 + r * 0.55, 0);
      if (r === 4) break;
      const n = Math.floor((w - 0.2) / 0.22);
      rows(n, 0.22, (x, i) => { if ((i * 7 + r * 3) % 9) box(spines[(i * 3 + r) % 5], 0.17, 0.32 + ((i * 5 + r) % 4) * 0.035, 0.28, x, 0.27 + r * 0.55, 0); });
    }
  },
  files: ({ box, m, w, h, d }) => {
    const n = Math.round(w / 0.6);
    rows(n, w / n, (x) => {
      box(m.steel, w / n - 0.03, h, d - 0.04, x, h / 2, -0.02);
      for (let j = 0; j < 4; j++) {
        box(m.dark, w / n - 0.06, 0.015, 0.01, x, 0.06 + j * 0.33, d / 2 - 0.035);
        box(m.trim, 0.16, 0.04, 0.03, x, 0.26 + j * 0.33, d / 2 - 0.03);
      }
    });
    box(m.cream, 0.4, 0.2, 0.3, -w * 0.25, h + 0.1, 0);
  },
  safe: ({ box, cyl, m, w, h, d }) => {
    box(m.dark, w, h, d - 0.1, 0, h / 2, -0.05);
    box(m.steel, w - 0.16, h - 0.2, 0.06, 0, h / 2, d / 2 - 0.09);
    cyl(m.trim, 0.13, 0.08, 0.1, h * 0.6, d / 2 - 0.03, 'z', 14);
    box(m.trim, 0.3, 0.05, 0.05, -0.2, h * 0.45, d / 2 - 0.02);
  },
  mainframe: ({ box, cyl, m, w, h, d }) => {
    box(m.cream, w - 0.04, h, d - 0.06, 0, h / 2, -0.03);
    box(m.tint(0x2f7f8c), w - 0.04, 0.26, 0.02, 0, h - 0.16, d / 2 - 0.05);
    box(m.black, w - 0.2, 0.86, 0.02, 0, h - 0.8, d / 2 - 0.05);
    for (const s of [-1, 1]) {
      cyl(m.steel, 0.25, 0.04, s * 0.35, h - 0.78, d / 2 - 0.02, 'z', 18);
      cyl(m.dark, 0.08, 0.05, s * 0.35, h - 0.78, d / 2 - 0.01, 'z', 10);
    }
    for (let i = 0; i < 8; i++) box(i % 3 ? m.screen : m.amber, 0.06, 0.05, 0.02, (i - 3.5) * 0.14, 0.52, d / 2 - 0.05);
  },
  screens: ({ box, face, m, w, h, d }) => {
    box(m.black, w, h, d - 0.1, 0, h / 2 + 0.1, -0.05);
    const n = Math.round(w / 1.5);
    rows(n, w / n, (x, i) => { for (const r of [0, 1]) face(dataFace(m.screens, 7, i * 2 + r), w / n - 0.12, h / 2 - 0.16, x, h * (0.3 + r * 0.48) + 0.05, d / 2 - 0.09, 0, true); });
  },
  plant: ({ box, cyl, m }) => {
    cyl(m.stone, 0.42, 0.7, 0, 0.35, 0, 'y', 14);
    cyl(m.soil, 0.36, 0.02, 0, 0.71, 0, 'y', 14);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      box(m.green, 0.1, 0.95 + (i % 3) * 0.22, 0.3, Math.sin(a) * 0.2, 1.15, Math.cos(a) * 0.2).rotation.set(Math.cos(a) * 0.4, a, -Math.sin(a) * 0.4);
    }
  },
  planter: () => { /* the map draws its own planters */ },
  directory: ({ box, face, m }) => {
    box(m.wood, 2.1, 0.14, 0.42, 0, 0.12, 0);
    for (const s of [-1, 1]) box(m.trim, 0.08, 2.1, 0.1, s * 1.04, 1.1, 0);
    box(m.wood, 2.04, 1.62, 0.12, 0, 1.36, 0);
    face(boardFace(m), 1.9, 1.48, 0, 1.36, 0.065, 0, true);
    face(boardFace(m), 1.9, 1.48, 0, 1.36, -0.065, N, true);
  },
  statue: ({ box, cyl, m }) => {
    // the scales of the treasury, never quite level
    box(m.stone, 1.05, 0.2, 1.05, 0, 0.1, 0);
    box(m.top, 0.85, 0.8, 0.85, 0, 0.6, 0);
    box(m.trim, 0.5, 0.18, 0.02, 0, 0.62, 0.435);
    cyl(m.trim, 0.24, 0.08, 0, 1.04, 0);
    cyl(m.trim, 0.06, 1.7, 0, 1.9, 0, 'y', 10);
    cyl(m.trim, 0.11, 0.2, 0, 2.8, 0, 'y', 10);
    box(m.trim, 1.3, 0.07, 0.07, 0, 2.6, 0).rotation.z = 0.12;
    for (const s of [-1, 1]) {
      const y = 2.6 + s * 0.075;
      for (const k of [-1, 1]) box(m.trim, 0.02, 0.72, 0.02, s * 0.62 + k * 0.11, y - 0.36, 0).rotation.z = k * 0.3;
      cyl(m.trim, 0.27, 0.05, s * 0.62, y - 0.72, 0, 'y', 20);
      if (s < 0) for (const k of [0, 1, 2]) cyl(m.amber, 0.08, 0.05, s * 0.62 + (k - 1) * 0.1, y - 0.67 + (k % 2) * 0.05, 0, 'y', 12);
    }
  },
  sculpture: ({ box, cyl, m, group }) => {
    box(m.dark, 1.4, 0.3, 1.4, 0, 0.15, 0);
    cyl(m.trim, 0.1, 0.5, 0, 0.5, 0);
    for (const [r, y, a, mat] of [[0.72, 1.35, 0.3, m.trim], [0.52, 1.75, 1.3, m.screen], [0.36, 2.2, 2.2, m.amber]] as [number, number, number, THREE.Material][]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 10, 36), mat);
      hoop.position.set(0, y, 0);
      hoop.rotation.set(a * 0.35, a, 0);
      group.add(hoop);
    }
  },
  floor_lamp: ({ cyl, m }) => {
    cyl(m.trim, 0.18, 0.04, 0, 0.02, 0);
    cyl(m.trim, 0.025, 1.6, 0, 0.82, 0, 'y', 8);
    cyl(m.lamp, 0.24, 0.32, 0, 1.75, 0);
  },
  globe: ({ cyl, m, group }) => {
    cyl(m.wood, 0.28, 0.5, 0, 0.25, 0, 'y', 12);
    cyl(m.trim, 0.05, 0.2, 0, 0.57, 0, 'y', 8);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), m.tint(0x4f7f8c));
    ball.position.y = 0.98;
    group.add(ball);
    cyl(m.trim, 0.4, 0.03, 0, 0.98, 0, 'y', 24);
  },
  flag: ({ box, cyl, m }) => {
    cyl(m.trim, 0.18, 0.06, 0, 0.03, 0);
    cyl(m.trim, 0.025, 2.6, 0, 1.3, 0, 'y', 8);
    box(m.tint(0x2d3f73), 0.3, 1.2, 0.1, 0.12, 1.9, 0.02).rotation.z = 0.12;
    box(m.red, 0.12, 1.1, 0.12, 0.24, 1.8, 0.02).rotation.z = 0.16;
  },
  engine: ({ box, cyl, m }) => {
    box(m.dark, 1.2, 0.5, 0.9, 0, 0.25, 0);
    box(m.steel, 0.8, 0.4, 0.5, 0, 0.78, 0);
    for (const s of [-1, 1]) {
      box(m.red, 0.86, 0.16, 0.24, 0, 1.06, s * 0.24).rotation.x = s * 0.6;
      for (let i = 0; i < 4; i++) cyl(m.steel, 0.045, 0.24, -0.3 + i * 0.2, 0.8, s * 0.36, 'z', 8);
    }
    cyl(m.black, 0.22, 0.12, 0, 1.3, 0, 'y', 16);
    cyl(m.trim, 0.2, 0.05, 0.46, 0.8, 0, 'x', 14);
  },
  clay: ({ box, cyl, m }) => {
    const clay = m.tint(0xa8714b);
    box(m.steel, 2, 0.12, 4.4, 0, 0.3, 0);
    for (const s of [-1, 1]) for (const z of [-1.8, 1.8]) box(m.steel, 0.1, 0.3, 0.1, s * 0.85, 0.15, z);
    box(clay, 1.64, 0.36, 4, 0, 0.66, 0);
    box(clay, 1.56, 0.14, 1.3, 0, 0.88, 1.28).rotation.x = 0.09;
    box(clay, 1.34, 0.36, 1.5, 0, 1.0, -0.3);
    for (const [z, a] of [[0.62, 0.72], [-1.22, -0.72]]) box(clay, 1.3, 0.07, 0.62, 0, 0.98, z).rotation.x = a;
    for (const s of [-1, 1]) for (const z of [-1.25, 1.25]) cyl(m.dark, 0.31, 0.16, s * 0.79, 0.62, z, 'x', 18);
    box(m.wood, 0.5, 0.04, 0.12, 0.5, 1.21, -0.2);
  },
  show_car: ({ cyl, m, p, group }) => {
    if (hasArt('leisure_turntable')) group.add(artModel('leisure_turntable', { metal_trim: m.tones.trim }));
    else {
      cyl(m.dark, 2.75, 0.06, 0, 0.09, 0, 'y', 40);
      cyl(m.trim, 2.85, 0.04, 0, 0.08, 0, 'y', 40);
    }
    const car = createVehicleRig({ archetype: 'coupe', color: p.color ?? 0xc23a3a, accentColor: 0xe8e4da, hasRamBumper: false } as Parameters<typeof createVehicleRig>[0]).root;
    car.position.y = 0.12;
    group.add(car);
  },
  turnstile: ({ box, m }) => {
    box(m.steel, 0.3, 0.92, 1.45, 0, 0.5, 0);
    box(m.trim, 0.34, 0.07, 1.5, 0, 1.0, 0);
    box(m.amber, 0.12, 0.02, 0.2, 0, 1.045, -0.5);
    for (const a of [0.25, -0.5]) box(m.steel, 0.4, 0.045, 0.045, 0.34, 0.86 + a * 0.3, 0).rotation.z = a;
  },
  rail: () => { /* the map draws its own railings */ },
  booth: ({ box, m }) => {
    // posts and glass over a solid base, with a chair-high desk inside
    box(m.wood, 1.8, 1.0, 1.8, 0, 0.5, 0);
    box(m.top, 1.86, 0.06, 1.86, 0, 1.03, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(m.trim, 0.09, 1.4, 0.09, x * 0.85, 1.75, z * 0.85);
    for (const s of [-1, 1]) {
      box(m.glass, 1.6, 1.36, 0.03, 0, 1.74, s * 0.85);
      box(m.glass, 0.03, 1.36, 1.6, s * 0.85, 1.74, 0);
    }
    box(m.wood, 1.9, 0.14, 1.9, 0, 2.5, 0);
    box(m.screen, 0.34, 0.26, 0.24, 0.3, 1.2, 0);
  },
  vault: ({ box, cyl, m, w, h, d }) => {
    box(m.steel, w, h, d - 0.3, 0, h / 2, -0.15);
    cyl(m.dark, 1.28, 0.1, 0, h / 2, d / 2 - 0.27, 'z', 40);
    cyl(m.steel, 1.16, 0.2, 0, h / 2, d / 2 - 0.2, 'z', 40);
    for (let i = 0; i < 12; i++) cyl(m.trim, 0.07, 0.08, Math.cos((i * N) / 6) * 0.95, h / 2 + Math.sin((i * N) / 6) * 0.95, d / 2 - 0.07, 'z', 10);
    for (let i = 0; i < 3; i++) box(m.trim, 0.06, 1.0, 0.06, 0, h / 2, d / 2 + 0.02).rotation.z = (i * N) / 3;
    cyl(m.trim, 0.14, 0.14, 0, h / 2, d / 2, 'z', 14);
  },
  piano: ({ box, m }) => {
    box(m.black, 1.5, 0.3, 1.5, 0, 0.85, -0.15);
    box(m.black, 1.5, 0.1, 0.36, 0, 0.74, 0.74);
    box(m.cream, 1.3, 0.03, 0.2, 0, 0.8, 0.78);
    for (let i = 0; i < 12; i++) if (i % 7 !== 2 && i % 7 !== 6) box(m.black, 0.04, 0.03, 0.12, -0.56 + i * 0.1, 0.82, 0.74);
    box(m.black, 1.46, 0.04, 1.4, 0.32, 1.42, -0.15).rotation.z = 0.7;
    box(m.cream, 0.5, 0.3, 0.02, 0, 1.18, 0.5).rotation.x = -0.25;
    for (const [x, z] of [[-0.6, 0.6], [0.6, 0.6], [0, -0.7]]) box(m.trim, 0.1, 0.7, 0.1, x, 0.35, z);
  },
  jukebox: ({ box, cyl, m }) => {
    box(m.wood, 0.95, 1.2, 0.6, 0, 0.6, -0.03);
    cyl(m.wood, 0.475, 0.6, 0, 1.2, -0.03, 'z', 24);
    cyl(m.amber, 0.4, 0.02, 0, 1.2, 0.28, 'z', 24);
    cyl(m.black, 0.29, 0.03, 0, 1.2, 0.285, 'z', 24);
    for (const s of [-1, 1]) box(s > 0 ? m.screen : m.red, 0.08, 1.0, 0.03, s * 0.38, 0.62, 0.285);
    box(m.steel, 0.56, 0.4, 0.03, 0, 0.4, 0.285);
  },
  ac: ({ box, cyl, m, w, h, d }) => {
    box(m.steel, w, h - 0.1, d, 0, h / 2 + 0.03, 0);
    for (let i = 0; i < 7; i++) box(m.black, w - 0.4, 0.05, 0.02, 0, 0.35 + i * 0.15, d / 2 + 0.01);
    cyl(m.black, 0.6, 0.06, 0, h + 0.02, 0, 'y', 18);
  },
  pool: ({ box, m, w, h, d }) => {
    for (const s of [-1, 1]) {
      box(m.stone, w, h, 0.35, 0, h / 2, s * (d / 2 - 0.175));
      box(m.stone, 0.35, h, d - 0.7, s * (w / 2 - 0.175), h / 2, 0);
      box(m.lamp, w - 1, 0.06, 0.03, 0, h - 0.2, s * (d / 2 - 0.36));
    }
    box(m.water, w - 0.7, 0.04, d - 0.7, 0, h - 0.12, 0);
  },
  dish: ({ box, cyl, m, group }) => {
    box(m.dark, 1.2, 0.2, 1.2, 0, 0.1, 0);
    cyl(m.steel, 0.1, 1.5, 0, 0.9, 0, 'y', 10);
    // the bowl opens upwards, then the whole head tips towards the sky in front
    const head = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.3, 24, 8, 0, N * 2, 0, 0.9), m.tint(0xdfe3e2).clone());
    (bowl.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    bowl.rotation.x = N;
    bowl.position.y = 1.3;
    head.add(bowl);
    for (let i = 0; i < 3; i++) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.15, 6), m.steel);
      const a = (i * N * 2) / 3;
      strut.position.set(Math.sin(a) * 0.42, 0.78, Math.cos(a) * 0.42);
      strut.rotation.set(-Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72);
      head.add(strut);
    }
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10), m.red);
    feed.position.y = 1.2;
    head.add(feed);
    head.position.set(0, 1.65, 0);
    head.rotation.x = 0.8;
    group.add(head);
  },
  tank: ({ box, cyl, m, h, group }) => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(m.steel, 0.14, 1, 0.14, x * 0.85, 0.5, z * 0.85);
    cyl(m.wood, 1.3, h - 1.6, 0, 1 + (h - 1.6) / 2, 0, 'y', 20);
    for (const y of [1.3, 2, 2.7]) cyl(m.dark, 1.32, 0.06, 0, y, 0, 'y', 20);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.7, 20), m.dark);
    cap.position.y = h - 0.25;
    group.add(cap);
  },
  bed: ({ box, m, w, d }) => {
    box(m.wood, w, 0.28, d, 0, 0.22, 0);
    box(m.wood, w, 1, 0.08, 0, 0.5, -d / 2 + 0.04);
    box(m.cream, w - 0.08, 0.2, d - 0.14, 0, 0.46, 0.03);
    box(m.seat, w - 0.02, 0.12, d * 0.62, 0, 0.53, d * 0.19 - 0.02);
    for (const s of [-1, 1]) box(m.top, w * 0.38, 0.13, 0.38, s * w * 0.22, 0.61, -d / 2 + 0.36);
  },
  nightstand: ({ box, cyl, m, w, d, h }) => {
    box(m.wood, w, h, d, 0, h / 2, 0);
    box(m.trim, 0.14, 0.03, 0.03, 0, h * 0.7, d / 2 + 0.01);
    cyl(m.trim, 0.03, 0.22, -0.12, h + 0.11, -0.06, 'y', 8);
    cyl(m.lamp, 0.11, 0.16, -0.12, h + 0.28, -0.06, 'y', 12);
    box(m.cream, 0.18, 0.01, 0.13, 0.12, h + 0.006, 0.06);
  },
  wardrobe: ({ box, m, w, d, h }) => {
    box(m.wood, w, h, d, 0, h / 2, 0);
    box(m.trim, w + 0.06, 0.07, d + 0.06, 0, h, 0);
    for (const s of [-1, 1]) {
      box(m.wood, w / 2 - 0.08, h - 0.3, 0.03, (s * w) / 4, h / 2, d / 2 + 0.01);
      box(m.trim, 0.03, 0.2, 0.04, s * 0.07, h / 2, d / 2 + 0.04);
    }
  },
  kitchen: ({ box, cyl, m, w, d, h }) => {
    box(m.wood, w, 0.84, d, 0, 0.42, 0);
    box(m.top, w + 0.02, 0.06, d + 0.04, 0, 0.89, 0.01);
    rows(Math.round(w / 0.6), w / Math.round(w / 0.6), (x) => box(m.trim, 0.14, 0.03, 0.03, x, 0.72, d / 2 + 0.02));
    box(m.cream, 0.62, 0.86, 0.04, -w / 2 + 0.42, 0.45, d / 2 + 0.01);
    box(m.black, 0.46, 0.34, 0.03, -w / 2 + 0.42, 0.42, d / 2 + 0.035);
    for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.14]) cyl(m.black, 0.09, 0.03, -w / 2 + 0.42 + x, 0.93, z, 'y', 12);
    cyl(m.red, 0.12, 0.14, -w / 2 + 0.56, 1.01, -0.14, 'y', 12);
    box(m.steel, 0.56, 0.02, 0.4, w * 0.18, 0.925, 0);
    cyl(m.steel, 0.02, 0.26, w * 0.18, 1.05, -0.24, 'y', 8);
    box(m.steel, 0.03, 0.03, 0.18, w * 0.18, 1.18, -0.16);
    box(m.wood, w, 0.62, 0.34, 0, h - 0.31, -d / 2 + 0.17);
    rows(Math.round(w / 0.6), w / Math.round(w / 0.6), (x) => box(m.trim, 0.03, 0.12, 0.03, x + 0.18, h - 0.5, -d / 2 + 0.35));
  },
  fridge: ({ box, m, p, w, d, h }) => {
    const body = p.color ? m.tint(p.color) : m.cream;
    box(body, w, h, d, 0, h / 2, 0);
    box(m.dark, w + 0.005, 0.02, 0.02, 0, h * 0.68, d / 2);
    for (const y of [0.45, 0.8]) box(m.steel, 0.04, 0.26, 0.05, -w / 2 + 0.1, h * y, d / 2 + 0.025);
    box(m.red, 0.12, 0.09, 0.01, 0.1, h * 0.58, d / 2 + 0.01);
  },
  tv: ({ box, m, w, d, h }) => {
    box(m.wood, w, 0.5, d, 0, 0.25, 0);
    box(m.dark, 0.86, h - 0.52, 0.46, 0, 0.5 + (h - 0.52) / 2, 0);
    box(m.screen, 0.6, 0.44, 0.02, -0.08, 0.83, 0.235);
    for (const y of [0.72, 0.84, 0.96]) box(m.trim, 0.06, 0.05, 0.03, 0.33, y, 0.235);
  },
  bath: ({ box, cyl, m, w, d, h }) => {
    box(m.cream, w, h, d, 0, h / 2, 0);
    box(m.water, w - 0.26, 0.02, d - 0.26, 0, h + 0.002, 0);
    cyl(m.steel, 0.03, 0.22, w / 2 - 0.08, h + 0.11, 0, 'y', 8);
    box(m.steel, 0.2, 0.04, 0.04, w / 2 - 0.16, h + 0.2, 0);
  },
  toilet: ({ box, cyl, m, w, d }) => {
    box(m.cream, w, 0.42, 0.2, 0, 0.66, -d / 2 + 0.1);
    cyl(m.cream, 0.13, 0.36, 0, 0.18, 0.05, 'y', 12);
    cyl(m.cream, 0.22, 0.09, 0, 0.42, 0.1, 'y', 16);
    box(m.steel, 0.08, 0.03, 0.03, 0.14, 0.78, -d / 2 + 0.215);
  },
  basin: ({ box, cyl, m, w, d }) => {
    cyl(m.cream, 0.08, 0.7, 0, 0.35, -0.08, 'y', 10);
    box(m.cream, w, 0.16, d, 0, 0.78, 0);
    box(m.steel, 0.04, 0.12, 0.14, 0, 0.92, -d / 2 + 0.1);
    box(m.steel, 0.5, 0.65, 0.03, 0, 1.55, -d / 2 + 0.02);
  },
  lockers: ({ box, m, p, w, d, h }) => {
    box(p.color ? m.tint(p.color) : m.steel, w, h, d, 0, h / 2, 0);
    const n = Math.max(1, Math.round(w / 0.5));
    rows(n, w / n, (x) => {
      for (const y of [0.27, 0.73]) {
        box(m.tint(0x6f8791), w / n - 0.05, h * 0.44, 0.03, x, h * y, d / 2 + 0.01);
        box(m.trim, 0.03, 0.12, 0.03, x + w / n / 2 - 0.1, h * y, d / 2 + 0.035);
      }
    });
  },
  shelf: ({ box, m, w, d, h }) => {
    for (const s of [-1, 1]) box(m.wood, 0.06, h, d, s * (w / 2 - 0.03), h / 2, 0);
    box(m.dark, w, h, 0.04, 0, h / 2, -d / 2 + 0.02);
    const goods = [0xc8503c, 0x3f7a8c, 0xe0b04a, 0x5c8a5a, 0xe4dccb, 0x8a5a8c];
    for (let y = 0; y < 4; y++) {
      const at = 0.12 + (y * (h - 0.15)) / 4;
      box(m.wood, w, 0.05, d, 0, at, 0);
      rows(Math.floor(w / 0.32), 0.32, (x, i) => box(m.tint(goods[(i * 5 + y * 2) % 6]), 0.24, 0.2 + ((i * 3 + y) % 3) * 0.06, d * 0.6, x, at + 0.125 + (((i * 3 + y) % 3) * 0.03), 0.02));
    }
  },
  rack: ({ box, cyl, m, w, h }) => {
    for (const s of [-1, 1]) { cyl(m.steel, 0.03, h, s * (w / 2 - 0.06), h / 2, 0, 'y', 8); box(m.steel, 0.06, 0.04, 0.55, s * (w / 2 - 0.06), 0.03, 0); }
    cyl(m.steel, 0.025, w - 0.1, 0, h - 0.05, 0, 'x', 8);
    const cloth = [0xb8463c, 0x3a5a78, 0xe0d2b0, 0x4f7a5a, 0x7a4a6c, 0xd09a3c];
    rows(Math.floor((w - 0.3) / 0.16), 0.16, (x, i) => box(m.tint(cloth[(i * 5) % 6]), 0.1, 0.8 + (i % 3) * 0.1, 0.46, x, h - 0.55 - (i % 3) * 0.05, 0));
  },
  cabinet: ({ box, cyl, m, p, w, d, h }) => {
    const body = m.tint(p.color ?? 0x2f86a8);
    box(body, w, 0.95, d, 0, 0.475, 0);
    box(body, w, h - 0.95, d * 0.62, 0, 0.95 + (h - 0.95) / 2, -d * 0.19);
    box(m.black, w - 0.1, 0.6, 0.03, 0, 1.24, d * 0.13).rotation.x = -0.18;
    box(m.screen, w - 0.24, 0.44, 0.02, 0, 1.25, d * 0.155).rotation.x = -0.18;
    box(m.amber, w - 0.08, 0.2, 0.03, 0, h - 0.14, d * 0.13);
    box(m.black, w - 0.06, 0.05, 0.3, 0, 0.97, d * 0.3);
    cyl(m.steel, 0.015, 0.12, -0.18, 1.05, d * 0.3, 'y', 8);
    cyl(m.red, 0.035, 0.05, -0.18, 1.12, d * 0.3, 'y', 10);
    for (const x of [0.06, 0.17]) cyl(m.amber, 0.03, 0.03, x, 1.005, d * 0.3, 'y', 10);
    box(m.steel, 0.24, 0.3, 0.02, 0, 0.45, d / 2 + 0.005);
  },
  screen: ({ box, face, m, w, h }) => {
    box(m.black, w, h - 0.5, 0.1, 0, 0.5 + (h - 0.5) / 2, 0);
    face((ctx, cw, ch) => {
      const g = ctx.createLinearGradient(0, 0, 0, ch);
      ['#2a1b4a', '#a83c6a', '#f0904a', '#ffd98a'].forEach((c, i) => g.addColorStop(i / 3, c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(cw / 2, ch * 0.66, ch * 0.2, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#1a1230'; ctx.fillRect(0, ch * 0.66, cw, ch * 0.34);
      ctx.beginPath(); ctx.moveTo(cw * 0.3, ch * 0.74); ctx.lineTo(cw * 0.62, ch * 0.74); ctx.lineTo(cw * 0.56, ch * 0.84); ctx.lineTo(cw * 0.34, ch * 0.84); ctx.fill();
      ctx.fillStyle = '#fff1d2'; ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(ch * 0.16)}px Georgia`; ctx.fillText('HARBOR HEAT', cw / 2, ch * 0.3);
    }, w - 0.3, h - 0.8, 0, 0.5 + (h - 0.5) / 2, 0.06, 0, true);
    for (const s of [-1, 1]) box(m.red, 0.7, h - 0.3, 0.16, s * (w / 2 + 0.1), (h - 0.3) / 2, 0.06);
  },
  seats: ({ box, m, w }) => {
    const n = Math.round(w / 0.62);
    rows(n, w / n, (x) => {
      box(m.seat, w / n - 0.12, 0.12, 0.46, x, 0.44, 0.08);
      box(m.seat, w / n - 0.12, 0.55, 0.12, x, 0.72, -0.24);
      box(m.dark, 0.07, 0.6, 0.5, x - w / n / 2, 0.3, 0);
    });
    box(m.dark, 0.07, 0.6, 0.5, w / 2, 0.3, 0);
  },
  workbench: ({ box, cyl, m, w, d, h }) => {
    box(m.wood, w, 0.1, d, 0, 0.88, 0);
    for (const s of [-1, 1]) box(m.steel, 0.1, 0.84, d - 0.1, s * (w / 2 - 0.1), 0.42, 0);
    box(m.steel, w - 0.2, 0.05, d - 0.1, 0, 0.25, 0);
    box(m.dark, w, h - 0.93, 0.04, 0, 0.93 + (h - 0.93) / 2, -d / 2 + 0.03);
    rows(6, w / 7, (x, i) => box(i % 2 ? m.red : m.trim, 0.06, 0.3 - (i % 3) * 0.06, 0.03, x, 1.22, -d / 2 + 0.07));
    box(m.red, 0.5, 0.24, 0.28, -w * 0.28, 1.05, 0.05);
    box(m.steel, 0.2, 0.2, 0.3, w * 0.34, 1.03, 0.12);
    cyl(m.steel, 0.02, 0.3, w * 0.34, 1.03, 0.3, 'x', 8);
  },
  lathe: ({ box, cyl, m, w, d, h }) => {
    const body = m.tint(0x4f7a6a);
    for (const s of [-1, 1]) box(body, 0.5, 0.75, d - 0.1, s * (w / 2 - 0.3), 0.375, 0);
    box(body, w, 0.2, d * 0.6, 0, 0.82, 0);
    box(body, 0.5, h - 0.9, d * 0.75, -w / 2 + 0.3, 0.9 + (h - 0.9) / 2, 0);
    cyl(m.steel, 0.16, 0.16, -w / 2 + 0.63, 1.12, 0, 'x', 14);
    cyl(m.steel, 0.05, w - 1.2, 0.1, 1.12, 0, 'x', 10);
    box(m.steel, 0.3, 0.22, 0.4, w / 2 - 0.3, 1.04, 0);
    box(m.steel, 0.26, 0.14, 0.5, 0.1, 0.98, 0.06);
    cyl(m.trim, 0.12, 0.03, 0.1, 0.86, d / 2 - 0.12, 'z', 14);
  },
  flowers: ({ box, cyl, m, w, h }) => {
    // buckets of cut flowers on a stepped stand
    const petals = [0xe2587a, 0xf0c040, 0xf2ece0, 0xd8463c, 0xb07ad0, 0xf08a3c];
    for (const [r, y, z] of [[0, 0.12, 0.2], [1, h * 0.42, -0.2]]) {
      box(m.wood, w, y, 0.4, 0, y / 2, z);
      rows(Math.floor(w / 0.46), 0.46, (x, i) => {
        cyl(m.steel, 0.16, 0.3, x, y + 0.15, z, 'y', 10);
        for (let k = 0; k < 7; k++) {
          const a = k * 2.4 + i, q = k ? 0.14 : 0, up = y + 0.5 + (k % 3) * 0.07;
          box(m.green, 0.03, 0.26, 0.03, x + Math.sin(a) * q * 0.7, up - 0.13, z + Math.cos(a) * q * 0.7);
          box(m.tint(petals[(i * 2 + r * 3) % 6]), 0.12, 0.1, 0.12, x + Math.sin(a) * q, up, z + Math.cos(a) * q).rotation.y = a;
        }
      });
    }
  },
  crates: ({ box, m }) => {
    const crate = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      box(m.tint(0xa9824f), w, h, d, x, y + h / 2, z).castShadow = true;
      for (const s of [-1, 1]) for (const t of [-1, 1]) box(m.wood, w + 0.03, 0.09, 0.03, x, y + h / 2 + s * (h / 2 - 0.06), z + t * (d / 2 + 0.005));
      box(m.wood, 0.09, h, d + 0.05, x - w / 2 + 0.06, y + h / 2, z);
      box(m.wood, 0.09, h, d + 0.05, x + w / 2 - 0.06, y + h / 2, z);
    };
    box(m.wood, 2.2, 0.12, 1.55, 0, 0.06, 0);
    crate(1.05, 0.95, 1.45, -0.55, 0.12, 0);
    crate(1.05, 0.95, 1.45, 0.55, 0.12, 0);
    crate(1.1, 0.8, 1.1, -0.2, 1.08, 0.05);
  },
  press: ({ box, cyl, m, w, d }) => {
    const body = m.tint(0x3f5f6c);
    for (const s of [-1, 1]) box(body, 0.2, 1.7, d - 0.1, s * (w / 2 - 0.5), 0.85, 0);
    box(body, w - 0.9, 0.4, d - 0.2, 0, 0.3, 0);
    for (const [y, z, r] of [[0.95, -0.4, 0.34], [0.95, 0.36, 0.34], [1.62, 0, 0.36]]) cyl(m.steel, r, w - 1.3, 0, y, z, 'x', 20);
    cyl(m.cream, 0.42, 1.8, -0.4, 1.62, -0.62, 'x', 22);
    box(m.cream, w - 1.6, 0.02, 0.8, 0, 0.62, d / 2 - 0.42);
    box(m.black, 0.36, 0.6, 0.5, w / 2 - 0.2, 1.1, 0.3);
    for (const z of [0.18, 0.42]) cyl(z > 0.3 ? m.red : m.green, 0.05, 0.05, w / 2, 1.2, z, 'x', 10);
  },
  plane: ({ box, cyl, m, h, group }) => {
    const skin = m.cream, stripe = m.red;
    box(skin, 1.05, 1.05, 3.4, 0, 1.25, 0.9).castShadow = true;
    const tail = box(skin, 0.6, 0.6, 3.1, 0, 1.4, -1.9);
    tail.castShadow = true;
    box(stripe, 1.08, 0.16, 3.42, 0, 1.2, 0.9);
    box(m.glass, 0.92, 0.5, 1.4, 0, 1.98, 0.9);
    box(skin, 0.98, 0.07, 1.5, 0, h - 0.24, 0.9);
    box(skin, 8.4, 0.13, 1.35, 0, h - 0.13, 1).castShadow = true;
    for (const s of [-1, 1]) {
      const strut = box(m.steel, 0.07, 1.75, 0.1, s * 1.15, 1.6, 1);
      strut.rotation.z = -s * 0.75;
      cyl(m.black, 0.3, 0.2, s * 0.85, 0.3, 1.5, 'x', 16);
      box(m.steel, 0.5, 0.07, 0.1, s * 0.6, 0.65, 1.5).rotation.z = -s * 0.9;
      box(stripe, 0.6, 0.14, 1.36, s * 3.9, h - 0.13, 1);
    }
    box(skin, 2.8, 0.08, 0.75, 0, 1.6, -3.05);
    box(stripe, 0.08, 1, 0.8, 0, 2.05, -3.05);
    cyl(m.steel, 0.16, 0.3, 0, 1.25, 2.74, 'z', 12);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.04), m.black);
    prop.position.set(0, 1.25, 2.9);
    prop.rotation.z = 0.5;
    group.add(prop);
    cyl(m.black, 0.14, 0.12, 0, 0.16, -3.1, 'x', 12);
    cyl(m.steel, 0.03, 1, 0, 0.7, -3.05, 'y', 8);
  },
  lens: ({ cyl, m, h }) => {
    cyl(m.dark, 0.8, 0.7, 0, 0.35, 0, 'y', 20);
    cyl(m.trim, 0.84, 0.08, 0, 0.72, 0, 'y', 20);
    cyl(m.amber, 0.28, h - 1.4, 0, h / 2 + 0.2, 0, 'y', 16);
    for (let i = 0; i < 6; i++) cyl(i % 5 ? m.glass : m.trim, 0.72 - Math.abs(i - 2.5) * 0.06, 0.2, 0, 0.95 + i * 0.36, 0, 'y', 20);
    for (let i = 0; i < 6; i++) cyl(m.trim, 0.025, h - 1.1, Math.sin((i * N) / 3) * 0.74, h / 2 + 0.3, Math.cos((i * N) / 3) * 0.74, 'y', 6);
    cyl(m.trim, 0.8, 0.1, 0, h - 0.2, 0, 'y', 20);
  },
  pool_table: ({ box, cyl, m, w, d, h }) => {
    box(m.wood, w, 0.24, d, 0, h - 0.14, 0);
    box(m.tint(0x2f7a55), w - 0.24, 0.02, d - 0.24, 0, h - 0.01, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(m.wood, 0.16, h - 0.24, 0.16, x * (w / 2 - 0.2), (h - 0.24) / 2, z * (d / 2 - 0.18));
    for (const [x, z, mat] of [[0.5, 0, m.red], [0.62, 0.08, m.amber], [0.62, -0.08, m.black], [-0.6, 0.1, m.cream]] as const) cyl(mat, 0.035, 0.07, x, h + 0.035, z, 'y', 10);
    box(m.trim, 1.3, 0.025, 0.025, -0.2, h + 0.03, 0.4).rotation.y = 0.3;
  },
  scope: ({ box, cyl, m }) => {
    cyl(m.black, 0.2, 0.05, 0, 0.025, 0);
    cyl(m.trim, 0.05, 1.1, 0, 0.57, 0, 'y', 10);
    cyl(m.trim, 0.09, 0.75, 0, 1.24, 0, 'z', 14).rotation.x = N / 2 - 0.1;
    box(m.black, 0.18, 0.16, 0.18, 0, 1.12, 0);
  },
};

/** The painted parts of pieces that are otherwise Blender models */
const FACES: Partial<Record<PieceKind, (o: Pen) => void>> = {
  screens: ({ face, m, w, h, d }) => {
    const n = Math.round(w / 1.5);
    rows(n, w / n, (x, i) => { for (const r of [0, 1]) face(dataFace(m.screens, 7, i * 2 + r), w / n - 0.12, h / 2 - 0.16, x, h * (0.3 + r * 0.48) + 0.05, d / 2 - 0.09, 0, true); });
  },
  directory: ({ face, m }) => { for (const s of [1, -1]) face(boardFace(m), 1.9, 1.48, 0, 1.36, s * 0.065, s > 0 ? 0 : N, true); },
};

/** The finishes a room's furniture is drawn in. Tints are shared, so matching pieces are drawn together */
export function makePalette({ std, glow }: Pick<Kit, 'std' | 'glow'>, t: { wood: number; trim: number; seat: number; top: number; light: number }, title: string,
  screens: Palette['screens'] = 'stocks', board: Palette['board'] = []): Palette {
  const tints = new Map<number, THREE.Material>();
  return {
    wood: std(t.wood, 0.55), trim: std(t.trim, 0.42, 0.25), seat: std(t.seat, 0.7), top: std(t.top, 0.5), dark: std(0x33302f, 0.7), black: std(0x17191b, 0.5),
    steel: std(0x8f989a, 0.45, 0.4), cream: std(0xece4d0, 0.8), green: std(0x4f6d46, 0.95), soil: std(0x3a2c22, 1), red: std(0xb8402f, 0.6), stone: std(0xb9b0a0, 0.85),
    lamp: glow(0xfff1d2, t.light, 0.6, 0.32), amber: glow(0xffc45a, 0xffa020, 0.7, 1.6), screen: glow(0x3fe0c0, 0x25d0b0, 0.7, 1.1), water: glow(0x4fc4dc, 0x1f9fc0, 0.25, 0.7),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfd8dd, roughness: 1, transparent: true, opacity: 0.14, depthWrite: false }),
    tint: (c) => tints.get(c) ?? tints.set(c, std(c, 0.6)).get(c)!, title, screens, board, tones: { wood: t.wood, trim: t.trim, seat: t.seat, top: t.top },
  };
}

/** Furniture is a few pixels tall behind glass from here */
const PIECE_RANGE = 70;

/** Draws every piece of a floor at height `y` */
export function drawPieces(parent: THREE.Group, pieces: Piece[], m: Palette, y = 0): void {
  const floor = nearOnly(new THREE.Group(), PIECE_RANGE);
  parent.add(floor);
  const placed: ArtPlacement[] = [];
  for (const p of pieces) {
    const group = new THREE.Group();
    group.position.set(p.x, y, p.z);
    group.rotation.y = ((p.turn ?? 0) * N) / 2;
    const { width: w, depth: d, height: h } = pieceSize(p);
    const art = artForPiece({ p, w, d, h, tones: m.tones });
    if (art) {
      group.updateMatrix();
      for (const a of art) placed.push({ ...a, matrix: a.matrix.clone().premultiply(group.matrix) });
      if (FACES[p.kind]) { FACES[p.kind]!({ ...createInteriorKit(group), m, p, w, d, h, group }); floor.add(group); }
      continue;
    }
    DRAW[p.kind]({ ...createInteriorKit(group), m, p, w, d, h, group });
    floor.add(group);
  }
  placeArt(floor, placed);
}
