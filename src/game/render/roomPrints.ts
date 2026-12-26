import * as THREE from 'three';
import type { Draw } from './interiorKit';
import { sharedMap } from './roomPatterns';

/** Pictures, posters and notices for ordinary rooms, all on one sheet so a room full of them is one draw call. */
interface Print { size: [w: number, h: number]; draw: Draw }
type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

const fill = (ctx: Ctx, c: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const disc = (ctx: Ctx, c: string, x: number, y: number, r: number, ry = r) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, r, ry, 0, 0, 7); ctx.fill(); };
const shape = (ctx: Ctx, c: string, w: number, h: number, pts: readonly Pt[]) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h))); ctx.fill(); };
const words = (ctx: Ctx, c: string, text: string, x: number, y: number, size: number, max: number, font = 'Arial', align: CanvasTextAlign = 'center') => {
  ctx.fillStyle = c; ctx.textAlign = align; ctx.font = `bold ${Math.round(size)}px ${font}`; ctx.fillText(text, x, y, max);
};
const paper = (ctx: Ctx, w: number, h: number, c = '#f1ebdc') => fill(ctx, c, 0, 0, w, h);
/** A two-line safety or shop notice under a coloured heading */
const notice = (head: string, bg: string, lines: string[], ink = '#2b2926'): Draw => (ctx, w, h) => {
  paper(ctx, w, h); fill(ctx, bg, 0, 0, w, h * 0.26); words(ctx, '#ffffff', head, w / 2, h * 0.185, h * 0.15, w * 0.88);
  lines.forEach((l, i) => words(ctx, ink, l, w / 2, h * (0.42 + i * (0.5 / lines.length)), Math.min(h * 0.13, (h * 0.42) / lines.length), w * 0.86));
  ctx.strokeStyle = bg; ctx.lineWidth = w * 0.02; ctx.strokeRect(0, 0, w, h);
};
const grid = (ctx: Ctx, w: number, h: number, cols: number, rows: number, [x0, y0, x1, y1]: [number, number, number, number], line: string, cell?: (i: number, j: number) => string | null) => {
  const [cw, ch] = [((x1 - x0) * w) / cols, ((y1 - y0) * h) / rows];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const c = cell?.(i, j); if (c) fill(ctx, c, x0 * w + i * cw, y0 * h + j * ch, cw, ch); }
  ctx.strokeStyle = line; ctx.lineWidth = 1.5; for (let i = 0; i <= cols; i++) ctx.strokeRect(x0 * w + i * cw, y0 * h, 0.01, (y1 - y0) * h); for (let j = 0; j <= rows; j++) ctx.strokeRect(x0 * w, y0 * h + j * ch, (x1 - x0) * w, 0.01);
};

