import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import boatUrl from '../../assets/models/boat.glb?url';
import planeUrl from '../../assets/models/plane.glb?url';
import coupeUrl from '../../assets/models/car_coupe.glb?url';
import sedanUrl from '../../assets/models/car_sedan.glb?url';
import policeUrl from '../../assets/models/car_police.glb?url';
import vanUrl from '../../assets/models/car_van.glb?url';
import truckUrl from '../../assets/models/car_truck.glb?url';
import garbageTruckUrl from '../../assets/models/garbageTruck.glb?url';
import towTruckUrl from '../../assets/models/car_tow_truck.glb?url';
import pickupUrl from '../../assets/models/car_pickup.glb?url';
import muscleUrl from '../../assets/models/car_muscle.glb?url';
import offroadUrl from '../../assets/models/car_offroad.glb?url';
import exoticUrl from '../../assets/models/car_exotic.glb?url';
import type { VehicleArchetypeId } from '../data/types';
import { glowsAtNight } from './atmosphere';
import { packCity } from './cityPack';
import { batchStaticMeshes } from './staticBatcher';
import { prewarmAsyncSubtree } from './shaderWarmup';

/** Blender-built vehicle bodies (art/baku/plane.js, boat.js, cars.js and garbageTruck.js): loading, paint and the named moving parts. */
export type VehicleModelKind = VehicleArchetypeId;
type Paint = Record<string, THREE.Material>;

const MODEL_URL: Record<VehicleModelKind, string> = {
  plane: planeUrl, boat: boatUrl,
  coupe: coupeUrl, sedan: sedanUrl, police: policeUrl, van: vanUrl, truck: truckUrl, garbage_truck: garbageTruckUrl,
  tow_truck: towTruckUrl, pickup: pickupUrl, muscle: muscleUrl, offroad: offroadUrl, exotic: exoticUrl,
};
const models: Partial<Record<VehicleModelKind, Promise<THREE.Group>>> = {};

const flat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
const lamp = (color: number, emissiveIntensity: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity });
/** A matt paint that catches a little light of its own after dark */
export const softLight = (color: number, night: number) => glowsAtNight(new THREE.MeshStandardMaterial({ color, emissive: color, roughness: 0.6, flatShading: true }), 'emissiveIntensity', 0, night);

let sharedPaint: Paint | undefined;
/** Paint that is the same on every vehicle; the hull and crew colours are each vehicle's own */
const shared = (): Paint => (sharedPaint ??= {
  trim: flat(0x2d323b, 0.6, 0.35),
  glass: flat(0x2a3c4a, 0.15, 0.55),
  tyre: flat(0x1c1c1e, 0.9, 0.1),
  steel: flat(0xa9b1ba, 0.35, 0.6),
  chrome: flat(0xdbe2ea, 0.25, 0.7),
  vinyl: softLight(0xf3efe4, 0.12), // pale seats and dials catch a little light after dark, so the cockpit reads
  gauge: softLight(0xf3efe4, 0.35),
  teak: flat(0x9a7350, 0.8, 0.05),
  mark: flat(0xc23a2e, 0.6, 0.1),
  screen: new THREE.MeshStandardMaterial({ color: 0x3a566e, roughness: 0.15, metalness: 0.5, flatShading: true, transparent: true, opacity: 0.5, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
  red: lamp(0xff3030, 3),
  green: lamp(0x30ff60, 3),
  white: lamp(0xfff6e0, 2.4),
  landing: glowsAtNight(lamp(0xfff6e0, 0.2), 'emissiveIntensity', 0.2, 2.6), // comes on at night
});

/** This vehicle's own paint. The stripes glow in the crew colour at night, so it reads against dark sky and water (#261). */
export function crewPaint(skin: THREE.Material, accentColor: number, nightGlow: number): Paint {
  const glow = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, roughness: 0.4, flatShading: true });
  return { skin, accent: flat(accentColor, 0.45, 0.2), glow: glowsAtNight(glow, 'emissiveIntensity', 0, nightGlow) };
}

