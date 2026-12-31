import type { CityConfig, RampDef } from '../data/types';
import { LANES } from '../data/parkingGarage';
import type { LinePoint } from './driveLine';

/** The way through each car park (#642), street to street, for the driving scenarios and the clip */

const bend = (x: number, z: number, r: number, from: number, to: number, y: number): LinePoint[] => Array.from({ length: 13 }, (_, i) => {
  const a = from + ((to - from) * i) / 12;
  return [x + r * Math.cos(a), y, z + r * Math.sin(a)];
});
const RUN = 10; // how far out in the street it starts and stops (m)
/** A ramp's foot and top, and a spot `RUN` metres before the foot */
const ends = (r: RampDef) => {
  const at = (along: number, y: number): LinePoint => [r.x + r.dirX * along, y, r.z + r.dirZ * along];
  return { street: at(-r.length / 2 - RUN, r.baseY), foot: at(-r.length / 2, r.baseY), top: at(r.length / 2, r.topY) };
};

export function garageLines(city: CityConfig): Record<'central' | 'centralBridge' | 'exchange' | 'exchangeDown' | 'foundry' | 'foundryDown', LinePoint[]> {
  const ramp = (id: string) => ends(city.ramps.find((r) => r.id === id)!);
  const [exUp, foUp] = [ramp('exchange_garage_ramp'), ramp('old_town_garage_ramp')];
  const TURN = 9, [exX, exY, exZ] = exUp.top, [foX, foY, foZ] = foUp.top;
  // up, right over the connector, and onto the terrace
  const exchange: LinePoint[] = [exUp.street, exUp.foot, exUp.top, ...bend(exX + TURN, exZ - 2, TURN, Math.PI, 1.5 * Math.PI, exY), [exX + 21, exY, exZ - 2 - TURN]];
  // up, and straight over the deck and the walkover onto the roof
  const foundry: LinePoint[] = [foUp.street, foUp.foot, foUp.top, [foX - 17, foY, foZ - 1], [foX - 34, foY, foZ - 1]];
  return {
    central: [...LANES.up, ...LANES.down.slice(1)],
    centralBridge: [...LANES.up, ...LANES.bridge.slice(1)],
    exchange, exchangeDown: [...exchange].reverse(),
    foundry, foundryDown: [...foundry].reverse(),
  };
}
