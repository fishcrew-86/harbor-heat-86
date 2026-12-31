import * as THREE from 'three';
import { sheetFor, type PicturePlace, type PictureSheet } from './pictureSheets';
import { nightGlowOf } from './atmosphere';
import { surfaceHints } from './surfaceHints';
import { LAMP_FRAGMENT, LAMP_UNIFORMS } from './lampLight';
import { nearGroupOf } from './nearDetail';
import { TRIM_UNIFORMS, TRIM_VERTEX } from './farTrim';
import { collectKept } from './staticBatcher';

/**
 * The city's last build step. A frame's cost is nearly all in the browser's script time, about 9 millionths of a second
 * for each thing drawn, while the graphics card sits idle. So this joins everything solid that never moves, whatever its
 * colour, shine or glow: those are stored in the corners, and one material draws them all. Painted surfaces are joined
 * per picture. Corners that are the same are kept once, in 28 bytes each instead of 44.
 *
 * It runs after `batchStaticMeshes`, which has already made the sign atlases. What it can't read it leaves as it is.
 */
export interface PackOptions {
  /** Subtrees to leave alone */
  skip?: readonly (THREE.Object3D | undefined)[];
  /** One cell for the whole root (a room) */
  singleCell?: boolean;
  /** Things with the same tag share materials of their own, not the city's: for what gets faded or tinted as it runs */
  tag?: string;
}
export interface PackStats { meshes: number; packs: number; cornersBefore: number; cornersAfter: number }

/** Metres across a cell: what casts shadows is drawn twice, so its cells are smaller */
const CELL = { cast: 320, plain: 800, near: 120 };
/** Things shown from closer than this stay in the group they came in, so a street doesn't draw every room along it */
const ROOM_RANGE = 100;
/** Below this many corners in all cells together, a surface is drawn in one piece */
const ONE_PIECE = 60_000;
/** A cell with fewer corners than this costs more to draw apart than it saves by being skipped, so a surface's small cells go together (#922) */
const SCRAP = 6_000;
/** An instanced model with more corners than this in all its copies is cheaper left instanced */
const UNROLL = 12_000;
/** In a room, which is only drawn from nearby, memory counts for more */
const UNROLL_ROOM = 2_000;

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
/** Square roots keep the dark end precise in one byte. The shader squares them again. */
/** The same in 12 bits, for how strongly things glow: one step out in 8 bits and a window's bloom goes out */
const root12 = (v: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 4095);
const root8 = (v: number) => byte(Math.sqrt(Math.max(0, v)));
/** The strongest glow a corner can hold */
const MAX_GLOW = 16;

interface Look {
  color: THREE.Color; rough: number; metal: number;
  glow: THREE.Color; day: number; night: number;
  /** Which of these come from the corner's own colour */
  corners: boolean; marks: boolean; glowsOwn: boolean; soft: boolean; lamps: number; dimLamps: boolean;
  /** Shows its own colour whatever light falls on it */
  unlit: boolean;
  /** Layer of its picture in a sheet, and whether that colours the surface (1), its glow (2) or both (3) */
  layer: number; shows: number;
  /** The part of that layer's height the picture takes up, from the top */
  from: number; tall: number;
}