function mergeStaticMaterial(model: THREE.Group, targetMat: THREE.Material, skipSet: Set<THREE.Object3D>): void {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  const sources: THREE.Mesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || skipSet.has(m) || m.material !== targetMat || m.children.length > 0) return;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.morphAttributes = {};
    g.clearGroups();
    parts.push(g);
    sources.push(m);
  });
  if (sources.length >= 2) {
    const merged = mergeGeometries(parts, false);
    if (merged) {
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new THREE.Mesh(merged, targetMat);
      mesh.castShadow = sources.some((s) => s.castShadow);
      mesh.receiveShadow = sources.some((s) => s.receiveShadow);
      model.add(mesh);
      for (const s of sources) s.removeFromParent();
    }
  }
  for (const g of parts) g.dispose();
}

/** The model as exported, shared by every vehicle of its kind: clone it before changing it */
export const loadVehicleModel = (kind: VehicleModelKind): Promise<THREE.Group> => (models[kind] ??= new GLTFLoader().loadAsync(MODEL_URL[kind]).then(({ scene }) => (here[kind] = scene)));
const here: Partial<Record<VehicleModelKind, THREE.Group>> = {};

/**
 * Puts a vehicle's body in `body`, painted, and hands its parts to `ready`. A plain box of `size` stands in until the
 * model has loaded, and stays if it can't.
 */
export function mountVehicleModel(
  kind: VehicleModelKind,
  rigRoot: THREE.Object3D,
  body: THREE.Group,
  paint: Paint,
  size: [number, number, number],
  ready: (part: (name: string) => THREE.Object3D) => void,
  movingPartNames: readonly string[] = [],
  /** `keep`: more materials of its own. `atOnce`: no stand-in when the model is already here, so a car being repainted never blinks. */
  { keep: kept = [], atOnce = false }: { keep?: THREE.Material[]; atOnce?: boolean } = {},
): void {
  const standIn = new THREE.Mesh(new THREE.BoxGeometry(...size), paint.skin);
  standIn.position.y = size[1] / 2;
  standIn.onBeforeRender = () => {}; // keeps the static batcher off it: a show car's box, once merged into the city, could never be taken away
  body.add(standIn);
  const mount = (scene: THREE.Group) => {
      const model = scene.clone();
      const unpainted: THREE.Mesh[] = []; // a stripe this car hasn't got
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const { name } = mesh.material as THREE.Material;
        if (name === 'pin' && !paint.pin) return void unpainted.push(mesh);
        mesh.material = paint[name] ?? shared()[name] ?? mesh.material;
        mesh.userData.paint = name;
        mesh.castShadow = name !== 'screen' && name !== 'glass';
        mesh.receiveShadow = true;
      });
      for (const m of unpainted) m.removeFromParent();
      const skipSubtrees = movingPartNames
        .map((n) => model.getObjectByName(n))
        .filter((o): o is THREE.Object3D => Boolean(o));
      const skipSet = new Set<THREE.Object3D>();
      for (const sub of skipSubtrees) sub.traverse((o) => skipSet.add(o));
      if (paint.skin) mergeStaticMaterial(model, paint.skin, skipSet);
      if (paint.glow) mergeStaticMaterial(model, paint.glow, skipSet);
      // the skin, glow, siren lights and roof beacons change at runtime, so they keep their own materials
      const keep = [paint.skin, paint.glow, paint.sirenL, paint.sirenR, paint.beaconL, paint.beaconR, ...kept];
      batchStaticMeshes(model, keep, { skipSubtrees, singleCell: true });
      packCity(model, keep, { skip: skipSubtrees, singleCell: true, tag: 'car' });
      body.remove(standIn);
      standIn.geometry.dispose();
      body.add(model);
      delete rigRoot.userData.occlusionFade; // the see-through fade lists a rig's materials once: list the new ones
      ready((name) => model.getObjectByName(name) ?? new THREE.Object3D());
      rigRoot.updateWorldMatrix(true, true); // a show car's building has stopped placing its contents by now (holdStill)
      prewarmAsyncSubtree(model, true);
  };
  const scene = atOnce && here[kind];
  if (scene) return mount(scene);
  loadVehicleModel(kind).then(mount).catch((err) => {
    delete models[kind]; // try again for the next one
    console.warn(`Could not load the ${kind} model`, err);
  });
}

/** Resolves once every vehicle model asked for so far has loaded or failed (for captures) */
export const vehicleModelsSettled = (): Promise<unknown> => Promise.allSettled(Object.values(models));
