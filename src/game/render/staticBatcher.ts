import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { copyNightGlow, copyNightGlowScaled, nightGlowSignature, scaledNightGlowSignature } from './atmosphere';
import { buildCanvasAtlases, isAtlasEligibleTexture, isUvUnitRange, remapUvToAtlas, type BuiltCanvasAtlases } from './canvasAtlas';
import { nearGroupOf } from './nearDetail';
import { describeSurface } from './surfaceHints';

/**
 * Static scene batching: the city is built from thousands of small boxes and signs, each its own mesh with
 * its own material, so a frame spends most of its time on per-call overhead rather than drawing. This merges
 * the static part of a built scene into one mesh per (material look, shadow flags, map cell) and packs
 * eligible non-repeating `CanvasTexture` signs into shared atlas pages.
 *
 * Anything runtime code holds on to is left alone: pass those objects (and materials) in `keep`; every
 * Object3D and Material reachable from the given handle values is kept as is, with its whole subtree.
 * Map cells use each mesh's world-space bounding-box center so frustum culling stays effective even for
 * pre-baked world-coordinate chunks (heightfield, street dressing, bridges).
 */

const CELL_SHADOW = 320;
const CELL_NO_SHADOW = 800;

export interface BatchStats {
  meshesBefore: number;
  meshesMerged: number;
  batches: number;
  atlasPages?: number;
  atlasTextures?: number;
  prunedGroups?: number;
}

export interface BatchStaticOptions {
  /** Subtrees to skip as objects WITHOUT adding their materials to `keptMaterials`. */
  skipSubtrees?: readonly THREE.Object3D[];
  /** Pre-built shared canvas atlases to reuse across multiple `batchStaticMeshes` calls. */
  sharedAtlases?: BuiltCanvasAtlases;
  /** Do not split meshes by spatial cell (use for local-space vehicles, interiors, and GLBs centered near origin). */
  singleCell?: boolean;
  /** Merge only meshes with the same name, and name the batch after them (for rigs whose parts are found by name, e.g. to recolour clothes). */
  keepNames?: boolean;
  /**
   * For `castShadow === false` buckets only: if combined vertex count across all cells for a
   * `(materialKey, receiveShadow, renderOrder)` is `<= mergeSmallCellsBelowVerts`, merge all cells
   * into one draw call while keeping dense terrain/sidewalks chunked for frustum culling.
   */
  mergeSmallCellsBelowVerts?: number;
}

function quantizeRoughness(r: number): number {
  if (r >= 0.72) return 0.88; // matte concrete / plaster / wood / dirt
  if (r >= 0.45) return 0.60; // satin paint / plastic / brushed metal
  if (r >= 0.20) return 0.32; // glossy lacquer / painted steel
  return 0.12;                // mirror / polished chrome
}

function quantizeMetalness(m: number): number {
  if (m < 0.18) return 0.05;  // dielectric
  if (m < 0.48) return 0.30;  // semi-metallic
  return 0.65;                // bare steel / brass / chrome
}

/**
 * Returns `k` if `emissive` is proportional to `color` (`emissive ≈ k * color`), allowing untextured
 * opaque emissive boxes (neon tubes, trims, night-lifted props) to share one vertex-colored material.
 */
function emissiveToDiffuseRatio(color: THREE.Color, emissive: THREE.Color): number | null {
  if (emissive.r === 0 && emissive.g === 0 && emissive.b === 0) return null;
  const cSum = color.r + color.g + color.b;
  if (cSum < 1e-4) return null;
  const k = (emissive.r + emissive.g + emissive.b) / cSum;
  if (
    Math.abs(emissive.r - color.r * k) > 0.03 ||
    Math.abs(emissive.g - color.g * k) > 0.03 ||
    Math.abs(emissive.b - color.b * k) > 0.03
  ) {
    return null;
  }
  return k;
}

function applyVertexEmissiveHook(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif',
    );
  };
  describeSurface(mat, { glowsOwn: true });
  mat.customProgramCacheKey = () => 'vertex-emissive-v1';
}

