import * as THREE from 'three';
import type { PaintPart } from '../data/carPaint';
import type { BuildingDef, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';

/** Where round the car it starts for each part, from the nose */
const START: Record<PaintPart, number> = { body: 0.65, stripe: 1.35 };
const DRIFT = 0.16;
/** The screen covers the right of the window, so the car stands left of the middle */
const ASIDE = 0.34;

/** The view while you choose paint (#949): slowly round the real car, staying out of the buildings beside it */
export class PaintCamera {
  private readonly view = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private part: PaintPart | null = null;
  private angle = 0;
  private way = 1;
  /** Swinging round to the part just picked */
  private goal: number | null = null;

  /** `props`: what stands on the street. A lamp post this close to the line of sight would cover the car. */
  constructor(private readonly buildings: readonly BuildingDef[], private readonly props: () => readonly { knockedUntil: number; rest: { x: number; z: number; w: number; h: number } }[] = () => []) {}

  sync(at: { car: VehicleState | undefined; part: PaintPart } | null, dt: number): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
    if (!at?.car) {
      this.part = null;
      return null;
    }
    const { car, part } = at, { length, height } = VEHICLE_ARCHETYPES[car.archetype], far = length * 0.95 + 2.6;
    const spot = (angle: number) => ({ x: car.pos.x + Math.sin(car.yaw + angle) * far, z: car.pos.z + Math.cos(car.yaw + angle) * far });
    const open = (angle: number) => {
      const { x, z } = spot(angle), dx = car.pos.x - x, dz = car.pos.z - z;
      if (this.props().some(({ knockedUntil, rest: r }) => {
        const along = ((r.x - x) * dx + (r.z - z) * dz) / (far * far);
        return !knockedUntil && r.h > 1.2 && along > -0.1 && along < 0.8 && Math.abs((r.x - x) * dz - (r.z - z) * dx) / far < 2.2 * Math.max(0.45, along) + r.w / 2;
      })) return false;
      return !this.buildings.some((b) => Math.abs(x - b.x) < b.width / 2 + 0.6 && Math.abs(z - b.z) < b.depth / 2 + 0.6 && car.pos.y + 1 > (b.baseY ?? 0) && car.pos.y < (b.baseY ?? 0) + b.height);
    };
    if (part !== this.part) {
      const first = this.part === null, want = START[part];
      const free = [want, -want, Math.PI - want, want - Math.PI, ...Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12)].find(open) ?? want;
      this.part = part;
      const turn = Math.atan2(Math.sin(free - this.angle), Math.cos(free - this.angle));
      const clear = !first && Array.from({ length: 16 }, (_, i) => this.angle + (turn * i) / 16).every(open);
      if (!clear) this.angle = free; // a post on the way round: cut there instead
      this.goal = clear ? free : null;
    }
    if (this.goal !== null) {
      const left = Math.atan2(Math.sin(this.goal - this.angle), Math.cos(this.goal - this.angle));
      this.angle += left * (1 - Math.exp(-4 * dt));
      if (Math.abs(left) < 0.02) this.goal = null;
    } else {
      const next = this.angle + this.way * DRIFT * dt;
      if (open(next)) this.angle = next;
      else this.way *= -1;
    }
    const { x, z } = spot(this.angle), { pos, look } = this.view;
    pos.set(x, car.pos.y + height * 0.55 + 0.9, z);
    const dx = (car.pos.x - x) / far, dz = (car.pos.z - z) / far;
    look.set(car.pos.x - dz * far * ASIDE, car.pos.y + height * 0.42, car.pos.z + dx * far * ASIDE);
    return this.view;
  }
}
