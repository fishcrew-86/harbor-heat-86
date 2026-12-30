import { CRACKER_FEE, MARK_LINES } from '../data/cracker';
import type { LockedCrateKind } from '../data/types';
import type { ScreenView } from '../sim/itemScreens';
import { CRATE_LOOT, CRATE_ODDS, RARITIES, RARITY_STYLE, type CrateRarity } from '../sim/lockedCrates';
import type { SimSnapshot } from '../sim/simulation';
import { reelGlyph } from './crateReel';
import { btn, esc, mainBtn, usd } from './itemScreenParts';
import { crackerPicture } from './portraits';

/** The Cracker's counter (#15): him at work in the crate reel's window, and what a crate can hold on the reel's cards. Less than his fee is in red */

/** His mark, as it is chalked on the crates */
const MARK = `<svg class="ck-mark" viewBox="-1.8 -1.8 3.6 3" aria-hidden="true">${MARK_LINES.map((line) =>
  `<polyline points="${line.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')}"/>`).join('')}</svg>`;

/** The chance of a card: from the crate you carry, else from the worst crate to the best */
function chance(rarity: CrateRarity, crate?: LockedCrateKind): string {
  const odds = (crate ? [crate] : (Object.keys(CRATE_ODDS) as LockedCrateKind[])).map((k) => +(CRATE_ODDS[k][rarity] * 100).toFixed(2));
  const [low, high] = [Math.min(...odds), Math.max(...odds)];
  return low === high ? `${low}%` : `${low}–${high}%`;
}

export function crackerScreen({ career: c }: SimSnapshot, v: ScreenView): string {
  const [crate, ...others] = v.crates ?? [];
  const picture = crackerPicture(crate?.kind);
  const cards = RARITIES.map((r) => {
    const values = CRATE_LOOT[r].map((l) => l.value);
    return `<div class="hh-reel-cell" style="--rc:${RARITY_STYLE[r].color}"><div class="hh-reel-glyph">${reelGlyph(CRATE_LOOT[r][0])}</div>
      <div class="hh-reel-val${Math.max(...values) < CRACKER_FEE ? ' ck-loses' : ''}">${usd(Math.min(...values))}–${Math.max(...values).toLocaleString('en-US')}</div><div class="hh-reel-name">${chance(r, crate?.kind)}</div></div>`;
  }).join('');
  return `<div class="hh-reel-panel">
      <div class="hh-reel-head"><span class="hh-reel-title">${MARK}The Cracker</span><span class="hh-reel-sub">${crate ? `${esc(crate.label)} · Locked` : ''}</span></div>
      <div class="hh-reel-win ck-him">${picture ? `<img src="${picture}" alt="">` : MARK}</div>
      <div class="ck-cards">${cards}</div>
      ${mainBtn(v)}
      ${others.map((o) => btn('open', `Open the ${esc(o.label)} instead`, { key: o.id, cls: 'is-quiet is-wide', off: !!v.main?.blocked })).join('')}
      <div class="ck-cash"><span>Clean <b>${usd(c.cleanCash)}</b></span><span>Bank <b>${usd(c.bankCash)}</b></span></div>
    </div>`;
}
