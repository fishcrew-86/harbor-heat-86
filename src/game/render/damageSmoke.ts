import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import type { RoadKind } from '../data/roadLayout';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { glowsAtNight } from './atmosphere';
import { LAMP_FRAGMENT, LAMP_UNIFORMS } from './lampLight';

/**
 * The smoke off a damaged car's engine (#771): a column of soft puffs that leave the front of the car, swell, rise well
 * clear of its roof, drift back as it drives and thin out into nothing. The worse the damage, the more puffs, the bigger,
 * the denser and the darker; a wreck pours black smoke. Puffs are lit, and glow a little after dark so they read against
 * the sky. Each is a see-through sheet that faces the camera with a cloud drawn on it by the shader, and a car's are one draw.
 */
export interface DamageSmoke {
  group: THREE.Group;
  /** Where each puff is in the body's space, how wide it looks (m) and how solid (0 to 1): what the shader is given */
  puffs: readonly Puff[];
  update: (v: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled' | 'speed'>, elapsed: number) => void;
}
interface Puff { at: THREE.Vector3; size: number; alpha: number }

const PUFFS = 26;
/** Seconds a puff takes from the engine to gone */
const LIFE = 2.8;
/** The cloud thins out toward its rim, so its sheet is this much wider than the puff looks */
const SHEET = 1.45;
// one shape for every car, so a plain BufferGeometry: removeRig frees any other kind along with the first car that goes
const shape = new THREE.BufferGeometry().copy(new THREE.PlaneGeometry(1, 1));

/** Grey for a hurt car, charcoal for a badly hurt one, black for a wreck */
const TIERS = [0xb9bcc1, 0x74777d, 0x5a5c62];
/** What each shade glows after dark: a dim grey even for the black, so it still shows over a dark street */
const NIGHT_GLOW = [0xa9adb3, 0x7c8188, 0x565a61];

/** Billows that repeat without a seam: how dense, and which way they slope across and up */
let billows: THREE.DataTexture | undefined;
function billowMap(): THREE.DataTexture {
  if (billows) return billows;
  const N = 128, height = new Float32Array(N * N);
  const dot = (x: number, y: number, o: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + o * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let sum = 0, weight = 0.5;
    for (let cells = 4; cells <= 32; cells *= 2, weight /= 2) {
      const u = (x / N) * cells, v = (y / N) * cells, x0 = Math.floor(u), y0 = Math.floor(v), fx = ease(u - x0), fy = ease(v - y0);
      const at = (i: number, j: number) => dot((x0 + i) % cells, (y0 + j) % cells, cells);
      sum += weight * ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy);
    }
    height[y * N + x] = sum / 0.9375;
  }
  const px = new Uint8Array(N * N * 4), byte = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = (i: number, j: number) => height[((y + j + N) % N) * N + ((x + i + N) % N)];
    px.set([byte((h(0, 0) - 0.5) * 1.5 + 0.5), byte(0.5 - (h(1, 0) - h(-1, 0)) * 3), byte(0.5 - (h(0, 1) - h(0, -1)) * 3), 255], (y * N + x) * 4);
  }
  billows = new THREE.DataTexture(px, N, N);
  billows.wrapS = billows.wrapT = THREE.RepeatWrapping;
  billows.magFilter = THREE.LinearFilter;
  billows.minFilter = THREE.LinearMipmapLinearFilter;
  billows.generateMipmaps = true;
  billows.needsUpdate = true;
  return billows;
}

/**
 * Turns a lit material into smoke. An instance's matrix holds a puff, not a transform: width, turn, age and dice in the
 * first column, solidity in the second, and its place in the last. `lies`: it lies on the ground, and thins out over this
 * height (m), so that the ground cuts no line through it.
 */
