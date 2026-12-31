import { curfewLight } from '../data/curfew';
import { lampLevel, TUNNEL_UNIFORMS } from './tunnelLight';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lampGlow as lampGlowU, setLamps } from './lampLight';
import { nearInstances } from './nearDetail';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { TRIM_UNIFORMS } from './farTrim';
import type { QualityPreset } from './graphicsQuality';
import type { CityConfig } from '../data/types';
import { streetLayout } from '../data/streetLayout';
import { CLEAR_LOOK, type WeatherLook } from './weatherLook';
import { goldenAmount, goldenSky, goldenU, SunShafts } from './goldenHour';

/**
 * Harbor Heat lighting engine — 1980s harbor town with a full day/night cycle.
 *
 * One 24 h clock (driven by the game's day timer) moves the sun, colours the sky, fog and
 * ambient light from keyframes (pastel morning, hard noon, golden hour, magenta sunset,
 * navy night), and fades every glowing thing (windows, sodium street lamps, storefront neon)
 * in at dusk. Post: height fog with sun in-scatter, bloom, warm film grade with grain.
 */

/** 1980s storefront-neon palette (pink, teal, sunset orange, butter yellow, violet, mint). */
export const PALETTE = {
  neon: [0xff5fa2, 0x2fe6d0, 0xff9a3c, 0xffd166, 0xa06bff, 0x7dffb0] as const,
  sodium: 0xffa040,
};

/** Light albedo grade: a touch of warmth and saturation; lighting does the rest. */
export function eraGrade(hex: number): number {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.12), hsl.l * 0.94);
  c.lerp(new THREE.Color(0xffe8cc), 0.05);
  return c.getHex();
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}


/* ---------------- glow registry: everything that should light up at night ---------------- */

type Glowable = { emissiveIntensity?: number; opacity?: number };
const glowRegistry: { target: Glowable; key: 'emissiveIntensity' | 'opacity'; day: number; night: number }[] = [];
const glowSignatures = new WeakMap<object, string>();
const nightOnlyObjects: THREE.Object3D[] = [];
/**
 * How a material's glow changes over the day ('' if it never changes). Two materials look the same at every
 * hour only if their current values and this signature both match; the static batcher keys on it.
 */
export function nightGlowSignature(target: object): string {
  return glowSignatures.get(target) ?? '';
}
/** Every day/night track of a material */
export const nightGlowOf = (target: object): readonly { key: string; day: number; night: number }[] =>
  glowSignatures.has(target) ? glowRegistry.filter((g) => g.target === target) : [];
/** Register a material so its glow follows the day/night cycle. */
export function glowsAtNight<T extends Glowable>(target: T, key: 'emissiveIntensity' | 'opacity', day: number, night: number): T {
  glowRegistry.push({ target, key, day, night });
  glowSignatures.set(target, `${glowSignatures.get(target) ?? ''}${key}:${day}>${night};`);
  target[key] = day;
  return target;
}
/** Copy all day/night glow tracks from `source` onto a cloned material `target`. */
export function copyNightGlow<T extends Glowable>(source: object, target: T): T {
  for (const entry of glowRegistry) {
    if (entry.target === source) {
      glowsAtNight(target, entry.key, entry.day, entry.night);
    }
  }
  return target;
}
/** Copy day/night glow tracks scaling `emissiveIntensity` tracks by `scale` (rounded to 0.05 buckets). */
export function copyNightGlowScaled<T extends Glowable>(source: object, target: T, scale: number): T {
  for (const entry of glowRegistry) {
    if (entry.target !== source) continue;
    const day = entry.key === 'emissiveIntensity' ? Math.round(entry.day * scale * 20) / 20 : entry.day;
    const night = entry.key === 'emissiveIntensity' ? Math.round(entry.night * scale * 20) / 20 : entry.night;
    glowsAtNight(target, entry.key, day, night);
  }
  return target;
}
/** Quantized signature string for a scaled `emissiveIntensity` glow track ('' if none). */
export function scaledNightGlowSignature(target: object, scale: number): string {
  let sig = '';
  for (const entry of glowRegistry) {
    if (entry.target !== target) continue;
    const day = entry.key === 'emissiveIntensity' ? Math.round(entry.day * scale * 20) / 20 : entry.day;
    const night = entry.key === 'emissiveIntensity' ? Math.round(entry.night * scale * 20) / 20 : entry.night;
    sig += `${entry.key}:${day}>${night};`;
  }
  return sig;
}

/* ---------------- facades ---------------- */

let windowTex: THREE.CanvasTexture | null = null;
let facadeTex: THREE.CanvasTexture | null = null;
let facadeRoughTex: THREE.CanvasTexture | null = null;
const N = 8;
const CS = 32;
function windowRect(cx: number, cy: number): [number, number, number, number] {
  return [cx * CS + 5, cy * CS + 6, CS - 12, CS - 14];
}

/** Night emissive window grid: warm tungsten/sodium with the odd TV-blue and neon-pink room. */
export function getWindowTexture(): THREE.CanvasTexture {
  if (windowTex) return windowTex;
  const c = document.createElement('canvas');
  c.width = N * CS;
  c.height = N * CS;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  const pal: [number[], number][] = [
    [[255, 176, 90], 0.42], [[255, 220, 160], 0.3], [[140, 190, 255], 0.14], [[255, 110, 180], 0.08], [[120, 255, 210], 0.06],
  ];
  const pick = (r: number) => {
    let acc = 0;
    for (const [col, w] of pal) { acc += w; if (r <= acc) return col; }
    return pal[0][0];
  };
  for (let cy = 0; cy < N; cy++) {
    for (let cx = 0; cx < N; cx++) {
      const r = hash(cx * 7 + cy * 13 + 1);
      if (r < 0.45) continue;
      const col = pick(hash(cx * 3.3 + cy * 5.1 + 9));
      const bright = 0.3 + 0.7 * Math.pow(hash(cx * 11 + cy * 17 + 4), 1.6);
      const [x, y, w, h] = windowRect(cx, cy);
      g.fillStyle = `rgb(${(col[0] * bright) | 0},${(col[1] * bright) | 0},${(col[2] * bright) | 0})`;
      g.fillRect(x, y, w, h);
      if (r > 0.9) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x, y + h * 0.55, w, h * 0.45); } // half-drawn blind
    }
  }
  windowTex = finishTex(c);
  return windowTex;
}

/** Daytime facade albedo: stucco plaster grain, slab cornices, recessed sky-reflected glass windows, sills. */
export function getFacadeTexture(): THREE.CanvasTexture {
  if (facadeTex) return facadeTex;
  const c = document.createElement('canvas');
  c.width = N * CS;
  c.height = N * CS;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2ede3';
  g.fillRect(0, 0, c.width, c.height);
  // Subtle stucco micro-grain on the plaster surround
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const n = (hash(x * 13.7 + y * 29.3 + 5.1) - 0.5) * 12;
      const idx = (y * c.width + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] + n));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] + n));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] + n * 0.92));
    }
  }
  g.putImageData(img, 0, 0);
  for (let cy = 0; cy < N; cy++) {
    // crisp horizontal floor-band shadow + top catch-light
    g.fillStyle = 'rgba(75,65,58,0.28)';
    g.fillRect(0, cy * CS + CS - 4, c.width, 3);
    g.fillStyle = 'rgba(255,252,245,0.40)';
    g.fillRect(0, cy * CS + CS - 1, c.width, 1);
    for (let cx = 0; cx < N; cx++) {
      const [x, y, w, h] = windowRect(cx, cy);
      g.fillStyle = '#d2c9ba'; // frame
      g.fillRect(x - 2, y - 2, w + 4, h + 4);
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#a8cee8');
      grad.addColorStop(0.55, '#547594');
      grad.addColorStop(1, '#25364a');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
      // 2 px dark interior reveal shadow along top & left of recessed pane
      g.fillStyle = 'rgba(15,20,28,0.48)';
      g.fillRect(x, y, w, 2);
      g.fillRect(x, y, 2, h);
      // diagonal sky glint
      g.fillStyle = 'rgba(255,255,255,0.26)';
      g.fillRect(x + 2, y + 3, Math.max(2, w * 0.36), 2);
      g.fillRect(x + 4, y + 5, Math.max(2, w * 0.22), 2);
      // subtle mullion or half-drawn blind on select panes
      const r = hash(cx * 17 + cy * 31 + 3);
      if (r > 0.62) {
        g.fillStyle = 'rgba(210,204,190,0.45)';
        g.fillRect(x + Math.floor(w * 0.5), y, 1, h);
      } else if (r < 0.22) {
        g.fillStyle = 'rgba(220,210,192,0.42)';
        g.fillRect(x + 1, y + 1, w - 2, Math.floor(h * 0.38));
      }
      g.fillStyle = '#ebe3d4'; // bright sill
      g.fillRect(x - 3, y + h + 1, w + 6, 2);
      g.fillStyle = 'rgba(35,30,26,0.28)'; // under-sill shadow
      g.fillRect(x - 2, y + h + 3, w + 4, 2);
    }
  }
  facadeTex = finishTex(c);
  return facadeTex;
}

