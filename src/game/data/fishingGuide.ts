import { FISH, FISH_IDS } from './fishConfig';

/** The fishing guide (#647): bought at a bait shop, read as an app on the phone. */
export const GUIDE_SHOPS = ['docks_bait', 'marsh_bait'];
export const GUIDE_PRICE = 50;
/** Seconds after buying that the shop's text arrives */
export const GUIDE_TEXT_SEC = 4;

export const GUIDE_TABS = ['Basics', 'The fight', 'Fish'] as const;

const BASICS: [string, string][] = [
  ['Get set', 'Buy a Harbor Rod on your laptop. Fish at the spots marked on the map, with a free hand.'],
  ['Cast', 'Face the water and hold E. The longer you hold, the farther it goes.'],
  ['Watch the float', 'Small dips are nibbles. Strike early and the fish spooks.'],
  ['Strike', 'Press E when the float goes right under. Be quick or it leaves.'],
  ['Get paid', 'Back at any fishing spot with a free hand, press G to sell your catch for Clean Cash. Heavier fish pay more.'],
];

const FIGHT: [string, string][] = [
  ['Controls', 'Hold click or E to reel. The mouse swings the rod. W and S or the wheel set the drag. A and D walk the dock.'],
  ['It runs', 'Stop reeling and let it take line.'],
  ['It turns', 'Swing the rod the other way.'],
  ['It heads for a post', 'Walk the dock the way it is going.'],
  ['It dives', 'Keep reeling, with the drag past halfway.'],
  ['It shakes its head', 'Stop reeling until it stops.'],
  ['How you lose it', 'Line too tight snaps. Line too slack and the hook drops. It can empty the spool or reach the rocks.'],
];

const PERIODS: [string, number][] = [['Dawn and dusk', 6], ['Day', 12], ['Night', 23]];
const SPOTS: [string, string][] = [['bank_fishing', 'best from the bank'], ['pier_fishing', 'best from the pier']];

const howOften = (share: number) => (share >= 0.35 ? 'common' : share >= 0.2 ? 'often' : share >= 0.05 ? 'sometimes' : share > 0 ? 'rare' : 'never');

/** Read from the fish themselves, so the guide can't drift from the game */
function fishRows(records: Partial<Record<string, number>>): [string, string][] {
  return FISH_IDS.map((id) => {
    const fish = FISH[id];
    const when = PERIODS.map(([label, hour]) => {
      const total = FISH_IDS.reduce((sum, other) => sum + FISH[other].chance(hour, 'dock_fishing'), 0);
      return `${label}: ${howOften(fish.chance(hour, 'dock_fishing') / total)}`;
    }).join(' · ');
    const spot = SPOTS.find(([spotId]) => PERIODS.some(([, hour]) => fish.chance(hour, spotId) > fish.chance(hour, 'dock_fishing')));
    const best = records[id] ? ` Your best: ${records[id]!.toFixed(1)} lb.` : '';
    return [
      `${fish.label} · about $${fish.price}`,
      `${when}${spot ? `, ${spot[1]}` : ''}. Usually ${fish.lb[1]} lb, up to ${fish.lb[2]} lb.${best}`,
    ];
  });
}

export function guidePage(tab: number, records: Partial<Record<string, number>>): [string, string][] {
  return tab === 1 ? FIGHT : tab === 2 ? fishRows(records) : BASICS;
}
