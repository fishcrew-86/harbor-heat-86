import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { eraGrade, glowsAtNight } from './atmosphere';

const LAMPLIGHT = new THREE.Color(0xffd09a);
/** A copy of a room's material that looks lit by warm lamps after dark, and just as it was by day */
export function warmAfterDark(material: THREE.MeshStandardMaterial, night = 0.3): THREE.MeshStandardMaterial {
  const mat = material.clone();
  mat.emissive.copy(mat.color).multiply(LAMPLIGHT);
  return glowsAtNight(mat, 'emissiveIntensity', 0, night);
}

export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** Joins a group's plain meshes that share a material, or just those of `only`: for what the city's static batches leave out (moving things, glass) */
export function mergeStatic(group: THREE.Group, only?: THREE.Material): void {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const o of [...group.children]) {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !Array.isArray(o.material) && !o.children.length && (!only || o.material === only)) byMat.set(o.material, [...(byMat.get(o.material) ?? []), o]);
  }
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((m) => {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      return g;
    });
    const merged = new THREE.Mesh(mergeGeometries(parts), mat);
    merged.castShadow = meshes.some((m) => m.castShadow);
    merged.receiveShadow = true;
    for (const m of meshes) group.remove(m);
    group.add(merged);
  }
}

/** Shared building blocks for hand-dressed interiors: matte materials, boxes, cylinders, painted faces, tube lights. */
export function createInteriorKit(group: THREE.Group) {
  const std = (color: number, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color: eraGrade(color), roughness, metalness });
  const glow = (color: number, emissive: number, day: number, night: number) =>
    glowsAtNight(new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.35 }), 'emissiveIntensity', day, night);
  const add = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z);
    m.receiveShadow = true;
    return m;
  };
  const cyl = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 16) => {
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat), x, y, z);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  };
  const light = (color: number, intensity: number, distance: number, x: number, y: number, z: number) =>
    add(new THREE.PointLight(color, intensity, distance, 1.6), x, y, z);
  const paint = (draw: Draw, w: number, h: number): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d')!, w, h);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  /** A painted panel; yaw is the way it faces (0 = +z). `lit` panels ignore the room's light, like a backlit sign. */
  const face = (draw: Draw, w: number, h: number, x: number, y: number, z: number, yaw: number, lit = false) => {
    const map = paint(draw, 512, Math.max(32, Math.round(512 * (h / w))));
    if (!map) return;
    const mat = lit ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshStandardMaterial({ map, roughness: 0.85 });
    add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), x, y, z).rotation.y = yaw;
  };
  /** A framed sign: a title over a smaller line */
  const sign = (title: string, sub: string, w: number, h: number, x: number, y: number, z: number, yaw: number,
    colors: { bg: string; fg: string; trim: string }, frame: THREE.Material) => {
    box(frame, w + 0.12, h + 0.12, 0.08, x, y, z).rotation.y = yaw;
    face((ctx, cw, ch) => {
      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = colors.trim;
      ctx.lineWidth = 6;
      ctx.strokeRect(9, 9, cw - 18, ch - 18);
      ctx.textAlign = 'center';
      ctx.fillStyle = colors.fg;
      ctx.font = `bold ${Math.round(ch * (sub ? 0.4 : 0.5))}px Arial`;
      ctx.fillText(title, cw / 2, ch * (sub ? 0.52 : 0.67), cw - 50);
      ctx.fillStyle = colors.trim;
      ctx.font = `bold ${Math.round(ch * 0.19)}px Arial`;
      if (sub) ctx.fillText(sub, cw / 2, ch * 0.8, cw - 50);
    }, w, h, x + Math.sin(yaw) * 0.05, y, z + Math.cos(yaw) * 0.05, yaw, true);
  };
  return { std, glow, box, cyl, light, paint, face, sign };
}