/** What a material looks like in numbers, or null if it does something this file doesn't know about */
export function readLook(m: THREE.Material): Look | null {
  if (m instanceof THREE.MeshBasicMaterial) {
    if ((m.transparent && !m.userData.paintedOn) || m.wireframe || !m.visible || m.alphaMap || m.aoMap || m.lightMap || m.specularMap || m.envMap) return null;
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || nightGlowOf(m).length || Math.max(m.color.r, m.color.g, m.color.b) > 1) return null;
    return { color: m.color, rough: 1, metal: 0, glow: BLACK, day: 0, night: 0, corners: m.vertexColors, marks: false, glowsOwn: false, soft: false, lamps: 0, dimLamps: false, unlit: true, layer: 0, shows: 0, from: 0, tall: 1 };
  }
  if (!(m instanceof THREE.MeshStandardMaterial) || m instanceof THREE.MeshPhysicalMaterial) return null;
  // see-through things sort by where they are, which plain faint glass can do without
  if (m.transparent && !(m.userData.paintedOn && !m.alphaTest && !m.premultipliedAlpha) && (m.map || m.emissiveMap || m.depthWrite || m.premultipliedAlpha || m.alphaTest || m.opacity > 0.6)) return null;
  if (m.wireframe || !m.visible || m.alphaMap || m.normalMap || m.aoMap || m.lightMap || m.metalnessMap || m.displacementMap) return null;
  const hint = surfaceHints(m);
  if (!hint) return null;
  const glows = nightGlowOf(m);
  if (glows.some((g) => g.key !== 'emissiveIntensity') || glows.length > 1) return null;
  const [day, night] = glows.length ? [glows[0].day, glows[0].night] : [m.emissiveIntensity, m.emissiveIntensity];
  if (Math.max(day, night) > MAX_GLOW) return null;
  if (hint.fill !== undefined && (glows.length || m.emissive.getHex() || m.map)) return null;
  return {
    color: m.color, rough: m.roughness, metal: m.metalness,
    glow: hint.fill !== undefined ? m.color : m.emissive, day: hint.fill ?? day, night: hint.fill ?? night,
    corners: m.vertexColors, marks: !!hint.marks, glowsOwn: !!hint.glowsOwn || hint.fill !== undefined, soft: !!hint.soft, lamps: hint.lamps ?? 0, dimLamps: !!hint.dimLamps, unlit: false, layer: 0, shows: 0, from: 0, tall: 1,
  };
}

const SOLID = [[0.85, 0], [0.44, 0.3], [0.4, 0.02]]; // matte, metal, gloss: as in artModels.ts

const materials = new Map<string, THREE.MeshStandardMaterial>();
const pictures = new Map<string, THREE.Texture>();
/** The same picture without its tiling, which goes into the corners. Copies of a picture share it on the graphics card too. */
function untiled(t: THREE.Texture): THREE.Texture {
  const key = [t.source.uuid, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.flipY, t.generateMipmaps, t.channel].join();
  let own = pictures.get(key);
  if (own) return own;
  if (t.repeat.x === 1 && t.repeat.y === 1 && !t.offset.x && !t.offset.y && !t.rotation) own = t;
  else {
    own = t.clone();
    own.repeat.set(1, 1);
    own.offset.set(0, 0);
    own.rotation = 0;
    own.needsUpdate = true;
  }
  pictures.set(key, own);
  return own;
}
const tiling = (t: THREE.Texture) => { if (t.matrixAutoUpdate) t.updateMatrix(); return t.matrix; };
const mapsOf = (m: THREE.MeshStandardMaterial) => [m.map, m.emissiveMap, m.roughnessMap, m.bumpMap];

const BLACK = new THREE.Color(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);

/** Plain glass, joined whatever its opacity: that goes in its corners, where a picture's place would be */
const seeThrough = (m: THREE.MeshStandardMaterial) => m.transparent && !mapsOf(m).some(Boolean);

function materialKey(m: THREE.MeshStandardMaterial, sheet?: PictureSheet): string | null {
  const maps = mapsOf(m).filter((t): t is THREE.Texture => !!t);
  // one set of picture coordinates a corner
  if (maps.some((t) => t.channel !== 0 || !tiling(t).equals(tiling(maps[0])))) return null;
  return [seeThrough(m) ? 'glass' : m.transparent && m.opacity, m.side, m.shadowSide, m.alphaTest, m.depthWrite, m.depthTest, m.toneMapped, m.fog, m.blending, m.envMapIntensity ?? 1, m.bumpMap ? m.bumpScale : 0,
    m.polygonOffset && [m.polygonOffsetFactor, m.polygonOffsetUnits], ...(sheet ? ['sheet', sheet.key] : mapsOf(m).map((t) => (t ? untiled(t).uuid : '-')))].join('|');
}

