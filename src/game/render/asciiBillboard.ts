import * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { eraGrade, glowsAtNight, neonMaterial } from './atmosphere';
import { KOI_POND_WIDTH, KOI_WATER, KoiPond } from './koiPond';

/**
 * Animated 1980s neon ASCII billboards for Harbor City (#224).
 *
 * Supersampled ASCII cell-grid rendering, depth-faded migrating flocks, angled line glyphs,
 * and diffusing dot trails adapted from `DesignerStephen1/ascii-animals` (MIT) and
 * `stackedlol/ascii-sharks` (MIT). The casino board runs the real `pursurer/ascii-koi` pond (MIT, #282).
 */

export type AsciiAnimalTheme = 'jellyfish' | 'koi' | 'koi_pond' | 'crane' | 'dragonfly' | 'butterfly';

export interface AsciiBillboardSpec {
  buildingId: string;
  theme: AsciiAnimalTheme;
  headline: string;
  subline: string;
  mount: 'facade_south' | 'facade_west' | 'roof_south' | 'roof_west';
  width: number;
  height: number;
  /** Center Y for facade mounts (ignored for roof mounts, which anchor onto `b.height`) */
  centerY?: number;
  /** Optional horizontal offset along the facade (to align cleanly with building window piers) */
  offsetX?: number;
}

export interface AsciiBillboardHandle {
  group: THREE.Group;
  screens: THREE.Mesh[];
  /** Redraws the boards the camera can see */
  update: (elapsedSec: number, camera: THREE.Camera) => void;
}

const SCALE_RAMP = '.:;+=*%#';
const GLOW_RAMP = '.:+*';
const EDGE_HEAVY = ':;';
const EDGE_LIGHT = ".,'`";
const SUBSAMPLES = [0.25, 0.3, 0.75, 0.3, 0.25, 0.72, 0.75, 0.72] as const;

interface ThemePalette {
  bg: string;
  grid: string;
  accentHex: number;
  accentCss: string;
  subCss: string;
  trailRgb: [number, number, number];
}

const THEME_PALETTES: Record<AsciiAnimalTheme, ThemePalette> = {
  jellyfish: {
    bg: '#090414',
    grid: 'rgba(232, 121, 249, 0.08)',
    accentHex: 0xf038ff,
    accentCss: '#f472ff',
    subCss: '#67e8f9',
    trailRgb: [232, 95, 255],
  },
  koi: {
    bg: '#06111c',
    grid: 'rgba(251, 191, 36, 0.08)',
    accentHex: 0xffa826,
    accentCss: '#fbbf24',
    subCss: '#fb7185',
    trailRgb: [56, 189, 248],
  },
  koi_pond: {
    bg: KOI_WATER,
    grid: 'rgba(251, 191, 36, 0.08)',
    accentHex: 0xffa826,
    accentCss: '#fbbf24',
    subCss: '#fb7185',
    trailRgb: [56, 189, 248],
  },
  crane: {
    bg: '#070b1a',
    grid: 'rgba(148, 163, 184, 0.09)',
    accentHex: 0x38bdf8,
    accentCss: '#7dd3fc',
    subCss: '#f43f5e',
    trailRgb: [186, 230, 253],
  },
  dragonfly: {
    bg: '#041411',
    grid: 'rgba(52, 211, 153, 0.08)',
    accentHex: 0x10b981,
    accentCss: '#34d399',
    subCss: '#67e8f9',
    trailRgb: [52, 211, 153],
  },
  butterfly: {
    bg: '#140412',
    grid: 'rgba(244, 114, 182, 0.09)',
    accentHex: 0xff3ea5,
    accentCss: '#ff6ec7',
    subCss: '#fde047',
    trailRgb: [255, 110, 199],
  },
};

