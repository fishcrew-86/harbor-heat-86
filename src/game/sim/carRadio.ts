import { isRadioSetting, RADIO_DIAL, type RadioSetting, type RadioTrack } from '../data/radioStations';
import type { AgentState, CareerEconomyState, Vec3, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { PeerStatePacket } from '../net/roomSync';
import type { TownClock } from './simClock';

/** What a vehicle's radio plays: the station, and the broadcast time that decides the song and the place in it */
export interface RadioNow {
  setting: RadioSetting;
  sec: number;
}

/** Past this a car's radio is lost in the street (#659) */
export const HEARD_M = 26;

/** A radio heard from outside the vehicle (#659). `from` tells one vehicle from another. */
export interface RadioHeard extends RadioNow {
  pos: Vec3;
  from: string;
}

/** A station loops its playlist forever, whether or not anyone listens */
export function nowPlaying(tracks: readonly RadioTrack[], clockSec: number): { track: RadioTrack; offsetSec: number } | null {
  const total = tracks.reduce((sum, t) => sum + t.sec, 0);
  if (!(total > 0)) return null;
  let at = ((clockSec % total) + total) % total;
  for (const track of tracks) {
    if (at < track.sec) return { track, offsetSec: at };
    at -= track.sec;
  }
  return { track: tracks[0], offsetSec: 0 };
}

/** Further off the broadcast than this, a song has to jump back onto it */
export const JUMP_SEC = 4;

/**
 * How fast to play a song that is `aheadSec` ahead of the broadcast (negative: behind). Below 20 frames a second the game's
 * clock runs slow, so the song slows with it instead of skipping back again and again.
 */
export function playRate(aheadSec: number): number {
  if (Math.abs(aheadSec) < 0.25) return 1;
  return Math.round(Math.min(1.1, Math.max(0.65, 1 - aheadSec * 0.1)) * 50) / 50;
}

export function turnDial(from: RadioSetting, step: number): RadioSetting {
  const n = RADIO_DIAL.length;
  return RADIO_DIAL[(((RADIO_DIAL.indexOf(from) + step) % n) + n) % n];
}

/** A vehicle nobody has tuned is on some station or other, never off */
function factorySetting(vehicleId: string, day: number): RadioSetting {
  let hash = day;
  for (const c of vehicleId) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return RADIO_DIAL[hash % (RADIO_DIAL.length - 1)];
}

/** A passenger's own turn of the dial counts at once, until the driver's next packets can carry it */
const PENDING_SEC = 1.5;

interface World {
  readonly elapsedSec: number;
  readonly townClock: TownClock;
  readonly career: CareerEconomyState;
  readonly rideAlong: { ride: { driverId: string } | null };
  readonly roomSync: {
    readonly peerId: string;
    readonly peers: ReadonlyMap<string, PeerStatePacket>;
    sendRadio(driverId: string, setting: RadioSetting): void;
  };
  getLocalVehicle(): VehicleState | null;
  getLocalAgent(): AgentState;
  readonly vehicles: readonly VehicleState[];
}

/**
 * The radio in the vehicle you sit in (#404). It belongs to the vehicle, so everyone aboard hears the driver's and
 * anyone can tune it. Each player's own vehicles remember their setting in the career save.
 */
export class CarRadio {
  /** The vehicle this player was last in, while it is still on: its radio plays on however far they walk (#757) */
  private left: VehicleState | null = null;
  private pending: { driverId: string; setting: RadioSetting; until: number } | null = null;
  /** Short reactive police-scanner/DJ sting displayed on the radio ticker (#735, ADR-031) */
  private sting: { text: string; untilSec: number } | null = null;

  constructor(private readonly world: World) {}

  private settingOf(v: VehicleState): RadioSetting {
    const saved = v.isPersonalOwned ? this.world.career.radioSettings?.[v.id] : undefined;
    v.radio ??= isRadioSetting(saved) ? saved : factorySetting(v.id, this.world.townClock.day);
    return v.radio;
  }

  /**
   * Once a sim step, and before each look: keeps track of the vehicle just left. Walking away doesn't turn it off: only a wreck, the pound, or
   * getting into another vehicle does, a seat in a friend's included (#757). The game has no ignition switch, so that is
   * what "the car is off" means here.
   */
  step(): void {
    const { world } = this;
    const driving = world.getLocalVehicle();
    if (driving) this.left = driving;
    else if (world.rideAlong.ride || (this.left && (!world.vehicles.includes(this.left) || this.left.disabled || this.left.impounded))) this.left = null;
  }

  /** Null outside a vehicle */
  now(): RadioNow | null {
    this.step();
    const { townClock: clock, rideAlong, roomSync, elapsedSec } = this.world;
    const vehicle = this.world.getLocalVehicle();
    if (vehicle) return { setting: this.settingOf(vehicle), sec: clock.day * clock.dayLengthSec + clock.timeSec };
    if (!rideAlong.ride) return null;
    const { driverId } = rideAlong.ride;
    const heard = roomSync.peers.get(driverId)?.radio;
    if (!heard || !isRadioSetting(heard.setting)) return null; // their version may have a station this one lacks
    const pending = this.pending?.driverId === driverId && elapsedSec < this.pending.until ? this.pending : null;
    return { setting: pending?.setting ?? heard.setting, sec: heard.sec };
  }

  private away(p: Vec3): number {
    const me = this.world.getLocalAgent().pos;
    return Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z);
  }

  /** The vehicle just left, while it is still on */
  private stillLeft(): VehicleState | null {
    this.step();
    return this.world.getLocalVehicle() || this.world.rideAlong.ride ? null : this.left;
  }

  /** What the vehicle this player left plays, for friends to hear from it too (#757). Null once its radio or the car is off. */
  playingIn(car: VehicleState): RadioNow | null {
    if (this.stillLeft() !== car) return null;
    const { townClock: clock } = this.world;
    const setting = this.settingOf(car);
    return setting === 'off' ? null : { setting, sec: clock.day * clock.dayLengthSec + clock.timeSec };
  }

  /** On foot: the nearest radio in earshot, of the vehicle just left, one a friend drives (#659) or one a friend left (#757). Null aboard a vehicle. */
  outside(): RadioHeard | null {
    const { townClock: clock, roomSync } = this.world;
    if (this.now() || this.world.rideAlong.ride) return null;
    const away = (p: Vec3) => this.away(p);
    const left = this.stillLeft();
    const heard: RadioHeard[] = [];
    if (left && away(left.pos) <= HEARD_M) heard.push({ setting: this.settingOf(left), sec: clock.day * clock.dayLengthSec + clock.timeSec, pos: left.pos, from: left.id });
    for (const [id, p] of roomSync.peers) {
      if (p.inVehicle && p.radio && isRadioSetting(p.radio.setting) && away(p.pos) <= HEARD_M) heard.push({ ...p.radio, pos: p.pos, from: id });
      const parked = p.inVehicle ? undefined : p.parked;
      if (parked?.radio && isRadioSetting(parked.radio.setting) && away(parked.pos) <= HEARD_M) heard.push({ ...parked.radio, pos: parked.pos, from: `parked_${id}` });
    }
    return heard.filter((h) => h.setting !== 'off').sort((a, b) => away(a.pos) - away(b.pos))[0] ?? null;
  }

  tune(step: number): void {
    const now = this.now();
    if (!now) return;
    const setting = turnDial(now.setting, step);
    const vehicle = this.world.getLocalVehicle();
    if (vehicle) return this.set(vehicle, setting);
    const { driverId } = this.world.rideAlong.ride!;
    this.pending = { driverId, setting, until: this.world.elapsedSec + PENDING_SEC };
    this.world.roomSync.sendRadio(driverId, setting);
  }

  queueSting(text: string, durationSec = 4.5): void {
    this.sting = { text, untilSec: this.world.elapsedSec + durationSec };
  }

  activeSting(): string | null {
    if (!this.sting || this.world.elapsedSec >= this.sting.untilSec) {
      this.sting = null;
      return null;
    }
    const cur = this.now();
    if (!cur || cur.setting === 'off') return null;
    return this.sting.text;
  }

  /** A passenger turned the dial in the vehicle this player drives */
  tunedBy(peerId: string, setting: unknown): void {
    const vehicle = this.world.getLocalVehicle();
    const aboard = this.world.roomSync.peers.get(peerId)?.riding?.driverId === this.world.roomSync.peerId;
    if (vehicle && aboard && isRadioSetting(setting)) this.set(vehicle, setting);
  }

  private set(vehicle: VehicleState, setting: RadioSetting): void {
    vehicle.radio = setting;
    if (!vehicle.isPersonalOwned) return;
    (this.world.career.radioSettings ??= {})[vehicle.id] = setting;
    saveCareerToStorage(this.world.career);
  }
}
