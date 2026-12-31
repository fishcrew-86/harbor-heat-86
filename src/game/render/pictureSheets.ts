import * as THREE from 'three';

/**
 * Pictures of one size stacked in one texture, so surfaces that differ only in their picture can be drawn together: a
 * corner says which layer it wants. The browser can't change texture part way through a draw call (#554).
 */
export interface PictureSheet { readonly uniform: { value: THREE.DataArrayTexture | null }; readonly key: string }
type Picture = CanvasImageSource & { width: number; height: number };
/** Where a picture is: its layer, and the part of the layer's height it takes up, from the top */
export interface PicturePlace { sheet: PictureSheet; layer: number; from: number; tall: number }
interface Sheet extends PictureSheet { like: THREE.Texture; layers: Map<string, Picture>; drawn: number }
/** A sheet of signs: pictures as wide as each other but of any height, one below the other */
interface Rack extends PictureSheet { like: THREE.Texture; columns: { picture: Picture; y: number }[][]; places: Map<string, PicturePlace>; end: number }

/** As many layers as every graphics card allows */
const LAYERS = 256;
/** Those still being filled */
const sheets: Sheet[] = [];
const racks: Rack[] = [];
/** How tall a rack's layers are, and the room above and below each picture. Its edge rows fill that, so far-off signs don't blur into each other. */
const RACK = 2048, GAP = 32;
let made = 0;

/** The layer and height for a sign's picture, among others as wide as it (#922) */
function rackFor(t: THREE.Texture): PicturePlace {
  const { width, height } = t.image as HTMLCanvasElement;
  const key = ['rack', width, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.generateMipmaps].join();
  const room = Math.ceil((height + 2 * GAP) / GAP) * GAP;
  let rack = racks.find((r) => r.key.startsWith(`${key}#`) && (r.places.has(t.source.uuid) || r.columns.length < LAYERS || r.end + room <= RACK));
  if (!rack) racks.push((rack = { key: `${key}#${made++}`, uniform: { value: null }, like: t, columns: [], places: new Map(), end: RACK }));
  let place = rack.places.get(t.source.uuid);
  if (place) return place;
  if (rack.end + room > RACK) { rack.columns.push([]); rack.end = 0; }
  const y = rack.end + GAP, layer = rack.columns.length - 1;
  rack.columns[layer].push({ picture: t.image as HTMLCanvasElement, y });
  rack.end += room;
  rack.places.set(t.source.uuid, (place = { sheet: rack, layer, from: y / RACK, tall: height / RACK }));
  return place;
}

/**
 * The sheet and place for a texture, or null if its picture can't go in one (it isn't a finished canvas). `whole` says
 * that nothing drawn with it reaches past the picture's edges, so it can share a layer.
 */
export function sheetFor(t: THREE.Texture, whole = false): PicturePlace | null {
  if (typeof HTMLCanvasElement === 'undefined' || !(t.image instanceof HTMLCanvasElement) || !(t.image.width * t.image.height)) return null;
  if (t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || t.premultiplyAlpha || !t.flipY || t.mapping !== THREE.UVMapping) return null;
  if (whole && t.wrapS === THREE.ClampToEdgeWrapping && t.wrapT === THREE.ClampToEdgeWrapping && t.image.height + 2 * GAP <= RACK) return rackFor(t);
  const key = [t.image.width, t.image.height, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace, t.generateMipmaps].join();
  for (const s of sheets) if (s.key.startsWith(`${key}#`) && s.layers.has(t.source.uuid)) return { sheet: s, layer: [...s.layers.keys()].indexOf(t.source.uuid), from: 0, tall: 1 };
  let sheet = sheets.find((s) => s.key.startsWith(`${key}#`) && s.layers.size < LAYERS);
  if (!sheet) sheets.push((sheet = { key: `${key}#${made++}`, uniform: { value: null }, like: t, layers: new Map(), drawn: 0 }));
  sheet.layers.set(t.source.uuid, t.image);
  return { sheet, layer: sheet.layers.size - 1, from: 0, tall: 1 };
}

/** Puts every picture on the graphics card. Call once the city is joined up; what is asked for later gets a new sheet. */
export function uploadPictures(renderer: THREE.WebGLRenderer): void {
  for (const s of sheets.splice(0)) upload(renderer, s, [...s.layers.values()]);
  for (const r of racks.splice(0)) upload(renderer, r, r.columns.map((column) => drawColumn(r, column)));
}

/** One layer of a rack */
function drawColumn(rack: Rack, column: Rack['columns'][number]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const width = canvas.width = (rack.like.image as HTMLCanvasElement).width;
  canvas.height = RACK;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  for (const { picture, y } of column) {
    const end = y + picture.height;
    ctx.drawImage(picture, 0, 0, width, 1, 0, y - GAP, width, GAP);
    ctx.drawImage(picture, 0, picture.height - 1, width, 1, 0, end, width, GAP);
    ctx.drawImage(picture, 0, y);
  }
  return canvas;
}

function upload(renderer: THREE.WebGLRenderer, s: PictureSheet & { like: THREE.Texture }, images: Picture[]): void {
  const { like } = s;
  const { width, height } = images[0];
  const stack = new THREE.DataArrayTexture(null, width, height, images.length);
  Object.assign(stack, { wrapS: like.wrapS, wrapT: like.wrapT, magFilter: like.magFilter, minFilter: like.minFilter, colorSpace: like.colorSpace, generateMipmaps: like.generateMipmaps });
  stack.anisotropy = like.anisotropy;
  stack.source.dataReady = false; // room for the layers only: they are copied in below
  stack.needsUpdate = true;
  renderer.initTexture(stack);
  const at = new THREE.Vector3();
  images.forEach((image, i, all) => {
    stack.generateMipmaps = like.generateMipmaps && i === all.length - 1; // the smaller sizes once, after the last one
    renderer.copyTextureToTexture(new THREE.Texture(image as HTMLCanvasElement), stack, null, at.set(0, 0, i));
  });
  s.uniform.value = stack;
}
