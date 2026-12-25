import type { AgentState, CareerEconomyState, CityConfig, VehicleState } from '../data/types';
import { isBelowGround, tunnelSupport } from './belowGround';
import { settleBody } from './sprungBody';

/** ADR-025: a reload within two real hours resumes where you were. After that you wake up at home. */
const RESUME_MS = 2 * 60 * 60 * 1000;

/** Keeps where you are in a tunnel in your career, so the next save has it. Clears it once you are out. */
export function noteBelowGround(career: CareerEconomyState, city: CityConfig, me: AgentState): void {
  if (!city.tunnels) return;
  career.belowGround = me.alive && isBelowGround(city, me.pos)
    ? { x: me.pos.x, y: me.pos.y, z: me.pos.z, yaw: me.yaw, at: Date.now(), ...(me.vehicleId ? { vehicleId: me.vehicleId } : {}) }
    : undefined;
}

/** After a reload: back on the tunnel floor you left, in your own car if you were driving it. False if you wake at home. */
export function resumeBelowGround(career: CareerEconomyState, city: CityConfig, me: AgentState, vehicles: VehicleState[]): boolean {
  const was = career.belowGround;
  career.belowGround = undefined;
  if (!was || !city.tunnels || ![was.x, was.y, was.z, was.yaw, was.at].every(Number.isFinite)) return false;
  const away = Date.now() - was.at;
  if (away < 0 || away > RESUME_MS || !isBelowGround(city, was)) return false;
  const floor = tunnelSupport(city.tunnels, was.x, was.z, was.y, 0)!;
  const pos = { x: was.x, y: floor.y, z: was.z };
  const seat = vehicles.find((v) => v.id === me.vehicleId);
  if (seat) seat.driverId = null;
  me.pos = { ...pos };
  me.vel = { x: 0, y: 0, z: 0 };
  me.yaw = was.yaw;
  me.grounded = true;
  me.lastGroundY = pos.y;
  me.insideBuildingId = null;
  me.vehicleId = null;
  const car = vehicles.find((v) => v.id === was.vehicleId && v.isPersonalOwned && !v.impounded && !v.driverId && !v.disabled);
  if (car) {
    car.pos = { ...pos };
    car.vel = { x: 0, y: 0, z: 0 };
    car.yaw = was.yaw;
    car.speed = 0;
    car.lastSafePos = { ...pos };
    car.lastSafeYaw = was.yaw;
    settleBody(car);
    car.driverId = me.id;
    me.vehicleId = car.id;
  }
  return true;
}
