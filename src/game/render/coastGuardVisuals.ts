import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CityConfig } from '../data/types';
import { glowsAtNight, radialTexture } from './atmosphere';
import coastGuardBoatUrl from '../../assets/models/coastGuardBoat.glb?url';

const DROP_SITE_IDS = ['smuggle_drop_lighthouse', 'smuggle_drop_cay', 'smuggle_drop_rocky'] as const;

interface PatrolInstance {
  siteId: string;
  phase: number;
  padX: number;
  padZ: number;
  seaCenterX: number;
  seaCenterZ: number;
  hullRoot: THREE.Group;
  boatTilt: THREE.Group;
  beamPivot: THREE.Group;
  beamMat: THREE.ShaderMaterial;
  spotDisc: THREE.Mesh;
  spotMat: THREE.MeshBasicMaterial;
  wakeMat: THREE.MeshBasicMaterial;
  redBeaconMat: THREE.MeshStandardMaterial | null;
  blueBeaconMat: THREE.MeshStandardMaterial | null;
}

/** How long the patrol takes to change pace when curfew starts or ends */
const CURFEW_EASE_SEC = 5;

/** Metres west of the pad the light may sweep, where a cliff would swallow it */
const SWEEP_WEST_LIMIT: Record<string, number> = { smuggle_drop_rocky: 14 };

const loader = new GLTFLoader();
let boatTemplatePromise: Promise<THREE.Group | null> | null = null;
function loadBoatTemplate(): Promise<THREE.Group | null> {
  if (!boatTemplatePromise) {
    boatTemplatePromise = loader
      .loadAsync(coastGuardBoatUrl)
      .then((gltf) => gltf.scene)
      .catch(() => null);
  }
  return boatTemplatePromise;
}

function hashPhase(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 360) * (Math.PI / 180);
}

const GLOW_MAT_CONFIG: Record<string, { color: number; day: number; night: number }> = {
  glass_dark: { color: 0xffc878, day: 0.02, night: 0.58 },
  cabin_glow: { color: 0xffd28a, day: 0.05, night: 0.55 },
  lens_glow: { color: 0xfff8dc, day: 0.35, night: 1.4 },
  beacon_red: { color: 0xef4444, day: 0.25, night: 1.5 },
  beacon_blue: { color: 0x3b82f6, day: 0.25, night: 1.5 },
};

function treatBoatMaterials(root: THREE.Object3D): {
  redBeaconMat: THREE.MeshStandardMaterial | null;
  blueBeaconMat: THREE.MeshStandardMaterial | null;
} {
  let redBeaconMat: THREE.MeshStandardMaterial | null = null;
  let blueBeaconMat: THREE.MeshStandardMaterial | null = null;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = mats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const copy = m.clone();
      copy.flatShading = true;
      const cfg = GLOW_MAT_CONFIG[copy.name];
      if (cfg) {
        copy.emissive.setHex(cfg.color);
        if (copy.name === 'beacon_red') redBeaconMat = copy;
        else if (copy.name === 'beacon_blue') blueBeaconMat = copy;
        else glowsAtNight(copy, 'emissiveIntensity', cfg.day, cfg.night);
      } else {
        copy.emissive.setHex(0x000000);
        copy.emissiveIntensity = 0;
      }
      copy.needsUpdate = true;
      return copy;
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
  return { redBeaconMat, blueBeaconMat };
}

function makeWakeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 128, 256);
  // Soft tapered V-wake foam (bright right behind stern at top y=0, fading cleanly to transparent at bottom y=256)
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(64, 0, 64 + side * 52, 240);
    grad.addColorStop(0, 'rgba(235, 246, 255, 0.75)');
    grad.addColorStop(0.55, 'rgba(210, 232, 255, 0.32)');
    grad.addColorStop(1, 'rgba(200, 228, 255, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64 + side * 14, 10);
    ctx.lineTo(64 + side * 54, 235);
    ctx.stroke();
  }
  const core = ctx.createLinearGradient(64, 0, 64, 180);
  core.addColorStop(0, 'rgba(230, 244, 255, 0.45)');
  core.addColorStop(1, 'rgba(230, 244, 255, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(48, 0);
  ctx.lineTo(80, 0);
  ctx.lineTo(96, 180);
  ctx.lineTo(32, 180);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeBeamShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(0xffdf9a) },
      uOpacity: { value: 0.04 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vViewPos;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPos = viewMatrix * wp;
        vViewPos = mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vViewPos;
      varying vec3 vNormalView;
      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(-vViewPos);
        float rim = pow(abs(dot(N, V)), 3.2);
        float lenFade = pow(vUv.y, 1.5) * smoothstep(1.0, 0.88, vUv.y);
        float groundFade = smoothstep(0.15, 1.8, vWorldPos.y);
        float alpha = uOpacity * rim * lenFade * groundFade;
        gl_FragColor = vec4(uColor * alpha, 1.0);
      }
    `,
  });
}

/**
 * Visible, animated 1980s Coast Guard patrol cutters with volumetric sweeping searchlights
 * guarding all 3 offshore smuggling drop islands (Rule 5 site-derived placements).
 */
export function createCoastGuardVisuals(city: CityConfig): {
  group: THREE.Group;
  update(elapsedSec: number, inCurfew: boolean, nightFactor: number): void;
} {
  const group = new THREE.Group();
  group.name = 'coast_guard_patrol_boats';
  const waterY = city.waterY;
  const patrols: PatrolInstance[] = [];

  const discTex = radialTexture();
  const wakeTex = makeWakeTexture();

  // Offshore north-water patrol arcs derived from each island drop site (guaranteed deep water)
  const seaOffsetZBySite: Record<string, number> = {
    smuggle_drop_lighthouse: -82,
    smuggle_drop_cay: -72,
    smuggle_drop_rocky: -86,
  };

  for (const siteId of DROP_SITE_IDS) {
    const site = city.sites.find((s) => s.id === siteId);
    const drop = site?.nodes.drop;
    if (!drop) continue;

    const seaCenterX = drop.x;
    const seaCenterZ = drop.z + (seaOffsetZBySite[siteId] ?? -80);

    const hullRoot = new THREE.Group();
    hullRoot.position.set(seaCenterX, waterY, seaCenterZ);
    const boatTilt = new THREE.Group();
    hullRoot.add(boatTilt);
    group.add(hullRoot);

    // Soft tapered V-wake foam behind stern (-Z local)
    const wakeMat = new THREE.MeshBasicMaterial({
      map: wakeTex ?? undefined,
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const wakeGeo = new THREE.PlaneGeometry(6.8, 19.0);
    const wake = new THREE.Mesh(wakeGeo, wakeMat);
    wake.rotation.x = -Math.PI / 2;
    wake.rotation.z = Math.PI;
    wake.position.set(0, 0.14, -14.2);
    hullRoot.add(wake);

    // Searchlight pivot mounted at the cabin roof housing (local y=3.72, z=1.2)
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 3.72, 1.2);
    hullRoot.add(beamPivot);

    // Soft Fresnel-feathered volumetric cone matching the streetlamp cones on the island
    const beamLen = 92;
    const coneRadius = 3.6;
    const beamGeo = new THREE.CylinderGeometry(0.32, coneRadius, beamLen, 32, 16, true);
    beamGeo.translate(0, -beamLen * 0.5, 0);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = makeBeamShaderMaterial();
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamPivot.add(beamMesh);

    // Soft glowing searchlight hotspot disc sliding over the water/shoreline
    const spotMat = new THREE.MeshBasicMaterial({
      map: discTex ?? undefined,
      color: 0xfff1ba,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    });
    const spotDisc = new THREE.Mesh(new THREE.CircleGeometry(15, 24), spotMat);
    spotDisc.rotation.x = -Math.PI / 2;
    spotDisc.position.set(drop.x, 0.14, drop.z);
    group.add(spotDisc);

    const entry: PatrolInstance = {
      siteId,
      phase: hashPhase(siteId),
      padX: drop.x,
      padZ: drop.z,
      seaCenterX,
      seaCenterZ,
      hullRoot,
      boatTilt,
      beamPivot,
      beamMat,
      spotDisc,
      spotMat,
      wakeMat,
      redBeaconMat: null,
      blueBeaconMat: null,
    };
    patrols.push(entry);

    void loadBoatTemplate().then((template) => {
      if (!template) return;
      const model = template.clone(true);
      const mats = treatBoatMaterials(model);
      entry.redBeaconMat = mats.redBeaconMat;
      entry.blueBeaconMat = mats.blueBeaconMat;
      boatTilt.add(model);
    });
  }

  const targetVec = new THREE.Vector3();
  // Curfew speeds the patrol up, so angles are added up frame by frame and the change eases in: scaling the whole
  // elapsed time by a new speed would make the boats jump
  let lastSec = 0;
  let patrolAngle = 0;
  let sweepAngle = 0;
  let alert: number | null = null;
  const update = (elapsedSec: number, inCurfew: boolean, nightFactor: number) => {
    const clampedNight = Math.max(0, Math.min(1, nightFactor));
    const dt = Math.max(0, elapsedSec - lastSec);
    lastSec = elapsedSec;
    const target = inCurfew ? 1 : 0;
    alert = alert === null ? target : alert + Math.max(-dt / CURFEW_EASE_SEC, Math.min(dt / CURFEW_EASE_SEC, target - alert));
    const ease = (day: number, curfew: number) => day + (curfew - day) * alert!;
    const speed = ease(0.15, 0.26);
    patrolAngle += speed * dt;
    sweepAngle += ease(0.42, 0.72) * dt;
    const sweepAmpX = ease(36, 26);
    const patrolHalfX = 56;
    const patrolHalfZ = 14;

    for (const p of patrols) {
      // Smooth cusp-free offshore ellipse patrol staying strictly in deep north bay water
      const t = patrolAngle + p.phase;
      const bx = p.seaCenterX + Math.cos(t) * patrolHalfX;
      const bz = p.seaCenterZ + Math.sin(t) * patrolHalfZ;
      const vx = -Math.sin(t) * patrolHalfX * speed;
      const vz = Math.cos(t) * patrolHalfZ * speed;
      p.hullRoot.position.set(bx, waterY + Math.sin(elapsedSec * 1.6 + p.phase) * 0.08, bz);
      p.hullRoot.rotation.y = Math.atan2(vx, vz);

      // Gentle pitch & roll wave bob
      p.boatTilt.rotation.z = Math.sin(elapsedSec * 1.9 + p.phase) * 0.032;
      p.boatTilt.rotation.x = Math.cos(elapsedSec * 1.35 + p.phase) * 0.022;

      // Sweeping spotlight target arcing across the island drop pad shoreline (aimed above y=0 plateau)
      const west = Math.min(sweepAmpX, SWEEP_WEST_LIMIT[p.siteId] ?? sweepAmpX);
      const sweepOffset = ((Math.sin(sweepAngle + p.phase) + 1) / 2) * (sweepAmpX + west) - west;
      const tx = p.padX + sweepOffset;
      const tz = p.padZ;
      targetVec.set(tx, 1.4, tz);
      p.beamPivot.lookAt(targetVec);

      const dist = Math.hypot(tx - bx, tz - bz);
      const scaleZ = Math.max(0.55, Math.min(1.45, dist / 92));
      p.beamPivot.scale.set(ease(1.0, 1.2), ease(1.0, 1.2), scaleZ);

      p.spotDisc.position.set(tx, 0.14, tz);
      p.spotDisc.scale.setScalar(ease(1.0, 1.25));

      // Soft feathered volumetric night beam matching island streetlamp haze
      p.beamMat.uniforms.uOpacity.value = 0.02 + clampedNight * ease(0.28, 0.4);
      p.spotMat.opacity = 0.04 + clampedNight * ease(0.2, 0.28);
      p.wakeMat.opacity = 0.42 + clampedNight * 0.12;

      // Alternating red/blue law-enforcement rooftop beacon pulse (keep both readable on any frame)
      const strobe = Math.sin(elapsedSec * 7.5 + p.phase);
      const hi = 0.22 + clampedNight * 1.35;
      const lo = 0.14 + clampedNight * 0.42;
      if (p.redBeaconMat) p.redBeaconMat.emissiveIntensity = strobe > 0 ? hi : lo;
      if (p.blueBeaconMat) p.blueBeaconMat.emissiveIntensity = strobe <= 0 ? hi : lo;
    }
  };

  return { group, update };
}
