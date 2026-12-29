import { FISH, FISH_IDS, lbText, type FishId } from '../data/fishConfig';
import { rodBlocked, type BaitShopView, type RodState } from '../sim/baitShop';
import type { ScreenView } from '../sim/itemScreens';
import type { SimSnapshot } from '../sim/simulation';
import { btn, cashChips, esc, mainBtn, usd } from './itemScreenParts';
import './baitShopScreen.css';

/** The bait shop's counter: the rod on the pegboard, your catch on ice beside it (#648) */

/** Side views on a 120 x 60 card, nose to the right, coloured like the fish in your hand */
const FISH_ART: Record<FishId, string> = {
  mullet: `<path fill="#6f8fa3" d="M24 30L6 16l5 14-5 14z M52 20l8-9 5 9z M76 21l7-7 3 8z M58 40l6 8 6-8z"/>
    <path fill="#a9c3d1" d="M20 30c18-15 62-18 90 0-28 16-72 14-90 0z"/><path fill="#e4eef2" d="M24 32c22 6 58 8 84-1-26 15-66 14-84 1z"/>
    <path stroke="#6f8fa3" d="M30 27c20-5 42-6 62-3 M30 30.500c20-4 42-5 62-2.500"/>`,
  catfish: `<path fill="#4d4636" d="M24 30L7 20c-3 7-3 13 0 20z M58 18l5-11 9 12z M50 41l10 8 8-7z"/>
    <path fill="#77694c" d="M20 30c14-9 36-14 60-14 20 0 32 8 33 15-2 8-14 13-33 13-26 0-46-6-60-14z"/><path fill="#d8c9a0" d="M44 40c22 5 52 5 66-5-4 7-15 9-30 9-14 0-26-1-36-4z"/>
    <path stroke="#4d4636" d="M108 34c4 6 3 12-2 16 M102 38c1 6-2 11-8 13 M110 27c5-3 6-8 4-13"/>`,
  bass: `<path fill="#4f6d5c" d="M24 30L5 14l6 16-6 16z M48 17l4-11 7 6 6-5 6 9z M54 44l6 10 9-10z"/>
    <path fill="#8fb09a" d="M20 30c16-20 66-24 91 0-24 21-74 20-91 0z"/><path fill="#eef2e6" d="M26 34c22 8 58 9 82-2-24 17-64 17-82 2z"/>
    <path stroke="#2f4a3d" stroke-width="2" d="M31 25c18-6 42-8 62-3 M28 29.500c20-5 46-6 66-2.500 M31 34c20-2 42-2 62-.5"/>`,
  butterfly: `<path fill="#e8942e" d="M37 30L22 20v20z M42 18C50 4 68 1 82 10l-4 8z M42 42c8 14 26 17 40 8l-4-8z"/>
    <path fill="#ffd23f" d="M35 30C40 10 76 4 90 25l11 5-11 5C76 56 40 50 35 30z"/><path fill="#fff6d6" d="M36 32c10 6 34 9 54 2-12 17-42 18-54-2z"/>
    <path fill="#2b2433" d="M79 13.500c5 3 8 7 10 11v11c-2 4-5 8-10 11 3-11 3-22 0-33z"/><circle fill="#2b2433" cx="46" cy="22" r="4"/>`,
};
const EYE: Record<FishId, [number, number]> = { mullet: [99, 28], catfish: [100, 27], bass: [97, 27], butterfly: [87, 27] };

const fishPic = (id: FishId) =>
  `<svg class="is-pic" viewBox="0 0 120 60" aria-hidden="true">${FISH_ART[id]}<circle fill="#fff" cx="${EYE[id][0]}" cy="${EYE[id][1]}" r="3.4"/><circle fill="#15151f" cx="${EYE[id][0] + 0.6}" cy="${EYE[id][1]}" r="1.9"/></svg>`;

const ROD_PIC = `<svg class="is-pic" viewBox="0 0 200 92" aria-hidden="true">
  <path stroke="#d9e6ec" stroke-width="1" d="M46 67C80 50 130 26 188 9c5 20 3 34 1 47"/>
  <path stroke="#c9783f" stroke-width="4" d="M12 82l34-14"/><path stroke="#2c6f86" stroke-width="3.400" d="M46 68l70-31"/><path stroke="#5fb3cc" stroke-width="2" d="M116 37l72-28"/>
  <path stroke="#f2eff7" stroke-width="1.600" d="M78 54v5 M112 39v5 M146 25.500v4.500 M172 15.500v4"/>
  <circle fill="#484653" stroke="#d9d5e4" stroke-width="2.500" cx="50" cy="76" r="9"/><circle fill="#ffd164" cx="50" cy="76" r="3"/><path stroke="#d9d5e4" stroke-width="2.500" d="M50 76l12 7"/>
  <circle fill="#f6f1e4" cx="189" cy="60" r="6"/><path fill="#db204a" d="M183 60a6 6 0 0 1 12 0z"/><path stroke="#d9d5e4" stroke-width="1.600" d="M189 66v9a4 4 0 0 1-8 0"/></svg>`;

