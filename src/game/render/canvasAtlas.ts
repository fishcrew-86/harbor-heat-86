import * as THREE from 'three';

/**
 * Runtime shelf-packed CanvasTexture atlas builder.
 *
 * Hundreds of storefronts, interior placards, and neon signs each create their own small
 * `CanvasTexture`, which defeats static mesh batching. Packing eligible non-repeating canvas
 * textures into shared 2048x2048 pages (partitioned by `colorSpace`) with 4 px extruded border
 * padding lets `batchStaticMeshes` collapse them into a handful of draw calls with zero mipmap
 * bleed or gamma shifts.
 */

export interface AtlasRectInput {
  id: string;
  width: number;
  height: number;
}

export interface AtlasPlacement {
  id: string;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BuiltCanvasAtlases {
  mapOfTexture: Map<string, { pageTex: THREE.CanvasTexture; placement: AtlasPlacement }>;
  textures: THREE.CanvasTexture[];
  pageSize: number;
}

/** Multi-shelf first-fit pack rectangles into square pages with `pad` pixels reserved around every tile edge. */
export function packAtlasRects(
  items: readonly AtlasRectInput[],
  pageSize = 2048,
  pad = 2,
): { placements: Map<string, AtlasPlacement>; pageCount: number } {
  const unique = new Map<string, AtlasRectInput>();
  for (const item of items) {
    if (!unique.has(item.id) && item.width > 0 && item.height > 0) {
      unique.set(item.id, item);
    }
  }
  const sorted = [...unique.values()].sort((a, b) => b.height - a.height || b.width - a.width || a.id.localeCompare(b.id));
  const placements = new Map<string, AtlasPlacement>();
  if (!sorted.length) return { placements, pageCount: 0 };

  interface Shelf {
    y: number;
    height: number;
    cursorX: number;
  }
  const pages: Shelf[][] = [[]];

  for (const item of sorted) {
    const tileW = item.width + pad * 2;
    const tileH = item.height + pad * 2;
    if (tileW > pageSize || tileH > pageSize) continue;

    let placed = false;
    // First-fit into any open shelf across existing pages (packs small tiles into row tails).
    for (let p = 0; p < pages.length && !placed; p++) {
      const shelves = pages[p];
      for (const shelf of shelves) {
        if (shelf.cursorX + tileW <= pageSize && tileH <= shelf.height) {
          placements.set(item.id, {
            id: item.id,
            page: p,
            x: shelf.cursorX + pad,
            y: shelf.y + pad,
            width: item.width,
            height: item.height,
          });
          shelf.cursorX += tileW;
          placed = true;
          break;
        }
      }
      if (!placed) {
        const nextY = shelves.length ? shelves[shelves.length - 1].y + shelves[shelves.length - 1].height : 0;
        if (nextY + tileH <= pageSize) {
          shelves.push({ y: nextY, height: tileH, cursorX: tileW });
          placements.set(item.id, {
            id: item.id,
            page: p,
            x: pad,
            y: nextY + pad,
            width: item.width,
            height: item.height,
          });
          placed = true;
        }
      }
    }

    if (!placed) {
      const p = pages.length;
      pages.push([{ y: 0, height: tileH, cursorX: tileW }]);
      placements.set(item.id, {
        id: item.id,
        page: p,
        x: pad,
        y: pad,
        width: item.width,
        height: item.height,
      });
    }
  }

  return { placements, pageCount: placements.size ? pages.length : 0 };
}

/** Remap unit-range [0,1] UVs onto a placed atlas rect for a `flipY = true` Three.js CanvasTexture. */
export function remapUvToAtlas(
  uv: THREE.BufferAttribute,
  rect: Pick<AtlasPlacement, 'x' | 'y' | 'width' | 'height'>,
  pageSize: number,
): void {
  for (let i = 0; i < uv.count; i++) {
    const u = Math.max(0, Math.min(1, uv.getX(i)));
    const v = Math.max(0, Math.min(1, uv.getY(i)));
    const uNext = (rect.x + u * rect.width) / pageSize;
    const vNext = (pageSize - rect.y - rect.height + v * rect.height) / pageSize;
    uv.setXY(i, uNext, vNext);
  }
  uv.needsUpdate = true;
}

/** True iff `tex` is a bounded, non-repeating, un-transformed `CanvasTexture` safe to pack. */
export function isAtlasEligibleTexture(tex: THREE.Texture | null | undefined, maxSide = 1024): tex is THREE.CanvasTexture {
  if (!tex || !(tex as THREE.CanvasTexture).isCanvasTexture) return false;
  if (typeof HTMLCanvasElement === 'undefined' || !(tex.image instanceof HTMLCanvasElement)) return false;
  const w = tex.image.width;
  const h = tex.image.height;
  if (w <= 0 || h <= 0 || w > maxSide || h > maxSide) return false;
  if (tex.wrapS !== THREE.ClampToEdgeWrapping || tex.wrapT !== THREE.ClampToEdgeWrapping) return false;
  if (tex.repeat.x !== 1 || tex.repeat.y !== 1 || tex.offset.x !== 0 || tex.offset.y !== 0 || tex.rotation !== 0) return false;
  if (!tex.flipY) return false;
  return true;
}

/** True iff `uv` exists and every coordinate lies inside `[0, 1]` (with tiny float slack). */
export function isUvUnitRange(uv: THREE.BufferAttribute | undefined): boolean {
  if (!uv || uv.count === 0) return false;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < -0.001 || u > 1.001 || v < -0.001 || v > 1.001) {
      return false;
    }
  }
  return true;
}