function smokes(material: THREE.MeshLambertMaterial, lies = 0): THREE.MeshLambertMaterial {
  // Mixed in as any see-through thing is, but the picture's alpha keeps how much of what stands behind still shows: the
  // haze over town goes by how far off that is, and must not be laid over the smoke in front of it (atmosphere.ts).
  Object.assign(material, {
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LAMP_UNIFORMS, { billows: { value: billowMap() }, lies: { value: lies } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSheet;\nvarying vec4 vPuff;\nvarying vec3 vLampAt;\nvarying float vHigh;')
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = vec3(0.0, 0.0, 1.0);')
      .replace('#include <project_vertex>', /* glsl */ `
	float width = instanceMatrix[0].x;
	vSheet = position.xy * 2.0;
	vPuff = vec4(instanceMatrix[0].y, instanceMatrix[0].z, instanceMatrix[1].x, instanceMatrix[1].y);
	vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
	vLampAt = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
	// thin where the camera is in it
	vPuff.w *= smoothstep(0.3, 1.6, -mvPosition.z);
	mvPosition.xy += position.xy * width;
	vHigh = instanceMatrix[3].y + position.y * width * viewMatrix[1].y;
	gl_Position = projectionMatrix * mvPosition;
	// a puff has depth: it is hidden by what stands in front of its near side, so the bodywork cuts no line across it
	vec4 front = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + width * 0.3, -0.2), 1.0);
	gl_Position.z = front.z / front.w * gl_Position.w;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSheet;\nvarying vec4 vPuff;\nvarying vec3 vLampAt;\nvarying float vHigh;\nuniform float lies;\nuniform sampler2D billows, lampMap;\nuniform vec4 lampFrame;\nuniform float lampGlow;')
      .replace('#include <map_fragment>', /* glsl */ `
	float rim = length(vSheet), age = vPuff.y;
	mat2 turned = mat2(cos(vPuff.x), sin(vPuff.x), -sin(vPuff.x), cos(vPuff.x));
	vec2 on = turned * vSheet;
	// big billows that roll, and small ones that churn faster
	vec4 big = texture2D(billows, on * 0.17 + vec2(vPuff.z, vPuff.z * 1.7 - age * 0.12));
	vec4 fine = texture2D(billows, on * 0.42 + vec2(vPuff.z * 2.3 + age * 0.16, vPuff.z - age * 0.2));
	float lump = big.r * 0.62 + fine.r * 0.38;
	// solid in the middle, and eaten away from the rim in as it gets old
	float cloud = smoothstep(0.0, 0.42, 0.85 - rim + (lump - 0.5) * 1.5 - age * 0.12) * smoothstep(1.0, 0.8, rim);
	diffuseColor.a *= cloud * vPuff.w * (lies > 0.0 ? smoothstep(0.0, lies, vHigh) : 1.0);
	if (diffuseColor.a < 0.004) discard;
	diffuseColor.rgb *= 0.05 + 1.9 * lump * lump * 1.6;`)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
	float faceDirection = 1.0;
	vec2 slope = (big.gb - 0.5) * 1.5 + (fine.gb - 0.5) * 0.9;
	vec3 normal = normalize(vec3(vSheet * 0.9 + slope * 1.6 * turned, 0.6));
	vec3 nonPerturbedNormal = normal;
	totalEmissiveRadiance *= 0.05 + 1.9 * lump * lump * 1.6;
${LAMP_FRAGMENT('0.55')}`);
  };
  return material;
}

let paints: THREE.MeshLambertMaterial[] | undefined;
/** Each shade as the time of day has it. Never drawn: every car copies it onto its own, which can then fade alone (occlusionFade.ts). */
const paint = (tier: number) =>
  (paints ??= TIERS.map((c, i) =>
    // dark smoke glows a dim grey after dark, or it would vanish into the night road
    glowsAtNight(new THREE.MeshLambertMaterial({ color: c, emissive: NIGHT_GLOW[i], transparent: true, depthWrite: false }), 'emissiveIntensity', [0.1, 0.03, 0.02][i], [0.1, 0.1, 0.22][i])
  ))[tier];

/** How bad it is, 0 (just smoking) to 1 (a wreck) */
export function smokeSeverity(v: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled'>): number {
  if (v.disabled || v.health <= 0) return 1;
  const below = SMOKES_BELOW - v.health / v.maxHealth;
  return Math.max(0, Math.min(1, below / SMOKES_BELOW));
}

/** Where a damaged engine's smoke leaves a road vehicle's body, [height, forward]: over the hood, or the short nose of a van or truck */
export const SMOKE_ENGINE: Record<RoadKind, [number, number]> = {
  coupe: [0.85, 1.35], sedan: [0.95, 1.45], police: [0.95, 1.5], muscle: [0.95, 1.55], exotic: [0.8, 1.3],
  pickup: [1.15, 1.75], tow_truck: [1.3, 2.05], offroad: [1.2, 1.5], van: [1.1, 2.15], truck: [1.3, 2.88],
};
/** The garbage truck's cab stands over its engine: the smoke comes up its front, clear of the windshield */
export const GARBAGE_TRUCK_ENGINE: [number, number] = [1.3, 3.1];

let made = 0;
/**
 * `engine`: where the smoke leaves the body, [height, forward] in the body's space, just above the hood or the nose of a
 * van or truck. `roof`: how tall the vehicle is, so the column always tops it.
 */
export function createDamageSmoke(engine: [number, number], roof: number): DamageSmoke {
  const group = new THREE.Group();
  group.name = 'damage-smoke';
  group.visible = false;
  const own = smokes(paint(0).clone());
  const cloud = new THREE.InstancedMesh(shape, own, PUFFS);
  cloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloud.renderOrder = 2; // after the car's glass
  cloud.raycast = () => {};
  group.add(cloud);
  const [y0, z0] = engine;
  // the matrices aren't transforms, so nothing can work this out from them
  cloud.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (y0 + roof + 3.2) / 2, z0 - 2), (roof + 3.2 - y0) / 2 + 4);
  const puffs = Array.from({ length: PUFFS }, (): Puff => ({ at: new THREE.Vector3(), size: 0, alpha: 0 }));
  const cells = cloud.instanceMatrix.array;
  const seed = (made++ * 0.618) % 1; // cars don't puff in step
  let tier = -1;
  return {
    group, puffs,
    update(v, elapsed) {
      const s = smokeSeverity(v);
      const t = s >= 0.75 ? 2 : s >= 0.35 ? 1 : 0;
      if (t !== tier) {
        tier = t;
        own.color.copy(paint(t).color);
        own.emissive.copy(paint(t).emissive);
      }
      own.emissiveIntensity = paint(t).emissiveIntensity;
      const shown = Math.round(18 + s * (PUFFS - 18));
      const rise = roof - y0 + 1.9 + s * 1.3;
      const swell = 1.15 + s * 0.65;
      const trail = Math.max(-4, Math.min(4, v.speed)) * 0.45;
      const solid = 0.62 + s * 0.3;
      for (const [i, p] of puffs.entries()) {
        const phase = (elapsed / LIFE + seed + i / shown) % 1;
        const wob = Math.sin((phase * 5 + i * 1.7) * Math.PI) * 0.18 * phase;
        const drift = ((i * 0.618) % 1) - 0.5; // each puff leans its own way, so the column isn't a stack
        // fast off the engine, slowing as it climbs, then thinning out at the top
        const up = 1 - (1 - phase) * (1 - phase);
        p.at.set(wob + drift * 1.1 * phase, y0 + up * rise, z0 - phase * phase * (0.9 + trail * 1.6) + drift * 0.5 * phase);
        p.size = (0.35 + phase * 1.25) * swell * (0.85 + ((i * 0.381) % 1) * 0.3);
        p.alpha = i >= shown ? 0 : solid * Math.min(1, phase / 0.05) * (1 - THREE.MathUtils.smoothstep(phase, 0.35, 1));
        cells.set([p.alpha > 0 ? p.size * SHEET : 0, i * 2.4 + phase * (i % 2 ? 0.9 : -0.9), phase, 0, i * 0.37 + seed, p.alpha, 0, 0, 0, 0, 0, 0, p.at.x, p.at.y, p.at.z, 1], i * 16);
      }
      cloud.instanceMatrix.needsUpdate = true;
    },
  };
}

