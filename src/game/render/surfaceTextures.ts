import * as THREE from 'three';

/**
 * Shared procedural tileable surface textures (256x256, RepeatWrapping, cached once at startup).
 *
 * Keeps draw-call count unchanged while breaking up flat plastic roads, sidewalks, and harbor water
 * with subtle period-authentic asphalt grain, weathered coastal concrete, and gentle wave sheen.
 */

export interface SurfaceMapPair {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface WaterMapPair {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const TEX_SIZE = 256;

let asphaltCache: SurfaceMapPair | null | undefined;
let concreteCache: SurfaceMapPair | null | undefined;
let waterCache: WaterMapPair | null | undefined;

function hash2i(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Smooth periodic value noise wrapping seamlessly across `[0, 1) x [0, 1)` for zero tiling seams. */
function periodicNoise(u: number, v: number, freq: number, seed: number): number {
  const x = ((u * freq) % freq + freq) % freq;
  const y = ((v * freq) % freq + freq) % freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) % freq;
  const y1 = (y0 + 1) % freq;
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2i(x0, y0, seed);
  const n10 = hash2i(x1, y0, seed);
  const n01 = hash2i(x0, y1, seed);
  const n11 = hash2i(x1, y1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function makeCanvasTexture(
  draw: (data: Uint8ClampedArray, size: number) => void,
  colorSpace: THREE.ColorSpace,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  draw(img.data, TEX_SIZE);
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Seamless charcoal asphalt with fine mineral aggregate, gentle wear patches, and faint tar seams. */
export function getAsphaltMaps(): SurfaceMapPair | null {
  if (typeof document === 'undefined') return null;
  if (asphaltCache !== undefined) return asphaltCache;

  const map = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const fine = (periodicNoise(u, v, 64, 11) - 0.5) * 16;
        const med = (periodicNoise(u, v, 16, 23) - 0.5) * 9;
        const broad = (periodicNoise(u, v, 4, 37) - 0.5) * 7;
        // Faint periodic tar crack / sealed seam line
        const seam = Math.abs(Math.sin((u + periodicNoise(u, v, 8, 53) * 0.08) * Math.PI * 2));
        const crack = seam < 0.02 && periodicNoise(u, v, 12, 71) > 0.62 ? -6 : 0;
        const speck = hash2i(x, y, 97) > 0.96 ? 12 : 0;
        const delta = fine + med + broad + crack + speck;
        const idx = (y * s + x) * 4;
        data[idx] = clampByte(54 + delta);
        data[idx + 1] = clampByte(56 + delta);
        data[idx + 2] = clampByte(62 + delta * 1.04);
        data[idx + 3] = 255;
      }
    }
  }, THREE.SRGBColorSpace);

  const roughnessMap = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const patch = periodicNoise(u, v, 6, 101);
        const grain = periodicNoise(u, v, 48, 131);
        const wear = Math.pow(Math.sin(u * Math.PI * 2), 2) * 14;
        const g = clampByte(216 + (patch - 0.5) * 28 + (grain - 0.5) * 16 - wear);
        const idx = (y * s + x) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = g;
        data[idx + 3] = 255;
      }
    }
  }, THREE.NoColorSpace);

  asphaltCache = { map, roughnessMap };
  return asphaltCache;
}

/** Neutral off-white coastal concrete/stucco (multiplies cleanly with material.color). */
export function getConcreteMaps(): SurfaceMapPair | null {
  if (typeof document === 'undefined') return null;
  if (concreteCache !== undefined) return concreteCache;

  const map = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const fine = (periodicNoise(u, v, 64, 211) - 0.5) * 14;
        const broad = (periodicNoise(u, v, 6, 227) - 0.5) * 12;
        const streak = (periodicNoise(u, v, 12, 239) - 0.5) * 6;
        const d = fine + broad + streak;
        const idx = (y * s + x) * 4;
        data[idx] = clampByte(238 + d);
        data[idx + 1] = clampByte(236 + d);
        data[idx + 2] = clampByte(229 + d * 0.95);
        data[idx + 3] = 255;
      }
    }
  }, THREE.SRGBColorSpace);

  const roughnessMap = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const broad = periodicNoise(u, v, 8, 251);
        const fine = periodicNoise(u, v, 48, 263);
        const g = clampByte(232 + (broad - 0.5) * 24 + (fine - 0.5) * 14);
        const idx = (y * s + x) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = g;
        data[idx + 3] = 255;
      }
    }
  }, THREE.NoColorSpace);

  concreteCache = { map, roughnessMap };
  return concreteCache;
}

/** Metres of ground one unit of UV covers in the two textures below: pass it to `applyWorldTopUVs`. */
export const GROUND_UV = 6;

let pavingCache: THREE.CanvasTexture | null | undefined;
let soilCache: THREE.CanvasTexture | null | undefined;

/** A seamless ground texture covering `metres` square, drawn over the shared concrete grain. */
function groundTexture(size: number, metres: number, draw: (g: CanvasRenderingContext2D, pxPerMetre: number, rand: () => number) => void): THREE.CanvasTexture | null {
  const grain = getConcreteMaps()?.map;
  if (!grain) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size, size);
  let n = 0;
  draw(g, size / metres, () => hash2i(n++, size, 419));
  g.globalCompositeOperation = 'multiply';
  for (let x = 0; x < size; x += TEX_SIZE) for (let y = 0; y < size; y += TEX_SIZE) g.drawImage(grain.image as HTMLCanvasElement, x, y);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.setScalar(GROUND_UV / metres);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A soft round mark, drawn again across each edge it crosses so the texture still tiles. */