/** Pack eligible CanvasTextures into shared atlas pages grouped by `colorSpace`, with extruded borders. */
export function buildCanvasAtlases(
  textures: readonly THREE.CanvasTexture[],
  pageSize = 2048,
  pad = 2,
  maxTileSide = 508,
): BuiltCanvasAtlases {
  const mapOfTexture = new Map<string, { pageTex: THREE.CanvasTexture; placement: AtlasPlacement }>();
  const outTextures: THREE.CanvasTexture[] = [];
  if (typeof document === 'undefined' || !textures.length) {
    return { mapOfTexture, textures: outTextures, pageSize };
  }

  const byColorSpace = new Map<THREE.ColorSpace, Map<string, THREE.CanvasTexture>>();
  for (const tex of textures) {
    const cs = tex.colorSpace as THREE.ColorSpace;
    let bucket = byColorSpace.get(cs);
    if (!bucket) byColorSpace.set(cs, (bucket = new Map()));
    if (!bucket.has(tex.uuid)) bucket.set(tex.uuid, tex);
  }

  for (const [colorSpace, bucket] of byColorSpace) {
    const inputs: AtlasRectInput[] = [];
    for (const tex of bucket.values()) {
      const img = tex.image as HTMLCanvasElement;
      const scale = Math.min(1, maxTileSide / Math.max(img.width, img.height));
      inputs.push({
        id: tex.uuid,
        width: Math.max(1, Math.round(img.width * scale)),
        height: Math.max(1, Math.round(img.height * scale)),
      });
    }
    const { placements, pageCount } = packAtlasRects(inputs, pageSize, pad);
    if (pageCount === 0) continue;

    const canvases: HTMLCanvasElement[] = [];
    const ctxs: CanvasRenderingContext2D[] = [];
    const pageTexs: THREE.CanvasTexture[] = [];

    for (let p = 0; p < pageCount; p++) {
      const canvas = document.createElement('canvas');
      canvas.width = pageSize;
      canvas.height = pageSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, pageSize, pageSize);
      const pageTex = new THREE.CanvasTexture(canvas);
      pageTex.colorSpace = colorSpace;
      pageTex.anisotropy = 8;
      pageTex.magFilter = THREE.LinearFilter;
      pageTex.minFilter = THREE.LinearMipmapLinearFilter;
      pageTex.wrapS = THREE.ClampToEdgeWrapping;
      pageTex.wrapT = THREE.ClampToEdgeWrapping;
      pageTex.flipY = true;
      canvases.push(canvas);
      ctxs.push(ctx);
      pageTexs.push(pageTex);
    }
    if (ctxs.length !== pageCount) continue;

    for (const [uuid, placement] of placements) {
      const tex = bucket.get(uuid);
      if (!tex) continue;
      const src = tex.image as HTMLCanvasElement;
      const ctx = ctxs[placement.page];
      const { x, y, width: w, height: h } = placement;
      const sw = src.width;
      const sh = src.height;

      // Main tile (scaled proportionally if > maxTileSide so 4x 512-wide signs fit across 2048 px)
      ctx.drawImage(src, 0, 0, sw, sh, x, y, w, h);
      if (pad > 0) {
        // Extrude 1 px edge strips to prevent mipmap/linear bleed across neighboring tiles.
        ctx.drawImage(src, 0, 0, sw, 1, x, y - pad, w, pad); // top
        ctx.drawImage(src, 0, sh - 1, sw, 1, x, y + h, w, pad); // bottom
        ctx.drawImage(src, 0, 0, 1, sh, x - pad, y, pad, h); // left
        ctx.drawImage(src, sw - 1, 0, 1, sh, x + w, y, pad, h); // right
        // Corners
        ctx.drawImage(src, 0, 0, 1, 1, x - pad, y - pad, pad, pad);
        ctx.drawImage(src, sw - 1, 0, 1, 1, x + w, y - pad, pad, pad);
        ctx.drawImage(src, 0, sh - 1, 1, 1, x - pad, y + h, pad, pad);
        ctx.drawImage(src, sw - 1, sh - 1, 1, 1, x + w, y + h, pad, pad);
      }

      mapOfTexture.set(uuid, { pageTex: pageTexs[placement.page], placement });
    }

    for (const pageTex of pageTexs) {
      pageTex.needsUpdate = true;
      outTextures.push(pageTex);
    }
  }

  return { mapOfTexture, textures: outTextures, pageSize };
}
