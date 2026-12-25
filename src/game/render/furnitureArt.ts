import * as THREE from 'three';
import type { Piece, PieceKind } from '../data/furniture';
import { hasArt, type ArtPlacement, type Tint } from './artModels';
import { HOME_ART } from './furnitureArtHome';
import { LEISURE_ART } from './furnitureArtLeisure';
import { PAINTED_ART, WORK_ART } from './furnitureArtWork';

/** Which Blender models (artModels.ts) make up each furniture piece. A kind with no entry keeps its code-built shape. */
export interface FurnitureTones { wood: number; trim: number; seat: number; top: number }
export interface PieceSpec { p: Piece; w: number; d: number; h: number; tones: FurnitureTones }
export type PieceArt = Partial<Record<PieceKind, (o: PieceSpec) => ArtPlacement[]>>;

/** A model in the piece's own frame: middle at the floor, front to +z. `scale` is for lengths that vary */
export function put(model: string, tint?: Tint, x = 0, y = 0, z = 0, yaw = 0, scale: [number, number, number] = [1, 1, 1]): ArtPlacement {
  return { model, tint, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(...scale)) };
}

/** Evenly spaced middles for modules about `step` wide filling `length`, and how much each must stretch to fit */
export function modules(length: number, step: number): { at: number[]; stretch: number } {
  const n = Math.max(1, Math.round(length / step));
  const each = length / n;
  return { at: Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * each), stretch: each / step };
}

const ART: PieceArt = { ...HOME_ART, ...WORK_ART, ...PAINTED_ART, ...LEISURE_ART };

export function artForPiece(o: PieceSpec): ArtPlacement[] | null {
  const art = ART[o.p.kind]?.(o);
  return art?.length && art.every((a) => hasArt(a.model)) ? art : null;
}
