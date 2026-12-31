import * as THREE from 'three';
import type { TunnelDef, TunnelLamp } from '../data/tunnels';
import type { Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { inOpening, tunnelCeiling, tunnelSupport } from '../sim/belowGround';

/**
 * Light in the tunnels (#643). The sun and the sky never get there, so nothing down there uses them: the caged lamps are
 * worked out once, per corner for the concrete and as a small top-down map for people, cars and props. Headlights, a
 * work light and a muzzle flash are added per pixel. No real lights, so a tunnel costs the rest of the city nothing.
 */

/** The lamps of a tunnel; one that names none gets a row down the middle of each ceiling */
export function lampsOf(t: TunnelDef): TunnelLamp[] {
  return t.lamps ?? t.ceilings.flatMap((c) => {
    const alongX = c.width >= c.depth, long = alongX ? c.width : c.depth, n = Math.max(1, Math.round(long / 12));
    return Array.from({ length: n }, (_, i): TunnelLamp => {
      const off = ((i + 0.5) / n - 0.5) * long;
      return { id: `${c.id}_lamp_${i}`, x: c.x + (alongX ? off : 0), y: c.y - 0.35, z: c.z + (alongX ? 0 : off), kind: 'amber' };
    });
  });
}

const AMBER = new THREE.Color(0xffab5c);
/** Beyond this a lamp gives nothing worth adding (m) */
const LAMP_REACH = 17;
const AMBER_GLOW = 2.1, AMBER_FALL = 0.075;
/** What the darkest corner still gets: enough to feel your way, no more */
const DARKEST = new THREE.Color(0x10131a).multiplyScalar(7);

/** Is there tunnel all the way between two points at lamp height? */
function sees(tunnels: readonly TunnelDef[], a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 1.2);
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n;
    if (tunnelCeiling(tunnels, x, z, -50) === null && !inOpening(tunnels, x, z)) return false;
  }
  return true;
}

export interface LampField {
  /** The two lamps that matter most around a spot */
  near(p: Vec3): TunnelLamp[];
  sees(p: Vec3, lamp: TunnelLamp): boolean;
  /** Lamplight on a spot that faces `n`, or from all round without it */
  at(p: Vec3, n: Vec3 | null, into: THREE.Color): THREE.Color;
  /** Daylight that gets in from the nearest hole in the street, 0 to 1 */
  day(p: Vec3): number;
}

