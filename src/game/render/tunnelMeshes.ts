import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TunnelDef, TunnelRect } from '../data/tunnels';
import { inOpening, rampRect, tunnelCeiling, tunnelRamps, tunnelSupport } from '../sim/belowGround';
import { sampleRampSurface } from '../sim/math';
import { BELOW, lampField, lampsOf, litByTunnel, setTunnelLamps } from './tunnelLight';

/**
 * Tunnels straight from their data (#643): raw concrete, poured a panel at a time, with the joints, stains, kerbs and lines
 * worked out per pixel from where it is. What has a ceiling over it takes no daylight, only the tunnel's own (tunnelLight.ts).
 */

const FLOOR = new THREE.Color(0x5f5d59);
const WALL = new THREE.Color(0x958f84);
const KERB = new THREE.Color(0xaaa496);
const CEILING = new THREE.Color(0x7c776e);
const TILE = 3;
/** Chunks this big (m) are left out when the camera looks elsewhere */
const CHUNK = 48;
const KERB_W = 0.38, KERB_H = 0.17;
/** Narrower than this is for people: no kerbs, no lines */
const FOOT_WIDE = 4;

/** What a face is, for the shader */
const enum Kind { Road, Floor, Wall, Ceiling, Plain }

type Edges = { x0: number; x1: number; z0: number; z1: number };

export const openingEdges = (tunnels: readonly TunnelDef[]): Edges[] => tunnels.flatMap((t) => t.openings.map((o) => (
  { x0: o.x - o.width / 2, x1: o.x + o.width / 2, z0: o.z - o.depth / 2, z1: o.z + o.depth / 2 })));

/** What is left of a square of street [x0, x1, z0, z1] once the openings are cut out of it, as smaller rectangles */
export function roundOpenings([x0, x1, z0, z1]: readonly number[], holes: readonly Edges[]): [number, number, number, number][] {
  const cut = (from: number, to: number, at: number[]) => [from, ...at.filter((v) => v > from && v < to), to].sort((a, b) => a - b);
  const xs = cut(x0, x1, holes.flatMap((h) => [h.x0, h.x1])), zs = cut(z0, z1, holes.flatMap((h) => [h.z0, h.z1]));
  const left: [number, number, number, number][] = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, z = (zs[j - 1] + zs[j]) / 2;
    if (!holes.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1)) left.push([xs[i - 1], xs[i], zs[j - 1], zs[j]]);
  }
  return left;
}

/** `from`..`to` in tiles, cut exactly at `at` too */
function cuts(from: number, to: number, at: number[]): number[] {
  const n = Math.max(1, Math.ceil((to - from) / TILE));
  const all = [...Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n), ...at.filter((v) => v > from + 1e-3 && v < to - 1e-3)];
  return all.sort((a, b) => a - b).filter((v, i, list) => !i || v - list[i - 1] > 1e-3);
}

const ATTRIBUTES = { position: 3, normal: 3, color: 3, grain: 3, lampA: 4, lampB: 4, day: 1 } as const;
type Chunk = { [K in keyof typeof ATTRIBUTES]: number[] } & { index: number[] };

