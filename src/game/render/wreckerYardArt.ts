import * as THREE from 'three';
import { WRECKER_YARD_ID } from '../data/wreckerYard';
import type { CityConfig } from '../data/types';
import { hasArt } from './artModels';
import { glowsAtNight, radialTexture } from './atmosphere';
import { setSiteLamps } from './lampLight';
import { mergeStreetArt } from './streetArt';

const drawn = (city: CityConfig) => hasArt('wy_front') && city.buildings.some((b) => b.id === WRECKER_YARD_ID);
/** The counter and the tyres are part of the shopfront model */
export const drawsWreckerYard = (id: string): boolean => hasArt('wy_front') && (id === 'wrecker_counter' || id === 'wrecker_tyres');

/** The Ironhook Wrecker Yard's shopfront, the hook over its roof and the light its lamps throw (#865): art/baku/wreckerYard.js */
export function addWreckerYardArt(root: THREE.Object3D, city: CityConfig): void {
  const office = city.buildings.find((b) => b.id === WRECKER_YARD_ID);
  if (!office || !drawn(city)) return;
  const { x, baseY, z, depth, height } = office, front = z + depth / 2;
  const at = (px: number, y: number, pz: number) => new THREE.Matrix4().makeTranslation(px, y, pz);
  // clear of the pillars on the wall behind it, and lit by its own lamps after dark
  const tyre = (side: number, up: number, out: number) => ({ model: 'wy_tyre', matrix: at(x + side, baseY + 0.03 + up * 0.225, front + 0.16 + out) });
  mergeStreetArt(root, [
    { model: 'wy_front', matrix: at(x, baseY + 0.03, front + 0.16) },
    ...[0, 1, 2, 3, 4].map((i) => tyre(-6.2 + (i % 2) * 0.04, i, 0.52 + (i % 3) * 0.02)),
    ...[0, 1, 2].map((i) => tyre(-5.42 - (i % 2) * 0.03, i, 0.56)),
  ], 0.8, true, true);
  mergeStreetArt(root, [{ model: 'wy_hook', matrix: at(x - 4.6, baseY + height, z + 1.4) }], 1.3, true, true);

  const pools = [[x - 3.5, front + 2, 9], [x + 1.4, front + 2.4, 9], [x + 5, front + 7, 15]] as const;
  setSiteLamps('wrecker-yard', pools.map(([px, pz], i) => ({ x: px, z: pz, k: i < 2 ? 0.55 : 0.5 })));
  const light = glowsAtNight(new THREE.MeshBasicMaterial({ map: radialTexture(), color: 0xffc887, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 'opacity', 0, 0.55);
  const ground = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), light, pools.length);
  pools.forEach(([px, pz, r], i) => ground.setMatrixAt(i, new THREE.Matrix4().makeScale(r * 2, 1, r * 2).setPosition(px, baseY + 0.07, pz)));
  ground.computeBoundingSphere();
  ground.name = 'wrecker-yard-light';
  root.add(ground);
}
