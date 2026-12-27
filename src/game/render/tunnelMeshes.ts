import * as THREE from 'three';
import type { TunnelDef, TunnelRect } from '../data/tunnels';
import { inOpening, rampRect, tunnelRamps, tunnelSupport } from '../sim/belowGround';
import { sampleRampSurface } from '../sim/math';

/**
 * Tunnels as plain concrete, straight from their data (#643). What has a ceiling over it takes no daylight: the sun and
 * the sky know nothing of the street above, so those faces glow with the tunnel's own lamps instead.
 */

const FLOOR = new THREE.Color(0x706e6b);
const WALL = new THREE.Color(0x98938a);
const BAND = new THREE.Color(0x777a82);
const CEILING = new THREE.Color(0x8a8680);
const LAMP = new THREE.Color(0xffd3a0);
const LAMP_EVERY = 12;
const TILE = 2;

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

export function buildTunnels(tunnels: readonly TunnelDef[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'tunnels';
  const openEdges = (axis: 'x' | 'z') => tunnels.flatMap((t) => t.openings.flatMap((o) => {
    const half = (axis === 'x' ? o.width : o.depth) / 2;
    return [o[axis] - half, o[axis] + half];
  }));
  const [edgeX, edgeZ] = [openEdges('x'), openEdges('z')];
  const lamps = tunnels.flatMap((t) => t.ceilings.flatMap((c) => {
    const alongX = c.width >= c.depth, long = alongX ? c.width : c.depth, n = Math.max(1, Math.round(long / LAMP_EVERY));
    return Array.from({ length: n }, (_, i) => {
      const off = ((i + 0.5) / n - 0.5) * long;
      return { x: c.x + (alongX ? off : 0), y: c.y - 0.12, z: c.z + (alongX ? 0 : off), alongX };
    });
  }));

  const faces = { open: { pos: [] as number[], albedo: [] as number[], lamp: [] as number[] }, covered: { pos: [] as number[], albedo: [] as number[], lamp: [] as number[] } };
  const lit = (p: THREE.Vector3, n: THREE.Vector3) => {
    let sum = 0.1;
    for (const l of lamps) {
      const dx = l.x - p.x, dy = l.y - p.y, dz = l.z - p.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 900) continue;
      sum += (Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / Math.sqrt(d2 + 0.01)) * 0.85 + 0.15) / (1 + d2 * 0.045);
    }
    return Math.min(1.1, sum);
  };
  /** A quad by its corners, counter-clockwise seen from where `n` points. `over` is a point in front of it. */
  const quad = (corners: THREE.Vector3[], n: THREE.Vector3, color: THREE.Color, over: { x: number; z: number }) => {
    const into = inOpening(tunnels, over.x, over.z) ? faces.open : faces.covered;
    const [a, b, c, d] = corners;
    if (new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).dot(n) < 0) corners = [a, d, c, b];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const p = corners[i], light = lit(p, n);
      into.pos.push(p.x, p.y, p.z);
      into.albedo.push(color.r, color.g, color.b);
      into.lamp.push(LAMP.r * light, LAMP.g * light, LAMP.b * light);
    }
  };
  const flat = (r: TunnelRect, y: (x: number, z: number) => number, n: THREE.Vector3, color: THREE.Color) => {
    const xs = cuts(r.x - r.width / 2, r.x + r.width / 2, edgeX), zs = cuts(r.z - r.depth / 2, r.z + r.depth / 2, edgeZ);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
      const at = (x: number, z: number) => new THREE.Vector3(x, y(x, z), z);
      quad([at(xs[i - 1], zs[j - 1]), at(xs[i - 1], zs[j]), at(xs[i], zs[j]), at(xs[i], zs[j - 1])], n, color, { x: (xs[i - 1] + xs[i]) / 2, z: (zs[j - 1] + zs[j]) / 2 });
    }
  };
  /** The four sides of a box, only where they face the inside of a tunnel */
  const sides = (r: TunnelRect, y0: number, y1: number, plain?: THREE.Color) => {
    const x0 = r.x - r.width / 2, x1 = r.x + r.width / 2, z0 = r.z - r.depth / 2, z1 = r.z + r.depth / 2;
    for (const [alongX, fixed, out] of [[true, z0, -1], [true, z1, 1], [false, x0, -1], [false, x1, 1]] as const) {
      const ts = alongX ? cuts(x0, x1, edgeX) : cuts(z0, z1, edgeZ);
      const n = alongX ? new THREE.Vector3(0, 0, out) : new THREE.Vector3(out, 0, 0);
      for (let i = 1; i < ts.length; i++) {
        const mid = (ts[i - 1] + ts[i]) / 2, over = alongX ? { x: mid, z: fixed + out * 0.3 } : { x: fixed + out * 0.3, z: mid };
        const floor = tunnelSupport(tunnels, over.x, over.z, -100, 0);
        if (!floor || !inside(over)) continue;
        // a darker band up to bumper height, following the slope
        const foot = (t: number) => {
          const p = alongX ? { x: t, z: over.z } : { x: over.x, z: t };
          return Math.max(y0, Math.min(y1, (tunnelSupport(tunnels, p.x, p.z, -100, 0)?.y ?? y0)));
        };
        const [fa, fb] = [foot(ts[i - 1]), foot(ts[i])];
        const at = (t: number, y: number) => (alongX ? new THREE.Vector3(t, y, fixed) : new THREE.Vector3(fixed, y, t));
        const rows = plain ? [[y0, y0, y1, y1, plain] as const] : [
          [fa, fb, Math.min(y1, fa + 1.1), Math.min(y1, fb + 1.1), BAND] as const,
          [Math.min(y1, fa + 1.1), Math.min(y1, fb + 1.1), y1, y1, WALL] as const,
        ];
        for (const [a0, b0, a1, b1, color] of rows) quad([at(ts[i - 1], a0), at(ts[i], b0), at(ts[i], b1), at(ts[i - 1], a1)], n, color, over);
      }
    }
  };
  const pieces: TunnelRect[] = tunnels.flatMap((t) => [...t.floors, ...t.ramps.map(rampRect), ...t.openings]);
  const inside = (p: { x: number; z: number }) => pieces.some((r) => Math.abs(p.x - r.x) < r.width / 2 && Math.abs(p.z - r.z) < r.depth / 2);

  const up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0);
  for (const t of tunnels) {
    for (const f of t.floors) flat(f, () => f.y, up, FLOOR);
    for (const w of t.walls) sides(w, w.baseY, w.topY);
    for (const c of t.ceilings) {
      flat(c, () => c.y, down, CEILING);
      sides(c, c.y, 0, WALL); // the portals
    }
  }
  for (const r of tunnelRamps(tunnels)) {
    flat(rampRect(r), (x, z) => sampleRampSurface(r, x, z)!.y, new THREE.Vector3(-r.dirX * 0.24, 1, -r.dirZ * 0.24).normalize(), FLOOR);
  }

  const mesh = (kind: keyof typeof faces, material: THREE.Material) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces[kind].pos, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(faces[kind].albedo, 3));
    if (kind === 'covered') geometry.setAttribute('lamp', new THREE.Float32BufferAttribute(faces[kind].lamp, 3));
    geometry.computeVertexNormals();
    const made = new THREE.Mesh(geometry, material);
    // the sun meets the backs of these faces, so the ceiling and the walls keep it off a car or a person below
    made.castShadow = true;
    made.receiveShadow = kind === 'open';
    group.add(made);
  };
  mesh('open', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 }));
  mesh('covered', lampLit());

  // The faces above are paper-thin, and the sun slips past the foot of a wall: a block just behind it, out of sight, stops that
  const earth = new THREE.MeshStandardMaterial({ color: WALL, roughness: 1 });
  for (const t of tunnels) for (const w of t.walls) {
    const top = w.topY - 0.1;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w.width - 0.2, top - w.baseY, w.depth - 0.2), earth);
    box.position.set(w.x, (top + w.baseY) / 2, w.z);
    box.castShadow = true;
    group.add(box);
  }

  const tube = new THREE.MeshBasicMaterial({ color: 0xffdca8 });
  for (const l of lamps) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(l.alongX ? 1.6 : 0.3, 0.12, l.alongX ? 0.3 : 1.6), tube);
    box.position.set(l.x, l.y + 0.06, l.z);
    group.add(box);
  }

  // A low concrete edge round each opening covers the seam with the pavement. The side you drive in on stays clear.
  const edge = new THREE.MeshStandardMaterial({ color: 0xaaa59b, roughness: 0.9, metalness: 0.02 });
  for (const t of tunnels) for (const o of t.openings) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ex = o.x + (dx * o.width) / 2, ez = o.z + (dz * o.depth) / 2;
      if ((tunnelSupport(tunnels, ex - dx * 0.1, ez - dz * 0.1, 0, 0)?.y ?? 0) > -0.3) continue;
      const box = new THREE.Mesh(new THREE.BoxGeometry(dx ? 0.4 : o.width, 0.24, dx ? o.depth + 0.8 : 0.4), edge);
      box.position.set(ex + dx * 0.15, 0, ez + dz * 0.15);
      box.receiveShadow = true;
      group.add(box);
    }
  }
  return group;
}

/** Lit by the tunnel's lamps (baked per corner), with next to nothing of the sun and the sky */
function lampLit(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 lamp;\nvarying vec3 vLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = lamp;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLamp;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0;
  reflectedLight.indirectDiffuse *= 0.12; reflectedLight.indirectSpecular *= 0.0;
  totalEmissiveRadiance += diffuseColor.rgb * vLamp;`);
  };
  return m;
}
