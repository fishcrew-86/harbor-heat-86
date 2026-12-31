import { PANELS, type Site } from '../sim/wirePanel';
import type { ScreenView } from '../sim/itemScreens';
import { socketPicture } from './alarmWires';
import { buildingPlate, INK, PAPER, RED } from './guidebookPlates';
import { mainBtn } from './itemScreenParts';

/**
 * The Security Panel Guidebook (#888): a wire-bound manual, open at one building. Its picture and the cable in its walls
 * are on the left; on the right, the three marks in the order to cut them. A tab on the edge for each building.
 */
const SITES = Object.keys(PANELS) as Site[];
export const BOOK_PAGES = SITES.length;

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const svg = (body: string, label: string) => `<svg viewBox="0 0 420 540" role="img" aria-label="${label}">${body}</svg>`;

/** The end of a cable, stripped: the five colours this building's box is wired in */
function cable(colors: readonly number[]): string {
  const cores = colors.map((c, i) => {
    const y = 444 + (i - 2) * 25, from = 444 + (i - 2) * 6, d = `M168 ${from}C225 ${from} 215 ${y} 275 ${y}H338`;
    return `<path d="M338 ${y}h22" stroke="${INK}" stroke-width="7"/><path d="M338 ${y}h20.500" stroke="#c98a4b" stroke-width="4"/>
      <path d="${d}" stroke="${INK}" stroke-width="15"/><path d="${d}" stroke="${hex(c)}" stroke-width="11.500"/><path d="${d}" stroke="#fff" stroke-opacity=".28" stroke-width="2.500" transform="translate(0 -2.500)"/>`;
  }).join('');
  return `<g fill="none">${cores}</g><path d="M0 422H172q9 22 0 44H0z" fill="${INK}"/><path d="M0 430H171" stroke="#fff" stroke-opacity=".2" stroke-width="4"/>
    <path d="M172 422q-9 22 0 44q9-22 0-44" fill="#3c4a69"/>`;
}

/** One wire: its mark on the socket plate, the wire out of it, and the cutters on the wire */
function step(label: Parameters<typeof socketPicture>[0], i: number): string {
  const wire = ['M190 62C232 62 226 34 262 34S292 62 318 62', 'M190 62C228 62 232 92 264 92S290 62 318 62', 'M190 62C222 62 226 38 250 46S282 74 318 62'][i];
  return `<g transform="translate(20 ${90 + i * 145})">
    <circle cx="48" cy="62" r="21" fill="${RED}"/><text x="48" y="72.500" font-size="30" text-anchor="middle" fill="${PAPER}">${i + 1}</text>
    <g fill="none" stroke-linecap="butt"><path d="${wire}M340 62H402" stroke="${INK}" stroke-width="13"/><path d="${wire}M340 62H402" stroke="#f3ebd6" stroke-width="8"/></g>
    <path d="M182 48h14v28h-14z" fill="${INK}"/><rect x="84" y="7" width="102" height="110" rx="9" fill="#f7f0de" stroke="${INK}" stroke-width="3"/>
    <image href="${socketPicture(label, INK)}" x="89" y="16" width="92" height="92"/>
    <g transform="translate(329 58)" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round">
      <path d="M-5 20C-12 34-16 46-15 62h9C-6 48-2 38 3 26zM5 20C12 34 16 46 15 62H6C6 48 2 38-3 26z" fill="${RED}"/>
      <path d="M-3 24C-13 12-13-2-7-18L-1 2V20zM3 24C13 12 13-2 7-18L1 2V20z" fill="#f7f0de"/><circle cy="19" r="4.500" fill="${INK}"/></g>
  </g>`;
}

