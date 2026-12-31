import type { CargoSwap, CargoView } from '../../../server/types';
import { tyreBits } from './flatTyres';
import { sameLevel } from './belowGround';
import type { AgentState, CityConfig, ItemEntity, Vec3, VehicleState } from '../data/types';
import { VEHICLE_ARCHETYPES } from '../data/vehicleConfig';
import { toldHealth } from './carBullets';
import { createRemotePeerMotion, PLAIN_CAR, stepRemotePeerMotion, type RemotePeerMotion } from '../net/remotePeerState';
import type { PeerStatePacket } from '../net/roomSync';
import { type Rider, liftAshore, tryToggleEnterExitVehicle } from './agentPhysics';
import { getPassengerCapacity, getSeatSpecs } from './passengerSeats';
import { pickSpotterPin, type SpotterPin } from './passengerSupport';
import { querySupportSurface, type SolidBox } from './math';

/** Whose vehicle a player rides in, and which of its passenger seats they have */
export interface Ride {
  driverId: string;
  seat: number;
}

interface Room {
  readonly peerId: string;
  readonly peers: ReadonlyMap<string, PeerStatePacket>;
}

const REACH = 4.2;
const SAME_SPOT = 1;
/** Faster than this (m/s) nobody climbs in or out */
const STEP_SPEED = 2;

/**
 * Riding in a friend's vehicle (#238). Every player simulates their own vehicle and sends it to the others, so a
 * passenger is carried by the friend's packets: `car` is a stand-in for that vehicle in this player's world. The rider
 * sends their seat, which is how everyone else knows it is taken.
 */
export class RideAlong {
  ride: Ride | null = null;
  car: VehicleState | null = null;
  /** False when a wall is in the way */
  canReach: (from: Vec3, to: Vec3) => boolean = () => true;
  private motion: RemotePeerMotion | null = null;
  private aboard = new Set<string>();

  constructor(private readonly room: Room, private readonly city: CityConfig, private readonly say: (text: string, tone: 'info' | 'alert') => void) {}

  /** The seats of `driverId`'s vehicle that other players hold */
  private taken(driverId: string): Map<number, string> {
    const seats = new Map<number, string>();
    for (const p of this.room.peers.values()) {
      if (p.riding?.driverId !== driverId) continue;
      const holder = seats.get(p.riding.seat);
      if (!holder || p.peerId < holder) seats.set(p.riding.seat, p.peerId);
    }
    return seats;
  }

  private freeSeat(driver: PeerStatePacket): number {
    const taken = this.taken(driver.peerId);
    return getSeatSpecs(driver.archetype).findIndex((_, i) => !taken.has(i));
  }

  /**
   * The friend's vehicle within reach, unless an empty one is clearly nearer. Every player's world has its own copy of a
   * parked car, so a friend sitting in one may be on top of yours: theirs wins.
   */
  private driverInReach(local: AgentState, vehicles: readonly VehicleState[]): PeerStatePacket | null {
    if (local.vehicleId || !local.alive) return null;
    const far = (pos: { x: number; z: number }) => Math.hypot(pos.x - local.pos.x, pos.z - local.pos.z);
    let best: PeerStatePacket | null = null;
    let reach = REACH;
    for (const v of vehicles) if (!v.driverId && sameLevel(this.city, v.pos, local.pos)) reach = Math.min(reach, far(v.pos) + SAME_SPOT);
    for (const p of this.room.peers.values()) {
      if (!p.inVehicle || far(p.pos) >= reach || Math.abs(p.pos.y - local.pos.y) > (VEHICLE_ARCHETYPES[p.archetype].water ? 2.8 : 2.2) || !this.canReach(local.pos, p.pos)) continue;
      best = p;
      reach = far(p.pos);
    }
    return best;
  }

  /** Where the friend's vehicle that you could get into stands */
  offer(local: AgentState, vehicles: readonly VehicleState[]): PeerStatePacket['pos'] | null {
    const driver = this.ride ? null : this.driverInReach(local, vehicles);
    return driver && Math.abs(driver.speed) <= STEP_SPEED ? driver.pos : null;
  }

