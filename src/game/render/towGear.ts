import * as THREE from 'three';
import type { VehicleState } from '../data/types';

/** What moves on the back of the tow truck (#865), named as in art/baku/cars.js */
export const TOW_PARTS = ['drum', 'pulley', 'hook', 'lift', 'beacon_l', 'beacon_r'] as const;

/** Radius the cable winds at, on the drum and over the boom's pulley (m) */
const DRUM_R = 0.137, PULLEY_R = 0.1;
/** The wheel-lift is modelled down; folded up against the tail it is turned by this much */
const FOLDED = 1.45;
/** Reeled in to this much cable, a load is about to arrive (m) */
const READY_M = 6;
/** With a car on it, its far end rides this much higher (radians) */
const LADEN = 0.24;

/** The two roof beacons' own paint: dull amber until the winch is at work */
export function towBeacons() {
  const lens = () => new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: DULL, roughness: 0.3 });
  return { beaconL: lens(), beaconR: lens() };
}
const DULL = 0.15;

export type TowGear = ReturnType<typeof createTowGear>;

/** The winch, hook, wheel-lift and beacons follow the truck's `winch` */
export function createTowGear(part: (name: string) => THREE.Object3D, lamps: ReturnType<typeof towBeacons>) {
  const [drum, pulley, hook, lift, beaconL, beaconR] = TOW_PARTS.map(part);
  drum.rotation.order = pulley.rotation.order = 'XYZ';
  lift.rotation.x = FOLDED;
  let fresh = true, down = false, lastTurn = 0, lastElapsed = 0;
  return {
    /** At work it shows from any distance */
    busy: false,
    animate(v: VehicleState, elapsed: number) {
      const w = v.winch, dt = Math.min(0.1, Math.max(0, elapsed - lastElapsed));
      lastElapsed = elapsed;
      const out = w?.out ?? 0, working = !!w && (w.mode !== 'home' || out > 0);
      this.busy = working;
      // paying out turns the top of the drum back towards the hook
      drum.rotation.x = -out / DRUM_R;
      pulley.rotation.x = -out / PULLEY_R;
      hook.rotation.x += (THREE.MathUtils.clamp(-v.speed * 0.012 + Math.sin(elapsed * 5) * Math.min(0.05, Math.abs(v.speed) * 0.01), -0.3, 0.3) - hook.rotation.x) * 0.1;
      // down in good time for what the cable brings in to roll over it
      const ready = w?.mode === 'hooked' && !!w.lifts && w.reel === 1 && out < READY_M;
      if (w?.mode !== 'hooked') down = false;
      else if (ready || out > READY_M + 1) down = ready;
      const angle = w?.mode === 'lifted' ? LADEN * w.raised : down ? 0 : FOLDED;
      lift.rotation.x += (angle - lift.rotation.x) * (fresh ? 1 : 1 - Math.exp(-2.5 * dt)); // a truck you first see at work is already set up for it
      fresh = false;
      if (working) lastTurn += dt * 6;
      beaconL.rotation.y = lastTurn;
      beaconR.rotation.y = Math.PI - lastTurn;
      // each flares as its mirror swings past, one after the other
      lamps.beaconL.emissiveIntensity = working ? 0.5 + 3 * Math.max(0, Math.cos(lastTurn)) : DULL;
      lamps.beaconR.emissiveIntensity = working ? 0.5 + 3 * Math.max(0, -Math.cos(lastTurn)) : DULL;
    },
  };
}
