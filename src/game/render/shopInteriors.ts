import type * as THREE from 'three';
import type { BuildingDef } from '../data/types';
import { dressBait, dressDonuts, dressPier, dressTide } from './docksShopInteriors';
import { dressDiner, dressMart, dressRecords, dressVideo } from './exchangeShopInteriors';
import { dressCafe, dressLiquor, dressMarket, dressPawn } from './oldTownShopInteriors';
import { dressDockgate, dressLongshore, dressMarshGas, dressReedline } from './portMarshShopInteriors';

/** Shops with a hand-dressed interior, by building id; other Quick Stops keep the plain one. */
export const SHOP_INTERIORS: Record<string, ((group: THREE.Group, b: BuildingDef) => void) | undefined> = {
  exchange_records: dressRecords,
  exchange_video: dressVideo,
  exchange_diner: dressDiner,
  exchange_mart: dressMart,
  old_town_pawn: dressPawn,
  old_town_lunch_counter: dressCafe,
  old_town_corner_market: dressMarket,
  old_town_liquor: dressLiquor,
  docks_bait: dressBait,
  docks_donuts: dressDonuts,
  docks_diner: dressPier,
  docks_liquor: dressTide,
  port_mart: dressDockgate,
  port_lunch: dressLongshore,
  marsh_gas: dressMarshGas,
  marsh_bait: dressReedline,
};