  prompt(local: AgentState, vehicles: readonly VehicleState[], items: readonly ItemEntity[]): string | null {
    if (this.ride) return Math.abs(this.car?.speed ?? 0) > STEP_SPEED ? '[I] Cargo' : '[E] Get out   [I] Cargo';
    const driver = this.driverInReach(local, vehicles);
    if (!driver) return null;
    if (Math.abs(driver.speed) > STEP_SPEED) return null;
    if (items.some((it) => it.category === 'bulk' && local.slots.includes(it.id))) return 'Too big for the cabin';
    const seat = this.freeSeat(driver);
    return seat < 0 ? `${driver.name}'s ${driver.archetype} is full` : `[E] Ride with ${driver.name} (${getSeatSpecs(driver.archetype)[seat].label})`;
  }

  /** [E]: takes a seat with a friend, or gets out. True when that used the press. */
  press(local: AgentState, vehicles: readonly VehicleState[], items: ItemEntity[], colliders: SolidBox[]): boolean {
    if (this.ride) {
      this.climbOut(local, colliders);
      return true;
    }
    const driver = this.driverInReach(local, vehicles);
    if (!driver || Math.abs(driver.speed) > STEP_SPEED) return false;
    const bulk = items.find((it) => it.category === 'bulk' && local.slots.includes(it.id));
    const seat = this.freeSeat(driver);
    if (bulk) this.say(`${bulk.label} is too big for the cabin.`, 'alert');
    else if (seat < 0) this.say(`Every seat with ${driver.name} is taken (${getPassengerCapacity(driver.archetype)}).`, 'info');
    else {
      this.ride = { driverId: driver.peerId, seat };
      this.motion = createRemotePeerMotion(driver);
      this.car = standIn(driver, this.motion, this.city);
      local.vehicleId = this.car.id;
      local.insideBuildingId = null;
      local.aiming = false;
      local.reload = undefined;
      this.say(`Riding with ${driver.name}. [E] to get out when you stop.`, 'info');
    }
    return true;
  }

  /** Back from a reload: into the seat again, if that friend's vehicle still stands where the player was */
  resume(driverId: string, local: AgentState, vehicles: readonly VehicleState[], items: ItemEntity[], colliders: SolidBox[]): boolean {
    if (this.driverInReach(local, vehicles)?.peerId !== driverId) return false;
    this.press(local, vehicles, items, colliders);
    return this.ride !== null;
  }

  private rider(): Rider {
    return { seat: this.ride!.seat, others: [...this.room.peers.values()].filter((p) => !p.inVehicle && !p.riding).map((p) => p.pos) };
  }

  private climbOut(local: AgentState, colliders: SolidBox[]): void {
    if (Math.abs(this.car!.speed) > STEP_SPEED) {
      this.say('Wait until you stop.', 'info');
      return;
    }
    const res = tryToggleEnterExitVehicle(local, [this.car!], [], this.city, colliders, this.rider());
    if (res.action === 'exited') this.end();
    else this.say(VEHICLE_ARCHETYPES[this.car!.archetype].air ? 'You can only climb out on the ground.' : 'Pull up alongside a dock or the shore to step off.', 'info');
  }

  /** The driver got out, left or swapped vehicle, or you were critically injured (#47): stand beside where it was, or on the nearest dry ground */
  putOut(local: AgentState, colliders: SolidBox[]): void {
    const car = this.car!;
    if (tryToggleEnterExitVehicle(local, [car], [], this.city, colliders, this.rider()).action !== 'exited') liftAshore(local, car, this.city, colliders);
    local.vehicleId = null;
    this.end();
    this.say('The ride is over.', 'info');
  }

  private end(): void {
    this.ride = this.car = this.motion = null;
  }

  /** Once a tick, after the vehicles have moved */
  step(local: AgentState, dt: number, colliders: SolidBox[]): void {
    this.announceRiders();
    if (!this.ride) return;
    // an arrest, a hospital trip or a night's sleep took the player out of the seat
    if (local.vehicleId !== this.car!.id || !local.alive) {
      if (local.vehicleId === this.car!.id) local.vehicleId = null;
      this.end();
      return;
    }
    const driver = this.room.peers.get(this.ride.driverId);
    if (!driver?.inVehicle || driver.archetype !== this.car!.archetype) return this.putOut(local, colliders);
    // two players took the same seat at the same moment: everyone agrees that the lower id keeps it
    const holder = this.taken(driver.peerId).get(this.ride.seat);
    if (holder && holder < this.room.peerId) {
      const seat = this.freeSeat(driver);
      if (seat < 0) return this.putOut(local, colliders);
      this.ride = { ...this.ride, seat };
    }
    stepRemotePeerMotion(this.motion!, driver, dt, this.city);
    this.car = standIn(driver, this.motion!, this.city);
    local.pos = { ...this.car.pos };
    local.vel = { ...this.car.vel };
    local.yaw = this.car.yaw;
  }