/** Collects every Object3D and Material reachable from runtime handles (arrays, maps, plain objects). */
export function collectKept(values: unknown[], objects: Set<THREE.Object3D>, materials: Set<THREE.Material>): void {
  const seen = new Set<unknown>();
  const visit = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || seen.has(v) || depth > 4) return;
    seen.add(v);
    if (v instanceof THREE.Object3D) {
      v.traverse((o) => {
        objects.add(o);
        const m = (o as THREE.Mesh).material;
        if (m) for (const mm of Array.isArray(m) ? m : [m]) materials.add(mm);
      });
      return;
    }
    if (v instanceof THREE.Material) {
      materials.add(v);
      return;
    }
    if (v instanceof Map) {
      for (const x of v.values()) visit(x, depth + 1);
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) visit(x, depth + 1);
      return;
    }
    for (const x of Object.values(v)) visit(x, depth + 1);
  };
  for (const v of values) visit(v, 0);
}

/** Neon pushed past full brightness stays on its material: in a corner, a red above 1 is a finish (artModels.ts finishMark) */
const overbright = (c: THREE.Color): boolean => Math.max(c.r, c.g, c.b) > 1;

/** Look of a material: two materials with the same key render identically, so their meshes can share one. */
function materialKey(
  m: THREE.Material,
  bakeColor: boolean,
  atlasPageUuid: string | null,
  quantizePbr: boolean,
  emRatio: number | null,
): string | null {
  if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return null;
  if (m.userData.batchAsIs) return m.uuid; // its colours are already in the corners
  const mapKey = m.map ? (atlasPageUuid ?? m.map.uuid) : '-';
  const glowKey = emRatio !== null ? scaledNightGlowSignature(m, emRatio) : nightGlowSignature(m);
  const parts: (string | number | boolean)[] = [
    m.type, bakeColor ? 'baked' : overbright(m.color) ? m.color.toArray().join() : m.color.getHexString(), m.side, m.transparent, m.opacity, m.depthWrite, m.depthTest, m.toneMapped, m.fog,
    m.vertexColors, m.blending, m.alphaTest, mapKey, m.visible,
    m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits,
    // the scene is batched at its daytime values: materials that only differ after dark must stay apart
    glowKey,
  ];
  if (m instanceof THREE.MeshStandardMaterial) {
    const r = quantizePbr ? quantizeRoughness(m.roughness) : m.roughness;
    const met = quantizePbr ? quantizeMetalness(m.metalness) : m.metalness;
    const emKey = m.emissiveMap ? (atlasPageUuid ?? m.emissiveMap.uuid) : '-';
    const emColKey = emRatio !== null ? 'vtx-em' : m.emissive.getHexString();
    const emIntKey = emRatio !== null ? Math.round(m.emissiveIntensity * emRatio * 20) / 20 : m.emissiveIntensity;
    parts.push(
      r,
      met,
      m.flatShading,
      emColKey,
      emIntKey,
      emKey,
      m.envMapIntensity,
      m.roughnessMap?.uuid ?? '-',
      m.bumpMap?.uuid ?? '-',
      m.bumpScale,
    );
  }
  // Materials with custom shader hooks or extra maps are never shared.
  if (m.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return null;
  if ((m as THREE.MeshStandardMaterial).normalMap || (m as THREE.MeshStandardMaterial).alphaMap) return null;
  return parts.join('|');
}

function isBatchCandidate(
  mesh: THREE.Mesh,
  root: THREE.Object3D,
  keptObjects: Set<THREE.Object3D>,
  keptMaterials: Set<THREE.Material>,
): boolean {
  if (keptObjects.has(mesh)) return false;
  if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh || (mesh as unknown as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (Array.isArray(mesh.material) || keptMaterials.has(mesh.material)) return false;
  if (mesh.morphTargetInfluences?.length || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  // hidden anywhere up the chain: runtime code may reveal it later
  for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent) if (!p.visible) return false;
  // Order-independent additive transparent effects (e.g. neon sign halos) can safely batch together.
  const additive = mesh.material.transparent && !mesh.material.depthWrite && mesh.material.blending === THREE.AdditiveBlending;
  if (mesh.material.transparent && !additive) return false;
  return true;
}

function atlasCandidateTexture(m: THREE.Material): THREE.CanvasTexture | null {
  if (m.transparent) return null;
  if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return null;
  if (m.onBeforeCompile.toString() !== THREE.Material.prototype.onBeforeCompile.toString()) return null;
  if (m instanceof THREE.MeshStandardMaterial && (m.normalMap || m.alphaMap)) return null;
  const map = m.map;
  const emMap = m instanceof THREE.MeshStandardMaterial ? m.emissiveMap : null;
  if (map && !emMap) return isAtlasEligibleTexture(map) ? map : null;
  if (emMap && !map) return isAtlasEligibleTexture(emMap) ? emMap : null;
  if (map && emMap && map === emMap) return isAtlasEligibleTexture(map) ? map : null;
  return null;
}

/** Collect eligible non-repeating CanvasTextures across batchable meshes in `root` (including cullable interiors). */
export function collectAtlasTextures(root: THREE.Object3D, keep: unknown[]): THREE.CanvasTexture[] {
  const keptObjects = new Set<THREE.Object3D>();
  const keptMaterials = new Set<THREE.Material>();
  collectKept(keep, keptObjects, keptMaterials);
  const candidateTextures: THREE.CanvasTexture[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !isBatchCandidate(mesh, root, keptObjects, keptMaterials)) return;
    const tex = atlasCandidateTexture(mesh.material as THREE.Material);
    if (!tex) return;
    const uv = mesh.geometry?.attributes?.uv as THREE.BufferAttribute | undefined;
    if (!isUvUnitRange(uv)) return;
    candidateTextures.push(tex);
  });
  return candidateTextures;
}