export const HARBOR_ASCII_BILLBOARDS: AsciiBillboardSpec[] = [
  {
    buildingId: 'bldg_lab_spire',
    theme: 'dragonfly',
    headline: "CHROME ALLEY · HI-FI & VIDEO '86",
    subline: 'CAR STEREOS, VHS & CB RADIOS',
    mount: 'facade_south',
    width: 17.6,
    height: 23.4, // aligns cleanly to window piers/spandrels (7.25m..31.35m), covering cols 2-7 & rows 2-8 with zero half-covered windows
    centerY: 19.3,
    offsetX: -0.5,
  },
  {
    buildingId: 'bldg_front_pawn',
    theme: 'jellyfish',
    headline: 'TIDELINE AQUARIUM · BIOTECH BAY',
    subline: 'NIGHT GLOW EXHIBIT · OPEN 24 HRS',
    mount: 'roof_south',
    width: 14,
    height: 7,
  },
  {
    buildingId: 'bldg_credit_tower',
    theme: 'crane',
    headline: 'NORTH EXCHANGE · SKYLINE AIRWAYS',
    subline: 'DIRECT CHARTERS · HARBOR TO PACIFIC',
    mount: 'facade_south',
    width: 18,
    height: 9,
    centerY: 15,
  },
  {
    buildingId: 'bldg_north_east',
    theme: 'koi_pond',
    headline: 'ROYAL HARBOR CASINO · GOLDEN KOI',
    subline: 'HIGH STAKES LOUNGE · WATERFRONT',
    mount: 'facade_south',
    width: 18,
    height: 9,
    centerY: 13, // one row of windows clear of the roof band
  },
  {
    buildingId: 'exchange_telegraph',
    theme: 'jellyfish',
    headline: 'NEON PULSE FM 86.4 · HARBOR CITY',
    subline: 'SYNTH-POP ALL NIGHT · LIVE FROM THE PIER',
    mount: 'roof_south',
    width: 15,
    height: 7.5,
  },
  {
    buildingId: 'bldg_east_freight',
    theme: 'koi',
    headline: 'HARBOR NIGHT MARKET · PIER 86',
    subline: 'FRESH CATCH · IMPORTS · LATE NIGHT',
    mount: 'roof_west',
    width: 16,
    height: 8,
  },
  {
    buildingId: 'bldg_auto_tower',
    theme: 'butterfly',
    headline: 'NEON BUTTERFLY · BOTANICAL DOME',
    subline: 'EXOTIC MIGRATION · HARBOR CONSERVATORY',
    mount: 'facade_south',
    width: 17.3,
    height: 20.3, // aligns cleanly to window piers/spandrels (10.5m..31.5m), covering cols 3-8 & rows 3-8
    centerY: 21.0,
    offsetX: 0.48,
  },
];

interface FlockMember {
  id: number;
  x: number;
  y: number;
  depth: number; // 0.35 (far) .. 1.0 (near)
  phase: number;
  speed: number;
  variant: number;
}

function hash2(a: number, b: number): number {
  let n = Math.imul(a ^ 0x9e3779b1, 0x85ebca77) ^ Math.imul(b ^ 0xc2b2ae3d, 0x27d4eb2d);
  n = (n ^ (n >>> 15)) * 0x2c1b3c6d;
  return ((n ^ (n >>> 12)) >>> 0) / 0xffffffff;
}

function lineGlyph(angle: number): string {
  let a = angle % Math.PI;
  if (a < 0) a += Math.PI;
  return a < Math.PI / 8 || a >= (7 * Math.PI) / 8 ? '-' : a < (3 * Math.PI) / 8 ? '\\' : a < (5 * Math.PI) / 8 ? '|' : '/';
}

const AD_TOP = 34;
const AD_BOTTOM = 26;
/** The boards' retro LED refresh rate. */
const BOARD_FPS = 12;

interface BillboardAnimator {
  readonly texture: THREE.CanvasTexture;
  update(elapsedSec: number): void;
}

/** Headline bar along the top and ticker along the bottom; `scale` is 1 on a 580 px wide board. */
function drawAdBars(g: CanvasRenderingContext2D, w: number, h: number, scale: number, spec: AsciiBillboardSpec, pal: ThemePalette): void {
  const top = AD_TOP * scale;
  const bottom = AD_BOTTOM * scale;
  const line = 2 * scale;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(8, 6, 18, 0.92)';
  g.fillRect(0, 0, w, top - line);
  g.fillRect(0, h - bottom, w, bottom);
  g.fillStyle = pal.accentCss;
  g.fillRect(0, top - line, w, line);
  g.fillRect(0, h - bottom, w, line);

  g.font = `bold ${18 * scale}px "Courier New", Consolas, monospace`;
  g.fillText(spec.headline, w / 2, top * 0.5);

  g.font = `bold ${13 * scale}px "Courier New", Consolas, monospace`;
  g.fillStyle = pal.subCss;
  g.fillText(spec.subline, w / 2, h - 12 * scale);
}

/** Without mipmaps the glyphs and lettering break up from the street */
function smoothWhenShrunk(texture: THREE.CanvasTexture): void {
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
}

/** Cells a jellyfish has risen by `t` s: a steady drift, and more with each pulse of its bell */
export function jellyfishRise(t: number, speed: number, phase: number): number {
  const pulse = t * 2.1 * speed + phase;
  const into = pulse % (Math.PI * 2);
  const pulsed = 2 * Math.floor(pulse / (Math.PI * 2)) + 1 - Math.cos(Math.min(into, Math.PI)); // max(0, sin) added up
  return t * 1.2 * speed + (0.35 / 2.1) * pulsed;
}

