import type * as THREE from 'three';

export type QualityPresetId = 'low' | 'medium' | 'high';

export interface QualityPreset {
  id: QualityPresetId;
  label: string;
  maxDpr: number;
  postFxMode: 'direct' | 'medium' | 'high';
  bloomScale: number;
  shadowMapSize: number;
  shadowMapType: 'basic' | 'pcf_soft';
  shadowFrustumHalf: number;
  pointLights: number;
  spotLights: number;
  skyCloudDetail: 0 | 1;
  fogDensityScale: number;
  drawDistance: number;
  interiorCullDistance: number;
}

export const QUALITY_PRESETS: Record<QualityPresetId, QualityPreset> = {
  low: {
    id: 'low',
    label: 'LOW',
    maxDpr: 1.0,
    postFxMode: 'direct',
    bloomScale: 0,
    shadowMapSize: 1024,
    shadowMapType: 'basic',
    shadowFrustumHalf: 70,
    pointLights: 6,
    spotLights: 0,
    skyCloudDetail: 0,
    fogDensityScale: 1.0,
    drawDistance: 900,
    interiorCullDistance: 65,
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    maxDpr: 1.25,
    postFxMode: 'medium',
    bloomScale: 0.5,
    shadowMapSize: 1024,
    shadowMapType: 'pcf_soft',
    shadowFrustumHalf: 85,
    pointLights: 8,
    spotLights: 1,
    skyCloudDetail: 1,
    fogDensityScale: 1.0,
    drawDistance: 1000,
    interiorCullDistance: 80,
  },
  high: {
    id: 'high',
    label: 'HIGH',
    maxDpr: 2.0,
    postFxMode: 'high',
    bloomScale: 0.75,
    shadowMapSize: 2048,
    shadowMapType: 'pcf_soft',
    shadowFrustumHalf: 95,
    pointLights: 12,
    spotLights: 2,
    skyCloudDetail: 1,
    fogDensityScale: 1.0,
    drawDistance: 1200,
    interiorCullDistance: 95,
  },
};

export const QUALITY_STORAGE_KEY = 'hh-graphics-quality';

export function parseQualityPreset(value: string | null | undefined): QualityPresetId | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'low') return 'low';
  if (normalized === 'med' || normalized === 'medium') return 'medium';
  if (normalized === 'high') return 'high';
  return null;
}

const LOW_GPU_RE =
  /swiftshader|llvmpipe|mesa offscreen|microsoft basic|intel.*(uhd|hd graphics)|uhd graphics|hd graphics|mali|adreno\s*[345]\d\d/i;
const MEDIUM_GPU_RE = /apple\s*m\d|iris|radeon\(tm\)\s*graphics|vega/i;
const HIGH_GPU_RE = /nvidia|geforce|rtx|gtx|quadro|radeon\s*(rx|pro|r[79])|intel.*arc\s*[ab]\d/i;

export function detectQualityFromRenderer(rendererString: string | null | undefined): QualityPresetId {
  if (!rendererString || !rendererString.trim()) return 'medium';
  if (LOW_GPU_RE.test(rendererString)) return 'low';
  if (MEDIUM_GPU_RE.test(rendererString)) return 'medium';
  if (HIGH_GPU_RE.test(rendererString)) return 'high';
  return 'medium';
}

export function resolveInitialQuality(opts: {
  query?: string | null;
  saved?: string | null;
  rendererString?: string | null;
  isAutomated?: boolean;
}): { id: QualityPresetId; source: 'query' | 'saved' | 'automated' | 'auto' } {
  const fromQuery = parseQualityPreset(opts.query);
  if (fromQuery) return { id: fromQuery, source: 'query' };
  const fromSaved = parseQualityPreset(opts.saved);
  if (fromSaved) return { id: fromSaved, source: 'saved' };
  if (opts.isAutomated) return { id: 'high', source: 'automated' };
  return { id: detectQualityFromRenderer(opts.rendererString), source: 'auto' };
}

export function getWebGLRendererString(renderer: THREE.WebGLRenderer): string | null {
  try {
    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const unmasked = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim()) return unmasked;
    }
    const basic = gl.getParameter(gl.RENDERER);
    return typeof basic === 'string' && basic.trim() ? basic : null;
  } catch {
    return null;
  }
}

export function loadSavedQuality(): QualityPresetId | null {
  try {
    return parseQualityPreset(globalThis.localStorage?.getItem(QUALITY_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveQuality(id: QualityPresetId): void {
  try {
    globalThis.localStorage?.setItem(QUALITY_STORAGE_KEY, id);
  } catch {
    // Ignore storage failures (private browsing / restricted iframes).
  }
}