/** Facade roughness map: matte stucco plaster (~0.95), satin frame (~0.85), glossy glass panes (~0.11). */
export function getFacadeRoughnessTexture(): THREE.CanvasTexture {
  if (facadeRoughTex) return facadeRoughTex;
  const c = document.createElement('canvas');
  c.width = N * CS;
  c.height = N * CS;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgb(242,242,242)';
  g.fillRect(0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const n = (hash(x * 11.3 + y * 19.7 + 7.2) - 0.5) * 12;
      const v = Math.max(228, Math.min(252, Math.round(242 + n)));
      const idx = (y * c.width + x) * 4;
      img.data[idx] = img.data[idx + 1] = img.data[idx + 2] = v;
    }
  }
  g.putImageData(img, 0, 0);
  for (let cy = 0; cy < N; cy++) {
    for (let cx = 0; cx < N; cx++) {
      const [x, y, w, h] = windowRect(cx, cy);
      g.fillStyle = 'rgb(218,218,218)'; // frame & sill
      g.fillRect(x - 2, y - 2, w + 4, h + 6);
      g.fillStyle = 'rgb(28,28,28)'; // glossy glass pane
      g.fillRect(x, y, w, h);
    }
  }
  facadeRoughTex = finishTex(c, THREE.NoColorSpace);
  return facadeRoughTex;
}

function finishTex(c: HTMLCanvasElement, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = colorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

/** Rescale BoxGeometry UVs to world metres so the window tile repeats at a constant size. Works for 1+ height segments. */
export function applyWindowUVs(geo: THREE.BoxGeometry, w: number, h: number, d: number): void {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const normal = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = normal.getX(i);
    const ny = normal.getY(i);
    const nz = normal.getZ(i);
    if (Math.abs(ny) > 0.5) {
      uv.setXY(i, 0.01, 0.01);
    } else if (Math.abs(nx) > 0.5) {
      const f = nx > 0 ? 0 : 1;
      uv.setXY(i, (uv.getX(i) * d) / 24 + f * 0.37, (uv.getY(i) * h) / 28);
    } else {
      const f = nz > 0 ? 4 : 5;
      uv.setXY(i, (uv.getX(i) * w) / 24 + f * 0.37, (uv.getY(i) * h) / 28);
    }
  }
  uv.needsUpdate = true;
}

const sharedWindowMats = new Map<number, THREE.MeshStandardMaterial>();
/** Shared vertex-colored facade material so all city towers batch together instead of 1 draw call per color. */
export function getSharedWindowMaterial(glow = 1.25): THREE.MeshStandardMaterial {
  const hit = sharedWindowMats.get(glow);
  if (hit) return hit;
  const roughMap = typeof document !== 'undefined' ? getFacadeRoughnessTexture() : null;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: typeof document !== 'undefined' ? getFacadeTexture() : null,
    roughness: roughMap ? 1.0 : 0.82,
    roughnessMap: roughMap,
    metalness: 0.10,
    emissive: 0xffffff,
    emissiveMap: typeof document !== 'undefined' ? getWindowTexture() : null,
    flatShading: true,
  });
  glowsAtNight(m, 'emissiveIntensity', 0.0, glow);
  sharedWindowMats.set(glow, m);
  return m;
}

export function createWindowMaterial(baseColor: number, glow = 1.5): THREE.MeshStandardMaterial {
  const roughMap = typeof document !== 'undefined' ? getFacadeRoughnessTexture() : null;
  const m = new THREE.MeshStandardMaterial({
    color: eraGrade(baseColor),
    map: typeof document !== 'undefined' ? getFacadeTexture() : null,
    roughness: roughMap ? 1.0 : 0.82,
    roughnessMap: roughMap,
    metalness: 0.10,
    emissive: 0xffffff,
    emissiveMap: typeof document !== 'undefined' ? getWindowTexture() : null,
    flatShading: true,
  });
  return glowsAtNight(m, 'emissiveIntensity', 0.0, glow);
}

/** Neon tube: a lit-but-dim coloured tube by day, full glow at night. */
export function neonMaterial(color: number, intensity = 2.4): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), emissive: color, flatShading: true, roughness: 0.4 });
  return glowsAtNight(m, 'emissiveIntensity', intensity * 0.18, intensity);
}

const signCache = new Map<string, THREE.CanvasTexture>();
const signFont = (px: number) => `bold ${px}px Impact, "Arial Black", sans-serif`;
/** The whole name on one line or two, whichever lets the letters be bigger on the 512x128 board. */
function fitSignLabel(g: CanvasRenderingContext2D, label: string): { lines: string[]; px: number } {
  const words = label.split(/\s+/);
  const layouts = [[label], ...words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])];
  g.font = signFont(64);
  let best = { lines: [label], px: 0 };
  for (const lines of layouts) {
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const px = Math.floor(Math.min(lines.length === 1 ? 64 : 46, (64 * 464) / widest));
    if (px > best.px) best = { lines, px };
  }
  return best;
}

/** Glowing neon text sign texture (black bg; use as emissiveMap). */
export function createNeonSignTexture(text: string, colorHex: number): THREE.CanvasTexture {
  const key = `${text}|${colorHex}`;
  const hit = signCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  // drawn at twice the size it is laid out at: the biggest boards are 14 m wide
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 128);
  const col = '#' + colorHex.toString(16).padStart(6, '0');
  const { lines, px } = fitSignLabel(g, text.toUpperCase());
  g.font = signFont(px);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const drawLabel = () => lines.forEach((l, i) => g.fillText(l, 256, 67 + (i - (lines.length - 1) / 2) * (px + 4)));
  g.strokeStyle = col;
  g.lineWidth = 4;
  g.strokeRect(8, 8, 496, 112);
  g.shadowColor = col;
  g.shadowBlur = 8;
  g.fillStyle = col;
  drawLabel();
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.35;
  drawLabel();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; // signs are mostly read at an angle from the street
  signCache.set(key, t);
  return t;
}

let neonHaloMat: THREE.MeshBasicMaterial | null = null;
function getNeonHaloMaterial(): THREE.MeshBasicMaterial {
  if (!neonHaloMat) {
    neonHaloMat = new THREE.MeshBasicMaterial({
      map: radialTexture(),
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    glowsAtNight(neonHaloMat, 'opacity', 0, 0.5);
  }
  return neonHaloMat;
}

export function createNeonSign(text: string, colorHex: number, width: number): THREE.Mesh {
  const tex = createNeonSignTexture(text, colorHex);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1a1a22, emissive: 0xffffff, emissiveMap: tex });
  // Bright enough to read as lit, but near the night bloom threshold: any hotter and the letters smear into a white blob.
  glowsAtNight(mat, 'emissiveIntensity', 0.6, 1.45);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), mat);
  const haloGeo = new THREE.PlaneGeometry(width * 2.1, width * 0.95);
  const haloCol = new THREE.Color(colorHex).multiplyScalar(0.9);
  const rgb = new Float32Array(haloGeo.attributes.position.count * 3);
  for (let i = 0; i < rgb.length; i += 3) haloCol.toArray(rgb, i);
  haloGeo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  const halo = new THREE.Mesh(haloGeo, getNeonHaloMaterial());
  // Behind the board, so the glow spills onto the wall around it and the board stays dark behind the letters.
  halo.position.z = -0.06;
  halo.renderOrder = 3;
  sign.add(halo);
  return sign;
}