/** Cells a dragonfly has flown by `t` s: a steady course that darts ahead and hangs back */
export function dragonflyRun(t: number, speed: number, phase: number): number {
  return t * 2.6 * speed - (1.1 / 1.4) * Math.cos(t * 1.4 * speed + phase);
}

/**
 * Supersampled ASCII cell-grid canvas animator for one billboard.
 * Runs at ~12 Hz for authentic 1980s retro LED/CRT cadence and negligible CPU cost.
 */
class AsciiBillboardAnimator implements BillboardAnimator {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cols = 58;
  private readonly rows: number;
  private readonly cw = 10;
  private readonly ch = 12;
  private readonly topMargin = AD_TOP;
  private readonly trail: Float32Array;
  private readonly flock: FlockMember[] = [];
  private lastStepSec: number | null = null;
  private readonly pal: ThemePalette;

  constructor(private readonly spec: AsciiBillboardSpec, seedOffset: number) {
    this.pal = THEME_PALETTES[spec.theme];
    const canvasW = this.cols * this.cw; // 580
    const targetH = Math.round(canvasW * (spec.height / spec.width));
    this.rows = Math.max(20, Math.round((targetH - this.topMargin - 26) / this.ch));
    this.canvas = document.createElement('canvas');
    this.canvas.width = canvasW;
    this.canvas.height = this.rows * this.ch + this.topMargin + 26;
    this.ctx = this.canvas.getContext('2d')!;
    this.trail = new Float32Array(this.cols * this.rows);

    const baseCount = spec.theme === 'jellyfish' ? 7 : spec.theme === 'crane' ? 8 : 9;
    const count = Math.round(baseCount * Math.max(1, this.rows / 22));
    for (let i = 0; i < count; i++) {
      const h1 = hash2(i + seedOffset * 17, 1);
      const h2 = hash2(i + seedOffset * 17, 2);
      const h3 = hash2(i + seedOffset * 17, 3);
      const depth = 0.42 + (i / Math.max(1, count - 1)) * 0.58;
      this.flock.push({
        id: i + seedOffset * 31,
        x: h1 * this.cols,
        y: 2.5 + h2 * (this.rows - 5),
        depth,
        phase: h3 * Math.PI * 2,
        speed: (0.45 + h3 * 0.55) * (0.55 + depth * 0.65),
        variant: i % 3,
      });
    }

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    smoothWhenShrunk(this.texture);
    this.renderFrame(0.8 + seedOffset * 0.35);
  }

  public update(elapsedSec: number): void {
    const since = this.lastStepSec === null ? Infinity : elapsedSec - this.lastStepSec;
    if (since >= 0 && since < 1 / BOARD_FPS) return; // a clock that went back (session reset) starts over from here
    if (since > 1) this.trail.fill(0); // nobody was looking: these were shed by creatures long gone from there
    this.lastStepSec = elapsedSec;
    this.renderFrame(elapsedSec);
  }

