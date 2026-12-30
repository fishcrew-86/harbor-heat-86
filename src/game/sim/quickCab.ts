import { isInsideRoad } from '../data/streetLamps';
import type { AgentState, CareerEconomyState, RoadDef, Vec3 } from '../data/types';
import { cleanFunds, payClean } from '../modes/economy';
import { AGENT_RADIUS, bodyFits } from './agentPhysics';
import { isRoof, streetSpot, type Ground } from './bustPenalty';
import { distXZ, querySupportSurface, type SolidBox } from './math';

/** The cab at the kerb after an arrest (#804): one quick ride back to near where you were caught. */
export const CAB_FARE = 40;
export const CAB_WAIT_SEC = 180;
/** Caught closer to home than this and you may as well walk */
const WORTH_A_RIDE_M = 100;
/** It drops you this far from the spot, not on top of it */
const DROP_AWAY_M = 40;
const HALF = { w: 1, l: 2.4 };
const REACH = 1.8;

export interface WaitingCab {
  pos: Vec3;
  yaw: number;
  leftSec: number;
  to: Vec3;
  toYaw: number;
}

export class QuickCab {
  cab: WaitingCab | null = null;
  /** Rides taken: the screen fades when it goes up */
  rides = 0;

  /** Sends a cab to the kerb nearest to `me`. False when there is no kerb, or the ride isn't worth it. */
  call(ground: Ground, me: Vec3, caughtAt: Vec3): boolean {
    this.cab = null;
    if (distXZ(me, caughtAt) < WORTH_A_RIDE_M) return false;
    const kerb = kerbNear(ground, me);
    const to = kerb && streetSpot(ground, caughtAt, DROP_AWAY_M);
    if (!to || distXZ(me, to) < WORTH_A_RIDE_M / 2) return false;
    this.cab = { ...kerb, leftSec: CAB_WAIT_SEC, to, toYaw: Math.atan2(caughtAt.x - to.x, caughtAt.z - to.z) };
    return true;
  }

  step(dt: number, local: AgentState): void {
    const { cab } = this;
    if (!cab) return;
    cab.leftSec -= dt;
    const near = distXZ(local.pos, cab.pos) < 8;
    if (cab.leftSec <= 0 && !near) this.cab = null; // it doesn't drive off under your nose
    if (local.vehicleId || !near || Math.abs(local.pos.y - cab.pos.y) > 1.6) return;
    // you walk round it
    const { side, along } = this.local(local.pos);
    const inW = HALF.w + AGENT_RADIUS - Math.abs(side), inL = HALF.l + AGENT_RADIUS - Math.abs(along);
    if (inW <= 0 || inL <= 0) return;
    this.place(local.pos, inW < inL ? side + Math.sign(side || 1) * inW : side, inW < inL ? along : along + Math.sign(along || 1) * inL);
  }

  prompt(local: AgentState, heat: number, funds: number): string | null {
    if (!this.inReach(local)) return null;
    if (heat > 0) return 'The cab won\'t take you with the police after you';
    return `[E] Cab back into town · ${funds >= CAB_FARE ? `$${CAB_FARE} Clean` : 'free, your Wallet is empty'}`;
  }

  /** Takes the ride. Returns what you paid, or null when there is no cab to take here. */
  ride(local: AgentState, career: CareerEconomyState): number | null {
    if (!this.inReach(local) || career.heat > 0) return null;
    const { to, toYaw } = this.cab!;
    const fare = cleanFunds(career) >= CAB_FARE ? CAB_FARE : 0;
    if (fare) payClean(career, fare);
    Object.assign(local, { pos: { ...to }, vel: { x: 0, y: 0, z: 0 }, yaw: toYaw, pitch: 0, grounded: true, lastGroundY: to.y, insideBuildingId: null });
    this.cab = null;
    this.rides++;
    return fare;
  }

  inReach(local: AgentState): boolean {
    if (!this.cab || local.vehicleId || !local.alive || Math.abs(local.pos.y - this.cab.pos.y) > 1.6) return false;
    const { side, along } = this.local(local.pos);
    return Math.abs(side) < HALF.w + REACH && Math.abs(along) < HALF.l + REACH;
  }

  private local(p: Vec3): { side: number; along: number } {
    const { pos, yaw } = this.cab!;
    const dx = p.x - pos.x, dz = p.z - pos.z;
    return { side: dx * Math.cos(yaw) - dz * Math.sin(yaw), along: dx * Math.sin(yaw) + dz * Math.cos(yaw) };
  }

  private place(p: Vec3, side: number, along: number): void {
    const { pos, yaw } = this.cab!;
    p.x = pos.x + side * Math.cos(yaw) + along * Math.sin(yaw);
    p.z = pos.z - side * Math.sin(yaw) + along * Math.cos(yaw);
  }
}

/** Beside the nearest road, off the lanes where there is room, a few metres along so it blocks no door */
function kerbNear({ city, colliders, vehicles }: Ground, me: Vec3): { pos: Vec3; yaw: number } | null {
  const gap = (r: RoadDef) => Math.hypot(Math.max(0, Math.abs(me.x - r.x) - r.width / 2), Math.max(0, Math.abs(me.z - r.z) - r.depth / 2));
  const roads = city.roads.filter((r) => r.shape !== 'circle' && gap(r) < 90).sort((a, b) => gap(a) - gap(b)).slice(0, 4);
  for (const inset of [-1.3, 1.3]) for (const road of roads) {
    const ew = road.orientation === 'ew';
    const [mid, across, half, end] = ew ? [road.x, road.z, road.depth / 2, road.width / 2] : [road.z, road.x, road.width / 2, road.depth / 2];
    const side = (ew ? me.z : me.x) >= across ? 1 : -1;
    for (let k = 0; k <= 12; k++) for (const dir of [1, -1]) {
      const along = (ew ? me.x : me.z) + dir * (6 + k * 2);
      if (Math.abs(along - mid) > end - 4) continue;
      const off = across + side * (half - inset);
      const yaw = ew ? Math.PI / 2 : 0;
      const at = (d: number) => (ew ? { x: along + d, z: off } : { x: off, z: along + d });
      const y = querySupportSurface(city, at(0).x, at(0).z, me.y).y;
      const clear = [-2, 0, 2].every((d) => {
        const p = at(d), s = querySupportSurface(city, p.x, p.z, me.y);
        return !s.isWater && !s.isRamp && !isRoof(s.surfaceId) && Math.abs(s.y - y) < 0.1 && bodyFits({ ...p, y }, 1.05, colliders as SolidBox[])
          && !city.roads.some((r) => r !== road && isInsideRoad(r, p.x, p.z));
      });
      const pos = { ...at(0), y };
      if (clear && !vehicles.some((v) => distXZ(v.pos, pos) < 6)) return { pos, yaw };
    }
  }
  return null;
}