/** The sheet a material's picture can share. Only for one picture that colours the surface, its glow or both. */
function pictureOf(m: THREE.MeshStandardMaterial, whole: boolean): (PicturePlace & { shows: number }) | null {
  const [map, glow, rough, bump] = mapsOf(m);
  const t = map ?? glow;
  if (!t || rough || bump || m.alphaTest || (m.transparent && !m.userData.paintedOn) || (map && glow && (map.source !== glow.source || map.colorSpace !== glow.colorSpace))) return null;
  const at = sheetFor(t, whole);
  return at && { ...at, shows: (map ? 1 : 0) + (glow ? 2 : 0) };
}

/** Whether a mesh stays inside its picture's edges */
function staysInside(g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial): boolean {
  const t = m.map ?? m.emissiveMap, uv = numbers(g.attributes.uv);
  if (!t || !uv) return false;
  const U = tiling(t).elements, off = (v: number) => v < -1e-4 || v > 1.0001;
  for (let i = 0; i < uv.of.length; i += uv.wide) {
    const x = uv.of[i] * uv.scale, y = uv.of[i + 1] * uv.scale;
    if (off(U[0] * x + U[3] * y + U[6]) || off(U[1] * x + U[4] * y + U[7])) return false;
  }
  return true;
}

/** One each for what takes shadows and what doesn't: three.js looks a shared one's shader up again at every change from one to the other */
function packMaterial(look: string, receive: boolean, m: THREE.MeshStandardMaterial, sheet: PictureSheet | null): THREE.MeshStandardMaterial {
  const key = `${look}#${receive}`;
  let own = materials.get(key);
  if (own) return own;
  own = new THREE.MeshStandardMaterial({
    transparent: m.transparent, opacity: m.transparent && !seeThrough(m) ? m.opacity : 1, side: m.side, alphaTest: m.alphaTest, depthWrite: m.depthWrite, depthTest: m.depthTest, toneMapped: m.toneMapped, fog: m.fog, blending: m.blending,
    envMapIntensity: m.envMapIntensity ?? 1, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
    roughness: 1, metalness: 1, bumpScale: m.bumpScale ?? 1,
    // three.js only reads an emissive picture when the material has an emissive colour
    emissive: m.emissiveMap && !sheet ? 0xffffff : 0,
  });
  own.shadowSide = m.shadowSide;
  if (!sheet) for (const k of ['map', 'emissiveMap', 'roughnessMap', 'bumpMap'] as const) if (m[k]) own[k] = untiled(m[k]!);
  own.name = sheet ? 'city-pictures' : m.map || m.emissiveMap ? 'city-painted' : m.transparent ? 'city-glass' : 'city-solid';
  const glass = seeThrough(m);
  own.customProgramCacheKey = () => (sheet ? 'city-pack|sheet' : glass ? 'city-pack|glass' : 'city-pack');
  const made = own;
  made.clone = () => { const copy = new THREE.MeshStandardMaterial().copy(made); return Object.assign(copy, { onBeforeCompile: made.onBeforeCompile, customProgramCacheKey: made.customProgramCacheKey, clone: made.clone }) as typeof made; };
  own.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, LAMP_UNIFORMS, TRIM_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 paint; // colour, roughness
attribute vec4 glow; // glow colour, metalness
attribute vec4 lit; // glow by day and by night (their low bits share a byte), and the street lamps' share with a flag: 1 dims it, 2 is unlit
uniform float lampGlow; // 0 by day, 1 with everything lit
varying vec3 vPaint;
varying vec2 vShine;
varying vec3 vGlow;
varying vec3 vLampAt;
varying float vLamp;
varying float vUnlit;${TRIM_VERTEX}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n\tvec3 eased = position;\n\teaseTrim(eased, objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = eased;')
      .replace('#include <project_vertex>', `#include <project_vertex>
	vec4 bytes = floor(lit * 255.0 + 0.5);
	float day = (bytes.x * 16.0 + mod(bytes.z, 16.0)) / 4095.0, night = (bytes.y * 16.0 + floor(bytes.z / 16.0)) / 4095.0;
	vPaint = paint.rgb * paint.rgb;
	vShine = vec2(paint.a, glow.a);
	vGlow = glow.rgb * glow.rgb * mix(day * day, night * night, lampGlow) * ${MAX_GLOW.toFixed(1)};
	vLamp = mod(bytes.w, 64.0) / 60.0;
	vUnlit = floor(bytes.w / 64.0) * 0.5;
	vLampAt = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;\nvarying vec2 vShine;\nvarying vec3 vGlow;\nvarying vec3 vLampAt;\nvarying float vLamp;\nvarying float vUnlit;\nuniform sampler2D lampMap;\nuniform vec4 lampFrame;\nuniform float lampGlow;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vPaint;')
      .replace('#include <opaque_fragment>', 'if (vUnlit > 0.75) outgoingLight = diffuseColor.rgb * max(1.0, vGlow.r);\n\t#include <opaque_fragment>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= vShine.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= vShine.y;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance = vGlow;\n\t#include <emissivemap_fragment>\n\tif (vLamp > 0.0) {\n\t\tvec3 unlamped = totalEmissiveRadiance;\n${LAMP_FRAGMENT('vLamp')}\n\t\tif (vUnlit > 0.25) totalEmissiveRadiance = unlamped + (totalEmissiveRadiance - unlamped) * vPaint / (1.0 + 6.0 * dot(vPaint, vec3(0.2126, 0.7152, 0.0722)));\n\t}`);
  };
  if (glass) {
    const solid = own.onBeforeCompile;
    own.onBeforeCompile = (shader, renderer) => {
      solid(shader, renderer);
      shader.vertexShader = shader.vertexShader.replace('attribute vec4 paint;', 'varying float vFade;\nattribute vec4 paint;').replace('vPaint = paint', 'vFade = uv.x;\n\tvPaint = paint');
      shader.fragmentShader = shader.fragmentShader.replace('varying vec3 vPaint;', 'varying vec3 vPaint;\nvarying float vFade;').replace('diffuseColor.rgb *= vPaint;', 'diffuseColor *= vec4(vPaint, vFade);');
    };
  }
  if (sheet) {
    const solid = own.onBeforeCompile;
    own.onBeforeCompile = (shader, renderer) => {
      solid(shader, renderer);
      shader.uniforms.pictures = sheet.uniform;
      shader.vertexShader = shader.vertexShader
        .replace('attribute vec4 paint;', 'attribute vec2 pic; // layer, what it shows on\nvarying vec4 vPic;\nattribute vec4 paint;')
        .replace('vPaint = paint', 'vPic = vec4(uv, pic);\n\tvPaint = paint');
      shader.fragmentShader = shader.fragmentShader
        .replace('varying vec3 vPaint;', 'varying vec3 vPaint;\nvarying vec4 vPic;\nuniform sampler2DArray pictures;')
        .replace('diffuseColor.rgb *= vPaint;', 'vec4 picture = texture(pictures, vec3(vPic.xy, floor(vPic.z + 0.5)));\n\tdiffuseColor.rgb *= vPaint;\n\tif (vPic.w < 1.5 || vPic.w > 2.5) diffuseColor *= picture;')
        .replace('totalEmissiveRadiance = vGlow;', 'totalEmissiveRadiance = vGlow * (vPic.w > 1.5 ? picture.rgb : vec3(1.0));');
    };
  }
  materials.set(key, own);
  return own;
}

