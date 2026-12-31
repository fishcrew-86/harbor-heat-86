import * as THREE from 'three';
import type { FreightTemplate } from '../data/economyConfig';
import type { ItemKind } from '../data/types';
import { artModel, hasArt } from './artModels';
import type { ItemRig } from './entityMeshes';
import { catchesLamps } from './lampLight';

/** What a freight contract is moving, when the pallet knows it */
export type FreightCargo = FreightTemplate['cargo'];

const MODELS: Partial<Record<ItemKind, string>> = {
  cash_dirty: 'item_cash',
  cyber_stash: 'item_tech_crate',
  lab_sample: 'item_sample_case',
  vault_duffel: 'item_gold_duffel',
  smuggle_crate: 'item_air_crate',
  freight_pallet: 'item_freight',
  garbage_bag: 'item_scrap_bag',
};
/** Special loads ride on the same pallet and fill the same space; ordinary supplies are cartons */
export const FREIGHT_MODELS: Partial<Record<FreightCargo, string>> = {
  fragile: 'item_freight_glass',
  heavy: 'item_freight_steel',
  chilled: 'item_freight_icecream',
  hazard: 'item_freight_drums',
  valuable: 'item_freight_bullion',
};

/**
 * The room each item takes up round its pivot, as [min, max]. Trunks and floors are laid out from these, so they stay
 * put when a model changes. The air crate's include its open parachute.
 */
const ITEM_BOUNDS: Partial<Record<ItemKind, [[number, number, number], [number, number, number]]>> = {
  cash_dirty: [[-0.16, -0.065, -0.095], [0.16, 0.065, 0.095]],
  cyber_stash: [[-0.22, -0.12, -0.17], [0.22, 0.12, 0.17]],
  lab_sample: [[-0.1925, -0.115, -0.1275], [0.1925, 0.185, 0.1275]],
  vault_duffel: [[-0.34, -0.19, -0.21], [0.34, 0.23, 0.21]],
  smuggle_crate: [[-1.545, -0.15, -1.47], [1.545, 3.98, 1.47]],
  freight_pallet: [[-0.45, -0.14, -0.45], [0.45, 0.572, 0.45]],
  garbage_bag: [[-0.3265, -0.179, -0.3157], [0.3265, 0.38, 0.3157]],
};

/**
 * Cargo glows on its own under a van's lamp (feedbackFx setGlow), so it can't share the city's paint.
 * Street lamps light it like the people beside it: without them a bag on the pavement is black at night.
 */
export function ownPaint(root: THREE.Object3D): void {
  const paint = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const shared = o.material as THREE.Material;
    if (!paint.has(shared)) {
      const own = shared.clone();
      paint.set(shared, own instanceof THREE.MeshStandardMaterial ? catchesLamps(own) : own);
    }
    o.material = paint.get(shared)!;
  });
}

/** The Blender-built model of a carried item (art/baku/items.js), or null when it has none or it didn't load */
export function createArtItem(kind: ItemKind, cargo?: FreightCargo): ItemRig | null {
  const special = kind === 'freight_pallet' && cargo ? FREIGHT_MODELS[cargo] : undefined;
  const name = special ?? MODELS[kind];
  const size = ITEM_BOUNDS[kind];
  if (!name || !size || !hasArt(name)) return null;
  const root = artModel(name);
  if (kind === 'smuggle_crate') {
    // the parachute it falls under after being kicked out of a plane (#257), shown by syncItemRig
    const chute = artModel('item_chute');
    chute.name = 'chute';
    chute.visible = false;
    for (const part of chute.children) part.receiveShadow = false; // its two skins are thin enough to shade each other
    root.add(chute);
  }
  ownPaint(root);
  const [min, max] = size;
  return { root, bounds: new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)) };
}