  private renderFrame(t: number): void {
    const g = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const { cols, rows, cw, ch, topMargin, pal } = this;

    // 1. Dark CRT/LED background + faint ASCII cell grid
    g.fillStyle = pal.bg;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = pal.grid;
    g.lineWidth = 1;
    g.beginPath();
    for (let c = 0; c <= cols; c += 2) {
      g.moveTo(c * cw + 0.5, topMargin);
      g.lineTo(c * cw + 0.5, topMargin + rows * ch);
    }
    for (let r = 0; r <= rows; r += 2) {
      g.moveTo(0, topMargin + r * ch + 0.5);
      g.lineTo(W, topMargin + r * ch + 0.5);
    }
    g.stroke();

    // 2. Decay trail field & shed new trails from creatures
    for (let i = 0; i < this.trail.length; i++) {
      this.trail[i] *= 0.84;
    }

    g.font = 'bold 11px "Courier New", Consolas, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    // Ambient marine snow / stardust speckles
    for (let i = 0; i < 16; i++) {
      const sx = ((hash2(i, 7) * cols + t * (0.4 + (i % 3) * 0.2)) % cols + cols) % cols;
      const sy = ((hash2(i, 9) * rows + Math.sin(t * 0.7 + i) * 0.8) % rows + rows) % rows;
      const alpha = 0.22 + 0.22 * Math.sin(t * 2.2 + i);
      g.fillStyle = `rgba(${pal.trailRgb[0]},${pal.trailRgb[1]},${pal.trailRgb[2]},${alpha.toFixed(2)})`;
      g.fillText(i % 2 === 0 ? '.' : '+', Math.floor(sx) * cw + cw * 0.5, topMargin + Math.floor(sy) * ch + ch * 0.5);
    }

    // 3. Draw diffusing trail cells
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = this.trail[r * cols + c];
        if (v < 0.1) continue;
        const gi = Math.min(GLOW_RAMP.length - 1, Math.floor(v * GLOW_RAMP.length));
        g.fillStyle = `rgba(${pal.trailRgb[0]},${pal.trailRgb[1]},${pal.trailRgb[2]},${Math.min(0.75, v * 0.8).toFixed(2)})`;
        g.fillText(GLOW_RAMP[gi], c * cw + cw * 0.5, topMargin + r * ch + ch * 0.5);
      }
    }

    // 4. Draw depth-sorted creatures using 4-point sub-cell supersampling
    for (const m of this.flock) {
      this.drawCreature(g, m, t);
    }

    // 5. Subtle 1980s CRT scanlines
    g.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = topMargin; y < topMargin + rows * ch; y += 3) {
      g.fillRect(0, y, W, 1);
    }

    // 6. Top neon headline bar & bottom ticker
    drawAdBars(g, W, H, 1, this.spec, pal);

    this.texture.needsUpdate = true;
  }

  private depositTrail(c: number, r: number, amount: number): void {
    const ci = Math.round(c);
    const ri = Math.round(r);
    if (ci < 0 || ci >= this.cols || ri < 0 || ri >= this.rows) return;
    const idx = ri * this.cols + ci;
    this.trail[idx] = Math.min(1, this.trail[idx] + amount);
  }

  private drawCreature(g: CanvasRenderingContext2D, m: FlockMember, t: number): void {
    const { cols, rows, cw, ch, topMargin } = this;
    const theme = this.spec.theme;
    const span = (4.2 + m.depth * 4.4);
    const fade = 0.42 + m.depth * 0.58;

    let cx: number;
    let cy: number;
    let heading = 0;

    if (theme === 'jellyfish') {
      // Jellyfish drift upward & slightly across with rhythmic bell pulses
      const pulseCycle = t * 2.1 * m.speed + m.phase;
      const surge = Math.max(0, Math.sin(pulseCycle));
      cx = ((m.x + t * 0.65 * m.speed + Math.sin(t * 0.7 + m.phase) * 1.4) % (cols + 8) + (cols + 8)) % (cols + 8) - 4;
      cy = ((m.y - jellyfishRise(t, m.speed, m.phase)) % (rows + 8) + (rows + 8)) % (rows + 8) - 4;
      heading = -Math.PI / 2 + Math.sin(t * 0.8 + m.phase) * 0.16;
      this.depositTrail(cx, cy + span * 0.45, 0.38 * fade);
      this.drawSupersampled(g, cx, cy, heading, span * 0.72, fade, m, (u, v) => {
        const bellPulse = 0.85 + 0.22 * Math.sin(pulseCycle);
        const w = 0.68 * bellPulse;
        if (u >= -0.18 && u <= 0.52 && (v * v) / (w * w) + Math.pow((u + 0.08) / 0.58, 2) <= 1) {
          const glow = 0.65 + 0.35 * surge;
          return { r: 248 * glow, g: 82 + 120 * surge, b: 255, shade: 0.3 + (u + 0.2) * 0.9 };
        }
        return null;
      });
      // Frilly twisting tentacles drawn with angled line glyphs
      for (let arm = -2; arm <= 2; arm++) {
        for (let seg = 1; seg <= 4; seg++) {
          const frac = seg / 4;
          const wave = Math.sin(t * 3.4 + m.phase + arm * 0.9 - seg * 0.8) * (0.45 + frac * 0.55);
          const tx = cx + arm * 0.65 * m.depth + wave;
          const ty = cy + 0.6 + seg * (0.75 + m.depth * 0.35);
          const ci = Math.round(tx);
          const ri = Math.round(ty);
          if (ci < 0 || ci >= cols || ri < 0 || ri >= rows) continue;
          const ang = Math.PI / 2 + Math.cos(t * 3.4 + m.phase + arm - seg * 0.8) * 0.5;
          g.fillStyle = `rgba(244,114,255,${((1 - frac * 0.55) * fade).toFixed(2)})`;
          g.fillText(lineGlyph(ang), ci * cw + cw * 0.5, topMargin + ri * ch + ch * 0.5);
        }
      }
      return;
    }

    if (theme === 'koi') {
      // Lazy S-curve swimming koi along a gentle diagonal course
      cx = ((m.x + t * 2.4 * m.speed) % (cols + 12) + (cols + 12)) % (cols + 12) - 6;
      cy = m.y + Math.sin(t * 1.1 * m.speed + m.phase) * 2.2;
      heading = Math.atan2(Math.cos(t * 1.1 * m.speed + m.phase) * 0.35, 1);
      this.depositTrail(cx - span * 0.55, cy, 0.35 * fade);
      const isGold = m.variant === 1;
      this.drawSupersampled(g, cx, cy, heading, span, fade, m, (u, v) => {
        const bend = Math.sin(t * 4.5 * m.speed + m.phase - u * 4.2) * 0.16 * (0.6 - u);
        const lv = v - bend;
        // Tapered koi silhouette + forked tail + pectoral fins
        if (u > -0.78 && u < 0.62) {
          const halfW = u > 0 ? 0.28 * Math.sqrt(Math.max(0, 1 - Math.pow(u / 0.62, 2))) : 0.28 * Math.max(0.06, 1 + u * 1.05);
          const tailFlare = u < -0.48 ? Math.abs(u + 0.48) * 0.95 : 0;
          const finFlare = u > 0.02 && u < 0.28 && Math.abs(lv) < 0.48 && Math.abs(lv) > halfW * 0.85 ? 0.48 : 0;
          if (Math.abs(lv) <= Math.max(halfW, tailFlare, finFlare)) {
            const spot = Math.sin(u * 9 + m.id) * Math.cos(lv * 12 + m.id) > 0.15;
            if (isGold) return { r: 255, g: spot ? 215 : 165, b: 48, shade: 0.45 + (0.3 - Math.abs(lv)) };
            return spot
              ? { r: 255, g: 76, b: 64, shade: 0.55 + (0.3 - Math.abs(lv)) }
              : { r: 248, g: 244, b: 232, shade: 0.35 + (0.3 - Math.abs(lv)) };
          }
        }
        return null;
      });
      return;
    }

    if (theme === 'crane') {
      // Red-crowned cranes flapping and gliding across the skyline
      cx = ((m.x + t * 2.8 * m.speed) % (cols + 14) + (cols + 14)) % (cols + 14) - 7;
      cy = m.y + Math.sin(t * 0.9 + m.phase) * 1.8;
      heading = Math.sin(t * 0.9 + m.phase) * 0.12;
      const flap = Math.sin(t * 4.2 * m.speed + m.phase);
      const wingSpan = 0.52 + 0.42 * Math.abs(flap);
      this.depositTrail(cx - span * 0.5, cy, 0.22 * fade);
      this.drawSupersampled(g, cx, cy, heading, span * 0.95, fade, m, (u, v) => {
        // Long neck + red crown + body
        if (u > 0.52 && u < 0.72 && Math.abs(v) < 0.1) return { r: 248, g: 64, b: 84, shade: 0.85 };
        if (u > -0.58 && u <= 0.55 && Math.abs(v) < (u > 0.2 ? 0.08 : 0.14)) return { r: 242, g: 248, b: 255, shade: 0.5 };
        // Swept wings with dark secondary trailing edge
        if (Math.abs(v) <= wingSpan && u > -0.25 - Math.abs(v) * 0.25 && u < 0.22 - Math.abs(v) * 0.18) {
          const isDarkEdge = u < -0.08 - Math.abs(v) * 0.18;
          return isDarkEdge
            ? { r: 56, g: 74, b: 108, shade: 0.75 }
            : { r: 238, g: 248, b: 255, shade: 0.35 + (1 - Math.abs(v)) * 0.45 };
        }
        return null;
      });
      return;
    }

    if (theme === 'butterfly') {
      // Blue Morpho butterflies on migration: flutter bursts, zigzag, and flat-wing glides
      const glide = Math.sin(t * 0.9 * m.speed + m.phase) > 0.45;
      const flutter = glide ? 0.88 : 0.25 + 0.75 * Math.abs(Math.sin(t * 7.5 * m.speed + m.phase));
      cx = ((m.x + t * 2.1 * m.speed) % (cols + 12) + (cols + 12)) % (cols + 12) - 6;
      cy = ((m.y - t * 0.55 * m.speed + Math.sin(t * 2.4 * m.speed + m.phase) * 2.0) % (rows + 8) + (rows + 8)) % (rows + 8) - 4;
      heading = -0.22 + Math.cos(t * 2.4 * m.speed + m.phase) * 0.35;
      const shimmer = 0.72 + 0.28 * Math.sin(t * 9 + m.phase);
      this.depositTrail(cx - span * 0.42, cy, 0.34 * fade);
      this.drawSupersampled(g, cx, cy, heading, span * 0.92, fade, m, (u, v) => {
        // Dark slender body + antennae
        if (u > -0.35 && u < 0.38 && Math.abs(v) < 0.07) {
          return { r: 64, g: 22, b: 54, shade: 0.85 };
        }
        const av = Math.abs(v) / Math.max(0.22, flutter);
        // Forewing (upper lobe) & Hindwing (lower rounded lobe)
        const fore = Math.pow((u - 0.16) / 0.38, 2) + Math.pow((av - 0.38) / 0.42, 2);
        const hind = Math.pow((u + 0.22) / 0.34, 2) + Math.pow((av - 0.28) / 0.34, 2);
        const d = Math.min(fore, hind);
        if (d <= 1.0 && av > 0.05) {
          // Deep velvet plum outer wing rim with iridescent neon pink interior
          if (d > 0.72) {
            const spot = Math.sin(u * 22 + av * 18) > 0.65;
            return spot ? { r: 255, g: 235, b: 248, shade: 0.9 } : { r: 68, g: 16, b: 48, shade: 0.8 };
          }
          return { r: 255, g: 72 + 78 * shimmer, b: 175 + 55 * shimmer, shade: 0.35 + (1 - d) * 0.55 };
        }
        return null;
      });
      return;
    }

    // Dragonfly: emerald hawkers hovering and darting with veined clear wings
    cx = ((m.x + dragonflyRun(t, m.speed, m.phase)) % (cols + 12) + (cols + 12)) % (cols + 12) - 6;
    cy = m.y + Math.sin(t * 2.2 * m.speed + m.phase) * 1.6;
    heading = Math.atan2(Math.cos(t * 2.2 * m.speed + m.phase) * 0.3, 1);
    const shimmer = 0.65 + 0.35 * Math.sin(t * 14 + m.phase);
    this.depositTrail(cx - span * 0.55, cy, 0.3 * fade);
    this.drawSupersampled(g, cx, cy, heading, span * 0.9, fade, m, (u, v) => {
      // Long emerald-banded abdomen + thorax + eyes
      if (u > -0.75 && u < 0.55 && Math.abs(v) < (u > 0.15 ? 0.12 : 0.065)) {
        const band = Math.floor((u + 1) * 14) % 2 === 0;
        return band ? { r: 32, g: 235, b: 162, shade: 0.75 } : { r: 16, g: 92, b: 84, shade: 0.45 };
      }
      // Twin pairs of veined translucent cyan wings
      const wing1 = u > 0.06 && u < 0.24 && Math.abs(v) > 0.08 && Math.abs(v) < 0.78;
      const wing2 = u > -0.14 && u < 0.03 && Math.abs(v) > 0.08 && Math.abs(v) < 0.64;
      if (wing1 || wing2) {
        return { r: 105 * shimmer + 70, g: 245, b: 235, shade: 0.25 + shimmer * 0.4 };
      }
      return null;
    });
  }

  private drawSupersampled(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    heading: number,
    span: number,
    fade: number,
    m: FlockMember,
    sample: (u: number, v: number) => { r: number; g: number; b: number; shade: number } | null
  ): void {
    const { cols, rows, cw, ch, topMargin } = this;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const minC = Math.max(0, Math.floor(cx - span));
    const maxC = Math.min(cols - 1, Math.ceil(cx + span));
    const minR = Math.max(0, Math.floor(cy - span));
    const maxR = Math.min(rows - 1, Math.ceil(cy + span));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        let hits = 0;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        let shade = 0;
        for (let k = 0; k < 8; k += 2) {
          const dx = c + SUBSAMPLES[k] - cx;
          const dy = r + SUBSAMPLES[k + 1] - cy;
          const u = (dx * cos + dy * sin) / span;
          const v = (-dx * sin + dy * cos) / span;
          const hit = sample(u, v);
          if (hit) {
            hits++;
            rr += hit.r;
            gg += hit.g;
            bb += hit.b;
            shade += hit.shade;
          }
        }
        if (hits === 0) continue;
        rr = Math.min(255, Math.round((rr / hits) * fade));
        gg = Math.min(255, Math.round((gg / hits) * fade));
        bb = Math.min(255, Math.round((bb / hits) * fade));
        const px = c * cw;
        const py = topMargin + r * ch;

        if (hits >= 3) {
          // Solid cell: tinted colour block + ASCII texture glyph
          g.fillStyle = `rgba(${rr},${gg},${bb},0.34)`;
          g.fillRect(px, py, cw, ch);
          const idx = Math.min(SCALE_RAMP.length - 1, Math.max(0, Math.floor((shade / hits) * SCALE_RAMP.length)));
          g.fillStyle = `rgb(${rr},${gg},${bb})`;
          g.fillText(SCALE_RAMP[idx], px + cw * 0.5, py + ch * 0.5);
        } else {
          // Anti-aliased soft edge glyph
          const ramp = hits === 2 ? EDGE_HEAVY : EDGE_LIGHT;
          const chGlyph = ramp[(c * 7 + r * 13 + m.id) % ramp.length];
          g.fillStyle = `rgba(${rr},${gg},${bb},${(0.65 * fade).toFixed(2)})`;
          g.fillText(chGlyph, px + cw * 0.5, py + ch * 0.5);
        }
      }
    }
  }
}

