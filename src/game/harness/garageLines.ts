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

export function garageLines(city: CityConfig): Record<'central' | 'centralBridge' | 'exchange' | 'foundry', LinePoint[]> {
  const ramp = (id: string) => ends(city.ramps.find((r) => r.id === id)!);
  const [exUp, exDown] = [ramp('exchange_garage_ramp'), ramp('exchange_terrace_return')];
  const [foUp, foDown] = [ramp('old_town_garage_ramp'), ramp('old_town_foundry_return')];
  const across = (exDown.top[0] - exUp.top[0]) / 2;
  const TURN = 12, turnX = foDown.top[0] + TURN, turnZ = foDown.top[2] - 2;
  return {
    central: [...LANES.up, ...LANES.down.slice(1)],
    centralBridge: [...LANES.up, ...LANES.bridge.slice(1)],
    // up, half round over the connector and the terrace, and down
    exchange: [exUp.street, exUp.foot, exUp.top, ...bend(exUp.top[0] + across, exUp.top[2] - 2, across, Math.PI, 2 * Math.PI, exUp.top[1]), exDown.top, exDown.foot, exDown.street],
    // up, straight over the deck, then left on the roof and down
    foundry: [foUp.street, foUp.foot, foUp.top, [foUp.top[0] - 17, foUp.top[1], foUp.top[2] - 1], ...bend(turnX, turnZ, TURN, 1.5 * Math.PI, Math.PI, foUp.top[1]), foDown.top, foDown.foot, foDown.street],
  };
}