const CLOUD_PUFFS = 64;
/** A smoke canister's cloud (#952), from the same puffs: a dome that grows to `radius`, churns and thins out. `show` is 0 to 1. */
export function createSmokeCloud(): { mesh: THREE.InstancedMesh; update: (radius: number, show: number, elapsed: number) => void } {
  const own = smokes(paint(0).clone(), 1.3);
  own.customProgramCacheKey = () => 'smoke-cloud';
  own.color.setHex(0xe4e6e8);
  const mesh = new THREE.InstancedMesh(shape, own, CLOUD_PUFFS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.renderOrder = 3.5; // after the street lamps' beams, or those behind it would shine through
  mesh.raycast = () => {};
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 12);
  const cells = mesh.instanceMatrix.array;
  return {
    mesh,
    update(radius, show, elapsed) {
      own.emissiveIntensity = paint(0).emissiveIntensity * 1.9; // paler than burning oil, right down to its shaded side
      for (let i = 0; i < CLOUD_PUFFS; i++) {
        // spread evenly over the ground, higher towards the middle
        const out = Math.sqrt((i + 0.5) / CLOUD_PUFFS), turn = i * 2.39996 + elapsed * (i % 2 ? 0.05 : -0.04);
        const r = out * radius * 0.8, high = ((i * 0.618) % 1) ** 1.4 * Math.sqrt(1 - out * out * 0.8) * radius * 0.5;
        const size = radius * (0.5 + ((i * 0.381) % 1) * 0.2);
        const churn = Math.sin(elapsed * 0.22 + i * 1.9) * 0.9; // rolls back and forth: an old puff would be eaten away
        cells.set([size * SHEET, i * 2.4 + Math.sin(elapsed * 0.2 + i) * 0.5, churn, 0, i * 0.37, 0.95 * show, 0, 0, 0, 0, 0, 0,
          Math.cos(turn) * r, radius * 0.1 + high + Math.sin(elapsed * 0.5 + i * 1.3) * 0.15, Math.sin(turn) * r, 1], i * 16);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