/** Somebody read it over a coffee */
const MUG = '<g fill="none" stroke="#7a4f22"><circle cx="316" cy="372" r="52" stroke-width="5" stroke-opacity=".16" stroke-dasharray="190 14 90 40"/><circle cx="317" cy="373" r="49" stroke-width="1.500" stroke-opacity=".3" stroke-dasharray="150 60"/></g>';
function leftPage(n: number): string {
  const { colors } = PANELS[SITES[n]];
  return svg(`${n === 1 ? MUG : ''}${buildingPlate(SITES[n])}${cable(colors)}`, PANELS[SITES[n]].name);
}
function rightPage(n: number): string {
  const { name, order } = PANELS[SITES[n]];
  return svg(`<text x="48" y="54" font-size="29" textLength="${name.length * 18.500}" lengthAdjust="spacingAndGlyphs" fill="${INK}">${name.toUpperCase()}</text>
    <path d="M48 68H392" stroke="${INK}" stroke-width="3"/>${order.map(step).join('')}`, `${name}: ${order.map((label, i) => `${i + 1} ${label}`).join(', ')}`);
}
/** A page button: a tab, or an arrow */
const leafBtn = (to: number, cls: string, name: string, face: string, style = '') =>
  `<button data-action="page" data-key="${to}" class="${cls}" style="${style}" aria-label="${name}" ${to < 0 || to >= BOOK_PAGES ? 'disabled' : ''}>${face}</button>`;

const drawn = new Map<string, string>();
/** Screens redraw every frame, so each page is only made once */
function page(n: number, side: 'left' | 'right'): string {
  const key = `${side}${n}`;
  if (!drawn.has(key)) drawn.set(key, `<section class="gb-page gb-${side}">${side === 'left' ? leftPage(n) : rightPage(n)}</section>`);
  return drawn.get(key)!;
}

const TAB: Record<Site, string> = {
  gem: 'M6 4h12l4 6-10 11L2 10z M2 10h20 M9 10l3 11 3-11-3-6z',
  casino: 'M7 17m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M17 15m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0 M7 13c1-5 4-8 8-10 1 3 2 5 2 8 M15 3c2-1 4 0 5 2-2 1-4 0-5-2',
  lockup: 'M2 9c2-4 6-5 10-5s8 1 10 5l-4 4H6z M6 13v3h12v-3 M5 20c1-2 2-4 1-4 M19 20c-1-2-2-4-1-4 M5 20c4-2 10-2 14 0 M12 7v3',
};

export function guidebookScreen(v: ScreenView, n: number): string {
  const tabs = SITES.map((site, i) => leafBtn(i, `gb-tab ${i < n ? 'gb-turned' : i === n ? 'is-on' : ''}`, PANELS[site].name,
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TAB[site]}"/></svg>`, `--i:${i}`)).join('');
  return `<div class="gb-book" style="--turned:${n + 1};--left:${BOOK_PAGES - n}"><div class="gb-tabs">${tabs}</div>
      <div class="gb-spread">${page(n, 'left')}${page(n, 'right')}<div class="gb-rings">${'<i></i>'.repeat(15)}</div></div></div>
    <div class="gb-keys">${leafBtn(n - 1, '', 'Previous page', '<kbd>◀</kbd>')}${mainBtn(v)}${leafBtn(n + 1, '', 'Next page', '<kbd>▶</kbd>')}</div>`;
}

/** Swings the leaf over on its rings, after the new pages have been drawn */
export function turnLeaf(root: HTMLElement, from: number, to: number): void {
  const spread = root.querySelector('.gb-spread');
  if (!spread || from === to || window.matchMedia('(prefers-reduced-motion: reduce), (max-width: 640px)').matches) return;
  const on = to > from, [front, back] = on ? ['right', 'left'] as const : ['left', 'right'] as const;
  const under = document.createElement('div'), leaf = document.createElement('div');
  under.className = 'gb-under';
  under.innerHTML = page(from, back); // the page the leaf comes down on, until it has
  leaf.className = `gb-leaf gb-leaf-${on ? 'on' : 'back'}`;
  leaf.innerHTML = page(from, front) + page(to, back);
  spread.append(under, leaf);
  leaf.addEventListener('animationend', (e) => {
    if (e.target !== leaf) return;
    under.remove();
    leaf.remove();
  });
}
