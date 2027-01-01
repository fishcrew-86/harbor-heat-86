import type { PlayerInput, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/**
 * The noises the player's own vehicle makes besides its engine (#782): the horn, tyres sliding and crashes. The game
 * plays them around the player and sends them with the car, so friends hear them from where the car is.
 */
export interface CarNoiseNews {
  /** 0.15 (idle) to 1 (redline), and the foot on the gas, -1..1 */
  revs: number;
  throttle: number;
  /** How hard the tyres slide, 0..1 */
  skid: number;
  /** How hard its bodywork scrapes along a wall or another car, 0..1 (#805) */
  scrape: number;
  horn: boolean;
  /** Every crash adds one to `n`; `power` is how hard the last one was, 0..1. A crash between two packets is never lost. */
  bump: { n: number; power: number };
}

/** The most a car's speed changes in one step without hitting anything: full brakes, the tyres' grip, a handbrake */
const SMOOTH_CHANGE = 95;
/** A change of speed above that is a crash, and this much more is the hardest one (m/s) */
const CRASH_FROM = 1.6;
const CRASH_SPAN = 12;
/** How far a crash can push a car out of a wall in one step, beyond where it was going (m) */
const PUT = 0.6;
export const MAX_BUMPS = 1_000_000;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

export class CarNoise {
  horn = false;
  skid = 0;
  scrape = 0;
  throttle = 0;
  bumps = 0;
  bumpPower = 0;
  private last: { id: string; x: number; z: number; vx: number; vz: number } | null = null;

  /** Once a sim step, with the vehicle the player drives (null on foot) and what they press */
  step(v: VehicleState | null, input: PlayerInput | null, dt: number): void {
    if (!v || v.disabled || dt <= 0) {
      this.horn = false;
      this.skid = 0;
      this.scrape = 0;
      this.throttle = 0;
      this.last = v && dt > 0 ? { id: v.id, x: v.pos.x, z: v.pos.z, vx: v.vel.x, vz: v.vel.z } : null;
      return;
    }
    const { air, water } = VEHICLE_ARCHETYPES[v.archetype];
    this.horn = !air && Boolean(input?.horn);
    this.throttle = round2(Math.max(-1, Math.min(1, input?.throttle ?? 0)));

    const was = this.last;
    // a car put somewhere (a recovery, a garage, a lift) has its speed reset too: only a car that moved as it was going hits
    // and one stopped dead by the game (parked, lifted, a screen opened) has a speed of exactly nothing, which no wall gives
    const stopped = v.vel.x === 0 && v.vel.z === 0;
    if (was && was.id === v.id && !stopped && Math.hypot(v.pos.x - was.x, v.pos.z - was.z) < Math.hypot(was.vx, was.vz) * dt + PUT) {
      const change = Math.hypot(v.vel.x - was.vx, v.vel.z - was.vz) - SMOOTH_CHANGE * dt;
      if (change > CRASH_FROM) {
        this.bumps = (this.bumps + 1) % MAX_BUMPS;
        this.bumpPower = round2(clamp01((change - CRASH_FROM) / CRASH_SPAN + 0.12));
      }
    }
    this.last = { id: v.id, x: v.pos.x, z: v.pos.z, vx: v.vel.x, vz: v.vel.z };

    let slide = 0;
    if (!air && !water && v.grounded) {
      const fwd = v.vel.x * Math.sin(v.yaw) + v.vel.z * Math.cos(v.yaw);
      const side = Math.abs(v.vel.x * Math.cos(v.yaw) - v.vel.z * Math.sin(v.yaw));
      const sliding = clamp01((side - 1.8) / 5);
      // wheels locked by the brakes or the handbrake, rolling fast
      const braking = input && (input.handbrake || (input.throttle < -0.5 && fwd > 0.5)) ? clamp01((Math.abs(fwd) - 5) / 12) * 0.7 : 0;
      slide = Math.max(sliding, braking);
    }
    // a slide takes a moment to die away, and starts at once
    this.skid = round2(slide > this.skid ? slide : Math.max(slide, this.skid - dt * 4));
    // a car bounces along a wall, touching it every few steps: the scrape holds over the gaps
    const rub = air || water ? 0 : clamp01(((v.rub ?? 0) - 2) / 16);
    this.scrape = round2(rub > this.scrape ? rub : Math.max(rub, this.scrape - dt * 2.5));
  }

  /** What goes out with the car (#782) */
  news(v: VehicleState): CarNoiseNews {
    return {
      revs: round2(clamp01(v.rpm)),
      throttle: this.throttle,
      skid: this.skid,
      scrape: this.scrape,
      horn: this.horn,
      bump: { n: this.bumps, power: this.bumpPower },
    };
  }
}
