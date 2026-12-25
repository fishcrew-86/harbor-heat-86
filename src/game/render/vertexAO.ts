import * as THREE from 'three';

/**
 * Zero-runtime-cost baked vertical ambient occlusion for buildings, plinths, and walls.
 *
 * Darkens ground-contact bottoms and downward-facing overhangs directly in the vertex `color`
 * attribute, multiplying cleanly with an optional linear base `tint` or any existing vertex colors.
 */

export interface VerticalAOOptions {
  minY: number;
  height: number;
  bottomFactor?: number;
  aoHeight?: number;
  undersideFactor?: number;
  tint?: THREE.Color;
}

export function bakeVerticalAO(geo: THREE.BufferGeometry, opts: VerticalAOOptions): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const normal = geo.attributes.normal as THREE.BufferAttribute;
  const existing = geo.attributes.color as THREE.BufferAttribute | undefined;

  const span = Math.max(0.01, opts.aoHeight ?? Math.min(3.2, opts.height * 0.35));
  const bottom = opts.bottomFactor ?? 0.74;
  const underside = opts.undersideFactor ?? 0.82;
  const rgb = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) - opts.minY;
    const t = Math.max(0, Math.min(1, y / span));
    const s = t * t * (3 - 2 * t);
    let ao = bottom + (1 - bottom) * s;
    if (normal.getY(i) < -0.5) ao *= underside;

    if (opts.tint) {
      rgb[i * 3] = opts.tint.r * ao;
      rgb[i * 3 + 1] = opts.tint.g * ao;
      rgb[i * 3 + 2] = opts.tint.b * ao;
    } else if (existing) {
      rgb[i * 3] = existing.getX(i) * ao;
      rgb[i * 3 + 1] = existing.getY(i) * ao;
      rgb[i * 3 + 2] = existing.getZ(i) * ao;
    } else {
      rgb[i * 3] = ao;
      rgb[i * 3 + 1] = ao;
      rgb[i * 3 + 2] = ao;
    }
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
}

/**
 * The shading a plain box wall ends up with (dark at the foot, clear at the top, straight in between), for a wall with
 * openings cut in it: its extra corners partway up would make `bakeVerticalAO` streak.
 */
export function bakeLinearAO(geo: THREE.BufferGeometry, { minY, height, bottomFactor = 0.74 }: VerticalAOOptions): void {
  const pos = geo.attributes.position;
  const rgb = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / height));
    rgb.fill(bottomFactor + (1 - bottomFactor) * t, i * 3, i * 3 + 3);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
}