interface Read { look: Look; key: string; sheet: PictureSheet | null }
interface Item { mesh: THREE.Mesh; look: Look; at: THREE.Matrix4[] }
interface Pack { material: THREE.MeshStandardMaterial; cast: boolean; receive: boolean; order: number; near: number; key: string; items: Item[]; corners: number }

const isPlain = (g: THREE.BufferGeometry) => {
  const { position, normal, color, uv } = g.attributes;
  return !!position && ![position, normal, color, uv].some((a) => a && (a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute)
    && !Object.keys(g.morphAttributes).length && g.drawRange.start === 0 && g.drawRange.count === Infinity;
};
const cornersOf = (g: THREE.BufferGeometry) => (g.index ?? g.attributes.position).count;

export function packCity(root: THREE.Object3D, keep: unknown[], { skip = [], singleCell = false, tag = '' }: PackOptions = {}): PackStats {
  const left = new Set<THREE.Object3D>(skip.filter((o): o is THREE.Object3D => !!o));
  const changing = new Set<THREE.Material>(); // the game changes these as it runs
  collectKept(keep, left, changing);
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const packs = new Map<string, Pack>();
  const uses = new Map<THREE.BufferGeometry, number>();
  const found: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D): void => {
    // hidden things may be shown later, and these names are props that get knocked about or picked up
    if (left.has(o) || !o.visible || o.userData.shopGlass || o.userData.secretDoor || o.userData.nearUpdate) return;
    if ((o as THREE.Mesh).isMesh && o !== root && !(o as THREE.BatchedMesh).isBatchedMesh) {
      found.push(o as THREE.Mesh);
      const g = (o as THREE.Mesh).geometry;
      uses.set(g, (uses.get(g) ?? 0) + 1);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);

  const looks = new Map<THREE.Material, Read | null>(), looksInside = new Map<THREE.Material, Read | null>();
  const center = new THREE.Vector3();
  let meshes = 0;
  for (const mesh of found) {
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(mesh.material) || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) continue;
    const many = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    if (many && !many.userData.still) continue;
    const g = mesh.geometry;
    const copies = many ? many.count : 1;
    const group = nearGroupOf(mesh);
    const near: number = group?.userData.nearRange ?? 0;
    if (!isPlain(g) || (copies > 1 && copies * cornersOf(g) > (near && near < ROOM_RANGE ? UNROLL_ROOM : UNROLL)) || (uses.get(g)! > 2 && cornersOf(g) > UNROLL)) continue;
    const m = mesh.material;
    if (changing.has(m) && !m.userData.batchAsIs) continue; // the art library's paint is shared with things that move, but never changes
    const inside = !tag && staysInside(g, m as THREE.MeshStandardMaterial), known = inside ? looksInside : looks;
    let read = known.get(m);
    if (read === undefined) {
      const look = tag && m.transparent ? null : readLook(m); // vehicles fade theirs
      const picture = look && !tag ? pictureOf(m as THREE.MeshStandardMaterial, inside) : null;
      const key = look && materialKey(m as THREE.MeshStandardMaterial, picture?.sheet);
      if (look && picture) Object.assign(look, { layer: picture.layer, shows: picture.shows, from: picture.from, tall: picture.tall });
      known.set(m, (read = look && key ? { look, key: tag + key, sheet: picture?.sheet ?? null } : null));
    }
    if (!read || (read.look.corners && !g.attributes.color)) continue;
    const base = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
    const at = many ? Array.from({ length: copies }, (_, i) => { const x = new THREE.Matrix4(); many.getMatrixAt(i, x); return x.premultiply(base); }) : [base];
    if (!g.boundingBox) g.computeBoundingBox();
    g.boundingBox!.getCenter(center).applyMatrix4(at[0]);
    const across = near ? CELL.near : mesh.castShadow ? CELL.cast : CELL.plain;
    const cell = near && near < ROOM_RANGE ? group!.uuid : singleCell && !near ? '' : `${Math.floor(center.x / across)},${Math.floor(center.z / across)}`;
    const look = `${read.key}#${mesh.castShadow}${mesh.receiveShadow}#${mesh.renderOrder}#${near}`;
    const key = `${look}#${cell}`;
    let p = packs.get(key);
    // joined, they sort by the city's middle instead of by where they are: paint goes on just before whatever may hang in front of it
    const order = m.userData.paintedOn && m.transparent ? mesh.renderOrder - 0.1 : mesh.renderOrder;
    if (!p) packs.set(key, (p = { material: packMaterial(read.key, mesh.receiveShadow, m as THREE.MeshStandardMaterial, read.sheet), cast: mesh.castShadow, receive: mesh.receiveShadow, order, near, key: look, items: [], corners: 0 }));
    p.items.push({ mesh, look: read.look, at });
    p.corners += copies * cornersOf(g);
    meshes++;
  }

  const byLook = new Map<string, Pack[]>();
  for (const p of packs.values()) if (!p.near) byLook.set(p.key, [...(byLook.get(p.key) ?? []), p]);
  const whole = [...packs.values()].filter((p) => p.near);
  for (const list of byLook.values()) {
    const most = !list[0].cast && list.reduce((n, p) => n + p.corners, 0) <= ONE_PIECE ? Infinity : SCRAP;
    const small = list.filter((p) => p.corners < most);
    whole.push(...list.filter((p) => p.corners >= most));
    if (small.length) whole.push({ ...small[0], items: small.flatMap((p) => p.items), corners: small.reduce((n, p) => n + p.corners, 0) });
  }

  const stats: PackStats = { meshes, packs: whole.length, cornersBefore: 0, cornersAfter: 0 };
  for (const p of whole) {
    const geometry = join(p);
    stats.cornersBefore += p.corners;
    stats.cornersAfter += geometry.attributes.position.count;
    const mesh = new THREE.Mesh(geometry, p.material);
    mesh.name = 'static-batch';
    mesh.castShadow = p.cast;
    mesh.receiveShadow = p.receive;
    mesh.renderOrder = p.order;
    if (p.near) mesh.userData.nearRange = p.near;
    for (const { mesh: old } of p.items) {
      // whatever hangs from it stays where it was
      if (old.children.length) { const stay = new THREE.Group(); stay.name = old.name; stay.userData = old.userData; stay.position.copy(old.position); stay.quaternion.copy(old.quaternion); stay.scale.copy(old.scale); stay.add(...old.children); old.parent?.add(stay); }
      old.removeFromParent();
      uses.set(old.geometry, uses.get(old.geometry)! - 1);
    }
    root.add(mesh);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
  }
  prune(root, left);
  root.updateMatrixWorld(true);
  return stats;
}

