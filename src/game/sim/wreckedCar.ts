/** The road vehicles whose keys hang on a Key Rack */
export const RACK_CARS: readonly string[] = ['spawn_player_sedan', 'spawn_freight_truck', 'spawn_player_tow_truck'];

/**
 * What a driver reads in a car that won't move any more, and where it can be fixed. `fee` is what the Key Rack asks, tow
 * included, or null when it doesn't take this car. The dashboard already names the car, so this stays short.
 */
export function wreckedCarPrompt(fee: number | null, hasRack: boolean): string {
  const out = 'Wrecked · [E] Get out';
  if (fee === null) return out;
  return `${out} · ${hasRack ? "Fix it at your Hideout's Key Rack" : 'Get a Key Rack on your Laptop to fix it'} · $${fee.toLocaleString('en-US')}`;
}