function blot(g: CanvasRenderingContext2D, size: number, x: number, y: number, r: number, rgb: string, alpha: number): void {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    const [cx, cy] = [x + dx, y + dy];
    if (cx + r < 0 || cx - r > size || cy + r < 0 || cy - r > size) continue;
    const fade = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    fade.addColorStop(0, `rgba(${rgb},${alpha})`);
    fade.addColorStop(0.6, `rgba(${rgb},${alpha * 0.7})`);
    fade.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = fade;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
}

/** Poured concrete yard: 4 m slabs with joints, a few relaid ones, hairline cracks and oil stains. Multiplies the ground colour. */
export function getPavingMap(): THREE.CanvasTexture | null {
  if (pavingCache !== undefined) return pavingCache;
  const size = 1024;
  return (pavingCache = groundTexture(size, 24, (g, m, rand) => {
    const slab = size / 6;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const tone = rand() < 0.12 ? 206 : 232 + Math.floor(rand() * 23);
      g.fillStyle = `rgb(${tone},${tone},${tone - 3})`;
      g.fillRect(i * slab, j * slab, slab + 1, slab + 1);
    }
    for (let i = 0; i < 26; i++) blot(g, size, rand() * size, rand() * size, (0.5 + rand() * 1.6) * m, '70,62,54', 0.1 + rand() * 0.14);
    for (let i = 0; i < 9; i++) blot(g, size, rand() * size, rand() * size, (0.15 + rand() * 0.3) * m, '30,28,30', 0.35);
    // a dark joint with a worn, paler lip beside it
    for (let i = 0; i < 6; i++) {
      const at = Math.round(i * slab);
      g.fillStyle = 'rgba(255,255,250,0.5)';
      g.fillRect(at + 2, 0, 2, size);
      g.fillRect(0, at + 2, size, 2);
      g.fillStyle = 'rgba(62,58,54,0.62)';
      g.fillRect(at, 0, 2, size);
      g.fillRect(0, at, size, 2);
    }
    // cracks start at a joint and wander across one slab
    g.strokeStyle = 'rgba(58,54,50,0.6)';
    g.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) {
      const [sx, sy] = [Math.floor(rand() * 6) * slab, Math.floor(rand() * 6) * slab];
      let [x, y] = [sx + (0.2 + rand() * 0.6) * slab, sy + 2];
      g.beginPath();
      g.moveTo(x, y);
      while (y < sy + slab * (0.55 + rand() * 0.5) && y < sy + slab) {
        x = Math.max(sx, Math.min(sx + slab, x + (rand() - 0.5) * 26));
        y += 9 + rand() * 12;
        g.lineTo(x, Math.min(y, sy + slab));
      }
      g.stroke();
    }
  }));
}

/** Grass, earth and gravel: worn and thick patches with short flecks. Multiplies the ground colour. */
export function getSoilMap(): THREE.CanvasTexture | null {
  if (soilCache !== undefined) return soilCache;
  const size = 512;
  return (soilCache = groundTexture(size, 12, (g, m, rand) => {
    for (let i = 0; i < 34; i++) blot(g, size, rand() * size, rand() * size, (0.5 + rand() * 1.5) * m, rand() < 0.6 ? '86,82,58' : '120,104,76', 0.16 + rand() * 0.16);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.65 ? 'rgba(48,50,30,0.14)' : 'rgba(255,255,236,0.3)';
      g.fillRect(rand() * (size - 4), rand() * (size - 8), 1.5, 2 + rand() * 4);
    }
  }));
}

/** Seamless multi-wave harbor canal bump + roughness variation for crisp sun & skyline glints. */
export function getWaterMaps(): WaterMapPair | null {
  if (typeof document === 'undefined') return null;
  if (waterCache !== undefined) return waterCache;

  const waveHeight = (u: number, v: number): number => {
    const t = Math.PI * 2;
    return (
      Math.sin((u * 2 + v * 1) * t) * 0.34 +
      Math.cos((u * -3 + v * 2) * t + 1.1) * 0.24 +
      Math.sin((u * 5 + v * 4) * t + 2.4) * 0.16 +
      Math.cos((u * 7 - v * 6) * t + 0.7) * 0.10 +
      (periodicNoise(u, v, 16, 307) - 0.5) * 0.24
    );
  };

  const bumpMap = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const h = clampByte(128 + waveHeight(u, v) * 115);
        const idx = (y * s + x) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = h;
        data[idx + 3] = 255;
      }
    }
  }, THREE.NoColorSpace);

  const roughnessMap = makeCanvasTexture((data, s) => {
    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const crest = Math.max(-1, Math.min(1, waveHeight(u, v)));
        const r = clampByte(56 - crest * 28 + (periodicNoise(u, v, 12, 331) - 0.5) * 12);
        const idx = (y * s + x) * 4;
        data[idx] = data[idx + 1] = data[idx + 2] = Math.max(26, Math.min(86, r));
        data[idx + 3] = 255;
      }
    }
  }, THREE.NoColorSpace);

  waterCache = { bumpMap, roughnessMap };
  return waterCache;
}

/** Write seamless world-space XZ UVs so adjacent road, water, and sidewalk segments share identical texel scale. */
export function applyWorldTopUVs(geo: THREE.BufferGeometry, worldX: number, worldZ: number, tileSize: number): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos || tileSize <= 0) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + worldX) / tileSize;
    uvs[i * 2 + 1] = (pos.getZ(i) + worldZ) / tileSize;
  }
  const attr = new THREE.Float32BufferAttribute(uvs, 2);
  attr.needsUpdate = true;
  geo.setAttribute('uv', attr);
}
