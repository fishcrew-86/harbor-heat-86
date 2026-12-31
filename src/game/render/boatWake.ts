import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import { glowsAtNight } from './atmosphere';

/** Seconds the foam takes to settle, metres between the points the trail remembers, and how many it keeps */
const LIFE = 3.4;
const STEP = 0.7;
const POINTS = 72;
/**
 * The strips of foam in the trail: the two arms of the V, and the prop wash between them. `out` and `half` are the
 * strip's place and half width at the stern in boat widths; `spread` and `grow` are how fast each widens, in m/s.
 */
const RIBBONS = [
  { side: -1, out: 0.34, spread: 1.15, half: 0.08, grow: 0.3, alpha: 1 },
  { side: 1, out: 0.34, spread: 1.15, half: 0.08, grow: 0.3, alpha: 1 },
  { side: 0, out: 0, spread: 0, half: 0.34, grow: 0.42, alpha: 0.7 },
];
/** Fine drops round the spray, and the grid of each side's sheet of water: along the hull, and out from it */
const DROPS = 220;
const ALONG = 14;
const OUT = 5;
/** Metres a second at which the bow starts to throw spray, and the speed at which it throws the most */
const SPRAY_FROM = 6;
const SPRAY_FULL = 17;

let paints: { foam: THREE.Material; mist: THREE.Material } | undefined;
/** Shared by every boat. Unlit white would shine at night, so both dim with the daylight. */
const paint = () => (paints ??= {
  foam: glowsAtNight(new THREE.MeshBasicMaterial({ map: foamTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 'opacity', 0.95, 0.3),
  mist: glowsAtNight(new THREE.PointsMaterial({ map: dropTexture(), size: 0.09, transparent: true, depthWrite: false }), 'opacity', 0.75, 0.28),
});

interface TrailPoint { x: number; z: number; yaw: number; at: number; run: number; strength: number }

/**
 * The white water round a moving speedboat (#238): a foam trail that stays where the boat has been, so it bends through
 * turns, and spray thrown off both sides of the bow. Everything is drawn in the rig's own space.
 */
export function createBoatWake(L: number, W: number): { group: THREE.Group; update: (v: VehicleState, elapsed: number) => void } {
  const group = new THREE.Group();
  const verts = RIBBONS.length * POINTS * 3; // left edge, middle and right edge, so the foam fades out sideways
  const position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(verts * 4).fill(1), 4);
  const uv = new THREE.BufferAttribute(new Float32Array(verts * 2), 2);
  const index: number[] = [];
  for (let r = 0; r < RIBBONS.length; r++)
    for (let i = 0; i + 1 < POINTS; i++)
      for (const e of [0, 1]) {
        const a = (r * POINTS + i) * 3 + e, b = a + 3;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
  const geometry = new THREE.BufferGeometry().setAttribute('position', position).setAttribute('color', color).setAttribute('uv', uv).setIndex(index);
  const trail = new THREE.Mesh(geometry, paint().foam);
  trail.position.y = 0.36; // the rig rides 0.22 m below the surface (the boat's draft), so the foam lies just above that
  trail.renderOrder = 3;
  trail.frustumCulled = false;
  trail.visible = false;

  const sheetVerts = 2 * (ALONG + 1) * (OUT + 1);
  const sheetPos = new THREE.BufferAttribute(new Float32Array(sheetVerts * 3), 3);
  const sheetColor = new THREE.BufferAttribute(new Float32Array(sheetVerts * 4).fill(1), 4);
  const sheetUv = new THREE.BufferAttribute(new Float32Array(sheetVerts * 2), 2);
  const sheetIndex: number[] = [];
  for (const s of [0, 1])
    for (let i = 0; i < ALONG; i++)
      for (let j = 0; j < OUT; j++) {
        const a = (s * (ALONG + 1) + i) * (OUT + 1) + j, b = a + OUT + 1;
        sheetIndex.push(a, b, a + 1, a + 1, b, b + 1);
      }
  const sheets = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', sheetPos).setAttribute('color', sheetColor).setAttribute('uv', sheetUv).setIndex(sheetIndex), paint().foam);
  sheets.frustumCulled = false;
  sheets.visible = false;
  sheets.renderOrder = 4;
  const drops = new THREE.BufferAttribute(new Float32Array(DROPS * 3), 3);
  const spray = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', drops), paint().mist);
  spray.frustumCulled = false;
  spray.visible = false;
  spray.renderOrder = 5;
  group.add(trail, sheets, spray);

  const points: TrailPoint[] = [];
  let last = -Infinity;
  let run = 0; // metres travelled, which pins the foam's pattern to the water
  const update = (v: VehicleState, elapsed: number) => {
    group.visible = !v.ashore;
    if (v.ashore) {
      points.length = 0;
      return;
    }
    const speed = Math.abs(v.speed);
    const sx = v.pos.x - Math.sin(v.yaw) * L * 0.5, sz = v.pos.z - Math.cos(v.yaw) * L * 0.5;
    const head = points[0];
    if (elapsed < last || (head && Math.hypot(head.x - sx, head.z - sz) > 12)) points.length = 0; // moved by a reload or a tow
    last = elapsed;
    while (points.length && elapsed - points[points.length - 1].at > LIFE) points.pop();
    if (speed > 1.2 && v.speed > 0 && (!points[0] || Math.hypot(points[0].x - sx, points[0].z - sz) >= STEP)) {
      run += points[0] ? Math.hypot(points[0].x - sx, points[0].z - sz) : 0;
      points.unshift({ x: sx, z: sz, yaw: v.yaw, at: elapsed, run, strength: Math.min(1, speed / 9) });
      if (points.length > POINTS - 1) points.length = POINTS - 1;
    }
    trail.visible = points.length > 1;
    if (trail.visible) {
      // the newest foam always starts at the transom, between remembered points too
      const now: TrailPoint = { x: sx, z: sz, yaw: v.yaw, at: elapsed, run: run + (points[0] ? Math.hypot(points[0].x - sx, points[0].z - sz) : 0), strength: speed > 1.2 ? Math.min(1, speed / 9) : 0 };
      const cos = Math.cos(v.yaw), sin = Math.sin(v.yaw);
      RIBBONS.forEach((ribbon, r) => {
        for (let i = 0; i < POINTS; i++) {
          const p = i === 0 ? now : points[Math.min(i - 1, points.length - 1)];
          const age = elapsed - p.at, fade = Math.max(0, 1 - age / LIFE);
          const mid = ribbon.side * (ribbon.out * W + ribbon.spread * age), half = ribbon.half * W + ribbon.grow * age * (0.4 + 0.6 * p.strength);
          for (const e of [0, 1, 2]) {
            const k = (r * POINTS + i) * 3 + e, across = mid + (e - 1) * half;
            const x = p.x + Math.cos(p.yaw) * across - v.pos.x, z = p.z - Math.sin(p.yaw) * across - v.pos.z;
            position.setXYZ(k, x * cos - z * sin, 0, x * sin + z * cos);
            color.setW(k, e === 1 && i <= points.length ? ribbon.alpha * p.strength * fade ** 1.4 * Math.min(1, (now.run - p.run) / 1.1) : 0); // soft where it leaves the hull;
            uv.setXY(k, (e - 1) * half * 0.45 + r * 0.37, p.run * 0.28);
          }
        }
      });
      position.needsUpdate = color.needsUpdate = uv.needsUpdate = true;
    }

    const throwing = THREE.MathUtils.clamp((v.speed - SPRAY_FROM) / (SPRAY_FULL - SPRAY_FROM), 0, 1);
    spray.visible = sheets.visible = throwing > 0;
    if (!spray.visible) return;
    const push = 0.35 + 0.65 * throwing;
    /** Just outside the hull's side, `u` of the way back from where the lifted bow meets the water */
    const hull = (u: number) => W * (0.42 + 0.1 * Math.min(1, u * 2.5));
    const zAt = (u: number) => L * (0.17 - 0.66 * u);
    for (const s of [0, 1])
      for (let i = 0; i <= ALONG; i++) {
        const u = i / ALONG, lift = 0.34 * push * Math.sin(Math.PI * Math.min(1, u * 1.1)), reach = (0.1 + 1.6 * u) * push;
        const ripple = 0.85 + 0.15 * Math.sin(elapsed * 23 + i * 1.7 + s * 2);
        for (let j = 0; j <= OUT; j++) {
          const w = j / OUT, k = (s * (ALONG + 1) + i) * (OUT + 1) + j;
          sheetPos.setXYZ(k, (s ? 1 : -1) * (hull(u) + reach * w), 0.34 + lift * ripple * Math.sin(Math.PI * w), zAt(u) - 0.5 * w * push);
          sheetColor.setW(k, Math.min(1, u * 3) * (1 - u) ** 0.7 * Math.min(1, 0.3 + w * 2) * (1 - w) ** 0.8 * (0.45 + 0.55 * throwing));
          sheetUv.setXY(k, w * 0.6 + s * 0.5, u * 1.3 - (run + speed * (elapsed - (points[0]?.at ?? elapsed))) * 0.12);
        }
      }
    sheetPos.needsUpdate = sheetColor.needsUpdate = sheetUv.needsUpdate = true;
    for (let i = 0; i < DROPS; i++) {
      const side = i % 2 ? 1 : -1, a = noise(i), b = noise(i + 311), c = noise(i + 727);
      const t = ((elapsed * (1.7 + a * 0.6) + b) % 1) * 0.55; // seconds since this drop left the sheet
      const u = 0.08 + 0.5 * b, y = 0.4 + (0.7 + 1.5 * c) * push * t - 4.9 * t * t;
      const shown = i / DROPS < 0.3 + 0.7 * throwing && y > 0.34; // the rest wait out of sight
      drops.setXYZ(i, side * (hull(u) + (0.3 + (1.6 + 2 * a) * t) * push), shown ? y : -50, zAt(u) - speed * 0.16 * t);
    }
    drops.needsUpdate = true;
  };
  return { group, update };
}

/** A fixed pseudo-random number in 0..1 for `i` */
const noise = (i: number) => {
  const s = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

let foamTex: THREE.Texture | null = null;
/** Broken foam, tiling both ways: soft blotches with darker holes of open water */
function foamTexture(): THREE.Texture | null {
  if (foamTex || typeof document === 'undefined') return foamTex;
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,0.42)';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) {
    const x = noise(i) * N, y = noise(i + 90) * N, r = 2 + noise(i + 180) * 6;
    g.fillStyle = `rgba(255,255,255,${(0.25 + noise(i + 270) * 0.5).toFixed(2)})`;
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  foamTex = new THREE.CanvasTexture(c);
  foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping;
  return foamTex;
}

let dropTex: THREE.Texture | null = null;
function dropTexture(): THREE.Texture | null {
  if (dropTex || typeof document === 'undefined') return dropTex;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d')!;
  const soft = g.createRadialGradient(8, 8, 1, 8, 8, 8);
  soft.addColorStop(0, 'rgba(255,255,255,1)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft;
  g.fillRect(0, 0, 16, 16);
  dropTex = new THREE.CanvasTexture(c);
  return dropTex;
}
