import * as THREE from 'three';
import { PRIZE_OUT_SEC, RARITY_STYLE, type CrateRarity } from '../sim/lockedCrates';
import { litByTunnel, TUNNEL_UNIFORMS } from './tunnelLight';

/**
 * What comes out of a crate on the Cracker's bench (#15): the prize floats up in a glow of its rarity's colour, which
 * lights the whole den while its lamps sink, then drifts to whoever paid. The rarer it is, the more there is of everything, and the better
 * ones add something of their own: rays, a shock ring, stars circling it, a fountain of gold. All of it follows from the
 * seconds since the lid gave, so every player sees the same.
 */
interface Show {
  /** Strength of the glow, its rays and the shaft out of the crate */
  glow: number; rays: number; shaft: number;
  /** Light on the room, and how far the lamps sink to let it show */
  light: number; dim: number;
  motes: number; sparks: number; stars: number; coins: number; rings: number;
  /** Longest side of the prize while it floats (m) */
  size: number;
}
const SHOWS: Record<CrateRarity, Show> = {
  scrap: { glow: 0.4, rays: 0, shaft: 0.13, light: 1, dim: 0.12, motes: 14, sparks: 0, stars: 0, coins: 0, rings: 0, size: 0.58 },
  street: { glow: 0.65, rays: 0.12, shaft: 0.35, light: 2.3, dim: 0.3, motes: 30, sparks: 14, stars: 0, coins: 0, rings: 0, size: 0.56 },
  chrome: { glow: 0.8, rays: 0.6, shaft: 0.5, light: 4.2, dim: 0.45, motes: 60, sparks: 50, stars: 0, coins: 0, rings: 1, size: 0.62 },
  prototype: { glow: 0.85, rays: 1.2, shaft: 0.6, light: 5.6, dim: 0.6, motes: 100, sparks: 110, stars: 26, coins: 0, rings: 2, size: 0.68 },
  mythic: { glow: 0.6, rays: 2.1, shaft: 0.55, light: 7, dim: 0.68, motes: 110, sparks: 200, stars: 40, coins: 60, rings: 3, size: 0.92 },
};
const MOST = SHOWS.mythic;

/** Where the prize floats, over the bench (m over the floor) */
const HOVER = 1.84;
/** When it leaves for its new owner */
const LEAVE_SEC = PRIZE_OUT_SEC - 0.45;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const c = clamp01(x); return c * c * (3 - 2 * c); };

const ADDED = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const;

/** Glow and rays on a square that always faces you, a little behind the prize */
const AURA_VERTEX = `varying vec2 vAt; uniform float wide;
void main() { vAt = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * wide; mv.z -= 0.35; gl_Position = projectionMatrix * mv; }`;
const AURA_FRAGMENT = `varying vec2 vAt; uniform vec3 color; uniform float glow; uniform float rays; uniform float t;
float fan(float a, float n, float turn) { return pow(0.5 + 0.5 * cos(a * n + turn), 5.0); }
void main() {
  float r = length(vAt), a = atan(vAt.y, vAt.x), edge = 1.0 - smoothstep(0.55, 1.0, r);
  float light = glow * (0.75 * exp(-r * r * 26.0) + 0.42 * exp(-r * 4.6));
  float beams = fan(a, 7.0, t * 0.7) * (0.65 + 0.35 * sin(a * 3.0 + t)) + 0.7 * fan(a, 11.0, -t * 0.5);
  light += rays * beams * 0.5 * exp(-r * 2.3) * smoothstep(0.04, 0.22, r);
  gl_FragColor = vec4((color + vec3(0.3) * exp(-r * r * 30.0)) * light * edge, 1.0);
}`;