export function buildTunnels(tunnels: readonly TunnelDef[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'tunnels';
  setTunnelLamps(tunnels);
  const pieces: TunnelRect[] = tunnels.flatMap((t) => [...t.floors, ...t.ramps.map(rampRect), ...t.openings]);
  // every face is cut where a room or a hole ends, so no tile is half in the earth
  const openEdges = (axis: 'x' | 'z') => pieces.flatMap((o) => {
    const half = (axis === 'x' ? o.width : o.depth) / 2;
    return [o[axis] - half, o[axis] + half];
  });
  const [edgeX, edgeZ] = [openEdges('x'), openEdges('z')];
  const field = lampField(tunnels);

  const chunks = new Map<string, Chunk>();
  /**
   * A quad by its corners, in any order round it, seen from where `n` points. `over` is a point in front of it; `grain`
   * says for each corner how far along and how far across (or up) the tunnel it is.
   */
  const quad = (corners: THREE.Vector3[], n: THREE.Vector3, color: THREE.Color, over: { x: number; z: number }, kind: Kind, grain: (p: THREE.Vector3) => [number, number]) => {
    const open = inOpening(tunnels, over.x, over.z);
    const key = `${open ? 'open' : 'covered'}|${Math.floor(over.x / CHUNK)},${Math.floor(over.z / CHUNK)}`;
    let into = chunks.get(key);
    if (!into) chunks.set(key, into = { position: [], normal: [], color: [], grain: [], lampA: [], lampB: [], day: [], index: [] });
    const mid = corners.reduce((sum, p) => sum.addScaledVector(p, 1 / corners.length), new THREE.Vector3());
    const lamps = field.near(mid);
    const first = into.position.length / 3;
    for (const p of corners) {
      // judged a little out from the face, inside the tunnel
      const at = { x: p.x + (mid.x - p.x) * 0.04 + (over.x - mid.x) * 0.5, y: p.y, z: p.z + (mid.z - p.z) * 0.04 + (over.z - mid.z) * 0.5 };
      into.position.push(p.x, p.y, p.z);
      into.normal.push(n.x, n.y, n.z);
      into.color.push(color.r, color.g, color.b);
      into.grain.push(...grain(p), kind);
      for (const [i, list] of [into.lampA, into.lampB].entries()) {
        const l = lamps[i];
        if (l) list.push(l.x + (l.nx ?? 0) * 0.35, l.y, l.z + (l.nz ?? 0) * 0.35, field.sees(at, l) ? 1 : 0);
        else list.push(0, 0, 0, 0);
      }
      into.day.push(open ? 1 : field.day(at));
    }
    const [a, b, c] = corners;
    const flip = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).dot(n) < 0;
    into.index.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((i) => first + i));
  };
  /** A long one is a stretch of road; the rest is just floor */
  const lie = (r: TunnelRect) => {
    const alongX = r.width >= r.depth, wide = Math.min(r.width, r.depth), long = Math.max(r.width, r.depth);
    const road = wide > FOOT_WIDE && wide < 11 && long >= 12;
    return { road, grain: (p: THREE.Vector3): [number, number] => (alongX ? [p.x, p.z - r.z] : [p.z, p.x - r.x]) };
  };
  const flat = (r: TunnelRect, y: (x: number, z: number) => number, n: THREE.Vector3, color: THREE.Color, kind?: Kind) => {
    const { road, grain } = lie(r);
    const xs = cuts(r.x - r.width / 2, r.x + r.width / 2, edgeX), zs = cuts(r.z - r.depth / 2, r.z + r.depth / 2, edgeZ);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
      const at = (x: number, z: number) => new THREE.Vector3(x, y(x, z), z);
      quad([at(xs[i - 1], zs[j - 1]), at(xs[i - 1], zs[j]), at(xs[i], zs[j]), at(xs[i], zs[j - 1])], n, color,
        { x: (xs[i - 1] + xs[i]) / 2, z: (zs[j - 1] + zs[j]) / 2 }, kind ?? (road ? Kind.Road : Kind.Floor), grain);
    }
  };
  /** The four sides of a box, only where they face the inside of a tunnel */
  const sides = (r: TunnelRect, y0: number, y1: number, kerbs: boolean) => {
    const x0 = r.x - r.width / 2, x1 = r.x + r.width / 2, z0 = r.z - r.depth / 2, z1 = r.z + r.depth / 2;
    for (const [alongX, fixed, out] of [[true, z0, -1], [true, z1, 1], [false, x0, -1], [false, x1, 1]] as const) {
      const ts = alongX ? cuts(x0, x1, edgeX) : cuts(z0, z1, edgeZ);
      const n = alongX ? new THREE.Vector3(0, 0, out) : new THREE.Vector3(out, 0, 0);
      const at = (t: number, y: number, off = 0) => (alongX ? new THREE.Vector3(t, y, fixed + out * off) : new THREE.Vector3(fixed + out * off, y, t));
      for (let i = 1; i < ts.length; i++) {
        const mid = (ts[i - 1] + ts[i]) / 2, over = alongX ? { x: mid, z: fixed + out * 0.3 } : { x: fixed + out * 0.3, z: mid };
        const floor = tunnelSupport(tunnels, over.x, over.z, -100, 0);
        if (!floor || !inside(over)) continue;
        // it starts at the floor, following a slope
        const foot = (t: number) => {
          const p = alongX ? { x: t, z: over.z } : { x: over.x, z: t };
          return Math.max(y0, Math.min(y1, (tunnelSupport(tunnels, p.x, p.z, -100, 0)?.y ?? y0)));
        };
        const [a, b] = [ts[i - 1], ts[i]], [fa, fb] = [foot(a), foot(b)];
        if (Math.max(y1 - fa, y1 - fb) < 0.01) continue;
        const slope = (fb - fa) / (b - a);
        const wall = (p: THREE.Vector3): [number, number] => { const t = alongX ? p.x : p.z; return [t, p.y - (fa + slope * (t - a))]; };
        quad([at(a, fa), at(b, fb), at(b, y1), at(a, y1)], n, WALL, over, Kind.Wall, wall);
        // no kerb where there is no room for a car beside it
        const across = alongX ? { x: mid, z: fixed + out * FOOT_WIDE } : { x: fixed + out * FOOT_WIDE, z: mid };
        if (!kerbs || !inside(across) || Math.min(y1 - fa, y1 - fb) < 0.4) continue;
        const up = new THREE.Vector3(0, 1, 0);
        quad([at(a, fa + KERB_H), at(b, fb + KERB_H), at(b, fb + KERB_H, KERB_W), at(a, fa + KERB_H, KERB_W)], up, KERB, over, Kind.Plain, wall);
        quad([at(a, fa, KERB_W), at(b, fb, KERB_W), at(b, fb + KERB_H, KERB_W), at(a, fa + KERB_H, KERB_W)], n, KERB, over, Kind.Plain, wall);
      }
    }
  };
  const inside = (p: { x: number; z: number }) => pieces.some((r) => Math.abs(p.x - r.x) < r.width / 2 && Math.abs(p.z - r.z) < r.depth / 2);

  const up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0);
  for (const t of tunnels) {
    for (const f of t.floors) flat(f, () => f.y, up, FLOOR);
    for (const w of t.walls) sides(w, w.baseY, w.topY, true);
    for (const c of t.ceilings) {
      flat(c, () => c.y, down, CEILING, Kind.Ceiling);
      sides(c, c.y, 0, false); // the portals
    }
  }
  for (const r of tunnelRamps(tunnels)) {
    const rect = rampRect(r);
    if (!r.stairs) {
      const slope = (r.topY - r.baseY) / r.length;
      flat(rect, (x, z) => sampleRampSurface(r, x, z)!.y, new THREE.Vector3(-r.dirX * slope, 1, -r.dirZ * slope).normalize(), FLOOR);
      continue;
    }
    // a tread and a riser for every step
    const steps = Math.round((r.topY - r.baseY) / 0.18), half = r.width / 2, deep = r.length / steps, high = (r.topY - r.baseY) / steps;
    const at = (i: number, y: number, side: number) => {
      const t = -r.length / 2 + i * deep;
      return new THREE.Vector3(r.x + r.dirX * t - r.dirZ * side * half, r.baseY + y * high, r.z + r.dirZ * t + r.dirX * side * half);
    };
    const { grain } = lie(rect), face = new THREE.Vector3(-r.dirX, 0, -r.dirZ);
    for (let i = 0; i < steps; i++) {
      const mid = at(i + 0.5, i, 0);
      quad([at(i, i, -1), at(i, i, 1), at(i, i + 1, 1), at(i, i + 1, -1)], face, FLOOR, mid, Kind.Plain, grain);
      quad([at(i, i + 1, -1), at(i, i + 1, 1), at(i + 1, i + 1, 1), at(i + 1, i + 1, -1)], up, KERB, mid, Kind.Plain, grain);
    }
  }

  const covered = concrete(false), open = concrete(true);
  for (const [key, chunk] of chunks) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of Object.entries(ATTRIBUTES)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(chunk[name as keyof typeof ATTRIBUTES], size));
    geometry.setIndex(chunk.index);
    const isOpen = key.startsWith('open');
    const made = new THREE.Mesh(geometry, isOpen ? open : covered);
    made.name = isOpen ? 'tunnel-open' : 'tunnel-covered';
    // the sun meets the backs of these faces, so the ceiling and the walls keep it off a car or a person below
    made.castShadow = true;
    made.receiveShadow = isOpen;
    group.add(made);
  }

  // The faces above are paper-thin, and the sun slips past the foot of a wall: a block just behind it, out of sight, stops that
  const blocks = tunnels.flatMap((t) => t.walls).map((w) => {
    const top = w.topY - 0.1;
    return new THREE.BoxGeometry(w.width - 0.2, top - w.baseY, w.depth - 0.2).translate(w.x, (top + w.baseY) / 2, w.z);
  });
  const earth = new THREE.Mesh(mergeGeometries(blocks), new THREE.MeshStandardMaterial({ color: WALL, roughness: 1 }));
  earth.castShadow = true;
  group.add(earth);

  // where nobody named lamps, plain tubes
  const tube = new THREE.MeshBasicMaterial({ color: 0xffdca8 });
  for (const t of tunnels) if (!t.lamps) for (const l of lampsOf(t)) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.3), tube);
    box.position.set(l.x, l.y + 0.29, l.z);
    group.add(box);
  }

  // A low concrete edge round each opening covers the seam with the pavement. The side you drive in on stays clear.
  const edge = new THREE.MeshStandardMaterial({ color: 0xaaa59b, roughness: 0.9, metalness: 0.02 });
  // One that names its lamps is dressed, and has walls round its holes.
  for (const t of tunnels) if (!t.lamps) for (const o of t.openings) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ex = o.x + (dx * o.width) / 2, ez = o.z + (dz * o.depth) / 2;
      if ((tunnelSupport(tunnels, ex - dx * 0.1, ez - dz * 0.1, 0, 0)?.y ?? 0) > -0.3) continue;
      if (inOpening(tunnels, ex + dx * 0.2, ez + dz * 0.2)) continue; // one hole goes on in the next
      const box = new THREE.Mesh(new THREE.BoxGeometry(dx ? 0.36 : o.width, 0.24, dx ? o.depth + 0.7 : 0.36), edge);
      box.position.set(ex + dx * 0.13, 0, ez + dz * 0.13);
      box.receiveShadow = true;
      group.add(box);
    }
  }
  return group;
}

