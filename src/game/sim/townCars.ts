import type { ShotWire, TownCarWire } from '../../../server/types';
import type { CityConfig, VehicleState } from '../data/types';
import type { PeerStatePacket } from '../net/roomSync';
import { friendBullets, shootCar, tellHealth } from './carBullets';

/**
 * The cars parked around town that belong to nobody (#750). Every game has its own copy of each, so a shot at one counts
 * in every game, and every game tells how hurt its copies are: whoever has it in better shape takes the worse. That also
 * tells a friend who joins later. Once a player has driven one it is theirs (friendCars.ts), and out of this.
 *
 * A shot reaches everyone before any news that already counts it, as each game's messages arrive in order: none counts twice.
 */
export class TownCars {
  private readonly ids: ReadonlySet<string>;

  constructor(city: Pick<CityConfig, 'spawns'>) {
    this.ids = new Set(city.spawns.filter((s) => s.kind === 'street_car').map((s) => s.id));
  }

  /** Is this the name of one, whoever has it now */
  readonly known = (id: string): boolean => this.ids.has(id);

  has(car: VehicleState): boolean {
    return !car.ownerId && !car.driverId && !car.impounded && this.ids.has(car.id);
  }

  /** The hurt ones, for the others */
  news(vehicles: readonly VehicleState[]): { townCars?: TownCarWire[] } {
    const hurt = vehicles.flatMap((v) => {
      const health = this.has(v) ? tellHealth(v).health : undefined;
      return health === undefined ? [] : [{ id: v.id, health }];
    });
    return hurt.length ? { townCars: hurt } : {};
  }

  learn(peers: Iterable<PeerStatePacket>, vehicles: readonly VehicleState[]): void {
    for (const peer of peers) {
      // tabs and relays pass on what any game says
      if (!Array.isArray(peer.townCars)) continue;
      for (const told of peer.townCars) {
        if (!Number.isFinite(told?.health) || told.health < 0) continue;
        const car = vehicles.find((v) => v.id === told.id);
        // told rounded up, so a copy this close is the same
        if (!car || !this.has(car) || car.health <= told.health) continue;
        car.health = told.health;
        if (told.health === 0) car.disabled = true;
      }
    }
  }

  /** A friend's shot, on this game's copies */
  shot(shooter: PeerStatePacket | undefined, shot: ShotWire, vehicles: readonly VehicleState[]): void {
    for (const id of new Set(shot.hits.map((h) => h.town))) {
      const car = id === undefined ? undefined : vehicles.find((v) => v.id === id);
      if (car && this.has(car)) shootCar(car, friendBullets(shooter, shot, car, (h) => h.town === id));
    }
  }
}