  /** Number of remote players currently riding in the local player's vehicle. */
  public passengerCount(): number {
    return this.aboard.size;
  }

  private manifest?: { car: VehicleState; slots: string[]; view: CargoView };
  private revision = 0;

  /** Only the driver holds actual items. Give riders labels and a version of the order they can act on. */
  cargo(car: VehicleState | null, items: readonly ItemEntity[]): CargoView | undefined {
    if (!car || !this.aboard.size) {
      this.manifest = undefined;
      return;
    }
    const prior = this.manifest;
    const slots = car.trunkSlots;
    if (prior?.car === car && prior.slots.length === slots.length && slots.every((id, i) => prior.slots[i] === id)) return prior.view;
    const labels = slots.map(id => (items.find(i => i.id === id)?.label || 'Cargo').slice(0, 48));
    const view = { revision: ++this.revision, labels };
    this.manifest = { car, slots: [...slots], view };
    return view;
  }

  swapCargo(peerId: string, swap: CargoSwap, car: VehicleState | null, items: readonly ItemEntity[]): void {
    const rider = this.room.peers.get(peerId);
    const seat = rider?.riding?.seat;
    if (!car || rider?.inVehicle || seat == null || !getSeatSpecs(car.archetype)[seat]
      || this.taken(this.room.peerId).get(seat) !== peerId || !this.aboard.has(peerId)) return;
    const { revision, from, to } = swap;
    const slots = car.trunkSlots;
    if (this.cargo(car, items)?.revision !== revision || ![from, to].every(i => Number.isInteger(i) && i >= 0 && i < slots.length)) return;
    [slots[from], slots[to]] = [slots[to], slots[from]];
    this.manifest = undefined; // retire this version before the next request, even in the same frame
  }

  /** Active GPS pin placed by a riding passenger, if any. */
  public spotterPin(): SpotterPin | null {
    return pickSpotterPin(this.room.peers.values(), this.room.peerId);
  }

  /** Tells a driver who climbs in and out */
  private announceRiders(): void {
    const now = new Set<string>();
    for (const p of this.room.peers.values()) {
      if (p.riding?.driverId !== this.room.peerId) continue;
      now.add(p.peerId);
      if (!this.aboard.has(p.peerId)) this.say(`${p.name} got in.`, 'info');
    }
    for (const id of this.aboard) if (!now.has(id)) this.say(`${this.room.peers.get(id)?.name ?? 'Your passenger'} got out.`, 'info');
    this.aboard = now;
  }
}

/** A friend's vehicle as this player's game needs it: where it is and how it moves, never simulated */
export function standIn(driver: PeerStatePacket, motion: RemotePeerMotion, city?: CityConfig): VehicleState {
  const spec = VEHICLE_ARCHETYPES[driver.archetype];
  const { color, accent, ram } = driver.car ?? PLAIN_CAR;
  const pos = { ...motion.pos };
  return {
    id: `ride_${driver.peerId}`, archetype: driver.archetype, label: driver.archetype, ownerId: driver.peerId, driverId: driver.peerId,
    isPersonalOwned: false, isStolen: false, hasRamBumper: ram, flats: tyreBits(driver.car?.flats), locked: false, trunkOpen: false, trunkSlots: [], color, accentColor: accent,
    pos, yaw: motion.yaw, pitch: motion.pitch, roll: motion.roll, speed: driver.speed,
    vel: { x: Math.sin(motion.yaw) * driver.speed, y: 0, z: Math.cos(motion.yaw) * driver.speed },
    grounded: !spec.air || !city || pos.y - querySupportSurface(city, pos.x, pos.z, pos.y).y < 0.6,
    steerAngle: motion.steer, wheelSpin: motion.wheelSpin, gear: 1, rpm: 0.2, airTilt: 0, pitchVel: 0, rollVel: 0, yawVel: 0, wheelTravel: [0, 0, 0, 0], drifting: false,
    ...toldHealth(driver.car, spec.maxHealth), sirenActive: false, airTime: 0, lastLaunchPos: null,
    lastSafePos: { ...pos }, lastSafeYaw: motion.yaw, impactFlash: 0,
  };
}
