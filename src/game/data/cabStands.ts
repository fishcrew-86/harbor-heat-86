import type { CityConfig } from './types';

/** Which way each cab stand's sign stands back from the kerb (m), and so which way it faces */
const BACK: Record<string, { x: number; z: number }> = {
  taxi_outskirts: { x: 0, z: -3 },
  taxi_credit: { x: -3, z: 0 },
  taxi_docks: { x: 0, z: 3 },
  taxi_commercial: { x: -3, z: 0 },
};

/** A TAXI sign at every cab stand (#648) */
export function addCabStandSigns(city: CityConfig): CityConfig {
  const signs = city.freightNodes.filter((n) => n.kind === 'taxi_stand' && BACK[n.id]).map((n) => {
    const back = BACK[n.id];
    return {
      label: 'TAXI', sublabel: '', baseY: n.baseY, width: 2.6, color: '#a86a00', yaw: Math.atan2(-back.x, -back.z),
      pos: { x: n.x + back.x, y: n.baseY + 2.9, z: n.z + back.z },
    };
  });
  return { ...city, wayfindingSigns: [...(city.wayfindingSigns ?? []), ...signs] };
}
