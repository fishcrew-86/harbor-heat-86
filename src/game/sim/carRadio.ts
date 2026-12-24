import { isRadioSetting, RADIO_DIAL, type RadioSetting, type RadioTrack } from '../data/radioStations';
import type { CareerEconomyState, VehicleState } from '../data/types';
import { saveCareerToStorage } from '../modes/economy';
import type { PeerStatePacket } from '../net/roomSync';
import type { TownClock } from './simClock';

/** What a vehicle's radio plays: the station, and the broadcast time that decides the song and the place in it */
export interface RadioNow {
  setting: RadioSetting;
  sec: number;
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
}

/**
 * The radio in the vehicle you sit in (#404). It belongs to the vehicle, so everyone aboard hears the driver's and
 * anyone can tune it. Each player's own vehicles remember their setting in the career save.
 */
export class CarRadio {
  private pending: { driverId: string; setting: RadioSetting; until: number } | null = null;

  constructor(private readonly world: World) {}

  private settingOf(v: VehicleState): RadioSetting {
    const saved = v.isPersonalOwned ? this.world.career.radioSettings?.[v.id] : undefined;
    v.radio ??= isRadioSetting(saved) ? saved : factorySetting(v.id, this.world.townClock.day);
    return v.radio;
  }

  /** Null outside a vehicle */
  now(): RadioNow | null {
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
