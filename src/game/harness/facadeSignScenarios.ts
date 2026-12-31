import { HARBOR_CITY } from '../data/harborCity';
import { clearOfNeighbours } from '../render/facadeSigns';

/** Building signs and the shops in front of them. Discovered and run by scenarios.ts. */
export const facadeSignScenarios: { name: string; run: () => void }[] = [
  {
    name: 'signs: a building sign clears the roof of a shop built against its wall',
    run: () => {
      const all = HARBOR_CITY.buildings;
      const of = (id: string) => all.find((b) => b.id === id)!;
      const sign = (id: string, y: number) => clearOfNeighbours(of(id), all, 'south', 14, y);
      const fail = (msg: string) => { throw new Error(msg); };
      for (const [id, shop] of [['link_metro_telephone', 'link_plant_shop'], ['link_union_press', 'link_needle_and_thread']]) {
        const y = sign(id, 5.2);
        if (y === null || y - 14 / 8 < of(shop).height + 1) fail(`${of(id).name}: sign at ${y}, behind ${of(shop).name}`);
      }
      if (sign('link_metro_telephone', 15) !== 15) fail('a sign already in the clear should stay where it is');
      const tall = { ...of('link_plant_shop'), height: 40 };
      if (clearOfNeighbours(of('link_metro_telephone'), [tall], 'south', 14, 5.2) !== null) fail('a sign no height can clear should go');
    },
  },
];