function prune(o: THREE.Object3D, left: ReadonlySet<THREE.Object3D>): void {
  for (const c of [...o.children]) {
    if (left.has(c)) continue;
    prune(c, left);
    const bare = !c.children.length && c instanceof THREE.Group;
    if (bare && !Object.keys(c.userData).some((k) => k !== 'nearRange')) c.removeFromParent();
  }
}

/** An attribute's own array, and what a whole number in it stands for */
function numbers(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined): { of: ArrayLike<number>; wide: number; scale: number } | null {
  if (!a) return null;
  const whole = a.normalized && !(a.array instanceof Float32Array);
  return { of: a.array, wide: a.itemSize, scale: whole ? 1 / (2 ** (a.array.BYTES_PER_ELEMENT * 8 - (/^Int/.test(a.array.constructor.name) ? 1 : 0)) - 1) : 1 };
}

/** Turns a surface's look, and a corner's own colour, into the three words a corner keeps: `paint`, `glow` and `lit` */
function createDye(): { words: Uint32Array; use: (look: Look) => void; corner: (r: number, g: number, b: number) => void } {
  const words = new Uint32Array(3), u8 = new Uint8Array(words.buffer);
  const col = new THREE.Color();
  let look!: Look, lr = NaN, lg = NaN, lb = NaN;
  const corner = (r: number, g: number, b: number): void => {
    if (r === lr && g === lg && b === lb) return; // most corners match the one before
    lr = r; lg = g; lb = b;
    let { rough, metal } = look;
    if (look.marks) {
      const mark = Math.floor(r * 0.5 + 1e-4);
      r -= mark * 2;
      [rough, metal] = SOLID[mark];
    }
    col.setRGB(look.color.r * r, look.color.g * g, look.color.b * b, THREE.LinearSRGBColorSpace);
    // what is brighter than white keeps its colour, and how much brighter goes with the glow
    const over = look.unlit ? Math.max(1, col.r, col.g, col.b) : 1;
    if (over > 1) col.multiplyScalar(1 / over);
    u8[0] = root8(col.r); u8[1] = root8(col.g); u8[2] = root8(col.b); u8[3] = byte(rough);
    const soft = look.soft ? 1 / (1 + 6 * (col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722)) : 1;
    const lit = Math.max(look.day, look.night) > 0;
    const glowOf = (base: number, c: number) => (lit ? base * (look.glowsOwn ? c : 1) : over > 1 ? 1 : 0);
    const base = look.glowsOwn && look.glow === look.color ? WHITE : look.glow;
    const [gr, gg, gb] = [glowOf(base.r, col.r), glowOf(base.g, col.g), glowOf(base.b, col.b)];
    const most = Math.max(1, gr, gg, gb);
    u8[4] = root8(gr / most); u8[5] = root8(gg / most); u8[6] = root8(gb / most); u8[7] = byte(metal);
    const day = root12((over > 1 ? over : look.day * soft * most) / MAX_GLOW), night = root12((over > 1 ? over : look.night * soft * most) / MAX_GLOW);
    u8[8] = day >> 4; u8[9] = night >> 4; u8[10] = (day & 15) | ((night & 15) << 4);
    u8[11] = Math.round(Math.min(1, look.lamps) * 60) | (look.unlit ? 128 : look.dimLamps ? 64 : 0);
  };
  return { words, corner, use: (next) => { look = next; lr = NaN; corner(look.marks ? 0 : 1, 1, 1); } };
}

