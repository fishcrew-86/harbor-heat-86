import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { eraGrade } from './atmosphere';
import { describeSurface } from './surfaceHints';

/**
 * The world's shared Blender models: src/assets/models/art/<family>.glb, built by art/baku/<family>.js. Every named
 * object in a file is one model, standing on y = 0 with its front to +z. They load before the city is built, so the
 * scene code can place them like any other geometry. Without them (tests, a failed download) the code-built shapes show.
 *
 * A material's name says how it is drawn. `metal_`, `gloss_`, `glow_` and `glass_` are finishes; anything else is matte.
 * Callers can recolour a material by its full name ("tint"). Colours and solid finishes are baked into the corners, so a
 * model costs one draw call however many of each it has (glow and glass are drawn apart), and repeats are instances.
 */
export type Finish = 'matte' | 'metal' | 'gloss' | 'glow' | 'glass';
export type Tint = Readonly<Record<string, number>>;
export interface ArtPart { geometry: THREE.BufferGeometry; material: THREE.Material; finish: Finish }
export interface ArtPlacement { model: string; matrix: THREE.Matrix4; tint?: Tint }

const FINISHES: readonly Finish[] = ['metal', 'gloss', 'glow', 'glass'];
const sources = new Map<string, { geometry: THREE.BufferGeometry; slot: string; color: number }[]>();
const built = new Map<string, ArtPart[]>();

const finishOf = (slot: string): Finish => FINISHES.find((f) => slot.startsWith(`${f}_`)) ?? 'matte';

/** Roughness and metalness of the solid finishes */
const SOLID = { matte: [0.85, 0], metal: [0.44, 0.3], gloss: [0.4, 0.02] } as const;
/**
 * A colour's red is 0 to 1, so the solid finish rides on top of it: nothing for matte, 2 more for metal and 4 for gloss.
 * That way every solid part of the city can share a mesh, and joining geometry carries the finish along with the colour.
 */
export const finishMark = (finish: Finish): number => (finish === 'metal' ? 2 : finish === 'gloss' ? 4 : 0);
/** The finish a part is drawn with once its corners are marked */
export const drawnAs = (finish: Finish): Finish => (finish === 'metal' || finish === 'gloss' ? 'matte' : finish);

/**
 * Makes a standard material read the marks, and its clones too: three.js leaves shader changes out of a clone, and one that
 * can't read the marks draws metal in pink. Anything that replaces `onBeforeCompile` outright has to call this again.
 */
export function readsFinish<T extends THREE.MeshStandardMaterial>(material: T): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => `${key}|finish`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    const pick = (i: 0 | 1) => `vFinish > 1.5 ? ${SOLID.gloss[i].toFixed(2)} : vFinish > 0.5 ? ${SOLID.metal[i].toFixed(2)} : ${SOLID.matte[i].toFixed(2)}`;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFinish;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n\tvFinish = floor(vColor.r * 0.5);\n\tvColor.r -= vFinish * 2.0;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFinish;')
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${pick(0)};`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${pick(1)};`);
  };
  describeSurface(material, { marks: true }, before);
  material.clone = () => readsFinish(new THREE.MeshStandardMaterial().copy(material) as T);
  return material;
}

const materials = new Map<Finish, THREE.Material>();
/** One material for everything solid in the city, one for what glows and one for glass */
export function artMaterial(finish: Finish): THREE.Material {
  finish = drawnAs(finish);
  let m = materials.get(finish);
  if (!m) {
    if (finish === 'glow') { m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.userData.batchAsIs = true; }
    else if (finish === 'glass') m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, depthWrite: false });
    else {
      m = readsFinish(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true }));
      m.userData.batchAsIs = true; // the static batcher may join meshes that share it, but not swap it for another
    }
    m.name = `art-${finish}`;
    materials.set(finish, m);
  }
  return m;
}