/** The live ASCII Koi pond between the ad bars, at twice the other boards' resolution (#282). */
class KoiPondAnimator implements BillboardAnimator {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly pondCanvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pond: KoiPond;
  private lastDrawSec: number | null = null;

  constructor(private readonly spec: AsciiBillboardSpec) {
    this.canvas.width = 1160;
    this.canvas.height = 600;
    this.ctx = this.canvas.getContext('2d')!;
    const pondH = this.canvas.height - (AD_TOP + AD_BOTTOM) * 2;
    const dpr = this.canvas.width / KOI_POND_WIDTH;
    this.pond = new KoiPond(this.pondCanvas, KOI_POND_WIDTH, pondH / dpr, dpr);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    smoothWhenShrunk(this.texture);
    this.draw();
  }

  update(elapsedSec: number): void {
    const since = this.lastDrawSec === null ? Infinity : elapsedSec - this.lastDrawSec;
    if (since >= 0 && since < 1 / BOARD_FPS) return; // a clock that went back (session reset) starts over from here
    this.lastDrawSec = elapsedSec;
    this.pond.advanceTo(elapsedSec);
    this.draw();
  }

  private draw(): void {
    const { width: w, height: h } = this.canvas;
    const top = AD_TOP * 2;
    this.ctx.drawImage(this.pondCanvas, 0, top);
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.16)'; // CRT scanlines, as on the other boards
    for (let y = top; y < h - AD_BOTTOM * 2; y += 6) this.ctx.fillRect(0, y, w, 2);
    drawAdBars(this.ctx, w, h, 2, this.spec, THEME_PALETTES[this.spec.theme]);
    this.texture.needsUpdate = true;
  }
}