/** Out here, as a function made inside `join` would keep all of its working memory */
function letGo(this: THREE.BufferAttribute | THREE.InterleavedBuffer): void {
  this.array = this.array.slice(0, 0);
}

/** Joins a pack's meshes into one geometry, each different corner once */
function join({ items, corners, material }: Pack): THREE.BufferGeometry {
  const sheet = material.name === 'city-pictures';
  const glass = seeThrough(material);
  const painted = sheet || glass || mapsOf(material).some(Boolean);
  const words = sheet ? 10 : painted ? 9 : 7; // of 4 bytes: position 3, normal 1, paint 1, glow 1, light 1, place on the picture 2, which picture 1
  const data = new ArrayBuffer(Math.max(64, corners * words * 4));
  const f32 = new Float32Array(data), u32 = new Uint32Array(data), i8 = new Int8Array(data), u8 = new Uint8Array(data);
  let size = 64;
  while (size < corners * 1.5) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const index = new Uint32Array(corners);
  const [turn, uvM] = [new THREE.Matrix3(), new THREE.Matrix3()];
  const v = new Float64Array(9); // a triangle's corners
  const dye = createDye();
  let used = 0, out = 0, trims = false;
  // plain numbers throughout: this runs for millions of corners while the game loads
  for (const { mesh, look, at } of items) {
    const g = mesh.geometry, src = mesh.material as THREE.MeshStandardMaterial;
    const pos = numbers(g.attributes.position)!, nor = src.flatShading ? null : numbers(g.attributes.normal);
    const col = look.corners ? numbers(g.attributes.color) : null, uv = painted ? numbers(g.attributes.uv) : null;
    const ids = g.index?.array, relief = g.attributes.relief?.array;
    trims ||= !!relief;
    const map = mapsOf(src).find(Boolean);
    if (map) uvM.copy(tiling(map));
    const U = uvM.elements;
    const count = cornersOf(g);
    dye.use(look);
    for (const m of at) {
      const N = turn.getNormalMatrix(m).elements, M = m.elements;
      const mirrored = m.determinant() < 0;
      for (let f = 0; f + 2 < count; f += 3) {
        for (let k = 0; k < 3; k++) {
          const c = mirrored && k ? f + 3 - k : f + k, i = (ids ? ids[c] : c) * pos.wide, x = pos.of[i], y = pos.of[i + 1], z = pos.of[i + 2];
          v[k * 3] = M[0] * x + M[4] * y + M[8] * z + M[12];
          v[k * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
          v[k * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
        }
        const [ax, ay, az, bx, by, bz] = [v[3] - v[0], v[4] - v[1], v[5] - v[2], v[6] - v[0], v[7] - v[1], v[8] - v[2]];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const area = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (area < 1e-10) continue; // a sliver nobody can see
        for (let k = 0; k < 3; k++) {
          const c = mirrored && k ? f + 3 - k : f + k, id = ids ? ids[c] : c, w = used * words, b = w * 4;
          f32[w] = v[k * 3]; f32[w + 1] = v[k * 3 + 1]; f32[w + 2] = v[k * 3 + 2];
          let ox = nx, oy = ny, oz = nz, long = area;
          if (nor) {
            const i = id * nor.wide, x = nor.of[i], y = nor.of[i + 1], z = nor.of[i + 2];
            ox = N[0] * x + N[3] * y + N[6] * z; oy = N[1] * x + N[4] * y + N[7] * z; oz = N[2] * x + N[5] * y + N[8] * z;
            long = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
          }
          i8[b + 12] = Math.round((ox / long) * 127); i8[b + 13] = Math.round((oy / long) * 127); i8[b + 14] = Math.round((oz / long) * 127); i8[b + 15] = relief ? relief[id] : 0; // see farTrim.ts
          if (col) { const i = id * col.wide; dye.corner(col.of[i] * col.scale, col.of[i + 1] * col.scale, col.of[i + 2] * col.scale); }
          u32[w + 4] = dye.words[0]; u32[w + 5] = dye.words[1]; u32[w + 6] = dye.words[2];
          if (painted) {
            const x = uv ? uv.of[id * uv.wide] * uv.scale : 0, y = uv ? uv.of[id * uv.wide + 1] * uv.scale : 0;
            const t = U[1] * x + U[4] * y + U[7];
            f32[w + 7] = U[0] * x + U[3] * y + U[6]; f32[w + 8] = sheet ? look.from + (1 - t) * look.tall : t; // a sheet's pictures are stored top row first
            if (glass) { f32[w + 7] = src.opacity; f32[w + 8] = 0; }
            if (sheet) { u8[b + 36] = look.layer; u8[b + 37] = look.shows; u8[b + 38] = u8[b + 39] = 0; }
          }
          let h = 2166136261;
          for (let i = 0; i < words; i++) h = Math.imul(h ^ u32[w + i], 16777619) ^ (h >>> 13);
          let slot = (h ^ (h >>> 15)) & (size - 1);
          for (;;) {
            const e = table[slot];
            if (e < 0) { table[slot] = used; index[out++] = used++; break; }
            let same = true;
            for (let i = 0; i < words && same; i++) same = u32[e * words + i] === u32[w + i];
            if (same) { index[out++] = e; break; }
            slot = (slot + 1) & (size - 1);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  const part = <T extends Float32Array | Uint32Array>(from: number, wide: number, make: T): T => {
    const src = make instanceof Float32Array ? f32 : u32;
    for (let i = 0; i < used; i++) for (let k = 0; k < wide; k++) make[i * wide + k] = src[i * words + from + k];
    return make;
  };
  const bytes = (from: number) => part(from, 1, new Uint32Array(used)).buffer;
  geometry.setAttribute('position', new THREE.BufferAttribute(part(0, 3, new Float32Array(used * 3)), 3));
  if (trims) {
    const both = new THREE.InterleavedBuffer(new Int8Array(bytes(3)), 4);
    geometry.setAttribute('normal', new THREE.InterleavedBufferAttribute(both, 3, 0, true));
    geometry.setAttribute('relief', new THREE.InterleavedBufferAttribute(both, 1, 3, false));
    both.onUpload(letGo);
  } else geometry.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(3)), 4, true));
  geometry.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(bytes(4)), 4, true));
  geometry.setAttribute('glow', new THREE.BufferAttribute(new Uint8Array(bytes(5)), 4, true));
  geometry.setAttribute('lit', new THREE.BufferAttribute(new Uint8Array(bytes(6)), 4, true));
  if (painted) geometry.setAttribute('uv', new THREE.BufferAttribute(part(7, 2, new Float32Array(used * 2)), 2));
  if (sheet) geometry.setAttribute('pic', new THREE.BufferAttribute(new Uint8Array(bytes(9)), 4));
  geometry.setIndex(new THREE.BufferAttribute(used < 65536 ? Uint16Array.from(index.subarray(0, out)) : index.slice(0, out), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  // once the graphics card has them, the browser's own copies would only take up memory (a lost card reloads the page)
  for (const a of [...Object.values(geometry.attributes), geometry.index!] as THREE.BufferAttribute[]) if (a.isBufferAttribute) a.onUpload(letGo);
  return geometry;
}