/** Light and tracks painted flat on the ground stop where the ground does */
export function holesInPaint(root: THREE.Object3D, tunnels: readonly TunnelDef[], names: readonly string[]): void {
  const n = (v: number) => v.toFixed(3);
  const cut = tunnels.flatMap((t) => t.openings).map((o) => `if (abs(vPaintAt.x - ${n(o.x)}) < ${n(o.width / 2)} && abs(vPaintAt.y - ${n(o.z)}) < ${n(o.depth / 2)}) discard;`).join('\n');
  for (const mesh of root.children) {
    if (!names.includes(mesh.name) || !(mesh instanceof THREE.Mesh)) continue;
    const m = mesh.material as THREE.Material;
    m.customProgramCacheKey = () => 'holes-in-paint';
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPaintAt;')
        .replace('#include <project_vertex>', `#include <project_vertex>
	vec4 paintAt = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
		paintAt = instanceMatrix * paintAt;
	#endif
	vPaintAt = (modelMatrix * paintAt).xz;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPaintAt;').replace('void main() {', `void main() {\n${cut}`);
    };
  }
}

/** Leaves out what earth is in front of: from the street only what shows through a hole is drawn, and below only what is near */
export function cullTunnels(group: THREE.Object3D, tunnels: readonly TunnelDef[], eye: { x: number; y: number; z: number }): void {
  const under = eye.y < BELOW && tunnelCeiling(tunnels, eye.x, eye.z, eye.y) !== null;
  group.traverse((o) => {
    if (o.name !== 'tunnel-covered' || !(o instanceof THREE.Mesh)) return;
    const seen = (o.userData.seen ??= seenFrom(o, tunnels)) as { ball: THREE.Sphere; hole: number };
    const far = Math.hypot(seen.ball.center.x - eye.x, seen.ball.center.z - eye.z) - seen.ball.radius;
    o.visible = far < (under ? 240 : seen.hole < 45 ? 130 : 0);
  });
}
function seenFrom(mesh: THREE.Mesh, tunnels: readonly TunnelDef[]) {
  mesh.geometry.computeBoundingSphere();
  const ball = mesh.geometry.boundingSphere!;
  const hole = Math.min(...tunnels.flatMap((t) => t.openings.map((o) => Math.hypot(Math.max(0, Math.abs(o.x - ball.center.x) - o.width / 2), Math.max(0, Math.abs(o.z - ball.center.z) - o.depth / 2))))) - ball.radius;
  return { ball, hole };
}

/** Poured concrete, by where the pixel is: `vGrain` is how far along, how far across or up, and what kind of face */
const CONCRETE = /* glsl */ `
varying vec3 vGrain;
varying vec4 vLampA;
varying vec4 vLampB;
varying float vDay;
float tWet = 0.0;
float tHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float tNoise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(tHash(i), tHash(i + vec2(1.0, 0.0)), f.x), mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** A lamp's glint on standing water */
vec3 tGlint(vec4 lamp, vec3 color, vec3 p) {
	if (tWet <= 0.0 || lamp.w <= 0.0) return vec3(0.0);
	vec3 d = lamp.xyz - p;
	vec3 seen = reflect(normalize(p - cameraPosition), vec3(0.0, 1.0, 0.0));
	return color * tWet * pow(max(0.0, dot(seen, normalize(d))), 26.0) * 0.5 / (1.0 + dot(d, d) * 0.02);
}
/** 1 on a line every so many metres, thinning to nothing with distance instead of flickering */
float tLine(float at, float every, float half_) {
	float d = abs(fract(at / every + 0.5) - 0.5) * every, w = fwidth(at);
	return (1.0 - smoothstep(half_, half_ + w * 1.2 + 0.004, d)) * min(1.0, half_ * 3.0 / (w + 0.001));
}
`;
const POURED = /* glsl */ `
	{
		float kind = vGrain.z;
		bool wall = kind > 1.5 && kind < 2.5;
		vec2 at = wall ? vec2(vGrain.x, vBelow.y) : vBelow.xz;
		float broad = tNoise(at * 0.31), spots = tNoise(at * 1.6 + 7.0), fine = tNoise(at * 11.0);
		float tone = 0.74 + 0.36 * broad + 0.16 * (spots - 0.5) + 0.1 * (fine - 0.5);
		vec3 paint = diffuseColor.rgb;
		if (kind < 1.5) {
			tone *= 1.0 - 0.3 * tLine(vGrain.x, 6.0, 0.018);
			float damp = smoothstep(0.6, 0.78, broad);
			tone *= 1.0 - 0.34 * damp;
			if (kind > 0.5) {
				// parking floors: slabs relaid at different times, worn to the stone, and puddles where it has sunk
				tone *= 1.05 + 0.4 * tHash(floor(vBelow.xz / vec2(6.0, 4.5)));
				tone *= 1.0 - 0.3 * tLine(vGrain.y, 4.5, 0.018);
				tone *= 1.0 + 0.3 * smoothstep(0.55, 0.75, spots) * (0.4 + fine);
				tone *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.03, abs(tNoise(at * 0.55 + 20.0) - 0.5))) * step(0.45, broad);
				float pool = tNoise(at * 0.6 + 31.0) + 0.22 * (spots - 0.5);
				tone *= 1.0 - 0.3 * smoothstep(0.55, 0.62, pool);
				tWet = smoothstep(0.56, 0.74, pool) * (0.45 + 0.55 * spots);
				tone *= 1.0 - 0.3 * tWet;
			}
			if (kind < 0.5) {
				float off = abs(vGrain.y), w = fwidth(vGrain.y) + 0.01, worn = smoothstep(0.22, 0.6, spots * 0.7 + fine * 0.45);
				tone *= 1.0 - 0.2 * smoothstep(0.55, 0.1, abs(abs(off - 2.3) - 0.85)) * (0.5 + 0.5 * broad);
				float middle = (1.0 - smoothstep(0.07, 0.07 + w, off)) * step(0.5, fract(vGrain.x / 6.0));
				float side = 1.0 - smoothstep(0.06, 0.06 + w, abs(off - 4.15));
				paint = mix(paint, vec3(0.62, 0.6, 0.55), middle * worn * 0.85);
				paint = mix(paint, vec3(0.62, 0.41, 0.08), side * worn * 0.75);
			}
		} else if (wall) {
			float up = vGrain.y;
			tone *= 1.0 - 0.5 * tLine(vGrain.x, 3.6, 0.022);
			tone *= 1.0 - 0.34 * tLine(up - 0.2, 1.8, 0.016);
			// the holes the shutters were tied through
			vec2 tie = vec2(fract(vGrain.x / 1.2) - 0.5, fract((up - 0.2) / 0.9) - 0.5) * vec2(1.2, 0.9);
			tone *= 1.0 - 0.45 * (1.0 - smoothstep(0.035, 0.05 + fwidth(vGrain.x), length(tie))) * (1.0 - smoothstep(0.02, 0.07, fwidth(vGrain.x)));
			// each panel its own pour
			tone *= 0.9 + 0.2 * tHash(vec2(floor(vGrain.x / 3.6 + 0.5), floor((up - 0.2) / 1.8 + 0.5)));
			// rust and water run down from the joints
			float run_ = tNoise(vec2(vGrain.x * 2.6, up * 0.22)), from = tNoise(vec2(vGrain.x * 0.45, 3.0));
			float streak = smoothstep(0.62, 0.86, run_) * smoothstep(0.42, 0.7, from);
			paint = mix(paint, vec3(0.12, 0.075, 0.045), streak * 0.5);
			tone *= 1.0 - 0.42 * (1.0 - smoothstep(0.0, 0.9 + 0.8 * broad, up));
			// lime, where it has been wet for years
			paint = mix(paint, vec3(0.62, 0.6, 0.54), smoothstep(0.74, 0.9, tNoise(vec2(vGrain.x * 1.3 + 40.0, up * 0.5))) * 0.35);
		} else if (kind < 3.5) {
			tone *= 1.0 - 0.45 * tLine(vGrain.x, 3.6, 0.022);
			tone *= 1.0 - 0.16 * tLine(vGrain.y, 0.6, 0.012);
			tone *= 1.0 - 0.35 * smoothstep(0.62, 0.8, broad);
		} else {
			tone *= 1.0 - 0.5 * tLine(vGrain.x, 1.8, 0.014);
		}
		diffuseColor.rgb = paint * tone;
	}`;

/** The material of every tunnel, under a ceiling or out in the open */
function concrete(open: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 });
  m.userData.batchAsIs = true;
  const lamps = 'tunnelAmber(vLampA, vBelow, belowN) + tunnelAmber(vLampB, vBelow, belowN) + tunnelLights(vBelow, belowN)';
  return litByTunnel(m, {
    key: open ? '-open' : '-concrete',
    sun: open,
    vertex: [`attribute vec3 grain;
attribute vec4 lampA;
attribute vec4 lampB;
attribute float day;
varying vec3 vGrain;
varying vec4 vLampA;
varying vec4 vLampB;
varying float vDay;`,
      'vGrain = grain; vLampA = lampA; vLampB = lampB; vDay = day;'],
    glsl: CONCRETE,
    color: POURED,
    shine: 'tGlint(vLampA, vec3(1.0, 0.55, 0.2), vBelow) + tGlint(vLampB, vec3(1.0, 0.55, 0.2), vBelow) + tGlint(tunnelWork, vec3(0.5, 0.48, 0.42), vBelow)',
    light: open ? `(tunnelDarkest + ${lamps})` : `(tunnelDarkest + tunnelDay * vDay + ${lamps})`,
  });
}