export function batchStaticMeshes(
  root: THREE.Object3D,
  keep: unknown[],
  options: BatchStaticOptions = {},
): BatchStats {
  const keptObjects = new Set<THREE.Object3D>();
  const keptMaterials = new Set<THREE.Material>();
  collectKept(keep, keptObjects, keptMaterials);
  for (const sub of options.skipSubtrees ?? []) {
    sub.traverse((o) => keptObjects.add(o));
  }
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();

  // Reuse pre-built shared atlases when supplied; otherwise pack only this root's eligible textures.
  let atlases = options.sharedAtlases;
  if (!atlases) {
    const candidateTextures: THREE.CanvasTexture[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !isBatchCandidate(mesh, root, keptObjects, keptMaterials)) return;
      const tex = atlasCandidateTexture(mesh.material as THREE.Material);
      if (!tex) return;
      const uv = mesh.geometry?.attributes?.uv as THREE.BufferAttribute | undefined;
      if (!isUvUnitRange(uv)) return;
      candidateTextures.push(tex);
    });
    atlases = buildCanvasAtlases(candidateTextures);
  }

  const canonical = new Map<string, THREE.Material>();
  const groups = new Map<string, { material: THREE.Material; cast: boolean; receive: boolean; order: number; near: number; parts: THREE.BufferGeometry[]; sources: THREE.Mesh[] }>();
  let meshesBefore = 0;
  const center = new THREE.Vector3();
  const worldToRoot = new THREE.Matrix4();

  // Pass 2: group transformed geometries by (material look, shadow flags, renderOrder, spatial cell).
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshesBefore++;
    if (!isBatchCandidate(mesh, root, keptObjects, keptMaterials)) return;

    const m = mesh.material as THREE.Material;
    const uvAttr = mesh.geometry?.attributes?.uv as THREE.BufferAttribute | undefined;
    const atlasTex = isUvUnitRange(uvAttr) ? atlasCandidateTexture(m) : null;
    const atlasEntry = atlasTex ? atlases.mapOfTexture.get(atlasTex.uuid) : undefined;
    const atlasPageUuid = atlasEntry ? atlasEntry.pageTex.uuid : null;

    // A white material times the original linear RGB gives the same diffuse colour.
    // Untextured opaque emissive boxes with emissive ≈ k * color share a vertex-emissive material.
    const isBasicTint = m instanceof THREE.MeshBasicMaterial && !m.vertexColors && !m.map && !nightGlowSignature(m) && !overbright(m.color);
    const untexturedOpaqueStd =
      m instanceof THREE.MeshStandardMaterial &&
      !m.vertexColors &&
      !m.map &&
      !m.emissiveMap &&
      !m.roughnessMap &&
      !m.bumpMap &&
      !m.transparent &&
      m.onBeforeCompile.toString() === THREE.Material.prototype.onBeforeCompile.toString() &&
      !m.normalMap &&
      !m.alphaMap;
    const isStdTint = untexturedOpaqueStd && m.emissive.getHex() === 0 && !nightGlowSignature(m);
    const emRatio = untexturedOpaqueStd && m.emissive.getHex() !== 0 ? emissiveToDiffuseRatio(m.color, m.emissive) : null;
    const isStdEmissiveTint = emRatio !== null;
    const tint = isStdTint || isStdEmissiveTint || isBasicTint ? (m as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial).color : null;
    const quantizePbr = isStdTint || isStdEmissiveTint;
    if (m.vertexColors && !mesh.geometry.attributes.color) return; // nothing to paint it with
    const key = materialKey(m, !!tint, atlasPageUuid, quantizePbr, emRatio);
    if (key === null) return;

    let material = canonical.get(key);
    if (!material) {
      material = m;
      if (atlasEntry && (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial)) {
        const cloned = m.clone();
        if (m.map) cloned.map = atlasEntry.pageTex;
        if (m instanceof THREE.MeshStandardMaterial && cloned instanceof THREE.MeshStandardMaterial && m.emissiveMap) {
          cloned.emissiveMap = atlasEntry.pageTex;
        }
        if (nightGlowSignature(m)) copyNightGlow(m, cloned);
        cloned.needsUpdate = true;
        material = cloned;
      } else if (tint && (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial)) {
        const white = m.clone();
        white.color.set(0xffffff);
        white.vertexColors = true;
        if (quantizePbr && white instanceof THREE.MeshStandardMaterial) {
          white.roughness = quantizeRoughness(white.roughness);
          white.metalness = quantizeMetalness(white.metalness);
        }
        if (isStdEmissiveTint && white instanceof THREE.MeshStandardMaterial && m instanceof THREE.MeshStandardMaterial) {
          white.emissive.set(0xffffff);
          white.emissiveIntensity = Math.round(m.emissiveIntensity * emRatio * 20) / 20;
          applyVertexEmissiveHook(white);
          if (nightGlowSignature(m)) copyNightGlowScaled(m, white, emRatio);
        }
        material = white;
      }
      canonical.set(key, material);
    }

    const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    worldToRoot.multiplyMatrices(rootInverse, mesh.matrixWorld);
    geo.applyMatrix4(worldToRoot);
    // flat-shaded geometry carries no useful normals; keep the attribute set uniform for merging
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(name === 'color' && (tint || m.vertexColors))) geo.deleteAttribute(name);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (tint) {
      const existing = geo.attributes.color;
      if (existing) {
        const rgb = new Float32Array(existing.count * 3);
        for (let i = 0; i < existing.count; i++) {
          rgb[i * 3] = existing.getX(i) * tint.r;
          rgb[i * 3 + 1] = existing.getY(i) * tint.g;
          rgb[i * 3 + 2] = existing.getZ(i) * tint.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      } else {
        const rgb = new Float32Array(geo.attributes.position.count * 3);
        for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      }
    }
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    } else if (atlasEntry) {
      remapUvToAtlas(geo.attributes.uv as THREE.BufferAttribute, atlasEntry.placement, atlases.pageSize);
    }
    geo.morphAttributes = {};
    geo.clearGroups();

    const near = nearGroupOf(mesh); // drawn only near the camera, so never merged with what always is
    geo.computeBoundingBox();
    geo.boundingBox!.getCenter(center);
    const cell = options.singleCell
      ? '0'
      : (() => {
          const cellSize = mesh.castShadow ? CELL_SHADOW : CELL_NO_SHADOW;
          return `${Math.floor(center.x / cellSize)},${Math.floor(center.z / cellSize)}`;
        })();
    const receiveKey = isStdTint || isStdEmissiveTint ? true : mesh.receiveShadow;
    const gk = `${key}#${mesh.castShadow}${receiveKey}#${mesh.renderOrder}#${options.keepNames ? mesh.name : ''}#${near?.uuid ?? ''}#${cell}`;
    let g = groups.get(gk);
    if (!g) {
      g = { material, cast: mesh.castShadow, receive: receiveKey, order: mesh.renderOrder, near: near?.userData.nearRange ?? 0, parts: [], sources: [] };
      groups.set(gk, g);
    }
    g.parts.push(geo);
    g.sources.push(mesh);
  });

  const smallVertLimit = options.mergeSmallCellsBelowVerts ?? 0;
  if (smallVertLimit > 0 && !options.singleCell) {
    const byBase = new Map<string, string[]>();
    for (const [gk, g] of groups) {
      if (g.cast) continue;
      const base = gk.slice(0, gk.lastIndexOf('#'));
      let list = byBase.get(base);
      if (!list) byBase.set(base, (list = []));
      list.push(gk);
    }
    for (const [base, keys] of byBase) {
      if (keys.length < 2) continue;
      let totalVerts = 0;
      for (const gk of keys) {
        const g = groups.get(gk)!;
        for (const p of g.parts) totalVerts += p.attributes.position.count;
      }
      if (totalVerts > smallVertLimit) continue;
      const first = groups.get(keys[0])!;
      const mergedParts: THREE.BufferGeometry[] = [];
      const mergedSources: THREE.Mesh[] = [];
      for (const gk of keys) {
        const g = groups.get(gk)!;
        mergedParts.push(...g.parts);
        mergedSources.push(...g.sources);
        groups.delete(gk);
      }
      groups.set(`${base}#all`, {
        material: first.material,
        cast: false,
        receive: first.receive,
        order: first.order,
        near: first.near,
        parts: mergedParts,
        sources: mergedSources,
      });
    }
  }

  let meshesMerged = 0;
  let batches = 0;
  for (const g of groups.values()) {
    if (g.sources.length < 2) continue;
    const merged = mergeGeometries(g.parts, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const batch = new THREE.Mesh(merged, g.material);
    batch.name = (options.keepNames && g.sources[0].name) || 'static-batch';
    batch.castShadow = g.cast;
    batch.receiveShadow = g.receive;
    batch.renderOrder = g.order;
    if (g.near) batch.userData.nearRange = g.near;
    batch.matrixAutoUpdate = false;
    root.add(batch);
    batch.updateMatrix();
    for (const m of g.sources) {
      m.removeFromParent();
      meshesMerged++;
    }
    batches++;
  }
  // the per-mesh copies were only inputs to the merge
  for (const g of groups.values()) for (const p of g.parts) p.dispose();
  const prunedGroups = pruneEmptyGroups(root, keptObjects);
  root.updateMatrixWorld(true);
  return {
    meshesBefore,
    meshesMerged,
    batches,
    atlasPages: atlases.textures.length,
    atlasTextures: atlases.mapOfTexture.size,
    prunedGroups,
  };
}