/** A stuck download must not keep the game from starting */
const PATIENCE_MS = 45_000;
let loading: Promise<void> | undefined;
/** Loads every family once. Never rejects or hangs: a file that won't load in time is reported and its models stay code-built. */
export function loadArtModels(progress?: (done: number, total: number) => void): Promise<void> {
  return (loading ??= (async () => {
    const urls = import.meta.glob<string>('../../assets/models/art/*.glb', { query: '?url', import: 'default', eager: true });
    const loader = new GLTFLoader();
    const files = Object.entries(urls);
    let done = 0;
    let late = false; // once the city is being built, a model that turns up would only be used in half of it
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      new Promise<void>((resolve) => { timer = setTimeout(resolve, PATIENCE_MS); }),
      Promise.all(files.map(async ([file, url]) => {
        try {
          const { scene } = await loader.loadAsync(url);
          if (late) return;
          registerArt(scene);
        } catch (err) {
          console.warn(`Could not load ${file}`, err);
        }
        if (!late) progress?.(++done, files.length);
      })),
    ]);
    clearTimeout(timer);
    late = true;
    if (done < files.length) console.warn(`${files.length - done} model files took too long: showing plain shapes for them`);
  })());
}

/** Adds every model in a loaded file */
export function registerArt(scene: THREE.Object3D): void {
  for (const o of scene.children) register(o);
}

function register(o: THREE.Object3D): void {
  if (sources.has(o.name)) console.warn(`Two art models are called ${o.name}`);
  const parts: { geometry: THREE.BufferGeometry; slot: string; color: number }[] = [];
  o.position.set(0, 0, 0); // files lay their models out in a row; each stands on its own origin
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    if (!(c instanceof THREE.Mesh)) return;
    const geometry = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()) as THREE.BufferGeometry;
    for (const k of Object.keys(geometry.attributes)) if (k !== 'position' && k !== 'normal') geometry.deleteAttribute(k);
    geometry.applyMatrix4(c.matrixWorld);
    const mat = c.material as THREE.MeshStandardMaterial;
    parts.push({ geometry, slot: mat.name, color: mat.color.getHex() });
  });
  sources.set(o.name, parts);
}

export const hasArt = (model: string): boolean => sources.has(model);
export const artNames = (): string[] => [...sources.keys()].sort();

const tintKey = (tint?: Tint) => (tint ? Object.keys(tint).sort().map((k) => `${k}:${tint[k]}`).join() : '');

/** A model's geometry in its own frame: one solid part, and one each for what glows and for glass. Shared: never change or dispose it. */
export function artParts(model: string, tint?: Tint): ArtPart[] {
  const key = `${model}|${tintKey(tint)}`;
  let parts = built.get(key);
  if (parts) return parts;
  const byFinish = new Map<Finish, THREE.BufferGeometry[]>();
  for (const { geometry, slot, color } of sources.get(model) ?? []) {
    const finish = finishOf(slot);
    const c = new THREE.Color(finish === 'glow' ? tint?.[slot] ?? color : eraGrade(tint?.[slot] ?? color));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', geometry.getAttribute('position'));
    g.setAttribute('normal', geometry.getAttribute('normal'));
    const rgb = new Float32Array(geometry.getAttribute('position').count * 3);
    c.r += finishMark(finish);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    byFinish.set(drawnAs(finish), [...(byFinish.get(drawnAs(finish)) ?? []), g]);
  }
  parts = [...byFinish].map(([finish, list]) => ({ finish, geometry: mergeGeometries(list), material: artMaterial(finish) }));
  built.set(key, parts);
  return parts;
}

/** One free-standing copy, for something that moves or is looked at alone */
export function artModel(model: string, tint?: Tint): THREE.Group {
  const group = new THREE.Group();
  group.name = `art:${model}`;
  for (const { geometry, material, finish } of artParts(model, tint)) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = finish !== 'glass' && finish !== 'glow';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Draws every placement under `parent`, one InstancedMesh for each model, tint and finish */
export function placeArt(parent: THREE.Object3D, placements: readonly ArtPlacement[], shadows = true): void {
  const groups = new Map<string, ArtPlacement[]>();
  for (const p of placements) {
    const key = `${p.model}|${tintKey(p.tint)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const list of groups.values()) {
    for (const { geometry, material, finish } of artParts(list[0].model, list[0].tint)) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.userData.still = true;
      mesh.name = `art:${list[0].model}`;
      list.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
      mesh.castShadow = shadows && finish !== 'glass' && finish !== 'glow';
      mesh.receiveShadow = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }
}
