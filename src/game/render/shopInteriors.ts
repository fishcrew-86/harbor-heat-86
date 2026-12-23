import type * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { dressDiner, dressRecords, dressVideo } from './exchangeShopInteriors';
import { dressCafe, dressMarket, dressPawn } from './oldTownShopInteriors';

/** Shops with a hand-dressed interior, by building id; other Quick Stops keep the plain one. */
export const SHOP_INTERIORS: Record<string, ((group: THREE.Group, b: BuildingDef) => void) | undefined> = {
  exchange_records: dressRecords,
  exchange_video: dressVideo,
  exchange_diner: dressDiner,
  old_town_pawn: dressPawn,
  old_town_lunch_counter: dressCafe,
  old_town_corner_market: dressMarket,
};