const OWNED: Record<Exclude<RodState, 'for_sale'>, [string, string]> = {
  belt: ['ALREADY YOURS', 'It is on your belt.'],
  locker: ['ALREADY YOURS', 'It is in your Tool Locker.'],
  ordered: ['ALREADY ORDERED', 'It is coming with your laptop order.'],
};

function wares(v: ScreenView, { rod }: BaitShopView): string {
  const blocked = rodBlocked(rod);
  let deal: string;
  if (rod.state !== 'for_sale') {
    const [stamp, where] = OWNED[rod.state];
    deal = `<div class="is-owned"><b>✓ ${stamp}</b><small>${where}</small></div>`;
  } else if (v.main?.action === 'buy') deal = mainBtn(v);
  else deal = btn('buy', `Buy · ${usd(rod.price)} Clean${blocked ? `<small>${blocked}</small>` : ''}`, { key: 'rod', cls: 'is-buy', off: !!blocked });
  const help = rod.state === 'for_sale' && rod.beltFull ? '<p class="is-fix">Put a tool in your Tool Locker first.</p>' : '';
  return `<section class="is-pegs"><h3>FOR SALE</h3>
    <div class="is-ware">${ROD_PIC}<div class="is-warehead"><b>${esc(rod.label)}</b><strong class="${rod.state === 'for_sale' && rod.missing ? 'is-toomuch' : 'is-clean'}">${usd(rod.price)}</strong></div>
      <p>Catches fish at the pier, the docks and the canal bank. Takes one belt slot.</p>${deal}${help}</div></section>`;
}

/** What each kind pays at its usual weight, for somebody who has never sold one */
const priceList = () => `<div class="is-prices"><small>WHAT WE PAY</small>${FISH_IDS.map((id) =>
  `<div>${fishPic(id)}<span>${esc(FISH[id].label)}<small>about ${FISH[id].lb[1]} lb</small></span><b>${usd(FISH[id].price)}</b></div>`).join('')}</div>`;

function catchPane(v: ScreenView, { rod, rows, count, total }: BaitShopView): string {
  if (!count) {
    const how = rod.state === 'for_sale' ? 'Buy the rod first. Then stand' : rod.state === 'belt' ? 'Stand' : 'Get your rod. Then stand';
    return `<section class="is-ice"><h3>YOUR CATCH</h3>
      <div class="is-nofish"><b>No fish yet</b><small>${how} by the water at a Fishing mark on your map and hold <kbd>E</kbd> to cast. When the float goes under, press <kbd>E</kbd>. Bring your fish here to sell.</small></div>
      ${priceList()}<p class="is-heavier">Heavier fish pay more.</p></section>`;
  }
  const list = rows.map((r) => `<div class="is-fish">${fishPic(r.fish)}
      <div class="is-fishname"><b>${esc(r.label)}</b><small>${r.count} fish · ${lbText(r.lb)}${r.count > 1 ? ' in all' : ''}</small></div>
      ${btn('sell', `Sell<strong>${usd(r.pay)}</strong>`, { key: r.fish, cls: 'is-sellone' })}</div>`).join('');
  return `<section class="is-ice"><h3>YOUR CATCH<span>${count} fish</span></h3><div class="is-fishes">${list}</div>
    <div class="is-total"><span>Everything together</span><strong>${usd(total)} Clean</strong></div>${mainBtn(v)}</section>`;
}

export function baitShopScreen(s: SimSnapshot, v: ScreenView): string {
  const shop = v.baitShop;
  if (!shop) return '';
  return `<div class="is-shopsign"><i></i><i></i><b>${esc(v.name)}</b><span>TACKLE SOLD · FISH BOUGHT</span></div>
    <div class="is-baitcounter">${wares(v, shop)}${catchPane(v, shop)}</div>
    ${v.main?.action === 'close' ? mainBtn(v) : ''}${cashChips(s)}`;
}
