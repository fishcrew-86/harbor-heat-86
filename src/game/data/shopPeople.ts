import type { Site } from './sites';
import type { CityConfig } from './types';

type SiteNode = Site['nodes'][string];

/** Stick-ups in the Quick Stop shops (#564). Starting numbers, to be tuned after playing. Metres and seconds. */
export const STICK_UP = {
  /** On foot with a gun out and this close to the till, you keep the clerk covered and can empty it */
  reach: 2.2,
  /** Dirty Cash in an ordinary till, in steps of $10 */
  tillMin: 500,
  tillMax: 1400,
  /** One till in `fatOneIn` hasn't been to the bank yet */
  fatOneIn: 8,
  fatTill: 2000,
  /** One visit in `customerOneIn` has a customer in the shop */
  customerOneIn: 3,
  /** How long an uncovered customer takes to get to the phone */
  customerSec: 10,
  /** A robbed till takes a whole town day to fill up again */
  refillSec: 360,
  /** Emptying the till, and on top of that if somebody raised the alarm */
  heat: 2,
  alarmHeat: 1,
  /** A shop is set up afresh once you are this far away and no gun has been out in it for this long */
  freshRange: 25,
  calmSec: 60,
} as const;

/** How the clerk takes it: how long [E] is held for the till, and how long they need uncovered to press the alarm */
export const CLERK_MOODS = {
  steady: { tillSec: 4, alarmSec: 4, line: 'The clerk puts their hands up. Get to the till.' },
  nervous: { tillSec: 3, alarmSec: 6, line: 'The clerk is shaking. This will be quick.' },
  brave: { tillSec: 5.5, alarmSec: 2.5, line: 'This clerk is taking their time. Keep them covered.' },
} as const;
export type ClerkMood = keyof typeof CLERK_MOODS;

/** From the customer's side of the counter: metres ahead over it, and to the right */
const CLERK = { ahead: 3, right: 0 };
/** Last Call Liquors has its shelves right behind the counter, so its clerk stands at the end of it */
const CLERK_AT: Record<string, typeof CLERK> = { old_town_liquor: { ahead: 1.9, right: 2.2 } };
const TILL = { ahead: 1.6, right: 0 };
/** In the walk from the door, which every shop keeps clear, looking at the shelves */
const CUSTOMER = { ahead: -3.6, right: 0 };

/** Gives every Quick Stop shop the Site nodes a stick-up needs: `clerk`, `till` and `customer`, all from its `counter`. */
export function addShopPeople(city: CityConfig): CityConfig {
  const shops = new Set(city.buildings.filter((b) => b.interior?.role === 'quick_stop').map((b) => b.id));
  return {
    ...city,
    sites: city.sites.map((site) => {
      const counter = site.nodes.counter;
      if (!shops.has(site.id) || !counter) return site;
      const s = Math.sin(counter.yaw), c = Math.cos(counter.yaw);
      const at = ({ ahead, right }: typeof CLERK, yaw = counter.yaw): SiteNode =>
        ({ x: counter.x + ahead * s - right * c, z: counter.z + ahead * c + right * s, baseY: counter.baseY, yaw });
      const clerk = at(CLERK_AT[site.id] ?? CLERK);
      clerk.yaw = Math.atan2(counter.x - clerk.x, counter.z - clerk.z);
      return { ...site, nodes: { ...site.nodes, clerk, till: at(TILL), customer: at(CUSTOMER, counter.yaw + Math.PI) } };
    }),
  };
}