export const PRINTS = {
  sunset: { size: [1, 0.7], draw: (ctx, w, h) => {
    ['#f3b562', '#e8804e', '#b9506a', '#2f5674', '#234560'].forEach((c, i) => fill(ctx, c, 0, (h * i) / 5, w, h / 5 + 1));
    ctx.fillStyle = '#fbe6a8'; ctx.beginPath(); ctx.arc(w * 0.62, h * 0.6, h * 0.17, Math.PI, 0); ctx.fill();
    for (let i = 0; i < 4; i++) fill(ctx, '#f0b478', w * (0.5 + i * 0.03), h * (0.65 + i * 0.07), w * (0.24 - i * 0.05), h * 0.018);
    shape(ctx, '#1c2f42', w, h, [[0, 0.6], [0.12, 0.5], [0.22, 0.55], [0.34, 0.6]]);
  } },
  yacht: { size: [1, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#b8d3da', 0, 0, w, h); disc(ctx, '#e3edec', w * 0.2, h * 0.25, w * 0.1, h * 0.06); disc(ctx, '#e3edec', w * 0.8, h * 0.18, w * 0.13, h * 0.06); fill(ctx, '#3f7388', 0, h * 0.66, w, h * 0.34);
    shape(ctx, '#f5efe0', w, h, [[0.5, 0.12], [0.5, 0.62], [0.7, 0.62]]); shape(ctx, '#c8503c', w, h, [[0.48, 0.2], [0.48, 0.62], [0.34, 0.62]]); shape(ctx, '#5a3a28', w, h, [[0.3, 0.65], [0.72, 0.65], [0.66, 0.74], [0.35, 0.74]]);
    for (let i = 0; i < 7; i++) fill(ctx, '#6c9aa9', w * ((i * 0.37) % 0.9), h * (0.78 + (i % 4) * 0.05), w * 0.1, h * 0.012);
  } },
  hills: { size: [1, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#e9dcb8', 0, 0, w, h); disc(ctx, '#f0b45c', w * 0.72, h * 0.3, h * 0.11);
    ['#a9b892', '#7f9c74', '#5c7d59', '#3e5c43'].forEach((c, i) => disc(ctx, c, w * (0.1 + i * 0.28), h * (1.02 + i * 0.06), w * 0.42, h * (0.56 - i * 0.07)));
    fill(ctx, '#f1ebdc', w * 0.3, h * 0.6, w * 0.07, h * 0.08); shape(ctx, '#a8432f', w, h, [[0.285, 0.61], [0.335, 0.54], [0.385, 0.61]]);
  } },
  bold: { size: [1, 0.7], draw: (ctx, w, h) => {
    paper(ctx, w, h); disc(ctx, '#e2587a', w * 0.36, h * 0.46, h * 0.26); fill(ctx, '#2f9a9a', w * 0.46, h * 0.3, w * 0.34, h * 0.16); shape(ctx, '#e8b23c', w, h, [[0.5, 0.86], [0.66, 0.52], [0.82, 0.86]]);
    for (let i = 0; i < 5; i++) fill(ctx, '#23252c', w * 0.08, h * (0.7 + i * 0.045), w * 0.26, h * 0.015);
  } },
  fruit: { size: [0.62, 0.5], draw: (ctx, w, h) => {
    fill(ctx, '#5b4636', 0, 0, w, h); fill(ctx, '#8a5a3a', 0, h * 0.64, w, h * 0.36); disc(ctx, '#2f5f6a', w * 0.5, h * 0.7, w * 0.3, h * 0.12);
    disc(ctx, '#d9742c', w * 0.38, h * 0.54, h * 0.13); disc(ctx, '#c23a2e', w * 0.55, h * 0.5, h * 0.14); disc(ctx, '#e3b23c', w * 0.68, h * 0.58, h * 0.11); disc(ctx, '#f0d9a0', w * 0.51, h * 0.45, h * 0.03);
    shape(ctx, '#5f7d4a', w, h, [[0.55, 0.37], [0.64, 0.3], [0.62, 0.38]]);
  } },
  lighthouse: { size: [0.5, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#2c4a66', 0, 0, w, h); fill(ctx, '#c96b52', 0, h * 0.42, w, h * 0.2); fill(ctx, '#e9a45e', 0, h * 0.55, w, h * 0.13); shape(ctx, 'rgba(255,236,170,0.55)', w, h, [[0.55, 0.23], [1, 0.08], [1, 0.34]]);
    shape(ctx, '#f1ebdc', w, h, [[0.4, 0.78], [0.45, 0.28], [0.57, 0.28], [0.62, 0.78]]); for (const y of [0.36, 0.52, 0.68]) shape(ctx, '#b8362c', w, h, [[0.44 - (y - 0.3) * 0.09, y + 0.07], [0.445 - (y - 0.36) * 0.09, y], [0.575 + (y - 0.36) * 0.09, y], [0.58 + (y - 0.3) * 0.09, y + 0.07]]);
    fill(ctx, '#23252c', w * 0.45, h * 0.2, w * 0.12, h * 0.08); shape(ctx, '#23252c', w, h, [[0, 1], [0, 0.82], [0.3, 0.75], [0.75, 0.78], [1, 0.88], [1, 1]]);
  } },
  portrait: { size: [0.5, 0.64], draw: (ctx, w, h) => {
    fill(ctx, '#d9c9a8', 0, 0, w, h); disc(ctx, '#7c8a78', w / 2, h / 2, w * 0.4, h * 0.41); disc(ctx, '#3a3f58', w / 2, h * 0.86, w * 0.27, h * 0.2); disc(ctx, '#e6e0d2', w / 2, h * 0.67, w * 0.09, h * 0.05); disc(ctx, '#6b5a4c', w / 2, h * 0.41, w * 0.19, h * 0.18); disc(ctx, '#d8a67e', w / 2, h * 0.47, w * 0.135, h * 0.145);
    fill(ctx, '#d9c9a8', 0, h * 0.91, w, h * 0.1);
  } },
  calendar: { size: [0.42, 0.6], draw: (ctx, w, h) => {
    paper(ctx, w, h); ['#7ec0c8', '#4f9aa8', '#e9cf98'].forEach((c, i) => fill(ctx, c, 0, h * (i * 0.15), w, h * 0.15)); shape(ctx, '#3f6b48', w, h, [[0.6, 0.45], [0.63, 0.2], [0.45, 0.14], [0.65, 0.13], [0.86, 0.18], [0.67, 0.2], [0.65, 0.45]]);
    words(ctx, '#b8362c', 'DECEMBER 1986', w / 2, h * 0.54, h * 0.06, w * 0.9); grid(ctx, w, h, 7, 5, [0.06, 0.58, 0.94, 0.95], '#9a9486', (i, j) => (i === 0 ? '#f0cfc4' : (i * 3 + j * 5) % 11 === 0 ? '#f2dc9a' : null));
  } },
  sales: { size: [0.9, 0.62], draw: (ctx, w, h) => {
    paper(ctx, w, h); words(ctx, '#2f5f88', 'THE YEAR SO FAR', w / 2, h * 0.14, h * 0.1, w * 0.9); grid(ctx, w, h, 12, 6, [0.08, 0.2, 0.94, 0.88], '#c9c3b4');
    [0.3, 0.36, 0.33, 0.44, 0.5, 0.46, 0.58, 0.62, 0.55, 0.42, 0.36, 0.3].forEach((v, i) => fill(ctx, i > 8 ? '#b8362c' : '#2f8a86', w * (0.09 + i * 0.0717), h * (0.88 - v), w * 0.05, h * v));
  } },
  certificate: { size: [0.5, 0.38], draw: (ctx, w, h) => {
    fill(ctx, '#f3ead2', 0, 0, w, h); ctx.strokeStyle = '#a8803c'; ctx.lineWidth = w * 0.02; ctx.strokeRect(w * 0.05, h * 0.07, w * 0.9, h * 0.86); words(ctx, '#3a2c1c', 'Certificate', w / 2, h * 0.34, h * 0.17, w * 0.8, 'Georgia');
    for (const [y, k] of [[0.48, 0.5], [0.56, 0.62], [0.64, 0.4]]) fill(ctx, '#a39a84', w * (0.5 - k / 2), h * y, w * k, h * 0.022); disc(ctx, '#b8362c', w * 0.76, h * 0.76, h * 0.085); disc(ctx, '#e3b23c', w * 0.76, h * 0.76, h * 0.05);
  } },
  city: { size: [1.1, 0.8], draw: (ctx, w, h) => {
    fill(ctx, '#e6dcc0', 0, 0, w, h); shape(ctx, '#9cc4cc', w, h, [[0, 0.62], [0.2, 0.58], [0.38, 0.7], [0.6, 0.66], [0.78, 0.8], [1, 0.74], [1, 1], [0, 1]]); shape(ctx, '#9cc4cc', w, h, [[0.44, 0], [0.5, 0], [0.48, 0.4], [0.54, 0.7], [0.47, 0.7], [0.42, 0.38]]);
    ctx.strokeStyle = '#fdf9ee'; ctx.lineWidth = 6; for (const x of [0.1, 0.22, 0.34, 0.6, 0.72, 0.84]) { ctx.beginPath(); ctx.moveTo(x * w, 0); ctx.lineTo((x + 0.02) * w, h * 0.6); ctx.stroke(); } for (const y of [0.14, 0.3, 0.46]) { ctx.beginPath(); ctx.moveTo(0, y * h); ctx.lineTo(w, (y + 0.03) * h); ctx.stroke(); }
    ctx.strokeStyle = '#d9742c'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, h * 0.52); ctx.lineTo(w * 0.5, h * 0.42); ctx.lineTo(w, h * 0.6); ctx.stroke();
    ([[0.15, 0.2, '#8fae7c'], [0.63, 0.35, '#8fae7c'], [0.75, 0.08, '#d9a5a0'], [0.24, 0.35, '#d9a5a0']] as const).forEach(([x, y, c]) => fill(ctx, c, w * x, h * y, w * 0.07, h * 0.08)); words(ctx, '#2c4a5e', 'HARBOR CITY', w * 0.24, h * 0.9, h * 0.09, w * 0.4);
  } },
  rowers: { size: [0.62, 0.8], draw: (ctx, w, h) => {
    fill(ctx, '#17191d', 0, 0, w, h); fill(ctx, '#d98a52', w * 0.09, h * 0.08, w * 0.82, h * 0.32); fill(ctx, '#37566b', w * 0.09, h * 0.36, w * 0.82, h * 0.26); disc(ctx, '#ffe0a0', w * 0.68, h * 0.34, w * 0.09);
    fill(ctx, '#17191d', w * 0.16, h * 0.485, w * 0.66, h * 0.018); for (const x of [0.28, 0.42, 0.56, 0.7]) { disc(ctx, '#17191d', w * x, h * 0.43, w * 0.026); shape(ctx, '#17191d', w, h, [[x - 0.035, 0.49], [x, 0.44], [x + 0.03, 0.49]]); ctx.strokeStyle = '#17191d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(w * x, h * 0.47); ctx.lineTo(w * (x - 0.12), h * 0.55); ctx.stroke(); }
    words(ctx, '#f1ebdc', 'TOGETHER', w / 2, h * 0.76, h * 0.085, w * 0.8, 'Georgia'); words(ctx, '#b9b2a0', 'or not at all', w / 2, h * 0.86, h * 0.045, w * 0.7, 'Georgia');
  } },
  planner: { size: [1.1, 0.7], draw: (ctx, w, h) => {
    paper(ctx, w, h); fill(ctx, '#2f5f88', 0, 0, w, h * 0.13); words(ctx, '#ffffff', 'YEAR PLANNER 1986', w / 2, h * 0.1, h * 0.09, w * 0.9);
    grid(ctx, w, h, 24, 12, [0.05, 0.18, 0.97, 0.95], '#b9b3a4', (i, j) => { const n = (i * 7 + j * 13 + ((i * j) % 5)) % 23; return n === 0 ? '#c8503c' : n === 5 ? '#e3b23c' : n === 9 ? '#4f8a48' : n === 14 && j % 2 ? '#7fb0c0' : null; });
  } },
  safety: { size: [0.6, 0.8], draw: (ctx, w, h) => {
    fill(ctx, '#e3b23c', 0, 0, w, h); disc(ctx, '#f1ebdc', w / 2, h * 0.42, w * 0.35); ctx.fillStyle = '#d9742c'; ctx.beginPath(); ctx.ellipse(w / 2, h * 0.41, w * 0.23, h * 0.16, 0, Math.PI, 0); ctx.fill(); fill(ctx, '#b85a20', w * 0.22, h * 0.405, w * 0.56, h * 0.025); fill(ctx, '#f0a860', w * 0.465, h * 0.255, w * 0.07, h * 0.15); disc(ctx, '#d8a67e', w / 2, h * 0.47, w * 0.15, h * 0.075);
    fill(ctx, '#232225', 0, h * 0.73, w, h * 0.27); words(ctx, '#e3b23c', 'HARD HATS', w / 2, h * 0.845, h * 0.1, w * 0.86); words(ctx, '#f1ebdc', 'SOFT LANDINGS', w / 2, h * 0.93, h * 0.055, w * 0.8);
  } },
  noSmoking: { size: [0.5, 0.5], draw: (ctx, w, h) => {
    paper(ctx, w, h); fill(ctx, '#e9e4d6', w * 0.24, h * 0.42, w * 0.4, h * 0.09); fill(ctx, '#d9742c', w * 0.64, h * 0.42, w * 0.1, h * 0.09); ctx.strokeStyle = '#8d8a80'; ctx.lineWidth = 3; ctx.strokeRect(w * 0.24, h * 0.42, w * 0.5, h * 0.09);
    ctx.strokeStyle = '#b8362c'; ctx.lineWidth = w * 0.065; ctx.beginPath(); ctx.arc(w / 2, h * 0.45, w * 0.32, 0, 7); ctx.moveTo(w * 0.28, h * 0.23); ctx.lineTo(w * 0.72, h * 0.67); ctx.stroke(); words(ctx, '#232225', 'NO SMOKING', w / 2, h * 0.93, h * 0.1, w * 0.86);
  } },
  rota: { size: [0.7, 0.55], draw: (ctx, w, h) => {
    paper(ctx, w, h); words(ctx, '#232225', 'SHIFTS', w * 0.06, h * 0.15, h * 0.13, w * 0.5, 'Arial', 'left'); grid(ctx, w, h, 8, 7, [0.05, 0.22, 0.95, 0.94], '#8d8a80', (i, j) => (j === 0 ? '#c9c3b4' : i === 0 ? '#dcd6c6' : (i * 3 + j * 2) % 5 === 0 ? '#7fb0a0' : (i + j * 4) % 7 === 0 ? '#e2a28c' : null));
  } },
  engine: { size: [0.95, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#2b557c', 0, 0, w, h); grid(ctx, w, h, 19, 14, [0, 0, 1, 1], 'rgba(200,225,240,0.13)'); ctx.strokeStyle = '#dcebf2'; ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.2, h * 0.34, w * 0.42, h * 0.3); for (let i = 0; i < 4; i++) { ctx.strokeRect(w * (0.23 + i * 0.095), h * 0.2, w * 0.07, h * 0.14); ctx.beginPath(); ctx.arc(w * (0.265 + i * 0.095), h * 0.49, w * 0.03, 0, 7); ctx.stroke(); } ctx.beginPath(); ctx.arc(w * 0.72, h * 0.5, h * 0.16, 0, 7); ctx.moveTo(w * 0.75, h * 0.5); ctx.arc(w * 0.72, h * 0.5, h * 0.05, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(w * 0.2, h * 0.74); ctx.lineTo(w * 0.62, h * 0.74); ctx.stroke(); ctx.strokeRect(w * 0.68, h * 0.78, w * 0.28, h * 0.17); words(ctx, '#dcebf2', 'SHEET 4 OF 9', w * 0.82, h * 0.885, h * 0.055, w * 0.25);
  } },
  tyres: { size: [0.6, 0.8], draw: (ctx, w, h) => {
    fill(ctx, '#b8362c', 0, 0, w, h); disc(ctx, '#232225', w / 2, h * 0.42, w * 0.36); disc(ctx, '#3a383a', w / 2, h * 0.42, w * 0.3); disc(ctx, '#d9d4c6', w / 2, h * 0.42, w * 0.2); disc(ctx, '#7d8280', w / 2, h * 0.42, w * 0.07); for (let i = 0; i < 6; i++) disc(ctx, '#7d8280', w / 2 + Math.cos(i * 1.047) * w * 0.135, h * 0.42 + Math.sin(i * 1.047) * w * 0.135, w * 0.028);
    words(ctx, '#f3e2b4', 'GRIPWELL', w / 2, h * 0.84, h * 0.11, w * 0.86); words(ctx, '#f3e2b4', 'TYRES THAT HOLD', w / 2, h * 0.93, h * 0.05, w * 0.8);
  } },
  days: { size: [0.9, 0.5], draw: (ctx, w, h) => {
    fill(ctx, '#3b6b52', 0, 0, w, h); fill(ctx, '#f1ebdc', w * 0.06, h * 0.22, w * 0.28, h * 0.56); words(ctx, '#232225', '3', w * 0.2, h * 0.68, h * 0.5, w * 0.2); words(ctx, '#f1ebdc', 'DAYS SINCE', w * 0.66, h * 0.36, h * 0.17, w * 0.56); words(ctx, '#f1ebdc', 'OUR LAST', w * 0.66, h * 0.59, h * 0.17, w * 0.56); words(ctx, '#e3b23c', 'ACCIDENT', w * 0.66, h * 0.82, h * 0.17, w * 0.56);
  } },
  load: { size: [0.7, 0.45], draw: notice('LOAD LIMIT', '#b8362c', ['2 TONS A BAY', 'STACK THREE HIGH']) },
  hands: { size: [0.7, 0.45], draw: notice('CAUTION', '#d9742c', ['MIND YOUR HANDS', 'AND OTHER PEOPLE\'S']) },
  staff: { size: [0.7, 0.45], draw: notice('NOTICE', '#2f5f88', ['VISITORS REPORT', 'TO THE DESK']) },
  routes: { size: [1.1, 0.75], draw: (ctx, w, h) => {
    fill(ctx, '#a9cdd2', 0, 0, w, h); shape(ctx, '#d9c48c', w, h, [[0, 0], [0.3, 0], [0.26, 0.25], [0.34, 0.45], [0.2, 0.7], [0.24, 1], [0, 1]]); shape(ctx, '#c9a878', w, h, [[1, 0.1], [0.8, 0.16], [0.74, 0.4], [0.86, 0.56], [0.78, 0.8], [1, 0.9]]); disc(ctx, '#b9bf86', w * 0.52, h * 0.3, w * 0.05, h * 0.06); disc(ctx, '#b9bf86', w * 0.6, h * 0.74, w * 0.07, h * 0.05);
    ctx.strokeStyle = '#b8362c'; ctx.lineWidth = 3; ctx.setLineDash([9, 7]); for (const [y0, c, y1] of [[0.44, 0.1, 0.4], [0.46, 0.62, 0.56], [0.68, 0.95, 0.8]]) { ctx.beginPath(); ctx.moveTo(w * 0.33, h * y0); ctx.quadraticCurveTo(w * 0.55, h * c, w * 0.79, h * y1); ctx.stroke(); } ctx.setLineDash([]); words(ctx, '#2c4a5e', 'SEA ROUTES', w * 0.5, h * 0.95, h * 0.08, w * 0.4);
  } },
  sale: { size: [0.6, 0.8], draw: (ctx, w, h) => {
    fill(ctx, '#e3b23c', 0, 0, w, h); ctx.fillStyle = '#b8362c'; ctx.beginPath(); for (let i = 0; i < 28; i++) { const r = i % 2 ? 0.36 : 0.45; ctx.lineTo(w / 2 + Math.cos((i / 28) * 6.283) * r * w, h * 0.44 + Math.sin((i / 28) * 6.283) * r * w); } ctx.fill();
    words(ctx, '#fdf6e0', 'SALE', w / 2, h * 0.5, h * 0.19, w * 0.66); words(ctx, '#232225', 'WHILE IT LASTS', w / 2, h * 0.91, h * 0.07, w * 0.86);
  } },
  hours: { size: [0.5, 0.62], draw: notice('HOURS', '#2f8a86', ['MON - FRI  9 - 6', 'SATURDAY  10 - 4', 'SUNDAY  CLOSED', 'RING THE BELL']) },
  festival: { size: [0.6, 0.85], draw: (ctx, w, h) => {
    ['#24507e', '#7b3f73', '#d8536a', '#f0a32c'].forEach((c, i) => fill(ctx, c, 0, h * i * 0.17, w, h * 0.18)); disc(ctx, '#fbe6a8', w / 2, h * 0.5, w * 0.27); for (let i = 0; i < 4; i++) fill(ctx, i > 1 ? '#f0a32c' : '#d8536a', 0, h * (0.5 + i * 0.04), w, h * 0.012); fill(ctx, '#1d3f57', 0, h * 0.66, w, h * 0.34);
    words(ctx, '#fbe6a8', 'HARBOR', w / 2, h * 0.79, h * 0.115, w * 0.86); words(ctx, '#2fe6d0', 'FESTIVAL 86', w / 2, h * 0.9, h * 0.08, w * 0.86);
  } },
  face: { size: [0.6, 0.85], draw: (ctx, w, h) => {
    fill(ctx, '#f2c9cf', 0, 0, w, h); shape(ctx, '#2fa6a0', w, h, [[0, 0.1], [1, 0.5], [1, 0.75], [0, 0.35]]); disc(ctx, '#33202c', w * 0.52, h * 0.36, w * 0.33, h * 0.23); disc(ctx, '#e8b594', w * 0.5, h * 0.42, w * 0.2, h * 0.18); shape(ctx, '#e8b594', w, h, [[0.42, 0.55], [0.58, 0.55], [0.62, 0.74], [0.38, 0.74]]); shape(ctx, '#e2587a', w, h, [[0.08, 0.86], [0.4, 0.68], [0.6, 0.68], [0.92, 0.86]]); fill(ctx, '#23202a', w * 0.31, h * 0.385, w * 0.17, h * 0.055); fill(ctx, '#23202a', w * 0.52, h * 0.385, w * 0.17, h * 0.055); fill(ctx, '#23202a', w * 0.31, h * 0.385, w * 0.38, h * 0.015); fill(ctx, '#c22e48', w * 0.45, h * 0.515, w * 0.1, h * 0.018);
    fill(ctx, '#33202c', 0, h * 0.86, w, h * 0.14); words(ctx, '#f2c9cf', 'NEW SEASON', w / 2, h * 0.952, h * 0.075, w * 0.86);
  } },
  tide: { size: [0.7, 1], draw: (ctx, w, h) => {
    fill(ctx, '#101a30', 0, 0, w, h); disc(ctx, '#e9e2cc', w * 0.66, h * 0.24, w * 0.17); shape(ctx, '#1f4f66', w, h, [[0, 0.62], [0.25, 0.55], [0.5, 0.63], [0.75, 0.56], [1, 0.62], [1, 1], [0, 1]]); shape(ctx, '#07101f', w, h, [[0.12, 0.6], [0.16, 0.52], [0.36, 0.52], [0.4, 0.42], [0.56, 0.42], [0.58, 0.52], [0.86, 0.5], [0.78, 0.64], [0.2, 0.64]]); fill(ctx, '#ffc45a', w * 0.43, h * 0.45, w * 0.09, h * 0.03);
    words(ctx, '#ff5a48', 'NIGHT TIDE', w / 2, h * 0.82, h * 0.12, w * 0.88, 'Georgia'); words(ctx, '#d9d4c6', 'some ships should stay lost', w / 2, h * 0.89, h * 0.04, w * 0.84, 'Georgia');
  } },
  laser: { size: [0.7, 1], draw: (ctx, w, h) => {
    fill(ctx, '#1b1030', 0, 0, w, h); disc(ctx, '#ff5fa2', w / 2, h * 0.44, w * 0.32); for (let i = 0; i < 6; i++) fill(ctx, '#1b1030', 0, h * (0.42 + i * 0.045), w, h * (0.008 + i * 0.003)); ctx.strokeStyle = '#2fe6d0'; ctx.lineWidth = 3; for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(w * (0.5 + i * 0.05), h * 0.62); ctx.lineTo(w * (0.5 + i * 0.22), h); ctx.stroke(); } for (const y of [0.62, 0.66, 0.72, 0.81, 0.93]) { ctx.beginPath(); ctx.moveTo(0, h * y); ctx.lineTo(w, h * y); ctx.stroke(); }
    shape(ctx, '#e9e2f4', w, h, [[0.5, 0.52], [0.66, 0.72], [0.5, 0.68], [0.34, 0.72]]); words(ctx, '#ffd166', 'LASER REEF', w / 2, h * 0.14, h * 0.11, w * 0.88);
  } },
  invader: { size: [0.7, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#17131c', 0, 0, w, h); const cell = w / 13; ['..#.....#..', '...#...#...', '..#######..', '.##.###.##.', '###########', '#.#######.#', '#.#.....#.#', '...##.##...'].forEach((row, j) => [...row].forEach((c, i) => { if (c === '#') fill(ctx, j < 3 ? '#7dffb0' : '#2fe6d0', (i + 1) * cell, (j + 1.4) * cell, cell + 0.5, cell + 0.5); })); words(ctx, '#ff5fa2', 'INSERT COIN', w / 2, h * 0.92, h * 0.1, w * 0.8, 'Courier New');
  } },
  menu: { size: [0.9, 0.7], draw: (ctx, w, h) => {
    fill(ctx, '#24302b', 0, 0, w, h); words(ctx, '#f0c96a', 'TODAY', w / 2, h * 0.17, h * 0.14, w * 0.6, 'Georgia'); [['Chowder', '1.95'], ['Fish on a roll', '2.40'], ['Two eggs, toast', '1.75'], ['Harbor melt', '2.85'], ['Coffee, refills', '.50']].forEach(([a, b], i) => { words(ctx, '#f1ebdc', a, w * 0.08, h * (0.35 + i * 0.13), h * 0.085, w * 0.6, 'Georgia', 'left'); words(ctx, '#f1ebdc', b, w * 0.92, h * (0.35 + i * 0.13), h * 0.085, w * 0.2, 'Georgia', 'right'); });
  } },
  pie: { size: [0.6, 0.6], draw: (ctx, w, h) => {
    fill(ctx, '#2f8a86', 0, 0, w, h); disc(ctx, '#f1ebdc', w / 2, h * 0.5, w * 0.38, h * 0.2); shape(ctx, '#c9843c', w, h, [[0.24, 0.5], [0.72, 0.36], [0.76, 0.5]]); shape(ctx, '#a83c38', w, h, [[0.24, 0.51], [0.76, 0.5], [0.75, 0.58], [0.25, 0.56]]); disc(ctx, '#fff7e6', w * 0.55, h * 0.37, w * 0.1, h * 0.065); words(ctx, '#fbe6a8', 'HAVE SOME PIE', w / 2, h * 0.9, h * 0.11, w * 0.86); words(ctx, '#fbe6a8', 'GO ON', w / 2, h * 0.2, h * 0.12, w * 0.5);
  } },
} satisfies Record<string, Print>;
export type PrintName = keyof typeof PRINTS;