function isLeafRenderOrHelper(o: THREE.Object3D): boolean {
  const anyO = o as unknown as Record<string, unknown>;
  return Boolean(anyO.isMesh || anyO.isLight || anyO.isCamera || anyO.isLine || anyO.isPoints || anyO.isSprite);
}

/** Marks a group whose model is still loading, so it isn't pruned as empty and the model has somewhere to go. */
export function fillsLater<T extends THREE.Object3D>(holder: T): T {
  holder.userData.fillsLater = true;
  return holder;
}

/** Bottom-up pruning of empty static Groups left behind after merging their meshes. */
function pruneEmptyGroups(root: THREE.Object3D, keptObjects: Set<THREE.Object3D>): number {
  let pruned = 0;
  const walk = (node: THREE.Object3D): void => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      walk(child);
      if (
        child !== root &&
        !keptObjects.has(child) &&
        !isLeafRenderOrHelper(child) &&
        child.children.length === 0 &&
        Object.keys(child.userData).length === 0
      ) {
        child.removeFromParent();
        pruned++;
      }
    }
  };
  walk(root);
  return pruned;
}

/**
 * Bake world matrices once across `root` and disable per-frame matrix updates on every node except
 * the given dynamic objects, their descendants, and their ancestor chain up to `root`.
 */
export function freezeStaticSubtree(
  root: THREE.Object3D,
  dynamicObjects: Iterable<THREE.Object3D>,
): { frozen: number; dynamic: number } {
  root.updateMatrixWorld(true);
  const dynamicSet = new Set<THREE.Object3D>();
  for (const obj of dynamicObjects) {
    if (!obj) continue;
    obj.traverse((o) => dynamicSet.add(o));
    let p: THREE.Object3D | null = obj.parent;
    while (p) {
      dynamicSet.add(p);
      if (p === root) break;
      p = p.parent;
    }
  }
  let frozen = 0;
  let dynamic = 0;
  root.traverse((node) => {
    if (dynamicSet.has(node)) {
      dynamic++;
      return;
    }
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
    frozen++;
  });
  return { frozen, dynamic };
}
