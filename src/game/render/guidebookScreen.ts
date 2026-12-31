import { PANELS } from '../sim/wirePanel';
import type { ScreenView } from '../sim/itemScreens';
import { socketPicture } from './alarmWires';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** The Security Panel Guidebook (#888): a page for each building, with its three marks in the order to cut them */
export function guidebookScreen(_v: ScreenView, button: string): string {
  const pages = Object.values(PANELS).map((panel) => `<section class="gb-page">
      <h3>${panel.name}</h3>
      <i class="gb-wires">${panel.colors.map((c) => `<b style="background:${hex(c)}"></b>`).join('')}</i>
      <ol>${panel.order.map((label, i) => `<li><em>${i + 1}</em><img alt="${label}" src="${socketPicture(label)}"></li>`).join('')}</ol>
    </section>`).join('');
  return `<div class="gb-book">${pages}</div><div class="gb-foot">${button}</div>`;
}