let radialTex: THREE.CanvasTexture | null = null;
/** Soft inverse-square style falloff blob (no hard edge). */
export function radialTexture(): THREE.CanvasTexture {
  if (radialTex) return radialTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  const edge = 1 / (1 + 16);
  for (let i = 0; i <= 20; i++) {
    const r = i / 20;
    const a = Math.max(0, (1 / (1 + r * r * 16) - edge) / (1 - edge)) * (1 - r * r * r);
    grad.addColorStop(r, `rgba(255,255,255,${a.toFixed(3)})`);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  radialTex = new THREE.CanvasTexture(c);
  return radialTex;
}

/* ---------------- sky ---------------- */

export interface SkyUniforms {
  zenith: { value: THREE.Color };
  horizon: { value: THREE.Color };
  fogCol: { value: THREE.Color };
  sunDir: { value: THREE.Vector3 };
  sunCol: { value: THREE.Color };
  night: { value: number };
  time: { value: number };
  cloudDetail: { value: number };
  golden: { value: number };
  /** Weather, 0..1 each (#864) */
  murk: { value: number };
  overcast: { value: number };
  flash: { value: number };
}

/** Procedural sky: gradient, big soft 1980s sun with retro bands near the horizon, sunlit clouds, stars and moon at night. */
export function createSkyDome(): THREE.Mesh {
  const uniforms: SkyUniforms = {
    zenith: { value: new THREE.Color(0x3d7fd8) },
    horizon: { value: new THREE.Color(0xbfe0ff) },
    fogCol: { value: new THREE.Color(0xc8d8e8) },
    sunDir: { value: new THREE.Vector3(0.3, 0.6, 0.5).normalize() },
    sunCol: { value: new THREE.Color(0xfff4e0) },
    night: { value: 0 },
    time: atmoTime,
    cloudDetail: { value: 1 },
    golden: goldenU,
    murk: { value: 0 },
    overcast: { value: 0 },
    flash: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 zenith, horizon, fogCol, sunDir, sunCol; uniform float night, time, cloudDetail, golden, murk, overcast, flash;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm3(vec2 p){ float a=.5, s=0.; for(int i=0;i<3;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s / 0.875; }
      float fbm2(vec2 p){ float a=.5, s=0.; for(int i=0;i<2;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.3); a*=.5; } return s / 0.75; }
      void main(){
        vec3 d = normalize(vDir);
        float t = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(horizon, zenith, pow(t, 0.45));
        float sd = max(dot(d, normalize(sunDir)), 0.0);
        float sunUp = smoothstep(-0.12, 0.05, sunDir.y);
        // warm scatter around the sun, strongest near the horizon (golden hour / sunset)
        col += sunCol * (pow(sd, 6.0) * 0.35 + pow(sd, 48.0) * 0.6) * sunUp * (0.6 + 0.8 * exp(-t * 4.0));
        // a low sun lights up the haze around it, and a gold band along the horizon
        col += sunCol * golden * (1.0 - smoothstep(0.2, 0.5, night)) * (pow(sd, 14.0) * 0.25 + pow(sd, 220.0) * 1.4 + pow(sd, 3.0) * exp(-t * 9.0) * 0.45);
        // Roll the glow off below the bloom threshold: a sky that crosses it blooms with a visible edge. Only the disc may.
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col *= mix(1.0, pow(1.0 + pow(lum / 0.84, 4.0), -0.25), golden);
        // sunlit clouds drifting slowly
        vec2 cuv = d.xz / (d.y + 0.25) + vec2(time * 0.004, 0.0);
        float c = cloudDetail > 0.5 ? (fbm3(cuv * 0.8 + 3.0) * 0.68 + fbm2(cuv * 2.4 - 4.0) * 0.34) : fbm2(cuv * 0.85 + 3.0);
        float cloud = smoothstep(0.5, 0.82, c) * smoothstep(0.02, 0.22, d.y);
        vec3 cloudCol = mix(mix(zenith, vec3(1.0), 0.55), sunCol * 1.15 + vec3(0.12, 0.05, 0.12), pow(sd, 3.0) * sunUp);
        cloudCol = mix(cloudCol, vec3(0.06, 0.06, 0.12), night * 0.85);
        col = mix(col, cloudCol, cloud * 0.75);
        // the sun disc: big, soft, with retro horizontal cut-outs when it sits low
        float disc = smoothstep(mix(0.9975, 0.9971, golden), mix(0.9988, 0.9990, golden), sd); // hazier edge when low
        float low = smoothstep(0.25, 0.0, sunDir.y);
        float bands = step(0.45, fract((d.y - sunDir.y) * 140.0)) + step(0.0, d.y - sunDir.y + 0.004);
        disc *= mix(1.0, clamp(bands, 0.0, 1.0), low) * sunUp * (1.0 - cloud * 0.6);
        // golden: past the bloom threshold, so it glows but keeps its yellow and its bands
        col = mix(col, mix(sunCol * 2.6 + vec3(0.3, 0.15, 0.1), sunCol * 4.0 + vec3(0.6, 0.62, 0.1), golden * (1.0 - 0.7 * smoothstep(0.2, 0.5, night))), disc);
        // night: stars + moon
        vec2 sp = vec2(atan(d.z, d.x) * 140.0, d.y * 300.0);
        float star = step(0.994, h21(floor(sp))) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5));
        col += vec3(0.85, 0.9, 1.0) * star * 1.6 * smoothstep(0.1, 0.4, d.y) * night * (1.0 - cloud) * (1.0 - golden);
        vec3 moonDir = normalize(vec3(-0.45, 0.5, -0.74));
        float md = dot(d, moonDir);
        col += vec3(0.85, 0.9, 1.0) * smoothstep(0.9988, 0.9993, md) * 2.0 * night;
        col += vec3(0.25, 0.3, 0.55) * pow(max(md, 0.0), 60.0) * 0.6 * night;
        // weather: a storm draws a dark lid over everything, fog swallows it
        vec3 lid = fogCol * (0.5 + 0.55 * c) * (1.0 + 0.35 * exp(-t * 5.0));
        col = mix(col, lid + flash * vec3(0.55, 0.6, 0.8) * (0.35 + c), overcast * 0.96);
        col = mix(col, fogCol * (1.0 + 0.12 * t), murk * (1.0 - 0.12 * smoothstep(0.4, 1.0, t)));
        // melt into the fog at the horizon line
        vec3 rim = fogCol + sunCol * (pow(sd, 8.0) * sunUp * 0.55 + pow(sd, 2.0) * 0.12 * (1.0 - smoothstep(0.2, 0.5, night))) * golden; // the same glow the haze over the city gets
        col = mix(rim, col, smoothstep(-0.02, 0.06, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.userData.sky = uniforms;
  return m;
}

/** Faded concrete, brick, sandstone, sea green and glass blue for the far towers; roof tin and stucco for the sheds */
const FAR_TOWERS = [0xb8b0a8, 0xa98f7c, 0xc9b896, 0x8f9da3, 0xb58877, 0xa3a88f, 0xd0c3b0, 0x8a94a8];
const FAR_SHEDS = [0x9c8f80, 0xb7a58a, 0x7f8c8d, 0xa87860, 0xc4b79f, 0x6f7f78];

/** Ring of distant skyline blocks beyond the bay, swallowed by haze for depth. */
export function createDistantSkyline(city: CityConfig): THREE.Group {
  const g = new THREE.Group();
  const sharedMat = getSharedWindowMaterial(1.1);
  const paintGeo = (geo: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(eraGrade(hex));
    const rgb = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  };
  const windowed: THREE.BufferGeometry[] = [], plain: THREE.BufferGeometry[] = [], beacons: THREE.BufferGeometry[] = [];
  const far = (a: number) => city.northSkyline && Math.sin(a) < -0.22; // the north has its own towers
  // along the edge of the square world, not on an oval: the far ground starts there, and an oval's corners stand in the sea
  const reach = (a: number) => 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  const n = 90;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(i) * 0.05;
    if (far(a)) continue;
    const rx = city.worldHalfX + 86 + hash(i + 50) * 110;
    const rz = city.worldHalfZ + 86 + hash(i + 90) * 110;
    const w = 18 + hash(i + 3) * 26;
    const d = 18 + hash(i + 7) * 26;
    const h = 20 + hash(i + 11) * 80 * (0.4 + 0.6 * hash(i + 17));
    const spot = new THREE.Matrix4().makeRotationY(hash(i + 23) * 3).setPosition(Math.cos(a) * reach(a) * rx, -4, Math.sin(a) * reach(a) * rz);
    const color = FAR_TOWERS[Math.floor(hash(i + 31) * FAR_TOWERS.length)];
    const trim = new THREE.Color(color).multiplyScalar(0.72).getHex();
    const style = Math.floor(hash(i + 37) * 3); // small windows, broad ones, tall ones
    const put = (list: THREE.BufferGeometry[], geo: THREE.BufferGeometry, x: number, y: number, z: number, hex: number) => {
      paintGeo(geo, hex);
      list.push(geo.translate(x, y, z).applyMatrix4(spot));
    };
    const block = (bw: number, bh: number, bd: number, y: number, x = 0, z = 0) => {
      const geo = new THREE.BoxGeometry(bw, bh, bd);
      applyWindowUVs(geo, bw * (style === 1 ? 0.45 : 1), bh * (style === 2 ? 0.55 : 1), bd * (style === 1 ? 0.45 : 1));
      put(windowed, geo, x, y + bh / 2, z, color);
      put(plain, new THREE.BoxGeometry(bw + 0.9, 1.3, bd + 0.9), x, y + bh + 0.5, z, trim); // the parapet
    };
    // tall ones step back towards the top, some low ones have a wing
    let top = h, tw = w, td = d;
    if (h > 48) {
      const step = h * (0.5 + hash(i + 41) * 0.2);
      block(w, step, d, 0);
      tw = w * 0.72;
      td = d * 0.72;
      if (h > 72) {
        const second = step + (h - step) * 0.66;
        block(tw, second - step, td, step);
        tw *= 0.66;
        td *= 0.66;
        block(tw, h - second, td, second);
      } else block(tw, h - step, td, step);
    } else {
      block(w, h, d, 0);
      if (hash(i + 43) > 0.45) block(w * 0.7, h * 0.55, d * 0.8, 0, w * 0.75, d * 0.05);
    }
    top += 1.1;
    // lift house, air units, and a water tank or a mast
    put(plain, new THREE.BoxGeometry(tw * 0.34, 4, td * 0.3), -tw * 0.18, top + 2, td * 0.12, trim);
    put(plain, new THREE.BoxGeometry(tw * 0.2, 2, td * 0.2), tw * 0.2, top + 1, -td * 0.22, 0x8b8f92);
    if (h > 58) {
      const mast = 9 + hash(i + 47) * 13;
      put(plain, new THREE.CylinderGeometry(0.22, 0.6, mast, 5), tw * 0.05, top + mast / 2, 0, 0x6d6f73);
      put(beacons, new THREE.SphereGeometry(0.85, 6, 4), tw * 0.05, top + mast, 0, 0xffffff);
    } else if (hash(i + 53) > 0.4) {
      put(plain, new THREE.CylinderGeometry(2.2, 2.2, 4.2, 9), tw * 0.22, top + 4.6, td * 0.22, 0x7a5f4a);
      put(plain, new THREE.ConeGeometry(2.5, 1.6, 9), tw * 0.22, top + 7.5, td * 0.22, 0x5a4a3e);
      put(plain, new THREE.CylinderGeometry(1.5, 1.8, 2.6, 4), tw * 0.22, top + 1.2, td * 0.22, 0x4f4a45);
    }
  }
  // the shore in front of them: low sheds and clumps of trees, or the towers stand on an empty beach
  const low = 230;
  for (let i = 0; i < low; i++) {
    const a = (i / low) * Math.PI * 2 + hash(i + 200) * 0.02;
    if (far(a)) continue;
    const back = 34 + hash(i + 210) * 42;
    const x = Math.cos(a) * reach(a) * (city.worldHalfX + back), z = Math.sin(a) * reach(a) * (city.worldHalfZ + back);
    const spot = new THREE.Matrix4().makeRotationY(hash(i + 220) * 0.5 + (Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? Math.PI / 2 : 0)).setPosition(x, -0.4, z);
    if (hash(i + 230) < 0.42) {
      for (let k = 0; k < 3; k++) {
        const r = 2.6 + hash(i * 3 + k + 240) * 2.4;
        const crown = new THREE.IcosahedronGeometry(r, 0);
        const tree = mergeVertices(crown.scale(1, 0.85, 1)); // indexed, like the boxes it is merged with
        paintGeo(tree, [0x55683f, 0x62754a, 0x4a5c3c][k]);
        plain.push(tree.translate((k - 1) * 5, r * 0.8 + 0.8, hash(i + k + 250) * 5).applyMatrix4(spot));
      }
      continue;
    }
    const w = 12 + hash(i + 260) * 16, h = 4 + hash(i + 270) * 6, d = 9 + hash(i + 280) * 7;
    const color = FAR_SHEDS[Math.floor(hash(i + 290) * FAR_SHEDS.length)];
    const walls = new THREE.BoxGeometry(w, h, d);
    paintGeo(walls, color);
    plain.push(walls.translate(0, h / 2, 0).applyMatrix4(spot));
    const roof = new THREE.CylinderGeometry(0.02, 1, 2.6, 4, 1); // a four-sided cone, stretched into a hipped roof
    paintGeo(roof, new THREE.Color(color).multiplyScalar(0.6).getHex());
    plain.push(roof.rotateY(Math.PI / 4).scale(w * 0.74, 1, d * 0.74).translate(0, h + 1.3, 0).applyMatrix4(spot));
  }
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x5a1a16, emissive: 0xff3b2f, vertexColors: true });
  glowsAtNight(beaconMat, 'emissiveIntensity', 0, 3);
  for (const [list, mat] of [[windowed, sharedMat], [plain, farMat], [beacons, beaconMat]] as const) {
    const merged = list.length ? mergeGeometries(list) : null;
    if (merged) g.add(new THREE.Mesh(merged, mat));
  }
  for (const tower of city.northSkyline ?? []) {
    const geometry = new THREE.BoxGeometry(tower.width, tower.height, tower.depth);
    if (!tower.windowless) {
      applyWindowUVs(geometry, tower.width, tower.height, tower.depth);
      paintGeo(geometry, tower.color);
    }
    const material = tower.windowless
      ? new THREE.MeshStandardMaterial({ color: eraGrade(tower.color), roughness: 0.9 })
      : sharedMat;
    const body = new THREE.Mesh(geometry, material);
    body.position.set(tower.x, tower.height / 2 - 0.35, tower.z);
    g.add(body);
    if (tower.capHeight) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(tower.width * 0.67, tower.capHeight, tower.depth * 0.72),
        new THREE.MeshStandardMaterial({ color: eraGrade(tower.color), roughness: 0.82 }),
      );
      cap.position.set(tower.x, tower.height + tower.capHeight / 2 - 0.35, tower.z);
      g.add(cap);
    }
  }
  // Ground apron under the ring: the play area's ground slabs end ~20 m past the world edge, so without it the
  // skyline floated on bare sky from any raised viewpoint (rooftops, garage deck, ramp jumps). Four slabs frame
  // the play area (never overlapping its ground or the canal) and run out past the farthest tower; they sit a
  // little below street level so the seam is out of sight, and the haze swallows their far edge.
  const innerX = city.worldHalfX + 20;
  const innerZ = city.worldHalfZ + 20;
  const outer = Math.max(city.worldHalfX, city.worldHalfZ) + 320;
  const apronMat = new THREE.MeshStandardMaterial({ color: eraGrade(0xa39f94), roughness: 0.96, metalness: 0.02, flatShading: true });
  const apronY = -0.35;
  const slab = (x0: number, x1: number, z0: number, z1: number) => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.5, z1 - z0), apronMat);
    s.position.set((x0 + x1) * 0.5, apronY - 0.25, (z0 + z1) * 0.5);
    s.receiveShadow = true;
    g.add(s);
  };
  slab(-outer, outer, -outer, -innerZ); // north
  slab(-outer, outer, innerZ, outer); // south
  slab(-outer, -innerX, -innerZ, innerZ); // west
  slab(innerX, outer, -innerZ, innerZ); // east
  return g;
}

