import * as THREE from 'three';
import type { VehicleState } from '../data/types';
import type { RoadKind } from '../data/roadLayout';
import { SMOKES_BELOW } from '../sim/vehiclePhysics';
import { glowsAtNight } from './atmosphere';

/**
 * The smoke off a damaged car's engine (#771): a column of puffs that leave the front of the car, swell, rise well clear
 * of its roof and drift back as it drives. The worse the damage, the more puffs, the bigger and the darker; a wreck
 * pours black smoke. Puffs are lit, so street lights catch them at night, and glow a little after dark so they read
 * against the sky.
 */
export interface DamageSmoke {
  group: THREE.Group;
  update: (v: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled' | 'speed'>, elapsed: number) => void;
}

const PUFFS = 12;
/** Seconds a puff takes from the engine to gone */
const LIFE = 2.4;
// one shape for every car, so a plain BufferGeometry: removeRig frees any other kind along with the first car that goes
const shape = new THREE.BufferGeometry().copy(new THREE.IcosahedronGeometry(0.5, 1));

/** Grey for a hurt car, charcoal for a badly hurt one, black for a wreck */
const TIERS = [0xb4b9c0, 0x62666c, 0x232427];
/** What each shade glows after dark: a dim grey even for the black, so it still shows over a dark street */
const NIGHT_GLOW = [0xb4b9c0, 0x8a8f96, 0x6a6e75];
let paints: THREE.MeshLambertMaterial[] | undefined;
/** Each shade as the time of day has it. Never drawn: every car copies it onto its own, which can then fade alone (occlusionFade.ts). */
const paint = (tier: number) =>
  (paints ??= TIERS.map((c, i) =>
    // dark smoke glows a dim grey after dark, or it would vanish into the night road
    glowsAtNight(new THREE.MeshLambertMaterial({ color: c, emissive: NIGHT_GLOW[i], transparent: true, opacity: 0.78 }), 'emissiveIntensity', [0.12, 0.04, 0.03][i], [0.42, 0.36, 0.3][i])
  ))[tier];

/** How bad it is, 0 (just smoking) to 1 (a wreck) */
export function smokeSeverity(v: Pick<VehicleState, 'health' | 'maxHealth' | 'disabled'>): number {
  if (v.disabled || v.health <= 0) return 1;
  const below = SMOKES_BELOW - v.health / v.maxHealth;
  return Math.max(0, Math.min(1, below / SMOKES_BELOW));
}

/** Where a damaged engine's smoke leaves a road vehicle's body, [height, forward]: over the hood, or the short nose of a van or truck */
export const SMOKE_ENGINE: Record<RoadKind, [number, number]> = {
  coupe: [0.85, 1.35], sedan: [0.95, 1.45], police: [0.95, 1.5], muscle: [0.95, 1.55], exotic: [0.8, 1.3],
  pickup: [1.15, 1.75], offroad: [1.2, 1.5], van: [1.1, 2.15], truck: [1.3, 2.88],
};
/** The garbage truck's cab stands over its engine: the smoke comes up its front, clear of the windshield */
export const GARBAGE_TRUCK_ENGINE: [number, number] = [1.3, 3.1];

let made = 0;
/**
 * `engine`: where the smoke leaves the body, [height, forward] in the body's space, just above the hood or the nose of a
 * van or truck. `roof`: how tall the vehicle is, so the column always tops it.
 */
export function createDamageSmoke(engine: [number, number], roof: number): DamageSmoke {
  const group = new THREE.Group();
  group.name = 'damage-smoke';
  group.visible = false;
  const own = paint(0).clone();
  const puffs = Array.from({ length: PUFFS }, () => {
    const m = new THREE.Mesh(shape, own);
    m.renderOrder = 2; // after the car's glass
    group.add(m);
    return m;
  });
  const [y0, z0] = engine;
  const seed = (made++ * 0.618) % 1; // cars don't puff in step
  let tier = -1;
  return {
    group,
    update(v, elapsed) {
      const s = smokeSeverity(v);
      const t = s >= 0.75 ? 2 : s >= 0.35 ? 1 : 0;
      if (t !== tier) {
        tier = t;
        own.color.copy(paint(t).color);
        own.emissive.copy(paint(t).emissive);
      }
      own.emissiveIntensity = paint(t).emissiveIntensity;
      const shown = Math.round(7 + s * (PUFFS - 7));
      const rise = roof - y0 + 1.6 + s * 1.6;
      const swell = 0.9 + s * 0.9;
      const trail = Math.max(-4, Math.min(4, v.speed)) * 0.45;
      for (const [i, p] of puffs.entries()) {
        if (i >= shown) { p.visible = false; continue; }
        const phase = (elapsed / LIFE + seed + i / shown) % 1;
        p.visible = true;
        const wob = Math.sin((phase * 5 + i * 1.7) * Math.PI) * 0.18 * phase;
        const drift = ((i * 0.618) % 1) - 0.5; // each puff leans its own way, so the column isn't a stack
        // fast off the engine, slowing as it climbs, then thinning out at the top
        const up = 1 - (1 - phase) * (1 - phase);
        p.position.set(wob + drift * 1.1 * phase, y0 + up * rise, z0 - phase * phase * (0.9 + trail * 1.6) + drift * 0.5 * phase);
        const size = (0.35 + phase * 1.1) * swell * (0.85 + ((i * 0.381) % 1) * 0.3) * (phase > 0.8 ? (1 - phase) / 0.2 : 1);
        p.scale.set(Math.max(0.01, size * 1.1), Math.max(0.01, size * 0.85), Math.max(0.01, size));
        p.rotation.set(phase * 2 + i, i * 0.9, phase * 1.3);
      }
    },
  };
}
