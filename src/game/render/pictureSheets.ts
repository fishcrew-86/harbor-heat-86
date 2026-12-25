import * as THREE from 'three';

/**
 * Pictures of one size stacked in one texture, so surfaces that differ only in their picture can be drawn together: a
 * corner says which layer it wants. The browser can't change texture part way through a draw call (#554).
 */
export interface PictureSheet { readonly uniform: { value: THREE.DataArrayTexture | null }; readonly key: string }
interface Sheet extends PictureSheet { like: THREE.Texture; layers: Map<string, CanvasImageSource & { width: number; height: number }>; drawn: number }

/** As many layers as every graphics card allows */
const LAYERS = 256;
/** Those still being filled */
const sheets: Sheet[] = [];
let made = 0;

/** The sheet and layer for a texture, or null if its picture can't go in one (it isn't a finished canvas) */
export function sheetFor(t: THREE.Texture): { sheet: PictureSheet; layer: number } | null {
  if (typeof HTMLCanvasElement === 'undefined' || !(t.image instanceof HTMLCanvasElement) || !(t.image.width * t.image.height)) return null;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.premultiplyAlpha || !t.flipY || t.mapping !== THREE.UVMapping) return null;
  const key = [t.image.width, t.image.height, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.generateMipmaps].join();
  for (const s of sheets) if (s.key.startsWith(`${key}#`) && s.layers.has(t.source.uuid)) return { sheet: s, layer: [...s.layers.keys()].indexOf(t.source.uuid) };
  let sheet = sheets.find((s) => s.key.startsWith(`${key}#`) && s.layers.size < LAYERS);
  if (!sheet) sheets.push((sheet = { key: `${key}#${made++}`, uniform: { value: null }, like: t, layers: new Map(), drawn: 0 }));
  sheet.layers.set(t.source.uuid, t.image);
  return { sheet, layer: sheet.layers.size - 1 };
}

/** Puts every picture on the graphics card. Call once the city is joined up; what is asked for later gets a new sheet. */
export function uploadPictures(renderer: THREE.WebGLRenderer): void {
  for (const s of sheets.splice(0)) {
    const { like } = s;
    const { width, height } = like.image as HTMLCanvasElement;
    const stack = new THREE.DataArrayTexture(null, width, height, s.layers.size);
    Object.assign(stack, { wrapS: like.wrapS, wrapT: like.wrapT, magFilter: like.magFilter, minFilter: like.minFilter, colorSpace: like.colorSpace, generateMipmaps: like.generateMipmaps });
    stack.anisotropy = like.anisotropy;
    stack.source.dataReady = false; // room for the layers only: they are copied in below
    stack.needsUpdate = true;
    renderer.initTexture(stack);
    const at = new THREE.Vector3();
    [...s.layers.values()].forEach((image, i, all) => {
      stack.generateMipmaps = like.generateMipmaps && i === all.length - 1; // the smaller sizes once, after the last one
      renderer.copyTextureToTexture(new THREE.Texture(image as HTMLCanvasElement), stack, null, at.set(0, 0, i));
    });
    s.uniform.value = stack;
  }
}