/* ---------------- street lighting ---------------- */

/** Draws the city's own solid surfaces before everything that moves, so the lamps' light on the ground fits in between */
export function drawCityFirst(root: THREE.Object3D): void {
  root.traverse((o) => {
    const { isMesh, material } = o as THREE.Mesh;
    if (isMesh && o.renderOrder === 0 && !(Array.isArray(material) ? material : [material]).some((m) => m.transparent)) o.renderOrder = -1;
  });
}

export interface StreetLighting {
  group: THREE.Group;
  /** Pose one lamp (by prop id) with this world matrix of its base; `lit` false puts its pool and cone out */
  setLampPose(id: string, world: THREE.Matrix4, lit: boolean): void;
}

/** Sodium-vapour street lamps: dark by day, warm pools and soft cones after dusk. */
export function createStreetLighting(city: CityConfig, shape?: (model: string) => { geometry: THREE.BufferGeometry; material: THREE.Material } | undefined): StreetLighting {
  const group = new THREE.Group();
  // lamp positions are prop-library 'street_lamp' instances from the shared street layout
  const lamps = streetLayout(city).props.filter((p) => p.asset === 'street_lamp');
  const n = lamps.length;
  const out = new Set<string>();
  setLamps(lamps);
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 7, 6);
  poleGeo.translate(0, 3.5, 0);
  // the Blender lamp (art/baku/street.js) is a post with both heads' housings, and the bowls under them, which glow
  const [post, bowls] = [shape?.('st_lamp'), shape?.('st_lamp_lens')];
  const poles = new THREE.InstancedMesh(post?.geometry ?? poleGeo, post?.material ?? new THREE.MeshStandardMaterial({ color: 0x5a5d63, roughness: 0.55, metalness: 0.6 }), n);
  const headMat = new THREE.MeshStandardMaterial({ color: bowls ? 0xcfc4a4 : 0x2a2a2a, emissive: PALETTE.sodium });
  glowsAtNight(headMat, 'emissiveIntensity', 0, 4);
  // a post is thinner than a pixel from here; its glow and light cone still show
  const placePole = nearInstances(poles, 260);
  const heads = new THREE.InstancedMesh(bowls?.geometry ?? new THREE.BoxGeometry(1.1, 0.25, 0.5), headMat, n);
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture(), color: PALETTE.sodium, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  glowsAtNight(poolMat, 'opacity', 0, 0.42);
  // the pools lie over the 8 cm sidewalks as well as the road: lift them above the kerb tops and bias the
  // depth test so they never sink under the paving or z-fight at distance
  poolMat.polygonOffset = true;
  poolMat.polygonOffsetFactor = -4;
  poolMat.polygonOffsetUnits = -8;
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, n);
  const cones = createLampCones(n);
  const mtx = new THREE.Matrix4();
  const col = new THREE.Color(PALETTE.sodium);
  lamps.forEach((l, i) => {
    mtx.makeTranslation(l.x, 0, l.z);
    placePole(i, mtx);
    mtx.makeTranslation(l.x, 7.1, l.z);
    heads.setMatrixAt(i, mtx);
    mtx.makeScale(26, 1, 26).setPosition(l.x, 0.12, l.z);
    pools.setMatrixAt(i, mtx);
    mtx.makeTranslation(l.x, 0, l.z);
    cones.setMatrixAt(i, mtx);
    cones.setColorAt(i, col);
  });
  poles.castShadow = true;
  // not `transparent`, so it is drawn with the solid things: after the city (drawCityFirst) and before cars and people,
  // whose tyres and shoes would otherwise be lit over up to the height it floats at
  pools.renderOrder = -0.5;
  cones.renderOrder = 3;
  cones.frustumCulled = false;
  nightOnlyObjects.push(pools, cones);
  group.add(poles, heads, pools, cones);
  const index = new Map(lamps.map((l, i) => [l.id, i]));
  const headOffset = new THREE.Matrix4().makeTranslation(0, 7.1, 0);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  // a knocked-over lamp is dark: its lit head is swapped for an unlit one
  const deadHeads = new THREE.InstancedMesh(heads.geometry, new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6 }), n);
  for (let i = 0; i < n; i++) deadHeads.setMatrixAt(i, hidden);
  deadHeads.frustumCulled = false; // its bounds start as the hidden instances at the origin
  deadHeads.visible = false;
  group.add(deadHeads);
  return {
    group,
    setLampPose(id, world, lit) {
      const i = index.get(id);
      if (i === undefined) return;
      const l = lamps[i];
      if (lit === out.has(id)) {
        if (lit) out.delete(id); else out.add(id);
        setLamps(lamps.filter((o) => !out.has(o.id)));
      }
      deadHeads.visible = out.size > 0;
      placePole(i, world);
      mtx.copy(world).multiply(headOffset);
      heads.setMatrixAt(i, lit ? mtx : hidden);
      deadHeads.setMatrixAt(i, lit ? hidden : mtx);
      pools.setMatrixAt(i, lit ? mtx.makeScale(26, 1, 26).setPosition(l.x, 0.12, l.z) : hidden);
      cones.setMatrixAt(i, lit ? mtx.makeTranslation(l.x, 0, l.z) : hidden);
      for (const m of [heads, deadHeads, pools, cones]) m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Soft volumetric light cones hanging under each lamp head (additive, fades toward the ground and at the silhouette). */
function createLampCones(n: number): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(0.25, 4.2, 7, 14, 1, true);
  geo.translate(0, 3.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { lampGlow: lampGlowU },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vCol; varying float vY; varying float vFace;
      void main(){
        vY = position.y / 7.0;
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #else
          vCol = vec3(1.0);
        #endif
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        vFace = abs(dot(n, normalize(cameraPosition - wp.xyz)));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vY; varying float vFace; uniform float lampGlow;
      void main(){
        float a = pow(vY, 1.8) * pow(vFace, 2.2) * 0.2 * lampGlow;
        // Apply the fade at blend time so Low encodes the light before attenuation.
        gl_FragColor = vec4(vCol * 1.6, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.InstancedMesh(geo, mat, n);
}

/** Shared animation clock for shader-driven atmosphere elements (seconds). */
export const atmoTime = { value: 0 };

/* ---------------- post pipeline ---------------- */

export interface PostFx {
  render: () => void;
  setSize: (w: number, h: number) => void;
  /**
   * Adds a screen effect (e.g. speed blur) after bloom and before the film grade. Low quality has no passes: there, `overlay`
   * (if given) is blended over the finished picture while the effect is on.
   */
  addEffect: (pass: Pass, overlay?: THREE.Material) => void;
  setQuality: (preset: QualityPreset) => void;
  getSceneRenderTarget: () => THREE.WebGLRenderTarget | null;
  dispose: () => void;
}

const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Shared per-frame atmosphere state written by the time-of-day rig and read by the post passes. */
const fogColU = { value: new THREE.Color(0xc8d8e8) };
const sunDirU = { value: new THREE.Vector3(0.3, 0.6, 0.5).normalize() };
const sunColU = { value: new THREE.Color(0xfff4e0) };
export const nightU = { value: 0 };
const fogDensityU = { value: 1 };

/** Scene render into a depth target + exponential height fog with sun in-scatter and aerial perspective. */
class AtmospherePass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  private shafts: SunShafts;
  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, w: number, h: number) {
    super();
    // No MSAA here: a multisampled target with a depth texture fails to resolve on real D3D11/ANGLE GPUs
    // (the whole scene renders black), even though SwiftShader captures look fine.
    this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    this.target.depthTexture = new THREE.DepthTexture(w, h);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    this.shafts = new SunShafts(this.target.depthTexture);
    this.shafts.setSize(w, h);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        invProj: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() },
        fogCol: fogColU,
        sunDir: sunDirU,
        sunCol: sunColU,
        night: nightU,
        density: fogDensityU,
        golden: goldenU,
        tShafts: { value: this.shafts.target.texture },
        shafts: this.shafts.strength,
      },
      vertexShader: FS_VERT,
      defines: { HDR_MAX: '64.0' },
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tColor, tDepth, tShafts;
        uniform mat4 invProj, camWorld;
        uniform vec3 camPos, fogCol, sunDir, sunCol;
        uniform float night, density, golden, shafts;
        vec3 worldAt(vec2 uv, float d){
          vec4 v = invProj * vec4(uv*2.-1., d*2.-1., 1.); v /= v.w;
          return (camWorld * v).xyz;
        }
        // One NaN/Inf pixel in this half-float buffer (a highlight past the half-float range, a degenerate
        // normal) is smeared by the bloom mip chain into large black blocks for that frame: the black flash
        // players reported (#30). Scrub it here, before bloom. clamp() drops NaN on most GPUs; isnan/isinf
        // catch the rest.
        vec3 finite(vec3 c){
          if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
          return clamp(c, vec3(0.0), vec3(HDR_MAX));
        }
        // four taps, blur away the grain of the quarter-size buffer
        vec2 shaftAt(vec2 uv){
          vec2 o = 1.8 / vec2(textureSize(tShafts, 0));
          return 0.25 * (texture2D(tShafts, uv + o).rg + texture2D(tShafts, uv - o).rg
            + texture2D(tShafts, uv + vec2(o.x, -o.y)).rg + texture2D(tShafts, uv + vec2(-o.x, o.y)).rg);
        }
        void main(){
          vec4 seen = texture2D(tColor, vUv);
          vec3 col = finite(seen.rgb);
          float d = texture2D(tDepth, vUv).x;
          vec2 beam = shafts > 0.0 ? shaftAt(vUv) * shafts : vec2(0.0);
          vec3 shaft = sunCol * beam.x;
          if (d >= 0.999999) {
            // open sky brightens only as far as the bloom threshold; the shade between the beams does the rest
            float room = clamp(1.0 - dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
            gl_FragColor = vec4(finite(col * (1.0 - 0.6 * beam.y) + shaft * 0.8 * room), 1.0);
            return;
          }
          vec3 P = worldAt(vUv, d);
          vec3 ray = P - camPos;
          float rawDist = length(ray);
          float dist = min(rawDist, 1500.0);
          vec3 rd = rawDist > 1e-4 ? ray / rawDist : vec3(0.0, 0.0, -1.0);
          float a = 0.0032 * density, b = 0.03;
          float k = b * rd.y * dist;
          float integ = abs(b * rd.y) < 1e-4 ? dist : (1. - exp(-k)) / (b * rd.y);
          float od = a * exp(-b * camPos.y) * integ + 0.00045 * density * dist;
          // alpha: how much of this distance shows past the smoke in front of it (damageSmoke.ts), 1 everywhere else
          // haze scatters blue out of the light first, so under a low sun the distance turns gold
          vec3 f = (1. - exp(-od * mix(vec3(1.0), vec3(0.85, 0.97, 1.2), golden))) * clamp(seen.a, 0.0, 1.0);
          float sunUp = smoothstep(-0.1, 0.08, sunDir.y);
          float scatter = pow(max(dot(rd, normalize(sunDir)), 0.0), 8.0) * sunUp;
          float broad = pow(max(dot(rd, normalize(sunDir)), 0.0), 2.0) * golden * (1.0 - smoothstep(0.2, 0.5, night));
          vec3 fogC = fogCol + sunCol * (scatter * 0.55 + broad * 0.12);
          col = mix(col, fogC, f) + shaft * (0.02 + 0.35 * f.r);
          gl_FragColor = vec4(finite(col), 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.mat);
  }
  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    this.shafts.setSize(w, h);
  }
  dispose(): void {
    this.shafts.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget): void {
    const cam = this.camera;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, cam);
    cam.updateMatrixWorld();
    const u = this.mat.uniforms;
    u.invProj.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld);
    u.camPos.value.setFromMatrixPosition(cam.matrixWorld);
    this.shafts.render(renderer, cam);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

/** Warm 1980s film grade: gentle tint, subtle saturation and soft vignette (no pre-FXAA chromatic split or grain). */
const GradeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, time: atmoTime, night: nightU },
  vertexShader: FS_VERT,
  fragmentShader: `
    varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time, night;
    void main(){
      vec2 uv = vUv;
      vec3 col = texture2D(tDiffuse, uv).rgb;
      float l = dot(col, vec3(.2126, .7152, .0722));
      vec3 shadowTint = mix(vec3(1.02, 0.98, 1.04), vec3(0.92, 0.9, 1.12), night);
      vec3 highTint = mix(vec3(1.06, 1.0, 0.9), vec3(1.08, 0.98, 0.92), night);
      col *= mix(shadowTint, highTint, smoothstep(0.05, 0.8, l));
      col = mix(vec3(l), col, 1.1);
      col += vec3(0.003, 0.002, 0.006) * (1.0 - smoothstep(0.0, 0.25, l)); // subtle lifted film blacks
      col += night * vec3(0.009, 0.01, 0.014) * (1.0 - smoothstep(0.0, 0.12, l));
      float v = 1.0 - smoothstep(0.4, 1.1, length((uv - 0.5) * vec2(1.0, 0.85)));
      col *= 0.78 + 0.22 * v;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/** HDR post pipeline: fog pass -> bloom (stronger at night) -> film grade -> tone-mapped output -> FXAA. */
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): PostFx {
  const size = renderer.getSize(new THREE.Vector2());
  const initPr = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(Math.max(1, Math.round(size.x * initPr)), Math.max(1, Math.round(size.y * initPr)), { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(initPr);
  const atmo = new AtmospherePass(scene, camera, Math.max(1, Math.round(size.x * initPr)), Math.max(1, Math.round(size.y * initPr)));
  composer.addPass(atmo);
  const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)), 0.35, 0.42, 0.9);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const CrispFXAAShader = {
    ...FXAAShader,
    fragmentShader: FXAAShader.fragmentShader
      .replace('float _ContrastThreshold = 0.0312;', 'float _ContrastThreshold = 0.0625;')
      .replace('float _RelativeThreshold = 0.063;', 'float _RelativeThreshold = 0.125;')
      .replace('float _SubpixelBlending = 1.0;', 'float _SubpixelBlending = 0.25;'),
  };
  const fxaa = new ShaderPass(CrispFXAAShader);
  composer.addPass(fxaa);

  const overlays: { pass: Pass; quad: FullScreenQuad }[] = [];
  let mode: QualityPreset['postFxMode'] = 'high';
  let bloomScale = 0.75;
  let viewW = Math.max(1, size.x);
  let viewH = Math.max(1, size.y);
  let last = performance.now();

  const resize = (w: number, h: number) => {
    viewW = Math.max(1, w);
    viewH = Math.max(1, h);
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr);
    composer.setSize(viewW, viewH);
    const rw = Math.max(1, Math.round(viewW * pr));
    const rh = Math.max(1, Math.round(viewH * pr));
    atmo.setSize(rw, rh);
    TRIM_UNIFORMS.trimView.value = rh;
    if (bloomScale > 0) {
      bloom.setSize(Math.max(1, Math.round(viewW * bloomScale)), Math.max(1, Math.round(viewH * bloomScale)));
    }
    fxaa.uniforms.resolution.value.set(1 / rw, 1 / rh);
  };
  const setQuality = (preset: QualityPreset) => {
    mode = preset.postFxMode;
    bloomScale = preset.bloomScale;
    grade.enabled = mode === 'high';
    bloom.enabled = mode !== 'direct';
    fxaa.enabled = mode !== 'direct';
    resize(viewW, viewH);
  };
  resize(viewW, viewH);
  return {
    render: () => {
      const now = performance.now();
      atmoTime.value += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (mode === 'direct') {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        const autoClear = renderer.autoClear;
        renderer.autoClear = false;
        for (const { pass, quad } of overlays) if (pass.enabled) quad.render(renderer);
        renderer.autoClear = autoClear;
        return;
      }
      bloom.strength = 0.16 + 0.10 * nightU.value + 0.3 * goldenU.value;
      bloom.threshold = 1.05 + 0.10 * nightU.value;
      composer.render();
    },
    setSize: resize,
    addEffect: (pass: Pass, overlay?: THREE.Material) => {
      composer.insertPass(pass, composer.passes.indexOf(grade));
      if (overlay) overlays.push({ pass, quad: new FullScreenQuad(overlay) });
    },
    setQuality,
    getSceneRenderTarget: () => (mode === 'direct' ? null : atmo.target),
    dispose: () => {
      atmo.target.depthTexture?.dispose();
      atmo.target.dispose();
      atmo.dispose();
      bloom.dispose();
      composer.renderTarget1.dispose();
      composer.renderTarget2.dispose();
    },
  };
}

/* ---------------- time of day ---------------- */

interface Key {
  h: number;
  zenith: number;
  horizon: number;
  fog: number;
  sun: number;
  sunI: number;
  hemiSky: number;
  hemiGround: number;
  hemiI: number;
  exposure: number;
  night: number;
  fogDensity: number;
}

// prettier-ignore
const KEYS: Key[] = [
  { h: 0,    zenith: 0x060a1e, horizon: 0x24204a, fog: 0x1a1a34, sun: 0x8aa6ff, sunI: 0.35, hemiSky: 0x3a4a8a, hemiGround: 0x1a1430, hemiI: 0.5,  exposure: 1.4,  night: 1,    fogDensity: 0.75 },
  { h: 4.8,  zenith: 0x0c1030, horizon: 0x40285a, fog: 0x2a2148, sun: 0x8aa6ff, sunI: 0.3,  hemiSky: 0x4a4a8a, hemiGround: 0x201838, hemiI: 0.5,  exposure: 1.4,  night: 0.95, fogDensity: 0.8 },
  { h: 6.3,  zenith: 0x40548f, horizon: 0xff9a78, fog: 0xd49a92, sun: 0xffa070, sunI: 1.3,  hemiSky: 0x9fb0dc, hemiGround: 0x5a4444, hemiI: 0.55, exposure: 1.4,  night: 0.3,  fogDensity: 0.9 },
  { h: 8,    zenith: 0x4f86d0, horizon: 0xffd2ae, fog: 0xdccbbb, sun: 0xffd6a8, sunI: 2.2,  hemiSky: 0xb0cdf2, hemiGround: 0x6b5a48, hemiI: 0.5,  exposure: 1.2,  night: 0,    fogDensity: 0.55 },
  { h: 12,   zenith: 0x3a7cd6, horizon: 0xc4e2ff, fog: 0xcbdcec, sun: 0xfff4e2, sunI: 3.2,  hemiSky: 0xbcd8ff, hemiGround: 0x7a6a58, hemiI: 0.5, exposure: 1.2,  night: 0,    fogDensity: 0.4 },
  { h: 16,   zenith: 0x4a80cc, horizon: 0xffdcb0, fog: 0xdccab4, sun: 0xffe0b4, sunI: 2.4,  hemiSky: 0xb6cbea, hemiGround: 0x75604a, hemiI: 0.5,  exposure: 1.2,  night: 0,    fogDensity: 0.45 },
  { h: 18,   zenith: 0x40489e, horizon: 0xff9244, fog: 0xde9650, sun: 0xff983c, sunI: 3.4,  hemiSky: 0xa99cc0, hemiGround: 0x7a5640, hemiI: 0.55, exposure: 1.18, night: 0.12, fogDensity: 0.5 },
  { h: 19.3, zenith: 0x2a2a6c, horizon: 0xff5f7a, fog: 0x9c5a8c, sun: 0xff5a3a, sunI: 0.8,  hemiSky: 0x7a6ab0, hemiGround: 0x4a3048, hemiI: 0.64, exposure: 1.16, night: 0.55, fogDensity: 0.65 },
  { h: 20.6, zenith: 0x121845, horizon: 0x6c3a86, fog: 0x3a2a5c, sun: 0x8aa6ff, sunI: 0.35, hemiSky: 0x4a4a8a, hemiGround: 0x201838, hemiI: 0.5,  exposure: 1.4,  night: 0.92, fogDensity: 0.7 },
];

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
function lerpHex(a: number, b: number, t: number, out: THREE.Color): THREE.Color {
  return out.copy(tmpA.setHex(a)).lerp(tmpB.setHex(b), t);
}

/** Sample the keyframe track at an hour in [0, 24). */
export function sampleHarborLighting(hour: number): Key & { t: number; a: Key; b: Key } {
  const h = ((hour % 24) + 24) % 24;
  let i = KEYS.length - 1;
  for (let k = 0; k < KEYS.length; k++) if (KEYS[k].h <= h) i = k;
  const a = KEYS[i];
  const b = KEYS[(i + 1) % KEYS.length];
  const span = ((b.h - a.h + 24) % 24) || 24;
  const t = (((h - a.h + 24) % 24) / span);
  const s = t * t * (3 - 2 * t);
  const n = (x: number, y: number) => x + (y - x) * s;
  return { ...a, t: s, a, b, sunI: n(a.sunI, b.sunI), hemiI: n(a.hemiI, b.hemiI), exposure: n(a.exposure, b.exposure), night: n(a.night, b.night), fogDensity: n(a.fogDensity, b.fogDensity) };
}

/** Sun direction for an hour: rises in the east (+X), arcs over the south (+Z), sets in the west; the moon stands in at night. */
export function sunDirection(hour: number, out = new THREE.Vector3()): THREE.Vector3 {
  const h = ((hour % 24) + 24) % 24;
  const a = ((h - 6) / 13.6) * Math.PI; // 06:00 sunrise .. ~19:36 sunset
  if (a > -0.15 && a < Math.PI + 0.15) return out.set(Math.cos(a), Math.sin(a) * 0.9, 0.55).normalize();
  return out.set(-0.45, 0.62, -0.64).normalize(); // moon
}

export interface TimeOfDayLighting {
  /** Set the clock (hours, 0-24) and the point the shadow frustum should follow. */
  update: (hour: number, focus: THREE.Vector3, cover?: number, weather?: WeatherLook) => void;
  applyQuality: (preset: QualityPreset) => void;
  sun: THREE.DirectionalLight;
}

export function createTimeOfDayLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer, sky: THREE.Mesh): TimeOfDayLighting {
  const skyU = sky.userData.sky as SkyUniforms;
  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x7a6a58, 0.65);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
  sun.castShadow = true;
  let shadowD = 95;
  let shadowMapSize = 2048;
  let fogDensityScale = 1;
  let isDirect = false;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 420;
  Object.assign(sun.shadow.camera, { left: -shadowD, right: shadowD, top: shadowD, bottom: -shadowD });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const fog = new THREE.FogExp2(0xcbdcec, 0.0009);
  scene.fog = fog;
  scene.background = new THREE.Color(0xcbdcec);
  const dir = new THREE.Vector3();
  const c = new THREE.Color();
  let texel = (2 * shadowD) / shadowMapSize;

  const watchBlue = new THREE.Color(0x36329c);
  const nightMurk = new THREE.Color(0x55576c), overcastSky = new THREE.Color(0xb4bcc8), flashCol = new THREE.Color(0xc4d2ff);
  const lampSky = new THREE.Color(0xffcf9a), lampGround = new THREE.Color(0x6b5138);
  let lastHour = Number.NaN;
  let lastCover = Number.NaN;
  let lastLit = Number.NaN;
  let lastWeather = CLEAR_LOOK;
  let lastFx = Number.NaN;
  let lastFz = Number.NaN;
  let dirtyQuality = true;
  /** `cover` 0..1: how far under the street the camera is (#643). Down there the tunnel's lamps light people and cars, day and night. */
  const update = (hour: number, focus: THREE.Vector3, cover = 0, weather = CLEAR_LOOK) => {
    const lit = cover > 0 ? lampLevel(focus.x, focus.z) : 0;
    // snap the shadow frustum to texels so shadows do not shimmer while moving
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    const lightChanged =
      dirtyQuality ||
      !Number.isFinite(lastHour) ||
      Math.abs(hour - lastHour) >= 1e-4 ||
      Math.abs(cover - lastCover) >= 1e-3 ||
      weather.fog !== lastWeather.fog || weather.storm !== lastWeather.storm || weather.flash !== lastWeather.flash ||
      Math.abs(lit - lastLit) >= 1e-3;
    const focusMoved = fx !== lastFx || fz !== lastFz;
    if (!lightChanged && !focusMoved) return;
    if (focusMoved || lightChanged) {
      sunDirection(hour, dir);
      sun.target.position.set(fx, 0, fz);
      sun.position.set(fx + dir.x * 200, dir.y * 200, fz + dir.z * 200);
      lastFx = fx;
      lastFz = fz;
    }
    if (!lightChanged) return;
    dirtyQuality = false;
    lastHour = hour;
    lastCover = cover;
    lastWeather = weather;
    lastLit = lit;
    const k = sampleHarborLighting(hour);
    const { a, b, t } = k;
    sun.color.copy(lerpHex(a.sun, b.sun, t, c));
    sun.intensity = k.sunI * Math.min(1, Math.max(0.15, dir.y * 3));
    hemi.color.copy(lerpHex(a.hemiSky, b.hemiSky, t, c));
    hemi.groundColor.copy(lerpHex(a.hemiGround, b.hemiGround, t, c));
    hemi.intensity = k.hemiI * (isDirect ? 0.94 + 0.55 * k.night : 0.94);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.32, isDirect ? 0.08 : 0.02, k.night);
    renderer.toneMappingExposure = k.exposure;
    lerpHex(a.fog, b.fog, t, fog.color);
    const gloom = Math.max(weather.fog, weather.storm);
    if (gloom) {
      // no sun gets through: soft grey light, the air the colour of the cloud
      const grey = 0.2126 * fog.color.r + 0.7152 * fog.color.g + 0.0722 * fog.color.b;
      const day = 1 - k.night;
      c.setRGB(grey, grey * 1.02, grey * 1.06);
      if (weather.storm) c.multiplyScalar(0.7 - 0.47 * day);
      else c.lerp(nightMurk, k.night * 0.85).multiplyScalar(1 - 0.18 * day);
      fog.color.lerp(c, gloom);
      if (weather.flash) fog.color.lerp(flashCol, weather.flash * 0.35);
      sun.intensity *= 1 - (weather.fog ? 0.72 : 0.8) * gloom;
      hemi.color.lerp(overcastSky, 0.6 * gloom * day);
      hemi.intensity *= 1 + (weather.fog ? 0.15 : -0.35 * day) * gloom;
      if (weather.flash) {
        hemi.color.lerp(flashCol, weather.flash);
        hemi.intensity += 1.9 * weather.flash;
      }
    }
    fog.density = 0.0009 * k.fogDensity * fogDensityScale + 0.0085 * weather.fog + 0.0016 * weather.storm;
    skyU.murk.value = weather.fog;
    skyU.overcast.value = weather.storm;
    skyU.flash.value = weather.flash;
    (scene.background as THREE.Color).copy(fog.color);
    lerpHex(a.zenith, b.zenith, t, skyU.zenith.value);
    lerpHex(a.horizon, b.horizon, t, skyU.horizon.value);
    skyU.horizon.value.lerp(watchBlue, curfewLight(hour) * 0.4);
    skyU.fogCol.value.copy(fog.color);
    skyU.sunDir.value.copy(sunDirection(hour));
    skyU.sunCol.value.copy(sun.color);
    skyU.night.value = k.night;
    fogColU.value.copy(fog.color);
    sunDirU.value.copy(skyU.sunDir.value);
    sunColU.value.copy(sun.color);
    nightU.value = k.night;
    goldenU.value = goldenAmount(skyU.sunDir.value.y) * (1 - gloom);
    goldenSky.goldenZenith.value.copy(skyU.zenith.value);
    goldenSky.goldenHorizon.value.copy(skyU.horizon.value);
    goldenSky.goldenSunCol.value.copy(sun.color);
    goldenSky.goldenSunDir.value.copy(skyU.sunDir.value);
    fogDensityU.value = k.fogDensity + 4 * weather.fog + 1.2 * weather.storm;
    // what comes in at the tunnel mouths
    TUNNEL_UNIFORMS.tunnelDay.value.copy(hemi.color).lerp(sun.color, 0.35).multiplyScalar(hemi.intensity * 0.55 + sun.intensity * 0.12);
    if (cover > 0) {
      hemi.color.lerp(lampSky, cover);
      hemi.groundColor.lerp(lampGround, cover);
      hemi.intensity = THREE.MathUtils.lerp(hemi.intensity, 0.16 + 0.6 * Math.min(1, lit), cover);
      scene.environmentIntensity *= 1 - (0.94 - 0.2 * Math.min(1, lit)) * cover;
      fogDensityU.value *= 1 - 0.85 * cover;
    }
    // lamps switch on through dusk; everything else glows with the night factor
    const glow = Math.min(1, Math.max(0, (k.night - 0.08) / 0.5, gloom * 0.75)); // and in a gloomy day's weather
    lampGlowU.value = glow;
    const nightVisible = glow > 0.001;
    for (const obj of nightOnlyObjects) obj.visible = nightVisible;
    for (const g of glowRegistry) g.target[g.key] = g.day + (g.night - g.day) * glow;
  };
  const applyQuality = (preset: QualityPreset) => {
    skyU.cloudDetail.value = preset.skyCloudDetail;
    fogDensityScale = preset.fogDensityScale;
    isDirect = preset.postFxMode === 'direct';
    dirtyQuality = true;
    scene.fog = fog;
    shadowD = preset.shadowFrustumHalf;
    shadowMapSize = preset.shadowMapSize;
    texel = (2 * shadowD) / shadowMapSize;
    Object.assign(sun.shadow.camera, { left: -shadowD, right: shadowD, top: shadowD, bottom: -shadowD });
    sun.shadow.camera.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== shadowMapSize || sun.shadow.mapSize.y !== shadowMapSize) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
    }
    sun.shadow.bias = preset.shadowMapType === 'basic' ? -0.0004 : -0.0003;
    sun.shadow.normalBias = preset.shadowMapType === 'basic' ? 0.05 : 0.04;
    const targetType = preset.shadowMapType === 'basic' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    if (renderer.shadowMap.type !== targetType) {
      renderer.shadowMap.type = targetType;
      renderer.shadowMap.needsUpdate = true;
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (
            mat instanceof THREE.MeshStandardMaterial ||
            mat instanceof THREE.MeshPhongMaterial ||
            mat instanceof THREE.MeshLambertMaterial
          ) {
            mat.needsUpdate = true;
          }
        }
      });
    }
  };
  update(12, new THREE.Vector3());
  return { update, applyQuality, sun };
}