export function lampField(tunnels: readonly TunnelDef[]): LampField {
  const CELL = LAMP_REACH, cells = new Map<string, TunnelLamp[]>();
  for (const l of tunnels.flatMap(lampsOf)) {
    if (l.kind !== 'amber') continue;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const key = `${Math.floor(l.x / CELL) + i},${Math.floor(l.z / CELL) + j}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(l);
    }
  }
  const openings = tunnels.flatMap((t) => t.openings);
  const around = (p: Vec3) => cells.get(`${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`) ?? [];
  return {
    near: (p) => around(p).map((l) => ({ l, d: Math.hypot(l.x - p.x, l.z - p.z) })).filter(({ d }) => d < LAMP_REACH + 3).sort((a, b) => a.d - b.d).slice(0, 2).map(({ l }) => l),
    sees: (p, l) => sees(tunnels, p, { x: l.x + (l.nx ?? 0) * 0.35, z: l.z + (l.nz ?? 0) * 0.35 }),
    at(p, n, into) {
      into.copy(DARKEST);
      for (const l of around(p)) {
        // it hangs a little off its wall
        const lx = l.x + (l.nx ?? 0) * 0.35, lz = l.z + (l.nz ?? 0) * 0.35;
        const dx = lx - p.x, dy = l.y - p.y, dz = lz - p.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > LAMP_REACH * LAMP_REACH || !sees(tunnels, p, { x: lx, z: lz })) continue;
        const d = Math.sqrt(d2) + 0.01, facing = n ? Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / d) * 0.9 + 0.1 : 0.6;
        const edge = 1 - (d / LAMP_REACH) ** 2;
        const k = AMBER_GLOW * facing * edge * edge / (1 + d2 * AMBER_FALL);
        into.r += AMBER.r * k;
        into.g += AMBER.g * k;
        into.b += AMBER.b * k;
      }
      return into;
    },
    day(p) {
      let best = 0;
      for (const o of openings) {
        const nx = Math.max(o.x - o.width / 2, Math.min(o.x + o.width / 2, p.x)), nz = Math.max(o.z - o.depth / 2, Math.min(o.z + o.depth / 2, p.z));
        const d = Math.hypot(p.x - nx, p.z - nz);
        if (d < 30 && (d < 0.5 || sees(tunnels, p, { x: nx, z: nz }))) best = Math.max(best, 0.62 * Math.exp(-d / 6.5));
      }
      return best;
    },
  };
}

/** Lower than this (m) is in a tunnel: the canal's surface and everything on it is above */
export const BELOW = -1.3;

/* ---------------- what the shaders read ---------------- */
export const BEAMS = 4;
const vec4s = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
export const TUNNEL_UNIFORMS = {
  /** Lamplight from above in rgb, daylight in a */
  tunnelMap: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) },
  tunnelFrame: { value: new THREE.Vector4(0, 0, 1, 1) },
  /** Colour of the daylight that gets in */
  tunnelDay: { value: new THREE.Color(0, 0, 0) },
  /** Headlights: where and how bright, and which way */
  tunnelBeam: { value: vec4s(BEAMS) },
  tunnelBeamTo: { value: Array.from({ length: BEAMS }, () => new THREE.Vector3(0, 0, 1)) },
  /** The work light and the last muzzle flash */
  tunnelWork: { value: new THREE.Vector4() },
  tunnelFlash: { value: new THREE.Vector4() },
  /** What a crate on the Cracker's bench gives off (crateBurst.ts) */
  tunnelGlow: { value: new THREE.Vector4() },
  tunnelGlowColor: { value: new THREE.Color() },
  /** How far the lamps round it sink meanwhile, 0 to 1 */
  tunnelDim: { value: 0 },
};
TUNNEL_UNIFORMS.tunnelMap.value.needsUpdate = true;

export const TUNNEL_GLSL = /* glsl */ `
uniform sampler2D tunnelMap;
uniform vec4 tunnelFrame;
uniform vec3 tunnelDay;
uniform vec4 tunnelBeam[${BEAMS}];
uniform vec3 tunnelBeamTo[${BEAMS}];
uniform vec4 tunnelWork;
uniform vec4 tunnelFlash;
uniform vec4 tunnelGlow;
uniform vec3 tunnelGlowColor;
uniform float tunnelDim;
float tunnelLamps(vec3 p) { return tunnelDim > 0.0 ? 1.0 - tunnelDim * (1.0 - smoothstep(6.0, 10.0, distance(p, tunnelGlow.xyz))) : 1.0; }
vec3 tunnelNear(vec4 lamp, vec3 color, float fall, vec3 p, vec3 n) {
	if (lamp.w <= 0.0) return vec3(0.0);
	vec3 d = lamp.xyz - p;
	float far2 = dot(d, d);
	return color * lamp.w * (0.12 + 0.88 * max(0.0, dot(normalize(d), n))) / (1.0 + far2 * fall) * (1.0 - smoothstep(120.0, 260.0, far2));
}
const vec3 tunnelDarkest = vec3(${DARKEST.toArray().map((v) => v.toFixed(5)).join(', ')});
/** A caged lamp, the same sum as LampField.at */
vec3 tunnelAmber(vec4 lamp, vec3 p, vec3 n) {
	if (lamp.w <= 0.0) return vec3(0.0);
	vec3 d = lamp.xyz - p;
	float far2 = dot(d, d), edge = max(0.0, 1.0 - far2 / ${(LAMP_REACH * LAMP_REACH).toFixed(1)});
	return vec3(${AMBER.toArray().map((v) => v.toFixed(4)).join(', ')}) * ${AMBER_GLOW.toFixed(2)} * tunnelLamps(p) * lamp.w * (0.1 + 0.9 * max(0.0, dot(d, n) / sqrt(far2 + 0.01))) * edge * edge / (1.0 + far2 * ${AMBER_FALL.toFixed(3)});
}
vec3 tunnelLights(vec3 p, vec3 n) {
	vec3 sum = tunnelNear(tunnelWork, vec3(1.0, 0.95, 0.84), 0.42, p, n) + tunnelNear(tunnelFlash, vec3(1.0, 0.72, 0.34), 0.05, p, n) + tunnelNear(tunnelGlow, tunnelGlowColor, 1.1, p, n);
	for (int i = 0; i < ${BEAMS}; i++) {
		if (tunnelBeam[i].w <= 0.0) continue;
		vec3 d = p - tunnelBeam[i].xyz;
		float far = length(d);
		vec3 dir = d / max(far, 0.01);
		float ahead = dot(dir, tunnelBeamTo[i]);
		float spread = smoothstep(0.72, 0.97, ahead) * 0.35 + smoothstep(0.955, 0.998, ahead);
		sum += vec3(1.0, 0.9, 0.7) * tunnelBeam[i].w * spread * (0.22 + 0.78 * sqrt(max(0.0, -dot(dir, n)))) / (1.0 + far * far * 0.0045) * (1.0 - smoothstep(38.0, 62.0, far));
	}
	return sum;
}
/** Everything that lights a thing standing in a tunnel */
vec3 tunnelLit(vec3 p, vec3 n) {
	vec4 lamps = texture2D(tunnelMap, (p.xz - tunnelFrame.xy) * tunnelFrame.zw);
	return (lamps.rgb * 1.5 * tunnelLamps(p) + tunnelDay * lamps.a) * (0.62 + 0.38 * n.y) + tunnelLights(p, n);
}
`;

/** One texel is a metre: people walk through the pools */
let field: { x0: number; z0: number; w: number; h: number; data: Uint8Array } | undefined;
export function setTunnelLamps(tunnels: readonly TunnelDef[]): void {
  const rects = tunnels.flatMap((t) => [...t.ceilings, ...t.openings]);
  if (!rects.length) return;
  const x0 = Math.floor(Math.min(...rects.map((r) => r.x - r.width / 2))) - 1, z0 = Math.floor(Math.min(...rects.map((r) => r.z - r.depth / 2))) - 1;
  const w = Math.ceil(Math.max(...rects.map((r) => r.x + r.width / 2))) + 1 - x0, h = Math.ceil(Math.max(...rects.map((r) => r.z + r.depth / 2))) + 1 - z0;
  const data = new Uint8Array(w * h * 4), lamps = lampField(tunnels), c = new THREE.Color();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i + 0.5, z = z0 + j + 0.5;
    const under = tunnelSupport(tunnels, x, z, -100, 0);
    if (!under) continue;
    const p = { x, y: under.y + 1.2, z };
    lamps.at(p, null, c);
    data.set([c.r / 1.5, c.g / 1.5, c.b / 1.5, inOpening(tunnels, x, z) ? 1 : lamps.day(p)].map((v) => Math.round(Math.min(1, v) * 255)), (j * w + i) * 4);
  }
  const texture = new THREE.DataTexture(data, w, h);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  TUNNEL_UNIFORMS.tunnelMap.value.dispose();
  TUNNEL_UNIFORMS.tunnelMap.value = texture;
  TUNNEL_UNIFORMS.tunnelFrame.value.set(x0, z0, 1 / w, 1 / h);
  const work = tunnels.flatMap(lampsOf).find((l) => l.kind === 'work');
  if (work) TUNNEL_UNIFORMS.tunnelWork.value.set(work.x, work.y, work.z, 12);
  field = { x0, z0, w, h, data };
}

/** Lamplight around a spot, 0 to about 1, for what the game's own lights draw down there (car paint) */
export function lampLevel(x: number, z: number): number {
  if (!field) return 0;
  const i = Math.max(0, Math.min(field.w - 1, Math.floor(x - field.x0))), j = Math.max(0, Math.min(field.h - 1, Math.floor(z - field.z0)));
  return field.data[(j * field.w + i) * 4] / 170;
}

/** The nearest few cars below with someone at the wheel light the way ahead of them */
export function setHeadlights(vehicles: readonly VehicleState[], eye: Vec3): void {
  const near = vehicles.filter((v) => v.driverId && v.health > 0 && v.pos.y < -0.8 && !VEHICLE_ARCHETYPES[v.archetype].water)
    .sort((a, b) => Math.hypot(a.pos.x - eye.x, a.pos.z - eye.z) - Math.hypot(b.pos.x - eye.x, b.pos.z - eye.z));
  for (let i = 0; i < BEAMS; i++) {
    const v = near[i], at = TUNNEL_UNIFORMS.tunnelBeam.value[i];
    if (!v) { at.w = 0; continue; }
    const dx = Math.sin(v.yaw), dz = Math.cos(v.yaw), nose = VEHICLE_ARCHETYPES[v.archetype].length / 2;
    at.set(v.pos.x + dx * nose, v.pos.y + 0.75, v.pos.z + dz * nose, 2.1);
    TUNNEL_UNIFORMS.tunnelBeamTo.value[i].set(dx, -0.045 - v.pitch, dz).normalize();
  }
}

/** Makes a standard material take its light from the tunnel instead of the sun and the sky */
export function litByTunnel<T extends THREE.MeshStandardMaterial>(material: T, extra: { vertex?: [string, string]; light?: string; /** Light on top of the surface's own colour */ shine?: string; color?: string; glsl?: string; key?: string; /** Out in the open: the sun counts too */ sun?: boolean } = {}): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|tunnel${extra.key ?? ''}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, TUNNEL_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBelow;\n${extra.vertex?.[0] ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvBelow = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${extra.vertex?.[1] ?? ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBelow;\n${TUNNEL_GLSL}\n${extra.glsl ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra.color ?? ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	${extra.sun ? '' : 'reflectedLight = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));'}
	vec3 belowN = inverseTransformDirection(normal, viewMatrix);
	totalEmissiveRadiance += diffuseColor.rgb * ${extra.light ?? 'tunnelLit(vBelow, belowN)'};
	${extra.shine ? `totalEmissiveRadiance += ${extra.shine};` : ''}`);
  };
  return material;
}
