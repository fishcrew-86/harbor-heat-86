import * as THREE from 'three';
import { describeSurface } from './surfaceHints';
import { BELOW, TUNNEL_GLSL, TUNNEL_UNIFORMS } from './tunnelLight';

/**
 * Street-lamp light on the things standing under it. The pools on the ground are painted on, so on their own they leave
 * people, trees and hydrants black in the middle of a lit pavement. This keeps one small top-down map of how much
 * lamplight reaches each spot, and materials that opt in read it once per pixel: no real lights, no extra draws.
 */

/** 0 by day, 1 once the lamps are fully lit */
export const lampGlow = { value: 0 };

/** How far a street lamp's light reaches, the same as its painted pool */
const REACH = 13;
/** Metres per texel: the light is soft, so coarse is enough */
const TEXEL = 2;
const map = { value: new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat) };
/** World x and z of the map's corner, and one over its size */
const frame = { value: new THREE.Vector4(0, 0, 1, 1) };
map.value.needsUpdate = true;

/** How much lamplight falls at a distance from one lamp, 0 to 1 */
export const lampFalloff = (distance: number): number => {
  const t = Math.max(0, 1 - (distance / REACH) ** 2);
  return t * t;
};

/** `k`: how bright, for small lamps that hang close together */
type Spot = { x: number; z: number; k?: number };
let street: readonly Spot[] = [];
const sites = new Map<string, readonly Spot[]>();
/** Floodlights that never fall over, lit along with the street lamps */
export function setSiteLamps(site: string, lamps: readonly Spot[]): void {
  sites.set(site, lamps);
  setLamps(street);
}
/** Draws the map again: at the start, and when a lamp is knocked down or put back */
export function setLamps(streetLamps: readonly Spot[]): void {
  street = streetLamps;
  const lamps = [...street, ...[...sites.values()].flat()];
  if (!lamps.length) return;
  const x0 = Math.min(...lamps.map((l) => l.x)) - REACH - TEXEL, z0 = Math.min(...lamps.map((l) => l.z)) - REACH - TEXEL;
  const w = Math.ceil((Math.max(...lamps.map((l) => l.x)) + REACH + TEXEL - x0) / TEXEL);
  const h = Math.ceil((Math.max(...lamps.map((l) => l.z)) + REACH + TEXEL - z0) / TEXEL);
  const light = new Float32Array(w * h);
  const r = Math.ceil(REACH / TEXEL);
  for (const l of lamps) {
    const ci = Math.floor((l.x - x0) / TEXEL), cj = Math.floor((l.z - z0) / TEXEL);
    for (let j = Math.max(0, cj - r); j <= Math.min(h - 1, cj + r); j++) {
      for (let i = Math.max(0, ci - r); i <= Math.min(w - 1, ci + r); i++) {
        light[j * w + i] += (l.k ?? 1) * lampFalloff(Math.hypot(x0 + (i + 0.5) * TEXEL - l.x, z0 + (j + 0.5) * TEXEL - l.z));
      }
    }
  }
  map.value.dispose();
  // one byte a texel, in rows that need not be a multiple of four
  const texture = new THREE.DataTexture(Uint8Array.from(light, (v) => Math.round(Math.min(1, v) * 255)), w, h, THREE.RedFormat);
  texture.unpackAlignment = 1;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  map.value = texture;
  frame.value.set(x0, z0, 1 / (w * TEXEL), 1 / (h * TEXEL));
}

export const LAMP_UNIFORMS = { lampMap: map, lampFrame: frame, lampGlow };
/** The shader that adds the lamps' light to a surface's own. `strength` is a number or a shader value */
export const LAMP_FRAGMENT = (strength: string): string => /* glsl */ `	if (lampGlow > 0.0) {
		float lampFall = texture2D(lampMap, (vLampAt.xz - lampFrame.xy) * lampFrame.zw).r * (1.0 - smoothstep(6.0, 9.0, vLampAt.y));
		float lampUp = 0.6 + 0.4 * inverseTransformDirection(normal, viewMatrix).y;
		totalEmissiveRadiance += diffuseColor.rgb * (vec3(1.0, 0.6, 0.26) * lampFall * lampUp * ${strength} + vec3(0.05, 0.055, 0.09)) * lampGlow;
	}`;

/** Makes a standard material catch the street lamps. Keeps any shader change the material already has. */
export function catchesLamps<T extends THREE.MeshStandardMaterial>(material: T, strength = 0.9): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|lamps${strength}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, LAMP_UNIFORMS, TUNNEL_UNIFORMS);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampAt;')
      .replace('#include <project_vertex>', `#include <project_vertex>
	vec4 lampAt = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
		lampAt = instanceMatrix * lampAt;
	#endif
	#ifdef USE_BATCHING
		lampAt = batchingMatrix * lampAt;
	#endif
	vLampAt = (modelMatrix * lampAt).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLampAt;
uniform sampler2D lampMap;
uniform vec4 lampFrame;
uniform float lampGlow;
${TUNNEL_GLSL}`)
      // the heads hang at 7 m: faces turned up to them catch most, and nothing above them catches any
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	if (vLampAt.y < ${BELOW.toFixed(1)}) totalEmissiveRadiance += diffuseColor.rgb * tunnelLit(vLampAt, inverseTransformDirection(normal, viewMatrix)) * 0.8;
	else {
${LAMP_FRAGMENT(strength.toFixed(2))}
	}`);
  };
  describeSurface(material, { lamps: strength }, before);
  const prevClone = material.clone.bind(material);
  material.clone = () => catchesLamps(prevClone() as T, strength);
  return material;
}