/** The shaft of light out of the open crate, soft at its sides */
const SHAFT_VERTEX = 'varying float vUp; varying vec3 vN; varying vec3 vTo; void main() { vUp = uv.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vTo = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }';
const SHAFT_FRAGMENT = 'varying float vUp; varying vec3 vN; varying vec3 vTo; uniform vec3 color; uniform float power; void main() { float side = abs(dot(normalize(vN), vTo)); gl_FragColor = vec4(color * power * pow(1.0 - vUp, 1.6) * side * side * side * smoothstep(0.0, 0.12, vUp) * 0.9, 1.0); }';

/** Rings running out over the bench, one after another */
const RING_VERTEX = 'varying vec2 vAt; void main() { vAt = position.xy * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const RING_FRAGMENT = `varying vec2 vAt; uniform vec3 color; uniform float t; uniform float rings;
void main() {
  float r = length(vAt), sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float age = (t - 0.18 - float(i) * 0.55) / 0.85;
    if (float(i) >= rings || age <= 0.0 || age >= 1.0) continue;
    float at = 1.0 - pow(1.0 - age, 2.5), d = (r - at * 0.92) / (0.02 + 0.05 * age);
    sum += exp(-d * d) * (1.0 - age);
  }
  gl_FragColor = vec4(color * sum * 1.5, 1.0);
}`;

type Flight = 'mote' | 'spark' | 'star' | 'coin';
/** Each speck's place at second t, from four random numbers of its own. Origin: the mouth of the crate */
const FLIGHTS: Record<Flight, string> = {
  mote: `float age = fract(t * (0.4 + seed.w * 0.25) + seed.x), a = seed.y * 6.2832 + t * 0.7, r = 0.1 + 0.42 * seed.z * (0.35 + age);
    p = vec3(cos(a) * r, age * 1.25 - 0.05, sin(a) * r * 0.8); fade = sin(age * 3.1416) * step(seed.x * 0.5, t); size = 0.014 + 0.018 * seed.w;`,
  spark: `float age = t - 0.12 - seed.x * 0.3, life = 0.8 + seed.w * 0.6, a = seed.y * 6.2832, out_ = 0.25 + 1.15 * seed.z;
    p = vec3(cos(a) * out_ * age, (2.1 + seed.w * 1.9) * age - 2.6 * age * age, sin(a) * out_ * age); fade = age < 0.0 ? 0.0 : 1.0 - smoothstep(0.35, 1.0, age / life); size = 0.02 + 0.022 * seed.x;`,
  star: `float two = step(0.5, seed.x), a = seed.y * 6.2832 + t * (two > 0.5 ? 1.9 : -1.5), r = 0.58 + 0.07 * seed.z, tilt = two > 0.5 ? 0.45 : -0.6;
    p = vec3(cos(a) * r, sin(a) * r * tilt + lift, sin(a) * r); fade = smoothstep(0.7, 1.3, t) * (0.45 + 0.55 * sin(t * 6.0 + seed.w * 30.0)); size = 0.03 + 0.02 * seed.w;`,
  coin: `float age = mod(t - 0.2 - seed.x * 1.5, 1.5), a = seed.y * 6.2832, out_ = 0.55 + 0.6 * seed.z;
    p = vec3(cos(a) * out_ * age, (2.7 + seed.w * 1.0) * age - 2.9 * age * age, sin(a) * out_ * age); fade = step(0.2 + seed.x * 1.5, t) * (1.0 - smoothstep(1.2, 1.45, age)); size = 0.05 + 0.02 * seed.w;`,
};
const speckVertex = (flight: Flight) => `attribute vec4 seed; uniform float t; uniform float lift; uniform float tall; varying float vFade; varying vec4 vSeed;
void main() { vec3 p; float fade; float size; ${FLIGHTS[flight]} vFade = fade; vSeed = seed; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = fade > 0.0 ? size * 2.0 * projectionMatrix[1][1] * tall * 0.5 / max(0.2, -mv.z) : 0.0; }`;
const SPECK = `varying float vFade; varying vec4 vSeed; uniform vec3 color; uniform float t; uniform float power;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), star = exp(-r * r * 5.0) + 0.5 * exp(-abs(q.x) * 14.0 - abs(q.y) * 3.0) + 0.5 * exp(-abs(q.y) * 14.0 - abs(q.x) * 3.0);
  gl_FragColor = vec4(mix(color, vec3(1.0), 0.25 + 0.45 * vSeed.z) * star * (1.0 - smoothstep(0.8, 1.0, r)) * vFade * power, 1.0); }`;
/** Gold that turns over as it falls: solid, unlike the rest */
const COIN = `varying float vFade; varying vec4 vSeed; uniform float t; uniform float power;
void main() { float turn = cos(t * (7.0 + vSeed.z * 6.0) + vSeed.y * 6.2832); vec2 q = (gl_PointCoord * 2.0 - 1.0); q.x /= max(0.12, abs(turn)); float r = length(q);
  if (r > 0.95 || vFade * power < 0.35) discard;
  gl_FragColor = vec4(mix(vec3(0.3, 0.1, 0.004), vec3(0.62, 0.3, 0.02), abs(turn)) * (r > 0.7 ? 0.6 : 1.0) + vec3(0.3, 0.22, 0.08) * pow(abs(turn), 24.0), 1.0);
  #include <colorspace_fragment>
}`;

/** The same specks in every game */
function seeds(n: number, from: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), v = new Float32Array(n * 4);
  let s = from;
  for (let i = 0; i < v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; v[i] = s / 2 ** 32; }
  g.setAttribute('seed', new THREE.BufferAttribute(v, 4));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

export interface CrateBurst {
  readonly root: THREE.Group;
  /** `since`: seconds since the lid gave, or null for nothing. `mouth`: how high the crate's opening is */
  update(since: number | null, rarity: CrateRarity, prizeId: string, mouth: number): void;
  /** The prizes' models, by loot id, once they have loaded */
  prizes(models: THREE.Object3D): void;
}

export function createCrateBurst(): CrateBurst {
  const root = new THREE.Group();
  root.visible = false;
  const color = { value: new THREE.Color() }, t = { value: 0 }, power = { value: 0 }, lift = { value: 0 }, tall = { value: 720 };
  const shaded = (geometry: THREE.BufferGeometry, vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, side: THREE.Side = THREE.FrontSide) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...ADDED, vertexShader, fragmentShader, side, uniforms: { color, t, ...uniforms } }));
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const glow = { value: 0 }, rays = { value: 0 }, shaftPower = { value: 0 }, rings = { value: 0 };
  const aura = shaded(new THREE.PlaneGeometry(1, 1), AURA_VERTEX, AURA_FRAGMENT, { glow, rays, wide: { value: 3.2 } });
  const shaft = shaded(new THREE.CylinderGeometry(0.62, 0.2, 1.5, 24, 1, true).translate(0, 0.75, 0), SHAFT_VERTEX, SHAFT_FRAGMENT, { power: shaftPower }, THREE.DoubleSide);
  const ring = shaded(new THREE.PlaneGeometry(2.8, 2.8).rotateX(-Math.PI / 2), RING_VERTEX.replace('position.xy * 2.0', 'position.xz / 1.4'), RING_FRAGMENT, { rings }, THREE.DoubleSide);
  const specks = (['mote', 'spark', 'star', 'coin'] as const).map((flight, i) => {
    const solid = flight === 'coin';
    const points = new THREE.Points(seeds(MOST[`${flight}s`], 7 + i * 101), new THREE.ShaderMaterial({
      ...(solid ? { toneMapped: false } : ADDED), vertexShader: speckVertex(flight), fragmentShader: solid ? COIN : SPECK, uniforms: { color, t, power, lift, tall },
    }));
    points.frustumCulled = false;
    points.onBeforeRender = (renderer) => { tall.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height; };
    root.add(points);
    return { flight, points };
  });

  const held = new Map<string, THREE.Group>(), world = new THREE.Vector3();
  const TUNNEL_GLOW = TUNNEL_UNIFORMS.tunnelGlow.value;
  return {
    root,
    prizes(models) {
      const paint = new Map<THREE.Material, THREE.Material>();
      for (const source of [...models.children]) {
        const model = source.clone(), box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), prize = new THREE.Group();
        model.position.sub(box.getCenter(new THREE.Vector3()));
        // it lights itself: lamps under the road would leave it brown
        model.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const m = o.material as THREE.MeshStandardMaterial;
          if (!paint.has(m)) paint.set(m, litByTunnel(m.clone(), { key: '-prize', light: '(vec3(0.5) + vec3(0.95) * max(0.0, dot(normal, normalize(vec3(0.35, 0.65, 0.65)))))' }));
          o.material = paint.get(m)!;
        });
        const inner = new THREE.Group();
        inner.add(model);
        inner.scale.setScalar(1 / Math.max(size.y, Math.hypot(size.x, size.z)));
        prize.add(inner);
        prize.visible = false;
        held.set(source.name, prize);
        root.add(prize);
      }
    },
    update(since, rarity, prizeId, mouth) {
      root.visible = since !== null && since < PRIZE_OUT_SEC + 0.4;
      TUNNEL_GLOW.w = TUNNEL_UNIFORMS.tunnelDim.value = 0;
      if (since === null || !root.visible) return;
      const show = SHOWS[rarity], up = 1 - (1 - clamp01((since - 0.15) / 1.15)) ** 3, gone = smooth((since - LEAVE_SEC) / 0.45);
      const flash = since > 0.08 ? Math.exp(-(since - 0.08) * 4.5) : 0, on = smooth((since - 0.05) / 0.3) * (1 - smooth((since - PRIZE_OUT_SEC + 0.15) / 0.4));
      const breath = 1 + 0.07 * Math.sin(since * 3.4);
      color.value.set(RARITY_STYLE[rarity].color);
      t.value = since;
      power.value = on;
      const float = Math.sin(since * 2.1) * 0.025 * up;
      const y = THREE.MathUtils.lerp(mouth - 0.12, HOVER, up) + float;
      for (const [id, prize] of held) {
        prize.visible = id === prizeId && since > 0.12 && gone < 1;
        if (!prize.visible) continue;
        // up out of the crate with a turn and a half, then swaying, its front to you; at the end down to the customer
        prize.position.set(-0.5 * gone, y - 0.75 * gone, 1.15 * gone);
        prize.rotation.set(0.12, -0.25 + (1 - up) * -9 + 0.5 * Math.sin(Math.max(0, since - 1) * 1.6), 0);
        prize.scale.setScalar(show.size * (0.3 + 0.7 * up) * (1 - 0.75 * gone));
        aura.position.copy(prize.position);
      }
      glow.value = show.glow * on * breath * (1 - gone * 0.6) + show.glow * flash * 0.5;
      rays.value = show.rays * on * up * (1 - gone);
      shaft.position.y = mouth;
      shaftPower.value = show.shaft * on * breath * (1 - gone);
      ring.position.y = mouth + 0.05;
      ring.visible = show.rings > 0;
      rings.value = show.rings;
      lift.value = y - mouth;
      for (const { flight, points } of specks) {
        points.position.y = mouth;
        points.geometry.setDrawRange(0, show[`${flight}s`]);
        points.visible = show[`${flight}s`] > 0;
      }
      root.localToWorld(world.set(0, y, 0.15));
      TUNNEL_GLOW.set(world.x, world.y - 0.2, world.z, show.light * (on * breath * (1 - gone * 0.7) + flash * 0.6));
      TUNNEL_UNIFORMS.tunnelDim.value = show.dim * on;
      TUNNEL_UNIFORMS.tunnelGlowColor.value.copy(color.value);
    },
  };
}