const seenFrom = new THREE.Vector3(), toEye = new THREE.Vector3(), toView = new THREE.Matrix4(), view = new THREE.Frustum();

/**
 * Builds all 3D steel-framed animated ASCII billboards mounted onto Harbor City buildings (#224).
 * Headless-safe (returns an empty group + no-op updater when `document` is unavailable).
 */
export function buildAsciiBillboards(buildings: BuildingDef[]): AsciiBillboardHandle {
  const group = new THREE.Group();
  const screens: THREE.Mesh[] = [];
  const entries: { anim: BillboardAnimator; face: THREE.Sphere; out: THREE.Vector3; lastTickSec: number; phase: number }[] = [];
  if (typeof document === 'undefined') {
    return { group, screens, update: () => {} };
  }

  const steelMat = new THREE.MeshStandardMaterial({ color: eraGrade(0x262d36), roughness: 0.55, metalness: 0.65 });
  const darkBackMat = new THREE.MeshStandardMaterial({ color: eraGrade(0x141820), roughness: 0.72, metalness: 0.4 });
  const floodMat = glowsAtNight(
    new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe2a0, roughness: 0.3 }),
    'emissiveIntensity',
    0.45,
    1.8
  );

  for (let i = 0; i < HARBOR_ASCII_BILLBOARDS.length; i++) {
    const spec = HARBOR_ASCII_BILLBOARDS[i];
    const b = buildings.find((x) => x.id === spec.buildingId);
    if (!b) continue;

    const anim = spec.theme === 'koi_pond' ? new KoiPondAnimator(spec) : new AsciiBillboardAnimator(spec, i + 1);
    const pal = THEME_PALETTES[spec.theme];

    const rig = new THREE.Group();
    const w = spec.width;
    const h = spec.height;
    const borderMat = neonMaterial(pal.accentHex, 2.2);

    // Dark steel backing cabinet
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, h + 0.6, 0.55), darkBackMat);
    cabinet.position.z = -0.28;
    rig.add(cabinet);

    // Glowing neon perimeter frame bars
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.18, 0.22), borderMat);
    topBar.position.set(0, h / 2 + 0.28, 0.06);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.18, 0.22), borderMat);
    botBar.position.set(0, -h / 2 - 0.28, 0.06);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, h + 0.7, 0.22), borderMat);
    leftBar.position.set(-w / 2 - 0.28, 0, 0.06);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.18, h + 0.7, 0.22), borderMat);
    rightBar.position.set(w / 2 + 0.28, 0, 0.06);
    rig.add(topBar, botBar, leftBar, rightBar);

    // Animated ASCII CanvasTexture display face
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: anim.texture, toneMapped: false })
    );
    screen.position.z = 0.04;
    rig.add(screen);
    screens.push(screen);

    // Overhead catwalk boom + 3 floodlight heads
    const boomY = h / 2 + 0.62;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.85, 0.1, 0.1), steelMat);
    rail.position.set(0, boomY, 1.05);
    rig.add(rail);
    for (const frac of [-0.36, 0, 0.36]) {
      const lx = w * frac;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.3), steelMat);
      arm.position.set(lx, boomY, 0.45);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.32), floodMat);
      lamp.position.set(lx, boomY - 0.12, 1.05);
      rig.add(arm, lamp);
    }

    // Mount onto building roof truss or flush facade brackets
    if (spec.mount === 'roof_south' || spec.mount === 'roof_west') {
      const legH = 2.4;
      for (const sx of [-w * 0.36, 0, w * 0.36]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, legH, 0.28), steelMat);
        leg.position.set(sx, -h / 2 - legH / 2 - 0.15, -0.3);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.18, legH * 1.15, 0.18), steelMat);
        brace.position.set(sx, -h / 2 - legH / 2 - 0.15, -1.1);
        brace.rotation.x = 0.52;
        rig.add(leg, brace);
      }
      const centerY = b.baseY + b.height + h / 2 + legH;
      if (spec.mount === 'roof_south') {
        rig.position.set(b.x, centerY, b.z + b.depth / 2 - 1.2);
        rig.rotation.y = 0;
      } else {
        rig.position.set(b.x - b.width / 2 + 1.2, centerY, b.z);
        rig.rotation.y = -Math.PI / 2;
      }
    } else if (spec.mount === 'facade_south') {
      for (const sx of [-w * 0.36, w * 0.36]) {
        for (const sy of [-h * 0.32, h * 0.32]) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.7), steelMat);
          bracket.position.set(sx, sy, -0.6);
          rig.add(bracket);
        }
      }
      rig.position.set(b.x + (spec.offsetX ?? 0), b.baseY + (spec.centerY ?? b.height * 0.55), b.z + b.depth / 2 + 0.65);
      rig.rotation.y = 0;
    } else {
      for (const sx of [-w * 0.36, w * 0.36]) {
        for (const sy of [-h * 0.32, h * 0.32]) {
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.7), steelMat);
          bracket.position.set(sx, sy, -0.6);
          rig.add(bracket);
        }
      }
      rig.position.set(b.x - b.width / 2 - 0.65, b.baseY + (spec.centerY ?? b.height * 0.55), b.z);
      rig.rotation.y = -Math.PI / 2;
    }

    group.add(rig);
    entries.push({
      anim,
      face: new THREE.Sphere(rig.position.clone(), Math.hypot(w, h) / 2 + 1),
      out: new THREE.Vector3(Math.sin(rig.rotation.y), 0, Math.cos(rig.rotation.y)),
      lastTickSec: -Infinity,
      phase: (i / Math.max(1, HARBOR_ASCII_BILLBOARDS.length)) * (1 / BOARD_FPS),
    });
  }

  return {
    group,
    screens,
    update: (elapsedSec, camera) => {
      const interval = 1 / BOARD_FPS;
      camera.updateMatrixWorld();
      const eye = seenFrom.setFromMatrixPosition(camera.matrixWorld);
      view.setFromProjectionMatrix(toView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const e of entries) {
        // too far off to follow, seen from behind, or out of the picture
        if (eye.distanceTo(e.face.center) > 220 || toEye.subVectors(eye, e.face.center).dot(e.out) < 0 || !view.intersectsSphere(e.face)) continue;
        // Stagger redraw gates across frames while passing true elapsedSec into anim.update()
        const since = elapsedSec - e.lastTickSec;
        if (since >= 0 && since < interval) continue;
        if (e.lastTickSec === -Infinity && e.phase > 0) {
          e.lastTickSec = elapsedSec - interval + e.phase;
          continue;
        }
        // keeps its own beat, so boards that come into view together don't all redraw on the same frames from then on
        e.lastTickSec = since < interval * 2 ? elapsedSec : elapsedSec - ((((elapsedSec - e.phase) % interval) + interval) % interval);
        e.anim.update(elapsedSec);
      }
    },
  };
}