const NAMES = Object.keys(PRINTS) as PrintName[];
const COLS = 8;
const ROWS = Math.ceil(NAMES.length / COLS);
const CELL: [number, number] = [256, 256];

let material: THREE.MeshStandardMaterial | null = null;
function sheet(): THREE.MeshStandardMaterial | null {
  if (material) return material;
  const map = sharedMap('prints', (ctx) => NAMES.forEach((n, i) => {
    const [w, h] = PRINTS[n].size.map((m) => m * 420);
    ctx.save();
    ctx.translate((i % COLS) * CELL[0], Math.floor(i / COLS) * CELL[1]);
    ctx.beginPath();
    ctx.rect(0, 0, ...CELL);
    ctx.clip();
    ctx.scale(CELL[0] / w, CELL[1] / h);
    PRINTS[n].draw(ctx, w, h);
    ctx.restore();
  }), COLS * CELL[0], ROWS * CELL[1]);
  return map && (material = new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
}

/** One print as a flat panel facing +z. Null where there is no canvas (tests). */
export function printPanel(name: PrintName, w: number, h: number): THREE.Mesh | null {
  const mat = sheet();
  if (!mat) return null;
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const i = NAMES.indexOf(name);
  const edge = 0.006; // keeps the next picture on the sheet from bleeding in
  for (let k = 0; k < 4; k++) uv.setXY(k, ((i % COLS) + edge + uv.getX(k) * (1 - edge * 2)) / COLS, 1 - (Math.floor(i / COLS) + 1 - edge - uv.getY(k) * (1 - edge * 2)) / ROWS);
  return new THREE.Mesh(geo, mat);
}
