import { addGetawayJobs } from './getawayJobs';
import { createNorthExchange } from './northExchange';
import { addRoadEnds } from './roadEnds';
import { addShopPeople } from './shopPeople';

/**
 * Harbor City: the game's one map (#176). `createNorthExchange()` builds it on top of the original town in
 * `cityConfig.ts` (the foundation layer); nothing loads that foundation on its own any more.
 */
export const HARBOR_CITY = addGetawayJobs(addRoadEnds(addShopPeople(createNorthExchange())));
